/**
 * 企業食安把關評級（gatekeeper-v3）
 *
 * 站在公司（員工餐廳、團膳、採購）的角度回答兩個問題，再用矩陣決定處置等級：
 *   1. 危害嚴重度 S0–S4：吃下去會有多嚴重？
 *   2. 供應鏈關聯 E0–E3：這批東西有多大機會已經在我們的供應鏈裡？
 * 最後依事件狀態調整：司法或後續報導最多列為持續追蹤；尚未證實的網路爆料最多列為今日查核。
 * 危害以標題為準；保健食品、嬰幼兒奶粉、寵物食品等非餐飲品項，供應鏈關聯最多算「間接」。
 *
 * 規則版從新聞文字判斷 S、E 與狀態；有 AI 判讀時改用 AI 給的 S、E 與狀態，
 * 但等級一律由同一個矩陣計算，確保結果可以解釋、可以重現。
 */
import type { NewsItem, RiskBreakdown, RiskLevel, StructuredFacts } from "../data";

export type SeverityLevel = 0 | 1 | 2 | 3 | 4;
export type ExposureLevel = 0 | 1 | 2 | 3;
export type EventStatus = "official_confirmed" | "official_investigating" | "media_report" | "follow_up" | "routine_pass" | "regulation" | "commentary";

export const severityLabels: Record<SeverityLevel, string> = {
  4: "致命或重症",
  3: "急性健康危害",
  2: "化學或長期風險",
  1: "品質、標示或衛生",
  0: "無具體危害",
};

export const exposureLabels: Record<ExposureLevel, string> = {
  3: "可能已在供應鏈",
  2: "國內同類品項",
  1: "間接關聯",
  0: "未進入國內市場",
};

export const statusLabels: Record<EventStatus, string> = {
  official_confirmed: "官方已確認",
  official_investigating: "官方調查中",
  media_report: "媒體或網路爆料，尚未證實",
  follow_up: "司法或後續報導",
  routine_pass: "例行抽驗合格",
  regulation: "法規更新",
  commentary: "政策、評論或產業動態",
};

/** S × E → 處置等級（0 資訊參考、1 持續追蹤、2 今日查核、3 立即處置）。 */
export const actionMatrix: Record<SeverityLevel, Record<ExposureLevel, number>> = {
  4: { 0: 1, 1: 1, 2: 2, 3: 3 },
  3: { 0: 0, 1: 1, 2: 2, 3: 3 },
  2: { 0: 0, 1: 1, 2: 2, 3: 3 },
  1: { 0: 0, 1: 0, 2: 1, 3: 1 },
  0: { 0: 0, 1: 0, 2: 0, 3: 0 },
};

export const levelToRisk: RiskLevel[] = ["low", "medium", "high", "critical"];
const scoreBands = [
  [5, 39],
  [40, 64],
  [65, 84],
  [85, 100],
] as const;

// ---------- 規則判斷 ----------

const severe = /肉毒|李斯特|O157|出血性大腸|STEC|溶血性尿毒|死亡|身亡|致死|死者|病危|加護病房|甲醇|河豚|毒菇|有毒(?:菇|植物|野菜)|米酵菌酸|椰毒|氰化|大苦薯|油桐|botulism|listeria|death|died|fatal|hemolytic/i;
const acute = /食物中毒|食品中毒|中毒|(?:腸胃|身體|多人|集體)?不適|吊點滴|集體(?:腹瀉|不適)|上吐下瀉|腹瀉|嘔吐|送醫|住院|就醫|沙門|諾羅|金黃色葡萄球菌|仙人掌桿菌|腸炎弧菌|曲狀桿菌|組織胺|A型肝炎|甲型肝炎|環孢子蟲|過敏原|過敏警報|未(?:標示|申報).{0,8}(?:花生|牛奶|乳|蛋|麩質|小麥|堅果|大豆|甲殼|芝麻)|玻璃|金屬(?:片|異物|碎)|outbreak|salmonella|norovirus|allergen|undeclared|hepatitis|cyclospora|glass|metal fragment/i;
const chemical = /苯駢芘|苯\s*[(（]a[)）]\s*駢芘|戴奧辛|重金屬|鎘|鉛|汞|無機砷|黃麴毒素|棒曲|赭麴|農藥|殘留|動物用藥|抗生素|禁藥|硝基呋喃|孔雀綠|甲醛|蘇丹|工業用|非法添加|違法添加|塑化劑|三聚氰胺|致癌|二氧化硫|漂白劑|過氧化氫|雙氧水|防腐劑|苯甲酸|己二烯酸|甜味劑|色素|溶出|蒸發殘渣|龍葵鹼|環氧乙烷|磷酸鹽|aflatoxin|dioxin|cadmium|pesticide|carcinogen/i;
const quality = /臭酸|酸敗|腐敗|變質|過期|逾期|標示|蟑螂|老鼠|鼠|發霉|長霉|異物|菜瓜布|頭髮|蟲|大腸桿菌群|生菌數|腸桿菌科|衛生(?:缺失|不佳|堪憂)|缺失|不合格|不符(?:規定)?|違規|開罰|勒令|停業|稽查/;
const routinePass = /(?:全數|均|皆|全部|全)(?:合格|符合規定|未檢出)|100\s*[％%]\s*合格|無.{0,12}(?:超標|不合格)(?:事件|情形)?(?:$|[，,、\s])/;
// 政策、評論、產業與宣導：標題沒有具體不合格或危害時，不需要公司採取行動。
const commentary = /[一二三四五六七八九十\d]要[一二三四五六七八九十\d]不|防範|預防|防食物中毒|\d+大措施|措施|零時差|新制|漏洞|[？?]\s*$|民調|朝野|修法|法案|立委|議員|市長|股票|股本|營收|虧損|減碳|SAF|會議|記者會|說明會|研討會|宣導|呼籲|強化.{0,6}(?:防護|機制|措施|防線)|實驗室|輔導|爭取|專訪|周報|週報|懶人包|一次看|時間軸|示警|提醒|教戰|怎麼|如何|制度|防.{0,4}風險|風險警示|警示|研究|專家|醫師|教授|營養師|誤傳|謠言|闢謠|假訊息|不實|籲|罰鍰|修正案|修法|訴訟|協商|道歉|義務|生質柴油|查水表|銷毀|損失|股東|偵結|調整配方/;
const failure = /不合格|不符|超標|檢出|驗出|違規/;

// 動物疫病不是人吃的食安危害；自己採摘或非市售來源與公司供應鏈無關。
const animalDisease = /非洲豬瘟|豬瘟|禽流感|口蹄疫|狂犬病/;
const nonCommercial = /大苦薯|油桐|毒菇|野菇|姑婆芋|親友採|自行採|自己採|採來|山區|野生|自己加菜|自家種/;
/** 家中自製、部落或親友間分享的食物：不是市售商品，不會進入公司供應鏈。 */
const household = /自製(?!.{0,4}(?:販售|出售|販賣|商品|產品))|自家(?:製作|做|包|煮)|自行(?:製作|包|煮)|家中|家裡|部落|祭典|親友|家族|鄰居|分送|老婦|阿嬤|婆婆/;
const commercialSale = /販售|出售|販賣|網購|網拍|市售|上架|下架|回收|召回|流向|業者|商家|批發/;
const notInMarket = /台灣未輸入|未輸入台灣|未輸台|國內未(?:進口|販售|輸入)|台灣(?:沒|未)(?:販售|賣)|無輸入紀錄|未流入(?:市面|國內|市場)|未進入國內|未上市/;
const borderStopped = /邊境(?:查驗)?(?:攔截|不合格|退運|銷毀)|退運或銷毀|退運.{0,4}銷毀|遭攔截/;
const foreignPlace = /紐澳|美國|歐盟|英國|日本|韓國|南韓|中國|大陸|陸(?:媒|企|製|小學|國)|香港|澳洲|紐西蘭|加拿大|印度|印尼|泰國|越南|菲律賓|德國|法國|義大利|西班牙|荷蘭|丹麥|瑞典|墨西哥|巴西|智利|甘肅|河北|武漢/;
const taiwanLink = /台灣|臺灣|國內|食藥署|衛生局|食安處|農業部|進口|輸入|好市多|全聯|家樂福|超商/;
const cateringCategory = /食用油|沙拉油|大豆油|調和油|苦茶油|麻油|胡麻油|豬油|油品|肉|雞|豬|牛|羊|鴨|蛋|蔬|菜|果|米|麵|粉|豆|醬|調味|鹽|糖|水產|海鮮|魚|蝦|蟹|貝|乳|奶|便當|餐盒|團膳|午餐|熱食部|員工餐廳|自助餐|麵包|吐司|飲用水|冰塊/;
// 產品已在國內流通：回收、下架、流向、通路等。
const distribution = /流向|下游|回收|召回|下架|全台|全國|多縣市|跨縣市|通路|批發|上游|原料(?:供應|來源)|供應(?:商|給|鏈)|量販|好市多|全聯|家樂福|超市|超商|團膳業者|餐盒(?:工廠|業者)|nationwide|distributed/;
// 標題寫出「已經流到市面」才算可能在公司供應鏈：只寫團膳業者、供應商出事，屬於同業或間接關聯。
const distributionInTitle = /流向|下游|回收|召回|下架|全台|全國|多縣市|跨縣市|通路|批發|量販|好市多|全聯|家樂福|超市|超商|nationwide|distributed/i;
// 單一店家或攤商：與公司供應鏈只有間接關聯。
const singleVendor = /便當(?!工廠)|店|Caf[eé]|咖啡廳|自助餐廳|吃到飽|[Bb]uffet|酒店|五星|美食街|辦桌|外燴|山莊|民宿|旅館|茶室|羊肉爐|餐館|夜市|攤商|攤販|小吃|名店|老店|餐廳|飯店|婚宴|會館|火鍋|熱炒|燒肉|飲料店|手搖|麵店|早餐店|食堂|共餐|據點|門市|分店|麥當勞|肯德基|SUBWAY|星巴克|壽司郎/;
// 例行抽驗、稽查結果清單。
const inspectionList = /抽驗結果|稽查結果|(?:抽驗|抽檢|抽查|稽查|驗).{0,3}[\d一二三四五六七八九十百]+\s*(?:件|項|批)|名單|專案抽驗|專案稽查/;
// 不是公司餐飲會採購或供應的產品：保健食品、嬰幼兒或特殊營養品、寵物食品等。
const nonCateringProduct = /益生菌|保健(?:食品|品)|膠囊|錠劑|孕哺|嬰兒|嬰幼兒|配方(?:奶|食品)|寵物|飼料|減肥|瘦身|酵素|營養補充|膳食補充|健康食品|代餐|電子菸|中藥|藥膳包|香氛|口罩|爽身粉|化妝品|牙膏/;
const notFoodAtAll = /電子菸|香氛|口罩|爽身粉|化妝品|牙膏|寵物|飼料/;
// 標題中的具體事件訊號：有這些，才可以參考內文提到的危害。
const incidentInTitle = /不合格|不符|超標|檢出|驗出|中毒|腹瀉|送醫|下架|回收|召回|[污汙]染|添加|殘留|過期|流向|退換貨|追查|問題油|毒油|致癌油/;
/** 高價食材：公司團膳不會採購，單一餐廳或店家出包時與公司供應鏈無關。 */
const luxuryIngredient = /旭蟹|帝王蟹|松葉蟹|毛蟹|龍蝦|鮑魚|海膽|魚子醬|和牛|干貝|生蠔|鵝肝|松露|燕窩|魚翅|海參|烏魚子|黑鮪魚|藍鰭/;
const wideDistribution = /召回|回收|流向|下游|全台|全國|多縣市|跨縣市|批發|通路|量販|超市|超商|好市多|全聯|家樂福|nationwide|distributed/i;
const institutional = /團膳|學校午餐|營養午餐|熱食部|員工餐廳|餐盒|便當工廠|中央廚房/;
const followUp = /恢復|檢方|檢察官|不起訴|簽結|相驗|重新上架|准.{0,8}上架|解除|判\s*\d|判.{0,3}(?:年|月)|理賠|墊付|起訴|判決|判處|宣判|求刑|判刑|定讞|求償|賠償|交保|偵結|上訴|一審|二審|三審|地檢|審判|國賠|聲請|訴願/;
const investigating = /疑似|疑|調查中|待驗|送驗|釐清|追查|研判/;
const allegation = /爆料|網友|PO文|po文|踢爆|網傳|網紅|網曝|直擊|影片瘋傳/;
const officialActor = /食藥署|衛生局|食安處|食安中心|農業部|防檢署|農糧署|衛福部|FDA|USDA|CDC|食物安全中心|公告|抽驗|檢出|驗出|召回|回收|下架|勒令|開罰/;

export type RiskSignals = {
  severity: SeverityLevel;
  severityReason: string;
  exposure: ExposureLevel;
  exposureReason: string;
  status: EventStatus;
};

function firstMatch(pattern: RegExp, text: string) {
  return text.match(pattern)?.[0] ?? "";
}

/** Infers severity, supply-chain exposure and status from the article text. */
export function inferRiskSignals(input: { title: string; text: string; sourceType: NewsItem["sourceType"]; category?: string }): RiskSignals {
  const { title, sourceType } = input;
  // Judge from the headline and lede: words deep in the article are often incidental.
  const body = input.text.startsWith(title) ? input.text.slice(title.length) : input.text;
  const text = `${title} ${body.slice(0, 200)}`;

  if (input.category === "法規更新") {
    return { severity: 0, severityReason: "法規修正，非食安事件", exposure: 2, exposureReason: "適用國內食品業者", status: "regulation" };
  }

  // 危害以標題為準：內文常順帶提到其他危害（例如標示違規的新聞順便解釋過敏原）。
  // 標題沒有寫出明確危害、但有具體的不合格或下架訊號時，才參考內文，且最多算「化學或長期風險」。
  const severityOf = (value: string): [SeverityLevel, string] => {
    for (const [level, pattern] of [[4, severe], [3, acute], [2, chemical], [1, quality]] as const) {
      const hit = firstMatch(pattern, value);
      if (hit) return [level, hit];
    }
    return [0, ""];
  };
  const [titleLevel, titleHit] = severityOf(title);
  const [bodyLevel, bodyHit] = severityOf(body.slice(0, 200));
  let severity: SeverityLevel = 0;
  let severityReason = "未提及具體危害";
  if (titleLevel > 0) { severity = titleLevel; severityReason = `標題提及「${titleHit}」`; }
  // 標題只寫「稽查」「違規」或沒寫危害，但有下架、流向等具體訊號時，參考內文。
  if (titleLevel < 2 && bodyLevel > titleLevel && incidentInTitle.test(title)) { severity = Math.min(bodyLevel, 2) as SeverityLevel; severityReason = `內文提及「${bodyHit}」`; }
  if (animalDisease.test(title) && !/中毒|食物/.test(title)) { severity = 0; severityReason = "動物疫病，非人類食安危害"; }
  // 「無組織胺超標」「未檢出」是合格的寫法，不算不合格。
  const titleFailure = failure.test(title.replace(/(?:無|未|沒有).{0,12}(?:超標|不合格|檢出|驗出)/g, ""));
  const passOnly = routinePass.test(text) && !titleFailure;
  if (passOnly) { severity = 0; severityReason = "抽驗結果全數合格"; }

  const international = sourceType === "國際機構" || sourceType === "國際媒體";
  const foreignTitle = foreignPlace.test(title) && !/台灣|臺灣|國內/.test(title);
  let exposure: ExposureLevel;
  let exposureReason: string;
  if (nonCommercial.test(title)) {
    exposure = 1; exposureReason = "非市售來源（自行採摘或自備食材）";
  } else if (household.test(text) && !commercialSale.test(text) && !singleVendor.test(text) && !institutional.test(text)) {
    exposure = 1; exposureReason = `非市售食品（「${firstMatch(household, text)}」），未進入一般供應鏈`;
  } else if (notInMarket.test(text)) {
    exposure = 0; exposureReason = `「${firstMatch(notInMarket, text)}」`;
  } else if (international || foreignTitle) {
    const linked = taiwanLink.test(text) && cateringCategory.test(text) && !international;
    exposure = linked ? 1 : 0;
    exposureReason = linked ? "國外事件，國內可能有相同品項" : "國外事件，未見國內流通資訊";
  } else if (borderStopped.test(text)) {
    exposure = 1; exposureReason = "邊境攔截，問題批次未進入市面，同一進口商其他批次需留意";
  } else {
    const catering = cateringCategory.test(text);
    const distributed = distribution.test(text);
    const vendor = singleVendor.test(title) && !/原料|供應商|上游|批發/.test(title) && !institutional.test(title);
    const spreadInTitle = /流向|下游|召回|回收|波及|(?:下架|銷毀).{0,12}(?:公斤|kg|噸|萬瓶|批)|(?:公斤|kg|噸).{0,6}(?:下架|回收)/i.test(title);
    if (inspectionList.test(title) && !spreadInTitle) {
      exposure = 1; exposureReason = "例行抽驗或稽查結果，涉及特定業者";
    } else if (vendor) {
      exposure = 1; exposureReason = "單一店家或餐飲業者，與公司供應鏈關聯有限";
    } else if (catering && distributionInTitle.test(title)) {
      exposure = 3; exposureReason = `常用餐飲原料，且「${firstMatch(distributionInTitle, title)}」`;
    } else if (institutional.test(text)) {
      exposure = 2; exposureReason = "與公司相同的大量供餐型態";
    } else if (catering || distributed) {
      exposure = 2; exposureReason = catering ? (distributed ? `常用餐飲原料，內文提及「${firstMatch(distribution, text)}」，需確認是否在公司供應鏈` : "國內常用餐飲品項，流通範圍有限或未明") : "國內多通路流通的產品";
    } else {
      exposure = 1; exposureReason = "國內事件，與公司常用品項關聯有限";
    }
  }

  if (exposure > 1 && nonCateringProduct.test(title) && !/團膳|午餐|便當|餐盒|員工餐廳/.test(title)) {
    const product = firstMatch(nonCateringProduct, title);
    exposure = notFoodAtAll.test(product) ? 0 : 1;
    exposureReason = `「${product}」不是公司餐飲會採購的品項`;
  }

  // 只有標題裡的問題食材全是高價品時才降級；同時列出黃魚、雞蛋等常用食材的照舊。
  const luxuryOnly = luxuryIngredient.test(title) && !cateringCategory.test(title.replace(new RegExp(luxuryIngredient.source, "g"), ""));
  if (exposure > 1 && luxuryOnly && !wideDistribution.test(title) && !institutional.test(title)) {
    exposure = 1;
    exposureReason = `「${firstMatch(luxuryIngredient, title)}」屬高價食材，公司團膳不會採購`;
  }

  let status: EventStatus;
  if (passOnly) status = "routine_pass";
  else if (commentary.test(title) && !titleFailure && !/中毒|回收|召回|下架|送醫/.test(title)) status = "commentary";
  else if (followUp.test(title)) status = "follow_up";
  else if (sourceType === "國內政府" || sourceType === "國際機構" || officialActor.test(text)) {
    status = investigating.test(title) && !titleFailure ? "official_investigating" : "official_confirmed";
  } else if (allegation.test(text)) status = "media_report";
  else status = investigating.test(title) ? "official_investigating" : "media_report";

  return { severity, severityReason, exposure, exposureReason, status };
}

// ---------- 評級 ----------

/** Turns severity, exposure and status into the action level, score and explanation shown on the site. */
export function rateRisk(signals: RiskSignals, facts?: StructuredFacts, source: "rules" | "ai" = "rules"): { risk: RiskLevel; riskScore: number; breakdown: RiskBreakdown } {
  let level = actionMatrix[signals.severity][signals.exposure];
  const adjustments: string[] = [];
  if (signals.status === "follow_up" && level > 0) { level = Math.min(level - 1, 1); adjustments.push("司法或後續報導，降級且最多列為持續追蹤"); }
  if (signals.status === "media_report" && level === 3) { level = 2; adjustments.push("尚未經官方證實，暫列今日查核"); }
  if (signals.status === "regulation" || signals.status === "routine_pass" || signals.status === "commentary") level = 0;

  const actionable = [
    facts?.brands.length ? "品牌" : "",
    facts?.batchNumbers.length ? "批號" : "",
    facts?.expiryDates.length ? "有效日期" : "",
    facts?.testResults.length ? "檢驗數值" : "",
  ].filter(Boolean);

  const [low, high] = scoreBands[level];
  const within = (signals.severity / 4) * 0.5 + (signals.exposure / 3) * 0.35 + Math.min(actionable.length, 3) / 3 * 0.15;
  const riskScore = Math.round(low + (high - low) * within);

  const notes = [
    actionable.length ? `可比對：${actionable.join("、")}` : "缺少品牌、批號等可比對資訊",
    source === "ai" ? "嚴重度與供應鏈關聯由 AI 依原文判讀" : "嚴重度與供應鏈關聯由規則判讀",
  ];

  return {
    risk: levelToRisk[level],
    riskScore,
    breakdown: {
      modelVersion: source === "ai" ? "gatekeeper-v3+ai" : "gatekeeper-v3",
      severity: { level: signals.severity, label: severityLabels[signals.severity], reason: signals.severityReason },
      exposure: { level: signals.exposure, label: exposureLabels[signals.exposure], reason: signals.exposureReason },
      status: { key: signals.status, label: statusLabels[signals.status] },
      actionable,
      adjustments,
      total: riskScore,
      notes,
    },
  };
}

/** Rule-based rating for a freshly crawled or stored report. */
export function assessRisk(input: { title: string; text: string; sourceType: NewsItem["sourceType"]; category?: string; facts?: StructuredFacts }) {
  const rated = rateRisk(inferRiskSignals(input), input.facts, "rules");
  return { ...rated, relevance: Math.round((rated.breakdown.exposure.level / 3) * 100) };
}
