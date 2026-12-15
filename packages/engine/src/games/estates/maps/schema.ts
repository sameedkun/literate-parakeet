import { z } from "zod";
import type { Result } from "../../../core/result";

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

export type RentTable = [number, number, number, number, number, number]; // base, 1–4 houses, hotel

export interface ColorGroup {
  id: string;
  name: string;
  color: string;
  houseCost: number;
  /** Defaults to houseCost. */
  hotelCost?: number;
}

export interface PropertyTile {
  kind: "property";
  id: string;
  name: string;
  /** Shorter name the board shows when the full name does not fit on the tile. */
  shortName?: string;
  group: string;
  price: number;
  /** Defaults to floor(price / 2). */
  mortgage?: number;
  rent: RentTable;
}

export interface TransitTile {
  kind: "transit";
  id: string;
  name: string;
  /** Shorter name the board shows when the full name does not fit on the tile. */
  shortName?: string;
  price: number;
  mortgage?: number;
  /** Rent by number of transit tiles owned (index 0 = owns one). */
  rent: number[];
}

export interface UtilityTile {
  kind: "utility";
  id: string;
  name: string;
  /** Shorter name the board shows when the full name does not fit on the tile. */
  shortName?: string;
  price: number;
  mortgage?: number;
  /** Dice multiplier by number of utilities owned (index 0 = owns one). */
  diceMultiplier: number[];
}

export type BuyableTile = PropertyTile | TransitTile | UtilityTile;

export type TileDef =
  | { kind: "go"; name: string; shortName?: string }
  | PropertyTile
  | TransitTile
  | UtilityTile
  | { kind: "tax"; name: string; shortName?: string; amount: number }
  | { kind: "card"; name: string; shortName?: string; deck: string }
  | { kind: "jail"; name: string; shortName?: string }
  | { kind: "goToJail"; name: string; shortName?: string }
  | { kind: "freeParking"; name: string; shortName?: string };

export type CardEffect =
  | { kind: "moveTo"; tile: number; collectGo: boolean }
  | { kind: "moveBy"; steps: number }
  | {
      kind: "moveToNearest";
      tileKind: "transit" | "utility";
      rentMultiplier?: number;
      fixedDiceMultiplier?: number;
    }
  | { kind: "bank"; amount: number }
  | { kind: "eachPlayer"; amount: number }
  | { kind: "repairs"; perHouse: number; perHotel: number }
  | { kind: "goToJail" }
  | { kind: "getOutOfJail" };

export interface CardDef {
  id: string;
  text: string;
  effect: CardEffect;
  /** Default 1. */
  copies?: number;
}

export interface DeckDef {
  id: string;
  name: string;
  cards: CardDef[];
}

export interface MapDefinition {
  schemaVersion: 1;
  id: string;
  name: string;
  currency: { symbol: string; position: "prefix" | "suffix" };
  groups: ColorGroup[];
  tiles: TileDef[];
  decks: DeckDef[];
}

export const BOARD_SIZES = [32, 40, 48] as const;

// ---------------------------------------------------------------------------------------------
// Zod schema (shape). Semantic checks are in validateMapSemantics.
// ---------------------------------------------------------------------------------------------

const money = z.number().int().nonnegative();
const id = z.string().min(1);
const name = z.string().min(1);
const shortName = z.string().min(1).optional();

const colorGroupSchema = z.strictObject({
  id,
  name,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb"),
  houseCost: money,
  hotelCost: money.optional(),
});

const propertySchema = z.strictObject({
  kind: z.literal("property"),
  id,
  name,
  shortName,
  group: id,
  price: money,
  mortgage: money.optional(),
  rent: z.tuple([money, money, money, money, money, money]),
});

const transitSchema = z.strictObject({
  kind: z.literal("transit"),
  id,
  name,
  shortName,
  price: money,
  mortgage: money.optional(),
  rent: z.array(money).min(1),
});

const utilitySchema = z.strictObject({
  kind: z.literal("utility"),
  id,
  name,
  shortName,
  price: money,
  mortgage: money.optional(),
  diceMultiplier: z.array(z.number().int().positive()).min(1),
});

const tileSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("go"), name, shortName }),
  propertySchema,
  transitSchema,
  utilitySchema,
  z.strictObject({ kind: z.literal("tax"), name, shortName, amount: money }),
  z.strictObject({ kind: z.literal("card"), name, shortName, deck: id }),
  z.strictObject({ kind: z.literal("jail"), name, shortName }),
  z.strictObject({ kind: z.literal("goToJail"), name, shortName }),
  z.strictObject({ kind: z.literal("freeParking"), name, shortName }),
]);

const cardEffectSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("moveTo"),
    tile: z.number().int().nonnegative(),
    collectGo: z.boolean(),
  }),
  z.strictObject({ kind: z.literal("moveBy"), steps: z.number().int() }),
  z.strictObject({
    kind: z.literal("moveToNearest"),
    tileKind: z.enum(["transit", "utility"]),
    rentMultiplier: z.number().int().positive().optional(),
    fixedDiceMultiplier: z.number().int().positive().optional(),
  }),
  z.strictObject({ kind: z.literal("bank"), amount: z.number().int() }),
  z.strictObject({ kind: z.literal("eachPlayer"), amount: z.number().int() }),
  z.strictObject({ kind: z.literal("repairs"), perHouse: money, perHotel: money }),
  z.strictObject({ kind: z.literal("goToJail") }),
  z.strictObject({ kind: z.literal("getOutOfJail") }),
]);

const deckSchema = z.strictObject({
  id,
  name,
  cards: z
    .array(
      z.strictObject({
        id,
        text: z.string().min(1),
        effect: cardEffectSchema,
        copies: z.number().int().positive().optional(),
      }),
    )
    .min(1),
});

export const mapSchema = z.strictObject({
  $schema: z.string().optional(),
  schemaVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9-]+$/, "map id must be lowercase letters, digits and dashes"),
  name,
  currency: z.strictObject({ symbol: z.string().min(1), position: z.enum(["prefix", "suffix"]) }),
  groups: z.array(colorGroupSchema).min(1),
  tiles: z.array(tileSchema),
  decks: z.array(deckSchema),
});

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

export interface MapError {
  path: string;
  message: string;
}

export function validateMapSemantics(map: MapDefinition): MapError[] {
  const errors: MapError[] = [];
  const add = (path: string, message: string) => errors.push({ path, message });
  const size = map.tiles.length;

  if (!(BOARD_SIZES as readonly number[]).includes(size)) {
    add("tiles", `board must have ${BOARD_SIZES.join(", ")} tiles, has ${size}`);
  }
  if (map.tiles[0]?.kind !== "go") add("tiles[0]", "tile 0 must be the go tile");
  for (const kind of ["go", "jail", "goToJail"] as const) {
    const count = map.tiles.filter((t) => t.kind === kind).length;
    if (count !== 1) add("tiles", `exactly one "${kind}" tile required, found ${count}`);
  }

  const groupIds = new Set<string>();
  for (const [i, g] of map.groups.entries()) {
    if (groupIds.has(g.id)) add(`groups[${i}].id`, `duplicate group id "${g.id}"`);
    groupIds.add(g.id);
  }

  const tileIds = new Set<string>();
  const deckIds = new Set(map.decks.map((d) => d.id));
  const groupSizes = new Map<string, number>();
  map.tiles.forEach((t, i) => {
    if (t.kind === "property" || t.kind === "transit" || t.kind === "utility") {
      if (tileIds.has(t.id)) add(`tiles[${i}].id`, `duplicate tile id "${t.id}"`);
      tileIds.add(t.id);
      if (t.mortgage !== undefined && t.mortgage > t.price) {
        add(`tiles[${i}].mortgage`, "mortgage value cannot exceed price");
      }
    }
    if (t.kind === "property") {
      if (!groupIds.has(t.group)) add(`tiles[${i}].group`, `unknown group "${t.group}"`);
      groupSizes.set(t.group, (groupSizes.get(t.group) ?? 0) + 1);
    }
    if (t.kind === "card" && !deckIds.has(t.deck)) {
      add(`tiles[${i}].deck`, `unknown deck "${t.deck}"`);
    }
  });
  for (const g of map.groups) {
    const n = groupSizes.get(g.id) ?? 0;
    if (n < 2 || n > 4) add(`groups.${g.id}`, `group must have 2–4 properties, has ${n}`);
  }

  const transitCount = map.tiles.filter((t) => t.kind === "transit").length;
  const utilityCount = map.tiles.filter((t) => t.kind === "utility").length;
  map.tiles.forEach((t, i) => {
    if (t.kind === "transit" && t.rent.length !== transitCount) {
      add(`tiles[${i}].rent`, `needs one rent per transit tile on the board (${transitCount})`);
    }
    if (t.kind === "utility" && t.diceMultiplier.length !== utilityCount) {
      add(`tiles[${i}].diceMultiplier`, `needs one multiplier per utility (${utilityCount})`);
    }
  });

  const seenDecks = new Set<string>();
  for (const [d, deck] of map.decks.entries()) {
    if (seenDecks.has(deck.id)) add(`decks[${d}].id`, `duplicate deck id "${deck.id}"`);
    seenDecks.add(deck.id);
    const cardIds = new Set<string>();
    for (const [c, card] of deck.cards.entries()) {
      const path = `decks[${d}].cards[${c}]`;
      if (cardIds.has(card.id)) add(`${path}.id`, `duplicate card id "${card.id}"`);
      cardIds.add(card.id);
      const e = card.effect;
      if (e.kind === "moveTo" && e.tile >= size) add(`${path}.effect.tile`, "tile out of range");
      if (e.kind === "moveToNearest") {
        const count = e.tileKind === "transit" ? transitCount : utilityCount;
        if (count === 0) add(`${path}.effect`, `board has no ${e.tileKind} tiles`);
      }
    }
  }
  return errors;
}

/** Parses and validates untrusted map JSON. */
export function parseMap(json: unknown): Result<MapDefinition, MapError[]> {
  const parsed = mapSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }
  const { $schema: _ignored, ...map } = parsed.data;
  const result = map as MapDefinition;
  const errors = validateMapSemantics(result);
  return errors.length > 0 ? { ok: false, error: errors } : { ok: true, value: result };
}
