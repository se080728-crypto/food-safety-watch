import assert from "node:assert/strict";
import test from "node:test";
import { ensureTraditionalChineseTitle } from "../app/crawlers/content-utils.ts";

function assertChineseHeadline(title) {
  const han = (title.match(/[\u3400-\u9fff]/g) ?? []).length;
  const latin = (title.match(/[A-Za-z]/g) ?? []).length;
  assert.ok(han >= 6, `expected a Chinese headline: ${title}`);
  assert.ok(latin <= Math.max(24, Math.round(han * 1.6)), `headline is still mostly English: ${title}`);
}

test("converts untranslated international headlines into Traditional Chinese", () => {
  const cases = [
    ["Infections from Cyclospora parasite continue sharp increases", "環孢子蟲感染病例持續增加"],
    ["Isle of Man to roll out food hygiene ratings in 2027", "曼島將於 2027 年推行食品衛生評級制度"],
    ["Concerns raised", "相關食品安全風險引發關注"],
    ["Rice balls recalled due to undeclared milk", "飯糰產品因未標示牛奶過敏原宣布回收"],
    ["Raw Farm LLC cheese found to be cause of E. coli outbreak", "乳酪產品被確認與大腸桿菌群聚感染事件有關"],
  ];

  for (const [source, expected] of cases) {
    const title = ensureTraditionalChineseTitle(source);
    assert.equal(title, expected);
    assertChineseHeadline(title);
  }
});

test("repairs legacy hybrid titles while keeping valid Chinese translations", () => {
  const repaired = ensureTraditionalChineseTitle(
    "國際食品安全事件更新：Infections from Cyclospora parasite continue sharp increases",
  );
  assert.equal(repaired, "環孢子蟲感染病例持續增加");

  assert.equal(
    ensureTraditionalChineseTitle("國際食品安全事件更新：Concerns raised"),
    "相關食品安全風險引發關注",
  );
  assert.equal(
    ensureTraditionalChineseTitle("Rice balls recalled因未標示牛奶過敏原宣布回收"),
    "飯糰產品因未標示牛奶過敏原宣布回收",
  );
  assert.equal(
    ensureTraditionalChineseTitle("Khong Guan Corporation Issues因未標示過敏原宣布回收"),
    "Khong Guan Corporation 相關食品產品因未標示過敏原宣布回收",
  );

  const translated = "美國食品藥物管理局宣布回收可能受沙門氏菌污染的食品";
  assert.equal(ensureTraditionalChineseTitle(translated), translated);
});
