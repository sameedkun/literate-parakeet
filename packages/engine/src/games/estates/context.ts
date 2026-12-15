import type { PlayerId } from "../../core/game-module";
import { rollDie } from "../../core/rng";
import type { EstatesEvent, TransferReason } from "./types/events";
import { fail } from "./types/errors";
import type { EstatesState, Party, PlayerState } from "./types/state";
import type { BuyableTile, TileDef } from "./maps/schema";

/** Mutable working copy of the state for one applyAction call, plus emitted events. */
export interface Ctx {
  s: EstatesState;
  events: EstatesEvent[];
}

export function emit(ctx: Ctx, event: EstatesEvent): void {
  ctx.events.push(event);
}

/** Copies the mutable parts of the state; the config (incl. the map) is immutable and shared. */
export function cloneState(state: EstatesState): EstatesState {
  const { config, ...rest } = state;
  return { ...structuredClone(rest), config };
}

export function getPlayer(s: EstatesState, id: PlayerId): PlayerState {
  const p = s.players.find((x) => x.id === id);
  if (!p) return fail("UNKNOWN_ACTOR", `Unknown player "${id}"`);
  return p;
}

export function findPlayer(s: EstatesState, id: PlayerId): PlayerState | undefined {
  return s.players.find((x) => x.id === id);
}

export function activePlayers(s: EstatesState): PlayerState[] {
  return s.players.filter((p) => p.status === "active");
}

export function tileAt(s: EstatesState, index: number): TileDef {
  const t = s.config.map.tiles[index];
  if (!t) return fail("INVALID_CHOICE", `No tile at index ${index}`);
  return t;
}

export function isBuyable(t: TileDef): t is BuyableTile {
  return t.kind === "property" || t.kind === "transit" || t.kind === "utility";
}

export function die(ctx: Ctx, sides = 6): number {
  const [value, rng] = rollDie(ctx.s.rng, sides);
  ctx.s.rng = rng;
  return value;
}

/** Moves money and emits a transfer event. The bank has unlimited funds. */
export function transfer(
  ctx: Ctx,
  from: Party,
  to: Party,
  amount: number,
  reason: TransferReason,
): void {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new Error(`transfer: invalid amount ${amount}`);
  }
  if (amount === 0 || from === to) return;
  adjust(ctx.s, from, -amount);
  adjust(ctx.s, to, amount);
  emit(ctx, { type: "transfer", from, to, amount, reason });
}

function adjust(s: EstatesState, party: Party, delta: number): void {
  if (party === "bank") return;
  if (party === "pot") {
    s.pot += delta;
    return;
  }
  const p = s.players.find((x) => x.id === party);
  if (!p) throw new Error(`transfer: unknown party ${party}`);
  p.cash += delta;
}

/** Where taxes, fees and fines go. */
export function feeDestination(s: EstatesState): Party {
  return s.config.rules.freeParkingJackpot ? "pot" : "bank";
}
