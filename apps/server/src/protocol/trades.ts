import type { estates } from "@game/engine";

/**
 * Trades are public: every offer, counter and answer shows in everyone's trade feed. The history
 * is a fold over the game's events (`tradeProposed` carries the full offer, `tradeResolved` how it
 * ended), so a local game builds it as it plays and the server keeps one to send with snapshots.
 */
export type TradeOutcome = "open" | "accepted" | "rejected" | "cancelled" | "countered";

export interface TradeRecord {
  id: number;
  from: string;
  to: string;
  /** from → to */
  give: estates.TradeBundle;
  /** to → from */
  receive: estates.TradeBundle;
  /** The offer this one counters, if any. */
  counterOf: number | null;
  /** The round the offer was made in. */
  round: number;
  /** "rejected" also covers an offer whose reply timer ran out. */
  outcome: TradeOutcome;
}

/** How many trades a history keeps (oldest dropped first): about 25 KB at most. */
export const TRADE_HISTORY_MAX = 120;

/**
 * Adds one action's events to a trade history (oldest first) and returns the new history; the
 * old one isn't changed. `round` is the game's round when the events started.
 */
export function foldTrades(
  history: readonly TradeRecord[],
  events: readonly estates.EstatesEvent[],
  round: number,
): TradeRecord[] {
  if (!events.some((e) => e.type === "tradeProposed" || e.type === "tradeResolved")) {
    return history as TradeRecord[];
  }
  const next = [...history];
  let now = round;
  for (const e of events) {
    if (e.type === "turnStarted") now = e.round;
    else if (e.type === "tradeProposed") {
      const o = e.offer;
      next.push({
        id: o.id,
        from: o.from,
        to: o.to,
        give: o.give,
        receive: o.receive,
        counterOf: o.counterOf,
        round: now,
        outcome: "open",
      });
    } else if (e.type === "tradeResolved") {
      const i = next.findIndex((t) => t.id === e.id);
      const found = next[i];
      if (found) next[i] = { ...found, outcome: e.outcome };
    }
  }
  return next.length > TRADE_HISTORY_MAX ? next.slice(-TRADE_HISTORY_MAX) : next;
}
