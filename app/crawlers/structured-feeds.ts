import type { NewsItem } from "../data";
import {
  buildArticleDetails,
  canonicalSourceUrl,
  chooseNewsImage,
  fetchArticleExcerpt,
  localizeTitle,
  summarizeNewsText,
  translateEnglishEntries,
} from "./content-utils";
import {
  countyFromPublisher,
  decodeEntities,
  fetchText,
  parseTfdaCountyNews,
  parseFsaAlerts,
  parseBingNewsRss,
  parseMsnJson,
  parseNewsSitemap,
  parseRss,
  parseYahooArchive,
  plainText,
  type ParsedEntry,
} from "./feed-parsers";
import { isCommentaryOnlyNews, isFoodRegulationUpdate, isPublishableFoodSafetyNews } from "./news-filter";
import { deriveEventKey, extractStructuredFacts } from "./event-intelligence";
import { assessRisk } from "./risk-model";
import { foreignRegion } from "./regions";

type FeedConfig = {
  key: string;
  name: string;
  url: string;
  additionalUrls?: string[];
  format: "rss" | "news-sitemap" | "eu-news-page" | "yahoo-archive" | "msn-json" | "tfda-county-news" | "fsa-json" | "bing-news-rss";
  sourceType: NewsItem["sourceType"];
  region: string;
  language: "zh" | "en";
  allItemsRelevant?: boolean;
  /** "regulation" feeds publish rule changes; they are kept when food-related and filed under 法規更新. */
  kind?: "news" | "regulation";
  /** How far back to accept items (default 30 days). Regulation feeds update rarely, so they look further back. */
  maxAgeDays?: number;
  /** Only keep stories about events outside Taiwan (used by the international search feeds). */
  foreignOnly?: boolean;
  /** Request timeout; government sites can be slow from GitHub's overseas machines. */
  timeoutMs?: number;
};

const FEED_REQUEST_TIMEOUT_MS = 7_000;

function bingNewsSearch(query: string) {
  // 依時間排序，避免搜尋結果都是幾個月前的熱門舊聞。
  return `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=zh-hant&cc=TW&qft=sortbydate%3d%221%22`;
}

export const structuredFeedConfigs: FeedConfig[] = [
  {
    key: "tfda-county-health-news",
    name: "縣市衛生局（食藥署彙整）",
    url: "https://www.fda.gov.tw/TC/csmnews.aspx",
    additionalUrls: ["https://www.fda.gov.tw/TC/csmnews.aspx?pn=2", "https://www.fda.gov.tw/TC/csmnews.aspx?pn=3"],
    format: "tfda-county-news",
    sourceType: "國內政府",
    region: "台灣",
    language: "zh",
    timeoutMs: 20_000,
  },
  {
    key: "tfda-food-law",
    name: "衛生福利部食品藥物管理署（食品法規）",
    url: "https://www.fda.gov.tw/TC/rssLawFood.ashx",
    format: "rss",
    sourceType: "國內政府",
    region: "台灣",
    language: "zh",
    kind: "regulation",
    maxAgeDays: 365,
  },
  {
    key: "tfda-announcements",
    name: "衛生福利部食品藥物管理署（公告）",
    url: "https://www.fda.gov.tw/TC/rssAnnouncement.ashx",
    format: "rss",
    sourceType: "國內政府",
    region: "台灣",
    language: "zh",
    kind: "regulation",
    maxAgeDays: 90,
  },
  {
    key: "taipei-health-food-safety",
    name: "臺北市政府衛生局",
    url: "https://health.gov.taipei/OpenData.aspx?SN=C1B717EC212F333F",
    format: "rss",
    sourceType: "國內政府",
    region: "臺北市",
    language: "zh",
    allItemsRelevant: true,
  },
  {
    key: "taichung-health-news",
    name: "臺中市政府衛生局",
    url: "https://www.health.taichung.gov.tw/30760/564788/rss?nodeId=26204",
    format: "rss",
    sourceType: "國內政府",
    region: "臺中市",
    language: "zh",
  },
  {
    key: "hsinchu-city-health-news",
    name: "新竹市衛生局",
    url: "https://dep.hcchb.gov.tw/MunicipalNews?websitedn=ou=hcchb,ou=ap_root,o=hccg,c=tw&language=chinese&title=%E8%A1%9B%E7%94%9F%E6%96%B0%E8%81%9E",
    format: "rss",
    sourceType: "國內政府",
    region: "新竹市",
    language: "zh",
  },
  {
    key: "afa-agriculture-news",
    name: "農業部農糧署",
    url: "https://www.afa.gov.tw/cht/index.php?act=rss&ids=307",
    format: "rss",
    sourceType: "國內政府",
    region: "台灣",
    language: "zh",
  },
  {
    key: "aphia-news",
    name: "農業部動植物防疫檢疫署",
    url: "https://www.aphia.gov.tw/api.php?func=news&format=rss",
    format: "rss",
    sourceType: "國內政府",
    region: "台灣",
    language: "zh",
  },
  {
    key: "hong-kong-cfs-food-alerts",
    name: "香港食物安全中心",
    url: "https://www.cfs.gov.hk/filemanager/foodalert/tc_chi/foodalert.xml",
    format: "rss",
    sourceType: "國際機構",
    region: "香港",
    language: "zh",
    allItemsRelevant: true,
  },
  {
    key: "us-fda-food-recalls",
    name: "U.S. Food & Drug Administration",
    url: "https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/food-safety-recalls/rss.xml",
    format: "rss",
    sourceType: "國際機構",
    region: "美國",
    language: "en",
    allItemsRelevant: true,
  },
  {
    key: "us-fda-food-outbreaks",
    name: "U.S. Food & Drug Administration",
    url: "https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/fda-outbreaks/rss.xml",
    format: "rss",
    sourceType: "國際機構",
    region: "美國",
    language: "en",
    allItemsRelevant: true,
  },
  {
    key: "uk-fsa-alerts",
    name: "UK Food Standards Agency",
    url: "https://data.food.gov.uk/food-alerts/id?_limit=30&_sort=-created",
    format: "fsa-json",
    sourceType: "國際機構",
    region: "英國",
    language: "en",
    allItemsRelevant: true,
    timeoutMs: 15_000,
  },
  {
    key: "canada-cfia-recalls",
    name: "Canadian Food Inspection Agency",
    url: "https://recalls-rappels.canada.ca/en/feed/cfia-alerts-recalls",
    format: "rss",
    sourceType: "國際機構",
    region: "加拿大",
    language: "en",
    allItemsRelevant: true,
    timeoutMs: 15_000,
  },
  {
    key: "who-news",
    name: "World Health Organization",
    url: "https://www.who.int/rss-feeds/news-english.xml",
    format: "rss",
    sourceType: "國際機構",
    region: "全球",
    language: "en",
  },
  {
    key: "eu-food-safety-news",
    name: "European Commission — Food Safety",
    url: "https://food.ec.europa.eu/food-safety_en",
    format: "eu-news-page",
    sourceType: "國際機構",
    region: "歐盟",
    language: "en",
    allItemsRelevant: true,
  },
  {
    key: "food-safety-news",
    name: "Food Safety News",
    url: "https://www.foodsafetynews.com/rss/",
    format: "rss",
    sourceType: "國際媒體",
    region: "國際",
    language: "en",
    allItemsRelevant: true,
  },
  {
    key: "setn-news",
    name: "三立新聞網",
    url: "https://www.setn.com/sitemapGoogleNews.xml",
    format: "news-sitemap",
    sourceType: "國內媒體",
    region: "台灣",
    language: "zh",
  },
  {
    key: "ebc-news",
    name: "東森新聞",
    url: "https://news.ebc.net.tw/sitemap/realtime.xml",
    format: "news-sitemap",
    sourceType: "國內媒體",
    region: "台灣",
    language: "zh",
  },
  {
    key: "cti-news",
    name: "中天新聞網",
    url: "https://ctinews.com/rss/sitemap-news.xml",
    format: "news-sitemap",
    sourceType: "國內媒體",
    region: "台灣",
    language: "zh",
  },
  {
    key: "tvbs-news",
    name: "TVBS 新聞網",
    url: "https://news.tvbs.com.tw/sitemap/news-sitemap",
    format: "news-sitemap",
    sourceType: "國內媒體",
    region: "台灣",
    language: "zh",
  },
  {
    key: "msn-taiwan-news",
    name: "MSN 新聞",
    url: "https://assets.msn.com/service/news/feed/pages/channelfeed?apikey=0QfOX3Vn51YCzitbLaRkTTBadtWpgTN8NZLW0C1SEM&market=zh-tw&ocid=Peregrine&contentType=article&query=%E9%A3%9F%E5%AE%89&queryType=search&wrapodata=false&DisableTypeSerialization=true",
    additionalUrls: [
      "https://assets.msn.com/service/news/feed/pages/channelfeed?apikey=0QfOX3Vn51YCzitbLaRkTTBadtWpgTN8NZLW0C1SEM&market=zh-tw&ocid=Peregrine&contentType=article&query=%E9%A3%9F%E5%93%81%E4%B8%AD%E6%AF%92&queryType=search&wrapodata=false&DisableTypeSerialization=true",
      "https://assets.msn.com/service/news/feed/pages/channelfeed?apikey=0QfOX3Vn51YCzitbLaRkTTBadtWpgTN8NZLW0C1SEM&market=zh-tw&ocid=Peregrine&contentType=article&query=%E9%A3%9F%E5%93%81%E5%9B%9E%E6%94%B6&queryType=search&wrapodata=false&DisableTypeSerialization=true",
    ],
    format: "msn-json",
    sourceType: "國內媒體",
    region: "台灣",
    language: "zh",
  },
  {
    key: "udn-news",
    name: "聯合新聞網",
    url: "https://udn.com/news/rssfeed",
    format: "rss",
    sourceType: "國內媒體",
    region: "台灣",
    language: "zh",
  },
  {
    key: "yahoo-taiwan-news",
    name: "Yahoo 奇摩新聞",
    url: "https://tw.news.yahoo.com/search?p=%E9%A3%9F%E5%AE%89",
    additionalUrls: [
      "https://tw.news.yahoo.com/search?p=%E9%A3%9F%E5%93%81%E4%B8%AD%E6%AF%92",
      "https://tw.news.yahoo.com/search?p=%E9%A3%9F%E5%93%81%E5%9B%9E%E6%94%B6",
    ],
    format: "yahoo-archive",
    sourceType: "國內媒體",
    region: "台灣",
    language: "zh",
  },
  {
    // 中文媒體報導的國外食安事件（日、韓、中、港、美、歐等），補足只有英文官方來源的不足。
    // 使用 Bing 新聞搜尋的 RSS（免費、不需金鑰），只保留標題寫明是國外事件的新聞。
    key: "international-food-news-zh",
    name: "中文媒體國際食安報導",
    url: bingNewsSearch("食品 召回"),
    additionalUrls: ["食安 日本", "食安 韓國", "食安 中國", "食安 香港", "食安 美國", "食安 歐洲", "食物中毒 國外", "沙門氏菌 召回", "李斯特菌 召回", "大腸桿菌 疫情", "農藥 超標 進口"]
      .map(bingNewsSearch),
    format: "bing-news-rss",
    sourceType: "國際媒體",
    region: "國際",
    language: "zh",
    foreignOnly: true,
    timeoutMs: 15_000,
  },
];

export const monitoredChannelCount = structuredFeedConfigs.length + 1;

export function absoluteUrl(link: string, base: string) {
  try {
    return new URL(link, base).toString();
  } catch {
    return link;
  }
}

function parseEuNewsPage(html: string): ParsedEntry[] {
  return [...html.matchAll(/<article\b[\s\S]*?<\/article>/gi)].flatMap((match) => {
    const block = match[0];
    const date = block.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)?.[1] ?? "";
    const titleBlock = block.match(/ecl-content-block__title[\s\S]*?<\/div>/i)?.[0] ?? "";
    const link = titleBlock.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!date || !link) return [];
    const descriptionBlock = block.match(/ecl-content-block__description[\s\S]*?<\/div>/i)?.[0] ?? "";
    return [{
      title: plainText(link[2]),
      link: decodeEntities(link[1]),
      description: plainText(descriptionBlock),
      publishedAt: date,
    }];
  });
}

const zhFoodContext = /食品|食安|食物|餐飲|餐廳|便當|餐盒|團膳|食用|油脂|食用油|蔬果|蔬菜|水果|肉品|肉類|蛋品|乳品|牛奶|水產|海鮮|冰品|泡泡冰|火鍋|生鮮|花生|堅果|果乾|穀物|雜糧|豆類|豆製品|米|麵|糕餅|麵包|零食|飲料|茶飲|調味料|醬料|罐頭|冷凍食品|即食食品|嬰兒食品/;
const zhHazard = /中毒|回收|下架|超標|污染|異物|發霉|過期|蟑螂|農藥|殘留|過敏原|沙門氏菌|諾羅|大腸桿菌|李斯特菌|病原菌|違規|停業|清消|致癌|問題油|口水油|稽查|抽驗|查核|開罰|裁罰/;
const enFoodContext = /food|foodborne|food safety|produce|poultry|meat|milk|infant formula|nutrition/i;
const enHazard = /unsafe|recall|outbreak|contamin|allergen|illness|death|listeria|salmonella|e\. coli|pesticide|cyclospora|norovirus/i;

function relevant(entry: ParsedEntry, config: FeedConfig) {
  const text = `${entry.title} ${entry.description}`;
  if (config.kind === "regulation") return isFoodRegulationUpdate(entry.title);
  if (config.foreignOnly && !foreignRegion(entry.title)) return false;
  if (/dog food|cat food|pet food|animal feed|canine|feline|milk replacer/i.test(text)) return false;
  if (!isPublishableFoodSafetyNews(entry.title, entry.description, config.sourceType)) return false;
  if (config.allItemsRelevant) return true;
  if (config.language === "zh") return zhFoodContext.test(text) && zhHazard.test(text);
  return enFoodContext.test(text) && enHazard.test(text);
}

function shouldInspectFullArticle(entry: ParsedEntry, config: FeedConfig) {
  return config.language === "zh"
    && zhHazard.test(entry.title)
    && !isCommentaryOnlyNews(entry.title, entry.description, config.sourceType);
}

function stableId(prefix: string, value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

function categoryFor(text: string) {
  if (/中毒|沙門|諾羅|大腸桿菌|李斯特|病原菌|outbreak|listeria|salmonella|e\. coli|cyclospora|norovirus/i.test(text)) return "食品中毒／微生物";
  if (/過敏原|allergen|undeclared milk|undeclared egg/i.test(text)) return "過敏原／標示";
  if (/農藥|殘留|pesticide|residue/i.test(text)) return "農藥殘留";
  if (/油脂|食用油|沙拉油|調合油|cooking oil/i.test(text)) return "食用油／污染物";
  if (/回收|下架|recall|withdraw/i.test(text)) return "產品下架／回收";
  if (/稽查|抽驗|inspection|test result/i.test(text)) return "稽查／抽驗";
  return "食品安全資訊";
}

/** Drops the repeated title and document metadata that TFDA notices start with. */
function cleanRegulationText(text: string, title: string) {
  return text
    .replace(title, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/發文日期：[^。]*。?|發文字號：[^。]*。?|附件：[^。]*。?/g, "")
    .replace(/^[\s。：:]+/, "")
    .trim();
}

function guidanceFor(category: string) {
  if (category === "法規更新") return [
    "法規修正可能改變原料規格、標示、檢驗或衛生管理要求，影響供應商資格與驗收標準。",
    "確認新規定的生效日期，請供應商提供符合新規定的文件，並更新採購規格與驗收檢核表。",
  ] as const;
  if (category.includes("中毒")) return [
    "病原菌、群聚或餐飲場所事件與大量供餐流程高度相關，需留意相同原料與製程風險。",
    "複核供餐留樣、溫度紀錄與共同飲食名冊；若出現群聚症狀，立即啟動通報與就醫流程。",
  ] as const;
  if (category.includes("過敏原")) return [
    "未揭露過敏原可能直接影響特殊飲食員工，需確認進口品與供應商規格。",
    "查核產品標示與供應商過敏原聲明，必要時暫停使用並更新菜單資訊。",
  ] as const;
  if (category.includes("回收")) return [
    "產品回收可能涉及跨區域供應鏈，企業餐飲應確認是否使用相同品牌、批號或進口商。",
    "比對品牌、批號、產地與供應商；相符品項先隔離停用，並保存進貨與庫存紀錄。",
  ] as const;
  return [
    "事件涉及食品原料、產品管理或衛生規範，可能影響企業餐飲的採購、驗收與供餐控制。",
    "確認公司採購與供餐品項是否涉及事件內容，保存比對結果並持續追蹤原始來源。",
  ] as const;
}

function tagsFor(text: string) {
  const candidates = ["食品中毒", "回收", "下架", "過敏原", "沙門氏菌", "大腸桿菌", "李斯特菌", "農藥", "污染", "餐飲", "recall", "outbreak", "allergen", "salmonella", "E. coli", "listeria"];
  return candidates.filter((tag) => text.toLowerCase().includes(tag.toLowerCase())).slice(0, 5);
}

export async function crawlStructuredFeed(config: FeedConfig): Promise<NewsItem[]> {
  const government = config.sourceType === "國內政府";
  const responses = await Promise.allSettled([config.url, ...(config.additionalUrls ?? [])].map((url) =>
    fetchText(url, { timeoutMs: config.timeoutMs ?? (government ? 15_000 : FEED_REQUEST_TIMEOUT_MS), retries: 1 })));
  const documents = responses.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  if (documents.length === 0) throw new Error(`${config.key} could not retrieve any feed`);
  const entries = [...new Map(documents.flatMap((document) => {
    if (config.format === "rss") return parseRss(document);
    if (config.format === "news-sitemap") return parseNewsSitemap(document);
    if (config.format === "eu-news-page") return parseEuNewsPage(document);
    if (config.format === "yahoo-archive") return parseYahooArchive(document);
    if (config.format === "tfda-county-news") return parseTfdaCountyNews(document);
    if (config.format === "fsa-json") return parseFsaAlerts(document);
    if (config.format === "bing-news-rss") return parseBingNewsRss(document);
    return parseMsnJson(document);
  }).map((entry) => [entry.link, entry])).values()];
  const cutoff = Date.now() - (config.maxAgeDays ?? 30) * 86_400_000;

  const matchedEntries = entries
    .filter((entry) => entry.title && entry.link && entry.publishedAt)
    .filter((entry) => {
      const timestamp = new Date(entry.publishedAt).getTime();
      return Number.isFinite(timestamp) && timestamp >= cutoff && timestamp <= Date.now() + 86_400_000;
    })
    .filter((entry) => relevant(entry, config) || shouldInspectFullArticle(entry, config));

  const enrichedEntries = await Promise.all(matchedEntries.map(async (entry) => {
    // Some pages (e.g. the European Commission) link to articles with relative paths.
    const sourceUrl = canonicalSourceUrl(absoluteUrl(entry.link, config.url).replace(/^http:/, "https:"));
    const description = await fetchArticleExcerpt(sourceUrl, entry.description);
    return { entry, sourceUrl, description };
  }));
  const enriched = enrichedEntries.filter(({ entry, description }) => relevant({
    ...entry,
    description: `${entry.description} ${description}`.trim(),
  }, config));

  const localized = config.language === "en"
    ? await translateEnglishEntries(enriched.map(({ entry, description }) => ({
      title: entry.title,
      summary: description,
    })))
    : enriched.map(({ entry, description }) => ({ title: entry.title, summary: description }));

  return enriched.map(({ entry, sourceUrl, description }, index) => {
      const text = `${entry.title} ${description}`;
      const category = config.kind === "regulation" ? "法規更新" : categoryFor(text);
      const { relevance, riskScore, risk, breakdown: riskBreakdown } = assessRisk({ title: entry.title, text, sourceType: config.sourceType, category });
      const [image, imageAlt] = chooseNewsImage(category, sourceUrl);
      const [whyItMatters, suggestedAction] = guidanceFor(category);
      const localizedTitle = config.language === "en"
        ? localizeTitle(localized[index]?.title ?? "", `${entry.title} ${description}`)
        : { title: localized[index]?.title || entry.title, fallback: false };
      const title = localizedTitle.title;
      const summarySource = localized[index]?.summary || description;
      const summary = config.kind === "regulation" && cleanRegulationText(summarySource, title).length < 35
        ? `食藥署發布食品法規更新：${/「/.test(title) ? title.replace(/[。.]$/, "") : `「${title}」`}。條文內容、適用對象與生效日期請以原始公告為準。`
        : summarizeNewsText(config.kind === "regulation" ? cleanRegulationText(summarySource, title) : summarySource, title);
      const regulationText = config.kind === "regulation" ? cleanRegulationText(summarySource, title) : "";
      const details = config.kind === "regulation" && regulationText.length < 100
        ? summary
        : buildArticleDetails(config.kind === "regulation" ? regulationText : summarySource, title, summary);
      const facts = extractStructuredFacts(`${title} ${summary} ${details}`);
      const eventKey = deriveEventKey({ title, summary, details, region: config.region, category }, facts);
      return {
        id: stableId(config.key, sourceUrl),
        title,
        source: entry.publisher || config.name,
        sourceUrl,
        sourceType: config.sourceType,
        publishedAt: new Date(entry.publishedAt).toISOString(),
        risk,
        riskScore,
        relevance,
        category,
        region: (entry.publisher && countyFromPublisher(entry.publisher))
          || (config.sourceType === "國內媒體" || config.foreignOnly ? foreignRegion(title) : null)
          || config.region,
        summary,
        details,
        titleIsFallback: localizedTitle.fallback,
        eventKey,
        facts,
        riskBreakdown,
        whyItMatters,
        suggestedAction,
        tags: tagsFor(text),
        image,
        imageAlt,
      };
    });
}
