import type { GameError } from "../../../core/game-module";

export type EstatesErrorCode =
  | "GAME_OVER"
  | "UNKNOWN_ACTOR"
  | "NOT_YOUR_TURN"
  | "WRONG_PHASE"
  | "SYSTEM_ONLY"
  | "INVALID_ACTION"
  | "INSUFFICIENT_FUNDS"
  | "NOT_OWNER"
  | "NOT_BUYABLE"
  | "ALREADY_MORTGAGED"
  /** Building on a set with a mortgaged lot (another one, or this one). */
  | "SET_MORTGAGED"
  | "NOT_MORTGAGED"
  | "INCOMPLETE_SET"
  | "UNEVEN_BUILD"
  | "NO_BUILDINGS_LEFT"
  | "MAX_LEVEL"
  | "HAS_BUILDINGS"
  /** Selling where there is nothing to sell. */
  | "NO_BUILDINGS"
  | "BID_TOO_LOW"
  | "INVALID_TRADE"
  | "TRADE_NOT_FOUND"
  | "TRADE_STALE"
  | "TRADE_LIMIT"
  | "NO_JAIL_CARD"
  | "INVALID_CHOICE";

export type EstatesError = GameError<EstatesErrorCode>;

/** Thrown inside apply; caught at the top level and returned as a Result. */
export class RuleViolation extends Error {
  constructor(
    readonly code: EstatesErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function fail(code: EstatesErrorCode, message: string): never {
  throw new RuleViolation(code, message);
}
