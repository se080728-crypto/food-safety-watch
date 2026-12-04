import assert from "node:assert/strict";
import test from "node:test";
import { parseBingNewsRss, parseFsaAlerts } from "../app/crawlers/feed-parsers.ts";
import { foreignRegion, isInternationalRegion } from "../app/crawlers/regions.ts";

test("reads UK FSA alerts with the problem and product names", () => {
  const [alert] = parseFsaAlerts(JSON.stringify({ items: [{
    title: "Update 1 - Healthy Fit recalls Vegan Protein Bar because of undeclared peanuts",
    alertURL: "https://alerts.food.gov.uk/news-alerts/alert/fsa-aa-54-2026-update-1",
    modified: "2026-12-03T10:00:00Z",
    problem: [{ riskStatement: "The product contains peanuts which is not mentioned on the label." }],
    productDetails: [{ productName: "Vegan Protein Bar Hazelnut Nougat" }],
  }] }));
  assert.equal(alert.title, "Healthy Fit recalls Vegan Protein Bar because of undeclared peanuts");
  assert.equal(alert.link, "https://alerts.food.gov.uk/news-alerts/alert/fsa-aa-54-2026-update-1");
  assert.match(alert.description, /peanuts.*Vegan Protein Bar Hazelnut Nougat/);
});

test("takes the original article link and outlet from Bing News RSS", () => {
  const [entry] = parseBingNewsRss(`<rss><channel><item>
    <title>誤用中國未核准原料 美國急召回逾92噸雞肉香腸</title>
    <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;url=https%3a%2f%2fsunmedia.tw%2fnews%2fabc&amp;c=1</link>
    <description>美國農業部宣布召回。</description>
    <pubDate>Thu, 03 Dec 2026 17:17:00 GMT</pubDate>
    <News:Source>商傳媒</News:Source>
  </item></channel></rss>`);
  assert.equal(entry.link, "https://sunmedia.tw/news/abc");
  assert.equal(entry.publisher, "商傳媒");
});

test("files foreign events under their country, but keeps Taiwan's border checks domestic", () => {
  assert.equal(foreignRegion("韓超商爆紅「麻糬伴手禮」大腸桿菌超標！ 業者急下架召回"), "韓國");
  assert.equal(foreignRegion("因含核桃過敏原 巧克力軟糖從15個州被召回"), "美國");
  assert.equal(foreignRegion("放6個月不壞！中國製麵包大舉入侵南韓 47種添加物掀食安恐慌"), "韓國");
  assert.equal(foreignRegion("紐西蘭草莓連2周農藥超標 720公斤遭攔截"), null);
  assert.equal(foreignRegion("美國冷凍莓果染大腸桿菌 食藥署公布台灣進口紀錄"), null);
  assert.equal(isInternationalRegion("韓國", "國內媒體"), true);
  assert.equal(isInternationalRegion("臺中市", "國內政府"), false);
  assert.equal(isInternationalRegion("台灣", "國內媒體"), false);
});
