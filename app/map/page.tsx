import MapClient, { type CountyStat } from "./MapClient";
import type { NewsItem, RiskLevel } from "../data";
import { SiteFooter, SiteNav } from "../ui";
import { COUNTIES, countiesIn } from "../crawlers/counties";
import { getMonitoringHealth, listEvents } from "../../lib/store";

export const dynamic = "force-static";
export const metadata = { title: "縣市地圖｜食先知" };

const rank: Record<RiskLevel, number> = { critical: 3, high: 2, medium: 1, low: 0 };

function countyStats(events: NewsItem[]): CountyStat[] {
  const byCounty = new Map<string, NewsItem[]>(COUNTIES.map((county) => [county, []]));
  for (const event of events) {
    for (const county of countiesIn(`${event.title} ${event.region}`)) byCounty.get(county)!.push(event);
  }
  return COUNTIES.map((county) => {
    const items = byCounty.get(county)!.sort((a, b) => rank[b.risk] - rank[a.risk] || b.publishedAt.localeCompare(a.publishedAt));
    return {
      county,
      count: items.length,
      highest: items[0]?.risk ?? null,
      actionCount: items.filter((item) => item.risk === "critical" || item.risk === "high").length,
      events: items.slice(0, 12).map((item) => ({ id: item.id, title: item.title, risk: item.risk, publishedAt: item.publishedAt })),
    };
  });
}

export default function MapPage() {
  return (
    <>
      <SiteNav health={getMonitoringHealth()} current="map" />
      <main>
        <section className="hero hero-compact">
          <p className="eyebrow">縣市地圖</p>
          <h1>哪裡的食安，需要多留意？</h1>
          <p className="hero-sub">依新聞標題與發布單位對應到縣市，顏色越深代表事件越多；數字標籤是紅色或橘色，代表該縣市有需要立即處置或今日查核的事件。點選縣市查看事件。</p>
        </section>
        <section className="section section-tight">
          <MapClient periods={[
            { days: 30, label: "近 30 天", stats: countyStats(listEvents(30)) },
            { days: 90, label: "近 90 天", stats: countyStats(listEvents(90)) },
          ]} />
          <p className="fine map-note">國外事件與未提及縣市的全國性事件不列入地圖；同一事件提到多個縣市時，會分別計入。地圖輪廓依內政部國土測繪中心開放資料（經 taiwan-atlas 轉檔）簡化繪製，僅供示意。</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
