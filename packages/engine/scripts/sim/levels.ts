/**
 * Head-to-head simulation of the bot difficulty levels (proposal 0002 §9): Hard must beat
 * Normal, and Normal must beat Easy.
 *
 *   pnpm --filter @game/engine sim:levels --games 200
 *
 * For each pairing it plays N two-player games (the levels swap seats every game) and N
 * three-player games with one bot per level, across the built-in maps and the Classic and Quick
 * presets. A tie at a turn limit counts as a share of a win. Prints win rates with 95% intervals
 * and exits with code 1 if the order doesn't hold.
 */
import type { BotLevel, GameSetup, Seat } from "../../src/core/game-module";
import { configFromPreset } from "../../src/games/estates/config/presets";
import { runBotGame } from "../../src/games/estates/sim/run-game";
import type { GameConfig } from "../../src/games/estates/types/state";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

const games = Number(arg("games") ?? 200);
const seedPrefix = arg("seed-prefix") ?? "levels";
const variants = ["classic", "quick"].flatMap((preset) =>
  ["classic", "pakistan"].map((map) => ({ preset, map })),
);

function setupFor(levels: BotLevel[], i: number, tag: string): GameSetup<GameConfig> {
  const variant = variants[i % variants.length] ?? { preset: "classic", map: "classic" };
  // Rotate who sits first so seat order doesn't favour a level.
  const order = levels.map((_, k) => levels[(k + i) % levels.length] as BotLevel);
  const seats: Seat[] = order.map((botLevel, k) => ({
    id: `${botLevel}-${k}`,
    name: botLevel,
    isBot: true,
    botLevel,
  }));
  return {
    config: configFromPreset(variant.preset, { mapId: variant.map }),
    seed: `${seedPrefix}-${tag}-${i}`,
    seats,
  };
}

interface Tally {
  wins: Record<string, number>;
  games: number;
  capped: number;
}

function play(levels: BotLevel[], tag: string): Tally {
  const tally: Tally = { wins: Object.fromEntries(levels.map((l) => [l, 0])), games: 0, capped: 0 };
  for (let i = 0; i < games; i++) {
    const setup = setupFor(levels, i, tag);
    const run = runBotGame(setup, { maxRounds: 300 });
    if (run.failure) {
      console.error(`FAIL ${setup.seed}: ${run.failure.message}`);
      process.exitCode = 1;
      continue;
    }
    tally.games++;
    if (run.capped) {
      tally.capped++;
      continue;
    }
    const winners = run.final.result?.winners ?? [];
    for (const id of winners) {
      const level = setup.seats.find((s) => s.id === id)?.botLevel;
      if (level) tally.wins[level] = (tally.wins[level] ?? 0) + 1 / winners.length;
    }
  }
  return tally;
}

/** Win rate and a 95% Wilson interval. */
function rate(wins: number, n: number): { p: number; lo: number; hi: number } {
  if (n === 0) return { p: 0, lo: 0, hi: 0 };
  const z = 1.96;
  const p = wins / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { p, lo: c - h, hi: c + h };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const started = performance.now();
const pairings: { name: string; levels: BotLevel[] }[] = [
  { name: "Easy vs Normal", levels: ["easy", "normal"] },
  { name: "Normal vs Hard", levels: ["normal", "hard"] },
  { name: "Easy vs Hard", levels: ["easy", "hard"] },
  { name: "Easy vs Normal vs Hard", levels: ["easy", "normal", "hard"] },
];

console.log(`Bot levels head to head: ${games} games per pairing, round cap 300\n`);
console.log("| Pairing | Games | Capped | Win rates (95% interval) |");
console.log("| --- | ---: | ---: | --- |");
const results = new Map<string, Tally>();
for (const { name, levels } of pairings) {
  const t = play(levels, levels.join("-"));
  results.set(name, t);
  const decided = t.games - t.capped;
  const cells = levels
    .map((l) => {
      const r = rate(t.wins[l] ?? 0, decided);
      return `${l} ${pct(r.p)} (${pct(r.lo)}–${pct(r.hi)})`;
    })
    .join(" · ");
  console.log(`| ${name} | ${t.games} | ${t.capped} | ${cells} |`);
}

const share = (name: string, level: BotLevel) => {
  const t = results.get(name);
  return t ? (t.wins[level] ?? 0) / Math.max(1, t.games - t.capped) : 0;
};
const ordered =
  share("Easy vs Normal", "normal") > 0.5 &&
  share("Normal vs Hard", "hard") > 0.5 &&
  share("Easy vs Hard", "hard") > 0.5 &&
  share("Easy vs Normal vs Hard", "hard") > share("Easy vs Normal vs Hard", "normal") &&
  share("Easy vs Normal vs Hard", "normal") > share("Easy vs Normal vs Hard", "easy");
console.log(`\nHard > Normal > Easy: ${ordered ? "holds" : "DOES NOT HOLD"}`);
console.log(`Took ${((performance.now() - started) / 1000).toFixed(1)} s`);
if (!ordered) process.exitCode = 1;
