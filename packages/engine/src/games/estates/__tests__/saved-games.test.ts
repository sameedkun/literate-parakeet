import { describe, expect, it } from "vitest";
import type { ActionEnvelope, GameSetup } from "../../../core/game-module";
import { applyAction } from "../apply";
import { chooseAction } from "../bot/heuristic";
import {
  botMemoriesFromLog,
  initialBotMemories,
  observeBotMemory,
  type BotMemory,
} from "../bot/memory";
import { configFromPreset } from "../config/presets";
import { getLegalActions } from "../legal";
import { pending } from "../pending";
import { ENGINE_VERSION, replaySummary, restoreSavedGame, type SavedGame } from "../saved-game";
import { setup as setupGame } from "../setup";
import type { EstatesAction } from "../types/actions";
import type { EstatesState, GameConfig } from "../types/state";
import { playerView } from "../view";

type Envelope = ActionEnvelope<EstatesAction>;
type Fixture = SavedGame & { description: string; expected: ReturnType<typeof replaySummary> };

const fixtures = import.meta.glob<Fixture>("../../../../fixtures/saved-games/*.json", {
  eager: true,
  import: "default",
});

/** Plays `n` actions with the bots, keeping their memories as the app's host does. */
function play(
  state: EstatesState,
  memories: Map<string, BotMemory>,
  n: number,
): { log: Envelope[]; state: EstatesState } {
  const log: Envelope[] = [];
  let s = state;
  for (let i = 0; i < n && !s.result; i++) {
    const who = pending(s)!;
    const actor = who.actors[1] ?? who.actors[0]!;
    const memory = memories.get(actor)!;
    const action = chooseAction(playerView(s, actor), getLegalActions(s, actor), actor, memory);
    const r = applyAction(s, { actor, action });
    if (!r.ok) throw new Error(r.error.code);
    memories.set(actor, observeBotMemory(memory, s, { actor, action }));
    log.push({ actor, action });
    s = r.value.state;
  }
  return { log, state: s };
}

function restore(saved: SavedGame): EstatesState {
  const r = restoreSavedGame(saved);
  if (!r.ok) throw new Error(r.message);
  return r.state;
}

describe("saved-game compatibility fixtures", () => {
  const entries = Object.entries(fixtures);

  it("has fixtures, including at least one for the current engine version", () => {
    expect(entries.length).toBeGreaterThanOrEqual(3);
    expect(entries.some(([, f]) => f.engineVersion === ENGINE_VERSION)).toBe(true);
  });

  for (const [file, fixture] of entries) {
    const name = file.split("/").at(-1);
    if (fixture.engineVersion === ENGINE_VERSION) {
      it(`${name} replays to the recorded game`, () => {
        expect(replaySummary(restore(fixture))).toEqual(fixture.expected);
      });
    } else {
      it(`${name} (engine ${fixture.engineVersion}) is refused, not misplayed`, () => {
        const r = restoreSavedGame(fixture);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.reason).toBe("version");
      });
    }
  }

  it("refuses a log that doesn't replay, saying where", () => {
    const fixture = Object.values(fixtures).find((f) => f.engineVersion === ENGINE_VERSION)!;
    const log = [...fixture.log];
    log.splice(5, 0, { actor: "p1", action: { type: "buy" } });
    const r = restoreSavedGame({ ...fixture, log });
    expect(r).toMatchObject({ ok: false, reason: "replay", atAction: 5 });
  });
});

describe("bot memory derived from the action log (I-014)", () => {
  function humanGame(seed: string, humans: number): GameSetup<GameConfig> {
    return {
      config: configFromPreset("classic", { mapId: "classic" }),
      seed,
      seats: [0, 1, 2, 3].map((i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, isBot: i >= humans })),
    };
  }

  it("rebuilding from the log gives the memories the bots kept while playing", () => {
    for (const seed of ["mem-a", "mem-b", "mem-c"]) {
      const setup = humanGame(seed, 1);
      const created = setupGame(setup);
      if (!created.ok) throw new Error(created.error.message);
      const memories = initialBotMemories(setup);
      const { log } = play(created.value, memories, 400);
      expect(botMemoriesFromLog(setup, log)).toEqual(memories);
    }
  });

  it("a restored game's bots make the same moves as the uninterrupted game", () => {
    const setup = humanGame("mem-restore", 2);
    const created = setupGame(setup);
    if (!created.ok) throw new Error(created.error.message);
    const full = play(created.value, initialBotMemories(setup), 700).log;
    for (const cut of [1, 57, 230, 480]) {
      const saved = full.slice(0, cut);
      const state = restore({ engineVersion: ENGINE_VERSION, setup, log: saved });
      const resumed = play(state, botMemoriesFromLog(setup, saved), full.length - cut).log;
      expect([...saved, ...resumed]).toEqual(full);
    }
  });

  it("a refused trade offer is not repeated after restoring a save", () => {
    const fixture = Object.entries(fixtures).find(([f]) =>
      f.endsWith("v1-classic-3p-refused-offer.json"),
    )![1];
    const offer = fixture.log.at(-2)!;
    expect(offer.action.type).toBe("proposeTrade");
    expect(fixture.log.at(-1)).toMatchObject({ actor: "p1", action: { type: "rejectTrade" } });
    const sameOffer = (e: Envelope) => JSON.stringify(e) === JSON.stringify(offer);

    const state = restore(fixture);
    const resumed = play(state, botMemoriesFromLog(fixture.setup, fixture.log), 400).log;
    expect(resumed.some(sameOffer)).toBe(false);

    // Without the memory (as if it had been lost with the page), the bot repeats the offer:
    // the check above is not passing by accident.
    const forgetful = play(state, initialBotMemories(fixture.setup), 400).log;
    expect(forgetful.some(sameOffer)).toBe(true);
  });
});
