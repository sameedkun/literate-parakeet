# Fixes and room lifecycle (polish milestone, thread 1)

## 2026-12-21

**Done**

- Rename to **WayPlay** everywhere a player sees it: page and tab titles (per screen, e.g.
  "Room K7QM2D · WayPlay"), logo on Home and the board, PWA manifest, install texts, docs. Code
  names (`estates`, `@game/*`, localStorage keys `estates.*`, the Colyseus room name) are unchanged,
  so saves, guest identities and running games survive.
- New icon set (`public/icon.svg`, `favicon.svg`, PNGs from `pnpm --filter @game/web gen:icons`)
  and a 1200×630 link preview (`og-image.png`) with Open Graph and Twitter tags. The image URL is
  absolute: `PUBLIC_ORIGIN` at build time, default `https://wayplay.party`. Not precached offline.
- Invite key: the server answers `GET /info` with `createKeyRequired`; Play online shows the field
  only then (or after a create refused for the key, for older servers). The server warns at start
  when `CREATE_KEY` contains `#`, spaces, quotes, `$`, backticks or backslashes; deploy docs say
  "letters and numbers only" and suggest `openssl rand -hex 16`.
- A way out of every game screen, in the top bar: **Home** (local game, saved first; asks only
  where storage is blocked), **Stop watching** (bots), **Leave** (online: _Keep playing_ /
  _Leave game_ (a bot plays, rejoin by link) / _Quit_ (resign, confirmed)).
- Server room lifecycle (protocol addendum in proposal 0004): pause at once with no person
  connected (already so; now covered by real-client tests), host **End the game for everyone**,
  **Rematch** and **Back to the lobby** from the results (non-hosts see who they're waiting for),
  settings change in the lobby between games, host passes to the next person, finished rooms close
  when everyone has left.
- Lobby: change your name, pick a free piece and colour (taken ones disabled with who has them).
- e2e server: per-address limits raised (all test browsers share one address; the new test pushed
  the run over 30 matchmaking requests a minute).

**Tested**

- `pnpm vitest run --project server`: 8 files, 59 tests, incl. `test/lifecycle.test.ts` (10 cases
  with real SDK clients: all leave → no bot actions → room closes; all drop → paused through the
  takeover → a return resumes; leave/rejoin and quit; host end; back to lobby with a new player
  and changed map; rematch and its two-player check; host hand-over in game and lobby; a finished
  room closing; pieces; `/info`) and `config.test.ts` (key warning).
- `pnpm vitest run --project web`: online session (back to lobby, rematch store, quit), seat
  colours, page titles.
- Playwright `online.e2e.ts` locally (4 of 4), incl. a new test: no key field, rename and piece,
  host ends the game, both see the standings, back to the lobby, start again, guest leaves.

**Notes for other threads**

- `GameScreen` top bar now starts with the exit button (`.topbar-exit`); its negative margins keep
  the bar no taller than the wordmark (the 1366×650 layout has no pixel to spare).
- Online tokens: `SeatInfo.token` and `GameSnapshot.tokens`; the web uses them through `setTokens`.
