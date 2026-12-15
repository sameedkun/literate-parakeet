import type { PlayerId } from "../../../core/game-module";
import { activePlayers, emit, getPlayer, isBuyable, tileAt, transfer, type Ctx } from "../context";
import { fail } from "../types/errors";
import type { AuctionState, Claim, Continuation } from "../types/state";
import { payClaims } from "./debt";
import { continueWith, requireTurnPlayer } from "./turn";

function requireBuyDecision(ctx: Ctx, actor: PlayerId): { tile: number; resume: Continuation } {
  requireTurnPlayer(ctx, actor);
  const phase = ctx.s.turn.phase;
  if (phase.kind !== "buyDecision") return fail("WRONG_PHASE", "There is nothing to buy");
  return { tile: phase.tile, resume: phase.resume };
}

export function buy(ctx: Ctx, actor: PlayerId): void {
  const { tile: tileIndex, resume } = requireBuyDecision(ctx, actor);
  const tile = tileAt(ctx.s, tileIndex);
  const player = getPlayer(ctx.s, actor);
  if (!isBuyable(tile)) return fail("NOT_BUYABLE", "This tile cannot be bought");
  if (player.cash < tile.price) fail("INSUFFICIENT_FUNDS", `${tile.name} costs ${tile.price}`);
  transfer(ctx, actor, "bank", tile.price, "purchase");
  giveProperty(ctx, tileIndex, actor, "buy");
  continueWith(ctx, resume);
}

export function decline(ctx: Ctx, actor: PlayerId): void {
  const { tile: tileIndex, resume } = requireBuyDecision(ctx, actor);
  if (ctx.s.config.rules.auctionOnDecline) {
    startAuction(ctx, [tileIndex], resume);
  } else {
    continueWith(ctx, resume);
  }
}

export function giveProperty(
  ctx: Ctx,
  tile: number,
  to: PlayerId,
  how: "buy" | "auction" | "trade" | "bankruptcy" | "deal",
): void {
  const ps = ctx.s.properties[tile];
  if (!ps) throw new Error(`giveProperty: tile ${tile} is not buyable`);
  ps.owner = to;
  // A resigned player's lot that changes hands before its end-of-turn auction isn't auctioned.
  ctx.s.deferredLots = ctx.s.deferredLots.filter((t) => t !== tile);
  emit(ctx, { type: "propertyAcquired", player: to, tile, how });
}

/**
 * Starts a turn-order auction for the first lot. Bidders are all active players in seat order,
 * starting after the turn player (who bids last).
 */
export function startAuction(
  ctx: Ctx,
  lots: number[],
  resume: Continuation,
  payout: Claim[] | null = null,
): void {
  const [tile, ...queue] = lots;
  if (tile === undefined) {
    continueWith(ctx, resume);
    return;
  }
  const s = ctx.s;
  const seats = s.players.map((p) => p.id);
  const start = seats.indexOf(s.turn.player);
  const order = [...seats.slice(start + 1), ...seats.slice(0, start + 1)];
  const alive = new Set(activePlayers(s).map((p) => p.id));
  const active = order.filter((id) => alive.has(id));
  const first = active[0];
  if (first === undefined) {
    continueWith(ctx, resume);
    return;
  }
  const auction: AuctionState = {
    tile,
    highBid: 0,
    highBidder: null,
    active,
    nextBidder: first,
    queue,
    payout,
    resume,
  };
  s.turn.phase = { kind: "auction", auction };
  emit(ctx, { type: "auctionStarted", tile });
}

function requireBidder(ctx: Ctx, actor: PlayerId): AuctionState {
  const phase = ctx.s.turn.phase;
  if (phase.kind !== "auction") return fail("WRONG_PHASE", "No auction is running");
  if (phase.auction.nextBidder !== actor) fail("NOT_YOUR_TURN", "It is not your turn to bid");
  return phase.auction;
}

export function minimumBid(ctx: Ctx, auction: AuctionState): number {
  return auction.highBid === 0 ? 1 : auction.highBid + ctx.s.config.rules.auctionMinIncrement;
}

export function bid(ctx: Ctx, actor: PlayerId, amount: number): void {
  const auction = requireBidder(ctx, actor);
  const player = getPlayer(ctx.s, actor);
  const min = minimumBid(ctx, auction);
  if (!Number.isInteger(amount) || amount < min) fail("BID_TOO_LOW", `Minimum bid is ${min}`);
  if (amount > player.cash) fail("INSUFFICIENT_FUNDS", `You only have ${player.cash}`);
  auction.highBid = amount;
  auction.highBidder = actor;
  emit(ctx, { type: "bidPlaced", player: actor, amount });
  const i = auction.active.indexOf(actor);
  auction.nextBidder = auction.active[(i + 1) % auction.active.length] ?? actor;
  settleAuction(ctx, auction);
}

export function passBid(ctx: Ctx, actor: PlayerId): void {
  const auction = requireBidder(ctx, actor);
  removeBidder(ctx, auction, actor);
}

/** Removes a bidder permanently (pass, or bankruptcy/resignation mid-auction). */
export function removeBidder(ctx: Ctx, auction: AuctionState, playerId: PlayerId): void {
  const i = auction.active.indexOf(playerId);
  if (i === -1) return;
  auction.active.splice(i, 1);
  emit(ctx, { type: "bidPassed", player: playerId });
  if (auction.highBidder === playerId) {
    // The high bidder left (resigned): their bid goes with them and bidding reopens.
    auction.highBid = 0;
    auction.highBidder = null;
  }
  if (auction.nextBidder === playerId && auction.active.length > 0) {
    auction.nextBidder = auction.active[i % auction.active.length] ?? auction.nextBidder;
  }
  settleAuction(ctx, auction);
}

function settleAuction(ctx: Ctx, auction: AuctionState): void {
  const { active, highBidder } = auction;
  const won = highBidder !== null && active.length === 1 && active[0] === highBidder;
  if (!won && active.length > 0) return;
  if (won) {
    if (auction.payout) payClaims(ctx, highBidder, auction.highBid, auction.payout, "auction");
    else transfer(ctx, highBidder, "bank", auction.highBid, "auction");
    giveProperty(ctx, auction.tile, highBidder, "auction");
  }
  emit(ctx, {
    type: "auctionEnded",
    tile: auction.tile,
    winner: won ? highBidder : null,
    price: won ? auction.highBid : 0,
  });
  const payout = auction.payout?.filter((c) => c.remaining > 0) ?? [];
  startAuction(ctx, auction.queue, auction.resume, payout.length > 0 ? payout : null);
}
