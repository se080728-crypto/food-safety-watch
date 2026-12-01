"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatDateTime, riskMeta, RiskLevel } from "../data";
import { assetPath } from "../site-config";
import type { ArchiveEntry } from "./archive-entry";

const PAGE_SIZE = 50;

export default function ArchiveClient({ initialEntries }: { initialEntries: ArchiveEntry[] }) {
  const [entries, setEntries] = useState(initialEntries);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [days, setDays] = useState("1825");
  const [risk, setRisk] = useState<RiskLevel | "all">("all");
  const [source, setSource] = useState("all");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    let cancelled = false;
    fetch(assetPath("/data/archive.json"))
      .then((response) => (response.ok ? response.json() as Promise<ArchiveEntry[]> : Promise.reject(new Error(String(response.status)))))
      .then((all) => { if (!cancelled) setEntries(all); })
      .catch(() => { if (!cancelled) setLoadFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const referenceTime = useMemo(() => Math.max(0, ...entries.map((entry) => Date.parse(entry.publishedAt))), [entries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cutoff = referenceTime - Number(days) * 86_400_000;
    return entries.filter((item) =>
      Date.parse(item.publishedAt) >= cutoff &&
      (risk === "all" || item.risk === risk) &&
      (source === "all" || item.sourceType === source) &&
      (!q || [item.title, item.source, item.category, item.region, ...item.tags, ...item.sources].join(" ").toLowerCase().includes(q)),
    ).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }, [days, entries, query, referenceTime, risk, source]);

  const shown = filtered.slice(0, visibleCount);
  const grouped = useMemo(() => shown.reduce<Record<string, ArchiveEntry[]>>((acc, item) => {
    const key = new Intl.DateTimeFormat("zh-TW", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Taipei" }).format(new Date(item.publishedAt));
    (acc[key] ??= []).push(item);
    return acc;
  }, {}), [shown]);

  const resetPaging = () => setVisibleCount(PAGE_SIZE);

  return (
    <main className="archive-page">
      <header className="site-header"><div className="nav-shell"><Link href="/" className="brand" aria-label="食安哨站首頁"><span className="brand-mark" aria-hidden="true"><span /></span><span><strong>食安哨站</strong><small>FOOD SAFETY WATCH</small></span></Link><Link href="/" className="back-link">← 返回近 30 天快訊</Link><span className="live-status"><i />監測運作中</span></div></header>

      <section className="archive-hero"><div className="reveal"><span className="kicker">5-YEAR TRACE</span><h1>食安事件庫</h1><p>回看去重後的風險事件，依期間、風險與來源快速找到供應商與季節性脈絡。</p></div><div className="archive-hero-stat reveal"><span>可搜尋保存</span><strong>5<small> YEARS</small></strong><p>結構化事件資料</p></div></section>

      <section className="archive-shell">
        <div className="archive-filters reveal">
          <label><span>期間</span><select value={days} onChange={(event) => { setDays(event.target.value); resetPaging(); }}><option value="30">近 30 天</option><option value="90">近 90 天</option><option value="365">近 1 年</option><option value="1825">近 5 年</option></select></label>
          <label><span>風險等級</span><select value={risk} onChange={(event) => { setRisk(event.target.value as RiskLevel | "all"); resetPaging(); }}><option value="all">全部風險</option><option value="critical">重大風險</option><option value="high">高風險</option><option value="medium">中風險</option><option value="low">一般關注</option></select></label>
          <label><span>來源類型</span><select value={source} onChange={(event) => { setSource(event.target.value); resetPaging(); }}><option value="all">全部來源</option><option value="國內政府">國內政府</option><option value="國際機構">國際機構</option><option value="國內媒體">國內媒體</option><option value="國際媒體">國際媒體</option></select></label>
          <label className="archive-search"><span>關鍵字</span><input value={query} onChange={(event) => { setQuery(event.target.value); resetPaging(); }} placeholder="事件、地區或來源" /></label>
        </div>

        <div className="archive-summary reveal"><div><strong>{filtered.length}</strong><span>去重後事件</span></div><div><strong>{filtered.filter((item) => item.risk === "critical" || item.risk === "high").length}</strong><span>高風險以上</span></div><div><strong>{new Set(filtered.flatMap((item) => item.sources.length ? item.sources : [item.source])).size}</strong><span>發布來源</span></div><p>{loading ? "正在載入完整事件庫…" : loadFailed ? "完整事件庫載入失敗，目前只顯示近 30 天事件" : "結構化資料保存 5 年；原文依授權僅保存必要摘要與連結"}</p></div>

        <div className="archive-timeline">
          {Object.entries(grouped).map(([date, items]) => <section className="archive-day" key={date}><div className="archive-date"><i /><strong>{date}</strong><span>{items.length} 個事件</span></div><div className="archive-events">{items.map((item) => <Link href={`/news/${item.id}`} className="archive-event archive-event-no-image reveal" key={item.id}><div className="archive-event-copy"><div><span className={`risk-pill risk-${item.risk}`}><i />{riskMeta[item.risk].label}</span><time>{formatDateTime(item.publishedAt)}</time></div><h2>{item.title}</h2><p>{item.reportCount ?? 1} 則報導<span>·</span>{item.eventSourceCount ?? 1} 個來源<span>·</span>{item.region}<span>·</span>{item.category}</p></div><span className="archive-arrow">→</span></Link>)}</div></section>)}
        </div>
        {filtered.length === 0 && !loading && <div className="empty-state"><strong>這個期間沒有符合的事件</strong><span>請放寬期間或調整篩選條件。</span></div>}
        {filtered.length > visibleCount && <div className="load-more-wrap"><button className="secondary-button" type="button" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>載入更多歷史事件</button></div>}
      </section>

      <footer className="site-footer"><div className="footer-inner"><p>正式事件資料 · 去重後可搜尋保存 5 年 · 原始內容依來源授權分層保存。</p><Link href="/">返回近 30 天快訊 →</Link></div></footer>
    </main>
  );
}
