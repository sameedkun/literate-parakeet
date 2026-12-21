# Look and feel (polish milestone, thread 2)

## 2026-12-21 — PR 1: dark mode

- **Setting:** Settings → Appearance: System (default) / Light / Dark, saved with the other
  settings (`theme` in `estates.settings`). `app/theme-mode.ts` sets `data-theme` on `<html>`
  and the browser's `theme-color`; a small inline script in `index.html` does it before the
  first paint so a dark page never flashes light. "System" follows `prefers-color-scheme`
  live.
- **Tokens:** dark values are one `:root[data-theme="dark"]` block in `styles/tokens.css`.
  New role tokens so the two modes can differ where they must:
  - `--edge` (outlines of panels, controls, tiles), `--shadow-ink` (hard shadows, sticker text
    edges) and `--board-gap` (lines between tiles). All three are the old ink in light mode;
    in dark mode edges are lavender (3:1 against surfaces) and shadows/board lines near-black.
  - `--sticker` (logo fill), `--field` (inputs), `--on-group` (text on a colour band).
  - State backgrounds that were hard-coded: `--warn-bg`, `--danger-bg`, `--ok-bg`, `--note-bg`,
    `--alert`/`--on-alert`, `--scrim`, `--page-veil`, `--soft-shadow`, `--hatch`, `--bars`,
    `--stamp`, `--stamp-bg`.
- **Maps:** each map theme has `darkVars` (night versions: lit windows, deeper accents, its
  own centre colour). `--centre` is now a map variable too.
- **Contrast:** `app/theme-mode.test.ts` reads `tokens.css` and checks every text/background
  pair at AA (4.5:1) and outlines at 3:1, in both modes, plus each map's badge and centre.
- **Light mode is unchanged**, apart from: text on dark colour bands (deed card, phone route
  card) is now white where ink was below AA (brown, purple, red, blue groups); selected
  choices use an ink ring (same colour as before in light). Checked by screenshot diff.

## 2026-12-21 — PR 2: readable board

- **Tile labels** (engine, data only): every tile may have `label`, 1–5 characters, validated
  by the map schema; two lots can't share one. Hand-picked for Classic, Pakistan and Japan in
  `scripts/gen-builtin-maps.ts` (well-known city codes where they exist: LHR, ISB, KHI, NRT).
  Maps without labels get one from the name (`apps/web/src/game/labels.ts`). Phone boards show
  the label; the tile card shows it next to the group name so players learn them.
- **Ownership:** owned tiles are tinted (`--owner-tint`, 24%) and ringed (2 px) in the owner's
  colour on every board size. Desktop keeps the owner's piece by the price; phones pin it to
  the tile's outer corner. Text on any tint stays AA (tested for all 8 colours, both modes).
- **Mortgaged:** name, icon, label and colour band fade and grey; hatch on the tile. Desktop
  keeps the "Mortgaged" stamp; phones get a stamp-coloured slash.
- **Zoom (touch only, `screen/zoom.ts`):** pinch 1–3×, double-tap 2.2× or back, drag to pan
  when zoomed, "Zoom out" button. A single tap on a tile waits 300 ms for a possible second
  tap, then opens the tile card as before; taps on other buttons are never delayed.
  Unzoomed, dragging over the board still scrolls the page.
- **Who owns what** sheet (`screen/Owners.tsx`, `game/ownership.ts`): each player's lots by
  colour set (with "Full set" / "2 of 3"), stations and utilities, houses, hotels and
  mortgages, and how many lots are still for sale. Tapping a lot opens its card. Opened from a
  button on phones, by clicking a player's card or chip, or with O.
- **Layout rule learned:** names are measured on the first render, before the board is known
  to be named, so phone-only layout changes must be in `@container board (max-width: 599px)`,
  not on `.tile.unnamed` (that broke the layout check once).

## 2026-12-21 — PR 3: board review fixes (the user's six points)

- **One label size:** every phone label is 11 px (`--label-size`), side tiles included. At that
  size a 375 px phone's edge tile fits three capitals, not four (WATR measured 33–35 px in a
  24–28 px tile), so every lot on the built-in maps now has a three-letter code (WTR, OKY, LHR…).
  Phones give the corner column and row a bit more room (1.4fr / 1.7fr), the board gap drops to
  1 px, and the board may grow to 1.2× as tall as wide when the screen has room.
- **Layout check:** `scripts/check-layout.ts` now also runs at 360×780 and fails any label below
  11 px, outside its tile, wrapping (two lines allowed on corners), or covered by an icon, the
  jail cell, a piece or a lane badge. Checked that it catches the old layout (it listed START,
  ONSEN, DAM and GO TO JAIL).
- **Side tiles:** icon beside the label; the lane underneath holds the owner's piece at one end
  and a badge at the other, so neither squeezes the label.
- **Houses:** a chip with a house icon and the count (hotel: a pink chip with the hotel icon),
  in the same place on all four sides. The old row of tiny houses in the colour band is gone on
  phones (desktop keeps it). The chip keeps the `.buildings` class for the build moment.
- **Mortgaged:** no line through anything. The icon and colour band fade; the label and name stay
  at full contrast; a small "M" badge (stamp colours, AA-tested) sits where buildings would be
  (a mortgaged lot can't have any).
- **Corners:** "START", "JAIL" (under the barred cell) and "GO TO JAIL" on two lines.
- **Phone controls:** one row of icon buttons (Pause/Resume, Skip, Owners, Trades, plus Chat
  online, and Menu). Menu opens the game menu, which now has bot speed on phones and tablets;
  when watching bots it opens a sheet with speed and a new game. Trades moved into the row from
  under the status line, so the page fits a 375×812 screen while watching. The move bar for
  human turns is unchanged.

## 2026-12-21 — PR 4: board polish (colour groups, crowded tiles, menus, player row)

- **Colour groups read first:** every lot's band uses `bandColor()` (`screen/theme.ts`): the
  map's colour, darkened (light mode) or lightened (dark mode) just enough to reach 3 : 1
  against the tile, owned or not (tested for every built-in group and all 8 player tints). So
  Harbourfront yellow shows as mustard in light mode and Skyline blue a little lighter in dark.
  Bands are bolder (phones 6 px, larger boards at least 6 px of colour, about 2% of the board),
  with no edge line on boards up to 820 px. The owner tint is halved (24% to 12%); the owner
  still shows by the outline and piece badge. Mortgaged lots keep a full-colour band.
- **Layout check:** every lot's band must be visible, at least 6 px of colour, and 3 : 1 against
  its tile; pieces, owner badges and building chips must not overlap. It now also runs a laptop
  and a phone size in dark mode, and a late game (buildings and mortgages) on every map.
- **Crowded phone tiles:** a status row between label and lane holds the owner's badge at one
  end and the buildings at the other (a green house-shaped chip with the count, a pink "H" block
  for a hotel, or the "M" badge). The lane is for pieces only; on side tiles pieces shrink to
  fit (9 px at 360 px wide). Desktop and tablet bands in the side columns keep buildings inside
  the band (pips on boards up to 820 px), so a hotel never widens the band.
- **Menus:** one layout for the game menu, the watch menu and the online menu: Resume (or Back
  to the game) on top, Settings (bot speed, sound), other buttons (Help, Save and exit), then a
  set-apart bottom section with the actions that can't be undone (Resign, End game, Leave or
  quit), styled as danger, each asking first. Watching bots, Menu opens the same menu with a
  New game section.
- **Phone player row:** the edge fades where more players are past it; with 5 or more players
  the chips are smaller and drop net worth.

## 2026-12-21 — PR 5: play-test follow-ups (I-027)

- House chips on right-column phone tiles were stretched and lost their count: a side-column
  rule for buildings in the band also matched the chip. Scoped it to `.band .buildings`; the
  layout check now fails a chip wider than 1.5× its height or one whose count doesn't show.
- Game over on phones: the stuck move bar ("See results") covered the top edge of the control
  row, which showed as an empty bar. Phones now place the move bar before the control row, so
  the controls follow it at the end of the page.

## 2026-12-21 — PR 6: house chips and phone player cards (user review 3)

- **House chips:** every phone tile with houses, on all four sides, shows the same green chip: a
  house icon and the count (the icon's view box is cropped to the house so it reads at 7 px). A
  hotel stays a pink "H" block. The chip is sized to sit beside the owner's badge on the
  narrowest 360 px tiles (it clipped on Pakistan's top row at first).
- **Layout check:** a house chip must show the house icon and a count of 1–4 (a hotel chip "H"),
  not stretch, and stay inside its tile's status row; each phone run (light and dark) fails if
  no left- or right-column house chip was checked. Verified the rule fails on the previous chip.
  Player card and chip text must not be cut off or spill out of its card.
- **Phone player cards:** the net worth line is gone from the chips (it was the one that showed
  cut off at the row's edge); net worth is on the desktop cards and in "Who owns what".

## 2026-12-21 — PR 7: final play-test leftovers (I-030)

- **Desktop and tablet side columns:** buildings were 8 px icons squeezed into the colour band.
  They now use the phone chip (house icon and count, or "H"), in the price row beside the owner
  badge. Top and bottom rows keep their band icons (the band is wide there). Boards under 900 px
  have no room for price, owner and chip, so a built side lot drops its purchase price there.
- **Phone player row:** the row clipped the top of a chip's money bubble (it scrolls sideways,
  so it clips vertically too). It now has 12 px of top padding (a negative margin keeps it in
  place) and the chip bubble rises less.
- **Layout check:** the chip rule now covers the price-row chip, every viewport must check a
  side-column chip, and a price row with a chip must stay inside its tile. Wider price rows
  without a chip already stick out a little on tablets (I-029, logged, not changed here).

## 2026-12-21 — PR 8: one building chip on every side

- The re-check after PR 42 found the top and bottom rows of larger boards still drew buildings as
  small icons in the colour band, while the side columns used chips. Every board now shows the
  same chip everywhere (house icon and count, or "H"): in the status row on phones and beside the
  owner badge on larger boards. The band only shows the group colour. Boards under 900 px hide
  the purchase price on any built lot (not just side lots) so the chip fits.
