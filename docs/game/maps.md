# Maps and card decks

A map is one JSON file in `packages/engine/src/games/estates/maps/`. It holds the board, colour
groups, prices, rent tables, building costs and card decks. The types and validator live in
`maps/schema.ts`. `map.schema.json` (generated) gives editors autocompletion: each map file starts
with `"$schema": "./map.schema.json"`.

Built-in maps: `classic` (original 40-tile board), `pakistan` and `japan` (40 tiles each, cities by
region). All are **generated** by `packages/engine/scripts/gen-builtin-maps.ts` (price ladder, rent
curve, decks): edit the script and run `pnpm --filter @game/engine gen:maps`, not the JSON. CI
fails if the committed JSON is out of date. New community maps can be hand-written JSON.

## File format

```jsonc
{
  "$schema": "./map.schema.json",
  "schemaVersion": 1,
  "id": "classic", // lowercase letters, digits, dashes
  "name": "Classic",
  "currency": { "symbol": "$", "position": "prefix" },
  "groups": [
    { "id": "old-town", "name": "Old Town", "color": "#7a4b2a", "houseCost": 40 },
    // "hotelCost" is optional (defaults to houseCost)
  ],
  "tiles": [/* 32, 40 or 48 tiles; index 0 is GO */],
  "decks": [/* card decks referenced by card tiles */],
}
```

### Tiles

| `kind`        | Fields                                                  | Notes                                                                    |
| ------------- | ------------------------------------------------------- | ------------------------------------------------------------------------ |
| `go`          | `name`                                                  | Exactly one, at index 0.                                                 |
| `property`    | `id`, `name`, `group`, `price`, `rent[6]`, `mortgage?`  | `rent` = base, 1–4 houses, hotel. Mortgage defaults to `floor(price/2)`. |
| `transit`     | `id`, `name`, `price`, `rent[n]`, `mortgage?`           | One rent per transit tile on the board (rent by how many are owned).     |
| `utility`     | `id`, `name`, `price`, `diceMultiplier[n]`, `mortgage?` | One multiplier per utility on the board.                                 |
| `tax`         | `name`, `amount`                                        |                                                                          |
| `card`        | `name`, `deck`                                          | `deck` = a deck id.                                                      |
| `jail`        | `name`                                                  | Exactly one. Also "just visiting".                                       |
| `goToJail`    | `name`                                                  | Exactly one.                                                             |
| `freeParking` | `name`                                                  | Pays the pot when the jackpot rule is on.                                |

All money values are whole numbers ≥ 0.

Every tile may also have `shortName` (shown when the full name doesn't fit on a tile) and
`label`: 1–5 characters, such as `LHR`, that phone-sized boards show instead of names. Two lots
(properties, transit, utilities) can't share a label; card and tax tiles may repeat theirs.
Without a label the app makes one from the name (its first word's first three letters).
Phone boards show labels at 11 px, where a side or edge tile fits three capital letters, so the
built-in maps give every lot a three-letter label (a maps test holds them to it); only corners
are longer (`START`, `JAIL`, `ONSEN`), and Go To Jail has none: the app writes "GO TO JAIL".
The layout check fails any label that is smaller than 11 px, clipped, wrapped or covered.

### Decks and card effects

```jsonc
{
  "id": "fortune",
  "name": "Fortune",
  "cards": [
    {
      "id": "nearest-transit",
      "text": "…",
      "effect": { "kind": "moveToNearest", "tileKind": "transit", "rentMultiplier": 2 },
      "copies": 2,
    },
  ],
}
```

| `effect.kind`   | Fields                                                                      | Meaning                                                         |
| --------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `moveTo`        | `tile`, `collectGo`                                                         | Advance to a tile index (salary if passing GO and `collectGo`). |
| `moveBy`        | `steps`                                                                     | Move by N (negative = backwards, no salary).                    |
| `moveToNearest` | `tileKind` (`transit`/`utility`), `rentMultiplier?`, `fixedDiceMultiplier?` | Advance to the nearest one; modified rent if owned.             |
| `bank`          | `amount`                                                                    | + collect from the bank, − pay the bank (or pot).               |
| `eachPlayer`    | `amount`                                                                    | + collect from each player, − pay each player.                  |
| `repairs`       | `perHouse`, `perHotel`                                                      | Pay per building you own.                                       |
| `goToJail`      | —                                                                           | Go directly to jail.                                            |
| `getOutOfJail`  | —                                                                           | Kept until used or traded; returns under the deck when used.    |

`copies` (default 1) creates several instances of the same card (ids `id#1`, `id#2`, …).
Card behaviour is specified in `rules.md` §5.

## Validation

`parseMap(json)` checks the shape (unknown fields are rejected) and then the semantics:

- 32, 40 or 48 tiles; exactly one `go` (index 0), `jail` and `goToJail`.
- Unique group, tile, deck and card ids; every property's group exists.
- Every group has 2–4 properties.
- Transit rent and utility multipliers have one entry per tile of that kind.
- Card tiles reference existing decks; `moveTo` targets are on the board; `moveToNearest` needs at
  least one tile of that kind.

Built-in maps are validated when the engine loads; a broken map fails every test.

## Adding a country map

1. Copy `pakistan.json` to `<country>.json` and change `id`, `name` and `currency`.
2. Define 8 groups from cheapest to most expensive (regions or provinces), with colours and house
   costs. Keep prices on the same scale as Classic (55–420) so the default rules (salary, fines,
   taxes) stay balanced.
3. Fill the tiles: cities as properties, major stations or airports as transit, themed utilities.
   Keep the corners at 0, 10, 20 and 30 on a 40-tile board.
4. Write the deck text in the country's flavour, keeping the same effects and fixing the `moveTo`
   tile indices.
5. Register the map in `maps/index.ts` (`BUILT_IN_MAPS`).
   Add it to `.prettierignore` (generated JSON), to the map list in `apps/web/scripts/check-layout.ts`
   (and its currency symbol to the price pattern there), and give it a theme in
   `apps/web/src/screen/theme.ts` (centre art, optional frame, accents).
6. Run `pnpm vitest run packages/engine` locally. Every built-in map is validated, and the
   built-in map tests run against it. Then run the simulation (`pnpm sim --maps <id>`) and compare its
   balance report (win rate by seat, game length, money distribution) with Classic's.

If you change `schema.ts`, regenerate the JSON Schema: `pnpm --filter @game/engine gen:map-schema`.
A test fails if it's out of date.
