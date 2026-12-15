import type { GameSetup } from "../../src/core/game-module";
import { configFromPreset } from "../../src/games/estates/config/presets";
import type { GameConfig } from "../../src/games/estates/types/state";

export interface SimOptions {
  games: number;
  seedPrefix: string;
  maps: string[];
  presets: string[];
  checkLegal: boolean;
  maxRounds: number;
}

/** Game i: player count cycles 2–8; then map × preset variants cycle. */
export function setupFor(i: number, opts: SimOptions): GameSetup<GameConfig> {
  const players = 2 + (i % 7);
  const variants = opts.presets.flatMap((preset) => opts.maps.map((map) => ({ preset, map })));
  const variant = variants[Math.floor(i / 7) % variants.length];
  if (!variant) throw new Error("no variants");
  const seats = Array.from({ length: players }, (_, k) => ({
    id: `p${k + 1}`,
    name: `Bot ${k + 1}`,
    isBot: true,
  }));
  return {
    config: configFromPreset(variant.preset, { mapId: variant.map }),
    seed: `${opts.seedPrefix}-${i}`,
    seats,
  };
}

export interface GameSummary {
  index: number;
  seed: string;
  map: string;
  preset: string;
  players: number;
  rounds: number;
  actions: number;
  ended: string | null;
  /** Seat positions (index in turn order) of the winners. */
  winnerSeats: number[];
  /** Net worth of every player at the end, in turn order. */
  netWorths: number[];
  /** Stopped unfinished at the round cap (a statistic, not a failure). */
  capped: boolean;
  firstBankruptcyRound: number | null;
  netWorthsAtRound20: number[] | null;
  /** Landings per tile index. */
  landings: number[];
  failure: string | null;
}
