"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDateTime, riskMeta, type RiskLevel } from "../data";
import type { County } from "../crawlers/counties";
import { RiskBadge } from "../ui";
import { COUNTY_SHAPES, INSET_BOXES, MAP_VIEWBOX } from "./taiwan-shapes";

export type CountyStat = {
  county: County;
  count: number;
  highest: RiskLevel | null;
  actionCount: number;
  events: Array<{ id: string; title: string; risk: RiskLevel; publishedAt: string }>;
};

type Period = { days: number; label: string; stats: CountyStat[] };

/** 面積太小、名字放不進去的縣市：標籤拉到海上，用一條線連回去。 */
const CALLOUTS: Partial<Record<County, [number, number]>> = {
  臺北市: [290, 24],
  基隆市: [376, 30],
  新竹市: [204, 84],
  嘉義市: [124, 322],
};
/** 形狀特殊、中心點落在別的縣市上的，手動指定標籤位置。 */
const LABEL_AT: Partial<Record<County, [number, number]>> = {
  新北市: [352, 96],
};
/** 縣、市同名的，要寫全名才分得出來。 */
const shortName = (county: County) => (/^(新竹|嘉義)/.test(county) ? county : county.slice(0, 2));
/** 離島插圖的標籤放在外框底部。 */
function insetLabel(county: County): [number, number] | null {
  const box = INSET_BOXES[county];
  return box ? [box[0] + box[2] / 2, box[1] + box[3] - 22] : null;
}

const ACCENT = [0, 113, 227];
function fillFor(intensity: number) {
  if (intensity <= 0) return "#ececf0";
  const t = 0.14 + intensity * 0.8;
  const mix = (channel: number) => Math.round(255 + (channel - 255) * t);
  return `rgb(${ACCENT.map(mix).join(",")})`;
}
const badgeColor: Record<RiskLevel, string> = { critical: "var(--critical)", high: "var(--high)", medium: "#fff", low: "#fff" };

export default function MapClient({ periods }: { periods: Period[] }) {
  const [periodIndex, setPeriodIndex] = useState(0);
  const stats = periods[periodIndex].stats;
  const busiest = [...stats].sort((a, b) => b.count - a.count)[0];
  const [selected, setSelected] = useState<County>(busiest?.county ?? "臺北市");
  const [hovered, setHovered] = useState<County | null>(null);
  const max = Math.max(1, ...stats.map((stat) => stat.count));
  const current = stats.find((stat) => stat.county === selected)!;
  // Draw the selected (and hovered) county last so its outline sits on top of its neighbours.
  const order = [...stats].sort((a, b) => Number(a.county === selected || a.county === hovered) - Number(b.county === selected || b.county === hovered));

  return (
    <div className="map-layout">
      <div className="tile map-tile">
        <div className="segmented" role="tablist" aria-label="期間">
          {periods.map((period, index) => (
            <button key={period.days} type="button" role="tab" aria-selected={index === periodIndex} className={index === periodIndex ? "is-active" : ""} onClick={() => setPeriodIndex(index)}>{period.label}</button>
          ))}
        </div>

        <svg className="taiwan-map" viewBox={MAP_VIEWBOX} role="group" aria-label="台灣縣市事件數地圖">
          <defs>
            <filter id="map-shadow" x="-10%" y="-10%" width="120%" height="120%">
              <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#1d1d1f" floodOpacity="0.16" />
            </filter>
          </defs>

          {Object.entries(INSET_BOXES).map(([name, [x, y, width, height]]) => (
            <rect key={name} className="map-inset" x={x} y={y} width={width} height={height} rx="14" />
          ))}

          {/* 白色粗外框＋陰影，做出貼紙般的卡通感 */}
          <g filter="url(#map-shadow)">
            {stats.map((stat) => <path key={stat.county} d={COUNTY_SHAPES[stat.county].d} className="map-outline" />)}
          </g>

          {order.map((stat) => {
            const isSelected = stat.county === selected;
            return (
              <path
                key={stat.county}
                d={COUNTY_SHAPES[stat.county].d}
                className={`map-county${isSelected ? " is-selected" : ""}`}
                style={{ fill: fillFor(stat.count / max) }}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`${stat.county}：${stat.count} 個事件`}
                onClick={() => setSelected(stat.county)}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(stat.county); } }}
                onMouseEnter={() => setHovered(stat.county)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}

          {stats.map((stat) => {
            const anchor = COUNTY_SHAPES[stat.county].label;
            const callout = CALLOUTS[stat.county];
            const [x, y] = callout ?? LABEL_AT[stat.county] ?? insetLabel(stat.county) ?? anchor;
            const dark = !callout && stat.count / max > 0.55;
            const badge = stat.highest === "critical" || stat.highest === "high";
            return (
              <g key={stat.county} className={`map-label${dark ? " is-dark" : ""}`} onClick={() => setSelected(stat.county)}>
                {callout && <><line x1={anchor[0]} y1={anchor[1]} x2={x} y2={y + 4} className="map-leader" /><circle cx={anchor[0]} cy={anchor[1]} r="1.8" className="map-dot" /></>}
                <text x={x} y={y} textAnchor="middle" className="map-name">{shortName(stat.county)}</text>
                {stat.count > 0 && (
                  <g transform={`translate(${x} ${y + 11})`}>
                    <rect x={-9} y={-6.5} width={18} height={13} rx={6.5} style={{ fill: stat.highest ? badgeColor[stat.highest] : "#fff" }} className={badge ? "map-badge is-alert" : "map-badge"} />
                    <text textAnchor="middle" dy="3.2" className={badge ? "map-count is-alert" : "map-count"}>{stat.count}</text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        <div className="map-legend">
          <span><i className="legend-fill" />事件越多，顏色越深</span>
          <span><i className="legend-badge" style={{ background: "var(--critical)" }} />有{riskMeta.critical.short}事件</span>
          <span><i className="legend-badge" style={{ background: "var(--high)" }} />有{riskMeta.high.short}事件</span>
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
