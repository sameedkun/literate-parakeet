# Online client (Phase 3, `apps/web/src/online`)

## 2026-12-15

**Done**

- **Play online** (`/online`, from Home): your name (kept in `localStorage`), Create a room, join by
  code or pasted link, and the live list of open public rooms (Colyseus lobby room). Offline and
  no-server states say so.
- **Invite key** (for proposal 0005 / PR 21): an optional "Invite key" field under Start a room,
  remembered in `localStorage` (`estates.inviteKey`) and sent as `createKey` only when filled in.
  The server's "An invite key is needed to create a room" becomes an inline message on the field
  ("needs an invite key" when it was empty, "isn't right" otherwise) and the field takes the focus.
  Joining never sends it. `createKey` is typed locally until PR 21 adds it to `JoinOptions`.
- **Room** (`/r/CODE`, the invite link): asks for a name first if needed. Lobby with the seats
  (colour in game order, You/Host/Bot, Ready, Reconnecting countdown), copy invite link, chat, and
  for the host: board, rules preset, every rule tweak (the Setup screen's controls), seat count,
  who can join, add/remove bots, remove a player (confirm). Guests see a summary and I'm ready /
  Not ready; the host's Start says what it's waiting for.
- **Online game**: the existing game screen with an `OnlineGameStore` (same animations; server
  snapshot + JSON Patch; legal actions from the view; moves sent with client ids). Adds: chat tab
  next to "What happened" (desktop) and a Chat button with unread count (phone), your time left
  above your buttons, each player's clock and connection (Reconnecting 0:42 / Bot playing), an
  online menu (mute, host remove, resign, leave with confirm; Back asks too), and results with
  standings. No pause, undo, save or handover online.
- **Connection states**: reconnecting banner (moves hidden meanwhile), automatic rejoin by code
  with backoff (covers server restarts), Connection lost + Try again, removed by the host, opened in
  another tab (Play here instead), room closed, bad code / not found / already started / full.
- **Server fix**: on shutdown the room closed clients with `CONSENTED`, so a deploy looked like
  "you left". It now uses `SERVER_SHUTDOWN`; the restart test asserts it (fails without the fix).
- PWA: `/ws` is kept out of the service worker's navigation fallback.

**Tested**

- Unit (`apps/web/src/online/__tests__`, 26 tests): the online store against a fake server built on
  the engine (ends with the server's view after 150 updates, some mid-animation; legal moves match;
  moves sent, not applied; refusal gives buttons back; gap → snapshot; hidden while disconnected;
  no bots or undo); the session with a fake SDK room (welcome/state/chat, snapshot/update/resync,
  refusal notices, mute, kicked, replaced + retry, drop/reconnect, rejoin after a restart then give
  up, join refusals, leaving, invite key sent only when set and its refusals in words); identity,
  the remembered invite key, room codes, clocks, seat helpers.
- E2E (`apps/web/e2e/online.e2e.ts`, real server started by the Playwright config on port 2598):
  public room listed and joined, ready reset by a settings change, chat, a game played by two
  browsers with the same cash on both, reload rejoins, mute, drop → Reconnecting → Bot playing;
  host removes a guest who can't rejoin; unknown code explained. All 27 desktop + phone e2e tests
  pass locally (the offline project wasn't run locally; CI runs it).
- Manually (Playwright scripts): kick, second tab, round-limit game to the results, server restart
  mid-game with a file store (banner, rejoin, same state, buttons back); the invite key against the
  PR 21 server with `CREATE_KEY` set (no key, wrong key, right key + Enter, prefilled next time) at
  1920 and 375 (`docs/screenshots/online-client/invite-key-*.png`).

**For the next threads**

- Deployment (F): the client uses `${origin}/ws` in production, so the proxy must route `/ws` (HTTP
  matchmaking and WebSockets) to the server and strip the prefix (or set `VITE_GAME_SERVER`). The
  Cloudflare Pages previews have no server: Play online there shows "Can't reach the game server".
- Open: I-019 (kick close code), I-020 (log after a fresh rejoin), I-021 (online stats), I-022
  (animations cut short to keep up).
