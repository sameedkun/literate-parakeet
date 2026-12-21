/**
 * The online protocol shared by the server and its clients (docs/proposals/0004-online-protocol.md).
 * Plain types and pure helpers only: no Node or browser APIs, so the web client can import it.
 */
import type { estates, PlayerId } from "@game/engine";
import type { PatchOp } from "./patch";
import type { GameStats } from "./stats";
import type { TradeRecord } from "./trades";

export * from "./patch";
export * from "./stats";
export * from "./trades";

/** Colyseus room names. */
export const ESTATES_ROOM = "estates";
export const LOBBY_ROOM = "lobby";

/** Room codes: 6 characters, no 0/O, 1/I/L. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;
export const MAX_SEATS = 8;
export const MIN_SEATS = 2;
export const NAME_MAX = 20;
export const CHAT_MAX = 200;
/** Quick reactions: the only emojis "chat:react" accepts. */
export const REACTIONS = ["👍", "😂", "😮", "😭", "😡", "🎉", "🤝", "🔥"] as const;
export type ReactionEmoji = (typeof REACTIONS)[number];

export type Visibility = "public" | "private";
export type RoomPhase = "lobby" | "playing" | "finished";
/** online: connected; held: dropped, seat kept; bot: the server's bot plays the seat. */
export type Connection = "online" | "held" | "bot";

/** What the host chooses in the lobby. `tweaks` are rule overrides on top of the preset. */
export interface RoomSettings {
  presetId: string;
  mapId: string;
  tweaks: estates.RuleOverrides;
  seatCount: number;
  visibility: Visibility;
}

/** Options for `client.create(ESTATES_ROOM, …)` and `client.joinById(code, …)`. */
export interface JoinOptions {
  /** The guest secret: random, at least 22 base64url characters, kept in localStorage. */
  secret: string;
  name: string;
  /** Create only. */
  settings?: Partial<RoomSettings>;
  /** Create only: the server's invite key, when it requires one (`CREATE_KEY`). */
  createKey?: string;
}

/** The synced room state (Colyseus Schema) as plain data: see src/room/schema.ts. */
export interface SeatInfo {
  /** "p1".."p8": the lobby position, then the game's player id. */
  seatId: string;
  /** "" for an empty seat or a bot seat. */
  guestId: string;
  name: string;
  isBot: boolean;
  ready: boolean;
  /** "" for an empty seat. */
  connection: Connection | "";
  /** Epoch ms when a held seat goes to a bot (game) or is freed (lobby); 0 otherwise. */
  holdEndsAt: number;
}

export interface ClockInfo {
  clock: string;
  actor: string;
  kind: string;
  /** Epoch ms while running, 0 while paused. */
  endsAt: number;
  /** Time left while paused, 0 while running. */
  remainingMs: number;
}

export interface RoomStateInfo {
  code: string;
  phase: RoomPhase;
  hostId: string;
  settings: Omit<RoomSettings, "tweaks"> & { tweaks: string };
  seats: SeatInfo[];
  clocks: ClockInfo[];
  paused: boolean;
}

/** Matchmaking metadata shown in the public room list. */
export interface RoomListing {
  code: string;
  hostName: string;
  presetId: string;
  mapId: string;
  seatsTaken: number;
  seatCount: number;
  phase: RoomPhase;
}

// --- client → server ------------------------------------------------------------------------

export interface ClientMessages {
  "lobby:update": Partial<RoomSettings>;
  "lobby:bot": { seatId: string; add: boolean };
  "lobby:ready": { ready: boolean };
  "lobby:name": { name: string };
  "lobby:start": Record<string, never>;
  "game:action": { id: string; action: estates.EstatesAction };
  "game:resync": Record<string, never>;
  "chat:send": { text: string };
  "chat:mute": { guestId: string; muted: boolean };
  /** A quick reaction, shown floating over the board; not kept. Over the rate limit, dropped. */
  "chat:react": { emoji: ReactionEmoji };
  "room:kick": { guestId: string };
}

// --- server → client ------------------------------------------------------------------------

export interface Welcome {
  guestId: string;
  seatId: string | null;
  serverNow: number;
}

export interface GameSnapshot {
  seq: number;
  view: estates.EstatesView;
  you: PlayerId | null;
  serverNow: number;
  /**
   * The events of the last few turns, oldest first and starting at a turn's start, so a client
   * that joins mid-game (a reload, a second device) can show the recent log. Optional: older
   * servers don't send it.
   */
  recent?: estates.EstatesEvent[];
  /** Once the game is over: the end-of-game stats (rent, jail, top earner), from the server's log. */
  stats?: GameStats;
  /** The game's trades so far (offers, counters and how they ended), oldest first. Optional. */
  trades?: TradeRecord[];
}

export interface GameUpdate {
  seq: number;
  events: estates.EstatesEvent[];
  /** From the previous view to this one; `config` (the map) is never included. */
  patch: PatchOp[];
  /** With the update that ends the game: the end-of-game stats (I-021). */
  stats?: GameStats;
}

export interface ActionResult {
  id: string;
  ok: boolean;
  error?: { code: string; message: string };
}

export interface ChatMessage {
  id: number;
  guestId: string;
  name: string;
  text: string;
  at: number;
}

export interface Reaction {
  guestId: string;
  emoji: ReactionEmoji;
  at: number;
}

export type RoomErrorCode =
  | "NOT_HOST"
  | "NOT_SEATED"
  | "WRONG_PHASE"
  | "INVALID_SETTINGS"
  | "SEAT_TAKEN"
  | "NOT_READY"
  | "CHAT_RATE_LIMIT"
  | "INVALID";

export interface RoomError {
  code: RoomErrorCode;
  message: string;
}

export interface ServerMessages {
  "room:welcome": Welcome;
  "room:error": RoomError;
  "room:kicked": Record<string, never>;
  "game:snapshot": GameSnapshot;
  "game:update": GameUpdate;
  "game:result": ActionResult;
  "chat:message": ChatMessage;
  "chat:history": ChatMessage[];
  "chat:reaction": Reaction;
}

/**
 * Close codes the server uses when it ends a connection on purpose. They must not reuse Colyseus'
 * own close codes (4000–4003 and 4010: consented, shutdown, error, failed to reconnect, may retry).
 */
export const CLOSE_KICKED = 4013;
export const CLOSE_REPLACED = 4004;
export const CLOSE_ROOM_CLOSED = 4005;
