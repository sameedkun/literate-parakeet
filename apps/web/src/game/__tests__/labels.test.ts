import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { defaultLabel, tileLabel } from "../labels";

describe("tile labels", () => {
  it("uses the map's hand-picked label", () => {
    const map = estates.BUILT_IN_MAPS.pakistan!;
    expect(tileLabel(map.tiles[39]!)).toBe("KHI");
  });

  it("makes a label of up to three letters from the name when a map has none", () => {
    expect(defaultLabel("Spice Street")).toBe("SPI");
    expect(defaultLabel("Observatory Hill")).toBe("OBS");
    expect(defaultLabel("Shin-Osaka Station")).toBe("SHI");
    expect(defaultLabel("D.G. Khan")).toBe("D");
    for (const map of Object.values(estates.BUILT_IN_MAPS)) {
      for (const tile of map.tiles) {
        const { label: _, ...plain } = tile;
        expect(tileLabel(plain as estates.TileDef)).toMatch(/^\S.{0,9}$/u);
      }
    }
  });

  it("names the corners plainly", () => {
    expect(tileLabel({ kind: "go", name: "Start" })).toBe("START");
    expect(tileLabel({ kind: "goToJail", name: "Go To Jail" })).toBe("GO TO JAIL");
  });
});
