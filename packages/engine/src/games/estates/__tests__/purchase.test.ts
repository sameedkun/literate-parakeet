import { describe, expect, it } from "vitest";
import type { EstatesState } from "../types/state";
import { act, actError, newGame, player, rollOnto, setCash, tileIndex } from "./helpers";

/** p1 rolls 2+4 onto Willow Walk (price 75). */
function atBuyDecision(players = 3): EstatesState {
  const s = newGame({ players });
  return rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state;
}

describe("buying", () => {
  it("offers unowned property and buys it", () => {
    let s = atBuyDecision();
    const willow = tileIndex(s, "willow-walk");
    expect(s.turn.phase).toEqual({
      kind: "buyDecision",
      tile: willow,
      resume: { kind: "postRoll" },
    });
    const r = act(s, "p1", { type: "buy" });
    s = r.state;
    expect(s.properties[willow]?.owner).toBe("p1");
    expect(player(s, "p1").cash).toBe(1425);
    expect(r.events).toContainEqual({
      type: "propertyAcquired",
      player: "p1",
      tile: willow,
      how: "buy",
    });
    expect(s.turn.phase.kind).toBe("postRoll");
  });

  it("cannot buy without enough cash, but can decline", () => {
    let s = atBuyDecision();
    s = setCash(s, "p1", 74);
    expect(actError(s, "p1", { type: "buy" })).toBe("INSUFFICIENT_FUNDS");
    expect(actError(s, "p2", { type: "buy" })).toBe("NOT_YOUR_TURN");
    s = act(s, "p1", { type: "decline" }).state;
    expect(s.turn.phase.kind).toBe("auction");
  });

  it("declining without auctions leaves the property with the bank", () => {
    let s = newGame({ rules: { auctionOnDecline: false } });
    s = rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state;
    s = act(s, "p1", { type: "decline" }).state;
    expect(s.turn.phase.kind).toBe("postRoll");
    expect(s.properties[tileIndex(s, "willow-walk")]?.owner).toBeNull();
  });
});

describe("turn-order auctions", () => {
  it("starts after the decliner, enforces the increment, and the last bidder wins", () => {
    let s = act(atBuyDecision(3), "p1", { type: "decline" }).state;
    const tile = tileIndex(s, "willow-walk");
    if (s.turn.phase.kind !== "auction") throw new Error("expected auction");
    expect(s.turn.phase.auction).toMatchObject({
      active: ["p2", "p3", "p1"],
      nextBidder: "p2",
      highBid: 0,
    });
    expect(actError(s, "p1", { type: "bid", amount: 10 })).toBe("NOT_YOUR_TURN");

    s = act(s, "p2", { type: "bid", amount: 1 }).state; // any first bid ≥ 1
    expect(actError(s, "p3", { type: "bid", amount: 5 })).toBe("BID_TOO_LOW"); // needs 1 + 10
    s = act(s, "p3", { type: "bid", amount: 11 }).state;
    s = act(s, "p1", { type: "passBid" }).state;
    s = act(s, "p2", { type: "bid", amount: 40 }).state;
    // p1 passed permanently: order is now p3, p2
    if (s.turn.phase.kind !== "auction") throw new Error("expected auction");
    expect(s.turn.phase.auction.active).toEqual(["p2", "p3"]);
    expect(s.turn.phase.auction.nextBidder).toBe("p3");
    const r = act(s, "p3", { type: "passBid" });
    s = r.state;
    expect(s.properties[tile]?.owner).toBe("p2");
    expect(player(s, "p2").cash).toBe(1460);
    expect(r.events).toContainEqual({ type: "auctionEnded", tile, winner: "p2", price: 40 });
    expect(s.turn).toMatchObject({ player: "p1", phase: { kind: "postRoll" } });
  });

  it("an auction with no bids leaves the property unsold", () => {
    let s = act(atBuyDecision(2), "p1", { type: "decline" }).state;
    s = act(s, "p2", { type: "passBid" }).state;
    const r = act(s, "p1", { type: "passBid" });
    const tile = tileIndex(r.state, "willow-walk");
    expect(r.events).toContainEqual({ type: "auctionEnded", tile, winner: null, price: 0 });
    expect(r.state.properties[tile]?.owner).toBeNull();
    expect(r.state.turn.phase.kind).toBe("postRoll");
  });

  it("the last remaining bidder may still bid, and then wins at once", () => {
    let s = act(atBuyDecision(3), "p1", { type: "decline" }).state;
    s = act(s, "p2", { type: "passBid" }).state;
    s = act(s, "p3", { type: "passBid" }).state;
    const r = act(s, "p1", { type: "bid", amount: 1 });
    expect(r.state.properties[tileIndex(r.state, "willow-walk")]?.owner).toBe("p1");
    expect(player(r.state, "p1").cash).toBe(1499);
  });

  it("cannot bid more cash than you have", () => {
    let s = act(atBuyDecision(2), "p1", { type: "decline" }).state;
    s = setCash(s, "p2", 30);
    expect(actError(s, "p2", { type: "bid", amount: 31 })).toBe("INSUFFICIENT_FUNDS");
    expect(actError(s, "p2", { type: "bid", amount: 0 })).toBe("INVALID_ACTION");
  });
});
