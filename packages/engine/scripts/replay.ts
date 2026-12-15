/**
 * Replays a simulation failure file ({ setup, log, failure }) and reports where it breaks.
 *   pnpm replay sim-failures/ci-123.json
 */
import { readFileSync } from "node:fs";
import { replay } from "../src/games/estates/sim/run-game";

const file = process.argv[2];
if (!file) {
  console.error("Usage: pnpm replay <failure.json>");
  process.exit(2);
}
const data = JSON.parse(readFileSync(file, "utf8"));
console.log(
  `Replaying ${data.setup.seed}: ${data.log.length} actions; recorded failure: ${data.failure?.message}`,
);
const r = replay(data.setup, data.log);
if (r.failure) {
  console.log(`Replay fails at action ${r.failure.atAction}: ${r.failure.message}`);
  console.log(
    "Last actions:",
    JSON.stringify(
      data.log.slice(Math.max(0, r.failure.atAction - 5), r.failure.atAction + 1),
      null,
      1,
    ),
  );
} else {
  console.log(
    `Replay completed without invariant violations (phase ${r.final.turn.phase.kind}, round ${r.final.round}). ` +
      "The recorded failure happened after the last logged action (e.g. the bot or the cap).",
  );
}
