# Proposal 0004: Online play protocol (Phase 3 server)

**Status:** approved by the user on 2026-12-15 as written; built in `apps/server`.

How `apps/server` hosts online games: rooms, identity, messages, reconnection, timers and chat. It
uses Colyseus 0.18 (`colyseus`, `@colyseus/schema`, `@colyseus/sdk` for clients, `@colyseus/testing`
for tests), one Node process, no database. The engine is used only through its public API; no
engine change is needed.

## 1. Identity (guests)

- The client creates a random 128-bit **guest secret** once and keeps it in `localStorage`. It sends
  it as a join option. The server derives `guestId = base64url(sha256(secret))[0..16]` and never
  stores or echoes the secret. No server-side accounts or signing keys.
- The display name (1–20 characters, trimmed, control characters removed) is a join option and can
  be changed in the lobby.
- A seat belongs to a `guestId`, not to a connection. Joining a room with the same secret from
  another tab or device takes over the seat (the older connection is closed).
- Phase 4 accounts can later link a guest secret to an account.

## 2. Rooms

One Colyseus room type, **`estates`**, holds one game from lobby to results. Plus Colyseus's
built-in **`lobby`** room for the live public room list.

- **Code and link.** The room id is a 6-character code from an unambiguous alphabet
  (`23456789ABCDEFGHJKMNPQRSTUVWXYZ`), e.g. `K7QM2D`. Link: `https://<host>/r/K7QM2D`. Clients join
  with `joinById(code, { secret, name })`.
- **Visibility.** `private` (default: only by code or link) or `public` (listed in the lobby room
  while it is in the lobby phase, with host name, map, preset, seats taken/total).
- **Phases:** `lobby` → `playing` → `finished`.
- **Lobby.** The creator is the host. The host picks the preset, map, rule tweaks (validated against
  the engine's rule schema; online timers from `ONLINE_TIMERS` by default), seat count (2–8) and
  visibility, adds or removes bots, and starts the game. Joining players take the next free seat
  and mark themselves ready. Start needs at least 2 seats filled and every human ready.
- **Host leaves:** host passes to the next connected human in seat order.
- **Limits:** 8 seats; no spectators in this PR (later). A full or started room refuses new
  guests, except returning seat holders.

### Room state (Colyseus Schema, patched automatically)

Small, game-agnostic metadata only:

```
code, phase, hostId, settings { presetId, mapId, rules (JSON), seats, visibility }
seats[]: { seatId ("p1".."p8"), guestId | "", name, isBot, ready,
           connection: "online" | "held" | "bot" (taken over) | "left",
           holdEndsAt (epoch ms) }
clocks[]: { clock, actor, kind, endsAt (epoch ms), pausedRemainingMs }
paused: boolean
```

### Game state (messages, not Schema)

The engine's state is plain JSON, so it isn't mirrored into Schema classes. The view is the same
for every player (it only hides the RNG and deck order), so the server computes it once per action.

- `game:snapshot` `{ seq, view, setup: { seats }, you: seatId | null, serverNow }`: on join, on
  rejoin, on game start and when the client asks. The map is included here once (I-003), and left
  out of every update.
- `game:update` `{ seq, events, patch }`: after every applied action. `patch` is a JSON Patch
  (RFC 6902) from the previous view to the new one, map excluded. Clients animate from `events`.
  If `seq` isn't the next one they expect, they send `game:resync` and get a snapshot.

## 3. Client → server messages

All validated with zod (Colyseus `validate`); unknown or malformed messages are ignored. Colyseus's
`maxMessagesPerSecond` (20) closes floods.

| Message        | Payload                              | Who           |
| -------------- | ------------------------------------ | ------------- |
| `lobby:update` | `{ settings }` (partial)             | host, lobby   |
| `lobby:bot`    | `{ seatId, add: boolean }`           | host, lobby   |
| `lobby:ready`  | `{ ready }`                          | seated guest  |
| `lobby:name`   | `{ name }`                           | seated guest  |
| `lobby:start`  | `{}`                                 | host          |
| `game:action`  | `{ id, action }` (`id`: client UUID) | seated guest  |
| `game:resync`  | `{}`                                 | anyone        |
| `chat:send`    | `{ text }`                           | anyone joined |
| `chat:mute`    | `{ guestId, muted }`                 | anyone joined |
| `room:kick`    | `{ guestId }`                        | host          |

- **Actions.** `actor` is always the sender's seat, from the session. `"system"` is never accepted
  from a client. The server answers `game:result { id, ok, error? }`. It remembers the last 64 ids
  per seat with their result, so a retried id gets the same answer and is never applied twice.
- Server → client also: `chat:message`, `chat:history` (last 50, on join), `room:kicked`,
  `room:error { code, message }`.

## 4. Reconnection, seat hold, bot takeover

- **Drop** (network loss, closed tab): the seat becomes `held` for **60 s** (`SEAT_HOLD_SECONDS`).
  Colyseus's automatic reconnection covers short blips; rejoining by code with the same secret
  works too (new tab, other device, after a server restart). Either way the client gets a fresh
  `game:snapshot`.
- During the hold the game does not wait longer than usual: the seat's normal deadlines keep running
  and expire with the engine's default `timeout`.
- **After the hold** the seat is played by the server's bot (`connection: "bot"`, shown to others)
  until the guest returns; then control goes back to them immediately.
- **In the lobby** a held seat is freed when the hold ends.
- **Leaving on purpose** in a game (Leave button) = bot takes over at once; the guest can still come
  back. Resigning is a normal game action.
- **Bot memory** comes from the engine. When the bot-memory-from-the-log change (I-014) lands, the
  server rebuilds it from the action log; until then the room keeps it in memory.

## 5. Timers

- The server runs every deadline the engine asks for: after each action it reads `pending(state)`.
  For each timer `clock` key it hasn't seen, it stores `endsAt = now + seconds·1000`. A key's
  deadline is never extended. When one passes, the server applies
  `{ actor: "system", action: { type: "timeout" } }` (or `{ type: "timeout", reply }` for a trade
  reply). Keys that disappear from `pending` are dropped.
- Bots (bot seats and taken-over seats) act after a short delay (`BOT_DELAY_MS`, 800 ms), so people
  can follow.
- Clients get `endsAt` in the room state plus `serverNow` in each snapshot and show countdowns from
  their clock offset.
- **Pause:** if no human seat is connected, the game pauses: bots and clocks stop, and each clock
  keeps its remaining time. It resumes when a human returns. This is the only time a deadline moves.
  A game paused for 30 min is closed.

## 6. Persistence (survives restarts and deploys)

- Each `playing` room is saved as one JSON file in `DATA_DIR` (a Docker volume in production):
  `{ code, settings, seats (guestId, name, isBot), setup, log, clocks, mutes, bans, host }`.
  It is written after every action (write to a temp file, then rename).
- On boot the server recreates every saved room under its code, rebuilds the state by replaying the
  log, and starts it **paused** (nobody is connected yet). Players rejoin by link with the same
  secret.
- Lobby rooms and chat are not saved. A finished room stays open 10 min for the results, then the
  file is deleted.
- Tests use an in-memory store.

## 7. Chat and moderation

- `chat:send`: trimmed, 1–200 characters, rate-limited per guest to 5 messages per 10 s (token
  bucket); over the limit the server answers `room:error { code: "CHAT_RATE_LIMIT" }`.
  Kept in memory: the last 50 messages per room.
- **Mute** is per viewer: the server stops sending you a muted guest's messages, including in the
  history after a rejoin.
- **Kick** (host only, not themselves): the guest is disconnected and banned from that room by
  `guestId`. In the lobby their seat is freed; in a game a bot plays their seat for the rest of the
  game.

## 8. Code layout and tests

```
apps/server/src/
  index.ts        boot: HTTP + WebSocket, /health, restore saved rooms
  config.ts       env: PORT, DATA_DIR, SEAT_HOLD_SECONDS, BOT_DELAY_MS, ...
  identity.ts     guest secret → guestId, name rules
  room/EstatesRoom.ts   Colyseus room: lobby, messages, seats
  room/schema.ts        Schema classes for room state
  host/GameHost.ts      engine host: apply, dedupe, clocks, bots, pause (no Colyseus; unit-tested)
  host/patch.ts         JSON Patch diff
  chat.ts, store.ts     rate limiter + mutes; file and memory room stores
```

Integration tests start a real server on a random port and drive real `@colyseus/sdk` clients
(durations shortened by config):

- create a private room, join by code, ready, start, play turns from legal actions;
- a public room appears in the lobby list and disappears when it starts;
- duplicate action ids are applied once; acting out of turn, or as `"system"`, is refused;
- a deadline passes and the server applies `timeout`;
- **a client drops mid-game, misses its hold, a bot plays its seat, it rejoins, and the game
  resumes with the same view as the server** (the Phase 3 acceptance test, scaled down);
- server restart: a saved game is restored paused, players rejoin, play continues;
- chat rate limit, mute, host kick (and the kicked guest can't rejoin).

## Not in this PR

Spectators, rematch, chat report and word filter, quick join, the real-time auction mode (I-001),
and the web client (thread D). Protection for the public server (caps per IP, Cloudflare Access) is
decided with the deployment work.

## Addendum (2026-12-21): room lifecycle, pieces, server info

Requested by the user in the polish milestone; additions only, nothing above changes. Optional
fields, so older clients keep working.

- **Pause** (as §4): whenever no person is connected (everyone left, or every person's seat is held
  or played by a bot) the game pauses at once: no bot acts and no clock runs. It is saved as it
  stands and closes after `PAUSED_CLOSE_MINUTES`; a returning player resumes it.
- **Leave vs quit** (client only): _Leave game_ is the consented leave (a bot plays the seat, the
  player can rejoin by link while the game runs). _Quit_ sends `resign`, waits for its result, then
  leaves.
- **Host controls**: `room:end` (playing) ends the game for everyone with the engine's early-end
  system action (`endByTimeLimit`, so the log still replays) and sets `endedBy: "host"` in the room
  state. `room:lobby` (finished) takes everyone still here (connected or within their hold) and the
  bots back to the lobby with the same settings; players who left or were removed lose their seat.
  `room:rematch` (finished) does the same and starts at once, with no ready check. Host hand-over
  (§2) applies in every phase.
- **Finished rooms** close once everyone has left, or after `FINISHED_CLOSE_MINUTES`.
- **Game number**: `gameNo` in the room state and in `game:snapshot` counts the games in the room,
  so a client tells a rematch (new game screen) from a resync.
- **Pieces**: each seat has a `token` (0–7, the web app's piece and colour index; -1 empty). A
  seat gets the first free one; `lobby:token { token }` picks a free one (refused if taken).
  `game:snapshot.tokens` maps player id → token. `lobby:name` (already there) renames in the lobby.
- **Server info**: `GET /info` → `{ createKeyRequired }`, readable from any origin, so the client
  shows the invite key field only when the server needs a key.
