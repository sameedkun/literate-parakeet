import { describe, expect, it } from "vitest";
import { awardsFrom } from "./insights";

describe("awards", () => {
  it("names every player tied for the top and skips empty ones", () => {
    const awards = awardsFrom(["a", "b", "c"], {
      owned: { a: 3, b: 3, c: 1 },
      jailTurns: { a: 0, b: 0, c: 0 },
      doubles: { a: 1, b: 1, c: 1 },
    });
    expect(awards.map((a) => a.id)).toEqual(["landlord"]);
    expect(awards[0]?.winners).toEqual(["a", "b"]);
  });
  it("gives no award for tallies it wasn't given", () => {
    expect(awardsFrom(["a"], {})).toEqual([]);
  });
});
