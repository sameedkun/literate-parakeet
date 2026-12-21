import type { estates } from "@game/engine";
import { deckName, money, partyName, playerName, tileName } from "./format";
import { bundleText, isEmptyBundle } from "./trade";

type State = estates.EstatesState;
type Event = estates.EstatesEvent;

export interface LogLine {
  id: number;
  text: string;
  /** Player the line is about (for the colour marker), if any. */
  player: string | null;
  /** Turn headers are shown as separators. */
  kind: "turn" | "event" | "result";
}

/** An offer's terms from the offering side: "Mill Lane for $120", "$50, asking nothing back". */
export function termsText(s: State, o: Pick<estates.TradeOffer, "give" | "receive">): string {
  if (isEmptyBundle(o.receive)) return `${bundleText(s, o.give)}, asking nothing back`;
  if (isEmptyBundle(o.give)) return `nothing for ${bundleText(s, o.receive)}`;
  return `${bundleText(s, o.give)} for ${bundleText(s, o.receive)}`;
}

/**
 * A plain-language line for an event, or null when another event already says it (e.g. the
 * purchase transfer is described by `propertyAcquired`). `s` is the state the event applies to.
 */
export function describeEvent(s: State, e: Event): Omit<LogLine, "id"> | null {
  const name = (id: string) => playerName(s, id);
  /** Already out: the display marks a resigning player out when "resigned" is applied. */
  const out = (id: string) => s.players.find((p) => p.id === id)?.status === "bankrupt";
  const line = (text: string, player: string | null = null, kind: LogLine["kind"] = "event") => ({
    text,
    player,
    kind,
  });
  switch (e.type) {
    case "turnStarted":
      return line(`Round ${e.round}. ${name(e.player)}'s turn.`, e.player, "turn");
    case "diceRolled": {
      const [a, b] = e.roll.dice;
      const speed = e.roll.speed === undefined ? "" : `, speed die ${speedFace(e.roll.speed)}`;
      return line(
        `${name(e.player)} rolled ${a} and ${b}${speed}${e.doubles ? ". Doubles" : ""}.`,
        e.player,
      );
    }
    case "moved":
      if (e.via === "teleport") return null; // described by the jail event
      if (e.via === "backward")
        return line(`${name(e.player)} moved back to ${tileName(s, e.to)}.`, e.player);
      return line(
        `${name(e.player)} moved to ${tileName(s, e.to)}${e.passedGo ? `, passing ${tileName(s, 0)}` : ""}.`,
        e.player,
      );
    case "transfer":
      return describeTransfer(s, e);
    case "propertyAcquired": {
      const tile = s.config.map.tiles[e.tile];
      const price = tile && "price" in tile ? money(s, tile.price) : "";
      switch (e.how) {
        case "buy":
          return line(`${name(e.player)} bought ${tileName(s, e.tile)} for ${price}.`, e.player);
        case "trade":
          return line(`${name(e.player)} received ${tileName(s, e.tile)} in a trade.`, e.player);
        case "bankruptcy":
          return line(`${name(e.player)} took over ${tileName(s, e.tile)}.`, e.player);
        default:
          return null; // auctions are described by auctionEnded; deals happen at setup
      }
    }
    case "propertyReturned":
      return line(
        `${tileName(s, e.tile)} went back to the bank${e.mortgaged ? " (unmortgaged)" : ""}.`,
      );
    case "cardDrawn":
      return line(`${name(e.player)} drew ${deckName(s, e.deck)}: “${e.text}”`, e.player);
    case "jailed": {
      const why =
        e.reason === "doubles"
          ? " after rolling doubles three times"
          : e.reason === "card"
            ? " because of a card"
            : "";
      return line(`${name(e.player)} went to jail${why}.`, e.player);
    }
    case "releasedFromJail": {
      const how = {
        fine: "paid the fine and left jail",
        card: "used a jail card to leave jail",
        doubles: "rolled doubles and left jail",
        forcedFine: "paid the fine after the last attempt and left jail",
      }[e.how];
      return line(`${name(e.player)} ${how}.`, e.player);
    }
    case "jailAttemptFailed":
      return line(`${name(e.player)} stays in jail.`, e.player);
    case "auctionStarted":
      return line(`${tileName(s, e.tile)} goes to auction.`);
    case "bidPlaced":
      return line(`${name(e.player)} bid ${money(s, e.amount)}.`, e.player);
    case "bidPassed":
      return line(`${name(e.player)} passed.`, e.player);
    case "auctionEnded":
      return e.winner
        ? line(`${name(e.winner)} won ${tileName(s, e.tile)} for ${money(s, e.price)}.`, e.winner)
        : line(`Nobody bid for ${tileName(s, e.tile)}.`);
    case "buildingChanged": {
      const owner = s.properties[e.tile]?.owner;
      if (owner && out(owner)) return null; // a resigning player's buildings: "resigned" says it
      const who = owner ? name(owner) : "The owner";
      const tile = tileName(s, e.tile);
      if (e.to > e.from)
        return line(
          `${who} built ${e.to === 5 ? "a hotel" : "a house"} on ${tile}.`,
          owner ?? null,
        );
      if (e.to === 0 && e.from > 1)
        return line(`${who}'s buildings on ${tile} went back to the bank.`, owner ?? null);
      return line(`${who} sold ${e.from === 5 ? "a hotel" : "a house"} on ${tile}.`, owner ?? null);
    }
    case "mortgageChanged": {
      const owner = s.properties[e.tile]?.owner;
      if (!owner) return null;
      return line(
        `${name(owner)} ${e.mortgaged ? "mortgaged" : "paid off the mortgage on"} ${tileName(s, e.tile)}.`,
        owner,
      );
    }
    case "tradeProposed": {
      const o = e.offer;
      return o.counterOf === null
        ? line(`${name(o.from)} offered ${name(o.to)} ${termsText(s, o)}.`, o.from)
        : line(`${name(o.from)} countered, offering ${termsText(s, o)}.`, o.from);
    }
    case "tradeResolved": {
      const offer = s.trades.find((t) => t.id === e.id);
      if (!offer) return line("The trade offer was withdrawn.");
      const [from, to] = [name(offer.from), name(offer.to)];
      return {
        accepted: line(`${to} accepted ${from}'s trade: ${termsText(s, offer)}.`, offer.to),
        rejected: line(`${to} turned down ${from}'s trade.`, offer.to),
        cancelled: line(`${from}'s trade offer was withdrawn.`, offer.from),
        // The counter-offer's own line says it.
        countered: null,
      }[e.outcome];
    }
    case "debtOpened": {
      const total = e.debt.payments.reduce((sum, p) => sum + p.amount, 0);
      return line(
        `${name(e.debt.debtor)} owes ${money(s, total)} and has to raise cash.`,
        e.debt.debtor,
      );
    }
    case "debtPaid":
      return line(`${name(e.debtor)} paid off the debt.`, e.debtor);
    case "resigned":
      return line(`${name(e.player)} resigned.`, e.player);
    case "bankrupt":
      if (out(e.player)) return null; // carries out a resignation, already described
      return e.to === "bank" || e.to === "creditors"
        ? line(`${name(e.player)} went bankrupt.`, e.player)
        : line(`${name(e.player)} went bankrupt. ${name(e.to)} takes everything.`, e.player);
    case "gameOver": {
      const winners = e.result.winners.map(name).join(" and ");
      const when = e.result.reason === "lastPlayerStanding" ? "" : " on net worth";
      return line(
        `${winners} ${e.result.winners.length > 1 ? "win" : "wins"}${when}.`,
        e.result.winners[0] ?? null,
        "result",
      );
    }
    case "turnEnded":
      return null;
  }
}

function speedFace(face: estates.SpeedFace): string {
  return typeof face === "number" ? String(face) : face === "express" ? "express" : "shortcut";
}

function describeTransfer(s: State, e: Extract<Event, { type: "transfer" }>) {
  const amt = money(s, e.amount);
  const from = partyName(s, e.from);
  const to = partyName(s, e.to);
  const player =
    e.from !== "bank" && e.from !== "pot"
      ? e.from
      : e.to !== "bank" && e.to !== "pot"
        ? e.to
        : null;
  const line = (text: string) => ({ text, player, kind: "event" as const });
  switch (e.reason) {
    case "salary":
      return line(`${to} collected ${amt}.`);
    case "rent":
      return line(`${from} paid ${to} ${amt} rent.`);
    case "tax":
      return line(`${from} paid ${amt} in tax.`);
    case "jailFine":
      return line(`${from} paid a ${amt} fine.`);
    case "jackpot":
      return line(`${to} collected ${amt} from the pot.`);
    case "mortgageInterest":
      return line(`${from} paid ${amt} mortgage interest.`);
    case "bankruptcy":
      if (
        e.from !== "bank" &&
        e.from !== "pot" &&
        s.players.find((p) => p.id === e.from)?.status === "bankrupt"
      )
        return null; // a resigning player's cash going to the bank
      return e.from === "bank"
        ? line(`${to} collected ${amt}.`)
        : line(`${from} paid ${to} ${amt}.`);
    case "card":
    case "trade":
    case "debt":
      return e.from === "bank"
        ? line(`${to} collected ${amt}.`)
        : line(`${from} paid ${to} ${amt}.`);
    case "purchase":
    case "auction":
    case "build":
    case "sellBuilding":
    case "mortgage":
    case "unmortgage":
    case "jackpotSeed":
      return null; // covered by the property, auction, building or mortgage event
  }
}

/** The button label a player would press for this action (used for the bots' choices too). */
export function describeAction(s: State, actor: string, a: estates.EstatesAction): string {
  const tile = (i: number) => tileName(s, i);
  switch (a.type) {
    case "roll":
      return s.players.find((p) => p.id === actor)?.jail ? "Roll for doubles" : "Roll";
    case "endTurn":
      return "End turn";
    case "payJailFine":
      return `Pay the ${money(s, s.config.rules.jailFine)} fine`;
    case "useJailCard":
      return "Use a jail card";
    case "buy": {
      const phase = s.turn.phase;
      if (phase.kind !== "buyDecision") return "Buy";
      const t = s.config.map.tiles[phase.tile];
      return `Buy ${tile(phase.tile)} for ${t && "price" in t ? money(s, t.price) : ""}`;
    }
    case "decline":
      return s.config.rules.auctionOnDecline ? "Auction it" : "Don't buy";
    case "bid":
      return `Bid ${money(s, a.amount)}`;
    case "passBid":
      return "Pass";
    case "chooseShortcut":
      return `Move ${a.steps}`;
    case "chooseDestination":
      return `Go to ${tile(a.tile)}`;
    case "build":
      return `Build on ${tile(a.tile)}`;
    case "sellBuilding":
      return `Sell a building on ${tile(a.tile)}`;
    case "mortgage":
      return `Mortgage ${tile(a.tile)}`;
    case "unmortgage":
      return `Pay off ${tile(a.tile)}`;
    case "proposeTrade":
      return `Offer ${playerName(s, a.to)} a trade`;
    case "counterTrade":
      return "Make a counter-offer";
    case "acceptTrade":
      return "Accept the trade";
    case "rejectTrade":
      return "Turn the trade down";
    case "cancelTrade":
      return "Withdraw the offer";
    case "payDebt":
      return "Pay the debt";
    case "declareBankruptcy":
      return "Declare bankruptcy";
    case "resign":
      return "Leave the game";
    case "timeout":
    case "endByTimeLimit":
      return "Time's up";
  }
}
