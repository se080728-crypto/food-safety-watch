import type { NewsItem } from "../data";
import { buildArticleDetails, chooseNewsImage, fetchArticleExcerpt, summarizeNewsText } from "./content-utils";
import { deriveEventKey, extractStructuredFacts } from "./event-intelligence";
import { assessRisk } from "./risk-model";

const RSS_URL = "https://www.fda.gov.tw/Tc/rssNews.ashx";
const RSS_REQUEST_TIMEOUT_MS = 7_000;
const foodKeywords = [
  "食品", "食安", "餐飲", "食用", "油脂", "食用油", "沙拉油", "調合油",
  "農藥", "殘留", "蔬果", "肉品", "蛋品", "乳品", "水產", "過敏原",
  "中毒", "污染", "回收", "下架", "產品流向", "抽驗", "稽查", "原料",
];

type RssItem = { title: string; link: string; description: string; pubDate: string };

function decodeEntities(value: string) {
  const entities: Record<string, string> = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ",
  };
  return value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name: string) => entities[name.toLowerCase()] ?? match);
}

function tagValue(block: string, tag: string) {
  const match = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
  return match?.[1]?.trim() ?? "";
}

function plainText(value: string) {
  let text = decodeEntities(value);
  text = text.replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "");
  text = decodeEntities(text);
  return text
    .replace(/<br\s*\/?\s*>/gi, "。")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/。+/g, "。")
    .trim();
}

function parseRss(xml: string): RssItem[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((match) => ({
    title: plainText(tagValue(match[1], "title")),
    link: decodeEntities(tagValue(match[1], "link")),
    description: plainText(tagValue(match[1], "description")),
    pubDate: plainText(tagValue(match[1], "pubDate")),
  }));
}

function cleanArticleUrl(raw: string) {
  const url = new URL(raw.replace(/^http:/, "https:"));
  url.searchParams.delete("utm_source");
  url.searchParams.delete("utm_medium");
  url.searchParams.delete("utm_campaign");
  return url.toString();
}

function articleId(url: string) {
  const sourceId = new URL(url).searchParams.get("id") ?? crypto.randomUUID();
  return `tfda-${sourceId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function categoryFor(text: string) {
  if (/中毒|沙門氏菌|諾羅|大腸桿菌|病原菌/.test(text)) return "食品中毒／微生物";
  if (/過敏原|未標示.*奶|未標示.*蛋/.test(text)) return "過敏原／標示";
  if (/農藥|殘留/.test(text)) return "農藥殘留";
  if (/油脂|食用油|沙拉油|調合油|苯.*駢芘/.test(text)) return "食用油／污染物";
  if (/下架|回收|流向/.test(text)) return "產品下架／回收";
  if (/稽查|抽驗/.test(text)) return "稽查／抽驗";
  return "食品安全資訊";
}

function guidanceFor(category: string) {
  if (category.includes("食用油")) return {
    why: "食用油是員工餐廳、團膳與食品加工常用原料；若涉及超標、下架或供應流向，需優先比對供應商與庫存批號。",
    action: "比對油品品牌、製造批號與供應商公告；疑似品項先隔離停用，並保存進貨及庫存紀錄。",
  };
  if (category.includes("中毒")) return {
    why: "群聚中毒、致病菌與餐飲場所事件和大量供餐流程高度相關，可能影響共同用餐員工。",
    action: "複核供餐留樣、溫度紀錄與共同飲食名冊；若出現群聚症狀，立即啟動通報及就醫流程。",
  };
  if (category.includes("過敏原")) return {
    why: "未揭露過敏原會直接影響菜單標示與特殊飲食員工，需確認供應商規格是否一致。",
    action: "查核品項標示與供應商過敏原聲明，必要時更新菜單資訊並通知供餐人員。",
  };
  return {
    why: "事件涉及食品原料、產品管理或衛生規範，可能影響企業餐飲的採購、驗收與供餐控制。",
    action: "確認公司採購與供餐品項是否涉及公告內容，保存比對結果並持續追蹤官方更新。",
  };
}

export async function crawlTfda(): Promise<NewsItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RSS_REQUEST_TIMEOUT_MS);
  let xml: string;
  try {
    const response = await fetch(RSS_URL, {
      headers: { "User-Agent": "FoodSafetyWatch/1.0 (+https://food-safety-watch-tw.se080728.chatgpt.site)" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`TFDA RSS returned ${response.status}`);
    xml = await response.text();
  } finally {
    clearTimeout(timeout);
  }
  const cutoff = Date.now() - 30 * 86_400_000;

  const matchedItems = parseRss(xml)
    .filter((item) => item.title && item.link && new Date(item.pubDate).getTime() >= cutoff)
    .filter((item) => foodKeywords.some((keyword) => `${item.title} ${item.description}`.includes(keyword)));

  return Promise.all(matchedItems.map(async (item) => {
      const sourceUrl = cleanArticleUrl(item.link);
      const description = await fetchArticleExcerpt(sourceUrl, item.description);
      const combined = `${item.title} ${description}`;
      const category = categoryFor(combined);
      const { relevance, riskScore, risk, breakdown: riskBreakdown } = assessRisk({ title: item.title, text: combined, sourceType: "國內政府", category });
      const [image, imageAlt] = chooseNewsImage(category, sourceUrl);
      const guidance = guidanceFor(category);
      const tags = foodKeywords.filter((keyword) => combined.includes(keyword)).slice(0, 5);
      const summary = summarizeNewsText(description, item.title);
      const details = buildArticleDetails(description, item.title, summary);
      const facts = extractStructuredFacts(`${item.title} ${summary} ${details}`);
      const eventKey = deriveEventKey({ title: item.title, summary, details, region: "全台灣", category }, facts);
      return {
        id: articleId(sourceUrl),
        title: item.title,
        source: "衛生福利部食品藥物管理署",
        sourceUrl,
        sourceType: "國內政府" as const,
        publishedAt: new Date(item.pubDate).toISOString(),
        risk,
        riskScore,
        relevance,
        category,
        region: "全台灣",
        summary,
        details,
        eventKey,
        facts,
        riskBreakdown,
        whyItMatters: guidance.why,
        suggestedAction: guidance.action,
        tags,
        image,
        imageAlt,
      };
    }));
}
