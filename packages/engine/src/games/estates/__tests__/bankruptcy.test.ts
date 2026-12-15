import { describe, expect, it } from "vitest";
import { splitProportionally } from "../mechanics/debt";
import type { EstatesState } from "../types/state";
import {
  act,
  actError,
  cardTiles,
  newGame,
  own,
  player,
  rigDice,
  rollOnto,
  setCash,
  stackDeck,
  tileIndex,
  transfers,
} from "./helpers";

describe("proportional split", () => {
  it("caps at each claim and sends the rest to the bank", () => {
    expect(
      splitProportionally(100, [
        { to: "a", remaining: 30 },
        { to: "b", remaining: 20 },
      ]),
    ).toEqual({
      shares: [
        { to: "a", amount: 30 },
        { to: "b", amount: 20 },
      ],
      rest: 50,
    });
  });

  it("splits in proportion, leftover units in claim order", () => {
    const r = splitProportionally(40, [
      { to: "a", remaining: 15 },
      { to: "b", remaining: 15 },
      { to: "c", remaining: 15 },
    ]);
    expect(r).toEqual({
      shares: [
        { to: "a", amount: 14 },
        { to: "b", amount: 13 },
        { to: "c", amount: 13 },
      ],
      rest: 0,
    });
    const uneven = splitProportionally(10, [
      { to: "a", remaining: 30 },
      { to: "b", remaining: 10 },
    ]);
    expect(uneven.shares.map((x) => x.amount)).toEqual([8, 2]);
  });
});

/** p1 (cash `cash`) draws "pay every player 25" with 3 opponents. */
function payEachBankrupt(cash: number): EstatesState {
  let s = own(newGame({ players: 4 }), "p1", "mill-lane", "tanners-yard");
  s = setCash(stackDeck(s, "fortune", "round-of-drinks"), "p1", cash);
  s = rollOnto(s, "p1", cardTiles(s, "fortune")[0]!, 2, 3).state;
  expect(s.turn.phase.kind).toBe("debt");
  return act(s, "p1", { type: "declareBankruptcy" }).state;
}

describe("bankruptcy to several creditors", () => {
  it("cash is split in proportion, then auction proceeds pay the remaining claims", () => {
    let s = payEachBankrupt(30);
    expect([player(s, "p2").cash, player(s, "p3").cash, player(s, "p4").cash]).toEqual([
      1510, 1510, 1510,
    ]);
    expect(s.turn.phase).toMatchObject({
      kind: "auction",
      auction: {
        tile: 1,
        queue: [3],
        payout: [
          { to: "p2", remaining: 15 },
          { to: "p3", remaining: 15 },
          { to: "p4", remaining: 15 },
        ],
      },
    });
    // Lot 1 sells to p2 for 40: shares 14/13/13 (p2 pays itself 14).
    s = act(s, "p2", { type: "bid", amount: 40 }).state;
    s = act(s, "p3", { type: "passBid" }).state;
    let r = act(s, "p4", { type: "passBid" });
    s = r.state;
    expect(transfers(r.events).filter((t) => t.reason === "auction")).toEqual([
      { type: "transfer", from: "p2", to: "p3", amount: 13, reason: "auction" },
      { type: "transfer", from: "p2", to: "p4", amount: 13, reason: "auction" },
    ]);
    // Lot 3: claims left 1/2/2; p3 buys for 100: 5 to claims, 95 to the bank.
    if (s.turn.phase.kind !== "auction") throw new Error("expected the second lot");
    expect(s.turn.phase.auction.payout).toEqual([
      { to: "p2", remaining: 1 },
      { to: "p3", remaining: 2 },
      { to: "p4", remaining: 2 },
    ]);
    s = act(s, "p2", { type: "passBid" }).state;
    s = act(s, "p3", { type: "bid", amount: 100 }).state;
    r = act(s, "p4", { type: "passBid" });
    expect(transfers(r.events).filter((t) => t.reason === "auction")).toEqual([
      { type: "transfer", from: "p3", to: "p2", amount: 1, reason: "auction" },
      { type: "transfer", from: "p3", to: "p4", amount: 2, reason: "auction" },
      { type: "transfer", from: "p3", to: "bank", amount: 95, reason: "auction" },
    ]);
    expect(r.state.turn.player).toBe("p2"); // the bankrupt player's turn passed on
  });

  it("bank auctions with no bids leave the properties with the bank", () => {
    let s = payEachBankrupt(0);
    for (const p of ["p2", "p3", "p4"]) s = act(s, p, { type: "passBid" }).state;
    for (const p of ["p2", "p3", "p4"]) s = act(s, p, { type: "passBid" }).state;
    expect(s.properties[1]!.owner).toBeNull();
    expect(s.properties[3]!.owner).toBeNull();
    expect(s.turn).toMatchObject({ player: "p2", phase: { kind: "preRoll" } });
  });

  it("an opponent who can't pay the turn player goes bankrupt to them; the turn continues", () => {
    let s = setCash(stackDeck(newGame({ players: 3 }), "fund", "potluck"), "p3", 5);
    s = own(s, "p3", "mill-lane");
    s = rollOnto(s, "p1", cardTiles(s, "fund")[1]!, 1, 2).state; // Community Fund
    s = act(s, "p3", { type: "declareBankruptcy" }).state;
    expect(player(s, "p3").status).toBe("bankrupt");
    expect(s.properties[1]!.owner).toBe("p1");
    expect(player(s, "p1").cash).toBe(1500 + 20 + 5);
    expect(s.turn).toMatchObject({ player: "p1", phase: { kind: "postRoll" } });
  });
});

describe("resigning", () => {
  it("a player who isn't on turn leaves; their properties are auctioned when the turn ends", () => {
    let s = own(newGame({ players: 3 }), "p2", "mill-lane");
    s = act(s, "p2", { type: "resign" }).state;
    expect(player(s, "p2")).toMatchObject({ status: "bankrupt", cash: 0 });
    expect(s.properties[1]!.owner).toBeNull();
    expect(s.deferredLots).toEqual([1]);
    expect(s.turn).toMatchObject({ player: "p1", phase: { kind: "preRoll" } }); // p1's turn goes on
    rigDice(4, 6); // just visiting Jail
    s = act(s, "p1", { type: "roll" }).state;
    s = act(s, "p1", { type: "endTurn" }).state;
    expect(s.turn.phase).toMatchObject({
      kind: "auction",
      auction: { tile: 1, active: ["p3", "p1"] },
    });
    s = act(s, "p3", { type: "bid", amount: 20 }).state;
    s = act(s, "p1", { type: "passBid" }).state;
    expect(s.properties[1]!.owner).toBe("p3");
    expect(s.deferredLots).toEqual([]);
    expect(s.turn).toMatchObject({ player: "p3", phase: { kind: "preRoll" } }); // p2 is out
  });

  it("the turn player resigning auctions their properties straight away", () => {
    const s = act(own(newGame({ players: 3 }), "p1", "mill-lane"), "p1", { type: "resign" }).state;
    expect(s.turn.phase).toMatchObject({
      kind: "auction",
      auction: { tile: 1, active: ["p2", "p3"] },
    });
  });

  it("the turn player resigning passes the turn on; the last player left wins", () => {
    let s = act(newGame({ players: 3 }), "p1", { type: "resign" }).state;
    expect(s.turn).toMatchObject({ player: "p2", phase: { kind: "preRoll" } });
    s = act(s, "p3", { type: "resign" }).state;
    expect(s.result).toMatchObject({ reason: "lastPlayerStanding", winners: ["p2"] });
  });

  it("resigning mid-auction removes the bidder and the auction carries on", () => {
    rigDice(2, 3);
    let s = act(newGame({ players: 3 }), "p1", { type: "roll" }).state;
    s = act(s, "p1", { type: "decline" }).state; // bidders p2, p3, p1
    s = act(s, "p3", { type: "resign" }).state;
    if (s.turn.phase.kind !== "auction") throw new Error("auction should continue");
    expect(s.turn.phase.auction.active).toEqual(["p2", "p1"]);
    expect(actError(s, "p3", { type: "passBid" })).toBe("UNKNOWN_ACTOR");
  });

  it("a debtor resigning drops their debt and the game moves on", () => {
    let s = own(newGame({ players: 3 }), "p2", "willow-walk");
    s = setCash(s, "p1", 0);
    s = rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state;
    expect(s.turn.phase.kind).toBe("debt");
    s = act(s, "p1", { type: "resign" }).state;
    expect(s.turn).toMatchObject({ player: "p2", phase: { kind: "preRoll" } });
    expect(player(s, "p2").cash).toBe(1500);
  });
});

describe("resignation edge cases (found by fuzzing)", () => {
  it("a resigned player's lot bought before the end of the turn isn't auctioned", () => {
    let s = own(newGame({ players: 3 }), "p2", "willow-walk");
    const willow = tileIndex(s, "willow-walk");
    s = act(s, "p2", { type: "resign" }).state;
    expect(s.deferredLots).toEqual([willow]);
    s = rollOnto(s, "p1", willow, 2, 4).state; // p1 lands on Willow Walk, now unowned
    s = act(s, "p1", { type: "buy" }).state;
    expect(s.deferredLots).toEqual([]);
    s = act(s, "p1", { type: "endTurn" }).state;
    expect(s.properties[willow]!.owner).toBe("p1");
    expect(s.turn).toMatchObject({ player: "p3", phase: { kind: "preRoll" } });
  });

  it("a creditor who resigns during a bankruptcy auction is no longer paid", () => {
    let s = payEachBankrupt(30); // claims of 15 each for p2, p3, p4
    s = act(s, "p2", { type: "bid", amount: 40 }).state;
    s = act(s, "p3", { type: "resign" }).state;
    const r = act(s, "p4", { type: "passBid" });
    const paid = transfers(r.events).filter((t) => t.reason === "auction");
    expect(paid.some((t) => t.to === "p3")).toBe(false);
    expect(paid).toContainEqual({
      type: "transfer",
      from: "p2",
      to: "p4",
      amount: 15,
      reason: "auction",
    });
  });

  it("if the high bidder resigns, their bid goes with them and bidding reopens", () => {
    rigDice(2, 3);
    let s = act(newGame({ players: 3 }), "p1", { type: "roll" }).state;
    s = act(s, "p1", { type: "decline" }).state;
    s = act(s, "p2", { type: "bid", amount: 50 }).state;
    s = act(s, "p2", { type: "resign" }).state;
    if (s.turn.phase.kind !== "auction") throw new Error("auction should continue");
    expect(s.turn.phase.auction).toMatchObject({
      highBid: 0,
      highBidder: null,
      active: ["p3", "p1"],
    });
    s = act(s, "p3", { type: "bid", amount: 1 }).state;
    s = act(s, "p1", { type: "passBid" }).state;
    expect(s.properties[5]!.owner).toBe("p3");
  });

  it("a bidder who resigns as their lot settles isn't a bidder in the next lot", () => {
    let s = payEachBankrupt(0); // lots 1 and 3; bidders p2, p3, p4
    s = act(s, "p2", { type: "passBid" }).state;
    s = act(s, "p3", { type: "bid", amount: 10 }).state;
    s = act(s, "p4", { type: "resign" }).state; // lot 1 settles to p3; lot 3 starts
    if (s.turn.phase.kind !== "auction") throw new Error("second lot should be running");
    expect(s.turn.phase.auction.tile).toBe(3);
    expect(s.turn.phase.auction.active).not.toContain("p4");
  });
});
