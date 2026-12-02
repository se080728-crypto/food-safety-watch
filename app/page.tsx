import Dashboard from "./Dashboard";
import { eventIdByReportId, getDashboardStats, getMonitoringHealth, listDailySummaries, listEvents, listMonitorSummaries, listRegulations } from "../lib/store";

export const dynamic = "force-static";

export default function Home() {
  const items = listEvents(30);
  const rank = { critical: 2, high: 1, medium: 0, low: 0 } as const;
  // The hero lists what needs action this week, most urgent first.
  const actionNeeded = listEvents(7)
    .filter((event) => event.risk === "critical" || event.risk === "high")
    .sort((a, b) => rank[b.risk] - rank[a.risk] || b.riskScore - a.riskScore || b.publishedAt.localeCompare(a.publishedAt));
  // Regulation feeds update rarely, so look back a year for the latest food rule changes.
  const { upcoming, past } = listRegulations();
  const regulations = [...upcoming, ...past].slice(0, 6);
  const eventIds = eventIdByReportId();
  // Daily highlights were grouped per day; link each one to the page of the event it belongs to.
  const dailySummaries = listDailySummaries(10).map((summary) => ({
    ...summary,
    highlights: summary.highlights
      .map((highlight) => ({ ...highlight, id: eventIds.get(highlight.id) ?? "" }))
      .filter((highlight, index, all) => highlight.id && all.findIndex((other) => other.id === highlight.id) === index),
  }));
  return (
    <Dashboard
      initialNews={items}
      actionNeeded={actionNeeded}
      regulations={regulations}
      dashboardStats={getDashboardStats(30)}
      isLive={items.length > 0}
      dailySummaries={dailySummaries}
      monitorSummaries={listMonitorSummaries(4)}
      monitoringHealth={getMonitoringHealth()}
    />
  );
}
