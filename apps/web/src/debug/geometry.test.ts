import { describe, expect, it } from "vitest";
import { tileCell, tileSide } from "./geometry";

describe("board geometry", () => {
  it("puts the four corners of a 40-tile board in the grid corners", () => {
    expect(tileCell(0, 40)).toEqual({ row: 11, col: 11 });
    expect(tileCell(10, 40)).toEqual({ row: 11, col: 1 });
    expect(tileCell(20, 40)).toEqual({ row: 1, col: 1 });
    expect(tileCell(30, 40)).toEqual({ row: 1, col: 11 });
  });

  it("places every tile on a distinct ring cell for 32, 40 and 48 tiles", () => {
    for (const n of [32, 40, 48]) {
      const cells = new Set(Array.from({ length: n }, (_, i) => JSON.stringify(tileCell(i, n))));
      expect(cells.size).toBe(n);
    }
  });

  it("knows the sides", () => {
    expect(tileSide(0, 40)).toBe("corner");
    expect(tileSide(5, 40)).toBe("bottom");
    expect(tileSide(15, 40)).toBe("left");
    expect(tileSide(25, 40)).toBe("top");
    expect(tileSide(35, 40)).toBe("right");
  });
});
