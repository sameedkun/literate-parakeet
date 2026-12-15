# 0006 — Phase 1 refinements to the approved design

**Status:** approved by the user on 2026-12-15 **with amendments** (see the end). Some of these
should have been raised before merging under the merge rules; next time, stop and ask first.

## Context

Implementing the approved Phase 1 proposal (`decisions/0005`) surfaced details the proposal didn't
settle, and a few places where it was changed.

## Decisions

**State shape**

1. `ResumeAfter` became a richer `Continuation` (`postRoll`, `moveAfterJail`, `speedExpress`, `debts`,
   `beginTurn`). Buy decisions carry one (`resume`), so the turn resumes correctly after purchases,
   auctions and debts (needed for the speed die's express move and for debts queued during
   bankruptcy auctions).
2. Added fields: `turn.rollAgain`, `player.bankruptAt` (ranks eliminated players),
   `auction.payout` (creditor claims paid from bankruptcy auctions), `deferredLots`
   (see 4), and `trade.snapshot` (for the approved re-validation rule).

**Rules**

3. **Trade offers are cancelled at the end of every turn,** not only the proposer's. Only the turn
   player or the current debtor can propose, so every open offer belongs to the current turn anyway.
4. **Resignation:** `resign` is always allowed and **not listed** by `getLegalActions` (listing it
   made "no legal actions" stop meaning "the game isn't waiting on you"). It's bankruptcy to the
   bank; on the resigner's own turn their properties are auctioned straight away, otherwise
   **at the end of the current turn**, so nobody else's turn is interrupted.
5. _(Superseded by amendment 1.)_ **Trade timer:** while offers can be answered, `pending()` reports `tradeResponseSeconds` and a
   host `timeout` rejects the open offers before acting for anyone. That implements the approved
   "open trade offer → rejected" row. Trade-off: I-007 (a turn can be stretched by re-proposing).
6. _(Superseded by amendment 2.)_ **No interest on mortgaged tiles received through bankruptcy** (the classic rule charges it).
   Simpler; logged as I-006 and could become a flag.
7. **High bidder leaves an auction** (by resigning): their bid is withdrawn and bidding reopens.
   _(PR #7.)_
8. **Bankrupt creditors** are no longer paid from later bankruptcy auctions or debt payments;
   their share is split among the remaining creditors or goes to the bank. _(PR #7 for auctions.)_

**Bot memory**

9. The bot takes a small per-bot memory object that the host keeps (`BotMemory`), not stored in game
   state, so its trade offers can rise over time without changing the engine contract.

## Alternatives

- Listing `resign` as a legal action: rejected (see 4).
- A separate trade deadline alongside the turn deadline: deferred to Phase 3 (I-007).

## Consequences

- Hosts (Phase 3) must keep each bot's `BotMemory` alongside the room, and must send `timeout` with
  the trade timer in mind.
- If the user rejects any item, it becomes a rule flag or a follow-up change before Phase 2.

## Amendments (user, 2026-12-15), implemented in the follow-up PR

1. **Trade timing** (replaces item 5): the turn clock keeps running while offers are open. Trades
   never pause, extend or reset it. Every timer now has a `clock` key (one per turn for the turn
   clock), and trade replies are listed separately in `pending().replies`, each with its own timer,
   expired by `{ type: "timeout", reply }`. A plain `timeout` never touches offers. **At most 3
   offers (proposals and counters) per player per turn.** This extends the approved `Pending`
   contract (`clock`, `replies`). I-007 closed.
2. **Mortgaged transfers** (replaces item 6): one rule everywhere, the toggle
   `mortgageTransferInterest` (default **on**, the trade behaviour). Bankruptcy transfers now charge
   the receiving player too, and an unaffordable charge becomes their debt. I-006 closed.
3. **Round cap (I-009):** the 50,000-action cap stays a hard failure. The 1,000-round cap is a
   reported statistic, failing the simulation only if more than 0.5% of games hit it. The bot now
   trades and builds towards complete colour sets (swaps, valuation, mortgage-to-build, shrinking
   reserve in long games). The before/after effect is recorded in `docs/progress.md`.
4. **Balance report (I-008):** "winner's share of net worth" is replaced by the round of the first
   bankruptcy, the net-worth spread after round 20, and the games stopped at the round cap.
5. **Presets:** Classic and Quick set `randomizeTurnOrder: true` explicitly.
