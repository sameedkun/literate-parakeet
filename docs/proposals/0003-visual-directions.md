# Proposal 0003: visual directions

Status: **decided** — direction C, toned down (decision 0007). The `/design` mockup routes were removed once C was applied to the game screen.

The milestone 1 look was too plain: flat tiles, grey background, letter tokens, empty corners and
no depth. This proposal shows three clearly different directions as real mockups. All three
render the same frozen mid-game position, built from the real engine so every number is
consistent.

## How to look at them

Run `pnpm dev`. These pages exist in development builds only:

| Page                                  | What                                    |
| ------------------------------------- | --------------------------------------- |
| `/design/a`, `/design/b`, `/design/c` | Classic board, one page per direction   |
| add `?map=pakistan`                   | the same position on the Pakistan board |

Resize the window below 1000 px wide to see the phone layout. The PR has screenshots at
1920×1080 and 375×812 (2×) for each direction and map. To regenerate them, keep `pnpm dev`
running and use the headless Edge that comes with Windows:

```powershell
pnpm --filter @game/web design:shots design-shots
```

**The position:** round 14, six players.

- Sara has a set with houses, and Omar has the top set with a hotel.
- One station is mortgaged.
- Four players share a station, so it shows three pieces and "+1".
- Ali is in jail.
- Hina has just landed on an unowned lot. The stage shows the buy decision.

## Shared by all three

These are structural, so they carry over whichever direction you choose.

- **Pieces, not letters.** Eight original SVG pieces, one per seat:
  - kite
  - chai cup
  - balloon
  - paper plane
  - crown
  - anchor
  - rocket
  - star

  Each is drawn in the player's colour with an outline, so it reads on any background. Each has an accessible name, such as "Hina's paper plane". The owner of a tile is shown by their piece in a small badge next to the price, so ownership never relies on colour alone.

- **Icons** for corners, stations, airports, utilities, taxes and card tiles. They come from Lucide (ISC licence), which is bundled into the app, so they work offline and don't use a CDN. Houses and hotels are icons too.
- **Tile layout.** The colour band sits on the inner edge. Next comes the name (up to two lines, hyphenated, at least 12 px on desktop) and the price. Tokens get a **lane of their own** on the outer side, so they never cover a name or price. The stacking rule is kept: three pieces side by side, then "+N".
- **Jail** has a barred cell inside the corner for prisoners. Visitors stand in the lane.
- **The board centre has identity.** It shows the game logo, the map name and map art behind the stage. On Classic the art is an invented skyline. On Pakistan it's a domed hall with minarets and arches.
- **Map theming.** Every colour is a CSS variable. A map overrides variables under `[data-map=…]` and supplies its own centre art. Pakistan adds:
  - a **truck-art frame**: chevrons, petals and dots in hot colours, generated as SVG;
  - **rosettes** flanking the logo;
  - warmer accents.
- **Stage:** the current player's piece and name, a status pill ("Buying?"), the dice, the deed card with price and rent, and the decision.
- **The primary-action colour belongs to the one primary action only.** I adjusted player colours in each direction so no player colour is close to it.
- **Status by phase:** "In jail" and "Buying?" are shown here. The full set from your fix list comes in step 2. The status pill is neutral, with a dot in the player's colour, so it passes AA in every direction.
- **Log grouped by turn:** the newest turn comes first, with a header, and the events inside each turn are in order.
- **Phone layout:** a player strip, then the full board (bands, icons, owners and pieces), then a **route** of the current tile and the next two at full size with names, prices and owners, then the deed and decision in the thumb zone.

## The three directions

### A, "Game night"

A deep indigo room with a radial glow. Colour groups are neon tubes with a soft glow, and pieces glow in their player's colour. A gold button is the one warm, solid thing on the screen.

- **Type:** Russo One for the display (squared and sporty), Rubik for text.
- **Depth:** light instead of shadows. Glows, a lit board edge, and a pulsing current piece.
- **Pakistan:** a truck-art frame around the glowing board. The room is warmer, the windows pink, and the rosettes glow.
- **Strengths:** high energy, feels like an evening with friends, colour groups pop.
- **Risks:** dark UIs tire the eyes in long games, and glows cost GPU on cheap phones. I'd cap them under reduced-motion and low-power settings.

### B, "Tabletop"

A printed board on a wooden table. The paper has grain, the board has thickness and casts a shadow on the table, panels are paper cards, dice are chunky ivory cubes, pieces are painted with a cast shadow, houses are cream wooden blocks, and hotels are red. A mortgaged tile gets a rubber-stamp "Mortgaged".

- **Type:** Zilla Slab for the display (a printed-game feel), Source Sans 3 for text.
- **Pakistan:** a hand-painted truck-art frame on the board and warmer paper.
- **Strengths:** familiar, warm, calm, ages well, and has the most "physical game" feel.
- **Risks:** the least energetic of the three. Wood texture behind small text needs care. All text sits on paper or a solid surface, never directly on the wood, except the large headings.

### C, "Playful"

Bright, saturated and cartoon-like. A sky-blue background with dots, thick ink outlines, round tiles, hard offset shadows, a mint board centre with confetti, a chunky outlined logo, and a current piece that hops.

- **Type:** Fredoka for the display (round), Nunito for text.
- **Pakistan:** the truck art goes furthest here, with a bold border, an orange background and big rosettes.
- **Strengths:** the most "fun", stands out the most, and suits a casual friends game.
- **Risks:** it can feel childish. The thick outlines take space on phones. The bouncy motion must stop under reduced motion; it does.

## Contrast (WCAG AA needs 4.5:1 for text)

| Pair                    | A     | B     | C     |
| ----------------------- | ----- | ----- | ----- |
| Tile name on tile       | 13.94 | 12.34 | 15.99 |
| Price on tile           | 7.82  | 5.86  | 8.17  |
| Primary button text     | 11.83 | 6.12  | 11.07 |
| Secondary text on panel | 7.06  | 6.11  | 8.17  |
| Status pill             | 10.43 | 14.81 | 15.99 |

In C, headings on the sky background are ink (7.24:1); on the Pakistan orange they are 6.91:1. Pieces, owner badges and status pills always carry a shape or text as well as colour.

## Satisfying moments (planned, not built)

Each moment has a short, skippable animation and a reduced-motion version that only changes the state, with a one-line announcement to screen readers.

| Moment         | A, Game night                                                                           | B, Tabletop                                                                                  | C, Playful                                                                            |
| -------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Buying**     | The tile's neon band powers on from end to end; the owner badge lights up               | The deed card slides from the stage to the buyer's panel; a stamp thumps on the tile         | The tile pops (scale with overshoot); the owner badge bounces in; a few confetti bits |
| **Rent**       | A glowing coin trail runs from payer to owner along the board edge                      | Paper notes slide from one panel to the other with a soft shuffle                            | Coins arc from payer to owner with a "boing" at the end; the amount bubbles up        |
| **Bankruptcy** | The player's lights dim tile by tile as their properties go dark and return to the bank | Their pieces are laid down; deeds fan back into the bank; their panel turns over like a card | Their piece spins and pops; a sad wobble; tiles flip back to unowned                  |
| **Winning**    | The board pulses in the winner's colour; the logo flares; spotlight on the piece        | Confetti made of paper; a printed certificate card with the final standings                  | A big bouncing trophy, a confetti storm, and the winner's piece dancing on the logo   |

Sound is out of scope until a later milestone, and would have its own setting.

## Mixing

The structure is shared, so elements combine cleanly. For example:

- A's glowing colour bands on B's board;
- C's pieces in A's room;
- B's dice in any direction.

Tell me which parts you want from each.

## Step 2, after you choose

1. Rebuild the theme as design tokens (CSS variables), with map overrides for accents, frame and centre art.
2. Apply the six fixes:
   - the stage resets on a new turn, with a test;
   - the log is grouped by turn;
   - tokens have their own lane;
   - the primary colour is used for the primary action only;
   - tile text is readable and fills the space;
   - status labels by phase: To roll, Buying?, Bidding, Paying debt, In jail, Bankrupt.

## New dependencies

| Package                                                                              | Why                                                      | Licence    |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------- |
| `lucide-react`                                                                       | Tile, house and hotel icons, bundled                     | ISC        |
| `@fontsource/russo-one`, `rubik`, `zilla-slab`, `source-sans-3`, `fredoka`, `nunito` | The directions' typefaces (self-hosted, Latin only)      | OFL-1.1    |
| `playwright-core` (dev)                                                              | Screenshots with the installed Edge; no browser download | Apache-2.0 |

Once a direction is chosen, the fonts of the other directions will be removed.
