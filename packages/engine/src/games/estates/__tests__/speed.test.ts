import { describe, expect, it } from "vitest";
import type { EstatesState } from "../types/state";
import {
  act,
  actError,
  edit,
  newGame,
  own,
  player,
  rigDice,
  tileIndex,
  transfers,
} from "./helpers";

// Speed die faces by die value: 1→1, 2→2, 3→3, 4→express, 5→express, 6→shortcut.
function speedGame(passedGo = true): EstatesState {
  return edit(newGame({ rules: { speedDie: true } }), (s) => {
    player(s, "p1").hasPassedGo = passedGo;
  });
}

describe("speed die", () => {
  it("is not rolled before your first pass of Start, nor in jail", () => {
    rigDice(1, 3); // exactly two dice consumed
    let r = act(speedGame(false), "p1", { type: "roll" });
    expect(r.state.turn.lastRoll).toEqual({ dice: [1, 3] });

    const jailed = edit(speedGame(), (s) => {
      player(s, "p1").jail = { turnsServed: 0 };
      player(s, "p1").position = 10;
    });
    rigDice(1, 3);
    r = act(jailed, "p1", { type: "roll" });
    expect(r.state.turn.lastRoll).toEqual({ dice: [1, 3] });
  });

  it("a number face adds to the move", () => {
    rigDice(1, 2, 3);
    const r = act(speedGame(), "p1", { type: "roll" });
    expect(r.state.turn.lastRoll).toEqual({ dice: [1, 2], speed: 3 });
    expect(player(r.state, "p1").position).toBe(6);
  });

  it("triples: move to any tile, no extra roll", () => {
    rigDice(2, 2, 2);
    let s = act(speedGame(), "p1", { type: "roll" }).state;
    expect(s.turn.phase).toMatchObject({ kind: "speedChoice", options: { kind: "destination" } });
    expect(s.turn.rollAgain).toBe(false);
    expect(actError(s, "p1", { type: "chooseShortcut", steps: 4 })).toBe("WRONG_PHASE");
    s = act(s, "p1", { type: "chooseDestination", tile: 39 }).state;
    expect(player(s, "p1").position).toBe(39);
    expect(s.turn.phase).toMatchObject({ kind: "buyDecision", tile: 39 });
  });

  it("shortcut: choose one die or the sum", () => {
    rigDice(1, 3, 6);
    let s = act(speedGame(), "p1", { type: "roll" }).state;
    expect(s.turn.phase).toEqual({
      kind: "speedChoice",
      options: { kind: "shortcut", steps: [1, 3, 4] },
    });
    expect(actError(s, "p1", { type: "chooseShortcut", steps: 2 })).toBe("INVALID_CHOICE");
    s = act(s, "p1", { type: "chooseShortcut", steps: 1 }).state;
    expect(player(s, "p1").position).toBe(1);
  });

  it("express: after resolving the first tile, advance to the next unowned property", () => {
    rigDice(1, 2, 4); // 0 -> 3 Tanners Yard (unowned), then express
    let s = act(speedGame(), "p1", { type: "roll" }).state;
    expect(s.turn.phase).toEqual({
      kind: "buyDecision",
      tile: 3,
      resume: { kind: "speedExpress" },
    });
    s = act(s, "p1", { type: "buy" }).state; // resumes with express -> North Station
    const station = tileIndex(s, "north-station");
    expect(player(s, "p1").position).toBe(station);
    expect(s.turn.phase).toEqual({
      kind: "buyDecision",
      tile: station,
      resume: { kind: "postRoll" },
    });
  });

  it("express when everything is owned: advance to the next tile where you owe rent", () => {
    let s = speedGame();
    s = edit(s, (x) => {
      for (const ps of Object.values(x.properties)) ps.owner = "p2";
    });
    s = own(s, "p1", "tanners-yard"); // tile 3 is p1's own
    rigDice(1, 2, 5); // -> 3 (own), express past the tax tile -> North Station (p2)
    const r = act(s, "p1", { type: "roll" });
    expect(player(r.state, "p1").position).toBe(tileIndex(s, "north-station"));
    expect(transfers(r.events).filter((t) => t.reason === "rent")).toHaveLength(1);
  });

  it("timeout on a shortcut takes the sum", () => {
    rigDice(1, 3, 6);
    let s = act(speedGame(), "p1", { type: "roll" }).state;
    s = act(s, "system", { type: "timeout" }).state;
    expect(player(s, "p1").position).toBe(4);
  });
});
