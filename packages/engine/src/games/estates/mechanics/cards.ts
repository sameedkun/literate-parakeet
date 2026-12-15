import { emit, feeDestination, transfer, type Ctx } from "../context";
import { fail } from "../types/errors";
import type { Continuation, PlayerState } from "../types/state";
import type { CardDef } from "../maps/schema";
import { cardDefId } from "../setup";
import { charge } from "./debt";
import { landOn } from "./landing";
import { boardSize, moveForward, requireTurnPlayer, sendToJail } from "./turn";

export function findCardDef(ctx: Ctx, deckId: string, instanceId: string): CardDef {
  const deck = ctx.s.config.map.decks.find((d) => d.id === deckId);
  const def = deck?.cards.find((c) => c.id === cardDefId(instanceId));
  if (!def) throw new Error(`Unknown card ${deckId}/${instanceId}`);
  return def;
}

/**
 * Draws the top card of a deck and applies it. Drawn cards go to the bottom straight away,
 * except a get-out-of-jail card, which the player keeps until it is used or traded.
 */
export function drawCard(ctx: Ctx, player: PlayerState, deckId: string, then: Continuation): void {
  const pile = ctx.s.decks[deckId]?.drawPile;
  const instance = pile?.shift();
  if (!pile || instance === undefined) return; // every card is held as a jail card
  const def = findCardDef(ctx, deckId, instance);
  emit(ctx, { type: "cardDrawn", player: player.id, deck: deckId, card: instance, text: def.text });

  const e = def.effect;
  if (e.kind === "getOutOfJail") {
    player.jailCards.push({ deck: deckId, card: instance });
    return;
  }
  pile.push(instance);

  const s = ctx.s;
  const size = boardSize(ctx);
  switch (e.kind) {
    case "moveTo": {
      const steps = (e.tile - player.position + size) % size;
      if (steps === 0) return landOn(ctx, player, { then });
      moveForward(ctx, player, steps, { salary: e.collectGo });
      return landOn(ctx, player, { then });
    }
    case "moveBy": {
      if (e.steps >= 0) moveForward(ctx, player, e.steps);
      else moveBackward(ctx, player, -e.steps);
      return landOn(ctx, player, { then });
    }
    case "moveToNearest": {
      const steps = stepsToNearest(ctx, player.position, e.tileKind);
      if (steps === null) return;
      moveForward(ctx, player, steps);
      const opts: Parameters<typeof landOn>[2] = { then };
      if (e.rentMultiplier !== undefined) opts.transitMultiplier = e.rentMultiplier;
      if (e.fixedDiceMultiplier !== undefined) opts.utilityFixedMultiplier = e.fixedDiceMultiplier;
      return landOn(ctx, player, opts);
    }
    case "bank":
      if (e.amount >= 0) transfer(ctx, "bank", player.id, e.amount, "card");
      else charge(ctx, player.id, [{ to: feeDestination(s), amount: -e.amount }], "card", then);
      return;
    case "eachPlayer": {
      const others = s.players.filter((p) => p.status === "active" && p.id !== player.id);
      if (e.amount >= 0) {
        for (const o of others)
          charge(ctx, o.id, [{ to: player.id, amount: e.amount }], "card", then);
      } else {
        const payments = others.map((o) => ({ to: o.id, amount: -e.amount }));
        if (payments.length > 0) charge(ctx, player.id, payments, "card", then);
      }
      return;
    }
    case "repairs": {
      let houses = 0;
      let hotels = 0;
      for (const ps of Object.values(s.properties)) {
        if (ps.owner !== player.id) continue;
        if (ps.buildings === 5) hotels += 1;
        else houses += ps.buildings;
      }
      const amount = houses * e.perHouse + hotels * e.perHotel;
      if (amount > 0) charge(ctx, player.id, [{ to: feeDestination(s), amount }], "repairs", then);
      return;
    }
    case "goToJail":
      sendToJail(ctx, player, "card");
      return;
  }
}

function moveBackward(ctx: Ctx, player: PlayerState, steps: number): void {
  const size = boardSize(ctx);
  const from = player.position;
  const to = (((from - steps) % size) + size) % size;
  player.position = to;
  emit(ctx, { type: "moved", player: player.id, from, to, via: "backward", passedGo: false });
}

/** Steps forward to the next tile of a kind (strictly ahead), or null if there is none. */
export function stepsToNearest(ctx: Ctx, from: number, kind: "transit" | "utility"): number | null {
  const tiles = ctx.s.config.map.tiles;
  for (let steps = 1; steps <= tiles.length; steps++) {
    if (tiles[(from + steps) % tiles.length]?.kind === kind) return steps;
  }
  return null;
}

/** Uses a held get-out-of-jail card before rolling. The card goes under its deck. */
export function useJailCard(ctx: Ctx, actor: string, deckId: string): void {
  const player = requireTurnPlayer(ctx, actor);
  if (ctx.s.turn.phase.kind !== "preRoll" || !player.jail) {
    fail("WRONG_PHASE", "You can only use a jail card before rolling while in jail");
  }
  const i = player.jailCards.findIndex((c) => c.deck === deckId);
  const ref = player.jailCards[i];
  if (!ref) return fail("NO_JAIL_CARD", `You have no jail card from ${deckId}`);
  player.jailCards.splice(i, 1);
  ctx.s.decks[ref.deck]?.drawPile.push(ref.card);
  player.jail = null;
  emit(ctx, { type: "releasedFromJail", player: player.id, how: "card" });
}
