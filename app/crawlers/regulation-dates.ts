/**
 * 從法規公告文字找出生效日期，供「法規生效日曆」使用。
 * 支援「中華民國一百十六年七月一日」「115年10月5日」「2027年1月1日」與「即日生效」等寫法。
 */

export type EffectiveDate = {
  /** YYYY-MM-DD in Taipei time. */
  date: string;
  /** "effective" = 公告寫明的生效日；"announced" = 只有公告日，沒有寫生效日。 */
  kind: "effective" | "announced";
};

const digits: Record<string, number> = { 〇: 0, 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** Converts Chinese numerals such as 一百十六 or 十二 (or plain digits) to a number. */
export function chineseNumber(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  let total = 0;
  let current = 0;
  for (const char of value) {
    if (char in digits) current = digits[char];
    else if (char === "十") { total += (current || 1) * 10; current = 0; }
    else if (char === "百") { total += (current || 1) * 100; current = 0; }
    else if (char === "千") { total += (current || 1) * 1000; current = 0; }
    else return NaN;
  }
  return total + current;
}

const numeral = "[\\d〇零一二兩三四五六七八九十百千]+";
const datePattern = new RegExp(`(?:中華民國)?\\s*(${numeral})\\s*年\\s*(${numeral})\\s*月\\s*(${numeral})\\s*日`, "g");

function toIso(yearText: string, monthText: string, dayText: string) {
  let year = chineseNumber(yearText);
  const month = chineseNumber(monthText);
  const day = chineseNumber(dayText);
  if (![year, month, day].every(Number.isFinite)) return null;
  if (year < 1000) year += 1911; // ROC calendar
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function taipeiDate(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** Finds when a regulation takes effect; falls back to the announcement date. */
export function parseEffectiveDate(text: string, publishedAt: string): EffectiveDate {
  const compact = text.replace(/\s+/g, "");
  if (/自即日(?:起)?(?:生效|施行)|即日起(?:生效|施行)/.test(compact)) return { date: taipeiDate(publishedAt), kind: "effective" };

  // Prefer a date written right before 生效／施行 ("並自中華民國一百十六年七月一日生效").
  for (const match of compact.matchAll(datePattern)) {
    const after = compact.slice((match.index ?? 0) + match[0].length, (match.index ?? 0) + match[0].length + 4);
    if (/^(?:起)?(?:生效|施行|實施)/.test(after)) {
      const iso = toIso(match[1], match[2], match[3]);
      if (iso) return { date: iso, kind: "effective" };
    }
  }
  return { date: taipeiDate(publishedAt), kind: "announced" };
}
