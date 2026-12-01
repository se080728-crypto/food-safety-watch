import ArchiveClient from "./ArchiveClient";
import { toArchiveEntry } from "./archive-entry";
import { getMonitoringHealth, listEvents } from "../../lib/store";

export const dynamic = "force-static";

export default function ArchivePage() {
  // The page ships the last 30 days; the full five-year list is fetched from /data/archive.json.
  return <ArchiveClient initialEntries={listEvents(30).map(toArchiveEntry)} health={getMonitoringHealth()} />;
}
