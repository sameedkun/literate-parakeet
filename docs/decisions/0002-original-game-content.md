# 0002 — Original game content, Monopoly-style mechanics

**Status:** accepted (2026-12-14, approved by the user)

## Context

The first game is a property-trading board game in the style of Monopoly. Game mechanics are
fine to implement, but recreating the specific game (its name, exact board layout and values,
trademarked deck names, art and look) is not something we will do, even under a different name.

## Decision

- Implement the full set of Monopoly-style mechanics and rule toggles as specified.
- The game, maps and decks use **original content**:
  - The **"Classic" map** is an original 40-tile board with the familiar structure (4 corners;
    8 colour groups sized 2-3-3-3-3-3-3-2; 4 transit tiles, 2 utilities, tax and card tiles)
    and an original name set and economy (prices, rents, building costs balanced by us, not
    copied).
  - **Deck names** are original by default (e.g. "Fortune" and "Community Fund"); every map can
    name its decks and write its own card text.
  - The **"Pakistan" map** is original (real cities, our own values).
- **Product name** is a placeholder ("Board Game Platform"; the game's working name is
  "Estates"), kept in as few places as possible so it is easy to rename.

## Alternatives

- Reproducing the standard board: rejected.

## Consequences

- No gameplay is lost; the engine and map schema are unaffected.
- Users can author their own maps in JSON (see `docs/game/maps.md`).

## Revision (2026-12-14, milestone 1)

The first generated Classic board reused the standard board's price ladder from the second group
upward, and its decks mirrored the standard decks' composition and amounts. A review caught this
before merge. The economy was re-derived (`packages/engine/scripts/gen-builtin-maps.ts`):

- **Prices:** a geometric ladder by group (base ×1.31 per group, from 55) with uneven prices within
  each group.
- **Costs:** house costs are 62% of the group's base price. Taxes are 160 and 80; transit costs
  180, utilities 130.
- **Decks:** our own mix (Fortune has 16 cards, Community Fund 14), amounts, targets and text.

The Pakistan map uses the same generator.

## Revision (2026-12-15): traditional tile-type positions

The Classic board had shuffled where tile **types** sit. Positions of tile types are game mechanics
(how often each group is landed on, how far the card targets are), so both built-in maps now use
the traditional sequence of tile types. Names, prices, rents and card text stay our own:

```
 0 Start      1 g1   2 deck B  3 g1   4 tax 1  5 station  6 g2   7 deck A  8 g2   9 g2
10 Jail      11 g3  12 utility 13 g3  14 g3   15 station 16 g4  17 deck B 18 g4  19 g4
20 Parking   21 g5  22 deck A 23 g5  24 g5   25 station 26 g6  27 g6     28 utility 29 g6
30 Go To Jail 31 g7 32 g7     33 deck B 34 g7 35 station 36 deck A 37 g8 38 tax 2  39 g8
```

- **Decks:** deck A is Fortune or Qismat; deck B is Community Fund or Baitul Maal.
- **Groups** run from cheapest to most expensive and are sized 2-3-3-3-3-3-3-2.
- **Taxes:** tax 1 is the larger tax (160) and tax 2 the smaller (80).

**Pakistan:** this changes the approved grouping from 2-3-3-3-3-3-2-3 to 2-3-3-3-3-3-3-2. The top
two-tile group is now Islamabad and Karachi ("The Capitals"). Lahore joins group 7 ("Lahore & Potohar") as its most expensive lot. Approved by the user on 2026-12-15.

**Card destinations** ("Advance to …") are resolved by tile id in the generator, so they follow
the layout. The before-and-after balance is in the PR that made this change.
