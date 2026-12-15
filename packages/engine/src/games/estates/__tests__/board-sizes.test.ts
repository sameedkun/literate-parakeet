import { describe, expect, it } from "vitest";
import { configFromPreset } from "../config/presets";
import { BUILT_IN_MAPS, parseMap, type MapDefinition, type TileDef } from "../maps";
import { runBotGame } from "../sim/run-game";
import { seats } from "./helpers";

/** Card targets would point at the wrong tiles on a resized board; use relative moves instead. */
function relativeDecks(map: MapDefinition): MapDefinition["decks"] {
  return map.decks.map((d) => ({
    ...d,
    cards: d.cards.map((c) =>
      c.effect.kind === "moveTo" ? { ...c, effect: { kind: "moveBy", steps: 3 } } : c,
    ),
  }));
}

/** 32 tiles: drop three card tiles, one tax tile and one lot from four 3-lot groups. */
function board32(): MapDefinition {
  const classic = BUILT_IN_MAPS.classic!;
  const lots = new Set(["ferry-road", "cloth-hall", "library-square", "curtain-lane"]);
  const cardTiles = classic.tiles.flatMap((t, i) => (t.kind === "card" ? [i] : []));
  const drop = new Set([
    ...cardTiles.slice(0, 3), // both decks keep at least one tile
    classic.tiles.findLastIndex((t) => t.kind === "tax"),
    ...classic.tiles.flatMap((t, i) => ("id" in t && lots.has(t.id) ? [i] : [])),
  ]);
  expect(drop.size).toBe(8);
  return {
    ...classic,
    id: "small",
    tiles: classic.tiles.filter((_, i) => !drop.has(i)),
    decks: relativeDecks(classic),
  };
}

/** 48 tiles: a fourth lot for four groups, plus two tax and two card tiles. */
function board48(): MapDefinition {
  const classic = BUILT_IN_MAPS.classic!;
  const extraLot = (group: string, id: string, price: number): TileDef => ({
    kind: "property",
    id,
    name: id,
    group,
    price,
    rent: [price / 10, price / 2, price, price * 2, price * 3, price * 4].map(Math.round) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ],
  });
  const tiles = [...classic.tiles];
  // Insert from the back so earlier indices stay put while inserting.
  tiles.splice(35, 0, extraLot("gardens", "gardens-4", 340), {
    kind: "tax",
    name: "Levy",
    amount: 50,
  });
  tiles.splice(25, 0, extraLot("theatre", "theatre-4", 200), {
    kind: "card",
    name: "Fortune",
    deck: "fortune",
  });
  tiles.splice(15, 0, extraLot("market", "market-4", 120), {
    kind: "card",
    name: "Fund",
    deck: "fund",
  });
  tiles.splice(5, 0, extraLot("riverside", "riverside-4", 90), {
    kind: "tax",
    name: "Toll",
    amount: 30,
  });
  return { ...classic, id: "large", tiles, decks: relativeDecks(classic) };
}

describe("32- and 48-tile boards", { timeout: 60_000 }, () => {
  it.each([
    ["32", board32],
    ["48", board48],
  ] as const)(
    "%s-tile board is valid and plays bot games to the end with every check",
    (size, build) => {
      const map = build();
      expect(map.tiles).toHaveLength(Number(size));
      const parsed = parseMap(map);
      expect(parsed.ok ? [] : parsed.error).toEqual([]);
      for (let i = 0; i < 7; i++) {
        const config = { ...configFromPreset("classic"), map };
        const r = runBotGame(
          { config, seed: `board-${size}-${i}`, seats: seats(2 + i) },
          { checkLegalActions: true },
        );
        expect(r.failure, `board ${size}, ${2 + i} players`).toBeNull();
        expect(r.final.result).not.toBeNull();
      }
    },
  );
});
