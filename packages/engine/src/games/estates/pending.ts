import type { Pending, PlayerId, TimeoutKind, Timer } from "../../core/game-module";
import { canRespond } from "./mechanics/trade";
import type { EstatesState } from "./types/state";

function timer(s: EstatesState, kind: TimeoutKind, clock: string): Timer | null {
  const t = s.config.rules.timers;
  const seconds = {
    turn: t.turnSeconds,
    bid: t.bidSeconds,
    tradeResponse: t.tradeResponseSeconds,
    debt: t.debtSeconds,
    choice: t.choiceSeconds,
  }[kind];
  return seconds === null ? null : { kind, seconds, clock };
}

/** The player the game is waiting on (ignoring trade replies), or null when it's over. */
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

/** Reply id for a trade offer, as used by `pending().replies` and `{ type: "timeout", reply }`. */
export const tradeReplyId = (tradeId: number) => `trade:${tradeId}`;

/**
 * Who must act and which timers run. Clock keys:
 * - turn: one per turn (`turn:<round>:<player>`): preRoll, buy decisions, postRoll and anything the
 *   turn player does in between, including trading, share it, so trades never pause or extend it;
 * - bid: one per bidding opportunity; debt: one per debtor per turn; choice: one per speed choice;
 * - trade replies: one per offer.
 */
export function pending(s: EstatesState): Pending | null {
  const phase = s.turn.phase;
  const actor = primaryActor(s);
  if (actor === null) return null;
  const turnKey = `${s.round}:${s.turn.player}`;
  const timeout =
    phase.kind === "auction"
      ? timer(s, "bid", `bid:${s.seq}`)
      : phase.kind === "debt"
        ? timer(s, "debt", `debt:${turnKey}:${actor}`)
        : phase.kind === "speedChoice"
          ? timer(s, "choice", `choice:${s.seq}`)
          : timer(s, "turn", `turn:${turnKey}`);
  // Trade replies count only in phases where offers can be answered, each with its own timer.
  const replies = canRespond(s)
    ? s.trades.map((t) => ({
        id: tradeReplyId(t.id),
        actor: t.to,
        timeout: timer(s, "tradeResponse", tradeReplyId(t.id)),
      }))
    : [];
  const others = replies.map((r) => r.actor).filter((id) => id !== actor);
  return { actors: [actor, ...new Set(others)], timeout, replies };
}
