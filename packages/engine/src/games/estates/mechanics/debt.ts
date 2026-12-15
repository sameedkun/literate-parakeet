import type { PlayerId } from "../../../core/game-module";
import { buildingCostOnTile } from "../board";
import { transferInterest } from "./building";
import { emit, getPlayer, transfer, type Ctx } from "../context";
import { fail } from "../types/errors";
import type { TransferReason } from "../types/events";
import type { Claim, Continuation, Debt, DebtReason, EstatesState, Party } from "../types/state";
import { checkLastPlayerStanding } from "./endgame";
import { removeBidder, startAuction } from "./purchase";
import { continueWith } from "./turn";

/**
 * Charges a player. Pays immediately if they can afford it and returns true. Otherwise opens
 * (or extends) a debt phase that resumes with `resume`, and returns false.
 */
export function charge(
  ctx: Ctx,
  debtor: PlayerId,
  payments: Debt["payments"],
  reason: DebtReason,
  resume: Continuation,
): boolean {
  const player = getPlayer(ctx.s, debtor);
  const total = payments.reduce((sum, p) => sum + p.amount, 0);
  if (player.cash >= total) {
    for (const p of payments) transfer(ctx, debtor, p.to, p.amount, reasonToTransfer(reason));
    return true;
  }
  const phase = ctx.s.turn.phase;
  const debt: Debt = { debtor, payments, reason };
  if (phase.kind === "debt") {
    phase.debts.push(debt);
  } else {
    ctx.s.turn.phase = { kind: "debt", debts: [debt], resume };
  }
  emit(ctx, { type: "debtOpened", debt });
  return false;
}

function reasonToTransfer(reason: DebtReason): TransferReason {
  switch (reason) {
    case "rent":
      return "rent";
    case "tax":
      return "tax";
    case "card":
    case "repairs":
      return "card";
    case "jailFine":
      return "jailFine";
    case "mortgageInterest":
      return "mortgageInterest";
  }
}

/** Payments still owed: payments to players who have since gone bankrupt are dropped. */
export function livePayments(s: EstatesState, debt: Debt): Debt["payments"] {
  return debt.payments.filter(
    (p) => p.to === "bank" || p.to === "pot" || getPlayer(s, p.to).status === "active",
  );
}

export function debtTotal(s: EstatesState, debt: Debt): number {
  return livePayments(s, debt).reduce((sum, p) => sum + p.amount, 0);
}

function requireDebtor(ctx: Ctx, actor: PlayerId): Debt {
  const phase = ctx.s.turn.phase;
  if (phase.kind !== "debt") return fail("WRONG_PHASE", "There is no debt to settle");
  const debt = phase.debts[0];
  if (!debt || debt.debtor !== actor) return fail("NOT_YOUR_TURN", "You are not the debtor");
  return debt;
}

export function payDebt(ctx: Ctx, actor: PlayerId): void {
  const debt = requireDebtor(ctx, actor);
  const player = getPlayer(ctx.s, actor);
  const payments = livePayments(ctx.s, debt);
  const total = payments.reduce((sum, p) => sum + p.amount, 0);
  if (player.cash < total) fail("INSUFFICIENT_FUNDS", `You owe ${total} and have ${player.cash}`);
  for (const p of payments) transfer(ctx, actor, p.to, p.amount, reasonToTransfer(debt.reason));
  emit(ctx, { type: "debtPaid", debtor: actor });
  continueWith(ctx, afterSettling(ctx));
}

export function declareBankruptcy(ctx: Ctx, actor: PlayerId): void {
  const debt = requireDebtor(ctx, actor);
  const after = afterSettling(ctx);
  const payments = livePayments(ctx.s, debt);
  const parties = [...new Set(payments.map((p) => p.to))];
  const only = parties.length === 1 ? parties[0] : undefined;
  if (only !== undefined && only !== "bank" && only !== "pot") {
    goBankrupt(ctx, actor, { kind: "player", to: only }, after);
  } else {
    // The bank, the pot, or several creditors: claims are paid from cash, then auctions.
    goBankrupt(ctx, actor, { kind: "claims", claims: claimsFor(ctx.s, actor, payments) }, after);
  }
}

/**
 * Pops the settled debt off the queue (and debts of players who have gone bankrupt since) and
 * returns what to do next: the remaining debts, or the turn's continuation.
 */
function afterSettling(ctx: Ctx): Continuation {
  const phase = ctx.s.turn.phase;
  if (phase.kind !== "debt") return { kind: "postRoll" };
  const [, ...rest] = phase.debts;
  return rest.length > 0 ? { kind: "debts", debts: rest, resume: phase.resume } : phase.resume;
}

/** Claims in seat order starting after the debtor (that order breaks rounding ties). */
function claimsFor(s: EstatesState, debtor: PlayerId, payments: Debt["payments"]): Claim[] {
  const seats = s.players.map((p) => p.id);
  const start = seats.indexOf(debtor);
  const rank = (to: Party) => {
    if (to === "bank" || to === "pot") return seats.length;
    return (seats.indexOf(to) - start + seats.length) % seats.length;
  };
  const merged = new Map<Party, number>();
  for (const p of payments) merged.set(p.to, (merged.get(p.to) ?? 0) + p.amount);
  return [...merged.entries()]
    .map(([to, remaining]) => ({ to, remaining }))
    .sort((a, b) => rank(a.to) - rank(b.to));
}

/**
 * Splits `amount` across claims in proportion to what each is still owed, capped at each claim.
 * Whole numbers: floors first, then leftover units one at a time in claim order. Returns the
 * shares and what is left over (which goes to the bank).
 */
export function splitProportionally(
  amount: number,
  claims: readonly Claim[],
): { shares: { to: Party; amount: number }[]; rest: number } {
  const owed = claims.reduce((sum, c) => sum + c.remaining, 0);
  if (owed === 0) return { shares: [], rest: amount };
  if (amount >= owed) {
    return { shares: claims.map((c) => ({ to: c.to, amount: c.remaining })), rest: amount - owed };
  }
  const shares = claims.map((c) => ({
    to: c.to,
    amount: Math.floor((amount * c.remaining) / owed),
  }));
  let left = amount - shares.reduce((sum, x) => sum + x.amount, 0);
  for (let i = 0; left > 0; i = (i + 1) % shares.length) {
    const share = shares[i];
    const claim = claims[i];
    if (share && claim && share.amount < claim.remaining) {
      share.amount += 1;
      left -= 1;
    }
  }
  return { shares, rest: 0 };
}

/** Pays `amount` from `from` to the claims (reducing them); the rest goes to the bank. */
export function payClaims(
  ctx: Ctx,
  from: Party,
  amount: number,
  claims: Claim[],
  reason: TransferReason,
): void {
  // Creditors who have since gone bankrupt (e.g. resigned mid-auction) are no longer paid.
  const live = claims.filter(
    (c) => c.to === "bank" || c.to === "pot" || getPlayer(ctx.s, c.to).status === "active",
  );
  const { shares, rest } = splitProportionally(amount, live);
  const totals = new Map<Party, number>();
  for (const share of shares) {
    const claim = claims.find((c) => c.to === share.to);
    if (claim) claim.remaining -= share.amount;
    totals.set(share.to, (totals.get(share.to) ?? 0) + share.amount);
  }
  totals.set("bank", (totals.get("bank") ?? 0) + rest);
  for (const [to, total] of totals) transfer(ctx, from, to, total, reason);
}

export type BankruptcyTarget =
  | { kind: "player"; to: PlayerId }
  /** The bank/pot or several creditors: cash pays the claims; properties are auctioned. */
  | { kind: "claims"; claims: Claim[] }
  /** Resignation outside the resigner's own turn: like the bank, but the properties are
   *  auctioned when the current turn ends. */
  | { kind: "resign" };

/**
 * Removes a player from the game and then continues with `after` (null = leave the current
 * phase alone, e.g. someone else's auction is still running).
 *
 * - To one player: buildings are sold back to the bank, then cash, properties (still mortgaged)
 *   and jail cards go to that player.
 * - Claims (bank, pot or several creditors): buildings are sold back to the bank, the cash is
 *   split across the claims in proportion, and the properties are auctioned one by one; auction
 *   proceeds pay the claims down, the rest goes to the bank.
 * - Resignation outside the resigner's turn: as for the bank, but the auctions wait until the
 *   current turn ends (`deferredLots`).
 */
export function goBankrupt(
  ctx: Ctx,
  playerId: PlayerId,
  target: BankruptcyTarget,
  after: Continuation | null,
): void {
  const s = ctx.s;
  const player = getPlayer(s, playerId);
  const creditor = target.kind === "player" ? getPlayer(s, target.to) : null;
  const rate = s.config.rules.buildingSellbackRate;
  const lots: number[] = [];
  const received: number[] = []; // tiles a player creditor receives

  for (const [key, ps] of Object.entries(s.properties)) {
    if (ps.owner !== playerId) continue;
    const tile = Number(key);
    if (ps.buildings > 0) {
      const level = ps.buildings;
      if (target.kind !== "resign") {
        const refund = Math.floor(buildingCostOnTile(s.config.map, tile, level) * rate);
        transfer(ctx, "bank", playerId, refund, "sellBuilding");
      }
      returnBuildings(ctx, level);
      ps.buildings = 0;
      emit(ctx, { type: "buildingChanged", tile, from: level, to: 0 });
    }
    if (creditor) {
      ps.owner = creditor.id;
      received.push(tile);
      emit(ctx, { type: "propertyAcquired", player: creditor.id, tile, how: "bankruptcy" });
      continue;
    }
    ps.owner = null;
    if (ps.mortgaged) {
      ps.mortgaged = false;
      emit(ctx, { type: "mortgageChanged", tile, mortgaged: false });
    }
    emit(ctx, { type: "propertyReturned", tile });
    lots.push(tile);
  }

  if (creditor) {
    transfer(ctx, playerId, creditor.id, player.cash, "bankruptcy");
    // Same rule as trades: receiving mortgaged tiles costs their interest now (if the rule is on).
    // A creditor who can't pay it gets a debt, settled before the game moves on.
    const interest = transferInterest(s, received);
    if (creditor.cash >= interest) {
      transfer(ctx, creditor.id, "bank", interest, "mortgageInterest");
    } else {
      const debt: Debt = {
        debtor: creditor.id,
        payments: [{ to: "bank", amount: interest }],
        reason: "mortgageInterest",
      };
      emit(ctx, { type: "debtOpened", debt });
      const base: Continuation = after ?? { kind: "postRoll" };
      after =
        base.kind === "debts"
          ? { kind: "debts", debts: [debt, ...base.debts], resume: base.resume }
          : { kind: "debts", debts: [debt], resume: base };
    }
  } else if (target.kind === "claims") {
    payClaims(ctx, playerId, player.cash, target.claims, "bankruptcy");
  } else {
    transfer(ctx, playerId, "bank", player.cash, "bankruptcy");
  }

  for (const card of player.jailCards) {
    if (creditor) creditor.jailCards.push(card);
    else s.decks[card.deck]?.drawPile.push(card.card);
  }
  player.jailCards = [];
  player.jail = null;
  player.status = "bankrupt";
  player.bankruptAt = s.seq;
  const to = creditor
    ? creditor.id
    : target.kind === "claims" && target.claims.length > 1
      ? "creditors"
      : "bank";
  emit(ctx, { type: "bankrupt", player: playerId, to });

  s.trades = s.trades.filter((t) => {
    if (t.from !== playerId && t.to !== playerId) return true;
    emit(ctx, { type: "tradeResolved", id: t.id, outcome: "cancelled" });
    return false;
  });

  if (target.kind === "resign") s.deferredLots.push(...lots);
  if (checkLastPlayerStanding(ctx)) return;
  // Leave any running auction only now that the player is out, so a following lot (started when
  // this one settles) can't include them.
  if (s.turn.phase.kind === "auction") removeBidder(ctx, s.turn.phase.auction, playerId);
  if (target.kind === "claims" && lots.length > 0) {
    const open = target.claims.filter((c) => c.remaining > 0 && c.to !== "bank" && c.to !== "pot");
    startAuction(ctx, lots, after ?? { kind: "postRoll" }, open.length > 0 ? open : null);
    return;
  }
  if (after) continueWith(ctx, after);
}

/**
 * A player leaves the game for good, at any time: bankruptcy to the bank. They leave any running
 * auction, their debts are dropped, and if it was their turn the turn passes on.
 */
export function resign(ctx: Ctx, actor: PlayerId): void {
  const s = ctx.s;
  const phase = s.turn.phase;
  let after: Continuation | null = null;
  if (phase.kind === "debt") {
    const debts = phase.debts.filter((d) => d.debtor !== actor);
    after = debts.length > 0 ? { kind: "debts", debts, resume: phase.resume } : phase.resume;
  } else if (s.turn.player === actor && phase.kind !== "auction") {
    after = { kind: "postRoll" }; // continueWith sees the bankrupt turn player and moves on
  }
  // Resigning is bankruptcy to the bank. On your own turn the auctions run straight away;
  // otherwise they wait until the current turn ends, so nobody else's turn is interrupted.
  const ownTurn = s.turn.player === actor && phase.kind !== "auction";
  goBankrupt(ctx, actor, ownTurn ? { kind: "claims", claims: [] } : { kind: "resign" }, after);
}

/** Returns buildings at `level` on a tile to the bank supply. */
export function returnBuildings(ctx: Ctx, level: number): void {
  const bank = ctx.s.bank;
  if (level === 5) {
    if (bank.hotels !== null) bank.hotels += 1;
  } else if (bank.houses !== null) {
    bank.houses += level;
  }
}
