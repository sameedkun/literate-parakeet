import { estates, type ActionEnvelope, type GameSetup } from "@game/engine";
import { decisionStep, stepsFor, type Speed, type Step } from "./animation";
import { describeAction, describeEvent, type LogLine } from "./describe";
import { applyEvent, cloneForDisplay } from "./display";

type State = estates.EstatesState;
type Action = estates.EstatesAction;

export interface GameParams {
  seed: string;
  players: number;
  mapId: string;
  presetId: string;
}

export interface MoneyFx {
  id: number;
  from: string;
  to: string;
  amount: number;
}

export interface Snapshot {
  params: GameParams;
  setup: GameSetup<estates.GameConfig>;
  /** The engine's latest state. */
  committed: State;
  /** What the board shows: the committed state, or a step part-way through animating it. */
  display: State;
  /** The log, one block per turn: newest turn first, each turn's lines in order. */
  turns: TurnBlock[];
  dice: { id: number; dice: [number, number]; speed?: estates.SpeedFace } | null;
  card: { id: number; deck: string; text: string; player: string } | null;
  decision: { id: number; actor: string; label: string } | null;
  /** Tiles a token passed this move, oldest first (drawn as a fading trail). */
  trail: { id: number; tile: number; player: string }[];
  money: MoneyFx[];
  highlightTile: number | null;
  highlightPlayer: string | null;
  paused: boolean;
  speed: Speed;
  /** True while the queue is playing an action's animation. */
  animating: boolean;
  error: string | null;
}

export interface TurnBlock {
  id: number;
  round: number;
  player: string;
  /** In the order they happened. */
  lines: LogLine[];
}

/** How many turns the log keeps. */
const MAX_TURNS = 80;

/**
 * What the stage says under the dice: the latest thing that happened in the current turn, or,
 * at the start of a turn, who is to roll. Never a line from an earlier turn.
 */
export function stageCaption(snap: Pick<Snapshot, "turns" | "display">): string {
  const turn = snap.turns[0];
  const last = turn?.lines.at(-1);
  if (last) return last.text;
  const who = snap.display.players.find((p) => p.id === snap.display.turn.player);
  if (!who) return "";
  return who.jail ? `${who.name} is in jail` : `${who.name} to roll`;
}

/** Names for bot seats: a mix that suits both built-in maps. */
export const BOT_NAMES = ["Ali", "Sara", "Bilal", "Hina", "Omar", "Zara", "Kamran", "Ayesha"];

/** Pause between bot decisions at normal speed, so people can follow along. */
const THINK_MS = 380;
const SPEED_THINK: Record<Speed, number> = { relaxed: 1.6, normal: 1, fast: 0.4, instant: 0 };

export function setupFor(p: GameParams): GameSetup<estates.GameConfig> {
  return {
    config: estates.configFromPreset(p.presetId, { mapId: p.mapId }),
    seed: p.seed,
    seats: Array.from({ length: p.players }, (_, i) => ({
      id: `p${i + 1}`,
      name: BOT_NAMES[i] ?? `Bot ${i + 1}`,
      isBot: true,
    })),
  };
}

/**
 * Holds one local game: the engine state, the bots, and the animation queue that plays each
 * action's events on the board. React reads it with useSyncExternalStore.
 */
export class GameStore {
  private snap: Snapshot;
  private listeners = new Set<() => void>();
  private queue: Step[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private memories = new Map<string, estates.BotMemory>();
  private readonly log: ActionEnvelope<Action>[] = [];
  private nextId = 1;
  private reducedMotion: boolean;

  constructor(params: GameParams, opts: { reducedMotion?: boolean; speed?: Speed } = {}) {
    this.reducedMotion = opts.reducedMotion ?? false;
    this.snap = this.fresh(params, opts.speed ?? "normal");
  }

  // --- React binding --------------------------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => this.snap;

  private emit(patch: Partial<Snapshot> = {}): void {
    this.snap = { ...this.snap, ...patch, display: this.snap.display };
    for (const l of this.listeners) l();
  }

  // --- Controls -------------------------------------------------------------------------------

  start(): void {
    this.schedule(0);
  }

  pause(): void {
    this.clearTimer();
    this.emit({ paused: true });
  }

  resume(): void {
    this.emit({ paused: false });
    this.schedule(0);
  }

  setSpeed(speed: Speed): void {
    this.emit({ speed });
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  /** Plays the rest of the current animation instantly. */
  skip(): void {
    while (this.queue.length > 0) this.runStep(this.queue.shift() as Step);
    this.settle();
    this.emit();
    if (!this.snap.paused) this.schedule(0);
  }

  newGame(params: GameParams): void {
    this.clearTimer();
    this.queue = [];
    this.log.length = 0;
    this.snap = this.fresh(params, this.snap.speed, this.snap.paused);
    this.emit();
    if (!this.snap.paused) this.schedule(0);
  }

  dispose(): void {
    this.clearTimer();
    this.listeners.clear();
  }

  /** Test helper: plays up to `maxActions` bot actions synchronously with no delays. */
  runSync(maxActions: number): void {
    for (let i = 0; i < maxActions && !this.snap.committed.result; i++) {
      this.botAct();
      while (this.queue.length > 0) this.runStep(this.queue.shift() as Step);
      this.settle();
    }
    // Nothing is animating after a jump: no money pop-ups or trails left over.
    this.snap = { ...this.snap, money: [], trail: [] };
    this.emit();
  }

  get actionLog(): readonly ActionEnvelope<Action>[] {
    return this.log;
  }

  // --- Internals ------------------------------------------------------------------------------

  private fresh(params: GameParams, speed: Speed, paused = false): Snapshot {
    const setup = setupFor(params);
    const created = estates.setup(setup);
    if (!created.ok) throw new Error(created.error.message);
    const state = created.value;
    this.memories = new Map(state.players.map((p) => [p.id, estates.newBotMemory()]));
    return {
      params,
      setup,
      committed: state,
      display: cloneForDisplay(state),
      turns: [{ id: this.nextId++, round: state.round, player: state.turn.player, lines: [] }],
      dice: null,
      card: null,
      decision: null,
      trail: [],
      money: [],
      highlightTile: null,
      highlightPlayer: null,
      paused,
      speed,
      animating: false,
      error: null,
    };
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => this.pump(), ms);
  }

  /** Plays queued steps (honouring their durations), then lets the next bot act. */
  private pump(): void {
    this.timer = null;
    if (this.snap.paused) return;
    let budget = 400; // instant speed: work in chunks so the page stays responsive
    while (budget-- > 0) {
      const step = this.queue.shift();
      if (step) {
        this.runStep(step);
        if (step.ms > 0) {
          this.emit({ animating: true });
          this.schedule(step.ms);
          return;
        }
        continue;
      }
      if (this.snap.animating || this.snap.display !== this.snap.committed) this.settle();
      if (this.snap.committed.result || this.snap.error) {
        this.emit({ animating: false });
        return;
      }
      const think = Math.round(THINK_MS * SPEED_THINK[this.snap.speed]);
      if (think > 0) {
        this.emit({ animating: false });
        this.timer = setTimeout(() => {
          this.timer = null;
          if (this.snap.paused) return;
          this.botAct();
          this.pump();
        }, think);
        return;
      }
      this.botAct();
    }
    this.emit();
    this.schedule(0);
  }

  /** The bot the game is waiting on chooses an action; its animation is queued. */
  private botAct(): void {
    const s = this.snap.committed;
    const who = estates.pending(s);
    if (!who) return;
    // Trade responders answer first, as in the simulator.
    const actor = (who.actors[1] ?? who.actors[0]) as string;
    const legal = estates.getLegalActions(s, actor);
    let action: Action;
    try {
      action = estates.chooseAction(
        estates.playerView(s, actor),
        legal,
        actor,
        this.memories.get(actor),
      );
    } catch (e) {
      this.snap = { ...this.snap, error: e instanceof Error ? e.message : String(e) };
      return;
    }
    const r = estates.applyAction(s, { actor, action });
    if (!r.ok) {
      this.snap = { ...this.snap, error: `${actor} ${action.type}: ${r.error.message}` };
      return;
    }
    this.log.push({ actor, action });
    const opts = {
      boardSize: s.config.map.tiles.length,
      speed: this.snap.speed,
      reducedMotion: this.reducedMotion,
    };
    this.queue.push(
      decisionStep(actor, describeAction(s, actor, action), this.snap.speed),
      ...stepsFor(r.value.events, opts),
    );
    this.snap = { ...this.snap, committed: r.value.state };
  }

  private runStep(step: Step): void {
    const d =
      this.snap.display === this.snap.committed
        ? cloneForDisplay(this.snap.display)
        : this.snap.display;
    const patch: Partial<Snapshot> = {};
    switch (step.kind) {
      case "decision":
        patch.decision = { id: this.nextId++, actor: step.actor, label: step.label };
        patch.card = null;
        patch.highlightTile = null;
        patch.highlightPlayer = null;
        break;
      case "hop": {
        const p = d.players.find((x) => x.id === step.player);
        if (p) p.position = step.tile;
        patch.trail = [
          ...this.snap.trail,
          { id: this.nextId++, tile: step.tile, player: step.player },
        ].slice(-8);
        break;
      }
      case "event": {
        const e = step.event;
        const line = describeEvent(d, e);
        if (e.type === "turnStarted") {
          // A new turn starts with a clean stage: no dice, no previous action, no card.
          patch.turns = [
            { id: this.nextId++, round: e.round, player: e.player, lines: [] },
            ...this.snap.turns,
          ].slice(0, MAX_TURNS);
          patch.trail = [];
          patch.dice = null;
          patch.decision = null;
          patch.card = null;
          patch.highlightTile = null;
          patch.highlightPlayer = null;
        } else if (line) {
          const [current, ...older] = this.snap.turns;
          if (current) {
            patch.turns = [
              { ...current, lines: [...current.lines, { ...line, id: this.nextId++ }] },
              ...older,
            ];
          }
        }
        if (e.type === "moved" && e.via !== "forward") patch.trail = [];
        applyEvent(d, e);
        const fx = step.fx;
        if (fx?.kind === "dice") {
          patch.dice =
            fx.speed === undefined
              ? { id: this.nextId++, dice: fx.dice }
              : { id: this.nextId++, dice: fx.dice, speed: fx.speed };
        }
        if (fx?.kind === "card") patch.card = { id: this.nextId++, ...fx };
        if (fx?.kind === "money" && fx.amount > 0) {
          patch.money = [...this.snap.money, { id: this.nextId++, ...fx }].slice(-6);
        }
        if (fx?.kind === "tile") patch.highlightTile = fx.tile;
        if (fx?.kind === "player") patch.highlightPlayer = fx.player;
        break;
      }
    }
    this.snap = { ...this.snap, ...patch, display: d };
  }

  /** After an action's animation, the board shows exactly the engine's state. */
  private settle(): void {
    this.snap = { ...this.snap, display: this.snap.committed, animating: false };
  }
}
