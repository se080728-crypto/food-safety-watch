import assert from "node:assert/strict";
import test from "node:test";
import { buildArticleDetails } from "../app/crawlers/content-utils.ts";
import { buildActionItems } from "../app/data.ts";

const item = {
  id: "recall-1",
  title: "問題油品新增受影響批號並啟動回收",
  source: "測試來源",
  sourceUrl: "https://example.com/recall-1",
  sourceType: "國內政府",
  publishedAt: "2026-08-06T08:00:00+08:00",
  risk: "high",
  riskScore: 82,
  relevance: 91,
  category: "食用油／污染物",
  region: "全台灣",
  summary: "主管機關公布問題油品回收資訊，要求相關批次停止販售。",
  whyItMatters: "企業餐飲可能使用相同原料。",
  suggestedAction: "比對批號。",
  tags: ["食用油", "回收"],
  image: "",
  imageAlt: "",
};

test("article details retain additional facts beyond the short summary", () => {
  const details = buildArticleDetails(
    "主管機關公布問題油品回收資訊，要求相關批次停止販售。受影響產品包含三種規格，批號為 A101、A102 與 A103。業者須在八月十日前完成下架，消費者可持發票退貨。衛生單位將持續追查下游流向並公布更新名單。",
    item.title,
    item.summary,
  );
  assert.notEqual(details, item.summary);
  assert.match(details, /A101|八月十日|下游流向/);
  assert.ok(details.length > item.summary.length);
});

test("action guidance gives concrete steps to both company and employees", () => {
  const actions = buildActionItems(item);
  assert.ok(actions.length >= 5);
  assert.ok(actions.some((action) => action.audience === "公司／餐飲管理" && /隔離|批號|供應商/.test(action.detail)));
  assert.ok(actions.some((action) => action.audience === "員工" && /停止食用|包裝|回報/.test(action.detail)));
});
