import assert from "node:assert/strict";
import test from "node:test";
import { COUNTIES, countiesIn } from "../app/crawlers/counties.ts";
import { COUNTY_SHAPES, MAP_VIEWBOX } from "../app/map/taiwan-shapes.ts";

test("recognises counties and their short names in headlines", () => {
  assert.deepEqual(countiesIn("北市抽驗50件蔬果18件農藥超標"), ["臺北市"]);
  assert.deepEqual(countiesIn("中市食安處公布水產品專案查驗結果"), ["臺中市"]);
  assert.deepEqual(countiesIn("新北市抽驗中元節應景食品95件均合格"), ["新北市"]);
  assert.deepEqual(countiesIn("嘉義市政府衛生局公布稽查專案執行結果"), ["嘉義市"]);
  assert.deepEqual(countiesIn("員林知名婚宴館沙門氏菌食物中毒"), ["彰化縣"]);
  assert.deepEqual(countiesIn("南台灣夜市滷味抽驗出包"), []);
  assert.deepEqual(countiesIn("美國冷凍莓果染大腸桿菌"), []);
});

test("every county has a shape on the Taiwan map", () => {
  assert.deepEqual(Object.keys(COUNTY_SHAPES).sort(), [...COUNTIES].sort());
  const [left, top, width, height] = MAP_VIEWBOX.split(" ").map(Number);
  for (const county of COUNTIES) {
    const { d, label: [x, y] } = COUNTY_SHAPES[county];
    assert.match(d, /^M[\d.]+ [\d.]+Q/, county);
    assert.ok(x > left && x < left + width && y > top && y < top + height, county);
  }
});
