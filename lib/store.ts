/**
 * 以 JSON 檔取代資料庫的資料層。
 *
 * - data/reports/YYYY-MM.json：每則來源報導一筆，以 sourceUrl 為唯一鍵（原 articles 表）。
 * - data/daily-summaries.json：每日總覽（原 daily_summaries 表）。
 * - data/monitor-runs.json：每輪監測紀錄（原 crawl_runs 與 crawl_round_locks）。
 *
 * 爬蟲（scripts/crawl.ts）寫入這些檔案，網站建置時（next build）讀取它們產生靜態網頁。
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildDailyNewsSummary,
  groupNewsEvents,
  type DailySummary,
  type DashboardStats,
  type MonitoringHealth,
  type MonitorSummary,
  type NewsItem,
} from "../app/data";
import { ensureTraditionalChineseTitle, isConsentBoilerplate, summarizeNewsText } from "../app/crawlers/content-utils";
import { clusterEventKeys } from "../app/crawlers/event-clustering";
import { assessRisk, deriveEventKey, extractStructuredFacts } from "../app/crawlers/event-intelligence";
import { getLatestMonitoringSlot, MONITORING_GRACE_MS } from "../app/crawlers/monitoring-schedule";
import { isPublishableFoodSafetyNews } from "../app/crawlers/news-filter";
import { monitoredChannelCount } from "../app/crawlers/structured-feeds";

export type StoredReport = Omit<NewsItem, "relatedSources" | "eventSourceCount" | "reportCount"> & {
  fetchedAt: string;
};

export type MonitorRun = MonitorSummary & {
  slotKeys: string[];
  sources: Array<{ source: string; ok: boolean; foundCount: number; savedCount: number; message?: string }>;
};

const DAY_MS = 86_400_000;
export const ARCHIVE_DAYS = 1825;

function dataDir() {
  return process.env.FOOD_SAFETY_DATA_DIR ?? join(process.cwd(), "data");
}

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function writeJson(path: string, value: unknown) {
  writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`);
}

// ---------- 報導 ----------

let reportCache: StoredReport[] | null = null;

export function readReports(): StoredReport[] {
  if (reportCache) return reportCache;
  const directory = join(dataDir(), "reports");
  let files: string[] = [];
  try { files = readdirSync(directory).filter((file) => /^\d{4}-\d{2}\.json$/.test(file)).sort(); } catch { files = []; }
  reportCache = files.flatMap((file) => readJson<StoredReport[]>(join(directory, file), []));
  return reportCache;
}

export function writeReports(reports: StoredReport[]) {
  const directory = join(dataDir(), "reports");
  mkdirSync(directory, { recursive: true });
  const byMonth = new Map<string, StoredReport[]>();
  for (const report of reports) {
    const month = report.publishedAt.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), report]);
  }
  const existing = new Set(readdirSync(directory).filter((file) => file.endsWith(".json")));
  for (const [month, monthReports] of byMonth) {
    monthReports.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.sourceUrl.localeCompare(b.sourceUrl));
    writeJson(join(directory, `${month}.json`), monthReports);
    existing.delete(`${month}.json`);
  }
  for (const stale of existing) writeJson(join(directory, stale), []);
  reportCache = reports;
  visibleCache = null;
}

/**
 * Upserts crawled items by source URL. A rule-based fallback title never
 * replaces a title (and summary) that an earlier crawl translated.
 */
export function saveNewsItems(items: NewsItem[], now = new Date()): number {
  const accepted = visibleOnly(items).map((item) => (
    item.sourceType === "國際機構" || item.sourceType === "國際媒體"
      ? { ...item, title: ensureTraditionalChineseTitle(item.title, item.summary) }
      : item
  ));
  if (accepted.length === 0) return 0;
  const reports = new Map(readReports().map((report) => [report.sourceUrl, report]));
  const fetchedAt = now.toISOString();
  for (const item of accepted) {
    const previous = reports.get(item.sourceUrl);
    const keepPrevious = Boolean(previous && item.titleIsFallback && !previous.titleIsFallback);
    const { relatedSources: _related, eventSourceCount: _sources, reportCount: _reports, ...fields } = item;
    void _related; void _sources; void _reports;
    reports.set(item.sourceUrl, {
      ...fields,
      id: previous?.id ?? item.id,
      title: keepPrevious ? previous!.title : item.title,
      summary: keepPrevious ? previous!.summary : item.summary,
      details: keepPrevious ? previous!.details : item.details,
      titleIsFallback: keepPrevious ? false : item.titleIsFallback,
      eventKey: item.eventKey ?? deriveEventKey(item),
      facts: item.facts ?? extractStructuredFacts(`${item.title} ${item.summary} ${item.details ?? ""}`),
      riskBreakdown: item.riskBreakdown ?? assessRisk({ text: `${item.title} ${item.summary} ${item.details ?? ""}`, sourceType: item.sourceType }).breakdown,
      fetchedAt,
    });
  }
  writeReports([...reports.values()]);
  return accepted.length;
}

/** Repairs legacy fields the same way the old database read layer did. */
function normalizeReport(report: StoredReport): NewsItem {
  const title = report.sourceType === "國際機構" || report.sourceType === "國際媒體"
    ? ensureTraditionalChineseTitle(report.title, report.summary)
    : report.title;
  const consentPage = isConsentBoilerplate(report.summary);
  const summary = consentPage ? summarizeNewsText("", title) : report.summary;
  const details = consentPage || isConsentBoilerplate(report.details ?? "") ? summary : report.details ?? "";
  const text = `${title} ${summary} ${details}`;
  // Re-extract on every build so improvements to the extraction rules also apply to older reports.
  const facts = extractStructuredFacts(text);
  const assessment = report.riskBreakdown?.modelVersion ? null : assessRisk({ text, sourceType: report.sourceType });
  const item: NewsItem = {
    ...report,
    title,
    summary,
    details,
    facts,
    risk: assessment?.risk ?? report.risk,
    riskScore: assessment?.riskScore ?? report.riskScore,
    relevance: assessment?.relevance ?? report.relevance,
    riskBreakdown: assessment?.breakdown ?? report.riskBreakdown,
  };
  item.eventKey = report.eventKey || deriveEventKey(item, facts);
  return item;
}

function visibleOnly(items: NewsItem[]) {
  return items.filter((item) => isPublishableFoodSafetyNews(item.title, item.summary, item.sourceType));
}

/** Publishable reports with event keys merged across outlets. */
export function visibleNews(items: NewsItem[]) {
  const visible = visibleOnly(items);
  const keys = clusterEventKeys(visible);
  return visible.map((item, index) => (keys[index] === item.eventKey ? item : { ...item, eventKey: keys[index] }));
}

let visibleCache: NewsItem[] | null = null;

/** All publishable reports from the last five years, newest first. */
export function listReports(days = ARCHIVE_DAYS, now = new Date()): NewsItem[] {
  if (!visibleCache) {
    const cutoff = now.getTime() - ARCHIVE_DAYS * DAY_MS;
    const recent = readReports()
      .filter((report) => Date.parse(report.publishedAt) >= cutoff)
      .map(normalizeReport);
    visibleCache = visibleNews(recent).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }
  const cutoff = now.getTime() - days * DAY_MS;
  return visibleCache.filter((item) => Date.parse(item.publishedAt) >= cutoff);
}

export function listEvents(days = 30, now = new Date()): NewsItem[] {
  return groupNewsEvents(listReports(days, now));
}

/** Maps any report id to the id of the event page that shows it. */
export function eventIdByReportId(now = new Date()): Map<string, string> {
  const reports = listReports(ARCHIVE_DAYS, now);
  const reportIdByUrl = new Map(reports.map((report) => [report.sourceUrl, report.id]));
  const map = new Map<string, string>();
  for (const event of listEvents(ARCHIVE_DAYS, now)) {
    for (const source of event.relatedSources ?? []) {
      const reportId = reportIdByUrl.get(source.sourceUrl);
      if (reportId) map.set(reportId, event.id);
    }
    map.set(event.id, event.id);
  }
  return map;
}

export function getDashboardStats(days = 30, now = new Date()): DashboardStats {
  const reports = listReports(days, now);
  const events = groupNewsEvents(reports);
  const dayMap = new Map<string, { eventCount: number; highRiskCount: number }>();
  const taipeiNow = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const todayUtc = Date.UTC(taipeiNow.getUTCFullYear(), taipeiNow.getUTCMonth(), taipeiNow.getUTCDate());
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    dayMap.set(new Date(todayUtc - offset * DAY_MS).toISOString().slice(0, 10), { eventCount: 0, highRiskCount: 0 });
  }
  for (const item of events) {
    const dateKey = taipeiDateKey(item.publishedAt);
    const value = dayMap.get(dateKey) ?? { eventCount: 0, highRiskCount: 0 };
    value.eventCount += 1;
    if (item.risk === "critical" || item.risk === "high") value.highRiskCount += 1;
    dayMap.set(dateKey, value);
  }
  const count = (risk: NewsItem["risk"]) => events.filter((item) => item.risk === risk).length;
  const latestFetch = readReports().reduce<string | null>((latest, report) => (!latest || report.fetchedAt > latest ? report.fetchedAt : latest), null);
  return {
    eventCount: events.length,
    reportCount: reports.length,
    highRiskCount: count("critical") + count("high"),
    criticalCount: count("critical"),
    highestRiskScore: events.reduce((highest, item) => Math.max(highest, item.riskScore), 0),
    riskCounts: { critical: count("critical"), high: count("high"), medium: count("medium"), low: count("low") },
    activePublisherCount: new Set(reports.map((item) => item.source)).size,
    monitoredChannelCount,
    lastUpdatedAt: latestFetch,
    trend: [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dateKey, value]) => ({ dateKey, ...value })),
  };
}

export function taipeiDateKey(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

// ---------- 每日總覽 ----------

function dailySummaryPath() {
  return join(dataDir(), "daily-summaries.json");
}

export function listDailySummaries(limit = 10): DailySummary[] {
  return readJson<DailySummary[]>(dailySummaryPath(), [])
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
    .slice(0, limit);
}

export function upsertDailySummaryForDate(dateKey: string, now = new Date()): DailySummary {
  const items = listReports(ARCHIVE_DAYS, now).filter((item) => taipeiDateKey(item.publishedAt) === dateKey);
  const all = readJson<DailySummary[]>(dailySummaryPath(), []);
  const previous = all.find((summary) => summary.dateKey === dateKey);
  const summary = buildDailyNewsSummary(dateKey, items, previous?.generatedAt ?? now.toISOString());
  const next = [...all.filter((entry) => entry.dateKey !== dateKey), { ...summary, generatedAt: now.toISOString() }];
  writeJson(dailySummaryPath(), next.sort((a, b) => b.dateKey.localeCompare(a.dateKey)));
  return summary;
}

/** Rebuilds the summaries of the previous `days` Taipei dates. */
export function backfillDailySummaries(days = 10, now = new Date()) {
  const taipeiNow = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const todayUtc = Date.UTC(taipeiNow.getUTCFullYear(), taipeiNow.getUTCMonth(), taipeiNow.getUTCDate());
  for (let index = 1; index <= days; index += 1) {
    upsertDailySummaryForDate(new Date(todayUtc - index * DAY_MS).toISOString().slice(0, 10), now);
  }
}

// ---------- 監測紀錄 ----------

function monitorRunsPath() {
  return join(dataDir(), "monitor-runs.json");
}

export function readMonitorRuns(): MonitorRun[] {
  return readJson<MonitorRun[]>(monitorRunsPath(), []).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function recordMonitorRun(run: MonitorRun) {
  // Keep about two weeks of rounds; older history lives in git.
  writeJson(monitorRunsPath(), [run, ...readMonitorRuns()].slice(0, 60));
}

export function completedSlotKeys(): Set<string> {
  return new Set(readMonitorRuns().filter((run) => run.status !== "failed").flatMap((run) => run.slotKeys));
}

export function listMonitorSummaries(limit = 4): MonitorSummary[] {
  return readMonitorRuns().slice(0, limit).map(({ slotKeys: _slots, sources: _sources, ...summary }) => {
    void _slots; void _sources;
    return summary;
  });
}

export function getMonitoringHealth(now = new Date()): MonitoringHealth {
  const slot = getLatestMonitoringSlot(now);
  const runs = readMonitorRuns();
  const completed = runs.find((run) => run.status !== "failed" && run.slotKeys.includes(slot.slotKey));
  const withinGrace = now.getTime() - Date.parse(slot.scheduledAt) < MONITORING_GRACE_MS;
  return {
    status: completed ? "healthy" : withinGrace ? "pending" : "overdue",
    latestSlotLabel: slot.label,
    latestScheduledAt: slot.scheduledAt,
    lastCompletedAt: completed?.finishedAt ?? runs[0]?.finishedAt ?? null,
    trigger: completed?.trigger ?? null,
  };
}
