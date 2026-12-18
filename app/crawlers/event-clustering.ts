// 標題中不足以區分事件的套語：機關名、公告用語，以及各事件共用的危害或處置詞。
const genericTitlePhrases = /臺北市政府衛生局|臺北市衛生局|公布|抽驗結果|宣布回收|食品安全|國際|產品|相關|年度|115年|因未標示|過敏原|風險|一次看|快訊|最新|獨家|影音|懶人包|沙門氏菌|沙門氏桿菌|李斯特菌|大腸桿菌|受到|可能|污染|召回|回收|宣布|不要食用|一批|停止飲用|呼籲市民/g;

const PAIR_WINDOW_MS = 4 * 86_400_000;
const MAX_EVENT_SPAN_MS = 7 * 86_400_000;
export const TITLE_SIMILARITY_THRESHOLD = 0.35;
// Two headlines must share at least this much distinctive wording (about two rare bigrams),
// so short template titles such as 「相關食品產品發布食品安全警示」 do not match everything.
const MIN_SHARED_WEIGHT = 12;

/** Character bigrams of a headline after removing generic phrases; the unit of title similarity. */
export function titleBigrams(title: string): Set<string> {
  const text = title.replace(/台/g, "臺").replace(genericTitlePhrases, " ");
  const bigrams = new Set<string>();
  for (const word of text.split(/[^\p{L}\p{N}_]+/u)) {
    for (let index = 0; index < word.length - 1; index += 1) bigrams.add(word.slice(index, index + 2));
  }
  return bigrams;
}

function weight(bigram: string) {
  // Bigrams outside the common table are rare and therefore distinctive.
  return Math.log(titleCorpusSize / (commonTitleBigrams[bigram] ?? 2));
}

/**
 * Weighted overlap of two headlines: the share of the shorter headline's
 * distinctive wording that also appears in the other one (0–1).
 */
export function titleSimilarity(a: Set<string>, b: Set<string>, minSharedWeight = 0) {
  let shared = 0, totalA = 0, totalB = 0;
  for (const bigram of a) {
    const value = weight(bigram);
    totalA += value;
    if (b.has(bigram)) shared += value;
  }
  for (const bigram of b) totalB += weight(bigram);
  const smaller = Math.min(totalA, totalB);
  return smaller > 0 && shared >= minSharedWeight ? shared / smaller : 0;
}

/** Number of shared bigrams that are rare in headlines (names, places, products): the signal that two stories are about the same thing. */
// Common news wording that says nothing about which incident a story is about.
const genericNewsBigrams = new Set(["進度", "更新", "事件", "毒事", "調查", "最新", "結果", "公布", "出爐", "持續", "說明", "回應", "業者", "民眾"]);

export function sharedDistinctiveBigrams(a: Set<string>, b: Set<string>, maxFrequency = 40) {
  let count = 0;
  for (const bigram of a) {
    if (b.has(bigram) && !genericNewsBigrams.has(bigram) && (commonTitleBigrams[bigram] ?? 0) <= maxFrequency) count += 1;
  }
  return count;
}

type ClusterInput = { title: string; publishedAt: string; eventKey?: string; sourceUrl: string; id: string; category?: string; source?: string; sourceType?: string };

// Two different notices from the same agency (e.g. two CFIA recalls) are two incidents unless
// their headlines are nearly the same (an updated notice). Machine-translated recall titles share
// a template (「…因未申報牛奶而被召回」), so the usual threshold would merge unrelated recalls.
const SAME_AGENCY_SIMILARITY = 0.7;

/**
 * Assigns each report an event key. Reports already sharing an event key stay
 * together; reports published within 4 days of each other whose headlines are
 * similar are merged as well, as long as the merged event spans at most 7 days.
 */
export function clusterEventKeys(items: ClusterInput[]): string[] {
  const order = items.map((item, index) => ({
    index,
    time: new Date(item.publishedAt).getTime() || 0,
    // Regulations with similar names (e.g. several GHP rules) are different rules: never merge them by title.
    bigrams: item.category === "法規更新" ? new Set<string>() : titleBigrams(item.title),
    // An agency notice is its own incident. Its stored event key is derived from products, hazard
    // and country only (e.g. 雞肉＋過敏原＋國際), which months of unrelated recalls share.
    key: item.sourceType === "國際機構" ? item.sourceUrl : item.eventKey || item.sourceUrl || item.id,
    notice: item.sourceType === "國際機構" ? `${item.source ?? ""}\n${item.sourceUrl}` : "",
  })).sort((a, b) => a.time - b.time);

  const parent = order.map((_, position) => position);
  const minTime = order.map((entry) => entry.time);
  const maxTime = order.map((entry) => entry.time);
  // Agency notices in each cluster, by agency.
  const notices = order.map((entry) => {
    const byAgency = new Map<string, Set<string>>();
    if (entry.notice) {
      const [agency, url] = entry.notice.split("\n");
      byAgency.set(agency, new Set([url]));
    }
    return byAgency;
  });
  const holdsOtherNotice = (rootA: number, rootB: number) => [...notices[rootB]].some(([agency, urls]) => {
    const other = notices[rootA].get(agency);
    return Boolean(other && [...urls].some((url) => !other.has(url)));
  });
  const find = (position: number): number => {
    while (parent[position] !== position) {
      parent[position] = parent[parent[position]];
      position = parent[position];
    }
    return position;
  };
  const union = (a: number, b: number, enforceSpan: boolean) => {
    const rootA = find(a), rootB = find(b);
    if (rootA === rootB) return;
    const low = Math.min(minTime[rootA], minTime[rootB]);
    const high = Math.max(maxTime[rootA], maxTime[rootB]);
    if (enforceSpan && high - low > MAX_EVENT_SPAN_MS) return;
    for (const [agency, urls] of notices[rootB]) notices[rootA].set(agency, new Set([...(notices[rootA].get(agency) ?? []), ...urls]));
    parent[rootB] = rootA;
    minTime[rootA] = low;
    maxTime[rootA] = high;
  };

  const firstWithKey = new Map<string, number>();
  order.forEach((entry, position) => {
    const existing = firstWithKey.get(entry.key);
    if (existing === undefined) firstWithKey.set(entry.key, position);
    else union(existing, position, false);
  });

  for (let a = 0; a < order.length; a += 1) {
    if (order[a].bigrams.size < 3) continue;
    for (let b = a + 1; b < order.length && order[b].time - order[a].time <= PAIR_WINDOW_MS; b += 1) {
      if (order[b].bigrams.size < 3 || find(a) === find(b)) continue;
      const similarity = titleSimilarity(order[a].bigrams, order[b].bigrams, MIN_SHARED_WEIGHT);
      if (similarity < TITLE_SIMILARITY_THRESHOLD) continue;
      if (similarity < SAME_AGENCY_SIMILARITY && holdsOtherNotice(find(a), find(b))) continue;
      union(a, b, true);
    }
  }

  // Name each cluster by its smallest original key so the key is stable between requests.
  const clusterName = new Map<number, string>();
  order.forEach((entry, position) => {
    const root = find(position);
    const current = clusterName.get(root);
    if (current === undefined || entry.key < current) clusterName.set(root, entry.key);
  });
  const keys = new Array<string>(items.length);
  order.forEach((entry, position) => { keys[entry.index] = clusterName.get(find(position))!; });
  return keys;
}

// 以下由 scripts/build-title-bigram-df.mjs 產生，請勿手動修改：
// 公開事件標題中出現至少 5 次的字詞（bigram）與出現次數，用來降低常見字詞的權重。
// <generated:title-bigram-df>
const titleCorpusSize = 1750;
const commonTitleBigrams: Record<string, number> = {"10":50,"11":16,"12":22,"13":14,"14":12,"15":23,"16":10,"17":24,"18":23,"19":8,"20":38,"21":17,"22":14,"23":6,"24":8,"25":13,"26":11,"27":9,"28":10,"30":30,"31":7,"32":5,"35":7,"36":5,"38":5,"39":6,"40":9,"44":5,"45":5,"47":6,"48":6,"50":16,"60":16,"62":6,"67":7,"70":11,"80":7,"84":5,"87":20,"90":6,"95":7,"食安":293,"超標":187,"中毒":154,"食品":136,"衛生":127,"食藥":127,"藥署":126,"稽查":123,"下架":118,"致癌":113,"北市":110,"生局":106,"違規":103,"抽驗":97,"業者":96,"食物":96,"中聯":92,"物中":84,"油品":72,"合格":70,"問題":65,"癌油":64,"驗出":63,"高雄":62,"停業":60,"00":57,"午餐":56,"進口":55,"駢芘":54,"苯駢":53,"事件":52,"FD":48,"DA":48,"農藥":47,"通報":47,"爆食":47,"臺中":46,"營養":45,"中秋":45,"檢出":44,"檢驗":42,"出包":42,"調查":41,"學生":39,"毒油":39,"聯油":39,"臺灣":38,"缺失":38,"高中":38,"芘超":38,"疫情":37,"市府":37,"國中":37,"成淵":36,"把關":36,"0萬":35,"蟑螂":35,"持續":35,"不合":34,"爆發":34,"蔬果":33,"臺糖":33,"腹瀉":33,"甲醛":33,"題油":32,"公司":31,"出爐":31,"淵高":31,"苦茶":31,"茶油":31,"擴大":30,"全面":30,"結果":30,"公斤":29,"雲林":29,"重罰":29,"全數":29,"油案":29,"新北":29,"養午":28,"風暴":28,"中國":28,"中市":28,"知名":28,"油脂":28,"校園":27,"過期":27,"感染":27,"美國":27,"曝光":27,"原料":27,"開罰":26,"守護":26,"健康":26,"勒令":26,"環孢":26,"食材":25,"銷毀":25,"緊急":25,"戴奧":25,"奧辛":25,"集體":25,"冷凍":23,"道歉":23,"有關":23,"報告":23,"製品":23,"油風":23,"羊肉":23,"查核":22,"平臺":22,"急下":22,"發布":22,"福壽":22,"管理":22,"市抽":21,"名店":21,"名單":21,"申報":21,"啟動":21,"令停":21,"雞肉":21,"預防":21,"邊境":20,"萬元":20,"最高":20,"臺南":20,"安全":20,"未申":20,"烤肉":20,"安處":20,"安法":20,"延燒":20,"竹市":20,"食部":20,"泰山":20,"罰3":19,"原因":19,"警告":19,"藥超":19,"桿菌":19,"中心":19,"冰品":19,"中食":19,"送醫":19,"金華":19,"華國":19,"孢子":19,"追查":19,"油苯":19,"流向":19,"教育":18,"群聚":18,"而被":18,"子蟲":18,"辛超":18,"市多":17,"吃完":17,"專家":17,"注意":17,"麵包":17,"加強":17,"回應":17,"小心":17,"吃到":17,"重新":17,"上架":17,"罰2":17,"發霉":17,"中元":17,"好市":16,"餐廳":16,"安疑":16,"疑慮":16,"負責":16,"責人":16,"疑食":16,"驚見":16,"上吐":16,"吐下":16,"下瀉":16,"毒素":16,"數合":16,"不適":16,"癌物":16,"大豆":16,"危機":16,"法國":16,"白菜":16,"熱食":16,"進度":15,"3萬":15,"臺北":15,"育局":15,"聚感":15,"染事":15,"飯店":15,"要求":15,"3件":15,"重金":15,"金屬":15,"因未":15,"萬公":15,"農業":15,"發出":15,"住院":15,"殘留":15,"風波":15,"起訴":15,"店家":15,"修法":15,"桃園":15,"流入":15,"劑超":15,"防腐":15,"腐劑":15,"SU":15,"政府":15,"高罰":14,"更新":14,"發現":14,"安風":14,"歐盟":14,"公噸":14,"退運":14,"店爆":14,"漏洞":14,"消費":14,"業部":14,"02":14,"供應":14,"民眾":14,"防性":14,"輸入":14,"標準":14,"一家":14,"生吃":14,"UB":14,"BW":14,"WA":14,"AY":14,"林羊":14,"商平":13,"罰1":13,"疾病":13,"全臺":13,"農場":13,"品中":13,"5件":13,"確認":13,"中山":13,"沒有":13,"出現":13,"菌超":13,"寶林":13,"下場":13,"品稽":13,"公開":13,"便當":13,"新上":13,"包裝":13,"麻油":13,"血壓":13,"澄清":13,"沙拉":13,"聲明":13,"網購":13,"中8":13,"連環":13,"免費":13,"應景":13,"景食":13,"說明":13,"攔截":12,"遭罰":12,"局稽":12,"件違":12,"的進":12,"使用":12,"8萬":12,"查驗":12,"米粉":12,"爭議":12,"養師":12,"自主":12,"驚爆":12,"體食":12,"食用":12,"查結":12,"異常":12,"跨局":12,"局處":12,"市衛":12,"專案":12,"黑心":12,"秋食":12,"乾酪":12,"個月":11,"挨罰":11,"罰6":11,"肉品":11,"影響":11,"費者":11,"安中":11,"南瓜":11,"警報":11,"官方":11,"局揪":11,"林茶":11,"茶室":11,"重刑":11,"腸桿":11,"不能":11,"藥殘":11,"共餐":11,"8人":11,"示警":11,"驗全":11,"印尼":11,"8件":11,"火鍋":11,"查中":11,"性下":11,"地方":11,"製程":11,"生產":11,"超商":11,"2萬":11,"含有":11,"會議":11,"出過":11,"產地":11,"吃下":11,"馬鈴":11,"鈴薯":11,"檢查":11,"環爆":11,"入市":11,"市面":11,"秋烤":11,"4件":11,"品全":11,"完成":11,"山女":11,"女高":11,"聯致":11,"元節":11,"中央":11,"7萬":11,"麥當":11,"當勞":11,"強化":10,"3大":10,"英國":10,"et":10,"od":10,"ds":10,"諾羅":10,"上榜":10,"菌爆":10,"件有":10,"引發":10,"求償":10,"彰化":10,"逾3":10,"狂吐":10,"賠償":10,"0元":10,"肉飯":10,"人食":10,"長輩":10,"蛋類":10,"發聲":10,"驚傳":10,"預先":10,"先包":10,"樣本":10,"高血":10,"壓藥":10,"3年":10,"er":10,"市場":10,"清消":10,"查獲":10,"紀錄":10,"已下":10,"水果":10,"均合":10,"董座":10,"品抽":10,"安稽":10,"校長":10,"飲冰":10,"金門":10,"抗生":10,"生素":10,"依法":10,"出苯":10,"出戴":10,"義務":10,"5月":10,"隱匿":10,"島語":10,"半年":9,"餐食":9,"縣府":9,"塑膠":9,"校方":9,"食源":9,"源性":9,"員工":9,"伴手":9,"手禮":9,"非法":9,"毒案":9,"安心":9,"re":9,"oo":9,"控制":9,"病毒":9,"添加":9,"麵條":9,"被確":9,"認與":9,"品牌":9,"乳製":9,"日本":9,"蘑菇":9,"1年":9,"發芽":9,"種子":9,"5萬":9,"新竹":9,"5人":9,"人吃":9,"印度":9,"環保":9,"保局":9,"應商":9,"大苦":9,"苦薯":9,"驗1":9,"0件":9,"雞蛋":9,"當心":9,"規範":9,"物超":9,"果曝":9,"恐致":9,"湯包":9,"爆料":9,"遭爆":9,"7名":9,"商品":9,"名學":9,"團膳":9,"病例":9,"園食":9,"6校":9,"果出":9,"中部":9,"家3":9,"3口":9,"費營":9,"0年":9,"2件":9,"成分":9,"違禁":9,"出甲":9,"累計":9,"護食":9,"報義":9,"0公":8,"泡麵":8,"廠商":8,"性疾":8,"0月":8,"花生":8,"竟是":8,"疑似":8,"Fo":8,"繼續":8,"出版":8,"版商":8,"製造":8,"標籤":8,"乳酪":8,"規定":8,"牛奶":8,"巴西":8,"牛肉":8,"萬錠":8,"屬超":8,"義大":8,"大利":8,"組織":8,"追溯":8,"時間":8,"飲品":8,"致命":8,"年1":8,"旅行":8,"行社":8,"5年":8,"結束":8,"安漏":8,"體中":8,"蘿蔔":8,"退費":8,"4公":8,"小籠":8,"包店":8,"店遭":8,"老鼠":8,"異物":8,"有機":8,"安事":8,"過敏":8,"今年":8,"下肚":8,"最重":8,"逾期":8,"基隆":8,"嚴正":8,"不是":8,"沙鹿":8,"熟食":8,"加工":8,"0人":8,"餐飲":8,"責任":8,"認了":8,"驗結":8,"應了":8,"未流":8,"工廠":8,"五星":8,"8家":8,"巧克":8,"克力":8,"5項":8,"瓜籽":8,"南市":8,"揪出":8,"市售":8,"7件":8,"大稽":8,"驗3":8,"續追":8,"甜不":8,"不辣":8,"用油":8,"普渡":8,"野菇":8,"求重":8,"2款":8,"拉油":8,"安違":7,"園午":7,"機制":7,"垃圾":7,"環境":7,"丟錯":7,"餐爆":7,"病群":7,"件持":7,"6萬":7,"蘋果":7,"國農":7,"機構":7,"似食":7,"韓國":7,"羅病":7,"月生":7,"生鮮":7,"4家":7,"學校":7,"Fr":7,"es":7,"ea":7,"範圍":7,"nc":7,"存在":7,"來源":7,"與食":7,"查揪":7,"品質":7,"規則":7,"Co":7,"患者":7,"ro":7,"崩潰":7,"6死":7,"一審":7,"更多":7,"查1":7,"署稽":7,"家業":7,"狂拉":7,"警示":7,"安爭":7,"店員":7,"毒事":7,"嘉義":7,"檢署":7,"人上":7,"官員":7,"咖哩":7,"雄內":7,"內門":7,"誤食":7,"查出":7,"果農":7,"又有":7,"慘了":7,"白蘿":7,"老闆":7,"隔夜":7,"別吃":7,"7倍":7,"報的":7,"科學":7,"出手":7,"安危":7,"廣告":7,"政院":7,"火雞":7,"2億":7,"件不":7,"家遭":7,"廢照":7,"多人":7,"孢菌":7,"驗2":7,"市校":7,"傳食":7,"蟲感":7,"增加":7,"豆干":7,"有健":7,"星飯":7,"6家":7,"全國":7,"評估":7,"接獲":7,"福懋":7,"黑麻":7,"籽油":7,"開學":7,"油廠":7,"情形":7,"退貨":7,"口水":7,"聯毒":7,"開放":7,"墨西":7,"西哥":7,"金蘭":7,"康普":7,"普茶":7,"肉驗":7,"草莓":6,"西蘭":6,"境攔":6,"因曝":6,"落實":6,"留樣":6,"措施":6,"麻糬":6,"行動":6,"別亂":6,"投縣":6,"續調":6,"喝到":6,"門市":6,"手機":6,"遭攔":6,"on":6,"加物":6,"標示":6,"店食":6,"由於":6,"sh":6,"市食":6,"用藥":6,"單曝":6,"en":6,"an":6,"以下":6,"全銷":6,"豆腐":6,"清潔":6,"原則":6,"剩食":6,"發的":6,"夜市":6,"細菌":6,"海鮮":6,"遭勒":6,"店長":6,"te":6,"咖啡":6,"運銷":6,"惹禍":6,"天母":6,"常見":6,"供餐":6,"中營":6,"1倍":6,"防檢":6,"桃檢":6,"社區":6,"區共":6,"就醫":6,"處抽":6,"疑雲":6,"急送":6,"過關":6,"這款":6,"防食":6,"批號":6,"2批":6,"清查":6,"急停":6,"傻眼":6,"堅果":6,"飲料":6,"準與":6,"與管":6,"理規":6,"範發":6,"布更":6,"關鍵":6,"批次":6,"衰竭":6,"正在":6,"店出":6,"家中":6,"泰勒":6,"勒農":6,"防線":6,"被爆":6,"計劃":6,"in":6,"中未":6,"敏警":6,"行政":6,"真相":6,"執法":6,"署舉":6,"舉辦":6,"荷蘭":6,"粉絲":6,"體不":6,"市跨":6,"中鏢":6,"規模":6,"節食":6,"肉類":6,"地雷":6,"口預":6,"龍葵":6,"葵鹼":6,"安連":6,"有毒":6,"芝士":6,"越南":6,"不實":6,"小卷":6,"一個":6,"標2":6,"嚴重":6,"縣衛":6,"糖長":6,"長榮":6,"5缺":6,"飼料":6,"期原":6,"中午":6,"暴延":6,"市民":6,"損失":6,"揪5":6,"全下":6,"生腹":6,"巴馬":6,"馬乾":6,"出售":6,"植物":6,"li":6,"明好":6,"改善":6,"腹痛":6,"件均":6,"驗中":6,"吃甜":6,"2缺":6,"符合":6,"合規":6,"再爆":6,"油事":6,"布者":6,"者平":6,"非洲":6,"7學":6,"大抽":6,"面下":6,"延遲":6,"近2":6,"新東":6,"東陽":6,"點名":6,"油車":6,"高市":6,"訴求":6,"涼麵":6,"炊粉":6,"企業":6,"肉戴":6,"豆沙":6,"聯問":6,"滅證":6,"林首":6,"嘉南":6,"飼主":6,"6月":6,"鍋店":6,"提高":5,"紐西":5,"不得":5,"期4":5,"4個":5,"6千":5,"方式":5,"營業":5,"停用":5,"廚房":5,"查進":5,"大陸":5,"小時":5,"必比":5,"比登":5,"現場":5,"標章":5,"進行":5,"逾1":5,"鮮蔬":5,"署開":5,"豬肉":5,"安問":5,"校午":5,"餅乾":5,"三明":5,"明治":5,"拉麵":5,"第二":5,"驗不":5,"抽檢":5,"發燒":5,"淇淋":5,"肉毒":5,"毒桿":5,"菌中":5,"計畫":5,"發行":5,"發生":5,"違反":5,"潛在":5,"週日":5,"日版":5,"st":5,"出警":5,"我們":5,"方回":5,"餐出":5,"滷味":5,"逾2":5,"的執":5,"罰鍰":5,"中學":5,"螂腳":5,"場慘":5,"審判":5,"人遭":5,"ar":5,"因為":5,"2家":5,"者違":5,"婚宴":5,"品出":5,"賓客":5,"來自":5,"連鎖":5,"安不":5,"顧客":5,"未進":5,"症狀":5,"解答":5,"品進":5,"男子":5,"含量":5,"消毒":5,"檢起":5,"不會":5,"1食":5,"局急":5,"申請":5,"出禁":5,"禁藥":5,"都上":5,"嚴格":5,"人狂":5,"4大":5,"全合":5,"件農":5,"氧化":5,"全退":5,"8月":5,"美食":5,"黑名":5,"譚敦":5,"敦慈":5,"未輸":5,"公告":5,"會中":5,"爆紅":5,"者急":5,"出事":5,"清六":5,"六食":5,"食堂":5,"6人":5,"場曝":5,"心衰":5,"不純":5,"純物":5,"續賣":5,"加熱":5,"ra":5,"標1":5,"即食":5,"西亞":5,"署邊":5,"八曜":5,"推動":5,"壽司":5,"餐點":5,"局出":5,"駁斥":5,"毛豆":5,"查了":5,"7家":5,"al":5,"一天":5,"0億":5,"EA":5,"者道":5,"超過":5,"研討":5,"討會":5,"母國":5,"身體":5,"送驗":5,"合作":5,"菜農":5,"沃爾":5,"爾瑪":5,"心在":5,"本檢":5,"過量":5,"不明":5,"混入":5,"品因":5,"制度":5,"秋節":5,"莓果":5,"入紀":5,"什麼":5,"近3":5,"無輸":5,"素超":5,"主動":5,"宜蘭":5,"局加":5,"急診":5,"膜炎":5,"銷售":5,"漂白":5,"白劑":5,"干絲":5,"藥品":5,"腸胃":5,"酒店":5,"項缺":5,"5大":5,"法規":5,"哈密":5,"密瓜":5,"重申":5,"所有":5,"月餅":5,"萬人":5,"深夜":5,"聯合":5,"外送":5,"肚子":5,"攜手":5,"安把":5,"驗9":5,"人工":5,"飲食":5,"國乾":5,"甲型":5,"型肝":5,"肝炎":5,"le":5,"屏東":5,"1件":5,"鍘美":5,"7人":5,"中熱":5,"內幕":5,"南投":5,"老店":5,"禁品":5,"用到":5,"9家":5,"節應":5,"又爆":5,"揪2":5,"都是":5,"炸物":5,"部疑":5,"師警":5,"提升":5,"這些":5,"校熱":5,"尼免":5,"治理":5,"CD":5,"DC":5,"品及":5,"體腹":5,"洲豬":5,"豬瘟":5,"南僑":5,"第四":5,"胡麻":5,"醛白":5,"燕麥":5,"麥粉":5,"香港":5,"海膽":5,"級致":5,"周氏":5,"氏蝦":5,"蝦捲":5,"擔憂":5,"質疑":5,"駕駛":5,"洗產":5,"通路":5,"首例":5,"元普":5,"西蘑":5,"毒蔬":5,"雨後":5,"雄一":5,"汙染":5,"8億":5,"部分":5,"押禁":5,"禁見":5,"偵結":5,"蝦排":5,"餐桌":5,"良心":5,"3次":5,"4萬":5,"糖5":5,"油流":5,"火警":5,"冒用":5,"用牧":5,"牧場":5,"南羊":5,"羊乳":5,"波及":5,"品案":5,"曾拌":5,"拌麵":5,"水油":5};
// </generated:title-bigram-df>
