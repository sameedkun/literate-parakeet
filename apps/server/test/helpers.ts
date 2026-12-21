import { randomBytes } from "node:crypto";
import { Client, type Room } from "@colyseus/sdk";
import { DEFAULT_CONFIG, type ServerConfig } from "../src/config";
import {
  applyPatch,
  ESTATES_ROOM,
  type GameSnapshot,
  type GameUpdate,
  type RoomStateInfo,
  type SeatInfo,
  type ServerMessages,
} from "../src/protocol";
import { startServer, type RunningServer } from "../src/server";
import { MemoryStore, type RoomStore } from "../src/store";
import * as engine from "@game/engine";
import type { estates } from "@game/engine";

/** Short durations so tests run in seconds; each test can override them. */
export const TEST_CONFIG: ServerConfig = {
  ...DEFAULT_CONFIG,
  port: 0,
  dataDir: null,
  seatHoldMs: 600,
  botDelayMs: 5,
  pausedCloseMs: 60_000,
  finishedCloseMs: 60_000,
  // Scripted players act far faster than people; the flood limit has its own test.
  maxMessagesPerSecond: 10_000,
};

export async function boot(
  overrides: Partial<ServerConfig> = {},
  store: RoomStore = new MemoryStore(),
): Promise<RunningServer> {
  return startServer({ ...TEST_CONFIG, ...overrides }, { store, exitOnShutdown: false });
}

export const newSecret = () => randomBytes(16).toString("base64url");

export function waitUntil(
  check: () => boolean,
  timeoutMs = 10_000,
  what = "condition",
): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = () => {
      if (check()) return resolve();
      if (Date.now() - started > timeoutMs)
        return reject(new Error(`Timed out waiting for ${what}`));
      setTimeout(poll, 10);
    };
    poll();
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Msg = {
  [K in keyof ServerMessages]: { type: K; payload: ServerMessages[K] };
}[keyof ServerMessages];

/**
 * A real SDK client in a room. It records every message and keeps a local copy of the game view
 * built only from the snapshot and the patches, as the web client will.
 */
export class Player {
  readonly messages: Msg[] = [];
  view: estates.EstatesView | null = null;
  seq = -1;
  you: string | null = null;
  gaps = 0;
  private nextId = 1;

  constructor(
    readonly room: Room,
    readonly secret: string,
    readonly name: string,
  ) {
    room.onMessage("*", (type, payload) => {
      const msg = { type, payload } as Msg;
      this.messages.push(msg);
      if (msg.type === "game:snapshot") this.onSnapshot(msg.payload);
      if (msg.type === "game:update") this.onUpdate(msg.payload);
    });
  }

  private onSnapshot(s: GameSnapshot) {
    this.view = s.view;
    this.seq = s.seq;
    this.you = s.you;
  }

  private onUpdate(u: GameUpdate) {
    if (!this.view || u.seq !== this.seq + 1) {
      this.gaps++;
      this.room.send("game:resync", {});
      return;
    }
    this.view = { ...applyPatch(this.view, u.patch), config: this.view.config };
    this.seq = u.seq;
  }

  get state(): RoomStateInfo {
    return this.room.state as RoomStateInfo;
  }

  last<K extends keyof ServerMessages>(type: K): ServerMessages[K] | undefined {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i] as Msg;
      if (m.type === type) return m.payload as ServerMessages[K];
    }
    return undefined;
  }

  all<K extends keyof ServerMessages>(type: K): ServerMessages[K][] {
    return this.messages.filter((m) => m.type === type).map((m) => m.payload as ServerMessages[K]);
  }

  async next<K extends keyof ServerMessages>(
    type: K,
    match: (p: ServerMessages[K]) => boolean = () => true,
    timeoutMs = 10_000,
  ): Promise<ServerMessages[K]> {
    const from = this.messages.length;
    let found: ServerMessages[K] | undefined;
    await waitUntil(
      () => {
        for (let i = from; i < this.messages.length; i++) {
          const m = this.messages[i] as Msg;
          if (m.type === type && match(m.payload as ServerMessages[K])) {
            found = m.payload as ServerMessages[K];
            return true;
          }
        }
        return false;
      },
      timeoutMs,
      `message ${type}`,
    );
    return found as ServerMessages[K];
  }

  /** The latest message of a type, waiting for one if none has arrived yet. */
  async latest<K extends keyof ServerMessages>(
    type: K,
    timeoutMs = 10_000,
  ): Promise<ServerMessages[K]> {
    await waitUntil(() => this.last(type) !== undefined, timeoutMs, `message ${type}`);
    return this.last(type) as ServerMessages[K];
  }

  /** Sends a game action and waits for its result. */
  async act(action: unknown, id = `a${this.nextId++}`): Promise<ServerMessages["game:result"]> {
    const result = this.next("game:result", (r) => r.id === id);
    this.room.send("game:action", { id, action });
    return result;
  }

  seat(name: string): SeatInfo | undefined {
    return this.state.seats.find((s) => s.name === name);
  }

  mySeat(): SeatInfo | undefined {
    return this.state.seats.find((s) => s.guestId === this.last("room:welcome")?.guestId);
  }
}

export class TestClients {
  readonly players: Player[] = [];
  constructor(readonly port: number) {}

  sdk(): Client {
    return new Client(`http://localhost:${this.port}`);
  }

  async create(name: string, settings: object = {}, secret = newSecret()): Promise<Player> {
    const room = await this.sdk().create(ESTATES_ROOM, { secret, name, settings });
    return this.track(new Player(room, secret, name));
  }

  async join(code: string, name: string, secret = newSecret()): Promise<Player> {
    const room = await this.sdk().joinById(code, { secret, name });
    return this.track(new Player(room, secret, name));
  }

  private async track(p: Player): Promise<Player> {
    this.players.push(p);
    await p.next("room:welcome");
    return p;
  }

  async closeAll(): Promise<void> {
    await Promise.all(this.players.map((p) => p.room.leave().catch(() => undefined)));
  }
}

/**
 * Plays a seat like a person would: whenever the player's own view (built from snapshot +
 * patches) gives them legal actions, it picks one with the engine's bot and sends it.
 */
export function autoplay(p: Player): () => void {
  const { estates: e } = engine;
  const memory = e.newBotMemory();
  let lastSeq = -1;
  const timer = setInterval(() => {
    if (!p.view || !p.you || p.view.result || p.seq === lastSeq) return;
    const legal = e.getLegalActions(p.view as unknown as estates.EstatesState, p.you);
    if (legal.length === 0) return;
    lastSeq = p.seq;
    const action = e.chooseAction(p.view, legal, p.you, memory);
    p.room.send("game:action", { id: `auto-${p.seq}-${Math.random()}`, action });
  }, 5);
  return () => clearInterval(timer);
}

/** Creates a room, fills it (people ready, then bots) and starts the game. */
export async function startGame(
  c: TestClients,
  opts: {
    humans: string[];
    bots?: number;
    tweaks?: object;
    preset?: string;
  },
): Promise<Player[]> {
  const seatCount = opts.humans.length + (opts.bots ?? 0);
  const host = await c.create(opts.humans[0] ?? "Host", {
    presetId: opts.preset ?? "classic",
    seatCount,
    tweaks: { randomizeTurnOrder: false, ...opts.tweaks },
  });
  const players = [host];
  for (const name of opts.humans.slice(1)) {
    const p = await c.join(host.room.roomId, name);
    p.room.send("lobby:ready", { ready: true });
    players.push(p);
  }
  await waitUntil(
    () =>
      host.state.seats.filter((s) => s.connection === "online" && (s.ready || s === host.mySeat()))
        .length === players.length,
    5000,
    "everyone ready",
  );
  for (let i = 0; i < (opts.bots ?? 0); i++) {
    host.room.send("lobby:bot", { seatId: `p${players.length + i + 1}`, add: true });
  }
  await waitUntil(() => host.state.seats.filter((s) => s.isBot).length === (opts.bots ?? 0));
  host.room.send("lobby:start", {});
  await Promise.all(players.map((p) => p.next("game:snapshot")));
  return players;
}
