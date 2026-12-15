/**
 * Places board tiles on a square ring. Tile 0 (Start) is the bottom-right corner; play runs
 * along the bottom to the left, up the left side, along the top, and down the right side.
 * Returns 1-based CSS grid coordinates on a (side + 1) × (side + 1) grid.
 */
export function tileCell(index: number, tileCount: number): { row: number; col: number } {
  if (tileCount % 4 !== 0) throw new Error(`Board size must be a multiple of 4, got ${tileCount}`);
  const s = tileCount / 4;
  let row: number;
  let col: number;
  if (index <= s) {
    row = s;
    col = s - index;
  } else if (index <= 2 * s) {
    row = s - (index - s);
    col = 0;
  } else if (index <= 3 * s) {
    row = 0;
    col = index - 2 * s;
  } else {
    row = index - 3 * s;
    col = s;
  }
  return { row: row + 1, col: col + 1 };
}

/** Which side of the board a tile is on (for orienting its colour band). */
export function tileSide(
  index: number,
  tileCount: number,
): "bottom" | "left" | "top" | "right" | "corner" {
  const s = tileCount / 4;
  if (index % s === 0) return "corner";
  if (index < s) return "bottom";
  if (index < 2 * s) return "left";
  if (index < 3 * s) return "top";
  return "right";
}
