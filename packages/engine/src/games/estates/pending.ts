import type { Pending, PlayerId, TimeoutKind } from "../../core/game-module";
import type { EstatesState } from "./types/state";

function timer(s: EstatesState, kind: TimeoutKind): Pending["timeout"] {
  const t = s.config.rules.timers;
  const seconds = {
    turn: t.turnSeconds,
    bid: t.bidSeconds,
    tradeResponse: t.tradeResponseSeconds,
    debt: t.debtSeconds,
    choice: t.choiceSeconds,
  }[kind];
  return seconds === null ? null : { kind, seconds };
}

/** The player the game is waiting on (ignoring trade responses), or null when it's over. */
export function primaryActor(s: EstatesState): PlayerId | null {
  const phase = s.turn.phase;
  switch (phase.kind) {
    case "gameOver":
      return null;
    case "auction":
      return phase.auction.nextBidder;
    case "debt":
      return phase.debts[0]?.debtor ?? null;
    default:
      return s.turn.player;
  }
}

export function pending(s: EstatesState): Pending | null {
  const phase = s.turn.phase;
  const actor = primaryActor(s);
  if (actor === null) return null;
  const kind: TimeoutKind =
    phase.kind === "auction"
      ? "bid"
      : phase.kind === "debt"
        ? "debt"
        : phase.kind === "speedChoice"
          ? "choice"
          : "turn";
  const responders = s.trades.map((t) => t.to).filter((id) => id !== actor);
  return { actors: [actor, ...new Set(responders)], timeout: timer(s, kind) };
}
