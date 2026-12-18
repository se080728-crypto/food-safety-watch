/**
 * 以 JSON 檔取代資料庫的資料層。
 *
 * - data/reports/YYYY-MM.json：每則來源報導一筆，以 sourceUrl 為唯一鍵（原 articles 表）。
 * - data/daily-summaries.json：每日總覽（原 daily_summaries 表）。
 * - data/monitor-runs.json：每輪監測紀錄（原 crawl_runs 與 crawl_round_locks）。
 * - data/ai/<事件代表報導 id>.json：AI 事件報告（與爬蟲分開存放，兩者同時執行也不會衝突）。
 *
 * 爬蟲（scripts/crawl.ts）寫入這些檔案，網站建置時（next build）讀取它們產生靜態網頁。
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildDailyNewsSummary,
  groupNewsEvents,
  type AiReport,
  type DailySummary,
  type DashboardStats,
  type MonitoringHealth,
  type MonitorSummary,
  type NewsItem,
} from "../app/data";
import { canonicalSourceUrl, ensureTraditionalChineseTitle, isConsentBoilerplate, summarizeNewsText } from "../app/crawlers/content-utils";
import { clusterEventKeys, sharedDistinctiveBigrams, titleBigrams, titleSimilarity } from "../app/crawlers/event-clustering";
import { deriveEventKey, extractStructuredFacts } from "../app/crawlers/event-intelligence";
import { assessRisk, rateRisk } from "../app/crawlers/risk-model";
import { foreignRegion } from "../app/crawlers/regions";
import { getLatestMonitoringSlot, MONITORING_GRACE_MS } from "../app/crawlers/monitoring-schedule";
import { isPublishableFoodSafetyNews } from "../app/crawlers/news-filter";
import { parseEffectiveDate } from "../app/crawlers/regulation-dates";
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
  // The same article stored under two addresses (see canonicalSourceUrl) is one report: keep the
  // copy first stored under the public address, so its id and AI report stay the same.
  const byUrl = new Map<string, StoredReport>();
  for (const report of files.flatMap((file) => readJson<StoredReport[]>(join(directory, file), []))) {
    const sourceUrl = canonicalSourceUrl(report.sourceUrl);
    const kept = byUrl.get(sourceUrl);
    if (!kept || (kept.sourceUrl !== sourceUrl && report.sourceUrl === sourceUrl)) byUrl.set(sourceUrl, report);
  }
  reportCache = [...byUrl.entries()].map(([sourceUrl, report]) => (report.sourceUrl === sourceUrl ? report : { ...report, sourceUrl }));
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
  reportsBeforeAiCache = null;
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
      riskBreakdown: item.riskBreakdown ?? assessRisk({ title: item.title, text: `${item.title} ${item.summary} ${item.details ?? ""}`, sourceType: item.sourceType, category: item.category }).breakdown,
      fetchedAt,
    });
  }
  writeReports([...reports.values()]);
  storylineCache = null;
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
  // Re-extract and re-rate on every build so rule improvements also apply to older reports.
  const facts = extractStructuredFacts(text);
  const rated = assessRisk({ title, text, sourceType: report.sourceType, category: report.category, facts });
  const item: NewsItem = {
    ...report,
    title,
    summary,
    details,
    facts,
    risk: rated.risk,
    riskScore: rated.riskScore,
    relevance: Math.round((rated.breakdown.exposure.level / 3) * 100),
    riskBreakdown: rated.breakdown,
    // 國內媒體報導的國外事件，地區改成事件發生的國家；國際媒體只標「國際」的新聞，也盡量標出國家。
    region: (report.sourceType === "國內媒體" && report.region === "台灣") || report.region === "國際" || report.region === "全球"
      ? foreignRegion(title) ?? report.region
      : report.region,
  };
  item.eventKey = report.eventKey || deriveEventKey(item, facts);
  if (report.category === "法規更新") item.effectiveDate = parseEffectiveDate(`${title} ${summary} ${details}`, report.publishedAt);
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

/** Gives a report the event's AI report: its title, summary, facts and rating. */
function withAi(item: NewsItem, ai: AiReport): NewsItem {
  const judged = ai.severity !== undefined && ai.exposure !== undefined && ai.status !== undefined;
  const rated = judged
    ? rateRisk({
      severity: ai.severity!,
      severityReason: ai.severityReason ?? "",
      exposure: ai.exposure!,
      exposureReason: ai.exposureReason ?? "",
      status: ai.status!,
    }, ai.facts, "ai")
    // The local model only writes; rate with the rules, reading its clearer title and summary.
    : assessRisk({ title: ai.title, text: `${ai.title} ${ai.summary} ${item.summary}`, sourceType: item.sourceType, category: item.category, facts: { ...ai.facts, testResults: item.facts?.testResults ?? [] } });
  return {
    ...item,
    ai,
    title: ai.title || item.title,
    summary: ai.summary || item.summary,
    // The local model does not extract lab values; keep the rule-extracted ones.
    facts: { ...ai.facts, testResults: ai.facts.testResults.length ? ai.facts.testResults : item.facts?.testResults ?? [] },
    risk: rated.risk,
    riskScore: rated.riskScore,
    relevance: Math.round((rated.breakdown.exposure.level / 3) * 100),
    riskBreakdown: rated.breakdown,
  };
}

/** Shares the newest AI report of each event with all of its reports, and drops events AI judged off-topic. */
function applyAiReports(items: NewsItem[]) {
  const latest = new Map<string, AiReport>();
  for (const item of items) {
    if (!item.ai || !item.eventKey) continue;
    const current = latest.get(item.eventKey);
    if (!current || item.ai.generatedAt > current.generatedAt) latest.set(item.eventKey, item.ai);
  }
  return items
    .map((item) => {
      const ai = item.eventKey ? latest.get(item.eventKey) : undefined;
      return ai ? withAi(item, ai) : item;
    })
    .filter((item) => item.ai?.isFoodSafetyEvent !== false);
}

/**
 * An AI report covers the reports it was written from. When those now belong to different events
 * (they were once grouped together by mistake), the report mixes several incidents and its title
 * names only one of them: drop it, so each event gets a report of its own.
 */
function dropMixedAiReports(items: NewsItem[]) {
  const events = new Map<AiReport, Set<string>>();
  for (const item of items) {
    if (item.ai && item.eventKey) events.set(item.ai, (events.get(item.ai) ?? new Set()).add(item.eventKey));
  }
  return items.map((item) => (item.ai && (events.get(item.ai)?.size ?? 0) > 1 ? { ...item, ai: undefined } : item));
}

/** Publishable reports grouped into events, with their rule-based titles and the AI report each may use. */
let reportsBeforeAiCache: NewsItem[] | null = null;

function reportsBeforeAi(now: Date) {
  if (!reportsBeforeAiCache) {
    const cutoff = now.getTime() - ARCHIVE_DAYS * DAY_MS;
    const recent = readReports()
      .filter((report) => Date.parse(report.publishedAt) >= cutoff)
      .map(normalizeReport);
    const aiByUrl = readAiReports();
    const withReports = recent.map((item) => (aiByUrl.has(item.sourceUrl) ? { ...item, ai: aiByUrl.get(item.sourceUrl) } : item));
    reportsBeforeAiCache = dropMixedAiReports(visibleNews(withReports));
  }
  return reportsBeforeAiCache;
}

/** All publishable reports from the last five years, newest first. */
export function listReports(days = ARCHIVE_DAYS, now = new Date()): NewsItem[] {
  if (!visibleCache) {
    visibleCache = applyAiReports(reportsBeforeAi(now)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }
  const cutoff = now.getTime() - days * DAY_MS;
  return visibleCache.filter((item) => Date.parse(item.publishedAt) >= cutoff);
}

export function listEvents(days = 30, now = new Date()): NewsItem[] {
  return groupNewsEvents(listReports(days, now));
}

let storylineCache: Map<string, NewsItem[]> | null = null;

/**
 * Other events about the same incident within 90 days (e.g. the weeks-long 中聯 oil case):
 * similar headlines, or the same named brand. Oldest first, including the event itself.
 */
export function storylineFor(eventId: string, now = new Date()): NewsItem[] {
  if (!storylineCache) {
    storylineCache = new Map();
    const events = listEvents(ARCHIVE_DAYS, now);
    const prepared = events.map((event) => ({
      event,
      time: Date.parse(event.publishedAt),
      bigrams: titleBigrams(event.title),
      brands: new Set((event.facts?.brands ?? []).filter((brand) => brand.length >= 2)),
    })).sort((a, b) => a.time - b.time);
    const windowMs = 90 * DAY_MS;
    for (let index = 0; index < prepared.length; index += 1) {
      const current = prepared[index];
      const related: typeof prepared = [];
      for (let other = 0; other < prepared.length; other += 1) {
        if (other === index) continue;
        const candidate = prepared[other];
        if (Math.abs(candidate.time - current.time) > windowMs) continue;
        const sharedBrand = [...candidate.brands].some((brand) => current.brands.has(brand));
        const similar = titleSimilarity(current.bigrams, candidate.bigrams, 10) >= 0.22
          && sharedDistinctiveBigrams(current.bigrams, candidate.bigrams) >= 2;
        if (sharedBrand || similar) related.push(candidate);
      }
      if (related.length === 0) continue;
      const timeline = [...related, current].sort((a, b) => a.time - b.time);
      // Keep the twelve closest in time so long sagas stay readable.
      const nearest = timeline
        .map((entry) => ({ entry, distance: Math.abs(entry.time - current.time) }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 12)
        .map(({ entry }) => entry)
        .sort((a, b) => a.time - b.time);
      storylineCache.set(current.event.id, nearest.map((entry) => entry.event));
    }
  }
  return storylineCache.get(eventId) ?? [];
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

/** The time windows the site lists events for: hero, home, map and archive. */
const EVENT_WINDOWS = [7, 30, 90, ARCHIVE_DAYS];
let eventPageCache: Map<string, NewsItem> | null = null;

/**
 * Event pages by id. A shorter window can choose a different report to stand
 * for an event than the full archive does (an older report falls outside it),
 * so every id that any list links to gets a page, showing the full event.
 */
function eventPages(now = new Date()) {
  if (!eventPageCache) {
    const events = new Map(listEvents(ARCHIVE_DAYS, now).map((event) => [event.id, event]));
    const eventIds = eventIdByReportId(now);
    eventPageCache = new Map(events);
    for (const days of EVENT_WINDOWS) {
      for (const { id } of listEvents(days, now)) {
        const event = events.get(eventIds.get(id) ?? id);
        if (event && !eventPageCache.has(id)) eventPageCache.set(id, event);
      }
    }
  }
  return eventPageCache;
}

export function eventPageIds(now = new Date()) {
  return [...eventPages(now).keys()];
}

export function eventForPage(id: string, now = new Date()) {
  return eventPages(now).get(id);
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

/** Food regulation updates of the last year, by effective date (upcoming first, then most recent). */
export function listRegulations(now = new Date()) {
  const today = taipeiDateKey(now.toISOString());
  const items = listEvents(365, now).filter((event) => event.category === "法規更新" && event.effectiveDate);
  const upcoming = items.filter((item) => item.effectiveDate!.date > today)
    .sort((a, b) => a.effectiveDate!.date.localeCompare(b.effectiveDate!.date));
  const past = items.filter((item) => item.effectiveDate!.date <= today)
    .sort((a, b) => b.effectiveDate!.date.localeCompare(a.effectiveDate!.date));
  return { today, upcoming, past };
}

export function taipeiDateKey(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

// ---------- AI 事件報告 ----------

/**
 * Events that need an AI report, most useful first: recent events (newest and
 * highest rule-based level first), then older ones for the archive backfill.
 * An event whose report predates newly added sources is refreshed while it is within a week.
 */
export function eventsNeedingAi(now = new Date()): NewsItem[][] {
  const byKey = new Map<string, NewsItem[]>();
  // The model reads the rule-based titles: another event's AI title must never become its input.
  for (const report of reportsBeforeAi(now)) {
    const key = report.eventKey ?? report.id;
    byKey.set(key, [...(byKey.get(key) ?? []), report]);
  }
  const official = (item: NewsItem) => (item.sourceType === "國內政府" || item.sourceType === "國際機構" ? 1 : 0);
  const rank = { critical: 3, high: 2, medium: 1, low: 0 } as const;
  const pending = [...byKey.values()].filter((group) => {
    const ai = group.find((item) => item.ai)?.ai;
    if (!ai) return true;
    const fresh = now.getTime() - Date.parse(group[0].publishedAt) < 7 * DAY_MS;
    const covered = new Set(ai.sourceUrls.map(canonicalSourceUrl));
    return fresh && group.some((item) => !covered.has(item.sourceUrl));
  }).map((group) => [...group].sort((a, b) => official(b) - official(a) || b.riskScore - a.riskScore));
  const recentCutoff = now.getTime() - 30 * DAY_MS;
  return pending.sort((a, b) => {
    const recentA = Date.parse(a[0].publishedAt) >= recentCutoff ? 1 : 0;
    const recentB = Date.parse(b[0].publishedAt) >= recentCutoff ? 1 : 0;
    return recentB - recentA
      || (recentA ? rank[b[0].risk] - rank[a[0].risk] : 0)
      || b[0].publishedAt.localeCompare(a[0].publishedAt);
  });
}

function aiDir() {
  return join(dataDir(), "ai");
}

let aiCache: Map<string, AiReport> | null = null;

/** AI reports by the source URL of every report they were written from. */
export function readAiReports(): Map<string, AiReport> {
  if (aiCache) return aiCache;
  aiCache = new Map();
  let files: string[] = [];
  try { files = readdirSync(aiDir()).filter((file) => file.endsWith(".json")).sort(); } catch { files = []; }
  for (const file of files) {
    const ai = readJson<AiReport | null>(join(aiDir(), file), null);
    if (!ai) continue;
    for (const url of new Set(ai.sourceUrls.map(canonicalSourceUrl))) {
      const current = aiCache.get(url);
      if (!current || ai.generatedAt > current.generatedAt) aiCache.set(url, ai);
    }
  }
  return aiCache;
}

/** Saves an AI report as data/ai/<representative report id>.json. */
export function saveAiReport(ai: AiReport, representativeId: string) {
  mkdirSync(aiDir(), { recursive: true });
  writeJson(join(aiDir(), `${representativeId.replace(/[^\w.-]/g, "_")}.json`), ai);
  aiCache = null;
  reportsBeforeAiCache = null;
  visibleCache = null;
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
