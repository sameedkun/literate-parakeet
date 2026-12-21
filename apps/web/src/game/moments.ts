import type { estates } from "@game/engine";

type Event = estates.EstatesEvent;
type State = estates.EstatesState;

/**
 * The game's "moments" (proposal 0003, direction C): the events worth a short animation and a
 * sound. Pure, so it can be tested without a browser; the screen (screen/Moments.tsx) shows them
 * and plays their sounds.
 */
export type MomentKind =
  | { kind: "dice"; player: string; doubles: boolean }
  | { kind: "step"; player: string; tile: number }
  | { kind: "buy"; player: string; tile: number }
  | { kind: "sold"; player: string; tile: number }
  | { kind: "rent"; from: string; to: string; amount: number }
  | { kind: "pay"; player: string; amount: number }
  | { kind: "salary"; player: string; amount: number }
  | { kind: "jailed"; player: string }
  | { kind: "freed"; player: string }
  | { kind: "card"; player: string }
  | { kind: "build"; tile: number; hotel: boolean; up: boolean }
  | { kind: "mortgage"; tile: number; mortgaged: boolean }
  | { kind: "returned"; tile: number }
  | { kind: "deal" }
  | { kind: "bankrupt"; player: string }
  | { kind: "win"; player: string | null };

export type Moment = MomentKind & {
  id: number;
  /**
   * Played as it happened (not caught up, skipped or replayed instantly): only live moments
   * animate or make a sound.
   */
  live: boolean;
};

/** Buildings on a lot that make a hotel (the engine builds a hotel on the fourth house). */
const HOTEL = 5;

function isPlayer(s: State, party: string): boolean {
  return s.players.some((p) => p.id === party);
}

/**
 * The moment an event makes, given the display state just before it, or null for the many events
 * that need none (turn starts, bids, debts…).
 */
export function momentOf(before: State, e: Event): MomentKind | null {
  switch (e.type) {
    case "diceRolled":
      return { kind: "dice", player: e.player, doubles: e.doubles };
    case "propertyAcquired":
      if (e.how === "buy" || e.how === "deal")
        return { kind: "buy", player: e.player, tile: e.tile };
      if (e.how === "auction") return { kind: "sold", player: e.player, tile: e.tile };
      return null; // trades and bankruptcies have their own moment
    case "transfer": {
      if (e.amount <= 0) return null;
      const fromPlayer = isPlayer(before, e.from);
      const toPlayer = isPlayer(before, e.to);
      if (e.reason === "salary" && toPlayer) {
        return { kind: "salary", player: e.to, amount: e.amount };
      }
      if (e.reason === "rent" && fromPlayer && toPlayer) {
        return { kind: "rent", from: e.from, to: e.to, amount: e.amount };
      }
      // Paying the bank or the pot: tax, fines, cards. Buying and building sound on their own.
      if (
        fromPlayer &&
        !toPlayer &&
        ["tax", "card", "jailFine", "mortgageInterest"].includes(e.reason)
      ) {
        return { kind: "pay", player: e.from, amount: e.amount };
      }
      return null;
    }
    case "jailed":
      return { kind: "jailed", player: e.player };
    case "releasedFromJail":
      return { kind: "freed", player: e.player };
    case "cardDrawn":
      return { kind: "card", player: e.player };
    case "buildingChanged":
      return {
        kind: "build",
        tile: e.tile,
        hotel: Math.max(e.from, e.to) === HOTEL,
        up: e.to > e.from,
      };
    case "mortgageChanged":
      return { kind: "mortgage", tile: e.tile, mortgaged: e.mortgaged };
    case "propertyReturned":
      return { kind: "returned", tile: e.tile };
    case "tradeResolved":
      return e.outcome === "accepted" ? { kind: "deal" } : null;
    case "bankrupt":
      return { kind: "bankrupt", player: e.player };
    case "gameOver":
      return {
        kind: "win",
        player: e.result.winners.length === 1 ? (e.result.winners[0] ?? null) : null,
      };
    default:
      return null;
  }
}

/** How long each moment's animation lasts on screen, in ms (sounds are shorter or equal). */
export const MOMENT_MS: Record<MomentKind["kind"], number> = {
  dice: 900,
  step: 0,
  buy: 900,
  sold: 1300,
  rent: 1100,
  pay: 900,
  salary: 1100,
  jailed: 1200,
  freed: 1000,
  card: 0,
  build: 700,
  mortgage: 900,
  returned: 700,
  deal: 0,
  bankrupt: 1400,
  win: 4500,
};
