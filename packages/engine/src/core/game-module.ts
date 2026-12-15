import type { Result } from "./result";

/** Opaque seat id assigned by the host ("p1".."p8"). */
export type PlayerId = string;
/** "system" is the host: timeouts and time limits. Clients can never act as "system". */
export type Actor = PlayerId | "system";

export interface Seat {
  id: PlayerId;
  name: string;
  isBot: boolean;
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

export interface Pending {
  /** Who the game is waiting on. */
  actors: PlayerId[];
  /** Timer that applies; null when no timer is configured. Hosts run the clock. */
  timeout: { kind: TimeoutKind; seconds: number } | null;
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
