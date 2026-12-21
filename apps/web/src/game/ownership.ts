import { estates } from "@game/engine";

export interface OwnedSet {
  /** A colour group's id, or "transit" / "utility". */
  id: string;
  name: string;
  /** Group colour; null for stations and utilities. */
  color: string | null;
  /** Owned tile indices, in board order. */
  tiles: number[];
  /** How many tiles the set has on the board. */
  total: number;
}

export interface Holdings {
  player: string;
  sets: OwnedSet[];
  count: number;
  mortgaged: number;
  houses: number;
  hotels: number;
}

/**
 * Who owns what (the "Who owns what" sheet): each player still in the game, their lots grouped
 * by colour set in board order, then stations, then utilities. `forSale` counts lots nobody owns.
 */
export function ownership(state: estates.EstatesState): { players: Holdings[]; forSale: number } {
  const map = state.config.map;
  const setOf = (t: estates.BuyableTile): { id: string; name: string; color: string | null } => {
    if (t.kind === "property") {
      const g = map.groups.find((x) => x.id === t.group);
      return { id: t.group, name: g?.name ?? t.group, color: g?.color ?? null };
    }
    return t.kind === "transit"
      ? { id: "transit", name: "Stations", color: null }
      : { id: "utility", name: "Utilities", color: null };
  };
  const totals = new Map<string, number>();
  const order: string[] = [];
  map.tiles.forEach((t) => {
    if (!estates.isBuyableTile(t)) return;
    const { id } = setOf(t);
    if (!totals.has(id)) order.push(id);
    totals.set(id, (totals.get(id) ?? 0) + 1);
  });
  // Colour groups by price (board order), then stations and utilities.
  const rank = (id: string) =>
    id === "transit" ? order.length : id === "utility" ? order.length + 1 : order.indexOf(id);

  let forSale = 0;
  const byPlayer = new Map<string, Holdings>(
    state.players
      .filter((p) => p.status !== "bankrupt")
      .map((p) => [p.id, { player: p.id, sets: [], count: 0, mortgaged: 0, houses: 0, hotels: 0 }]),
  );
  map.tiles.forEach((t, i) => {
    if (!estates.isBuyableTile(t)) return;
    const ps = state.properties[i];
    const h = ps?.owner ? byPlayer.get(ps.owner) : undefined;
    if (!ps || !h) {
      if (!ps?.owner) forSale++;
      return;
    }
    const info = setOf(t);
    let set = h.sets.find((x) => x.id === info.id);
    if (!set) {
      set = { ...info, tiles: [], total: totals.get(info.id) ?? 0 };
      h.sets.push(set);
    }
    set.tiles.push(i);
    h.count++;
    if (ps.mortgaged) h.mortgaged++;
    if (ps.buildings === 5) h.hotels++;
    else h.houses += ps.buildings;
  });
  for (const h of byPlayer.values()) h.sets.sort((a, b) => rank(a.id) - rank(b.id));
  return { players: [...byPlayer.values()], forSale };
}
