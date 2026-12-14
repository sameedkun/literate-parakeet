import { describe, expect, it } from "vitest";
import { nextUint32, randomInt, rollDie, seedRng, shuffle } from "./rng";

describe("seeded RNG", () => {
  it("is deterministic per seed and differs across seeds", () => {
    const a = seedRng("alpha");
    expect(seedRng("alpha")).toEqual(a);
    expect(seedRng("alphb")).not.toEqual(a);
    expect(nextUint32(a)).toEqual(nextUint32(seedRng("alpha")));
  });

  it("state is JSON-serializable and resumes identically", () => {
    let rng = seedRng("json");
    for (let i = 0; i < 10; i++) rng = nextUint32(rng)[1];
    const restored = JSON.parse(JSON.stringify(rng));
    expect(nextUint32(restored)).toEqual(nextUint32(rng));
  });

  it("randomInt stays in range and covers all values", () => {
    let rng = seedRng("range");
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const [v, next] = randomInt(rng, 7);
      rng = next;
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(7);
      seen.add(v);
    }
    expect(seen.size).toBe(7);
    expect(() => randomInt(rng, 0)).toThrow();
  });

  it("dice are roughly uniform", () => {
    let rng = seedRng("dice");
    const counts = [0, 0, 0, 0, 0, 0];
    const n = 60_000;
    for (let i = 0; i < n; i++) {
      const [v, next] = rollDie(rng, 6);
      rng = next;
      counts[v - 1]! += 1;
    }
    for (const c of counts) expect(Math.abs(c - n / 6)).toBeLessThan(n * 0.01);
  });

  it("shuffle returns a permutation without mutating the input", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const [out] = shuffle(seedRng("shuffle"), input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...out].sort((a, b) => a - b)).toEqual(input);
    expect(out).not.toEqual(input);
  });
});
