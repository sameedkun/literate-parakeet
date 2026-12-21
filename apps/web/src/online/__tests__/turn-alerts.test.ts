import { estates } from "@game/engine";
import { describe, expect, it } from "vitest";
import { alertFor } from "../turn-alerts";

function state(): estates.EstatesState {
  const config = estates.configFromPreset("classic", {
    mapId: "classic",
    tweaks: { randomizeTurnOrder: false },
  });
  const r = estates.setup({
    config,
    seed: "alerts",
    seats: [
      { id: "p1", name: "Ana", isBot: false },
      { id: "p2", name: "Bilal", isBot: false },
    ],
  });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

describe("your-turn alerts", () => {
  it("alert once per turn, once per offer, and never for someone else's move", () => {
    let s = state();
    const human = (actor: string) => ({ actor, legal: estates.getLegalActions(s, actor) });
    const turn = alertFor({ committed: s, human: human("p1"), animating: false }, "p1");
    expect(turn).toEqual({ key: "turn:1:p1", text: "Your turn" });
    expect(alertFor({ committed: s, human: human("p1"), animating: true }, "p1")).toBeNull();
    expect(alertFor({ committed: s, human: human("p1"), animating: false }, "p2")).toBeNull();

    const r = estates.applyAction(s, {
      actor: "p1",
      action: {
        type: "proposeTrade",
        to: "p2",
        give: { cash: 10, tiles: [], jailCards: [] },
        receive: { cash: 0, tiles: [], jailCards: [] },
      },
    });
    if (!r.ok) throw new Error(r.error.message);
    s = r.value.state;
    expect(alertFor({ committed: s, human: human("p2"), animating: false }, "p2")).toEqual({
      key: "trade:1",
      text: "Ana sent you a trade offer",
    });
  });
});
