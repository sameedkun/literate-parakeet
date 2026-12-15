# 0006 — Phase 1 refinements to the approved design

**Status:** proposed, awaiting the user's sign-off (2026-12-15). Everything below is implemented,
tested and merged, except where PR #7 is noted. Some of these should have been raised before
merging under the merge rules; they are collected here for one review.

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
5. **Trade timer:** while offers can be answered, `pending()` reports `tradeResponseSeconds` and a
   host `timeout` rejects the open offers before acting for anyone. That implements the approved
   "open trade offer → rejected" row. Trade-off: I-007 (a turn can be stretched by re-proposing).
6. **No interest on mortgaged tiles received through bankruptcy** (the classic rule charges it).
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
