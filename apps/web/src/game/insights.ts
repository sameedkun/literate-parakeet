import { estates, type ActionEnvelope, type GameSetup } from "@game/engine";

/** One line of the net-worth chart: a player's net worth at the end of each round. */
export interface WorthSeries {
  id: string;
  name: string;
  /** One value per entry of `Insights.rounds`. */
  points: number[];
}

export interface Award {
  id: string;
  title: string;
  /** Player ids tied for the award. */
  winners: string[];
  value: number;
  unit: "lots" | "money" | "turns" | "doubles" | "trades";
}

export interface Insights {
  /** Round numbers on the chart's x axis: 1 (the start), then the end of each round. */
  rounds: number[];
  series: WorthSeries[];
  awards: Award[];
}

/**
 * What the end-of-game screen adds to the server's stats: net worth over time and a few fun
 * awards, replayed from the action log in the browser (the engine is deterministic). Nothing here
 * needs the server, so it works the same for local and online games.
 */
export function gameInsights(
  setup: GameSetup<estates.GameConfig>,
  log: readonly ActionEnvelope<estates.EstatesAction>[],
): Insights {
  const created = estates.setup(setup);
  if (!created.ok) return { rounds: [], series: [], awards: [] };
  let s = created.value;
  const ids = s.players.map((p) => p.id);
  const sample = (state: estates.EstatesState) => ids.map((id) => estates.netWorth(state, id));
  const rounds: number[] = [1];
  const samples: number[][] = [sample(s)];
  const count = (): Record<string, number> => Object.fromEntries(ids.map((id) => [id, 0]));
  const rentPaid = count();
  const rentIn = count();
  const jailTurns = count();
  const doubles = count();
  const trades = count();
  const proposer = new Map<number, string>();
  const acceptor = new Map<number, string>();
  for (const entry of log) {
    const r = estates.applyAction(s, entry);
    if (!r.ok) break;
    for (const e of r.value.events) {
      if (e.type === "transfer" && e.reason === "rent") {
        if (e.from in rentPaid) rentPaid[e.from] = (rentPaid[e.from] ?? 0) + e.amount;
        if (e.to in rentIn) rentIn[e.to] = (rentIn[e.to] ?? 0) + e.amount;
      }
      if (e.type === "diceRolled" && e.doubles) doubles[e.player] = (doubles[e.player] ?? 0) + 1;
      if (e.type === "turnStarted") {
        const p = r.value.state.players.find((x) => x.id === e.player);
        if (p?.jail) jailTurns[e.player] = (jailTurns[e.player] ?? 0) + 1;
      }
      if (e.type === "tradeProposed") {
        proposer.set(e.offer.id, e.offer.from);
        acceptor.set(e.offer.id, e.offer.to);
      }
      if (e.type === "tradeResolved" && e.outcome === "accepted") {
        for (const id of [proposer.get(e.id), acceptor.get(e.id)])
          if (id) trades[id] = (trades[id] ?? 0) + 1;
      }
    }
    // The state the round ended in is the one before the action that moved the round on.
    if (r.value.state.round !== s.round) {
      rounds.push(s.round);
      samples.push(sample(s));
    }
    s = r.value.state;
  }
  // The final state: the same round as the last sample when the game ended mid-round.
  rounds.push(s.round);
  samples.push(sample(s));
  const owned = ownedCounts(s);

  const series = ids.map((id, i) => ({
    id,
    name: s.players.find((p) => p.id === id)?.name ?? id,
    points: samples.map((row) => row[i] ?? 0),
  }));
  return {
    rounds,
    series,
    awards: awardsFrom(ids, { owned, rentIn, rentPaid, jailTurns, doubles, trades }),
  };
}

/** Lots each player owns in this state. */
export function ownedCounts(state: Pick<estates.EstatesView, "players" | "properties">) {
  const owned: Record<string, number> = Object.fromEntries(state.players.map((p) => [p.id, 0]));
  for (const ps of Object.values(state.properties))
    if (ps.owner) owned[ps.owner] = (owned[ps.owner] ?? 0) + 1;
  return owned;
}

type Tally = Record<string, number>;

/** The awards the given tallies support (a tally left out gives no award). */
export function awardsFrom(
  ids: readonly string[],
  t: Partial<Record<"owned" | "rentIn" | "rentPaid" | "jailTurns" | "doubles" | "trades", Tally>>,
): Award[] {
  const award = (
    id: string,
    title: string,
    unit: Award["unit"],
    tally: Tally | undefined,
    min = 1,
  ): Award[] => {
    if (!tally) return [];
    const best = Math.max(0, ...Object.values(tally));
    if (best < min) return [];
    return [{ id, title, unit, value: best, winners: ids.filter((p) => tally[p] === best) }];
  };
  return [
    ...award("landlord", "Biggest landlord", "lots", t.owned),
    ...award("collector", "Rent collector", "money", t.rentIn),
    ...award("tenant", "Most rent paid", "money", t.rentPaid),
    ...award("jailbird", "Longest in jail", "turns", t.jailTurns),
    ...award("lucky", "Luckiest roller", "doubles", t.doubles, 2),
    ...award("dealer", "Deal maker", "trades", t.trades),
  ];
}
