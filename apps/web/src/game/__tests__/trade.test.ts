import { estates } from "@game/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { termsText } from "../describe";
import { GameStore } from "../store";
import {
  bundleText,
  EMPTY_BUNDLE,
  isEmptyBundle,
  tradeNotes,
  tradeProblem,
  tradeTiles,
} from "../trade";

type State = estates.EstatesState;

function newState(): State {
  const config = estates.configFromPreset("classic", {
    mapId: "classic",
    tweaks: { randomizeTurnOrder: false },
  });
  const r = estates.setup({
    config,
    seed: "trade",
    seats: [
      { id: "p1", name: "Ana", isBot: false },
      { id: "p2", name: "Bilal", isBot: true },
    ],
  });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

function tileId(s: State, id: string): number {
  const i = s.config.map.tiles.findIndex((t) => "id" in t && t.id === id);
  if (i === -1) throw new Error(`No tile ${id}`);
  return i;
}

function own(s: State, owner: string, ...ids: string[]): State {
  const next = structuredClone(s);
  for (const id of ids) next.properties[tileId(s, id)]!.owner = owner;
  return next;
}

describe("trade helpers", () => {
  it("lists a player's lots and blocks the ones in a built set", () => {
    let s = own(newState(), "p1", "willow-walk", "ferry-road", "boathouse-row", "north-station");
    s.properties[tileId(s, "ferry-road")]!.buildings = 1;
    const tiles = tradeTiles(s, "p1");
    expect(tiles.map((t) => t.tile)).toEqual(
      ["willow-walk", "ferry-road", "boathouse-row", "north-station"]
        .map((id) => tileId(s, id))
        .sort((a, b) => a - b),
    );
    expect(tiles.find((t) => t.tile === tileId(s, "willow-walk"))?.blocked).toMatch(/buildings/);
    expect(tiles.find((t) => t.tile === tileId(s, "north-station"))?.blocked).toBeNull();
    s = own(s, "p2", "mill-lane");
    expect(tradeTiles(s, "p2")).toHaveLength(1);
  });

  it("describes bundles in plain words", () => {
    const s = newState();
    expect(bundleText(s, EMPTY_BUNDLE)).toBe("nothing");
    expect(isEmptyBundle(EMPTY_BUNDLE)).toBe(true);
    const text = bundleText(s, {
      cash: 120,
      tiles: [tileId(s, "mill-lane")],
      jailCards: [],
    });
    expect(text).toMatch(/Mill Lane and .*120/);
  });

  it("says which sets a trade completes, for whom", () => {
    const s = own(own(newState(), "p1", "willow-walk", "ferry-road"), "p2", "boathouse-row");
    const getIt = tradeNotes(
      s,
      "p1",
      "p2",
      { cash: 300, tiles: [], jailCards: [] },
      { cash: 0, tiles: [tileId(s, "boathouse-row")], jailCards: [] },
    );
    expect(getIt).toEqual([expect.objectContaining({ tone: "good" })]);
    expect(getIt[0]?.text).toMatch(/^Completes your /);
    // Seen from the other side, the same trade hands a set over.
    const giveIt = tradeNotes(
      s,
      "p2",
      "p1",
      { cash: 0, tiles: [tileId(s, "boathouse-row")], jailCards: [] },
      { cash: 300, tiles: [], jailCards: [] },
    );
    expect(giveIt).toEqual([expect.objectContaining({ tone: "warn" })]);
    expect(giveIt[0]?.text).toMatch(/^Completes Ana's /);
  });

  it("warns about interest on mortgaged lots", () => {
    const s = own(newState(), "p2", "mill-lane");
    s.properties[tileId(s, "mill-lane")]!.mortgaged = true;
    const notes = tradeNotes(s, "p1", "p2", EMPTY_BUNDLE, {
      cash: 0,
      tiles: [tileId(s, "mill-lane")],
      jailCards: [],
    });
    expect(notes.some((n) => n.tone === "info" && /interest/.test(n.text))).toBe(
      s.config.rules.mortgageTransferInterest,
    );
  });

  it("turns refusal codes into plain words", () => {
    expect(tradeProblem(null)).toBeNull();
    expect(tradeProblem("INSUFFICIENT_FUNDS")).toMatch(/Not enough cash/);
    expect(tradeProblem("SOMETHING_NEW")).toBe("That trade isn't possible.");
  });
});

describe("trading in a local game", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("a human proposes and the bot answers at once", () => {
    const config = estates.configFromPreset("classic", {
      mapId: "classic",
      tweaks: { randomizeTurnOrder: false },
    });
    const store = new GameStore(
      {
        setup: {
          config,
          seed: "trade-store",
          seats: [
            { id: "p1", name: "Ana", isBot: false },
            { id: "p2", name: "Bilal", isBot: true, botLevel: "hard" },
          ],
        },
      },
      { speed: "instant" },
    );
    store.start();
    const snap = store.getSnapshot();
    expect(snap.human?.actor).toBe("p1");
    const propose = snap.human?.legal.find((l) => l.type === "proposeTrade");
    expect(propose).toEqual({ type: "proposeTrade", partners: ["p2"] });
    // Nothing is owned yet, so the offers are cash only: the bot takes free cash and refuses to
    // give it away.
    const offer: estates.EstatesAction = {
      type: "proposeTrade",
      to: "p2",
      give: { cash: 10, tiles: [], jailCards: [] },
      receive: EMPTY_BUNDLE,
    };
    expect(store.check(offer)).toBeNull();
    expect(store.act(offer)).toBeNull();
    for (let i = 0; i < 20 && !store.getSnapshot().human; i++) vi.runOnlyPendingTimers();
    const log = store.actionLog.map((e) => `${e.actor}:${e.action.type}`);
    expect(log).toEqual(["p1:proposeTrade", "p2:acceptTrade"]);
    expect(store.getSnapshot().committed.players.find((p) => p.id === "p2")?.cash).toBe(
      config.rules.startingCash + 10,
    );
    // An offer to take cash for nothing is refused.
    expect(
      store.act({
        type: "proposeTrade",
        to: "p2",
        give: EMPTY_BUNDLE,
        receive: { cash: 10, tiles: [], jailCards: [] },
      }),
    ).toBeNull();
    for (let i = 0; i < 20 && !store.getSnapshot().human; i++) vi.runOnlyPendingTimers();
    expect(store.actionLog.at(-1)).toEqual({
      actor: "p2",
      action: { type: "rejectTrade", tradeId: 2 },
    });
    // Both offers are in the public trade history, with how they ended, and in the log in words.
    expect(
      store.getSnapshot().trades.map((t) => [t.id, t.from, t.to, t.give.cash, t.outcome]),
    ).toEqual([
      [1, "p1", "p2", 10, "accepted"],
      [2, "p1", "p2", 0, "rejected"],
    ]);
    const lines = store.getSnapshot().turns.flatMap((t) => t.lines.map((l) => l.text));
    expect(lines).toContain("Ana offered Bilal $10, asking nothing back.");
    expect(lines).toContain("Bilal accepted Ana's trade: $10, asking nothing back.");
    expect(lines).toContain("Ana offered Bilal nothing for $10.");
    // Undo or a reload rebuilds the same history from the log.
    const again = new GameStore(
      { setup: store.getSnapshot().setup, log: store.actionLog },
      { speed: "instant" },
    );
    expect(again.getSnapshot().trades).toEqual(store.getSnapshot().trades);
  });
});

describe("termsText", () => {
  it("says what the offering side gives and asks for", () => {
    const s = newState();
    const lot = (tiles: number[], cash = 0) => ({ cash, tiles, jailCards: [] });
    expect(termsText(s, { give: lot([1]), receive: lot([], 120) })).toBe(
      `${s.config.map.tiles[1]?.name} for $120`,
    );
  });
});
