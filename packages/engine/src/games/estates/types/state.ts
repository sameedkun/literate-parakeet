import type { RngState } from "../../../core/rng";
import type { GameResult, PlayerId } from "../../../core/game-module";
import type { RuleConfig } from "../config/rules";
import type { MapDefinition } from "../maps/schema";

/** Fully resolved and self-contained, so replays never depend on map files changing later. */
export interface GameConfig {
  presetId: string | null;
  map: MapDefinition;
  rules: RuleConfig;
}

/** Where money can be: a player, the bank (unlimited), or the Free Parking pot. */
export type Party = PlayerId | "bank" | "pot";

export interface CardRef {
  deck: string;
  /** Card instance id (a card with copies > 1 has ids "<id>#1", "<id>#2", ...). */
  card: string;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  cash: number;
  position: number;
  status: "active" | "bankrupt";
  /** null = not in jail. */
  jail: { turnsServed: number } | null;
  jailCards: CardRef[];
  /** Gates the speed die. */
  hasPassedGo: boolean;
  /** Action seq at which the player went bankrupt (ranks eliminated players). */
  bankruptAt: number | null;
}

export type BuildingLevel = 0 | 1 | 2 | 3 | 4 | 5; // 5 = hotel

export interface PropertyState {
  owner: PlayerId | null;
  mortgaged: boolean;
  /** Always 0 for transit and utility tiles. */
  buildings: BuildingLevel;
}

export interface DeckState {
  /** Card instance ids; top = index 0. Drawn cards go to the bottom; held jail cards are out. */
  drawPile: string[];
}

export interface DiceRoll {
  dice: [number, number];
  speed?: SpeedFace;
}
export type SpeedFace = 1 | 2 | 3 | "express" | "shortcut";

export interface TradeBundle {
  cash: number;
  tiles: number[];
  jailCards: CardRef[];
}

/** Asset state recorded when an offer is made; acceptance fails if any of it changed. */
export interface TradeSnapshot {
  tiles: { tile: number; owner: PlayerId | null; mortgaged: boolean; buildings: BuildingLevel }[];
  jailCards: { ref: CardRef; holder: PlayerId | null }[];
}

export interface TradeOffer {
  id: number;
  from: PlayerId;
  to: PlayerId;
  /** from → to */
  give: TradeBundle;
  /** to → from */
  receive: TradeBundle;
  counterOf: number | null;
  snapshot: TradeSnapshot;
}

/** What the turn does once an interruption (auction, debt, choice) is resolved. */
export type Continuation =
  | { kind: "postRoll" }
  /** Forced jail fine was paid; now move by the roll. */
  | { kind: "moveAfterJail"; steps: number }
  /** Speed die "express" face: after resolving the first tile, advance again. */
  | { kind: "speedExpress" };

export interface AuctionState {
  tile: number;
  /** 0 = no bid yet. */
  highBid: number;
  highBidder: PlayerId | null;
  /** Bidders still in, in seat order. Passing removes a bidder permanently. */
  active: PlayerId[];
  nextBidder: PlayerId;
  /** Further lots to auction afterwards (bank bankruptcy). */
  queue: number[];
  resume: Continuation;
}

export type DebtReason = "rent" | "tax" | "card" | "jailFine" | "mortgageInterest" | "repairs";

export interface Debt {
  debtor: PlayerId;
  /** One debt can owe several parties ("pay each player"). */
  payments: { to: Party; amount: number }[];
  reason: DebtReason;
}

export type SpeedChoice =
  { kind: "shortcut"; steps: number[] } | { kind: "destination"; tiles: number[] };

export type Phase =
  | { kind: "preRoll" }
  | { kind: "buyDecision"; tile: number; resume: Continuation }
  | { kind: "auction"; auction: AuctionState }
  | { kind: "speedChoice"; options: SpeedChoice }
  | { kind: "debt"; debts: Debt[]; resume: Continuation }
  | { kind: "postRoll" }
  | { kind: "gameOver" };

export interface TurnState {
  player: PlayerId;
  doublesThisTurn: number;
  lastRoll: DiceRoll | null;
  /** Set when the last roll was doubles (and the player wasn't jailed by it). */
  rollAgain: boolean;
  phase: Phase;
}

export interface EstatesState {
  /** State schema version. */
  v: 1;
  config: GameConfig;
  rng: RngState;
  /** Number of actions applied so far. */
  seq: number;
  /** 1-based; increments when turn order wraps. */
  round: number;
  /** In turn order. */
  players: PlayerState[];
  /** Keyed by tile index; buyable tiles only. */
  properties: Record<number, PropertyState>;
  /** Remaining building supply; null = unlimited. */
  bank: { houses: number | null; hotels: number | null };
  pot: number;
  decks: Record<string, DeckState>;
  turn: TurnState;
  trades: TradeOffer[];
  nextTradeId: number;
  result: GameResult | null;
}
