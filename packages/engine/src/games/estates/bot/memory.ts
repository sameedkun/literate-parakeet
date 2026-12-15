/**
 * Bot memory, derived from the action log (I-014).
 *
 * A bot remembers a little about its own past decisions: which turns it already proposed a trade
 * on, how often it has offered for each lot, and (to go easy on people) which offers it made to
 * human seats. None of that is stored next to the game: it is a pure fold over the actions in the
 * log, so a game stays reproducible from `(setup, log)` and a restored save rebuilds exactly the
 * memory the bots had. The bot itself only reads memory; hosts call `observeBotMemory` after each
 * applied action (or `botMemoriesFromLog` when restoring).
 */
import type { ActionEnvelope, GameSetup, PlayerId } from "../../../core/game-module";
import { applyAction } from "../apply";
import { groupTileIndices } from "../board";
import { setup as setupGame } from "../setup";
import type { EstatesAction } from "../types/actions";
import type { MapDefinition } from "../maps/schema";
import type { EstatesState, GameConfig, PropertyState } from "../types/state";

/** Per-bot memory (plain data), a function of the action log. */
export interface BotMemory {
  /** Turn keys ("round:player") on which this bot already proposed a trade (last 20). */
  proposedOn: string[];
  /** Offers made per wanted tile (and per swap pairing); each new offer for a tile bids higher. */
  attempts: Record<string, number>;
  /**
   * Seats played by people. Bots go easy on them: an offer to a given human at most once every
   * `HUMAN_OFFER_EVERY` of this bot's own turns, and never the same lots again while ownership in
   * the groups involved is unchanged. Offers between bots are not limited.
   */
  humans: PlayerId[];
  /** This bot's own turns on which it has acted, and the key of the last one counted. */
  ownTurns: number;
  lastTurnKey: string | null;
  /** Per human: the own-turn count when this bot last made them an offer. */
  lastOfferTo: Record<PlayerId, number>;
  /** Offers made to humans: the lots both ways, and who owned the groups involved then (last 50). */
  offersToHumans: { to: PlayerId; deal: string; holdings: string }[];
}

/** A bot offers a given human a trade at most once every this many of its own turns. */
export const HUMAN_OFFER_EVERY = 3;

export function newBotMemory(opts: { humans?: PlayerId[] } = {}): BotMemory {
  return {
    proposedOn: [],
    attempts: {},
    humans: opts.humans ?? [],
    ownTurns: 0,
    lastTurnKey: null,
    lastOfferTo: {},
    offersToHumans: [],
  };
}

/** The key of the turn being played: "round:player". */
export function turnKey(s: { round: number; turn: { player: PlayerId } }): string {
  return `${s.round}:${s.turn.player}`;
}

/** The bot's own-turn count as it decides now: the current turn counts once it is theirs. */
export function ownTurnsNow(
  memory: BotMemory,
  s: { round: number; turn: { player: PlayerId } },
  me: PlayerId,
): number {
  return s.turn.player === me && memory.lastTurnKey !== turnKey(s)
    ? memory.ownTurns + 1
    : memory.ownTurns;
}

/** Identifies the lots of an offer, both ways ("give>receive", tile indices sorted). */
export function dealKey(give: number[], receive: number[]): string {
  const ids = (tiles: number[]) => [...tiles].sort((a, b) => a - b).join(",");
  return `${ids(give)}>${ids(receive)}`;
}

/** Who owns each lot (`me`, the partner, or someone else) in the groups the given lots belong to. */
export function holdingsKey(
  map: MapDefinition,
  properties: Record<number, PropertyState>,
  me: PlayerId,
  partner: PlayerId,
  tiles: number[],
): string {
  const groupOf = (tile: number) => {
    const t = map.tiles[tile];
    return t?.kind === "property" ? t.group : null;
  };
  const groups = [...new Set(tiles.map((t) => groupOf(t) ?? `#${t}`))].sort();
  return groups
    .map((g) => {
      const lots = g.startsWith("#") ? [Number(g.slice(1))] : groupTileIndices(map, g);
      const who = lots.map((i) => {
        const owner = properties[i]?.owner;
        return owner === me ? "m" : owner === partner ? "p" : "-";
      });
      return `${g}:${who.join("")}`;
    })
    .join("|");
}

/**
 * The actor's memory after they took `envelope.action` in state `before` (the state the action
 * was applied to). Returns a new object; `memory` is not changed. Other players' memories are
 * unaffected by this action.
 */
export function observeBotMemory(
  memory: BotMemory,
  before: EstatesState,
  envelope: ActionEnvelope<EstatesAction>,
): BotMemory {
  const me = envelope.actor;
  if (me === "system") return memory;
  const m: BotMemory = {
    ...memory,
    proposedOn: [...memory.proposedOn],
    attempts: { ...memory.attempts },
    lastOfferTo: { ...memory.lastOfferTo },
    offersToHumans: [...memory.offersToHumans],
  };
  const key = turnKey(before);
  if (before.turn.player === me && m.lastTurnKey !== key) {
    m.lastTurnKey = key;
    m.ownTurns += 1;
  }
  const action = envelope.action;
  if (action.type !== "proposeTrade") return m;

  m.proposedOn.push(key);
  if (m.proposedOn.length > 20) m.proposedOn.shift();
  const give = action.give.tiles;
  const receive = action.receive.tiles;
  const want = receive[0];
  if (receive.length === 1 && want !== undefined) {
    // The bot's two kinds of offer: cash for a lot, or a lot for a lot (plus cash).
    const attemptKey = give.length === 0 ? String(want) : `swap:${want}:${give[0]}`;
    if (give.length <= 1) m.attempts[attemptKey] = (m.attempts[attemptKey] ?? 0) + 1;
  }
  if (m.humans.includes(action.to)) {
    m.lastOfferTo[action.to] = m.ownTurns;
    m.offersToHumans.push({
      to: action.to,
      deal: dealKey(give, receive),
      holdings: holdingsKey(before.config.map, before.properties, me, action.to, [
        ...give,
        ...receive,
      ]),
    });
    if (m.offersToHumans.length > 50) m.offersToHumans.shift();
  }
  return m;
}

/** The people at the device: the seats that aren't bots. */
export function humanSeats(setup: GameSetup<GameConfig>): PlayerId[] {
  return setup.seats.filter((s) => !s.isBot).map((s) => s.id);
}

/** Every player's memory at the start of a game. */
export function initialBotMemories(setup: GameSetup<GameConfig>): Map<PlayerId, BotMemory> {
  const humans = humanSeats(setup);
  return new Map(setup.seats.map((s) => [s.id, newBotMemory({ humans })]));
}

/** Every player's memory after replaying `log` from `setup`. Throws if the log doesn't replay. */
export function botMemoriesFromLog(
  setup: GameSetup<GameConfig>,
  log: readonly ActionEnvelope<EstatesAction>[],
): Map<PlayerId, BotMemory> {
  const created = setupGame(setup);
  if (!created.ok) throw new Error(created.error.message);
  let state = created.value;
  const memories = initialBotMemories(setup);
  for (const [i, envelope] of log.entries()) {
    const r = applyAction(state, envelope);
    if (!r.ok) throw new Error(`action ${i} was refused: ${r.error.code}`);
    const mine = memories.get(envelope.actor);
    if (mine) memories.set(envelope.actor, observeBotMemory(mine, state, envelope));
    state = r.value.state;
  }
  return memories;
}
