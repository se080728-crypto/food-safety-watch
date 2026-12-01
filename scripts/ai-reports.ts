/**
 * 免費版 AI 事件報告：用本機（GitHub Actions 機器上）的開源模型，為還沒有報告的事件撰寫報告。
 * 由 .github/workflows/ai-reports.yml 執行，需要先啟動 llama-server。
 * 每次執行後把結果寫進 data/ai-status.json（公開，不需要登入 GitHub 也能查看）。
 *
 *   npm run ai -- --check          只列出待寫數量（不需要模型）
 *   npm run ai -- --minutes 40     在 40 分鐘內盡量多寫
 *   npm run ai -- --max 2          只寫 2 篇（測試用）
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LOCAL_MODEL, localModelReady, writeLocalIncidentReport, type GenerationStats } from "../lib/ai-local";
import { eventsNeedingAi, saveAiReport } from "../lib/store";

type ItemResult = GenerationStats & { id: string; seconds: number; ok: boolean; title?: string; error?: string };

function option(name: string, fallback: number) {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? Number(process.argv[index + 1]) : NaN;
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function setOutput(name: string, value: string | number) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function writeStatus(status: Record<string, unknown>) {
  const dir = process.env.FOOD_SAFETY_DATA_DIR ?? join(process.cwd(), "data");
  writeFileSync(join(dir, "ai-status.json"), `${JSON.stringify({ runAt: new Date().toISOString(), model: LOCAL_MODEL, ...status }, null, 1)}\n`);
}

async function main() {
  const queue = eventsNeedingAi();
  console.log(`${queue.length} events are waiting for an AI report.`);
  setOutput("pending", queue.length);
  if (process.argv.includes("--check")) return;
  if (queue.length === 0) { setOutput("written", 0); return; }

  if (!(await localModelReady())) {
    writeStatus({ pendingBefore: queue.length, written: 0, error: "llama-server is not running" });
    throw new Error("llama-server is not running");
  }
  const deadline = Date.now() + option("minutes", 40) * 60_000;
  const max = option("max", Infinity);
  const results: ItemResult[] = [];
  const started = Date.now();

  for (const group of queue) {
    if (results.length >= max || Date.now() > deadline) break;
    const begin = Date.now();
    const stats: GenerationStats = {};
    try {
      const ai = await writeLocalIncidentReport(group, stats);
      if (!ai) throw new Error("no answer");
      saveAiReport(ai, group[0].id);
      results.push({ id: group[0].id, seconds: Math.round((Date.now() - begin) / 1000), ok: true, title: ai.title, ...stats });
      console.log(`  ✓ ${Math.round((Date.now() - begin) / 1000)}s ${stats.outputPerSecond ?? "?"} tok/s ${ai.title}`);
    } catch (error) {
      const message = error instanceof Error ? (error.name === "AbortError" ? "timed out" : error.message) : String(error);
      results.push({ id: group[0].id, seconds: Math.round((Date.now() - begin) / 1000), ok: false, error: message, ...stats });
      console.warn(`  ✗ ${Math.round((Date.now() - begin) / 1000)}s ${group[0].id}: ${message}`);
    }
  }

  const written = results.filter((result) => result.ok).length;
  const minutes = (Date.now() - started) / 60_000;
  console.log(`${LOCAL_MODEL}: ${written} written, ${results.length - written} failed in ${minutes.toFixed(1)} min; ${queue.length - written} still waiting.`);
  writeStatus({
    pendingBefore: queue.length,
    pendingAfter: queue.length - written,
    written,
    failed: results.length - written,
    minutes: Math.round(minutes * 10) / 10,
    averageSeconds: written ? Math.round(results.filter((result) => result.ok).reduce((total, result) => total + result.seconds, 0) / written) : null,
    items: results,
  });
  setOutput("written", written);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
