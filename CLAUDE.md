# CLAUDE.md

Web-first multiplayer board-game platform for playing with friends. Game #1 is an original
property-trading game (product name "WayPlay", formerly "Estates"; code still says `estates`) with
Monopoly-style _mechanics_ but original content (see `docs/decisions/0002-original-game-content.md`).
More games come later.

## Session workflow

Project skills live in `.claude/skills/` (currently `frontend-design`, used for UI work).

1. **Start of session:** read `docs/roadmap.md` (what's next) and `docs/progress.md` (last session,
   open questions). Check `docs/issues.md` for known bugs.
2. **End of session:** append a dated entry to `docs/progress.md`, update statuses in
   `docs/roadmap.md`, and add/close items in `docs/issues.md`.
3. Significant decisions get a short file in `docs/decisions/NNNN-title.md`.
4. **Ask before installing anything on the user's machine** (global CLIs, Docker, runtimes, etc.).
   Project dependencies inside the repo are fine.
5. Never claim something works without running it. If only CI can verify it, say so and check
   the run with `gh`.

## Stack & layout

pnpm workspace, TypeScript strict everywhere, Node 26 (`.nvmrc`), pnpm pinned via `packageManager`.

```
packages/engine   Pure game engine (rules, maps, bots, sim). Consumed as TS source.
apps/web          React + Vite (debug viewer now; real UI + PWA in Phase 2)
apps/server       Colyseus game server       (Phase 3; protocol: docs/proposals/0004)
apps/desktop      Electron + embedded server (Phase 6)
apps/android      Capacitor                  (Phase 8)
docs/             roadmap, progress, issues, architecture, decisions/, game/
```

## Architecture rules (non-negotiable)

- Game rules exist exactly once, in `packages/engine`.
- The engine is pure: `applyAction(state, { actor, action })` → `{ state, events }` or a typed error.
  No I/O, no `Date`, no `Math.random()`, no timers. Randomness = seeded RNG whose state lives in
  game state. ESLint enforces this for `packages/engine/src`.
- Game state is plain serializable JSON. Every game is reproducible from
  `(GameSetup = { config, seed, seats }, ActionLog = [{ actor, action }])`.
- No Node-only or browser-only APIs in the engine (it runs on server, browser, Electron, bots).
- `GameModule` interface: `setup`, `applyAction(state, { actor, action })`,
  `getLegalActions(state, playerId)`, `playerView(state, viewer)` (hides RNG state and deck
  order), `isOver`, and `pending(state)` (who must act + which timer applies).
- The platform layer (rooms, lobby, chat, friends, profiles, stats) knows nothing about a specific
  game; it only uses the `GameModule` interface. Don't generalize further until game #2 exists.
- Maps are JSON data (tiles, groups, prices, rent tables, building costs, card decks with typed
  effects; 32/40/48 tiles).
- Rules are a typed config with defaults. Variant = named preset of map + rules. Custom room =
  preset + tweaks. New rules are config flags at clear branch points; no plugin system without a
  decision doc.
- Networking: server-authoritative, small patches, full snapshot on reconnect, client action IDs
  for idempotent retries, all timers on the server, seat held for a grace period then a bot plays,
  clients animate locally from events.
- **Actor trust:** on the server, `actor` always comes from the authenticated session, never from
  client input, and clients can never send actions as `"system"` (only the host's timers and
  time limits do).

## Commands (PowerShell-friendly)

| Command                                     | What                                                                                                      |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm install`                              | Install workspace deps                                                                                    |
| `pnpm dev`                                  | Start all apps in dev mode; prints Local + Network (LAN) URLs                                             |
| `pnpm preview`                              | Build web and serve the production build (PWA/offline testing)                                            |
| `pnpm typecheck`                            | `tsc` in every package                                                                                    |
| `pnpm lint`                                 | ESLint (includes engine purity rules)                                                                     |
| `pnpm format:check`                         | Prettier check (`pnpm format` to fix)                                                                     |
| `pnpm test`                                 | All unit tests (Vitest)                                                                                   |
| `pnpm test:changed`                         | Only tests related to uncommitted changes                                                                 |
| `pnpm build`                                | Build all apps                                                                                            |
| `pnpm --filter @game/engine sim:levels`     | Head-to-head bot levels (Hard > Normal > Easy); `--games N`                                               |
| `pnpm sim`                                  | Bot-vs-bot simulation (default 50 games; `--games N`, `--seed-prefix`, `--maps`, `--presets`, `--report`) |
| `pnpm replay <file>`                        | Replay a simulation failure file (`{ setup, log, failure }`)                                              |
| `pnpm --filter @game/engine gen:maps`       | Regenerate the built-in map JSON from `scripts/gen-builtin-maps.ts`                                       |
| `pnpm --filter @game/engine gen:map-schema` | Regenerate `map.schema.json` after changing the map schema                                                |

**Locally:** run only tests related to what you changed (`pnpm test:changed`, or
`pnpm vitest run <path>`), plus a small simulation sample (`pnpm sim`, 50 games).
**CI (GitHub Actions):** on every PR and push to main, typecheck, lint, format check, full unit tests,
build, generated-files check, and a separate **1,000-game simulation** job (fixed seeds `ci-*`; failing
games uploaded as artifacts). A **nightly** workflow runs 10,000 games with new seeds. Playwright e2e
comes later. Heavy work belongs in CI, not on the user's machine.

## Git workflow and merge rules

Small, reviewable commits. Always branch from up-to-date `main` (one branch per milestone; no
stacked PRs) and open a PR with `gh`. Never commit straight to `main`. Never hardcode the repo name
anywhere except the git remote.

`main` is protected: the CI checks **"Typecheck, lint, test, build"** and **"Simulation (1,000
games)"** must pass (these are the CI job names, so renaming a job breaks protection), branches must be up to date, admins are
included, history is linear, and force pushes and deletion are blocked.

Claude may merge its own PRs when CI is green:

- **PR titles are conventional commits** (`feat: ...`, `fix: ...`, `docs: ...`; CI checks them): they
  become the version bump and the changelog. **Merging doesn't deploy; only a release does.** Merge the
  release PR at the end of a batch of work, at most about once a day unless urgent, then tell the
  user the version and main changes. **Merge nothing between a release PR and the end of its deploy**
  (Dokploy builds `main`). Steps: `docs/releasing.md`.
- **Squash-merge** with a clear title and a description listing what changed and what was tested.
  Queue it with `gh pr merge <n> --squash --auto` (auto-merge is on for the repo): it merges by
  itself once the required checks pass, and never on a failing check.
- Before merging: do your own review pass, and update `docs/progress.md`, `docs/roadmap.md` and
  `docs/issues.md` as needed.
- Never merge with failing, skipped or cancelled checks. Never disable, weaken or skip tests or
  lint rules to get green. If a check is wrong, fix it in its own commit and explain why in the PR.

**Stop and ask the user before merging when:**

- a change departs from an approved proposal or decision record;
- a new decision record is needed;
- something needs installing on the user's machine;
- you reach the end of a **phase** (not a milestone): give a summary and how to preview it.
