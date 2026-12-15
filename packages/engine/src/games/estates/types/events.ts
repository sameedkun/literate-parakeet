import type { GameResult, PlayerId } from "../../../core/game-module";
import type { Debt, DiceRoll, Party, TradeOffer } from "./state";

export type TransferReason =
  | "salary"
  | "rent"
  | "purchase"
  | "auction"
  | "tax"
  | "card"
  | "jailFine"
  | "jackpot"
  | "jackpotSeed"
  | "build"
  | "sellBuilding"
  | "mortgage"
  | "unmortgage"
  | "mortgageInterest"
  | "trade"
  | "debt"
  | "bankruptcy";

export type EstatesEvent =
  | { type: "turnStarted"; player: PlayerId; round: number }
  | { type: "diceRolled"; player: PlayerId; roll: DiceRoll; doubles: boolean }
  | {
      type: "moved";
      player: PlayerId;
      from: number;
      to: number;
      via: "forward" | "backward" | "teleport";
      passedGo: boolean;
    }
  | { type: "transfer"; from: Party; to: Party; amount: number; reason: TransferReason }
  | {
      type: "propertyAcquired";
      player: PlayerId;
      tile: number;
      how: "buy" | "auction" | "trade" | "bankruptcy" | "deal";
    }
  /** A lot goes back to the bank (bankruptcy or resignation); `mortgaged`: it was, and no longer is. */
  | { type: "propertyReturned"; tile: number; mortgaged: boolean }
  | { type: "cardDrawn"; player: PlayerId; deck: string; card: string; text: string }
  | { type: "jailed"; player: PlayerId; reason: "tile" | "card" | "doubles" }
  | {
      type: "releasedFromJail";
      player: PlayerId;
      how: "fine" | "card" | "doubles" | "forcedFine";
    }
  | { type: "jailAttemptFailed"; player: PlayerId; turnsServed: number }
  | { type: "auctionStarted"; tile: number }
  | { type: "bidPlaced"; player: PlayerId; amount: number }
  | { type: "bidPassed"; player: PlayerId }
  | { type: "auctionEnded"; tile: number; winner: PlayerId | null; price: number }
  | { type: "buildingChanged"; tile: number; from: number; to: number }
  | { type: "mortgageChanged"; tile: number; mortgaged: boolean }
  | { type: "tradeProposed"; offer: TradeOffer }
  | {
      type: "tradeResolved";
      id: number;
      outcome: "accepted" | "rejected" | "cancelled" | "countered";
    }
  | { type: "debtOpened"; debt: Debt }
  | { type: "debtPaid"; debtor: PlayerId }
  /** A player leaves by choice; the bankruptcy to the bank that carries it out follows. */
  | { type: "resigned"; player: PlayerId }
  | { type: "bankrupt"; player: PlayerId; to: PlayerId | "bank" | "creditors" }
  | { type: "turnEnded"; player: PlayerId }
  | { type: "gameOver"; result: GameResult };
