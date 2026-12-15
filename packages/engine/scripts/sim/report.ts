import { BUILT_IN_MAPS } from "../../src/games/estates/maps";
import type { GameSummary } from "./shared";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const quantile = (xs: number[], q: number) => {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
};
const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
const round1 = (x: number) => Math.round(x * 10) / 10;

/** Gini coefficient of a distribution (0 = equal, 1 = one player has everything). */
export function gini(xs: number[]): number {
  const total = xs.reduce((a, b) => a + b, 0);
  if (total === 0 || xs.length < 2) return 0;
  let diff = 0;
  for (const a of xs) for (const b of xs) diff += Math.abs(a - b);
  return diff / (2 * xs.length * total);
}

/** Share of games stopped at the round cap above which the simulation fails. */
export const ROUND_CAP_ALARM = 0.005;

export interface VariantReport {
  variant: string;
  games: number;
  failures: number;
  endings: Record<string, number>;
  rounds: { mean: number; median: number; p90: number; max: number };
  actions: { mean: number; max: number };
  /** For each player count: share of wins by seat position (1 = first to play). */
  winRateBySeat: Record<string, string[]>;
  /** First seat's win rate relative to a fair share (1.00 = fair). */
  firstSeatAdvantage: number;
  /** Round of the first bankruptcy (games with at least one). */
  firstBankruptcyRound: { mean: number; median: number; games: number };
  /** Net-worth spread when round 20 ends: median Gini and median (richest − poorest). */
  netWorthSpreadAtRound20: { giniMedian: number; gapMedian: number; games: number };
  /** Games stopped unfinished at the round cap. */
  roundCap: { games: number; share: string };
  /**
   * Share of all landings per colour group (and stations, utilities), in board order, plus the
   * share per lot, since group sizes differ.
   */
  landingsByGroup: { group: string; lots: number; share: string; perLot: string }[];
}

function landingsByGroup(mapId: string, list: GameSummary[]): VariantReport["landingsByGroup"] {
  const map = BUILT_IN_MAPS[mapId];
  if (!map) return [];
  const perTile = map.tiles.map((_, i) => list.reduce((n, g) => n + (g.landings[i] ?? 0), 0));
  const total = perTile.reduce((a, b) => a + b, 0) || 1;
  const buckets = [
    ...map.groups.map((g) => ({
      group: g.name,
      test: (t: (typeof map.tiles)[number]) => t.kind === "property" && t.group === g.id,
    })),
    { group: "Stations", test: (t: (typeof map.tiles)[number]) => t.kind === "transit" },
    { group: "Utilities", test: (t: (typeof map.tiles)[number]) => t.kind === "utility" },
  ];
  return buckets.map(({ group, test }) => {
    const idx = map.tiles.flatMap((t, i) => (test(t) ? [i] : []));
    const share = idx.reduce((n, i) => n + (perTile[i] ?? 0), 0) / total;
    return {
      group,
      lots: idx.length,
      share: pct(share),
      perLot: pct(share / Math.max(1, idx.length)),
    };
  });
}

export function buildReport(games: GameSummary[]): VariantReport[] {
  const byVariant = new Map<string, GameSummary[]>();
  for (const g of games) {
    const key = `${g.map}/${g.preset}`;
    byVariant.set(key, [...(byVariant.get(key) ?? []), g]);
  }
  return [...byVariant.entries()].map(([variant, list]) => {
    const endings: Record<string, number> = {};
    for (const g of list) {
      const key = g.ended ?? (g.capped ? "roundCap" : "unfinished");
      endings[key] = (endings[key] ?? 0) + 1;
    }
    const winRateBySeat: Record<string, string[]> = {};
    let advantage = 0;
    let advantageGroups = 0;
    for (let n = 2; n <= 8; n++) {
      const ofN = list.filter((g) => g.players === n && g.ended);
      if (ofN.length === 0) continue;
      const wins = Array.from({ length: n }, () => 0);
      for (const g of ofN) {
        for (const seat of g.winnerSeats) wins[seat] = (wins[seat] ?? 0) + 1 / g.winnerSeats.length;
      }
      winRateBySeat[`${n}p`] = wins.map((w) => pct(w / ofN.length));
      advantage += ((wins[0] ?? 0) / ofN.length) * n;
      advantageGroups += 1;
    }
    const rounds = list.map((g) => g.rounds);
    const firstBankruptcies = list.flatMap((g) =>
      g.firstBankruptcyRound === null ? [] : [g.firstBankruptcyRound],
    );
    const at20 = list.flatMap((g) => (g.netWorthsAtRound20 ? [g.netWorthsAtRound20] : []));
    const capped = list.filter((g) => g.capped).length;
    return {
      variant,
      games: list.length,
      failures: list.filter((g) => g.failure).length,
      endings,
      rounds: {
        mean: Math.round(mean(rounds)),
        median: quantile(rounds, 0.5),
        p90: quantile(rounds, 0.9),
        max: Math.max(...rounds),
      },
      actions: {
        mean: Math.round(mean(list.map((g) => g.actions))),
        max: Math.max(...list.map((g) => g.actions)),
      },
      winRateBySeat,
      firstSeatAdvantage: Number((advantageGroups ? advantage / advantageGroups : 0).toFixed(2)),
      firstBankruptcyRound: {
        mean: round1(mean(firstBankruptcies)),
        median: quantile(firstBankruptcies, 0.5),
        games: firstBankruptcies.length,
      },
      netWorthSpreadAtRound20: {
        giniMedian: Number(quantile(at20.map(gini), 0.5).toFixed(2)),
        gapMedian: quantile(
          at20.map((w) => Math.max(...w) - Math.min(...w)),
          0.5,
        ),
        games: at20.length,
      },
      roundCap: { games: capped, share: pct(capped / Math.max(1, list.length)) },
      landingsByGroup: landingsByGroup(list[0]?.map ?? "", list),
    };
  });
}

export function printReport(report: VariantReport[]): void {
  for (const r of report) {
    console.log(`\n== ${r.variant} ==  ${r.games} games, ${r.failures} failures`);
    console.log(
      `  endings: ${Object.entries(r.endings)
        .map(([k, v]) => `${k} ${v}`)
        .join(", ")}`,
    );
    console.log(
      `  rounds: mean ${r.rounds.mean}, median ${r.rounds.median}, p90 ${r.rounds.p90}, max ${r.rounds.max}; actions: mean ${r.actions.mean}, max ${r.actions.max}`,
    );
    console.log(`  games stopped at the round cap: ${r.roundCap.games} (${r.roundCap.share})`);
    console.log(
      `  first bankruptcy: round ${r.firstBankruptcyRound.mean} on average (median ${r.firstBankruptcyRound.median}, ${r.firstBankruptcyRound.games} games)`,
    );
    console.log(
      `  net-worth spread after round 20: Gini ${r.netWorthSpreadAtRound20.giniMedian}, richest − poorest ${r.netWorthSpreadAtRound20.gapMedian} (medians, ${r.netWorthSpreadAtRound20.games} games)`,
    );
    console.log(`  first-seat advantage: ${r.firstSeatAdvantage.toFixed(2)} (1.00 = fair)`);
    console.log(
      `  landings by group (share, per lot): ${r.landingsByGroup.map((l) => `${l.group} ${l.share} (${l.perLot})`).join(", ")}`,
    );
    for (const [n, rates] of Object.entries(r.winRateBySeat)) {
      console.log(`  win rate by seat, ${n}: ${rates.join(" ")}`);
    }
  }
}
