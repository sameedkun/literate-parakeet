import { estates, type ActionEnvelope, type GameSetup } from "@game/engine";

export interface PlayerResult {
  id: string;
  name: string;
  netWorth: number;
  /** Round the player went bankrupt or resigned, or null if they lasted to the end. */
  outRound: number | null;
  rentCollected: number;
  rentPaid: number;
  /** Turns started in jail. */
  jailTurns: number;
}

export interface GameStats {
  /** Best first: the winners, then by net worth, then by how long they lasted. */
  ranking: PlayerResult[];
  /** The lot that collected the most rent. */
  topEarner: { tile: number; rent: number } | null;
  bankruptcies: number;
}

/**
 * A few end-of-game stats from the action log (proposal 0002 §2, "Game over"). Replays the game,
 * since the engine is deterministic, and reads the events. Shared: local games compute them in the
 * browser; online, the server (which has the log) sends them with the final update (I-021).
 */
export function gameStats(
  setup: GameSetup<estates.GameConfig>,
  log: readonly ActionEnvelope<estates.EstatesAction>[],
): GameStats {
  const created = estates.setup(setup);
  if (!created.ok) throw new Error(created.error.message);
  let s = created.value;
  const by = new Map(
    s.players.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        netWorth: 0,
        outRound: null as number | null,
        rentCollected: 0,
        rentPaid: 0,
        jailTurns: 0,
      },
    ]),
  );
  const rentByTile = new Map<number, number>();
  let bankruptcies = 0;
  for (const entry of log) {
    const r = estates.applyAction(s, entry);
    if (!r.ok) break;
    const lastMove = new Map<string, number>();
    for (const e of r.value.events) {
      if (e.type === "moved") lastMove.set(e.player, e.to);
      if (e.type === "transfer" && e.reason === "rent") {
        const payer = by.get(e.from);
        const owner = by.get(e.to);
        if (payer) payer.rentPaid += e.amount;
        if (owner) owner.rentCollected += e.amount;
        const tile = lastMove.get(e.from) ?? s.players.find((p) => p.id === e.from)?.position;
        if (tile !== undefined) rentByTile.set(tile, (rentByTile.get(tile) ?? 0) + e.amount);
      }
      if (e.type === "turnStarted") {
        const p = r.value.state.players.find((x) => x.id === e.player);
        const row = by.get(e.player);
        if (p?.jail && row) row.jailTurns += 1;
      }
      if (e.type === "bankrupt") {
        bankruptcies += 1;
        const row = by.get(e.player);
        if (row) row.outRound = r.value.state.round;
      }
    }
    s = r.value.state;
  }
  for (const row of by.values()) row.netWorth = estates.netWorth(s, row.id);
  const winners = new Set(s.result?.winners ?? []);
  const rank = (p: PlayerResult) => [
    winners.has(p.id) ? 0 : 1,
    p.outRound === null ? 0 : 1,
    p.outRound === null ? -p.netWorth : -p.outRound,
  ];
  const ranking = [...by.values()].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return (x[i] ?? 0) - (y[i] ?? 0);
    return 0;
  });
  const top = [...rentByTile.entries()].sort((a, b) => b[1] - a[1])[0];
  return { ranking, topEarner: top ? { tile: top[0], rent: top[1] } : null, bankruptcies };
}
