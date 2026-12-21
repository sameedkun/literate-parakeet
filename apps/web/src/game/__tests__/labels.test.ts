import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { defaultLabel, tileLabel } from "../labels";

describe("tile labels", () => {
  it("uses the map's hand-picked label", () => {
    const map = estates.BUILT_IN_MAPS.pakistan!;
    expect(tileLabel(map.tiles[39]!)).toBe("KHI");
  });

  it("makes a 1–5 character label from the name when a map has none", () => {
    expect(defaultLabel("Spice Street")).toBe("SPICE");
    expect(defaultLabel("Observatory Hill")).toBe("OBSE");
    expect(defaultLabel("Shin-Osaka Station")).toBe("SHIN");
    expect(defaultLabel("D.G. Khan")).toBe("D");
    for (const map of Object.values(estates.BUILT_IN_MAPS)) {
      for (const tile of map.tiles) {
        const { label: _, ...plain } = tile;
        expect(tileLabel(plain as estates.TileDef)).toMatch(/^\S{1,5}$/u);
      }
    }
  });

  it("names the corners plainly", () => {
    expect(tileLabel({ kind: "go", name: "Start" })).toBe("GO");
    expect(tileLabel({ kind: "goToJail", name: "Go To Jail" })).toBe("JAIL!");
  });
});
