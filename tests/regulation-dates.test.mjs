import assert from "node:assert/strict";
import test from "node:test";
import { chineseNumber, parseEffectiveDate } from "../app/crawlers/regulation-dates.ts";

test("converts Chinese numerals", () => {
  assert.equal(chineseNumber("一百十六"), 116);
  assert.equal(chineseNumber("十二"), 12);
  assert.equal(chineseNumber("二十一"), 21);
  assert.equal(chineseNumber("一百一十五"), 115);
  assert.equal(chineseNumber("7"), 7);
});

test("finds the effective date of a regulation notice", () => {
  const published = "2026-11-17T00:00:00+08:00";
  assert.deepEqual(
    parseEffectiveDate("修正「食品中動物用藥殘留量檢驗方法－Avermectin類抗生素之檢驗」，並自中華民國一百十六年七月一日生效。", published),
    { date: "2027-07-01", kind: "effective" },
  );
  assert.deepEqual(parseEffectiveDate("公告修訂須知，並自115年10月5日生效。", published), { date: "2026-10-05", kind: "effective" });
  assert.deepEqual(parseEffectiveDate("修正「食品添加物規格檢驗方法－鹿角菜膠」，並自即日生效。", published), { date: "2026-11-17", kind: "effective" });
  assert.deepEqual(parseEffectiveDate("自2027年1月1日起施行", published), { date: "2027-01-01", kind: "effective" });
  // A date that is not followed by 生效 (e.g. the issue date) is not the effective date.
  assert.deepEqual(parseEffectiveDate("發文日期：中華民國115年1月5日。食品業者登錄辦法", "2026-01-05T00:00:00+08:00"), { date: "2026-01-05", kind: "announced" });
});
