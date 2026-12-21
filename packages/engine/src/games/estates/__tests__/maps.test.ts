import { describe, expect, it } from "vitest";
import { BUILT_IN_MAPS, parseMap, validateMapSemantics, type MapDefinition } from "../maps";
import { buyableTileIndices } from "../board";
import classicJson from "../maps/classic.json";

const clone = (): MapDefinition => structuredClone(BUILT_IN_MAPS.classic!) as MapDefinition;

describe("built-in maps", () => {
  it.each(Object.keys(BUILT_IN_MAPS))(
    "%s is valid with 40 tiles, 22 properties, 4 transit, 2 utilities",
    (id) => {
      const map = BUILT_IN_MAPS[id]!;
      expect(validateMapSemantics(map)).toEqual([]);
      expect(map.tiles).toHaveLength(40);
      expect(map.tiles.filter((t) => t.kind === "property")).toHaveLength(22);
      expect(map.tiles.filter((t) => t.kind === "transit")).toHaveLength(4);
      expect(map.tiles.filter((t) => t.kind === "utility")).toHaveLength(2);
      expect(buyableTileIndices(map)).toHaveLength(28);
    },
  );

  it("Pakistan's most expensive group is Islamabad and Karachi; Lahore leads the group below", () => {
    const map = BUILT_IN_MAPS.pakistan!;
    const props = map.tiles.filter((t) => t.kind === "property");
    const inGroup = (g: string | undefined) =>
      props.filter((p) => p.group === g).map((p) => p.name);
    expect(inGroup(map.groups.at(-1)?.id)).toEqual(["Islamabad", "Karachi"]);
    expect(inGroup(map.groups.at(-2)?.id)).toEqual(["Murree", "Rawalpindi", "Lahore"]);
    const lahore = props.find((p) => p.name === "Lahore")!;
    expect(lahore.group).toBe("lahore-potohar");
    expect(lahore.price).toBe(
      Math.max(...props.filter((p) => p.group === lahore.group).map((p) => p.price)),
    );
    const maxPrice = Math.max(...props.map((p) => p.price));
    expect(props.find((p) => p.price === maxPrice)?.name).toBe("Karachi");
  });

  it("Japan's most expensive group is Osaka and Tokyo; Kyoto leads Kansai", () => {
    const map = BUILT_IN_MAPS.japan!;
    const props = map.tiles.filter((t) => t.kind === "property");
    const inGroup = (g: string | undefined) =>
      props.filter((p) => p.group === g).map((p) => p.name);
    expect(inGroup(map.groups.at(-1)?.id)).toEqual(["Osaka", "Tokyo"]);
    expect(inGroup(map.groups.at(-2)?.id)).toEqual(["Nara", "Kobe", "Kyoto"]);
    const maxPrice = Math.max(...props.map((p) => p.price));
    expect(props.find((p) => p.price === maxPrice)?.name).toBe("Tokyo");
    expect(map.currency.symbol).toBe("¥");
  });

  it("lots have hand-picked three-letter labels, unique on each map", () => {
    for (const map of Object.values(BUILT_IN_MAPS)) {
      const lots = map.tiles.filter((t) => "id" in t).map((t) => t.label);
      expect(new Set(lots).size, map.id).toBe(lots.length);
      for (const label of lots) expect(label, map.id).toMatch(/^[A-Z]{3}$/);
      // Every other tile has one too, except Go To Jail (the app writes it out in full).
      for (const t of map.tiles) {
        if (t.kind === "goToJail") expect(t.label).toBeUndefined();
        else expect(t.label, `${map.id} ${t.name}`).toMatch(/^.{1,5}$/u);
      }
    }
  });

  it("rent tables increase with each building level", () => {
    for (const map of Object.values(BUILT_IN_MAPS)) {
      for (const t of map.tiles) {
        if (t.kind !== "property") continue;
        for (let i = 1; i < t.rent.length; i++) expect(t.rent[i]!).toBeGreaterThan(t.rent[i - 1]!);
      }
    }
  });
});

describe("parseMap", () => {
  it("accepts the built-in JSON", () => {
    expect(parseMap(classicJson).ok).toBe(true);
  });

  it("rejects malformed shapes", () => {
    const r = parseMap({ ...clone(), tiles: [{ kind: "property", id: "x" }] });
    expect(r.ok).toBe(false);
  });

  it("rejects unknown fields", () => {
    const r = parseMap({ ...clone(), extra: true });
    expect(r.ok).toBe(false);
  });

  it("rejects bad board sizes and missing special tiles", () => {
    const map = clone();
    map.tiles = map.tiles.slice(0, 39);
    const errors = validateMapSemantics(map).map((e) => e.message);
    expect(errors.some((m) => m.includes("32, 40, 48"))).toBe(true);
    expect(errors.some((m) => m.includes('"goToJail"'))).toBe(false);

    const noJail = clone();
    noJail.tiles[10] = { kind: "freeParking", name: "Oops" };
    expect(validateMapSemantics(noJail).some((e) => e.message.includes('"jail"'))).toBe(true);
  });

  it("rejects duplicate ids, unknown groups and decks, and bad card targets", () => {
    const map = clone();
    const t1 = map.tiles[1];
    const t3 = map.tiles[3];
    if (t1?.kind !== "property" || t3?.kind !== "property") throw new Error("fixture");
    t3.id = t1.id;
    const i = map.tiles.findIndex((t) => t.kind === "property" && t.id === "willow-walk");
    map.tiles[i] = { ...(map.tiles[i] as Extract<typeof t1, { kind: "property" }>), group: "nope" };
    map.tiles[2] = { kind: "card", name: "X", deck: "missing" };
    map.decks[0]!.cards[0]!.effect = { kind: "moveTo", tile: 99, collectGo: true };
    const messages = validateMapSemantics(map).map((e) => e.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringContaining("duplicate tile id"),
        expect.stringContaining('unknown group "nope"'),
        expect.stringContaining('unknown deck "missing"'),
        "tile out of range",
      ]),
    );
  });

  it("requires group sizes of 2–4 and transit rent per transit tile", () => {
    const map = clone();
    const t = map.tiles.find((x) => x.kind === "transit");
    if (t?.kind !== "transit") throw new Error("fixture");
    t.rent = [10, 20];
    map.tiles[1] = { kind: "tax", name: "Tax", amount: 10 };
    const messages = validateMapSemantics(map).map((e) => e.message);
    expect(messages.some((m) => m.includes("group must have 2–4"))).toBe(true);
    expect(messages.some((m) => m.includes("one rent per transit"))).toBe(true);
  });
});

describe("tile labels", () => {
  it("rejects labels longer than five characters or padded with spaces", () => {
    for (const label of ["TOOLONG", " LHR", "LHR ", ""]) {
      const map = clone();
      map.tiles[1] = { ...(map.tiles[1] as MapDefinition["tiles"][number]), label };
      expect(parseMap(map).ok, JSON.stringify(label)).toBe(false);
    }
  });

  it("rejects two lots with the same label (case-insensitive), but repeats on cards are fine", () => {
    const map = clone();
    map.tiles[1] = { ...(map.tiles[1] as MapDefinition["tiles"][number]), label: "same" };
    map.tiles[3] = { ...(map.tiles[3] as MapDefinition["tiles"][number]), label: "SAME" };
    expect(validateMapSemantics(map).map((e) => e.message)).toEqual([
      expect.stringContaining('label "SAME" is also tile 1'),
    ]);
    expect(validateMapSemantics(clone())).toEqual([]);
  });
});

describe("map JSON schema", () => {
  it("the committed map.schema.json is up to date (run pnpm --filter @game/engine gen:map-schema)", async () => {
    const { mapJsonSchema } = await import("../maps/json-schema");
    const committed = await import("../maps/map.schema.json");
    expect(JSON.parse(JSON.stringify(mapJsonSchema()))).toEqual(
      JSON.parse(JSON.stringify(committed.default)),
    );
  });
});
