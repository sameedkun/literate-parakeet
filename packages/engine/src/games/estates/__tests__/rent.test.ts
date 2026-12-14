import { describe, expect, it } from "vitest";
import { act, edit, newGame, own, placeAt, player, rigDice, tileIndex, transfers } from "./helpers";

/** p1 lands on `target` by rolling from `from`; returns the rent transfers. */
function landWith(s: ReturnType<typeof newGame>, from: number, d1: number, d2: number) {
  s = placeAt(s, "p1", from);
  rigDice(d1, d2);
  return act(s, "p1", { type: "roll" });
}

describe("rent", () => {
  it("charges base rent, doubled for a full unbuilt set", () => {
    let s = own(newGame(), "p2", "willow-walk");
    let r = landWith(s, 0, 1, 4);
    expect(transfers(r.events)).toEqual([
      { type: "transfer", from: "p1", to: "p2", amount: 7, reason: "rent" },
    ]);

    s = own(newGame(), "p2", "willow-walk", "ferry-road", "boathouse-row");
    r = landWith(s, 0, 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(14);

    s = own(
      newGame({ rules: { doubleRentOnFullUnbuiltSet: false } }),
      "p2",
      "willow-walk",
      "ferry-road",
      "boathouse-row",
    );
    r = landWith(s, 0, 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(7);
  });

  it("mortgaged lots: no rent on them; set bonus kept unless mortgagedBreaksSetBonus", () => {
    const base = own(newGame(), "p2", "willow-walk", "ferry-road", "boathouse-row");
    const mortgageFerry = (st: typeof base) =>
      edit(st, (x) => {
        x.properties[tileIndex(x, "ferry-road")]!.mortgaged = true;
      });

    let r = landWith(mortgageFerry(base), 0, 1, 4); // Willow Walk
    expect(transfers(r.events)[0]?.amount).toBe(14);

    r = landWith(mortgageFerry(base), 0, 2, 4); // Ferry Road itself
    expect(transfers(r.events)).toEqual([]);

    const breaks = own(
      newGame({ rules: { mortgagedBreaksSetBonus: true } }),
      "p2",
      "willow-walk",
      "ferry-road",
      "boathouse-row",
    );
    r = landWith(mortgageFerry(breaks), 0, 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(7);
  });

  it("uses the building rent when built", () => {
    let s = own(newGame(), "p2", "willow-walk", "ferry-road", "boathouse-row");
    s = edit(s, (x) => {
      x.properties[tileIndex(x, "willow-walk")]!.buildings = 5;
    });
    const r = landWith(s, 0, 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(635);
  });

  it("transit rent depends on how many the owner has", () => {
    let s = own(newGame(), "p2", "north-station");
    expect(transfers(landWith(s, 0, 1, 3).events)[0]?.amount).toBe(20);
    s = own(newGame(), "p2", "north-station", "east-station", "south-station");
    expect(transfers(landWith(s, 0, 1, 3).events)[0]?.amount).toBe(90);
  });

  it("utility rent is the dice total times the multiplier", () => {
    let s = own(newGame(), "p2", "power-works");
    expect(transfers(landWith(s, 10, 1, 2).events)[0]?.amount).toBe(3 * 5);
    s = own(newGame(), "p2", "power-works", "water-works");
    expect(transfers(landWith(s, 10, 1, 2).events)[0]?.amount).toBe(3 * 12);
  });

  it("no rent from your own property, or while the owner is jailed if the rule says so", () => {
    let s = own(newGame(), "p1", "willow-walk");
    expect(transfers(landWith(s, 0, 1, 4).events)).toEqual([]);

    s = own(newGame({ rules: { rentWhileInJail: false } }), "p2", "willow-walk");
    s = edit(s, (x) => {
      player(x, "p2").jail = { turnsServed: 0 };
    });
    expect(transfers(landWith(s, 0, 1, 4).events)).toEqual([]);
  });
});

describe("tax and Free Parking", () => {
  it("tax goes to the bank by default", () => {
    const r = landWith(newGame(), 0, 3, 4);
    expect(transfers(r.events)).toEqual([
      { type: "transfer", from: "p1", to: "bank", amount: 180, reason: "tax" },
    ]);
  });

  it("with the jackpot, tax goes to the pot and Free Parking pays it out then reseeds", () => {
    let s = newGame({ rules: { freeParkingJackpot: true, freeParkingJackpotSeed: 50 } });
    expect(s.pot).toBe(50);
    s = landWith(s, 0, 3, 4).state;
    expect(s.pot).toBe(230);
    s = act(s, "p1", { type: "endTurn" }).state;
    s = placeAt(s, "p2", 15);
    rigDice(2, 3);
    const r = act(s, "p2", { type: "roll" });
    expect(player(r.state, "p2").cash).toBe(1500 + 230);
    expect(r.state.pot).toBe(50);
  });
});
