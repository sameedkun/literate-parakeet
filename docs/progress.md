# Progress log

Newest entry first.

## 2026-12-15 — Overnight summary (read this first)

**Merged tonight** (all with green CI, squash-merged)

- **PR #22** Deploy checklist: `docs/deploy-checklist.md`, exactly what to click in Dokploy and
  Cloudflare DNS, every env var, verify, roll back, back up.
- **PR #23** Server protection gaps closed: disk cap on saved games, every matchmaking request
  rate-limited, client address taken only from the trusted proxy (`TRUSTED_PROXY_HOPS`).
- **PR #24** Online play-test against the real Docker stack, with fixes: standard HTTP error
  statuses (so Cloudflare doesn't replace them), in-game chat on laptop screens, log height (I-013).
- **PR #25** I-019 to I-022: kick close code, recent log and results stats in snapshots, smoother
  catch-up when an online screen lags behind.
- **PR #26** Japan map: 40 tiles, ¥, cities by region (Osaka and Tokyo top, Kyoto leads Kansai),
  Omikuji and Matsuri Fund decks, its own board art; layout check now runs on every map.

**Play-test result:** 15 scenarios with 2–4 browser clients (desktop, laptop, emulated phone)
through nginx's `/ws` proxy: create with key, join by link, full game to the results, auction,
trade, chat, mute, kick, reload, drop and reconnect, bot takeover, server restart mid-game, and
the offline PWA/saved game/undo checks. 14 of 15 passed first time; 3 bugs found and fixed, each with a
regression test. Report: `docs/playtests/2026-12-15-online.md`.

**Open issues** (`docs/issues.md`): none block playing with friends. Left open: I-001 (real-time
auctions), I-002 (TypeScript pin), I-003 (map caching by hash), I-005 (state cloning speed), I-012
(e2e seeds tied to bots), I-016 (clock after a crash), I-017 (web store mutation), I-018 (manual
airplane-mode check on a real phone).

**Questions I decided for you** (`docs/progress/overnight-questions.md`, change any of them):
grey-cloud DNS first; Auto Deploy off for the first deploy; manual volume backup; over-cap games
keep playing unsaved; one rate-limit knob (`JOINS_PER_MINUTE`); `TRUSTED_PROXY_HOPS` 2 (3 with
the orange cloud); standard HTTP statuses; laptop player cards drop their second line; protocol
additions kept backward compatible; 4 s animation lag limit online; Japan's cities, tile order and
theme.

**What you must do to deploy** (details in `docs/deploy-checklist.md`, ~20 minutes):

1. Cloudflare DNS: `A` record for your subdomain to the Dokploy server's IP, **DNS only (grey
   cloud)**; ports 80 and 443 open.
2. Dokploy: new **Compose** service from this repo, branch `main`, and add your domain (HTTPS,
   Let's Encrypt).
3. Environment: `CREATE_KEY=<openssl rand -base64 18 | tr '+/' '-_'>` and `TRUSTED_PROXY_HOPS=2`.
   Keep the key in your password manager.
4. **Deploy**, then check `https://<host>/ws/health` and play a test game from two devices.
5. Optional: add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` repo secrets for PR previews.

## 2026-12-15 — Session 2 (cont.): UX polish; handover to the cloud project

**Done**

- **PR #13 merged** (`d3b2521`): the play-test fixes (B1–B6), the leave-game confirmation, the
  Playwright e2e suite in CI, and the play-test report.
- **UX polish (PR #14).** All 12 items you picked from the play-test report:
  - bots ration their trade offers to humans;
  - phone buy facts;
  - a specific reason for every disabled button;
  - the menu pauses the game;
  - End game shows the standings;
  - the phone move bar can't shift;
  - the shared-phone bid bar;
  - the resign and bankruptcy log wording;
  - the overbid hint;
  - no playback controls after the game;
  - Setup wording.
- **Also in PR #14:** the speed die's destinations are marked on the board. Proposal 0002 asked for
  this, and it was missing.
- **Engine changes (all small, none to rules or saved data):**
  - error codes `SET_MORTGAGED` and `NO_BUILDINGS`;
  - a `resigned` event;
  - `propertyReturned.mortgaged`;
  - `newBotMemory({ humans })`.
  - Simulations are unchanged: offers between bots aren't rationed.
- **E2E:** 23 tests. New coverage includes selling houses to pay a debt and the speed-die
  highlight.

**Where things stand**

- **Open PRs:** #14 (UX polish), queued with `gh pr merge --squash --auto`: it merges by itself
  when the required checks pass. No other open PRs. Auto-merge is now allowed on the repo, and
  CLAUDE.md says to queue every PR this way.
- **`main`:** M1, M2, the play-test fixes and (after #14) the UX polish. Every check passes
  locally:
  - typecheck, lint, format;
  - unit tests;
  - e2e (23);
  - layout check;
  - a 50-game sim sample.
- **Open issues** (`docs/issues.md`):
  - I-001: real-time auction mode (idea, Phase 3);
  - I-002: TypeScript pinned to 6.0.x for typescript-eslint;
  - I-003: maps in network snapshots (Phase 3);
  - I-005: `structuredClone` per action (perf, fine for now);
  - I-012: e2e seeds depend on the bots; re-pick them when bots change (M5);
  - I-013: the log is ~60 px tall at 1366×650; consider inspector/log tabs (polish milestone);
  - I-014: bot memory (offer rationing, offer attempts, own-turn count) sits outside the action
    log. M3 fix: derive it from the log rather than store it, as a pure fold over the events
    (`turnStarted`, `tradeProposed`, `tradeResolved`) with the human seats from the setup.
    That keeps a game reproducible from (config, seed, log). Restoring rebuilds it while replaying,
    with a test that a restored game's bots move as in the uninterrupted game.
- **Not verified by hand:** real touch on a phone. The e2e phone tests use emulated touch.

**Next** (moving to a cloud project with parallel threads; not started here)

- **M3, saved games and undo:**
  - autosave;
  - Continue on Home;
  - restore by replaying the action log, rebuilding bot memory from it (I-014);
  - compatibility fixture replay tests;
  - `engineVersion`.
  - The leave-game confirmation can go once saving works.
- **M4:** trades (proposing, counter-offers, the trade dialog).
- **M5:** bot levels with the head-to-head sim report; re-pick the e2e seeds (I-012).
- **M6:** settings, how to play, the PWA install and the offline test.
- **Then:** the end-of-Phase-2 review.

## 2026-12-15 — Session 2 (cont.): play-test after M2, fixes, e2e tests

**Done**

- **Play-test.** A full play-test through the UI, in Chrome, of all ten scenarios. The report and
  the UX list are in `docs/playtests/2026-12-15-m2.md`. All scenarios passed; six bugs were found.
- **Bugs fixed (B1–B6), each with a regression test that fails without the fix:**
  - **B1:** the dice went blank whenever the speed die showed, and the speed die was clipped.
  - **B2:** the current piece's hop left top-row tiles.
  - **B3:** on phones the action buttons fell below the screen. The actions are now a sticky
    bottom bar, and the game controls follow below it.
  - **B4:** Setup's name fields were about 40 px wide on phones.
  - **B5:** the results said "after 31 rounds" for a 30-round game, and "after 1 rounds".
  - **B6:** the resign confirmation said properties go to the bank; they are auctioned.
- **Leaving a game.** Until saving exists, reloading or closing a game with humans asks first
  (the browser's prompt), and so does the Back button (an in-app "Leave game? It isn't saved yet"
  dialog).
- **E2E tests.** Playwright e2e tests (`pnpm --filter @game/web e2e`, 17 tests, about 1.5 minutes)
  run in CI's build job. They play real games through the UI with fixed seeds:
  - jail exits (fine, card, doubles, forced fine);
  - a speed-die choice;
  - a full Quick game;
  - debt ending in raising cash, and in bankruptcy to the bank and to a player;
  - resigning, Game over and Rematch;
  - leaving;
  - phone layout, touch, handovers and the bid banner.
  - Locally they run headless in Edge (Google Chrome isn't installed); in CI, in Chrome.
- **Layout check:** it now also fails when a piece sticks out above or below its tile.
- **Roadmap:** reordered so that saves and undo come first (M3), then trades (M4), bot levels (M5),
  and settings and the PWA (M6).

**Next**

- The user picks UX items from the play-test report. Then M3 (saved games and undo).

## 2026-12-15 — Session 2 (cont.): Phase 2 milestone 2 — human play

**Done**

- PR #11 merged after the review fixes; decisions 0007 and the 0002 revision approved.
- Phase 2's remaining work split into milestones M2–M6 (roadmap).
- **M2:**
  - **Screens:** `/` home, `/new` game setup, `/game`. Setup covers the board, the rules (presets, or customised in groups with one-line explanations, marked Custom), players (2–8, a name, a unique token, human or bot) and the seed.
  - **Human actions** come from the engine's legal actions:
    - roll, and in jail: roll for doubles, pay the fine, or use a card;
    - buy, or auction / decline;
    - auction bids (the next minimum, +10, +50, another amount) and pass;
    - speed-die choices;
    - debt: pay, raise cash, or declare bankruptcy (confirmed);
    - end turn and roll again;
    - accepting or turning down a trade offer.
  - **Manage sheet:** build, sell, mortgage and pay off, with disabled buttons explained from the engine's error codes.
  - **Cards and handover:** a human's card waits for Continue. The handover screen follows proposal 0002 §4 (turn changes only by default; auction bids get the inline "<name>'s bid" banner; every change; never), and only appears with two or more humans.
  - **Menu and game over:** the menu resigns a player (confirmed) or ends the game. Game over shows the ranking, rent in and out, turns in jail, the most profitable lot, and Rematch.
- Tests: the store waits for humans and plays their actions; handover rules for each mode; cards wait for Continue. Played in the browser: setup, a human turn with a card, a buy decision, an auction, end turn, Manage (mortgage), and the two-human handover.

**Next:** M3 trades.

## 2026-12-15 — Session 2 (cont.): direction C on the game screen, traditional board layout

**Done**

- **Decision 0007:** direction C (Playful), toned down, with the user's six adjustments. A was rejected.
- **Decision 0002 revision:** traditional tile-type positions on both maps.
  - Pakistan is now 2-3-3-3-3-3-3-2: Lahore joins Murree and Rawalpindi ("Lahore & Potohar"), and the top group is Islamabad and Karachi ("The Capitals").
  - Card destinations are resolved by tile id.
  - Optional `shortName` on tiles.
- **Engine tests:** tests that reached tiles by old positions now use tile ids, with the same intent. New tests cover nearest station and utility from every deck-A tile on both maps, exact landings on Start, and that every moveTo card names its destination. 162 engine tests pass.
- **Simulation:** reports landings per colour group.
  - The 10,000-game before/after benchmark ran in CI with the same seeds (`layout-*`); no failures either side.
  - Classic: mean rounds 38 → 37, p90 56 → 54, longest 192 → 141.
  - Pakistan: mean 37 → 38, p90 55 → 56, longest 144 → 196.
  - Landing shares per group move by at most 0.5 points, except Pakistan's re-grouped top groups.
- **Game screen in direction C:**
  - theme tokens, with map overrides limited to frame, centre art and accents;
  - original pieces, icons, and a token lane on every tile;
  - rubber-stamp mortgages;
  - the stage resets on a new turn (tested);
  - the log is grouped by turn;
  - phase status labels;
  - the primary colour only on the primary action;
  - the board fills its space (1:1.2 to 1.6:1);
  - tile names are fitted (10.5–15 px, two lines, never a broken word, short names when needed);
  - phones get route cards, the latest event line and compact controls.
- **Layout check** (`pnpm --filter @game/web check:layout`) at 1920, 1366, 1024, 900, 768 and 375 px on both maps. It runs in CI.
- Removed the `/design` mockups and the unused fonts. `?at=N` (dev) jumps to a position.

**Review fixes (same day):**

- A name is never left out on a named board: there is one name size per side, and the short name is used at the minimum size if needed.
- Bold colour bands.
- Group 8 is renamed "The Capitals".
- The layout check now also covers shorter browser windows (1920×900, 1907×905, 1366×650, 1280×720), and fails on any missing name or price, or mixed name sizes along a side.
- Decisions 0007 and the 0002 revision were approved, and PR #11 was merged.

## 2026-12-15 — Session 2 (cont.): visual directions (proposal 0003)

**Done**

- Merged PR #8 (0006 amendments; the extended `Pending` contract was approved).
- The user found the milestone 1 look too plain. Built three directions as dev-only mockups
  (`/design/a`, `/design/b`, `/design/c`, plus `?map=pakistan`) on one frozen mid-game position
  built with the engine: A "Game night" (dark, neon), B "Tabletop" (board on a table), C "Playful"
  (bright, outlined, bouncy).
- Shared structure: eight original SVG pieces, Lucide icons (bundled), tiles with their own token
  lane, owner badges, map art in the board centre, map theming through CSS variables, truck-art
  frame and rosettes for Pakistan, log grouped by turn, phone route strip and deed.
- Contrast checked for each direction (all text AA). Screenshots at 1920×1080 and 375×812 taken
  with the installed Edge through `playwright-core` (no browser download).
- `docs/proposals/0003-visual-directions.md`: the directions, contrast, planned moments, mixing.

**Waiting on the user:** choosing a direction (or a mix). Then step 2: theme tokens and the six fixes.

## 2026-12-15 — Session 2 (cont.): Phase 2 milestone 1 — the game screen

**Done**

- Proposal 0002 updated with the user's eight changes and answers; merged (PR #9).
- **Game screen** (`apps/web/src/screen`, `apps/web/src/game`), watching a bot-only game:
  - Wayfinding look: Overpass (self-hosted, Latin + Latin Extended; tabular figures confirmed),
    ink, platform grey, signal yellow, money green, alarm red.
  - Board: colour groups as transit lines on each tile's inner edge, houses as stops and hotels as
    stations, owners as a strip in their colour on the outer edge, mortgages hatched, tokens
    stacked (three, then "+N"), and the route a token travels traced in its colour.
  - Stage in the board's centre: a station sign for the current player, dice, a plain-language
    caption, the card reveal, and the action taken shown as the pressed primary button.
  - Players: a seat-ordered list on desktop (cash, worth, jail, cards, "Deciding", money moving
    in and out); a seat-ordered strip on phones that scrolls to the current player.
  - Log (plain language, newest first) and a tile inspector (rent table with the current rent
    marked); a bottom sheet for both on phones.
  - Event animation queue: dice, tile-by-tile movement (capped at 1.4 s), money, cards,
    ownership, buildings, jail, bankruptcy; pause, skip, four speeds; reduced motion respected.
  - The debug viewer is development-only (`/debug`); production builds exclude it.
- Tests: display reducer reaches the engine's state for every action of whole games; plain-language
  text for every event and action has no gaps; animation steps; token stacking; the store plays a
  game to the end and its log replays exactly.
- Checked in the browser at 1440×900, 1366×768 and 375×812 (Classic and Pakistan, 4–8 bots).

**Waiting on the user:** review of the look (milestone 1 stops here), and the OK to merge PR #8.

## 2026-12-15 — Session 2 (cont.): Phase 2 UI proposal

**Done**

- Installed the `frontend-design` skill into the project (`.claude/skills/frontend-design`, from
  anthropics/skills at commit 41bbe19, unmodified, Apache-2.0). It loads from the next session; for
  this proposal its guidance was read and followed directly.
- Wrote `docs/proposals/0002-phase-2-ui.md` (design only, no UI code): visual direction, screens
  and navigation, desktop and phone game layouts with the primary action per phase, pass-and-play
  handover, event-driven animation, PWA install and offline flow, empty/loading/error states,
  accessibility, and open questions.

**Then:** the user approved the proposal with eight changes and answered the five questions; both
are recorded in the doc (§10–11). Milestone 1 (the game screen with a bot-only game) is next.

**Waiting on the user**

- OK to merge PR #8 (0006 amendments), which extends the `Pending` contract (`clock` keys,
  `replies`).

## 2026-12-15 — Session 2 (cont.): decision 0006 amendments

**Done**

- Merged PR #7 (end of Phase 1). Decision 0006 approved with five amendments, implemented here:
  1. **Trade timing:** every timer has a `clock` key; the turn clock is one key per turn, so trades
     can't pause, extend or reset it. Trade replies are listed in `pending().replies`, each with its
     own timer, and expired with `timeout { reply }`. Max 3 offers per player per turn. Tests show
     the turn clock unchanged through repeated proposals and the 4th offer refused. I-007 closed.
  2. **`mortgageTransferInterest`** (default on): one rule for trades and bankruptcy; an
     unaffordable bankruptcy interest becomes a debt. I-006 closed.
  3. **Round cap:** a statistic (alarm above 0.5% of games); the action cap stays a hard failure.
     The bot now swaps lots so both sides complete sets, values its own completions like handing
     one over, mortgages tiles outside complete sets to build, and shrinks its cash reserve after
     round 30. I-009 closed.
  4. **Report:** round of first bankruptcy, net-worth spread after round 20 (Gini, richest −
     poorest), and games stopped at the round cap replace the winner's share. I-008 closed.
  5. **Presets:** Classic and Quick set `randomizeTurnOrder: true` explicitly.
- **Bot before/after** (CI, the same 10,000 games, seeds `bench-*`, 0 failures in both):

  | Variant          | Rounds mean | p90     | Longest        | Round-cap games | First bankruptcy (mean round) | Gini after round 20 |
  | ---------------- | ----------- | ------- | -------------- | --------------- | ----------------------------- | ------------------- |
  | classic/classic  | 44 → **38** | 66 → 57 | 1001 → **155** | 1 → **0**       | 27.9 → 23.6                   | 0.29 → 0.38         |
  | pakistan/classic | 43 → **38** | 66 → 55 | 251 → 259      | 0 → 0           | 27.5 → 22.9                   | 0.32 → 0.42         |
  | classic/quick    | 26 → 25     | 31 → 31 | 31 → 31        | 0 → 0           | 13.9 → 13.2                   | 0.62 → 0.65         |
  | pakistan/quick   | 27 → 25     | 31 → 31 | 31 → 31        | 0 → 0           | 14.0 → 13.4                   | 0.64 → 0.64         |

  Classic games are ~13% shorter and the stalemate tail is gone; Quick is bounded by its 30-round
  limit. Wealth diverges a little faster (higher Gini after round 20), as expected when sets are
  completed and built sooner.

- The CI simulation caught a bot bug introduced here (swap offers ignoring mortgage interest); fixed
  before merge.

**Next:** Phase 2 UI proposal (doc only), then stop for approval.

## 2026-12-15 — Session 2: merge rules, branch protection

**Next:** the user reviews Phase 1 (PR for milestone 6 is open, unmerged). Then Phase 2: real game UI,
pass-and-play, bots with difficulty levels (bot `BotProfile`s), installable offline PWA.

**Open questions for the user:** please sign off (or reject items of) `decisions/0006`, the
Phase 1 refinements to the approved design. Some of them were merged before being raised, which the
merge rules said not to do. See also I-007 (trade timer) and I-008 (report).

**Done**

- **Milestone 6 — debug viewer** (`apps/web`): plays a seeded bot game in the browser (seed,
  2–8 players, map, rules), shows the board (owners, buildings, mortgages, tokens), players, turn
  phase, open trades, each step's action, events and invariant check; step/jump/auto-play with
  keyboard shortcuts; settings and step live in the URL; loads `sim-failures/*.json` to replay
  them. Checked in the browser: 4-player Classic and 8-player Pakistan Quick games, stepping,
  jumping to the end, loading a failure file. No console errors.
- The Phase 1 proposal was folded into the docs and removed (still in git history at `31ffeb0`).
- **Final review pass before hand-over** (on the milestone 6 PR):
  - Random resignations added to fuzzing. They found four real bugs, now fixed with regression
    tests: a resigned player's lot bought before its end-of-turn auction was auctioned over its new
    owner; creditors who resigned were still paid from bankruptcy auctions; a resigning high
    bidder's bid stayed; a resigning bidder could appear in the next lot's auction. 300
    resignation games pass.
  - Bot games on synthesized **32- and 48-tile boards** (2–8 players, all checks) finish cleanly.
  - `architecture.md` now documents the as-built state, phases, continuations, actions, events
    and invariants; `decisions/0006` lists the refinements to the approved design.
- **Nightly workflow verified** (manual run on `main` at milestone 5): 10,000 games, 0 failures,
  24 min. Mean rounds: Classic 44, Pakistan 43, Quick 26–27 (turn limit 30). First-seat advantage
  1.08–1.26 (1.00 = fair). Longest game 766 rounds (I-009).
- **Phase 1 is complete and awaiting review.** Per the merge rules, the milestone 6 PR is not merged
  until the user has reviewed the phase.
- **Milestone 5 — bot and simulation:** heuristic bot (view + legal actions + small memory),
  pure `runBotGame` / `replay`, parallel `pnpm sim` CLI with failure files and a balance report,
  `pnpm replay`. The first probe showed most 4+ player games stalling (split colour groups, no
  trades accepted); escalating cash offers for nearly complete groups fixed it. CI: separate
  **"Simulation (1,000 games)"** job (fixed `ci-*` seeds), now a required check on `main`;
  nightly 10,000-game workflow with new seeds. Both upload failing games and the report.
- **First balance report** (CI, 1,000 games, 0 failures, 149 s):

  | Variant          | Endings                 | Rounds mean / p90 / max | First-seat advantage |
  | ---------------- | ----------------------- | ----------------------- | -------------------- |
  | classic/classic  | 252 last standing       | 44 / 69 / 110           | 0.97                 |
  | pakistan/classic | 252 last standing       | 43 / 65 / 121           | 1.15                 |
  | classic/quick    | 145 standing, 106 limit | 26 / 31 / 31            | 1.32                 |
  | pakistan/quick   | 142 standing, 103 limit | 26 / 31 / 31            | 1.10                 |

  Pakistan and Classic play out alike (same economy generator). Seat win rates are within noise
  at ~35 games per cell; the nightly run will give tighter numbers (I-008).

- **Milestone 4 — trades, full debt and bankruptcy:** propose/counter/accept/reject/cancel with
  the approved rules (turn player or debtor proposes; one open outgoing offer; answers only in
  calm phases; snapshot re-validation → `TRADE_STALE`; auto-cancel on turn end, bankruptcy or an
  asset changing hands; mortgage interest on receipt; never a debt). Bankruptcy to the bank or
  several creditors now sells buildings back, splits cash in proportion to claims, and auctions
  the properties with proceeds paying the claims down. `resign` = bankruptcy to the bank (auctions
  immediately on your own turn, otherwise at the end of the current turn). The fuzz test found
  that `pending()` listed trade responders in phases where they can't answer; fixed, and
  `timeout` now matches. 129 tests, incl. a trade fuzz batch.
- **Milestone 3 — building and mortgages:** build/sell one level at a time with even-build,
  full-set and no-mortgage checks, limited supply (hotels return four houses; hotel break-down
  when the bank is short), half-price sell-back, mortgage/unmortgage with rounded-up interest.
  Asset actions are allowed for the turn player before/after rolling; during a buy decision or a
  debt only selling and mortgaging. Each action has one pure `check*` function shared by
  `getLegalActions` and `applyAction`. 106 tests pass, including a scarce-supply fuzz batch
  that must build and mortgage.
- Merged PR #2 (milestone 1) after branch protection was in place.
- **Milestone 2 — cards, jail cards, speed die:** every card effect (moveTo, moveBy incl.
  backwards, nearest transit/utility with modified rent and a fresh utility roll, bank, each
  player in both directions with per-debtor debts, repairs, go to jail, keepable jail card);
  chained effects; `useJailCard` (card returns under its deck); speed die (numbers, triples →
  any tile, express with a continuation that survives purchases/auctions/debts, shortcut).
  Buy decisions now carry the continuation (`resume`), so the turn resumes correctly after
  interruptions. 89 tests pass, including a speed-die + jackpot fuzz batch over 2–8 players.
- `main` branch protection via the GitHub API: the CI check "Typecheck, lint, test, build" is
  required, branches must be up to date, admins are included, history is linear, and force pushes
  and deletion are blocked. Everything requested was enabled.
- Merge rules added to CLAUDE.md (squash-merge on green, self-review, docs updated first; stop and
  ask on departures from decisions, new decision records, installs, or the end of a phase).
- Player count stays 2–8. The fuzz batches now cycle through 2–8 players; the milestone 5
  simulation will too.

## 2026-12-14 — Session 1 (cont.): Phase 1 milestone 1 — engine core

**Done**

- Recorded the approved answers in the proposal (§12) and `decisions/0005`: `auctionMode` enum,
  trade re-validation and auto-cancel rules, proportional splits between several creditors,
  per-map balance report. Added the actor-trust rule to CLAUDE.md and I-003 (map caching in
  snapshots). Merged PR #1.
- Engine core on branch `phase-1/m1-engine-core`:
  - `core/`: sfc32 RNG with JSON-serializable state, `Result`, the `GameModule` contract.
  - Map schema (zod + semantic checks + generated JSON Schema), **Classic** (original names and
    economy) and **Pakistan** maps with full decks; `RuleConfig` with every toggle, timers as
    data, Classic and Quick presets.
  - Mechanics: roll, doubles, three-doubles jail, GO salary and exact-landing bonus, buy/decline,
    turn-order auctions, rent (full-set bonus, mortgage rules, transit, utilities), tax, Free
    Parking jackpot, Go To Jail, jail (fine, doubles, forced fine with debt), debt phase with
    pay or bankruptcy (to a player or the bank), last player standing, turn and time limits,
    host `timeout` defaults, `pending`, `playerView`.
  - `invariants.ts` (money conservation, cash ≥ 0, building supply, ownership, cards, turn owner).
- Tests: 64 unit tests across RNG, maps, setup, turn flow, buying/auctions, rent/tax, jail,
  debt, the engine contract, and fuzz tests (50 random-legal games, 2–8 players, invariants
  after every action, exact replay from `(setup, log)`).
- Docs: `rules.md` and `maps.md` written for everything implemented; architecture updated.

**Next (then):** milestone 2.

**Notes**

- **Original economy fix:** a review found the first Classic prices and decks too close to the
  standard game. The economy and decks were re-derived with a committed generator
  (`scripts/gen-builtin-maps.ts`, see `decisions/0002` revision); CI checks the generated files
  are up to date, which also runs tsx on Linux.
- **Fuzz test:** default-rule games check invariants only. A second batch (starting cash 250,
  40-round limit) must reach debts, bankruptcies and a finished game in every run, so those
  paths are exercised.
- **Known limits until later milestones:** a player short of cash can only pay or go bankrupt
  (no selling or mortgaging until M3/M4). Card tiles do nothing yet (M2). The Quick preset turns
  on `speedDie`, which is ignored until M2 (I-004).
- Milestone 1 also covers jail rules without cards and a basic debt phase, so games can finish
  and fuzz tests can run end to end. Milestone 4 completes debt: raising cash, bank auctions of a
  bankrupt player's properties, several creditors.
- pnpm 12 fails installs on unapproved build scripts; esbuild's (pulled in by tsx) is explicitly
  denied in `pnpm-workspace.yaml`. tsx works without it.

**Open questions for the user:** none.

## 2026-12-14 — Session 1: scaffold

**Done**

- Checked tooling: gh authenticated (repo + workflow scopes), GitHub repo empty and public,
  Node 26.3.0. Node 25+ no longer ships corepack, so pnpm 12.29.0 was installed by the user via
  winget and pinned with `packageManager`.
- Agreed: original content instead of Monopoly's name, board, and deck names
  (`decisions/0002`).
- Scaffolded the pnpm monorepo: `packages/engine` (placeholder), `apps/web` (Vite + React
  placeholder that imports the engine), strict TS base config, ESLint with engine-purity rules
  (verified that they fire on `Math.random`, `Date` and `node:*` imports), Prettier, Vitest projects.
- Docs: CLAUDE.md, roadmap, progress, issues, architecture, decisions 0001–0004, game rules/maps
  skeletons, README.
- CI workflow: typecheck, lint, format check, tests, build. Green on `main`. The 1,000-game
  simulation job and the nightly 10,000-game workflow are deferred to Phase 1 milestone 5, when the
  simulator exists.
- Verified locally: `pnpm dev` and `pnpm preview` serve the page and print Local and Network URLs.
- Phase 1 proposal written on branch `phase-1-engine` (draft PR #1) and revised after an
  internal review: original Classic values, timers as data, `applyAction` envelope, integer money,
  action cap, and a legal-action invariant.

**Next**

- User reviews the Phase 1 type and schema proposal (`docs/proposals/0001-phase-1-engine-types.md`).
- After approval: Phase 1 milestone 1 (engine core).

**Open questions for the user**

- Answer the open questions in the proposal doc.
