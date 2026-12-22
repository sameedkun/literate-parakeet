# Deploying to Dokploy (one hostname)

The whole product runs from one hostname, for example `https://wayplay.party`:

| Path  | Served by                                                         |
| ----- | ----------------------------------------------------------------- |
| `/`   | the web app (static files, PWA), from the `web` container (nginx) |
| `/ws` | the game server (Colyseus HTTP matchmaking + WebSocket), proxied  |

Only `web` is public. It proxies `/ws/*` to the `server` container on the private compose network,
stripping the `/ws` prefix (see `deploy/nginx.conf`). The server keeps running games as JSON files in
the `game-data` volume (`/data`), so games survive restarts and deploys.

## Files

- `docker-compose.yml`: the stack (`web`, `server`, volume `game-data`).
- `deploy/web.Dockerfile`: builds `apps/web`, serves it with nginx.
- `deploy/server.Dockerfile`: bundles `apps/server`, installs only its npm dependencies, runs as the
  unprivileged `node` user, with a `/health` healthcheck.
- `deploy/nginx.conf`: static files, SPA fallback, cache headers, `/ws` proxy with WebSocket upgrade.
- `deploy/compose.local.yml`: publishes port 8080 for a local try-out:
  `docker compose -f docker-compose.yml -f deploy/compose.local.yml up --build`.
- `.github/workflows/docker.yml`: builds the stack in CI and smoke-tests `/`, `/ws/health`, an
  upgrade request through the proxy, and a server restart.

## Dokploy setup

1. Create a **Compose** service from this GitHub repository, branch `main`, compose path
   `./docker-compose.yml`, type _Docker Compose_.
2. **Domains** tab: add your hostname, service `web`, port `80`, HTTPS on (Let's Encrypt).
   Dokploy's Traefik forwards WebSocket upgrades by default; no extra labels are needed.
3. **Environment**: set `CREATE_KEY` (see below). Everything else is optional; the full list is in
   [Environment variables](#environment-variables).
4. Deploy. Check `https://<host>/ws/health` returns `"ok":true`.
5. Leave **Auto Deploy** off: GitHub Actions deploys each release (`docs/deploy-checklist.md`, step 4).
6. Optional: add the volume `game-data` to Dokploy's backups if you want saved games backed up.

The server stops cleanly on `SIGTERM` (20 s grace) and saves running games; on boot it restores them
paused until a player rejoins.

## For the web client

In production the client must connect to `${location.origin}/ws` (same origin: no CORS, no mixed
content). In development the server is on port 2567 (`pnpm dev`).

## Protection (decided: in-game limits + invite key)

Set **`CREATE_KEY`** in the Dokploy environment to a secret key before the hostname is public.
Only people who know it can create a room (the web client asks for it on "Create room" and remembers
it on the device); anyone with a room link or code can join. Without it, anyone who finds the URL can
create rooms. Use **letters and numbers only** (`openssl rand -hex 16`): `.env` and compose files mangle
`#`, spaces, quotes and `$`, and the server logs a warning at start if the key contains any of them.
The app asks for the key only when the server needs one (it reads `GET /ws/info`).

What the server enforces (`docs/proposals/0005-server-protection.md`):

- **Rooms:** at most `MAX_ROOMS` open at once, and `MAX_ROOMS_PER_GUEST` per guest.
- **Connections:** at most `MAX_CONNECTIONS_PER_IP` live sockets per client address (game rooms
  and the public room list both count).
- **Matchmaking rate:** at most `JOINS_PER_MINUTE` matchmaking requests (create, join, open the
  room list) per address per minute, counted whether they succeed or not, so the invite key and
  room codes can't be guessed quickly. Over the limit the server answers HTTP 429.
- **Disk:** a saved game larger than `MAX_SAVED_GAME_KB` is not saved again, and no game is saved
  while all saved games together would pass `MAX_DATA_MB`. The game plays on; only its restart
  safety is lost (its last save that fit stays on disk). A full 4-player game is about 40 KB.
- **Client address:** the per-address limits use the address the trusted proxies saw. Set
  `TRUSTED_PROXY_HOPS` to the number of proxies in front of the server that append to
  `X-Forwarded-For`; entries a client forges in front of those are ignored, and `X-Real-IP` /
  `X-Client-IP` from clients are never trusted. Dokploy (Traefik) + the `web` nginx = **2** (the
  compose default). With Cloudflare's proxy (orange cloud) in front as well, use **3**, which is
  what wayplay.party runs with. With 0, only the socket address is used.

## Environment variables

All are read by the `server` container (`apps/server/src/config.ts`) and passed through in
`docker-compose.yml`. Set them in Dokploy's **Environment** tab; only `CREATE_KEY` needs a value.

| Variable                 | Default (compose) | What it does                                                                      |
| ------------------------ | ----------------- | --------------------------------------------------------------------------------- |
| `CREATE_KEY`             | _(empty)_         | Invite key needed to create a room. Empty = anyone can create. **Set this.**      |
| `PUBLIC_ROOMS`           | `true`            | `false` never lists rooms publicly (rooms still work by link or code).            |
| `MAX_ROOMS`              | `200`             | Rooms open at once on the server.                                                 |
| `MAX_ROOMS_PER_GUEST`    | `2`               | Rooms one guest may have open.                                                    |
| `MAX_CONNECTIONS_PER_IP` | `20`              | Live connections per client address.                                              |
| `JOINS_PER_MINUTE`       | `30`              | Matchmaking requests per client address per minute (failed ones count too).       |
| `TRUSTED_PROXY_HOPS`     | `2`               | Proxies appending to `X-Forwarded-For` (Traefik + nginx = 2; + Cloudflare = 3).   |
| `MAX_SAVED_GAME_KB`      | `1024`            | Largest saved game; bigger games stop being saved.                                |
| `MAX_DATA_MB`            | `200`             | All saved games together in the `game-data` volume.                               |
| `SEAT_HOLD_SECONDS`      | `60`              | How long a dropped player's seat is held before a bot plays it.                   |
| `BOT_DELAY_MS`           | `800`             | Pause before a bot acts.                                                          |
| `PAUSED_CLOSE_MINUTES`   | `30`              | A game with no person connected pauses at once and closes after this long.        |
| `FINISHED_CLOSE_MINUTES` | `10`              | A finished game stays open this long for the results (less if everyone leaves).   |
| `DATA_DIR`               | `/data`           | Where games are saved (the `game-data` volume). Fixed in compose; empty = memory. |
| `PORT`                   | `2567`            | Server port inside the compose network. Leave as is (nginx proxies to it).        |
