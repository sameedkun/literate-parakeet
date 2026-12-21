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
