import assert from "node:assert/strict";
import test from "node:test";
import { countyFromPublisher, parseTfdaCountyNews } from "../app/crawlers/feed-parsers.ts";
import { parseMsnJson, parseNewsSitemap, parseRss, parseYahooArchive } from "../app/crawlers/feed-parsers.ts";

test("parses UDN RSS articles with exact source links", () => {
  const entries = parseRss(`<?xml version="1.0"?><rss><channel><item>
    <title><![CDATA[問題食品啟動回收]]></title>
    <link>https://udn.com/news/story/7266/1234567</link>
    <description><![CDATA[主管機關要求問題批次下架回收。]]></description>
    <pubDate>Fri, 17 Jul 2026 10:20:00 +0800</pubDate>
  </item></channel></rss>`);

  assert.deepEqual(entries, [{
    title: "問題食品啟動回收",
    link: "https://udn.com/news/story/7266/1234567",
    description: "主管機關要求問題批次下架回收。",
    publishedAt: "Fri, 17 Jul 2026 10:20:00 +0800",
  }]);
});

test("keeps TVBS food-safety keywords from its news sitemap", () => {
  const entries = parseNewsSitemap(`<urlset><url>
    <loc>https://news.tvbs.com.tw/life/3260030</loc>
    <news:news>
      <news:publication_date>2026-07-17T11:05:32+08:00</news:publication_date>
      <news:title><![CDATA[進口蒜味花生黃麴毒素超標　北市衛生局令下架限期改善]]></news:title>
      <news:keywords><![CDATA[黃麴毒素,花生製品,食品安全,食品抽驗,食品污染]]></news:keywords>
    </news:news>
  </url></urlset>`);

  assert.deepEqual(entries, [{
    title: "進口蒜味花生黃麴毒素超標 北市衛生局令下架限期改善",
    link: "https://news.tvbs.com.tw/life/3260030",
    description: "黃麴毒素,花生製品,食品安全,食品抽驗,食品污染",
    publishedAt: "2026-07-17T11:05:32+08:00",
  }]);
});

test("parses Yahoo archive cards and their canonical publication times", () => {
  const link = "https://tw.news.yahoo.com/example-food-recall-021500123.html";
  const html = `
    <script>self.__next_f.push([1,"{\\"canonicalUrl\\":{\\"url\\":\\"${link}\\"},\\"pubDate\\":\\"2026-07-17T02:15:00Z\\"}"])</script>
    <li class="stream-card group relative flex">
      <h3><a href="${link}">進口食品驗出未標示過敏原並回收</a></h3>
      <p>業者已公布受影響批號，消費者應停止食用。</p>
    </li>`;

  assert.deepEqual(parseYahooArchive(html), [{
    title: "進口食品驗出未標示過敏原並回收",
    link,
    description: "業者已公布受影響批號，消費者應停止食用。",
    publishedAt: "2026-07-17T02:15:00Z",
  }]);
});

test("parses MSN article cards and removes tracking parameters", () => {
  const entries = parseMsnJson(JSON.stringify({ sections: [{ cards: [{
    id: "AA123",
    type: "article",
    title: "餐飲產品疑受污染啟動下架",
    abstract: "相關批次已通知通路停止販售。",
    url: "https://www.msn.com/zh-tw/news/living/example/ar-AA123?ocid=Peregrine",
    locale: "zh-tw",
    publishedDateTime: "2026-07-17T03:20:00Z",
  }] }] }));

  assert.deepEqual(entries, [{
    title: "餐飲產品疑受污染啟動下架",
    link: "https://www.msn.com/zh-tw/news/living/example/ar-AA123",
    description: "相關批次已通知通路停止販售。",
    publishedAt: "2026-07-17T03:20:00Z",
  }]);
});

test("parses the TFDA list of county health bureau press releases", () => {
  const html = "<table><tbody>\n<tr><td class=&#39;alignCenter&#39; >1</td><td width=58%  ><img src=\"images/icon/new.gif\" width=\"22\" height=\"9\" alt=\"new\"> <a href=\"csmnewsContent.aspx?mid=267&id=t634797\" title=\"&#22025;&#32681;&#24066;&#25919;&#24220;&#34907;&#29983;&#23616;&#20844;&#24067;&#12300;115&#24180;&#24230;&#31859;&#40629;&#28629;&#35069;&#21697;&#35069;&#36896;&#26989;&#31293;&#26597;&#23560;&#26696;&#12301;&#22519;&#34892;&#32080;&#26524;\">&#22025;&#32681;&#24066;&#25919;&#24220;&#34907;&#29983;&#23616;&#20844;&#24067;&#12300;115&#24180;&#24230;&#31859;&#40629;&#28629;&#35069;&#21697;&#35069;&#36896;&#26989;&#31293;&#26597;&#23560;&#26696;&#12301;&#22519;&#34892;&#32080;&#26524;</a></td><td  >&#22025;&#32681;&#24066;&#34907;&#29983;&#23616;</td><td class=&#39;alignCenter&#39; >2026/11/30</td><tr><td class=&#39;alignCenter&#39; >2</td><td width=58%  ><img src=\"images/icon/new.gif\" width=\"22\" height=\"9\" alt=\"new\"> <a href=\"csmnewsContent.aspx?mid=267&id=t634788\" title=\"&#20013;&#24066;&#25277;&#39511;23&#20214;&#39135;&#21697;&#23481;&#22120;&#20855;&#20840;&#25976;&#21512;&#26684;&#32;&#25552;&#37266;&#27665;&#30526;&#20381;&#27161;&#31034;&#36984;&#29992;&#21450;&#20351;&#29992;\">&#20013;&#24066;&#25277;&#39511;23&#20214;&#39135;&#21697;&#23481;&#22120;&#20855;&#20840;&#25976;&#21512;&#26684; &#25552;&#37266;&#27665;&#30526;&#20381;&#27161;&#31034;&#36984;&#29992;&#21450;&#20351;&#29992;</a></td><td  >&#21488;&#20013;&#24066;&#25919;&#24220;&#34907;&#29983;&#23616;</td><td class=&#39;alignCenter&#39; >2026/11/30</td></tbody></table>";
  const entries = parseTfdaCountyNews(html);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].title, "嘉義市政府衛生局公布「115年度米麵濕製品製造業稽查專案」執行結果");
  assert.equal(entries[0].publisher, "嘉義市衛生局");
  assert.equal(entries[0].link, "https://www.fda.gov.tw/TC/csmnewsContent.aspx?mid=267&id=t634797");
  assert.equal(entries[0].publishedAt, "2026-11-30T12:00:00+08:00");
  assert.equal(countyFromPublisher("台中市政府衛生局"), "臺中市");
  assert.equal(countyFromPublisher("澎湖縣衛生局"), "澎湖縣");
});
