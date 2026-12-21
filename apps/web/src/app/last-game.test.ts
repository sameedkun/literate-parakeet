import { describe, expect, it } from "vitest";
import { describeLastGame, type LastGame } from "./last-game";

const players: LastGame["players"] = [
  { name: "Hana", human: true, token: 0, level: "normal" },
  { name: "Bilal", human: false, token: 1, level: "normal" },
];

describe("Play again note", () => {
  it("names the rules preset the way Setup does, not by its id", () => {
    expect(describeLastGame({ mapId: "classic", presetId: "quick", tweaks: {}, players })).toBe(
      "Classic board, Quick rules, 1 person and 1 bot",
    );
  });
  it("says custom rules when the preset was changed", () => {
    expect(
      describeLastGame({
        mapId: "classic",
        presetId: "classic",
        tweaks: { turnLimit: 10 },
        players,
      }),
    ).toBe("Classic board, custom rules, 1 person and 1 bot");
  });
});
