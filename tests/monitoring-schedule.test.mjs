import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  CRAWL_LOCK_STALE_MS,
  getDueMonitoringSlots,
  getLatestMonitoringSlot,
  monitoringSlotFromKey,
} from "../app/crawlers/monitoring-schedule.ts";

test("abandoned rounds become reclaimable before the five-minute retry", () => {
  assert.ok(CRAWL_LOCK_STALE_MS < 5 * 60 * 1000);
});

test("maps UTC time to the expected Taipei monitoring slot", () => {
  assert.equal(
    getLatestMonitoringSlot(new Date("2026-07-17T05:01:00.000Z")).label,
    "2026/07/17 13:00",
  );
  assert.equal(
    getLatestMonitoringSlot(new Date("2026-07-17T09:01:00.000Z")).label,
    "2026/07/17 17:00",
  );
  assert.equal(
    getLatestMonitoringSlot(new Date("2026-07-16T16:30:00.000Z")).label,
    "2026/07/17 00:00",
  );
});

test("lists every due slot in the recovery window so earlier gaps can be filled", () => {
  const slots = getDueMonitoringSlots(
    new Date("2026-07-17T05:01:00.000Z"),
    4 * 60 * 60 * 1000,
  );
  assert.deepEqual(slots.map((slot) => slot.slotKey), [
    "2026-07-17-1000",
    "2026-07-17-1100",
    "2026-07-17-1200",
    "2026-07-17-1300",
  ]);
  assert.equal(
    monitoringSlotFromKey("2026-07-17-1100")?.scheduledAt,
    "2026-07-17T03:00:00.000Z",
  );
});

test("GitHub Actions has an hourly backup schedule and runs one round at a time", async () => {
  const workflow = await readFile(new URL("../.github/workflows/crawl-and-deploy.yml", import.meta.url), "utf8");
  assert.match(workflow, /37 \* \* \* \*/);
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /npm run crawl/);
  assert.match(workflow, /deploy-pages/);
});
