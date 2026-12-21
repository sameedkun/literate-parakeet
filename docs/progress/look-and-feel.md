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
