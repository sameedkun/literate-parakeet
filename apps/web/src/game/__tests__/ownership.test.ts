import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { ownership } from "../ownership";

function game(): estates.EstatesState {
  const config = estates.configFromPreset("classic", { mapId: "classic" });
  const r = estates.setup({
    config,
    seed: "own",
    seats: [
      { id: "a", name: "A", isBot: false },
      { id: "b", name: "B", isBot: false },
    ],
  });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe("who owns what", () => {
  it("groups each player's lots by set, in price order, with stations and utilities last", () => {
    const s = game();
    const own = (i: number, owner: string, extra: Partial<estates.PropertyState> = {}) => {
      s.properties[i] = { ...s.properties[i]!, owner, ...extra };
    };
    own(39, "a"); // Crown Heights (skyline)
    own(5, "a"); // North Station
    own(1, "a", { buildings: 2 }); // Mill Lane (old town)
    own(3, "a", { buildings: 5 }); // Tanners Yard
    own(6, "b", { mortgaged: true }); // Willow Walk (riverside)
    const { players, forSale } = ownership(s);
    const a = players.find((p) => p.player === "a")!;
    expect(a.sets.map((x) => [x.id, x.tiles, x.total])).toEqual([
      ["old-town", [1, 3], 2],
      ["skyline", [39], 2],
      ["transit", [5], 4],
    ]);
    expect(a).toMatchObject({ count: 4, houses: 2, hotels: 1, mortgaged: 0 });
    expect(players.find((p) => p.player === "b")).toMatchObject({ count: 1, mortgaged: 1 });
    expect(forSale).toBe(28 - 5);
  });
});
