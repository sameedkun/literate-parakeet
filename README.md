# Board Game Platform

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

A web-first multiplayer board-game platform for playing with friends. The first game is
**WayPlay** (live at wayplay.party), an original property-trading game. Play online, against bots, in
pass-and-play on one device, offline as an installable PWA, and later over LAN via a desktop app.

> Status: early development. See [docs/roadmap.md](docs/roadmap.md).

## Requirements

- Node 26 (see `.nvmrc`)
- pnpm 12 (pinned via `packageManager`). On Windows: `winget install -e --id pnpm.pnpm`

## Getting started (PowerShell)

```powershell
pnpm install
pnpm dev
```

`pnpm dev` prints a **Local** URL (this machine) and a **Network** URL (open it on your phone
over the same WiFi). If the phone can't connect, allow Node.js through the Windows firewall for
private networks.

### Playing (Phase 2, in progress)

`pnpm dev` opens the home screen. **New game** (`/new`) sets up the board, the rules (Classic,
Quick, or customised) and 2–8 players, each a human or a bot; humans share the device, and a
handover screen asks the right person to take it. **Watch the bots play** opens a bot-only game at
`/game?seed=&players=2-8&map=classic|pakistan&preset=classic|quick`. Click (or tap) a tile for its
details. Games aren't saved yet (milestone 4): reloading `/game` goes back to the start.

### Jumping to a position (development builds only)

Add `&at=N` to play the first N bot actions at once and pause there, for example
`/game?seed=look-classic-0&players=6&map=classic&at=186` (a buy decision).

### Layout check

`pnpm --filter @game/web check:layout [outDir]` opens the game screen at 1920, 1366, 1024, 900, 768
and 375 px wide on both maps (a turn start, a buy decision, a crowded tile), fails if a tile name
overflows, breaks inside a word, is under 10.5 px or is hidden on a board of tablet size or larger,
and saves screenshots (default `apps/web/layout-shots`). It starts its own dev server and uses the
installed Edge (Chrome in CI, where it runs on every PR).

### Debug viewer (development builds only)

At `/debug` while running `pnpm dev` (production builds leave it out). It plays a seeded
bot-vs-bot game in your browser and lets you step through it:

- Pick a seed, 2–8 players, a map (Classic or Pakistan) and rules (Classic or Quick), then
  **New game**.
- Step with ◀ / ▶ (or the arrow keys), drag the slider, or press ▶ (space) to auto-play.
- The board shows owners (coloured outline and dot), houses and hotels, mortgages (striped) and
  player tokens. The side panel shows players, the turn phase, open trades, the step's action and
  events, and whether every invariant still holds.
- The URL keeps the seed, settings and step, so a link reopens the same position.
- **Load sim failure…** (at `/debug`) opens a `sim-failures/*.json` file from `pnpm sim` or a CI artifact and
  replays it.

## Scripts

| Command              | What it does                                                      |
| -------------------- | ----------------------------------------------------------------- |
| `pnpm dev`           | Start everything in dev mode (web, and the game server on :2567)  |
| `pnpm preview`       | Build and serve the production web build (PWA/offline testing)    |
| `pnpm test`          | Run all unit tests                                                |
| `pnpm test:changed`  | Run tests related to uncommitted changes                          |
| `pnpm typecheck`     | Type-check every package                                          |
| `pnpm lint`          | Lint (includes engine purity rules)                               |
| `pnpm format`        | Format with Prettier                                              |
| `pnpm build`         | Build all apps                                                    |
| `pnpm sim`           | Bot-vs-bot simulation with invariant checks (50 games by default) |
| `pnpm replay <file>` | Replay a failing simulation game                                  |

CI (GitHub Actions) runs typecheck, lint, format check, the full test suite and the build on
every PR and push to `main`, plus a 1,000-game bot simulation. A nightly workflow simulates 10,000
games. End-to-end tests (later) run only in CI.

## Repository layout

```
packages/engine   Pure, deterministic game engine (rules, maps, bots)
apps/web          React + Vite web app
docs/             Roadmap, progress log, architecture, decisions, game rules, map format
```

## Docs

- [Roadmap](docs/roadmap.md) · [Progress](docs/progress.md) · [Issues](docs/issues.md)
- [Releasing](docs/releasing.md) · [Deploy checklist](docs/deploy-checklist.md)
- [Architecture](docs/architecture.md) · [Decisions](docs/decisions/)
- [Rules](docs/game/rules.md) · [Maps](docs/game/maps.md)
