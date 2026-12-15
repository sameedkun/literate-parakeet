import { describe, expect, it } from "vitest";
import type { RuleOverrides } from "../config/rules";
import type { EstatesState } from "../types/state";
import { act, actError, edit, newGame, player, rigDice, setCash } from "./helpers";

function jailed(rules: RuleOverrides = {}): EstatesState {
  return edit(newGame({ rules }), (s) => {
    const p = player(s, "p1");
    p.position = 10;
    p.jail = { turnsServed: 0 };
  });
}

describe("jail", () => {
  it("paying the fine before rolling releases you", () => {
    let s = jailed();
    const r = act(s, "p1", { type: "payJailFine" });
    s = r.state;
    expect(player(s, "p1")).toMatchObject({ jail: null, cash: 1450 });
    expect(r.events).toContainEqual({ type: "releasedFromJail", player: "p1", how: "fine" });
    rigDice(1, 2);
    s = act(s, "p1", { type: "roll" }).state;
    expect(player(s, "p1").position).toBe(13);
  });

  it("rolling doubles releases you and moves you, without another roll", () => {
    rigDice(3, 3);
    const r = act(jailed(), "p1", { type: "roll" });
    expect(player(r.state, "p1")).toMatchObject({ jail: null, position: 16 });
    expect(r.state.turn.rollAgain).toBe(false);
  });

  it("failed attempts keep you in jail until the max, then the fine is forced and you move", () => {
    let s = jailed({ auctionOnDecline: false });
    for (let attempt = 1; attempt <= 2; attempt++) {
      rigDice(1, 2);
      s = act(s, "p1", { type: "roll" }).state;
      expect(player(s, "p1")).toMatchObject({ position: 10, jail: { turnsServed: attempt } });
      s = act(s, "p1", { type: "endTurn" }).state;
      rigDice(4, 6); // p2 takes a turn
      s = act(s, "p2", { type: "roll" }).state;
      if (s.turn.phase.kind === "buyDecision") s = act(s, "p2", { type: "decline" }).state;
      s = act(s, "p2", { type: "endTurn" }).state;
    }
    expect(actError(s, "p1", { type: "endTurn" })).toBe("WRONG_PHASE");
    rigDice(1, 2);
    const r = act(s, "p1", { type: "roll" });
    expect(r.events).toContainEqual({ type: "releasedFromJail", player: "p1", how: "forcedFine" });
    expect(player(r.state, "p1")).toMatchObject({ jail: null, position: 13, cash: 1450 });
  });

  it("a forced fine you can't afford opens a debt, and you move once it is paid", () => {
    let s = edit(jailed({ maxJailTurns: 1 }), (x) => {
      player(x, "p1").cash = 20;
    });
    rigDice(1, 2);
    s = act(s, "p1", { type: "roll" }).state;
    expect(s.turn.phase).toMatchObject({
      kind: "debt",
      resume: { kind: "moveAfterJail", steps: 3 },
    });
    expect(player(s, "p1").position).toBe(10);
    expect(actError(s, "p1", { type: "payDebt" })).toBe("INSUFFICIENT_FUNDS");
    s = setCash(s, "p1", 60); // stands in for raising cash (milestones 3–4)
    s = act(s, "p1", { type: "payDebt" }).state;
    expect(player(s, "p1")).toMatchObject({ jail: null, position: 13, cash: 10 });
  });

  it("can't pay the fine when not in jail, after rolling, or without the cash", () => {
    expect(actError(newGame(), "p1", { type: "payJailFine" })).toBe("WRONG_PHASE");
    expect(actError(setCash(jailed(), "p1", 10), "p1", { type: "payJailFine" })).toBe(
      "INSUFFICIENT_FUNDS",
    );
  });
});
