// 由公開快照重新產生事件合併用的「常見標題字詞」頻率表，寫回 app/crawlers/event-clustering.ts。
// 執行：node scripts/build-title-bigram-df.mjs handover-data/public-site-snapshot.json
import { readFileSync, writeFileSync } from "node:fs";
import { titleBigrams } from "../app/crawlers/event-clustering.ts";

const [input = "handover-data/public-site-snapshot.json"] = process.argv.slice(2);
const items = JSON.parse(readFileSync(input, "utf8")).items;
const df = new Map();
for (const item of items) for (const bigram of titleBigrams(item.title)) df.set(bigram, (df.get(bigram) ?? 0) + 1);
const common = Object.fromEntries([...df.entries()].filter(([, count]) => count >= 5).sort((a, b) => b[1] - a[1]));
const target = new URL("../app/crawlers/event-clustering.ts", import.meta.url);
const source = readFileSync(target, "utf8");
const block = `// <generated:title-bigram-df>
const titleCorpusSize = ${items.length};
const commonTitleBigrams: Record<string, number> = ${JSON.stringify(common)};
// </generated:title-bigram-df>`;
writeFileSync(target, source.replace(/\/\/ <generated:title-bigram-df>[\s\S]*?\/\/ <\/generated:title-bigram-df>/, block));
console.log(`wrote ${Object.keys(common).length} bigrams`);
