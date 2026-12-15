# Architecture

Status: Phase 1 complete (engine, bot, simulation, debug viewer). The approved Phase 1 proposal
has been folded into this document, `game/rules.md` and `game/maps.md`; the original is in git
history (`git show 31ffeb0:docs/proposals/0001-phase-1-engine-types.md`, decisions in
`decisions/0005`).

## Big picture

```
            ┌──────────────────────── packages/engine (pure TS) ───────────────────────┐
            │  core: RNG, Result, GameModule interface                                  │
            │  games/estates: config, maps, setup, applyAction, legal actions, view,   │
            │                 bot, invariants                                           │
            └──────────────▲──────────────────▲──────────────────▲──────────────────────┘
                           │                  │                  │
      apps/web (browser)   │   apps/server (Colyseus, Node)      │  apps/desktop (Electron)
      - offline/bots       │   - authoritative online rooms      │  - embeds apps/server
      - pass-and-play      │   - timers, reconnect, bot takeover │    for LAN play
      - online client      │                                      │
```

The engine is the only place game rules exist. Everything else is a host (it runs the engine)
or a view (it renders state and events).

## Engine contract

```ts
setup({ config, seed, seats })                -> Result<State, SetupError>
applyAction(state, { actor, action })         -> Result<{ state, events }, ActionError>
getLegalActions(state, playerId)              -> LegalAction[]   // concrete actions + bounded templates
playerView(state, playerId | null)            -> View            // hides RNG state and deck order
isOver(state)                                 -> GameResult | null
pending(state)                                -> { actors, timeout, replies } | null
```

- **Pure and deterministic.** No I/O, clock, `Math.random` or timers (lint-enforced). Randomness
  comes from a seeded RNG (sfc32) whose 4×uint32 state is stored in game state.
- **Plain JSON state.** Structured-clone-safe and diffable. A game is fully reproducible from
  `(GameSetup = { config, seed, seats }, ActionLog = [{ actor, action }])`. Replays,
  reconnects, stats and simulation failure artifacts are all built on this.
- **`actor`** is a seat id or `"system"` (the host: `timeout`, `endByTimeLimit`). On the server,
  `actor` always comes from the authenticated session, never from client input.
- **Events** describe what happened (dice, movement, money transfers, cards drawn), so clients
  can animate locally without waiting on the network. All money moves as `transfer` events
  between `PlayerId | "bank" | "pot"`, which makes money-conservation checks trivial.
- **Time is data.** Rules hold timer durations. `pending()` reports who must act, the main
  actor's timer and any optional replies with their own timers. Every timer has a `clock` key:
  hosts keep **one deadline per key** (never extended or reset while the key is unchanged) and send
  `timeout` (main actor) or `timeout { reply }` (one reply) when it passes. The turn clock has one
  key per turn, so nothing that happens during the turn, trades included, can stretch it.
- **Untrusted input.** `applyAction` validates the action's shape with zod before applying it.

### Inside `applyAction`

1. Validate the action shape; check the actor (system-only actions, bankrupt players).
2. Copy the mutable parts of the state (`structuredClone`; the config, including the map, is
   immutable and shared).
3. Dispatch to the mechanic, which mutates the copy and pushes events. Rule violations throw a
   `RuleViolation`, which becomes `{ ok: false, error }`; the input state is never touched.
4. Increment `seq`; return the new state and events.

## Game state (as built)

Source of truth: `packages/engine/src/games/estates/types/` (`state.ts`, `actions.ts`, `events.ts`,
`errors.ts`). Everything is plain JSON; tiles are referred to by board index.

| Field                     | Meaning                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `v`                       | State schema version (1).                                                                                                                  |
| `config`                  | `{ presetId, map, rules }`: the full map and resolved rules, immutable after setup.                                                        |
| `rng`                     | sfc32 state (4 × uint32). Hidden by `playerView`.                                                                                          |
| `seq`, `round`            | Actions applied so far; 1-based round (increments when turn order wraps).                                                                  |
| `players[]`               | In turn order: `id, name, cash, position, status (active/bankrupt), jail ({ turnsServed } or null), jailCards[], hasPassedGo, bankruptAt`. |
| `properties{}`            | Per buyable tile: `owner, mortgaged, buildings (0–4 houses, 5 hotel)`.                                                                     |
| `bank`                    | Remaining `houses` / `hotels` (`null` = unlimited).                                                                                        |
| `pot`                     | Free Parking jackpot.                                                                                                                      |
| `decks{}`                 | `drawPile[]` of card instance ids (top first). Hidden by `playerView` (only counts shown).                                                 |
| `turn`                    | `player, doublesThisTurn, lastRoll ({ dice, speed? }), rollAgain, phase`.                                                                  |
| `trades[]`, `nextTradeId` | Open offers: `id, from, to, give, receive, counterOf, snapshot` (asset states at offer time).                                              |
| `deferredLots[]`          | Lots of players who resigned off-turn; auctioned when the current turn ends.                                                               |
| `result`                  | `null`, or `{ reason, ranking, winners }`.                                                                                                 |

### Turn phases

```
preRoll ──roll──▶ (move, resolve tile) ──▶ postRoll ──roll again / endTurn──▶ next turn
                     │
                     ├─▶ buyDecision ──buy──────────────▶ resume
                     │        └─decline─▶ auction ───────▶ resume
                     ├─▶ debt (one or more queued debts) ─▶ resume
                     └─▶ speedChoice (shortcut / any tile) ─▶ move again
gameOver (terminal)
```

Interruptions carry a **`Continuation`** saying how the turn resumes once they're settled:
`postRoll`; `moveAfterJail` (forced fine paid, now move); `speedExpress` (advance again after the
first tile); `debts` (return to a debt queue after bankruptcy auctions); `beginTurn` (start the next
turn after end-of-turn auctions). Auctions also carry a `queue` of further lots and, for bankruptcy
auctions, a `payout` of creditor claims.

Who acts (`pending()`): the turn player, the next bidder in an auction, or the first debtor in a debt
queue. Trade responders are added (as `replies`, each with its own timer) while offers can be
answered. All other players have no legal actions, except `resign`, which is always allowed and not
listed. Each player may make at most 3 trade offers per turn (`turn.offers`).

### Actions and events

- **Actions** (`EstatesAction`): `roll`, `endTurn`, `payJailFine`, `useJailCard`, `buy`, `decline`,
  `bid`, `passBid`, `chooseShortcut`, `chooseDestination`, `build`, `sellBuilding`, `mortgage`,
  `unmortgage`, `proposeTrade`, `counterTrade`, `acceptTrade`, `rejectTrade`, `cancelTrade`,
  `payDebt`, `declareBankruptcy`, `resign`; system only: `timeout`, `endByTimeLimit`. They are
  validated with zod (`types/action-schema.ts`).
- **Legal actions** (`LegalAction`): concrete actions, plus templates for parametric ones (`bid`
  with `min`/`max`; `build`/`sellBuilding`/`mortgage`/`unmortgage` with `tiles`; `proposeTrade`
  with `partners`; `counterTrade` with `tradeId`; speed choices with their options).
- **Events** (`EstatesEvent`): `turnStarted`/`turnEnded`, `diceRolled`, `moved`,
  `transfer` (every money movement, `from`/`to` ∈ player, `bank`, `pot`), `propertyAcquired`/
  `propertyReturned`, `cardDrawn`, `jailed`/`releasedFromJail`/`jailAttemptFailed`, auction events,
  `buildingChanged`, `mortgageChanged`, `tradeProposed`/`tradeResolved`, `debtOpened`/`debtPaid`,
  `bankrupt`, `gameOver`.
- **Errors** (`EstatesErrorCode`): e.g. `NOT_YOUR_TURN`, `WRONG_PHASE`, `SYSTEM_ONLY`,
  `INVALID_ACTION`, `INSUFFICIENT_FUNDS`, `UNEVEN_BUILD`, `NO_BUILDINGS_LEFT`, `TRADE_STALE`,
  `TRADE_LIMIT`.

### Invariants (`invariants.ts`, checked after every action in tests and simulations)

Money conserved apart from bank transfers; whole, non-negative cash and pot; buildings within supply,
only on properties, never with a mortgaged lot in the group; every buyable tile has one valid owner or
none; bankrupt players own nothing; every card in its pile or held by exactly one player; deferred
lots unowned; the turn belongs to an active player (or an auction is finishing); `result` ⇔
`gameOver`.

## Engine layout

```
packages/engine/src/
  core/                 rng, result, game-module (platform contract)
  games/estates/
    index.ts            estatesModule + public exports
    setup.ts apply.ts legal.ts view.ts pending.ts
    context.ts          Ctx (draft state + events), transfer(), helpers
    board.ts            pure queries: rent, net worth, groups (shared with bots/UI)
    invariants.ts       checks used by tests, the simulator and the debug viewer
    bot/               heuristic bot (view + legal actions only)
    sim/               runBotGame + replay (pure)
    mechanics/          turn, landing, purchase (incl. auctions), debt, endgame, cards…
    config/             rules (RuleConfig, defaults, zod), presets
    maps/               schema (types + zod + semantic validation), classic/pakistan JSON
    types/              state, actions (+ zod schema), events, errors
    __tests__/          per-mechanic tests, contract + fuzz tests
  scripts/              Node-only tools: gen-builtin-maps, gen-map-schema, sim/ (CLI), replay
```

## Bot and simulation

- **Bot** (`games/estates/bot/heuristic.ts`): `chooseAction(view, legal, me, memory, profile)`.
  It sees only `playerView` and `getLegalActions`, plus a small per-bot memory (which turns it
  already proposed on, how often it bid for each wanted tile, which offers it made to people).
  The memory is **derived from the action log** (`bot/memory.ts`, I-014): the bot only reads it,
  and hosts fold each applied action in with `observeBotMemory` (or rebuild it all with
  `botMemoriesFromLog` when restoring a save), so a game stays reproducible from `(setup, log)`.
  Deterministic. It buys while keeping a cash reserve, and stretches for lots that complete or block
  a set. It bids up to a lot's worth, builds for the best rent gain per cost, and unmortgages when
  rich. In debt it sells buildings, then mortgages the least useful tiles, then goes bankrupt. It
  answers trades by comparing values, refusing to hand over a set cheaply. It proposes cash for a
  lot in a nearly complete group, offering more each time, which breaks the split-group stalemates
  that otherwise stall games with 4+ players. Difficulty levels (Phase 2) will be `BotProfile`s.
- **`runBotGame(setup, opts)`** (`games/estates/sim/run-game.ts`, pure): plays a game with bots,
  checks invariants after every action and (optionally) that every legal action really applies, and
  returns the log plus the first failure. `replay(setup, log)` re-runs a log with the same checks.
  The unit tests, the CLI and the debug viewer share these.
- **Saved games** (`games/estates/saved-game.ts`): `{ engineVersion, setup, log }`, restored by
  `restoreSavedGame` (replays the log; refuses another `ENGINE_VERSION`). `ENGINE_VERSION` is bumped
  only when replay semantics change. Compatibility fixtures in `packages/engine/fixtures/saved-games/`
  (written by `pnpm --filter @game/engine gen:fixtures`, never overwritten) must keep replaying to
  their recorded `replaySummary`. The web app keeps one autosave in IndexedDB (`apps/web/src/app/saves.ts`).
- **CLI** (`packages/engine/scripts/sim/`, Node-only): spreads games across worker threads. Game
  `i` has `2 + i % 7` players and cycles map × preset variants. Failures are written as
  `<out>/<seed>.json`, and `--report` writes a JSON balance report per map/preset: endings, game
  length, win rate by seat for each player count, first-seat advantage, and money distribution
  (winner's share of net worth, Gini).

## Platform ↔ game boundary

The platform (rooms, lobby, chat, friends, profiles, stats) only sees the `GameModule` interface:
setup, apply, legal actions, playerView, isOver, plus opaque config/state/action/event types.
Nothing beyond that is generalized until game #2 exists.

## Hosts and modes

| Mode                     | Host running the engine              | Notes                                                                                                                                           |
| ------------------------ | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Offline 1: vs bots       | Browser (web/PWA)                    | Bots run in the browser, possibly in a Web Worker.                                                                                              |
| Offline 2: pass-and-play | Browser                              | One device, seats take turns; `playerView` per active seat.                                                                                     |
| Online                   | `apps/server` (Colyseus)             | Authoritative. Clients send `{clientActionId, action}`; server dedupes IDs, applies, broadcasts patches + events; full snapshot on (re)connect. |
| Offline 3: LAN           | Electron app embedding `apps/server` | Same server code, bound to the LAN IP; joiners use the web client in their browser.                                                             |

## Online server (`apps/server`)

Protocol: `proposals/0004-online-protocol.md` (approved). Shared types and the JSON Patch helpers the
web client needs are exported as `@game/server/protocol` (no Node APIs).

- **`host/GameHost.ts`**: runs one game without knowing about sockets: applies actions (actor = the
  seat), remembers the last 64 client action ids per seat, starts one deadline per `pending()` clock
  key and applies `timeout` / `endByTimeLimit` as `"system"`, lets the bot play bot seats and taken-over
  seats, pauses and resumes clocks, and rebuilds a saved game by replaying its log. It produces one
  public view per action and a JSON Patch from the previous one (the map is left out). Clients can
  compute their legal actions from that view; a test checks they match the server's.
- **`room/EstatesRoom.ts`**: the Colyseus room: lobby, seats, guest identity (`sha256` of a client
  secret), hold → bot takeover, host hand-over, pause when nobody is connected, chat with a token
  bucket, mutes, kicks, and the public listing. Room metadata is Colyseus Schema (`room/schema.ts`).
- **`store.ts`**: running games saved as JSON in `DATA_DIR` after every action; restored paused on
  boot under the same code.
- Tests: `GameHost` with a fake clock; integration tests in `apps/server/test` start real servers
  and drive real `@colyseus/sdk` clients (durations shortened).

## Online client (`apps/web/src/online`)

- **`session.ts`**: one room as this browser sees it (the SDK room, Schema room state as plain
  JSON, chat, mutes, the game). Statuses: connecting, joined, reconnecting (the SDK's automatic
  reconnection, then rejoining by code with backoff, which also covers a server restart), lost,
  failed, kicked, replaced (same guest in another tab) and closed. The guest secret and name live
  in `localStorage` (`identity.ts`).
- **`game-store.ts`**: `OnlineGameStore` extends the local `GameStore`: the same animation queue
  and screens, but the state comes from the server's snapshot and patches, only `you` is "human",
  bots are never run here, and moves are sent with a client action id instead of applied. A missed
  update asks for a snapshot. Legal actions come from the view.
- **Screens:** `/online` (name, create, join by code or link, live public room list from the lobby
  room), `/r/CODE` (lobby: seats, host settings, ready/start, chat, mute, kick; then the shared game
  screen with chat, clocks and seat connection badges, plus its own menu and results).
- **Server URL:** `VITE_GAME_SERVER` if set; else port 2567 on the same host in development; else
  `/ws` on the web app's own origin in production (the proxy routes `/ws` to the server).

## Poor-connection design (Phase 3)

- Server is authoritative; sends small state patches, full snapshot on reconnect.
- Every client action carries an ID; retries are idempotent (server dedupes).
- All timers (turn, auction) live on the server.
- Disconnected players keep their seat for a grace period, then a bot plays for them until they
  return.
- Clients animate dice/movement from events locally.

## Monorepo conventions

- Internal packages are consumed as **TypeScript source** (`exports` → `src/index.ts`); the
  consuming app bundles them (see `decisions/0004`).
- TypeScript strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` everywhere.
