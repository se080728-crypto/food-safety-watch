"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MonitoringHealth, RiskLevel } from "../data";
import { RiskBadge, SiteFooter, SiteNav } from "../ui";
import { assetPath } from "../site-config";
import { toCsv, type ArchiveEntry } from "./archive-entry";

const PAGE_SIZE = 50;

export default function ArchiveClient({ initialEntries, health }: { initialEntries: ArchiveEntry[]; health?: MonitoringHealth }) {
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

  // Downloads exactly what the filters show, for internal reports and audit records.
  const downloadCsv = () => {
    const pageUrl = (id: string) => `${window.location.origin}${assetPath(`/news/${id}/`)}`;
    const blob = new Blob([toCsv(filtered, pageUrl)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(new Date());
    link.href = URL.createObjectURL(blob);
    link.download = `食先知事件庫-${today}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <>
      <SiteNav current="archive" health={health} />
      <main>
        <section className="hero hero-compact">
          <p className="eyebrow">5 年事件庫</p>
          <h1>回看每一起事件。</h1>
          <p className="hero-sub">依期間、風險與來源篩選去重後的食安事件，找出供應商與季節性的脈絡。</p>
        </section>

        <section className="section section-tight">
          <div className="toolbar toolbar-archive">
            <label className="select-pill"><span className="sr-only">期間</span><select value={days} onChange={(event) => { setDays(event.target.value); resetPaging(); }}><option value="30">近 30 天</option><option value="90">近 90 天</option><option value="365">近 1 年</option><option value="1825">近 5 年</option></select></label>
            <label className="select-pill"><span className="sr-only">風險等級</span><select value={risk} onChange={(event) => { setRisk(event.target.value as RiskLevel | "all"); resetPaging(); }}><option value="all">全部風險</option><option value="critical">重大風險</option><option value="high">高風險</option><option value="medium">中風險</option><option value="low">一般關注</option></select></label>
            <label className="select-pill"><span className="sr-only">來源類型</span><select value={source} onChange={(event) => { setSource(event.target.value); resetPaging(); }}><option value="all">全部來源</option><option value="國內政府">國內政府</option><option value="國際機構">國際機構</option><option value="國內媒體">國內媒體</option><option value="國際媒體">國際媒體</option></select></label>
            <label className="search"><span className="sr-only">關鍵字</span><input value={query} onChange={(event) => { setQuery(event.target.value); resetPaging(); }} placeholder="搜尋事件、品牌、地區或來源" /></label>
          </div>

          <div className="stat-row stat-row-wide">
            <div><strong>{filtered.length}</strong><span>個事件</span></div>
            <div><strong>{filtered.filter((item) => item.risk === "critical" || item.risk === "high").length}</strong><span>高風險以上</span></div>
            <div><strong>{new Set(filtered.flatMap((item) => item.sources.length ? item.sources : [item.source])).size}</strong><span>個發布來源</span></div>
            <p className="fine">{loading ? "正在載入完整事件庫…" : loadFailed ? "完整事件庫載入失敗，目前只顯示近 30 天的事件。" : "事件已合併多家媒體的重複報導。"}</p>
            <button type="button" className="button button-secondary export-button" onClick={downloadCsv} disabled={loading || filtered.length === 0}>下載 Excel（CSV）</button>
          </div>

          <div className="timeline">
            {Object.entries(grouped).map(([date, items]) => (
              <section className="timeline-day" key={date}>
                <h2>{date}<span>{items.length} 個事件</span></h2>
                <div className="tile list-tile">
                  {items.map((item) => (
                    <Link href={`/news/${item.id}`} className="list-row list-row-event" key={item.id}>
                      <RiskBadge risk={item.risk} />
                      <span className="list-row-main">
                        <strong>{item.title}</strong>
                        <small>{item.category}・{item.region}・{(item.eventSourceCount ?? 1) > 1 ? `${item.eventSourceCount} 個來源` : item.source}</small>
                      </span>
                      <i aria-hidden="true">›</i>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
          {filtered.length === 0 && !loading && <p className="empty">這個期間沒有符合的事件，請放寬期間或調整篩選條件。</p>}
          {filtered.length > visibleCount && <div className="list-foot"><span>顯示 {visibleCount} / {filtered.length} 個事件</span><button className="button button-secondary" type="button" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>顯示更多</button></div>}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
