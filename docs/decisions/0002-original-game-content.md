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
