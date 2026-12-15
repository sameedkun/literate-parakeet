import { describe, expect, it } from "vitest";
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
  stackDeck,
  tileIndex,
  transfers,
} from "./helpers";
import { getLegalActions } from "../legal";
import { cardDefId, cardInstanceIds } from "../setup";

/** p1 stands on `from`, the deck is stacked, and p1 rolls d1+d2 onto a card tile. */
function draw(
  s: EstatesState,
  from: number,
  dice: [number, number],
  deck: string,
  ...cards: string[]
) {
  s = stackDeck(placeAt(s, "p1", from), deck, ...cards);
  rigDice(...dice);
  return act(s, "p1", { type: "roll" });
}
// Fortune tiles: 2, 15, 38. Community Fund tiles: 9, 22, 33.

describe("card decks", () => {
  it("emits the card text and puts the card at the bottom", () => {
    const r = draw(newGame(), 10, [2, 3], "fortune", "lottery");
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
    const r = draw(newGame(), 35, [1, 2], "fortune", "to-library"); // 38 -> 17
    expect(player(r.state, "p1")).toMatchObject({ position: 17, cash: 1700 });
    expect(r.state.turn.phase).toMatchObject({ kind: "buyDecision", tile: 17 });
  });

  it("advance to Start pays the salary once", () => {
    const r = draw(newGame(), 30, [1, 2], "fund", "to-start"); // 33 -> 0
    expect(player(r.state, "p1")).toMatchObject({ position: 0, cash: 1700 });
  });

  it("moveBy backwards resolves the new tile without salary, even across Start", () => {
    let r = draw(newGame(), 6, [1, 2], "fund", "misplaced-wallet"); // 9 -> 7 City Levy
    expect(player(r.state, "p1")).toMatchObject({ position: 7, cash: 1500 - 160 });

    const s = edit(newGame(), (x) => {
      x.config = structuredClone(x.config);
      const card = x.config.map.decks[0]!.cards.find((c) => c.id === "detour")!;
      card.effect = { kind: "moveBy", steps: -5 };
    });
    r = draw(s, 0, [1, 1], "fortune", "detour"); // 2 -> 37, backwards past Start
    expect(r.events).toContainEqual(
      expect.objectContaining({ type: "moved", from: 2, to: 37, via: "backward", passedGo: false }),
    );
    expect(transfers(r.events).filter((t) => t.reason === "salary")).toEqual([]);
  });

  it("chained effects: a card that moves you onto Go To Jail jails you", () => {
    const s = edit(newGame(), (x) => {
      x.config = structuredClone(x.config);
      const card = x.config.map.decks[0]!.cards.find((c) => c.id === "to-lighthouse")!;
      card.effect = { kind: "moveTo", tile: 30, collectGo: true };
    });
    const r = draw(s, 10, [2, 3], "fortune", "to-lighthouse"); // 15 -> 30
    expect(r.events).toContainEqual({ type: "jailed", player: "p1", reason: "tile" });
    expect(player(r.state, "p1")).toMatchObject({ position: 10, jail: { turnsServed: 0 } });
  });

  it("chained effects: moving onto another card tile draws again", () => {
    const s = stackDeck(newGame(), "fortune", "tailwind", "lottery");
    rigDice(1, 2);
    const r = act(placeAt(s, "p1", 35), "p1", { type: "roll" }); // 38 -> +4 -> 2 (Fortune again)
    expect(
      r.events.filter((e) => e.type === "cardDrawn").map((e) => e.type === "cardDrawn" && e.card),
    ).toEqual(["tailwind", "lottery"]);
    expect(player(r.state, "p1")).toMatchObject({ position: 2, cash: 1500 + 200 + 75 });
  });

  it("nearest transit: double rent to the owner", () => {
    const s = own(newGame(), "p2", "east-station");
    const r = draw(s, 10, [2, 3], "fortune", "nearest-station"); // 15 -> 18
    expect(player(r.state, "p1").position).toBe(18);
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
    rigDice(2, 3); // the fresh roll for the utility, after the 2+3 that reaches the card
    const r = draw(s, 10, [2, 3], "fortune", "nearest-utility"); // 15 -> 27
    expect(player(r.state, "p1").position).toBe(27);
    expect(transfers(r.events).find((t) => t.reason === "rent")?.amount).toBe(8 * (2 + 3));
  });

  it("nearest utility when unowned offers it for sale", () => {
    const r = draw(newGame(), 10, [2, 3], "fortune", "nearest-utility");
    expect(r.state.turn.phase).toMatchObject({ kind: "buyDecision", tile: 27 });
  });

  it("bank payments go to the bank, or to the pot with the jackpot", () => {
    let r = draw(newGame(), 10, [2, 3], "fortune", "speed-camera");
    expect(transfers(r.events)).toEqual([
      { type: "transfer", from: "p1", to: "bank", amount: 30, reason: "card" },
    ]);
    r = draw(
      newGame({ rules: { freeParkingJackpot: true } }),
      10,
      [2, 3],
      "fortune",
      "speed-camera",
    );
    expect(r.state.pot).toBe(30);
  });

  it("pay each player: one payment per opponent; unaffordable opens one debt with several creditors", () => {
    let r = draw(newGame({ players: 3 }), 10, [2, 3], "fortune", "round-of-drinks");
    expect(player(r.state, "p1").cash).toBe(1450);
    expect(player(r.state, "p2").cash).toBe(1525);

    r = draw(setCash(newGame({ players: 3 }), "p1", 40), 10, [2, 3], "fortune", "round-of-drinks");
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
    const r = draw(s, 19, [1, 2], "fund", "potluck"); // 22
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
    const r = draw(s, 10, [2, 3], "fortune", "renovation");
    expect(transfers(r.events)).toEqual([
      { type: "transfer", from: "p1", to: "bank", amount: 4 * 30 + 90, reason: "card" },
    ]);
  });

  it("go to jail card", () => {
    const r = draw(newGame(), 0, [1, 1], "fortune", "arrested");
    expect(r.events).toContainEqual({ type: "jailed", player: "p1", reason: "card" });
    expect(r.state.turn.rollAgain).toBe(false);
  });
});

describe("get-out-of-jail cards", () => {
  it("are kept out of the deck until used, then go to the bottom", () => {
    let s = draw(newGame(), 10, [2, 3], "fortune", "pardon").state;
    expect(player(s, "p1").jailCards).toEqual([{ deck: "fortune", card: "pardon" }]);
    expect(s.decks.fortune!.drawPile).toHaveLength(15);
    expect(s.decks.fortune!.drawPile).not.toContain("pardon");

    s = act(s, "p1", { type: "endTurn" }).state;
    rigDice(3, 4);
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
