/**
 * Runs one game on the server: the engine state, the action log, every deadline the engine asks
 * for, the bots (bot seats and seats a bot has taken over), idempotent client actions and pausing.
 * It knows nothing about Colyseus or sockets, so it is tested on its own with a fake scheduler.
 */
import {
  estates,
  type ActionEnvelope,
  type ActionLog,
  type GameSetup,
  type PlayerId,
  type TimeoutKind,
} from "@game/engine";
import { diff, type PatchOp } from "../protocol/patch";
import { gameStats, type GameStats } from "../protocol/stats";
import { foldTrades, type TradeRecord } from "../protocol/trades";

type State = estates.EstatesState;
type Action = estates.EstatesAction;
type View = estates.EstatesView;
export type Setup = GameSetup<estates.GameConfig>;

export interface Scheduler {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realScheduler: Scheduler = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/** One deadline. Running: `endsAt` is set. Paused: `remainingMs` is set. */
export interface ClockRecord {
  clock: string;
  /** Who the clock is waiting on; "system" for the game's time limit. */
  actor: PlayerId | "system";
  kind: TimeoutKind | "timeLimit";
  /** The trade reply this clock belongs to, if any. */
  reply: string | null;
  endsAt: number | null;
  remainingMs: number | null;
}

export interface HostRecord {
  setup: Setup;
  log: ActionLog<Action>;
  clocks: ClockRecord[];
  /** Seats the server's bot plays (bot seats and taken-over seats). */
  bots: PlayerId[];
}

export interface HostUpdate {
  seq: number;
  events: estates.EstatesEvent[];
  patch: PatchOp[];
  /** With the update that ends the game. */
  stats?: GameStats;
}

export interface HostOptions {
  scheduler?: Scheduler;
  /** Pause before a bot acts, so people can follow. */
  botDelayMs: number;
  onUpdate?(update: HostUpdate): void;
  /** Clocks changed (started, dropped, paused or resumed). */
  onClocks?(clocks: ClockRecord[]): void;
  onFinished?(result: NonNullable<State["result"]>): void;
  onError?(message: string): void;
}

export type SubmitResult = { ok: true } | { ok: false; error: { code: string; message: string } };

const TIME_LIMIT_CLOCK = "timeLimit";
/** Client action ids remembered per seat, for idempotent retries. */
export const DEDUPE_WINDOW = 64;

/** How much history a snapshot carries for the joining client's log. */
const RECENT_TURNS = 10;
const RECENT_MAX_EVENTS = 400;

export class GameHost {
  readonly setup: Setup;
  private state: State;
  private currentView: View;
  private readonly log: ActionLog<Action> = [];
  /** The events of the last few turns, for the log of a client that joins mid-game (I-020). */
  private recent: estates.EstatesEvent[] = [];
  /** Every trade so far, for the trade feed of a client that joins mid-game. */
  private trades: TradeRecord[] = [];
  private finalStats: GameStats | null = null;
  private readonly clocks = new Map<string, ClockRecord>();
  private readonly bots: Set<PlayerId>;
  /** Each seat's bot memory: a fold over the action log (I-014), rebuilt when a game is restored. */
  private readonly memories: Map<PlayerId, estates.BotMemory>;
  private readonly seen = new Map<PlayerId, Map<string, SubmitResult>>();
  private readonly scheduler: Scheduler;
  private timer: unknown = null;
  private paused: boolean;
  /** When the game last changed (an action, a resume, a takeover): bots wait `botDelayMs` from it. */
  private changedAt: number;
  /** A bot whose choice failed at this seq is not asked again until the state changes. */
  private stuckAt = -1;
  private disposed = false;

  private constructor(
    setup: Setup,
    private readonly opts: HostOptions,
    bots: PlayerId[],
    paused: boolean,
  ) {
    this.setup = setup;
    this.scheduler = opts.scheduler ?? realScheduler;
    const created = estates.setup(setup);
    if (!created.ok) throw new Error(created.error.message);
    this.state = created.value;
    this.currentView = estates.playerView(this.state, null);
    // The first turn starts with the game, not with an event: begin the history with it.
    this.recent = [
      { type: "turnStarted", player: this.state.turn.player, round: this.state.round },
    ];
    this.bots = new Set(bots);
    this.memories = estates.initialBotMemories(setup);
    this.paused = paused;
    this.changedAt = this.scheduler.now();
  }

  /** A new game, running from now. */
  static start(setup: Setup, opts: HostOptions): GameHost {
    const host = new GameHost(
      setup,
      opts,
      setup.seats.filter((s) => s.isBot).map((s) => s.id),
      false,
    );
    host.refreshClocks();
    host.schedule();
    return host;
  }

  /**
   * Rebuilds a saved game by replaying its log. It starts paused; running clocks get the time
   * they had left when the record was saved.
   */
  static restore(record: HostRecord, savedAt: number, opts: HostOptions): GameHost {
    const host = new GameHost(record.setup, opts, record.bots, true);
    for (const entry of record.log) {
      const r = estates.applyAction(host.state, entry);
      if (!r.ok) throw new Error(`Replay failed at ${host.log.length}: ${r.error.message}`);
      host.remember(host.state, entry);
      const round = host.state.round;
      host.state = r.value.state;
      host.log.push(entry);
      host.keepRecent(r.value.events, round);
    }
    host.currentView = estates.playerView(host.state, null);
    for (const c of record.clocks) {
      const remainingMs = c.remainingMs ?? Math.max(0, (c.endsAt ?? savedAt) - savedAt);
      host.clocks.set(c.clock, { ...c, endsAt: null, remainingMs });
    }
    host.refreshClocks();
    return host;
  }

  get seq(): number {
    return this.state.seq;
  }

  /** Once the game is over: its end-of-game stats (replayed from the log once, then kept). */
  get stats(): GameStats | null {
    if (!this.state.result) return null;
    this.finalStats ??= gameStats(this.setup, this.log);
    return this.finalStats;
  }

  /**
   * The events of the last turns (at most RECENT_TURNS, starting at a turn's start), so a client
   * that joins mid-game can fill its "What happened" log.
   */
  get recentEvents(): estates.EstatesEvent[] {
    return this.recent;
  }
  get tradeHistory(): TradeRecord[] {
    return this.trades;
  }
  get view(): View {
    return this.currentView;
  }
  get result(): State["result"] {
    return this.state.result;
  }
  get isPaused(): boolean {
    return this.paused;
  }
  get clockList(): ClockRecord[] {
    return [...this.clocks.values()].map((c) => ({ ...c }));
  }
  get engineState(): State {
    return this.state;
  }

  record(): HostRecord {
    return {
      setup: this.setup,
      log: [...this.log],
      clocks: this.clockList,
      bots: [...this.bots],
    };
  }

  /** A seated player's action. Retries with the same id get the first answer and apply once. */
  submit(actor: PlayerId, id: string, action: unknown): SubmitResult {
    if (!this.setup.seats.some((s) => s.id === actor)) {
      return { ok: false, error: { code: "NOT_SEATED", message: "You have no seat in this game" } };
    }
    let seen = this.seen.get(actor);
    if (!seen) this.seen.set(actor, (seen = new Map()));
    const previous = seen.get(id);
    if (previous) return previous;
    const result = this.apply({ actor, action: action as Action });
    seen.set(id, result);
    if (seen.size > DEDUPE_WINDOW) seen.delete(seen.keys().next().value as string);
    return result;
  }

  /**
   * Ends the game now with the standings as they are (the host's "End game for everyone"). It is
   * the engine's own early end, the time limit's system action, so the log still replays.
   */
  endNow(): SubmitResult {
    return this.apply({ actor: "system", action: { type: "endByTimeLimit" } });
  }

  /** Hands a seat to the server's bot, or back to its player. */
  setBot(seat: PlayerId, bot: boolean): void {
    if (this.bots.has(seat) === bot) return;
    if (bot) this.bots.add(seat);
    else this.bots.delete(seat);
    this.changedAt = this.scheduler.now();
    this.schedule();
  }

  isBot(seat: PlayerId): boolean {
    return this.bots.has(seat);
  }

  /** Stops bots and clocks; each clock keeps the time it has left. */
  pause(): void {
    if (this.paused) return;
    const now = this.scheduler.now();
    this.paused = true;
    for (const c of this.clocks.values()) {
      if (c.endsAt !== null) {
        c.remainingMs = Math.max(0, c.endsAt - now);
        c.endsAt = null;
      }
    }
    this.clearTimer();
    this.opts.onClocks?.(this.clockList);
  }

  resume(): void {
    if (!this.paused) return;
    const now = this.scheduler.now();
    this.paused = false;
    for (const c of this.clocks.values()) {
      if (c.remainingMs !== null) {
        c.endsAt = now + c.remainingMs;
        c.remainingMs = null;
      }
    }
    this.changedAt = now;
    this.opts.onClocks?.(this.clockList);
    this.schedule();
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  // --- internals ------------------------------------------------------------------------------

  private apply(envelope: ActionEnvelope<Action>): SubmitResult {
    if (this.state.result) {
      return { ok: false, error: { code: "GAME_OVER", message: "The game is over" } };
    }
    const r = estates.applyAction(this.state, envelope);
    if (!r.ok) return { ok: false, error: { code: r.error.code, message: r.error.message } };
    this.remember(this.state, envelope);
    const round = this.state.round;
    this.state = r.value.state;
    this.log.push(envelope);
    this.keepRecent(r.value.events, round);
    const view = estates.playerView(this.state, null);
    const patch = diff(this.currentView, view, ["config"]);
    this.currentView = view;
    this.changedAt = this.scheduler.now();
    this.refreshClocks();
    const stats = this.stats;
    this.opts.onUpdate?.({
      seq: this.state.seq,
      events: r.value.events,
      patch,
      ...(stats ? { stats } : {}),
    });
    if (this.state.result) {
      this.clearTimer();
      this.opts.onFinished?.(this.state.result);
    } else {
      this.schedule();
    }
    return { ok: true };
  }

  private keepRecent(events: readonly estates.EstatesEvent[], round: number): void {
    this.trades = foldTrades(this.trades, events, round);
    const all = [...this.recent, ...events];
    const starts = all.flatMap((e, i) => (e.type === "turnStarted" ? [i] : []));
    let from = starts.length > RECENT_TURNS ? (starts.at(-RECENT_TURNS) as number) : 0;
    // A very long turn (many trades) still stays bounded: then start at the latest turn's start.
    if (all.length - from > RECENT_MAX_EVENTS) {
      from =
        starts.find((i) => all.length - i <= RECENT_MAX_EVENTS) ?? all.length - RECENT_MAX_EVENTS;
    }
    this.recent = from > 0 ? all.slice(from) : all;
  }

  /** Folds an applied action into its actor's bot memory (the bot only reads it). */
  private remember(before: State, envelope: ActionEnvelope<Action>): void {
    const memory = this.memories.get(envelope.actor);
    if (memory)
      this.memories.set(envelope.actor, estates.observeBotMemory(memory, before, envelope));
  }

  /** Starts the deadlines `pending()` asks for (one per clock key, never extended); drops the rest. */
  private refreshClocks(): void {
    const now = this.scheduler.now();
    const wanted: Omit<ClockRecord, "endsAt" | "remainingMs">[] = [];
    const durations = new Map<string, number>();
    if (!this.state.result) {
      const p = estates.pending(this.state);
      if (p?.timeout && p.actors[0]) {
        wanted.push({
          clock: p.timeout.clock,
          actor: p.actors[0],
          kind: p.timeout.kind,
          reply: null,
        });
        durations.set(p.timeout.clock, p.timeout.seconds * 1000);
      }
      for (const r of p?.replies ?? []) {
        if (!r.timeout) continue;
        wanted.push({ clock: r.timeout.clock, actor: r.actor, kind: r.timeout.kind, reply: r.id });
        durations.set(r.timeout.clock, r.timeout.seconds * 1000);
      }
      const limit = this.state.config.rules.timeLimitMinutes;
      if (limit !== null) {
        wanted.push({ clock: TIME_LIMIT_CLOCK, actor: "system", kind: "timeLimit", reply: null });
        durations.set(TIME_LIMIT_CLOCK, limit * 60_000);
      }
    }
    let changed = false;
    const keys = new Set(wanted.map((w) => w.clock));
    for (const key of [...this.clocks.keys()]) {
      if (!keys.has(key)) {
        this.clocks.delete(key);
        changed = true;
      }
    }
    for (const w of wanted) {
      const existing = this.clocks.get(w.clock);
      if (existing) {
        // Same deadline; only who it waits on may be refreshed.
        existing.actor = w.actor;
        continue;
      }
      const ms = durations.get(w.clock) ?? 0;
      this.clocks.set(
        w.clock,
        this.paused
          ? { ...w, endsAt: null, remainingMs: ms }
          : { ...w, endsAt: now + ms, remainingMs: null },
      );
      changed = true;
    }
    if (changed) this.opts.onClocks?.(this.clockList);
  }

  /** The bot-played seat to act next: trade replies first (as in the simulator), then the main actor. */
  private botToAct(): PlayerId | null {
    if (this.state.result || this.stuckAt === this.state.seq) return null;
    const p = estates.pending(this.state);
    if (!p) return null;
    const [main, ...others] = p.actors;
    for (const id of [...others, ...(main ? [main] : [])]) {
      if (!this.bots.has(id)) continue;
      if (estates.getLegalActions(this.state, id).length > 0) return id;
    }
    return null;
  }

  private nextExpiry(): ClockRecord | null {
    let next: ClockRecord | null = null;
    for (const c of this.clocks.values()) {
      if (c.endsAt !== null && (next === null || c.endsAt < (next.endsAt as number))) next = c;
    }
    return next;
  }

  private clearTimer(): void {
    if (this.timer !== null) this.scheduler.clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    this.clearTimer();
    if (this.paused || this.disposed || this.state.result) return;
    const now = this.scheduler.now();
    const times: number[] = [];
    const expiry = this.nextExpiry();
    if (expiry?.endsAt != null) times.push(expiry.endsAt);
    if (this.botToAct() !== null) times.push(this.changedAt + this.opts.botDelayMs);
    if (times.length === 0) return;
    const at = Math.min(...times);
    this.timer = this.scheduler.setTimeout(
      () => {
        this.timer = null;
        this.tick();
      },
      Math.max(0, at - now),
    );
  }

  private tick(): void {
    if (this.paused || this.disposed || this.state.result) return;
    const now = this.scheduler.now();
    const expiry = this.nextExpiry();
    if (expiry?.endsAt != null && expiry.endsAt <= now) {
      const action: Action =
        expiry.kind === "timeLimit"
          ? { type: "endByTimeLimit" }
          : expiry.reply !== null
            ? { type: "timeout", reply: expiry.reply }
            : { type: "timeout" };
      const r = this.apply({ actor: "system", action });
      if (!r.ok) {
        this.opts.onError?.(`Clock ${expiry.clock}: ${r.error.message}`);
        this.clocks.delete(expiry.clock);
        this.schedule();
      }
      return;
    }
    const bot = this.botToAct();
    if (bot !== null && now >= this.changedAt + this.opts.botDelayMs) {
      this.botAct(bot);
      return;
    }
    this.schedule();
  }

  private botAct(seat: PlayerId): void {
    try {
      const legal = estates.getLegalActions(this.state, seat);
      const action = estates.chooseAction(
        estates.playerView(this.state, seat),
        legal,
        seat,
        this.memories.get(seat),
      );
      const r = this.apply({ actor: seat, action });
      if (!r.ok) throw new Error(`${action.type}: ${r.error.message}`);
    } catch (e) {
      // Leave the seat to its clock rather than retrying the same failing choice in a loop.
      this.stuckAt = this.state.seq;
      this.opts.onError?.(`Bot ${seat}: ${e instanceof Error ? e.message : String(e)}`);
      this.schedule();
    }
  }
}
