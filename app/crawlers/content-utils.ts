type LocalizedEntry = { title: string; summary: string };

const USER_AGENT = "FoodSafetyWatch/1.0 (+https://food-safety-watch-tw.se080728.chatgpt.site)";

/**
 * The public address of a source article. The Canadian recall feed sometimes links to its
 * internal server (rsams-drupal-nginx) instead of recalls-rappels.canada.ca, which stored the
 * same recall twice and gave readers a link that does not open.
 */
export function canonicalSourceUrl(url: string) {
  return url.replace(/^https?:\/\/rsams-drupal-nginx\//i, "https://recalls-rappels.canada.ca/");
}

function decodeEntities(value: string) {
  const entities: Record<string, string> = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ", mu: "μ", micro: "µ",
  };
  return value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name: string) => entities[name.toLowerCase()] ?? match);
}

function cleanText(value: string) {
  return decodeEntities(value)
    .replace(/\\[nrt]/g, " ")
    .replace(/\\u([0-9a-f]{4})/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/<br\s*\/?\s*>/gi, "。")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/。{2,}/g, "。")
    .trim();
}

function attr(tag: string, name: string) {
  return tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, "i"))?.[1] ?? "";
}

function metaDescription(html: string) {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const key = (attr(tag, "name") || attr(tag, "property")).toLowerCase();
    if (["description", "og:description", "twitter:description"].includes(key)) {
      const content = cleanText(attr(tag, "content"));
      if (content.length >= 45) return content;
    }
  }
  return "";
}

function jsonLdArticleBody(html: string) {
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = match[1].trim();
    try {
      const root = JSON.parse(raw) as unknown;
      const queue: unknown[] = [root];
      while (queue.length) {
        const value = queue.shift();
        if (Array.isArray(value)) queue.push(...value);
        else if (value && typeof value === "object") {
          const record = value as Record<string, unknown>;
          if (typeof record.articleBody === "string") {
            const body = cleanText(record.articleBody);
            if (body.length >= 60) return body;
          }
          queue.push(...Object.values(record));
        }
      }
    } catch {
      const body = raw.match(/["']articleBody["']\s*:\s*["']([\s\S]*?)["']\s*[,}]/i)?.[1];
      if (body) return cleanText(body);
    }
  }
  return "";
}

function articleParagraphs(html: string) {
  const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? html;
  const paragraphs = [...article.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => cleanText(match[1]))
    .filter((text) => text.length >= 30)
    .filter((text) => !/cookie|訂閱|版權|隱私權|關注我們|延伸閱讀/i.test(text));
  return paragraphs.slice(0, 4).join(" ");
}

// Cookie-consent and maintenance pages that some sites return instead of the article.
/** TFDA and many government sites put the article in <div class="edit ..."> with <br> line breaks. */
export function governmentEditorBody(html: string) {
  const match = html.match(/<div\b[^>]*class="edit(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/div>/i);
  if (!match) return "";
  const text = cleanText(match[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " "));
  return text.length >= 60 ? text : "";
}

const consentBoilerplate = /Your privacy is important to us|customi[sz]e your choices|We use cookies|管理您的隱私權設定|【暫停服務公告】|系統維護公告/i;

/** True when a fetched "article" is actually a cookie-consent or maintenance page. */
export function isConsentBoilerplate(text: string) {
  return consentBoilerplate.test(text.slice(0, 400));
}

export async function fetchArticleExcerpt(sourceUrl: string, fallback = "") {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7_000);
  try {
    const response = await fetch(sourceUrl, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!response.ok) return cleanText(fallback);
    const html = await response.text();
    const articleBody = jsonLdArticleBody(html);
    const paragraphs = articleParagraphs(html);
    const meta = metaDescription(html);
    const editorBody = governmentEditorBody(html);
    const excerpt = articleBody || editorBody || (paragraphs.length >= 120 ? paragraphs : meta || paragraphs);
    return excerpt && !isConsentBoilerplate(excerpt) ? excerpt : cleanText(fallback);
  } catch {
    return cleanText(fallback);
  } finally {
    clearTimeout(timeout);
  }
}

function cutAtNaturalStop(text: string, maxLength: number) {
  if (text.length <= maxLength) return text;
  const clipped = text.slice(0, maxLength + 1);
  const stops = ["。", "！", "？", "；", "，"];
  const stop = Math.max(...stops.map((mark) => clipped.lastIndexOf(mark)));
  const cut = stop >= Math.floor(maxLength * 0.72) ? clipped.slice(0, stop + 1) : clipped.slice(0, maxLength);
  const cleaned = cut.replace(/[，；、\s]+$/, "");
  return /[。！？!?]$/.test(cleaned) ? cleaned : `${cleaned}。`;
}

export function summarizeNewsText(text: string, title: string, maxLength = 118) {
  let base = cleanText(text)
    .replace(/^(記者|編輯|文／|圖／)[^。]{0,28}[。｜|]?\s*/i, "")
    .replace(/^(發布日期|更新日期|資料來源)[^。]{0,40}。?/i, "")
    .replace(/詳情請見[^。]*。?/gi, "")
    .trim();
  if (base.length < 35) base = `${title}。相關單位已發布事件資訊，後續影響範圍、產品批號與處置進度仍以原始來源更新為準。`;

  const sentences = base.split(/(?<=[。！？!?])\s*/).filter((sentence) => sentence.length >= 12);
  let result = "";
  for (const sentence of sentences) {
    if (result && result.length + sentence.length > maxLength + 18) break;
    result += sentence;
    if (result.length >= 88) break;
  }
  if (result.length < 70) result = base.slice(0, maxLength + 18);
  result = cutAtNaturalStop(result, maxLength).trim();
  if (result && !/[。！？!?]$/.test(result)) result += "。";
  return result;
}

export function buildArticleDetails(text: string, title: string, summary: string, maxLength = 520) {
  const base = cleanText(text)
    .replace(/^(記者|編輯|文／|圖／)[^。]{0,28}[。｜|]?\s*/i, "")
    .replace(/^(發布日期|更新日期|資料來源)[^。]{0,40}。?/i, "")
    .replace(/詳情請見[^。]*。?/gi, "")
    .trim();
  if (base.length < 60) {
    return `${summary} 目前可確認的事件分類為「${title}」所述食品安全議題；涉及品牌、批號、流向、檢驗數值與後續處置時，仍應以原始文章持續更新的內容為準。`;
  }

  const summaryKey = cleanText(summary).replace(/[，。！？!?；：:\s]/g, "").slice(0, 34);
  const sentences = base
    .split(/(?<=[。！？!?])\s*/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 18)
    .filter((sentence) => {
      const key = sentence.replace(/[，。！？!?；：:\s]/g, "").slice(0, 34);
      return !summaryKey || !key || (!summaryKey.includes(key) && !key.includes(summaryKey));
    });

  let details = "";
  for (const sentence of sentences) {
    if (details && details.length + sentence.length > maxLength + 60) break;
    details += sentence;
    if (details.length >= 280) break;
  }
  if (details.length < 100) details = base;
  details = cutAtNaturalStop(details, maxLength).trim();
  if (details && !/[。！？!?]$/.test(details)) details += "。";
  return details;
}

function hazardFallback(text: string) {
  if (/未標示[^。]{0,12}牛奶.*過敏原|未標示牛奶過敏原/.test(text)) return "未標示牛奶過敏原";
  if (/未標示[^。]{0,12}蛋.*過敏原|未標示蛋類過敏原/.test(text)) return "未標示蛋類過敏原";
  if (/未標示過敏原|過敏原未標示/.test(text)) return "未標示過敏原";
  if (/undeclared[^.]{0,30}milk/i.test(text)) return "未標示牛奶過敏原";
  if (/undeclared[^.]{0,30}egg/i.test(text)) return "未標示蛋類過敏原";
  if (/undeclared|allergen/i.test(text)) return "未標示過敏原";
  if (/salmonella/i.test(text)) return "沙門氏菌污染風險";
  if (/listeria/i.test(text)) return "李斯特菌污染風險";
  if (/e\.?\s*coli/i.test(text)) return "大腸桿菌污染風險";
  if (/norovirus/i.test(text)) return "諾羅病毒風險";
  if (/pesticide|residue/i.test(text)) return "農藥殘留風險";
  if (/contamin/i.test(text)) return "可能受到污染";
  return "食品安全風險";
}

function subjectFallback(text: string) {
  if (/rice balls?|onigiri/i.test(text)) return "飯糰產品";
  if (/infant formula|baby formula/i.test(text)) return "嬰兒配方奶粉";
  if (/milk replacer/i.test(text)) return "代乳產品";
  if (/cheese/i.test(text)) return "乳酪產品";
  if (/chicken|poultry/i.test(text)) return "雞肉產品";
  if (/beef/i.test(text)) return "牛肉產品";
  if (/pork/i.test(text)) return "豬肉產品";
  if (/seafood|fish|shrimp|oyster/i.test(text)) return "水產品";
  if (/milk|dairy/i.test(text)) return "乳製品";
  if (/egg/i.test(text)) return "蛋類產品";
  if (/produce|vegetable|fruit/i.test(text)) return "蔬果產品";
  if (/snack|cookie|biscuit|cracker/i.test(text)) return "零食產品";
  if (/drink|beverage|juice/i.test(text)) return "飲品";
  return "相關食品產品";
}

function pathogenFallback(text: string) {
  if (/cyclospora/i.test(text)) return "環孢子蟲";
  if (/salmonella/i.test(text)) return "沙門氏菌";
  if (/listeria/i.test(text)) return "李斯特菌";
  if (/e\.?\s*coli/i.test(text)) return "大腸桿菌";
  if (/norovirus/i.test(text)) return "諾羅病毒";
  return "食源性疾病";
}

// Company or brand name that leads an English recall headline, e.g. "Lidl US recalls ...".
function leadingCompanyName(text: string) {
  const match = text.match(/^\s*((?:[A-Z0-9][\w&'’.-]*\s+){1,5}?)(?:is\s+)?(?:[Rr]ecall(?:s|ing)?|RECALLS?|[Ii]ssues?|[Ee]xpands?|[Vv]oluntarily)\b/);
  const name = match?.[1]?.trim() ?? "";
  return name.length >= 3 && name.length <= 40 && !/^(?:FDA|USDA|CDC|The|A|An)$/i.test(name) ? name : "";
}

function basicTitleFallback(title: string, summary = "") {
  const text = `${title} ${summary}`;
  const company = leadingCompanyName(title) || leadingCompanyName(summary);
  // "undeclared milk" names the allergen, not the recalled product.
  const subject = subjectFallback(text.replace(/undeclared[^.;]{0,40}/gi, " "));
  const hazard = hazardFallback(text);
  const pathogen = pathogenFallback(text);

  if (/cyclospora/i.test(text) && /infection|cases?|increase|outbreak/i.test(text)) {
    return "環孢子蟲感染病例持續增加";
  }
  if (/isle of man/i.test(text) && /hygiene rating/i.test(text)) {
    const year = text.match(/20\d{2}/)?.[0];
    return `曼島將${year ? `於 ${year} 年` : ""}推行食品衛生評級制度`;
  }
  if (/codex|food code|standard|guideline/i.test(text)) {
    return "國際食品安全標準與管理規範發布更新";
  }
  if (/concerns? raised|raise[sd]? concerns?|food safety concern/i.test(text)) {
    return "相關食品安全風險引發關注";
  }
  if (/recalls?|recalled|recalling|recall|withdraw|回收/i.test(text)) return `${company ? `${company} ` : ""}${subject}因${hazard}宣布回收`;
  if (/cause of|linked to|associated with/i.test(text) && /outbreak|infection|illness/i.test(text)) {
    return `${subject}被確認與${pathogen}群聚感染事件有關`;
  }
  if (/outbreak|infections?|cases?/i.test(text)) return `${pathogen}群聚感染事件持續調查`;
  if (/contamin|unsafe|illness|health risk/i.test(text)) return `${subject}出現${hazard}`;
  if (/warning|advisory|alert/i.test(text)) return `${subject}發布食品安全警示`;
  if (/inspection|enforcement|investigation/i.test(text)) return "國際食品安全稽查與調查進度更新";
  return "國際食品安全事件最新進度";
}

function basicSummaryFallback(title: string) {
  return `${title}。國際來源已發布食品安全事件資訊，產品範圍、危害原因與處置進度請以原始公告為準。`;
}

function looksUntranslated(value: string) {
  const cjkCount = (value.match(/[\u3400-\u9fff]/g) ?? []).length;
  const latinCount = (value.match(/[A-Za-z]/g) ?? []).length;
  const hasEnglishHeadlineSyntax = /\b(?:recalls?|recalled|recalling|issues?|expands?|found|cause|due|because|concerns?|raised|food|safety|outbreak|infections?|continue|increases?|roll out|voluntarily)\b/i.test(value);
  const legacyEnglishSuffix = /國際食品安全事件更新[：:]\s*[^。]*[A-Za-z]/.test(value);
  return cjkCount < 6
    || latinCount > Math.max(24, Math.round(cjkCount * 1.6))
    || hasEnglishHeadlineSyntax
    || legacyEnglishSuffix;
}

/**
 * Guarantees that an international headline shown or saved by the site has a
 * meaningful Traditional Chinese body. Proper nouns may remain in a successful
 * machine translation, but an English or mostly-English result is replaced by
 * a deterministic Chinese event title instead of leaking the source headline.
 */
export function ensureTraditionalChineseTitle(title: string, summary = "") {
  return localizeTitle(title, summary).title;
}

/** Like ensureTraditionalChineseTitle, but also reports whether a rule-based fallback was used. */
export function localizeTitle(title: string, summary = ""): { title: string; fallback: boolean } {
  const cleaned = cleanText(title);
  return cleaned && !looksUntranslated(cleaned)
    ? { title: cleaned, fallback: false }
    : { title: basicTitleFallback(cleaned, summary), fallback: true };
}

async function requestTranslation(text: string) {
  if (!text.trim()) return "";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2_000);
  try {
    const body = new URLSearchParams({ client: "gtx", sl: "en", tl: "zh-TW", dt: "t", q: text });
    const response = await fetch("https://translate.googleapis.com/translate_a/single", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": USER_AGENT },
      body,
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`translation returned ${response.status}`);
    const payload = await response.json() as unknown;
    const segments = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] as unknown[] : [];
    const translated = segments
      .map((segment) => Array.isArray(segment) && typeof segment[0] === "string" ? segment[0] : "")
      .join("");
    if (!translated.trim()) throw new Error("translation returned empty text");
    return translated;
  } finally {
    clearTimeout(timeout);
  }
}

async function translateEntry(entry: LocalizedEntry): Promise<LocalizedEntry> {
  const separator = "\uE000\uE001\uE002";
  const originalTitle = entry.title.slice(0, 240);
  const originalSummary = entry.summary.slice(0, 1_000);
  let title = "";
  let summary = "";
  let combinedRequestFailed = false;

  try {
    const translated = await requestTranslation(`${originalTitle}\n${separator}\n${originalSummary}`);
    const splitAt = translated.indexOf(separator);
    if (splitAt >= 0) {
      title = cleanText(translated.slice(0, splitAt));
      summary = cleanText(translated.slice(splitAt + separator.length));
    }
  } catch {
    combinedRequestFailed = true;
  }

  if (combinedRequestFailed) {
    const localizedTitle = ensureTraditionalChineseTitle("", `${originalTitle} ${originalSummary}`);
    return { title: localizedTitle, summary: basicSummaryFallback(localizedTitle) };
  }

  if (!title || looksUntranslated(title)) {
    try { title = cleanText(await requestTranslation(originalTitle)); } catch { title = ""; }
  }
  if (!summary || looksUntranslated(summary)) {
    summary = "";
  }

  const localizedTitle = ensureTraditionalChineseTitle(title, `${originalTitle} ${originalSummary}`);
  const localizedSummary = summary && !looksUntranslated(summary) ? summary : basicSummaryFallback(localizedTitle);
  return { title: localizedTitle, summary: localizedSummary };
}

export async function translateEnglishEntries(entries: LocalizedEntry[]): Promise<LocalizedEntry[]> {
  if (!entries.length) return [];
  const results = new Array<LocalizedEntry>(entries.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, entries.length) }, async () => {
    while (cursor < entries.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await translateEntry(entries[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function stableIndex(seed: string, length: number) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % length;
}

const imagePools = {
  oil: [
    ["/news/oil-factory-inspection.jpg", "食品工廠油品稽查的生成示意圖"],
    ["/news/cooking-oil-sampling.jpg", "食用油採樣檢測的生成示意圖"],
    ["/news/zhonglian-oil-traceability.jpg", "食用油品質與流向追查的生成示意圖"],
  ],
  microbiology: [
    ["/news/restaurant-investigation.jpg", "餐飲場所食品採樣的生成示意圖"],
    ["/news/meal-microbiology-test.jpg", "餐食微生物檢驗的生成示意圖"],
    ["/news/seafood-temperature-inspection.jpg", "水產品冷鏈溫度稽查的生成示意圖"],
  ],
  allergen: [
    ["/news/yam-allergen-recall.jpg", "食品過敏原檢測的生成示意圖"],
    ["/news/allergen-label-review.jpg", "食品成分與過敏原標示查核的生成示意圖"],
  ],
  pesticide: [
    ["/news/global-food-safety.jpg", "蔬果食品安全實驗室檢測的生成示意圖"],
    ["/news/produce-residue-testing.jpg", "生鮮蔬菜農藥殘留採樣的生成示意圖"],
  ],
  recall: [
    ["/news/frozen-blueberries-recall.jpg", "食品回收與採樣檢測的生成示意圖"],
    ["/news/cold-chain-meal-inspection.jpg", "冷鏈餐食批號與品質稽查的生成示意圖"],
    ["/news/allergen-label-review.jpg", "包裝食品標示與回收查核的生成示意圖"],
  ],
  inspection: [
    ["/news/vending-machine-inspection.jpg", "食品保存溫度與衛生稽查的生成示意圖"],
    ["/news/seafood-temperature-inspection.jpg", "水產品冷鏈溫度稽查的生成示意圖"],
    ["/news/cold-chain-meal-inspection.jpg", "冷鏈即食餐點稽查的生成示意圖"],
  ],
  general: [
    ["/news/meal-microbiology-test.jpg", "食品實驗室檢測的生成示意圖"],
    ["/news/cold-chain-meal-inspection.jpg", "食品供應鏈品質查核的生成示意圖"],
    ["/news/global-food-safety.jpg", "國際食品安全監測的生成示意圖"],
    ["/news/zhonglian-oil-traceability.jpg", "食品原料品質檢測的生成示意圖"],
  ],
} as const;

export function chooseNewsImage(category: string, seed: string) {
  const pool = category.includes("食用油") ? imagePools.oil
    : category.includes("中毒") || category.includes("微生物") ? imagePools.microbiology
      : category.includes("過敏原") ? imagePools.allergen
        : category.includes("農藥") ? imagePools.pesticide
          : category.includes("回收") || category.includes("下架") ? imagePools.recall
            : category.includes("稽查") || category.includes("抽驗") ? imagePools.inspection
              : imagePools.general;
  return pool[stableIndex(seed, pool.length)];
}
