import { estates, type ActionEnvelope, type GameSetup } from "@game/engine";

type State = estates.EstatesState;
type Action = estates.EstatesAction;
type Event = estates.EstatesEvent;

export interface Frame {
  state: State;
  /** The action that produced this frame (none for the starting position). */
  entry: ActionEnvelope<Action> | null;
  events: Event[];
  violations: string[];
}

export interface Timeline {
  setup: GameSetup<estates.GameConfig>;
  frames: Frame[];
  /** Why the game stopped early (bot error, invariant, cap), if it did. */
  failure: string | null;
}

export interface GameParams {
  seed: string;
  players: number;
  mapId: string;
  presetId: string;
}

export function setupFor(p: GameParams): GameSetup<estates.GameConfig> {
  return {
    config: estates.configFromPreset(p.presetId, { mapId: p.mapId }),
    seed: p.seed,
    seats: Array.from({ length: p.players }, (_, i) => ({
      id: `p${i + 1}`,
      name: `Bot ${i + 1}`,
      isBot: true,
    })),
  };
}

/** Replays a log into frames, checking invariants at every step. */
export function buildTimeline(
  setup: GameSetup<estates.GameConfig>,
  log: readonly ActionEnvelope<Action>[],
  failure: string | null = null,
): Timeline {
  const created = estates.setup(setup);
  if (!created.ok) throw new Error(created.error.message);
  const frames: Frame[] = [{ state: created.value, entry: null, events: [], violations: [] }];
  let state = created.value;
  for (const entry of log) {
    const r = estates.applyAction(state, entry);
    if (!r.ok) {
      return {
        setup,
        frames,
        failure: `Replay stopped: ${entry.actor} ${entry.action.type} → ${r.error.code}`,
      };
    }
    frames.push({
      state: r.value.state,
      entry,
      events: r.value.events,
      violations: estates.checkInvariants(state, r.value.state, r.value.events),
    });
    state = r.value.state;
  }
  return { setup, frames, failure };
}

/** Plays a seeded bot-vs-bot game in the browser and returns its frames. */
export function botGameTimeline(p: GameParams): Timeline {
  const r = estates.runBotGame(setupFor(p), { maxRounds: 1000 });
  return buildTimeline(r.setup, r.log, r.failure?.message ?? null);
}

/** Loads a simulator failure file ({ setup, log, failure }). */
export function timelineFromFile(json: unknown): Timeline {
  const data = json as {
    setup?: GameSetup<estates.GameConfig>;
    log?: ActionEnvelope<Action>[];
    failure?: { message?: string };
  };
  if (!data.setup || !Array.isArray(data.log))
    throw new Error("Not a simulation file: expected { setup, log }");
  return buildTimeline(data.setup, data.log, data.failure?.message ?? null);
}
