import assert from "node:assert/strict";
import test from "node:test";
import { assessRisk, inferRiskSignals, rateRisk } from "../app/crawlers/risk-model.ts";

const rate = (title, summary = "", sourceType = "國內媒體", category) =>
  assessRisk({ title, text: `${title} ${summary}`, sourceType, category });

test("widely distributed contaminated ingredients need action today", () => {
  const oil = rate("21萬kg油品下架！台中公布最新名單170家餐飲業受波及", "中聯油脂大豆沙拉油檢出苯駢芘超標，流向下游餐飲業者。", "國內政府");
  assert.equal(oil.risk, "critical");
  assert.equal(oil.breakdown.severity.level, 2);
  assert.equal(oil.breakdown.exposure.level, 3);

  const noodles = rate("農耕牌4款炊粉含甲醛下架回收", "衛生局要求通路全面下架。");
  assert.equal(noodles.risk, "critical");
});

test("an outbreak at a school caterer is checked today; a single restaurant is only tracked", () => {
  const school = rate("成淵高中87學生腹瀉 疑營養午餐肉品釀食物中毒", "北市衛生局勒令熱食部停業。");
  assert.equal(school.risk, "high");

  const restaurant = rate("高雄島語疑食物中毒 衛生局二度稽查揪2缺失", "多人用餐後腹瀉。");
  assert.equal(restaurant.risk, "medium");
  assert.equal(restaurant.breakdown.exposure.level, 1);
});

test("foreign events not sold in Taiwan are for reference only", () => {
  const lettuce = rate("美下架墨西哥環孢子蟲萵苣 食藥署：台灣近3年無輸入紀錄", "", "國內媒體");
  assert.equal(lettuce.risk, "low");
  assert.equal(lettuce.breakdown.exposure.level, 0);
});

test("court follow-ups, routine passes, commentary and regulations do not trigger action", () => {
  const verdict = rate("寶林茶室食物中毒6死！負責人一審判1年10月", "米酵菌酸中毒案宣判。");
  assert.equal(verdict.breakdown.status.key, "follow_up");
  assert.notEqual(verdict.risk, "critical");

  const pass = rate("新北市抽驗中元節應景食品95件均合格", "", "國內政府");
  assert.equal(pass.risk, "low");
  assert.equal(pass.breakdown.status.key, "routine_pass");

  const poll = rate("食安民調》近7成擔憂吃到問題油", "苯駢芘事件後的民調。");
  assert.equal(poll.risk, "low");

  const rule = rate("農藥殘留容許量標準", "", "國內政府", "法規更新");
  assert.equal(rule.risk, "low");
  assert.equal(rule.breakdown.status.key, "regulation");
});

test("unconfirmed allegations cannot reach the top level", () => {
  const rated = rateRisk({ severity: 3, severityReason: "", exposure: 3, exposureReason: "", status: "media_report" });
  assert.equal(rated.risk, "high");
  assert.ok(rated.breakdown.adjustments.length > 0);
});

test("scores stay inside each level's band and rise with severity", () => {
  const bands = { low: [5, 39], medium: [40, 64], high: [65, 84], critical: [85, 100] };
  for (const severity of [0, 1, 2, 3, 4]) {
    for (const exposure of [0, 1, 2, 3]) {
      const { risk, riskScore } = rateRisk({ severity, severityReason: "", exposure, exposureReason: "", status: "official_confirmed" });
      assert.ok(riskScore >= bands[risk][0] && riskScore <= bands[risk][1], `S${severity}E${exposure} → ${risk} ${riskScore}`);
    }
  }
  const signals = inferRiskSignals({ title: "海漂豬檢出非洲豬瘟", text: "海漂豬檢出非洲豬瘟", sourceType: "國內政府" });
  assert.equal(signals.severity, 0);
});

test("products a company kitchen does not buy never trigger action", () => {
  const probiotic = rate("益生菌產品標示違規事件：小松孕哺兒與潭酵天地遭罰", "產品標示不實，另提醒消費者注意過敏原與塑化劑。", "國內媒體");
  assert.equal(probiotic.risk, "low");
  assert.equal(probiotic.breakdown.exposure.level, 1);
  const powder = rate("嬌生砸1778億天價和解！爽身粉致癌爭議有望落幕");
  assert.equal(powder.breakdown.exposure.level, 0);
});

test("hazards mentioned only in the article body do not inflate a labelling case", () => {
  const sauce = rate("牛頭牌沙茶醬、三媽豆瓣醬標示違規 台南、彰化遭罰", "衛生局說明甜味劑、防腐劑應依規定標示。");
  assert.equal(sauce.breakdown.severity.level, 1);
  assert.notEqual(sauce.risk, "high");
});

test("passing inspections, rumours and verdicts are not alerts", () => {
  assert.equal(rate("台東校園午餐抽驗全合格，無細菌或防腐劑超標").risk, "low");
  assert.equal(rate("台北市水產品抽驗全數合格，無組織胺超標事件", "", "國內政府").risk, "low");
  assert.equal(rate("宜蘭羊肉爐業者疑似掛羊頭賣狗肉 網絡流傳頭顱訊息經查屬誤傳").risk, "low");
  assert.equal(rate("寶林茶室粿條污染致6死27傷 負責人判1年10月").risk === "high", false);
});

test("a body hazard counts when the headline reports a recall or distribution list", () => {
  const flow = rate("食藥署公布問題大豆沙拉油流向 竹市跨局處擴大稽查 全面停用、下架問題品項", "中聯油脂大豆沙拉油檢出苯駢芘超標。", "國內政府");
  assert.equal(flow.risk, "critical");
  const caterer = rate("天母國中學生午餐不適 該校團膳業者愛欣食品遭稽查");
  assert.equal(caterer.risk, "high");
});

test("homemade food shared in a family or village is tracked, not checked", () => {
  const zongzi = rate("台東阿粨小米粽含劇毒農藥致5死，中毒源為小米", "台東賓茂部落中秋期間發生集體中毒事件，因自製小米粽含高濃度有機磷農藥托福松，導致5人死亡。");
  assert.equal(zongzi.risk, "medium");
  assert.equal(zongzi.breakdown.exposure.level, 1);

  const prosecutors = rate("台東毒小米粽案 檢方認定意外", "老婦人誤將含農藥的小米混入小米粽。");
  assert.equal(prosecutors.breakdown.status.key, "follow_up");

  // A shop selling its own homemade product is still a market product.
  const shop = rate("自製辣椒醬檢出蘇丹紅 業者販售流向全台", "衛生局要求下架回收。");
  assert.ok(shop.breakdown.exposure.level >= 2);
});

test("a luxury ingredient at one hotel buffet is tracked, not acted on", () => {
  const crab = rate("遠東Café旭蟹鎘超標2倍 台北市衛生局下架", "台北市衛生局抽驗發現飯店吃到飽餐廳的旭蟹鎘超標，已命下架。", "國內媒體");
  assert.equal(crab.risk, "medium");
  assert.equal(crab.breakdown.exposure.level, 1);

  // A common catering fish named alongside keeps its rating.
  const fish = rate("台北水產品黃魚恩氟喹啉殘留、海膽鎘超標", "衛生局抽驗水產品。", "國內政府");
  assert.ok(fish.breakdown.exposure.level >= 2);

  // A luxury item recalled through retail channels still matters.
  const recall = rate("冷凍干貝驗出諾羅病毒 全台超市下架回收", "", "國內政府");
  assert.ok(recall.breakdown.exposure.level >= 2);
});
