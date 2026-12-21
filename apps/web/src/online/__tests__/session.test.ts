import type { Client } from "@colyseus/sdk";
import { estates } from "@game/engine";
import { CloseCode } from "@colyseus/sdk";
import {
  CLOSE_KICKED,
  CLOSE_REPLACED,
  CLOSE_ROOM_CLOSED,
  type RoomStateInfo,
} from "@game/server/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFailure, isInviteKeyFailure, OnlineSession } from "../session";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

type Handler = (payload: unknown) => void;

/** Just enough of an SDK room: handlers can be triggered from the test. */
class FakeRoom {
  readonly sent: { type: string; payload: unknown }[] = [];
  readonly handlers = new Map<string, Handler>();
  private stateCb: ((s: { toJSON(): unknown }) => void) | null = null;
  private dropCb: (() => void) | null = null;
  private reconnectCb: (() => void) | null = null;
  private leaveCb: ((code: number) => void) | null = null;
  left = false;

  constructor(readonly roomId: string) {}

  onMessage(type: string, cb: Handler) {
    this.handlers.set(type, cb);
    return () => this.handlers.delete(type);
  }
  onStateChange(cb: (s: { toJSON(): unknown }) => void) {
    this.stateCb = cb;
  }
  onDrop(cb: () => void) {
    this.dropCb = cb;
  }
  onReconnect(cb: () => void) {
    this.reconnectCb = cb;
  }
  onLeave(cb: (code: number) => void) {
    this.leaveCb = cb;
  }
  send(type: string, payload: unknown) {
    this.sent.push({ type, payload });
  }
  async leave() {
    this.left = true;
    return 4000;
  }

  // --- from the "server" ---
  message(type: string, payload: unknown) {
    this.handlers.get(type)?.(payload);
  }
  state(s: RoomStateInfo) {
    this.stateCb?.({ toJSON: () => s });
  }
  drop() {
    this.dropCb?.();
  }
  reconnect() {
    this.reconnectCb?.();
  }
  close(code: number) {
    this.leaveCb?.(code);
  }
}

class FakeClient {
  readonly rooms: FakeRoom[] = [];
  /** Errors to throw on the next joins, in order. */
  readonly failures: Error[] = [];
  joins = 0;

  async joinById(code: string): Promise<FakeRoom> {
    this.joins += 1;
    const failure = this.failures.shift();
    if (failure) throw failure;
    const room = new FakeRoom(code);
    this.rooms.push(room);
    return room;
  }

  /** The options of the last create, as sent to the server. */
  createOptions: Record<string, unknown> | null = null;

  async create(_name: string, options: Record<string, unknown>): Promise<FakeRoom> {
    this.createOptions = options;
    const failure = this.failures.shift();
    if (failure) throw failure;
    const room = new FakeRoom("NEWRM2");
    this.rooms.push(room);
    return room;
  }

  get last(): FakeRoom {
    return this.rooms.at(-1)!;
  }
}

const roomState = (): RoomStateInfo => ({
  code: "K7QM2D",
  phase: "lobby",
  hostId: "g1",
  settings: {
    presetId: "classic",
    mapId: "classic",
    tweaks: "{}",
    seatCount: 4,
    visibility: "private",
  },
  seats: [],
  clocks: [],
  paused: false,
});

async function joined(client = new FakeClient()) {
  const session = new OnlineSession("K7QM2D", "Ann", client as unknown as Client);
  await session.join();
  return { session, client, room: client.last };
}

function view() {
  const config = estates.configFromPreset("classic", {
    mapId: "classic",
    tweaks: { randomizeTurnOrder: false },
  });
  const created = estates.setup({
    config,
    seed: "s",
    seats: [
      { id: "p1", name: "Ann", isBot: false },
      { id: "p2", name: "Ali", isBot: true },
    ],
  });
  if (!created.ok) throw new Error("setup");
  return estates.playerView(created.value, null);
}

describe("online session", () => {
  it("joins and keeps the room, the welcome and the chat", async () => {
    const { session, room } = await joined();
    expect(session.getSnapshot().status).toBe("joined");
    room.state(roomState());
    room.message("room:welcome", { guestId: "g1", seatId: "p1", serverNow: Date.now() + 5000 });
    room.message("chat:history", [{ id: 1, guestId: "g2", name: "Bob", text: "hi", at: 1 }]);
    room.message("chat:message", { id: 2, guestId: "g1", name: "Ann", text: "hello", at: 2 });
    const v = session.getSnapshot();
    expect(v.room?.code).toBe("K7QM2D");
    expect(v.guestId).toBe("g1");
    expect(v.clockOffset).toBeGreaterThanOrEqual(4900);
    expect(v.chat.map((m) => m.text)).toEqual(["hi", "hello"]);
  });

  it("starts the game from a snapshot, applies updates and asks for a snapshot after a gap", async () => {
    const { session, room } = await joined();
    room.message("game:snapshot", { seq: 0, view: view(), you: "p1", serverNow: Date.now() });
    const game = session.getSnapshot().game;
    expect(game?.player).toBe("p1");
    room.message("game:update", { seq: 2, events: [], patch: [] });
    expect(room.sent).toContainEqual({ type: "game:resync", payload: {} });
    // A rejoin's snapshot for the same player keeps the same store.
    room.message("game:snapshot", { seq: 2, view: view(), you: "p1", serverNow: Date.now() });
    expect(session.getSnapshot().game).toBe(game);
    expect(game?.sequence).toBe(2);
  });

  it("back in the lobby drops the old game; a rematch's snapshot starts a new game with its pieces", async () => {
    const { session, room } = await joined();
    room.state({ ...roomState(), phase: "playing", gameNo: 1 });
    room.message("game:snapshot", { seq: 5, view: view(), you: "p1", serverNow: 0, gameNo: 1 });
    const first = session.getSnapshot().game;
    expect(first?.gameNo).toBe(1);
    room.state({ ...roomState(), phase: "lobby", gameNo: 1 });
    expect(session.getSnapshot().game).toBeNull();

    // A rematch can go from the results straight to the new game's snapshot.
    room.message("game:snapshot", { seq: 5, view: view(), you: "p1", serverNow: 0, gameNo: 1 });
    const again = session.getSnapshot().game;
    room.message("game:snapshot", {
      seq: 0,
      view: view(),
      you: "p1",
      serverNow: 0,
      gameNo: 2,
      tokens: { p1: 6, p2: 2 },
    });
    const next = session.getSnapshot().game;
    expect(next).not.toBe(again);
    expect(next?.gameNo).toBe(2);
    expect(next?.getSnapshot().tokens).toEqual({ p1: 6, p2: 2 });
  });

  it("quitting resigns, waits for the server's answer, then leaves", async () => {
    const { session, room } = await joined();
    room.message("game:snapshot", { seq: 0, view: view(), you: "p1", serverNow: 0 });
    const quitting = session.quit();
    const sent = room.sent.find((m) => m.type === "game:action") as {
      payload: { id: string; action: unknown };
    };
    expect(sent.payload.action).toEqual({ type: "resign" });
    expect(room.left).toBe(false);
    room.message("game:result", { id: sent.payload.id, ok: true });
    await quitting;
    expect(room.left).toBe(true);
  });

  it("sends moves with ids and shows refusals in words for a while", async () => {
    const { session, room } = await joined();
    room.message("game:snapshot", { seq: 0, view: view(), you: "p1", serverNow: Date.now() });
    const game = session.getSnapshot().game!;
    game.start();
    vi.runOnlyPendingTimers();
    game.act({ type: "roll" });
    const sent = room.sent.find((m) => m.type === "game:action")?.payload as { id: string };
    expect(sent.id).toEqual(expect.any(String));
    room.message("game:result", {
      id: sent.id,
      ok: false,
      error: { code: "NOT_YOUR_TURN", message: "x" },
    });
    expect(session.getSnapshot().notice?.text).toBe("It isn't your turn.");
    room.message("room:error", { code: "CHAT_RATE_LIMIT", message: "You're sending too fast" });
    expect(session.getSnapshot().notice?.text).toBe("You're sending too fast");
    vi.advanceTimersByTime(6000);
    expect(session.getSnapshot().notice).toBeNull();
  });

  it("mutes: tells the server and hides what they said", async () => {
    const { session, room } = await joined();
    room.message("chat:history", [
      { id: 1, guestId: "g2", name: "Bob", text: "spam", at: 1 },
      { id: 2, guestId: "g3", name: "Cy", text: "hi", at: 2 },
    ]);
    session.setMuted("g2", true);
    expect(room.sent).toContainEqual({
      type: "chat:mute",
      payload: { guestId: "g2", muted: true },
    });
    expect(session.getSnapshot().muted).toEqual(["g2"]);
    expect(session.getSnapshot().chat.map((m) => m.text)).toEqual(["hi"]);
    session.setMuted("g2", false);
    expect(session.getSnapshot().muted).toEqual([]);
  });

  it("knows when it was kicked or replaced by another tab", async () => {
    const a = await joined();
    a.room.message("room:kicked", {});
    a.room.close(CLOSE_KICKED);
    expect(a.session.getSnapshot().status).toBe("kicked");

    const b = await joined();
    b.room.close(CLOSE_REPLACED);
    expect(b.session.getSnapshot().status).toBe("replaced");
    b.session.retry();
    await vi.waitFor(() => expect(b.session.getSnapshot().status).toBe("joined"));
    expect(b.client.joins).toBe(2);
  });

  it("knows it was kicked from the close code alone, which isn't one of Colyseus' own", async () => {
    const ours = [CLOSE_KICKED, CLOSE_REPLACED, CLOSE_ROOM_CLOSED];
    for (const code of ours) expect(Object.values(CloseCode)).not.toContain(code);
    const { session, room } = await joined();
    room.close(CLOSE_KICKED);
    expect(session.getSnapshot().status).toBe("kicked");
  });

  it("shows a short drop as reconnecting, then joined again", async () => {
    const { session, room } = await joined();
    room.drop();
    expect(session.getSnapshot().status).toBe("reconnecting");
    room.reconnect();
    expect(session.getSnapshot().status).toBe("joined");
  });

  it("rejoins by code after the connection is lost (a server restart), and gives up in time", async () => {
    const { session, client, room } = await joined();
    client.failures.push(new Error("Failed to fetch"), new Error("Failed to fetch"));
    room.close(4001);
    expect(session.getSnapshot().status).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(1000); // fails
    await vi.advanceTimersByTimeAsync(2000); // fails
    await vi.advanceTimersByTimeAsync(4000); // joins
    expect(session.getSnapshot().status).toBe("joined");
    expect(client.joins).toBe(4);

    for (let i = 0; i < 20; i++) client.failures.push(new Error("Failed to fetch"));
    client.last.close(1006);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(session.getSnapshot().status).toBe("lost");
    expect(session.getSnapshot().failure).toMatch(/Can't reach the game server/);
  });

  it("says why a join was refused", async () => {
    const client = new FakeClient();
    client.failures.push(new Error("This game has already started"));
    const s1 = new OnlineSession("K7QM2D", "Ann", client as unknown as Client);
    await s1.join();
    expect(s1.getSnapshot()).toMatchObject({
      status: "failed",
      failure: "This game has already started",
    });
    client.failures.push(new Error('room "ZZZZZZ" not found'));
    const s2 = new OnlineSession("ZZZZZZ", "Ann", client as unknown as Client);
    await s2.join();
    expect(s2.getSnapshot().failure).toMatch(/no room with the code ZZZZZZ/);
  });

  it("leaves on purpose without trying to come back", async () => {
    const { session, room } = await joined();
    await session.leave();
    expect(room.left).toBe(true);
    room.close(4000);
    expect(session.getSnapshot().status).toBe("joined"); // disposed: nothing changes any more
  });

  it("sends the invite key only when there is one, and says when it is missing or wrong", async () => {
    const client = new FakeClient();
    const as = client as unknown as Client;
    await OnlineSession.create("Ann", {}, { client: as });
    expect(client.createOptions).not.toHaveProperty("createKey");
    await OnlineSession.create("Ann", {}, { client: as, inviteKey: "  sesame " });
    expect(client.createOptions).toMatchObject({ createKey: "sesame", name: "Ann" });

    const refusal = new Error("An invite key is needed to create a room");
    client.failures.push(refusal);
    await expect(OnlineSession.create("Ann", {}, { client: as, inviteKey: "nope" })).rejects.toBe(
      refusal,
    );
    expect(isInviteKeyFailure(refusal)).toBe(true);
    expect(createFailure(refusal, true)).toMatch(/invite key isn't right/);
    expect(createFailure(refusal, false)).toMatch(/needs an invite key/);
    const full = new Error("The server is full, try again later");
    expect(isInviteKeyFailure(full)).toBe(false);
    expect(createFailure(full, true)).toBe("The server is full, try again later");
    // A rate limit isn't a lost connection ("connections" used to read as one).
    expect(createFailure(new Error("Too many connections"), false)).toBe("Too many connections");
  });
});
