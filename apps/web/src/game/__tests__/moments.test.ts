import { estates } from "@game/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { momentOf, MOMENT_MS, type MomentKind } from "../moments";
import { GameStore, setupFor } from "../store";

function state(): estates.EstatesState {
  const created = estates.setup(
    setupFor({ seed: "moments", players: 3, mapId: "classic", presetId: "classic" }),
  );
  if (!created.ok) throw new Error(created.error.message);
  return created.value;
}

describe("momentOf", () => {
  const s = state();
  const at = (e: estates.EstatesEvent) => momentOf(s, e);

  it("turns the events worth a moment into one", () => {
    expect(at({ type: "diceRolled", player: "p1", roll: { dice: [3, 3] }, doubles: true })).toEqual(
      {
        kind: "dice",
        player: "p1",
        doubles: true,
      },
    );
    expect(at({ type: "propertyAcquired", player: "p1", tile: 1, how: "buy" })?.kind).toBe("buy");
    expect(at({ type: "propertyAcquired", player: "p1", tile: 1, how: "auction" })?.kind).toBe(
      "sold",
    );
    expect(at({ type: "jailed", player: "p2", reason: "tile" })?.kind).toBe("jailed");
    expect(at({ type: "releasedFromJail", player: "p2", how: "fine" })?.kind).toBe("freed");
    expect(at({ type: "buildingChanged", tile: 1, from: 4, to: 5 })).toEqual({
      kind: "build",
      tile: 1,
      hotel: true,
      up: true,
    });
    expect(at({ type: "buildingChanged", tile: 1, from: 2, to: 1 })).toEqual({
      kind: "build",
      tile: 1,
      hotel: false,
      up: false,
    });
    expect(at({ type: "mortgageChanged", tile: 1, mortgaged: true })?.kind).toBe("mortgage");
    expect(at({ type: "bankrupt", player: "p3", to: "bank" })?.kind).toBe("bankrupt");
    expect(
      at({
        type: "gameOver",
        result: { reason: "lastPlayerStanding", ranking: ["p2"], winners: ["p2"] },
      }),
    ).toEqual({ kind: "win", player: "p2" });
    expect(
      at({
        type: "gameOver",
        result: { reason: "turnLimit", ranking: ["p1", "p2"], winners: ["p1", "p2"] },
      }),
    ).toEqual({ kind: "win", player: null });
  });

  it("tells rent, salary and payments to the bank apart", () => {
    const t = (
      from: string,
      to: string,
      reason: Extract<estates.EstatesEvent, { type: "transfer" }>["reason"],
    ) => at({ type: "transfer", from, to, amount: 50, reason });
    expect(t("p1", "p2", "rent")).toEqual({ kind: "rent", from: "p1", to: "p2", amount: 50 });
    expect(t("bank", "p1", "salary")).toEqual({ kind: "salary", player: "p1", amount: 50 });
    expect(t("p1", "bank", "tax")).toEqual({ kind: "pay", player: "p1", amount: 50 });
    // Buying makes its own moment; trades and bankruptcy transfers make none.
    expect(t("p1", "bank", "purchase")).toBeNull();
    expect(t("p1", "p2", "trade")).toBeNull();
  });

  it("ignores events that need no moment", () => {
    const quiet: MomentKind | null = at({ type: "turnStarted", player: "p1", round: 1 });
    expect(quiet).toBeNull();
    expect(at({ type: "bidPassed", player: "p1" })).toBeNull();
  });

  it("gives every kind a duration", () => {
    for (const ms of Object.values(MOMENT_MS)) expect(ms).toBeGreaterThanOrEqual(0);
  });
});

describe("moments in the store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks moments live only while the game plays them as they happen", () => {
    const live = new GameStore(
      { seed: "moments", players: 3, mapId: "classic", presetId: "classic" },
      { speed: "fast" },
    );
    live.start();
    vi.advanceTimersByTime(20_000);
    const moments = live.getSnapshot().moments;
    expect(moments.length).toBeGreaterThan(0);
    expect(moments.every((m) => m.live)).toBe(true);
    expect(moments.some((m) => m.kind === "dice")).toBe(true);
    live.dispose();

    // A jump (tests, ?at=N) shows no moments.
    const jumped = new GameStore({
      seed: "moments",
      players: 3,
      mapId: "classic",
      presetId: "classic",
    });
    jumped.runSync(40);
    expect(jumped.getSnapshot().moments).toEqual([]);
  });

  it("plays nothing at Instant speed, and Skip animation cuts moments short", () => {
    const instant = new GameStore(
      { seed: "moments", players: 3, mapId: "classic", presetId: "classic" },
      { speed: "instant" },
    );
    instant.start();
    vi.advanceTimersByTime(5_000);
    expect(instant.getSnapshot().moments.some((m) => m.live)).toBe(false);
    instant.dispose();

    const store = new GameStore(
      { seed: "moments", players: 3, mapId: "classic", presetId: "classic" },
      { speed: "normal" },
    );
    store.start();
    vi.advanceTimersByTime(3_000);
    const before = store.getSnapshot();
    store.skip();
    const after = store.getSnapshot();
    expect(after.momentCut).toBeGreaterThan(Math.max(0, ...before.moments.map((m) => m.id)));
    store.dispose();
  });
});
