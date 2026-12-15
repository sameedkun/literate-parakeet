import { describe, expect, it } from "vitest";
import { getGroup, mortgageValue } from "../board";
import { getLegalActions } from "../legal";
import type { EstatesState } from "../types/state";
import {
  act,
  actError,
  edit,
  newGame,
  own,
  placeAt,
  player,
  rigDice,
  setCash,
  tileIndex,
  transfers,
} from "./helpers";
import type { RuleOverrides } from "../config/rules";

const RIVER = ["willow-walk", "ferry-road", "boathouse-row"] as const;

function riverside(rules: RuleOverrides = {}): EstatesState {
  return own(newGame({ rules }), "p1", ...RIVER);
}
const houseCost = (s: EstatesState) => getGroup(s.config.map, "riverside").houseCost;
const idx = (s: EstatesState, id: string) => tileIndex(s, id);
const [WILLOW, FERRY, BOATHOUSE] = RIVER.map((id) => tileIndex(newGame(), id)) as [
  number,
  number,
  number,
];
function levels(s: EstatesState) {
  return RIVER.map((id) => s.properties[idx(s, id)]!.buildings);
}
function setLevels(s: EstatesState, l: [number, number, number]): EstatesState {
  return edit(s, (x) => {
    RIVER.forEach((id, i) => {
      x.properties[tileIndex(x, id)]!.buildings = l[i] as 0;
    });
    const houses = l.filter((v) => v < 5).reduce((a, b) => a + b, 0);
    const hotels = l.filter((v) => v === 5).length;
    x.bank.houses = x.config.rules.houseSupply - houses;
    x.bank.hotels = x.config.rules.hotelSupply - hotels;
  });
}

describe("building", () => {
  it("needs the whole group, with no mortgaged lot", () => {
    let s = own(newGame(), "p1", "willow-walk", "ferry-road");
    expect(actError(s, "p1", { type: "build", tile: idx(s, "willow-walk") })).toBe(
      "INCOMPLETE_SET",
    );
    s = edit(riverside(), (x) => {
      x.properties[tileIndex(x, "ferry-road")]!.mortgaged = true;
    });
    expect(actError(s, "p1", { type: "build", tile: idx(s, "willow-walk") })).toBe(
      "ALREADY_MORTGAGED",
    );
  });

  it("builds a house: pays the house cost and takes one from the bank", () => {
    const s = riverside();
    const r = act(s, "p1", { type: "build", tile: idx(s, "willow-walk") });
    expect(levels(r.state)).toEqual([1, 0, 0]);
    expect(r.state.bank.houses).toBe(31);
    expect(player(r.state, "p1").cash).toBe(1500 - houseCost(s));
    expect(r.events).toContainEqual({
      type: "buildingChanged",
      tile: idx(s, "willow-walk"),
      from: 0,
      to: 1,
    });
  });

  it("enforces even building unless the rule is off", () => {
    let s = act(riverside(), "p1", { type: "build", tile: WILLOW }).state;
    expect(actError(s, "p1", { type: "build", tile: WILLOW })).toBe("UNEVEN_BUILD");
    expect(getLegalActions(s, "p1")).toContainEqual({ type: "build", tiles: [FERRY, BOATHOUSE] });
    s = act(riverside({ evenBuild: false }), "p1", { type: "build", tile: WILLOW }).state;
    expect(act(s, "p1", { type: "build", tile: WILLOW }).state.properties[WILLOW]!.buildings).toBe(
      2,
    );
  });

  it("a fifth level is a hotel: takes a hotel, returns four houses", () => {
    const s = setLevels(riverside(), [4, 4, 4]);
    const r = act(s, "p1", { type: "build", tile: WILLOW });
    expect(r.state.properties[WILLOW]!.buildings).toBe(5);
    expect(r.state.bank).toEqual({ houses: 32 - 12 + 4, hotels: 11 });
    expect(actError(r.state, "p1", { type: "build", tile: WILLOW })).toBe("MAX_LEVEL");
  });

  it("building shortage: no houses or hotels left means no building", () => {
    let s = edit(riverside(), (x) => {
      x.bank.houses = 0;
    });
    expect(actError(s, "p1", { type: "build", tile: WILLOW })).toBe("NO_BUILDINGS_LEFT");
    expect(getLegalActions(s, "p1").some((a) => a.type === "build")).toBe(false);

    s = edit(setLevels(riverside(), [4, 4, 4]), (x) => {
      x.bank.hotels = 0;
    });
    expect(actError(s, "p1", { type: "build", tile: WILLOW })).toBe("NO_BUILDINGS_LEFT");

    s = riverside({ limitedBuildings: false });
    expect(s.bank).toEqual({ houses: null, hotels: null });
    s = act(s, "p1", { type: "build", tile: WILLOW }).state;
    expect(s.bank).toEqual({ houses: null, hotels: null });
  });

  it("can't build without the cash", () => {
    const s = setCash(riverside(), "p1", 10);
    expect(actError(s, "p1", { type: "build", tile: WILLOW })).toBe("INSUFFICIENT_FUNDS");
  });
});

describe("selling buildings", () => {
  it("sells one level back at half price, evenly", () => {
    const s = setLevels(riverside(), [2, 2, 1]);
    expect(actError(s, "p1", { type: "sellBuilding", tile: BOATHOUSE })).toBe("UNEVEN_BUILD");
    const r = act(s, "p1", { type: "sellBuilding", tile: WILLOW });
    expect(levels(r.state)).toEqual([1, 2, 1]);
    expect(transfers(r.events)).toEqual([
      {
        type: "transfer",
        from: "bank",
        to: "p1",
        amount: Math.floor(houseCost(s) / 2),
        reason: "sellBuilding",
      },
    ]);
    expect(r.state.bank.houses).toBe(32 - 5 + 1);
  });

  it("a hotel breaks down into four houses when the bank has them", () => {
    const s = setLevels(riverside(), [5, 5, 5]);
    const r = act(s, "p1", { type: "sellBuilding", tile: WILLOW });
    expect(r.state.properties[WILLOW]!.buildings).toBe(4);
    expect(r.state.bank).toEqual({ houses: 28, hotels: 10 });
  });

  it("hotel break-down with too few houses in the bank drops to what the bank has", () => {
    const s = edit(setLevels(riverside(), [5, 5, 5]), (x) => {
      x.bank.houses = 2;
    });
    const r = act(s, "p1", { type: "sellBuilding", tile: WILLOW });
    expect(r.state.properties[WILLOW]!.buildings).toBe(2);
    expect(r.state.bank.houses).toBe(0);
    const g = getGroup(s.config.map, "riverside");
    expect(transfers(r.events)[0]?.amount).toBe(
      Math.floor(((g.hotelCost ?? g.houseCost) + 2 * g.houseCost) / 2),
    );
  });
});

describe("mortgages", () => {
  it("mortgaging pays half the price; no rent while mortgaged", () => {
    const s = riverside();
    const r = act(s, "p1", { type: "mortgage", tile: WILLOW });
    const tile = s.config.map.tiles[WILLOW]!;
    if (tile.kind !== "property") throw new Error("fixture");
    expect(player(r.state, "p1").cash).toBe(1500 + mortgageValue(tile));
    expect(r.state.properties[WILLOW]!.mortgaged).toBe(true);
    expect(actError(r.state, "p1", { type: "mortgage", tile: WILLOW })).toBe("ALREADY_MORTGAGED");
  });

  it("can't mortgage while the group has buildings", () => {
    const s = setLevels(riverside(), [1, 0, 0]);
    expect(actError(s, "p1", { type: "mortgage", tile: FERRY })).toBe("HAS_BUILDINGS");
  });

  it("unmortgaging costs the value plus interest, rounded up", () => {
    let s = act(riverside({ mortgageInterestPct: 15 }), "p1", {
      type: "mortgage",
      tile: WILLOW,
    }).state;
    const value = 37; // floor(75 / 2)
    const r = act(s, "p1", { type: "unmortgage", tile: WILLOW });
    expect(transfers(r.events)[0]).toMatchObject({
      from: "p1",
      to: "bank",
      amount: value + Math.ceil(value * 0.15),
    });
    s = setCash(s, "p1", 10);
    expect(actError(s, "p1", { type: "unmortgage", tile: WILLOW })).toBe("INSUFFICIENT_FUNDS");
    expect(actError(riverside(), "p1", { type: "unmortgage", tile: WILLOW })).toBe("NOT_MORTGAGED");
  });

  it("transit and utilities can be mortgaged", () => {
    const s = own(newGame(), "p1", "north-station", "power-works");
    for (const tile of [idx(s, "north-station"), idx(s, "power-works")]) {
      expect(act(s, "p1", { type: "mortgage", tile }).state.properties[tile]!.mortgaged).toBe(true);
    }
  });
});

describe("when assets can be managed", () => {
  it("only on your own turn, before or after rolling", () => {
    const s = riverside();
    expect(actError(own(s, "p2", "mill-lane"), "p2", { type: "mortgage", tile: 1 })).toBe(
      "WRONG_PHASE",
    );
    expect(actError(s, "p2", { type: "build", tile: WILLOW })).toBe("WRONG_PHASE");
  });

  it("during a buy decision you can raise cash but not build", () => {
    let s = own(
      newGame(),
      "p1",
      "willow-walk",
      "ferry-road",
      "boathouse-row",
      "mill-lane",
      "tanners-yard",
    );
    const works = idx(s, "power-works");
    s = setCash(placeAt(s, "p1", works - 3), "p1", 50);
    rigDice(1, 2); // -> Power Works, costs 130
    s = act(s, "p1", { type: "roll" }).state;
    expect(s.turn.phase.kind).toBe("buyDecision");
    expect(actError(s, "p1", { type: "build", tile: WILLOW })).toBe("WRONG_PHASE");
    s = act(s, "p1", { type: "mortgage", tile: WILLOW }).state;
    s = act(s, "p1", { type: "mortgage", tile: FERRY }).state;
    s = act(s, "p1", { type: "mortgage", tile: BOATHOUSE }).state;
    expect(act(s, "p1", { type: "buy" }).state.properties[works]!.owner).toBe("p1");
  });

  it("a debtor raises cash by selling and mortgaging, then pays", () => {
    let s = setLevels(riverside(), [1, 1, 1]);
    s = own(s, "p2", "spice-street", "cloth-hall", "corn-exchange");
    s = edit(s, (x) => {
      x.properties[tileIndex(x, "spice-street")]!.buildings = 4;
      x.bank.houses! -= 4;
    });
    s = setCash(placeAt(s, "p1", idx(s, "spice-street") - 2), "p1", 300);
    rigDice(1, 1); // -> Spice Street: 4-house rent 430
    s = act(s, "p1", { type: "roll" }).state;
    expect(s.turn.phase.kind).toBe("debt");
    const legal = getLegalActions(s, "p1").map((a) => a.type);
    expect(legal).toEqual(expect.arrayContaining(["declareBankruptcy", "sellBuilding"]));
    expect(legal).not.toContain("build");
    expect(actError(s, "p1", { type: "unmortgage", tile: WILLOW })).toBe("WRONG_PHASE");
    for (const tile of [WILLOW, FERRY, BOATHOUSE])
      s = act(s, "p1", { type: "sellBuilding", tile }).state;
    for (const tile of [WILLOW, FERRY, BOATHOUSE])
      s = act(s, "p1", { type: "mortgage", tile }).state;
    // 300 + 3 houses at 22 + mortgages 37 + 40 + 42 = 485
    expect(player(s, "p1").cash).toBe(485);
    s = act(s, "p1", { type: "payDebt" }).state;
    expect(player(s, "p1").cash).toBe(55);
    expect(s.turn.phase.kind).toBe("postRoll");
  });
});
