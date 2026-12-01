export type RiskLevel = "critical" | "high" | "medium" | "low";

export type StructuredFacts = {
  products: string[];
  brands: string[];
  batchNumbers: string[];
  expiryDates: string[];
  testResults: Array<{ analyte: string; value: string; unit: string; limit?: string }>;
  locations: string[];
};

export type RiskBreakdown = {
  modelVersion: string;
  employeeDining: number;
  severity: number;
  scope: number;
  evidenceSpecificity: number;
  sourceCredibility: number;
  missingDataPenalty: number;
  manualAdjustment: number;
  total: number;
  notes: string[];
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
  audience: "公司／餐飲管理" | "員工";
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
  const category = item.category;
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
    label: "重大風險",
    short: "重大",
    description: "直接涉及常用餐飲原料、廣泛流通或已啟動大規模下架，需立即確認供應鏈。",
  },
  high: {
    label: "高風險",
    short: "高",
    description: "與員工餐飲、餐飲場所或常見品項高度相關，建議當日完成查核。",
  },
  medium: {
    label: "中風險",
    short: "中",
    description: "具有潛在影響，但目前地域、品牌或使用情境關聯有限，持續追蹤。",
  },
  low: {
    label: "一般關注",
    short: "一般",
    description: "政策、研究或宣導型資訊，可轉化為例行管理與教育素材。",
  },
};

export const newsItems: NewsItem[] = [
  {
    id: "zhonglian-oil-traceability",
    title: "食藥署持續更新中聯油脂案受影響產品流向",
    source: "衛生福利部食品藥物管理署",
    sourceUrl: "https://www.fda.gov.tw/tc/newsContent.aspx?cid=4&id=t634479",
    sourceType: "國內政府",
    publishedAt: "2026-07-12T15:30:00+08:00",
    risk: "critical",
    riskScore: 96,
    relevance: 98,
    category: "污染物／產品下架",
    region: "全台灣",
    summary: "食藥署說明中聯油脂案處理進度，三起苯(a)駢芘超標案例顯示原料驗收、製程與品質管制可能存在缺失，受影響油品及衍生產品持續更新流向。",
    whyItMatters: "大豆沙拉油與調合油是員工餐廳、團膳與食品加工常用原料，且事件涉及多家下游業者與衍生產品，供應鏈比對優先度極高。",
    suggestedAction: "立即比對油品品牌、製造批號與供應商；疑似品項先隔離停用，並保存進貨憑證與庫存紀錄。",
    tags: ["食用油", "苯(a)駢芘", "下架", "供應鏈"],
    image: "/news/zhonglian-oil-traceability.jpg",
    imageAlt: "食用油樣本於食品實驗室接受品質檢測的生成示意圖",
  },
  {
    id: "oil-factory-inspection",
    title: "食藥署擴大追查中聯油脂案，啟動四家工廠實地稽查與抽驗",
    source: "衛生福利部食品藥物管理署",
    sourceUrl: "https://www.fda.gov.tw/tc/newsContent.aspx?cid=4&id=t634454",
    sourceType: "國內政府",
    publishedAt: "2026-07-08T17:10:00+08:00",
    risk: "high",
    riskScore: 88,
    relevance: 95,
    category: "工廠稽查",
    region: "全台灣",
    summary: "食藥署針對問題油品擴大追查，全面啟動相關油脂工廠實地稽查及抽驗，持續釐清原料、製程與產品流向。",
    whyItMatters: "油脂原料可能流向大量餐飲與食品加工業者；工廠端查核結果將直接影響企業餐飲採購與庫存處置。",
    suggestedAction: "要求供應商提供最新官方比對結果、批號聲明與替代油品證明，未確認前避免混用庫存。",
    tags: ["食品工廠", "油脂", "稽查", "抽驗"],
    image: "/news/oil-factory-inspection.jpg",
    imageAlt: "食品安全人員於食用油工廠進行實地稽查的生成示意圖",
  },
  {
    id: "frozen-blueberries-recall",
    title: "美國 FDA：GreenWise 有機冷凍藍莓疑受 E. coli O145 污染而回收",
    source: "U.S. Food & Drug Administration",
    sourceUrl: "https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/frutas-y-hortalizas-del-sur-sa-initiates-recall-frozen-greenwise-organic-iqf-blueberries-due",
    sourceType: "國際機構",
    publishedAt: "2026-07-06T09:00:00-04:00",
    risk: "medium",
    riskScore: 64,
    relevance: 58,
    category: "微生物污染",
    region: "美國",
    summary: "美國 FDA 刊登回收公告，GreenWise 10 盎司有機單凍藍莓因可能受到 E. coli O145 污染而啟動回收。",
    whyItMatters: "冷凍莓果常用於沙拉吧、早餐、甜點與飲品；目前事件發生於美國，仍應確認是否有同品牌或同產地供應。",
    suggestedAction: "查核冷凍莓果品牌、規格、原產地與進口商；若不相符，記錄比對結果並持續追蹤即可。",
    tags: ["冷凍藍莓", "E. coli", "FDA", "回收"],
    image: "/news/frozen-blueberries-recall.jpg",
    imageAlt: "冷凍藍莓於食品微生物實驗室接受採樣的生成示意圖",
  },
  {
    id: "yam-allergen-recall",
    title: "美國 FDA：OLA-OLA 搗山藥產品因未標示牛奶過敏原而回收",
    source: "U.S. Food & Drug Administration",
    sourceUrl: "https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/faysu-inc-dba-yusol-international-foods-recalls-ola-ola-pounded-yam-due-undeclared-milk-allergen",
    sourceType: "國際機構",
    publishedAt: "2026-07-07T10:00:00-04:00",
    risk: "medium",
    riskScore: 58,
    relevance: 52,
    category: "過敏原",
    region: "美國",
    summary: "美國 FDA 刊登 OLA-OLA Pounded Yam 回收公告，產品可能含有未於標示揭露的牛奶成分，對牛奶過敏者構成風險。",
    whyItMatters: "企業餐飲的進口食品與多國料理品項可能使用類似原料；未標示過敏原是菜單資訊與供應商規格管理的重要缺口。",
    suggestedAction: "確認進口即食粉類與異國料理原料品牌，並抽查供應商過敏原聲明與現場標示是否一致。",
    tags: ["牛奶", "過敏原", "標示", "回收"],
    image: "/news/yam-allergen-recall.jpg",
    imageAlt: "山藥食品與牛奶成分於實驗室接受過敏原檢視的生成示意圖",
  },
  {
    id: "vending-machine-inspection",
    title: "臺北市衛生局加強查核食品自動販賣機保存溫度與標示",
    source: "臺北市政府衛生局",
    sourceUrl: "https://health.gov.taipei/News_Content.aspx?n=BB5A41BA1E6CA260&s=81C0C311026D523E&sms=72544237BBE4C5F6",
    sourceType: "國內政府",
    publishedAt: "2026-01-23T15:32:00+08:00",
    risk: "high",
    riskScore: 72,
    relevance: 82,
    category: "餐飲稽查",
    region: "臺北市",
    summary: "臺北市衛生局查核食品自動販賣機業者資訊、食品標示、設備清潔、保存溫度及是否陳列逾期食品，並依風險調整查核頻率。",
    whyItMatters: "企業辦公空間常設置冷藏餐盒或鮮食販賣機，保存溫度、效期與過敏原資訊直接影響員工飲食安全。",
    suggestedAction: "盤點公司內販賣機點位，確認冷藏溫度、每日效期巡檢、業者聯絡資訊與食品標示完整性。",
    tags: ["自動販賣機", "冷藏溫度", "標示", "效期"],
    image: "/news/vending-machine-inspection.jpg",
    imageAlt: "檢查冷藏鮮食販賣機溫度的生成示意圖",
  },
  {
    id: "restaurant-food-poisoning-cases",
    title: "TVBS 整理 2026 食物中毒事件：高雄春捲案與新北便當案",
    source: "TVBS 新聞網",
    sourceUrl: "https://news.tvbs.com.tw/health/3171864",
    sourceType: "國內媒體",
    publishedAt: "2026-04-07T16:55:00+08:00",
    risk: "high",
    riskScore: 84,
    relevance: 90,
    category: "食品中毒",
    region: "高雄／新北",
    summary: "TVBS 彙整高雄正義市場春捲集體中毒案與新北清六食堂疑似便當中毒案，並整理常見病原、潛伏期及就醫警訊。",
    whyItMatters: "事件涉及即食餐點、便當與大量共同飲食者，與企業餐飲的製程、留樣、蛋品與交叉污染管理高度相關。",
    suggestedAction: "複核蛋品與熟食保存流程、供餐留樣及共同飲食名冊；若員工出現群聚症狀，立即啟動通報與就醫指引。",
    tags: ["沙門氏菌", "便當", "群聚", "食品中毒"],
    image: "/news/restaurant-investigation.jpg",
    imageAlt: "衛生人員於餐飲廚房封存食品樣本的生成示意圖",
  },
  {
    id: "global-foodborne-disease-burden",
    title: "WHO：不安全食品每年造成約 8.66 億人患病",
    source: "World Health Organization",
    sourceUrl: "https://www.who.int/news/item/04-06-2026-unsafe-food-causes-866-million-illnesses-and-1.5-million-deaths-annually--young-children-at-highest-risk",
    sourceType: "國際機構",
    publishedAt: "2026-06-04T09:00:00+02:00",
    risk: "low",
    riskScore: 42,
    relevance: 55,
    category: "國際監測",
    region: "全球",
    summary: "WHO 發布更新估計，不安全食品每年造成約 8.66 億人患病、152 萬人死亡，幼兒承受不成比例的疾病負擔。",
    whyItMatters: "這是整體風險背景而非單一回收事件，可用於企業食品安全政策、教育訓練與高風險族群照護規劃。",
    suggestedAction: "納入年度食品安全訓練與供應商稽核簡報，持續強化清潔、分流、加熱、溫控與安全原料五項基礎控制。",
    tags: ["WHO", "食源性疾病", "全球負擔", "預防"],
    image: "/news/global-food-safety.jpg",
    imageAlt: "國際食品安全實驗室監測蔬果樣本的生成示意圖",
  },
  {
    id: "eu-cereulide-infant-formula",
    title: "歐盟啟動嬰兒配方奶 cereulide 毒素事件協調與加強管制",
    source: "European Commission — Food Safety",
    sourceUrl: "https://food.ec.europa.eu/food-safety/acn/acn-incidents/cereulide-incident_en",
    sourceType: "國際機構",
    publishedAt: "2026-02-24T12:00:00+01:00",
    risk: "medium",
    riskScore: 61,
    relevance: 36,
    category: "嬰幼兒食品",
    region: "歐洲聯盟",
    summary: "歐盟食品安全危機協調網路因嬰兒配方奶檢出 cereulide 毒素而啟動，並公布風險評估、檢測方法與加強輸入管制措施。",
    whyItMatters: "對一般員工餐飲直接關聯較低，但事件涵蓋國際供應鏈、毒素檢測與跨國回收，可作為供應商風險管理案例。",
    suggestedAction: "若企業托育、福利品或醫療單位涉及嬰兒配方奶，應確認品牌批號；一般餐廳則列入趨勢追蹤。",
    tags: ["歐盟", "嬰兒配方奶", "cereulide", "回收"],
    image: "/news/infant-formula-testing.jpg",
    imageAlt: "嬰兒配方奶粉於食品化學實驗室接受檢測的生成示意圖",
  },
];

export const sourceGroups = [
  { label: "國內政府", sources: ["食藥署", "新北衛生局", "臺北衛生局", "桃園衛生局", "臺中衛生局", "新竹縣衛生局", "新竹市衛生局", "高雄衛生局", "農糧署", "動植物防疫檢疫署"] },
  { label: "國際機構", sources: ["EU", "U.S. FDA", "WHO", "香港食物安全中心"] },
  { label: "國內媒體", sources: ["三立", "東森", "TVBS", "中天", "MSN 新聞", "聯合新聞網", "Yahoo 奇摩新聞"] },
  { label: "國際媒體", sources: ["Food Safety News"] },
];

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Taipei",
  }).format(new Date(value));
}

export function getRecentNewsItems(days = 30, referenceDate = new Date()) {
  const end = referenceDate.getTime();
  const cutoff = end - days * 86_400_000;

  return [...newsItems]
    .filter((item) => {
      const publishedAt = new Date(item.publishedAt).getTime();
      return publishedAt <= end && publishedAt >= cutoff;
    })
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}
