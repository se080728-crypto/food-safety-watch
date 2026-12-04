export type RiskLevel = "critical" | "high" | "medium" | "low";

export type StructuredFacts = {
  products: string[];
  brands: string[];
  batchNumbers: string[];
  expiryDates: string[];
  testResults: Array<{ analyte: string; value: string; unit: string; limit?: string }>;
  locations: string[];
};

/** Explanation of an event's action level (see app/crawlers/risk-model.ts). */
export type RiskBreakdown = {
  modelVersion: string;
  severity: { level: number; label: string; reason: string };
  exposure: { level: number; label: string; reason: string };
  status: { key: string; label: string };
  actionable: string[];
  adjustments: string[];
  total: number;
  notes: string[];
};

/**
 * An incident report written by AI from the source articles. Risk fields are
 * present when the model judged them (Claude); the free local model leaves them
 * out and the site rates the event with the rules, using the AI's title and summary.
 */
export type AiReport = {
  model: string;
  generatedAt: string;
  sourceUrls: string[];
  isFoodSafetyEvent?: boolean;
  title: string;
  summary: string;
  sections: Array<{ heading: string; body: string }>;
  severity?: 0 | 1 | 2 | 3 | 4;
  severityReason?: string;
  exposure?: 0 | 1 | 2 | 3;
  exposureReason?: string;
  status?: "official_confirmed" | "official_investigating" | "media_report" | "follow_up" | "routine_pass" | "regulation" | "commentary";
  facts: StructuredFacts;
  actions: Array<{ audience: string; title: string; detail: string }>;
};

export type RelatedSource = { source: string; sourceUrl: string; publishedAt: string; sourceType: NewsItem["sourceType"] };

export type NewsItem = {
  id: string;
  title: string;
  source: string;
  sourceUrl: string;
  sourceType: "國內政府" | "國際機構" | "國內媒體" | "國際媒體";
  publishedAt: string;
  risk: RiskLevel;
  riskScore: number;
  relevance: number;
  category: string;
  region: string;
  summary: string;
  details?: string;
  /** The title (and summary) came from a rule-based fallback because translation failed. */
  titleIsFallback?: boolean;
  eventKey?: string;
  facts?: StructuredFacts;
  riskBreakdown?: RiskBreakdown;
  /** For 法規更新: when the rule takes effect (or when it was announced). */
  effectiveDate?: { date: string; kind: "effective" | "announced" };
  ai?: AiReport;
  relatedSources?: RelatedSource[];
  eventSourceCount?: number;
  reportCount?: number;
  whyItMatters: string;
  suggestedAction: string;
  tags: string[];
  image: string;
  imageAlt: string;
};

export type MonitorSummary = {
  id: string;
  scheduledAt: string;
  startedAt: string;
  finishedAt: string;
  recovered: boolean;
  trigger: string | null;
  sourceCount: number;
  successfulSources: number;
  failedSources: number;
  foundCount: number;
  savedCount: number;
  status: "success" | "partial" | "failed";
  summary: string;
  newsSummary: string;
};

export type MonitoringHealth = {
  status: "healthy" | "running" | "pending" | "overdue";
  latestSlotLabel: string;
  latestScheduledAt: string;
  lastCompletedAt: string | null;
  trigger: string | null;
};

export type ActionItem = {
  audience: string;
  title: string;
  detail: string;
};

export type DailySummary = {
  dateKey: string;
  generatedAt: string;
  articleCount: number;
  reportCount?: number;
  highRiskCount: number;
  sourceCount: number;
  headline: string;
  overview: string;
  categorySummary: string;
  highlights: Array<Pick<NewsItem, "id" | "title" | "risk">>;
  actions: string[];
};

export type DashboardStats = {
  eventCount: number;
  reportCount: number;
  highRiskCount: number;
  criticalCount: number;
  highestRiskScore: number;
  riskCounts: Record<RiskLevel, number>;
  activePublisherCount: number;
  monitoredChannelCount: number;
  lastUpdatedAt: string | null;
  trend: Array<{ dateKey: string; eventCount: number; highRiskCount: number }>;
};

const riskRank: Record<RiskLevel, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export function groupNewsEvents(items: NewsItem[]): NewsItem[] {
  const groups = new Map<string, NewsItem[]>();
  for (const item of items) {
    const key = item.eventKey || item.sourceUrl || item.id;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()].map(([eventKey, reports]) => {
    const sorted = [...reports].sort((a, b) => {
      const officialA = /政府|機構/.test(a.sourceType) ? 1 : 0;
      const officialB = /政府|機構/.test(b.sourceType) ? 1 : 0;
      return officialB - officialA || b.riskScore - a.riskScore || new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });
    const representative = sorted[0];
    const relatedSources = [...new Map(sorted.map((report) => [report.sourceUrl, {
      source: report.source,
      sourceUrl: report.sourceUrl,
      publishedAt: report.publishedAt,
      sourceType: report.sourceType,
    }])).values()];
    return {
      ...representative,
      eventKey,
      relatedSources,
      eventSourceCount: new Set(relatedSources.map((source) => source.source)).size,
      reportCount: relatedSources.length,
    };
  }).sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

export function buildActionItems(item: NewsItem): ActionItem[] {
  if (item.ai?.actions.length) return item.ai.actions;
  const category = item.category;
  if (category === "法規更新") {
    return [
      { audience: "採購", title: "確認生效日期與適用品項", detail: "對照公告內容，列出公司採購品項中受影響的原料、添加物或標示項目，以及需要完成調整的日期。" },
      { audience: "採購", title: "請供應商提供符合文件", detail: "要求相關供應商在生效前提供符合新規定的規格書、檢驗報告或標示樣張，並更新合格供應商資料。" },
      { audience: "公司／餐飲管理", title: "更新驗收與稽核檢核表", detail: "把新規定的限量、標示或檢驗要求加入進貨驗收與供應商稽核項目，並保留更新紀錄。" },
    ];
  }
  const urgent = item.risk === "critical" || item.risk === "high";
  const shared: ActionItem[] = [
    {
      audience: "公司／餐飲管理",
      title: "完成品項比對並留下紀錄",
      detail: `以「${item.title}」中的品牌、批號、產地、供應商與有效日期逐項比對採購及庫存；即使未命中，也保存查核日期與結果。`,
    },
    {
      audience: "員工",
      title: "回報疑似品項或不適",
      detail: "若曾食用疑似品項、看到相同包裝，或多人在共同用餐後出現不適，先停止食用並向餐飲、職安或健康管理窗口回報。",
    },
  ];

  if (/中毒|微生物|病原/.test(category)) {
    return [
      {
        audience: "公司／餐飲管理",
        title: "封存留樣與關鍵紀錄",
        detail: "立即保留當餐留樣、菜單、食材批號、中心溫度、冷藏溫度與供餐人員紀錄，避免在釐清前丟棄證據。",
      },
      {
        audience: "公司／餐飲管理",
        title: "確認是否形成共同症狀",
        detail: "由健康或職安窗口彙整用餐時間、症狀開始時間與就醫情形；兩人以上出現相似症狀時，依所在地規定聯繫衛生單位。",
      },
      {
        audience: "員工",
        title: "記錄餐食與症狀時間",
        detail: "記下最近 72 小時共同餐食、症狀及開始時間；若持續嘔吐、血便、高燒或脫水，儘速就醫並告知共同用餐史。",
      },
      ...shared,
    ];
  }

  if (/回收|下架|食用油|污染物/.test(category)) {
    return [
      {
        audience: "公司／餐飲管理",
        title: urgent ? "先隔離，確認前不要供餐" : "隔離疑似批次",
        detail: "將相符或尚無法確認的原料貼上停用標示並移出可領用區，避免新舊批次混放或在確認前繼續使用。",
      },
      {
        audience: "公司／餐飲管理",
        title: "向供應商索取書面證明",
        detail: "要求供應商提供受影響批號、出貨流向、退換貨方式與替代品證明，並核對公司實際到貨單與發票。",
      },
      {
        audience: "員工",
        title: "保留包裝與購買資訊",
        detail: "若持有疑似產品，先停止食用，不自行丟棄包裝；拍下品牌、批號、效期與購買地點，依官方公告辦理退換貨。",
      },
      ...shared,
    ];
  }

  if (/過敏原|標示/.test(category)) {
    return [
      {
        audience: "公司／餐飲管理",
        title: "同步修正菜單與現場標示",
        detail: "核對外包餐點、半成品與調味料的過敏原聲明，更新菜單、餐牌及點餐系統，並通知第一線供餐人員。",
      },
      {
        audience: "公司／餐飲管理",
        title: "避免交叉接觸",
        detail: "疑似品項停用後，同步清潔接觸器具與工作區，確認替代食材沒有共線生產或相同過敏原風險。",
      },
      {
        audience: "員工",
        title: "過敏者不要試吃確認",
        detail: "對相關成分過敏者應直接停止食用並確認餐點內容；若出現呼吸困難、喉嚨腫脹或全身性反應，立即求助急救。",
      },
      ...shared,
    ];
  }

  if (/農藥|殘留|稽查|抽驗/.test(category)) {
    return [
      {
        audience: "公司／餐飲管理",
        title: "追到供應批次與產地",
        detail: "以進貨單確認品名、產地、供應日期與供應商；命中公告品項時先停用，並向供應商確認退貨與替代批次。",
      },
      {
        audience: "公司／餐飲管理",
        title: "複核驗收與清洗流程",
        detail: "確認蔬果驗收、可追溯文件、清洗與分切流程均有紀錄；不要以清洗取代對不合格批次的停用或退貨。",
      },
      {
        audience: "員工",
        title: "不要自行處理已公告品項",
        detail: "若餐點或福利品可能命中公告，不以削皮、清洗或加熱自行判定安全，先向公司餐飲窗口確認處置結果。",
      },
      ...shared,
    ];
  }

  return [
    {
      audience: "公司／餐飲管理",
      title: "指定負責人追蹤原始來源",
      detail: "由採購、餐飲或職安窗口在今日下班前完成一次品項比對，並記錄後續公告的追蹤日期與負責人。",
    },
    {
      audience: "公司／餐飲管理",
      title: "通知供餐與採購端",
      detail: `把事件分類「${item.category}」及原始連結提供給供應商與現場主管，確認目前使用品項是否涉及同品牌、原料或產地。`,
    },
    ...shared,
  ];
}

function topValues(values: string[], limit = 2) {
  const counts = values.reduce<Record<string, number>>((acc, value) => {
    acc[value] = (acc[value] ?? 0) + 1;
    return acc;
  }, {});

  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant"))
    .slice(0, limit)
    .map(([value]) => value);
}

export function buildDailyNewsSummary(
  dateKey: string,
  items: NewsItem[],
  generatedAt = new Date().toISOString(),
): DailySummary {
  const reportCount = new Set(items.map((item) => item.sourceUrl || item.id)).size;
  const uniqueItems = groupNewsEvents(items)
    .sort((a, b) =>
      riskRank[b.risk] - riskRank[a.risk]
      || b.riskScore - a.riskScore
      || new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    );
  const highRiskCount = uniqueItems.filter((item) => item.risk === "critical" || item.risk === "high").length;
  const sources = new Set(uniqueItems.flatMap((item) => item.relatedSources?.map((source) => source.source) ?? [item.source]));
  const categories = topValues(uniqueItems.map((item) => item.category), 3);
  const regions = topValues(uniqueItems.map((item) => item.region), 3);
  const highlights = uniqueItems.slice(0, 5).map(({ id, title, risk }) => ({ id, title, risk }));
  const categorySummary = categories.length > 0
    ? `主要議題為${categories.join("、")}；影響區域以${regions.join("、") || "待確認區域"}為主。`
    : "當日未發現可列入日報的食安事件。";
  const headline = uniqueItems.length === 0
    ? "今日監測未見新增食安事件"
    : highRiskCount > 0
      ? `今日 ${highRiskCount} 個高風險以上事件需優先處理`
      : `今日共掌握 ${uniqueItems.length} 個食安事件，未見高風險事件`;
  const overview = uniqueItems.length === 0
    ? "四輪監測已完成，今日來源中未擷取到符合刊登與風險規則的食品安全新聞；既有 30 天事件仍持續保留追蹤。"
    : `今日共整理 ${uniqueItems.length} 個食安事件、${reportCount} 則來源報導，來自 ${sources.size} 個發布來源，其中高風險以上 ${highRiskCount} 個。${categorySummary}${highlights.length > 0 ? ` 優先關注「${highlights[0].title}」。` : ""}`;

  const actionPool = uniqueItems.flatMap((item) => buildActionItems(item))
    .filter((action) => action.audience === "公司／餐飲管理")
    .map((action) => `${action.title}：${action.detail}`);
  const actions = [...new Set(actionPool)].slice(0, 4);
  if (actions.length === 0) {
    actions.push("確認今日四輪監測均已完成，並將查核結果留存於餐飲或職安管理紀錄。", "持續追蹤既有高風險事件是否新增批號、流向或回收資訊。");
  }

  return {
    dateKey,
    generatedAt,
    articleCount: uniqueItems.length,
    reportCount,
    highRiskCount,
    sourceCount: sources.size,
    headline,
    overview,
    categorySummary,
    highlights,
    actions,
  };
}

export function buildMonitorNewsDigest(items: NewsItem[], foundCount = items.length) {
  const reportCount = new Set(items.map((item) => item.sourceUrl || item.id)).size;
  const uniqueItems = groupNewsEvents(items);
  if (uniqueItems.length === 0) {
    return foundCount > 0
      ? `本輪有 ${foundCount} 則候選資料，但目前沒有可整理的文章標題；請以快訊列表更新結果為準。`
      : "本輪未擷取到新的食品安全新聞，維持既有 30 天事件追蹤。";
  }

  const highRiskCount = uniqueItems.filter((item) => item.risk === "critical" || item.risk === "high").length;
  const categories = topValues(uniqueItems.map((item) => item.category));
  const regions = topValues(uniqueItems.map((item) => item.region));
  const importantItems = [...uniqueItems]
    .sort((a, b) =>
      riskRank[b.risk] - riskRank[a.risk] ||
      b.riskScore - a.riskScore ||
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    )
    .slice(0, 3);
  const headlineCopy = importantItems.map((item) => `「${item.title}」`).join("、");
  const riskCopy = highRiskCount > 0 ? `高風險以上 ${highRiskCount} 則` : "未見高風險以上事件";
  const categoryCopy = categories.length > 0 ? `主題集中在 ${categories.join("、")}` : "主題分布較分散";
  const regionCopy = regions.length > 0 ? `主要涉及 ${regions.join("、")}` : "涉及區域仍待確認";

  return `本輪統計到 ${uniqueItems.length} 個事件、${reportCount} 則來源報導，${riskCopy}，${categoryCopy}，${regionCopy}。代表事件包括 ${headlineCopy}。`;
}

export function buildMonitorSummaryText(input: {
  sourceCount: number;
  successfulSources: number;
  failedSources: number;
  foundCount: number;
  savedCount: number;
}) {
  const failureCopy = input.failedSources > 0
    ? `${input.failedSources} 個監測管道需複查`
    : "所有監測管道回應正常";
  const savedCopy = input.savedCount > 0
    ? `完成 ${input.savedCount} 則資料比對與更新`
    : "未發現需新增的事件";

  return `本輪完成 ${input.sourceCount} 個監測管道，成功 ${input.successfulSources} 個、${failureCopy}；取得 ${input.foundCount} 則候選報導，${savedCopy}。`;
}

export const riskMeta: Record<RiskLevel, { label: string; short: string; description: string }> = {
  critical: {
    label: "立即處置",
    short: "立即處置",
    description: "危害嚴重，且可能已進入公司供應鏈。今天就盤點庫存、暫停使用相符品項，並通知供應商。",
  },
  high: {
    label: "今日查核",
    short: "今日查核",
    description: "與公司常用品項或相同的供餐型態有關。今天內向供應商確認是否涉及，並留下查核紀錄。",
  },
  medium: {
    label: "持續追蹤",
    short: "持續追蹤",
    description: "目前與公司的關聯有限或仍在調查中。留意後續是否擴大，或公布品牌、批號與流向。",
  },
  low: {
    label: "資訊參考",
    short: "資訊參考",
    description: "國外事件、例行抽驗合格、司法後續或法規資訊，可作為教育訓練與稽核的參考。",
  },
};

export const sourceGroups = [
  { label: "國內政府", sources: ["食藥署（新聞、食品法規、公告）", "臺北市衛生局", "臺中市衛生局", "新竹市衛生局", "農業部農糧署", "農業部動植物防疫檢疫署"] },
  { label: "國際機構", sources: ["美國 FDA（回收、疫情）", "英國 FSA（召回、過敏原警訊）", "加拿大 CFIA（召回）", "WHO", "歐盟執委會", "香港食物安全中心"] },
  { label: "國內媒體", sources: ["三立", "東森", "中天", "TVBS", "聯合新聞網", "Yahoo 奇摩新聞", "MSN 新聞"] },
  { label: "國際媒體", sources: ["Food Safety News", "中文媒體的國際食安報導（Bing 新聞搜尋）"] },
];

const taipeiParts = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Taipei",
});

/**
 * 2026/12/04 08:06（台北時間）。自己組字串，不用瀏覽器的預設格式：
 * 建置網站的 Node 和瀏覽器在日期與時間之間放的空白字元不同，會讓 React 重新繪製整頁。
 */
export function formatDateTime(value: string) {
  const parts = Object.fromEntries(taipeiParts.formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
}

