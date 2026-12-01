import type { NewsItem } from "../data";

/** The fields the archive list needs; keeps the downloaded archive small. */
export type ArchiveEntry = Pick<NewsItem, "id" | "title" | "risk" | "publishedAt" | "source" | "sourceType" | "region" | "category" | "tags" | "reportCount" | "eventSourceCount"> & {
  sources: string[];
};

export function toArchiveEntry(item: NewsItem): ArchiveEntry {
  return {
    id: item.id,
    title: item.title,
    risk: item.risk,
    publishedAt: item.publishedAt,
    source: item.source,
    sourceType: item.sourceType,
    region: item.region,
    category: item.category,
    tags: item.tags,
    reportCount: item.reportCount,
    eventSourceCount: item.eventSourceCount,
    sources: [...new Set((item.relatedSources ?? []).map((source) => source.source))],
  };
}
