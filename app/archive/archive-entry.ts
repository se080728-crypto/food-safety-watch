import type { NewsItem } from "../data";

/** The fields the archive list needs; keeps the downloaded archive small. */
export type ArchiveEntry = Pick<NewsItem, "id" | "title" | "risk" | "riskScore" | "publishedAt" | "source" | "sourceUrl" | "sourceType" | "region" | "category" | "tags" | "reportCount" | "eventSourceCount"> & {
  sources: string[];
};

export function toArchiveEntry(item: NewsItem): ArchiveEntry {
  return {
    id: item.id,
    title: item.title,
    risk: item.risk,
    riskScore: item.riskScore,
    publishedAt: item.publishedAt,
    source: item.source,
    sourceUrl: item.sourceUrl,
    sourceType: item.sourceType,
    region: item.region,
    category: item.category,
    tags: item.tags,
    reportCount: item.reportCount,
    eventSourceCount: item.eventSourceCount,
    sources: [...new Set((item.relatedSources ?? []).map((source) => source.source))],
  };
}

const csvColumns: Array<[string, (entry: ArchiveEntry, pageUrl: (id: string) => string) => string | number]> = [
  ["發布時間", (entry) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", dateStyle: "short", timeStyle: "short" }).format(new Date(entry.publishedAt))],
  ["處置等級", (entry) => ({ critical: "立即處置", high: "今日查核", medium: "持續追蹤", low: "資訊參考" })[entry.risk]],
  ["分數", (entry) => entry.riskScore],
  ["標題", (entry) => entry.title],
  ["分類", (entry) => entry.category],
  ["地區", (entry) => entry.region],
  ["來源類型", (entry) => entry.sourceType],
  ["報導數", (entry) => entry.reportCount ?? 1],
  ["來源", (entry) => (entry.sources.length ? entry.sources : [entry.source]).join("、")],
  ["原文網址", (entry) => entry.sourceUrl],
  ["事件頁", (entry, pageUrl) => pageUrl(entry.id)],
];

function csvCell(value: string | number) {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV with a UTF-8 byte order mark so Excel opens the Chinese text correctly. */
export function toCsv(entries: ArchiveEntry[], pageUrl: (id: string) => string) {
  const rows = [csvColumns.map(([header]) => header), ...entries.map((entry) => csvColumns.map(([, value]) => value(entry, pageUrl)))];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
