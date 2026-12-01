import assert from "node:assert/strict";
import test from "node:test";
import { isCommentaryOnlyNews, isPublishableFoodSafetyNews } from "../app/crawlers/news-filter.ts";

const media = "國內媒體";

test("removes political food-safety commentary without a concrete event", () => {
  const excluded = [
    "食安一刻不能耽誤！盧秀燕：不是我們快 是中央慢了或蓋牌",
    "好糗！蔣萬安要中央開食安會議 苗博雅當場打臉：北市食安會議缺席11次",
    "綠媒狂盯蔣萬安受訪秒數！殷瑋逆襲揭賴清德「大罷免5小時vs食安2分鐘」",
    "中聯油4年僅抽驗1次！何欣純：食安無藍綠盧秀燕應專心市政",
    "致癌油風暴！脫口「又不是我逼你吃」惹議 吳崢：還給人民食安最要緊",
    "蔣萬安「食安會缺席率73%」6死寶林案也沒去 沈伯洋：雙標！被保護太好",
    "沈伯洋赴美「避風頭」缺席食安質詢 殷瑋批：領薪水不做事",
    "民眾健康不能等！盧秀燕台大演講談食安：方向不對不會盲目跟隨",
    "影／卓榮泰罵台中「搶快」！廖偉翔：搶救食安還要看中央臉色嗎？",
    "蔣萬安號召上街頭 綠黨團：忘了自己是第一線食安首長",
    "中聯油品案 綠營：還人民可信任食安空間為最要緊任務",
    "中聯油品案 綠：還人民可信任食安空間為最要緊任務",
    "殷瑋批中央食安風暴冷處理沒用 指政治能消毒食安無法被消毒",
    "響應725凱道反毒油集會 民眾黨號召全民上街",
    "《放．新聞／追蹤報導》心虛？食安治理漏洞被揭發後 蔣萬安把戰場搬上凱道？！",
    "顏若芳追問北市食安管理 蔣萬安爆氣連批7句話",
    "今與蔣萬安通電話 盧秀燕：725反毒油上凱道『我參加』",
    "食安五環破功 國民黨團砲轟：台獨變中毒！",
    "毒油風暴不會因颱風消退 葉元之：食安問題全民都在等政府給答案",
    "台糖5月驗出油品致癌物卻不通報 蔣萬安：政府整體失能",
    "卓榮泰令修《食安法》嚴查問題油品",
    "蔣萬安：已下令衛生局全面稽查問題油品",
    "強化食安預防、應對 新北議員參選人李昆穎拋4項制度改革政見",
    "盧秀燕：食安抽驗地方政府非強制 未來隨機檢驗",
    "談致癌油事件！陳建仁挺修食安法：重罰黑心商人非常重要",
    "國民黨亂喊台糖隱匿！經濟部力挺：超標原料非通報標的",
    "致癌油案未歇就討論中聯復工程序 國民黨：賴政府一路都在替廠商解套",
    "食安把關淪空談？議員指中市稽查人力短缺",
    "盧蔣合成形 食安戰提前開打2028",
  ];

  for (const title of excluded) {
    assert.equal(isCommentaryOnlyNews(title, "", media), true, title);
  }
});

test("removes tangential food-safety technology commentary", () => {
  assert.equal(
    isCommentaryOnlyNews("食安快篩『免安裝網頁版』安全？平台急澄清：一次性比對不留存", "", media),
    true,
  );
  assert.equal(isCommentaryOnlyNews("發票載具推食安快篩 外食族一查驚見中毒指數破900", "", media), true);
  assert.equal(isCommentaryOnlyNews("沙拉油長期吃下肚會怎樣？專家揭露致癌物健康影響", "", media), true);
});

test("removes legal-only and promotional follow-ups without a new safety signal", () => {
  assert.equal(isCommentaryOnlyNews("中聯油脂總座涉食安案交保遭撤 高院發回重裁", "", media), true);
  assert.equal(isCommentaryOnlyNews("台灣蔬菜批發供應商推薦合規認證蔬菜供應鏈", "", media), true);
});

test("keeps concrete recalls, contamination and inspection results", () => {
  const included = [
    "再爆食安疑慮？韓國敲敲冰疑發霉 超商示警『切勿食用』",
    "致癌油風波燒不停！雙月食品『醬料中鏢』 6款拌麵明起退費",
    "北市批發市場蔬果農藥殘留抽驗 茄子等4品項不合格",
    "台北市衛生局宣布下架逾7萬公斤問題油品",
    "食藥署擴大食用油脂稽查並公布抽驗結果",
    "產品標示惹議，業者宣布回收並接受退貨",
  ];

  for (const title of included) {
    assert.equal(isCommentaryOnlyNews(title, "", media), false, title);
  }
});

test("keeps official government releases even when an elected official is named", () => {
  const government = "國內政府";
  assert.equal(
    isCommentaryOnlyNews(
      "竹市召開食安事件跨局處應變會議 高虹安市長：啟動稽查抽驗並依法下架回收",
      "新竹市政府公布查核與回收進度。",
      government,
    ),
    false,
  );
});

test("removes unattributed media headlines when the article body reveals political commentary", () => {
  assert.equal(
    isCommentaryOnlyNews(
      "毒油案究責仍無進展",
      "國民黨立委召開記者會質疑政府護航，並要求官員下台。",
      media,
    ),
    true,
  );
  assert.equal(
    isCommentaryOnlyNews(
      "擴大抽驗苦茶油與沙拉油",
      "食藥署已接獲業者自主通報並啟動跨縣市調查。",
      media,
    ),
    false,
  );
});

test("removes military procurement stories that only contain incidental food terms", () => {
  assert.equal(
    isPublishableFoodSafetyNews(
      "習近平再出手！火箭軍成「反腐重災區」 公開徵集違規採購黑幕",
      "軍隊採購網徵集火箭軍物資服務、工程、副食品與藥品耗材採購活動的違規線索。",
      media,
    ),
    false,
  );
});

test("removes procurement misconduct without a concrete food-safety outcome", () => {
  assert.equal(
    isPublishableFoodSafetyNews(
      "採購弊案擴大調查，食品供應商投標資格遭質疑",
      "報導聚焦招標程序、合約履行與利益輸送，未涉及產品安全事件。",
      media,
    ),
    false,
  );
});

test("keeps concrete food-safety incidents even when they happen in a military setting", () => {
  assert.equal(
    isPublishableFoodSafetyNews(
      "軍營餐廳爆發食物中毒，30人送醫",
      "餐點檢出沙門氏菌，相關食材已下架並啟動回收。",
      media,
    ),
    true,
  );
});
