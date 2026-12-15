import { parentPort, workerData } from "node:worker_threads";
import { netWorth } from "../../src/games/estates/board";
import { runBotGame } from "../../src/games/estates/sim/run-game";
import { setupFor, type GameSummary, type SimOptions } from "./shared";

const { indices, opts } = workerData as { indices: number[]; opts: SimOptions };

for (const index of indices) {
  const setup = setupFor(index, opts);
  const r = runBotGame(setup, { checkLegalActions: opts.checkLegal, maxRounds: opts.maxRounds });
  const s = r.final;
  const summary: GameSummary = {
    index,
    seed: setup.seed,
    map: setup.config.map.id,
    preset: setup.config.presetId ?? "custom",
    players: setup.seats.length,
    rounds: s.round,
    actions: r.log.length,
    ended: s.result?.reason ?? null,
    winnerSeats: (s.result?.winners ?? []).map((id) => s.players.findIndex((p) => p.id === id)),
    netWorths: s.players.map((p) => netWorth(s, p.id)),
    capped: r.capped,
    firstBankruptcyRound: r.stats.firstBankruptcyRound,
    netWorthsAtRound20: r.stats.netWorthsAtRound20,
    landings: r.stats.landings,
    failure: r.failure?.message ?? null,
  };
  parentPort?.postMessage({
    summary,
    failure: r.failure ? { setup: r.setup, log: r.log, failure: r.failure } : null,
  });
}
