import { describe, expect, it } from "vitest";
import { getLegalActions } from "../legal";
import { pending } from "../pending";
import type { EstatesState, TradeBundle } from "../types/state";
import {
  act,
  actError,
  edit,
  newGame,
  own,
  player,
  rigDice,
  rollOnto,
  setCash,
  tileIndex,
  transfers,
} from "./helpers";

const bundle = (b: Partial<TradeBundle> = {}): TradeBundle => ({
  cash: 0,
  tiles: [],
  jailCards: [],
  ...b,
});

/** p1 owns Mill Lane (1), p2 owns Tanners Yard (3); 3 players. */
function base(players = 3): EstatesState {
  return own(own(newGame({ players }), "p1", "mill-lane"), "p2", "tanners-yard");
}
const offer = (
  s: EstatesState,
  give: Partial<TradeBundle>,
  receive: Partial<TradeBundle>,
  to = "p2",
) => act(s, "p1", { type: "proposeTrade", to, give: bundle(give), receive: bundle(receive) });

describe("trades", () => {
  it("propose and accept swaps tiles, cash and jail cards", () => {
    let s = edit(base(), (x) => {
      player(x, "p2").jailCards = [{ deck: "fund", card: "good-conduct" }];
      x.decks.fund!.drawPile = x.decks.fund!.drawPile.filter((c) => c !== "good-conduct");
    });
    let r = offer(
      s,
      { tiles: [1], cash: 50 },
      { tiles: [3], jailCards: [{ deck: "fund", card: "good-conduct" }] },
    );
    s = r.state;
    expect(r.events[0]).toMatchObject({
      type: "tradeProposed",
      offer: { id: 1, from: "p1", to: "p2" },
    });
    expect(getLegalActions(s, "p2")).toEqual([
      { type: "acceptTrade", tradeId: 1 },
      { type: "rejectTrade", tradeId: 1 },
      { type: "counterTrade", tradeId: 1 },
    ]);
    r = act(s, "p2", { type: "acceptTrade", tradeId: 1 });
    s = r.state;
    expect(s.properties[1]!.owner).toBe("p2");
    expect(s.properties[3]!.owner).toBe("p1");
    expect(player(s, "p1")).toMatchObject({
      cash: 1450,
      jailCards: [{ deck: "fund", card: "good-conduct" }],
    });
    expect(player(s, "p2")).toMatchObject({ cash: 1550, jailCards: [] });
    expect(s.trades).toEqual([]);
    expect(r.events).toContainEqual({ type: "tradeResolved", id: 1, outcome: "accepted" });
  });

  it("only the turn player (or a debtor) proposes, one open offer at a time", () => {
    const s = base();
    expect(
      actError(s, "p2", {
        type: "proposeTrade",
        to: "p1",
        give: bundle({ cash: 1 }),
        receive: bundle(),
      }),
    ).toBe("WRONG_PHASE");
    const s2 = offer(s, { cash: 10 }, { tiles: [3] }).state;
    expect(
      actError(s2, "p1", {
        type: "proposeTrade",
        to: "p3",
        give: bundle({ cash: 5 }),
        receive: bundle(),
      }),
    ).toBe("TRADE_LIMIT");
  });

  it("validates the offer", () => {
    const s = base();
    const err = (give: Partial<TradeBundle>, receive: Partial<TradeBundle>, to = "p2") =>
      actError(s, "p1", { type: "proposeTrade", to, give: bundle(give), receive: bundle(receive) });
    expect(err({ tiles: [3] }, {})).toBe("NOT_OWNER");
    expect(err({}, { tiles: [1] })).toBe("NOT_OWNER");
    expect(err({ cash: 5000 }, {})).toBe("INSUFFICIENT_FUNDS");
    expect(err({}, {})).toBe("INVALID_TRADE");
    expect(err({ cash: 1 }, {}, "p1")).toBe("INVALID_TRADE");
    expect(err({ tiles: [1, 1] }, {})).toBe("INVALID_TRADE");
    expect(err({ tiles: [2] }, {})).toBe("INVALID_TRADE");
    const built = edit(own(s, "p1", "tanners-yard"), (x) => {
      x.properties[1]!.buildings = 1;
      x.bank.houses = 31;
    });
    expect(
      actError(built, "p1", {
        type: "proposeTrade",
        to: "p2",
        give: bundle({ tiles: [3] }),
        receive: bundle({ cash: 1 }),
      }),
    ).toBe("HAS_BUILDINGS");
  });

  it("reject, cancel and counter", () => {
    let s = offer(base(), { cash: 10 }, { tiles: [3] }).state;
    expect(actError(s, "p3", { type: "rejectTrade", tradeId: 1 })).toBe("NOT_YOUR_TURN");
    expect(act(s, "p2", { type: "rejectTrade", tradeId: 1 }).state.trades).toEqual([]);
    expect(actError(s, "p2", { type: "cancelTrade", tradeId: 1 })).toBe("NOT_YOUR_TURN");
    expect(act(s, "p1", { type: "cancelTrade", tradeId: 1 }).state.trades).toEqual([]);

    const r = act(s, "p2", {
      type: "counterTrade",
      tradeId: 1,
      give: bundle({ tiles: [3] }),
      receive: bundle({ cash: 90 }),
    });
    s = r.state;
    expect(r.events).toContainEqual({ type: "tradeResolved", id: 1, outcome: "countered" });
    expect(s.trades).toMatchObject([{ id: 2, from: "p2", to: "p1", counterOf: 1 }]);
    s = act(s, "p1", { type: "acceptTrade", tradeId: 2 }).state;
    expect(s.properties[3]!.owner).toBe("p1");
    expect(player(s, "p1").cash).toBe(1410);
  });

  it("offers can't be answered mid-auction", () => {
    let s = offer(base(), { cash: 10 }, { tiles: [3] }).state;
    s = rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state;
    s = act(s, "p1", { type: "decline" }).state;
    expect(s.turn.phase.kind).toBe("auction");
    expect(actError(s, "p2", { type: "acceptTrade", tradeId: 1 })).toBe("WRONG_PHASE");
    expect(getLegalActions(s, "p2").some((a) => a.type === "acceptTrade")).toBe(false);
  });

  it("acceptance is rejected as stale if anything in the offer changed", () => {
    let s = offer(base(), { tiles: [1] }, { cash: 100 }).state;
    s = act(s, "p1", { type: "mortgage", tile: 1 }).state;
    expect(actError(s, "p2", { type: "acceptTrade", tradeId: 1 })).toBe("TRADE_STALE");
    expect(getLegalActions(s, "p2")).toEqual([
      { type: "rejectTrade", tradeId: 1 },
      { type: "counterTrade", tradeId: 1 },
    ]);
  });

  it("offers are cancelled as soon as an asset in them changes hands", () => {
    let s = offer(base(), { tiles: [1] }, { cash: 100 }).state;
    s = edit(s, (x) => {
      x.properties[1]!.owner = "p3"; // stands in for any transfer (trade, bankruptcy)
    });
    rigDice(4, 6); // just visiting Jail
    const r = act(s, "p1", { type: "roll" });
    expect(r.events).toContainEqual({ type: "tradeResolved", id: 1, outcome: "cancelled" });
    expect(r.state.trades).toEqual([]);
  });

  it("receiving a mortgaged property costs its interest now; unaffordable trades are refused", () => {
    let s = edit(base(), (x) => {
      x.properties[1]!.mortgaged = true;
    });
    s = offer(s, { tiles: [1] }, { cash: 10 }).state;
    const r = act(s, "p2", { type: "acceptTrade", tradeId: 1 });
    expect(transfers(r.events)).toContainEqual({
      type: "transfer",
      from: "p2",
      to: "bank",
      amount: 3,
      reason: "mortgageInterest",
    });
    expect(r.state.properties[1]).toMatchObject({ owner: "p2", mortgaged: true });

    s = setCash(s, "p2", 12); // pays 10 cash + needs 3 interest
    expect(actError(s, "p2", { type: "acceptTrade", tradeId: 1 })).toBe("INSUFFICIENT_FUNDS");
  });

  it("no interest on a traded mortgaged property when mortgageTransferInterest is off", () => {
    let s = edit(
      own(
        own(newGame({ players: 3, rules: { mortgageTransferInterest: false } }), "p1", "mill-lane"),
        "p2",
        "tanners-yard",
      ),
      (x) => {
        x.properties[1]!.mortgaged = true;
      },
    );
    s = offer(s, { tiles: [1] }, { cash: 10 }).state;
    const r = act(s, "p2", { type: "acceptTrade", tradeId: 1 });
    expect(transfers(r.events).filter((t) => t.reason === "mortgageInterest")).toEqual([]);
  });

  it("ending the turn cancels open offers", () => {
    let s = offer(base(), { cash: 10 }, { tiles: [3] }).state;
    rigDice(4, 6); // just visiting Jail
    s = act(s, "p1", { type: "roll" }).state;
    const r = act(s, "p1", { type: "endTurn" });
    expect(r.events).toContainEqual({ type: "tradeResolved", id: 1, outcome: "cancelled" });
  });

  it("trade replies have their own timers and never touch the turn clock", () => {
    let s = edit(base(), (x) => {
      x.config = structuredClone(x.config);
      x.config.rules.timers = {
        ...x.config.rules.timers,
        turnSeconds: 90,
        tradeResponseSeconds: 30,
      };
    });
    const turnClock = { kind: "turn", seconds: 90, clock: "turn:1:p1" };
    expect(pending(s)?.timeout).toEqual(turnClock);
    s = offer(s, { cash: 10 }, { tiles: [3] }).state;
    expect(pending(s)).toEqual({
      actors: ["p1", "p2"],
      timeout: turnClock, // unchanged by the offer
      replies: [
        {
          id: "trade:1",
          actor: "p2",
          timeout: { kind: "tradeResponse", seconds: 30, clock: "trade:1" },
        },
      ],
    });
    // A plain timeout is the turn clock: it acts for p1 (roll) and leaves the offer alone.
    rigDice(4, 6); // just visiting Jail
    let r = act(s, "system", { type: "timeout" });
    expect(r.events.some((e) => e.type === "tradeResolved")).toBe(false);
    expect(r.state.trades).toHaveLength(1);
    // The reply timer rejects just that offer.
    r = act(s, "system", { type: "timeout", reply: "trade:1" });
    expect(r.events).toEqual([{ type: "tradeResolved", id: 1, outcome: "rejected" }]);
    expect(actError(s, "system", { type: "timeout", reply: "trade:99" })).toBe("TRADE_NOT_FOUND");
    expect(actError(s, "system", { type: "timeout", reply: "nonsense" })).toBe("INVALID_ACTION");
  });

  it("a player can't stall a turn by proposing repeatedly: same turn clock, max 3 offers", () => {
    let s = edit(base(), (x) => {
      x.config = structuredClone(x.config);
      x.config.rules.timers = {
        ...x.config.rules.timers,
        turnSeconds: 90,
        tradeResponseSeconds: 30,
      };
    });
    const clock = pending(s)?.timeout;
    for (let i = 1; i <= 3; i++) {
      s = offer(s, { cash: i }, { tiles: [3] }).state;
      expect(pending(s)?.timeout).toEqual(clock);
      s = act(s, "p1", { type: "cancelTrade", tradeId: s.trades[0]!.id }).state;
      expect(pending(s)?.timeout).toEqual(clock);
    }
    expect(
      actError(s, "p1", {
        type: "proposeTrade",
        to: "p2",
        give: bundle({ cash: 4 }),
        receive: bundle({ tiles: [3] }),
      }),
    ).toBe("TRADE_LIMIT");
    expect(getLegalActions(s, "p1").some((a) => a.type === "proposeTrade")).toBe(false);
    // The cap is per turn: the next player starts fresh.
    rigDice(4, 6); // just visiting Jail
    s = act(s, "p1", { type: "roll" }).state;
    s = act(s, "p1", { type: "endTurn" }).state;
    expect(s.turn.offers).toEqual({});
  });

  it("counter-offers count towards the cap", () => {
    let s = base();
    for (let i = 1; i <= 3; i++) {
      s = offer(s, { cash: i }, { tiles: [3] }).state;
      s = act(s, "p2", {
        type: "counterTrade",
        tradeId: s.trades[0]!.id,
        give: bundle({ tiles: [3] }),
        receive: bundle({ cash: 500 }),
      }).state;
      s = act(s, "p1", { type: "rejectTrade", tradeId: s.trades[0]!.id }).state;
    }
    expect(s.turn.offers).toEqual({ p1: 3, p2: 3 });
    expect(
      actError(s, "p1", {
        type: "proposeTrade",
        to: "p2",
        give: bundle({ cash: 4 }),
        receive: bundle({ tiles: [3] }),
      }),
    ).toBe("TRADE_LIMIT");
  });

  it("a debtor can raise cash with a trade and then pay", () => {
    let s = own(base(), "p3", "willow-walk", "ferry-road", "boathouse-row");
    s = setCash(s, "p1", 0);
    s = rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state; // full-set rent 10
    expect(s.turn.phase.kind).toBe("debt");
    s = offer(s, { tiles: [1] }, { cash: 60 }).state;
    s = act(s, "p2", { type: "acceptTrade", tradeId: 1 }).state;
    s = act(s, "p1", { type: "payDebt" }).state;
    expect(player(s, "p1").cash).toBe(50);
    expect(s.turn.phase.kind).toBe("postRoll");
  });

  it("bankruptcy during a trade in progress cancels the offer", () => {
    let s = own(base(), "p3", "willow-walk", "ferry-road", "boathouse-row");
    s = edit(s, (x) => {
      x.properties[tileIndex(x, "willow-walk")]!.buildings = 4;
      x.bank.houses = 28;
    });
    s = offer(s, { tiles: [1] }, { cash: 10 }).state;
    s = setCash(s, "p1", 0);
    s = rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state; // 4-house rent, can't pay
    const r = act(s, "p1", { type: "declareBankruptcy" });
    expect(r.events).toContainEqual({ type: "tradeResolved", id: 1, outcome: "cancelled" });
    expect(r.state.properties[1]!.owner).toBe("p3");
    expect(actError(r.state, "p2", { type: "acceptTrade", tradeId: 1 })).toBe("TRADE_NOT_FOUND");
  });
});
