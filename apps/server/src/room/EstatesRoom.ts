/**
 * One online game, from lobby to results (docs/proposals/0004-online-protocol.md). Room metadata
 * (seats, connections, clocks) is Colyseus state; the game travels as snapshot/update messages
 * produced by GameHost. `actor` always comes from the connection's seat, never from the client.
 */
import { randomInt, randomUUID } from "node:crypto";
import {
  CloseCode,
  matchMaker,
  Room,
  type AuthContext,
  type Client,
  type RoomException,
  type RoomMethodName,
} from "@colyseus/core";
import { ArraySchema } from "@colyseus/schema";
import { z } from "zod";
import { ChatRoom, cleanChat, RateLimiter } from "../chat";
import type { ServerConfig } from "../config";
import type { Limits } from "../limits";
import { GameHost, type ClockRecord, type Scheduler, type Setup } from "../host/GameHost";
import { cleanName, guestIdFor } from "../identity";
import {
  CLOSE_KICKED,
  CLOSE_REPLACED,
  CLOSE_ROOM_CLOSED,
  CODE_ALPHABET,
  CODE_LENGTH,
  MIN_SEATS,
  REACTIONS,
  TOKEN_COUNT,
  type Connection,
  type GameSnapshot,
  type RoomError,
  type RoomErrorCode,
  type RoomListing,
  type RoomSettings,
  type ServerMessages,
  type Welcome,
} from "../protocol";
import type { RoomRecord, RoomStore, SeatRecord } from "../store";
import { ClockState, RoomState, SeatState, SettingsState } from "./schema";
import { configFor, DEFAULT_SETTINGS, mergeSettings } from "./settings";

export interface RoomDeps {
  config: ServerConfig;
  store: RoomStore;
  /** Saved rooms waiting to be recreated at boot, by code. Only the server fills this. */
  restores: Map<string, RoomRecord>;
  limits: Limits;
}

interface GuestAuth {
  guestId: string;
  name: string;
}

type GuestClient = Client<{ auth: GuestAuth }>;

const BOT_NAMES = ["Ali", "Sara", "Bilal", "Hina", "Omar", "Zara", "Kamran", "Ayesha"];

const messages = {
  update: z.unknown(),
  bot: z.strictObject({ seatId: z.string().max(4), add: z.boolean() }),
  ready: z.strictObject({ ready: z.boolean() }),
  name: z.strictObject({ name: z.string().max(100) }),
  token: z.strictObject({
    token: z
      .number()
      .int()
      .min(0)
      .max(TOKEN_COUNT - 1),
  }),
  empty: z.strictObject({}).optional(),
  action: z.strictObject({ id: z.string().min(1).max(64), action: z.unknown() }),
  chat: z.strictObject({ text: z.string().max(2000) }),
  mute: z.strictObject({ guestId: z.string().max(32), muted: z.boolean() }),
  kick: z.strictObject({ guestId: z.string().max(32) }),
  react: z.strictObject({ emoji: z.enum(REACTIONS) }),
};

/** The guest a connection belongs to (set by onAuth before any other callback). */
const auth = (client: GuestClient): GuestAuth => client.auth as GuestAuth;

export function newRoomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

/** Timers whose errors are logged instead of crashing the process. */
const safeScheduler: Scheduler = {
  now: () => Date.now(),
  setTimeout: (fn, ms) =>
    setTimeout(() => {
      try {
        fn();
      } catch (e) {
        console.error("Game timer failed:", e);
      }
    }, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export function createEstatesRoom(deps: RoomDeps) {
  const { config, store, limits } = deps;

  return class EstatesRoom extends Room<{ state: RoomState; client: GuestClient }> {
    private game: GameHost | null = null;
    private settings: RoomSettings = DEFAULT_SETTINGS;
    /** seatId → the session currently attached to it. */
    private readonly sessions = new Map<string, string>();
    private readonly holds = new Map<string, ReturnType<typeof setTimeout>>();
    private readonly kicked = new Set<string>();
    private readonly bans = new Set<string>();
    private readonly chat = new ChatRoom();
    private readonly chatLimit = new RateLimiter(config.chatBurst, config.chatWindowMs);
    private readonly reactionLimit = new RateLimiter(config.reactionBurst, config.reactionWindowMs);
    private pausedCloseTimer: ReturnType<typeof setTimeout> | null = null;
    private finishedTimer: ReturnType<typeof setTimeout> | null = null;
    /** Set when the room closes for good (finished, abandoned): nothing is saved any more. */
    private closing = false;
    private shuttingDown = false;
    /** The guest who created this room (counted against their cap); "" for a restored room. */
    private creatorId = "";

    override async onCreate(options: unknown): Promise<void> {
      this.maxMessagesPerSecond = config.maxMessagesPerSecond;
      const opts = (options ?? {}) as {
        restoreCode?: unknown;
        settings?: unknown;
        secret?: unknown;
        createKey?: unknown;
      };
      const record =
        typeof opts.restoreCode === "string" ? deps.restores.get(opts.restoreCode) : undefined;
      if (record) {
        deps.restores.delete(record.code);
        this.restore(record);
        limits.roomCreated("");
      } else {
        const creator = guestIdFor(opts.secret);
        if (!creator) throw new Error("A valid guest secret is required");
        limits.checkCreate(creator, opts.createKey);
        const merged = mergeSettings(DEFAULT_SETTINGS, opts.settings ?? {});
        if (!merged.ok) throw new Error(`Invalid settings: ${merged.message}`);
        this.settings = merged.settings;
        this.creatorId = creator;
        limits.roomCreated(creator);
        let code = newRoomCode();
        while ((await matchMaker.query({ roomId: code })).length > 0) code = newRoomCode();
        this.roomId = code;
        const state = new RoomState();
        state.code = code;
        state.phase = "lobby";
        state.hostId = "";
        state.gameNo = 0;
        state.endedBy = "";
        state.settings = new SettingsState();
        state.seats = new ArraySchema<SeatState>();
        state.clocks = new ArraySchema<ClockState>();
        this.setState(state);
        this.writeSettings();
        this.resizeSeats(this.settings.seatCount);
      }
      this.registerMessages();
      await this.updateListing();
    }

    // --- joining and leaving -----------------------------------------------------------------

    override onAuth(client: Client, options: unknown, context: AuthContext): GuestAuth {
      const ip = limits.clientIp(context);
      const opts = (options ?? {}) as { secret?: unknown; name?: unknown };
      const guestId = guestIdFor(opts.secret);
      if (!guestId) throw new Error("A valid guest secret is required");
      const name = cleanName(opts.name);
      if (!name) throw new Error("A name is required");
      if (this.bans.has(guestId)) throw new Error("You were removed from this room");
      if (!this.seatOfGuest(guestId)) {
        if (this.state.phase !== "lobby") throw new Error("This game has already started");
        if (!this.freeSeat()) throw new Error("This room is full");
      }
      limits.connect(client.sessionId, ip);
      return { guestId, name };
    }

    override onJoin(client: GuestClient): void {
      const { guestId, name } = auth(client);
      let seat = this.seatOfGuest(guestId);
      if (seat) {
        const previous = this.sessions.get(seat.seatId);
        const old = previous ? this.clients.getById(previous) : undefined;
        this.sessions.set(seat.seatId, client.sessionId);
        old?.leave(CLOSE_REPLACED);
        if (this.state.phase === "lobby") seat.name = name;
      } else {
        seat = this.freeSeat();
        if (!seat) throw new Error("This room is full");
        seat.guestId = guestId;
        seat.name = name;
        seat.isBot = false;
        seat.ready = false;
        seat.token = this.freeToken();
        this.sessions.set(seat.seatId, client.sessionId);
      }
      this.attach(seat);
      if (this.state.hostId === "") this.state.hostId = guestId;
      this.greet(client);
      void this.updateListing();
    }

    override onDrop(client: GuestClient): void {
      limits.disconnect(client.sessionId);
      if (this.shuttingDown) return;
      const seat = this.seatOfSession(client.sessionId);
      if (!seat) return;
      this.hold(seat);
      this.allowReconnection(client, Math.ceil(config.seatHoldMs / 1000)).catch(() => {
        // The hold ran out; the seat's hold timer already handled it.
      });
    }

    override onReconnect(client: GuestClient): void {
      const seat = this.seatOfSession(client.sessionId);
      if (!seat) return;
      this.attach(seat);
      this.greet(client);
    }

    override onLeave(client: GuestClient, code?: number): void {
      limits.disconnect(client.sessionId);
      if (this.shuttingDown) return;
      const seat = this.seatOfSession(client.sessionId);
      if (!seat) return; // replaced, kicked or freed already
      this.sessions.delete(seat.seatId);
      if (code === CloseCode.CONSENTED) {
        // Left on purpose: the seat is freed (lobby) or a bot plays it now (game).
        this.release(seat);
      } else if (seat.connection === "online") {
        this.hold(seat);
      }
      void this.updateListing();
    }

    override onBeforeShutdown(): void {
      this.shuttingDown = true;
      // Not CONSENTED (the default): clients must see a restart, not a goodbye, and rejoin.
      void this.disconnect(CloseCode.SERVER_SHUTDOWN);
    }

    override async onDispose(): Promise<void> {
      limits.roomClosed(this.creatorId);
      for (const t of this.holds.values()) clearTimeout(t);
      if (this.pausedCloseTimer) clearTimeout(this.pausedCloseTimer);
      if (this.finishedTimer) clearTimeout(this.finishedTimer);
      this.game?.dispose();
      if (!this.closing && this.state.phase === "playing") await this.persist();
    }

    override onUncaughtException(error: RoomException, method: RoomMethodName): void {
      console.error(`Room ${this.roomId} ${method} failed:`, error);
    }

    // --- messages ---------------------------------------------------------------------------

    private registerMessages(): void {
      this.onMessage("lobby:update", messages.update, (client, patch) => {
        if (!this.requireHost(client) || !this.requirePhase(client, "lobby")) return;
        const merged = mergeSettings(this.settings, patch);
        if (!merged.ok) return this.fail(client, "INVALID_SETTINGS", merged.message);
        const taken = this.state.seats.filter((s) => s.connection !== "").length;
        if (merged.settings.seatCount < taken) {
          return this.fail(client, "INVALID_SETTINGS", "More seats are taken than that");
        }
        this.settings = merged.settings;
        this.writeSettings();
        this.resizeSeats(merged.settings.seatCount);
        for (const s of this.state.seats)
          if (!s.isBot && s.guestId !== this.state.hostId) s.ready = false;
        void this.updateListing();
      });

      this.onMessage("lobby:bot", messages.bot, (client, { seatId, add }) => {
        if (!this.requireHost(client) || !this.requirePhase(client, "lobby")) return;
        const seat = this.state.seats.find((s) => s.seatId === seatId);
        if (!seat) return this.fail(client, "INVALID", "No such seat");
        if (add) {
          if (seat.connection !== "") return this.fail(client, "SEAT_TAKEN", "That seat is taken");
          const used = new Set(this.state.seats.map((s) => s.name));
          seat.isBot = true;
          seat.guestId = "";
          seat.name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${seatId}`;
          seat.ready = true;
          seat.connection = "bot";
          seat.token = this.freeToken();
        } else {
          if (!seat.isBot) return this.fail(client, "INVALID", "That seat isn't a bot");
          this.clearSeat(seat);
        }
        void this.updateListing();
      });

      this.onMessage("lobby:ready", messages.ready, (client, { ready }) => {
        const seat = this.requireSeat(client);
        if (!seat || !this.requirePhase(client, "lobby")) return;
        seat.ready = ready;
      });

      this.onMessage("lobby:name", messages.name, (client, { name }) => {
        const seat = this.requireSeat(client);
        if (!seat || !this.requirePhase(client, "lobby")) return;
        const clean = cleanName(name);
        if (!clean) return this.fail(client, "INVALID", "A name is required");
        seat.name = clean;
        auth(client).name = clean;
        void this.updateListing();
      });

      this.onMessage("lobby:token", messages.token, (client, { token }) => {
        const seat = this.requireSeat(client);
        if (!seat || !this.requirePhase(client, "lobby")) return;
        const owner = this.state.seats.find((s) => s.connection !== "" && s.token === token);
        if (owner && owner !== seat) {
          return this.fail(client, "SEAT_TAKEN", `${owner.name} has that piece`);
        }
        seat.token = token;
      });

      this.onMessage("lobby:start", messages.empty, (client) => {
        if (!this.requireHost(client) || !this.requirePhase(client, "lobby")) return;
        this.start(client);
      });

      this.onMessage("room:end", messages.empty, (client) => {
        if (!this.requireHost(client) || !this.requirePhase(client, "playing")) return;
        if (!this.game) return;
        this.state.endedBy = "host";
        const r = this.game.endNow();
        if (!r.ok) {
          this.state.endedBy = "";
          this.fail(client, "INVALID", r.error.message);
        }
      });

      this.onMessage("room:lobby", messages.empty, (client) => {
        if (!this.requireHost(client) || !this.requirePhase(client, "finished")) return;
        this.backToLobby();
      });

      this.onMessage("room:rematch", messages.empty, (client) => {
        if (!this.requireHost(client) || !this.requirePhase(client, "finished")) return;
        this.backToLobby();
        // Everyone in the rematch just played together: no ready check.
        this.start(client, { skipReady: true });
      });

      this.onMessage("game:action", messages.action, (client, { id, action }) => {
        const seat = this.requireSeat(client);
        if (!seat || !this.game) {
          return this.sendTo(client, "game:result", {
            id,
            ok: false,
            error: { code: "WRONG_PHASE", message: "No game is running" },
          });
        }
        const result = this.game.submit(seat.seatId, id, action);
        this.sendTo(client, "game:result", { id, ...result });
      });

      this.onMessage("game:resync", messages.empty, (client) => {
        if (this.game) this.sendTo(client, "game:snapshot", this.snapshotFor(client));
      });

      this.onMessage("chat:send", messages.chat, (client, { text }) => {
        const clean = cleanChat(text);
        if (!clean) return;
        const { guestId, name } = auth(client);
        if (!this.chatLimit.take(guestId, Date.now())) {
          return this.fail(client, "CHAT_RATE_LIMIT", "You're sending messages too fast");
        }
        const seatName = this.seatOfGuest(guestId)?.name ?? name;
        const msg = this.chat.add(guestId, seatName, clean, Date.now());
        for (const c of this.clients) {
          if (!this.chat.hides(auth(c).guestId, guestId)) this.sendTo(c, "chat:message", msg);
        }
      });

      // Quick reactions: from seated players only, never kept, dropped over the rate limit.
      this.onMessage("chat:react", messages.react, (client, { emoji }) => {
        const { guestId } = auth(client);
        if (!this.seatOfGuest(guestId)) return;
        if (!this.reactionLimit.take(guestId, Date.now())) return;
        const reaction = { guestId, emoji, at: Date.now() };
        for (const c of this.clients) {
          if (!this.chat.hides(auth(c).guestId, guestId)) this.sendTo(c, "chat:reaction", reaction);
        }
      });

      this.onMessage("chat:mute", messages.mute, (client, { guestId, muted }) => {
        if (guestId === auth(client).guestId) return;
        this.chat.setMuted(auth(client).guestId, guestId, muted);
        if (this.state.phase === "playing") void this.persist();
      });

      this.onMessage("room:kick", messages.kick, (client, { guestId }) => {
        if (!this.requireHost(client)) return;
        if (guestId === auth(client).guestId)
          return this.fail(client, "INVALID", "You can't kick yourself");
        const seat = this.seatOfGuest(guestId);
        if (!seat) return this.fail(client, "INVALID", "No such player");
        this.bans.add(guestId);
        const session = this.sessions.get(seat.seatId);
        this.sessions.delete(seat.seatId);
        if (this.state.phase === "lobby") this.clearSeat(seat);
        else {
          this.kicked.add(seat.seatId);
          this.takeOver(seat);
        }
        const target = session ? this.clients.getById(session) : undefined;
        if (target) {
          this.sendTo(target, "room:kicked", {});
          target.leave(CLOSE_KICKED);
        }
        this.afterSeatChange();
        void this.updateListing();
      });
    }

    // --- game -------------------------------------------------------------------------------

    private start(client: GuestClient, opts: { skipReady?: boolean } = {}): void {
      const taken = this.state.seats.filter((s) => s.connection !== "");
      if (taken.length < MIN_SEATS) {
        return this.fail(client, "NOT_READY", `At least ${MIN_SEATS} players are needed`);
      }
      const notReady = opts.skipReady
        ? []
        : taken.filter((s) => !s.isBot && !s.ready && s.guestId !== this.state.hostId);
      if (notReady.length > 0) {
        return this.fail(
          client,
          "NOT_READY",
          `Waiting for ${notReady.map((s) => s.name).join(", ")}`,
        );
      }
      // Seats become p1..pN in lobby order; empty seats go away. Every seat has its own token.
      const seats = new ArraySchema<SeatState>();
      const sessions = new Map<string, string>();
      const used = new Set<number>();
      for (const s of taken) {
        if (s.token >= 0 && !used.has(s.token)) used.add(s.token);
        else s.token = -1;
      }
      taken.forEach((s, i) => {
        let token = s.token;
        if (token < 0) {
          token = [...Array(TOKEN_COUNT).keys()].find((t) => !used.has(t)) ?? i;
          used.add(token);
        }
        const seat = new SeatState();
        Object.assign(seat, {
          seatId: `p${i + 1}`,
          guestId: s.guestId,
          name: s.name,
          isBot: s.isBot,
          ready: true,
          connection: s.connection,
          holdEndsAt: s.holdEndsAt,
          token,
        });
        const session = this.sessions.get(s.seatId);
        if (session) sessions.set(seat.seatId, session);
        seats.push(seat);
      });
      this.sessions.clear();
      for (const [k, v] of sessions) this.sessions.set(k, v);
      for (const t of this.holds.values()) clearTimeout(t);
      this.holds.clear();
      this.state.seats = seats;
      for (const s of seats) if (s.connection === "held") this.startHoldTimer(s);

      const setup: Setup = {
        config: configFor(this.settings),
        seed: randomUUID(),
        seats: seats.map((s) => ({ id: s.seatId, name: s.name, isBot: s.isBot })),
      };
      this.game = GameHost.start(setup, this.hostOptions());
      this.state.phase = "playing";
      this.state.gameNo += 1;
      this.state.endedBy = "";
      this.closing = false;
      this.autoDispose = false;
      for (const c of this.clients) this.sendTo(c, "game:snapshot", this.snapshotFor(c));
      this.syncClocks(this.game.clockList);
      this.afterSeatChange();
      void this.updateListing();
    }

    private hostOptions() {
      return {
        scheduler: safeScheduler,
        botDelayMs: config.botDelayMs,
        onUpdate: (u: ServerMessages["game:update"]) => {
          this.broadcast("game:update", u);
          void this.persist();
        },
        onClocks: (clocks: ClockRecord[]) => this.syncClocks(clocks),
        onFinished: () => this.finish(),
        onError: (message: string) => console.error(`Room ${this.roomId}: ${message}`),
      };
    }

    private finish(): void {
      this.state.phase = "finished";
      this.closing = true;
      void store.delete(this.roomId).catch((e: unknown) => console.error("Delete failed:", e));
      if (this.pausedCloseTimer) clearTimeout(this.pausedCloseTimer);
      this.pausedCloseTimer = null;
      this.finishedTimer = setTimeout(
        () => void this.disconnect(CLOSE_ROOM_CLOSED),
        config.finishedCloseMs,
      );
      // The results stay up while anyone is here; once everyone has gone, the room closes.
      this.autoDispose = true;
      void this.updateListing();
    }

    /**
     * After a game: everyone still here (connected, or dropped and within their hold) and the bots
     * go back to the lobby with the same settings, ready to change them and start again. Players
     * who left or were removed lose their seat; removed players stay banned.
     */
    private backToLobby(): void {
      if (this.finishedTimer) clearTimeout(this.finishedTimer);
      this.finishedTimer = null;
      this.game?.dispose();
      this.game = null;
      this.kicked.clear();
      for (const seat of this.state.seats) {
        if (seat.isBot) continue;
        if (seat.connection === "online" || seat.connection === "held") seat.ready = false;
        else this.clearSeat(seat);
      }
      this.state.phase = "lobby";
      this.state.clocks = new ArraySchema<ClockState>();
      this.state.paused = false;
      this.state.endedBy = "";
      this.closing = false;
      this.autoDispose = true;
      this.resizeSeats(this.settings.seatCount);
      this.ensureHost();
      void this.updateListing();
    }

    private snapshotFor(client: GuestClient): GameSnapshot {
      const game = this.game as GameHost;
      return {
        seq: game.seq,
        view: game.view,
        you: this.seatOfGuest(auth(client).guestId)?.seatId ?? null,
        serverNow: Date.now(),
        recent: game.recentEvents,
        trades: game.tradeHistory,
        tokens: Object.fromEntries(this.state.seats.map((s) => [s.seatId, s.token])),
        gameNo: this.state.gameNo,
        ...(game.stats ? { stats: game.stats } : {}),
      };
    }

    private syncClocks(clocks: ClockRecord[]): void {
      const list = new ArraySchema<ClockState>();
      for (const c of clocks) {
        const s = new ClockState();
        s.clock = c.clock;
        s.actor = c.actor;
        s.kind = c.kind;
        s.endsAt = c.endsAt ?? 0;
        s.remainingMs = c.remainingMs ?? 0;
        list.push(s);
      }
      this.state.clocks = list;
      this.state.paused = this.game?.isPaused ?? false;
    }

    // --- seats ------------------------------------------------------------------------------

    /** A seat's player is connected (joined, rejoined or reconnected). */
    private attach(seat: SeatState): void {
      this.clearHold(seat.seatId);
      seat.holdEndsAt = 0;
      if (this.kicked.has(seat.seatId)) return;
      seat.connection = "online";
      this.game?.setBot(seat.seatId, false);
      this.afterSeatChange();
    }

    /** A seat's player dropped: keep the seat for the hold time. */
    private hold(seat: SeatState): void {
      if (seat.connection !== "online") return;
      seat.connection = "held";
      this.startHoldTimer(seat);
      this.afterSeatChange();
    }

    private startHoldTimer(seat: SeatState): void {
      this.clearHold(seat.seatId);
      seat.holdEndsAt = Date.now() + config.seatHoldMs;
      const seatId = seat.seatId;
      this.holds.set(
        seatId,
        setTimeout(() => {
          this.holds.delete(seatId);
          const s = this.state.seats.find((x) => x.seatId === seatId);
          if (s?.connection === "held") this.release(s);
        }, config.seatHoldMs),
      );
    }

    private clearHold(seatId: string): void {
      const t = this.holds.get(seatId);
      if (t) clearTimeout(t);
      this.holds.delete(seatId);
    }

    /** The player is gone: free the seat in the lobby, or let a bot play it in a game. */
    private release(seat: SeatState): void {
      this.clearHold(seat.seatId);
      if (this.state.phase === "lobby") this.clearSeat(seat);
      else this.takeOver(seat);
      this.afterSeatChange();
      void this.updateListing();
    }

    private takeOver(seat: SeatState): void {
      seat.connection = "bot";
      seat.holdEndsAt = 0;
      this.game?.setBot(seat.seatId, true);
    }

    private clearSeat(seat: SeatState): void {
      this.clearHold(seat.seatId);
      this.sessions.delete(seat.seatId);
      seat.guestId = "";
      seat.name = "";
      seat.isBot = false;
      seat.ready = false;
      seat.connection = "";
      seat.holdEndsAt = 0;
      seat.token = -1;
    }

    /** Host hand-over, pausing and saving after any change to who is connected. */
    private afterSeatChange(): void {
      this.ensureHost();
      this.updatePause();
      if (this.state.phase === "playing") void this.persist();
    }

    private ensureHost(): void {
      const hostSeat = this.seatOfGuest(this.state.hostId);
      const gone = !hostSeat || hostSeat.connection === "bot" || hostSeat.connection === "";
      if (!gone) return;
      const next =
        this.state.seats.find((s) => s.guestId !== "" && s.connection === "online") ??
        this.state.seats.find((s) => s.guestId !== "" && s.connection === "held");
      this.state.hostId = next?.guestId ?? "";
    }

    /** A game with nobody connected pauses; it closes if nobody comes back in time. */
    private updatePause(): void {
      if (!this.game || this.state.phase !== "playing") return;
      const anyone = this.state.seats.some((s) => s.guestId !== "" && s.connection === "online");
      if (anyone) {
        this.game.resume();
        if (this.pausedCloseTimer) clearTimeout(this.pausedCloseTimer);
        this.pausedCloseTimer = null;
      } else {
        this.game.pause();
        this.pausedCloseTimer ??= setTimeout(() => this.abandon(), config.pausedCloseMs);
      }
      this.state.paused = this.game.isPaused;
    }

    private abandon(): void {
      this.closing = true;
      void store.delete(this.roomId).catch((e: unknown) => console.error("Delete failed:", e));
      void this.disconnect(CLOSE_ROOM_CLOSED);
    }

    private resizeSeats(count: number): void {
      const occupied = this.state.seats.filter((s) => s.connection !== "");
      const seats = new ArraySchema<SeatState>();
      const sessions = new Map<string, string>();
      for (let i = 0; i < count; i++) {
        const from = occupied[i];
        const seat = new SeatState();
        seat.seatId = `p${i + 1}`;
        if (from) {
          Object.assign(seat, {
            guestId: from.guestId,
            name: from.name,
            isBot: from.isBot,
            ready: from.ready,
            connection: from.connection,
            holdEndsAt: from.holdEndsAt,
            token: from.token,
          });
          const session = this.sessions.get(from.seatId);
          if (session) sessions.set(seat.seatId, session);
        } else {
          Object.assign(seat, {
            guestId: "",
            name: "",
            isBot: false,
            ready: false,
            connection: "",
            holdEndsAt: 0,
            token: -1,
          });
        }
        seats.push(seat);
      }
      const held = [...this.holds.keys()];
      for (const t of this.holds.values()) clearTimeout(t);
      this.holds.clear();
      this.sessions.clear();
      for (const [k, v] of sessions) this.sessions.set(k, v);
      this.state.seats = seats;
      if (held.length > 0)
        for (const s of seats) if (s.connection === "held") this.startHoldTimer(s);
    }

    private freeSeat(): SeatState | undefined {
      return this.state.seats.find((s) => s.connection === "");
    }

    /** The first piece and colour no taken seat has. */
    private freeToken(): number {
      const used = new Set(this.state.seats.filter((s) => s.connection !== "").map((s) => s.token));
      for (let t = 0; t < TOKEN_COUNT; t++) if (!used.has(t)) return t;
      return 0;
    }

    private seatOfGuest(guestId: string): SeatState | undefined {
      if (guestId === "") return undefined;
      return this.state.seats.find((s) => s.guestId === guestId);
    }

    private seatOfSession(sessionId: string): SeatState | undefined {
      for (const [seatId, session] of this.sessions) {
        if (session === sessionId) return this.state.seats.find((s) => s.seatId === seatId);
      }
      return undefined;
    }

    // --- helpers ----------------------------------------------------------------------------

    private greet(client: GuestClient): void {
      const welcome: Welcome = {
        guestId: auth(client).guestId,
        seatId: this.seatOfGuest(auth(client).guestId)?.seatId ?? null,
        serverNow: Date.now(),
      };
      this.sendTo(client, "room:welcome", welcome);
      this.sendTo(client, "chat:history", this.chat.historyFor(auth(client).guestId));
      if (this.game) this.sendTo(client, "game:snapshot", this.snapshotFor(client));
    }

    private sendTo<K extends keyof ServerMessages>(
      client: GuestClient,
      type: K,
      payload: ServerMessages[K],
    ): void {
      client.send(type, payload);
    }

    private fail(client: GuestClient, code: RoomErrorCode, message: string): void {
      const error: RoomError = { code, message };
      this.sendTo(client, "room:error", error);
    }

    private requireHost(client: GuestClient): boolean {
      if (auth(client).guestId === this.state.hostId) return true;
      this.fail(client, "NOT_HOST", "Only the host can do that");
      return false;
    }

    private requirePhase(client: GuestClient, phase: string): boolean {
      if (this.state.phase === phase) return true;
      this.fail(client, "WRONG_PHASE", `Only possible in the ${phase}`);
      return false;
    }

    private requireSeat(client: GuestClient): SeatState | undefined {
      const seat = this.seatOfSession(client.sessionId);
      if (!seat) this.fail(client, "NOT_SEATED", "You don't have a seat");
      return seat;
    }

    private writeSettings(): void {
      const s = this.state.settings;
      s.presetId = this.settings.presetId;
      s.mapId = this.settings.mapId;
      s.tweaks = JSON.stringify(this.settings.tweaks);
      s.seatCount = this.settings.seatCount;
      s.visibility = this.settings.visibility;
    }

    private async updateListing(): Promise<void> {
      const listed =
        config.publicRooms && this.state.phase === "lobby" && this.settings.visibility === "public";
      const host = this.seatOfGuest(this.state.hostId);
      const meta: RoomListing = {
        code: this.roomId,
        hostName: host?.name ?? "",
        presetId: this.settings.presetId,
        mapId: this.settings.mapId,
        seatsTaken: this.state.seats.filter((s) => s.connection !== "").length,
        seatCount: this.state.seats.length,
        phase: this.state.phase as RoomListing["phase"],
      };
      await this.setMatchmaking({ metadata: meta, private: !listed });
    }

    // --- persistence ------------------------------------------------------------------------

    private record(): RoomRecord | null {
      if (!this.game) return null;
      const seats: SeatRecord[] = this.state.seats.map((s) => ({
        seatId: s.seatId,
        guestId: s.guestId,
        name: s.name,
        isBot: s.isBot,
        connection: (s.connection || "bot") as Connection,
        kicked: this.kicked.has(s.seatId),
        token: s.token,
      }));
      return {
        v: 1,
        code: this.roomId,
        savedAt: Date.now(),
        hostId: this.state.hostId,
        settings: this.settings,
        seats,
        game: this.game.record(),
        mutes: Object.fromEntries([...this.chat.mutes].map(([k, v]) => [k, [...v]])),
        bans: [...this.bans],
        gameNo: this.state.gameNo,
      };
    }

    private async persist(): Promise<void> {
      if (this.closing) return;
      const record = this.record();
      if (!record) return;
      try {
        await store.save(record);
      } catch (e) {
        console.error(`Saving room ${this.roomId} failed:`, e);
      }
    }

    /** Recreates a saved game. It starts paused; players get their normal hold to come back. */
    private restore(record: RoomRecord): void {
      this.roomId = record.code;
      this.settings = record.settings;
      for (const b of record.bans) this.bans.add(b);
      for (const [viewer, muted] of Object.entries(record.mutes)) {
        for (const m of muted) this.chat.setMuted(viewer, m, true);
      }
      const state = new RoomState();
      state.code = record.code;
      state.phase = "playing";
      state.hostId = record.hostId;
      state.gameNo = record.gameNo ?? 1;
      state.endedBy = "";
      state.settings = new SettingsState();
      state.clocks = new ArraySchema<ClockState>();
      state.seats = new ArraySchema<SeatState>();
      this.setState(state);
      this.writeSettings();
      for (const [i, r] of record.seats.entries()) {
        const seat = new SeatState();
        const human = r.guestId !== "" && !r.kicked;
        Object.assign(seat, {
          seatId: r.seatId,
          guestId: r.guestId,
          name: r.name,
          isBot: r.isBot,
          ready: true,
          connection: human && r.connection !== "bot" ? "held" : "bot",
          holdEndsAt: 0,
          token: r.token ?? i,
        });
        if (r.kicked) this.kicked.add(r.seatId);
        state.seats.push(seat);
      }
      this.game = GameHost.restore(record.game, record.savedAt, this.hostOptions());
      this.autoDispose = false;
      for (const s of state.seats) if (s.connection === "held") this.startHoldTimer(s);
      this.syncClocks(this.game.clockList);
      this.updatePause();
    }
  };
}
