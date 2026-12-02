/** 台灣 22 個縣市，以及新聞標題常見的簡稱，用來把事件對應到縣市地圖。 */

export const COUNTIES = [
  "臺北市", "新北市", "基隆市", "桃園市", "新竹市", "新竹縣", "苗栗縣", "臺中市", "彰化縣", "南投縣", "雲林縣",
  "嘉義市", "嘉義縣", "臺南市", "高雄市", "屏東縣", "宜蘭縣", "花蓮縣", "臺東縣", "澎湖縣", "金門縣", "連江縣",
] as const;

export type County = (typeof COUNTIES)[number];

// Short names used in headlines, e.g. 「北市抽驗」「中市食安處」「竹縣」. Longer names are checked first.
const aliases: Array<[RegExp, County]> = [
  [/新北/, "新北市"],
  [/(?:臺|台)北|(?<!新)北市(?!場)/, "臺北市"],
  [/基隆/, "基隆市"],
  [/桃園/, "桃園市"],
  [/新竹縣|竹縣|竹北/, "新竹縣"],
  [/新竹市|竹市|新竹(?!縣)/, "新竹市"],
  [/苗栗/, "苗栗縣"],
  [/(?:臺|台)中|中市(?!場)/, "臺中市"],
  [/彰化|員林/, "彰化縣"],
  [/南投/, "南投縣"],
  [/雲林/, "雲林縣"],
  [/嘉義縣|嘉縣/, "嘉義縣"],
  [/嘉義市|嘉市|嘉義(?!縣)/, "嘉義市"],
  [/(?:臺|台)南|南市(?!場)/, "臺南市"],
  [/高雄|高市/, "高雄市"],
  [/屏東/, "屏東縣"],
  [/宜蘭|宜縣/, "宜蘭縣"],
  [/花蓮|花縣/, "花蓮縣"],
  [/(?:臺|台)東/, "臺東縣"],
  [/澎湖/, "澎湖縣"],
  [/金門/, "金門縣"],
  [/連江|馬祖/, "連江縣"],
];

/** Counties named in a text, in the order of the alias list. */
export function countiesIn(text: string): County[] {
  const found = new Set<County>();
  for (const [pattern, county] of aliases) if (pattern.test(text)) found.add(county);
  return [...found];
}
