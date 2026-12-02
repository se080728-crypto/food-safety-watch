import Link from "next/link";
import type { NewsItem } from "../data";
import { SiteFooter, SiteNav } from "../ui";
import { getMonitoringHealth, listRegulations } from "../../lib/store";

export const dynamic = "force-static";
export const metadata = { title: "法規生效日曆｜食先知" };

function dayDiff(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function formatDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${year} 年 ${Number(month)} 月 ${Number(day)} 日`;
}

function groupByMonth(items: NewsItem[]) {
  const groups = new Map<string, NewsItem[]>();
  for (const item of items) {
    const [year, month] = item.effectiveDate!.date.split("-");
    const key = `${year} 年 ${Number(month)} 月`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()];
}

function Row({ item, today }: { item: NewsItem; today: string }) {
  const { date, kind } = item.effectiveDate!;
  const days = dayDiff(today, date);
  return (
    <Link href={`/news/${item.id}`} className="reg-row">
      <div className="reg-date">
        <strong>{Number(date.slice(8))}</strong>
        <span>{Number(date.slice(5, 7))} 月</span>
      </div>
      <div className="reg-main">
        <strong>{item.title}</strong>
        <span>{kind === "effective" ? `${formatDate(date)}生效` : `${formatDate(date)}公告`}・{item.source}</span>
      </div>
      {days > 0 ? <em className={days <= 30 ? "reg-soon" : undefined}>還有 {days} 天</em> : <i aria-hidden="true">›</i>}
    </Link>
  );
}

export default function RegulationsPage() {
  const { today, upcoming, past } = listRegulations();
  return (
    <>
      <SiteNav health={getMonitoringHealth()} current="regulations" />
      <main>
        <section className="hero hero-compact">
          <p className="eyebrow">法規生效日曆</p>
          <h1>新規定，提早準備。</h1>
          <p className="hero-sub">食藥署公告的食品、添加物、殘留標準、檢驗方法與標示規定，依生效日期排列。生效前請更新採購規格、驗收檢核表，並向供應商索取符合文件。</p>
        </section>

        <section className="section section-tight">
          <div className="section-head">
            <p className="eyebrow">即將生效</p>
            <h2>{upcoming.length ? `${upcoming.length} 項規定即將生效。` : "目前沒有尚未生效的新規定。"}</h2>
          </div>
          {groupByMonth(upcoming).map(([month, items]) => (
            <div className="reg-month" key={month}>
              <h3>{month}</h3>
              <div className="tile list-tile">{items.map((item) => <Row item={item} today={today} key={item.id} />)}</div>
            </div>
          ))}
        </section>

        <section className="section">
          <div className="section-head">
            <p className="eyebrow">近一年已生效或已公告</p>
            <h2>回頭確認，是否都已調整。</h2>
            <p className="section-sub">沒有寫明生效日期的公告，以公告日期排列。</p>
          </div>
          {groupByMonth(past).map(([month, items]) => (
            <div className="reg-month" key={month}>
              <h3>{month}</h3>
              <div className="tile list-tile">{items.map((item) => <Row item={item} today={today} key={item.id} />)}</div>
            </div>
          ))}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
