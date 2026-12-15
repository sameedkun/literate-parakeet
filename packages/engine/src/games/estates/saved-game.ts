/**
 * Saved games: a game is stored as `{ engineVersion, setup, log }` and restored by replaying the
 * log (the engine is deterministic), so nothing else about a game needs saving.
 */
import type { ActionEnvelope, GameSetup } from "../../core/game-module";
import { applyAction } from "./apply";
import { setup as setupGame } from "./setup";
import type { EstatesAction } from "./types/actions";
import type { EstatesState, GameConfig } from "./types/state";

/**
 * Bumped only deliberately, when replay semantics change so that an older log no longer replays
 * to the same game (a rule fix, a new RNG draw, a changed action). The PR that bumps it says what
 * old saves will do. Adding fields, events or actions that old logs never use is not a bump.
 */
export const ENGINE_VERSION = 1;

export interface SavedGame {
  engineVersion: number;
  setup: GameSetup<GameConfig>;
  log: ActionEnvelope<EstatesAction>[];
}

export type RestoreResult =
  | { ok: true; state: EstatesState }
  | { ok: false; reason: "version" | "replay"; message: string; atAction?: number };

/** Replays a saved game to its latest state, refusing saves from another engine version. */
export function restoreSavedGame(saved: SavedGame): RestoreResult {
  if (saved.engineVersion !== ENGINE_VERSION) {
    return {
      ok: false,
      reason: "version",
      message: `saved with engine version ${saved.engineVersion}, this is ${ENGINE_VERSION}`,
    };
  }
  const created = setupGame(saved.setup);
  if (!created.ok) return { ok: false, reason: "replay", message: created.error.message };
  let state = created.value;
  for (const [i, envelope] of saved.log.entries()) {
    const r = applyAction(state, envelope);
    if (!r.ok) {
      return { ok: false, reason: "replay", message: r.error.message, atAction: i };
    }
    state = r.value.state;
  }
  return { ok: true, state };
}

/**
 * What a replay must reproduce, independent of how the state is laid out: where everyone is,
 * their money, who owns what, whose turn it is and how the game ended. Compatibility fixtures
 * record it, so a state-shape refactor doesn't break them but a change in play does.
 */
export function replaySummary(s: EstatesState) {
  return {
    round: s.round,
    turnPlayer: s.turn.player,
    phase: s.turn.phase.kind,
    players: s.players.map((p) => ({
      id: p.id,
      cash: p.cash,
      position: p.position,
      status: p.status,
      inJail: p.jail !== null,
      jailCards: p.jailCards.length,
    })),
    properties: Object.entries(s.properties)
      .filter(([, ps]) => ps.owner !== null)
      .map(([tile, ps]) => ({
        tile: Number(tile),
        owner: ps.owner,
        buildings: ps.buildings,
        mortgaged: ps.mortgaged,
      })),
    result: s.result ? { reason: s.result.reason, ranking: s.result.ranking } : null,
  };
}
