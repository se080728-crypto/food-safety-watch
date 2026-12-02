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
const MAX_CHARS_PER_SOURCE = 1_200;
const REQUEST_TIMEOUT_MS = 6 * 60_000;

// Sent to llama-server to fix the shape of the answer. It has no length limits on purpose:
// length rules turn into a huge grammar that makes CPU generation very slow.
const outputShape = {
  type: "object",
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: { heading: { type: "string" }, body: { type: "string" } },
        required: ["heading", "body"],
        additionalProperties: false,
      },
    },
    facts: {
      type: "object",
      properties: {
        products: { type: "array", items: { type: "string" } },
        brands: { type: "array", items: { type: "string" } },
        batchNumbers: { type: "array", items: { type: "string" } },
        expiryDates: { type: "array", items: { type: "string" } },
        locations: { type: "array", items: { type: "string" } },
      },
      required: ["products", "brands", "batchNumbers", "expiryDates", "locations"],
      additionalProperties: false,
    },
    actions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          audience: { type: "string", enum: ["採購", "餐廳／團膳", "職安／員工"] },
          title: { type: "string" },
          detail: { type: "string" },
        },
        required: ["audience", "title", "detail"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "summary", "sections", "facts", "actions"],
  additionalProperties: false,
} as const;

// Checked after generation: rejects empty or runaway answers.
const reportSchema = z.object({
  title: z.string().trim().min(4).max(80),
  summary: z.string().trim().min(10).max(320),
  sections: z.array(z.object({ heading: z.string().trim().min(2).max(24), body: z.string().trim().min(10).max(1200) })).min(2).max(6),
  facts: z.object({
    products: z.array(z.string()),
    brands: z.array(z.string()),
    batchNumbers: z.array(z.string()),
    expiryDates: z.array(z.string()),
    locations: z.array(z.string()),
  }),
  actions: z.array(z.object({
    audience: z.enum(["採購", "餐廳／團膳", "職安／員工"]),
    title: z.string().trim().min(2),
    detail: z.string().trim().min(2),
  })).min(1).max(5),
});

const SYSTEM_PROMPT = `你是企業的食品安全編輯，讀者是公司的採購、員工餐廳與職安人員。根據使用者提供的原始報導，用繁體中文寫一份事件報告，只輸出 JSON。

規則：
1. 用自己的話重新撰寫，不要整句照抄原文。
2. 只寫來源有提到的事實，不要編造數字、品牌、批號或日期；來源沒提到就寫「來源未提及」。
3. title：40 字內，具體寫出品項、問題與地點，國外事件標明國家。
4. summary：2 句、100 字內的重點。
5. sections：3 段，依序使用標題「事件經過」「產品範圍與官方處置」「對企業供餐的影響」，每段 80 到 180 字。
6. facts：列出來源中明確出現的品項、品牌、批號、有效日期、地區，沒有就給空陣列。
7. actions：2 到 3 項公司今天可以做的具體行動，寫出要比對的品項或要詢問供應商的內容。`;

export type GenerationStats = { promptTokens?: number; outputTokens?: number; promptPerSecond?: number; outputPerSecond?: number };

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
export async function writeLocalIncidentReport(reports: NewsItem[], stats: GenerationStats = {}): Promise<AiReport | null> {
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
        max_tokens: 1_400,
        response_format: { type: "json_schema", json_schema: { name: "incident_report", strict: true, schema: outputShape } },
      }),
    });
    if (!response.ok) throw new Error(`llama-server returned ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const payload = await response.json() as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      timings?: { prompt_n?: number; predicted_n?: number; prompt_per_second?: number; predicted_per_second?: number };
    };
    Object.assign(stats, {
      promptTokens: payload.timings?.prompt_n,
      outputTokens: payload.timings?.predicted_n,
      promptPerSecond: payload.timings?.prompt_per_second && Math.round(payload.timings.prompt_per_second),
      outputPerSecond: payload.timings?.predicted_per_second && Math.round(payload.timings.predicted_per_second * 10) / 10,
    });
    const choice = payload.choices?.[0];
    if (choice?.finish_reason === "length") throw new Error("answer was cut off (max_tokens)");
    content = choice?.message?.content ?? "";
  } finally {
    clearTimeout(timeout);
  }

  let json: unknown;
  try { json = JSON.parse(content); } catch { throw new Error("answer was not valid JSON"); }
  const parsed = reportSchema.safeParse(json);
  if (!parsed.success) throw new Error(`answer did not pass checks: ${parsed.error.issues.slice(0, 2).map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}`);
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
    // The model sometimes writes a whole sentence as the action title: keep its first clause as the title.
    actions: report.actions.map((action) => {
      if (action.title.length <= 24) return action;
      const [head, ...rest] = action.title.split(/[，。；]/);
      const title = head.length <= 24 ? head : `${head.slice(0, 22)}…`;
      return { ...action, title, detail: [rest.join("，"), action.detail].filter(Boolean).join(" ").replace(/^[，。\s]+/, "") || action.title };
    }),
  };
}
