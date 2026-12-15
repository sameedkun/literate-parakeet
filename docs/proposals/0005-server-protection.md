# 0005: Protecting the public game server

Status: **accepted 2026-12-15: option B (in-game limits + invite key).** Implemented in full,
including the disk cap (`MAX_SAVED_GAME_KB`, `MAX_DATA_MB`) and a matchmaking rate limit at the HTTP
layer. Settings: `docs/deploy-dokploy.md`.

## Threat model

Guests need no account, so anyone who finds the URL can open WebSocket connections, create rooms and
fill the public list. The server is one small process with in-memory rooms and a file store. Realistic
risks: a bot or stranger creating thousands of rooms (memory, disk), connection floods, chat spam or
abuse in public rooms. Existing: chat rate limit, 20 messages/s flood limit, host kick, rooms closed
when idle. Not existing: caps on rooms, connections or disk.

## Options

**A. Cloudflare Access on the hostname.** Only allow-listed emails (or a one-time PIN) get in.
Strong, no code. But every friend must sign in once per session, it needs the hostname proxied
through Cloudflare, WebSocket and service-worker/PWA behaviour behind Access login redirects is
fiddly (the installed app can break when a login redirect hits an API call), and it ends public play
(public room list becomes friends-only anyway).

**B. In-game limits (code in `apps/server`, no new services).**

- Room caps: max total rooms (e.g. 200) and max rooms per guest (2); creating beyond is refused.
- Connection caps per IP (e.g. 20 sockets) using `X-Forwarded-For` from the trusted proxy only.
- Matchmaking request rate limit per IP (e.g. 30 per minute).
- Disk cap: limit saved games (e.g. 100 files) and log size per game.
- Optional **invite key**: creating a room (not joining) requires `CREATE_KEY` set in the
  environment; friends can join by link/code freely, public listing only shows keyed rooms.
- Public list can be turned off (`PUBLIC_ROOMS=false`).

**C. Both:** Access in front of only the create-room path is not possible at one hostname without
path rules in Access policies; not worth the complexity now.

## Recommendation

**B, including the invite key.** It keeps the "send a link and play" flow for friends, needs no new
service or credentials, and stops casual abuse. The invite key means strangers who find the URL cannot
create rooms at all, while anyone with your link can still join. Revisit Cloudflare Access (A) only if
you later want the whole site private.

Implementation is small (server config + checks in the room `onAuth`/`onCreate`, tests with real
clients) and would be a separate PR touching `apps/server` only; the web client needs one field for
the key on "Create room" (thread D's area).
