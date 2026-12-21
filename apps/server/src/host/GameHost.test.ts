import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { applyPatch, gameStats } from "../protocol";
import { FakeScheduler } from "./fake-scheduler";
import { DEDUPE_WINDOW, GameHost, type HostUpdate, type Setup } from "./GameHost";

function makeSetup(opts: { bots: number; humans: number; tweaks?: estates.RuleOverrides }): Setup {
  const seats = [];
  for (let i = 0; i < opts.humans + opts.bots; i++) {
    seats.push({ id: `p${i + 1}`, name: `P${i + 1}`, isBot: i >= opts.humans });
  }
  return {
    config: estates.configFromPreset("classic", {
      tweaks: {
        randomizeTurnOrder: false,
        ...opts.tweaks,
        timers: { ...estates.ONLINE_TIMERS, ...opts.tweaks?.timers },
      },
    }),
    seed: "host-test",
    seats,
  };
}

function host(setup: Setup, sched = new FakeScheduler(), updates: HostUpdate[] = []) {
  const h = GameHost.start(setup, {
    scheduler: sched,
    botDelayMs: 100,
    onUpdate: (u) => updates.push(u),
    onError: (m) => {
      throw new Error(m);
    },
  });
  return { h, sched, updates };
}

describe("GameHost", () => {
  it("plays a bot-only game to the end, and the patches rebuild every view", () => {
    const setup = makeSetup({ humans: 0, bots: 3, tweaks: { turnLimit: 15 } });
    const { h, sched, updates } = host(setup);
    let view = structuredClone(h.view);
    let checked = 0;
    for (let i = 0; i < 20_000 && !h.result; i++) {
      sched.advance(100);
      while (checked < updates.length) {
        const u = updates[checked++]!;
        view = { ...applyPatch(view, u.patch), config: view.config };
        expect(u.seq).toBe(view.seq);
      }
    }
    expect(h.result).not.toBeNull();
    expect(view).toEqual(h.view);
    // The final update carries the end-of-game stats (I-021); earlier ones don't.
    const last = updates.at(-1)!;
    expect(last.stats).toEqual(gameStats(setup, h.record().log));
    expect(last.stats?.ranking).toHaveLength(3);
    expect(updates.slice(0, -1).some((u) => u.stats)).toBe(false);
    expect(h.stats).toBe(last.stats);
  });

  it("legal actions computed from the public view match the server's", () => {
    const setup = makeSetup({ humans: 0, bots: 4, tweaks: { turnLimit: 10 } });
    const { h, sched } = host(setup);
    for (let i = 0; i < 5_000 && !h.result; i++) {
      for (const seat of setup.seats) {
        const fromView = estates.getLegalActions(
          h.view as unknown as estates.EstatesState,
          seat.id,
        );
        expect(fromView).toEqual(estates.getLegalActions(h.engineState, seat.id));
      }
      sched.advance(100);
    }
  });

  it("applies a client's action once per id and refuses system actions", () => {
    const { h } = host(makeSetup({ humans: 2, bots: 0 }));
    const first = h.view.turn.player;
    const r1 = h.submit(first, "x1", { type: "roll" });
    expect(r1).toEqual({ ok: true });
    const seq = h.seq;
    expect(h.submit(first, "x1", { type: "roll" })).toEqual(r1);
    expect(h.seq).toBe(seq);
    const other = first === "p1" ? "p2" : "p1";
    expect(h.submit(other, "x2", { type: "endTurn" })).toMatchObject({ ok: false });
    expect(h.submit(first, "x3", { type: "timeout" })).toMatchObject({
      ok: false,
      error: { code: "SYSTEM_ONLY" },
    });
    expect(h.submit("system", "x4", { type: "timeout" })).toMatchObject({
      ok: false,
      error: { code: "NOT_SEATED" },
    });
    for (let i = 0; i < DEDUPE_WINDOW + 5; i++) h.submit(first, `junk${i}`, { type: "nope" });
    expect(h.seq).toBe(seq);
  });

  it("runs the turn clock once per turn and applies timeout when it passes", () => {
    const setup = makeSetup({ humans: 2, bots: 0, tweaks: { timers: { turnSeconds: 30 } } });
    const { h, sched, updates } = host(setup);
    const turn = h.clockList.find((c) => c.kind === "turn")!;
    expect(turn.endsAt).toBe(sched.now() + 30_000);
    sched.advance(10_000);
    h.submit(h.view.turn.player, "r", { type: "roll" });
    // Still the same turn (or a new one if the roll ended it): the deadline is never extended.
    const same = h.clockList.find((c) => c.clock === turn.clock);
    if (same) expect(same.endsAt).toBe(turn.endsAt);
    const before = updates.length;
    sched.advance(40_000);
    expect(updates.length).toBeGreaterThan(before);
  });

  it("pauses clocks and bots, and resumes with the time that was left", () => {
    const setup = makeSetup({ humans: 1, bots: 1, tweaks: { timers: { turnSeconds: 30 } } });
    const { h, sched } = host(setup);
    sched.advance(5_000);
    h.pause();
    const seq = h.seq;
    const paused = h.clockList[0]!;
    expect(paused.endsAt).toBeNull();
    const left = paused.remainingMs!;
    sched.advance(600_000);
    expect(h.seq).toBe(seq);
    h.resume();
    expect(h.clockList.find((c) => c.clock === paused.clock)?.endsAt).toBe(sched.now() + left);
  });

  it("hands a seat to the bot and back", () => {
    const setup = makeSetup({ humans: 2, bots: 0, tweaks: { timers: { turnSeconds: null } } });
    const { h, sched } = host(setup);
    sched.advance(10_000);
    const seq = h.seq;
    expect(seq).toBe(0); // nobody acts for humans
    h.setBot("p1", true);
    h.setBot("p2", true);
    sched.advance(5_000);
    expect(h.seq).toBeGreaterThan(seq);
    h.setBot("p1", false);
    h.setBot("p2", false);
    const stopped = h.seq;
    sched.advance(5_000);
    expect(h.seq).toBe(stopped);
  });

  it("restores a saved game by replaying its log, paused, with the clocks it had", () => {
    const setup = makeSetup({ humans: 1, bots: 2, tweaks: { timers: { turnSeconds: 60 } } });
    const { h, sched } = host(setup);
    for (let i = 0; i < 30; i++) {
      sched.advance(100);
      const me = estates.getLegalActions(h.engineState, "p1");
      if (me.some((a) => a.type === "roll")) h.submit("p1", `r${i}`, { type: "roll" });
      else if (me.some((a) => a.type === "endTurn")) h.submit("p1", `e${i}`, { type: "endTurn" });
    }
    const savedAt = sched.now();
    const record = JSON.parse(JSON.stringify(h.record()));
    const restored = GameHost.restore(record, savedAt, { scheduler: sched, botDelayMs: 100 });
    expect(restored.isPaused).toBe(true);
    expect(restored.view).toEqual(h.view);
    const original = h.clockList.find((c) => c.endsAt !== null)!;
    const again = restored.clockList.find((c) => c.clock === original.clock)!;
    expect(again.remainingMs).toBe(original.endsAt! - savedAt);
  });

  it("a restored game's bots play on exactly as in the uninterrupted game (I-014)", () => {
    // One person (played here like a bot would) and two bots: the bots ration their offers to
    // the person, which needs their memory of earlier offers.
    const setup = { ...makeSetup({ humans: 1, bots: 2 }), seed: "restore-1" };
    const person = new Map([["p1", estates.newBotMemory()]]);
    const run = (h: GameHost, sched: FakeScheduler, until: number) => {
      for (let i = 0; i < 50_000 && !h.result && h.record().log.length < until; i++) {
        const legal = estates.getLegalActions(h.engineState, "p1");
        if (legal.length > 0 && !h.isPaused) {
          const s = h.engineState;
          const memory = person.get("p1")!;
          const action = estates.chooseAction(estates.playerView(s, "p1"), legal, "p1", memory);
          if (h.submit("p1", `a${h.seq}`, action).ok) {
            person.set("p1", estates.observeBotMemory(memory, s, { actor: "p1", action }));
            continue;
          }
        }
        sched.advance(100);
      }
    };
    const a = host(setup);
    run(a.h, a.sched, 1500);
    const full = a.h.record().log;
    // Cut right after the person turned down a bot's offer.
    const cut = full.findIndex(
      (e, i) => e.actor === "p1" && e.action.type === "rejectTrade" && i > 0,
    );
    expect(cut).toBeGreaterThan(0);
    const record = { ...JSON.parse(JSON.stringify(a.h.record())), log: full.slice(0, cut + 1) };
    person.set("p1", estates.botMemoriesFromLog(setup, record.log).get("p1")!);
    const sched = new FakeScheduler();
    const restored = GameHost.restore(record, sched.now(), { scheduler: sched, botDelayMs: 100 });
    restored.resume();
    run(restored, sched, full.length);
    expect(restored.record().log).toEqual(full);
  });

  it("keeps the last turns' events for a joining client's log, also after a restore (I-020)", () => {
    const setup = makeSetup({ humans: 0, bots: 3 });
    const { h, sched, updates } = host(setup);
    for (let i = 0; i < 2_000 && h.view.round < 15; i++) sched.advance(100);
    const recent = h.recentEvents;
    const turns = recent.filter((e) => e.type === "turnStarted");
    expect(recent[0]?.type).toBe("turnStarted");
    expect(turns.length).toBeGreaterThan(1);
    expect(turns.length).toBeLessThanOrEqual(10);
    // Exactly the tail of what the clients were sent.
    const sent = updates.flatMap((u) => u.events);
    expect(sent.slice(sent.length - recent.length)).toEqual(recent);

    const restored = GameHost.restore(JSON.parse(JSON.stringify(h.record())), sched.now(), {
      scheduler: sched,
      botDelayMs: 100,
    });
    expect(restored.recentEvents).toEqual(recent);
  });
  it("ends the game on request with the standings, and the log still replays", () => {
    const setup = makeSetup({ humans: 1, bots: 2 });
    let finished = 0;
    const sched = new FakeScheduler();
    const h = GameHost.start(setup, {
      scheduler: sched,
      botDelayMs: 100,
      onFinished: () => finished++,
    });
    expect(h.endNow()).toEqual({ ok: true });
    expect(h.result?.ranking).toHaveLength(3);
    expect(finished).toBe(1);
    expect(h.stats?.ranking).toHaveLength(3);
    expect(h.endNow().ok).toBe(false); // already over
    const replay = estates.replay(setup, h.record().log);
    expect(replay.failure).toBeNull();
    expect(replay.final.result).toEqual(h.result);
  });

  it("a paused game's bots don't act, however long it stays paused", () => {
    const setup = makeSetup({ humans: 0, bots: 3 });
    const { h, sched, updates } = host(setup);
    sched.advance(1_000);
    const before = updates.length;
    expect(before).toBeGreaterThan(0);
    h.pause();
    sched.advance(60 * 60_000);
    expect(updates.length).toBe(before);
    h.resume();
    sched.advance(1_000);
    expect(updates.length).toBeGreaterThan(before);
  });
});
