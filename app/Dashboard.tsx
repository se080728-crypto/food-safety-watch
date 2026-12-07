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
import { isInternationalRegion } from "./crawlers/regions";
import { RiskBadge, SiteFooter, SiteNav } from "./ui";
import { actionMatrix, exposureLabels, levelToRisk, severityLabels } from "./crawlers/risk-model";

const riskOrder: RiskLevel[] = ["critical", "high", "medium", "low"];
const PAGE_SIZE = 12;
const areaOptions = [
  { value: "all", label: "國內外" },
  { value: "domestic", label: "國內" },
  { value: "international", label: "國際" },
] as const;

const matrixExposure = ([0, 1, 2, 3] as const).map((level) => `E${level} ${exposureLabels[level]}`);
const matrixRows = ([4, 3, 2, 1, 0] as const).map((severity) => [
  `S${severity} ${severityLabels[severity]}`,
  ([0, 1, 2, 3] as const).map((exposure) => levelToRisk[actionMatrix[severity][exposure]]),
] as const);

function subscribeToNothing() {
  return () => {};
}

function nextScanLabel() {
  // 每小時第 5 分鐘由 cron-job.org 觸發，約 3 分鐘後網站更新。
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const hour = Number(parts.find((part) => part.type === "hour")!.value);
  const minute = Number(parts.find((part) => part.type === "minute")!.value);
  const nextHour = (minute < 5 ? hour : hour + 1) % 24;
  return `${String(nextHour).padStart(2, "0")}:05`;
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
        <span>{isInternationalRegion(item.region, item.sourceType) ? `${item.region === "國際" ? "國際" : `國際・${item.region}`}・` : ""}{item.category}</span>
        <span>{(item.eventSourceCount ?? 1) > 1 ? `${item.eventSourceCount} 個來源・${item.reportCount} 則報導` : item.source}</span>
      </div>
    </Link>
  );
}

export default function Dashboard({
  initialNews,
  actionNeeded = [],
  regulations = [],
  dashboardStats,
  isLive = false,
  dailySummaries = [],
  monitorSummaries = [],
  monitoringHealth,
}: {
  initialNews: NewsItem[];
  actionNeeded?: NewsItem[];
  regulations?: NewsItem[];
  dashboardStats?: DashboardStats;
  isLive?: boolean;
  dailySummaries?: DailySummary[];
  monitorSummaries?: MonitorSummary[];
  monitoringHealth?: MonitoringHealth;
}) {
  const [risk, setRisk] = useState<RiskLevel | "all">("all");
  const [sourceType, setSourceType] = useState("all");
  const [area, setArea] = useState<(typeof areaOptions)[number]["value"]>("all");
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

  const areaCounts = useMemo(() => {
    const international = news.filter((item) => isInternationalRegion(item.region, item.sourceType)).length;
    return { all: news.length, domestic: news.length - international, international };
  }, [news]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return news.filter((item) =>
      (risk === "all" || item.risk === risk)
      && (sourceType === "all" || item.sourceType === sourceType)
      && (area === "all" || (area === "international") === isInternationalRegion(item.region, item.sourceType))
      && (!needle || [item.title, item.summary, item.source, item.category, item.region, ...item.tags].join(" ").toLowerCase().includes(needle)),
    );
  }, [news, query, risk, sourceType, area]);

  // Read the clock only in the browser: the static page is built hours earlier.
  const nextScan = useSyncExternalStore(subscribeToNothing, nextScanLabel, () => "");

  const headline = `近 30 天共 ${totalEvents} 個事件，${counts.critical + counts.high} 個需要公司查核或處置。`;

  const latestRun = monitorSummaries[0];
  const urgentCount = actionNeeded.filter((item) => item.risk === "critical").length;
  const heroLevel = urgentCount > 0 ? "critical" : actionNeeded.length > 0 ? "high" : "calm";
  const heroHeadline = urgentCount > 0
    ? `${urgentCount} 件事，今天需要處置。`
    : actionNeeded.length > 0
      ? `${actionNeeded.length} 件事，建議今天查核。`
      : "近 7 天，沒有需要處置的事件。";
  const heroSub = actionNeeded.length > 0
    ? `近 7 天有 ${urgentCount} 件「立即處置」、${actionNeeded.length - urgentCount} 件「今日查核」，可能涉及公司的供應鏈或相同的供餐型態。`
    : "近 7 天的事件都與公司供應鏈關聯有限。食先知每小時持續監測。";
  const setFilterRisk = (level: RiskLevel | "all") => { setRisk(level); setVisibleCount(PAGE_SIZE); };

  return (
    <>
      <SiteNav health={monitoringHealth} current="home" />
      <main>
        <section className={`stage stage-${heroLevel}`}>
          <div className="stage-inner">
            <div className="stage-copy">
              <p className="stage-eyebrow">食先知・近 7 天</p>
              <h1>{heroHeadline}</h1>
              <p className="stage-sub">{heroSub}</p>
              <div className="hero-links">
                <a href="#news" className="button">查看近 30 天快訊</a>
                <a href="#method" className="text-link">處置等級怎麼判斷</a>
              </div>
              <p className="stage-meta">
                {dashboardStats?.lastUpdatedAt ? `資料更新於 ${formatDateTime(dashboardStats.lastUpdatedAt)}` : "等待第一輪資料"}
                {nextScan && <><span>·</span>下次更新 {nextScan}</>}
              </p>
            </div>
            <div className={`signal signal-${heroLevel}`} aria-hidden="true">
              <i /><i /><i />
              <strong>{actionNeeded.length}</strong>
              <small>{urgentCount > 0 ? "件需處置" : actionNeeded.length > 0 ? "件需查核" : "件待處理"}</small>
            </div>
          </div>
          {actionNeeded.length > 0 && (
            <div className="action-strip">
              {actionNeeded.slice(0, 3).map((item) => (
                <Link href={`/news/${item.id}`} className={`action-card level-card-${item.risk}`} key={item.id}>
                  <RiskBadge risk={item.risk} />
                  <strong>{item.title}</strong>
                  <span>{item.riskBreakdown?.exposure.label ?? item.category}・{formatDateTime(item.publishedAt)}</span>
                </Link>
              ))}
            </div>
          )}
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
          <div className="area-switch">
            <span className="area-switch-label">地區</span>
            <div className="segmented" role="tablist" aria-label="依地區篩選">
              {areaOptions.map((option) => (
                <button type="button" role="tab" aria-selected={area === option.value} key={option.value} className={area === option.value ? "is-active" : ""} onClick={() => { setArea(option.value); setVisibleCount(PAGE_SIZE); }}>{option.label} <b>{areaCounts[option.value]}</b></button>
              ))}
            </div>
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
              <p className="section-sub">食藥署公告的食品、添加物、殘留標準與標示規定修正，即將生效的排在最前面。採購規格與驗收檢核表請對照生效日期更新。</p>
            </div>
            <div className="tile list-tile">
              {regulations.map((item) => (
                <Link href={`/news/${item.id}`} className="list-row" key={item.id}>
                  <time dateTime={item.effectiveDate?.date ?? item.publishedAt}>
                    {item.effectiveDate ? `${shortDate(`${item.effectiveDate.date}T12:00:00+08:00`)} ${item.effectiveDate.kind === "effective" ? "生效" : "公告"}` : shortDate(item.publishedAt)}
                  </time>
                  <span>{item.title}</span>
                  <i aria-hidden="true">›</i>
                </Link>
              ))}
            </div>
            <p className="list-more"><Link href="/regulations" className="text-link">查看完整法規生效日曆</Link></p>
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
            <p className="eyebrow">處置等級</p>
            <h2>兩個問題，決定要不要動。</h2>
            <p className="section-sub">站在公司把關食安的角度，每起事件先判斷「吃到會有多嚴重」與「這批東西有多大機會已在我們的供應鏈」，再對照下表決定處置等級。危害以標題寫出的為準；保健食品、嬰幼兒奶粉、寵物食品等公司不會採購的品項，以及單一店家的事件，關聯只算間接。抽驗全數合格、闢謠、評論與司法後續不列為需要處置。</p>
          </div>
          <div className="tile matrix-tile">
            <table className="matrix">
              <thead>
                <tr><th scope="col">危害嚴重度 ＼ 供應鏈關聯</th>{matrixExposure.map((label) => <th scope="col" key={label}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {matrixRows.map(([label, cells]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {cells.map((level, index) => <td key={index} className={`cell-${level}`}>{riskMeta[level].short}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="method-grid">
            {riskOrder.map((level) => (
              <div className="tile method" key={level}>
                <span className={`dot dot-lg risk-${level}`} />
                <strong>{riskMeta[level].label}</strong>
                <p>{riskMeta[level].description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" id="sources">
          <div className="section-head">
            <p className="eyebrow">監測來源與排程</p>
            <h2>{dashboardStats?.monitoredChannelCount ?? 21} 個管道，每小時一次。</h2>
          </div>
          <div className="split">
            <div className="tile">
              <div className="schedule">
                <span>每小時 :05 抓取</span><span>約 3 分鐘後更新網站</span><span>17:00 產生每日總覽</span>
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
