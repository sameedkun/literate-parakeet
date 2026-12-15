# Deploying to Dokploy (one hostname)

The whole product runs from one hostname, for example `https://estates.example.com`:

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
3. **Environment** (all optional, defaults shown): `SEAT_HOLD_SECONDS=60`, `BOT_DELAY_MS=800`,
   `PAUSED_CLOSE_MINUTES=30`, `FINISHED_CLOSE_MINUTES=10`.
4. Deploy. Check `https://<host>/ws/health` returns `{"ok":true}`.
5. Optional: turn on auto-deploy on push to `main` (webhook), and add the volume `game-data` to
   Dokploy's backups if you want saved games backed up.

The server stops cleanly on `SIGTERM` (20 s grace) and saves running games; on boot it restores them
paused until a player rejoins.

## For the web client

In production the client must connect to `${location.origin}/ws` (same origin: no CORS, no mixed
content). In development the server is on port 2567 (`pnpm dev`).

## Protection (decided: in-game limits + invite key)

Set **`CREATE_KEY`** in the Dokploy environment to a secret phrase before the hostname is public.
Only people who know it can create a room (the web client asks for it on "Create room"); anyone with
a room link or code can join. Without it, anyone who finds the URL can create rooms. Limits, all
tunable in the Environment tab: `MAX_ROOMS` (200), `MAX_ROOMS_PER_GUEST` (2),
`MAX_CONNECTIONS_PER_IP` (20), `JOINS_PER_MINUTE` (30), `PUBLIC_ROOMS` (`false` hides the public
list). `TRUSTED_PROXY_HOPS=2` (Traefik + nginx) makes the per-address limits use the real client
address and ignore forged `X-Forwarded-For` headers. See `docs/proposals/0005-server-protection.md`.
