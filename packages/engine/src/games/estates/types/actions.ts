import type { PlayerId } from "../../../core/game-module";
import type { TradeBundle } from "./state";

export type EstatesAction =
  // Turn
  | { type: "roll" }
  | { type: "endTurn" }
  // Jail
  | { type: "payJailFine" }
  | { type: "useJailCard"; deck: string }
  // Buying and auctions
  | { type: "buy" }
  | { type: "decline" }
  | { type: "bid"; amount: number }
  | { type: "passBid" }
  // Speed die
  | { type: "chooseShortcut"; steps: number }
  | { type: "chooseDestination"; tile: number }
  // Assets
  | { type: "build"; tile: number }
  | { type: "sellBuilding"; tile: number }
  | { type: "mortgage"; tile: number }
  | { type: "unmortgage"; tile: number }
  // Trades
  | { type: "proposeTrade"; to: PlayerId; give: TradeBundle; receive: TradeBundle }
  | { type: "counterTrade"; tradeId: number; give: TradeBundle; receive: TradeBundle }
  | { type: "acceptTrade"; tradeId: number }
  | { type: "rejectTrade"; tradeId: number }
  | { type: "cancelTrade"; tradeId: number }
  // Debt
  | { type: "payDebt" }
  | { type: "declareBankruptcy" }
  | { type: "resign" }
  // System only
  | { type: "timeout"; reply?: string | undefined }
  | { type: "endByTimeLimit" };

export type ActionType = EstatesAction["type"];

export const SYSTEM_ACTIONS = ["timeout", "endByTimeLimit"] as const satisfies ActionType[];

type Parametric =
  | "bid"
  | "build"
  | "sellBuilding"
  | "mortgage"
  | "unmortgage"
  | "proposeTrade"
  | "counterTrade"
  | "chooseShortcut"
  | "chooseDestination"
  | "timeout"
  | "endByTimeLimit";

/** What getLegalActions returns: concrete actions plus bounded templates for parametric ones. */
export type LegalAction =
  | Exclude<EstatesAction, { type: Parametric }>
  | { type: "bid"; min: number; max: number }
  | { type: "build" | "sellBuilding" | "mortgage" | "unmortgage"; tiles: number[] }
  | { type: "proposeTrade"; partners: PlayerId[] }
  | { type: "counterTrade"; tradeId: number }
  | { type: "chooseShortcut"; steps: number[] }
  | { type: "chooseDestination"; tiles: number[] };
