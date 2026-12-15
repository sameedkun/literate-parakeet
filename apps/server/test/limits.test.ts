import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@colyseus/sdk";
import { DEFAULT_CONFIG } from "../src/config";
import { Limits } from "../src/limits";
import { ESTATES_ROOM, LOBBY_ROOM, type RoomListing } from "../src/protocol";
import type { RunningServer } from "../src/server";
import { boot, newSecret, Player, sleep, TestClients } from "./helpers";

describe("Limits (unit)", () => {
  it("ignores spoofed X-Forwarded-For entries in front of the trusted proxies", () => {
    const limits = new Limits({ ...DEFAULT_CONFIG, trustedProxyHops: 2 });
    // The client sent "1.1.1.1"; Traefik appended the client it saw, nginx appended Traefik.
    expect(limits.resolveIp("172.18.0.3", "1.1.1.1, 5.5.5.5, 172.18.0.2")).toBe("5.5.5.5");
    expect(limits.resolveIp("172.18.0.3", "5.5.5.5, 172.18.0.2")).toBe("5.5.5.5");
    // Too short a chain means the request skipped the proxies: trust only the socket.
    expect(limits.resolveIp("9.9.9.9", "1.1.1.1")).toBe("9.9.9.9");
    expect(limits.resolveIp("9.9.9.9", undefined)).toBe("9.9.9.9");
  });

  it("uses the socket address when no proxy is configured", () => {
    const limits = new Limits(DEFAULT_CONFIG);
    expect(limits.resolveIp("9.9.9.9", "1.1.1.1")).toBe("9.9.9.9");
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

  it("refuses with a standard HTTP status, never one in Cloudflare's 520–526 range", async () => {
    await start({ createKey: "friends-only" });
    const res = await fetch(`http://localhost:${srv.port}/matchmake/create/${ESTATES_ROOM}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: newSecret(), name: "Ann", createKey: "wrong" }),
    });
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: string }).error).toMatch(/invite key/);
    const missing = await fetch(`http://localhost:${srv.port}/matchmake/joinById/ZZZZZZ`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: newSecret(), name: "Bob" }),
    });
    expect(missing.status).toBe(404);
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

  /** A raw matchmaking request, as a script would send it. */
  const matchmake = (method: string, body: object, headers: Record<string, string> = {}) =>
    fetch(`http://localhost:${srv.port}/matchmake/${method}/${ESTATES_ROOM}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  it("counts failed matchmaking requests, so the invite key and room codes can't be guessed fast", async () => {
    await start({ createKey: "friends-only", joinsPerMinute: 3 });
    await expect(createWith("guess-1")).rejects.toThrow(/invite key/);
    await expect(createWith("guess-2")).rejects.toThrow(/invite key/);
    const unknownRoom = await matchmake("joinById", { secret: newSecret(), name: "Eve" });
    expect(unknownRoom.status).not.toBe(429);
    // The right key is refused too now: this address used its attempts for the minute.
    await expect(createWith("friends-only")).rejects.toThrow(/Too many attempts/);
    const res = await matchmake("joinById", { secret: newSecret(), name: "Eve" });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
  });

  it("ignores a forged X-Forwarded-For when no proxy is trusted", async () => {
    await start({ joinsPerMinute: 2 });
    for (const ip of ["1.0.0.1", "1.0.0.2"])
      expect((await matchmake("joinById", {}, { "x-forwarded-for": ip })).status).not.toBe(429);
    const forged = await matchmake(
      "joinById",
      {},
      { "x-forwarded-for": "1.0.0.3", "x-real-ip": "1.0.0.3" },
    );
    expect(forged.status).toBe(429);
  });

  it("uses the address the trusted proxy appended", async () => {
    await start({ joinsPerMinute: 1, trustedProxyHops: 1 });
    // Each request arrives from a different client, as seen by the proxy.
    for (const ip of ["2.0.0.1", "2.0.0.2", "2.0.0.3"])
      expect(
        (await matchmake("joinById", {}, { "x-forwarded-for": `6.6.6.6, ${ip}` })).status,
      ).not.toBe(429);
    expect(
      (await matchmake("joinById", {}, { "x-forwarded-for": "7.7.7.7, 2.0.0.1" })).status,
    ).toBe(429);
  });

  it("counts real clients behind the proxy by their own address", async () => {
    await start({ maxConnectionsPerIp: 1, trustedProxyHops: 1 });
    const via = (ip: string) =>
      new Client(`http://localhost:${srv.port}`, { headers: { "x-forwarded-for": ip } });
    const secret = newSecret();
    const room = await via("3.0.0.1").create(ESTATES_ROOM, { secret, name: "Ann" });
    const host = new Player(room, secret, "Ann");
    clients.players.push(host);
    await host.next("room:welcome");
    const bobSecret = newSecret();
    const bob = await via("3.0.0.2").joinById(host.room.roomId, { secret: bobSecret, name: "Bob" });
    clients.players.push(new Player(bob, bobSecret, "Bob"));
    await expect(
      via("3.0.0.1").joinById(host.room.roomId, { secret: newSecret(), name: "Cy" }),
    ).rejects.toThrow(/Too many connections/);
  });

  it("counts the public room list against the connection limit", async () => {
    await start({ maxConnectionsPerIp: 2 });
    const lobby = await clients.sdk().joinOrCreate(LOBBY_ROOM, { filter: { name: "estates" } });
    await createWith();
    await expect(
      clients.sdk().joinOrCreate(LOBBY_ROOM, { filter: { name: "estates" } }),
    ).rejects.toThrow(/Too many connections/);
    await lobby.leave();
    await sleep(100);
    const again = await clients.sdk().joinOrCreate(LOBBY_ROOM, { filter: { name: "estates" } });
    await again.leave();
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
