/**
 * Invariants that must hold after every action. Used by tests, the simulator and the debug
 * viewer. Pure: returns a list of violations (empty = OK).
 */
import { isBuyableTile, groupTileIndices } from "./board";
import { cardInstanceIds } from "./setup";
import type { EstatesEvent } from "./types/events";
import type { EstatesState } from "./types/state";

export function totalMoney(s: EstatesState): number {
  return s.players.reduce((sum, p) => sum + p.cash, 0) + s.pot;
}

/** Net money that entered the players + pot from the bank, according to the events. */
export function bankFlow(events: readonly EstatesEvent[]): number {
  let flow = 0;
  for (const e of events) {
    if (e.type !== "transfer") continue;
    if (e.from === "bank") flow += e.amount;
    if (e.to === "bank") flow -= e.amount;
  }
  return flow;
}

export function checkInvariants(
  prev: EstatesState,
  next: EstatesState,
  events: readonly EstatesEvent[],
): string[] {
  const errors: string[] = [];
  const add = (msg: string) => errors.push(msg);
  const map = next.config.map;
  const rules = next.config.rules;

  // 1. Money is conserved apart from bank transactions.
  const expected = totalMoney(prev) + bankFlow(events);
  if (totalMoney(next) !== expected) {
    add(`money not conserved: expected ${expected}, have ${totalMoney(next)}`);
  }

  // 2. No negative balances, integers only.
  for (const p of next.players) {
    if (!Number.isInteger(p.cash) || p.cash < 0) add(`${p.id} has invalid cash ${p.cash}`);
  }
  if (!Number.isInteger(next.pot) || next.pot < 0) add(`invalid pot ${next.pot}`);

  // 3. Buildings within supply and on valid tiles.
  let houses = 0;
  let hotels = 0;
  const ids = new Set(next.players.map((p) => p.id));
  map.tiles.forEach((t, i) => {
    const ps = next.properties[i];
    if (!isBuyableTile(t)) {
      if (ps) add(`tile ${i} is not buyable but has property state`);
      return;
    }
    if (!ps) return add(`tile ${i} has no property state`);
    if (ps.owner !== null && !ids.has(ps.owner)) add(`tile ${i} owned by unknown ${ps.owner}`);
    if (ps.buildings < 0 || ps.buildings > 5) add(`tile ${i} has level ${ps.buildings}`);
    if (ps.buildings > 0) {
      if (t.kind !== "property") add(`tile ${i} (${t.kind}) has buildings`);
      if (ps.owner === null) add(`tile ${i} has buildings but no owner`);
      if (ps.mortgaged) add(`tile ${i} is mortgaged with buildings`);
    }
    if (ps.owner === null && ps.mortgaged) add(`tile ${i} is mortgaged without an owner`);
    if (ps.buildings === 5) hotels += 1;
    else houses += ps.buildings;
  });
  if (rules.limitedBuildings) {
    if (houses + (next.bank.houses ?? 0) !== rules.houseSupply) {
      add(`houses: ${houses} built + ${next.bank.houses} in bank != ${rules.houseSupply}`);
    }
    if (hotels + (next.bank.hotels ?? 0) !== rules.hotelSupply) {
      add(`hotels: ${hotels} built + ${next.bank.hotels} in bank != ${rules.hotelSupply}`);
    }
  }
  for (const g of map.groups) {
    const tiles = groupTileIndices(map, g.id);
    const built = tiles.some((i) => (next.properties[i]?.buildings ?? 0) > 0);
    if (!built) continue;
    const owners = new Set(tiles.map((i) => next.properties[i]?.owner));
    if (owners.size !== 1) add(`group ${g.id} has buildings but is not owned by one player`);
    if (tiles.some((i) => next.properties[i]?.mortgaged)) {
      add(`group ${g.id} has buildings and a mortgaged lot`);
    }
  }

  for (const tile of next.deferredLots) {
    if (next.properties[tile]?.owner !== null) add(`deferred lot ${tile} is owned`);
  }

  // 4. Bankrupt players own nothing.
  for (const p of next.players) {
    if (p.status !== "bankrupt") continue;
    if (p.cash !== 0 || p.jailCards.length > 0) add(`bankrupt ${p.id} still holds assets`);
    for (const ps of Object.values(next.properties)) {
      if (ps.owner === p.id) add(`bankrupt ${p.id} still owns property`);
    }
  }

  // 5. Every card is in its pile or held by exactly one player.
  for (const deck of map.decks) {
    const all = cardInstanceIds(deck.cards);
    const seen = new Map<string, number>();
    for (const c of next.decks[deck.id]?.drawPile ?? []) seen.set(c, (seen.get(c) ?? 0) + 1);
    for (const p of next.players) {
      for (const ref of p.jailCards) {
        if (ref.deck === deck.id) seen.set(ref.card, (seen.get(ref.card) ?? 0) + 1);
      }
    }
    for (const c of all) {
      if (seen.get(c) !== 1) add(`card ${deck.id}/${c} appears ${seen.get(c) ?? 0} times`);
    }
    if (seen.size !== all.length) add(`deck ${deck.id} has unknown cards`);
  }

  // 6. The turn belongs to an active player unless the game is over. (If the turn player went
  // bankrupt or resigned, a running auction or other players' queued debts finish first; then the
  // turn passes on.)
  const turnPlayer = next.players.find((p) => p.id === next.turn.player);
  const finishing = next.turn.phase.kind === "auction" || next.turn.phase.kind === "debt";
  if (!next.result && turnPlayer?.status !== "active" && !finishing) {
    add(`turn player ${next.turn.player} is not active`);
  }
  if (next.result && next.turn.phase.kind !== "gameOver")
    add("result set but phase is not gameOver");

  return errors;
}
