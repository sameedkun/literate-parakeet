import { describe, expect, it } from "vitest";
import {
  act,
  actError,
  edit,
  firstTileOfKind,
  newGame,
  placeAt,
  player,
  rigDice,
  transfers,
} from "./helpers";

describe("turn flow", () => {
  it("rolls, moves and ends the turn", () => {
    let s = newGame();
    rigDice(1, 3);
    const r = act(s, "p1", { type: "roll" });
    s = r.state;
    expect(player(s, "p1").position).toBe(firstTileOfKind(s, "tax")); // City Levy
    expect(r.events.find((e) => e.type === "diceRolled")).toMatchObject({ doubles: false });
    expect(player(s, "p1").cash).toBe(1500 - 160);
    expect(s.turn.phase.kind).toBe("postRoll");
    expect(actError(s, "p1", { type: "roll" })).toBe("WRONG_PHASE");
    expect(actError(s, "p2", { type: "endTurn" })).toBe("NOT_YOUR_TURN");
    s = act(s, "p1", { type: "endTurn" }).state;
    expect(s.turn).toMatchObject({ player: "p2", phase: { kind: "preRoll" }, doublesThisTurn: 0 });
  });

  it("pays salary when passing GO, double when landing exactly on GO with the bonus", () => {
    let s = placeAt(newGame(), "p1", 38);
    rigDice(1, 2); // 38 + 3 = 41 -> 1
    let r = act(s, "p1", { type: "roll" });
    expect(r.events.find((e) => e.type === "moved")).toMatchObject({ passedGo: true, to: 1 });
    expect(transfers(r.events)).toContainEqual(
      expect.objectContaining({ reason: "salary", amount: 200 }),
    );

    s = placeAt(newGame({ rules: { goExactLandingBonus: true } }), "p1", 36);
    rigDice(1, 3);
    r = act(s, "p1", { type: "roll" });
    expect(player(r.state, "p1").position).toBe(0);
    expect(player(r.state, "p1").cash).toBe(1900);
  });

  it("doubles give another roll; the third double sends you to jail", () => {
    let s = newGame();
    rigDice(3, 3);
    s = act(s, "p1", { type: "roll" }).state; // -> 6 Willow Walk (buy decision)
    s = act(s, "p1", { type: "buy" }).state;
    expect(s.turn.rollAgain).toBe(true);
    expect(actError(s, "p1", { type: "endTurn" })).toBe("WRONG_PHASE");
    rigDice(1, 1);
    s = act(s, "p1", { type: "roll" }).state; // -> 8 Ferry Road (buy decision)
    s = act(s, "p1", { type: "buy" }).state;
    expect(s.turn).toMatchObject({ rollAgain: true, phase: { kind: "postRoll" } });
    rigDice(5, 5);
    const r = act(s, "p1", { type: "roll" });
    expect(r.events).toContainEqual({ type: "jailed", player: "p1", reason: "doubles" });
    expect(player(r.state, "p1")).toMatchObject({ position: 10, jail: { turnsServed: 0 } });
    expect(r.state.turn.rollAgain).toBe(false);
    expect(act(r.state, "p1", { type: "endTurn" }).state.turn.player).toBe("p2");
  });

  it("Go To Jail tile jails you and cancels the extra roll from doubles", () => {
    const s = placeAt(newGame(), "p1", 26);
    rigDice(2, 2);
    const r = act(s, "p1", { type: "roll" });
    expect(player(r.state, "p1")).toMatchObject({ position: 10, jail: { turnsServed: 0 } });
    expect(r.state.turn.rollAgain).toBe(false);
  });

  it("counts rounds and ends at the turn limit with the richest player winning", () => {
    let s = newGame({ rules: { turnLimit: 1 } });
    s = edit(s, (st) => {
      st.players[1]!.cash = 2000;
    });
    rigDice(4, 6); // just visiting Jail
    s = act(s, "p1", { type: "roll" }).state;
    s = act(s, "p1", { type: "endTurn" }).state;
    expect(s.round).toBe(1);
    rigDice(4, 6);
    s = act(s, "p2", { type: "roll" }).state;
    const r = act(s, "p2", { type: "endTurn" });
    expect(r.state.result).toEqual({ reason: "turnLimit", winners: ["p2"], ranking: ["p2", "p1"] });
    expect(r.state.turn.phase.kind).toBe("gameOver");
    expect(actError(r.state, "p1", { type: "roll" })).toBe("GAME_OVER");
  });

  it("the host can end the game at the time limit", () => {
    const s = newGame({ players: 3 });
    const r = act(s, "system", { type: "endByTimeLimit" });
    expect(r.state.result?.reason).toBe("timeLimit");
    expect(r.state.result?.winners).toEqual(["p1", "p2", "p3"]); // tied
  });
});
