# Roadmap

Single source of truth for what's next. Status: `todo` / `in progress` / `done`.

| Phase | Name                                    | Status                                                         |
| ----- | --------------------------------------- | -------------------------------------------------------------- |
| 0     | Repo scaffold, docs, CI                 | done                                                           |
| 1     | Engine + debug viewer                   | done (awaiting review)                                         |
| 2     | Local play (offline modes 1 and 2)      | in progress (M2 done, play-tested and polished; M3 saves next) |
| 3     | Online multiplayer                      | todo                                                           |
| 4     | Accounts, friends, stats                | todo                                                           |
| 5     | Content (maps, variants, editor)        | todo                                                           |
| 6     | Desktop app + LAN play (offline mode 3) | todo                                                           |
| 7     | Deployment (Docker, Dokploy)            | todo                                                           |
| 8     | Android (Capacitor APK)                 | todo                                                           |
| Later | More games on the same platform         | todo                                                           |

---

## Phase 0 — Scaffold — `done`

pnpm monorepo, TypeScript strict, `packages/engine` + `apps/web` placeholders, ESLint (with
engine-purity rules), Prettier, Vitest, CI workflow, CLAUDE.md, docs, README.

**Acceptance:** `pnpm install`, `typecheck`, `lint`, `test`, `build` pass locally and in CI.

## Phase 1 — Engine + debug viewer — `done (awaiting review)`

**Scope**

- Full rules of the property-trading game (see `docs/game/rules.md`):
  - Turn flow: roll, doubles → extra turn, 3 doubles → jail, move, GO salary, buy or decline.
  - Auctions on decline (toggle); deadlines modelled as data, enforced by the server later.
  - Rent incl. full-set bonus, transit (railroad-style) and utility tiles, tax tiles, Free
    Parking, Go To Jail.
  - Two card decks per map with typed effects (move to tile, move back, nearest transit/utility,
    pay/collect bank, pay/collect each player, repairs, go to jail, keepable jail card), shuffled
    with the seeded RNG; deck names and text per map.
  - Jail: fine, card, doubles, max turns then forced payment.
  - Building: houses/hotels, even build, limited supply (toggle), sell back at half.
  - Mortgage / unmortgage with interest.
  - Trades: properties, cash, jail cards; propose, counter, accept, reject, cancel.
  - Debt: raise-cash phase (sell, mortgage, trade), bankruptcy to a player or to the bank.
  - Win: last player standing, or turn/time limit → highest net worth.
- All rule toggles in a typed config with defaults.
- Maps: original "Classic" (40 tiles) and "Pakistan" (40 tiles). Presets: "Classic", "Quick".
- Heuristic bot using only `getLegalActions` + `playerView`.
- Simulation harness with invariant checks; failure output = seed + action log, replayable.
- `apps/web` debug page: run a seeded bot-vs-bot game in the browser, show board + state, step
  through actions.

**Milestones**

1. Engine core (RNG, setup, turn flow, movement, buying, rent, auctions, jail without cards, basic debt) — done
2. Cards, jail cards and the speed die — done
3. Building and mortgages — done
4. Trades, full debt and bankruptcy, resignation — done
5. Bot, simulation, balance report and CI simulation jobs — done
6. Debug viewer — done

**Acceptance criteria**

- Unit tests pass for every mechanic, including: bankruptcy during a trade in progress,
  mortgaged properties in sets, building shortage, auctions with no bids, chained card effects
  (card moves you onto Go To Jail).
- 1,000 seeded bot-vs-bot games (2–8 players) pass invariant checks: money conserved apart from
  bank transactions; no negative balance outside debt; buildings within supply; each property
  has exactly one owner or none; every game terminates within a turn cap. Locally a small sample
  (≈50), fully in CI on every PR; 10,000 nightly.
- The user can preview the debug viewer locally with `pnpm dev`.

## Phase 2 — Local play (offline modes 1 and 2) — `in progress`

Milestones (proposal 0002 §11; the "afterwards" list split into reviewable steps, each merged on
green):

| Milestone | Scope                                                                                                                                                        | Status |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| M1        | Game screen with a bot-only game; visual direction C (decision 0007); traditional board layout                                                               | done   |
| M2        | Home, game setup, human actions (roll, jail, buy, auction, speed die, debt, manage), answering trade offers, pass-and-play handover, in-game menu, game over | done   |
| M3        | Saved games and undo: autosave, Continue on Home, restore by replaying the action log, compatibility fixture replay tests, `engineVersion`                   | todo   |
| M4        | Trades: proposing, counter-offers, the trade dialog                                                                                                          | todo   |
| M5        | Bot difficulty levels (Easy, Normal, Hard) with the head-to-head sim report                                                                                  | todo   |
| M6        | Settings (handover, bot speed, single-key shortcuts and their off switch), how to play, PWA install and the offline test                                     | todo   |

Play-tested after M2 (`docs/playtests/2026-12-15-m2.md`): bugs fixed (PR #13), the UX list done (PR #14).
Order changed after the play-test: saves and undo (M3) before trades (M4).

**Scope:** real game UI (board, tokens, dice, property cards, buy/auction/trade/build/mortgage
flows, card reveal); pass-and-play on one device; games vs bots with difficulty levels;
installable PWA that works fully offline.

**Acceptance:** a complete game works in airplane mode after installing the PWA.

## Phase 3 — Online multiplayer — `todo`

**Scope:** Colyseus server; guest play; private rooms by code/link; public room list with quick
join; host settings (map, variant, every toggle), ready check, kick, spectators, rematch;
reconnection with seat hold, bot takeover, turn and auction timers, connection indicators;
in-room chat with rate limiting, mute, report, basic word filter, host kick.

**Acceptance:** an automated test drops a client for 30 s mid-game, rejoins, and the game resumes
correctly; the user can play with a friend over the internet.

## Phase 4 — Accounts, friends, stats — `todo`

**Scope:** optional accounts (guest upgrade keeps stats); email/password or passkeys login;
friends list, room invites, online status; stats derived from saved action logs (games, wins,
win rate, peak net worth, rent collected/paid, most profitable property, players bankrupted, jail
time, doubles, fun extras); profile page; replays. Database decided here (MySQL preferred,
self-hosted on Dokploy; no Firebase or Google-only login).

**Acceptance:** a guest can upgrade and keep stats; friends can invite each other; stats and
replays are computed from action logs.

## Phase 5 — Content — `todo`

**Scope:** more country maps (cities as properties) and variants; a map editor if worthwhile.

**Acceptance:** new maps pass map validation and the simulation suite.

## Phase 6 — Desktop app + LAN play (offline mode 3) — `todo`

**Scope:** Electron app downloadable from the website; one player hosts the embedded game
server; friends on the same WiFi join with no internet (local IP or QR code).

**Acceptance:** a LAN game between two devices works with the internet disconnected.

## Phase 7 — Deployment — `todo`

**Scope:** Docker images, Dokploy-ready setup, WebSockets behind a reverse proxy, desktop
download links on the site.

**Acceptance:** production deploy on the user's Dokploy server; online play works through the
proxy.

## Phase 8 — Android — `todo`

**Scope:** Capacitor build of the web app; APK downloadable from the website (no Play Store).

**Acceptance:** the APK installs and plays local and online games.

## Later

More games on the same platform via the `GameModule` interface.
