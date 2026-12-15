import { estates } from "@game/engine";

/** Pieces each seat plays with (index = seat). */
export const PIECES = [
  "kite",
  "cup",
  "balloon",
  "plane",
  "crown",
  "anchor",
  "rocket",
  "star",
] as const;
export type Piece = (typeof PIECES)[number];

export const SEATS = ["Ali", "Sara", "Bilal", "Hina", "Omar", "Zara"];

export interface Fixture {
  state: estates.EstatesState;
  /** The tile the current player landed on (buy decision). */
  buyTile: number;
  /** Tile with four tokens on it. */
  crowdTile: number;
  log: { round: number; player: string; lines: string[] }[];
}

/**
 * A frozen mid-game position for design mockups, built from the real engine so every number
 * is consistent: round 14 of a 6-player game, Hina deciding whether to buy.
 */
/** The fixture is hand-placed: a missing tile or deck is a bug in it, so fail loudly. */
function need<T>(x: T | undefined, what: string): T {
  if (x === undefined) throw new Error(`design fixture: no ${what}`);
  return x;
}

export function buildFixture(mapId: string): Fixture {
  const config = estates.configFromPreset("classic", {
    mapId,
    tweaks: { randomizeTurnOrder: false },
  });
  const seats = SEATS.map((name, i) => ({ id: `p${i + 1}`, name, isBot: false }));
  const created = estates.setup({ config, seed: "design", seats });
  if (!created.ok) throw new Error(created.error.message);
  const s = structuredClone(created.value) as estates.EstatesState;
  const map = s.config.map;
  const group = (i: number) => estates.groupTileIndices(map, need(map.groups[i], "group").id);
  const kind = (k: string) => map.tiles.flatMap((t, i) => (t.kind === k ? [i] : []));
  const own = (tile: number, owner: string, buildings = 0, mortgaged = false) => {
    const ps = s.properties[tile];
    if (ps) Object.assign(ps, { owner, buildings, mortgaged });
  };
  const [p1, p2, p3, p4, p5, p6] = s.players;
  if (!p1 || !p2 || !p3 || !p4 || !p5 || !p6) throw new Error("fixture needs 6 players");

  // Sara has a full second group with houses; Omar the top group with a hotel.
  const second = group(1);
  second.forEach((t, i) => own(t, p2.id, i === second.length - 1 ? 3 : 2));
  const top = group(map.groups.length - 1);
  top.forEach((t, i) => own(t, p5.id, i === top.length - 1 ? 5 : 4));
  // Scattered ownership elsewhere.
  group(0).forEach((t) => own(t, p1.id));
  const third = group(2);
  own(need(third[0], "lot"), p3.id);
  own(need(third[1], "lot"), p3.id);
  group(4).forEach((t) => own(t, p4.id));
  const sixth = group(5);
  own(need(sixth[0], "lot"), p6.id);
  own(need(sixth[2], "lot"), p6.id);
  const transit = kind("transit");
  own(need(transit[0], "station"), p6.id);
  own(need(transit[1], "station"), p3.id, 0, true); // mortgaged station
  own(need(transit[2], "station"), p1.id);
  own(need(kind("utility")[0], "utility"), p3.id);

  // Ali is in jail; four players crowd onto the third station; Hina is at a buy decision.
  const jail = map.tiles.findIndex((t) => t.kind === "jail");
  const crowdTile = need(transit[2], "station");
  const fourth = group(3);
  const buyTile = need(fourth[1], "lot");
  Object.assign(p1, { position: jail, jail: { turnsServed: 1 }, cash: 340 });
  Object.assign(p2, { position: crowdTile, cash: 610 });
  Object.assign(p3, { position: crowdTile, cash: 1180 });
  Object.assign(p4, { position: buyTile, cash: 905 });
  Object.assign(p5, { position: crowdTile, cash: 455 });
  Object.assign(p6, { position: crowdTile, cash: 1320 });
  const deckId = need(map.decks[0], "deck").id;
  const deck = need(s.decks[deckId], "deck state");
  p3.jailCards = [{ deck: deckId, card: need(deck.drawPile.shift(), "card") }];

  const houses = Object.values(s.properties).reduce(
    (n, ps) => n + (ps.buildings < 5 ? ps.buildings : 0),
    0,
  );
  const hotels = Object.values(s.properties).filter((ps) => ps.buildings === 5).length;
  s.bank = { houses: 32 - houses, hotels: 12 - hotels };
  s.round = 14;
  s.seq = 512;
  s.turn = {
    player: p4.id,
    doublesThisTurn: 0,
    lastRoll: { dice: [3, 4] },
    rollAgain: false,
    offers: {},
    phase: { kind: "buyDecision", tile: buyTile, resume: { kind: "postRoll" } },
  };

  const name = (i: number) => map.tiles[i]?.name ?? "";
  const cur = map.currency.symbol;
  const log = [
    {
      round: 14,
      player: p4.name,
      lines: [`${p4.name} rolled 3 and 4.`, `${p4.name} moved to ${name(buyTile)}.`],
    },
    {
      round: 14,
      player: p3.name,
      lines: [
        `${p3.name} rolled 5 and 5. Doubles.`,
        `${p3.name} moved to ${name(crowdTile)}.`,
        `${p3.name} paid ${p1.name} ${cur}90 rent.`,
      ],
    },
    {
      round: 14,
      player: p2.name,
      lines: [
        `${p2.name} built a house on ${name(need(second.at(-1), "lot"))}.`,
        `${p2.name} rolled 6 and 2.`,
        `${p2.name} moved to ${name(crowdTile)}.`,
      ],
    },
    {
      round: 14,
      player: p1.name,
      lines: [`${p1.name} tried for doubles and stays in jail.`],
    },
  ];
  return { state: s, buyTile, crowdTile, log };
}
