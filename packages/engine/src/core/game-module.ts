import type { Result } from "./result";

/** Opaque seat id assigned by the host ("p1".."p8"). */
export type PlayerId = string;
/** "system" is the host: timeouts and time limits. Clients can never act as "system". */
export type Actor = PlayerId | "system";

/** How strong a bot plays. Seats without one play "normal". */
export type BotLevel = "easy" | "normal" | "hard";
export const BOT_LEVELS: readonly BotLevel[] = ["easy", "normal", "hard"];

export interface Seat {
  id: PlayerId;
  name: string;
  isBot: boolean;
  /** Bot seats only; optional so older saved games and online seats stay valid. */
  botLevel?: BotLevel;
}

/** Everything needed to start a game. A replay is (GameSetup, ActionLog). */
export interface GameSetup<Config> {
  config: Config;
  seed: string;
  seats: Seat[];
}

export interface ActionEnvelope<Action> {
  actor: Actor;
  action: Action;
}
export type ActionLog<Action> = ActionEnvelope<Action>[];

export type TimeoutKind = "turn" | "bid" | "tradeResponse" | "debt" | "choice";

export interface Timer {
  kind: TimeoutKind;
  seconds: number;
  /**
   * Identifies one deadline. Hosts keep a single deadline per clock key: start it the first time the
   * key appears and never extend or reset it while the key stays the same (e.g. a whole turn has
   * one turn clock, whatever else happens during it).
   */
  clock: string;
}

/** An optional reply someone may give while the game waits on the main actor (e.g. a trade). */
export interface PendingReply {
  /** Sent back as `{ type: "timeout", reply: id }` when this reply's timer runs out. */
  id: string;
  actor: PlayerId;
  timeout: Timer | null;
}

export interface Pending {
  /** Who may act: the player the game waits on first, then anyone with an optional reply. */
  actors: PlayerId[];
  /** The main actor's timer; null when no timer is configured. Hosts run the clock. */
  timeout: Timer | null;
  /** Optional replies, each with its own timer. They never block or delay the main actor. */
  replies: PendingReply[];
}

export interface GameResult {
  reason: "lastPlayerStanding" | "turnLimit" | "timeLimit";
  /** Winner(s) first. */
  ranking: PlayerId[];
  /** More than one on a tie at a turn or time limit. */
  winners: PlayerId[];
}

export interface GameError<Code extends string = string> {
  code: Code;
  message: string;
}

/** The contract between the platform layer and a game. */
export interface GameModule<Config, State, Action, Event, View, Legal, ErrorCode extends string> {
  id: string;
  setup(setup: GameSetup<Config>): Result<State, GameError<"INVALID_SETUP">>;
  applyAction(
    state: State,
    envelope: ActionEnvelope<Action>,
  ): Result<{ state: State; events: Event[] }, GameError<ErrorCode>>;
  getLegalActions(state: State, playerId: PlayerId): Legal[];
  playerView(state: State, viewer: PlayerId | null): View;
  isOver(state: State): GameResult | null;
  pending(state: State): Pending | null;
}
