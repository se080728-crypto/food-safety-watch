// 內容品質評分：用 eval/*-gold.json 量測篩選與事件合併的表現。
// 執行：node eval/run-eval.mjs
import { readFileSync } from "node:fs";
import { isPublishableFoodSafetyNews } from "../app/crawlers/news-filter.ts";
import { groupNewsEvents } from "../app/data.ts";
import { extractStructuredFacts } from "../app/crawlers/event-intelligence.ts";
import { clusterEventKeys } from "../app/crawlers/event-clustering.ts";

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const snapshot = load("../handover-data/public-site-snapshot.json").items;
const byId = new Map(snapshot.map((item) => [item.id, item]));
const pct = (n, d) => `${n}/${d} (${d ? Math.round((n / d) * 100) : 0}%)`;

// 1. 相關性篩選
const relevance = load("./relevance-gold.json").items;
let keepKept = 0, keepTotal = 0, dropRemoved = 0, dropTotal = 0;
const wronglyKept = [], wronglyRemoved = [];
for (const gold of relevance) {
  if (gold.label === "borderline") continue;
  const item = byId.get(gold.id);
  const kept = isPublishableFoodSafetyNews(item.title, item.summary, item.sourceType);
  if (gold.label === "keep") { keepTotal += 1; if (kept) keepKept += 1; else wronglyRemoved.push(item.title); }
  else { dropTotal += 1; if (!kept) dropRemoved += 1; else wronglyKept.push(item.title); }
}
console.log("【相關性篩選】");
console.log(`  應保留且保留：${pct(keepKept, keepTotal)}`);
console.log(`  應排除且排除：${pct(dropRemoved, dropTotal)}`);
if (process.argv.includes("--verbose")) {
  console.log("  誤刪：", wronglyRemoved);
  console.log("  漏網：", wronglyKept);
}

// 2. 事件合併：把快照中每個事件當成一則報導重新分組
const rawReports = snapshot.map((item) => ({ ...item, relatedSources: undefined }));
const clusterKeys = clusterEventKeys(rawReports);
const reports = rawReports.map((item, index) => ({ ...item, eventKey: clusterKeys[index] }));
const groups = groupNewsEvents(reports);
const groupOf = new Map();
for (const group of groups) for (const source of group.relatedSources) groupOf.set(source.sourceUrl, group.eventKey);
const pairs = load("./dedupe-gold.json").pairs;
let sameMerged = 0, sameTotal = 0, diffMerged = 0, diffTotal = 0;
for (const pair of pairs) {
  const merged = groupOf.get(byId.get(pair.a).sourceUrl) === groupOf.get(byId.get(pair.b).sourceUrl);
  if (pair.sameEvent) { sameTotal += 1; if (merged) sameMerged += 1; }
  else { diffTotal += 1; if (merged) diffMerged += 1; }
}
console.log("【事件合併】");
console.log(`  同一事件有合併：${pct(sameMerged, sameTotal)}`);
console.log(`  不同事件被誤併：${pct(diffMerged, diffTotal)}`);
console.log(`  ${snapshot.length} 個事件 → ${groups.length} 個`);
console.log(`  最大事件含 ${Math.max(...groups.map((g) => g.reportCount))} 則報導`);

// 3. 結構化抽取：檢驗項目名稱是否抓到句子片段
let badAnalytes = 0, totalAnalytes = 0;
for (const item of snapshot) {
  const facts = extractStructuredFacts(`${item.title} ${item.summary} ${item.details ?? ""}`);
  for (const result of facts.testResults) {
    totalAnalytes += 1;
    if (/超過|高於|低於|規定|容許|標準|也|分別|則|其中|含量/.test(result.analyte)) badAnalytes += 1;
  }
}
console.log("【檢驗值抽取】");
console.log(`  檢驗項目名稱錯誤：${pct(badAnalytes, totalAnalytes)}`);
