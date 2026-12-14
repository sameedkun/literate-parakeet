# 0005 — Phase 1 engine design

**Status:** accepted (2026-12-14, approved by the user)

## Context

Phase 1 needs the engine's state shape, actions, events, rule config and map schema settled
before implementation.

## Decision

Adopt `docs/proposals/0001-phase-1-engine-types.md` with the answers recorded in its §12. Main
points:

- `applyAction(state, { actor, action })`, where `actor` is a seat id or `"system"` (the host). A
  sixth interface function, `pending(state)`, reports who must act and which timer applies.
- Replays are built from `(GameSetup = { config, seed, seats }, ActionLog)`.
- Timers are rule-config data; the host runs the clock and sends `timeout`.
- Money is always an integer; derived amounts are rounded against the player.
- Auctions: `auctionMode: "turnOrder"` (an enum, so other modes can be added later); passing is
  permanent for that auction.
- Trades: only the active player or a debtor proposes; max one open outgoing offer; offers are
  auto-cancelled at turn end or when an asset changes hands, and re-validated at acceptance.
- Several creditors: cash and auction proceeds are split in proportion to the amounts owed, up to
  each claim; the rest goes to the bank.

## Consequences

- On the server, `actor` must come from the authenticated session, and clients can never act as
  `"system"` (rule in CLAUDE.md).
- The proposal file is folded into architecture/rules/maps docs as milestones land.
