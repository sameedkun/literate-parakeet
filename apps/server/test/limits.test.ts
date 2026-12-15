import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@colyseus/sdk";
import { DEFAULT_CONFIG } from "../src/config";
import { Limits } from "../src/limits";
import { ESTATES_ROOM, LOBBY_ROOM, type RoomListing } from "../src/protocol";
import type { RunningServer } from "../src/server";
import { boot, newSecret, Player, sleep, TestClients } from "./helpers";

describe("Limits (unit)", () => {
  const ctx = (xff: string | null, ip = "9.9.9.9") => ({
    ip,
    headers: new Headers(xff === null ? {} : { "x-forwarded-for": xff }),
  });

  it("ignores spoofed X-Forwarded-For entries in front of the trusted proxies", () => {
    const limits = new Limits({ ...DEFAULT_CONFIG, trustedProxyHops: 2 });
    // The client sent "1.1.1.1"; Traefik appended the client it saw, nginx appended Traefik.
    expect(limits.clientIp(ctx("1.1.1.1, 5.5.5.5, 172.18.0.2"))).toBe("5.5.5.5");
    expect(limits.clientIp(ctx(null))).toBe("9.9.9.9");
  });

  it("uses the resolved address when no proxy is configured", () => {
    const limits = new Limits(DEFAULT_CONFIG);
    expect(limits.clientIp(ctx("1.1.1.1"))).toBe("9.9.9.9");
  });

  it("limits attempts per minute and frees them after", () => {
    let now = 0;
    const limits = new Limits({ ...DEFAULT_CONFIG, joinsPerMinute: 2 }, () => now);
    limits.checkAttempt("a");
    limits.checkAttempt("a");
    expect(() => limits.checkAttempt("a")).toThrow(/Too many attempts/);
    limits.checkAttempt("b");
    now = 61_000;
    limits.checkAttempt("a");
  });

  it("counts connections once per session", () => {
    const limits = new Limits({ ...DEFAULT_CONFIG, maxConnectionsPerIp: 1 });
    limits.connect("s1", "a");
    expect(() => limits.connect("s2", "a")).toThrow(/Too many connections/);
    limits.disconnect("s1");
    limits.disconnect("s1");
    limits.connect("s2", "a");
  });
});

describe("limits (real clients)", () => {
  let srv: RunningServer;
  let clients: TestClients;
  const start = async (overrides: Parameters<typeof boot>[0]) => {
    srv = await boot(overrides);
    clients = new TestClients(srv.port);
  };
  afterEach(async () => {
    await clients.closeAll();
    await srv.shutdown();
  });

  const createWith = async (createKey?: string, secret = newSecret()): Promise<Player> => {
    const room = await new Client(`http://localhost:${srv.port}`).create(ESTATES_ROOM, {
      secret,
      name: "Ann",
      ...(createKey === undefined ? {} : { createKey }),
    });
    const p = new Player(room, secret, "Ann");
    clients.players.push(p);
    await p.next("room:welcome");
    return p;
  };

  it("needs the invite key to create a room, but not to join one", async () => {
    await start({ createKey: "friends-only" });
    await expect(createWith()).rejects.toThrow(/invite key/);
    await expect(createWith("wrong")).rejects.toThrow(/invite key/);
    const host = await createWith("friends-only");
    const guest = await clients.join(host.room.roomId, "Bob");
    expect(guest.room.roomId).toBe(host.room.roomId);
  });

  it("caps the rooms one guest has open, and frees the slot when a room closes", async () => {
    await start({ maxRoomsPerGuest: 1 });
    const secret = newSecret();
    const first = await createWith(undefined, secret);
    await expect(createWith(undefined, secret)).rejects.toThrow(/too many open rooms/);
    await first.room.leave();
    await sleep(100);
    await createWith(undefined, secret);
  });

  it("caps the rooms on the whole server", async () => {
    await start({ maxRooms: 1 });
    await createWith();
    await expect(createWith()).rejects.toThrow(/server is full/);
  });

  it("limits join attempts per address", async () => {
    await start({ joinsPerMinute: 2 });
    const host = await createWith(); // attempt 1
    await clients.join(host.room.roomId, "Bob"); // attempt 2
    await expect(clients.join(host.room.roomId, "Cy")).rejects.toThrow(/Too many attempts/);
  });

  it("limits live connections per address", async () => {
    await start({ maxConnectionsPerIp: 2 });
    const host = await createWith();
    await clients.join(host.room.roomId, "Bob");
    await expect(clients.join(host.room.roomId, "Cy")).rejects.toThrow(/Too many connections/);
  });

  it("never lists rooms publicly when PUBLIC_ROOMS is off", async () => {
    await start({ publicRooms: false });
    const lobby = await clients.sdk().joinOrCreate(LOBBY_ROOM, { filter: { name: "estates" } });
    type Listed = { roomId: string; metadata: RoomListing };
    let rooms: Listed[] = [];
    lobby.onMessage("rooms", (list: Listed[]) => (rooms = list));
    lobby.onMessage("+", ([id, room]: [string, Listed]) => {
      rooms = rooms.filter((r) => r.roomId !== id).concat(room);
    });
    const host = await clients.create("Ann", { visibility: "public" });
    await sleep(400);
    expect(rooms.map((r) => r.roomId)).not.toContain(host.room.roomId);
    // The room itself still works by code.
    await clients.join(host.room.roomId, "Bob");
    await lobby.leave();
  });
});
