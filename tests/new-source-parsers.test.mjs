import assert from "node:assert/strict";
import test from "node:test";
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
