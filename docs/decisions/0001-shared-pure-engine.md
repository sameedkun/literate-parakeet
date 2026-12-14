# 0001 — One shared, pure game engine

**Status:** accepted (2026-12-14)

## Context

The same game must run on an authoritative online server, in the browser (bots, pass-and-play,
offline PWA), in an Electron LAN host, and inside bots and simulations. Replays, reconnects and
stats all need exact reproducibility.

## Decision

All game rules live once, in `packages/engine`, as pure functions over plain JSON state:
`apply(state, actor, action) → { state, events } | error`. No I/O, no clock, no `Math.random`,
no timers, no Node- or browser-only APIs. Randomness comes from a seeded RNG whose state is stored
in the game state. ESLint enforces the purity rules for `packages/engine/src`.

## Alternatives

- **Server-only rules, thin clients:** simpler at first, but no offline play, and bots and
  simulations would need a server.
- **Class-based mutable engine:** harder to snapshot, diff, replay and test.

## Consequences

- Any host can run any game, and offline/LAN modes come almost for free.
- Every game is reproducible from `(config, seed, actionLog)`.
- Time-based rules (turn timers, time limits) must be modelled as data plus system actions sent
  by the host.
- `playerView` must strip anything that would let a client predict the future (RNG state, deck
  order).
