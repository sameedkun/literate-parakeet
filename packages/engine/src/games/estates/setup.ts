import type { GameError, GameSetup, Seat } from "../../core/game-module";
import { err, ok, type Result } from "../../core/result";
import { seedRng, shuffle } from "../../core/rng";
import { buyableTileIndices } from "./board";
import { ruleConfigSchema } from "./config/rules";
import { validateMapSemantics } from "./maps/schema";
import type {
  DeckState,
  EstatesState,
  GameConfig,
  PlayerState,
  PropertyState,
} from "./types/state";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

type SetupResult = Result<EstatesState, GameError<"INVALID_SETUP">>;

const invalid = (message: string): SetupResult => err({ code: "INVALID_SETUP", message });

/** Card instance ids for a deck: "<id>" or "<id>#1", "<id>#2", ... for copies. */
export function cardInstanceIds(cards: { id: string; copies?: number }[]): string[] {
  return cards.flatMap((c) => {
    const copies = c.copies ?? 1;
    return copies === 1 ? [c.id] : Array.from({ length: copies }, (_, i) => `${c.id}#${i + 1}`);
  });
}

/** Strips the "#n" copy suffix from a card instance id. */
export function cardDefId(instanceId: string): string {
  const hash = instanceId.indexOf("#");
  return hash === -1 ? instanceId : instanceId.slice(0, hash);
}

export function setup({ config, seed, seats }: GameSetup<GameConfig>): SetupResult {
  if (seats.length < MIN_PLAYERS || seats.length > MAX_PLAYERS) {
    return invalid(`Need ${MIN_PLAYERS}–${MAX_PLAYERS} players, got ${seats.length}`);
  }
  const ids = new Set(seats.map((s) => s.id));
  if (ids.size !== seats.length || seats.some((s) => s.id === "" || s.id === "system")) {
    return invalid("Seat ids must be unique, non-empty and not 'system'");
  }
  const rulesCheck = ruleConfigSchema.safeParse(config.rules);
  if (!rulesCheck.success) {
    return invalid(`Invalid rules: ${rulesCheck.error.issues[0]?.message ?? "unknown"}`);
  }
  const mapErrors = validateMapSemantics(config.map);
  if (mapErrors.length > 0) {
    return invalid(`Invalid map: ${mapErrors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
  }

  const rules = config.rules;
  let rng = seedRng(seed);

  let order: Seat[] = seats;
  if (rules.randomizeTurnOrder) [order, rng] = shuffle(rng, seats);

  const players: PlayerState[] = order.map((seat) => ({
    id: seat.id,
    name: seat.name,
    cash: rules.startingCash,
    position: 0,
    status: "active",
    jail: null,
    jailCards: [],
    hasPassedGo: false,
    bankruptAt: null,
  }));

  const buyable = buyableTileIndices(config.map);
  const properties: Record<number, PropertyState> = {};
  for (const i of buyable) properties[i] = { owner: null, mortgaged: false, buildings: 0 };

  const decks: Record<string, DeckState> = {};
  for (const deck of config.map.decks) {
    let pile: string[];
    [pile, rng] = shuffle(rng, cardInstanceIds(deck.cards));
    decks[deck.id] = { drawPile: pile };
  }

  if (rules.dealStartingProperties > 0) {
    let pool: number[];
    [pool, rng] = shuffle(rng, buyable);
    for (let round = 0; round < rules.dealStartingProperties; round++) {
      for (const p of players) {
        const tile = pool.shift();
        const ps = tile === undefined ? undefined : properties[tile];
        if (ps) ps.owner = p.id;
      }
    }
  }

  const first = players[0];
  if (!first) return invalid("No players");

  const state: EstatesState = {
    v: 1,
    config,
    rng,
    seq: 0,
    round: 1,
    players,
    properties,
    bank: {
      houses: rules.limitedBuildings ? rules.houseSupply : null,
      hotels: rules.limitedBuildings ? rules.hotelSupply : null,
    },
    pot: rules.freeParkingJackpot ? rules.freeParkingJackpotSeed : 0,
    decks,
    turn: {
      player: first.id,
      doublesThisTurn: 0,
      lastRoll: null,
      rollAgain: false,
      offers: {},
      phase: { kind: "preRoll" },
    },
    trades: [],
    nextTradeId: 1,
    deferredLots: [],
    result: null,
  };
  return ok(state);
}
