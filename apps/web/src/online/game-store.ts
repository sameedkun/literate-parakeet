/**
 * The game screen's store for an online game. The server owns the game: it sends a snapshot of the
 * view on join and a JSON Patch plus the events after every action (proposal 0004 §2). This store
 * keeps the view, plays the events on the board with the same animation queue as local games, and
 * works out this player's legal actions from the view. Moves go to the server; nothing is applied
 * here until the server's update arrives.
 */
import { estates, type GameSetup } from "@game/engine";
import {
  applyPatch,
  foldTrades,
  type GameSnapshot,
  type GameStats,
  type GameUpdate,
} from "@game/server/protocol";
import { SPEED_FACTOR, stepsFor, type Speed } from "../game/animation";
import { GameStore } from "../game/store";

type State = estates.EstatesState;
type Action = estates.EstatesAction;

export type SendAction = (id: string, action: Action) => void;

/** The view sent by the server, used where the engine expects a state (no RNG or deck order). */
function asState(view: estates.EstatesView): State {
  return view as unknown as State;
}

/** A setup describing the online game for the screen: only `you` plays on this device. */
function setupFor(view: estates.EstatesView, you: string | null): GameSetup<estates.GameConfig> {
  return {
    config: view.config,
    seed: "",
    seats: view.players.map((p) => ({ id: p.id, name: p.name, isBot: p.id !== you })),
  };
}

/**
 * How far (in queued animation time at Normal speed, scaled with the speed setting) this screen may
 * fall behind the server before it cuts the oldest animation short. Bots act every 800 ms on the
 * server while a roll, a walk and a card take a few seconds to show, so without some slack every
 * update would cut the previous one off (I-022); without a limit, a screen would drift ever
 * further behind.
 */
export const LAG_BUDGET_MS = 4000;

let actionCounter = 0;

/** A client action id: unique per page, so a retried send is recognised by the server. */
export function newActionId(): string {
  actionCounter += 1;
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${actionCounter}-${rand}`;
}

export class OnlineGameStore extends GameStore {
  private seq: number;
  private readonly you: string | null;
  /** The action sent and not answered yet: the panel stays hidden meanwhile. */
  private sent: string | null = null;
  /** While the connection is down no moves can be made: the panel hides. */
  private connected = true;
  /** End-of-game stats, sent by the server when the game ends (I-021). */
  private stats: GameStats | null = null;
  /** Which of the room's games this is (a rematch is a new store). */
  readonly gameNo: number;
  /**
   * Net worth at the end of each round, noted as this screen sees the game: the server sends no
   * history, so a player who joined late has a shorter chart.
   */
  private readonly worth: { round: number; worth: Record<string, number> }[] = [];

  constructor(
    snapshot: GameSnapshot,
    private readonly send: SendAction,
    opts: { reducedMotion?: boolean; speed?: Speed } = {},
  ) {
    super(
      {
        setup: setupFor(snapshot.view, snapshot.you),
        state: asState(snapshot.view),
        ...(snapshot.tokens ? { tokens: snapshot.tokens } : {}),
      },
      { ...opts, handoverMode: "never" },
    );
    this.seq = snapshot.seq;
    this.gameNo = snapshot.gameNo ?? 0;
    this.you = snapshot.you;
    this.stats = snapshot.stats ?? null;
    this.snap = { ...this.snap, trades: snapshot.trades ?? [] };
    this.seedLog(asState(snapshot.view), snapshot.recent ?? []);
    this.noteWorth(asState(snapshot.view));
  }

  private noteWorth(state: State): void {
    this.worth.push({
      round: state.round,
      worth: Object.fromEntries(state.players.map((p) => [p.id, estates.netWorth(state, p.id)])),
    });
  }

  /** Net worth per player over the rounds seen so far, oldest first (the last row is now). */
  get worthHistory(): readonly { round: number; worth: Record<string, number> }[] {
    return this.worth;
  }

  /** The end-of-game stats, once the server sent them. */
  get finalStats(): GameStats | null {
    return this.stats;
  }

  get player(): string | null {
    return this.you;
  }

  get sequence(): number {
    return this.seq;
  }

  /** Only the player at this device is "human" here; the server plays everyone else's bots. */
  override isHuman(id: string | null | undefined): boolean {
    return !!id && id === this.you;
  }

  protected override runsBots(): boolean {
    return false;
  }

  protected override refreshHuman(): void {
    super.refreshHuman();
    // (`connected` is still unset while the base constructor runs: that counts as connected.)
    if (this.connected === false) {
      this.snap = { ...this.snap, human: null, handover: null, undo: null };
    }
  }

  /** The connection dropped (false) or came back (true). */
  setConnected(connected: boolean): void {
    if (connected === this.connected) return;
    this.connected = connected;
    if (connected && (this.snap.animating || this.queue.length > 0)) return;
    this.refreshHuman();
    this.emit();
  }

  /** Sends a move to the server. Returns null: refusals arrive later (`onResult`). */
  override act(action: Action, actor = this.snap.human?.actor): string | null {
    if (!actor || actor !== this.you) return "NOT_YOUR_TURN";
    const id = newActionId();
    this.sent = id;
    this.send(id, action);
    this.snap = { ...this.snap, human: null, undo: null };
    this.emit();
    return null;
  }

  /**
   * Whether a move would be accepted, checked against the view. Moves that need the dice or a
   * deck can't be checked here (the view has no RNG); those are left to the server.
   */
  override check(action: Action, actor = this.snap.human?.actor): string | null {
    try {
      return super.check(action, actor);
    } catch {
      return null;
    }
  }

  override undo(): boolean {
    return false; // never online (proposal 0002 §9)
  }

  /**
   * The server answered a move. A refused one gives the player their buttons back; the caller
   * shows the reason.
   */
  onResult(id: string, ok: boolean): void {
    if (id !== this.sent) return;
    this.sent = null;
    if (!ok && !this.snap.animating && this.queue.length === 0) {
      this.refreshHuman();
      this.emit();
    }
  }

  /** Applies an update. Returns false if one was missed: the caller asks for a snapshot. */
  receiveUpdate(update: GameUpdate): boolean {
    if (update.seq !== this.seq + 1) return false;
    const prev = this.snap.committed;
    const { config, ...rest } = prev;
    const next = { ...applyPatch(rest, update.patch), config } as State;
    this.seq = update.seq;
    if (update.stats) this.stats = update.stats;
    // The round ended in the previous state; the final state is noted by `worthHistory` readers.
    if (next.round !== prev.round) this.noteWorth(prev);
    // Queue behind what is still animating; only a screen that fell too far behind cuts the oldest
    // steps short to keep up with the server.
    this.queue.push(...stepsFor(update.events, this.stepOptions(prev)));
    this.catchUp(LAG_BUDGET_MS * SPEED_FACTOR[this.snap.speed]);
    this.snap = {
      ...this.snap,
      committed: next,
      human: null,
      undo: null,
      actions: this.snap.actions + 1,
      trades: foldTrades(this.snap.trades, update.events, prev.round),
    };
    this.sent = null;
    this.emit();
    if (this.timer === null) this.schedule(0);
    return true;
  }

  /**
   * A fresh snapshot (rejoin, resync): the board jumps to it; the log is kept, or filled from the
   * snapshot's recent events if this screen has none yet.
   */
  receiveSnapshot(snapshot: GameSnapshot): void {
    const state = asState(snapshot.view);
    this.clearTimer();
    this.queue.length = 0;
    this.seq = snapshot.seq;
    this.stats = snapshot.stats ?? this.stats;
    this.sent = null;
    this.snap = {
      ...this.snap,
      committed: state,
      display: state,
      dice: null,
      card: null,
      decision: null,
      trail: [],
      money: [],
      moments: [],
      momentCut: this.nextId++,
      highlightTile: null,
      highlightPlayer: null,
      animating: false,
      awaitingContinue: false,
      human: null,
      undo: null,
      trades: snapshot.trades ?? this.snap.trades,
    };
    this.seedLog(state, snapshot.recent ?? []);
    this.refreshHuman();
    this.emit();
  }
}
