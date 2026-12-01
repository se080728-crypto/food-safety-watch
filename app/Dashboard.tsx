"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  DailySummary,
  DashboardStats,
  MonitorSummary,
  MonitoringHealth,
  NewsItem,
  RiskLevel,
  formatDateTime,
  riskMeta,
  sourceGroups,
} from "./data";

const riskOrder: RiskLevel[] = ["critical", "high", "medium", "low"];
const scanTimes = ["08:00", "11:00", "13:00", "17:00"];

function taipeiClock() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

const healthMeta: Record<MonitoringHealth["status"], { label: string; tone: string }> = {
  healthy: { label: "排程正常", tone: "healthy" },
  running: { label: "監測執行中", tone: "running" },
  pending: { label: "等待本輪結果", tone: "pending" },
  overdue: { label: "排程延遲", tone: "overdue" },
};

function SiteHeader({ monitoringHealth }: { monitoringHealth?: MonitoringHealth }) {
  const health = monitoringHealth ? healthMeta[monitoringHealth.status] : healthMeta.pending;
  return (
    <header className="site-header">
      <div className="nav-shell">
        <Link href="/" className="brand" aria-label="食安哨站首頁">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          <span><strong>食安哨站</strong><small>FOOD SAFETY WATCH</small></span>
        </Link>
        <nav className="header-nav" aria-label="主要導覽">
          <a href="#today">近 30 天快訊</a>
          <a href="#daily-brief">每日總覽</a>
          <a href="#monitor-summary">監測摘要</a>
          <Link href="/archive">5 年事件庫</Link>
          <a href="#sources">監測來源</a>
          <a href="#risk-system">分級制度</a>
        </nav>
        <span className={`live-status ${health.tone}`}><i />{health.label}</span>
      </div>
    </header>
  );
}

function NewsCard({ item }: { item: NewsItem }) {
  const risk = riskMeta[item.risk];
  return (
    <article className="news-card reveal">
      <div className="news-card-body">
        <div className="card-topline">
          <span className={`risk-pill risk-${item.risk}`}><i />{risk.label}</span>
          <time>{formatDateTime(item.publishedAt)}</time>
        </div>
        <Link href={`/news/${item.id}`} className="news-title-link"><h3>{item.title}</h3></Link>
        <p className="news-summary">{item.summary}</p>
        <p className="event-source-count">1 個事件 · {item.reportCount ?? 1} 則報導 · {item.eventSourceCount ?? 1} 個來源</p>
        <div className="card-footer">
          <div><strong>{item.source}</strong><span>{item.region}</span></div>
          <Link href={`/news/${item.id}`} className="read-more">查看分析 <span aria-hidden="true">→</span></Link>
        </div>
      </div>
    </article>
  );
}

const monitorStatusMeta: Record<MonitorSummary["status"], { label: string; tone: string }> = {
  success: { label: "完成", tone: "success" },
  partial: { label: "部分完成", tone: "partial" },
  failed: { label: "需複查", tone: "failed" },
};

function dailyDateLabel(dateKey: string) {
  const [year, month, day] = dateKey.split("-");
  return `${year}/${month}/${day}`;
}

function DailyBrief({ summaries }: { summaries: DailySummary[] }) {
  const [selectedDate, setSelectedDate] = useState(summaries[0]?.dateKey ?? "");
  const effectiveSelectedDate = summaries.some((summary) => summary.dateKey === selectedDate)
    ? selectedDate
    : summaries[0]?.dateKey ?? "";
  const selected = summaries.find((summary) => summary.dateKey === effectiveSelectedDate) ?? summaries[0];

  if (!selected) {
    return (
      <section className="content-shell daily-brief-section" id="daily-brief">
        <div className="daily-brief-empty reveal">
          <span className="kicker">DAILY BRIEF</span>
          <h2>每日 17:00 監測完成後，自動產出今日總覽。</h2>
          <p>第一份完整日報產生後，這裡會保留最近 10 天的新聞重點與公司行動建議。</p>
        </div>
      </section>
    );
  }

  return (
    <section className="content-shell daily-brief-section" id="daily-brief">
      <article className="daily-brief reveal">
        <header className="daily-brief-head">
          <div>
            <span className="kicker">DAILY BRIEF · {dailyDateLabel(selected.dateKey)}</span>
            <h2>{selected.headline}</h2>
          </div>
          <label className="daily-selector">
            <span>查看過往日報</span>
            <select value={effectiveSelectedDate} onChange={(event) => setSelectedDate(event.target.value)}>
              {summaries.map((summary) => (
                <option value={summary.dateKey} key={summary.dateKey}>{dailyDateLabel(summary.dateKey)}</option>
              ))}
            </select>
          </label>
        </header>
        <p className="daily-overview">{selected.overview}</p>
        <div className="daily-stats" aria-label="每日新聞統計">
          <span><strong>{selected.articleCount}</strong>個今日事件</span>
          <span><strong>{selected.reportCount ?? selected.articleCount}</strong>則來源報導</span>
          <span><strong>{selected.highRiskCount}</strong>個高風險以上</span>
          <span><strong>{selected.sourceCount}</strong>個發布來源</span>
          <span><strong>17:00</strong>日報產出點</span>
        </div>
        <div className="daily-brief-grid">
          <div>
            <span className="daily-column-label">今日重點事件</span>
            {selected.highlights.length > 0 ? (
              <ol className="daily-highlights">
                {selected.highlights.map((item) => (
                  <li key={item.id}>
                    <span className={`risk-dot risk-${item.risk}`} />
                    <Link href={`/news/${item.id}`}>{item.title}</Link>
                  </li>
                ))}
              </ol>
            ) : <p className="daily-none">今日未見需列入日報的新事件。</p>}
          </div>
          <div>
            <span className="daily-column-label">公司今日建議處置（尚未執行）</span>
            <ul className="daily-actions">
              {selected.actions.map((action) => <li key={action}>{action}</li>)}
            </ul>
          </div>
        </div>
        <footer>於 {formatDateTime(selected.generatedAt)} 依台北時間完成彙整 · 保留最近 10 份日報供回查</footer>
      </article>
    </section>
  );
}

function MonitorSummaryCard({ item, index }: { item: MonitorSummary; index: number }) {
  const status = monitorStatusMeta[item.status];
  const statusLabel = item.recovered
    ? item.status === "success" ? "自動補跑完成" : item.status === "partial" ? "自動補跑部分完成" : "補跑需複查"
    : status.label;

  return (
    <article className="monitor-card reveal">
      <div className="monitor-card-head">
        <span className={`monitor-status ${status.tone}`}><i />{statusLabel}</span>
        <time>
          <strong>{formatDateTime(item.scheduledAt)} 排程</strong>
          <small>實際完成 {formatDateTime(item.finishedAt)}</small>
        </time>
      </div>
      <h3>第 {index + 1} 筆監測摘要</h3>
      <p>{item.summary}</p>
      <div className="monitor-news-digest">
        <span>新聞重點</span>
        <p>{item.newsSummary}</p>
      </div>
      <div className="monitor-stats" aria-label="本輪監測統計">
        <span><strong>{item.successfulSources}</strong>成功管道</span>
        <span><strong>{item.foundCount}</strong>候選資料</span>
        <span><strong>{item.savedCount}</strong>完成比對</span>
      </div>
    </article>
  );
}

export default function Dashboard({
  initialNews,
  dashboardStats,
  isLive = false,
  dailySummaries = [],
  monitorSummaries = [],
  monitoringHealth,
}: {
  initialNews: NewsItem[];
  dashboardStats?: DashboardStats;
  isLive?: boolean;
  dailySummaries?: DailySummary[];
  monitorSummaries?: MonitorSummary[];
  monitoringHealth?: MonitoringHealth;
}) {
  const [risk, setRisk] = useState<RiskLevel | "all">("all");
  const [sourceType, setSourceType] = useState("all");
  const [query, setQuery] = useState("");
  const [currentTaipeiTime, setCurrentTaipeiTime] = useState<string | null>(null);
  const newsItems = initialNews;

  useEffect(() => {
    const refreshClock = () => setCurrentTaipeiTime(taipeiClock());
    refreshClock();
    const timer = window.setInterval(refreshClock, 60_000);
    return () => window.clearInterval(timer);
  }, []);


  const nextScan = useMemo(() => {
    const nextIndex = currentTaipeiTime ? scanTimes.findIndex((time) => time > currentTaipeiTime) : 0;
    const startsTomorrow = nextIndex < 0;
    const index = startsTomorrow ? 0 : nextIndex;
    return { index, startsTomorrow, time: scanTimes[index] };
  }, [currentTaipeiTime]);
  const recentNews = useMemo(() => [...newsItems].sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()), [newsItems]);
  const highestRisk = dashboardStats?.highestRiskScore ?? recentNews.reduce((max, item) => Math.max(max, item.riskScore), 0);
  const liveSourceCount = dashboardStats?.activePublisherCount ?? new Set(recentNews.map((item) => item.source)).size;

  const filteredNews = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return recentNews.filter((item) =>
      (risk === "all" || item.risk === risk) &&
      (sourceType === "all" || item.sourceType === sourceType) &&
      (!needle || [item.title, item.source, item.category, ...item.tags].join(" ").toLowerCase().includes(needle)),
    );
  }, [query, recentNews, risk, sourceType]);

  const loadedCounts = useMemo(() => riskOrder.reduce(
    (acc, level) => ({ ...acc, [level]: recentNews.filter((item) => item.risk === level).length }),
    {} as Record<RiskLevel, number>,
  ), [recentNews]);
  const counts = dashboardStats?.riskCounts ?? loadedCounts;
  const totalEventCount = dashboardStats?.eventCount ?? recentNews.length;
  const trend = dashboardStats?.trend ?? [];
  const maxTrend = Math.max(1, ...trend.map((point) => point.eventCount));
  const alertCopy = counts.critical > 0
    ? { label: "需要立即關注", first: "團膳供應鏈", second: "出現重大警示" }
    : counts.high > 0
      ? { label: "建議優先查核", first: "近 30 天出現", second: "高風險事件" }
      : { label: "持續監測中", first: "目前未見", second: "重大食安警示" };

  return (
    <main>
      <SiteHeader monitoringHealth={monitoringHealth} />

      <section className="hero" id="today">
        <div className="hero-copy reveal">
          <span className="kicker">FOOD SAFETY INTELLIGENCE</span>
          <h1>讓食安風險，<br /><span>在進入餐桌前被看見。</span></h1>
          <p>整合國內外政府機關與主流媒體，依員工餐飲關聯度判讀風險，讓採購、餐飲與職安團隊更早採取行動。</p>
          <div className="hero-actions">
            <a href="#news-list" className="primary-button">查看近 30 天快訊</a>
            <Link href="/archive" className="secondary-button">探索 5 年事件庫</Link>
          </div>
          <div className="hero-proof">
            <span><strong>{dashboardStats?.monitoredChannelCount ?? 19}</strong> 個監測管道</span>
            <span><strong>4×</strong> 每日更新</span>
            <span><strong>{totalEventCount}</strong> 個近 30 天事件</span>
          </div>
        </div>

        <div className="hero-console reveal" aria-label="今日風險總覽">
          <div className="console-head"><span><i />即時風險概覽</span><time>{dashboardStats?.lastUpdatedAt ? `最後資料 ${formatDateTime(dashboardStats.lastUpdatedAt)}` : "等待正式資料"}</time></div>
          <div className="console-main">
            <div className="score-ring"><strong>{highestRisk}</strong><small>最高風險分數</small></div>
            <div><span className="alert-label">{alertCopy.label}</span><h2>{alertCopy.first}<br />{alertCopy.second}</h2><p>近 30 天有 {counts.critical} 個重大風險、{counts.high} 個高風險事件</p></div>
          </div>
          <div className="console-risk-grid">
            {riskOrder.map((level) => (
              <button key={level} type="button" className={risk === level ? "selected" : ""} onClick={() => setRisk(risk === level ? "all" : level)}>
                <span className={`risk-dot risk-${level}`} />
                <span>{riskMeta[level].short}</span>
                <strong>{counts[level]}</strong>
              </button>
            ))}
          </div>
          <div className="next-scan"><span>下一個排程</span><strong>{nextScan.time}</strong><small>{nextScan.startsTomorrow ? "明日第 1 / 4 次" : `今日第 ${nextScan.index + 1} / 4 次`}</small></div>
        </div>
      </section>

      <section className="schedule-shell" aria-label="每日更新排程">
        <div className="schedule-title">
          <span className={`status-dot ${monitoringHealth?.status ?? "pending"}`} />
          <span>每日固定監測排程<small>{monitoringHealth
            ? `${healthMeta[monitoringHealth.status].label} · 最近應執行 ${monitoringHealth.latestSlotLabel}`
            : "正在確認正式排程狀態"}</small></span>
        </div>
        <div className="schedule-times">
          {scanTimes.map((time, index) => (
            <div className={index === nextScan.index ? "next" : ""} key={time}>
              <span>{index === nextScan.index ? nextScan.startsTomorrow ? "明日" : "下一次" : "每日排程"}</span><strong>{time}</strong>
            </div>
          ))}
        </div>
      </section>

      <DailyBrief summaries={dailySummaries} />

      <section className="content-shell monitor-section" id="monitor-summary">
        <div className="section-heading reveal">
          <div><span className="kicker">SCAN BRIEF</span><h2>每輪監測完成後，自動留下摘要。</h2></div>
          <p>排程每次執行結束後，系統會整理本輪來源狀態與新聞重點，讓團隊快速掌握這段期間偵測到的食安訊號。</p>
        </div>
        {monitorSummaries.length > 0 ? (
          <div className="monitor-grid">
            {monitorSummaries.map((item, index) => <MonitorSummaryCard item={item} index={index} key={item.id} />)}
          </div>
        ) : (
          <div className="monitor-empty reveal">
            <span>尚無正式排程摘要</span>
            <p>第一次正式監測完成後，這裡會自動出現本輪來源數、擷取量、新聞主題與代表事件摘要。</p>
          </div>
        )}
      </section>

      <section className="content-shell news-section" id="news-list">
        <div className="section-heading reveal">
          <div><span className="kicker">30-DAY INTELLIGENCE</span><h2>近 30 天監測快訊</h2></div>
          <p>僅顯示最近 30 天事件，並依原始刊登時間由新到舊排列；每則均保留來源與原始文章連結。</p>
        </div>

        <div className="filter-panel reveal">
          <label className="search-box"><span className="sr-only">搜尋新聞</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜尋事件、來源或關鍵字" /></label>
          <div className="risk-tabs" aria-label="依風險篩選">
            <button type="button" className={risk === "all" ? "active" : ""} onClick={() => setRisk("all")}>全部 <b>{totalEventCount}</b></button>
            {riskOrder.map((level) => <button type="button" key={level} className={risk === level ? "active" : ""} onClick={() => setRisk(level)}>{riskMeta[level].short} <b>{counts[level]}</b></button>)}
          </div>
          <label className="source-select"><span className="sr-only">依來源類型篩選</span><select value={sourceType} onChange={(event) => setSourceType(event.target.value)}><option value="all">所有來源</option><option value="國內政府">國內政府</option><option value="國際機構">國際機構</option><option value="國內媒體">國內媒體</option><option value="國際媒體">國際媒體</option></select></label>
        </div>

        <div className="result-meta"><span>已載入 {filteredNews.length} 個事件（共 {totalEventCount} 個）</span><span>事件去重 · 新到舊</span></div>
        <div className="news-grid">{filteredNews.map((item) => <NewsCard item={item} key={item.id} />)}</div>
        
        {filteredNews.length === 0 && <div className="empty-state"><strong>沒有符合的快訊</strong><span>請調整風險、來源或搜尋條件。</span></div>}
      </section>

      <section className="tracking-section" id="tracking">
        <div className="tracking-inner">
          <div className="tracking-copy reveal"><span className="kicker">5-YEAR TRACE</span><h2>不只看今天，<br />也看風險如何累積。</h2><p>可搜尋的結構化事件資料保留 5 年；原始內容僅保存必要摘要與來源連結，並依來源授權分層管理。</p><Link href="/archive" className="primary-button">開啟食安事件庫</Link></div>
          <div className="trend-panel reveal" aria-label="近 30 天風險趨勢示意圖">
            <div className="trend-head"><strong>近 30 天事件趨勢</strong><span>{trend.length ? `${trend[0].dateKey.replaceAll("-", "/")} — ${trend.at(-1)?.dateKey.replaceAll("-", "/")}` : "等待資料"}</span></div>
            <div className="trend-chart">{trend.map((point,index) => <span key={point.dateKey} title={`${point.dateKey}：${point.eventCount} 個事件`} style={{ height: `${Math.max(6, point.eventCount / maxTrend * 100)}%` }} className={index >= trend.length - 4 ? "recent" : ""} />)}</div>
            <div className="trend-stats"><div><strong>{totalEventCount}</strong><span>去重後事件</span></div><div><strong>{dashboardStats?.highRiskCount ?? counts.critical + counts.high}</strong><span>高風險以上</span></div><div><strong>{liveSourceCount}</strong><span>有效發布來源</span></div></div>
          </div>
        </div>
      </section>

      <section className="content-shell info-section">
        <div className="section-heading reveal"><div><span className="kicker">RISK MODEL</span><h2 id="risk-system">透明、可解釋的風險分級</h2></div><p>以員工餐飲相關度為核心，再綜合嚴重度、影響範圍與來源可信度。</p></div>
        <div className="risk-card-grid">
          {riskOrder.map((level) => <article className="risk-card reveal" key={level}><span className={`risk-icon risk-${level}`}><i /></span><span className="score-range">{level === "critical" ? "85—100" : level === "high" ? "70—84" : level === "medium" ? "45—69" : "0—44"}</span><h3>{riskMeta[level].label}</h3><p>{riskMeta[level].description}</p></article>)}
        </div>
        <div className="calibration-note reveal"><strong>規則 v2.0 校準基準</strong><p>官方公告若含品牌、批號、效期或檢驗值，會提高「證據具體度」；只有泛稱回收、缺少可比對欄位的國際訊息會扣分；共同供餐群聚、住院或廣泛流通事件則提高危害與影響範圍。每篇文章頁均公開分項、缺漏與人工調整紀錄。</p></div>
      </section>

      <section className="sources-section" id="sources">
        <div className="content-shell sources-inner reveal">
          <div className="sources-intro"><span className="kicker">SOURCE NETWORK</span><h2>跨區域、跨語言的<br />食安情報網</h2><p>{isLive ? `來源名錄共 ${sourceGroups.reduce((total, group) => total + group.sources.length, 0)} 個網站，目前以 ${dashboardStats?.monitoredChannelCount ?? 19} 個監測管道執行；近 30 天實際產生刊登事件的發布來源為 ${liveSourceCount} 個。三者定義不同，因此數字不必相等。` : "來源名錄、監測管道與有效發布來源採不同統計定義，正式資料會分別標示。"}</p></div>
          <div className="source-groups">{sourceGroups.map((group) => <div className="source-group" key={group.label}><strong>{group.label}<span>{group.sources.length}</span></strong><p>{group.sources.join(" · ")}</p></div>)}</div>
        </div>
      </section>

      <footer className="site-footer"><div className="footer-inner"><div className="footer-brand"><span className="brand-mark small"><span /></span><div><strong>食安哨站</strong><p>更早看見風險，更安心地供應每一餐。</p></div></div><p className="disclaimer">{isLive ? `正式資料 · 近 30 天 ${totalEventCount} 個去重事件／${dashboardStats?.reportCount ?? recentNews.length} 則來源報導 · ${liveSourceCount} 個有效發布來源 · 最後更新 ${dashboardStats?.lastUpdatedAt ? formatDateTime(dashboardStats.lastUpdatedAt) : "待確認"}` : "備援展示資料 · 正式資料庫暫無內容"}</p><a href="#today">回到頂端 ↑</a></div></footer>
    </main>
  );
}
