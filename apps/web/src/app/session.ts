import type { GameSource } from "../game/store";

/**
 * The game started from the setup screen, kept for this page session. (Saved games, which
 * survive reloads, come with milestone 3.)
 */
let current: GameSource | null = null;

export function setCurrentGame(source: GameSource | null): void {
  current = source;
}

export function currentGame(): GameSource | null {
  return current;
}
