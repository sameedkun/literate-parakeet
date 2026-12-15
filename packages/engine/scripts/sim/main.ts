/**
 * Seeded bot-vs-bot simulation with invariant checks after every action.
 *
 *   pnpm sim --games 50                 (local sample)
 *   pnpm sim --games 1000 --seed-prefix ci --report sim-report.json
 *
 * Options: --games N, --seed-prefix S, --maps classic,pakistan, --presets classic,quick,
 * --no-check-legal, --workers N, --out DIR (failures), --report FILE (JSON), --max-rounds N.
 * Exits with code 1 if any game fails; each failure is written as DIR/<seed>.json
 * ({ setup, log, failure }) and can be replayed with `pnpm replay <file>`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { buildReport, printReport, ROUND_CAP_ALARM } from "./report";
import type { GameSummary, SimOptions } from "./shared";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

const opts: SimOptions = {
  games: Number(arg("games") ?? 50),
  seedPrefix: arg("seed-prefix") ?? "local",
  maps: (arg("maps") ?? "classic,pakistan").split(","),
  presets: (arg("presets") ?? "classic,quick").split(","),
  checkLegal: !process.argv.includes("--no-check-legal"),
  maxRounds: Number(arg("max-rounds") ?? 1000),
};
const outDir = arg("out") ?? "sim-failures";
const reportFile = arg("report");
const workers = Math.max(1, Math.min(Number(arg("workers") ?? availableParallelism()), opts.games));

const started = performance.now();
const summaries: GameSummary[] = [];
let failures = 0;

const chunks: number[][] = Array.from({ length: workers }, () => []);
for (let i = 0; i < opts.games; i++) chunks[i % workers]?.push(i);

console.log(
  `Simulating ${opts.games} games (2–8 players; maps ${opts.maps.join(", ")}; presets ${opts.presets.join(", ")}) on ${workers} worker(s)${opts.checkLegal ? ", checking legal actions" : ""}…`,
);

await Promise.all(
  chunks.map(
    (indices) =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL("./worker.ts", import.meta.url), {
          workerData: { indices, opts },
          execArgv: ["--import", "tsx"],
        });
        worker.on("message", (msg: { summary: GameSummary; failure: unknown }) => {
          summaries.push(msg.summary);
          if (msg.failure) {
            failures++;
            mkdirSync(outDir, { recursive: true });
            const file = join(outDir, `${msg.summary.seed}.json`);
            writeFileSync(file, JSON.stringify(msg.failure));
            console.error(`FAIL ${msg.summary.seed}: ${msg.summary.failure} -> ${file}`);
          }
          if (summaries.length % 100 === 0) console.log(`  ${summaries.length}/${opts.games}`);
        });
        worker.on("error", reject);
        worker.on("exit", (code) =>
          code === 0 ? resolve() : reject(new Error(`worker exited ${code}`)),
        );
      }),
  ),
);

summaries.sort((a, b) => a.index - b.index);
const report = buildReport(summaries);
printReport(report);
const seconds = (performance.now() - started) / 1000;
const capped = summaries.filter((g) => g.capped).length;
const cappedShare = capped / Math.max(1, summaries.length);
const capAlarm = cappedShare > ROUND_CAP_ALARM;
console.log(
  `\n${opts.games} games in ${seconds.toFixed(1)}s; ${failures} failure(s); ${capped} stopped at the round cap (${(cappedShare * 100).toFixed(2)}%).`,
);
if (capAlarm) {
  console.error(
    `ALARM: more than ${ROUND_CAP_ALARM * 100}% of games hit the ${opts.maxRounds}-round cap: the bots may be stalling.`,
  );
}
if (reportFile) {
  writeFileSync(reportFile, JSON.stringify({ options: opts, seconds, capped, report }, null, 2));
}
process.exitCode = failures > 0 || capAlarm ? 1 : 0;
