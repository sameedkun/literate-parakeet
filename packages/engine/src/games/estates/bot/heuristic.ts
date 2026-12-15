/**
 * Heuristic bot. It decides from what a player can see — `playerView` and `getLegalActions` —
 * plus a small memory object the host keeps per bot. Deterministic: the same view, legal actions
 * and memory always give the same action.
 */
import type { PlayerId } from "../../../core/game-module";
import {
  buildingCostOnTile,
  getGroup,
  groupTileIndices,
  hotelCost,
  isBuyableTile,
  mortgageValue,
  rentFor,
} from "../board";
import type { EstatesAction, LegalAction } from "../types/actions";
import type { TradeBundle, TradeOffer } from "../types/state";
import type { EstatesView } from "../view";

/** Tunables; difficulty levels (Phase 2) are different profiles. */
export interface BotProfile {
  /** Cash kept back when buying, building and unmortgaging. */
  reserve: number;
  /** Multiplier on a property's price when bidding for something that isn't strategic. */
  bidFactor: number;
  /** Whether the bot proposes trades to complete its colour groups. */
  proposesTrades: boolean;
}

export const DEFAULT_PROFILE: BotProfile = { reserve: 150, bidFactor: 0.9, proposesTrades: true };

/** Per-bot memory the host keeps between calls (plain data). */
export interface BotMemory {
  /** Turn keys ("round:player") on which this bot already proposed a trade. */
  proposedOn: string[];
  /** Offers made per wanted tile; each new offer for the same tile bids higher. */
  attempts: Record<string, number>;
}

export function newBotMemory(): BotMemory {
  return { proposedOn: [], attempts: {} };
}

/** The legal-action member whose `type` can be T (templates share one member for several types). */
type Of<T extends LegalAction["type"]> = LegalAction extends infer A
  ? A extends { type: infer U }
    ? T extends U
      ? A
      : never
    : never
  : never;
const find = <T extends LegalAction["type"]>(legal: LegalAction[], type: T) =>
  legal.find((a): a is Of<T> => a.type === type);

export function chooseAction(
  view: EstatesView,
  legal: LegalAction[],
  me: PlayerId,
  memory: BotMemory = newBotMemory(),
  profile: BotProfile = DEFAULT_PROFILE,
): EstatesAction {
  if (legal.length === 0) throw new Error(`Bot ${me} was asked to act with no legal actions`);
  const bot = new Bot(view, legal, me, memory, profile);
  return bot.decide();
}

class Bot {
  private readonly cash: number;

  constructor(
    private readonly v: EstatesView,
    private readonly legal: LegalAction[],
    private readonly me: PlayerId,
    private readonly memory: BotMemory,
    private readonly profile: BotProfile,
  ) {
    this.cash = v.players.find((p) => p.id === me)?.cash ?? 0;
  }

  decide(): EstatesAction {
    const answer = this.answerTrade();
    if (answer) return answer;
    switch (this.v.turn.phase.kind) {
      case "debt":
        return this.raiseCashOrSettle();
      case "auction":
        return this.bidOrPass();
      case "buyDecision":
        return this.buyOrDecline();
      case "speedChoice":
        return this.speedChoice();
      case "preRoll":
        return this.manage() ?? this.leaveJail() ?? this.fallback();
      case "postRoll":
        return this.manage() ?? this.fallback();
      case "gameOver":
        return this.fallback();
    }
  }

  // --- valuations -------------------------------------------------------------------------

  private groupOf(tile: number): string | null {
    const t = this.v.config.map.tiles[tile];
    return t?.kind === "property" ? t.group : null;
  }

  private price(tile: number): number {
    const t = this.v.config.map.tiles[tile];
    return isBuyableTile(t) ? t.price : 0;
  }

  /** Would `owner` hold the whole group if they also had `tile`? */
  private completesFor(owner: PlayerId, tile: number, extra: number[] = []): boolean {
    const group = this.groupOf(tile);
    if (!group) return false;
    return groupTileIndices(this.v.config.map, group).every(
      (i) => i === tile || extra.includes(i) || this.v.properties[i]?.owner === owner,
    );
  }

  private opponents(): PlayerId[] {
    return this.v.players.filter((p) => p.status === "active" && p.id !== this.me).map((p) => p.id);
  }

  /** What a tile is worth to `who` (price, more if it completes or blocks a set). */
  private tileWorth(who: PlayerId, tile: number): number {
    const base = this.price(tile);
    if (this.completesFor(who, tile)) return base * 2.5;
    const blocks = this.v.players.some(
      (p) => p.id !== who && p.status === "active" && this.completesFor(p.id, tile),
    );
    return blocks ? base * 1.4 : base;
  }

  // --- trades -----------------------------------------------------------------------------

  private bundleWorth(who: PlayerId, b: TradeBundle): number {
    return (
      b.cash + b.tiles.reduce((sum, t) => sum + this.tileWorth(who, t), 0) + b.jailCards.length * 40
    );
  }

  /** Accept offers that leave us better off (and don't hand an opponent a set); else reject. */
  private answerTrade(): EstatesAction | null {
    for (const a of this.legal) {
      if (a.type !== "acceptTrade" && a.type !== "rejectTrade") continue;
      const offer = this.v.trades.find((t) => t.id === a.tradeId);
      if (!offer) continue;
      if (a.type === "acceptTrade" && this.isGoodDeal(offer)) return a;
      if (a.type === "rejectTrade" && !this.isGoodDeal(offer)) return a;
    }
    return null;
  }

  private isGoodDeal(offer: TradeOffer): boolean {
    const gain = this.bundleWorth(this.me, offer.give);
    // What we give, valued as the proposer would value it (handing them a set is costly).
    const loss =
      offer.receive.cash +
      offer.receive.tiles.reduce((sum, t) => {
        const handsSet = this.completesFor(offer.from, t, offer.receive.tiles);
        return sum + (handsSet ? this.price(t) * 3 : this.tileWorth(this.me, t));
      }, 0);
    const cashAfter = this.cash - offer.receive.cash + offer.give.cash;
    return gain > loss * 1.1 && cashAfter >= 0;
  }

  /**
   * Offer cash for a lot in a group we're close to completing (missing one or two lots). Each
   * repeated offer for the same tile is higher, so stalemates break as players get richer.
   */
  private proposeTrade(): EstatesAction | null {
    const propose = find(this.legal, "proposeTrade");
    if (!propose || !this.profile.proposesTrades) return null;
    const key = `${this.v.round}:${this.v.turn.player}`;
    if (this.memory.proposedOn.includes(key)) return null;
    const wanted: { tile: number; owner: PlayerId; missing: number }[] = [];
    for (const group of this.v.config.map.groups) {
      const tiles = groupTileIndices(this.v.config.map, group.id);
      if (tiles.some((i) => (this.v.properties[i]?.buildings ?? 0) > 0)) continue;
      const missing = tiles.filter((i) => this.v.properties[i]?.owner !== this.me);
      if (missing.length === 0 || missing.length > 2 || missing.length === tiles.length) continue;
      for (const tile of missing) {
        const owner = this.v.properties[tile]?.owner;
        if (owner && propose.partners.includes(owner))
          wanted.push({ tile, owner, missing: missing.length });
      }
    }
    wanted.sort((a, b) => a.missing - b.missing || this.price(a.tile) - this.price(b.tile));
    for (const { tile, owner, missing } of wanted) {
      const attempts = this.memory.attempts[tile] ?? 0;
      // Start where a "hands them a set" refusal would be, then climb 15% of price per attempt.
      const multiplier = (missing === 1 ? 3.0 : 1.6) + 0.15 * attempts;
      const cash = Math.round(this.price(tile) * multiplier);
      if (this.cash - cash < this.profile.reserve) continue;
      this.memory.attempts[tile] = attempts + 1;
      this.memory.proposedOn.push(key);
      if (this.memory.proposedOn.length > 20) this.memory.proposedOn.shift();
      return {
        type: "proposeTrade",
        to: owner,
        give: { cash, tiles: [], jailCards: [] },
        receive: { cash: 0, tiles: [tile], jailCards: [] },
      };
    }
    return null;
  }

  // --- phases -----------------------------------------------------------------------------

  private buyOrDecline(): EstatesAction {
    const phase = this.v.turn.phase;
    if (phase.kind !== "buyDecision") return this.fallback();
    const buy = find(this.legal, "buy");
    const tile = phase.tile;
    const price = this.price(tile);
    const strategic = this.tileWorth(this.me, tile) > price;
    const reserve = strategic ? this.profile.reserve / 3 : this.profile.reserve;
    if (buy && this.cash - price >= reserve) return buy;
    return { type: "decline" };
  }

  private bidOrPass(): EstatesAction {
    const phase = this.v.turn.phase;
    const bid = find(this.legal, "bid");
    if (phase.kind !== "auction" || !bid) return { type: "passBid" };
    const tile = phase.auction.tile;
    const worth = this.tileWorth(this.me, tile);
    const factor = worth > this.price(tile) ? 1 : this.profile.bidFactor;
    const limit = Math.min(Math.floor(worth * factor), this.cash - this.profile.reserve / 2);
    return bid.min <= limit ? { type: "bid", amount: bid.min } : { type: "passBid" };
  }

  private leaveJail(): EstatesAction | null {
    const me = this.v.players.find((p) => p.id === this.me);
    if (!me?.jail) return null;
    const unowned = Object.values(this.v.properties).filter((p) => p.owner === null).length;
    if (unowned < 6) return null; // late game: jail is a safe place to sit
    const card = find(this.legal, "useJailCard");
    if (card) return card;
    const fine = find(this.legal, "payJailFine");
    if (fine && this.cash - this.v.config.rules.jailFine >= this.profile.reserve) return fine;
    return null;
  }

  private speedChoice(): EstatesAction {
    const shortcut = find(this.legal, "chooseShortcut");
    const me = this.v.players.find((p) => p.id === this.me);
    const pos = me?.position ?? 0;
    const size = this.v.config.map.tiles.length;
    if (shortcut) {
      let best = shortcut.steps[shortcut.steps.length - 1] as number;
      let bestScore = -Infinity;
      for (const steps of shortcut.steps) {
        const score = this.landingScore((pos + steps) % size);
        if (score > bestScore) [best, bestScore] = [steps, score];
      }
      return { type: "chooseShortcut", steps: best };
    }
    const dest = find(this.legal, "chooseDestination");
    if (!dest) return this.fallback();
    let best = pos;
    let bestScore = this.landingScore(pos);
    for (const tile of dest.tiles) {
      const score = this.landingScore(tile);
      if (score > bestScore) [best, bestScore] = [tile, score];
    }
    return { type: "chooseDestination", tile: best };
  }

  /** How good it is to land on a tile: buying chances are good, rent is bad. */
  private landingScore(tile: number): number {
    const t = this.v.config.map.tiles[tile];
    const ps = this.v.properties[tile];
    if (t?.kind === "goToJail") return -200;
    if (t?.kind === "tax") return -t.amount;
    if (!isBuyableTile(t) || !ps) return 0;
    if (ps.owner === null)
      return this.cash - t.price >= this.profile.reserve ? this.tileWorth(this.me, tile) : 0;
    if (ps.owner === this.me) return 0;
    return -rentFor(this.v, tile, { diceTotal: 7 });
  }

  /** Build, unmortgage and trade while it's affordable; otherwise nothing to do. */
  private manage(): EstatesAction | null {
    return this.unmortgage() ?? this.build() ?? this.proposeTrade();
  }

  private build(): EstatesAction | null {
    const build = find(this.legal, "build");
    if (!build) return null;
    let best: { tile: number; gain: number } | null = null;
    for (const tile of build.tiles) {
      const t = this.v.config.map.tiles[tile];
      const ps = this.v.properties[tile];
      if (t?.kind !== "property" || !ps) continue;
      const g = getGroup(this.v.config.map, t.group);
      const cost = ps.buildings === 4 ? hotelCost(g) : g.houseCost;
      if (this.cash - cost < this.profile.reserve) continue;
      const gain = (t.rent[ps.buildings + 1] ?? 0) - (t.rent[ps.buildings] ?? 0);
      if (!best || gain / cost > best.gain) best = { tile, gain: gain / cost };
    }
    return best ? { type: "build", tile: best.tile } : null;
  }

  private unmortgage(): EstatesAction | null {
    const un = find(this.legal, "unmortgage");
    if (!un) return null;
    for (const tile of un.tiles) {
      const t = this.v.config.map.tiles[tile];
      if (!isBuyableTile(t)) continue;
      const cost = Math.ceil(
        mortgageValue(t) * (1 + this.v.config.rules.mortgageInterestPct / 100),
      );
      if (this.cash - cost >= this.profile.reserve * 2) return { type: "unmortgage", tile };
    }
    return null;
  }

  /** In debt: pay if possible; else sell buildings, then mortgage the least useful tiles. */
  private raiseCashOrSettle(): EstatesAction {
    const pay = find(this.legal, "payDebt");
    if (pay) return pay;
    const sell = find(this.legal, "sellBuilding");
    if (sell) {
      // Sell where the lost rent per refunded unit is smallest.
      const tile = [...sell.tiles].sort((a, b) => this.sellCost(a) - this.sellCost(b))[0];
      if (tile !== undefined) return { type: "sellBuilding", tile };
    }
    const mortgage = find(this.legal, "mortgage");
    if (mortgage) {
      const tile = [...mortgage.tiles].sort(
        (a, b) => this.mortgagePriority(a) - this.mortgagePriority(b),
      )[0];
      if (tile !== undefined) return { type: "mortgage", tile };
    }
    return { type: "declareBankruptcy" };
  }

  private sellCost(tile: number): number {
    const t = this.v.config.map.tiles[tile];
    const ps = this.v.properties[tile];
    if (t?.kind !== "property" || !ps) return Infinity;
    const level = ps.buildings;
    const lost = (t.rent[level] ?? 0) - (t.rent[level - 1] ?? 0);
    const refund =
      buildingCostOnTile(this.v.config.map, tile, level) -
      buildingCostOnTile(this.v.config.map, tile, level - 1);
    return lost / Math.max(1, refund);
  }

  /** Lower = mortgage first: lots outside complete sets, then cheaper ones. */
  private mortgagePriority(tile: number): number {
    const group = this.groupOf(tile);
    const inSet = group !== null && this.completesFor(this.me, tile);
    return (inSet ? 10_000 : 0) + this.price(tile);
  }

  /** The action that moves the game on. Throws if there is none (a bug worth surfacing). */
  private fallback(): EstatesAction {
    for (const type of [
      "roll",
      "endTurn",
      "passBid",
      "decline",
      "rejectTrade",
      "declareBankruptcy",
    ] as const) {
      const a = find(this.legal, type);
      if (a) return a;
    }
    throw new Error(`Bot ${this.me} found no way forward in ${this.v.turn.phase.kind}`);
  }
}
