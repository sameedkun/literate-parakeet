import { LOBBY_ROOM, type RoomListing } from "../src/protocol";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/server";
import { boot, newSecret, type Player, sleep, TestClients, waitUntil } from "./helpers";

let srv: RunningServer;
let clients: TestClients;

beforeEach(async () => {
  srv = await boot();
  clients = new TestClients(srv.port);
});
afterEach(async () => {
  await clients.closeAll();
  await srv.shutdown();
});

const seatsOnline = (p: Player) => p.state.seats.filter((s) => s.connection === "online").length;

describe("lobby", () => {
  it("lets the host set up the room and start once everyone is ready", async () => {
    const host = await clients.create("Ann", { seatCount: 3 });
    const bob = await clients.join(host.room.roomId, "Bob");
    await waitUntil(() => seatsOnline(host) === 2);

    // Only the host changes settings; bad settings are refused.
    bob.room.send("lobby:update", { presetId: "quick" });
    expect((await bob.next("room:error")).code).toBe("NOT_HOST");
    host.room.send("lobby:update", { presetId: "nope" });
    expect((await host.next("room:error")).code).toBe("INVALID_SETTINGS");
    host.room.send("lobby:update", { presetId: "quick", tweaks: { startingCash: -5 } });
    expect((await host.next("room:error")).code).toBe("INVALID_SETTINGS");
    host.room.send("lobby:update", { presetId: "quick", tweaks: { turnLimit: 5 } });
    await waitUntil(() => bob.state.settings.presetId === "quick");
    expect(JSON.parse(bob.state.settings.tweaks)).toEqual({ turnLimit: 5 });

    host.room.send("lobby:bot", { seatId: "p3", add: true });
    await waitUntil(() => host.state.seats[2]?.isBot === true);

    host.room.send("lobby:start", {});
    expect((await host.next("room:error")).code).toBe("NOT_READY");

    bob.room.send("lobby:name", { name: "  Bobby\u0000  " });
    bob.room.send("lobby:ready", { ready: true });
    await waitUntil(() => host.state.seats[1]?.ready === true);
    expect(host.state.seats[1]!.name).toBe("Bobby");

    host.room.send("lobby:start", {});
    const [a, b] = await Promise.all([host.next("game:snapshot"), bob.next("game:snapshot")]);
    expect(a.you).toBe("p1");
    expect(b.you).toBe("p2");
    expect(a.view.players.map((p) => p.name).sort()).toEqual(["Ali", "Ann", "Bobby"].sort());
    expect(a.view.config.rules.turnLimit).toBe(5);
    expect(a.view.config.rules.timers.turnSeconds).toBe(90); // online timers by default
    await waitUntil(() => host.state.phase === "playing");

    // A started game takes nobody new.
    await expect(clients.join(host.room.roomId, "Late")).rejects.toThrow(/already started/);
  });

  it("refuses bad guests and full rooms", async () => {
    const host = await clients.create("Ann", { seatCount: 2 });
    const code = host.room.roomId;
    await expect(clients.sdk().joinById(code, { secret: "short", name: "X" })).rejects.toThrow(
      /secret/,
    );
    await expect(
      clients.sdk().joinById(code, { secret: newSecret(), name: "   " }),
    ).rejects.toThrow(/name/);
    await clients.join(code, "Bob");
    await expect(clients.join(code, "Cat")).rejects.toThrow(/full/);
  });

  it("lists public rooms in the lobby until they start", async () => {
    const lobby = await clients.sdk().joinOrCreate(LOBBY_ROOM, { filter: { name: "estates" } });
    type Listed = { roomId: string; metadata: RoomListing };
    let rooms: Listed[] = [];
    lobby.onMessage("rooms", (list: Listed[]) => (rooms = list));
    lobby.onMessage("+", ([id, room]: [string, Listed]) => {
      rooms = rooms.filter((r) => r.roomId !== id).concat(room);
    });
    lobby.onMessage("-", (id: string) => (rooms = rooms.filter((r) => r.roomId !== id)));

    const priv = await clients.create("Private");
    const pub = await clients.create("Public", { visibility: "public", seatCount: 2 });
    await waitUntil(() => rooms.some((r) => r.roomId === pub.room.roomId), 5000, "public listing");
    const listed = rooms.find((r) => r.roomId === pub.room.roomId);
    expect(listed?.metadata).toMatchObject({
      hostName: "Public",
      seatsTaken: 1,
      seatCount: 2,
      phase: "lobby",
    });
    await sleep(100);
    expect(rooms.some((r) => r.roomId === priv.room.roomId)).toBe(false);

    pub.room.send("lobby:bot", { seatId: "p2", add: true });
    pub.room.send("lobby:start", {});
    await waitUntil(() => !rooms.some((r) => r.roomId === pub.room.roomId), 5000, "unlisting");
    await lobby.leave();
  });

  it("passes the host on when the host leaves, and frees a dropped seat after the hold", async () => {
    const host = await clients.create("Ann");
    const bob = await clients.join(host.room.roomId, "Bob");
    const cat = await clients.join(host.room.roomId, "Cat");
    await waitUntil(() => seatsOnline(bob) === 3);
    await host.room.leave();
    await waitUntil(() => bob.state.hostId === bob.last("room:welcome")?.guestId, 5000, "new host");

    cat.room.reconnection.enabled = false;
    await cat.room.leave(false); // network drop
    await waitUntil(() => bob.state.seats.some((s) => s.connection === "held"), 5000, "held");
    await waitUntil(
      () => seatsOnline(bob) === 1 && !bob.state.seats.some((s) => s.connection === "held"),
      5000,
      "freed",
    );
  });

  it("a second tab with the same secret takes over the seat", async () => {
    const host = await clients.create("Ann");
    const again = await clients.join(host.room.roomId, "Ann", host.secret);
    await waitUntil(() => host.room.connection.isOpen === false, 5000, "old tab closed");
    expect(again.state.seats.filter((s) => s.connection !== "").length).toBe(1);
    expect(again.last("room:welcome")?.guestId).toBe(host.last("room:welcome")?.guestId);
  });

  it("disconnects a client that floods the server with messages", async () => {
    await srv.shutdown();
    srv = await boot({ maxMessagesPerSecond: 20 });
    clients = new TestClients(srv.port);
    const host = await clients.create("Ann");
    host.room.reconnection.enabled = false;
    let left = false;
    host.room.onLeave(() => (left = true));
    for (let i = 0; i < 200; i++) host.room.send("lobby:ready", { ready: i % 2 === 0 });
    await waitUntil(() => left, 5000, "flooder disconnected");
  });
});
