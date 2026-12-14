# Architecture

Status: Phase 0. The detailed engine types are proposed in
`docs/proposals/0001-phase-1-engine-types.md` and will be folded into this document once approved.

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
apply(state, actor, action) -> Result<{ state, events }, ActionError>
getLegalActions(state, playerId) -> LegalAction[]
playerView(state, playerId | null) -> View   // hides RNG state, deck order, etc.
isOver(state) -> GameResult | null
```

- **Pure and deterministic.** No I/O, clock, `Math.random` or timers (lint-enforced). Randomness
  comes from a seeded RNG (sfc32) whose 4×uint32 state is stored in game state.
- **Plain JSON state.** Structured-clone-safe and diffable. A game is fully reproducible from
  `(config, seed, actionLog)`, which is what replays, reconnects, stats and sim failure
  artifacts are built on.
- **Events** describe what happened (dice, movement, money transfers, cards drawn) so clients
  can animate locally without waiting on the network. All money moves as `transfer` events,
  which makes money-conservation checks trivial.
- **Time is data.** The engine records which actor is pending and which timeout policy applies.
  Hosts own the clock and send a `timeout` system action when a deadline passes.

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
