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
