import type { PlayerId } from "../../core/game-module";
import {
  checkBuild,
  checkMortgage,
  checkSellBuilding,
  checkUnmortgage,
  tilesWhere,
} from "./mechanics/building";
import { debtTotal } from "./mechanics/debt";
import { canPropose, canRespond, checkAccept, offersLeft } from "./mechanics/trade";
import type { LegalAction } from "./types/actions";
import type { EstatesState } from "./types/state";

/** Build / sell / mortgage / unmortgage templates with the tiles each applies to. */
function assetActions(s: EstatesState, playerId: PlayerId): LegalAction[] {
  const out: LegalAction[] = [];
  const add = (type: "build" | "sellBuilding" | "mortgage" | "unmortgage", tiles: number[]) => {
    if (tiles.length > 0) out.push({ type, tiles });
  };
  add("build", tilesWhere(s, checkBuild, playerId));
  add("sellBuilding", tilesWhere(s, checkSellBuilding, playerId));
  add("mortgage", tilesWhere(s, checkMortgage, playerId));
  add("unmortgage", tilesWhere(s, checkUnmortgage, playerId));
  return out;
}

/**
 * Everything `playerId` may do right now. Empty when the game isn't waiting on them.
 * `resign` is always allowed for an active player and is not listed.
 */
export function getLegalActions(s: EstatesState, playerId: PlayerId): LegalAction[] {
  if (s.result) return [];
  const me = s.players.find((p) => p.id === playerId);
  if (!me || me.status !== "active") return [];
  const phase = s.turn.phase;
  const isTurnPlayer = s.turn.player === playerId;
  const out: LegalAction[] = [];

  switch (phase.kind) {
    case "preRoll":
      if (!isTurnPlayer) break;
      out.push({ type: "roll" });
      if (me.jail && me.cash >= s.config.rules.jailFine) out.push({ type: "payJailFine" });
      if (me.jail) {
        for (const deck of new Set(me.jailCards.map((c) => c.deck))) {
          out.push({ type: "useJailCard", deck });
        }
      }
      out.push(...assetActions(s, playerId));
      break;
    case "buyDecision": {
      if (!isTurnPlayer) break;
      const tile = s.config.map.tiles[phase.tile];
      const price = tile && "price" in tile ? tile.price : Infinity;
      if (me.cash >= price) out.push({ type: "buy" });
      out.push({ type: "decline" });
      out.push(...assetActions(s, playerId));
      break;
    }
    case "auction": {
      const a = phase.auction;
      if (a.nextBidder !== playerId) break;
      const min = a.highBid === 0 ? 1 : a.highBid + s.config.rules.auctionMinIncrement;
      if (me.cash >= min) out.push({ type: "bid", min, max: me.cash });
      out.push({ type: "passBid" });
      break;
    }
    case "postRoll":
      if (!isTurnPlayer) break;
      out.push(s.turn.rollAgain ? { type: "roll" } : { type: "endTurn" });
      out.push(...assetActions(s, playerId));
      break;
    case "debt": {
      const debt = phase.debts[0];
      if (!debt || debt.debtor !== playerId) break;
      if (me.cash >= debtTotal(s, debt)) out.push({ type: "payDebt" });
      out.push({ type: "declareBankruptcy" });
      out.push(...assetActions(s, playerId));
      break;
    }
    case "speedChoice":
      if (!isTurnPlayer) break;
      if (phase.options.kind === "shortcut") {
        out.push({ type: "chooseShortcut", steps: phase.options.steps });
      } else {
        out.push({ type: "chooseDestination", tiles: phase.options.tiles });
      }
      break;
    case "gameOver":
      break;
  }
  out.push(...tradeActions(s, playerId));
  // `resign` is always allowed for an active player and is deliberately not listed.
  return out;
}

/** Proposing (turn player or debtor), answering offers addressed to you, cancelling your own. */
function tradeActions(s: EstatesState, playerId: PlayerId): LegalAction[] {
  const out: LegalAction[] = [];
  const hasOutgoing = s.trades.some((t) => t.from === playerId);
  const canOffer = !hasOutgoing && offersLeft(s, playerId) > 0;
  if (canPropose(s, playerId) && canOffer) {
    const partners = s.players
      .filter((p) => p.status === "active" && p.id !== playerId)
      .map((p) => p.id);
    if (partners.length > 0) out.push({ type: "proposeTrade", partners });
  }
  for (const t of s.trades) {
    if (t.from === playerId) out.push({ type: "cancelTrade", tradeId: t.id });
    if (t.to !== playerId || !canRespond(s)) continue;
    if (checkAccept(s, t).ok) out.push({ type: "acceptTrade", tradeId: t.id });
    out.push({ type: "rejectTrade", tradeId: t.id });
    if (canOffer) out.push({ type: "counterTrade", tradeId: t.id });
  }
  return out;
}
