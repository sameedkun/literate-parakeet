import { describe, expect, it } from "vitest";
import {
  act,
  edit,
  firstTileOfKind,
  newGame,
  own,
  player,
  rollOnto,
  tileIndex,
  transfers,
} from "./helpers";

/** p1 rolls d1+d2 onto the tile with id `target` (or tile index `target`). */
function landWith(s: ReturnType<typeof newGame>, target: string | number, d1: number, d2: number) {
  return rollOnto(s, "p1", typeof target === "number" ? target : tileIndex(s, target), d1, d2);
}

describe("rent", () => {
  it("charges base rent, doubled for a full unbuilt set", () => {
    let s = own(newGame(), "p2", "willow-walk");
    let r = landWith(s, "willow-walk", 1, 4);
    expect(transfers(r.events)).toEqual([
      { type: "transfer", from: "p1", to: "p2", amount: 5, reason: "rent" },
    ]);

    s = own(newGame(), "p2", "willow-walk", "ferry-road", "boathouse-row");
    r = landWith(s, "willow-walk", 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(10);

    s = own(
      newGame({ rules: { doubleRentOnFullUnbuiltSet: false } }),
      "p2",
      "willow-walk",
      "ferry-road",
      "boathouse-row",
    );
    r = landWith(s, "willow-walk", 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(5);
  });

  it("mortgaged lots: no rent on them; set bonus kept unless mortgagedBreaksSetBonus", () => {
    const base = own(newGame(), "p2", "willow-walk", "ferry-road", "boathouse-row");
    const mortgageFerry = (st: typeof base) =>
      edit(st, (x) => {
        x.properties[tileIndex(x, "ferry-road")]!.mortgaged = true;
      });

    let r = landWith(mortgageFerry(base), "willow-walk", 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(10);

    r = landWith(mortgageFerry(base), "ferry-road", 2, 4); // Ferry Road itself
    expect(transfers(r.events)).toEqual([]);

    const breaks = own(
      newGame({ rules: { mortgagedBreaksSetBonus: true } }),
      "p2",
      "willow-walk",
      "ferry-road",
      "boathouse-row",
    );
    r = landWith(mortgageFerry(breaks), "willow-walk", 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(5);
  });

  it("uses the building rent when built", () => {
    let s = own(newGame(), "p2", "willow-walk", "ferry-road", "boathouse-row");
    s = edit(s, (x) => {
      x.properties[tileIndex(x, "willow-walk")]!.buildings = 5;
    });
    const r = landWith(s, "willow-walk", 1, 4);
    expect(transfers(r.events)[0]?.amount).toBe(480);
  });

  it("transit rent depends on how many the owner has", () => {
    let s = own(newGame(), "p2", "north-station");
    expect(transfers(landWith(s, "north-station", 1, 3).events)[0]?.amount).toBe(20);
    s = own(newGame(), "p2", "north-station", "east-station", "south-station");
    expect(transfers(landWith(s, "north-station", 1, 3).events)[0]?.amount).toBe(90);
  });

  it("utility rent is the dice total times the multiplier", () => {
    let s = own(newGame(), "p2", "power-works");
    expect(transfers(landWith(s, "power-works", 1, 2).events)[0]?.amount).toBe(3 * 5);
    s = own(newGame(), "p2", "power-works", "water-works");
    expect(transfers(landWith(s, "power-works", 1, 2).events)[0]?.amount).toBe(3 * 12);
  });

  it("no rent from your own property, or while the owner is jailed if the rule says so", () => {
    let s = own(newGame(), "p1", "willow-walk");
    expect(transfers(landWith(s, "willow-walk", 1, 4).events)).toEqual([]);

    s = own(newGame({ rules: { rentWhileInJail: false } }), "p2", "willow-walk");
    s = edit(s, (x) => {
      player(x, "p2").jail = { turnsServed: 0 };
    });
    expect(transfers(landWith(s, "willow-walk", 1, 4).events)).toEqual([]);
  });
});

describe("tax and Free Parking", () => {
  it("tax goes to the bank by default", () => {
    const r = landWith(newGame(), firstTileOfKind(newGame(), "tax"), 1, 3);
    expect(transfers(r.events)).toEqual([
      { type: "transfer", from: "p1", to: "bank", amount: 160, reason: "tax" },
    ]);
  });

  it("with the jackpot, tax goes to the pot and Free Parking pays it out then reseeds", () => {
    let s = newGame({ rules: { freeParkingJackpot: true, freeParkingJackpotSeed: 50 } });
    expect(s.pot).toBe(50);
    s = landWith(s, firstTileOfKind(s, "tax"), 1, 3).state;
    expect(s.pot).toBe(210);
    s = act(s, "p1", { type: "endTurn" }).state;
    const r = rollOnto(s, "p2", firstTileOfKind(s, "freeParking"), 2, 3);
    expect(player(r.state, "p2").cash).toBe(1500 + 210);
    expect(r.state.pot).toBe(50);
  });
});
