import assert from "node:assert/strict";
import test from "node:test";
import { isFoodRegulationUpdate, isPublishableFoodSafetyNews, offTopicReason } from "../app/crawlers/news-filter.ts";
import { clusterEventKeys } from "../app/crawlers/event-clustering.ts";
import { extractStructuredFacts } from "../app/crawlers/event-intelligence.ts";
import { canonicalSourceUrl, ensureTraditionalChineseTitle, isConsentBoilerplate, localizeTitle } from "../app/crawlers/content-utils.ts";

const media = "國內媒體";

test("removes items that only share food-safety vocabulary", () => {
  const excluded = [
    ["保麗龍是回收還垃圾？環境部揭正確3步驟 丟錯恐噴6千元", media],
    ["蘋果獨力撐盤！10月二手機回收市占狂飆65.2% 新機貴到逼出惜售潮", media],
    ["高血壓藥恐影響藥效！食藥署急回收8.7萬錠", media],
    ["食藥署舉辦「2026國際醫療器材法規研討會」", "國內政府"],
    ["觀光署公布旅行社黑名單 12家遭廢照、40家停業", media],
    ["吃錯一餐毀器官？醫揭食物中毒自救法", media],
    ["烤肉焦黑處別吃！除了致癌風險 你還該注意這些隱形殺手", media],
    ["新聞眼／毒油案向上延燒⋯食安治理零容忍變切香腸 在保護誰？", media],
    ["致癌油專家會議「先有結論再找證據」 陳宏達批：存在3大問題", media],
    ["去年逾5600人食品中毒 餐飲業責任險這樣保", media],
    ["週日版：抗生素", "國際媒體"],
    ["FDA任命生產安全總監", "國際媒體"],
    ["爭取行政院支持農機與設施中程計畫 農業部雙軌併進打造智慧韌性新農業", "國內政府"],
    ["針對徐姓立委今（2）日臉書貼文內容，與事實明顯不符，衛生福利部嚴正駁斥", "國內政府"],
  ];
  for (const [title, sourceType] of excluded) {
    assert.equal(isPublishableFoodSafetyNews(title, "", sourceType), false, title);
  }
  assert.equal(
    isPublishableFoodSafetyNews("嘉縣「食安優先」讓健康餐食吃得更安心", "(中央社訊息服務20260903 15:40:49)健康餐食不只要吃得健康", media),
    false,
  );
});

test("keeps similar-looking but concrete food-safety events", () => {
  const kept = [
    ["用到異常油！「曾拌麵」2款商品緊急回收 業者開放退費", media],
    ["爭鮮進口海膽卵「鎘」超標 食藥署：依法退運或銷毀", media],
    ["宜家家居「紙杯烤模」溶出值超標7倍！兩批商品將退運銷毀", media],
    ["清六食堂蒸烤蛋害176人中毒！醫：這種隔夜蛋別吃", media],
    ["天母國中營養午餐害8學生中毒！醫示警：「1食物」容易引爆", media],
    ["「化痰藥」撒地瓜球 恐觸藥事法連鎖店急下架", media],
    ["新北爆營養午餐蔬果農藥殘留不合格 劉美芳質疑：孩子吃下前攔得住嗎？", media],
    ["SUBWAY爆隱瞞麵包成分違規！網怒轟：沒被爆就不講", media],
    ["成淵高中爆87國中生狂拉肚子! 北市勒令停業", media],
    ["麥當勞自主通報蝦排檢出動物用藥 臺北市衛生局啟動查核", "國內政府"],
    ["水晶誘惑對巧克力眼球中未申報的牛奶發出過敏警報", "國際機構"],
    ["韓國衛生機構警告諾羅病毒風險上升", "國際媒體"],
  ];
  for (const [title, sourceType] of kept) {
    assert.equal(offTopicReason(title, "", sourceType), null, title);
  }
  assert.equal(
    offTopicReason("嘉縣中秋食安專案抽驗結果出爐 59件應景食品檢驗全數合格", "(中央社訊息服務20260930)嘉義縣衛生局", media),
    null,
  );
});

function report(title, publishedAt, key) {
  return { id: key, title, publishedAt, sourceUrl: `https://example.test/${key}`, eventKey: `event-${key}` };
}

test("merges different outlets' headlines about the same incident", () => {
  const keys = clusterEventKeys([
    report("SUBWAY爆「麵包藏違禁成分、醬料致癌」 業者認了：已下架", "2026-09-17T02:00:00Z", "a"),
    report("SUBWAY遭前員工爆料「麵包檢出違禁品、千島醬有致癌油」業者全認了！", "2026-09-17T05:00:00Z", "b"),
    report("好市多紐西蘭草莓檢出2農藥超標 逾1.1公噸遭邊境攔截、退運", "2026-11-24T05:00:00Z", "c"),
    report("好市多「紐西蘭草莓」檢出2農藥超標！1.1噸遭攔截", "2026-11-24T06:00:00Z", "d"),
  ]);
  assert.equal(keys[0], keys[1]);
  assert.equal(keys[2], keys[3]);
  assert.notEqual(keys[0], keys[2]);
});

test("does not merge different events that share template wording", () => {
  const pairs = [
    ["花生因沙門氏菌污染被召回", "蛋類產品因沙門氏菌污染風險宣布回收"],
    ["臺北市政府衛生局公布115年速食麵抽驗結果", "臺北市政府衛生局公布115年度素食食品抽驗結果"],
    ["不要食用一批可能受李斯特菌污染的進口塗抹醬產品", "不要食用一批可能受李斯特菌污染的法國芝士"],
    ["發布者平台：食品安全教育月今天開始", "相關食品產品發布食品安全警示"],
  ];
  for (const [a, b] of pairs) {
    const keys = clusterEventKeys([report(a, "2026-10-01T00:00:00Z", "a"), report(b, "2026-10-01T01:00:00Z", "b")]);
    assert.notEqual(keys[0], keys[1], `${a} / ${b}`);
  }
});

test("does not chain the same headline across more than a week", () => {
  const title = "雲林羊肉驗出戴奧辛超標 飼養場8羊已銷毀";
  const keys = clusterEventKeys([
    report(title, "2026-07-01T00:00:00Z", "a"),
    report(title, "2026-07-04T00:00:00Z", "b"),
    report(title, "2026-07-07T00:00:00Z", "c"),
    report(title, "2026-07-10T00:00:00Z", "d"),
  ]);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[0], keys[3]);
});

test("extracts substances, not sentence fragments or legal limits", () => {
  const text = "紐西蘭鮮草莓檢出殺菌劑Fenhexamid 0.03 ppm，超過不得檢出的規定；越南西芹檢出待克利0.05 ppm，也超過法規容許值0.01 ppm。秘魯黑藜麥檢出鎘0.2 mg/kg，超過規定的0.1 mg/kg。中聯大豆油檢出苯(a)駢芘含量為12 ppb。";
  const results = extractStructuredFacts(text).testResults;
  assert.deepEqual(results.map((result) => [result.analyte, result.value]), [
    ["Fenhexamid", "0.03"],
    ["待克利", "0.05"],
    ["鎘", "0.2"],
    ["苯駢芘", "12"],
  ]);
});

test("detects cookie consent pages captured as article text", () => {
  assert.equal(isConsentBoilerplate("Your privacy is important to us If you would like to customise your choices"), true);
  assert.equal(isConsentBoilerplate("台北市衛生局今日公布抽驗結果，共4件不合格。"), false);
});

test("keeps the company name when an English recall headline cannot be translated", () => {
  assert.equal(
    ensureTraditionalChineseTitle("Lidl US Recalls Eridanous crackers due to undeclared wheat and milk"),
    "Lidl US 零食產品因未標示牛奶過敏原宣布回收",
  );
  assert.deepEqual(localizeTitle("美國食品藥物管理局宣布回收可能受沙門氏菌污染的食品"), {
    title: "美國食品藥物管理局宣布回收可能受沙門氏菌污染的食品",
    fallback: false,
  });
  assert.equal(localizeTitle("Rice balls recalled due to undeclared milk").fallback, true);
});

test("removes award, certification and event promotion stories", () => {
  const excluded = [
    "從在地採購到透明溯源 飛天豬三款火鍋肉片揭露碳足跡 大安區農會獲2026淨零永續農業獎特優",
    "南投衛生局「關鍵食安管理計畫」榮獲智慧城市大調查「安心城市」食安專案獎",
    "認明「國產蜂蜜雙標章」 送出最在地的甜蜜祝福",
    "暑假最夯體驗！「小小營養師探索營」開放報名 世代共融玩出健康力",
  ];
  for (const title of excluded) assert.equal(offTopicReason(title, "", media), "得獎宣傳", title);
  // A hazard in the headline means it is still an event, even at an award-winning shop.
  assert.equal(offTopicReason("必比登名店麵線驗出大腸桿菌超標 衛生局限期改善", "", media), null);
});

test("keeps food regulation updates and drops drug and device notices", () => {
  const food = [
    "農藥殘留容許量標準",
    "以果糖基轉移酶製得之食品原料菊糖之使用限制及標示規定",
    "修正「食品中動物用藥殘留量檢驗方法－Avermectin類抗生素之檢驗」，並自中華民國一百十六年七月一日生效。",
    "修正「食品添加物規格檢驗方法－鹿角菜膠」，並自即日生效。",
  ];
  const other = [
    "公告修正「西藥查驗登記審查費收費標準」",
    "預告修正「藥品查驗登記審查準則」部分條文草案",
    "公告修訂「醫療器材臨床試驗計畫案申請須知」， 並自115年10月5日生效。",
    "116年度「強化藥品韌性之學名藥療效分析暨普及化」公開徵求說明書",
  ];
  for (const title of food) {
    assert.equal(isFoodRegulationUpdate(title), true, title);
    assert.equal(isPublishableFoodSafetyNews(title, "", "國內政府"), true, title);
  }
  for (const title of other) assert.equal(isFoodRegulationUpdate(title), false, title);
});

test("exports archive entries as CSV that Excel opens correctly", async () => {
  const { toCsv } = await import("../app/archive/archive-entry.ts");
  const csv = toCsv([{
    id: "a1", title: "標題，含逗號與\"引號\"", risk: "high", riskScore: 70, publishedAt: "2026-12-01T03:00:00Z",
    source: "中天新聞網", sourceUrl: "https://example.test/a", sourceType: "國內媒體", region: "台灣", category: "農藥殘留",
    tags: [], reportCount: 2, eventSourceCount: 2, sources: ["中天新聞網", "聯合新聞網"],
  }], (id) => `https://site.test/news/${id}/`);
  assert.ok(csv.startsWith("﻿發布時間,處置等級"));
  assert.match(csv, /今日查核,70,"標題，含逗號與""引號""",農藥殘留/);
  assert.match(csv, /中天新聞網、聯合新聞網,https:\/\/example\.test\/a,https:\/\/site\.test\/news\/a1\//);
});

test("never merges different regulations that have similar names", () => {
  const keys = clusterEventKeys([
    { id: "a", title: "水產加工食品業應符合食品安全管制系統準則之規定", publishedAt: "2026-03-17T00:00:00Z", sourceUrl: "https://example.test/a", eventKey: "event-a", category: "法規更新" },
    { id: "b", title: "肉類加工食品業應符合食品安全管制系統準則之規定", publishedAt: "2026-03-17T00:00:00Z", sourceUrl: "https://example.test/b", eventKey: "event-b", category: "法規更新" },
  ]);
  assert.notEqual(keys[0], keys[1]);
});

test("drops abuse and crime stories that only mention food, keeps whistleblower contamination reports", () => {
  assert.equal(offTopicReason("影音／宗教學校傳虐待！學生控遭「灌顏料掐脖」還被迫吃發霉饅頭", "", "國內媒體"), "非食品事件");
  assert.equal(offTopicReason("沒見過生父！寄養家庭「關狗籠虐待」 混血女星曾靠過期食物維生", "", "國內媒體"), "非食品事件");
  assert.equal(offTopicReason("養樂多中壢工廠爆職場霸凌 日籍吹哨者揭「蟑螂汙染產品」慘離職", "", "國內媒體"), null);
  assert.equal(offTopicReason("幼兒園疑食物中毒 家長控園方虐待隱匿", "", "國內媒體"), null);
});

test("drops food culture, restaurant closures and food-waste campaigns without a food-safety signal", () => {
  assert.equal(offTopicReason("如秋光消逝的基隆五層豬腸湯 還有中山二路的涎愛點心", "五層豬腸湯已於11月8日停業，西岸碼頭的美食風景缺了一塊。", "國內媒體"), "無食安訊號");
  assert.equal(offTopicReason("必比登6連霸名店「阿坤麵」突停業 老饕急問：還吃得到嗎？", "", "國內媒體"), "無食安訊號");
  assert.equal(offTopicReason("家戶每年浪費106個便當 環境部推「剛剛好」惜食", "主要原因是忘記冰箱存量而放到過期。", "國內媒體"), "惜食環保");
});

test("keeps hygiene, foreign-object and contamination stories from commercial media", () => {
  assert.equal(offTopicReason("「1知名餐酒館」飲料驚見活蛞蝓！店員竟喊正常 業者急道歉停業", "", "國內媒體"), null);
  assert.equal(offTopicReason("知名湯包店遭爆「剩食回收再出餐」! 噁照流出 網轟：老鼠竄腳邊", "", "國內媒體"), null);
  assert.equal(offTopicReason("手搖飲喝到「釘書機」！清心福全認疏失 道歉：全台門市停用", "", "國內媒體"), null);
  assert.equal(offTopicReason("成淵高中87學生腹瀉 疑營養午餐肉品釀食物中毒", "", "國內媒體"), null);
});

test("consumer electronics launches are not food news", () => {
  assert.equal(offTopicReason("AirPods 5與小米手環限量開售，地標網通台北華山店開幕當日"), "非食品事件");
  assert.equal(offTopicReason("新店開幕首日爆食物中毒 20人送醫"), null);
});

test("price, inflation and animal-control news are not food safety", () => {
  assert.equal(offTopicReason("11月通膨率2.53%連七月超標 外食費連六月上漲3%", "主計總處公布CPI年增率。", "國內媒體"), "物價經濟");
  assert.equal(offTopicReason("影/米克斯犬遭鼬獾追逐恐染狂犬病 飼主違規恐遭罰3.3萬", "未定期施打狂犬病疫苗。", "國內媒體"), "動物防疫");
  // Kept: hazards in livestock, hygiene in a shop, and shortages that reach school lunches.
  assert.equal(offTopicReason("冒用牧場名義送宰病羊！又驗出戴奧辛超標 黑心飼主3萬元交保", "", "國內媒體"), null);
  assert.equal(offTopicReason("上海餛飩店爆噁心畫面！抹布擦完狗屁股又擦料理檯 連鎖品牌急切割", "", "國內媒體"), null);
  assert.notEqual(offTopicReason("食用油漲價風暴1／食用油一日三價有錢未必買得到 全校動員排隊才保住營養午餐", "", "國內媒體"), "物價經濟");
});

test("traffic, assault, child neglect and life stories are not food safety", () => {
  assert.equal(offTopicReason("7旬翁「單手扛紙箱」騎腳踏車猛晃！狂飄酒味慘了⋯急喊：幫店家回收", "", "國內媒體"), "非食品事件");
  assert.equal(offTopicReason("見騎士違規竟動私刑...台中男拿熱湯麵砸頭辯「見義勇為」 法官不埋單", "", "國內媒體"), "非食品事件");
  assert.equal(offTopicReason("冰箱、櫥櫃全上掛鎖不給吃喝！美狠媽獨留6童在蟑螂屋被捕", "", "國內媒體"), "非食品事件");
  assert.equal(offTopicReason("77歲獨居老翁冰箱藏滿過期豆腐 情緒失控怒吼女兒背後真相曝光", "", "國內媒體"), "生活故事");
  // Kept: a real hygiene finding that mentions a fridge.
  assert.equal(offTopicReason("成淵高中87學生吃完午餐「集體腹瀉」！冰箱髒、地面積水 衛生局揪5缺失", "", "國內媒體"), null);
});

test("celebrity and cheerleader gossip is not food news", () => {
  assert.equal(offTopicReason("啦啦隊女神怎麼了？突認吃狗罐頭：味道蠻淡的 愛地下室發霉味", "", "國內媒體"), "娛樂新聞");
  assert.equal(offTopicReason("網紅爆料知名牛排館吃出蟑螂 衛生局稽查", "", "國內媒體"), null);
});

test("keeps different notices from the same agency apart (CFIA recalls of 2026-12)", () => {
  const cfia = (title, publishedAt, slug, eventKey) => ({
    title, publishedAt, id: slug, eventKey, sourceType: "國際機構", source: "Canadian Food Inspection Agency",
    sourceUrl: `https://recalls-rappels.canada.ca/en/alert-recall/${slug}`,
  });
  const keys = clusterEventKeys([
    // Same derived key (雞肉＋過敏原＋國際) as a November Food Safety News story about another recall.
    cfia("Dal & Chal 品牌黃油咖哩雞因未申報花生和芥末而被召回", "2026-12-18T12:00:00Z", "dal-chal", "event-1dh119a"),
    { title: "雞肉產品因未標示過敏原宣布回收", publishedAt: "2026-11-07T12:00:00Z", id: "fsn", eventKey: "event-1dh119a", sourceType: "國際媒體", source: "Food Safety News", sourceUrl: "https://www.foodsafetynews.com/2026/11/betterballen" },
    cfia("總統之選品牌無麩質雞肉條、無麩質雞肉漢堡和無麩質雞塊因未申報小麥而被召回", "2026-12-17T12:00:00Z", "presidents-choice", "event-133enup"),
    cfia("Factor品牌卡普雷塞雞肉通心粉配香蒜奶油和菠菜因未申報雞蛋而被召回", "2026-12-16T12:00:00Z", "factor", "event-e5f3qf"),
  ]);
  assert.notEqual(keys[0], keys[1]);
  assert.equal(new Set([keys[0], keys[2], keys[3]]).size, 3);
});

test("uses the public address of Canadian recalls", () => {
  assert.equal(
    canonicalSourceUrl("https://rsams-drupal-nginx/en/alert-recall/factor-brand"),
    "https://recalls-rappels.canada.ca/en/alert-recall/factor-brand",
  );
  assert.equal(canonicalSourceUrl("https://www.fda.gov/a"), "https://www.fda.gov/a");
});
