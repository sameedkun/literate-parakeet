import type { PlayerId } from "../../core/game-module";
import {
  checkBuild,
  checkMortgage,
  checkSellBuilding,
  checkUnmortgage,
  tilesWhere,
} from "./mechanics/building";
import { debtTotal } from "./mechanics/debt";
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

/** Everything `playerId` may do right now. Empty when the game isn't waiting on them. */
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
      if (me.cash >= debtTotal(debt)) out.push({ type: "payDebt" });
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
  return out;
}
