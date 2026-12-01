"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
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
import { RiskBadge, SiteFooter, SiteNav } from "./ui";

const riskOrder: RiskLevel[] = ["critical", "high", "medium", "low"];
const scanTimes = ["08:00", "11:00", "13:00", "17:00"];
const PAGE_SIZE = 12;

function subscribeToNothing() {
  return () => {};
}

function nextScanLabel() {
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const next = scanTimes.find((time) => time > now);
  return next ? `今天 ${next}` : `明天 ${scanTimes[0]}`;
}

function shortDate(value: string) {
  return new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric", timeZone: "Asia/Taipei" }).format(new Date(value));
}

function dailyDateLabel(dateKey: string) {
  const [, month, day] = dateKey.split("-");
  return `${Number(month)} 月 ${Number(day)} 日`;
}

function DailyBrief({ summaries }: { summaries: DailySummary[] }) {
  const [selectedDate, setSelectedDate] = useState(summaries[0]?.dateKey ?? "");
  const selected = summaries.find((summary) => summary.dateKey === selectedDate) ?? summaries[0];
  if (!selected) return null;

  return (
    <section className="section" id="brief">
      <div className="section-head">
        <p className="eyebrow">每日總覽</p>
        <h2>{selected.headline}</h2>
        <label className="select-pill">
          <span className="sr-only">選擇日期</span>
          <select value={selected.dateKey} onChange={(event) => setSelectedDate(event.target.value)}>
            {summaries.map((summary) => <option value={summary.dateKey} key={summary.dateKey}>{dailyDateLabel(summary.dateKey)}</option>)}
          </select>
        </label>
      </div>
      <div className="brief">
        <div className="brief-main tile">
          <p className="brief-overview">{selected.overview}</p>
          <div className="stat-row">
            <div><strong>{selected.articleCount}</strong><span>事件</span></div>
            <div><strong>{selected.reportCount ?? selected.articleCount}</strong><span>則報導</span></div>
            <div><strong>{selected.highRiskCount}</strong><span>高風險以上</span></div>
            <div><strong>{selected.sourceCount}</strong><span>個來源</span></div>
          </div>
          {selected.highlights.length > 0 && (
            <ol className="brief-list">
              {selected.highlights.map((item) => (
                <li key={item.id}>
                  <span className={`dot risk-${item.risk}`} aria-label={riskMeta[item.risk].label} />
                  <Link href={`/news/${item.id}`}>{item.title}</Link>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="brief-actions tile tile-dark">
          <p className="eyebrow">建議處置</p>
          <ul>
            {/* Several events can suggest the same step; show each step once. */}
            {[...new Map(selected.actions.map((action) => [action.split("：")[0], action])).values()].map((action) => {
              const [title, ...rest] = action.split("：");
              return <li key={action}><strong>{title}</strong>{rest.length ? <span>{rest.join("：")}</span> : null}</li>;
            })}
          </ul>
          <p className="fine">{formatDateTime(selected.generatedAt)} 彙整 · 建議僅供參考，尚未執行</p>
        </div>
      </div>
    </section>
  );
}

function NewsCard({ item }: { item: NewsItem }) {
  return (
    <Link href={`/news/${item.id}`} className="news-card">
      <div className="news-card-top">
        <RiskBadge risk={item.risk} />
        <time dateTime={item.publishedAt}>{formatDateTime(item.publishedAt)}</time>
      </div>
      <h3>{item.title}</h3>
      <p>{item.summary}</p>
      <div className="news-card-foot">
        <span>{item.category}</span>
        <span>{(item.eventSourceCount ?? 1) > 1 ? `${item.eventSourceCount} 個來源・${item.reportCount} 則報導` : item.source}</span>
      </div>
    </Link>
  );
}

export default function Dashboard({
  initialNews,
  regulations = [],
  dashboardStats,
  isLive = false,
  dailySummaries = [],
  monitorSummaries = [],
  monitoringHealth,
}: {
  initialNews: NewsItem[];
  regulations?: NewsItem[];
  dashboardStats?: DashboardStats;
  isLive?: boolean;
  dailySummaries?: DailySummary[];
  monitorSummaries?: MonitorSummary[];
  monitoringHealth?: MonitoringHealth;
}) {
  const [risk, setRisk] = useState<RiskLevel | "all">("all");
  const [sourceType, setSourceType] = useState("all");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const news = useMemo(() => [...initialNews].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)), [initialNews]);
  const counts = dashboardStats?.riskCounts ?? riskOrder.reduce(
    (acc, level) => ({ ...acc, [level]: news.filter((item) => item.risk === level).length }),
    {} as Record<RiskLevel, number>,
  );
  const totalEvents = dashboardStats?.eventCount ?? news.length;
  const trend = dashboardStats?.trend ?? [];
  const maxTrend = Math.max(1, ...trend.map((point) => point.eventCount));
  const topEvent = useMemo(() => [...news].sort((a, b) => b.riskScore - a.riskScore || b.publishedAt.localeCompare(a.publishedAt))[0], [news]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return news.filter((item) =>
      (risk === "all" || item.risk === risk)
      && (sourceType === "all" || item.sourceType === sourceType)
      && (!needle || [item.title, item.summary, item.source, item.category, item.region, ...item.tags].join(" ").toLowerCase().includes(needle)),
    );
  }, [news, query, risk, sourceType]);

  // Read the clock only in the browser: the static page is built hours earlier.
  const nextScan = useSyncExternalStore(subscribeToNothing, nextScanLabel, () => "");

  const headline = counts.critical > 0
    ? `${counts.critical} 個重大風險事件，需要立即關注。`
    : counts.high > 0
      ? `近 30 天有 ${counts.high} 個高風險事件，建議優先查核。`
      : "近 30 天未見重大食安警示。";

  const latestRun = monitorSummaries[0];
  const setFilterRisk = (level: RiskLevel | "all") => { setRisk(level); setVisibleCount(PAGE_SIZE); };

  return (
    <>
      <SiteNav health={monitoringHealth} current="home" />
      <main>
        <section className="hero">
          <p className="eyebrow">食品安全風險監測</p>
          <h1>食安風險，<br />在上桌前看見。</h1>
          <p className="hero-sub">每天四次彙整國內外政府機關與媒體的食安事件，排除雜訊、合併重複報導，依員工餐飲相關度分級。</p>
          <div className="hero-links">
            <a href="#news" className="button">查看近 30 天快訊</a>
            <Link href="/archive" className="text-link">探索 5 年事件庫</Link>
          </div>
          <p className="hero-meta">
            {dashboardStats?.lastUpdatedAt ? `資料更新於 ${formatDateTime(dashboardStats.lastUpdatedAt)}` : "等待第一輪資料"}
            {nextScan && <><span>·</span>下次更新 {nextScan}</>}
          </p>
        </section>

        <section className="section section-tight" aria-label="近 30 天風險概覽">
          <div className="overview">
            <div className="tile tile-dark overview-lead">
              <p className="eyebrow">風險概覽</p>
              <h2>{headline}</h2>
              {topEvent && (
                <Link href={`/news/${topEvent.id}`} className="overview-top">
                  <span>最高風險事件・{topEvent.riskScore} 分</span>
                  <strong>{topEvent.title}</strong>
                </Link>
              )}
            </div>
            <div className="overview-grid">
              {riskOrder.map((level) => (
                <button
                  key={level}
                  type="button"
                  className={`tile overview-count risk-${level}${risk === level ? " is-selected" : ""}`}
                  onClick={() => { setFilterRisk(risk === level ? "all" : level); document.getElementById("news")?.scrollIntoView({ behavior: "smooth" }); }}
                >
                  <span className="overview-label"><i className={`dot risk-${level}`} />{riskMeta[level].short}</span>
                  <strong>{counts[level]}</strong>
                  <span className="overview-hint">個事件</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <DailyBrief summaries={dailySummaries} />

        <section className="section" id="news">
          <div className="section-head">
            <p className="eyebrow">近 30 天快訊</p>
            <h2>每一則，都附上來源與原文。</h2>
          </div>
          <div className="toolbar">
            <div className="segmented" role="tablist" aria-label="依風險篩選">
              <button type="button" role="tab" aria-selected={risk === "all"} className={risk === "all" ? "is-active" : ""} onClick={() => setFilterRisk("all")}>全部 <b>{totalEvents}</b></button>
              {riskOrder.map((level) => (
                <button type="button" role="tab" aria-selected={risk === level} key={level} className={risk === level ? "is-active" : ""} onClick={() => setFilterRisk(level)}>{riskMeta[level].short} <b>{counts[level]}</b></button>
              ))}
            </div>
            <div className="toolbar-right">
              <label className="select-pill">
                <span className="sr-only">來源類型</span>
                <select value={sourceType} onChange={(event) => { setSourceType(event.target.value); setVisibleCount(PAGE_SIZE); }}>
                  <option value="all">所有來源</option>
                  <option value="國內政府">國內政府</option>
                  <option value="國際機構">國際機構</option>
                  <option value="國內媒體">國內媒體</option>
                  <option value="國際媒體">國際媒體</option>
                </select>
              </label>
              <label className="search">
                <span className="sr-only">搜尋</span>
                <input value={query} onChange={(event) => { setQuery(event.target.value); setVisibleCount(PAGE_SIZE); }} placeholder="搜尋事件、品牌或地區" />
              </label>
            </div>
          </div>
          <div className="news-grid">
            {filtered.slice(0, visibleCount).map((item) => <NewsCard item={item} key={item.id} />)}
          </div>
          {filtered.length === 0 && <p className="empty">沒有符合的事件，請調整篩選條件。</p>}
          <div className="list-foot">
            <span>顯示 {Math.min(visibleCount, filtered.length)} / {filtered.length} 個事件</span>
            {filtered.length > visibleCount && <button type="button" className="button button-secondary" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>顯示更多</button>}
          </div>
        </section>

        {regulations.length > 0 && (
          <section className="section" id="regulations">
            <div className="section-head">
              <p className="eyebrow">法規更新</p>
              <h2>新規定，提早準備。</h2>
              <p className="section-sub">食藥署公告的食品、添加物、殘留標準與標示規定修正。採購規格與驗收檢核表請對照生效日期更新。</p>
            </div>
            <div className="tile list-tile">
              {regulations.map((item) => (
                <Link href={`/news/${item.id}`} className="list-row" key={item.id}>
                  <time dateTime={item.publishedAt}>{shortDate(item.publishedAt)}</time>
                  <span>{item.title}</span>
                  <i aria-hidden="true">›</i>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="section">
          <div className="split">
            <div className="tile trend-tile">
              <p className="eyebrow">事件趨勢</p>
              <h2>近 30 天，每日事件數。</h2>
              <div className="trend" role="img" aria-label="近 30 天每日事件數長條圖">
                {trend.map((point) => (
                  <span key={point.dateKey} title={`${point.dateKey}：${point.eventCount} 個事件，高風險以上 ${point.highRiskCount} 個`}>
                    <i style={{ height: `${Math.max(4, (point.eventCount / maxTrend) * 100)}%` }} className={point.highRiskCount > 0 ? "has-high" : undefined} />
                  </span>
                ))}
              </div>
              <div className="trend-axis"><span>{trend[0] ? shortDate(`${trend[0].dateKey}T12:00:00+08:00`) : ""}</span><span>今天</span></div>
            </div>
            <div className="tile tile-tint archive-tile">
              <p className="eyebrow">5 年事件庫</p>
              <h2>不只看今天，也看風險如何累積。</h2>
              <p>依期間、風險與來源回查過去的事件，找出供應商與季節性的脈絡。</p>
              <Link href="/archive" className="text-link">開啟事件庫</Link>
            </div>
          </div>
        </section>

        <section className="section" id="method">
          <div className="section-head">
            <p className="eyebrow">分級方式</p>
            <h2>透明、可解釋的風險分數。</h2>
            <p className="section-sub">以員工餐飲相關度為核心，綜合危害嚴重度、影響範圍、證據具體度與來源可信度計算 0–100 分。每則事件的詳情頁都列出各項加減分。</p>
          </div>
          <div className="method-grid">
            {riskOrder.map((level) => (
              <div className="tile method" key={level}>
                <span className={`dot dot-lg risk-${level}`} />
                <strong>{riskMeta[level].label}</strong>
                <span className="method-range">{level === "critical" ? "85–100" : level === "high" ? "70–84" : level === "medium" ? "45–69" : "0–44"} 分</span>
                <p>{riskMeta[level].description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" id="sources">
          <div className="section-head">
            <p className="eyebrow">監測來源與排程</p>
            <h2>{dashboardStats?.monitoredChannelCount ?? 21} 個管道，每天 4 次。</h2>
          </div>
          <div className="split">
            <div className="tile">
              <div className="schedule">
                {scanTimes.map((time) => <span key={time}>{time}</span>)}
              </div>
              {latestRun ? (
                <>
                  <p className="run-status">
                    <span className={`dot ${latestRun.status === "success" ? "ok" : latestRun.status === "partial" ? "warn" : "bad"}`} />
                    最近一輪：{formatDateTime(latestRun.finishedAt)}，{latestRun.successfulSources}/{latestRun.sourceCount} 個管道成功
                  </p>
                  <p className="fine">{latestRun.newsSummary}</p>
                </>
              ) : <p className="fine">第一輪監測完成後，這裡會顯示執行狀態。</p>}
            </div>
            <div className="tile sources">
              {sourceGroups.map((group) => (
                <div key={group.label}>
                  <strong>{group.label}</strong>
                  <p>{group.sources.join("、")}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter note={isLive ? `近 30 天 ${totalEvents} 個去重事件、${dashboardStats?.reportCount ?? news.length} 則來源報導。內容由規則自動彙整，非人工審稿；品牌、批號、檢驗數值與最新處置請以原始來源為準。` : undefined} />
    </>
  );
}
