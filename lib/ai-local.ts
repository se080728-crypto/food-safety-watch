/**
 * 免費版 AI 事件報告：在 GitHub Actions 的機器上用 llama.cpp 執行開源模型
 * （預設 Qwen3-4B-Instruct-2507），不需要帳號、金鑰或付費。
 *
 * 模型透過 llama-server 的 OpenAI 相容端點呼叫，並以 JSON Schema 限制輸出格式。
 * 原文只在執行當下讀取、不存檔；存下來的只有模型重新撰寫的報告。
 * 處置等級仍由規則判斷（小模型的風險判讀不夠穩定），但會使用模型寫出的標題與摘要。
 */
import { z } from "zod";
import type { AiReport, NewsItem } from "../app/data";
import { fetchArticleExcerpt } from "../app/crawlers/content-utils";

const SERVER_URL = (process.env.LOCAL_LLM_URL || "http://127.0.0.1:8080").replace(/\/$/, "");
export const LOCAL_MODEL = process.env.LOCAL_LLM_MODEL || "Qwen3-4B-Instruct-2507";
const MAX_SOURCES = 3;
// Small CPU models read slowly; keep the input short enough to answer within a couple of minutes.
const MAX_CHARS_PER_SOURCE = 1_400;
const REQUEST_TIMEOUT_MS = 8 * 60_000;

const reportSchema = z.object({
  title: z.string().min(6).max(60),
  summary: z.string().min(20).max(200),
  sections: z.array(z.object({ heading: z.string().min(2).max(20), body: z.string().min(20).max(600) })).min(3).max(5),
  facts: z.object({
    products: z.array(z.string()).max(8),
    brands: z.array(z.string()).max(6),
    batchNumbers: z.array(z.string()).max(6),
    expiryDates: z.array(z.string()).max(6),
    locations: z.array(z.string()).max(6),
  }),
  actions: z.array(z.object({
    audience: z.enum(["採購", "餐廳／團膳", "職安／員工"]),
    title: z.string().min(2).max(30),
    detail: z.string().min(10).max(160),
  })).min(2).max(4),
});

const SYSTEM_PROMPT = `你是企業的食品安全編輯，讀者是公司的採購、員工餐廳與職安人員。根據使用者提供的原始報導，用繁體中文寫一份事件報告，只輸出 JSON。

規則：
1. 用自己的話重新撰寫，不要整句照抄原文。
2. 只寫來源有提到的事實，不要編造數字、品牌、批號或日期；來源沒提到就寫「來源未提及」。
3. title：40 字內，具體寫出品項、問題與地點，國外事件標明國家。
4. summary：2 句、100 字內的重點。
5. sections：依序使用這些標題，每段 80 到 250 字：
   「事件經過」「涉及產品與範圍」「檢驗結果與官方處置」「對企業供餐的影響」。
6. facts：列出來源中明確出現的品項、品牌、批號、有效日期、地區，沒有就給空陣列。
7. actions：2 到 4 項公司今天可以做的具體行動，寫出要比對的品項或要詢問供應商的內容。`;

function sourceBlock(report: NewsItem, text: string, index: number) {
  return `【來源 ${index + 1}】${report.source}，${report.publishedAt.slice(0, 10)}
標題：${report.title}
內容：${text}`;
}

/** Checks that llama-server is up. */
export async function localModelReady() {
  try {
    const response = await fetch(`${SERVER_URL}/health`);
    return response.ok;
  } catch {
    return false;
  }
}

/** Writes the incident report for one event from its member reports (representative first). */
export async function writeLocalIncidentReport(reports: NewsItem[]): Promise<AiReport | null> {
  const chosen = reports.slice(0, MAX_SOURCES);
  const texts = await Promise.all(chosen.map(async (report) => {
    const fallback = `${report.summary} ${report.details ?? ""}`;
    const text = await fetchArticleExcerpt(report.sourceUrl, fallback);
    return (text.length > fallback.length ? text : fallback)
      .replace(/將\s*Yahoo\s*設為首選來源[^。]*?報導/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_CHARS_PER_SOURCE);
  }));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let content = "";
  try {
    const response = await fetch(`${SERVER_URL}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: chosen.map((report, index) => sourceBlock(report, texts[index], index)).join("\n\n") },
        ],
        temperature: 0.3,
        max_tokens: 2_000,
        response_format: {
          type: "json_schema",
          json_schema: { name: "incident_report", strict: true, schema: z.toJSONSchema(reportSchema) },
        },
      }),
    });
    if (!response.ok) throw new Error(`llama-server returned ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string }; finish_reason?: string }> };
    const choice = payload.choices?.[0];
    if (choice?.finish_reason === "length") return null;
    content = choice?.message?.content ?? "";
  } finally {
    clearTimeout(timeout);
  }

  let json: unknown;
  try { json = JSON.parse(content); } catch { return null; }
  const parsed = reportSchema.safeParse(json);
  if (!parsed.success) return null;
  const report = parsed.data;

  // Guard against invented details: keep only facts that appear in the source text.
  const sourceText = `${chosen.map((item) => item.title).join(" ")} ${texts.join(" ")}`;
  const grounded = (values: string[]) => values.filter((value) => value.length > 0 && sourceText.includes(value));

  return {
    model: LOCAL_MODEL,
    generatedAt: new Date().toISOString(),
    sourceUrls: reports.map((item) => item.sourceUrl),
    title: report.title.trim(),
    summary: report.summary.trim(),
    sections: report.sections.map((section) => ({ heading: section.heading.trim(), body: section.body.trim() })),
    facts: {
      products: grounded(report.facts.products),
      brands: grounded(report.facts.brands),
      batchNumbers: grounded(report.facts.batchNumbers),
      expiryDates: grounded(report.facts.expiryDates),
      testResults: [],
      locations: grounded(report.facts.locations),
    },
    actions: report.actions,
  };
}
