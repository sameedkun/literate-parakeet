import { estates } from "@game/engine";

/** What a player is doing right now, in words (shown next to their name). */
export type PlayerStatus =
  "To roll" | "Buying?" | "Bidding" | "Paying debt" | "In jail" | "Bankrupt";

/**
 * The status label for a player. `waiting` is whether the game is waiting on them (false while an
 * action is still animating, so labels don't run ahead of the board).
 */
export function playerStatus(
  s: estates.EstatesState,
  playerId: string,
  waiting: boolean,
): PlayerStatus | null {
  const p = s.players.find((x) => x.id === playerId);
  if (!p) return null;
  if (p.status === "bankrupt") return "Bankrupt";
  if (waiting) {
    switch (s.turn.phase.kind) {
      case "preRoll":
        return p.jail ? "In jail" : "To roll";
      case "buyDecision":
        return "Buying?";
      case "auction":
        return "Bidding";
      case "debt":
        return "Paying debt";
      default:
        break;
    }
  }
  return p.jail ? "In jail" : null;
}

/** Players the game is waiting on (none while an animation is playing). */
export function waitingOn(s: estates.EstatesState, animating: boolean): Set<string> {
  if (animating || s.result) return new Set();
  return new Set(estates.pending(s)?.actors ?? []);
}
