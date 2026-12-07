import assert from "node:assert/strict";
import test from "node:test";
import { eventForPage, eventPageIds, listEvents } from "../lib/store.ts";

test("every event the site lists has an article page", () => {
  const pages = new Set(eventPageIds());
  for (const days of [7, 30, 90]) {
    const missing = listEvents(days).filter((event) => !pages.has(event.id));
    assert.deepEqual(missing.map((event) => `${event.id} ${event.title}`), [], `近 ${days} 天的連結沒有對應頁面`);
  }
});

test("a page linked from a short window shows the full event", () => {
  for (const event of listEvents(30)) {
    const page = eventForPage(event.id);
    assert.ok(page, event.id);
    assert.ok((page.relatedSources ?? []).some((source) => source.sourceUrl === event.sourceUrl), `${event.id} 的頁面沒有包含這則報導`);
  }
});
