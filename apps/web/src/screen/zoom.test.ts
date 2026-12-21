import { describe, expect, it } from "vitest";
import { clampView, IDENTITY, zoomAt, ZOOM_MAX } from "./zoom";

describe("board zoom", () => {
  it("zooms about a point, keeping that point still", () => {
    const v = zoomAt(IDENTITY, 2, 100, 50);
    expect(v).toEqual({ scale: 2, x: -100, y: -50 });
    // The point (100, 50) maps to 100 * 2 - 100 = 100 on screen: unchanged.
    expect(100 * v.scale + v.x).toBe(100);
  });

  it("keeps the zoomed board covering its box and the scale between 1 and the maximum", () => {
    expect(clampView({ scale: 2, x: 50, y: -900 }, 400, 400)).toEqual({ scale: 2, x: 0, y: -400 });
    expect(clampView({ scale: 9, x: 0, y: 0 }, 400, 400).scale).toBe(ZOOM_MAX);
    expect(clampView({ scale: 0.5, x: -20, y: 3 }, 400, 400)).toEqual(IDENTITY);
  });
});
