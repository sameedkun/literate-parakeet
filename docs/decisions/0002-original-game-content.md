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
