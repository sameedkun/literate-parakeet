import { estates } from "@game/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameStore, type HandoverMode } from "../store";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A game with the given seats (true = human), in seat order, at instant speed. */
function game(humans: boolean[], mode: HandoverMode = "turnChanges", seed = "humans") {
  const config = estates.configFromPreset("classic", {
    mapId: "classic",
    tweaks: { randomizeTurnOrder: false },
  });
  const seats = humans.map((h, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, isBot: !h }));
  const store = new GameStore(
    { setup: { config, seed, seats } },
    { speed: "instant", handoverMode: mode },
  );
  store.start();
  return store;
}

const memory = new Map<string, estates.BotMemory>();

/** Lets the queue and bots run until a human is to act (or the game ends). */
function settle(store: GameStore) {
  for (let i = 0; i < 50; i++) {
    vi.runOnlyPendingTimers();
    const snap = store.getSnapshot();
    if (snap.human || snap.awaitingContinue || snap.committed.result) return;
  }
}

/** The human acts as the bot would (so the game stays sensible). */
function playHuman(store: GameStore) {
  const snap = store.getSnapshot();
  if (snap.awaitingContinue) return store.continueCard();
  if (snap.handover) store.confirmHandover();
  const h = store.getSnapshot().human;
  if (!h) return;
  if (!memory.has(h.actor)) memory.set(h.actor, estates.newBotMemory());
  const s = store.getSnapshot().committed;
  const action = estates.chooseAction(
    estates.playerView(s, h.actor),
    h.legal,
    h.actor,
    memory.get(h.actor),
  );
  expect(store.act(action)).toBeNull();
  memory.set(
    h.actor,
    estates.observeBotMemory(memory.get(h.actor)!, s, { actor: h.actor, action }),
  );
}

describe("human players", () => {
  it("the game waits for a human, and their action is played", () => {
    const store = game([true, false]);
    const snap = store.getSnapshot();
    expect(snap.human?.actor).toBe("p1");
    expect(snap.human?.legal.some((l) => l.type === "roll")).toBe(true);
    // Nothing happens while the human thinks.
    vi.advanceTimersByTime(10_000);
    expect(store.actionLog).toHaveLength(0);
    expect(store.act({ type: "roll" })).toBeNull();
    expect(store.actionLog).toEqual([{ actor: "p1", action: { type: "roll" } }]);
    // A refused action changes nothing and says why.
    settle(store);
    expect(store.act({ type: "bid", amount: 1 })).not.toBeNull();
  });

  it("one human: no handover screen", () => {
    const store = game([true, false, false]);
    for (let i = 0; i < 200 && !store.getSnapshot().committed.result; i++) {
      settle(store);
      expect(store.getSnapshot().handover).toBeNull();
      playHuman(store);
    }
  });

  it("two humans: a new human turn needs a handover; auction bids get the banner instead", () => {
    const store = game([true, true]);
    expect(store.getSnapshot().handover).toBe("p1");
    let turnHandovers = 0;
    let auctionTurnsWithoutHandover = 0;
    for (let i = 0; i < 400 && !store.getSnapshot().committed.result; i++) {
      settle(store);
      const snap = store.getSnapshot();
      if (snap.human && snap.human.actor !== snap.atDevice) {
        if (snap.committed.turn.phase.kind === "auction") {
          expect(snap.handover).toBeNull();
          auctionTurnsWithoutHandover++;
        } else {
          expect(snap.handover).toBe(snap.human.actor);
          turnHandovers++;
        }
      }
      playHuman(store);
    }
    expect(turnHandovers).toBeGreaterThan(3);
    expect(auctionTurnsWithoutHandover).toBeGreaterThan(0);
  });

  it("every change: auction bids by another human also get the full handover", () => {
    const store = game([true, true], "everyChange");
    let auctionHandovers = 0;
    for (let i = 0; i < 400 && !store.getSnapshot().committed.result; i++) {
      settle(store);
      const snap = store.getSnapshot();
      if (snap.human && snap.human.actor !== snap.atDevice) {
        expect(snap.handover).toBe(snap.human.actor);
        if (snap.committed.turn.phase.kind === "auction") auctionHandovers++;
      }
      playHuman(store);
    }
    expect(auctionHandovers).toBeGreaterThan(0);
  });

  it("never: no handover screen at all", () => {
    const store = game([true, true], "never");
    for (let i = 0; i < 200 && !store.getSnapshot().committed.result; i++) {
      settle(store);
      expect(store.getSnapshot().handover).toBeNull();
      playHuman(store);
    }
  });

  it("a human's card stays up until they tap Continue", () => {
    const store = game([true, false], "turnChanges", "cards");
    let cards = 0;
    for (let i = 0; i < 600 && cards < 3 && !store.getSnapshot().committed.result; i++) {
      settle(store);
      const snap = store.getSnapshot();
      if (snap.awaitingContinue) {
        expect(snap.card?.player).toBe("p1");
        const actions = store.actionLog.length;
        vi.advanceTimersByTime(60_000);
        // Still waiting: nothing moved on.
        expect(store.getSnapshot().awaitingContinue).toBe(true);
        expect(store.actionLog).toHaveLength(actions);
        store.continueCard();
        expect(store.getSnapshot().card).toBeNull();
        cards++;
        continue;
      }
      playHuman(store);
    }
    expect(cards).toBeGreaterThan(0);
  });
});
