# @game/server

The online game server: Colyseus rooms running the shared engine authoritatively. Protocol and
design: [`docs/proposals/0004-online-protocol.md`](../../docs/proposals/0004-online-protocol.md).

| Command                            | What                                           |
| ---------------------------------- | ---------------------------------------------- |
| `pnpm --filter @game/server dev`   | Run from source with reload (port 2567)        |
| `pnpm --filter @game/server build` | Typecheck and bundle to `dist/main.mjs`        |
| `pnpm --filter @game/server start` | Run the bundle (needs this package's npm deps) |
| `pnpm vitest run --project server` | Unit and integration tests (real clients)      |

`GET /health` answers `{ "ok": true, "version": "0.5.0", "commit": "abc1234" }`; the web app compares
the version with its own and offers a reload when they differ. Clients connect with `@colyseus/sdk`; shared message types
and the JSON Patch helper are in `@game/server/protocol`.

## Environment

| Variable                 | Default  | Meaning                                                                     |
| ------------------------ | -------- | --------------------------------------------------------------------------- |
| `PORT`                   | `2567`   | HTTP and WebSocket port                                                     |
| `DATA_DIR`               | `./data` | Where running games are saved (a volume in production); empty = memory only |
| `SEAT_HOLD_SECONDS`      | `60`     | How long a dropped player's seat is held before a bot plays it              |
| `BOT_DELAY_MS`           | `800`    | Pause before a bot acts                                                     |
| `PAUSED_CLOSE_MINUTES`   | `30`     | A game with nobody connected is closed after this long                      |
| `FINISHED_CLOSE_MINUTES` | `10`     | A finished game stays open this long for the results                        |

Protection for a public server (proposal 0005):

| Variable                 | Default | Meaning                                                                         |
| ------------------------ | ------- | ------------------------------------------------------------------------------- |
| `CREATE_KEY`             | (none)  | If set, creating a room needs this key (`createKey` option); joining does not   |
| `MAX_ROOMS`              | `200`   | Rooms open at once                                                              |
| `MAX_ROOMS_PER_GUEST`    | `2`     | Rooms one guest may have open                                                   |
| `MAX_CONNECTIONS_PER_IP` | `20`    | Live connections per client address                                             |
| `JOINS_PER_MINUTE`       | `30`    | Matchmaking requests (create, join, room list) per address per minute; 429 over |
| `PUBLIC_ROOMS`           | `true`  | `false`: no room is ever listed publicly                                        |
| `TRUSTED_PROXY_HOPS`     | `0`     | Proxies appending to `X-Forwarded-For` (Dokploy stack: 2)                       |
| `MAX_SAVED_GAME_KB`      | `1024`  | Largest saved game; a bigger game plays on but stops being saved                |
| `MAX_DATA_MB`            | `200`   | All saved games together; past it, saves are skipped                            |

Runs as a single process (rooms live in memory; no Redis). On `SIGTERM` it saves running games and
exits; on start it restores them, paused until a player rejoins.
