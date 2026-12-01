import assert from "node:assert/strict";
import test from "node:test";
import { buildDailyNewsSummary } from "../app/data.ts";

function news(overrides) {
  return {
    id: "event-1",
    title: "餐盒疑受沙門氏菌污染並啟動回收",
    source: "衛生局",
    sourceUrl: "https://example.com/event-1",
    sourceType: "國內政府",
    publishedAt: "2026-08-06T10:00:00+08:00",
    risk: "high",
    riskScore: 80,
    relevance: 92,
    category: "食品中毒／微生物",
    region: "臺北市",
    summary: "相關餐盒已回收。",
    whyItMatters: "涉及共同供餐。",
    suggestedAction: "保存留樣。",
    tags: ["食品中毒"],
    image: "",
    imageAlt: "",
    ...overrides,
  };
}

test("daily summary ranks risks and produces actionable overview", () => {
  const summary = buildDailyNewsSummary("2026-08-06", [
    news({}),
    news({ id: "event-2", sourceUrl: "https://example.com/event-2", source: "FDA", risk: "medium", riskScore: 58, category: "過敏原／標示", title: "進口食品未標示牛奶過敏原" }),
  ], "2026-08-06T09:05:00.000Z");

  assert.equal(summary.articleCount, 2);
  assert.equal(summary.highRiskCount, 1);
  assert.equal(summary.sourceCount, 2);
  assert.equal(summary.highlights[0].id, "event-1");
  assert.match(summary.overview, /2 個食安事件、2 則來源報導/);
  assert.ok(summary.actions.length >= 2);
});

test("daily summary still records a completed quiet day", () => {
  const summary = buildDailyNewsSummary("2026-08-05", []);
  assert.equal(summary.articleCount, 0);
  assert.match(summary.headline, /未見新增/);
  assert.ok(summary.actions.length >= 2);
});
