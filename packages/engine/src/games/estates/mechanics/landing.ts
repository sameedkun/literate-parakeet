import { rentFor, type RentOptions } from "../board";
import { die, emit, feeDestination, isBuyable, tileAt, transfer, type Ctx } from "../context";
import type { Continuation, PlayerState } from "../types/state";
import { drawCard } from "./cards";
import { charge } from "./debt";
import { sendToJail } from "./turn";

export interface LandingOptions {
  /** What the turn does after this landing is fully resolved (default: postRoll). */
  then?: Continuation;
  transitMultiplier?: number;
  utilityFixedMultiplier?: number;
}

const POST_ROLL: Continuation = { kind: "postRoll" };

/**
 * Resolves the tile the player is standing on. The caller has set the phase to postRoll; this
 * may replace it with buyDecision, debt, etc., which carry `then` so the turn resumes correctly.
 */
export function landOn(ctx: Ctx, player: PlayerState, opts: LandingOptions = {}): void {
  const s = ctx.s;
  const index = player.position;
  const tile = tileAt(s, index);
  const then = opts.then ?? POST_ROLL;

  if (isBuyable(tile)) {
    const ps = s.properties[index];
    if (!ps) return;
    if (ps.owner === null) {
      s.turn.phase = { kind: "buyDecision", tile: index, resume: then };
      return;
    }
    if (ps.owner === player.id || ps.mortgaged) return;
    const owner = s.players.find((p) => p.id === ps.owner);
    if (!owner || owner.status !== "active") return;
    if (!s.config.rules.rentWhileInJail && owner.jail) return;
    const rentOpts: RentOptions = {
      diceTotal: tile.kind === "utility" ? diceTotal(ctx, opts) : 0,
    };
    if (opts.transitMultiplier !== undefined) rentOpts.transitMultiplier = opts.transitMultiplier;
    if (opts.utilityFixedMultiplier !== undefined) {
      rentOpts.utilityFixedMultiplier = opts.utilityFixedMultiplier;
    }
    const rent = rentFor(s, index, rentOpts);
    if (rent > 0) charge(ctx, player.id, [{ to: owner.id, amount: rent }], "rent", then);
    return;
  }

  switch (tile.kind) {
    case "go":
    case "jail":
      return;
    case "tax":
      charge(ctx, player.id, [{ to: feeDestination(s), amount: tile.amount }], "tax", then);
      return;
    case "goToJail":
      sendToJail(ctx, player, "tile");
      return;
    case "freeParking":
      if (s.config.rules.freeParkingJackpot && s.pot > 0) {
        transfer(ctx, "pot", player.id, s.pot, "jackpot");
        transfer(ctx, "bank", "pot", s.config.rules.freeParkingJackpotSeed, "jackpotSeed");
      }
      return;
    case "card":
      drawCard(ctx, player, tile.deck, then);
      return;
  }
}

/**
 * Dice total for utility rent. A card-sent utility visit ("roll and pay N times the dice") rolls
 * fresh dice; otherwise the turn's last roll is used.
 */
function diceTotal(ctx: Ctx, opts: LandingOptions): number {
  const roll = ctx.s.turn.lastRoll;
  if (opts.utilityFixedMultiplier === undefined && roll) return roll.dice[0] + roll.dice[1];
  const d1 = die(ctx);
  const d2 = die(ctx);
  emit(ctx, {
    type: "diceRolled",
    player: ctx.s.turn.player,
    roll: { dice: [d1, d2] },
    doubles: false,
  });
  return d1 + d2;
}
