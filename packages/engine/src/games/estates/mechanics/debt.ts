import type { PlayerId } from "../../../core/game-module";
import { buildingCostOnTile } from "../board";
import { emit, getPlayer, transfer, type Ctx } from "../context";
import { fail } from "../types/errors";
import type { Continuation, Debt, DebtReason, Party } from "../types/state";
import { checkLastPlayerStanding } from "./endgame";
import { removeBidder } from "./purchase";
import { continueWith, nextTurn } from "./turn";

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

function reasonToTransfer(reason: DebtReason) {
  switch (reason) {
    case "rent":
      return "rent" as const;
    case "tax":
      return "tax" as const;
    case "card":
    case "repairs":
      return "card" as const;
    case "jailFine":
      return "jailFine" as const;
    case "mortgageInterest":
      return "mortgageInterest" as const;
  }
}

export function debtTotal(debt: Debt): number {
  return debt.payments.reduce((sum, p) => sum + p.amount, 0);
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
  const total = debtTotal(debt);
  if (player.cash < total) fail("INSUFFICIENT_FUNDS", `You owe ${total} and have ${player.cash}`);
  for (const p of debt.payments)
    transfer(ctx, actor, p.to, p.amount, reasonToTransfer(debt.reason));
  emit(ctx, { type: "debtPaid", debtor: actor });
  finishDebt(ctx);
}

export function declareBankruptcy(ctx: Ctx, actor: PlayerId): void {
  const debt = requireDebtor(ctx, actor);
  const creditors = [...new Set(debt.payments.map((p) => p.to))];
  const single = creditors.length === 1 ? creditors[0] : undefined;
  goBankrupt(ctx, actor, single ?? "bank");
  finishDebt(ctx);
}

/** Drops the settled debt and continues with the next debt or the turn. */
function finishDebt(ctx: Ctx): void {
  const phase = ctx.s.turn.phase;
  if (phase.kind !== "debt") return;
  phase.debts.shift();
  // Skip debts of players who went bankrupt meanwhile.
  while (phase.debts[0] && getPlayer(ctx.s, phase.debts[0].debtor).status === "bankrupt") {
    phase.debts.shift();
  }
  if (phase.debts.length > 0 || ctx.s.result) return;
  continueWith(ctx, phase.resume);
}

/**
 * Removes a player from the game. To a player: buildings are sold back to the bank, then all
 * cash, properties (still mortgaged) and jail cards go to the creditor. To the bank: buildings
 * return to supply, properties return to the bank unowned, cash goes to the bank.
 *
 * Milestone 4 adds: bank auctions of the properties and proportional splits between several
 * creditors.
 */
export function goBankrupt(ctx: Ctx, playerId: PlayerId, to: Party): void {
  const s = ctx.s;
  const player = getPlayer(s, playerId);
  const creditor = to === "bank" || to === "pot" ? null : getPlayer(s, to);
  const rate = s.config.rules.buildingSellbackRate;

  for (const [key, ps] of Object.entries(s.properties)) {
    if (ps.owner !== playerId) continue;
    const tile = Number(key);
    if (ps.buildings > 0) {
      const level = ps.buildings;
      if (creditor) {
        const refund = Math.floor(buildingCostOnTile(s.config.map, tile, level) * rate);
        transfer(ctx, "bank", playerId, refund, "sellBuilding");
      }
      returnBuildings(ctx, tile, level);
      ps.buildings = 0;
      emit(ctx, { type: "buildingChanged", tile, from: level, to: 0 });
    }
    if (creditor) {
      ps.owner = creditor.id;
      emit(ctx, { type: "propertyAcquired", player: creditor.id, tile, how: "bankruptcy" });
    } else {
      ps.owner = null;
      if (ps.mortgaged) {
        ps.mortgaged = false;
        emit(ctx, { type: "mortgageChanged", tile, mortgaged: false });
      }
      emit(ctx, { type: "propertyReturned", tile });
    }
  }

  transfer(ctx, playerId, creditor ? creditor.id : "bank", player.cash, "bankruptcy");

  for (const card of player.jailCards) {
    if (creditor) creditor.jailCards.push(card);
    else s.decks[card.deck]?.drawPile.push(card.card);
  }
  player.jailCards = [];
  player.jail = null;
  player.status = "bankrupt";
  player.bankruptAt = s.seq;
  emit(ctx, { type: "bankrupt", player: playerId, to: creditor ? creditor.id : "bank" });

  // Cancel trades involving the player.
  s.trades = s.trades.filter((t) => {
    if (t.from !== playerId && t.to !== playerId) return true;
    emit(ctx, { type: "tradeResolved", id: t.id, outcome: "cancelled" });
    return false;
  });

  if (s.turn.phase.kind === "auction") removeBidder(ctx, s.turn.phase.auction, playerId);
  if (checkLastPlayerStanding(ctx)) return;
  if (s.turn.player === playerId && s.turn.phase.kind !== "debt") nextTurn(ctx);
}

/** Returns buildings from a tile at `level` to the bank supply. */
export function returnBuildings(ctx: Ctx, _tile: number, level: number): void {
  const bank = ctx.s.bank;
  if (level === 5) {
    if (bank.hotels !== null) bank.hotels += 1;
  } else if (bank.houses !== null) {
    bank.houses += level;
  }
}
