/**
 * Trades between players: properties, cash and get-out-of-jail cards.
 *
 * - Only the turn player, or the current debtor during a debt phase, may propose.
 * - Anyone addressed may accept, reject or counter (a counter replaces the offer), but only while
 *   the game is in preRoll, postRoll or debt, never mid-auction or mid-choice.
 * - Each player has at most one open outgoing offer.
 * - Offers are cancelled when the turn ends, when a party goes bankrupt, and as soon as any asset
 *   in them changes hands. On acceptance, any change to an asset since the offer was made
 *   (owner, mortgage, buildings, card holder) rejects it as stale.
 * - Receiving a mortgaged property costs its interest immediately; a trade that either side
 *   couldn't pay for in cash is refused, so trades never open debts.
 */
import type { PlayerId } from "../../../core/game-module";
import { groupTileIndices, isBuyableTile } from "../board";
import { emit, getPlayer, transfer, type Ctx } from "../context";
import { fail, type EstatesErrorCode } from "../types/errors";
import type { CardRef, EstatesState, TradeBundle, TradeOffer, TradeSnapshot } from "../types/state";
import { transferInterest } from "./building";
import { giveProperty } from "./purchase";

type Check = { ok: true } | { ok: false; code: EstatesErrorCode; message: string };
const OK: Check = { ok: true };
const no = (code: EstatesErrorCode, message: string): Check => ({ ok: false, code, message });

/** Whether `playerId` may propose a trade now. */
export function canPropose(s: EstatesState, playerId: PlayerId): boolean {
  if (s.result) return false;
  const phase = s.turn.phase;
  if (phase.kind === "debt") return phase.debts[0]?.debtor === playerId;
  return s.turn.player === playerId && (phase.kind === "preRoll" || phase.kind === "postRoll");
}

/** Responses (accept/reject/counter) are allowed only in calm phases. */
export function canRespond(s: EstatesState): boolean {
  const k = s.turn.phase.kind;
  return !s.result && (k === "preRoll" || k === "postRoll" || k === "debt");
}

function sameCard(a: CardRef, b: CardRef): boolean {
  return a.deck === b.deck && a.card === b.card;
}

function holderOf(s: EstatesState, ref: CardRef): PlayerId | null {
  return s.players.find((p) => p.jailCards.some((c) => sameCard(c, ref)))?.id ?? null;
}

/** Validates one side of a trade: `owner` gives `bundle`. */
function checkBundle(s: EstatesState, owner: PlayerId, bundle: TradeBundle): Check {
  const player = getPlayer(s, owner);
  if (bundle.cash > player.cash)
    return no("INSUFFICIENT_FUNDS", `${owner} doesn't have ${bundle.cash}`);
  if (new Set(bundle.tiles).size !== bundle.tiles.length)
    return no("INVALID_TRADE", "Duplicate tiles");
  for (const tile of bundle.tiles) {
    const t = s.config.map.tiles[tile];
    const ps = s.properties[tile];
    if (!isBuyableTile(t) || !ps) return no("INVALID_TRADE", `Tile ${tile} can't be traded`);
    if (ps.owner !== owner) return no("NOT_OWNER", `${owner} doesn't own tile ${tile}`);
    if (t.kind === "property") {
      const built = groupTileIndices(s.config.map, t.group).some(
        (i) => (s.properties[i]?.buildings ?? 0) > 0,
      );
      if (built) return no("HAS_BUILDINGS", `Sell the buildings in ${t.group} before trading`);
    }
  }
  for (const [i, ref] of bundle.jailCards.entries()) {
    if (bundle.jailCards.findIndex((c) => sameCard(c, ref)) !== i) {
      return no("INVALID_TRADE", "Duplicate jail cards");
    }
    if (holderOf(s, ref) !== owner) return no("NO_JAIL_CARD", `${owner} doesn't hold that card`);
  }
  return OK;
}

/** Interest each side owes for mortgaged tiles it receives (rule `mortgageTransferInterest`). */
const interestOn = transferInterest;

export function checkOffer(
  s: EstatesState,
  from: PlayerId,
  to: PlayerId,
  give: TradeBundle,
  receive: TradeBundle,
): Check {
  if (from === to) return no("INVALID_TRADE", "You can't trade with yourself");
  const partner = s.players.find((p) => p.id === to);
  if (!partner || partner.status !== "active") return no("INVALID_TRADE", "Unknown partner");
  const empty = (b: TradeBundle) =>
    b.cash === 0 && b.tiles.length === 0 && b.jailCards.length === 0;
  if (empty(give) && empty(receive)) return no("INVALID_TRADE", "The trade is empty");
  const a = checkBundle(s, from, give);
  if (!a.ok) return a;
  const b = checkBundle(s, to, receive);
  if (!b.ok) return b;
  // Both sides must be able to pay, in cash, for the exchange and any mortgage interest.
  const fromCash =
    getPlayer(s, from).cash - give.cash + receive.cash - interestOn(s, receive.tiles);
  const toCash = getPlayer(s, to).cash - receive.cash + give.cash - interestOn(s, give.tiles);
  if (fromCash < 0 || toCash < 0) {
    return no("INSUFFICIENT_FUNDS", "Not enough cash for the trade and its mortgage interest");
  }
  return OK;
}

function snapshot(s: EstatesState, give: TradeBundle, receive: TradeBundle): TradeSnapshot {
  return {
    tiles: [...give.tiles, ...receive.tiles].map((tile) => {
      const ps = s.properties[tile];
      return {
        tile,
        owner: ps?.owner ?? null,
        mortgaged: ps?.mortgaged ?? false,
        buildings: ps?.buildings ?? 0,
      };
    }),
    jailCards: [...give.jailCards, ...receive.jailCards].map((ref) => ({
      ref,
      holder: holderOf(s, ref),
    })),
  };
}

/** Trade offers (proposals and counters) a player may make per turn. */
export const MAX_OFFERS_PER_TURN = 3;

export function offersLeft(s: EstatesState, playerId: PlayerId): number {
  return MAX_OFFERS_PER_TURN - (s.turn.offers[playerId] ?? 0);
}

export function hasOutgoing(s: EstatesState, playerId: PlayerId): boolean {
  return s.trades.some((t) => t.from === playerId);
}

function openOffer(
  ctx: Ctx,
  from: PlayerId,
  to: PlayerId,
  give: TradeBundle,
  receive: TradeBundle,
  counterOf: number | null,
): void {
  const s = ctx.s;
  if (hasOutgoing(s, from)) fail("TRADE_LIMIT", "You already have an open offer");
  if (offersLeft(s, from) <= 0) {
    fail("TRADE_LIMIT", `You can make at most ${MAX_OFFERS_PER_TURN} trade offers per turn`);
  }
  const check = checkOffer(s, from, to, give, receive);
  if (!check.ok) return fail(check.code, check.message);
  const offer: TradeOffer = {
    id: s.nextTradeId,
    from,
    to,
    give,
    receive,
    counterOf,
    snapshot: snapshot(s, give, receive),
  };
  s.nextTradeId += 1;
  s.turn.offers[from] = (s.turn.offers[from] ?? 0) + 1;
  s.trades.push(offer);
  emit(ctx, { type: "tradeProposed", offer });
}

export function proposeTrade(
  ctx: Ctx,
  actor: PlayerId,
  to: PlayerId,
  give: TradeBundle,
  receive: TradeBundle,
): void {
  if (!canPropose(ctx.s, actor)) fail("WRONG_PHASE", "You can't propose a trade now");
  openOffer(ctx, actor, to, give, receive, null);
}

function findOffer(ctx: Ctx, tradeId: number): TradeOffer {
  const offer = ctx.s.trades.find((t) => t.id === tradeId);
  if (!offer) return fail("TRADE_NOT_FOUND", `No open trade ${tradeId}`);
  return offer;
}

function close(
  ctx: Ctx,
  offer: TradeOffer,
  outcome: "accepted" | "rejected" | "cancelled" | "countered",
) {
  ctx.s.trades = ctx.s.trades.filter((t) => t.id !== offer.id);
  emit(ctx, { type: "tradeResolved", id: offer.id, outcome });
}

function requireRecipient(ctx: Ctx, actor: PlayerId, tradeId: number): TradeOffer {
  const offer = findOffer(ctx, tradeId);
  if (offer.to !== actor) fail("NOT_YOUR_TURN", "This offer isn't addressed to you");
  if (!canRespond(ctx.s)) fail("WRONG_PHASE", "Trades can't be answered right now");
  return offer;
}

export function counterTrade(
  ctx: Ctx,
  actor: PlayerId,
  tradeId: number,
  give: TradeBundle,
  receive: TradeBundle,
): void {
  const offer = requireRecipient(ctx, actor, tradeId);
  close(ctx, offer, "countered");
  openOffer(ctx, actor, offer.from, give, receive, offer.id);
}

export function rejectTrade(ctx: Ctx, actor: PlayerId, tradeId: number): void {
  close(ctx, requireRecipient(ctx, actor, tradeId), "rejected");
}

export function cancelTrade(ctx: Ctx, actor: PlayerId, tradeId: number): void {
  const offer = findOffer(ctx, tradeId);
  if (offer.from !== actor) fail("NOT_YOUR_TURN", "Only the proposer can cancel");
  close(ctx, offer, "cancelled");
}

/** Whether every asset in the offer is exactly as it was when the offer was made. */
export function isFresh(s: EstatesState, offer: TradeOffer): boolean {
  const tilesSame = offer.snapshot.tiles.every((x) => {
    const ps = s.properties[x.tile];
    return ps?.owner === x.owner && ps.mortgaged === x.mortgaged && ps.buildings === x.buildings;
  });
  return tilesSame && offer.snapshot.jailCards.every((x) => holderOf(s, x.ref) === x.holder);
}

/** Acceptance re-validates everything; returns why it would fail, if it would. */
export function checkAccept(s: EstatesState, offer: TradeOffer): Check {
  if (!isFresh(s, offer))
    return no("TRADE_STALE", "Something in this trade changed since it was offered");
  return checkOffer(s, offer.from, offer.to, offer.give, offer.receive);
}

export function acceptTrade(ctx: Ctx, actor: PlayerId, tradeId: number): void {
  const s = ctx.s;
  const offer = requireRecipient(ctx, actor, tradeId);
  const check = checkAccept(s, offer);
  if (!check.ok) return fail(check.code, check.message);

  // Interest is charged on the state before the swap (mortgaged flags don't change).
  const interestFrom = interestOn(s, offer.receive.tiles);
  const interestTo = interestOn(s, offer.give.tiles);
  transfer(ctx, offer.from, offer.to, offer.give.cash, "trade");
  transfer(ctx, offer.to, offer.from, offer.receive.cash, "trade");
  for (const tile of offer.give.tiles) giveProperty(ctx, tile, offer.to, "trade");
  for (const tile of offer.receive.tiles) giveProperty(ctx, tile, offer.from, "trade");
  moveCards(ctx, offer.from, offer.to, offer.give.jailCards);
  moveCards(ctx, offer.to, offer.from, offer.receive.jailCards);
  transfer(ctx, offer.from, "bank", interestFrom, "mortgageInterest");
  transfer(ctx, offer.to, "bank", interestTo, "mortgageInterest");
  close(ctx, offer, "accepted");
}

function moveCards(ctx: Ctx, from: PlayerId, to: PlayerId, cards: CardRef[]): void {
  const giver = getPlayer(ctx.s, from);
  const receiver = getPlayer(ctx.s, to);
  for (const ref of cards) {
    giver.jailCards = giver.jailCards.filter((c) => !sameCard(c, ref));
    receiver.jailCards.push(ref);
  }
}

/**
 * Cancels open offers in which an asset changed hands (owner or card holder differs from the
 * snapshot). Runs after every action. Mortgage or building changes don't cancel an offer; they
 * make acceptance fail as stale instead.
 */
export function cancelOffersWithMovedAssets(ctx: Ctx): void {
  const s = ctx.s;
  for (const offer of [...s.trades]) {
    const moved =
      offer.snapshot.tiles.some((x) => s.properties[x.tile]?.owner !== x.owner) ||
      offer.snapshot.jailCards.some((x) => holderOf(s, x.ref) !== x.holder);
    if (moved) close(ctx, offer, "cancelled");
  }
}

/** The host's reply timer for one offer ran out: the offer is rejected. */
export function expireOffer(ctx: Ctx, tradeId: number): void {
  const offer = findOffer(ctx, tradeId);
  if (!canRespond(ctx.s)) fail("WRONG_PHASE", "Trades can't be answered right now");
  close(ctx, offer, "rejected");
}
