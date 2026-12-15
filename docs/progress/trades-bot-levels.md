# Trades UI, bot levels and Settings (Phase 2 M4, M5 and the rest of M6)

## 2026-12-15

**Done**

- **Bot levels (M5).** `BotLevel = "easy" | "normal" | "hard"` on `Seat` (`botLevel?`, optional:
  older saves and online seats play Normal). `BOT_PROFILES` / `profileFor(level)` in
  `bot/heuristic.ts`. New profile knobs: `strategicBidFactor`, `buildReserveFactor`,
  `acceptMargin` and `mortgageBeforeSelling`. Normal is exactly the old bot (`DEFAULT_PROFILE`), so
  the CI simulation seeds, the saved-game fixtures and the e2e seeds are unchanged.
  - Easy: reserve 300, builds late (3× reserve), bids under value (0.6, strategic 0.7), never
    proposes trades, accepts any offer that isn't worse than even.
  - Hard: reserve 120, builds a bit earlier (0.75× reserve), bids 0.8 on lots it doesn't need, and
    in debt mortgages lots outside complete sets before selling buildings. That last one is the
    real edge (+5.6 points of win share against Normal on its own); "more aggressive trading" from
    proposal 0002 §9 didn't measurably help, so Hard trades like Normal.
  - `runBotGame` plays each seat at its own level unless `opts.profile` overrides every seat.
  - The web store and Setup use the level (a segmented Easy / Normal / Hard per bot row).
- **Head-to-head report:** `pnpm --filter @game/engine sim:levels --games 400` (exits 1 if the
  order doesn't hold). 400 games per pairing, Classic + Quick × both maps, seats rotated, round cap
  300 (no game reached it):

  | Pairing                | Win rates (95% interval)                                                   |
  | ---------------------- | -------------------------------------------------------------------------- |
  | Easy vs Normal         | Easy 41.3% (36.5–46.1) · Normal 58.8% (53.9–63.5)                          |
  | Normal vs Hard         | Normal 46.3% (41.4–51.1) · Hard 53.8% (48.9–58.6)                          |
  | Easy vs Hard           | Easy 38.0% (33.4–42.8) · Hard 62.0% (57.2–66.6)                            |
  | Easy vs Normal vs Hard | Easy 18.5% (15.0–22.6) · Normal 33.0% (28.6–37.8) · Hard 48.5% (43.6–53.4) |

  Hard > Normal > Easy holds. Two-player games are dice-heavy, so Normal vs Hard heads-up is the
  narrowest gap; the three-way games separate the levels clearly.

- **Trades (M4).** `apps/web/src/screen/TradeSheet.tsx`: partner chips (with cash), "You give" /
  "You get" columns with each lot's colour band, jail cards and a cash stepper. Lots in a built set
  are listed but disabled with the reason. Notes say what the trade does ("Completes your
  Riverside set", "Completes Bilal's … set", mortgage interest). Send stays disabled until the
  engine would accept the offer (checked with `store.check`), with the reason in plain words.
  Offers left this turn are shown. A received offer shows the same notes with Accept · Counter ·
  Turn it down; Counter opens the dialog with the offer's terms. Centred dialog from 600 px up,
  bottom sheet on phones. Pure helpers in `apps/web/src/game/trade.ts`.
- **Settings (M6, I-018).** `/settings`: handover screen, bot speed (also remembered when changed
  in a game), single-key shortcuts on/off, animations (follow the device / reduced), install.
  Stored in localStorage (`apps/web/src/app/settings.ts`, validated on read).
- **Keyboard shortcuts:** R roll, B buy, A auction, E end turn, T trade, M manage; Esc closes the
  log/tile sheet, Manage, the menu and the trade dialog.
- **Install note on Home:** shown once it's earned (a game started on this device, or the second
  visit), until dismissed with "Not now". Home also has a Settings button.
- Engine exports for the UI: `transferInterest`, `MAX_OFFERS_PER_TURN`.
- Tests: engine bot-level unit tests (Normal default, Easy never proposes, Hard mortgages before
  selling, per-seat levels in the simulator); web unit tests for the trade helpers, a store-level
  propose/answer flow and settings validation; e2e `trades.e2e.ts` (propose to a bot; counter a
  bot's offer). The e2e `playUntil` policy never presses Trade.

**Not done / follow-ups**

- How to play (M6) is still missing.
- Bots never counter-offer; they accept or reject.
- The server doesn't take a bot level yet (online bot seats play Normal); the room's seat settings
  could carry `botLevel` later.
- I-018's manual airplane-mode check on a real phone is still open.
