import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CloseCode, matchMaker } from "@colyseus/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameHost } from "../src/host/GameHost";
import type { RoomStateInfo } from "../src/protocol";
import type { RunningServer } from "../src/server";
import { FileStore, type MemoryStore } from "../src/store";
import { autoplay, boot, type Player, sleep, TestClients, waitUntil } from "./helpers";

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

/** Server-side room, for checks the protocol doesn't expose (paused game, seq). */
const serverRoom = (code: string) =>
  matchMaker.getLocalRoomById(code) as unknown as { state: RoomStateInfo; game: GameHost };

async function startGame(opts: {
  humans: string[];
  bots?: number;
  tweaks?: object;
  preset?: string;
}): Promise<Player[]> {
  const c = clients as TestClients;
  const seatCount = opts.humans.length + (opts.bots ?? 0);
  const host = await c.create(opts.humans[0]!, {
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

const finished = (ps: Player[]) => ps.every((p) => p.view?.result);

describe("online game", () => {
  it("two people and a bot play a whole game; every client's view matches", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const players = await startGame({ humans: ["Ann", "Bob"], bots: 1, tweaks: { turnLimit: 6 } });
    for (const p of players) stops.push(autoplay(p));
    await waitUntil(() => finished(players), 25_000, "game over");
    const [a, b] = players as [Player, Player];
    await waitUntil(() => a.state.phase === "finished");
    expect(a.view).toEqual(b.view);
    expect(a.gaps + b.gaps).toBe(0);
    expect(a.view?.result?.ranking).toHaveLength(3);
    expect((srv.store as MemoryStore).records.size).toBe(0); // finished games aren't kept
  });

  it("applies an action id once, and refuses out-of-turn and system actions", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [a, b] = (await startGame({ humans: ["Ann", "Bob"] })) as [Player, Player];
    const mover = a.view!.turn.player === a.you ? a : b;
    const other = mover === a ? b : a;

    const first = await mover.act({ type: "roll" }, "same-id");
    expect(first.ok).toBe(true);
    const seq = mover.seq;
    const retry = await mover.act({ type: "roll" }, "same-id");
    expect(retry).toEqual(first);
    await sleep(100);
    expect(serverRoom(a.room.roomId).game.seq).toBe(seq);

    expect((await other.act({ type: "endTurn" })).error?.code).toBe("NOT_YOUR_TURN");
    expect((await mover.act({ type: "timeout" })).error?.code).toBe("SYSTEM_ONLY");
    expect((await mover.act({ type: "endByTimeLimit" })).error?.code).toBe("SYSTEM_ONLY");
    expect((await mover.act({ hack: true })).error?.code).toBe("INVALID_ACTION");
  });

  it("applies timeout when a deadline passes", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [a] = (await startGame({
      humans: ["Ann", "Bob"],
      tweaks: { timers: { turnSeconds: 1 } },
    })) as [Player];
    await waitUntil(() => a.state.clocks.length > 0);
    const clock = a.state.clocks[0]!;
    expect(clock.kind).toBe("turn");
    expect(clock.endsAt - Date.now()).toBeLessThanOrEqual(1000);
    const update = await a.next("game:update", () => true, 3000);
    expect(update.seq).toBe(1);
  });

  it("acceptance: a player drops mid-game, a bot plays their seat, they rejoin and the game resumes", async () => {
    srv = await boot({ seatHoldMs: 400 });
    clients = new TestClients(srv.port);
    const players = await startGame({ humans: ["Ann", "Bob"], tweaks: { turnLimit: 8 } });
    const [ann, bob] = players as [Player, Player];
    stops.push(autoplay(ann));
    const stopBob = autoplay(bob);
    await waitUntil(() => ann.seq >= 6, 10_000, "a few moves");

    stopBob();
    bob.room.reconnection.enabled = false;
    await bob.room.leave(false); // the network goes away
    const bobSeat = () => ann.state.seats.find((s) => s.name === "Bob");
    await waitUntil(() => bobSeat()?.connection === "held", 3000, "seat held");
    expect(bobSeat()!.holdEndsAt).toBeGreaterThan(Date.now());
    await waitUntil(() => bobSeat()?.connection === "bot", 3000, "bot takeover");
    const seqAtTakeover = ann.seq;
    await waitUntil(() => ann.seq > seqAtTakeover + 5, 10_000, "the game going on");
    const actorsWhileAway = serverRoom(ann.room.roomId)
      .game.record()
      .log.slice(seqAtTakeover)
      .map((e: { actor: string }) => e.actor);
    expect(actorsWhileAway).toContain(bob.you);

    // Bob comes back with the same secret (e.g. reopening the link).
    const back = await clients!.join(ann.room.roomId, "Bob", bob.secret);
    const snap = await back.latest("game:snapshot");
    expect(snap.you).toBe(bob.you);
    // The snapshot brings the recent log with it (I-020).
    expect(snap.recent?.[0]?.type).toBe("turnStarted");
    expect(snap.recent?.some((e) => e.type === "diceRolled")).toBe(true);
    await waitUntil(() => bobSeat()?.connection === "online", 3000, "seat back");
    stops.push(autoplay(back));
    await waitUntil(() => finished([ann, back]), 25_000, "game over");
    expect(back.view).toEqual(ann.view);
  });

  it("a short network blip reconnects automatically without a bot taking over", async () => {
    srv = await boot({ seatHoldMs: 5000 });
    clients = new TestClients(srv.port);
    const [ann, bob] = (await startGame({ humans: ["Ann", "Bob"] })) as [Player, Player];
    bob.room.reconnection.minUptime = 0;
    // Long enough for the "held" state to reach the other client (patches go out every 50 ms).
    bob.room.reconnection.minDelay = 300;
    bob.room.reconnection.delay = 300;
    const seen = new Set<string>();
    const watch = setInterval(() => seen.add(ann.seat("Bob")?.connection ?? ""), 5);
    stops.push(() => clearInterval(watch));
    const snapshots = bob.all("game:snapshot").length;
    void bob.room.leave(false); // resolves only when the room is really left, which it isn't
    await waitUntil(() => seen.has("held"), 3000, "held");
    await waitUntil(() => bob.all("game:snapshot").length > snapshots, 5000, "fresh snapshot");
    await waitUntil(() => ann.state.seats.find((s) => s.name === "Bob")?.connection === "online");
    expect(seen.has("bot")).toBe(false);
  });

  it("pauses while nobody is connected and resumes when someone returns", async () => {
    srv = await boot({ seatHoldMs: 200 });
    clients = new TestClients(srv.port);
    const [ann] = (await startGame({
      humans: ["Ann"],
      bots: 1,
      tweaks: { timers: { turnSeconds: 1 } },
    })) as [Player];
    const code = ann.room.roomId;
    ann.room.reconnection.enabled = false;
    await ann.room.leave(false);
    await waitUntil(() => serverRoom(code).state.paused === true, 3000, "paused");
    const seq = serverRoom(code).game.seq;
    await sleep(1500); // longer than the turn clock
    expect(serverRoom(code).game.seq).toBe(seq);
    const back = await clients!.join(code, "Ann", ann.secret);
    await waitUntil(() => back.state.paused === false, 3000, "resumed");
    await back.next("game:update", () => true, 5000);
  });

  it("survives a server restart: the game is restored paused and players rejoin by link", async () => {
    const dir = await mkdtemp(join(tmpdir(), "estates-"));
    try {
      srv = await boot({ seatHoldMs: 5000 }, new FileStore(dir));
      clients = new TestClients(srv.port);
      const [ann, bob] = (await startGame({
        humans: ["Ann", "Bob"],
        bots: 1,
        tweaks: { turnLimit: 8 },
      })) as [Player, Player];
      const stopA = autoplay(ann);
      const stopB = autoplay(bob);
      await waitUntil(() => ann.seq >= 10, 10_000, "some moves");
      stopA();
      stopB();
      await sleep(200);
      const code = ann.room.roomId;
      const before = serverRoom(code).game.view;
      for (const p of [ann, bob]) p.room.reconnection.enabled = false;
      const closes: number[] = [];
      for (const p of [ann, bob]) p.room.onLeave((c) => closes.push(c));
      await srv.shutdown();
      srv = null;
      // A restart, not a goodbye: clients rejoin instead of treating it as having left.
      await waitUntil(() => closes.length === 2, 5000, "both clients closed");
      expect(closes).toEqual([CloseCode.SERVER_SHUTDOWN, CloseCode.SERVER_SHUTDOWN]);
      expect(await readdir(dir)).toContain(`${code}.json`);

      srv = await boot({ seatHoldMs: 5000 }, new FileStore(dir));
      expect(srv.restored).toEqual([code]);
      expect(serverRoom(code).state.paused).toBe(true);
      clients = new TestClients(srv.port);
      const ann2 = await clients.join(code, "Ann", ann.secret);
      const snap = await ann2.latest("game:snapshot");
      expect(snap.view).toEqual(before);
      const bob2 = await clients.join(code, "Bob", bob.secret);
      await bob2.latest("game:snapshot");
      await waitUntil(() => ann2.state.paused === false, 3000, "resumed");
      stops.push(autoplay(ann2), autoplay(bob2));
      await waitUntil(() => finished([ann2, bob2]), 25_000, "game over");
      expect(ann2.view).toEqual(bob2.view);
      await sleep(100);
      expect(await readdir(dir)).not.toContain(`${code}.json`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps playing when the disk cap stops it from saving", async () => {
    const dir = await mkdtemp(join(tmpdir(), "estates-"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const store = new FileStore(dir, { maxRecordBytes: Infinity, maxTotalBytes: 1 });
      srv = await boot({}, store);
      clients = new TestClients(srv.port);
      const players = await startGame({ humans: ["Ann", "Bob"], tweaks: { turnLimit: 6 } });
      for (const p of players) stops.push(autoplay(p));
      await waitUntil(() => finished(players), 25_000, "game over");
      expect(await readdir(dir)).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toMatch(/disk cap is full/);
    } finally {
      warn.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("chat and moderation", () => {
  it("rate-limits chat, honours mutes, and the host can kick", async () => {
    srv = await boot({ chatBurst: 3, chatWindowMs: 10_000 });
    clients = new TestClients(srv.port);
    const host = await clients.create("Ann");
    const code = host.room.roomId;
    const bob = await clients.join(code, "Bob");
    const cat = await clients.join(code, "Cat");
    const bobId = bob.last("room:welcome")!.guestId;

    for (let i = 1; i <= 4; i++) bob.room.send("chat:send", { text: `hi ${i}` });
    expect((await bob.next("room:error")).code).toBe("CHAT_RATE_LIMIT");
    await waitUntil(() => host.all("chat:message").length === 3);

    cat.room.send("chat:mute", { guestId: bobId, muted: true });
    await sleep(50);
    host.room.send("chat:send", { text: "  hello <b>all</b>  " });
    await waitUntil(() => cat.all("chat:message").length === 4);
    expect(cat.last("chat:message")).toMatchObject({ name: "Ann", text: "hello <b>all</b>" });
    // Cat rejoins in another tab: Bob's messages are left out of the history.
    const cat2 = await clients.join(code, "Cat", cat.secret);
    const history = cat2.last("chat:history")!;
    expect(history.map((m) => m.name)).toEqual(["Ann"]);

    bob.room.send("room:kick", { guestId: host.last("room:welcome")!.guestId });
    expect((await bob.next("room:error")).code).toBe("NOT_HOST");
    host.room.send("room:kick", { guestId: bobId });
    await bob.next("room:kicked");
    await waitUntil(() => !host.state.seats.some((s) => s.name === "Bob"), 3000, "seat freed");
    await expect(clients.join(code, "Bob", bob.secret)).rejects.toThrow(/removed/);
  });

  it("relays quick reactions to the room: rate-limited, muted senders hidden, only known emojis", async () => {
    srv = await boot({ reactionBurst: 2, reactionWindowMs: 10_000 });
    clients = new TestClients(srv.port);
    const host = await clients.create("Ann");
    const code = host.room.roomId;
    const bob = await clients.join(code, "Bob");
    const cat = await clients.join(code, "Cat");
    const bobId = bob.last("room:welcome")!.guestId;

    for (let i = 0; i < 3; i++) bob.room.send("chat:react", { emoji: "🎉" });
    await waitUntil(() => host.all("chat:reaction").length === 2);
    await sleep(100);
    // The third was over the limit: dropped, not an error.
    expect(host.all("chat:reaction").length).toBe(2);
    expect(bob.all("room:error")).toEqual([]);
    expect(host.last("chat:reaction")).toMatchObject({ guestId: bobId, emoji: "🎉" });
    // The sender sees their own reaction too, so every screen floats the same thing.
    expect(bob.all("chat:reaction").length).toBe(2);

    cat.room.send("chat:mute", { guestId: bobId, muted: true });
    await sleep(50);
    host.room.send("chat:react", { emoji: "👍" });
    host.room.send("chat:react", { emoji: "<script>" });
    await waitUntil(() => cat.all("chat:reaction").length === 3);
    await sleep(100);
    expect(cat.all("chat:reaction").map((r) => r.emoji)).toEqual(["🎉", "🎉", "👍"]);
    expect(host.all("chat:reaction").length).toBe(3);
  });

  it("snapshots carry the game's public trade history", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [ann, bob] = (await startGame({ humans: ["Ann", "Bob"] })) as [Player, Player];
    const proposer = ann.view!.turn.player === ann.you ? ann : bob;
    const other = proposer === ann ? bob : ann;
    const offer = {
      type: "proposeTrade",
      to: other.you,
      give: { cash: 10, tiles: [], jailCards: [] },
      receive: { cash: 0, tiles: [], jailCards: [] },
    };
    expect((await proposer.act(offer)).ok).toBe(true);
    const id = proposer.view!.trades[0]!.id;
    expect((await other.act({ type: "rejectTrade", tradeId: id })).ok).toBe(true);

    // Everyone saw both events; a late joiner (here a second tab) gets the history in its snapshot.
    const tab = await clients.join(ann.room.roomId, "Ann", ann.secret);
    const snap = await tab.latest("game:snapshot");
    expect(snap.trades).toEqual([
      expect.objectContaining({
        id,
        from: proposer.you,
        to: other.you,
        give: offer.give,
        outcome: "rejected",
        counterOf: null,
        round: 1,
      }),
    ]);
  });

  it("a kicked player's seat is played by a bot for the rest of the game", async () => {
    srv = await boot();
    clients = new TestClients(srv.port);
    const [ann, bob] = (await startGame({ humans: ["Ann", "Bob"], tweaks: { turnLimit: 3 } })) as [
      Player,
      Player,
    ];
    ann.room.send("room:kick", { guestId: bob.last("room:welcome")!.guestId });
    await bob.next("room:kicked");
    await waitUntil(() => ann.state.seats.find((s) => s.name === "Bob")?.connection === "bot");
    stops.push(autoplay(ann));
    await waitUntil(() => finished([ann]), 25_000, "game over");
  });
});
