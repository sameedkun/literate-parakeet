import { afterEach, expect } from "vitest";
import type { Seat } from "../../../core/game-module";
import { applyAction } from "../apply";
import { configFromPreset } from "../config/presets";
import type { RuleOverrides } from "../config/rules";
import { setup } from "../setup";
import type { EstatesAction } from "../types/actions";
import type { EstatesEvent } from "../types/events";
import type { EstatesErrorCode } from "../types/errors";
import type { EstatesState } from "../types/state";

const g = globalThis as { __riggedDice?: number[] };

/** Queue die faces for the next rolls (two per roll). */
export function rigDice(...faces: number[]): void {
  g.__riggedDice?.push(...faces);
}

afterEach(() => {
  const left = g.__riggedDice?.length ?? 0;
  if (g.__riggedDice) g.__riggedDice.length = 0;
  expect(left, "unused rigged dice left over").toBe(0);
});

export function seats(n: number): Seat[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    isBot: false,
  }));
}

export interface NewGameOptions {
  players?: number;
  rules?: RuleOverrides;
  mapId?: string;
  seed?: string;
}

/** A fresh game; turn order is NOT randomized unless asked, so p1 starts. */
export function newGame(opts: NewGameOptions = {}): EstatesState {
  const config = configFromPreset("classic", {
    ...(opts.mapId ? { mapId: opts.mapId } : {}),
    tweaks: { randomizeTurnOrder: false, ...opts.rules },
  });
  const result = setup({ config, seed: opts.seed ?? "test", seats: seats(opts.players ?? 2) });
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

export interface Step {
  state: EstatesState;
  events: EstatesEvent[];
}

export function act(state: EstatesState, actor: string, action: EstatesAction): Step {
  const r = applyAction(state, { actor, action });
  if (!r.ok) throw new Error(`${actor} ${action.type}: ${r.error.code} ${r.error.message}`);
  return r.value;
}

export function actError(
  state: EstatesState,
  actor: string,
  action: EstatesAction,
): EstatesErrorCode {
  const r = applyAction(state, { actor, action });
  if (r.ok) throw new Error(`Expected ${action.type} by ${actor} to fail`);
  return r.error.code;
}

export function tileIndex(state: EstatesState, id: string): number {
  const i = state.config.map.tiles.findIndex((t) => "id" in t && t.id === id);
  if (i === -1) throw new Error(`No tile ${id}`);
  return i;
}

/** Test-only state surgery (returns a modified deep copy). */
export function edit(state: EstatesState, fn: (s: EstatesState) => void): EstatesState {
  const copy = structuredClone(state);
  fn(copy);
  return copy;
}

export function player(state: EstatesState, id: string) {
  const p = state.players.find((x) => x.id === id);
  if (!p) throw new Error(`No player ${id}`);
  return p;
}

export function own(state: EstatesState, owner: string, ...tileIds: string[]): EstatesState {
  return edit(state, (s) => {
    for (const id of tileIds) {
      const ps = s.properties[tileIndex(s, id)];
      if (ps) ps.owner = owner;
    }
  });
}

export function placeAt(state: EstatesState, id: string, position: number): EstatesState {
  return edit(state, (s) => {
    player(s, id).position = position;
  });
}

/**
 * Puts `id` d1+d2 tiles before `target` and rolls those dice, so the roll lands exactly on
 * `target` without passing Start (throws if that isn't possible).
 */
export function rollOnto(
  state: EstatesState,
  id: string,
  target: number,
  d1: number,
  d2: number,
): Step {
  const from = target - d1 - d2;
  if (from < 0)
    throw new Error(`Can't reach tile ${target} with ${d1}+${d2} without passing Start`);
  rigDice(d1, d2);
  return act(placeAt(state, id, from), id, { type: "roll" });
}

/** Index of the first tile of a kind (for tiles without an id, e.g. tax or card tiles). */
export function firstTileOfKind(state: EstatesState, kind: string): number {
  const i = state.config.map.tiles.findIndex((t) => t.kind === kind);
  if (i === -1) throw new Error(`No ${kind} tile`);
  return i;
}

/** Indices of the card tiles that draw from `deck`, in board order. */
export function cardTiles(state: EstatesState, deck: string): number[] {
  const tiles = state.config.map.tiles.flatMap((t, i) =>
    t.kind === "card" && t.deck === deck ? [i] : [],
  );
  if (tiles.length === 0) throw new Error(`No card tiles for ${deck}`);
  return tiles;
}

export function setCash(state: EstatesState, id: string, cash: number): EstatesState {
  return edit(state, (s) => {
    player(s, id).cash = cash;
  });
}

export function transfers(events: EstatesEvent[]) {
  return events.filter((e) => e.type === "transfer");
}

/** Puts card instances on top of a deck, in order (test-only). */
export function stackDeck(state: EstatesState, deck: string, ...cards: string[]): EstatesState {
  return edit(state, (s) => {
    for (const c of cards) {
      if (!s.decks[deck]!.drawPile.includes(c)) throw new Error(`${c} is not in ${deck}`);
    }
    const pile = s.decks[deck]!.drawPile.filter((c) => !cards.includes(c));
    s.decks[deck]!.drawPile = [...cards, ...pile];
  });
}
