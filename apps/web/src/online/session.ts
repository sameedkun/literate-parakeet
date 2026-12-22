/**
 * One online room as seen from this browser: the connection, the room's metadata (seats,
 * settings, clocks), chat, and the game once it starts (proposal 0004). React reads it with
 * useSyncExternalStore. A session outlives a screen briefly, so the room made on Play online is
 * the one the room screen shows, and React's double mount in development doesn't rejoin.
 */
import { Client, type Room } from "@colyseus/sdk";
import {
  CLOSE_KICKED,
  CLOSE_REPLACED,
  CLOSE_ROOM_CLOSED,
  ESTATES_ROOM,
  type ChatMessage,
  type ClientMessages,
  type GameSnapshot,
  type GameUpdate,
  type JoinOptions,
  type Reaction,
  type ReactionEmoji,
  type RoomError,
  type RoomSettings,
  type RoomStateInfo,
  type ServerMessages,
  type Welcome,
} from "@game/server/protocol";
import { play } from "../app/sound";
import { checkServerVersion } from "../app/version";
import { ERROR_CODES, errorText } from "../game/errors";
import { OnlineGameStore } from "./game-store";
import { guestSecret, setLastRoom } from "./identity";
import { serverUrl } from "./server-url";

export type SessionStatus =
  /** Joining the room. */
  | "connecting"
  | "joined"
  /** The connection dropped; trying to get back in (the seat is held meanwhile). */
  | "reconnecting"
  /** Couldn't get back in; the player can try again. */
  | "lost"
  /** The room refused the join (full, started, removed, no such room). */
  | "failed"
  | "kicked"
  /** The same player opened the room in another tab or on another device. */
  | "replaced"
  /** The room closed (the game ended a while ago, or everyone left). */
  | "closed";

export interface SessionView {
  code: string;
  status: SessionStatus;
  /** Why joining failed, in words. */
  failure: string | null;
  room: RoomStateInfo | null;
  /** This browser's guest id, from the server's welcome. */
  guestId: string | null;
  chat: ChatMessage[];
  /** Guests this player muted (the server hides their messages). */
  muted: string[];
  /** The latest refusal or warning, shown for a few seconds. */
  notice: { id: number; text: string } | null;
  /** Server clock minus this device's clock, for countdowns. */
  clockOffset: number;
  game: OnlineGameStore | null;
  /** Quick reactions received lately (the newest last), with a local id for animating them. */
  reactions: ReactionShown[];
}

export interface ReactionShown extends Reaction {
  id: number;
}

const CHAT_KEEP = 100;
const REACTIONS_KEEP = 12;
/** How long quitting waits for the server to confirm the resignation before leaving anyway. */
const QUIT_WAIT_MS = 3000;
const NOTICE_MS = 5000;
/** Rejoin attempts after the connection is lost: 1, 2, 4, 8, 8, 8… seconds apart. */
const REJOIN_DELAYS = [1000, 2000, 4000, 8000, 8000, 8000, 8000, 8000, 8000];

/** Turns a join error into words for the player. */
export function joinFailure(error: unknown, code: string): string {
  const message = error instanceof Error ? error.message : String(error);
  // The server's own limits ("Too many attempts, wait a minute", "The server is full…"): say so.
  if (/too many|server is full/i.test(message)) return message;
  if (/not found|invalid room|room id/i.test(message)) {
    return `There's no room with the code ${code}. Check the code, or ask for a new link.`;
  }
  if (/fetch|network|connect|ECONNREFUSED|socket/i.test(message)) {
    return "Can't reach the game server. Check your connection and try again.";
  }
  return message || "Couldn't join the room.";
}

/** The server's refusal when creating a room needs an invite key (proposal 0005). */
const INVITE_KEY_REFUSAL = /invite key/i;

/** Whether creating a room failed on the invite key, so the key field should take the focus. */
export function isInviteKeyFailure(error: unknown): boolean {
  return INVITE_KEY_REFUSAL.test(error instanceof Error ? error.message : String(error));
}

/** A sentence for a failed "Create a room": a missing or wrong invite key, or as for a join. */
export function createFailure(error: unknown, sentKey: boolean): string {
  if (isInviteKeyFailure(error)) {
    return sentKey
      ? "That invite key isn't right. Check it with whoever runs this server and try again."
      : "This server needs an invite key to create rooms. Ask whoever runs it for the key.";
  }
  return joinFailure(error, "");
}

/** Whether a join error means trying again won't help. */
function refused(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /not found|invalid room|already started|full|removed/i.test(message);
}

function mutedKey(code: string) {
  return `estates.muted.${code}`;
}

function loadMuted(code: string): string[] {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(mutedKey(code)) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveMuted(code: string, muted: string[]) {
  try {
    window.sessionStorage.setItem(mutedKey(code), JSON.stringify(muted));
  } catch {
    // Mutes still hold on the server for this room.
  }
}

type AnyRoom = Room<unknown, { toJSON(): unknown }>;

export class OnlineSession {
  private view: SessionView;
  private readonly listeners = new Set<() => void>();
  private room: AnyRoom | null = null;
  private kickedFlag = false;
  private reactionId = 0;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private rejoinTimer: ReturnType<typeof setTimeout> | null = null;
  private rejoinAttempt = 0;
  private name: string;
  private disposed = false;
  private noticeId = 0;

  constructor(
    code: string,
    name: string,
    private readonly client: Client = new Client(serverUrl()),
  ) {
    this.name = name;
    this.view = {
      code,
      status: "connecting",
      failure: null,
      room: null,
      guestId: null,
      chat: [],
      muted: loadMuted(code),
      notice: null,
      clockOffset: 0,
      game: null,
      reactions: [],
    };
  }

  // --- React binding ------------------------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): SessionView => this.view;

  private set(patch: Partial<SessionView>): void {
    this.view = { ...this.view, ...patch };
    if (patch.status) this.view.game?.setConnected(patch.status === "joined");
    for (const l of this.listeners) l();
  }

  // --- Joining ------------------------------------------------------------------------------

  /** Creates a room and returns the session for it, joined. */
  static async create(
    name: string,
    settings: Partial<RoomSettings>,
    {
      inviteKey = "",
      client = new Client(serverUrl()),
    }: { inviteKey?: string; client?: Client } = {},
  ): Promise<OnlineSession> {
    // `createKey` is only sent when there is one; a server without a key ignores it.
    const options: JoinOptions = { secret: guestSecret(), name, settings };
    const key = inviteKey.trim();
    if (key) options.createKey = key;
    const room = (await client.create(ESTATES_ROOM, options)) as AnyRoom;
    const session = new OnlineSession(room.roomId, name, client);
    session.attach(room);
    return session;
  }

  /** Joins (or rejoins) the room by its code. */
  async join(): Promise<void> {
    if (this.room || this.disposed) return;
    this.set({ status: this.view.status === "lost" ? "reconnecting" : this.view.status });
    try {
      const options: JoinOptions = { secret: guestSecret(), name: this.name };
      const room = (await this.client.joinById(this.view.code, options)) as AnyRoom;
      if (this.disposed) {
        void room.leave();
        return;
      }
      this.attach(room);
    } catch (e) {
      if (this.disposed) return;
      void checkServerVersion();
      const rejoining = this.view.status === "reconnecting";
      if (rejoining && !refused(e)) return this.scheduleRejoin();
      this.set({
        status: rejoining && !refused(e) ? "lost" : "failed",
        failure: joinFailure(e, this.view.code),
      });
    }
  }

  /** Try again after the connection was lost. */
  retry(): void {
    if (this.room) return;
    this.rejoinAttempt = 0;
    this.set({ status: "reconnecting", failure: null });
    void this.join();
  }

  private scheduleRejoin(): void {
    const delay = REJOIN_DELAYS[this.rejoinAttempt];
    if (delay === undefined) {
      this.set({
        status: "lost",
        failure: "Can't reach the game server. Check your connection and try again.",
      });
      return;
    }
    this.rejoinAttempt += 1;
    this.set({ status: "reconnecting" });
    this.rejoinTimer = setTimeout(() => {
      this.rejoinTimer = null;
      void this.join();
    }, delay);
  }

  private attach(room: AnyRoom): void {
    this.room = room;
    this.kickedFlag = false;
    this.rejoinAttempt = 0;
    setLastRoom({ code: room.roomId, at: Date.now() });
    this.set({ status: "joined", failure: null, code: room.roomId });
    void checkServerVersion(); // a rejoin is often a deploy that restarted the server

    room.onStateChange((state) => {
      const info = state.toJSON() as RoomStateInfo;
      // Back in the lobby after a game: the old game's screen goes away.
      if (info.phase === "lobby" && this.view.game) {
        this.view.game.dispose();
        this.set({ room: info, game: null });
      } else this.set({ room: info });
    });
    const on = <K extends keyof ServerMessages>(
      type: K,
      handler: (payload: ServerMessages[K]) => void,
    ) => room.onMessage(type as never, handler as never);

    on("room:welcome", (w: Welcome) => {
      this.set({ guestId: w.guestId, clockOffset: w.serverNow - Date.now() });
    });
    on("chat:history", (history: ChatMessage[]) => this.set({ chat: history }));
    on("chat:message", (m: ChatMessage) => {
      this.set({ chat: [...this.view.chat, m].slice(-CHAT_KEEP) });
      if (m.guestId !== this.view.guestId) play("chat");
    });
    on("chat:reaction", (r: Reaction) => {
      const shown = { ...r, id: (this.reactionId += 1) };
      this.set({ reactions: [...this.view.reactions, shown].slice(-REACTIONS_KEEP) });
    });
    on("room:error", (e: RoomError) => this.notify(e.message));
    on("room:kicked", () => {
      this.kickedFlag = true;
    });
    on("game:snapshot", (s: GameSnapshot) => this.onSnapshot(s));
    on("game:update", (u: GameUpdate) => {
      const game = this.view.game;
      if (!game || !game.receiveUpdate(u)) this.send("game:resync", {});
    });
    on("game:result", (r) => {
      this.view.game?.onResult(r.id, r.ok);
      if (!r.ok && r.error) {
        const known = (ERROR_CODES as string[]).includes(r.error.code);
        this.notify(known ? errorText(r.error.code) : r.error.message);
      }
    });

    room.onDrop(() => this.set({ status: "reconnecting" }));
    room.onReconnect(() => this.set({ status: "joined" }));
    room.onLeave((code) => this.onLeave(code));
  }

  private onSnapshot(s: GameSnapshot): void {
    this.set({ clockOffset: s.serverNow - Date.now() });
    const game = this.view.game;
    if (game && game.player === s.you && game.gameNo === (s.gameNo ?? 0)) {
      game.receiveSnapshot(s);
      return;
    }
    game?.dispose();
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const next = new OnlineGameStore(s, (id, action) => this.send("game:action", { id, action }), {
      reducedMotion,
    });
    this.set({ game: next });
  }

  private onLeave(code: number): void {
    this.room = null;
    if (this.disposed) return;
    if (this.kickedFlag || code === CLOSE_KICKED) return this.set({ status: "kicked" });
    if (code === CLOSE_REPLACED) return this.set({ status: "replaced" });
    if (code === CLOSE_ROOM_CLOSED) return this.set({ status: "closed" });
    // Leaving on purpose disposes the session first, so a goodbye from here on is the server's.
    // Lost for good (retries ran out, the server restarted or said goodbye): rejoin by code.
    this.scheduleRejoin();
  }

  // --- Messages -----------------------------------------------------------------------------

  send<K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]): void {
    this.room?.send(type as never, payload as never);
  }

  updateSettings(patch: Partial<RoomSettings>): void {
    this.send("lobby:update", patch);
  }

  setName(name: string): void {
    this.name = name;
    this.send("lobby:name", { name });
  }

  chat(text: string): void {
    this.send("chat:send", { text });
  }

  react(emoji: ReactionEmoji): void {
    this.send("chat:react", { emoji });
  }

  setMuted(guestId: string, muted: boolean): void {
    this.send("chat:mute", { guestId, muted });
    const next = muted
      ? [...new Set([...this.view.muted, guestId])]
      : this.view.muted.filter((g) => g !== guestId);
    saveMuted(this.view.code, next);
    this.set({
      muted: next,
      // Hide what they already said, as the server will after a rejoin.
      chat: muted ? this.view.chat.filter((m) => m.guestId !== guestId) : this.view.chat,
    });
  }

  kick(guestId: string): void {
    this.send("room:kick", { guestId });
  }

  /** Picks a free piece and colour (lobby). */
  setToken(token: number): void {
    this.send("lobby:token", { token });
  }

  /** Host: ends the running game for everyone; the standings are shown. */
  endForEveryone(): void {
    this.send("room:end", {});
  }

  /** Host, after a game: everyone still here goes back to the lobby. */
  backToLobby(): void {
    this.send("room:lobby", {});
  }

  /** Host, after a game: the same players start again at once. */
  rematch(): void {
    this.send("room:rematch", {});
  }

  /**
   * Quits the game: resigns (bankruptcy to the bank), then leaves the room. Waits briefly for the
   * server to confirm the resignation, so it isn't lost when the connection closes.
   */
  async quit(): Promise<void> {
    const game = this.view.game;
    const room = this.room;
    const you = game?.player;
    const active = game?.getSnapshot().committed.players.find((p) => p.id === you)?.status;
    if (room && game && you && active === "active" && !game.getSnapshot().committed.result) {
      const id = `quit-${Date.now().toString(36)}`;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, QUIT_WAIT_MS);
        const off = room.onMessage(
          "game:result" as never,
          ((r: { id: string }) => {
            if (r.id !== id) return;
            clearTimeout(timer);
            off();
            resolve();
          }) as never,
        );
        this.send("game:action", { id, action: { type: "resign" } });
      });
    }
    await this.leave();
  }

  notify(text: string): void {
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeId += 1;
    this.set({ notice: { id: this.noticeId, text } });
    this.noticeTimer = setTimeout(() => this.set({ notice: null }), NOTICE_MS);
  }

  /** Leaves on purpose: the seat is freed (lobby), or a bot plays it from now on (game). */
  async leave(): Promise<void> {
    const room = this.room;
    this.dispose();
    setLastRoom(null);
    await room?.leave().catch(() => undefined);
  }

  /** Stops listening without leaving the room (the page is going away). */
  dispose(): void {
    this.disposed = true;
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    if (this.rejoinTimer) clearTimeout(this.rejoinTimer);
    this.view.game?.dispose();
    this.listeners.clear();
  }
}

// --- The current session ----------------------------------------------------------------------

let current: OnlineSession | null = null;
let releaseTimer: ReturnType<typeof setTimeout> | null = null;

/** Makes a session the current one (a room just created on Play online). */
export function adoptSession(session: OnlineSession): void {
  if (current && current !== session) void current.leave();
  current = session;
}

/** The session for a room code: the current one if it's that room, else a new one, joining. */
export function sessionFor(code: string, name: string): OnlineSession {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = null;
  const live = current?.getSnapshot();
  if (current && live && live.code === code) return current;
  if (current) void current.leave();
  current = new OnlineSession(code, name);
  void current.join();
  return current;
}

/**
 * The room screen closed. Unless it comes straight back (React remounts in development), the
 * player has left the room: a bot plays their seat in a game, or the seat is freed in the lobby.
 */
export function releaseSession(session: OnlineSession): void {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    releaseTimer = null;
    if (current !== session) return;
    current = null;
    void session.leave();
  }, 0);
}

/** The room screen (re)mounted with this session: keep it. */
export function retainSession(session: OnlineSession): void {
  if (current === session && releaseTimer) {
    clearTimeout(releaseTimer);
    releaseTimer = null;
  }
}
