import assert from "node:assert/strict";
import test from "node:test";
import { eventForPage, eventPageIds, listEvents, listReports } from "../lib/store.ts";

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

test("each AI report describes only one event, and no article is listed twice", () => {
  const reports = listReports();
  const eventsOfAi = new Map();
  for (const report of reports) {
    if (report.ai) eventsOfAi.set(report.ai, (eventsOfAi.get(report.ai) ?? new Set()).add(report.eventKey));
  }
  const mixed = [...eventsOfAi].filter(([, events]) => events.size > 1).map(([ai]) => ai.title);
  assert.deepEqual(mixed, [], "AI 報告混了不同事件");
  const internal = reports.filter((report) => report.sourceUrl.includes("rsams-drupal-nginx"));
  assert.deepEqual(internal.map((report) => report.id), [], "加拿大召回仍有內部網址");
});
