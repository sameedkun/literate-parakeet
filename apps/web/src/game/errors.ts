/** Engine error codes in plain words, for disabled buttons and refused actions. */
const TEXT: Record<string, string> = {
  GAME_OVER: "The game is over.",
  UNKNOWN_ACTOR: "That player isn't in this game.",
  NOT_YOUR_TURN: "It isn't your turn.",
  WRONG_PHASE: "Not possible right now.",
  SYSTEM_ONLY: "Only the game can do that.",
  INVALID_ACTION: "Not possible right now.",
  INSUFFICIENT_FUNDS: "Not enough cash.",
  NOT_OWNER: "You don't own it.",
  NOT_BUYABLE: "It can't be bought.",
  ALREADY_MORTGAGED: "Already mortgaged.",
  NOT_MORTGAGED: "Not mortgaged.",
  INCOMPLETE_SET: "You need the whole colour set first, with none of it mortgaged.",
  UNEVEN_BUILD: "Build and sell evenly across the set.",
  NO_BUILDINGS_LEFT: "The bank has no buildings left.",
  MAX_LEVEL: "It already has a hotel.",
  HAS_BUILDINGS: "Sell the set's buildings first.",
  BID_TOO_LOW: "The bid is too low.",
  INVALID_TRADE: "That trade isn't possible.",
  TRADE_NOT_FOUND: "That offer is gone.",
  TRADE_STALE: "Something in the offer changed since it was made.",
  TRADE_LIMIT: "No more offers this turn.",
  NO_JAIL_CARD: "You have no jail card.",
  INVALID_CHOICE: "That isn't one of the choices.",
};

export function errorText(code: string | null | undefined): string {
  return code ? (TEXT[code] ?? "Not possible right now.") : "";
}
