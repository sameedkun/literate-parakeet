import { describe, expect, it } from "vitest";
import { randomInt, seedRng, type RngState } from "../../../core/rng";
import type { ActionEnvelope } from "../../../core/game-module";
import { estatesModule } from "..";
import { applyAction } from "../apply";
import { checkInvariants } from "../invariants";
import { getLegalActions } from "../legal";
import { pending } from "../pending";
import { setup } from "../setup";
import { configFromPreset } from "../config/presets";
import type { RuleOverrides } from "../config/rules";
import type { EstatesAction, LegalAction } from "../types/actions";
import type { EstatesState, TradeBundle } from "../types/state";
import { playerView } from "../view";
import { act, actError, newGame, rigDice, seats } from "./helpers";

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

describe("engine contract", () => {
  it("never mutates the input state", () => {
    const s = deepFreeze(newGame());
    rigDice(1, 4);
    expect(() => act(s, "p1", { type: "roll" })).not.toThrow();
  });

  it("only the host sends system actions, and the host can't act for players", () => {
    const s = newGame();
    expect(actError(s, "p1", { type: "timeout" })).toBe("SYSTEM_ONLY");
    expect(actError(s, "p1", { type: "endByTimeLimit" })).toBe("SYSTEM_ONLY");
    expect(actError(s, "system", { type: "roll" })).toBe("SYSTEM_ONLY");
    expect(actError(s, "nobody", { type: "roll" })).toBe("UNKNOWN_ACTOR");
  });

  it("rejects malformed actions from untrusted clients", () => {
    const s = newGame();
    const bad = [{ type: "roll", extra: 1 }, { type: "nope" }, { type: "bid", amount: 1.5 }, null];
    for (const action of bad) {
      const r = applyAction(s, { actor: "p1", action: action as unknown as EstatesAction });
      expect(r.ok ? "ok" : r.error.code).toBe("INVALID_ACTION");
    }
  });

  it("timeout applies the default move for each phase", () => {
    let s = newGame({ players: 2 });
    rigDice(2, 4); // preRoll -> roll -> Willow Walk buy decision
    s = act(s, "system", { type: "timeout" }).state;
    expect(s.turn.phase.kind).toBe("buyDecision");
    s = act(s, "system", { type: "timeout" }).state; // decline -> auction
    expect(s.turn.phase.kind).toBe("auction");
    s = act(s, "system", { type: "timeout" }).state; // p2 passes
    s = act(s, "system", { type: "timeout" }).state; // p1 passes -> unsold
    expect(s.turn.phase.kind).toBe("postRoll");
    s = act(s, "system", { type: "timeout" }).state; // end turn
    expect(s.turn.player).toBe("p2");
  });

  it("playerView hides the RNG and deck order", () => {
    const s = newGame();
    const view = playerView(s, "p1");
    expect(view).not.toHaveProperty("rng");
    expect(view.decks).toEqual({ fortune: { remaining: 16 }, fund: { remaining: 14 } });
    expect(JSON.stringify(view)).not.toContain("drawPile");
    expect(view.derived.netWorth).toEqual({ p1: 1500, p2: 1500 });
    expect(playerView(s, null).viewer).toBeNull();
  });

  it("pending reports who must act and the configured timer", () => {
    expect(pending(newGame())).toEqual({ actors: ["p1"], timeout: null, replies: [] });
    const timed = newGame({ rules: { timers: { turnSeconds: 90, bidSeconds: 15 } } });
    expect(pending(timed)).toEqual({
      actors: ["p1"],
      timeout: { kind: "turn", seconds: 90, clock: "turn:1:p1" },
      replies: [],
    });
  });

  it("implements the GameModule interface", () => {
    const r = estatesModule.setup({
      config: configFromPreset("classic"),
      seed: "m",
      seats: seats(3),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(estatesModule.isOver(r.value)).toBeNull();
    expect(estatesModule.getLegalActions(r.value, r.value.turn.player)).toContainEqual({
      type: "roll",
    });
  });
});

// ------------------------------------------------------------------------------------------
// Fuzz: random legal play with invariant checks after every action, plus exact replay.
// ------------------------------------------------------------------------------------------

function pick<T>(rng: RngState, items: readonly T[]): [T, RngState] {
  const [i, next] = randomInt(rng, items.length);
  return [items[i] as T, next];
}

function randomBundle(rng: RngState, state: EstatesState, owner: string): [TradeBundle, RngState] {
  const mine = Object.entries(state.properties)
    .filter(([, ps]) => ps.owner === owner)
    .map(([k]) => Number(k));
  const cash = state.players.find((p) => p.id === owner)?.cash ?? 0;
  let coin: number;
  [coin, rng] = randomInt(rng, 2);
  const tiles: number[] = [];
  if (coin === 1 && mine.length > 0) {
    let tile: number;
    [tile, rng] = pick(rng, mine);
    tiles.push(tile);
  }
  let amount: number;
  [amount, rng] = randomInt(rng, Math.min(cash, 150) + 1);
  return [{ cash: amount, tiles, jailCards: [] }, rng];
}

function concretize(
  rng: RngState,
  legal: LegalAction,
  state: EstatesState,
  actor: string,
): [EstatesAction | null, RngState] {
  switch (legal.type) {
    case "bid": {
      const span = Math.min(legal.max, legal.min + 120) - legal.min + 1;
      const [x, next] = randomInt(rng, span);
      return [{ type: "bid", amount: legal.min + x }, next];
    }
    case "build":
    case "sellBuilding":
    case "mortgage":
    case "unmortgage": {
      const [tile, next] = pick(rng, legal.tiles);
      return [{ type: legal.type, tile }, next];
    }
    case "proposeTrade": {
      let to: string;
      let give: TradeBundle;
      let receive: TradeBundle;
      [to, rng] = pick(rng, legal.partners);
      [give, rng] = randomBundle(rng, state, actor);
      [receive, rng] = randomBundle(rng, state, to);
      return [{ type: "proposeTrade", to, give, receive }, rng];
    }
    case "counterTrade": {
      const offer = state.trades.find((t) => t.id === legal.tradeId);
      if (!offer) return [null, rng];
      let give: TradeBundle;
      let receive: TradeBundle;
      [give, rng] = randomBundle(rng, state, actor);
      [receive, rng] = randomBundle(rng, state, offer.from);
      return [{ type: "counterTrade", tradeId: legal.tradeId, give, receive }, rng];
    }
    case "chooseShortcut": {
      const [steps, next] = pick(rng, legal.steps);
      return [{ type: "chooseShortcut", steps }, next];
    }
    case "chooseDestination": {
      const [tile, next] = pick(rng, legal.tiles);
      return [{ type: "chooseDestination", tile }, next];
    }
    default:
      return [legal, rng];
  }
}

/** Management actions: chosen about a quarter of the time so games still progress. */
const ASSET_TYPES = new Set<string>([
  "build",
  "sellBuilding",
  "mortgage",
  "unmortgage",
  "proposeTrade",
  "cancelTrade",
]);
/** Random trade contents may be refused by validation (that's fine: the template is a shape). */
const TEMPLATE_ERRORS = new Set([
  "INVALID_TRADE",
  "INSUFFICIENT_FUNDS",
  "HAS_BUILDINGS",
  "NOT_OWNER",
  "TRADE_LIMIT",
]);
function playRandom(
  seed: string,
  players: number,
  maxActions: number,
  tweaks: RuleOverrides = {},
  resignChance = 0, // per mille, per action
) {
  const config = configFromPreset("classic", { tweaks });
  const setupResult = setup({ config, seed, seats: seats(players) });
  if (!setupResult.ok) throw new Error(setupResult.error.message);
  let state: EstatesState = setupResult.value;
  const initial = state;
  const log: ActionEnvelope<EstatesAction>[] = [];
  let rng = seedRng(`policy-${seed}`);
  let bankruptcies = 0;
  let debts = 0;
  let builds = 0;
  let mortgages = 0;
  let trades = 0;
  for (let n = 0; n < maxActions && !state.result; n++) {
    const who = pending(state);
    if (!who) break;
    if (resignChance > 0) {
      // Now and then a random active player resigns, in any phase (resign isn't listed as legal).
      let r100: number;
      [r100, rng] = randomInt(rng, 1000);
      if (r100 < resignChance) {
        const alive = state.players.filter((p) => p.status === "active").map((p) => p.id);
        let quitter: string;
        [quitter, rng] = pick(rng, alive);
        const r = applyAction(state, { actor: quitter, action: { type: "resign" } });
        if (!r.ok) throw new Error(`resign failed: ${quitter} -> ${r.error.code}`);
        const violations = checkInvariants(state, r.value.state, r.value.events);
        expect(violations, `seed ${seed}, action ${n}: ${quitter} resigns`).toEqual([]);
        state = r.value.state;
        log.push({ actor: quitter, action: { type: "resign" } });
        continue;
      }
    }
    // The primary actor usually acts; trade responders get a turn now and then.
    let actorRoll: number;
    [actorRoll, rng] = randomInt(rng, 3);
    const responders = who.actors.slice(1);
    let actor = who.actors[0]!;
    if (actorRoll === 0 && responders.length > 0) [actor, rng] = pick(rng, responders);
    const options = getLegalActions(state, actor);
    expect(
      options.length,
      `no legal actions for ${actor} in ${state.turn.phase.kind}`,
    ).toBeGreaterThan(0);
    // Prefer moves that advance the game; manage assets about a quarter of the time.
    const assets = options.filter((o) => ASSET_TYPES.has(o.type));
    const progress = options.filter((o) => !ASSET_TYPES.has(o.type));
    let roll: number;
    [roll, rng] = randomInt(rng, 4);
    const pool = assets.length > 0 && (roll === 0 || progress.length === 0) ? assets : progress;
    let choice: LegalAction;
    [choice, rng] = pick(rng, pool);
    let action: EstatesAction | null;
    [action, rng] = concretize(rng, choice, state, actor);
    if (!action) continue;
    const r = applyAction(state, { actor, action });
    if (!r.ok) {
      const fromTemplate = choice.type === "proposeTrade" || choice.type === "counterTrade";
      if (fromTemplate && TEMPLATE_ERRORS.has(r.error.code)) continue;
      throw new Error(`legal action failed: ${actor} ${JSON.stringify(action)} -> ${r.error.code}`);
    }
    const violations = checkInvariants(state, r.value.state, r.value.events);
    expect(violations, `seed ${seed}, action ${n}: ${JSON.stringify(action)}`).toEqual([]);
    state = r.value.state;
    log.push({ actor, action });
    for (const e of r.value.events) {
      if (e.type === "bankrupt") bankruptcies++;
      if (e.type === "debtOpened") debts++;
      if (e.type === "buildingChanged" && e.to > e.from) builds++;
      if (e.type === "mortgageChanged" && e.mortgaged) mortgages++;
      if (e.type === "tradeResolved" && e.outcome === "accepted") trades++;
    }
  }
  return { initial, final: state, log, bankruptcies, debts, builds, mortgages, trades };
}

describe("random legal play", { timeout: 60_000 }, () => {
  it("keeps every invariant over many seeded games with default rules (2–8 players)", () => {
    for (let i = 0; i < 25; i++) playRandom(`fuzz-${i}`, 2 + (i % 7), 1500);
  });

  it("keeps every invariant with the speed die and Free Parking jackpot on", () => {
    for (let i = 0; i < 15; i++) {
      playRandom(`speed-${i}`, 2 + (i % 7), 1500, { speedDie: true, freeParkingJackpot: true });
    }
  });

  it("exercises building, hotels and mortgages with a scarce building supply", () => {
    let builds = 0;
    let mortgages = 0;
    for (let i = 0; i < 15; i++) {
      const r = playRandom(`build-${i}`, 2 + (i % 7), 2000, {
        startingCash: 3000,
        dealStartingProperties: 3,
        houseSupply: 8,
        hotelSupply: 2,
      });
      builds += r.builds;
      mortgages += r.mortgages;
    }
    expect(builds).toBeGreaterThan(20);
    expect(mortgages).toBeGreaterThan(20);
  });

  it("exercises trades (propose, counter, accept, stale and cancelled offers)", () => {
    let trades = 0;
    for (let i = 0; i < 15; i++) {
      trades += playRandom(`trade-${i}`, 2 + (i % 7), 2000, {
        startingCash: 2500,
        dealStartingProperties: 2,
      }).trades;
    }
    expect(trades).toBeGreaterThan(10);
  });

  it("survives resignations at random moments (any phase, any player)", () => {
    for (let i = 0; i < 40; i++) {
      playRandom(
        `resign-${i}`,
        3 + (i % 6),
        2500,
        { startingCash: 1500, dealStartingProperties: 2 },
        8,
      );
    }
  });

  it("reaches debt, bankruptcy and game end under pressure (low cash, turn limit)", () => {
    let finished = 0;
    let bankruptcies = 0;
    let debts = 0;
    for (let i = 0; i < 25; i++) {
      const r = playRandom(`pressure-${i}`, 2 + (i % 7), 3000, {
        startingCash: 250,
        turnLimit: 40,
      });
      if (r.final.result) finished++;
      bankruptcies += r.bankruptcies;
      debts += r.debts;
    }
    expect(finished).toBe(25);
    expect(debts).toBeGreaterThan(10);
    expect(bankruptcies).toBeGreaterThan(5);
  });

  it("replaying (setup, log) reproduces the exact final state", () => {
    const { initial, final, log } = playRandom("replay", 4, 800);
    let s = initial;
    for (const entry of log) {
      const r = applyAction(s, entry);
      if (!r.ok) throw new Error(r.error.message);
      s = r.value.state;
    }
    expect(s).toEqual(final);
  });
});
