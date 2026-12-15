# 0007 — Visual direction: Playful (C), toned down

**Status:** accepted (2026-12-15, chosen by the user from proposal 0003)

## Context

The milestone 1 look (wayfinding) was too plain: flat tiles, a grey background, letter tokens,
empty corners, no depth. Proposal 0003 showed three directions as mockups on the same frozen
position: A "Game night", B "Tabletop", C "Playful".

## Decision

Direction **C, Playful**, toned down. **A is rejected** (too generic). B is not used either. One
thing is taken from B: the rubber-stamp "Mortgaged" mark on mortgaged tiles.

Adjustments to C:

1. **Map theming is limited.** The page background and the board surface keep the same calm style on every map. A map brings only its **frame, centre art and accents**. Pakistan keeps the truck-art frame and rosettes, but not the orange page background, which clashed with the orange group and the deed header.
2. **Calmer:**
   - a softer sky-blue background with a thinner dot pattern;
   - no floating dots or confetti on the static board centre (confetti is only for the planned moments);
   - thinner outlines on phones.
3. **Mortgaged tiles** get B's rubber stamp.
4. **Phone:** no dead band between the tile cards and the bottom panel. The space shows the latest event line, or the layout tightens.
5. **Tile names:** map tiles may have an optional `shortName`. The board uses it when the full name doesn't fit. Names never break mid-word and never end in an ellipsis.
6. **Motion at rest:** only the current piece's hop.

Also kept from proposal 0003, whichever direction was chosen:

- the original SVG pieces;
- bundled icons;
- a token lane on each tile;
- the board centre identity (logo, map name, map art);
- the log grouped by turn;
- status labels by phase;
- the primary-action colour used only for the primary action.

## Consequences

- The theme becomes design tokens (CSS variables). A map can override only its accents, its frame and its centre art.
- The other directions' fonts and styles, and the `/design` mockup routes, are removed once C is applied to the real game screen.
- Overpass (milestone 1) is replaced by Fredoka for display and Nunito for text, both self-hosted.

## Tile names (how adjustment 5 works)

- Each tile's name has a box whose size depends only on the layout, never on the name. The board measures the name in the tile's own font and picks the largest size from 15 px down to **10.5 px** at which it fits in **two lines, breaking only between words**. If it doesn't fit, the board tries the `shortName`. If that doesn't fit either, the tile shows no name; only phone-size boards reach that point, and there the route cards show the names.
- **The board fills the space it's given, from 1:1.2 (portrait) to 1.6:1.** On short, wide screens (1366×768, 1024×768) the top and bottom rows get wider tiles, so names fit without abbreviating real place names. Corner columns are 1.1× a tile and corner rows 1.35×.
- Short names in use:
  - Classic: Obs. Hill, Conserv. Drive, Lighthouse, Fund (Community Fund).
  - Pakistan: Karachi Cantt, Pindi Station, Pindi, Iqbal Airport, Tarbela, Indus Water, D.G. Khan, Toll.
- `pnpm --filter @game/web check:layout` enforces all of this at 1920, 1366, 1024, 900, 768 and 375 px on both maps, in CI on every PR.
- The 10.5 px minimum, rather than 11, is what lets Abbottabad and Bahawalpur fit on a 768 px portrait tablet. Neither has a natural short form.
