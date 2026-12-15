# Proposal 0002: Phase 2 UI (local play and offline PWA)

**Status:** approved by the user on 2026-12-15 with changes (applied below; decisions in §10).
The visual direction is approved provisionally, to be judged on the milestone 1 build.

Phase 2 adds the real game UI for **pass-and-play on one device** and **games against bots**, as an
**installable PWA** that works fully offline. Online play (Phase 3) reuses the same screens with a
different host, so the layout leaves room for it without building it now.

---

## 1. Visual direction

Written with the `frontend-design` skill (installed in `.claude/skills/frontend-design`): grounded in
the subject, then checked against generic defaults.

**Subject.** A board game about cities: streets and stations change hands, money moves, and
friends watch each other's tokens travel round the board. Maps are real places (Pakistan) or an
invented town (Classic). The UI's job is to keep everyone following _whose turn it is, what just
happened, and what you can do now_.

**Direction: wayfinding.** Colour groups are treated like transit lines, the board like a route map,
and the UI like station signage: big clear names, strong colour coding, and arrows that tell you
where to go next. That comes straight from the subject (cities, stations, routes) and gives the
game a look of its own without borrowing from any existing board game.

| Token         | Value        | Use                                                        |
| ------------- | ------------ | ---------------------------------------------------------- |
| Ink           | `#14213D`    | Text, board lines, tokens' outline                         |
| Platform      | `#DCE3E8`    | App background around the board (cool concrete, not cream) |
| Signboard     | `#FFFFFF`    | Board tiles and panels                                     |
| Signal yellow | `#FFC845`    | The one primary action at any moment (Roll, Buy, End turn) |
| Money green   | `#0E7C66`    | Cash, incoming money, positive amounts                     |
| Alarm red     | `#C8433A`    | Debt, payments you can't make, bankruptcy                  |
| Group colours | from the map | Tile bands, property chips, ownership                      |

**Contrast** (WCAG 2.x): ink on signal yellow **10.34:1** (AAA); ink on white 15.97:1; ink on
platform grey 12.32:1; money green on white 5.13:1 and alarm red on white 4.86:1 (both AA for
normal text). Primary buttons are ink text on signal yellow.

**Type.** One family: **Overpass** (open source, SIL OFL, modelled on highway signage), self-hosted so it
works offline. Weights 400/600/800; tabular figures for all money (`font-variant-numeric:
tabular-nums`; to be confirmed in the font before building). Money amounts are the
typographic hero: large, heavy and always aligned. No second display face, no monospace labels.

**Layout principles.**

- **The board is the hero.** Everything else is quiet: panels are separated by background and
  spacing, not by a stack of identical rounded cards.
- **One primary action at a time,** always in signal yellow and always in the same place (the board
  centre on desktop, the bottom bar on phones).
- **Motion explains what happened:** tokens travel the route, money moves between players. There
  are no decorative entrance animations.
- **Plain words:** "Buy Mill Lane for $55", "Pay $160 tax", "Ali owes you $40".

**Checked against generic defaults** (per the skill): the first idea was a dark "game night" theme
with neon accents. That's one of the stock looks, so it was dropped for the wayfinding direction.
A cream "paper" background was also considered and dropped, for the same reason.
Navy with yellow risks looking like a dashboard, so yellow is reserved for the single primary
action. Panels use background planes rather than a shadowed card kit. These choices are still open
to your review (§9).

---

## 2. Screens and navigation

```
Home ──▶ Game setup ──▶ Game ──▶ Game over ──▶ Rematch (same setup, new seed) ──▶ Game
  │                       │                └─▶ Home
  ├─▶ Continue game ──────┘
  ├─▶ How to play (rules, built from rules.md)
  └─▶ Settings (animation speed, sounds, handover screen, install app)
```

A small client-side router; the URL reflects the screen (`/`, `/new`, `/game`, `/rules`,
`/settings`). The debug viewer is available at `/debug` in **development builds only** and is
excluded from production builds.

### Home

- **Continue game** (primary) when a saved game exists, showing map, players and round.
  Otherwise **New game** is primary.
- New game · How to play · Settings.
- **Install / play offline** is always available here and in Settings when the browser supports
  installing (see §6).
- Phase 3 adds "Play online" here; no placeholder until then.

### Game setup (one scrolling page, three sections, start button pinned)

```
┌ New game ───────────────────────────────────────────┐
│ Board      [ Classic ▣ ]  [ Pakistan ▣ ]             │  mini-board thumbnails
│ Rules      ( Classic )  ( Quick )   Customise rules ▾│  expands to grouped toggles
│ Players    ● Ali      Human              [×]          │  2–8 rows
│            ● Bilal    Bot · Normal       [×]          │  colour/token picker per row
│            + Add player                               │
│ ▸ Advanced: seed                                      │
│                                  [ Start game ]      │  signal yellow, pinned
└──────────────────────────────────────────────────────┘
```

- **Customise rules** shows every toggle from `rules.md`, grouped (Money, Movement, Buying, Jail,
  Building, Mortgages, Ending), each with a one-line explanation. Changing any toggle marks the
  preset "Custom".
- **Players:** name, token colour, Human or Bot (Easy, Normal or Hard). Bot difficulty levels are
  `BotProfile`s, defined in Phase 2 (§9).
- **Validation:** 2–8 players and unique names. All-bot games are allowed (you just watch).

### Game screen: see §3–4

### Game over

- Winner (token, name, final net worth), then the full ranking with each player's net worth and
  the round they went out.
- A few stats from the action log: rent collected and paid, most profitable property, players
  bankrupted, time in jail. (The Phase 4 stats are richer; this is the local subset.)
- **Rematch** (primary), New game, Home.

### In-game menu (overlay)

Resume · How to play · Settings · Save and exit · Resign a player (asks which, then confirms) ·
End game (confirm).

**Saving:** the game autosaves after every action as `{ setup, log, engineVersion }` in
IndexedDB, and is restored by replaying the log (the engine is deterministic).

---

## 3. Game screen layout

### Desktop (≥ 1024 px wide)

```
┌───────────────┬───────────────────────────────────────────┬──────────────────────┐
│ PLAYERS       │                                           │ TILE / MY ASSETS     │
│ ▶ Ali   $1,240│   ┌───┬───┬───┬───┬───┬───┬───┬───┬───┐   │ Mill Lane            │
│   Bilal $980  │   │   │   │   │   │   │   │   │   │   │   │ $55 · Old Town       │
│   Sara  $1,510│   ├───┘                           └───┤   │ rent 4 / 20 / 55 …   │
│   (bot)       │   │      ┌─────────────────────┐      │   │ Owner: Bilal, 1 house│
│               │   │      │  🎲 3  🎲 4          │      │   │──────────────────────│
│ Net worth,    │   │      │  Ali landed on      │      │   │ LOG                  │
│ jail, cards,  │   │      │  Library Square     │      │   │ Ali rolled 3+4 …     │
│ waiting-on ⏳ │   │      │ [ Buy for $135 ]    │      │   │ Bilal paid $160 tax  │
│               │   │      │   Auction instead   │      │   │ …                    │
│               │   │      └─────────────────────┘      │   │                      │
│ [ Trade ]     │   ├───┐                           ┌───┤   │                      │
│ [ Menu  ]     │   └───┴───┴───┴───┴───┴───┴───┴───┴───┘   │                      │
└───────────────┴───────────────────────────────────────────┴──────────────────────┘
```

- **Board, centre:** square, as large as the height allows. The empty middle of the board is the
  **stage**: dice, the card being revealed, what just happened, and the **primary action**. The eye
  stays on the board.
- **Left: players.** A row per player with token, name, cash (large) and net worth (small), plus
  icons for jail, jail cards and bankrupt. The current player is marked; a ⏳ shows who the game is
  waiting on (e.g. the next bidder). Selecting a player shows their properties.
- **Right: inspector, then log.** The inspector shows the selected tile (price, rent table,
  owner, buildings, mortgage) or "My properties" with manage actions. The log below is
  human-readable and newest first.
- **Trade** and **Menu** sit bottom-left, away from the primary action.

### Phone (portrait, ≥ 360 px wide)

```
┌──────────────────────────────┐
│ ●Ali $1240 ●Bilal $980 ●S…  →│  player strip: fixed seat order, scrolls to the current player
├──────────────────────────────┤
│ ┌──┬──┬──┬──┬──┬──┬──┬──┬──┐ │
│ │  │  │  │  │  │  │  │  │  │ │  board, full width: tiles show colour band,
│ ├──┘                    └──┤ │  owner marker, houses and tokens; names on tap
│ │   🎲3 🎲4  Ali → Library │ │  stage: the latest event in one line
│ ├──┐                    ┌──┤ │
│ └──┴──┴──┴──┴──┴──┴──┴──┴──┘ │
├──────────────────────────────┤
│ Bilal paid $160 tax        ▴ │  last log line, tap to open the full log
├──────────────────────────────┤
│ [   Buy Library Sq · $135  ] │  primary action, thumb zone, signal yellow
│  Auction   ·  Manage  · Trade│  secondary actions
└──────────────────────────────┘
```

- **Player strip:** players stay in **seat order** (the order never changes, so people learn where
  to look). When the turn passes, the strip auto-scrolls so the current player is visible, and
  marks them.
- Tap any tile to open a **bottom sheet** with its details. Pinch or double-tap zooms the board.
- **Manage** opens a sheet of your properties grouped by colour, with build, sell, mortgage and
  unmortgage beside each, disabled ones explained ("Build evenly: Ferry Road first").
- Dialogs (auction, trade, card reveal) are **full-height sheets** on phones and **centred
  dialogs** on desktop.
- **Landscape phone and tablet:** the desktop layout with the side panels collapsible into
  drawers.

### Tokens sharing a tile

Tokens are circles in the player's colour with the player's initial. On a tile:

- **1 token:** centred in the tile's token area.
- **2–3 tokens:** overlapping, offset diagonally by about 30% of a token's width, with the current
  player's token on top.
- **4 or more:** three tokens are shown as above (the current player's among them if present),
  followed by a **"+N" badge** of the same size for the rest (N = tokens − 3). Tapping the tile lists
  everyone on it.
- Tokens never shrink below 14 px, so they stay legible on small screens.
- A token that is moving is drawn above everything until it lands.

### What's primary in each phase

| Phase                | Primary (signal yellow)                                                                       | Secondary                                                        | Where                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| preRoll              | **Roll**                                                                                      | Manage, Trade                                                    | stage / bottom bar                                                                                 |
| preRoll, in jail     | **Roll for doubles**                                                                          | Pay $50 fine · Use jail card · Manage                            | stage; turns left shown ("attempt 2 of 3")                                                         |
| (rolling)            | none, input locked while dice and token animate                                               | tap to skip the animation                                        | stage                                                                                              |
| buyDecision          | **Buy {tile} for {price}**                                                                    | Auction (or Decline if auctions are off) · Raise cash (if short) | stage, with the tile card; "Completes your Riverside set" called out                               |
| auction              | **Bid {next minimum}**                                                                        | +10 · +50 · custom amount · Pass                                 | dialog: tile, high bid and bidder, bidder order with passed players struck out, whose turn         |
| speedChoice          | **Choose a destination**                                                                      | for a shortcut: three buttons with the landing tile named        | board highlights the reachable tiles                                                               |
| debt                 | **Pay {amount}** (disabled until you have it)                                                 | Sell buildings · Mortgage · Trade · Declare bankruptcy           | red banner "You owe $340 to Bilal" with a cash/owed meter; bankruptcy is destructive and confirmed |
| postRoll             | **End turn** (or **Roll again** after doubles)                                                | Manage, Trade                                                    | stage / bottom bar                                                                                 |
| trade offer received | **Review offer**                                                                              | —                                                                | a dialog for the recipient (see pass-and-play, §4)                                                 |
| card drawn           | (card flips on the stage; a human taps **Continue**; a bot's card continues at the bot speed) | —                                                                | stage                                                                                              |
| gameOver             | **See results**                                                                               | —                                                                | goes to the game-over screen                                                                       |

### Trade dialog

```
┌ Trade with Bilal ─────────────────── 2 of 3 offers left this turn ┐
│ You give                         │ You get                         │
│ ▢ Mill Lane      (Old Town)      │ ▣ Boathouse Row (Riverside)     │
│ ▢ North Station                  │ ▢ Spice Street                  │
│ Cash  [ − 120 + ]                │ Cash  [ − 0 + ]                 │
│ ▢ Jail card (Fortune)            │                                 │
│──────────────────────────────────┴─────────────────────────────────│
│ ⚠ Mortgaged: you'll pay $3 interest on receiving it                 │
│                              [ Cancel ]   [ Send offer ]           │
└─────────────────────────────────────────────────────────────────────┘
```

- Only tradeable items are listed. Tiles in built groups are disabled, with the reason shown.
- Validation messages come from the engine's error codes, rewritten in plain words.
- **The recipient** sees: what they give and get, what it does for them ("Completes your
  Riverside set"), then **Accept** (primary), Counter, Reject.

---

## 4. Pass-and-play: hidden information and handing over

The game has almost no hidden information: all cash, properties and cards in hand are public. Only
the RNG and deck order are hidden, and the engine never shows them (`playerView`). The handover
problem is therefore **acting for the right person**, not secrecy.

- **Handover screen** (default setting, _Turn changes only_) whenever one of these comes to a
  **human** who isn't the person currently at the device:
  - a new human turn;
  - an incoming trade offer to a human;
  - a human entering debt off-turn (e.g. they owe the turn player for a card).

  **Auction bids** by another human don't get the full screen: an inline banner ("Bilal's bid") in
  the player's colour names who is bidding, above the bid controls.

  ```
  ┌──────────────────────────────┐
  │          ●  (token)          │
  │       Pass to Bilal          │
  │  Bilal: tap when you're ready│
  │    [ I'm Bilal — continue ]  │
  └──────────────────────────────┘
  ```

  It covers the board until confirmed, so nobody acts by accident.

- **Settings → Handover screen:** _Turn changes only_ (**default**, as above) · _Every change of
  player_ (also full screen for each auction bidder) · _Never_ (a single person playing several
  seats).
- **Bots** act automatically at a readable pace (Settings → Bot speed: relaxed, normal, fast,
  instant), with their moves shown on the stage and in the log. A bot's trade offer to a human
  triggers the handover to that human.
- **Rendering:** the UI always renders `playerView(state, actor)` for the current actor. That costs
  nothing for this game and keeps future games with hidden information safe: their handover screen
  would hide the board until confirmed.

---

## 5. Animation from engine events

`applyAction` returns `{ state, events }`. The UI keeps the **committed state** (the engine's) and a
**display state** that steps through the events, so animation never waits on anything and never
contradicts the engine.

| Event                         | Animation                                                                              | Duration                  |
| ----------------------------- | -------------------------------------------------------------------------------------- | ------------------------- |
| `diceRolled`                  | dice tumble and land on the rolled faces; the speed die is shown as a third die        | 600 ms                    |
| `moved` (forward)             | token travels the route tile by tile, leaving a short trail in the player's colour     | 90 ms per tile, max 1.4 s |
| `moved` (backward / teleport) | slides back / fades out and in (jail)                                                  | 400 ms                    |
| `transfer`                    | the amount travels from payer to payee (player chip, bank, or pot); cash counters roll | 500 ms                    |
| `cardDrawn`                   | the card flips on the stage and its text is shown                                      | until tap or 2 s          |
| `propertyAcquired`            | the tile's owner marker fills in the buyer's colour                                    | 300 ms                    |
| `buildingChanged`             | houses pop in or out on the tile                                                       | 250 ms                    |
| `jailed` / `releasedFromJail` | bars close or open on the token                                                        | 300 ms                    |
| `bidPlaced` / `auctionEnded`  | the high bid updates; the sold stamp appears                                           | 300 ms                    |
| `bankrupt`                    | the player's row greys out; their tiles change owner                                   | 600 ms                    |

- Events play **in order** as one queue; input waits until the queue drains. **Tap to skip** plays
  the rest instantly.
- The mapping from events to animations is a pure function, so it can be unit-tested without a
  browser.
- **Reduced motion** (`prefers-reduced-motion` or the setting): no travel or tumbling. The final
  positions appear at once with a short highlight, and the log line is announced.
- Bot actions use the same queue, so watching bots looks like watching people.

---

## 6. Offline and install (PWA)

- **vite-plugin-pwa (Workbox):** precaches the app shell, JavaScript, CSS, fonts and the built-in
  maps. After the first visit everything works offline. There are no network requests during play.
- **Saved games** live in IndexedDB as `{ setup, log, engineVersion }`. On load the log is replayed;
  if the engine changed in a way that breaks replay, the game can't be continued (§7).
- **Compatibility is tested:** CI replays fixture logs saved by earlier engine versions
  (`packages/engine/fixtures/saved-games/`); a new fixture is added whenever the engine changes in a
  release. `engineVersion` is bumped **only deliberately**, when replay semantics change, with a note
  in that PR explaining what old saves will do.
- **Install / play offline** is **always available** in Settings and on Home when the browser
  supports installing. Only the **one-time nudge** (a dismissible note on Home) is earned: it
  appears after the first game starts or on the second visit, and never again once dismissed.
  - On Chromium/Android it uses the browser's install prompt (`beforeinstallprompt`).
  - On iOS Safari it opens a short sheet: "Tap Share, then Add to Home Screen".
- **Updates:** when a new version is downloaded, a non-blocking notice offers "Restart to update",
  but only on Home or the game-over screen, never mid-game.
- **Acceptance (from the roadmap):** install the PWA, turn on airplane mode, and play a complete
  game. This is checked manually on a phone, plus a Playwright test in CI with the browser offline.

---

## 7. Empty, loading and error states

| Situation                               | What the user sees                                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| First visit, no saved game              | Home with **New game** as the primary action; no empty "Continue" slot                                                                                       |
| App starting                            | the app shell appears at once (precached); fonts fall back until loaded                                                                                      |
| No properties yet (Manage)              | "You don't own any properties yet. Land on one to buy it."                                                                                                   |
| Nothing to build                        | Each disabled action says why ("You need all of Riverside", "No houses left in the bank")                                                                    |
| Trade dialog with nothing selected      | Send is disabled: "Choose what to give or get"                                                                                                               |
| Saved game from an incompatible version | "This saved game was made with an older version and can't be continued." **Download game file** (setup and log; the debug viewer can replay it) · **Delete** |
| Storage unavailable (private browsing)  | Banner: "This game won't be saved: your browser is blocking storage."                                                                                        |
| Engine refuses an action (a UI bug)     | The UI never shows an action the engine would refuse; if it happens, a toast explains it plainly and the game continues                                      |
| Unexpected crash                        | Error boundary: "Something went wrong. Your game was saved after the last move." **Back to home**                                                            |

---

## 8. Accessibility basics

- **Contrast:** WCAG AA for all text and controls. Group colours on tiles are bands, with the name
  in ink on white, so text never sits on a group colour.
- **Not colour alone:** owners also show the player's token initial; colour groups are named in
  the tile sheet; debt uses words and an icon, not just red.
- **Keyboard:** everything is reachable with Tab and has a visible focus ring. Shortcuts: R roll,
  B buy, A auction, E end turn, T trade, M manage, Esc closes dialogs. **Settings → Keyboard
  shortcuts** turns the single-key shortcuts off (WCAG 2.1.4); Esc and Tab always work. The board
  tiles are buttons with names like "Mill Lane, owned by Ali, 2 houses".
- **Screen readers:** a polite live region announces each step in plain words ("Bilal rolled 3 and
  4, moved to City Levy and paid $160 tax"). Dialogs trap focus and return it on close.
- **Touch:** targets at least 44 × 44 px, primary actions in the thumb zone on phones.
- **Text size:** layouts use rem and survive 200% zoom; the board zooms instead of shrinking text.
- **Motion:** reduced motion is respected (§5); nothing flashes.

---

## 9. Implementation notes (for after approval)

- React + CSS (custom properties for the tokens, one CSS file per component). No UI kit: the
  screens are few and custom, and a kit would pull the look towards a default.
- A small game store wraps the engine (`useSyncExternalStore`): it holds `{ setup, log, state }`,
  the animation queue, and bot scheduling. It's shared later by the online client.
- Bot difficulty levels:
  - **Easy:** larger reserve, no trade proposals, bids under value.
  - **Normal:** today's bot.
  - **Hard:** smaller reserve, earlier building, more aggressive trading.
  - **Condition:** head-to-head simulations must show win rates Hard > Normal > Easy. The numbers are
    reported in the PR, and the profiles are tuned until it holds.
- **Undo** (local games only): "Undo" reverts your last **management** action (build, sell,
  mortgage, unmortgage) by replaying the log without it. It's never available after a roll, a
  purchase, an auction or anything involving a trade, and never in online games.
- Tests: Vitest for the store, the event-to-animation mapping and the copy for each phase;
  Playwright (CI) for a full pass-and-play game, a bot game, and the offline acceptance test.

## 10. Decisions (user, 2026-12-15)

1. **Visual direction:** approved provisionally; judged on the milestone 1 build.
2. **Handover:** default _Turn changes only_ (§4), with an inline banner for auction bids.
3. **Bots:** Easy / Normal / Hard, provided head-to-head simulations show Hard > Normal > Easy (§9).
4. **Undo:** included, management actions only, local games only (§9).
5. **Debug viewer:** development builds only (§2).

## 11. Implementation order

1. **Milestone 1 — the game screen** (then stop for review): desktop and phone portrait layouts,
   board rendering, player panels, the stage, the log and the event animation queue, with a
   **bot-only game** running on it.
2. Afterwards, after review: game setup, the action UI for humans (buy, auction, trade, debt,
   manage), pass-and-play and handover, undo, bot difficulty levels, saved games and
   compatibility fixtures, the PWA and the offline test.
