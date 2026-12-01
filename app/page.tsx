import Dashboard from "./Dashboard";
import { eventIdByReportId, getDashboardStats, getMonitoringHealth, listDailySummaries, listEvents, listMonitorSummaries } from "../lib/store";

export const dynamic = "force-static";

export default function Home() {
  const items = listEvents(30);
  // Regulation feeds update rarely, so look back a year for the latest food rule changes.
  const regulations = listEvents(365).filter((event) => event.category === "法規更新").slice(0, 8);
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
      regulations={regulations}
      dashboardStats={getDashboardStats(30)}
      isLive={items.length > 0}
      dailySummaries={dailySummaries}
      monitorSummaries={listMonitorSummaries(4)}
      monitoringHealth={getMonitoringHealth()}
    />
  );
}
