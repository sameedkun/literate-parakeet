# Issues, tech debt, ideas

Overview of known bugs, debt and ideas. Real bugs may also get a GitHub issue; this file stays
the overview.

Severity: `high` / `medium` / `low`. Status: `open` / `in progress` / `closed`.

| ID    | Type | Description                                                                                                                                                                                                                                                     | Severity | Status      |
| ----- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------- |
| I-001 | idea | Real-time (simultaneous) auction mode as an alternative to sequential bidding, once server timers exist (Phase 3).                                                                                                                                              | low      | open        |
| I-002 | debt | `typescript` is pinned to 6.0.x because `typescript-eslint` 8.75 supports `<6.1`. Upgrade to TS 7 when typescript-eslint supports it.                                                                                                                           | low      | open        |
| I-003 | perf | Phase 3: don't put the full map in network snapshots. Send it once on join, cache it on the client, and refer to it by map id + content hash afterwards (state keeps the embedded copy for replays).                                                            | medium   | open        |
| I-004 | debt | `speedDie` is accepted in the config (the Quick preset turns it on) but ignored until milestone 2 implements it.                                                                                                                                                | medium   | closed (M2) |
| I-005 | perf | `applyAction` copies mutable state with `structuredClone` on every action (~80 µs per action incl. invariant checks in the fuzz test). Measure in the milestone 5 simulator; switch to targeted copies if 10,000-game nightly runs are too slow.                | low      | open        |
| I-006 | idea | Bankruptcy transfers mortgaged tiles without charging the receiver interest (simpler than the classic rule). Revisit if players want the classic behaviour; it would be a rule flag.                                                                            | low      | open        |
| I-007 | debt | While trade offers can be answered, `pending()` reports the trade-response timer instead of the turn timer, so a turn player could stretch their turn by repeatedly proposing. Phase 3: cap proposals per turn, or keep a separate turn deadline on the server. | low      | open        |
