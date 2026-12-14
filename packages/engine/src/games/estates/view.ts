import type { PlayerId } from "../../core/game-module";
import { netWorth } from "./board";
import type { EstatesState } from "./types/state";

/** What a player (or spectator) may see: no RNG state and no deck order. */
export interface EstatesView extends Omit<EstatesState, "rng" | "decks"> {
  viewer: PlayerId | null;
  decks: Record<string, { remaining: number }>;
  derived: {
    netWorth: Record<PlayerId, number>;
  };
}

export function playerView(s: EstatesState, viewer: PlayerId | null): EstatesView {
  const { rng: _rng, decks, config, ...rest } = s;
  const publicDecks: EstatesView["decks"] = {};
  for (const [id, deck] of Object.entries(decks)) {
    publicDecks[id] = { remaining: deck.drawPile.length };
  }
  const worth: Record<PlayerId, number> = {};
  for (const p of s.players) worth[p.id] = netWorth(s, p.id);
  return {
    ...structuredClone(rest),
    config, // immutable; shared rather than copied
    viewer,
    decks: publicDecks,
    derived: { netWorth: worth },
  };
}
