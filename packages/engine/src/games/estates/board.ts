/**
 * Pure queries over the state. Used by the engine, the view, bots and invariants.
 */
import type { PlayerId } from "../../core/game-module";
import type { BuyableTile, ColorGroup, MapDefinition, TileDef } from "./maps/schema";
import type { EstatesState } from "./types/state";

/** The public parts of the state these queries need; both the state and a player view fit. */
export type BoardState = Pick<EstatesState, "config" | "properties" | "players">;

export function isBuyableTile(t: TileDef | undefined): t is BuyableTile {
  return t?.kind === "property" || t?.kind === "transit" || t?.kind === "utility";
}

export function buyableTileIndices(map: MapDefinition): number[] {
  const out: number[] = [];
  map.tiles.forEach((t, i) => {
    if (isBuyableTile(t)) out.push(i);
  });
  return out;
}

export function groupTileIndices(map: MapDefinition, groupId: string): number[] {
  const out: number[] = [];
  map.tiles.forEach((t, i) => {
    if (t.kind === "property" && t.group === groupId) out.push(i);
  });
  return out;
}

export function getGroup(map: MapDefinition, groupId: string): ColorGroup {
  const g = map.groups.find((x) => x.id === groupId);
  if (!g) throw new Error(`Unknown group ${groupId}`);
  return g;
}

export function mortgageValue(t: BuyableTile): number {
  return t.mortgage ?? Math.floor(t.price / 2);
}

export function hotelCost(g: ColorGroup): number {
  return g.hotelCost ?? g.houseCost;
}

/** Cost of the buildings currently on a tile (levels 1–4 = houses, 5 = 4 houses + hotel). */
export function buildingCostOnTile(map: MapDefinition, tileIndex: number, level: number): number {
  const t = map.tiles[tileIndex];
  if (t?.kind !== "property" || level === 0) return 0;
  const g = getGroup(map, t.group);
  return level === 5 ? 4 * g.houseCost + hotelCost(g) : level * g.houseCost;
}

export function ownsWholeGroup(s: BoardState, owner: PlayerId, groupId: string): boolean {
  return groupTileIndices(s.config.map, groupId).every((i) => s.properties[i]?.owner === owner);
}

export function countOwnedOfKind(
  s: BoardState,
  owner: PlayerId,
  kind: "transit" | "utility",
): number {
  let n = 0;
  s.config.map.tiles.forEach((t, i) => {
    if (t.kind === kind && s.properties[i]?.owner === owner) n++;
  });
  return n;
}

export interface RentOptions {
  /** Dice total used for utility rent. */
  diceTotal: number;
  /** Card effect: multiply transit rent. */
  transitMultiplier?: number;
  /** Card effect: utility rent = this × diceTotal, regardless of how many are owned. */
  utilityFixedMultiplier?: number;
}

/** Rent owed for landing on a tile, ignoring who lands (0 if unowned or mortgaged). */
export function rentFor(s: BoardState, tileIndex: number, opts: RentOptions): number {
  const t = s.config.map.tiles[tileIndex];
  const ps = s.properties[tileIndex];
  if (!isBuyableTile(t) || !ps || ps.owner === null || ps.mortgaged) return 0;
  const owner = ps.owner;
  const rules = s.config.rules;
  switch (t.kind) {
    case "property": {
      if (ps.buildings > 0) return t.rent[ps.buildings];
      let rent = t.rent[0];
      if (rules.doubleRentOnFullUnbuiltSet && ownsWholeGroup(s, owner, t.group)) {
        const broken =
          rules.mortgagedBreaksSetBonus &&
          groupTileIndices(s.config.map, t.group).some((i) => s.properties[i]?.mortgaged);
        if (!broken) rent *= 2;
      }
      return rent;
    }
    case "transit": {
      const n = countOwnedOfKind(s, owner, "transit");
      const base = t.rent[Math.min(n, t.rent.length) - 1] ?? 0;
      return base * (opts.transitMultiplier ?? 1);
    }
    case "utility": {
      if (opts.utilityFixedMultiplier !== undefined) {
        return opts.utilityFixedMultiplier * opts.diceTotal;
      }
      const n = countOwnedOfKind(s, owner, "utility");
      const mult = t.diceMultiplier[Math.min(n, t.diceMultiplier.length) - 1] ?? 0;
      return mult * opts.diceTotal;
    }
  }
}

/**
 * Net worth: cash + property value (price, minus the mortgage value if mortgaged) + building
 * cost. Used for turn/time-limit winners.
 */
export function netWorth(s: BoardState, playerId: PlayerId): number {
  const p = s.players.find((x) => x.id === playerId);
  if (!p || p.status === "bankrupt") return 0;
  let total = p.cash;
  s.config.map.tiles.forEach((t, i) => {
    const ps = s.properties[i];
    if (!isBuyableTile(t) || ps?.owner !== playerId) return;
    total += ps.mortgaged ? t.price - mortgageValue(t) : t.price;
    total += buildingCostOnTile(s.config.map, i, ps.buildings);
  });
  return total;
}
