/**
 * Email 通知（Gmail）：
 * - 即時通知：近 7 天出現新的「立即處置」或「今日查核」事件時，寄一封信列出這些事件（同一事件只寄一次）。
 * - 每週摘要：每週一 08:00 之後的第一次執行，寄上週重點、即將生效的法規。
 *
 * 需要在 GitHub 專案的 Secrets 設定：
 *   GMAIL_USER          寄件的 Gmail 地址
 *   GMAIL_APP_PASSWORD  該 Gmail 的「應用程式密碼」（16 碼，不是登入密碼）
 *   NOTIFY_TO           收件人，可用逗號分隔多個地址
 * 沒有設定時會直接略過。寄送紀錄存在 data/notify-state.json。
 *
 *   npm run notify               依規則寄送
 *   npm run notify -- --dry-run  只把信件內容印出來，不寄送、不更新紀錄
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { riskMeta, type NewsItem } from "../app/data";
import { listEvents, listRegulations, taipeiDateKey } from "../lib/store";

type NotifyState = { notifiedKeys: string[]; lastWeeklyWeek?: string };

const dataDir = process.env.FOOD_SAFETY_DATA_DIR ?? join(process.cwd(), "data");
const statePath = join(dataDir, "notify-state.json");
const siteUrl = (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://se080728-crypto.github.io/food-safety-watch").replace(/\/$/, "");
const dryRun = process.argv.includes("--dry-run");

function readState(): NotifyState {
  try { return JSON.parse(readFileSync(statePath, "utf8")) as NotifyState; } catch { return { notifiedKeys: [] }; }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);
}

const eventUrl = (item: NewsItem) => `${siteUrl}/news/${item.id}/`;
const levelColor = { critical: "#e30000", high: "#f56300", medium: "#bf8a00", low: "#8e8e93" } as const;

function eventBlock(item: NewsItem) {
  const breakdown = item.riskBreakdown;
  const action = item.ai?.actions[0] ?? null;
  return `
  <tr><td style="padding:18px 0;border-bottom:1px solid #e8e8ed">
    <div style="font-size:12px;font-weight:600;color:${levelColor[item.risk]}">● ${riskMeta[item.risk].label}｜${breakdown ? `${breakdown.severity.label}・${breakdown.exposure.label}` : item.category}</div>
    <a href="${eventUrl(item)}" style="display:block;margin-top:6px;font-size:17px;font-weight:600;color:#1d1d1f;text-decoration:none">${escapeHtml(item.title)}</a>
    <div style="margin-top:6px;font-size:14px;line-height:1.6;color:#424245">${escapeHtml(item.summary)}</div>
    ${action ? `<div style="margin-top:8px;font-size:14px;color:#1d1d1f"><b>建議：</b>${escapeHtml(action.title)}，${escapeHtml(action.detail)}</div>` : ""}
    <div style="margin-top:6px;font-size:12px;color:#86868b">${escapeHtml(item.source)}・${new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "medium", timeStyle: "short" }).format(new Date(item.publishedAt))}</div>
  </td></tr>`;
}

function layout(title: string, intro: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f5f5f7;font-family:-apple-system,'PingFang TC','Microsoft JhengHei',sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
    <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:18px;overflow:hidden">
      <tr><td style="background:#000;color:#f5f5f7;padding:28px 32px">
        <div style="font-size:13px;color:#a1a1a6">食先知</div>
        <div style="margin-top:6px;font-size:26px;font-weight:700">${escapeHtml(title)}</div>
        <div style="margin-top:8px;font-size:14px;color:#a1a1a6">${escapeHtml(intro)}</div>
      </td></tr>
      <tr><td style="padding:8px 32px 24px"><table width="100%" cellpadding="0" cellspacing="0">${body}</table></td></tr>
      <tr><td style="padding:0 32px 28px;font-size:12px;line-height:1.6;color:#86868b">
        <a href="${siteUrl}/" style="color:#0066cc">開啟食先知網站</a>。內容由規則與 AI 自動彙整，品牌、批號、檢驗數值與最新處置請以原始來源為準。
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

/** ISO week label such as 2026-W49 for the given Taipei date. */
function isoWeek(dateKey: string) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((date.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function instantEmail(state: NotifyState) {
  const known = new Set(state.notifiedKeys);
  const fresh = listEvents(7)
    .filter((item) => (item.risk === "critical" || item.risk === "high") && !known.has(item.eventKey ?? item.id))
    .sort((a, b) => (a.risk === b.risk ? b.publishedAt.localeCompare(a.publishedAt) : a.risk === "critical" ? -1 : 1));
  if (fresh.length === 0) return null;
  const critical = fresh.filter((item) => item.risk === "critical").length;
  const subject = `食先知｜${[critical ? `${critical} 件需立即處置` : "", fresh.length - critical ? `${fresh.length - critical} 件建議今日查核` : ""].filter(Boolean).join("、")}`;
  return {
    subject,
    html: layout(subject.replace("食先知｜", ""), "以下事件可能涉及公司的供應鏈或相同的供餐型態，請盡快確認。", fresh.map(eventBlock).join("")),
    keys: fresh.map((item) => item.eventKey ?? item.id),
  };
}

function weeklyEmail(now: Date) {
  const week = listEvents(7, now);
  const count = (risk: NewsItem["risk"]) => week.filter((item) => item.risk === risk).length;
  const important = week
    .filter((item) => item.risk === "critical" || item.risk === "high" || item.risk === "medium")
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 6);
  const today = taipeiDateKey(now.toISOString());
  const in30 = taipeiDateKey(new Date(now.getTime() + 30 * 86_400_000).toISOString());
  const rules = listRegulations(now).upcoming.filter((item) => item.effectiveDate!.date <= in30);
  const stats = `
  <tr><td style="padding:18px 0;border-bottom:1px solid #e8e8ed;font-size:15px;color:#1d1d1f">
    上週共 <b>${week.length}</b> 個事件：立即處置 <b style="color:${levelColor.critical}">${count("critical")}</b>、今日查核 <b style="color:${levelColor.high}">${count("high")}</b>、持續追蹤 <b>${count("medium")}</b>、資訊參考 <b>${count("low")}</b>。
  </td></tr>`;
  const ruleBlock = rules.length ? `
  <tr><td style="padding:18px 0 6px;font-size:13px;font-weight:600;color:#6e6e73">30 天內生效的法規</td></tr>
  ${rules.map((item) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e8e8ed;font-size:14px"><b>${item.effectiveDate!.date}</b>　<a href="${eventUrl(item)}" style="color:#0066cc;text-decoration:none">${escapeHtml(item.title)}</a></td></tr>`).join("")}` : "";
  const subject = `食先知｜每週摘要（${today}）`;
  return {
    subject,
    html: layout("每週食安摘要", `${today} 前 7 天的重點事件與即將生效的法規。`, `${stats}
    ${important.length ? `<tr><td style="padding:18px 0 0;font-size:13px;font-weight:600;color:#6e6e73">上週重點事件</td></tr>${important.map(eventBlock).join("")}` : ""}
    ${ruleBlock}`),
  };
}

async function main() {
  const user = process.env.GMAIL_USER;
  const password = process.env.GMAIL_APP_PASSWORD;
  const recipients = (process.env.NOTIFY_TO || "").split(/[,;\s]+/).filter(Boolean);
  if (!dryRun && (!user || !password || recipients.length === 0)) {
    console.log("Email notifications are not configured (GMAIL_USER, GMAIL_APP_PASSWORD, NOTIFY_TO). Skipping.");
    return;
  }

  const now = new Date();
  const state = readState();
  const messages: Array<{ subject: string; html: string }> = [];

  const instant = instantEmail(state);
  if (instant) messages.push(instant);

  const today = taipeiDateKey(now.toISOString());
  const taipeiHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", hour: "2-digit", hourCycle: "h23" }).format(now));
  const isMonday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
  const week = isoWeek(today);
  const weeklyDue = (isMonday && taipeiHour >= 8 && state.lastWeeklyWeek !== week) || process.argv.includes("--weekly");
  if (weeklyDue) messages.push(weeklyEmail(now));

  if (messages.length === 0) { console.log("Nothing new to notify."); return; }
  if (dryRun) {
    for (const message of messages) console.log(`--- ${message.subject}\n${message.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 600)}`);
    return;
  }

  const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass: password } });
  for (const message of messages) {
    await transport.sendMail({ from: `食先知 <${user}>`, to: recipients, subject: message.subject, html: message.html });
    console.log(`Sent: ${message.subject}`);
  }

  const next: NotifyState = {
    // Keep the last 500 keys; older events are outside the 7-day window anyway.
    notifiedKeys: [...new Set([...(instant?.keys ?? []), ...state.notifiedKeys])].slice(0, 500),
    lastWeeklyWeek: weeklyDue ? week : state.lastWeeklyWeek,
  };
  writeFileSync(statePath, `${JSON.stringify(next, null, 1)}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
