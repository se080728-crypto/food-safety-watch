import assert from "node:assert/strict";
import test from "node:test";
import { COUNTIES, COUNTY_TILES, countiesIn } from "../app/crawlers/counties.ts";

test("recognises counties and their short names in headlines", () => {
  assert.deepEqual(countiesIn("北市抽驗50件蔬果18件農藥超標"), ["臺北市"]);
  assert.deepEqual(countiesIn("中市食安處公布水產品專案查驗結果"), ["臺中市"]);
  assert.deepEqual(countiesIn("新北市抽驗中元節應景食品95件均合格"), ["新北市"]);
  assert.deepEqual(countiesIn("嘉義市政府衛生局公布稽查專案執行結果"), ["嘉義市"]);
  assert.deepEqual(countiesIn("員林知名婚宴館沙門氏菌食物中毒"), ["彰化縣"]);
  assert.deepEqual(countiesIn("南台灣夜市滷味抽驗出包"), []);
  assert.deepEqual(countiesIn("美國冷凍莓果染大腸桿菌"), []);
});

test("every county has its own map tile", () => {
  const positions = new Set(COUNTIES.map((county) => COUNTY_TILES[county].join(",")));
  assert.equal(positions.size, COUNTIES.length);
});
