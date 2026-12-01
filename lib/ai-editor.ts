/**
 * AI 事件報告：讀同一事件的各篇原文，用自己的話寫成完整的繁中事件報告，
 * 並判讀危害嚴重度（S）、供應鏈關聯（E）與事件狀態，交給 risk-model 的矩陣決定處置等級。
 *
 * 只在設定了 ANTHROPIC_API_KEY 時執行；沒有金鑰時網站照常使用規則版內容。
 * 原文只在執行當下讀取、不會存檔；存下來的只有 AI 重新撰寫的報告。
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { AiReport, NewsItem } from "../app/data";
import { fetchArticleExcerpt } from "../app/crawlers/content-utils";

/** Model to use; set ANTHROPIC_MODEL in the workflow to change it. */
export const AI_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const AI_EFFORT = (process.env.ANTHROPIC_EFFORT || "low") as "low" | "medium" | "high";
const MAX_SOURCE_CHARS = 6_000;
const MAX_SOURCES = 4;

const reportSchema = z.object({
  isFoodSafetyEvent: z.boolean().describe("是否為具體的食品安全事件、官方處置或食品法規更新"),
  title: z.string().describe("準確、具體的繁體中文標題，40 字以內，含品牌、品項或地點等關鍵資訊"),
  summary: z.string().describe("2 到 3 句、120 字以內的重點摘要"),
  sections: z.array(z.object({ heading: z.string(), body: z.string() })).describe("完整事件報告的段落"),
  severity: z.number().int().min(0).max(4),
  severityReason: z.string().describe("一句話說明嚴重度判斷依據"),
  exposure: z.number().int().min(0).max(3),
  exposureReason: z.string().describe("一句話說明供應鏈關聯判斷依據"),
  status: z.enum(["official_confirmed", "official_investigating", "media_report", "follow_up", "routine_pass", "regulation", "commentary"]),
  facts: z.object({
    products: z.array(z.string()),
    brands: z.array(z.string()),
    batchNumbers: z.array(z.string()),
    expiryDates: z.array(z.string()),
    testResults: z.array(z.object({ analyte: z.string(), value: z.string(), unit: z.string(), limit: z.string().optional() })),
    locations: z.array(z.string()),
  }),
  actions: z.array(z.object({
    audience: z.enum(["採購", "餐廳／團膳", "職安／員工"]),
    title: z.string(),
    detail: z.string(),
  })).describe("2 到 4 項針對這起事件的具體行動"),
});

const SYSTEM_PROMPT = `你是一家企業的食品安全編輯，讀者是公司的採購、員工餐廳／團膳管理與職安人員。你會收到同一起食安事件的一篇或多篇原始報導，請完成兩件事。

一、撰寫事件報告（繁體中文）
- 用你自己的話重新撰寫，不要照抄原文句子；引用原文時每段不超過 15 個字。
- 只寫來源中有的事實，不要推測或補充來源沒有的數字、品牌、批號。來源未提及的資訊就寫「來源未提及」。
- 多篇來源說法不一致時，指出差異並註明出處媒體。
- sections 依序使用這些標題（不適用的段落可省略）：事件經過、涉及產品與範圍、檢驗結果與官方處置、健康風險、對企業供餐的影響。
- 全文約 500 到 1,000 字，段落清楚，不要使用 Markdown 符號。
- title 要具體、準確，避免「最新進度」「宣布回收」這類空泛字眼。國外事件請在標題標明國家。

二、判讀風險（站在公司把關食品安全的角度）
severity（危害嚴重度）：
4＝可能致死或重症：肉毒桿菌、李斯特菌、出血性大腸桿菌、有毒植物或菇類、甲醇、已有死亡或重症住院。
3＝急性健康危害：沙門氏菌、諾羅病毒等食物中毒、群聚腸胃症狀、未標示過敏原、玻璃或金屬異物。
2＝化學或長期風險：苯駢芘、戴奧辛、重金屬、黃麴毒素、農藥或動物用藥超標、違法添加物、溶出物超標。
1＝品質、標示或衛生問題：過期、標示不符、環境衛生缺失、一般異物、衛生指標菌超標。
0＝沒有具體危害：抽驗全數合格、政策、研究、法規更新。
exposure（這批產品出現在台灣企業供餐供應鏈的可能性）：
3＝已在國內市場流通，屬於常用餐飲原料或餐盒團膳，且範圍廣（全台、多家通路、下游業者、團膳業者）。
2＝國內市場的同類品項或相同供餐型態，但範圍有限或未明（單一縣市、單一店家的團膳、學校午餐）。
1＝間接關聯：邊境攔截未進入市面但同進口商其他批次需留意、國外事件但台灣有進口同類產品、零售小眾商品。
0＝國外事件且未進入台灣、或官方表示未輸入、未流入市面。
status：official_confirmed（官方已公布或檢驗確認）、official_investigating（官方調查中）、media_report（媒體或網路爆料，尚未證實）、follow_up（司法判決、起訴、求償等後續）、routine_pass（例行抽驗全數合格）、regulation（法規公告或修正）、commentary（政策討論、評論、產業動態或宣導，沒有新的具體事件）。
isFoodSafetyEvent：與食品無關（藥品、化妝品、資源回收、旅遊等）、純衛教或生活建議、評論或政治攻防、業配宣傳時為 false。

三、行動建議
actions 寫 2 到 4 項，針對這起事件，具體說明公司今天可以做什麼，例如要比對的品牌與批號、要詢問供應商的問題、要檢查的紀錄。不要寫放諸四海皆準的空話。`;

function sourceBlock(report: NewsItem, text: string, index: number) {
  return `【來源 ${index + 1}】${report.source}（${report.sourceType}）
發布時間：${report.publishedAt}
原文網址：${report.sourceUrl}
標題：${report.title}
內容：
${text}`;
}

let client: Anthropic | null = null;

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Writes the incident report for one event from its member reports (representative first). */
export async function writeIncidentReport(reports: NewsItem[]): Promise<AiReport | null> {
  client ??= new Anthropic();
  const chosen = reports.slice(0, MAX_SOURCES);
  const texts = await Promise.all(chosen.map(async (report) => {
    const fallback = `${report.summary} ${report.details ?? ""}`;
    const text = await fetchArticleExcerpt(report.sourceUrl, fallback);
    return (text.length > fallback.length ? text : fallback).slice(0, MAX_SOURCE_CHARS);
  }));
  const userContent = chosen.map((report, index) => sourceBlock(report, texts[index], index)).join("\n\n");

  // Server-side refusal fallback is not available on Haiku models.
  const useFallbacks = !/haiku/.test(AI_MODEL);
  const response = await client.beta.messages.parse({
    model: AI_MODEL,
    max_tokens: 16000,
    ...(useFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userContent }],
    output_config: { effort: AI_EFFORT, format: betaZodOutputFormat(reportSchema) },
  });

  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
    console.warn(`  AI skipped ${chosen[0].id}: stop_reason=${response.stop_reason}`);
    return null;
  }
  const parsed = response.parsed_output;
  if (!parsed) return null;

  return {
    ...parsed,
    severity: parsed.severity as AiReport["severity"],
    exposure: parsed.exposure as AiReport["exposure"],
    model: response.model,
    generatedAt: new Date().toISOString(),
    sourceUrls: reports.map((report) => report.sourceUrl),
  };
}
