import type { NewsItem } from "../data";

const politicalActor = /立法委員|總統|副總統|行政院長|院長|部長|立委|議員|市長|副市長|縣長|審計長|發言人|黨主席|候選人|黨團|總召|政黨|立院|國會|民進黨|國民黨|民眾黨|時代力量|藍營|綠營|綠委|藍委|白委|politician|senator|lawmaker|mayor/i;
const commentatorActor = /網紅|YouTuber|直播主|直播|館長|名嘴|名醫|醫師|毒物醫|醫曝|專家|教授|營養師|律師|藝人|主播|作家|粉專|部落客|KOL|influencer|celebrity|expert|commentator/i;
const politicalOpinion = /批評|痛批|怒批|砲轟|轟|嗆|酸|喊話|高喊|號召|杯葛|抗議|質疑|抨擊|怒斥|開嗆|譴責|指控|回應|表態|發文|稱|說|籲|呼籲|slams?|criticizes?|questions?|responds?|says?|calls? for/i;
const commentatorOpinion = /示警|提醒|揭密|揭|驚曝|曝|爆料|砲轟|轟|分析|評論|看法|建議|教你|分享|發文|稱|說|呼籲|warns?|reveals?|explains?|shares?|comments?|opinion|column|podcast/i;
const politicalGossip = /同台|剪綵|交情|熟識|關係|掛勾|交叉持股|內幕|起底|爆料/i;
const politicalFraming = /中央慢|蓋牌|打臉|綠媒|大罷免|藍綠|專心市政|受訪秒數|口水戰|甩鍋|卸責|踢皮球|選舉操作|政治操作|卡關/i;
const politicalRhetoric = /惹議|雙標|神隱|缺席率|被保護|說溜嘴|脫口|又不是我|還給人民|避風頭|領薪水不做事|中央臉色|方向不對|盲目跟隨|為何搶快|預算白花|失職|下台|政爭|互批|攻防/i;
const politicalVenue = /食安會|質詢|議會|立院|國會|政院|中央|市府|縣府|施政|預算|選舉|罷免|演講|受訪|臉書|社群發文/i;
const attributedQuote = /[\u3400-\u9fff]{2,5}[：:]/;
const policyComment = /食安法|修法|政府|中央|立院|國會|校園|學校|家長|權益|制度|改革/i;
const policyOpinion = /籲|呼籲|促|要求|喊話|高喊|質疑|批評|痛批|怒批|砲轟|杯葛|抗議|譴責|指控/i;
const operationalAction = /下令|命令|指示|裁示|宣布|啟動|完成|查核|稽查|抽驗|下架|回收|召回|開罰|裁罰|停業|封存|銷毀|查扣|通報|檢出|驗出|嚴查|orders?|announces?|launches?|inspects?|tests?|recalls?|withdraws?|closes?|fines?|seizes?/i;
const personalIncident = /本人|親身|吃了|食用後|送醫|住院|死亡|確診|感染|中毒|ill|hospital|death|infected|poisoned/i;
const tangentialTechnology = /食安快篩.*(?:網頁版|平台)|(?:網頁版|平台).*(?:個資|資安|不留存|一次性比對)|中毒指數|發票載具.*食安快篩/i;
const politicalMobilization = /凱道|號召.*上街|上街.*(?:號召|抗議|集會)|站上政治舞台|政治戰場|人民憤怒|逼我.*上街|執政太久|謙卑|冷處理|政治.*消毒/i;
const legalProcessOnly = /交保|羈押|羈押庭|發回重裁|撤銷交保|移送偵辦|偵查庭/i;
const commercialPromotion = /供應商推薦|合規認證.*供應鏈|哪裡買|團購優惠|限時優惠|熱銷推薦/i;
const partisanAttribution = /(?:藍|綠|白)(?:營|委|黨團)?[：:]/;
const politicianName = /蔣萬安|盧秀燕|顏若芳|卓榮泰|賴清德|吳崢|沈伯洋|苗博雅|傅崐萁|黃國昌|郭國文|林靜儀|石崇良|葉元之|許淑華|何欣純|陳清龍|殷瑋|凌濤|廖偉翔|王鴻薇|高虹安|白喬茵|林沛祥|張啓楷|洪孟楷|陳菁徽|鄭麗文|黃偉哲|李昆穎|吳佩芸|陳俞融|陳建仁|陳其邁|陳以信|陳時中|姜至剛/i;
const politicalReaction = /追問|爆氣|連批|批|砲轟|痛批|怒批|回嗆|嗆|喊話|表態|支持修法|不滿|質疑|回應|要求|呼籲|籲|拋/i;
const partyCombat = /(?:國民黨|民進黨|民眾黨|藍營|綠營|黨團).*(?:砲轟|批|嗆|喊話|支持修法|不滿|要求|質疑|回應)|(?:砲轟|批|嗆|喊話|不滿|質疑).*(?:國民黨|民進黨|民眾黨|藍營|綠營|黨團)/i;
const domesticPoliticalInstitution = /總統府|立法院|立院|議會|議員|立委|民代|政黨|黨團|國民黨|民進黨|民眾黨|時代力量|藍營|綠營|白營|藍白|藍綠|盧蔣|在野黨|執政黨|黨主席|文傳會|選舉|罷免|參選人|候選人|政見|政治門神|政治攻防|口水戰|食安戰|2028|凱道|遊行/i;
const domesticPoliticalProcess = /質詢|施政報告|記者會|專訪|受訪|臉書|社群|喊話|表態|政見|修法版本|法案攻防|究責|要求道歉|下台|缺席|抗議|遊行|開戰|提前開打|誰負責|政府失能|護航|隱匿|蓋牌|甩鍋|卸責/i;
const domesticPoliticalSpeech = /[：:]|談|表示|指出|強調|回應|質疑|批|轟|嗆|喊|呼籲|要求|主張|承諾|允諾|力挺|反擊|追問|怒|拋|揭|控|稱|說|問|答/i;
const concreteFoodSafetySignal = /中毒|回收|下架|超標|污染|異物|發霉|過期|農藥|殘留|過敏原|沙門氏菌|諾羅|大腸桿菌|李斯特菌|病原菌|停業|檢出|驗出|抽驗不合格|稽查不合格|開罰|裁罰|批號|有效日期|致癌|recall|outbreak|contamin|allergen|pathogen/i;
const defenseContext = /火箭軍|解放軍|共軍|軍方|軍隊|部隊|軍營|軍火|軍購|軍備|武器|飛彈|導彈|戰機|軍艦|國防|military|army|navy|air\s*force|missile|weapon|arms?/i;
const defenseGovernance = /反腐|貪腐|違規採購|採購黑幕|軍隊採購|招標|投標|標案|整肅|落馬|corruption|procurement|tender|bribery/i;
const procurementProcess = /採購|招標|投標|標案|合約履行|供應商資格|公告徵集|政府採購|procurement|tender|contract bidding/i;
const procurementMisconduct = /違規|違法|黑幕|弊案|反腐|貪腐|圍標|賄賂|利益輸送|misconduct|corruption|bribery|fraud/i;
const lifestyleTips = /除蟑螂|滅蟑|蟑螂.*(?:技巧|妙招|方法)|清潔技巧|收納技巧|生活妙招|怎麼吃|如何吃|營養迷思|破解迷思|健康迷思|減肥|瘦身|養生|功效|好處|營養師.*(?:教|推薦|解析)/i;
const commercialPolicy = /星巴克|咖啡店|連鎖咖啡/i;
const cupRules = /杯具|自帶杯|環保杯|紙杯|內用杯|杯蓋|杯子規定|使用規定/i;
const wildlifeOnly = /大象|獅子|老虎|長頸鹿|野生動物|保育動物|動物死亡/i;

// 「回收」在中文同時指食品回收（recall）與資源回收（recycling）。
const recyclingContext = /資源回收|垃圾|丟錯|亂丟|回收(?:方式|眉角|桶|規定|市占|價)|不能回收|不可回收|環保局|環境部|廢棄物|二手機|保麗龍|包裝袋|破壞袋/;
// 藥品、醫材、化妝品、疫苗等由食藥署管轄但不屬於食品的事件。
const nonFoodProduct = /(?:降血壓|抗癌|避孕|處方|學名)藥|藥(?:品|商|廠)|[0-9０-９]+(?:萬)?錠|注射劑|疫苗|醫療器材|醫材|化妝品|治痘|保養品|漱口水/;
// 國內媒體標題至少要出現食品、飲食場所或食安處置相關字詞。
const domesticFoodAnchor = /拉肚子|莓|薯|萵|筍|粿|壽司|地瓜|汙染|污染|上架|食|飲|餐|吃|喝|奶|乳|肉|蛋|油|蔬|果|菜|米|麵|茶|魚|蝦|蟹|貝|海鮮|水產|冰|糖|醬|豆|粉|餅|糕|麻糬|便當|團膳|午餐|超商|賣場|好市多|農藥|添加物|防腐劑|過敏|菇|羊|豬|牛|雞|鴨|酒|咖啡|攤|夜市|店|廚|菌|中毒|腹瀉|上吐下瀉|Costco|SUBWAY/i;
const foodWordInTitle = /食品|食物|食材|餐|吃|飲|喝|奶|乳|肉|蛋|油品|食用油|蔬|果|菜|米|麵|茶|魚|蝦|海鮮|水產|農藥|添加物|過敏原/;
// 醫師、營養師、專家的衛教或生活建議；有具體事件（人數、機關處置）時不適用。
const healthAdviceFraming = /醫(?:師)?(?:揭|示警|曝|喊|警告|提醒|點名|解析)|營養師|專家(?:警告|提醒|揭|解析|：)|譚敦慈|自救法|隱形殺手|洗法|別(?:吃|碰|再)|必看|危險清單|解答了|藏(?:過敏原|致癌)|[0-9０-９一二三四五六七八九十]+(?:大|類|種)(?:致癌|用品|食物|NG)|最忌|這樣(?:吃|洗|保存)/;
// 食安訊號：危害、不合格、執法、中毒或回收。國內媒體的新聞至少要在標題或導言出現一個。
const foodSafetySignal = /食安|食品安全|中毒|腹瀉|上吐下瀉|嘔吐|送醫|就醫|住院|不適|吊點滴|檢出|驗出|超標|不合格|不符|違規|違法|稽查|抽驗|抽查|查驗|檢驗|開罰|罰鍰|重罰|裁罰|下架|回收|召回|封存|銷毀|退運|停業(?:整頓|改善|處分)|令.{0,4}停業|勒令|[污汙]染|過期|逾期|竄改|改標|發霉|長霉|腐敗|酸敗|變質|異物|蟑螂|老鼠|蟲|頭髮|玻璃|金屬|塑膠|添加|添加物|防腐劑|色素|漂白|農藥|殘留|動物用藥|禁藥|重金屬|鎘|鉛|汞|砷|戴奧辛|苯駢芘|甲醛|黃麴|毒素|有毒|劇毒|毒|致癌|致命|菌|病毒|寄生蟲|感染|過敏|標示|食藥署|衛生局|食安處|食安中心|食藥|疑慮|爆料|黑心|假冒|摻|混充|掛羊頭|來源不明|走私|非法|鼠|蟑|髒亂|落地|衛生|疏失|釘書|咬到|吃出|喝出|撈出|喝到「|吃到「|問題油|毒油|致癌油|退費|預防性|產地|產證|偽標|冒充|驚見|蛞蝓|水溝|噁/;
// 惜食、剩食、食物浪費、環保減塑：是環境議題，不是食品安全事件。
const foodWasteFraming = /惜食|剩食|浪費|食物銀行|格外品|減塑|環保餐具|碳排|減碳/;
const concreteIncidentEvidence = /違規|違法|不合格|檢出|驗出|超標|衛生局|食藥署|食安處|食安中心|稽查|抽驗|查驗|開罰|罰[0-9０-９]|下架|召回|退運|銷毀|停業|[0-9０-９]+(?:名|人|位)|[0-9０-９]*(?:學生|師生|員工|長輩)|送醫|住院|集體/;
// 具體官方處置或檢驗結果；國內媒體標題即使沒有食品字詞也保留。
const officialFinding = /自主通報|超標|不合格|退運|銷毀|檢出|驗出|抽驗|稽查|查驗|食藥署|衛生局|食安處|食安中心/;
// 社論、評論、懶人包式回顧、業配。
const opinionFraming = /^(?:新聞眼|社論|觀點|評論|專欄|名家)[／/｜|]|重磅頭條|形同虛設|真正漏洞|終結食安悲歌|食安(?:受害者|治理)/;
const criticQuote = /[\u3400-\u9fff]{2,4}(?:批|轟|嗆|痛批|質疑)[：:].*/;
// 得獎、認證、品牌與活動宣傳：不是食安事件，即使出現食品字詞。
const awardOrPromotion = /獲(?:獎|頒|選)|得獎|榮獲|特優|優等|金獎|銀獎|殊榮|評鑑.*(?:星|獎)|碳足跡|淨零|永續.*獎|認明.*標章|標章.*(?:推廣|認同|上市)|新品上市|開幕|開放報名|嘉年華|市集|美食節|水果祭|探索營|體驗營|品牌.*(?:推出|升級)|線上線下齊拓/;
const hazardInTitle = /超標|不合格|中毒|檢出|驗出|違規|違法|召回|下架|退運|銷毀|污染|汙染|過期|異物/;
const promotionalFraming = /責任險|這樣保|買氣|逆勢成長|評鑑星級|採購該看什麼|親把關|營養滿點|樂無限/;
const pressReleaseWire = /^[（(]中央社(?:財經)?訊息服務/;
const weeklyColumn = /^週日版[：:]/;
const politicalRebuttal = /(?:駁斥|以正視聽|澄清).*(?:立委|議員|政黨)|(?:立委|議員|政黨).*(?:駁斥|以正視聽|澄清)/;
const generalFoodSafetyTitle = /檢出|驗出|甲醛|重金屬|重罰|農作物|飲|餐|吃|奶|肉|蛋|魚|雞|汁|過敏|警報|警示|警告|未申報|農藥|殘留|稽查|抽驗|查驗|檢驗|檢疫|回收|下架|召回|中毒|污染|超標|不合格|疫情|感染|病例|患|確診|爆發|菌|病毒|毒素|病原|outbreak|recall|food/i;

/** Returns why an item is off-topic, or null when it should be kept. */
export function offTopicReason(title: string, summary = "", sourceType?: NewsItem["sourceType"]): string | null {
  const headline = title.replace(/\s+/g, " ").trim();
  const context = `${headline} ${summary.slice(0, 160)}`;
  if (recyclingContext.test(headline) && /回收|丟/.test(headline)) return "資源回收";
  if (/毒駕|吸毒|毒品|販毒|車禍|撞死/.test(headline)) return "非食品事件";
  // 3C 產品開賣、門市開幕（「小米」手環、手機）不是食品。
  if (/AirPods|iPhone|手環|手錶|手機|耳機|筆電|平板|網通|3C|開賣|開售|開幕/.test(headline) && !/食物中毒|食安|抽驗|稽查|檢出|超標|下架|回收|[汙污]染|過期|蟑螂|異物/.test(headline)) return "非食品事件";
  // 物價、通膨、景氣（「外食費上漲」「通膨率超標」）是經濟新聞，不是食品安全。
  if (/通膨|CPI|物價|年增率|主計|景氣|漲價|漲幅|價格|股價|股市|營收|薪資/.test(headline) && !/食安|中毒|檢出|驗出|不合格|下架|回收|召回|[汙污]染|農藥|殘留|違規|稽查|抽驗|黑心|摻|問題油|停工|短缺|斷貨|供應|午餐|團膳/.test(headline)) return "物價經濟";
  // 寵物、野生動物、狂犬病：動物防疫，不是人吃的食品（寵物飼料回收另由風險規則處理）。
  if (/米克斯|[犬狗貓](?!糧)|寵物|鼬獾|狂犬病|野生動物|動保|飼主|流浪動物/.test(headline) && !/食品|食物|食安|餐|肉品|[豬牛雞羊鴨]肉|食用|飼料|糧|零食|罐頭|宰|戴奧辛|超標|檢出|驗出|毒|黑心|店|攤|廚|料理|抹布/.test(headline)) return "動物防疫";
  // 虐待、暴力、刑案新聞裡出現食物（例如「被迫吃發霉饅頭」），重點不是食品安全。
  if (/虐待|虐童|凌虐|霸凌|性侵|家暴|掐脖|毆打|痛毆|私刑|砸[頭傷人]|打傷|致傷|鬥毆|骨折|體罰|禁食|命案|殺人|槍擊|綁架/.test(headline) && !/食物中毒|食安|抽驗|稽查|檢出|超標|下架|回收|[汙污]染|蟑螂|異物|工廠|食品廠/.test(headline)) return "非食品事件";
  // 交通違規、酒駕：新聞裡出現餐廳、啤酒、湯麵，重點不是食品安全。
  if (/酒駕|酒後(?:騎|駕|開)|攔查|臨檢|騎士|騎車|[機單]車|自行車|腳踏車|闖紅燈|交通|行車/.test(headline) && !/食物中毒|食安|抽驗|稽查|檢出|超標|下架|召回|[汙污]染|蟑螂|異物|冷鏈|運送|物流|外送員.{0,6}(?:餐點|食物)/.test(headline)) return "非食品事件";
  // 家長不給孩子吃喝、疏忽照顧：兒少保護，不是食品安全。
  if (/不給(?:吃|喝)|餓[死壞昏]|狠[媽爸父母]|獨留.{0,3}[童兒孩]/.test(headline) && !/食物中毒|食安|抽驗|稽查|檢出|衛生局/.test(headline)) return "非食品事件";
  // 藝人、啦啦隊的娛樂新聞（「愛地下室發霉味」「吃狗罐頭」），不是食品事件。
  if (/啦啦隊|女神|藝人|明星|女星|男星|偶像|綜藝|演唱會|粉絲|派對/.test(headline) && !concreteIncidentEvidence.test(headline) && !/蟑|鼠|異物|中毒|吃出|黑心|代言/.test(headline)) return "娛樂新聞";
  // 個人生活故事（獨居長輩囤積食物、家庭糾紛），不是食品事件。
  if (/獨居|囤積|情緒失控|怒吼|真相曝光/.test(headline) && !concreteIncidentEvidence.test(headline)) return "生活故事";
  if (/[\u3040-\u30ff]{2,}/.test(headline)) return "非中文內容";
  if (/(?<!動物)用藥|(?<!動物用)藥品|(?<!動物用)藥物(?!殘留)|藥廠|(?:血壓|心衰竭|糖尿病|感冒|化療)藥|眼藥水|萬錠|\d+錠/.test(headline) && !/食品|食物|飲料|零食/.test(headline)) return "非食品產品";
  const titleWithoutAgency = headline.replace(/食藥署|食品藥物管理署|食安處|食安中心/g, "");
  if (nonFoodProduct.test(context) && !foodWordInTitle.test(titleWithoutAgency) && !domesticFoodAnchor.test(titleWithoutAgency.replace(/店|攤|菌|中毒/g, ""))) return "非食品產品";
  if (politicalRebuttal.test(headline)) return "政治攻防";
  if (weeklyColumn.test(headline)) return "專欄";
  if (awardOrPromotion.test(headline) && !hazardInTitle.test(headline)) return "得獎宣傳";
  if (pressReleaseWire.test(summary.trim()) && !officialFinding.test(headline)) return "付費新聞稿";
  const hasFoodSafetyTitle = generalFoodSafetyTitle.test(headline) || domesticFoodAnchor.test(titleWithoutAgency) || officialFinding.test(headline);
  if (foodWasteFraming.test(headline) && !concreteIncidentEvidence.test(headline) && !/鼠|蟑|髒|噁|再出餐|分裝|回收再|發霉/.test(headline)) return "惜食環保";
  if (sourceType !== "國內媒體") return hasFoodSafetyTitle ? null : "標題無食安內容";
  if (!domesticFoodAnchor.test(titleWithoutAgency) && !officialFinding.test(headline)) return "標題無食品";
  // 標題有食物，但標題和導言都沒有任何食安訊號：美食、店家介紹、飲食文化、惜食環保等。
  if (!foodSafetySignal.test(context)) return "無食安訊號";
  if (healthAdviceFraming.test(headline) && !concreteIncidentEvidence.test(headline)) return "衛教建議";
  if (opinionFraming.test(headline) && !concreteIncidentEvidence.test(headline)) return "評論";
  if (criticQuote.test(headline) && !concreteIncidentEvidence.test(headline.replace(criticQuote, ""))) return "評論";
  if (promotionalFraming.test(headline)) return "業配";
  return null;
}

/**
 * Excludes items that mention food-safety vocabulary but are not food-safety
 * events: recycling, drugs/cosmetics, health advice, opinion and promotion.
 */
export function isOffTopicNews(title: string, summary = "", sourceType?: NewsItem["sourceType"]) {
  return offTopicReason(title, summary, sourceType) !== null;
}

function isMediaSource(sourceType?: NewsItem["sourceType"]) {
  return !sourceType || sourceType === "國內媒體" || sourceType === "國際媒體";
}

function isDomesticPoliticalDerivative(
  headline: string,
  context: string,
  sourceType?: NewsItem["sourceType"],
) {
  if (sourceType !== "國內媒體") return false;

  // Government-source releases are handled before this function is called.
  // For commercial media, a politician, party, council proceeding or campaign
  // frame is not a food-safety signal even when the underlying event is real.
  const politicalLead = politicalActor.test(headline)
    || politicianName.test(headline)
    || domesticPoliticalInstitution.test(headline);
  if (politicalLead) return true;

  const politicalIdentityInArticle = politicalActor.test(context)
    || politicianName.test(context)
    || domesticPoliticalInstitution.test(context);
  return politicalIdentityInArticle
    && (
      attributedQuote.test(headline)
      || domesticPoliticalProcess.test(headline)
      || domesticPoliticalSpeech.test(headline)
    );
}

/**
 * Excludes stories whose news value is a public figure's or influencer's
 * reaction rather than a concrete food-safety event or enforcement action.
 */
export function isCommentaryOnlyNews(
  title: string,
  summary = "",
  sourceType?: NewsItem["sourceType"],
) {
  if (!isMediaSource(sourceType)) return false;

  const headline = title.replace(/\s+/g, " ").trim();
  const context = `${headline} ${summary.slice(0, 300)}`;
  if (isDomesticPoliticalDerivative(headline, context, sourceType)) return true;

  const rhetoricIsPolitical = politicalRhetoric.test(headline)
    && (politicalActor.test(context) || politicalVenue.test(headline) || attributedQuote.test(headline));
  const namedPoliticalReaction = politicianName.test(context)
    && (politicalReaction.test(headline) || attributedQuote.test(headline))
    && !operationalAction.test(headline);
  if (
    politicalFraming.test(headline)
    || politicalMobilization.test(headline)
    || rhetoricIsPolitical
    || tangentialTechnology.test(headline)
    || commercialPromotion.test(headline)
    || partisanAttribution.test(headline)
    || partyCombat.test(headline)
    || namedPoliticalReaction
    || (legalProcessOnly.test(headline) && !operationalAction.test(headline))
  ) return true;

  const quotedComment = headline.split(/[：:]/).slice(1).join("：");
  const concreteQuotedAction = operationalAction.test(quotedComment);
  const attributedPoliticalComment = attributedQuote.test(headline)
    && !concreteQuotedAction
    && (
      politicalOpinion.test(quotedComment)
      || politicalRhetoric.test(quotedComment)
      || politicalVenue.test(headline)
      || /食安.*(?:最要緊|不能等|方向|責任|人民)/.test(quotedComment)
    );
  const publicFigureReaction = !operationalAction.test(headline)
    && politicalActor.test(context)
    && politicalVenue.test(headline)
    && /談|問|批|轟|罵|拋|稱|說|指|回應|表態|缺席|發文/.test(headline);
  if (attributedPoliticalComment || publicFigureReaction) return true;

  const politicalComment =
    ((politicalActor.test(context) || politicianName.test(context)) && (politicalOpinion.test(headline) || politicalGossip.test(headline))) ||
    (policyComment.test(context) && policyOpinion.test(headline));
  const influencerComment = commentatorActor.test(context) && commentatorOpinion.test(headline);
  const isOperationalReport = operationalAction.test(headline) && !/批評|痛批|怒批|砲轟|嗆|酸|質疑|抨擊|slams?|criticizes?|questions?/i.test(headline);
  const isPersonalSafetyIncident = personalIncident.test(headline) && /中毒|送醫|住院|死亡|感染|ill|hospital|death|infected|poisoned/i.test(headline);

  if (politicalComment || influencerComment) return true;
  if (isOperationalReport || isPersonalSafetyIncident) return false;
  return false;
}

export function isLowRelevanceFoodNews(
  title: string,
  summary = "",
  sourceType?: NewsItem["sourceType"],
) {
  const context = `${title} ${summary}`;
  const hasConcreteFoodSafetySignal = concreteFoodSafetySignal.test(context);
  const isDefenseAdministrationStory = defenseContext.test(context)
    && defenseGovernance.test(context)
    && !hasConcreteFoodSafetySignal;
  const isProcurementMisconductOnly = procurementProcess.test(context)
    && procurementMisconduct.test(context)
    && !hasConcreteFoodSafetySignal;

  // Terms such as "副食品" and "違規採購" can appear together in military or
  // procurement-governance reporting without describing a food-safety event.
  // Keep genuine outbreaks, contamination, recalls and failed inspections.
  if (isDefenseAdministrationStory || isProcurementMisconductOnly) return true;
  if (hasConcreteFoodSafetySignal) return false;
  if (lifestyleTips.test(context) || wildlifeOnly.test(context)) return true;
  if (commercialPolicy.test(context) && cupRules.test(context)) return true;
  if (sourceType === "國內媒體" && /規定|新制|話題|網友|熱議|盤點|推薦|知識/i.test(title)) return true;
  return false;
}

export function isPublishableFoodSafetyNews(title: string, summary = "", sourceType?: NewsItem["sourceType"]) {
  return !isCommentaryOnlyNews(title, summary, sourceType)
    && !isLowRelevanceFoodNews(title, summary, sourceType)
    && !isOffTopicNews(title, summary, sourceType);
}

// 食品相關法規：食品、添加物、農藥與動物用藥殘留、標示、容器包裝、輸入查驗等。
const regulationFoodContext = /食品|食安|餐飲|營養|添加物|農藥|動物用藥|殘留|容許量|標示|容器|包裝|飲用水|嬰兒|配方|保健|膠囊|錠狀|輸入.*(?:農產|水產|肉)|衛生標準|污染物|毒素|微生物|基因改造/;
const regulationAction = /公告|預告|修正|訂定|增訂|廢止|草案|標準|規定|準則|辦法|規範|須知|指引|限制|生效|施行/;
const nonFoodRegulation = /藥品|藥事|西藥|中藥|醫療器材|醫材|化粧品|化妝品|管制藥品|GCP|藥品優良|徵才|研討會|說明會|徵求|計畫書|收費標準/;

/** Regulation feeds mix food rules with drug, device and administrative notices. */
export function isFoodRegulationUpdate(title: string) {
  return regulationFoodContext.test(title) && regulationAction.test(title)
    && (!nonFoodRegulation.test(title) || /食品/.test(title));
}
