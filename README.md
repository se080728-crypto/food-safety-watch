# 食先知（Food Safety Watch Taiwan）

網站：<https://se080728-crypto.github.io/food-safety-watch/>

每天自動彙整台灣與國際的食品安全事件與食品法規更新，產生繁體中文標題與摘要，排除雜訊、合併同一事件的多家報導、依員工餐飲相關度分級風險，並保留 5 年可搜尋的事件庫。

整個網站不需要伺服器或資料庫，全部在 GitHub 上免費運作。

## 運作方式

```text
GitHub Actions（台北 08:00、11:00、13:00、17:00，另有每小時補跑檢查）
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

## AI 事件報告（選用）

設定 Anthropic API 金鑰後，每輪監測會請 Claude 讀同一事件的各篇原文，用自己的話寫成完整的事件報告（事件經過、涉及產品與範圍、檢驗結果與官方處置、健康風險、對企業供餐的影響），並判讀處置等級與具體行動（`lib/ai-editor.ts`）。原文只在執行當下讀取、不存檔。

設定方式（GitHub 專案的 Settings → Secrets and variables → Actions）：

| 名稱 | 類型 | 說明 |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Secret | 必填，沒有就不產生 AI 報告 |
| `ANTHROPIC_MODEL` | Variable | 選填，預設 `claude-opus-5-5`；可改 `claude-sonnet-5-5` 或 `claude-haiku-5-5` 降低費用 |
| `AI_MAX_EVENTS_PER_RUN` | Variable | 選填，每輪最多寫幾篇，預設 25；沒有新事件的整點補跑會用來補寫舊事件 |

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
| `tests/` | 自動測試與誤判回歸案例 |
| `eval/` | 內容品質評分基準（見 `eval/README.md`） |
| `handover-data/` | 舊網站（OpenAI Sites）2026-12-01 的資料快照，`scripts/import-handover.ts` 用它建立了最初的 `data/` |

## 本機指令

需要 Node.js 22.13 以上。

```bash
npm ci               # 安裝套件
npm run dev          # 本機預覽 http://localhost:3000
npm run crawl        # 抓新聞（只在有到期時段時執行；加 -- --force 強制執行）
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

- 台中市衛生局、TVBS 的來源目前抓不到資料（舊網站就已經如此），需要找新的 feed。
- GitHub 的排程在尖峰時段可能延遲幾分鐘到幾十分鐘；漏掉的時段會由每小時的補跑檢查補上。
- 公開專案的排程若 60 天沒有任何活動會被 GitHub 暫停。正常運作時每輪都會提交資料，不會發生；若網站長期停更，到 Actions 頁面重新啟用即可。
- 每個事件約佔 75 KB 的靜態網頁。GitHub Pages 建議網站不超過 1 GB，依目前的事件量約可容納 4～5 年；接近上限時，應把較舊的事件改成按需載入的詳情頁。
- 翻譯使用 Google Translate 公開端點，沒有服務保證；失敗時改用規則式的中文標題，並保留公司名稱。
- 風險、分類、摘要與事件合併都是規則式判斷，不是人工審稿。
