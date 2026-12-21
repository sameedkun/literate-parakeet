import { estates } from "@game/engine";
import { diff, type GameSnapshot, type GameUpdate } from "@game/server/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPEED_FACTOR } from "../../game/animation";
import { LAG_BUDGET_MS, OnlineGameStore } from "../game-store";

type State = estates.EstatesState;
type Action = estates.EstatesAction;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/**
 * A stand-in for the server's GameHost: the engine's state, the same view for everyone, and a
 * JSON Patch between consecutive views (map left out), as in proposal 0004 §2.
 */
class FakeServer {
  state: State;
  seq = 0;
  private view: estates.EstatesView;
  private readonly memories = new Map<string, estates.BotMemory>();

  constructor(seed = "online") {
    const config = estates.configFromPreset("classic", {
      mapId: "classic",
      tweaks: { randomizeTurnOrder: false },
    });
    const setup = {
      config,
      seed,
      seats: [
        { id: "p1", name: "Ann", isBot: false },
        { id: "p2", name: "Bob", isBot: false },
        { id: "p3", name: "Ali", isBot: true },
      ],
    };
    const created = estates.setup(setup);
    if (!created.ok) throw new Error(created.error.message);
    this.state = created.value;
    this.view = estates.playerView(this.state, null);
    for (const s of setup.seats) this.memories.set(s.id, estates.newBotMemory());
  }

  snapshot(you: string | null): GameSnapshot {
    return { seq: this.seq, view: structuredClone(this.view), you, serverNow: 0 };
  }

  apply(actor: string, action: Action): GameUpdate {
    const before = this.state;
    const r = estates.applyAction(before, { actor, action });
    if (!r.ok) throw new Error(r.error.message);
    this.memories.set(
      actor,
      estates.observeBotMemory(this.memories.get(actor)!, before, { actor, action }),
    );
    this.state = r.value.state;
    const view = estates.playerView(this.state, null);
    const patch = diff(this.view, view, ["config"]);
    this.view = view;
    this.seq += 1;
    return { seq: this.seq, events: r.value.events, patch };
  }

  /** Whoever the game waits on acts as the bot would. */
  step(): GameUpdate | null {
    if (this.state.result) return null;
    const who = estates.pending(this.state);
    const actor = who?.actors[1] ?? who?.actors[0];
    if (!actor) return null;
    const legal = estates.getLegalActions(this.state, actor);
    const action = estates.chooseAction(
      estates.playerView(this.state, actor),
      legal,
      actor,
      this.memories.get(actor),
    );
    return this.apply(actor, action);
  }
}

/** The view part of a state, without the map, for comparing. */
function core(s: object) {
  const { config: _config, ...rest } = s as { config: unknown };
  return rest;
}

function drain(store: OnlineGameStore) {
  for (let i = 0; i < 200; i++) {
    store.skip();
    vi.runOnlyPendingTimers();
    if (!store.getSnapshot().animating) return;
  }
}

describe("online game store", () => {
  it("follows the server's updates and ends up with the server's view", () => {
    const server = new FakeServer();
    const sent: { id: string; action: Action }[] = [];
    const store = new OnlineGameStore(server.snapshot("p2"), (id, action) =>
      sent.push({ id, action }),
    );
    store.start();
    for (let i = 0; i < 150; i++) {
      const u = server.step();
      if (!u) break;
      expect(store.receiveUpdate(u)).toBe(true);
      if (i % 7 === 0) vi.runOnlyPendingTimers(); // some updates arrive mid-animation
    }
    drain(store);
    const snap = store.getSnapshot();
    expect(core(snap.committed)).toEqual(core(estates.playerView(server.state, null)));
    expect(snap.display).toBe(snap.committed);
    expect(snap.committed.config.map.id).toBe("classic");
    expect(sent).toHaveLength(0);
  });

  it("offers this player's legal moves, and sends the move instead of applying it", () => {
    const server = new FakeServer();
    const sent: { id: string; action: Action }[] = [];
    const store = new OnlineGameStore(server.snapshot("p1"), (id, action) =>
      sent.push({ id, action }),
    );
    store.start();
    drain(store);
    const human = store.getSnapshot().human;
    expect(human?.actor).toBe("p1");
    expect(human?.legal).toEqual(estates.getLegalActions(server.state, "p1"));

    const before = store.getSnapshot().committed;
    expect(store.act({ type: "roll" })).toBeNull();
    expect(sent).toEqual([{ id: expect.any(String), action: { type: "roll" } }]);
    // Nothing changes until the server answers; the buttons are gone meanwhile.
    expect(store.getSnapshot().committed).toBe(before);
    expect(store.getSnapshot().human).toBeNull();

    // Someone else's move can't be sent from here.
    expect(store.act({ type: "roll" }, "p2")).toBe("NOT_YOUR_TURN");
    expect(sent).toHaveLength(1);
  });

  it("gives the buttons back when the server refuses a move", () => {
    const server = new FakeServer();
    const sent: string[] = [];
    const store = new OnlineGameStore(server.snapshot("p1"), (id) => sent.push(id));
    store.start();
    drain(store);
    store.act({ type: "roll" });
    expect(store.getSnapshot().human).toBeNull();
    store.onResult("some-other-id", false);
    expect(store.getSnapshot().human).toBeNull();
    store.onResult(sent[0]!, false);
    expect(store.getSnapshot().human?.actor).toBe("p1");
  });

  it("reports a missed update, and a snapshot puts it right", () => {
    const server = new FakeServer();
    const store = new OnlineGameStore(server.snapshot("p2"), () => {});
    store.start();
    const first = server.step()!;
    server.step();
    const third = server.step()!;
    expect(store.receiveUpdate(first)).toBe(true);
    drain(store);
    expect(store.receiveUpdate(third)).toBe(false);
    store.receiveSnapshot(server.snapshot("p2"));
    expect(store.sequence).toBe(server.seq);
    expect(core(store.getSnapshot().committed)).toEqual(
      core(estates.playerView(server.state, null)),
    );
    expect(store.getSnapshot().animating).toBe(false);
    // The log keeps what was seen before the snapshot.
    expect(store.getSnapshot().turns[0]?.lines.length).toBeGreaterThan(0);
  });

  it("hides the moves while the connection is down", () => {
    const server = new FakeServer();
    const store = new OnlineGameStore(server.snapshot("p1"), () => {});
    store.start();
    drain(store);
    expect(store.getSnapshot().human).not.toBeNull();
    store.setConnected(false);
    expect(store.getSnapshot().human).toBeNull();
    store.setConnected(true);
    expect(store.getSnapshot().human?.actor).toBe("p1");
  });

  it("never runs bots or offers undo, and only its own player counts as human", () => {
    const server = new FakeServer();
    const store = new OnlineGameStore(server.snapshot("p2"), () => {});
    const before = store.getSnapshot().committed;
    store.start();
    for (let i = 0; i < 20; i++) vi.runOnlyPendingTimers();
    // p1 is to roll: a local game would play it as a bot; this store waits for the server.
    expect(store.getSnapshot().committed).toBe(before);
    expect(store.getSnapshot().human).toBeNull();
    expect(store.isHuman("p1")).toBe(false);
    expect(store.isHuman("p2")).toBe(true);
    expect(store.undo()).toBe(false);
    expect(store.getSnapshot().handover).toBeNull();
  });

  it("lets an animation finish when the next update arrives, unless the screen falls behind", () => {
    const server = new FakeServer();
    const store = new OnlineGameStore(server.snapshot(null), () => {}, { speed: "relaxed" });
    store.start();
    // p1 rolls and walks: mid-walk, the next update arrives.
    const roll = server.step()!;
    expect(roll.events.some((e) => e.type === "moved")).toBe(true);
    store.receiveUpdate(roll);
    vi.advanceTimersByTime(300);
    const mover = () => store.getSnapshot().display.players.find((p) => p.id === "p1")!.position;
    const walking = mover();
    store.receiveUpdate(server.step()!);
    // The walk carries on from where it was (it used to jump to the end at once).
    expect(mover()).toBe(walking);
    expect(store.getSnapshot().animating).toBe(true);

    // Many quick updates: the oldest steps are cut so the screen stays at most the budget behind.
    for (let i = 0; i < 40; i++) {
      const u = server.step();
      if (u) store.receiveUpdate(u);
    }
    // The queue holds at most the budget, plus the rest of the step on screen (a card at most).
    vi.advanceTimersByTime((LAG_BUDGET_MS + 2200) * SPEED_FACTOR.relaxed + 100);
    const snap = store.getSnapshot();
    expect(snap.animating).toBe(false);
    expect(snap.display).toBe(snap.committed);
    expect(core(snap.committed)).toEqual(core(estates.playerView(server.state, null)));
  });

  it("a screen that joins mid-game fills its log from the snapshot's recent events (I-020)", () => {
    const server = new FakeServer();
    const events: estates.EstatesEvent[] = [];
    for (let i = 0; i < 25; i++) events.push(...server.step()!.events);
    const recent = events.slice(events.findIndex((e) => e.type === "turnStarted"));
    const store = new OnlineGameStore({ ...server.snapshot("p2"), recent }, () => {});
    const turns = store.getSnapshot().turns;
    expect(turns.length).toBe(recent.filter((e) => e.type === "turnStarted").length);
    expect(turns[0]?.round).toBe(server.state.round); // newest first, as the log shows it
    expect(turns.some((t) => t.lines.some((l) => /rolled/.test(l.text)))).toBe(true);

    // A screen that already has a log keeps it on a resync.
    const seen = turns.map((t) => t.id);
    store.receiveSnapshot({ ...server.snapshot("p2"), recent: [] });
    expect(store.getSnapshot().turns.map((t) => t.id)).toEqual(seen);
  });

  it("keeps the end-of-game stats the server sends with the last update (I-021)", () => {
    const server = new FakeServer();
    const store = new OnlineGameStore(server.snapshot(null), () => {});
    const u = server.step()!;
    expect(store.finalStats).toBeNull();
    const stats = {
      ranking: [
        {
          id: "p1",
          name: "Ann",
          netWorth: 1500,
          outRound: null,
          rentCollected: 30,
          rentPaid: 0,
          jailTurns: 0,
        },
      ],
      topEarner: { tile: 1, rent: 30 },
      bankruptcies: 0,
    };
    store.receiveUpdate({ ...u, stats });
    expect(store.finalStats).toEqual(stats);
    // A resync without stats keeps them; a reload gets them in the snapshot.
    store.receiveSnapshot(server.snapshot(null));
    expect(store.finalStats).toEqual(stats);
    expect(new OnlineGameStore({ ...server.snapshot(null), stats }, () => {}).finalStats).toEqual(
      stats,
    );
  });
});

describe("public trades online", () => {
  it("builds the trade history from updates, and takes the server's on a snapshot", () => {
    const server = new FakeServer("trades");
    const store = new OnlineGameStore(server.snapshot("p2"), () => {});
    const offer: Action = {
      type: "proposeTrade",
      to: "p2",
      give: { cash: 20, tiles: [], jailCards: [] },
      receive: { cash: 0, tiles: [], jailCards: [] },
    };
    expect(store.receiveUpdate(server.apply("p1", offer))).toBe(true);
    expect(store.getSnapshot().trades).toEqual([
      expect.objectContaining({ id: 1, from: "p1", to: "p2", outcome: "open", round: 1 }),
    ]);
    expect(store.receiveUpdate(server.apply("p2", { type: "rejectTrade", tradeId: 1 }))).toBe(true);
    expect(store.getSnapshot().trades[0]?.outcome).toBe("rejected");

    // A rejoin: the snapshot's history replaces what this screen had.
    const history = store.getSnapshot().trades;
    const fresh = new OnlineGameStore({ ...server.snapshot("p3"), trades: history }, () => {});
    expect(fresh.getSnapshot().trades).toEqual(history);
    // An older server without the field: the screen keeps its own.
    store.receiveSnapshot(server.snapshot("p2"));
    expect(store.getSnapshot().trades).toEqual(history);
  });
});
