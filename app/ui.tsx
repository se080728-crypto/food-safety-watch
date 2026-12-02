import Link from "next/link";
import { riskMeta, type MonitoringHealth, type RiskLevel } from "./data";

const healthLabel: Record<MonitoringHealth["status"], string> = {
  healthy: "監測正常",
  running: "監測執行中",
  pending: "等待本輪結果",
  overdue: "排程延遲",
};

export function SiteNav({ health, current }: { health?: MonitoringHealth; current?: "home" | "archive" | "regulations" | "map" }) {
  const status = health?.status ?? "pending";
  return (
    <header className="nav">
      <div className="nav-inner">
        <Link href="/" className="nav-brand" aria-label="食先知首頁">
          <span className="nav-mark" aria-hidden="true" />
          食先知
        </Link>
        <nav className="nav-links" aria-label="主要導覽">
          <Link href="/#news" className={current === "home" ? "is-current" : undefined}>快訊</Link>
          <Link href="/#brief">每日總覽</Link>
          <Link href="/regulations" className={current === "regulations" ? "is-current" : undefined}>法規日曆</Link>
          <Link href="/archive" className={current === "archive" ? "is-current" : undefined}>事件庫</Link>
          <Link href="/map" className={current === "map" ? "is-current" : undefined}>地圖</Link>
          <Link href="/#method">處置等級</Link>
        </nav>
        <span className={`nav-status is-${status}`} title={health ? `最近排程 ${health.latestSlotLabel}` : undefined}>
          <i aria-hidden="true" />{healthLabel[status]}
        </span>
      </div>
    </header>
  );
}

export function SiteFooter({ note }: { note?: string }) {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-grid">
          <div>
            <strong>食先知</strong>
            <p>食安風險，先一步知道。彙整國內外政府機關與媒體的食品安全事件，依「危害嚴重度 × 供應鏈關聯」判斷處置等級，協助採購、員工餐廳與職安團隊更早行動。</p>
          </div>
          <div>
            <strong>瀏覽</strong>
            <Link href="/#news">近 30 天快訊</Link>
            <Link href="/#brief">每日總覽</Link>
            <Link href="/regulations">法規生效日曆</Link>
            <Link href="/archive">5 年事件庫</Link>
            <Link href="/map">縣市地圖</Link>
          </div>
          <div>
            <strong>關於資料</strong>
            <Link href="/#method">處置等級怎麼判斷</Link>
            <Link href="/#sources">監測來源與排程</Link>
          </div>
        </div>
        <p className="footer-note">
          {note ?? "內容由規則自動彙整，非人工審稿；品牌、批號、檢驗數值與最新處置請以原始來源為準。"}
        </p>
      </div>
    </footer>
  );
}

export function RiskBadge({ risk, score }: { risk: RiskLevel; score?: number }) {
  return (
    <span className={`badge risk-${risk}`}>
      <i aria-hidden="true" />{riskMeta[risk].label}{score !== undefined ? <b>{score}</b> : null}
    </span>
  );
}
