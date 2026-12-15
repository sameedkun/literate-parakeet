import type { GameSummary } from "./shared";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const quantile = (xs: number[], q: number) => {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
};
const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

/** Gini coefficient of a distribution (0 = equal, 1 = one player has everything). */
function gini(xs: number[]): number {
  const total = xs.reduce((a, b) => a + b, 0);
  if (total === 0 || xs.length < 2) return 0;
  let diff = 0;
  for (const a of xs) for (const b of xs) diff += Math.abs(a - b);
  return diff / (2 * xs.length * total);
}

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
  money: { winnerShareMedian: string; giniMedian: number; finalNetWorthMedian: number };
}

export function buildReport(games: GameSummary[]): VariantReport[] {
  const byVariant = new Map<string, GameSummary[]>();
  for (const g of games) {
    const key = `${g.map}/${g.preset}`;
    byVariant.set(key, [...(byVariant.get(key) ?? []), g]);
  }
  return [...byVariant.entries()].map(([variant, list]) => {
    const endings: Record<string, number> = {};
    for (const g of list)
      endings[g.ended ?? "unfinished"] = (endings[g.ended ?? "unfinished"] ?? 0) + 1;
    const winRateBySeat: Record<string, string[]> = {};
    let advantage = 0;
    let advantageGroups = 0;
    for (let n = 2; n <= 8; n++) {
      const ofN = list.filter((g) => g.players === n && g.ended);
      if (ofN.length === 0) continue;
      const wins = Array.from({ length: n }, () => 0);
      for (const g of ofN)
        for (const seat of g.winnerSeats) wins[seat] = (wins[seat] ?? 0) + 1 / g.winnerSeats.length;
      winRateBySeat[`${n}p`] = wins.map((w) => pct(w / ofN.length));
      advantage += ((wins[0] ?? 0) / ofN.length) * n;
      advantageGroups += 1;
    }
    const finished = list.filter((g) => g.ended);
    const rounds = list.map((g) => g.rounds);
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
      money: {
        winnerShareMedian: pct(
          quantile(
            finished.map((g) => {
              const total = g.netWorths.reduce((a, b) => a + b, 0);
              const won = g.winnerSeats.reduce((a, s) => a + (g.netWorths[s] ?? 0), 0);
              return total === 0 ? 0 : won / total;
            }),
            0.5,
          ),
        ),
        giniMedian: Number(
          quantile(
            finished.map((g) => gini(g.netWorths)),
            0.5,
          ).toFixed(2),
        ),
        finalNetWorthMedian: quantile(
          finished.flatMap((g) => g.netWorths),
          0.5,
        ),
      },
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
    console.log(`  first-seat advantage: ${r.firstSeatAdvantage.toFixed(2)} (1.00 = fair)`);
    for (const [n, rates] of Object.entries(r.winRateBySeat))
      console.log(`  win rate by seat, ${n}: ${rates.join(" ")}`);
    console.log(
      `  money at the end: winner's share of net worth (median) ${r.money.winnerShareMedian}, Gini (median) ${r.money.giniMedian}, net worth median ${r.money.finalNetWorthMedian}`,
    );
  }
}
