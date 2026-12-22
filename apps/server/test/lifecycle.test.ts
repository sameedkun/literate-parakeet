/**
 * Room lifecycle with real SDK clients: pausing when no person is connected, leaving vs quitting,
 * the host's controls (end the game, back to the lobby, rematch), host hand-over, pieces, and the
 * server info the client reads before creating a room.
 */
import { matchMaker } from "@colyseus/core";
import { afterEach, describe, expect, it } from "vitest";
import { readBuildInfo } from "../../../scripts/build-info";
import type { GameHost } from "../src/host/GameHost";
import type { RoomStateInfo, ServerInfo } from "../src/protocol";
import type { RunningServer } from "../src/server";
import type { MemoryStore } from "../src/store";
import { autoplay, boot, type Player, sleep, startGame, TestClients, waitUntil } from "./helpers";

let srv: RunningServer | null = null;
let clients: TestClients | null = null;
const stops: (() => void)[] = [];

afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  await clients?.closeAll();
  await srv?.shutdown();
  srv = null;
  clients = null;
});

type ServerRoom = { state: RoomStateInfo; game: GameHost | null };
const serverRoom = (code: string) => matchMaker.getLocalRoomById(code) as unknown as ServerRoom;
const roomGone = (code: string) => matchMaker.getLocalRoomById(code) === undefined;

/** The network goes away: no goodbye, no automatic reconnection. */
async function drop(p: Player): Promise<void> {
  p.room.reconnection.enabled = false;
  await p.room.leave(false);
}

describe("room lifecycle", () => {
  it("all people leave: the game pauses at once, no bot acts, and the room closes after PAUSED_CLOSE_MINUTES", async () => {
    srv = await boot({ pausedCloseMs: 1500 });
    clients = new TestClients(srv.port);
    const [ann, bob] = (await startGame(clients, { humans: ["Ann", "Bob"], bots: 2 })) as [
      Player,
      Player,
    ];
    const code = ann.room.roomId;
    stops.push(autoplay(ann), autoplay(bob));
    await waitUntil(() => serverRoom(code).game!.seq >= 4, 10_000, "a few moves");
    for (const stop of stops.splice(0)) stop();

    await ann.room.leave(); // "Leave game": on purpose
    await waitUntil(() =>
      serverRoom(code).state.seats.some((s) => s.connection === "bot" && s.guestId !== ""),
    );
    expect(serverRoom(code).state.paused).toBe(false); // Bob is still here
    await bob.room.leave();
    await waitUntil(() => serverRoom(code).state.paused, 2000, "paused");
    const seq = serverRoom(code).game!.seq;
    await sleep(800); // bots act every 5 ms in tests
    expect(serverRoom(code).game!.seq).toBe(seq);
    // The paused game is saved as it stands, so a restart can bring it back.
    await waitUntil(
      () =>
        (srv!.store as MemoryStore).records.get(code)?.game.log.length ===
        serverRoom(code).game!.record().log.length,
    );
    await waitUntil(() => roomGone(code), 3000, "room closed");
    expect((srv.store as MemoryStore).records.has(code)).toBe(false);
  });

  it("all people drop: paused while their seats are held and after bots take them; a returning player resumes it", async () => {
    srv = await boot({ seatHoldMs: 300, pausedCloseMs: 60_000 });
    clients = new TestClients(srv.port);
    const [ann, bob] = (await startGame(clients, { humans: ["Ann", "Bob"], bots: 1 })) as [
      Player,
      Player,
    ];
    const code = ann.room.roomId;
    await drop(ann);
    await drop(bob);
    await waitUntil(() => serverRoom(code).state.paused, 2000, "paused");
    const seq = serverRoom(code).game!.seq;
    await waitUntil(
      () => serverRoom(code).state.seats.every((s) => s.connection === "bot"),
      3000,
      "bots took the seats",
    );
    await sleep(500);
    expect(serverRoom(code).game!.seq).toBe(seq);
    expect(serverRoom(code).state.paused).toBe(true);

    const back = await clients.join(code, "Bob", bob.secret);
    await waitUntil(() => back.state.paused === false, 3000, "resumed");
    expect(back.mySeat()?.connection).toBe("online");
    // The bots play on around Bob. (Their moves can arrive before this line runs, so check the
    // game moved on rather than wait for a fresh update.)
    await waitUntil(() => serverRoom(code).game!.seq > seq, 5000, "the game going on");
    await waitUntil(() => back.seq === serverRoom(code).game!.seq, 5000, "Bob in sync");
  });

  it("leave game: a bot plays the seat and the player can take it back; quit: the player resigns", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [ann, bob, cat] = (await startGame(clients, { humans: ["Ann", "Bob", "Cat"] })) as [
      Player,
      Player,
      Player,
    ];
    const code = ann.room.roomId;
    const seatOf = (name: string) => ann.state.seats.find((s) => s.name === name);

    await bob.room.leave();
    await waitUntil(() => seatOf("Bob")?.connection === "bot", 2000, "bot plays Bob");
    const back = await clients.join(code, "Bob", bob.secret);
    expect((await back.latest("game:snapshot")).you).toBe(bob.you);
    await waitUntil(() => seatOf("Bob")?.connection === "online", 2000, "Bob back");

    // Quit = resign, then leave.
    expect((await cat.act({ type: "resign" })).ok).toBe(true);
    await cat.room.leave();
    await waitUntil(() => ann.view?.players.find((p) => p.id === cat.you)?.status === "bankrupt");
    expect(ann.state.phase).toBe("playing");
  });

  it("the host ends the game for everyone: standings, marked as ended by the host; others can't", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [ann, bob] = (await startGame(clients, { humans: ["Ann", "Bob"], bots: 1 })) as [
      Player,
      Player,
    ];
    bob.room.send("room:end", {});
    expect((await bob.next("room:error")).code).toBe("NOT_HOST");

    ann.room.send("room:end", {});
    await waitUntil(() => !!bob.view?.result && bob.state.phase === "finished", 3000, "ended");
    expect(bob.state.endedBy).toBe("host");
    expect(bob.view?.result?.ranking).toHaveLength(3);
    expect(bob.last("game:update")?.stats?.ranking).toHaveLength(3);
  });

  it("back to the lobby: players who stayed and the bots keep their seats, settings change, a new game starts", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [ann, bob, cat] = (await startGame(clients, {
      humans: ["Ann", "Bob", "Cat"],
      bots: 1,
    })) as [Player, Player, Player];
    const code = ann.room.roomId;
    ann.room.send("room:end", {});
    await waitUntil(() => ann.state.phase === "finished");
    await cat.room.leave(); // Cat goes home from the results

    ann.room.send("room:lobby", {});
    await waitUntil(() => bob.state.phase === "lobby", 2000, "lobby");
    const taken = ann.state.seats.filter((s) => s.connection !== "");
    expect(taken.map((s) => s.name).sort()).toEqual(["Ali", "Ann", "Bob"]);
    expect(ann.state.seats).toHaveLength(4); // the room's seat count again
    expect(bob.mySeat()?.ready).toBe(false);
    expect(ann.state.endedBy).toBe("");

    ann.room.send("lobby:update", { mapId: "pakistan" });
    await waitUntil(() => bob.state.settings.mapId === "pakistan");
    // Someone new can join the lobby now.
    const dan = await clients.join(code, "Dan");
    bob.room.send("lobby:ready", { ready: true });
    dan.room.send("lobby:ready", { ready: true });
    await waitUntil(() => ann.state.seats.filter((s) => s.ready).length === 3);
    const before = bob.all("game:snapshot").length;
    ann.room.send("lobby:start", {});
    await waitUntil(() => bob.all("game:snapshot").length > before, 3000, "new game");
    const snap = bob.last("game:snapshot")!;
    expect(snap.gameNo).toBe(2);
    expect(snap.seq).toBe(0);
    expect(snap.view.config.map.id).toBe("pakistan");
    expect(snap.view.players.map((p) => p.name)).toEqual(["Ann", "Bob", "Ali", "Dan"]);
  });

  it("rematch: the same players start a new game straight away; it needs two players", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [ann, bob] = (await startGame(clients, { humans: ["Ann", "Bob"] })) as [Player, Player];
    ann.room.send("room:end", {});
    await waitUntil(() => bob.state.phase === "finished");
    bob.room.send("room:rematch", {});
    expect((await bob.next("room:error")).code).toBe("NOT_HOST");

    const before = bob.all("game:snapshot").length;
    ann.room.send("room:rematch", {});
    await waitUntil(() => bob.all("game:snapshot").length > before, 3000, "rematch");
    await waitUntil(() => bob.state.phase === "playing", 2000, "playing");
    expect(bob.last("game:snapshot")!.gameNo).toBe(2);
    expect(bob.view?.result).toBeNull();

    // Alone after a game, a rematch can't start: Ann stays in the lobby.
    ann.room.send("room:end", {});
    await waitUntil(() => ann.state.phase === "finished");
    await bob.room.leave();
    await waitUntil(() => ann.state.seats.find((s) => s.name === "Bob")?.connection === "bot");
    ann.room.send("room:rematch", {});
    expect((await ann.next("room:error")).code).toBe("NOT_READY");
    await waitUntil(() => ann.state.phase === "lobby", 2000, "lobby");
  });

  it("the host passes to the next person when the host leaves, in a game and in the lobby", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [ann, bob, cat] = (await startGame(clients, { humans: ["Ann", "Bob", "Cat"] })) as [
      Player,
      Player,
      Player,
    ];
    const guest = (p: Player) => p.last("room:welcome")!.guestId;
    expect(bob.state.hostId).toBe(guest(ann));
    await ann.room.leave();
    await waitUntil(() => bob.state.hostId === guest(bob), 2000, "Bob hosts");
    bob.room.send("room:end", {});
    await waitUntil(() => cat.state.phase === "finished");
    bob.room.send("room:lobby", {});
    await waitUntil(() => cat.state.phase === "lobby");
    await bob.room.leave();
    await waitUntil(() => cat.state.hostId === guest(cat), 2000, "Cat hosts");
  });

  it("a finished room closes once everyone has left", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [ann, bob] = (await startGame(clients, { humans: ["Ann", "Bob"] })) as [Player, Player];
    const code = ann.room.roomId;
    ann.room.send("room:end", {});
    await waitUntil(() => bob.state.phase === "finished");
    await ann.room.leave();
    expect(roomGone(code)).toBe(false);
    await bob.room.leave();
    await waitUntil(() => roomGone(code), 4000, "room closed");
  });

  it("pieces: each seat gets a free one, a free one can be picked, a taken one can't; the game gets them", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const ann = await clients.create("Ann", { seatCount: 3 });
    const bob = await clients.join(ann.room.roomId, "Bob");
    await waitUntil(() => ann.state.seats.filter((s) => s.connection === "online").length === 2);
    expect(ann.mySeat()?.token).toBe(0);
    expect(bob.mySeat()?.token).toBe(1);

    bob.room.send("lobby:token", { token: 0 });
    expect((await bob.next("room:error")).code).toBe("SEAT_TAKEN");
    bob.room.send("lobby:token", { token: 5 });
    await waitUntil(() => ann.seat("Bob")?.token === 5);
    ann.room.send("lobby:bot", { seatId: "p3", add: true });
    await waitUntil(() => ann.state.seats[2]?.isBot === true);
    expect(ann.state.seats[2]?.token).toBe(1); // the first free one

    bob.room.send("lobby:name", { name: "Bobby" });
    await waitUntil(() => ann.state.seats[1]?.name === "Bobby", 2000, "renamed");

    bob.room.send("lobby:ready", { ready: true });
    await waitUntil(() => ann.seat("Bobby")?.ready === true);
    ann.room.send("lobby:start", {});
    const snap = await bob.latest("game:snapshot");
    expect(snap.tokens).toEqual({ p1: 0, p2: 5, p3: 1 });
    expect(snap.view.players.find((p) => p.id === "p2")?.name).toBe("Bobby");
  });

  it("GET /health reports the version and commit", async () => {
    srv = await boot();
    const res = await fetch(`http://localhost:${srv.port}/health`);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toEqual({ ok: true, ...readBuildInfo() });
  });

  it("GET /info says whether creating a room needs the invite key", async () => {
    srv = await boot({ createKey: "abc123" });
    const res = await fetch(`http://localhost:${srv.port}/info`);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect((await res.json()) as ServerInfo).toEqual({ createKeyRequired: true });
    await srv.shutdown();
    srv = await boot({ createKey: null });
    const open = await fetch(`http://localhost:${srv.port}/info`);
    expect((await open.json()) as ServerInfo).toEqual({ createKeyRequired: false });
  });
});
