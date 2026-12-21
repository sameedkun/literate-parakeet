import type { ClockInfo, RoomStateInfo, SeatInfo } from "@game/server/protocol";
import { describe, expect, it } from "vitest";
import { clockText, formatLeft, msLeft, soonest } from "../clock";
import { cleanName, newSecret, parseRoomCode, saveInviteKey, savedInviteKey } from "../identity";
import { seatColors, seatConnection, startProblem } from "../seats";

const seat = (over: Partial<SeatInfo>): SeatInfo => ({
  seatId: "p1",
  guestId: "",
  name: "",
  isBot: false,
  ready: false,
  connection: "",
  holdEndsAt: 0,
  ...over,
});

const room = (seats: SeatInfo[]): RoomStateInfo => ({
  code: "K7QM2D",
  phase: "lobby",
  hostId: "host",
  settings: {
    presetId: "classic",
    mapId: "classic",
    tweaks: "{}",
    seatCount: 4,
    visibility: "private",
  },
  seats,
  clocks: [],
  paused: false,
});

describe("identity", () => {
  it("remembers the invite key, trimmed, and forgets an empty one", () => {
    saveInviteKey("  sesame ");
    expect(savedInviteKey()).toBe("sesame");
    saveInviteKey("   ");
    expect(savedInviteKey()).toBe("");
  });

  it("makes guest secrets the server accepts", () => {
    const secret = newSecret();
    expect(secret).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newSecret()).not.toBe(secret);
  });

  it("cleans names like the server", () => {
    expect(cleanName("  Ann \u0000 Lee  ")).toBe("Ann Lee");
    expect(cleanName("   ")).toBe("");
    expect(cleanName("x".repeat(40))).toHaveLength(20);
  });

  it("reads room codes typed, spaced or inside a link", () => {
    expect(parseRoomCode("k7qm2d")).toBe("K7QM2D");
    expect(parseRoomCode(" K7Q M2D ")).toBe("K7QM2D");
    expect(parseRoomCode("https://estates.example/r/K7QM2D")).toBe("K7QM2D");
    expect(parseRoomCode("K7QM2")).toBeNull();
    expect(parseRoomCode("K7QM2O")).toBeNull(); // no O, 0, 1, I or L in codes
  });
});

describe("clocks", () => {
  const clock = (over: Partial<ClockInfo>): ClockInfo => ({
    clock: "c",
    actor: "p1",
    kind: "turn",
    endsAt: 0,
    remainingMs: 0,
    ...over,
  });

  it("counts down on the server's clock", () => {
    // The server is 2 s ahead of this device.
    expect(msLeft(clock({ endsAt: 10_000 }), 2000, 5000)).toBe(3000);
    expect(msLeft(clock({ endsAt: 10_000 }), 2000, 9000)).toBe(0);
    expect(msLeft(clock({ remainingMs: 4200 }), 0, 0)).toBe(4200);
  });

  it("formats time left", () => {
    expect(formatLeft(42_000)).toBe("0:42");
    expect(formatLeft(41_001)).toBe("0:42");
    expect(formatLeft(725_000)).toBe("12:05");
    expect(formatLeft(3_720_000)).toBe("1:02:00");
    expect(clockText(clock({ kind: "bid" }), 9000)).toBe("0:09 left to bid");
  });

  it("picks the clock that runs out first for a player", () => {
    const clocks = [
      clock({ clock: "a", endsAt: 90_000 }),
      clock({ clock: "b", kind: "debt", endsAt: 30_000 }),
      clock({ clock: "c", actor: "p2", endsAt: 1000 }),
    ];
    expect(soonest(clocks, "p1", 0, 0)?.clock.clock).toBe("b");
    expect(soonest(clocks, "p3", 0, 0)).toBeNull();
  });
});

describe("room lobby", () => {
  it("needs two players and everyone but the host ready", () => {
    expect(
      startProblem(room([seat({ guestId: "host", name: "H", connection: "online" })])),
    ).toMatch(/two players/);
    const waiting = room([
      seat({ guestId: "host", name: "H", connection: "online" }),
      seat({ seatId: "p2", guestId: "g", name: "Gus", connection: "online" }),
    ]);
    expect(startProblem(waiting)).toBe("Waiting for Gus to be ready.");
    const ok = room([
      seat({ guestId: "host", name: "H", connection: "online" }),
      seat({ seatId: "p2", name: "Ali", isBot: true, ready: true, connection: "bot" }),
    ]);
    expect(startProblem(ok)).toBeNull();
  });

  it("colours seats in the order the game will number them", () => {
    const colors = seatColors([
      seat({ seatId: "p1", connection: "online" }),
      seat({ seatId: "p2" }),
      seat({ seatId: "p3", connection: "bot" }),
    ]);
    expect([...colors]).toEqual([
      ["p1", 0],
      ["p3", 1],
    ]);
  });

  it("uses the piece each seat picked when the server sends one", () => {
    const colors = seatColors([
      seat({ seatId: "p1", connection: "online", token: 5 }),
      seat({ seatId: "p2", token: -1 }),
      seat({ seatId: "p3", connection: "bot", token: 0 }),
    ]);
    expect([...colors]).toEqual([
      ["p1", 5],
      ["p3", 0],
    ]);
  });

  it("describes a seat's connection", () => {
    expect(seatConnection(seat({ connection: "held", holdEndsAt: 42_000 }), 0)).toBe(
      "Reconnecting, 0:42",
    );
    expect(seatConnection(seat({ connection: "bot" }), 0)).toBe("Bot playing");
    expect(seatConnection(seat({ connection: "bot", isBot: true }), 0)).toBeNull();
    expect(seatConnection(seat({ connection: "online" }), 0)).toBeNull();
  });
});
