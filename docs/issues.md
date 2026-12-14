# Issues, tech debt, ideas

Overview of known bugs, debt and ideas. Real bugs may also get a GitHub issue; this file stays
the overview.

Severity: `high` / `medium` / `low`. Status: `open` / `in progress` / `closed`.

| ID    | Type | Description                                                                                                                                                                                          | Severity | Status |
| ----- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------ |
| I-001 | idea | Real-time (simultaneous) auction mode as an alternative to sequential bidding, once server timers exist (Phase 3).                                                                                   | low      | open   |
| I-002 | debt | `typescript` is pinned to 6.0.x because `typescript-eslint` 8.75 supports `<6.1`. Upgrade to TS 7 when typescript-eslint supports it.                                                                | low      | open   |
| I-003 | perf | Phase 3: don't put the full map in network snapshots. Send it once on join, cache it on the client, and refer to it by map id + content hash afterwards (state keeps the embedded copy for replays). | medium   | open   |
