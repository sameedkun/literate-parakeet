import { describe, expect, it } from "vitest";
import type { CardEffect } from "../maps/schema";
import type { EstatesState } from "../types/state";
import {
  act,
  actError,
  cardTiles,
  edit,
  firstTileOfKind,
  newGame,
  own,
  placeAt,
  player,
  rigDice,
  setCash,
  rollOnto,
  stackDeck,
  tileIndex,
  transfers,
} from "./helpers";
import { getLegalActions } from "../legal";
import { cardDefId, cardInstanceIds } from "../setup";

/** The deck is stacked and p1 rolls d1+d2 onto the card tile `onto` (without passing Start). */
function draw(
  s: EstatesState,
  onto: number,
  dice: [number, number],
  deck: string,
  ...cards: string[]
) {
  return rollOnto(stackDeck(s, deck, ...cards), "p1", onto, ...dice);
}
// Fortune tiles: 7, 22, 36. Community Fund tiles: 2, 17, 33.
const [FORTUNE_1, FORTUNE_2, FORTUNE_3] = cardTiles(newGame(), "fortune") as [
  number,
  number,
  number,
];
const [, FUND_2, FUND_3] = cardTiles(newGame(), "fund") as [number, number, number];

describe("card decks", () => {
  it("emits the card text and puts the card at the bottom", () => {
    const r = draw(newGame(), FORTUNE_1, [2, 3], "fortune", "lottery");
    expect(r.events).toContainEqual(
      expect.objectContaining({
        type: "cardDrawn",
        player: "p1",
        deck: "fortune",
        card: "lottery",
      }),
    );
    expect(r.state.decks.fortune!.drawPile.at(-1)).toBe("lottery");
    expect(r.state.decks.fortune!.drawPile).toHaveLength(16);
    expect(player(r.state, "p1").cash).toBe(1575);
  });

  it("cards with copies have numbered instances", () => {
    expect(cardInstanceIds([{ id: "a" }, { id: "b", copies: 2 }])).toEqual(["a", "b#1", "b#2"]);
    expect(cardDefId("b#2")).toBe("b");
    const pile = newGame().decks.fortune!.drawPile;
    expect(new Set(pile).size).toBe(pile.length);
  });

  it("moveTo advances, pays salary when passing Start, and resolves the tile", () => {
    const r = draw(newGame(), FORTUNE_3, [1, 2], "fortune", "to-library"); // 36 -> 18
    const library = tileIndex(r.state, "library-square");
    expect(player(r.state, "p1")).toMatchObject({ position: library, cash: 1700 });
    expect(r.state.turn.phase).toMatchObject({ kind: "buyDecision", tile: library });
  });

  it("advance to Start pays the salary once", () => {
    const r = draw(newGame(), FUND_3, [1, 2], "fund", "to-start"); // 33 -> 0
    expect(player(r.state, "p1")).toMatchObject({ position: 0, cash: 1700 });
  });

  it("moveBy backwards resolves the new tile without salary, even across Start", () => {
    // 17 -> 15 East Station, owned by p2: the rent shows the tile was resolved.
    const station = own(newGame(), "p2", "east-station");
    let r = draw(station, FUND_2, [1, 2], "fund", "misplaced-wallet");
    expect(player(r.state, "p1")).toMatchObject({
      position: tileIndex(station, "east-station"),
      cash: 1500 - 20,
    });
    expect(player(r.state, "p2").cash).toBe(1500 + 20);
    expect(transfers(r.events).filter((t) => t.reason === "salary")).toEqual([]);

    const s = edit(newGame(), (x) => {
      x.config = structuredClone(x.config);
      const card = x.config.map.decks[0]!.cards.find((c) => c.id === "detour")!;
      card.effect = { kind: "moveBy", steps: -(FORTUNE_1 + 3) };
    });
    r = draw(s, FORTUNE_1, [3, 4], "fortune", "detour"); // 7 -> 37, backwards past Start
    expect(r.events).toContainEqual(
      expect.objectContaining({
        type: "moved",
        from: FORTUNE_1,
        to: 37,
        via: "backward",
        passedGo: false,
      }),
    );
    expect(transfers(r.events).filter((t) => t.reason === "salary")).toEqual([]);
  });

  it("chained effects: a card that moves you onto Go To Jail jails you", () => {
    const s = edit(newGame(), (x) => {
      x.config = structuredClone(x.config);
      const card = x.config.map.decks[0]!.cards.find((c) => c.id === "to-lighthouse")!;
      card.effect = { kind: "moveTo", tile: firstTileOfKind(x, "goToJail"), collectGo: true };
    });
    const r = draw(s, FORTUNE_1, [2, 3], "fortune", "to-lighthouse"); // 7 -> 30
    expect(r.events).toContainEqual({ type: "jailed", player: "p1", reason: "tile" });
    expect(player(r.state, "p1")).toMatchObject({ position: 10, jail: { turnsServed: 0 } });
  });

  it("chained effects: moving onto another card tile draws again", () => {
    // No stock card moves from one card tile to another on the traditional layout, so the
    // tailwind is lengthened to carry p1 from the last Fortune tile, past Start, to the first.
    const steps = FORTUNE_1 + 40 - FORTUNE_3; // 36 -> 7
    let s = edit(newGame(), (x) => {
      x.config = structuredClone(x.config);
      const card = x.config.map.decks[0]!.cards.find((c) => c.id === "tailwind")!;
      card.effect = { kind: "moveBy", steps };
    });
    s = stackDeck(s, "fortune", "tailwind", "lottery");
    const r = rollOnto(s, "p1", FORTUNE_3, 1, 2);
    expect(
      r.events.filter((e) => e.type === "cardDrawn").map((e) => e.type === "cardDrawn" && e.card),
    ).toEqual(["tailwind", "lottery"]);
    expect(player(r.state, "p1")).toMatchObject({ position: FORTUNE_1, cash: 1500 + 200 + 75 });
  });

  it("nearest transit: double rent to the owner", () => {
    const s = own(newGame(), "p2", "east-station");
    const r = draw(s, FORTUNE_1, [2, 3], "fortune", "nearest-station"); // 7 -> 15
    expect(player(r.state, "p1").position).toBe(tileIndex(s, "east-station"));
    expect(transfers(r.events)).toContainEqual({
      type: "transfer",
      from: "p1",
      to: "p2",
      amount: 40,
      reason: "rent",
    });
  });

  it("nearest utility: rolls fresh dice and pays the fixed multiplier", () => {
    const s = own(newGame(), "p2", "water-works");
    // draw() queues the 1+2 that reaches the card after this fresh utility roll, so queue both
    // here in the order they are used instead: movement first, then the utility roll.
    rigDice(1, 2, 2, 3);
    const r = act(placeAt(stackDeck(s, "fortune", "nearest-utility"), "p1", FORTUNE_2 - 3), "p1", {
      type: "roll",
    }); // 22 -> 28
    expect(player(r.state, "p1").position).toBe(tileIndex(s, "water-works"));
    expect(transfers(r.events).find((t) => t.reason === "rent")?.amount).toBe(8 * (2 + 3));
  });

  it("nearest utility when unowned offers it for sale", () => {
    const r = draw(newGame(), FORTUNE_2, [2, 3], "fortune", "nearest-utility");
    expect(r.state.turn.phase).toMatchObject({
      kind: "buyDecision",
      tile: tileIndex(r.state, "water-works"),
    });
  });

  it("bank payments go to the bank, or to the pot with the jackpot", () => {
    let r = draw(newGame(), FORTUNE_1, [2, 3], "fortune", "speed-camera");
    expect(transfers(r.events)).toEqual([
      { type: "transfer", from: "p1", to: "bank", amount: 30, reason: "card" },
    ]);
    r = draw(
      newGame({ rules: { freeParkingJackpot: true } }),
      FORTUNE_1,
      [2, 3],
      "fortune",
      "speed-camera",
    );
    expect(r.state.pot).toBe(30);
  });

  it("pay each player: one payment per opponent; unaffordable opens one debt with several creditors", () => {
    let r = draw(newGame({ players: 3 }), FORTUNE_1, [2, 3], "fortune", "round-of-drinks");
    expect(player(r.state, "p1").cash).toBe(1450);
    expect(player(r.state, "p2").cash).toBe(1525);

    r = draw(
      setCash(newGame({ players: 3 }), "p1", 40),
      FORTUNE_1,
      [2, 3],
      "fortune",
      "round-of-drinks",
    );
    expect(r.state.turn.phase).toMatchObject({
      kind: "debt",
      debts: [
        {
          debtor: "p1",
          payments: [
            { to: "p2", amount: 25 },
            { to: "p3", amount: 25 },
          ],
        },
      ],
    });
  });

  it("collect from each player: a short opponent gets a debt; the turn resumes after it", () => {
    let s = setCash(newGame({ players: 3 }), "p3", 5);
    const r = draw(s, FUND_2, [1, 2], "fund", "potluck");
    s = r.state;
    expect(player(s, "p1").cash).toBe(1520);
    expect(s.turn.phase).toMatchObject({ kind: "debt", debts: [{ debtor: "p3" }] });
    expect(getLegalActions(s, "p1")).toEqual([]);
    expect(getLegalActions(s, "p3")).toEqual([
      { type: "declareBankruptcy" },
      { type: "proposeTrade", partners: ["p1", "p2"] },
    ]);
    s = act(setCash(s, "p3", 25), "p3", { type: "payDebt" }).state;
    expect(player(s, "p1").cash).toBe(1540);
    expect(s.turn).toMatchObject({ player: "p1", phase: { kind: "postRoll" } });
  });

  it("repairs charge per house and per hotel", () => {
    const s = edit(own(newGame(), "p1", "willow-walk", "ferry-road", "boathouse-row"), (x) => {
      x.properties[tileIndex(x, "willow-walk")]!.buildings = 2;
      x.properties[tileIndex(x, "ferry-road")]!.buildings = 2;
      x.properties[tileIndex(x, "boathouse-row")]!.buildings = 5;
    });
    const r = draw(s, FORTUNE_1, [2, 3], "fortune", "renovation");
    expect(transfers(r.events)).toEqual([
      { type: "transfer", from: "p1", to: "bank", amount: 4 * 30 + 90, reason: "card" },
    ]);
  });

  it("go to jail card", () => {
    const r = draw(newGame(), FORTUNE_1, [1, 1], "fortune", "arrested");
    expect(r.events).toContainEqual({ type: "jailed", player: "p1", reason: "card" });
    expect(r.state.turn.rollAgain).toBe(false);
  });
});

describe("get-out-of-jail cards", () => {
  it("are kept out of the deck until used, then go to the bottom", () => {
    let s = draw(newGame(), FORTUNE_1, [2, 3], "fortune", "pardon").state;
    expect(player(s, "p1").jailCards).toEqual([{ deck: "fortune", card: "pardon" }]);
    expect(s.decks.fortune!.drawPile).toHaveLength(15);
    expect(s.decks.fortune!.drawPile).not.toContain("pardon");

    s = act(s, "p1", { type: "endTurn" }).state;
    rigDice(4, 6); // just visiting Jail
    s = act(s, "p2", { type: "roll" }).state;
    s = act(s, "p2", { type: "endTurn" }).state;
    s = edit(s, (x) => {
      player(x, "p1").jail = { turnsServed: 0 };
      player(x, "p1").position = 10;
    });
    expect(getLegalActions(s, "p1")).toContainEqual({ type: "useJailCard", deck: "fortune" });
    expect(actError(s, "p1", { type: "useJailCard", deck: "fund" })).toBe("NO_JAIL_CARD");
    const r = act(s, "p1", { type: "useJailCard", deck: "fortune" });
    expect(r.events).toContainEqual({ type: "releasedFromJail", player: "p1", how: "card" });
    expect(player(r.state, "p1")).toMatchObject({ jail: null, jailCards: [] });
    expect(r.state.decks.fortune!.drawPile.at(-1)).toBe("pardon");
  });

  it("can't be used when not in jail", () => {
    const s = edit(newGame(), (x) => {
      player(x, "p1").jailCards = [{ deck: "fortune", card: "pardon" }];
      x.decks.fortune!.drawPile = x.decks.fortune!.drawPile.filter((c) => c !== "pardon");
    });
    expect(actError(s, "p1", { type: "useJailCard", deck: "fortune" })).toBe("WRONG_PHASE");
  });
});

describe.each(["classic", "pakistan", "japan"])("%s: cards on the traditional layout", (mapId) => {
  /** The deck a card tile draws from. */
  function deckOn(s: EstatesState, tile: number): string {
    const t = s.config.map.tiles[tile];
    if (t?.kind !== "card") throw new Error(`Tile ${tile} is not a card tile`);
    return t.deck;
  }
  /** The draw-pile instance of the first card in `deck` whose effect matches. */
  function cardWhere(s: EstatesState, deck: string, match: (e: CardEffect) => boolean): string {
    const def = s.config.map.decks.find((d) => d.id === deck)?.cards.find((c) => match(c.effect));
    const instance = s.decks[deck]?.drawPile.find((i) => cardDefId(i) === def?.id);
    if (!def || !instance) throw new Error(`No such card in ${deck}`);
    return instance;
  }
  const salaries = (r: { events: Parameters<typeof transfers>[0] }) =>
    transfers(r.events).filter((t) => t.reason === "salary");

  // Deck A (Fortune / Qismat) tiles and the tiles its "nearest" cards must reach.
  it.each([
    { from: 7, transit: 15, utility: 12, passesStart: false },
    { from: 22, transit: 25, utility: 28, passesStart: false },
    { from: 36, transit: 5, utility: 12, passesStart: true },
  ])(
    "nearest station and nearest utility from tile $from",
    ({ from, transit, utility, passesStart }) => {
      for (const [kind, to] of [
        ["transit", transit],
        ["utility", utility],
      ] as const) {
        const s = newGame({ mapId });
        const deck = deckOn(s, from);
        const card = cardWhere(s, deck, (e) => e.kind === "moveToNearest" && e.tileKind === kind);
        const r = draw(s, from, [2, 3], deck, card);
        const salary = s.config.rules.goSalary;
        expect(s.config.map.tiles[to]?.kind).toBe(kind);
        expect(player(r.state, "p1").position).toBe(to);
        expect(r.state.turn.phase).toMatchObject({ kind: "buyDecision", tile: to }); // unowned
        expect(salaries(r)).toEqual(
          passesStart
            ? [{ type: "transfer", from: "bank", to: "p1", amount: salary, reason: "salary" }]
            : [],
        );
        expect(player(r.state, "p1").cash).toBe(player(s, "p1").cash + (passesStart ? salary : 0));
      }
    },
  );

  it("move forward 4 from the last deck-A tile lands exactly on Start and pays the salary once", () => {
    const s = newGame({ mapId });
    const from = 36;
    const deck = deckOn(s, from);
    const card = cardWhere(s, deck, (e) => e.kind === "moveBy" && e.steps === 4);
    const r = draw(s, from, [2, 3], deck, card);
    expect(s.config.map.tiles[0]?.kind).toBe("go");
    expect(r.events).toContainEqual(
      expect.objectContaining({ type: "moved", from, to: 0, via: "forward", passedGo: true }),
    );
    expect(salaries(r)).toHaveLength(1);
    expect(salaries(r)[0]?.amount).toBe(s.config.rules.goSalary);
    expect(player(r.state, "p1")).toMatchObject({
      position: 0,
      cash: player(s, "p1").cash + s.config.rules.goSalary,
    });
    expect(r.state.turn.phase.kind).toBe("postRoll");
  });

  it("go back 2 from the first deck-B tile moves backwards exactly onto Start, without salary", () => {
    const s = newGame({ mapId });
    const from = 2;
    const deck = deckOn(s, from);
    const card = cardWhere(s, deck, (e) => e.kind === "moveBy" && e.steps === -2);
    const r = draw(s, from, [1, 1], deck, card); // from Start with a double: no salary on the way
    expect(r.events).toContainEqual(
      expect.objectContaining({ type: "moved", from, to: 0, via: "backward", passedGo: false }),
    );
    expect(salaries(r)).toEqual([]);
    expect(player(r.state, "p1")).toMatchObject({ position: 0, cash: player(s, "p1").cash });
    expect(r.state.turn.phase.kind).toBe("postRoll");
  });

  it("every moveTo card names its destination tile", () => {
    const map = newGame({ mapId }).config.map;
    const cards = map.decks.flatMap((d) => d.cards);
    const moveTo = cards.filter((c) => c.effect.kind === "moveTo");
    expect(moveTo.length).toBeGreaterThan(0);
    for (const c of moveTo) {
      if (c.effect.kind !== "moveTo") continue;
      const tile = map.tiles[c.effect.tile];
      expect(tile, c.id).toBeDefined();
      expect(c.text, c.id).toContain(tile!.name);
    }
  });
});
