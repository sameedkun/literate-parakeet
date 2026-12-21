import type { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { foldTrades, TRADE_HISTORY_MAX, type TradeRecord } from "./trades";

const bundle = (cash: number): estates.TradeBundle => ({ cash, tiles: [], jailCards: [] });
const offer = (id: number, counterOf: number | null = null): estates.TradeOffer => ({
  id,
  from: "p1",
  to: "p2",
  give: bundle(10),
  receive: bundle(0),
  counterOf,
  snapshot: { tiles: [], jailCards: [] },
});

describe("foldTrades", () => {
  it("records offers with their round and how they ended", () => {
    let h: TradeRecord[] = [];
    h = foldTrades(h, [{ type: "tradeProposed", offer: offer(1) }], 2);
    expect(h).toEqual([expect.objectContaining({ id: 1, round: 2, outcome: "open" })]);
    h = foldTrades(
      h,
      [
        { type: "tradeResolved", id: 1, outcome: "countered" },
        { type: "tradeProposed", offer: offer(2, 1) },
      ],
      2,
    );
    h = foldTrades(
      h,
      [
        { type: "tradeResolved", id: 2, outcome: "cancelled" },
        { type: "turnStarted", player: "p2", round: 3 },
        { type: "tradeProposed", offer: offer(3) },
      ],
      2,
    );
    expect(h.map((t) => [t.id, t.counterOf, t.round, t.outcome])).toEqual([
      [1, null, 2, "countered"],
      [2, 1, 2, "cancelled"],
      [3, null, 3, "open"],
    ]);
  });

  it("returns the same history when nothing trade-related happened, and stays bounded", () => {
    const h: TradeRecord[] = [];
    expect(foldTrades(h, [{ type: "turnEnded", player: "p1" }], 1)).toBe(h);
    let long: TradeRecord[] = [];
    for (let i = 1; i <= TRADE_HISTORY_MAX + 5; i++) {
      long = foldTrades(long, [{ type: "tradeProposed", offer: offer(i) }], 1);
    }
    expect(long).toHaveLength(TRADE_HISTORY_MAX);
    expect(long[0]?.id).toBe(6);
  });
});
