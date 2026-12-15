import type { GameSource } from "../game/store";

/**
 * The game to open on /game: started from the setup screen, a rematch, or a saved game being
 * continued. The game screen forgets it when it closes; after that (a reload, Back then Forward)
 * /game continues the autosave instead, which is always newer.
 */
let current: GameSource | null = null;

export function setCurrentGame(source: GameSource | null): void {
  current = source;
}

export function currentGame(): GameSource | null {
  return current;
}
