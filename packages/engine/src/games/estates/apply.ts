import type { ActionEnvelope } from "../../core/game-module";
import { err, ok, type Result } from "../../core/result";
import { cloneState, getPlayer, type Ctx } from "./context";
import { debtTotal, declareBankruptcy, payDebt, resign } from "./mechanics/debt";
import { endGame } from "./mechanics/endgame";
import { bid, buy, decline, passBid } from "./mechanics/purchase";
import { build, mortgage, sellBuilding, unmortgage } from "./mechanics/building";
import { useJailCard } from "./mechanics/cards";
import { chooseDestination, chooseShortcut, endTurn, payJailFine, roll } from "./mechanics/turn";
import {
  acceptTrade,
  cancelOffersWithMovedAssets,
  cancelTrade,
  counterTrade,
  proposeTrade,
  expireOffer,
  rejectTrade,
} from "./mechanics/trade";
import { primaryActor } from "./pending";
import { actionSchema } from "./types/action-schema";
import type { EstatesAction } from "./types/actions";
import { SYSTEM_ACTIONS } from "./types/actions";
import type { EstatesEvent } from "./types/events";
import { fail, RuleViolation, type EstatesError } from "./types/errors";
import type { EstatesState } from "./types/state";

export type ApplyResult = Result<{ state: EstatesState; events: EstatesEvent[] }, EstatesError>;

/** The engine's single entry point for changing state. Pure: the input state is not modified. */
export function applyAction(
  state: EstatesState,
  envelope: ActionEnvelope<EstatesAction>,
): ApplyResult {
  if (state.result) return err({ code: "GAME_OVER", message: "The game is over" });
  const parsed = actionSchema.safeParse(envelope.action);
  if (!parsed.success) {
    return err({ code: "INVALID_ACTION", message: parsed.error.issues[0]?.message ?? "Invalid" });
  }
  const action = parsed.data as EstatesAction;
  const ctx: Ctx = { s: cloneState(state), events: [] };
  try {
    dispatch(ctx, envelope.actor, action);
    cancelOffersWithMovedAssets(ctx);
  } catch (e) {
    if (e instanceof RuleViolation) return err({ code: e.code, message: e.message });
    throw e;
  }
  ctx.s.seq += 1;
  return ok({ state: ctx.s, events: ctx.events });
}

function dispatch(ctx: Ctx, actor: string, action: EstatesAction): void {
  const isSystem = (SYSTEM_ACTIONS as readonly string[]).includes(action.type);
  if (isSystem !== (actor === "system")) {
    fail(
      "SYSTEM_ONLY",
      isSystem ? "Only the host can send this action" : "The host cannot act for a player",
    );
  }
  if (!isSystem && getPlayer(ctx.s, actor).status !== "active") {
    fail("UNKNOWN_ACTOR", "Bankrupt players cannot act");
  }

  switch (action.type) {
    case "roll":
      return roll(ctx, actor);
    case "endTurn":
      return endTurn(ctx, actor);
    case "payJailFine":
      return payJailFine(ctx, actor);
    case "buy":
      return buy(ctx, actor);
    case "decline":
      return decline(ctx, actor);
    case "bid":
      return bid(ctx, actor, action.amount);
    case "passBid":
      return passBid(ctx, actor);
    case "payDebt":
      return payDebt(ctx, actor);
    case "declareBankruptcy":
      return declareBankruptcy(ctx, actor);
    case "useJailCard":
      return useJailCard(ctx, actor, action.deck);
    case "chooseShortcut":
      return chooseShortcut(ctx, actor, action.steps);
    case "chooseDestination":
      return chooseDestination(ctx, actor, action.tile);
    case "timeout":
      return action.reply === undefined ? timeout(ctx) : expireReply(ctx, action.reply);
    case "endByTimeLimit":
      return endGame(ctx, "timeLimit");
    case "build":
      return build(ctx, actor, action.tile);
    case "sellBuilding":
      return sellBuilding(ctx, actor, action.tile);
    case "mortgage":
      return mortgage(ctx, actor, action.tile);
    case "unmortgage":
      return unmortgage(ctx, actor, action.tile);
    case "proposeTrade":
      return proposeTrade(ctx, actor, action.to, action.give, action.receive);
    case "counterTrade":
      return counterTrade(ctx, actor, action.tradeId, action.give, action.receive);
    case "acceptTrade":
      return acceptTrade(ctx, actor, action.tradeId);
    case "rejectTrade":
      return rejectTrade(ctx, actor, action.tradeId);
    case "cancelTrade":
      return cancelTrade(ctx, actor, action.tradeId);
    case "resign":
      return resign(ctx, actor);
  }
}

/** A reply's own timer ran out (`pending().replies`): for a trade offer, it is rejected. */
function expireReply(ctx: Ctx, reply: string): void {
  const match = /^trade:(\d+)$/.exec(reply);
  if (!match) return fail("INVALID_ACTION", `Unknown reply "${reply}"`);
  expireOffer(ctx, Number(match[1]));
}

/**
 * The main actor's timer ran out: apply the default move for whoever the game is waiting on.
 * Open trade offers are left alone; they have their own timers.
 */
function timeout(ctx: Ctx): void {
  const s = ctx.s;
  const actor = primaryActor(s);
  if (actor === null) return fail("GAME_OVER", "The game is over");
  const phase = s.turn.phase;
  switch (phase.kind) {
    case "preRoll":
      return roll(ctx, actor);
    case "buyDecision":
      return decline(ctx, actor);
    case "auction":
      return passBid(ctx, actor);
    case "postRoll":
      return s.turn.rollAgain ? roll(ctx, actor) : endTurn(ctx, actor);
    case "debt": {
      const debt = phase.debts[0];
      if (debt && getPlayer(s, actor).cash >= debtTotal(s, debt)) return payDebt(ctx, actor);
      return declareBankruptcy(ctx, actor);
    }
    case "speedChoice": {
      const o = phase.options;
      if (o.kind === "shortcut") return chooseShortcut(ctx, actor, Math.max(...o.steps));
      return chooseDestination(ctx, actor, getPlayer(s, actor).position);
    }
    case "gameOver":
      return fail("GAME_OVER", "The game is over");
  }
}
