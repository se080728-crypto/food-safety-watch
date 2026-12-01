/**
 * 一次性匯入：把舊網站（OpenAI Sites）的公開資料快照轉成 data/ 底下的 JSON。
 *
 *   npx tsx scripts/import-handover.ts handover-data/public-site-snapshot.json handover-data/daily-summaries.json
 *
 * 快照中每個事件有一則代表報導與多個相關來源；相關來源沒有各自的摘要，
 * 因此沿用代表報導的文字，只換上各自的來源、網址與時間。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildDailyNewsSummary, type NewsItem } from "../app/data";
import { listReports, readReports, taipeiDateKey, writeReports, type StoredReport } from "../lib/store";

type SnapshotEvent = NewsItem & { relatedSources?: NewsItem["relatedSources"] };

function stableId(prefix: string, value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

const [snapshotPath = "handover-data/public-site-snapshot.json", summariesPath = "handover-data/daily-summaries.json"] = process.argv.slice(2);
const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8")) as { exportedAt: string; items: SnapshotEvent[] };
const fetchedAt = snapshot.exportedAt;

const reports = new Map(readReports().map((report) => [report.sourceUrl, report]));
let added = 0;
for (const event of snapshot.items) {
  const { relatedSources = [], eventSourceCount: _count, reportCount: _reports, ...base } = event;
  void _count; void _reports;
  const sources = relatedSources.length > 0
    ? relatedSources
    : [{ source: event.source, sourceUrl: event.sourceUrl, publishedAt: event.publishedAt, sourceType: event.sourceType }];
  for (const source of sources) {
    if (reports.has(source.sourceUrl)) continue;
    const isRepresentative = source.sourceUrl === event.sourceUrl;
    const report: StoredReport = {
      ...base,
      id: isRepresentative ? event.id : stableId("import", source.sourceUrl),
      source: source.source,
      sourceUrl: source.sourceUrl,
      sourceType: source.sourceType,
      publishedAt: source.publishedAt,
      fetchedAt,
    };
    reports.set(source.sourceUrl, report);
    added += 1;
  }
}
writeReports([...reports.values()]);
console.log(`Imported ${added} reports from ${snapshot.items.length} events (${reports.size} reports in total).`);

// 依新的篩選與合併規則重建每日總覽，保留舊網站產生的時間。
const oldSummaries = JSON.parse(readFileSync(summariesPath, "utf8")) as { rows: Array<{ date_key: string; generated_at: string }> };
const generatedAtByDate = new Map(oldSummaries.rows.map((row) => [row.date_key, row.generated_at]));
const byDate = new Map<string, NewsItem[]>();
for (const item of listReports()) {
  const dateKey = taipeiDateKey(item.publishedAt);
  byDate.set(dateKey, [...(byDate.get(dateKey) ?? []), item]);
}
const summaries = [...new Set([...byDate.keys(), ...generatedAtByDate.keys()])]
  .sort((a, b) => b.localeCompare(a))
  .map((dateKey) => buildDailyNewsSummary(dateKey, byDate.get(dateKey) ?? [], generatedAtByDate.get(dateKey) ?? fetchedAt));
writeFileSync(join(process.cwd(), "data", "daily-summaries.json"), `${JSON.stringify(summaries, null, 1)}\n`);
console.log(`Rebuilt ${summaries.length} daily summaries.`);
