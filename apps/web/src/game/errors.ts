import type { estates } from "@game/engine";

type Code = estates.EstatesErrorCode;
type ActionType = estates.EstatesAction["type"];

/**
 * Engine error codes in plain words, for disabled buttons and refused actions. Typed over every
 * code, so a new engine code can't fall back to a vague text unnoticed.
 */
const TEXT: Record<Code, string> = {
  GAME_OVER: "The game is over.",
  UNKNOWN_ACTOR: "That player isn't in this game.",
  NOT_YOUR_TURN: "It isn't your turn.",
  WRONG_PHASE: "Not at this point of the turn.",
  SYSTEM_ONLY: "Only the game can do that.",
  INVALID_ACTION: "That move isn't allowed.",
  INSUFFICIENT_FUNDS: "Not enough cash.",
  NOT_OWNER: "You don't own it.",
  NOT_BUYABLE: "It can't be bought.",
  ALREADY_MORTGAGED: "Already mortgaged.",
  SET_MORTGAGED: "A lot in this set is mortgaged: pay it off first.",
  NOT_MORTGAGED: "Not mortgaged.",
  INCOMPLETE_SET: "You need the whole colour set first.",
  UNEVEN_BUILD: "Build and sell evenly across the set.",
  NO_BUILDINGS_LEFT: "The bank has no buildings left.",
  MAX_LEVEL: "It already has a hotel.",
  HAS_BUILDINGS: "Sell the set's buildings first.",
  NO_BUILDINGS: "No buildings to sell here.",
  BID_TOO_LOW: "The bid is too low.",
  INVALID_TRADE: "That trade isn't possible.",
  TRADE_NOT_FOUND: "That offer is gone.",
  TRADE_STALE: "Something in the offer changed since it was made.",
  TRADE_LIMIT: "No more offers this turn.",
  NO_JAIL_CARD: "You have no jail card.",
  INVALID_CHOICE: "That isn't one of the choices.",
};

/** "Not at this point of the turn", said for what was tried. */
const WRONG_PHASE: Record<ActionType, string> = {
  build: "Build on your turn, before you roll or after you move.",
  unmortgage: "Pay off mortgages on your turn, before you roll or after you move.",
  sellBuilding: "Sell on your turn, or while you owe money.",
  mortgage: "Mortgage on your turn, or while you owe money.",
  roll: "You can't roll now.",
  endTurn: "Roll first.",
  buy: "There's nothing to buy.",
  decline: "There's nothing to buy.",
  bid: "No auction is running.",
  passBid: "No auction is running.",
  payDebt: "There's no debt to pay.",
  declareBankruptcy: "There's no debt to pay.",
  payJailFine: "Only before rolling, while in jail.",
  useJailCard: "Only before rolling, while in jail.",
  chooseShortcut: "There's no shortcut to choose.",
  chooseDestination: "There's no destination to choose.",
  proposeTrade: "Offer trades on your turn, before you roll or after you move.",
  acceptTrade: "That offer can't be answered right now.",
  rejectTrade: "That offer can't be answered right now.",
  counterTrade: "That offer can't be answered right now.",
  cancelTrade: "That offer can't be withdrawn right now.",
  resign: "You can't resign right now.",
  timeout: "Only the game can do that.",
  endByTimeLimit: "Only the game can do that.",
};

export function errorText(code: string | null | undefined, action?: { type: ActionType }): string {
  if (!code) return "";
  if (code === "WRONG_PHASE" && action) return WRONG_PHASE[action.type];
  return TEXT[code as Code] ?? TEXT.INVALID_ACTION;
}

/** For tests: every code and action type the texts cover. */
export const ERROR_CODES = Object.keys(TEXT) as Code[];
export const ACTION_TYPES = Object.keys(WRONG_PHASE) as ActionType[];
