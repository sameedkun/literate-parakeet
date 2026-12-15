# Online play server (Phase 3, `apps/server`)

## 2026-12-15 — protocol approved, server built

**Done**

- Proposal 0004 (online protocol) written and approved as written.
- `apps/server` (Colyseus 0.18: `@colyseus/core`, `ws-transport`, `schema`; `@colyseus/sdk` for tests):
  - guest identity from a client secret (`sha256`), names cleaned;
  - private rooms by 6-character code, public rooms in the built-in lobby room while in the lobby;
  - lobby: settings (preset, map, rule tweaks validated by the engine's rule schema, online timers by
    default), seat count, bots, ready check, start;
  - game: snapshot + per-action JSON Patch + events; idempotent action ids; `actor` from the seat;
  - every engine deadline on the server, never extended; time limit; bots after a short delay;
  - seat hold (60 s) then bot takeover, rejoin by link or automatic reconnection, host hand-over;
  - pause when nobody is connected, closed after 30 min;
  - running games saved to `DATA_DIR` after every action, restored paused on boot;
  - chat with a token bucket (5 per 10 s), per-viewer mutes, host kick with a ban for that room;
  - Colyseus flood limit (20 messages/s).
- Engine: no changes.

**Tested** (`pnpm vitest run --project server`, 24 tests): `GameHost` with a fake clock (whole bot game
rebuilt from patches, legal actions from the public view equal the server's, dedupe, clocks never
extended, pause/resume, restore by replay); JSON Patch; integration tests with real SDK clients:
lobby flow, refusals, public listing, host hand-over, same secret in a second tab, flood disconnect,
a whole game with two people and a bot, idempotent/out-of-turn/system actions, timeouts, the drop →
bot takeover → rejoin acceptance test (scaled down), a short blip with automatic reconnection, pause,
a server restart with a file store, chat rate limit, mutes, kicks in the lobby and in a game.

**For the next threads**

- Online client (D): import `@game/server/protocol` for message types, `applyPatch`, `RoomStateInfo`.
  Legal actions: `estates.getLegalActions(view as EstatesState, you)` (tested equal to the server's).
  Rejoin = `joinById(code, { secret, name })`; keep the secret in `localStorage`.
- Deployment (F): one process, `DATA_DIR` on a persistent volume, WebSockets to the same port,
  `GET /health`. Build with `pnpm --filter @game/server build`; the bundle needs the package's npm
  dependencies at runtime (`pnpm deploy --filter @game/server` or equivalent).
- I-014 (log-derived bot memory) → I-015: switch the server's bots to it when it lands.

**Not done (deferred by the proposal):** spectators, rematch, chat report and word filter, quick
join, real-time auctions, protection for the public server (with deployment).
