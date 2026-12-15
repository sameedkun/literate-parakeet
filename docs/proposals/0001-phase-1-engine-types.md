# Proposal 0001 — Phase 1 engine types and schemas

**Status:** approved 2026-12-14 (decisions in §12). Implementation proceeds milestone by
milestone. As each part lands, its content moves into `docs/architecture.md`,
`docs/game/rules.md` and `docs/game/maps.md`. Once all of it has moved, this file is deleted.

Game id: `estates` (working name). Every TypeScript snippet is the proposed public shape;
internal helpers are omitted.

---

## 1. Folder structure

```
packages/engine/
  src/
    index.ts                 public API (re-exports below)
    core/
      rng.ts                 sfc32 seeded RNG; state is 4 uint32s stored in game state
      result.ts              Result<T, E>
      game-module.ts         GameModule interface (the platform ↔ game contract)
    games/estates/
      index.ts               estatesModule: GameModule<...>
      types/
        state.ts             EstatesState, PlayerState, PropertyState, Phase, ...
        actions.ts           EstatesAction, LegalAction
        events.ts            EstatesEvent
        errors.ts            ActionError codes
      config/
        rules.ts             RuleConfig type + DEFAULT_RULES
        presets.ts           "classic", "quick"
      maps/
        schema.ts            MapDefinition types + zod schema + semantic validation
        classic.json         original 40-tile board
        pakistan.json        40-tile Pakistan board
        index.ts             map registry
      setup.ts               createGame(config, seed, seats)
      apply.ts               applyAction dispatcher
      legal.ts               getLegalActions
      view.ts                playerView
      mechanics/
        movement.ts  dice.ts  rent.ts  purchase.ts  auction.ts  cards.ts  jail.ts
        building.ts  mortgage.ts  trade.ts  debt.ts  endgame.ts  networth.ts
      bot/
        heuristic.ts         uses only getLegalActions + playerView
      invariants.ts          pure invariant checks (used by tests, sim, and debug viewer)
      __tests__/             one test file per mechanic + tricky-case suites
  sim/                       Node-only (outside src/, so purity lint doesn't apply)
    simulate.ts              CLI: pnpm sim --games 50 --players 2-6 --seed-prefix ci
    replay.ts                CLI: pnpm replay sim-failures/<seed>.json
apps/web/src/debug/          debug viewer (milestone 6)
```

New engine dependency: **zod** (v4), for runtime validation of map JSON and for exporting a JSON
Schema that gives autocompletion when editing map files (and, later, the map editor). The new
dev dependency **tsx** runs the `sim/` CLIs.

## 2. Platform contract (game-agnostic)

```ts
// core/result.ts
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

// core/game-module.ts
export type PlayerId = string; // opaque seat id assigned by the host ("p1".."p6")
export type Actor = PlayerId | "system"; // "system" = the host (timeouts, time limit)

export interface Seat {
  id: PlayerId;
  name: string;
  isBot: boolean;
}

// Everything needed to start a game. Replays = GameSetup + ActionLog.
export interface GameSetup<Config> {
  config: Config;
  seed: string;
  seats: Seat[];
}

// The action as the engine receives it: who did what.
export interface ActionEnvelope<Action> {
  actor: Actor;
  action: Action;
}
export type ActionLog<Action> = ActionEnvelope<Action>[];

export interface GameModule<Config, State, Action, Event, View, Legal> {
  id: string;
  setup(setup: GameSetup<Config>): Result<State, SetupError>;
  applyAction(state: State, envelope: ActionEnvelope<Action>): Result<{ state: State; events: Event[] }, ActionError>;
  getLegalActions(state: State, playerId: PlayerId): Legal[];
  playerView(state: State, viewer: PlayerId | null): View; // null = spectator
  isOver(state: State): GameResult | null;
  // ADDITION to the 5-function interface (needs your OK): who the game waits on, and the
  // timer that applies. Hosts need this for timers, bot takeover and "waiting for…" UI.
  pending(state: State): Pending | null;
}

export interface Pending {
  actors: PlayerId[];                        // who must act
  timeout: { kind: TimeoutKind; seconds: number } | null; // null = no timer configured
}
export type TimeoutKind = "turn" | "bid" | "tradeResponse" | "debt" | "choice";

export interface GameResult {
  reason: "lastPlayerStanding" | "turnLimit" | "timeLimit";
  ranking: PlayerId[]; // winner first
  winners: PlayerId[]; // ties possible on limits
}
```

**Deviations from the architecture rules, for your sign-off:**

- `applyAction(state, envelope)` takes `{ actor, action }` rather than a bare action. The engine
  has to know who acted, since several players can act out of turn (bidding, answering trades,
  paying debts), and `"system"` is the host's timeouts. Function names match the rules.
- `pending(state)` is a sixth function on the interface (see the comment above).
- Reproducibility is from `(GameSetup, ActionLog)`, i.e. `(config, seed, seats, [actor, action][])`.
  The seats belong in the tuple because they set the player count and ids.

`applyAction` never throws for bad input; it returns `{ ok: false, error: { code, message } }`.
Client action IDs (for idempotent retries) are a **host** concern: the server dedupes them and
stores `{ clientActionId, actor, action }` in its log. The engine never sees them.

**Money is always an integer.** Map values must be integers (the validator enforces this).
Derived amounts are rounded in the player's disfavour, so the bank never pays out fractions:
mortgage value = `floor(price / 2)` unless set; interest = `ceil(mortgage × pct / 100)`;
building sell-back = `floor(cost × rate)`.

## 3. Seeded RNG

```ts
export interface RngState { a: number; b: number; c: number; d: number } // sfc32, uint32 each
export function seedRng(seed: string): RngState;               // cyrb128 hash of the seed
export function nextUint32(rng: RngState): [number, RngState]; // pure: returns new state
export function rollDie(rng: RngState, sides: number): [number, RngState];
export function shuffle<T>(rng: RngState, items: readonly T[]): [T[], RngState];
```

Everything random (turn order, dealt properties, deck shuffles, dice) draws from `state.rng` in a
fixed order, so `(config, seed, actionLog)` replays bit-for-bit.

## 4. Rule config

```ts
export interface RuleConfig {
  // Setup
  startingCash: number;                    // 1500
  randomizeTurnOrder: boolean;             // true
  dealStartingProperties: number;          // 0 = off; else N random properties per player, free

  // Movement and GO
  goSalary: number;                        // 200
  goExactLandingBonus: boolean;            // false; true = salary x2 when landing exactly on GO
  speedDie: boolean;                       // false; see §4.1
  maxConsecutiveDoubles: number;           // 3; the Nth double sends you to jail

  // Buying
  auctionOnDecline: boolean;               // true; false = declined property stays with the bank
  auctionMode: "turnOrder";                // "turnOrder"; enum so "realtime" can be added later
  auctionMinIncrement: number;             // 10 (first bid can be any amount ≥ 1)

  // Rent
  doubleRentOnFullUnbuiltSet: boolean;     // true
  rentWhileInJail: boolean;                // true (false = no rent collected while you're in jail)
  mortgagedBreaksSetBonus: boolean;        // false (a mortgaged lot still counts towards a full set; it just earns no rent)

  // Free Parking
  freeParkingJackpot: boolean;             // false; true = taxes, card fees and jail fines go to the pot
  freeParkingJackpotSeed: number;          // 0; bank adds this to the pot each time it's emptied

  // Jail
  jailFine: number;                        // 50
  maxJailTurns: number;                    // 3; after the last failed roll, the fine is forced and you move

  // Building
  evenBuild: boolean;                      // true (build and sell evenly within a group)
  limitedBuildings: boolean;               // true
  houseSupply: number;                     // 32
  hotelSupply: number;                     // 12
  buildingSellbackRate: number;            // 0.5

  // Mortgage
  mortgageInterestPct: number;             // 10; unmortgage = value + interest; on trade receipt the receiver pays interest now

  // Ending
  turnLimit: number | null;                // null; counted in rounds (every live player has had a turn)
  timeLimitMinutes: number | null;         // null; enforced by the host, which sends {type:"endByTimeLimit"}

  // Timers: data only. The engine reports them through pending(); the host runs the clock and
  // sends {type:"timeout"}. null = no timer (offline / pass-and-play default).
  timers: {
    turnSeconds: number | null;            // 90 online (preRoll, postRoll, buyDecision, jail)
    bidSeconds: number | null;             // 15
    tradeResponseSeconds: number | null;   // 30
    debtSeconds: number | null;            // 120
    choiceSeconds: number | null;          // 20 (speed-die choices)
  };
}

export const DEFAULT_RULES: RuleConfig = { /* the defaults above */ };

export interface Preset {                  // a "variant"
  id: string;                              // "classic" | "quick"
  name: string;
  description: string;
  mapId: string;
  rules: Partial<RuleConfig>;
}

// Fully resolved, self-contained: a replay never depends on map files that change later.
export interface GameConfig {
  presetId: string | null;
  map: MapDefinition;                      // embedded copy
  rules: RuleConfig;                       // DEFAULT_RULES ← preset.rules ← room tweaks
}
```

Presets:

| Preset    | Map     | Overrides                                                                    |
| --------- | ------- | ---------------------------------------------------------------------------- |
| `classic` | classic | none                                                                         |
| `quick`   | classic | `startingCash: 2500`, `dealStartingProperties: 2`, `turnLimit: 30`, `speedDie: true` |

### 4.1 Speed die (when enabled)

Used only after a player's first pass of GO. Faces: `1, 2, 3, express, express, shortcut`.
**Express** (after moving normally): advance to the next unowned property, or if none is left, to
the next tile where you owe rent. **Shortcut:** move by either white die or their sum (player
chooses). **Triple** (all three dice show the same number): move to any tile. Doubles are judged on
the two white dice only. Original face names; the mechanic is generic.

## 5. Map and deck schema (JSON)

```ts
export interface MapDefinition {
  schemaVersion: 1;
  id: string;                    // "classic"
  name: string;
  currency: { symbol: string; position: "prefix" | "suffix" }; // "$" / "₨"
  groups: ColorGroup[];
  tiles: TileDef[];              // length 32 | 40 | 48; index 0 must be "go"
  decks: DeckDef[];
}

export interface ColorGroup {
  id: string;                    // "g1"
  name: string;                  // "Gilgit-Baltistan"
  color: string;                 // "#8B5A2B"
  houseCost: number;
  hotelCost?: number;            // defaults to houseCost
}

export type TileDef =
  | { kind: "go"; name: string }
  | { kind: "property"; id: string; name: string; group: string; price: number;
      mortgage?: number;                                      // defaults to price / 2
      rent: [number, number, number, number, number, number] } // base, 1–4 houses, hotel
  | { kind: "transit"; id: string; name: string; price: number; mortgage?: number;
      rent: number[] }                                        // by number of transit tiles owned (1..n)
  | { kind: "utility"; id: string; name: string; price: number; mortgage?: number;
      diceMultiplier: number[] }                              // by number of utilities owned
  | { kind: "tax"; name: string; amount: number }
  | { kind: "card"; name: string; deck: string }              // deck id
  | { kind: "jail"; name: string }                            // "Just Visiting" / jail
  | { kind: "goToJail"; name: string }
  | { kind: "freeParking"; name: string };

export interface DeckDef {
  id: string;                    // "fortune"
  name: string;                  // "Fortune"
  cards: CardDef[];
}

export interface CardDef {
  id: string;
  text: string;
  effect: CardEffect;
  copies?: number;               // default 1
}

export type CardEffect =
  | { kind: "moveTo"; tile: number; collectGo: boolean }          // "Advance to X"
  | { kind: "moveBy"; steps: number }                             // negative = move back
  | { kind: "moveToNearest"; tileKind: "transit" | "utility";
      rentMultiplier?: number;                                    // transit: e.g. 2x rent
      fixedDiceMultiplier?: number }                              // utility: e.g. 10x a fresh roll
  | { kind: "bank"; amount: number }                              // + collect, − pay
  | { kind: "eachPlayer"; amount: number }                        // + collect from each, − pay each
  | { kind: "repairs"; perHouse: number; perHotel: number }
  | { kind: "goToJail" }
  | { kind: "getOutOfJail" };                                     // kept until used or traded
```

**Validator** (`parseMap(json): Result<MapDefinition, MapError[]>`): zod shape check plus
semantic checks: length is 32, 40 or 48; exactly one `go` (index 0), `jail` and `goToJail`; every
group has 2–4 properties; ids are unique; every card tile references an existing deck;
`moveTo` targets are in range; at least one transit tile if a deck uses `moveToNearest transit`.

**Excerpt of the original Classic map** (names and values are original; final values are tuned
in milestone 1):

```json
{
  "schemaVersion": 1,
  "id": "classic",
  "name": "Classic",
  "currency": { "symbol": "$", "position": "prefix" },
  "groups": [{ "id": "g1", "name": "Old Town", "color": "#7a4b2a", "houseCost": 40 }],
  "tiles": [
    { "kind": "go", "name": "Start" },
    { "kind": "property", "id": "mill-lane", "name": "Mill Lane", "group": "g1", "price": 70,
      "rent": [5, 25, 70, 190, 330, 470] },
    { "kind": "card", "name": "Community Fund", "deck": "fund" },
    { "kind": "transit", "id": "north-station", "name": "North Station", "price": 180,
      "rent": [20, 45, 90, 180] }
  ],
  "decks": [
    { "id": "fortune", "name": "Fortune", "cards": [
      { "id": "f-nearest-station", "text": "Catch the express to the nearest station. Pay the owner double.",
        "effect": { "kind": "moveToNearest", "tileKind": "transit", "rentMultiplier": 2 }, "copies": 2 }
    ] }
  ]
}
```

**Pakistan map sketch** (proposed groups, cheapest to most expensive):

| Group | Region | Cities |
| ----- | ------ | ------ |
| 1 (2) | Gilgit-Baltistan | Skardu, Gilgit |
| 2 (3) | Balochistan | Turbat, Gwadar, Quetta |
| 3 (3) | Interior Sindh | Larkana, Sukkur, Hyderabad |
| 4 (3) | Khyber Pakhtunkhwa | Mardan, Abbottabad, Peshawar |
| 5 (3) | South Punjab | Dera Ghazi Khan, Bahawalpur, Multan |
| 6 (3) | Central Punjab | Sialkot, Gujranwala, Faisalabad |
| 7 (2) | Potohar | Murree, Rawalpindi |
| 8 (3) | The Big Three | Islamabad, Lahore, Karachi |

Group 8 has 3 cities, as you asked, so the board is 2-3-3-3-3-3-**2-3** instead of ending in a
pair; it's still 22 properties on 40 tiles. Transit: Karachi Cantonment Station, Lahore Junction,
Rawalpindi Station, Allama Iqbal Airport. Utilities: Tarbela Hydropower, Indus Waterworks. Decks:
"Qismat" (fortune) and "Baitul Maal" (community fund). Currency: ₨, with prices on the same
scale as Classic so the rules work unchanged.

## 6. Game state

```ts
export type Party = PlayerId | "bank" | "pot"; // "pot" = Free Parking jackpot

export interface EstatesState {
  v: 1;                                   // state schema version
  config: GameConfig;                     // immutable after setup
  rng: RngState;                          // hidden by playerView
  seq: number;                            // number of actions applied so far
  round: number;                          // 1-based; +1 when turn order wraps
  players: PlayerState[];                 // in turn order
  properties: Record<number, PropertyState>; // keyed by tile index (buyable tiles only)
  bank: { houses: number | null; hotels: number | null }; // remaining supply; null = unlimited (Infinity is not JSON-safe)
  pot: number;
  decks: Record<string, DeckState>;
  turn: TurnState;
  trades: TradeOffer[];                   // open offers
  nextTradeId: number;
  result: GameResult | null;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  cash: number;
  position: number;
  status: "active" | "bankrupt";
  jail: { turnsServed: number } | null;   // null = not in jail
  jailCards: CardRef[];                   // get-out-of-jail cards held
  hasPassedGo: boolean;                   // gates the speed die
}

export interface PropertyState {
  owner: PlayerId | null;
  mortgaged: boolean;
  buildings: 0 | 1 | 2 | 3 | 4 | 5;       // 5 = hotel; always 0 for transit/utility
}

export interface DeckState {
  drawPile: string[];                     // card instance ids; top = index 0; hidden by playerView
  // Drawn cards go to the bottom; a held jail card is out of the pile until used.
}
export interface CardRef { deck: string; card: string }

export interface TurnState {
  player: PlayerId;                       // whose turn it is
  doublesThisTurn: number;
  lastRoll: DiceRoll | null;
  phase: Phase;
}

export interface DiceRoll { dice: [number, number]; speed?: SpeedFace }
export type SpeedFace = 1 | 2 | 3 | "express" | "shortcut";

export type Phase =
  | { kind: "preRoll" }                                   // roll, or manage (build/mortgage/trade); jail options if jailed
  | { kind: "buyDecision"; tile: number }
  | { kind: "auction"; auction: AuctionState }
  | { kind: "speedChoice"; options: SpeedChoice }         // shortcut or triple destination
  | { kind: "debt"; debts: Debt[]; resume: ResumeAfter }  // debtors act one at a time, in order
  | { kind: "postRoll"; canRollAgain: boolean }           // manage, then roll again (doubles) or end turn
  | { kind: "gameOver" };

export interface AuctionState {
  tile: number;
  highBid: number;                        // 0 = no bid yet
  highBidder: PlayerId | null;
  active: PlayerId[];                     // still in, in bidding order
  nextBidder: PlayerId;
  queue: number[];                        // further lots (bank bankruptcy auctions several tiles)
  resume: ResumeAfter;
}

export interface Debt {
  debtor: PlayerId;
  payments: { to: Party; amount: number }[]; // one debt can owe several parties ("pay each player")
  reason: "rent" | "tax" | "card" | "jailFine" | "mortgageInterest" | "repairs";
}

export type ResumeAfter = "postRoll" | "endTurn" | "preRoll"; // where the turn continues afterwards

export interface TradeOffer {
  id: number;
  from: PlayerId;
  to: PlayerId;
  give: TradeBundle;                      // from → to
  receive: TradeBundle;                   // to → from
  counterOf: number | null;
}
export interface TradeBundle { cash: number; tiles: number[]; jailCards: CardRef[] }
```

`pending(state)` derives who must act (and which timer applies): the turn player, the next bidder, the current
debtor, or anyone holding an open trade offer addressed to them.

## 7. Actions

```ts
export type EstatesAction =
  // Turn
  | { type: "roll" }
  | { type: "endTurn" }
  // Jail (in preRoll while jailed; rolling = trying for doubles)
  | { type: "payJailFine" }
  | { type: "useJailCard"; deck: string }
  // Buying and auctions
  | { type: "buy" }
  | { type: "decline" }
  | { type: "bid"; amount: number }
  | { type: "passBid" }
  // Speed die
  | { type: "chooseShortcut"; steps: number }
  | { type: "chooseDestination"; tile: number }
  // Assets (allowed in preRoll, postRoll, and by the debtor during debt)
  | { type: "build"; tile: number }                     // +1 level
  | { type: "sellBuilding"; tile: number }              // −1 level, refund at sellback rate
  | { type: "mortgage"; tile: number }
  | { type: "unmortgage"; tile: number }
  // Trades
  | { type: "proposeTrade"; to: PlayerId; give: TradeBundle; receive: TradeBundle }
  | { type: "counterTrade"; tradeId: number; give: TradeBundle; receive: TradeBundle }
  | { type: "acceptTrade"; tradeId: number }
  | { type: "rejectTrade"; tradeId: number }
  | { type: "cancelTrade"; tradeId: number }
  // Debt
  | { type: "payDebt" }
  | { type: "declareBankruptcy" }
  | { type: "resign" }                                   // leaves the game: bankruptcy to the bank
  // System only (actor === "system")
  | { type: "timeout" }                                  // default for the pending actor: pass bid, decline, end turn, …
  | { type: "endByTimeLimit" };

// What getLegalActions returns: concrete actions, plus bounded templates for parametric ones.
export type LegalAction =
  | Exclude<EstatesAction, { type: "bid" | "build" | "sellBuilding" | "mortgage" | "unmortgage" | "proposeTrade" | "chooseShortcut" | "chooseDestination" }>
  | { type: "bid"; min: number; max: number }
  | { type: "build" | "sellBuilding" | "mortgage" | "unmortgage"; tiles: number[] }
  | { type: "proposeTrade"; partners: PlayerId[] }      // contents validated on apply
  | { type: "chooseShortcut"; steps: number[] }
  | { type: "chooseDestination"; tiles: number[] };
```

Key behaviours:

- **Auctions (`auctionMode: "turnOrder"`, the only mode implemented):** bidders take turns in seat
  order, starting with the player after the one who declined. Each bidder must raise by at least
  `auctionMinIncrement` or pass, and **passing removes them from that auction permanently**. The
  last bidder left wins; if everyone passes with no bid, the property stays with the bank. This is
  deterministic, network-friendly, and easy for bots and timers (`timeout` = pass). `auctionMode`
  is an enum, so a real-time mode can be added later without a schema change (I-001).
- **Trades:**
  - Only the active player (or the current debtor in a `debt` phase) may propose. Anyone
    addressed can accept, reject or counter while the game is in `preRoll`, `postRoll` or
    `debt`, never mid-auction or mid-choice. A counter replaces the original offer.
  - **Max one open outgoing offer per player.**
  - **Auto-cancel:** all open offers are cancelled when the turn ends, and any offer is cancelled
    as soon as an asset in it changes hands (purchase, trade, bankruptcy) or a party goes
    bankrupt.
  - **Re-validated at acceptance:** an offer records each asset's state when it is made (tile
    owner, mortgaged flag, building level, jail-card holder). Acceptance is rejected
    (`TRADE_STALE`) if any of them changed, if a traded property's group has buildings, or if
    either side can't pay its cash, or in cash the interest on any mortgaged property it
    receives. So a trade never opens a debt.
- **Debt:** an unaffordable payment opens a `debt` phase for that debtor. They can sell, mortgage
  or trade, then `payDebt`, or `declareBankruptcy`. Bankruptcy to a single player transfers cash,
  property (still mortgaged), and jail cards to them. Buildings are first sold back to the bank
  and the proceeds go to the creditor. Bankruptcy to the bank returns buildings to supply and
  auctions the properties one after another; jail cards go back under their decks.
- **Bankruptcy to several creditors** (e.g. an unaffordable "pay each player" card): buildings
  are sold back to the bank first. The debtor's remaining cash is split **in proportion to the
  amount owed** to each creditor. The properties are then auctioned by the bank, and each sale's
  proceeds also go to the creditors in proportion, until each has been paid what it is owed;
  anything beyond that goes to the bank. Jail cards go back under their decks. Splits are whole
  numbers: each creditor gets the floor of its share, and leftover units go one at a time in
  seat order starting after the debtor.
- **What `timeout` does** (sent by the host for the pending actor; a bot takes over a
  disconnected seat after the grace period, so timeouts are the fallback):

  | Phase | Timeout result |
  | ----- | -------------- |
  | `preRoll` (free) | roll |
  | `preRoll` (in jail) | roll for doubles; on the last allowed jail turn the fine is forced as usual |
  | `buyDecision` | decline (→ auction if enabled) |
  | `auction` | the pending bidder passes |
  | `speedChoice` | shortcut: the sum of both dice; triple: stay on the current tile |
  | `postRoll` | roll again if doubles allow it, otherwise end turn |
  | `debt` | pay if cash now covers it, otherwise declare bankruptcy |
  | open trade offer | rejected |

- **Hotel break-down with limited supply:** selling a hotel needs 4 houses in the bank. If fewer
  are available, the hotel drops to as many houses as the bank has, and the even-build check is
  relaxed for that forced sale.

## 8. Events

```ts
export type EstatesEvent =
  | { type: "turnStarted"; player: PlayerId; round: number }
  | { type: "diceRolled"; player: PlayerId; roll: DiceRoll; doubles: boolean }
  | { type: "moved"; player: PlayerId; from: number; to: number; via: "forward" | "backward" | "teleport"; passedGo: boolean }
  | { type: "transfer"; from: Party; to: Party; amount: number; reason: TransferReason } // ALL money moves
  | { type: "propertyAcquired"; player: PlayerId; tile: number; how: "buy" | "auction" | "trade" | "bankruptcy" | "deal" }
  | { type: "cardDrawn"; player: PlayerId; deck: string; card: string; text: string }
  | { type: "jailed"; player: PlayerId; reason: "tile" | "card" | "doubles" }
  | { type: "releasedFromJail"; player: PlayerId; how: "fine" | "card" | "doubles" | "forcedFine" }
  | { type: "auctionStarted"; tile: number } | { type: "bidPlaced"; player: PlayerId; amount: number }
  | { type: "bidPassed"; player: PlayerId } | { type: "auctionEnded"; tile: number; winner: PlayerId | null; price: number }
  | { type: "buildingChanged"; tile: number; from: number; to: number }
  | { type: "mortgageChanged"; tile: number; mortgaged: boolean }
  | { type: "tradeProposed"; offer: TradeOffer } | { type: "tradeResolved"; id: number; outcome: "accepted" | "rejected" | "cancelled" | "countered" }
  | { type: "debtOpened"; debt: Debt } | { type: "debtPaid"; debtor: PlayerId }
  | { type: "bankrupt"; player: PlayerId; to: PlayerId | "bank" }
  | { type: "turnEnded"; player: PlayerId }
  | { type: "gameOver"; result: GameResult };
```

## 9. Errors

```ts
export interface ActionError {
  code:
    | "GAME_OVER" | "NOT_YOUR_TURN" | "WRONG_PHASE" | "SYSTEM_ONLY"
    | "INSUFFICIENT_FUNDS" | "NOT_OWNER" | "NOT_BUYABLE" | "ALREADY_MORTGAGED" | "NOT_MORTGAGED"
    | "INCOMPLETE_SET" | "UNEVEN_BUILD" | "NO_BUILDINGS_LEFT" | "MAX_LEVEL" | "HAS_BUILDINGS"
    | "BID_TOO_LOW" | "INVALID_TRADE" | "TRADE_NOT_FOUND" | "TRADE_STALE" | "TRADE_LIMIT" | "NO_JAIL_CARD" | "INVALID_CHOICE";
  message: string;
}
```

## 10. playerView

For Estates, nearly everything is public. `playerView` removes `rng` and every `drawPile`
(replaced by `{ remaining: number }`), so nobody can predict dice or cards, and it adds derived
fields that UIs and bots need (net worth, monopolies, rent per tile). Spectators (`viewer: null`)
get the same view.

## 11. Simulation and invariants

`pnpm sim --games N --players 2-6` runs seeded bot games (seed = `<prefix>-<i>`; player count
cycles through 2–8, per the user's 2026-12-15 instruction). After **every** action it checks:

1. Money conservation: Σ cash + pot = starting total + Σ(bank → others) − Σ(others → bank),
   computed from `transfer` events.
2. Cash ≥ 0 for every player except the debtor in a `debt` phase.
3. Buildings on board + bank supply = configured supply (when limited); levels are 0–5; nothing
   is built on transit/utility tiles; no buildings in a group that has a mortgaged lot.
4. Every buyable tile has exactly one owner or none, and bankrupt players own nothing.
5. Card conservation: every card is in its draw pile or held by exactly one player.
6. Termination: game over within 1,000 rounds **and** 50,000 actions (this catches stalling inside
   a single turn, e.g. endless mortgage/unmortgage or trade loops). Bots also cap their own
   management actions and trade proposals per turn; humans are bounded by server turn timers.
7. Legal actions are real: every concrete action from `getLegalActions` (and sampled values from
   each template, e.g. the min and max bid) applies without error, and an action outside that
   set is rejected.

On failure it writes `sim-failures/<seed>.json` = `{ setup: GameSetup, log: ActionLog, failure }`,
the same `(setup, log)` shape that replays use.
`pnpm replay <file>` re-runs it locally. CI uploads these as artifacts.

**Balance report:** after each run the simulator prints, per map, the win rate by seat position,
the average game length (rounds and actions), how games ended, and the money distribution at the
end (mean, median, and spread of net worth), so maps can be compared (e.g. Pakistan vs Classic).

## 12. Decisions on the open questions (approved 2026-12-14)

1. **Auctions:** turn order. Passing removes the player from that auction permanently.
   `auctionMode` is an enum with only `"turnOrder"` implemented.
2. **Trades:** only the active player (or a debtor) proposes; anyone answers. Max one open
   outgoing offer per player. Auto-cancel at turn end or when an asset in the offer changes hands.
   Every offer is re-validated at acceptance and rejected if any asset in it changed.
3. **Pakistan map:** approved as proposed. Milestone 5's simulation reports, per map, the win rate
   by seat, the average game length and the money distribution, so Pakistan's balance can be
   compared against Classic.
4. **Quick preset:** approved.
5. **Several creditors:** cash and auction proceeds are split in proportion to the amount owed,
   up to each creditor's claim; the remainder goes to the bank (§7).
6. **Interface:** `applyAction(state, { actor, action })` and `pending(state)` approved.
