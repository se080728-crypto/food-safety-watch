import { ARCHIVE_DAYS, listEvents } from "../../../lib/store";
import { toArchiveEntry } from "../../archive/archive-entry";

export const dynamic = "force-static";

/** Every event of the last five years in a compact form, loaded by the archive page. */
export function GET() {
  return Response.json(listEvents(ARCHIVE_DAYS).map(toArchiveEntry));
}
