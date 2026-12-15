# Online play-test (overnight, item 3)

## 2026-12-15

- Ran the production compose stack locally (nginx `/ws` proxy, `CREATE_KEY` on) and played complete
  online games with 3 people + a bot on desktop, laptop and phone. Report with screenshots:
  `docs/playtests/2026-12-15-online.md`.
- Fixed: I-023 (matchmaking errors as Cloudflare 52x statuses), I-024 (no in-game chat at
  1200–1399 px), I-013 (log/chat squeezed on laptop windows). Regression tests in
  `apps/server/test/limits.test.ts` and `apps/web/e2e/online.e2e.ts`.
- How to repeat in a cloud container: Docker builds need the proxy CA (a local compose override
  with `additional_contexts` and `NODE_EXTRA_CA_CERTS` in the build stage); scripts drove separate
  Playwright contexts against `http://localhost:8080`.
- Next: I-019 to I-022 (below).

## 2026-12-15, later: I-019 to I-022

- I-019: `CLOSE_KICKED` 4003 → 4013 (4003 is Colyseus's `FAILED_TO_RECONNECT`); the client now also
  treats that close code as a kick without the `room:kicked` message. Test checks our codes never
  collide with Colyseus's `CloseCode` values.
- I-020: `GameSnapshot.recent` (optional): the events of the last 10 turns (≤ 400 events), starting
  at a turn's start; the first turn gets a synthetic `turnStarted` from the initial state. Rebuilt
  on restore by the replay. `OnlineGameStore` seeds an empty log from it (`GameStore.seedLog`).
- I-021: `GameUpdate.stats` / `GameSnapshot.stats` (optional) once the game is over, computed by
  the server from its log with the same `gameStats` as local games (moved to
  `apps/server/src/protocol/stats.ts`). Online results show Rent in/out, Turns in jail, Most rent.
- I-022: `OnlineGameStore.receiveUpdate` no longer skips the running animation; it queues and calls
  `GameStore.catchUp(LAG_BUDGET_MS × speed factor)` (4 s at Normal), which plays only the oldest
  steps instantly when the screen falls further behind.
- All additive to proposal 0004 (optional fields, one close-code number); older clients ignore them.
