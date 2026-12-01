/**
 * 免費版 AI 事件報告：用本機（GitHub Actions 機器上）的開源模型，為還沒有報告的事件撰寫報告。
 * 由 .github/workflows/ai-reports.yml 執行，需要先啟動 llama-server。
 *
 *   npm run ai -- --check          只列出待寫數量（不需要模型）
 *   npm run ai -- --minutes 40     在 40 分鐘內盡量多寫
 *   npm run ai -- --max 2          只寫 2 篇（測試用）
 */
import { appendFileSync } from "node:fs";
import { LOCAL_MODEL, localModelReady, writeLocalIncidentReport } from "../lib/ai-local";
import { eventsNeedingAi, saveAiReport } from "../lib/store";

function option(name: string, fallback: number) {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? Number(process.argv[index + 1]) : NaN;
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function setOutput(name: string, value: string | number) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function main() {
  const queue = eventsNeedingAi();
  console.log(`${queue.length} events are waiting for an AI report.`);
  setOutput("pending", queue.length);
  if (process.argv.includes("--check")) return;
  if (queue.length === 0) { setOutput("written", 0); return; }

  if (!(await localModelReady())) throw new Error("llama-server is not running");
  const deadline = Date.now() + option("minutes", 40) * 60_000;
  const max = option("max", Infinity);
  let written = 0, skipped = 0;
  const started = Date.now();

  for (const group of queue) {
    if (written + skipped >= max || Date.now() > deadline) break;
    const begin = Date.now();
    try {
      const ai = await writeLocalIncidentReport(group);
      if (ai) {
        saveAiReport(ai, group[0].id);
        written += 1;
        console.log(`  ✓ ${Math.round((Date.now() - begin) / 1000)}s ${ai.title}`);
      } else {
        skipped += 1;
        console.warn(`  ✗ ${group[0].id}: the model's answer was incomplete or invalid`);
      }
    } catch (error) {
      skipped += 1;
      console.warn(`  ✗ ${group[0].id}: ${error instanceof Error ? error.message : error}`);
    }
  }

  const minutes = (Date.now() - started) / 60_000;
  console.log(`${LOCAL_MODEL}: ${written} written, ${skipped} skipped in ${minutes.toFixed(1)} min; ${queue.length - written} still waiting.`);
  setOutput("written", written);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
