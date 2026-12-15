import { describe, expect, it } from "vitest";
import {
  act,
  actError,
  edit,
  newGame,
  firstTileOfKind,
  own,
  player,
  rollOnto,
  setCash,
  tileIndex,
  transfers,
} from "./helpers";

function owesRent(players = 2) {
  let s = own(newGame({ players }), "p2", "willow-walk", "ferry-road", "boathouse-row");
  s = edit(s, (x) => {
    x.properties[tileIndex(x, "willow-walk")]!.buildings = 4;
    x.bank.houses = 28;
  });
  s = setCash(s, "p1", 100);
  return rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state; // rent 345
}

describe("debt and bankruptcy (milestone 1 scope)", () => {
  it("an unaffordable payment opens a debt phase for the debtor", () => {
    const s = owesRent();
    expect(s.turn.phase).toMatchObject({
      kind: "debt",
      debts: [{ debtor: "p1", payments: [{ to: "p2", amount: 345 }], reason: "rent" }],
    });
    expect(player(s, "p1").cash).toBe(100); // nothing deducted yet; cash never goes negative
    expect(actError(s, "p1", { type: "payDebt" })).toBe("INSUFFICIENT_FUNDS");
    expect(actError(s, "p1", { type: "endTurn" })).toBe("WRONG_PHASE");
    expect(actError(s, "p2", { type: "declareBankruptcy" })).toBe("NOT_YOUR_TURN");
  });

  it("paying the debt resumes the turn", () => {
    let s = setCash(owesRent(), "p1", 500);
    s = act(s, "p1", { type: "payDebt" }).state;
    expect(player(s, "p1").cash).toBe(155);
    expect(player(s, "p2").cash).toBe(1845);
    expect(s.turn.phase.kind).toBe("postRoll");
  });

  it("bankruptcy to a player hands over cash, properties and jail cards; last one standing wins", () => {
    let s = owesRent();
    s = edit(s, (x) => {
      x.properties[tileIndex(x, "mill-lane")]!.owner = "p1";
      x.properties[tileIndex(x, "mill-lane")]!.mortgaged = true;
      player(x, "p1").jailCards = [{ deck: "fortune", card: "jail-free" }];
      x.decks.fortune!.drawPile = x.decks.fortune!.drawPile.filter((c) => c !== "jail-free");
    });
    const r = act(s, "p1", { type: "declareBankruptcy" });
    s = r.state;
    expect(player(s, "p1")).toMatchObject({ status: "bankrupt", cash: 0, jailCards: [] });
    // p1's 100 cash, minus 3 interest on the mortgaged Mill Lane (mortgageTransferInterest).
    expect(player(s, "p2").cash).toBe(1597);
    expect(player(s, "p2").jailCards).toEqual([{ deck: "fortune", card: "jail-free" }]);
    expect(s.properties[tileIndex(s, "mill-lane")]).toMatchObject({ owner: "p2", mortgaged: true });
    expect(s.result).toEqual({
      reason: "lastPlayerStanding",
      winners: ["p2"],
      ranking: ["p2", "p1"],
    });
  });

  it("with players left, the turn passes on and the bankrupt player can't act", () => {
    let s = owesRent(3);
    s = act(s, "p1", { type: "declareBankruptcy" }).state;
    expect(s.result).toBeNull();
    expect(s.turn).toMatchObject({ player: "p2", phase: { kind: "preRoll" } });
    expect(actError(s, "p1", { type: "roll" })).toBe("UNKNOWN_ACTOR");
  });

  it("bankruptcy to the bank: buildings sold back, cash to the bank, properties auctioned", () => {
    let s = edit(newGame({ players: 3 }), (x) => {
      const p1 = player(x, "p1");
      p1.cash = 100;
      for (const id of ["willow-walk", "ferry-road", "boathouse-row"]) {
        x.properties[tileIndex(x, id)]!.owner = "p1";
      }
      x.properties[tileIndex(x, "willow-walk")]!.buildings = 5;
      x.bank.hotels = 11;
    });
    s = rollOnto(s, "p1", firstTileOfKind(s, "tax"), 1, 3).state; // City Levy 160
    const r = act(s, "p1", { type: "declareBankruptcy" });
    s = r.state;
    expect(s.properties[tileIndex(s, "willow-walk")]).toEqual({
      owner: null,
      mortgaged: false,
      buildings: 0,
    });
    expect(s.bank.hotels).toBe(12);
    // Hotel sold back at half of (4 houses + hotel) = 112, so 212 goes to the bank.
    expect(s.turn.phase).toMatchObject({
      kind: "auction",
      auction: {
        tile: tileIndex(s, "willow-walk"),
        queue: [tileIndex(s, "ferry-road"), tileIndex(s, "boathouse-row")],
        payout: null,
      },
    });
    if (s.turn.phase.kind === "auction") expect(s.turn.phase.auction.active).toEqual(["p2", "p3"]);
    expect(r.events).toContainEqual({
      type: "transfer",
      from: "p1",
      to: "bank",
      amount: 212,
      reason: "bankruptcy",
    });
  });
});

describe("mortgaged tiles received through bankruptcy (mortgageTransferInterest)", () => {
  function bankruptToP2(rules = {}, p2Cash?: number) {
    let s = own(newGame({ players: 3, rules }), "p2", "willow-walk", "ferry-road", "boathouse-row");
    s = edit(s, (x) => {
      x.properties[tileIndex(x, "willow-walk")]!.buildings = 4;
      x.bank.houses = 28;
      x.properties[tileIndex(x, "mill-lane")]!.owner = "p1";
      x.properties[tileIndex(x, "mill-lane")]!.mortgaged = true;
      x.properties[tileIndex(x, "tanners-yard")]!.owner = "p1";
      x.properties[tileIndex(x, "tanners-yard")]!.mortgaged = true;
    });
    if (p2Cash !== undefined) s = setCash(s, "p2", p2Cash);
    s = setCash(s, "p1", 0);
    s = rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state; // 4 houses
    return act(s, "p1", { type: "declareBankruptcy" });
  }

  it("the receiving player pays the interest, as in a trade", () => {
    const r = bankruptToP2();
    // floor(55/2)=27 -> 3; floor(65/2)=32 -> 4
    expect(transfers(r.events)).toContainEqual({
      type: "transfer",
      from: "p2",
      to: "bank",
      amount: 7,
      reason: "mortgageInterest",
    });
  });

  it("if they can't pay it, they get a debt before the game moves on", () => {
    const r = bankruptToP2({}, 5);
    expect(r.state.turn.phase).toMatchObject({
      kind: "debt",
      debts: [{ debtor: "p2", payments: [{ to: "bank", amount: 7 }], reason: "mortgageInterest" }],
    });
  });

  it("no interest anywhere when the rule is off", () => {
    const r = bankruptToP2({ mortgageTransferInterest: false });
    expect(transfers(r.events).filter((t) => t.reason === "mortgageInterest")).toEqual([]);
  });
});
