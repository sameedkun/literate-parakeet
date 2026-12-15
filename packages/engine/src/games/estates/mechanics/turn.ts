import type { PlayerId } from "../../../core/game-module";
import {
  activePlayers,
  die,
  emit,
  feeDestination,
  getPlayer,
  transfer,
  type Ctx,
} from "../context";
import { fail } from "../types/errors";
import type { Continuation, PlayerState } from "../types/state";
import { charge } from "./debt";
import { endGame } from "./endgame";
import { landOn } from "./landing";

export function requireTurnPlayer(ctx: Ctx, actor: PlayerId): PlayerState {
  if (ctx.s.turn.player !== actor) fail("NOT_YOUR_TURN", "It is not your turn");
  return getPlayer(ctx.s, actor);
}

export function boardSize(ctx: Ctx): number {
  return ctx.s.config.map.tiles.length;
}

export function jailIndex(ctx: Ctx): number {
  return ctx.s.config.map.tiles.findIndex((t) => t.kind === "jail");
}

/** Moves forward, paying salary when passing (or landing on) GO. Does not resolve the tile. */
export function moveForward(ctx: Ctx, player: PlayerState, steps: number): void {
  const size = boardSize(ctx);
  const from = player.position;
  const raw = from + steps;
  const to = raw % size;
  const passedGo = raw >= size;
  player.position = to;
  emit(ctx, { type: "moved", player: player.id, from, to, via: "forward", passedGo });
  if (passedGo) {
    player.hasPassedGo = true;
    const rules = ctx.s.config.rules;
    transfer(ctx, "bank", player.id, rules.goSalary, "salary");
    if (to === 0 && rules.goExactLandingBonus) {
      transfer(ctx, "bank", player.id, rules.goSalary, "salary");
    }
  }
}

export function sendToJail(ctx: Ctx, player: PlayerState, reason: "tile" | "card" | "doubles") {
  const from = player.position;
  const to = jailIndex(ctx);
  player.position = to;
  player.jail = { turnsServed: 0 };
  emit(ctx, { type: "moved", player: player.id, from, to, via: "teleport", passedGo: false });
  emit(ctx, { type: "jailed", player: player.id, reason });
  if (ctx.s.turn.player === player.id) {
    ctx.s.turn.rollAgain = false;
    if (ctx.s.turn.phase.kind !== "debt") ctx.s.turn.phase = { kind: "postRoll" };
  }
}

/** Moves forward and resolves the tile. Phase is postRoll unless landing interrupts it. */
export function moveAndLand(ctx: Ctx, player: PlayerState, steps: number): void {
  ctx.s.turn.phase = { kind: "postRoll" };
  moveForward(ctx, player, steps);
  landOn(ctx, player);
}

export function roll(ctx: Ctx, actor: PlayerId): void {
  const turn = ctx.s.turn;
  const player = requireTurnPlayer(ctx, actor);
  const canRoll =
    turn.phase.kind === "preRoll" || (turn.phase.kind === "postRoll" && turn.rollAgain);
  if (!canRoll) fail("WRONG_PHASE", "You cannot roll now");

  const d1 = die(ctx);
  const d2 = die(ctx);
  const doubles = d1 === d2;
  const total = d1 + d2;
  turn.lastRoll = { dice: [d1, d2] };
  turn.rollAgain = false;
  emit(ctx, { type: "diceRolled", player: player.id, roll: turn.lastRoll, doubles });

  if (player.jail) {
    rollInJail(ctx, player, doubles, total);
    return;
  }

  if (doubles) {
    turn.doublesThisTurn += 1;
    if (turn.doublesThisTurn >= ctx.s.config.rules.maxConsecutiveDoubles) {
      sendToJail(ctx, player, "doubles");
      return;
    }
    turn.rollAgain = true;
  }
  moveAndLand(ctx, player, total);
}

function rollInJail(ctx: Ctx, player: PlayerState, doubles: boolean, total: number): void {
  const jail = player.jail;
  if (!jail) return;
  if (doubles) {
    player.jail = null;
    emit(ctx, { type: "releasedFromJail", player: player.id, how: "doubles" });
    moveAndLand(ctx, player, total); // doubles out of jail do not give another roll
    return;
  }
  jail.turnsServed += 1;
  emit(ctx, { type: "jailAttemptFailed", player: player.id, turnsServed: jail.turnsServed });
  const rules = ctx.s.config.rules;
  if (jail.turnsServed < rules.maxJailTurns) {
    ctx.s.turn.phase = { kind: "postRoll" };
    return;
  }
  // Last attempt failed: the fine is forced, then the player moves by this roll.
  const resume: Continuation = { kind: "moveAfterJail", steps: total };
  ctx.s.turn.phase = { kind: "postRoll" };
  if (
    charge(
      ctx,
      player.id,
      [{ to: feeDestination(ctx.s), amount: rules.jailFine }],
      "jailFine",
      resume,
    )
  ) {
    continueWith(ctx, resume);
  }
}

export function payJailFine(ctx: Ctx, actor: PlayerId): void {
  const player = requireTurnPlayer(ctx, actor);
  if (ctx.s.turn.phase.kind !== "preRoll" || !player.jail) {
    fail("WRONG_PHASE", "You can only pay the fine before rolling while in jail");
  }
  const fine = ctx.s.config.rules.jailFine;
  if (player.cash < fine) fail("INSUFFICIENT_FUNDS", `The fine is ${fine}`);
  transfer(ctx, player.id, feeDestination(ctx.s), fine, "jailFine");
  player.jail = null;
  emit(ctx, { type: "releasedFromJail", player: player.id, how: "fine" });
}

/** Resumes the turn after an interruption (auction, debt, choice) is resolved. */
export function continueWith(ctx: Ctx, next: Continuation): void {
  if (ctx.s.result) return;
  const turnPlayer = getPlayer(ctx.s, ctx.s.turn.player);
  if (turnPlayer.status === "bankrupt") {
    nextTurn(ctx);
    return;
  }
  switch (next.kind) {
    case "postRoll":
      ctx.s.turn.phase = { kind: "postRoll" };
      return;
    case "moveAfterJail":
      turnPlayer.jail = null;
      emit(ctx, { type: "releasedFromJail", player: turnPlayer.id, how: "forcedFine" });
      moveAndLand(ctx, turnPlayer, next.steps);
      return;
  }
}

export function endTurn(ctx: Ctx, actor: PlayerId): void {
  requireTurnPlayer(ctx, actor);
  const turn = ctx.s.turn;
  if (turn.phase.kind !== "postRoll" || turn.rollAgain) {
    fail("WRONG_PHASE", turn.rollAgain ? "You rolled doubles: roll again" : "Roll first");
  }
  nextTurn(ctx);
}

/** Passes the turn to the next active player; handles rounds and the turn limit. */
export function nextTurn(ctx: Ctx): void {
  const s = ctx.s;
  emit(ctx, { type: "turnEnded", player: s.turn.player });
  cancelAllTrades(ctx);
  const alive = activePlayers(s);
  if (alive.length === 0) return;
  const currentIndex = s.players.findIndex((p) => p.id === s.turn.player);
  let nextIndex = currentIndex;
  let wrapped = false;
  for (let i = 0; i < s.players.length; i++) {
    nextIndex = (nextIndex + 1) % s.players.length;
    if (nextIndex <= currentIndex) wrapped = true;
    if (s.players[nextIndex]?.status === "active") break;
  }
  if (wrapped) {
    s.round += 1;
    const limit = s.config.rules.turnLimit;
    if (limit !== null && s.round > limit) {
      endGame(ctx, "turnLimit");
      return;
    }
  }
  const next = s.players[nextIndex];
  if (!next) return;
  s.turn = {
    player: next.id,
    doublesThisTurn: 0,
    lastRoll: null,
    rollAgain: false,
    phase: { kind: "preRoll" },
  };
  emit(ctx, { type: "turnStarted", player: next.id, round: s.round });
}

function cancelAllTrades(ctx: Ctx): void {
  for (const t of ctx.s.trades) {
    emit(ctx, { type: "tradeResolved", id: t.id, outcome: "cancelled" });
  }
  ctx.s.trades = [];
}
