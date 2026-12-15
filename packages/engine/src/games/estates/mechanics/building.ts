/**
 * Building (houses/hotels) and mortgages.
 *
 * Each action has a pure `check*` function returning what would happen or why it's refused, so
 * getLegalActions and applyAction can never disagree.
 */
import type { PlayerId } from "../../../core/game-module";
import { getGroup, groupTileIndices, hotelCost, isBuyableTile, mortgageValue } from "../board";
import { emit, getPlayer, transfer, type Ctx } from "../context";
import { fail, type EstatesErrorCode } from "../types/errors";
import type { BuildingLevel, EstatesState } from "../types/state";

type Check<T> = { ok: true; value: T } | { ok: false; code: EstatesErrorCode; message: string };
const no = (code: EstatesErrorCode, message: string): Check<never> => ({
  ok: false,
  code,
  message,
});

/** Who may manage assets right now: the turn player before/after rolling or deciding a purchase,
 *  or the current debtor while raising cash. `raising` = selling/mortgaging (cash in). */
export function canManageAssets(s: EstatesState, playerId: PlayerId, raising: boolean): boolean {
  if (s.result) return false;
  const phase = s.turn.phase;
  if (phase.kind === "debt") return raising && phase.debts[0]?.debtor === playerId;
  if (s.turn.player !== playerId) return false;
  if (phase.kind === "preRoll" || phase.kind === "postRoll") return true;
  return phase.kind === "buyDecision" && raising;
}

function groupLevels(s: EstatesState, group: string): number[] {
  return groupTileIndices(s.config.map, group).map((i) => s.properties[i]?.buildings ?? 0);
}

// ------------------------------------------------------------------------------------------
// Building
// ------------------------------------------------------------------------------------------

export function checkBuild(s: EstatesState, playerId: PlayerId, tile: number): Check<number> {
  if (!canManageAssets(s, playerId, false)) return no("WRONG_PHASE", "You can't build now");
  const t = s.config.map.tiles[tile];
  const ps = s.properties[tile];
  if (t?.kind !== "property" || !ps) return no("NOT_BUYABLE", "Only properties can be built on");
  if (ps.owner !== playerId) return no("NOT_OWNER", "You don't own this property");
  const groupTiles = groupTileIndices(s.config.map, t.group);
  if (!groupTiles.every((i) => s.properties[i]?.owner === playerId)) {
    return no("INCOMPLETE_SET", "You need the whole group to build");
  }
  if (groupTiles.some((i) => s.properties[i]?.mortgaged)) {
    return no("ALREADY_MORTGAGED", "Unmortgage the whole group before building");
  }
  if (ps.buildings >= 5) return no("MAX_LEVEL", "This property already has a hotel");
  if (s.config.rules.evenBuild && ps.buildings > Math.min(...groupLevels(s, t.group))) {
    return no("UNEVEN_BUILD", "Build evenly across the group");
  }
  const g = getGroup(s.config.map, t.group);
  const toHotel = ps.buildings === 4;
  if (toHotel && s.bank.hotels !== null && s.bank.hotels < 1) {
    return no("NO_BUILDINGS_LEFT", "No hotels left in the bank");
  }
  if (!toHotel && s.bank.houses !== null && s.bank.houses < 1) {
    return no("NO_BUILDINGS_LEFT", "No houses left in the bank");
  }
  const cost = toHotel ? hotelCost(g) : g.houseCost;
  const cash = getPlayer(s, playerId).cash;
  if (cash < cost) return no("INSUFFICIENT_FUNDS", `Building costs ${cost}`);
  return { ok: true, value: cost };
}

export function build(ctx: Ctx, actor: PlayerId, tile: number): void {
  const check = checkBuild(ctx.s, actor, tile);
  if (!check.ok) return fail(check.code, check.message);
  const ps = ctx.s.properties[tile];
  if (!ps) return;
  const from = ps.buildings;
  const bank = ctx.s.bank;
  if (from === 4) {
    if (bank.hotels !== null) bank.hotels -= 1;
    if (bank.houses !== null) bank.houses += 4;
  } else if (bank.houses !== null) {
    bank.houses -= 1;
  }
  transfer(ctx, actor, "bank", check.value, "build");
  ps.buildings = (from + 1) as BuildingLevel;
  emit(ctx, { type: "buildingChanged", tile, from, to: ps.buildings });
}

/**
 * Selling one level. A hotel normally becomes 4 houses; if the bank has fewer than 4 houses, it
 * drops to as many houses as the bank has (the even-build rule is relaxed for this forced sale).
 */
export function checkSellBuilding(
  s: EstatesState,
  playerId: PlayerId,
  tile: number,
): Check<{ to: BuildingLevel; refund: number }> {
  if (!canManageAssets(s, playerId, true)) return no("WRONG_PHASE", "You can't sell now");
  const t = s.config.map.tiles[tile];
  const ps = s.properties[tile];
  if (t?.kind !== "property" || !ps) return no("NOT_BUYABLE", "Only properties have buildings");
  if (ps.owner !== playerId) return no("NOT_OWNER", "You don't own this property");
  if (ps.buildings === 0) return no("HAS_BUILDINGS", "There is nothing to sell here");
  if (s.config.rules.evenBuild && ps.buildings < Math.max(...groupLevels(s, t.group))) {
    return no("UNEVEN_BUILD", "Sell evenly across the group");
  }
  const g = getGroup(s.config.map, t.group);
  const rate = s.config.rules.buildingSellbackRate;
  if (ps.buildings === 5) {
    const housesBack = s.bank.houses === null ? 4 : Math.min(4, s.bank.houses);
    const removedHouses = 4 - housesBack;
    const refund = Math.floor((hotelCost(g) + removedHouses * g.houseCost) * rate);
    return { ok: true, value: { to: housesBack as BuildingLevel, refund } };
  }
  return {
    ok: true,
    value: { to: (ps.buildings - 1) as BuildingLevel, refund: Math.floor(g.houseCost * rate) },
  };
}

export function sellBuilding(ctx: Ctx, actor: PlayerId, tile: number): void {
  const check = checkSellBuilding(ctx.s, actor, tile);
  if (!check.ok) return fail(check.code, check.message);
  const ps = ctx.s.properties[tile];
  if (!ps) return;
  const from = ps.buildings;
  const { to, refund } = check.value;
  const bank = ctx.s.bank;
  if (from === 5) {
    if (bank.hotels !== null) bank.hotels += 1;
    if (bank.houses !== null) bank.houses -= to;
  } else if (bank.houses !== null) {
    bank.houses += 1;
  }
  ps.buildings = to;
  transfer(ctx, "bank", actor, refund, "sellBuilding");
  emit(ctx, { type: "buildingChanged", tile, from, to });
}

// ------------------------------------------------------------------------------------------
// Mortgages
// ------------------------------------------------------------------------------------------

export function mortgageInterest(s: EstatesState, value: number): number {
  return Math.ceil((value * s.config.rules.mortgageInterestPct) / 100);
}

export function checkMortgage(s: EstatesState, playerId: PlayerId, tile: number): Check<number> {
  if (!canManageAssets(s, playerId, true)) return no("WRONG_PHASE", "You can't mortgage now");
  const t = s.config.map.tiles[tile];
  const ps = s.properties[tile];
  if (!isBuyableTile(t) || !ps) return no("NOT_BUYABLE", "This tile can't be mortgaged");
  if (ps.owner !== playerId) return no("NOT_OWNER", "You don't own this property");
  if (ps.mortgaged) return no("ALREADY_MORTGAGED", "Already mortgaged");
  if (t.kind === "property" && groupLevels(s, t.group).some((l) => l > 0)) {
    return no("HAS_BUILDINGS", "Sell the group's buildings first");
  }
  return { ok: true, value: mortgageValue(t) };
}

export function mortgage(ctx: Ctx, actor: PlayerId, tile: number): void {
  const check = checkMortgage(ctx.s, actor, tile);
  if (!check.ok) return fail(check.code, check.message);
  const ps = ctx.s.properties[tile];
  if (!ps) return;
  ps.mortgaged = true;
  transfer(ctx, "bank", actor, check.value, "mortgage");
  emit(ctx, { type: "mortgageChanged", tile, mortgaged: true });
}

/** Unmortgaging costs the mortgage value plus interest (rounded up). */
export function checkUnmortgage(s: EstatesState, playerId: PlayerId, tile: number): Check<number> {
  if (!canManageAssets(s, playerId, false)) return no("WRONG_PHASE", "You can't unmortgage now");
  const t = s.config.map.tiles[tile];
  const ps = s.properties[tile];
  if (!isBuyableTile(t) || !ps) return no("NOT_BUYABLE", "This tile can't be mortgaged");
  if (ps.owner !== playerId) return no("NOT_OWNER", "You don't own this property");
  if (!ps.mortgaged) return no("NOT_MORTGAGED", "This property isn't mortgaged");
  const value = mortgageValue(t);
  const cost = value + mortgageInterest(s, value);
  if (getPlayer(s, playerId).cash < cost)
    return no("INSUFFICIENT_FUNDS", `Unmortgaging costs ${cost}`);
  return { ok: true, value: cost };
}

export function unmortgage(ctx: Ctx, actor: PlayerId, tile: number): void {
  const check = checkUnmortgage(ctx.s, actor, tile);
  if (!check.ok) return fail(check.code, check.message);
  const ps = ctx.s.properties[tile];
  if (!ps) return;
  ps.mortgaged = false;
  transfer(ctx, actor, "bank", check.value, "unmortgage");
  emit(ctx, { type: "mortgageChanged", tile, mortgaged: false });
}

/** Tiles on which `check` passes, for legal-action templates. */
export function tilesWhere(
  s: EstatesState,
  check: (s: EstatesState, p: PlayerId, tile: number) => { ok: boolean },
  playerId: PlayerId,
): number[] {
  const out: number[] = [];
  for (const key of Object.keys(s.properties)) {
    const tile = Number(key);
    if (s.properties[tile]?.owner === playerId && check(s, playerId, tile).ok) out.push(tile);
  }
  return out;
}

/**
 * Interest due when receiving these tiles from another player (trade or bankruptcy): the
 * mortgage interest on each mortgaged one, or 0 if `mortgageTransferInterest` is off.
 */
export function transferInterest(s: EstatesState, tiles: readonly number[]): number {
  if (!s.config.rules.mortgageTransferInterest) return 0;
  let total = 0;
  for (const tile of tiles) {
    const t = s.config.map.tiles[tile];
    if (isBuyableTile(t) && s.properties[tile]?.mortgaged) {
      total += mortgageInterest(s, mortgageValue(t));
    }
  }
  return total;
}
