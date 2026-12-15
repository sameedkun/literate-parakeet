import type { Pending, PlayerId, TimeoutKind } from "../../core/game-module";
import { canRespond } from "./mechanics/trade";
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
  // Trade responders count only in phases where offers can be answered.
  const answerable = s.trades.length > 0 && canRespond(s);
  const responders = answerable ? s.trades.map((t) => t.to).filter((id) => id !== actor) : [];
  // While offers can be answered, the trade-response timer applies (a timeout rejects them all).
  const tradeTimer = answerable ? timer(s, "tradeResponse") : null;
  return { actors: [actor, ...new Set(responders)], timeout: tradeTimer ?? timer(s, kind) };
}
