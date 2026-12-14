import type { GameResult } from "../../../core/game-module";
import { netWorth } from "../board";
import { emit, type Ctx } from "../context";

/** Ends the game. Survivors are ranked by net worth, eliminated players by how long they lasted. */
export function endGame(ctx: Ctx, reason: GameResult["reason"]): void {
  const s = ctx.s;
  const survivors = s.players
    .filter((p) => p.status === "active")
    .map((p, seat) => ({ id: p.id, worth: netWorth(s, p.id), cash: p.cash, seat }))
    .sort((a, b) => b.worth - a.worth || b.cash - a.cash || a.seat - b.seat);
  const eliminated = s.players
    .filter((p) => p.status === "bankrupt")
    .sort((a, b) => (b.bankruptAt ?? 0) - (a.bankruptAt ?? 0));
  const top = survivors[0];
  const winners = top ? survivors.filter((x) => x.worth === top.worth).map((x) => x.id) : [];
  const result: GameResult = {
    reason,
    ranking: [...survivors.map((x) => x.id), ...eliminated.map((p) => p.id)],
    winners,
  };
  s.result = result;
  s.turn.phase = { kind: "gameOver" };
  s.turn.rollAgain = false;
  emit(ctx, { type: "gameOver", result });
}

/** Ends the game if only one player is left. Returns true if it ended. */
export function checkLastPlayerStanding(ctx: Ctx): boolean {
  if (ctx.s.result) return true;
  const alive = ctx.s.players.filter((p) => p.status === "active");
  if (alive.length <= 1) {
    endGame(ctx, "lastPlayerStanding");
    return true;
  }
  return false;
}
