import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { howToPlay } from "./howto";

const text = (presetId: string, mapId = "classic") => {
  const c = estates.configFromPreset(presetId, { mapId });
  return howToPlay(c)
    .flatMap((s) => s.lines)
    .join("\n");
};

describe("how to play", () => {
  it("states the chosen preset's numbers", () => {
    expect(text("classic")).toContain("1,500");
    expect(text("quick")).toContain("2,500");
    expect(text("quick")).toContain("after round 30");
    expect(text("quick")).toContain("dealt 2 random lots");
  });
  it("uses the board's currency", () => {
    expect(text("classic", "japan")).toContain("¥");
  });
  it("never leaves an unfilled placeholder", () => {
    for (const map of Object.keys(estates.BUILT_IN_MAPS))
      expect(text("classic", map)).not.toMatch(/undefined|\{rest\}|NaN/);
  });
});
