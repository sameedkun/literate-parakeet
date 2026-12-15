import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { stepsFor } from "../animation";
import { describeAction, describeEvent } from "../describe";
import { applyEvent, cloneForDisplay } from "../display";
import { stackTokens } from "../stacking";
import { GameStore, setupFor, type GameParams } from "../store";

const params = (over: Partial<GameParams> = {}): GameParams => ({
  seed: "ui-test",
  players: 4,
  mapId: "classic",
  presetId: "classic",
  ...over,
});

/** Plays a bot game with the engine directly, returning each action's before/after/events. */
function* actions(p: GameParams, max = 3000) {
  const created = estates.setup(setupFor(p));
  if (!created.ok) throw new Error(created.error.message);
  let s = created.value;
  const memory = new Map(s.players.map((pl) => [pl.id, estates.newBotMemory()]));
  for (let i = 0; i < max && !s.result; i++) {
    const who = estates.pending(s);
    if (!who) return;
    const actor = (who.actors[1] ?? who.actors[0]) as string;
    const action = estates.chooseAction(
      estates.playerView(s, actor),
      estates.getLegalActions(s, actor),
      actor,
      memory.get(actor),
    );
    const r = estates.applyAction(s, { actor, action });
    if (!r.ok) throw new Error(r.error.message);
    yield { before: s, after: r.value.state, events: r.value.events, actor, action };
    s = r.value.state;
  }
}

describe("display reducer", () => {
  it("replaying an action's events reaches the engine's positions, cash, ownership and buildings", () => {
    for (const variant of [
      params(),
      params({ players: 7, mapId: "pakistan", presetId: "quick" }),
    ]) {
      for (const { before, after, events } of actions(variant)) {
        const d = cloneForDisplay(before);
        for (const e of events) applyEvent(d, e);
        expect(d.players.map((p) => [p.position, p.cash, p.status, p.jail === null])).toEqual(
          after.players.map((p) => [p.position, p.cash, p.status, p.jail === null]),
        );
        expect(d.properties).toEqual(after.properties);
        expect(d.pot).toBe(after.pot);
      }
    }
  });
});

describe("plain-language text", () => {
  it("describes every event and action of whole games without gaps", () => {
    for (const variant of [
      params({ players: 6 }),
      params({ players: 3, mapId: "pakistan", presetId: "quick" }),
    ]) {
      for (const { before, events, actor, action } of actions(variant)) {
        const label = describeAction(before, actor, action);
        expect(label).not.toMatch(/undefined|NaN|\[object/);
        const d = cloneForDisplay(before);
        for (const e of events) {
          const line = describeEvent(d, e);
          if (line) expect(line.text, JSON.stringify(e)).not.toMatch(/undefined|NaN|\[object/);
          applyEvent(d, e);
        }
      }
    }
  });

  it("formats money with the map's currency and thousands separators", () => {
    const s = estates.setup(setupFor(params({ mapId: "pakistan" })));
    if (!s.ok) throw new Error("setup");
    const line = describeEvent(s.value, {
      type: "transfer",
      from: "bank",
      to: "p1",
      amount: 1500,
      reason: "salary",
    });
    expect(line?.text).toBe("Ali collected ₨1,500.");
  });
});

describe("animation steps", () => {
  const moved = {
    type: "moved",
    player: "p1",
    from: 38,
    to: 3,
    via: "forward",
    passedGo: true,
  } as const;

  it("a forward move hops over every tile in between, then lands", () => {
    const steps = stepsFor([moved], { boardSize: 40, speed: "normal", reducedMotion: false });
    expect(
      steps.filter((s) => s.kind === "hop").map((s) => (s.kind === "hop" ? s.tile : -1)),
    ).toEqual([39, 0, 1, 2]);
    expect(steps.at(-1)).toMatchObject({ kind: "event", event: moved });
  });

  it("long moves are capped in total time; reduced motion jumps; instant has no delays", () => {
    const long = { ...moved, from: 0, to: 39, passedGo: false };
    const total = stepsFor([long], { boardSize: 40, speed: "normal", reducedMotion: false }).reduce(
      (t, s) => t + s.ms,
      0,
    );
    expect(total).toBeLessThanOrEqual(1400 + 160 + 40);
    expect(stepsFor([long], { boardSize: 40, speed: "normal", reducedMotion: true })).toHaveLength(
      1,
    );
    expect(
      stepsFor([long], { boardSize: 40, speed: "instant", reducedMotion: false }).every(
        (s) => s.ms === 0,
      ),
    ).toBe(true);
  });
});

describe("token stacking", () => {
  it("shows up to three tokens with the current player first, then +N", () => {
    expect(stackTokens(["a", "b"], "b")).toEqual({
      shown: [
        { player: "b", index: 0 },
        { player: "a", index: 1 },
      ],
      extra: 0,
    });
    const many = stackTokens(["a", "b", "c", "d", "e", "f"], "e");
    expect(many.shown.map((t) => t.player)).toEqual(["e", "a", "b"]);
    expect(many.extra).toBe(3);
  });
});

describe("game store", () => {
  it("plays a bot-only game to the end; the board ends on the engine's state; the log is plain text", () => {
    const store = new GameStore(params({ players: 3 }), { speed: "instant" });
    store.runSync(5000);
    const snap = store.getSnapshot();
    expect(snap.error).toBeNull();
    expect(snap.committed.result).not.toBeNull();
    expect(snap.display).toBe(snap.committed);
    expect(snap.log[0]?.kind).toBe("result");
    // The action log replays to the same final state.
    const replayed = estates.replay(snap.setup, [...store.actionLog]);
    expect(replayed.failure).toBeNull();
    expect(replayed.final).toEqual(snap.committed);
  });
});
