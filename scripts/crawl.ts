/**
 * 每輪監測：抓取所有來源、存入 data/，並更新每日總覽與監測紀錄。
 * 由 GitHub Actions 定時執行（.github/workflows/crawl-and-deploy.yml），也可在本機執行：
 *
 *   npm run crawl            只在有到期、尚未完成的排程時段時才抓取
 *   npm run crawl -- --force 不管排程，立刻抓一輪
 *
 * 結束代碼：0 = 成功或無需執行；1 = 所有來源都失敗。
 */
import { appendFileSync } from "node:fs";
import { buildMonitorNewsDigest, buildMonitorSummaryText, type NewsItem } from "../app/data";
import { getDueMonitoringSlots, getLatestMonitoringSlot } from "../app/crawlers/monitoring-schedule";
import { crawlStructuredFeed, structuredFeedConfigs } from "../app/crawlers/structured-feeds";
import { crawlTfda } from "../app/crawlers/tfda";
import { AI_MODEL, aiEnabled, writeIncidentReport } from "../lib/ai-editor";
import {
  backfillDailySummaries,
  completedSlotKeys,
  eventsNeedingAi,
  saveAiReport,
  recordMonitorRun,
  saveNewsItems,
  upsertDailySummaryForDate,
  type MonitorRun,
} from "../lib/store";

/** Writes AI incident reports for the events that still need one, within this round's budget. */
async function writeAiReports(): Promise<number> {
  const budget = Number(process.env.AI_MAX_EVENTS_PER_RUN || 25);
  const queue = eventsNeedingAi().slice(0, budget);
  if (queue.length === 0) return 0;
  console.log(`AI (${AI_MODEL}): writing ${queue.length} incident reports…`);
  let written = 0;
  const workers = Array.from({ length: 3 }, async () => {
    while (queue.length > 0) {
      const group = queue.shift()!;
      try {
        const ai = await writeIncidentReport(group);
        if (ai) { saveAiReport(ai, group[0].id); written += 1; }
      } catch (error) {
        console.warn(`  AI failed for ${group[0].id}: ${error instanceof Error ? error.message : error}`);
      }
    }
  });
  await Promise.all(workers);
  console.log(`AI: ${written} reports written.`);
  return written;
}

function setOutput(name: string, value: string) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function main() {
  const force = process.argv.includes("--force");
  const trigger = process.env.CRAWL_TRIGGER ?? (force ? "manual" : "schedule");
  const now = new Date();
  const done = completedSlotKeys();
  const dueSlots = force
    ? [getLatestMonitoringSlot(now)]
    : getDueMonitoringSlots(now).filter((slot) => !done.has(slot.slotKey));

  if (dueSlots.length === 0) {
    console.log("All monitoring slots in the recovery window are already complete.");
    // Use the quiet hourly runs to work through events that still lack an AI report.
    const written = aiEnabled() ? await writeAiReports() : 0;
    setOutput("crawled", written > 0 ? "true" : "false");
    return;
  }
  console.log(`Crawling for slots: ${dueSlots.map((slot) => slot.slotKey).join(", ")}`);

  const startedAt = new Date().toISOString();
  const jobs = [
    { key: "tfda-news-rss", run: crawlTfda },
    ...structuredFeedConfigs.map((config) => ({ key: config.key, run: () => crawlStructuredFeed(config) })),
  ];
  const fetched = await Promise.allSettled(jobs.map(async (job) => ({ key: job.key, items: await job.run() })));

  const sources: MonitorRun["sources"] = [];
  const candidates: NewsItem[] = [];
  fetched.forEach((result, index) => {
    const source = jobs[index].key;
    if (result.status === "fulfilled") {
      try {
        const savedCount = saveNewsItems(result.value.items);
        candidates.push(...result.value.items);
        sources.push({ source, ok: true, foundCount: result.value.items.length, savedCount });
      } catch (error) {
        sources.push({ source, ok: false, foundCount: result.value.items.length, savedCount: 0, message: error instanceof Error ? error.message : "Save failed" });
      }
    } else {
      sources.push({ source, ok: false, foundCount: 0, savedCount: 0, message: result.reason instanceof Error ? result.reason.message : "Source fetch failed" });
    }
  });

  const successfulSources = sources.filter((source) => source.ok).length;
  const failedSources = sources.length - successfulSources;
  const foundCount = sources.reduce((total, source) => total + source.foundCount, 0);
  const savedCount = sources.reduce((total, source) => total + source.savedCount, 0);
  const status: MonitorRun["status"] = failedSources === 0 ? "success" : successfulSources > 0 ? "partial" : "failed";
  const latestSlot = dueSlots[dueSlots.length - 1];
  const finishedAt = new Date();

  recordMonitorRun({
    id: `${latestSlot.slotKey}-${startedAt}`,
    slotKeys: dueSlots.map((slot) => slot.slotKey),
    scheduledAt: latestSlot.scheduledAt,
    startedAt,
    finishedAt: finishedAt.toISOString(),
    recovered: dueSlots.length > 1 || finishedAt.getTime() - Date.parse(latestSlot.scheduledAt) > 30 * 60_000,
    trigger,
    sourceCount: sources.length,
    successfulSources,
    failedSources,
    foundCount,
    savedCount,
    status,
    summary: buildMonitorSummaryText({ sourceCount: sources.length, successfulSources, failedSources, foundCount, savedCount }),
    newsSummary: buildMonitorNewsDigest(candidates, foundCount),
    sources,
  });

  if (aiEnabled()) await writeAiReports();

  if (successfulSources > 0) {
    for (const slot of dueSlots.filter((candidate) => candidate.slotKey.endsWith("-1700"))) {
      upsertDailySummaryForDate(slot.slotKey.slice(0, 10), finishedAt);
    }
    backfillDailySummaries(10, finishedAt);
  }

  for (const source of sources.filter((entry) => !entry.ok)) console.warn(`  ✗ ${source.source}: ${source.message}`);
  console.log(`Done: ${successfulSources}/${sources.length} sources ok, ${foundCount} found, ${savedCount} saved (${status}).`);
  setOutput("crawled", "true");
  if (status === "failed") process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
