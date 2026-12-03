const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 每小時監測一次（台北時間 00:00–23:00）。每日總覽在 17:00 那一輪產生。 */
export const MONITORING_HOURS: readonly number[] = Array.from({ length: 24 }, (_, hour) => hour);
export const MONITORING_GRACE_MS = 20 * 60 * 1000;
// A normal round finishes in under a minute. If a worker is terminated before
// cleanup, the +5 minute retry may reclaim the abandoned lock.
export const CRAWL_LOCK_STALE_MS = 4 * 60 * 1000;
export const MONITORING_CATCHUP_MS = 72 * 60 * 60 * 1000;

export type MonitoringSlot = {
  slotKey: string;
  scheduledAt: string;
  label: string;
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function monitoringSlotForLocalDate(localDateMs: number, hour: number): MonitoringSlot {
  const localDate = new Date(localDateMs);
  const year = localDate.getUTCFullYear();
  const month = localDate.getUTCMonth() + 1;
  const day = localDate.getUTCDate();
  const scheduledMs = Date.UTC(year, month - 1, day, hour - 8, 0, 0, 0);

  return {
    slotKey: `${year}-${pad(month)}-${pad(day)}-${pad(hour)}00`,
    scheduledAt: new Date(scheduledMs).toISOString(),
    label: `${year}/${pad(month)}/${pad(day)} ${pad(hour)}:00`,
  };
}

export function getLatestMonitoringSlot(now = new Date()): MonitoringSlot {
  const taipeiNow = new Date(now.getTime() + TAIPEI_OFFSET_MS);
  let localDateMs = Date.UTC(
    taipeiNow.getUTCFullYear(),
    taipeiNow.getUTCMonth(),
    taipeiNow.getUTCDate(),
  );
  let hour = [...MONITORING_HOURS].reverse().find((candidate) => candidate <= taipeiNow.getUTCHours());

  if (hour === undefined) {
    localDateMs -= 24 * 60 * 60 * 1000;
    hour = MONITORING_HOURS[MONITORING_HOURS.length - 1];
  }

  return monitoringSlotForLocalDate(localDateMs, hour);
}

export function getDueMonitoringSlots(
  now = new Date(),
  lookbackMs = MONITORING_CATCHUP_MS,
): MonitoringSlot[] {
  const taipeiNow = new Date(now.getTime() + TAIPEI_OFFSET_MS);
  const localTodayMs = Date.UTC(
    taipeiNow.getUTCFullYear(),
    taipeiNow.getUTCMonth(),
    taipeiNow.getUTCDate(),
  );
  const cutoffMs = now.getTime() - lookbackMs;
  const dayCount = Math.ceil(lookbackMs / 86_400_000) + 1;
  const slots: MonitoringSlot[] = [];

  for (let dayOffset = -dayCount; dayOffset <= 0; dayOffset += 1) {
    const localDateMs = localTodayMs + dayOffset * 86_400_000;
    for (const hour of MONITORING_HOURS) {
      const slot = monitoringSlotForLocalDate(localDateMs, hour);
      const scheduledMs = new Date(slot.scheduledAt).getTime();
      if (scheduledMs >= cutoffMs && scheduledMs <= now.getTime()) slots.push(slot);
    }
  }

  return slots.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
}

export function monitoringSlotFromKey(slotKey: string): MonitoringSlot | null {
  const match = slotKey.match(/^(\d{4})-(\d{2})-(\d{2})-(\d{2})00$/);
  if (!match) return null;
  const [, year, month, day, hour] = match;
  const localDateMs = Date.UTC(Number(year), Number(month) - 1, Number(day));
  return monitoringSlotForLocalDate(localDateMs, Number(hour));
}
