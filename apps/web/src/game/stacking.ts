/** How tokens share a tile (docs/proposals/0002 §3): up to 3 shown, offset; then a "+N" badge. */
export const MAX_SHOWN_TOKENS = 3;

export interface TokenSlot {
  player: string;
  /** Offset index (0 = front-most position, drawn on top). */
  index: number;
}

export function stackTokens(
  players: readonly string[],
  current: string | null,
): { shown: TokenSlot[]; extra: number } {
  // The current player goes first so they're always visible and on top.
  const ordered =
    current && players.includes(current)
      ? [current, ...players.filter((p) => p !== current)]
      : [...players];
  const shown = ordered.slice(0, MAX_SHOWN_TOKENS).map((player, index) => ({ player, index }));
  return { shown, extra: Math.max(0, ordered.length - MAX_SHOWN_TOKENS) };
}
