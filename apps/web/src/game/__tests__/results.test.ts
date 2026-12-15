import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { resignNote, resultLine } from "../results";

function ended(
  reason: "turnLimit" | "lastPlayerStanding" | "timeLimit",
  round: number,
  limit: number | null,
) {
  const config = estates.configFromPreset("quick");
  return {
    config: { ...config, rules: { ...config.rules, turnLimit: limit } },
    round,
    result: { reason, winners: ["a"], ranking: [] },
  } as unknown as Parameters<typeof resultLine>[0];
}

describe("results screen text", () => {
  it("counts the rounds played at the round limit (the engine is already on the next round)", () => {
    expect(resultLine(ended("turnLimit", 31, 30))).toBe(
      "Richest at the round limit, after 30 rounds.",
    );
  });

  it("names the round for a last-player-standing win, without 'after 1 rounds'", () => {
    expect(resultLine(ended("lastPlayerStanding", 1, null))).toBe(
      "Last player standing, in round 1.",
    );
  });

  it("the resign confirmation says the properties are auctioned, not handed to the bank", () => {
    expect(resignNote("Player 1")).toContain("properties are auctioned");
    expect(resignNote("Player 1")).not.toContain("properties go back to the bank");
  });
});
