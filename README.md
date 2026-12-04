# 食先知（Food Safety Watch Taiwan）

網站：<https://se080728-crypto.github.io/food-safety-watch/>

每天自動彙整台灣與國際的食品安全事件與食品法規更新，產生繁體中文標題與摘要，排除雜訊、合併同一事件的多家報導、依員工餐飲相關度分級風險，並保留 5 年可搜尋的事件庫。

整個網站不需要伺服器或資料庫，全部在 GitHub 上免費運作。

## 運作方式

```text
GitHub Actions（每小時一次，由 cron-job.org 在每小時第 5 分鐘觸發）
  │  npm run crawl：抓 21 個監測管道（含食藥署食品法規與公告） → 篩選、翻譯、摘要、抽取產品資訊、評分
  ▼
data/（JSON 檔，取代資料庫，每輪變動都留在 Git 歷史）
  │  npm run build：篩選雜訊、合併事件，產生整個網站的靜態網頁
  ▼
GitHub Pages（免費網頁空間）
```

- 排程與發布都寫在 `.github/workflows/crawl-and-deploy.yml`。
- 把程式推上 `main` 會自動重新建置並發布網站，但不會抓新聞。
- 想立刻抓一輪：到 GitHub 專案的 **Actions → Crawl and deploy → Run workflow**，勾選「不管排程，立刻抓一輪新聞」。

## 處置等級（gatekeeper-v3）

站在公司（員工餐廳、團膳、採購）把關食安的角度，每起事件判斷兩件事，再用矩陣決定處置等級（`app/crawlers/risk-model.ts`）：

- **危害嚴重度 S0–S4**：致命或重症 → 急性健康危害 → 化學或長期風險 → 品質標示衛生 → 無具體危害。
- **供應鏈關聯 E0–E3**：可能已在供應鏈（常用原料且廣泛流通） → 國內同類品項 → 間接關聯 → 未進入國內。
- 司法後續與尚未證實的爆料降一級；例行抽驗合格、政策評論與法規更新列為資訊參考。
- 處置等級：立即處置、今日查核、持續追蹤、資訊參考。分數只用於同等級內排序。

有 AI 報告時，S、E 與事件狀態改由 AI 判讀，但等級仍由同一個矩陣計算。

## AI 事件報告（免費）

`.github/workflows/ai-reports.yml` 每 2 小時在 GitHub 的免費機器（4 核心、16 GB）上，用 llama.cpp 執行開源模型 Qwen3-4B-Instruct-2507（Apache 2.0），為還沒有報告的事件撰寫完整的事件報告（事件經過、涉及產品與範圍、檢驗結果與官方處置、對企業供餐的影響）與具體行動，存進 `data/ai/`，再重新發布網站。

- 不需要帳號、金鑰或付費；llama.cpp 與模型檔第一次下載後會快取，並以 SHA-256 驗證來源。
- 原文只在撰寫當下讀取、不存檔；報告由模型重新撰寫，並附原始來源連結。
- 模型列出的品項、品牌、批號若不在原文中，會自動刪除，避免捏造。
- 處置等級仍由規則判斷（小模型的風險判讀不夠穩定），但會使用模型寫出的標題與摘要。
- 新事件優先，其次依處置等級；每次最多執行 45 分鐘，舊事件會在之後幾天陸續補齊。
- 要換模型或 llama.cpp 版本，修改 workflow 開頭的 `env`（檔名、下載來源與 SHA-256）。

想要更好的文筆與 AI 風險判讀，可改用付費的 Claude（`lib/ai-editor.ts`）：在 GitHub 專案的 Settings → Secrets and variables → Actions 設定 `ANTHROPIC_API_KEY`（Secret），選填 `ANTHROPIC_MODEL`、`AI_MAX_EVENTS_PER_RUN`（Variables）。設定後每輪監測會改由 Claude 撰寫。

## 其他功能

| 功能 | 位置 | 說明 |
| --- | --- | --- |
| 法規生效日曆 | `/regulations`、`app/crawlers/regulation-dates.ts` | 從公告文字找出生效日期（含民國年與中文數字），即將生效的排在前面 |
| 事件進展時間軸 | 事件詳情頁、`storylineFor()` in `lib/store.ts` | 90 天內標題相近（至少 2 個少見字詞相同）或同品牌的事件串成時間軸 |
| 縣市地圖 | `/map`、`app/crawlers/counties.ts` | 依標題與發布單位對應 22 縣市（含「北市」「中市」等簡稱） |
| Excel／CSV 匯出 | 事件庫頁 | 下載目前篩選結果，含 UTF-8 BOM 讓 Excel 正確顯示中文 |
| Email 通知 | `scripts/notify.ts` | 新的「立即處置」「今日查核」事件即時寄出；每週一寄上週摘要 |

Email 通知需要在 GitHub 專案的 Settings → Secrets and variables → Actions 設定三個 Secret：`GMAIL_USER`（寄件 Gmail）、`GMAIL_APP_PASSWORD`（Gmail 應用程式密碼）、`NOTIFY_TO`（收件人，逗號分隔）。沒設定時自動略過。可用 `npm run notify -- --dry-run --weekly` 預覽信件內容。

縣市衛生局新聞來自食藥署的「縣市衛生局新聞」彙整頁（`https://www.fda.gov.tw/TC/csmnews.aspx`），一個來源涵蓋全國 22 縣市。

國際來源：美國 FDA（召回、疫情）、英國 FSA 食品警訊 API、加拿大 CFIA 召回、香港食物安全中心、WHO、歐盟執委會、Food Safety News，以及 Bing 新聞搜尋的中文國際食安報導（只保留標題寫明是國外事件的新聞）。國內媒體報導的國外事件，地區會標成事件發生的國家，首頁可用「國際事件」篩選。

## 資料夾

| 位置 | 內容 |
| --- | --- |
| `app/` | 網頁（Next.js 靜態匯出）：首頁、`archive/` 事件庫、`news/[id]/` 事件詳情 |
| `app/crawlers/` | 來源設定與解析、篩選、翻譯、摘要、事件合併、風險評分 |
| `lib/store.ts` | 讀寫 `data/` 的資料層 |
| `scripts/crawl.ts` | 每輪監測的主程式 |
| `data/reports/YYYY-MM.json` | 每則來源報導一筆，以原文網址為唯一鍵 |
| `data/daily-summaries.json` | 每日總覽 |
| `data/monitor-runs.json` | 最近約兩週的每輪監測紀錄 |
| `data/ai/*.json` | AI 事件報告，一個事件一個檔案 |
| `tests/` | 自動測試與誤判回歸案例 |
| `eval/` | 內容品質評分基準（見 `eval/README.md`） |
| `handover-data/` | 舊網站（OpenAI Sites）2026-12-01 的資料快照，`scripts/import-handover.ts` 用它建立了最初的 `data/` |

## 本機指令

需要 Node.js 22.13 以上。

```bash
npm ci               # 安裝套件
npm run dev          # 本機預覽 http://localhost:3000
npm run crawl        # 抓新聞（只在有到期時段時執行；加 -- --force 強制執行）
npm run ai -- --check # 待寫 AI 報告的事件數（實際撰寫需先啟動 llama-server）
npm test             # 自動測試
npm run eval         # 內容品質評分
npm run check        # lint + 測試 + 建置，修改後必跑
```

## 修改規則時

- **篩選（`app/crawlers/news-filter.ts`）**：在 `tests/content-quality.test.mjs` 或 `tests/news-filter.test.mjs` 加入「應排除的真實標題」和「相似但應保留的標題」，再跑 `npm run eval` 確認分數沒有退步。
- **事件合併（`app/crawlers/event-clustering.ts`）**：調整門檻後，除了跑評分，也要抽查評分樣本以外的合併結果。資料量明顯增加時，可用 `node scripts/build-title-bigram-df.mjs` 更新常見字詞表。
- **新增來源（`app/crawlers/structured-feeds.ts`）**：優先使用官方 RSS、JSON、Open Data 或 sitemap，不要拿首頁當來源；在 `tests/new-source-parsers.test.mjs` 放一小段固定範例。英文來源設 `language: "en"`。
- 篩選與合併都在建置時套用，所以改完規則推上 `main`，舊資料也會立刻照新規則顯示。

## 已知限制

- 台中市衛生局的來源從 GitHub 的國外機器常常連不上。
- GitHub 的排程在尖峰時段可能延遲幾分鐘到幾十分鐘；漏掉的時段會在下一輪一起補上。
- 公開專案的排程若 60 天沒有任何活動會被 GitHub 暫停。正常運作時每輪都會提交資料，不會發生；若網站長期停更，到 Actions 頁面重新啟用即可。
- 每個事件約佔 75 KB 的靜態網頁。GitHub Pages 建議網站不超過 1 GB，依目前的事件量約可容納 4～5 年；接近上限時，應把較舊的事件改成按需載入的詳情頁。
- 翻譯使用 Google Translate 公開端點，沒有服務保證；失敗時改用規則式的中文標題，並保留公司名稱。
- 風險、分類、摘要與事件合併都是規則式判斷，不是人工審稿。
