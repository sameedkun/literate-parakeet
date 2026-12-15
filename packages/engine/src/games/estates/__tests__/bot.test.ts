import { describe, expect, it } from "vitest";
import { BOT_PROFILES, chooseAction, DEFAULT_PROFILE, profileFor } from "../bot/heuristic";
import { newBotMemory, observeBotMemory, type BotMemory } from "../bot/memory";
import { configFromPreset } from "../config/presets";
import { getLegalActions } from "../legal";
import { runBotGame } from "../sim/run-game";
import type { EstatesState } from "../types/state";
import { playerView } from "../view";
import {
  act,
  edit,
  newGame,
  own,
  placeAt,
  rigDice,
  rollOnto,
  seats,
  setCash,
  tileIndex,
} from "./helpers";

const decide = (s: EstatesState, me: string, memory = newBotMemory()) =>
  chooseAction(playerView(s, me), getLegalActions(s, me), me, memory);

/**
 * Decides as the host would: the chosen action then goes into the bot's memory (memory is a fold
 * over the log, see bot/memory.ts), as if it had been applied and logged.
 */
function decideAndLog(s: EstatesState, me: string, box: { memory: BotMemory }) {
  const action = decide(s, me, box.memory);
  box.memory = observeBotMemory(box.memory, s, { actor: me, action });
  return action;
}

function atWillowWalk(cash: number): EstatesState {
  const s = setCash(newGame({ players: 3 }), "p1", cash);
  return rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state;
}

describe("heuristic bot", () => {
  it("buys when it can keep a reserve, declines otherwise", () => {
    expect(decide(atWillowWalk(1500), "p1")).toEqual({ type: "buy" });
    expect(decide(atWillowWalk(160), "p1")).toEqual({ type: "decline" });
  });

  it("stretches for a lot that completes its group", () => {
    let s = own(newGame({ players: 3 }), "p1", "ferry-road", "boathouse-row");
    s = setCash(s, "p1", 150);
    s = rollOnto(s, "p1", tileIndex(s, "willow-walk"), 2, 4).state;
    expect(decide(s, "p1")).toEqual({ type: "buy" });
  });

  it("bids up to the lot's worth and then passes", () => {
    let s = act(atWillowWalk(1500), "p1", { type: "decline" }).state;
    expect(decide(s, "p2")).toEqual({ type: "bid", amount: 1 });
    s = edit(s, (x) => {
      if (x.turn.phase.kind === "auction") {
        x.turn.phase.auction.highBid = 500;
        x.turn.phase.auction.highBidder = "p3";
      }
    });
    expect(decide(s, "p2")).toEqual({ type: "passBid" });
  });

  it("in debt: sells buildings, then mortgages, then settles", () => {
    let s = own(newGame({ players: 3 }), "p2", "mill-lane");
    s = own(s, "p1", "willow-walk", "ferry-road", "boathouse-row", "north-station");
    s = edit(s, (x) => {
      for (const id of ["willow-walk", "ferry-road", "boathouse-row"]) {
        x.properties[tileIndex(x, id)]!.buildings = 1;
      }
      x.bank.houses = 29;
      x.properties[1]!.buildings = 0;
    });
    s = own(s, "p2", "tanners-yard");
    s = edit(s, (x) => {
      x.properties[1]!.buildings = 5;
      x.properties[3]!.buildings = 5;
      x.bank.hotels = 10;
    });
    s = setCash(placeAt(s, "p1", 39), "p1", 0);
    rigDice(1, 1); // -> 1 Mill Lane with a hotel
    s = act(s, "p1", { type: "roll" }).state;
    expect(s.turn.phase.kind).toBe("debt");
    const steps: string[] = [];
    while (s.turn.phase.kind === "debt") {
      const action = decide(s, "p1");
      steps.push(action.type);
      s = act(s, "p1", action).state;
    }
    // All three houses go first, then mortgages until it can pay (or runs out and goes bankrupt).
    expect(steps.slice(0, 3)).toEqual(["sellBuilding", "sellBuilding", "sellBuilding"]);
    expect(new Set(steps.slice(3, -1))).toEqual(new Set(["mortgage"]));
    expect(["payDebt", "declareBankruptcy"]).toContain(steps.at(-1));
  });

  it("builds on a complete group when it has the cash", () => {
    const s = own(newGame({ players: 3 }), "p1", "willow-walk", "ferry-road", "boathouse-row");
    expect(decide(s, "p1").type).toBe("build");
  });

  it("offers cash for the last lot of a group, once per turn, more each time", () => {
    const s = own(
      own(newGame({ players: 3 }), "p1", "willow-walk", "ferry-road"),
      "p2",
      "boathouse-row",
    );
    const box = { memory: newBotMemory() };
    const first = decideAndLog(s, "p1", box);
    expect(first).toMatchObject({
      type: "proposeTrade",
      to: "p2",
      receive: { tiles: [tileIndex(s, "boathouse-row")] },
    });
    expect(decideAndLog(s, "p1", box)).toEqual({ type: "roll" }); // already proposed this turn
    box.memory = { ...box.memory, proposedOn: [] };
    const second = decideAndLog(s, "p1", box);
    if (first.type !== "proposeTrade" || second.type !== "proposeTrade")
      throw new Error("expected offers");
    expect(second.give.cash).toBeGreaterThan(first.give.cash);
  });

  it("refuses to hand over a set for too little, accepts a generous offer", () => {
    let s = own(
      own(newGame({ players: 3 }), "p1", "willow-walk", "ferry-road"),
      "p2",
      "boathouse-row",
    );
    const ask = (cash: number) =>
      act(s, "p1", {
        type: "proposeTrade",
        to: "p2",
        give: { cash, tiles: [], jailCards: [] },
        receive: { cash: 0, tiles: [tileIndex(s, "boathouse-row")], jailCards: [] },
      }).state;
    expect(decide(ask(100), "p2")).toEqual({ type: "rejectTrade", tradeId: 1 });
    s = ask(400);
    expect(decide(s, "p2")).toEqual({ type: "acceptTrade", tradeId: 1 });
  });
});

describe("bot offers to humans", () => {
  /** p1 (a bot) wants Boathouse Row and Mill Lane from p2. */
  function wantsTwo(): EstatesState {
    let s = own(newGame({ players: 3 }), "p1", "willow-walk", "ferry-road", "tanners-yard");
    s = own(s, "p2", "boathouse-row", "mill-lane");
    return setCash(s, "p1", 3000);
  }
  /** The same position on p1's turn in another round (a new own turn for the bot). */
  const inRound = (s: EstatesState, round: number) => edit(s, (x) => void (x.round = round));
  const offer = (s: EstatesState, memory: { memory: BotMemory }) => {
    const a = decideAndLog(s, "p1", memory);
    return a.type === "proposeTrade" ? a : null;
  };

  it("offers a given human at most once every 3 of the bot's turns", () => {
    const s = wantsTwo();
    const memory = { memory: newBotMemory({ humans: ["p2"] }) };
    expect(offer(inRound(s, 1), memory)?.to).toBe("p2");
    expect(offer(inRound(s, 2), memory)).toBeNull();
    expect(offer(inRound(s, 3), memory)).toBeNull();
    // Three own turns later: a different lot, so not a repeat.
    expect(offer(inRound(s, 4), memory)?.to).toBe("p2");
  });

  it("doesn't repeat a refused offer until holdings in its groups change", () => {
    // p1 has one Riverside lot, p2 another; the third is still the bank's.
    let s = own(own(newGame({ players: 3 }), "p1", "willow-walk"), "p2", "boathouse-row");
    s = setCash(s, "p1", 3000);
    const memory = { memory: newBotMemory({ humans: ["p2"] }) };
    const first = offer(inRound(s, 1), memory);
    expect(first?.receive.tiles).toEqual([tileIndex(s, "boathouse-row")]);
    // p2 turns it down; the same lots are not offered again, however long the bot waits.
    for (const round of [4, 7, 10, 13]) expect(offer(inRound(s, round), memory)).toBeNull();
    // Holdings in the group change (p1 buys Ferry Road): the offer may come again.
    s = own(s, "p1", "ferry-road");
    expect(offer(inRound(s, 16), memory)?.receive.tiles).toEqual([tileIndex(s, "boathouse-row")]);
  });

  it("leaves offers between bots unlimited", () => {
    const s = wantsTwo();
    const memory = { memory: newBotMemory() }; // p2 is a bot
    expect(offer(inRound(s, 1), memory)?.to).toBe("p2");
    expect(offer(inRound(s, 2), memory)?.to).toBe("p2");
    expect(offer(inRound(s, 3), memory)?.to).toBe("p2");
  });
});

describe("bot-vs-bot games", { timeout: 60_000 }, () => {
  it("finish without invariant or legal-action failures (2–8 players, every map, both presets)", () => {
    const variants = [
      ["classic", "classic"],
      ["classic", "pakistan"],
      ["quick", "classic"],
      ["quick", "pakistan"],
      ["classic", "japan"],
      ["quick", "japan"],
    ] as const;
    for (let i = 0; i < 14; i++) {
      const [preset, map] = variants[i % variants.length]!;
      const r = runBotGame(
        {
          config: configFromPreset(preset, { mapId: map }),
          seed: `unit-${i}`,
          seats: seats(2 + (i % 7)),
        },
        { checkLegalActions: true },
      );
      expect(r.failure, `seed unit-${i}`).toBeNull();
      expect(r.final.result).not.toBeNull();
    }
  });
});

describe("bot levels", () => {
  const decideAs = (s: EstatesState, me: string, level: "easy" | "normal" | "hard") =>
    chooseAction(playerView(s, me), getLegalActions(s, me), me, newBotMemory(), profileFor(level));

  it("plays Normal for seats without a level (older saves, online seats)", () => {
    expect(profileFor(undefined)).toBe(DEFAULT_PROFILE);
    expect(BOT_PROFILES.normal).toBe(DEFAULT_PROFILE);
  });

  it("Easy never proposes trades; Normal and Hard do", () => {
    const s = own(
      own(newGame({ players: 3 }), "p1", "willow-walk", "ferry-road"),
      "p2",
      "boathouse-row",
    );
    expect(decideAs(s, "p1", "easy")).toEqual({ type: "roll" });
    expect(decideAs(s, "p1", "normal").type).toBe("proposeTrade");
    expect(decideAs(s, "p1", "hard").type).toBe("proposeTrade");
  });

  it("Hard mortgages spare lots before selling buildings when in debt", () => {
    let s = own(newGame({ players: 3 }), "p1", "willow-walk", "ferry-road", "boathouse-row");
    s = own(s, "p1", "north-station");
    s = edit(s, (x) => {
      for (const id of ["willow-walk", "ferry-road", "boathouse-row"]) {
        x.properties[tileIndex(x, id)]!.buildings = 1;
      }
      x.bank.houses = (x.bank.houses ?? 32) - 3;
    });
    s = own(s, "p2", "mill-lane", "tanners-yard");
    s = edit(s, (x) => {
      x.properties[1]!.buildings = 5;
      x.properties[3]!.buildings = 5;
      x.bank.hotels = 10;
    });
    s = setCash(placeAt(s, "p1", 39), "p1", 0);
    rigDice(1, 1); // -> 1 Mill Lane with a hotel
    s = act(s, "p1", { type: "roll" }).state;
    expect(s.turn.phase.kind).toBe("debt");
    expect(decideAs(s, "p1", "normal").type).toBe("sellBuilding");
    expect(decideAs(s, "p1", "hard")).toEqual({
      type: "mortgage",
      tile: tileIndex(s, "north-station"),
    });
  });

  it("each seat plays its own level in simulations", () => {
    const r = runBotGame({
      config: configFromPreset("quick", { mapId: "classic" }),
      seed: "levels-unit",
      seats: [
        { id: "e", name: "Easy", isBot: true, botLevel: "easy" },
        { id: "h", name: "Hard", isBot: true, botLevel: "hard" },
        { id: "n", name: "Normal", isBot: true },
      ],
    });
    expect(r.failure).toBeNull();
    expect(r.log.some((x) => x.actor === "e" && x.action.type === "proposeTrade")).toBe(false);
  });
});
