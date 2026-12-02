"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDateTime, riskMeta, type RiskLevel } from "../data";
import { COUNTY_TILES, type County } from "../crawlers/counties";
import { RiskBadge } from "../ui";

export type CountyStat = {
  county: County;
  count: number;
  highest: RiskLevel | null;
  actionCount: number;
  events: Array<{ id: string; title: string; risk: RiskLevel; publishedAt: string }>;
};

type Period = { days: number; label: string; stats: CountyStat[] };

export default function MapClient({ periods }: { periods: Period[] }) {
  const [periodIndex, setPeriodIndex] = useState(0);
  const stats = periods[periodIndex].stats;
  const busiest = [...stats].sort((a, b) => b.count - a.count)[0];
  const [selected, setSelected] = useState<County>(busiest?.county ?? "臺北市");
  const max = Math.max(1, ...stats.map((stat) => stat.count));
  const current = stats.find((stat) => stat.county === selected)!;

  return (
    <div className="map-layout">
      <div className="tile map-tile">
        <div className="segmented" role="tablist" aria-label="期間">
          {periods.map((period, index) => (
            <button key={period.days} type="button" role="tab" aria-selected={index === periodIndex} className={index === periodIndex ? "is-active" : ""} onClick={() => setPeriodIndex(index)}>{period.label}</button>
          ))}
        </div>
        <div className="map-grid" role="list" aria-label="台灣縣市事件數">
          {stats.map((stat) => {
            const [column, row] = COUNTY_TILES[stat.county];
            const intensity = stat.count / max;
            return (
              <button
                key={stat.county}
                type="button"
                role="listitem"
                className={`map-cell${stat.highest ? ` ring-${stat.highest}` : ""}${stat.county === selected ? " is-selected" : ""}${intensity > 0.55 ? " is-dark" : ""}`}
                style={{ gridColumn: column + 1, gridRow: row + 1, ["--fill" as string]: stat.count ? 0.12 + intensity * 0.78 : 0 }}
                onClick={() => setSelected(stat.county)}
                aria-label={`${stat.county}：${stat.count} 個事件`}
              >
                <span>{stat.county.slice(0, 2)}</span>
                <strong>{stat.count}</strong>
              </button>
            );
          })}
        </div>
        <div className="map-legend">
          <span><i className="legend-fill" />事件越多顏色越深</span>
          <span><i className="legend-ring ring-critical" />{riskMeta.critical.short}</span>
          <span><i className="legend-ring ring-high" />{riskMeta.high.short}</span>
        </div>
      </div>

      <div className="tile map-detail">
        <p className="eyebrow">{periods[periodIndex].label}</p>
        <h2>{current.county}</h2>
        <p className="map-summary">{current.count ? `${current.count} 個事件，其中 ${current.actionCount} 個需要查核或處置。` : "這段期間沒有對應到這個縣市的事件。"}</p>
        <div className="map-events">
          {current.events.map((event) => (
            <Link href={`/news/${event.id}`} className="map-event" key={event.id}>
              <RiskBadge risk={event.risk} />
              <strong>{event.title}</strong>
              <time dateTime={event.publishedAt}>{formatDateTime(event.publishedAt)}</time>
            </Link>
          ))}
        </div>
        {current.count > current.events.length && <p className="fine">只列出最需要注意的 {current.events.length} 個，完整清單請到事件庫搜尋「{current.county.slice(0, 2)}」。</p>}
      </div>
    </div>
  );
}
