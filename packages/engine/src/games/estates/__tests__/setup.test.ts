import { describe, expect, it } from "vitest";
import { configFromPreset, getPreset } from "../config/presets";
import { DEFAULT_RULES, resolveRules } from "../config/rules";
import { setup } from "../setup";
import { newGame, seats } from "./helpers";

describe("rule config", () => {
  it("layers presets and tweaks over the defaults", () => {
    const rules = resolveRules(
      { startingCash: 2000 },
      { jailFine: 75, timers: { bidSeconds: 15 } },
    );
    expect(rules.startingCash).toBe(2000);
    expect(rules.jailFine).toBe(75);
    expect(rules.timers.bidSeconds).toBe(15);
    expect(rules.timers.turnSeconds).toBeNull();
    expect(DEFAULT_RULES.startingCash).toBe(1500); // defaults not mutated
  });

  it("Quick preset overrides the agreed values", () => {
    const config = configFromPreset("quick");
    expect(config.rules).toMatchObject({
      startingCash: 2500,
      dealStartingProperties: 2,
      turnLimit: 30,
      speedDie: true,
    });
    expect(getPreset("classic")?.rules).toEqual({ randomizeTurnOrder: true });
    expect(configFromPreset("classic").rules.randomizeTurnOrder).toBe(true);
    expect(configFromPreset("quick").rules.randomizeTurnOrder).toBe(true);
  });
});

describe("setup", () => {
  const config = configFromPreset("classic");

  it("rejects too few or too many players and bad seat ids", () => {
    expect(setup({ config, seed: "s", seats: seats(1) }).ok).toBe(false);
    expect(setup({ config, seed: "s", seats: seats(9) }).ok).toBe(false);
    const dup = [...seats(2), { id: "p1", name: "Dup", isBot: false }];
    expect(setup({ config, seed: "s", seats: dup }).ok).toBe(false);
    const sys = [{ id: "system", name: "Sneaky", isBot: false }, ...seats(1)];
    expect(setup({ config, seed: "s", seats: sys }).ok).toBe(false);
  });

  it("rejects invalid rules", () => {
    const bad = { ...config, rules: { ...config.rules, startingCash: -5 } };
    expect(setup({ config: bad, seed: "s", seats: seats(2) }).ok).toBe(false);
  });

  it("is deterministic for the same seed and varies with the seed", () => {
    const a = setup({ config, seed: "same", seats: seats(4) });
    const b = setup({ config, seed: "same", seats: seats(4) });
    expect(a).toEqual(b);
    const orders = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const r = setup({ config, seed: `seed-${i}`, seats: seats(4) });
      if (r.ok) orders.add(r.value.players.map((p) => p.id).join(","));
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it("starts everyone on GO with starting cash and shuffled decks", () => {
    const s = newGame({ players: 3 });
    expect(s.players.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
    for (const p of s.players) expect(p).toMatchObject({ cash: 1500, position: 0, jail: null });
    expect(s.turn).toMatchObject({ player: "p1", phase: { kind: "preRoll" } });
    expect(s.bank).toEqual({ houses: 32, hotels: 12 });
    expect(s.decks.fortune?.drawPile).toHaveLength(16);
    expect(s.decks.fund?.drawPile).toHaveLength(14);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it("deals starting properties and seeds the jackpot when enabled", () => {
    const s = newGame({
      players: 3,
      rules: {
        dealStartingProperties: 2,
        freeParkingJackpot: true,
        freeParkingJackpotSeed: 100,
        limitedBuildings: false,
      },
    });
    for (const p of s.players) {
      expect(Object.values(s.properties).filter((ps) => ps.owner === p.id)).toHaveLength(2);
    }
    expect(s.pot).toBe(100);
    expect(s.bank).toEqual({ houses: null, hotels: null });
  });
});
