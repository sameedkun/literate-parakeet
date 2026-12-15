/**
 * Plays one seeded bot-vs-bot game, checking invariants after every action. Pure (no I/O), so
 * tests, the CLI simulator and the debug viewer share it.
 */
import type { ActionEnvelope, GameSetup, PlayerId } from "../../../core/game-module";
import { applyAction } from "../apply";
import { netWorth } from "../board";
import { chooseAction, profileFor, type BotProfile } from "../bot/heuristic";
import { newBotMemory, observeBotMemory, type BotMemory } from "../bot/memory";
import { checkInvariants } from "../invariants";
import { getLegalActions } from "../legal";
import { pending } from "../pending";
import { setup as setupGame } from "../setup";
import type { EstatesAction, LegalAction } from "../types/actions";
import type { EstatesState, GameConfig } from "../types/state";
import { playerView } from "../view";

export interface RunOptions {
  maxRounds?: number;
  maxActions?: number;
  /** Also apply every concrete legal action (and bid bounds) to check they're really legal. */
  checkLegalActions?: boolean;
  /** Every seat plays this profile; without it, each seat plays its own `botLevel`. */
  profile?: BotProfile;
}

export interface Failure {
  atAction: number;
  message: string;
}

export interface GameStats {
  /** Round in which the first player went bankrupt (null if nobody did). */
  firstBankruptcyRound: number | null;
  /** Everyone's net worth when round 20 ended (null if the game ended earlier). */
  netWorthsAtRound20: number[] | null;
  /** How often a token ended a move on each tile (every "moved" event, cards and jail included). */
  landings: number[];
}

export interface RunResult {
  setup: GameSetup<GameConfig>;
  log: ActionEnvelope<EstatesAction>[];
  final: EstatesState;
  /** A real problem (invariant, illegal action, bot error, action cap). */
  failure: Failure | null;
  /** Stopped unfinished at the round cap: a statistic, not a failure. */
  capped: boolean;
  stats: GameStats;
}

/** Concrete examples of a legal action, for checking that legal actions really apply. */
export function sampleLegal(legal: LegalAction): EstatesAction[] {
  switch (legal.type) {
    case "bid":
      return [
        { type: "bid", amount: legal.min },
        { type: "bid", amount: legal.max },
      ];
    case "build":
    case "sellBuilding":
    case "mortgage":
    case "unmortgage":
      return legal.tiles.map((tile) => ({ type: legal.type, tile }));
    case "chooseShortcut":
      return legal.steps.map((steps) => ({ type: "chooseShortcut", steps }));
    case "chooseDestination":
      return legal.tiles.slice(0, 3).map((tile) => ({ type: "chooseDestination", tile }));
    case "proposeTrade":
    case "counterTrade":
      return []; // contents are validated on apply
    default:
      return [legal];
  }
}

export function runBotGame(setup: GameSetup<GameConfig>, opts: RunOptions = {}): RunResult {
  const maxRounds = opts.maxRounds ?? 1000;
  const maxActions = opts.maxActions ?? 50_000;
  const profiles = new Map<PlayerId, BotProfile>(
    setup.seats.map((seat) => [seat.id, opts.profile ?? profileFor(seat.botLevel)]),
  );
  const log: ActionEnvelope<EstatesAction>[] = [];
  const created = setupGame(setup);
  if (!created.ok) throw new Error(created.error.message);
  let state = created.value;
  const memory = new Map<PlayerId, BotMemory>(state.players.map((p) => [p.id, newBotMemory()]));
  const stats: GameStats = {
    firstBankruptcyRound: null,
    netWorthsAtRound20: null,
    landings: state.config.map.tiles.map(() => 0),
  };
  const done = (failure: Failure | null, capped = false): RunResult => ({
    setup,
    log,
    final: state,
    failure,
    capped,
    stats,
  });
  const fail = (message: string) => done({ atAction: log.length, message });

  while (!state.result) {
    // The action cap catches loops (a real failure); the round cap is just a statistic.
    if (log.length >= maxActions) return fail(`did not finish within ${maxActions} actions`);
    if (state.round > maxRounds) return done(null, true);
    const who = pending(state);
    if (!who) return fail("no pending actor but the game isn't over");
    // Responders answer trade offers first; then the player the game waits on acts.
    const actor = (who.actors[1] ?? who.actors[0]) as PlayerId;
    const legal = getLegalActions(state, actor);
    if (legal.length === 0) return fail(`${actor} is pending but has no legal actions`);

    if (opts.checkLegalActions) {
      for (const candidate of legal.flatMap(sampleLegal)) {
        const r = applyAction(state, { actor, action: candidate });
        if (!r.ok)
          return fail(`legal action ${JSON.stringify(candidate)} was refused: ${r.error.code}`);
      }
    }

    let action: EstatesAction;
    try {
      action = chooseAction(
        playerView(state, actor),
        legal,
        actor,
        memory.get(actor),
        profiles.get(actor),
      );
    } catch (e) {
      return fail(`bot error: ${e instanceof Error ? e.message : String(e)}`);
    }
    const r = applyAction(state, { actor, action });
    if (!r.ok)
      return fail(`bot chose ${JSON.stringify(action)}: ${r.error.code} ${r.error.message}`);
    log.push({ actor, action });
    const mine = memory.get(actor);
    if (mine) memory.set(actor, observeBotMemory(mine, state, { actor, action }));
    const violations = checkInvariants(state, r.value.state, r.value.events);
    const before = state;
    state = r.value.state;
    if (violations.length > 0) return fail(`invariant violated: ${violations.join("; ")}`);
    for (const e of r.value.events) {
      if (e.type === "moved") stats.landings[e.to] = (stats.landings[e.to] ?? 0) + 1;
    }
    if (stats.firstBankruptcyRound === null && r.value.events.some((e) => e.type === "bankrupt")) {
      stats.firstBankruptcyRound = state.round;
    }
    if (
      stats.netWorthsAtRound20 === null &&
      before.round <= 20 &&
      state.round > 20 &&
      !state.result
    ) {
      stats.netWorthsAtRound20 = state.players.map((p) => netWorth(state, p.id));
    }
  }
  return done(null);
}

/** Replays a game from its setup and log, checking invariants; returns the first problem. */
export function replay(
  setup: GameSetup<GameConfig>,
  log: readonly ActionEnvelope<EstatesAction>[],
): { final: EstatesState; failure: Failure | null } {
  const created = setupGame(setup);
  if (!created.ok) throw new Error(created.error.message);
  let state = created.value;
  for (const [i, entry] of log.entries()) {
    const r = applyAction(state, entry);
    if (!r.ok)
      return {
        final: state,
        failure: { atAction: i, message: `${r.error.code}: ${r.error.message}` },
      };
    const violations = checkInvariants(state, r.value.state, r.value.events);
    state = r.value.state;
    if (violations.length > 0)
      return { final: state, failure: { atAction: i, message: violations.join("; ") } };
  }
  return { final: state, failure: null };
}
