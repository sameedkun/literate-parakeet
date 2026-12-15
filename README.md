# Board Game Platform

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

A web-first multiplayer board-game platform for playing with friends. The first game is
**Estates** (working name), an original property-trading game. Play online, against bots, in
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

### Debug viewer (Phase 1)

The web app is currently a debug viewer for the engine. It plays a seeded bot-vs-bot game in your
browser and lets you step through it:

- Pick a seed, 2–8 players, a map (Classic or Pakistan) and rules (Classic or Quick), then
  **New game**.
- Step with ◀ / ▶ (or the arrow keys), drag the slider, or press ▶ (space) to auto-play.
- The board shows owners (coloured outline and dot), houses and hotels, mortgages (striped) and
  player tokens. The side panel shows players, the turn phase, open trades, the step's action and
  events, and whether every invariant still holds.
- The URL keeps the seed, settings and step, so a link reopens the same position.
- **Load sim failure…** opens a `sim-failures/*.json` file from `pnpm sim` or a CI artifact and
  replays it.

## Scripts

| Command              | What it does                                                      |
| -------------------- | ----------------------------------------------------------------- |
| `pnpm dev`           | Start everything in dev mode (web now; server from Phase 3)       |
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
- [Architecture](docs/architecture.md) · [Decisions](docs/decisions/)
- [Rules](docs/game/rules.md) · [Maps](docs/game/maps.md)
