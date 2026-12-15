import { estates, type ActionEnvelope } from "@game/engine";
import { describe, expect, it } from "vitest";
import refusedOffer from "../../../../../packages/engine/fixtures/saved-games/v1-classic-3p-refused-offer.json";
import {
  Autosaver,
  describeSave,
  memoryStorage,
  saveRecord,
  type SaveRecord,
} from "../../app/saves";
import { GameStore } from "../store";

type Envelope = ActionEnvelope<estates.EstatesAction>;

function humanSetup(seed: string, humans = 1, players = 3) {
  return {
    config: estates.configFromPreset("classic", { mapId: "classic" }),
    seed,
    seats: Array.from({ length: players }, (_, i) => ({
      id: `p${i + 1}`,
      name: `P${i + 1}`,
      isBot: i >= humans,
    })),
  };
}

const sameAction = (a: Envelope) => (b: Envelope) => JSON.stringify(a) === JSON.stringify(b);

describe("continuing a saved game", () => {
  it("rebuilds the board and the log, and plays on exactly as the uninterrupted game", () => {
    const setup = humanSetup("continue", 2, 4);
    const full = new GameStore({ setup }, { speed: "instant" });
    full.runSync(500);
    const log = full.actionLog;
    for (const cut of [0, 1, 123, 320]) {
      const restored = new GameStore({ setup, log: log.slice(0, cut) }, { speed: "instant" });
      const partial = new GameStore({ setup }, { speed: "instant" });
      partial.runSync(cut);
      // Same position, and the same "What happened" lines as if it had been played here.
      expect(restored.getSnapshot().committed).toEqual(partial.getSnapshot().committed);
      const lines = (s: GameStore) =>
        s.getSnapshot().turns.map((t) => [t.round, t.player, t.lines.map((l) => l.text)]);
      expect(lines(restored)).toEqual(lines(partial));
      expect(restored.getSnapshot().actions).toBe(cut);
      restored.runSync(log.length - cut);
      expect(restored.actionLog).toEqual(log);
    }
  });

  it("a bot doesn't repeat a trade offer the person refused before the save (I-014)", () => {
    const fixture = refusedOffer as unknown as estates.SavedGame;
    const offer = fixture.log.at(-2)!;
    expect(offer.action.type).toBe("proposeTrade");
    const store = new GameStore({ setup: fixture.setup, log: fixture.log }, { speed: "instant" });
    store.runSync(400);
    const after = store.actionLog.slice(fixture.log.length);
    expect(after.length).toBeGreaterThan(100);
    expect(after.some(sameAction(offer))).toBe(false);
  });

  it("stops with a message, instead of misplaying, when a log doesn't replay", () => {
    const setup = humanSetup("broken");
    const store = new GameStore(
      { setup, log: [{ actor: "p2", action: { type: "endTurn" } }] },
      { speed: "instant" },
    );
    expect(store.getSnapshot().error).toMatch(/doesn't replay/);
  });
});

describe("undo", () => {
  /** Plays (humans too, as bots) until p1 is to act and could mortgage something. */
  function untilP1CanMortgage(store: GameStore) {
    for (let i = 0; i < 3000; i++) {
      const h = store.getSnapshot().human;
      const m = h?.actor === "p1" && h.legal.find((a) => a.type === "mortgage");
      if (m && m.type === "mortgage" && m.tiles.length > 0) return m.tiles[0]!;
      store.runSync(1);
    }
    throw new Error("p1 never could mortgage");
  }

  it("takes back the person's latest mortgage, and only that", () => {
    const store = new GameStore({ setup: humanSetup("undo") }, { speed: "instant" });
    const tile = untilP1CanMortgage(store);
    const before = store.getSnapshot();
    // The board animates by changing the shown state in place, so keep a copy.
    const position = structuredClone(before.committed);
    expect(before.undo).toBeNull();
    expect(store.act({ type: "mortgage", tile }, "p1")).toBeNull();
    store.skip();
    const after = store.getSnapshot();
    expect(after.committed.properties[tile]?.mortgaged).toBe(true);
    expect(after.undo).toMatchObject({ actor: "p1", action: { type: "mortgage", tile } });

    expect(store.undo()).toBe(true);
    const undone = store.getSnapshot();
    expect(undone.committed).toEqual(position);
    expect(store.actionLog).toHaveLength(before.actions);
    expect(undone.human?.actor).toBe("p1");
    expect(undone.undo).toBeNull();
    expect(store.undo()).toBe(false);
  });

  it("is not offered after a roll, or once anyone else has acted", () => {
    const store = new GameStore({ setup: humanSetup("undo-roll") }, { speed: "instant" });
    for (let i = 0; i < 400; i++) {
      const snap = store.getSnapshot();
      const last = store.actionLog.at(-1);
      if (snap.undo) {
        expect(last?.actor).toBe(snap.human?.actor);
        expect(["build", "sellBuilding", "mortgage", "unmortgage"]).toContain(last?.action.type);
      }
      if (last && !["build", "sellBuilding", "mortgage", "unmortgage"].includes(last.action.type))
        expect(snap.undo).toBeNull();
      store.runSync(1);
    }
  });
});

describe("autosave", () => {
  const record = (n: number): SaveRecord =>
    saveRecord(
      humanSetup("autosave"),
      new Array(n).fill({ actor: "p1", action: { type: "roll" } }),
      {},
      n,
    );

  it("writes the newest game, never overlapping writes", async () => {
    const storage = memoryStorage();
    let writes = 0;
    let inFlight = 0;
    const save = storage.save.bind(storage);
    storage.save = async (r) => {
      inFlight += 1;
      expect(inFlight).toBe(1);
      writes += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      await save(r);
      inFlight -= 1;
    };
    let n = 0;
    const saver = new Autosaver(storage, () => record(n));
    for (n = 1; n <= 10; n++) saver.request();
    n = 10;
    await saver.flush();
    expect(storage.record?.log).toHaveLength(10);
    expect(writes).toBeLessThanOrEqual(2);
  });

  it("deletes the save when the game ends, even with a write in flight", async () => {
    const storage = memoryStorage();
    const saver = new Autosaver(storage, () => record(3));
    saver.request();
    await saver.clear();
    expect(storage.record).toBeNull();
  });

  it("reports when storage is blocked", async () => {
    const errors: unknown[] = [];
    const blocked = { ...memoryStorage(), save: () => Promise.reject(new Error("blocked")) };
    const saver = new Autosaver(
      blocked,
      () => record(1),
      (e) => errors.push(e),
    );
    saver.request();
    await saver.flush();
    expect(errors).toHaveLength(1);
  });

  it("can't continue a save from another engine version", () => {
    const info = describeSave({ ...record(0), engineVersion: estates.ENGINE_VERSION + 1 });
    expect(info.ok).toBe(false);
    expect(describeSave(record(0))).toMatchObject({ ok: true, round: 1, players: "P1 and 2 bots" });
  });
});
