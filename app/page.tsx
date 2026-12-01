import Dashboard from "./Dashboard";
import { eventIdByReportId, getDashboardStats, getMonitoringHealth, listDailySummaries, listEvents, listMonitorSummaries } from "../lib/store";

export const dynamic = "force-static";

export default function Home() {
  const items = listEvents(30);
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
      dashboardStats={getDashboardStats(30)}
      isLive={items.length > 0}
      dailySummaries={dailySummaries}
      monitorSummaries={listMonitorSummaries(4)}
      monitoringHealth={getMonitoringHealth()}
    />
  );
}
