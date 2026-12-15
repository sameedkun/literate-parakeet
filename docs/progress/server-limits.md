# Server protection limits (overnight item 2)

## 2026-12-15

Audited main (PR 21) against the approved proposal 0005 (option B + invite key) and finished it.

**Already on main:** invite key (`CREATE_KEY`), total room cap, rooms per guest, connections per
address, public list switch, web "Invite key" field remembered on the device (PR 19).

**Added in this PR**

- **Disk cap on saved games** (was dropped in PR 21): `MAX_SAVED_GAME_KB` (1024) and `MAX_DATA_MB`
  (200). `FileStore` tracks file sizes (scanning files left from before a restart) and skips a save
  that is too big or would pass the total, logging once per room. The game plays on.
  Measured: a full 4-player Classic game saves about 41 KB.
- **Matchmaking rate limit at the HTTP layer** (`apps/server/src/http-guard.ts`): every
  `POST /matchmake/*` counts against `JOINS_PER_MINUTE`, including failed ones (wrong invite key,
  unknown room code, room list). Before, only requests that reached a room's `onAuth` counted, so
  the invite key could be guessed without limit. Over the limit: HTTP 429 with `Retry-After: 60`.
- **Forged client addresses**: Colyseus' `context.ip` trusted the first `X-Real-IP` /
  `X-Forwarded-For` entry, so with `TRUSTED_PROXY_HOPS=0` a client could dodge per-address limits.
  The guard now rewrites those headers on every request and WebSocket upgrade to the address
  resolved from the socket and the trusted hops only.
- **Room list connections** now count against `MAX_CONNECTIONS_PER_IP` (a counted `LobbyRoom`).
- Docs: env var table in `docs/deploy-dokploy.md` (every variable), `apps/server/README.md`,
  compose passes the two new variables.

**Tests (real clients):** `apps/server/test/limits.test.ts` (failed attempts counted, forged
headers ignored, trusted proxy address used, connections per proxied client, room list counted),
`test/store.test.ts` (per-game and total cap, files from before a restart, delete frees space),
`test/game.test.ts` (a game plays to the end while the disk cap blocks saving).

**Decisions made overnight** are in `docs/progress/overnight-questions.md`.
