import type { NewsItem, RiskBreakdown, StructuredFacts } from "../data";

const productTerms = /苦茶油|食用油|沙拉油|調合油|辣椒(?:粉)?|冷凍藍莓|藍莓|嬰兒配方奶粉|配方奶|牛奶|乳酪|雞肉|豬肉|牛肉|蛋品|雞蛋|水產品|海鮮|蔬菜|水果|便當|餐盒|飲料|食品產品/gi;
const productTermCheck = /苦茶油|食用油|沙拉油|調合油|辣椒|藍莓|配方奶|牛奶|乳酪|雞肉|豬肉|牛肉|蛋品|雞蛋|水產品|海鮮|蔬菜|水果|便當|餐盒|飲料|食品/;
const hazardTerms = /苯(?:\(a\))?駢芘|沙門氏菌|李斯特菌|大腸桿菌|諾羅病毒|農藥殘留|過敏原|重金屬|黃麴毒素|微生物|污染|中毒|超標|抽驗不合格|不合格|回收|下架/gi;
const locationTerms = /臺北市|台北市|新北市|桃園市|臺中市|台中市|臺南市|台南市|高雄市|新竹市|新竹縣|全台(?:灣)?|美國|歐盟|日本|韓國|中國|國際/gi;

function unique(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

// A number preceded by these words is a legal limit ("超過規定的0.1 mg/kg"), not a test result.
const limitContext = /法規|規定|容許|標準|限量|上限|下限|基準|定量極限|不得超過|以下|以上|提高至|由原本/;
const analyteLead = /^.*(?:檢出|驗出|測出|含有|其中|分別|發現|結果|自訂|也|則|和|的)/;
const analyteTail = /(?:的?(?:檢出)?(?:含量|濃度|殘留量|值)?(?:最高|分別|高|則)?(?:達|為|在|是))$|(?:含量|濃度|殘留量|值)$/;

/** Returns the substance name from the text before a measurement, or null for limits and sentence fragments. */
function cleanAnalyte(raw: string): string | null {
  if (limitContext.test(raw)) return null;
  let analyte = raw.replace(/苯\s*[(（]a[)）]\s*駢芘/gi, "苯駢芘").replace(analyteLead, "").replace(/^其/, "").replace(/^[^\u3400-\u9fffA-Za-z]+/, "").trim();
  for (let i = 0; i < 3; i += 1) analyte = analyte.replace(analyteTail, "").trim();
  analyte = analyte.replace(/^(?:致癌物|重金屬|殘留農藥|農藥|殺菌劑|殺蟲劑|總)(?=.{1,})/, (prefix) => (prefix === "總" ? prefix : "")).replace(/殘留$/, "").trim();
  if (analyte.length < 1 || analyte.length > 20) return null;
  if (/^(?:超過|高於|低於|明顯|高達|達|約|共|僅|發現|結果|自主|產品|該批|第)/.test(analyte) || /超過|高於|低於/.test(analyte)) return null;
  return analyte;
}

export function extractStructuredFacts(text: string): StructuredFacts {
  const clean = text.replace(/&mu;|&micro;/gi, "μ").replace(/\s+/g, " ");
  const batchNumbers = unique([...clean.matchAll(/(?:批號|批次|製造批號|lot(?:\s*(?:no\.?|number))?)[：:\s#]*([A-Z0-9][A-Z0-9._/-]{3,24})/gi)].map((match) => match[1]));
  const expiryDates = unique([...clean.matchAll(/(?:有效日期|有效期限|效期|賞味期限|best before|use by)[：:\s]*(20\d{2}[./-]?\d{1,2}[./-]?\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]20\d{2})/gi)].map((match) => match[1]));
  const testResults = [...clean.matchAll(/([\u3400-\u9fffA-Za-z().-]{2,24})\s*(?:檢出|含量|為|:|：)?\s*(\d+(?:\.\d+)?)\s*(μg\/kg|ug\/kg|mg\/kg|ppm|ppb|CFU\/g)/gi)]
    .map((match) => ({ analyte: cleanAnalyte(match[1]), value: match[2], unit: match[3].replace(/^ug/i, "μg") }))
    .filter((result): result is { analyte: string; value: string; unit: string } => Boolean(result.analyte));
  const brands = unique([
    ...[...clean.matchAll(/(?:品牌|品名)[：:\s]*[「『“\"]?([^，。；、」』”\"]{2,28})/g)].map((match) => match[1]),
    ...[...clean.matchAll(/[「『“\"]([^」』”\"]{2,20})[」』”\"]/g)].map((match) => match[1]).filter((value) => productTermCheck.test(value)),
  ]).slice(0, 5);

  return {
    products: unique(clean.match(productTerms) ?? []).slice(0, 8),
    brands,
    batchNumbers,
    expiryDates,
    testResults: testResults.slice(0, 8),
    locations: unique(clean.match(locationTerms) ?? []).slice(0, 6),
  };
}

export function deriveEventKey(item: Pick<NewsItem, "title" | "summary" | "details" | "region" | "category">, facts = extractStructuredFacts(`${item.title} ${item.summary} ${item.details ?? ""}`)) {
  const text = `${item.title} ${item.summary} ${item.details ?? ""}`;
  const matchedHazards = unique(text.match(hazardTerms) ?? []);
  const canonicalHazard = /苯(?:\(a\))?駢芘/i.test(text) ? "苯駢芘"
    : /沙門/i.test(text) ? "沙門氏菌"
      : /李斯特/i.test(text) ? "李斯特菌"
        : /大腸桿菌|e\.?\s*coli/i.test(text) ? "大腸桿菌"
          : /諾羅/i.test(text) ? "諾羅病毒"
            : /過敏原/i.test(text) ? "過敏原"
              : /農藥|殘留/i.test(text) ? "農藥殘留"
                : matchedHazards[0] || item.category;
  const hazards = [canonicalHazard];
  const products = facts.products.slice(0, 3);
  const locations = facts.locations.length ? facts.locations : [item.region];
  const identityHazards = /苦茶油|辣椒/.test(products.join(" ")) ? [] : hazards;
  const identity = [...products, ...identityHazards, ...locations.slice(0, 2)]
    .join("|")
    .replace(/[臺台]/g, "台")
    .toLowerCase();
  if (products.length && hazards.length) return `event-${stableHash(identity)}`;
  const normalizedTitle = item.title
    .replace(/20\d{2}[./-]\d{1,2}[./-]\d{1,2}|\d+\s*(?:日|時|人|家|件|批)/g, "")
    .replace(/最新|快訊|持續更新|懶人包|一次看|整理|曝|宣布|公告/g, "")
    .replace(/[^\u3400-\u9fffA-Za-z0-9]/g, "")
    .slice(0, 52);
  return `event-${stableHash(`${normalizedTitle}|${item.category}|${item.region}`)}`;
}

export function assessRisk(input: { text: string; sourceType: NewsItem["sourceType"] }): { relevance: number; riskScore: number; risk: NewsItem["risk"]; breakdown: RiskBreakdown } {
  const facts = extractStructuredFacts(input.text);
  const points: RiskBreakdown = {
    modelVersion: "rules-v2.0",
    employeeDining: /團膳|員工餐廳|餐盒|便當|餐飲|食用油|肉品|蛋品|乳品|蔬果|水產|restaurant|catering/i.test(input.text) ? 26 : 12,
    severity: /死亡|住院|群聚|中毒|致病菌|沙門|李斯特|大腸桿菌|death|hospital|outbreak/i.test(input.text) ? 23 : /超標|污染|回收|下架|recall|contamin/i.test(input.text) ? 16 : 7,
    scope: /全台|多家|下游|供應|流向|nationwide|multiple states|distributed/i.test(input.text) ? 13 : 5,
    evidenceSpecificity: Math.min(15, (facts.brands.length ? 4 : 0) + (facts.batchNumbers.length ? 5 : 0) + (facts.expiryDates.length ? 3 : 0) + (facts.testResults.length ? 5 : 0)),
    sourceCredibility: input.sourceType === "國內政府" || input.sourceType === "國際機構" ? 15 : 10,
    missingDataPenalty: 0,
    manualAdjustment: 0,
    total: 0,
    notes: [],
  };
  if (!facts.brands.length && !facts.batchNumbers.length && !facts.testResults.length) {
    points.missingDataPenalty = -10;
    points.notes.push("缺少可核對的品牌、批號或檢驗值");
  }
  if (facts.batchNumbers.length) points.notes.push("包含可比對批號");
  if (facts.testResults.length) points.notes.push("包含具體檢驗結果");
  points.notes.push("目前無人工調整");
  points.total = Math.max(0, Math.min(100, points.employeeDining + points.severity + points.scope + points.evidenceSpecificity + points.sourceCredibility + points.missingDataPenalty + points.manualAdjustment));
  const risk = points.total >= 85 ? "critical" : points.total >= 70 ? "high" : points.total >= 45 ? "medium" : "low";
  return { relevance: Math.min(100, Math.round(points.employeeDining / 30 * 100)), riskScore: points.total, risk, breakdown: points };
}
