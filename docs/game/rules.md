# Game rules — "Estates" (working name)

Every rule, its config key (`RuleConfig`, `packages/engine/src/games/estates/config/rules.ts`),
its default, and the exact behaviour. Sections marked _(milestone N)_ aren't implemented yet; until
then the proposal (`docs/proposals/0001-phase-1-engine-types.md`) is the spec for them.

Money is always a whole number. Derived amounts are rounded against the player: mortgage value =
`floor(price / 2)` unless the map sets it; interest = `ceil(mortgage × pct / 100)`; sell-back =
`floor(cost × rate)`.

## Rule toggles

| Key                          | Default       | Behaviour                                                                                                                                                                                                                               |
| ---------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `startingCash`               | 1500          | Cash each player starts with.                                                                                                                                                                                                           |
| `randomizeTurnOrder`         | true          | Shuffle seat order with the seeded RNG at setup.                                                                                                                                                                                        |
| `dealStartingProperties`     | 0             | Deal N random buyable tiles to each player for free at setup (round-robin, as supply allows).                                                                                                                                           |
| `goSalary`                   | 200           | Paid by the bank whenever you pass or land on GO moving forward.                                                                                                                                                                        |
| `goExactLandingBonus`        | false         | Landing exactly on GO pays the salary twice.                                                                                                                                                                                            |
| `speedDie`                   | false         | Speed die (§11). _(milestone 2; ignored until then)_                                                                                                                                                                                    |
| `maxConsecutiveDoubles`      | 3             | Rolling this many doubles in one turn sends you to jail instead of moving.                                                                                                                                                              |
| `auctionOnDecline`           | true          | Declining a purchase starts an auction; when false the tile stays with the bank.                                                                                                                                                        |
| `auctionMode`                | `"turnOrder"` | Only mode implemented (§3).                                                                                                                                                                                                             |
| `auctionMinIncrement`        | 10            | Each bid after the first must beat the high bid by at least this. The first bid can be any amount ≥ 1.                                                                                                                                  |
| `doubleRentOnFullUnbuiltSet` | true          | Base rent doubles when the owner has the whole group and the landed tile has no buildings.                                                                                                                                              |
| `rentWhileInJail`            | true          | When false, owners in jail collect no rent.                                                                                                                                                                                             |
| `mortgagedBreaksSetBonus`    | false         | When true, any mortgaged lot in a group cancels the full-set doubling.                                                                                                                                                                  |
| `freeParkingJackpot`         | false         | Taxes, jail fines and (from M2) card fees go to the pot instead of the bank; Free Parking pays out the pot.                                                                                                                             |
| `freeParkingJackpotSeed`     | 0             | The bank puts this in the pot at setup and after every payout.                                                                                                                                                                          |
| `jailFine`                   | 50            | Fine to leave jail.                                                                                                                                                                                                                     |
| `maxJailTurns`               | 3             | Failed doubles attempts allowed; on the last one the fine is forced and you move.                                                                                                                                                       |
| `evenBuild`                  | true          | _(milestone 3)_ Build and sell evenly within a group.                                                                                                                                                                                   |
| `limitedBuildings`           | true          | Finite building supply; when false, supply is unlimited (`bank.houses/hotels = null`).                                                                                                                                                  |
| `houseSupply`                | 32            | Houses in the bank at setup.                                                                                                                                                                                                            |
| `hotelSupply`                | 12            | Hotels in the bank at setup.                                                                                                                                                                                                            |
| `buildingSellbackRate`       | 0.5           | Fraction of the building cost refunded when selling (floored).                                                                                                                                                                          |
| `mortgageInterestPct`        | 10            | _(milestone 3)_ Interest on unmortgaging and on receiving a mortgaged tile in a trade.                                                                                                                                                  |
| `turnLimit`                  | null          | Rounds. When the round counter would exceed it, the game ends and net worth decides (§12).                                                                                                                                              |
| `timeLimitMinutes`           | null          | Enforced by the host, which sends `endByTimeLimit`; net worth decides (§12).                                                                                                                                                            |
| `timers.*`                   | null          | `turnSeconds`, `bidSeconds`, `tradeResponseSeconds`, `debtSeconds`, `choiceSeconds`. Data only: `pending()` reports them; the host runs the clock and sends `timeout`. `ONLINE_TIMERS` holds suggested online values (90/15/30/120/20). |

Presets: **Classic** (no overrides) and **Quick** (`startingCash 2500`, `dealStartingProperties 2`,
`turnLimit 30`, `speedDie true`). A room's config = defaults ← preset ← room tweaks.

## 1. Setup

2–8 players (tests and simulations cover every count from 2 to 8). Seat ids must be unique and may not be `"system"`. The RNG
is seeded from the seed string; turn order (if randomized), each deck's order and dealt properties
all come from it, in that order. Everyone starts on GO with `startingCash`.

## 2. Turn flow

1. **preRoll:** roll (or, in jail, pay the fine first; §6).
2. Two dice. **Doubles** let you roll again after resolving the tile. Rolling
   `maxConsecutiveDoubles` doubles in one turn sends you straight to jail; you don't move by that
   roll and the turn ends.
3. Move forward. Passing or landing on GO pays `goSalary` (twice with `goExactLandingBonus` on an
   exact landing).
4. Resolve the tile (§3–§5). This may interrupt the turn with a buy decision, auction or debt.
5. **postRoll:** roll again if you rolled doubles, otherwise end the turn. Building, mortgaging
   and trading also happen here and in preRoll _(milestones 3–4)_.

A **round** ends when turn order wraps around past the last seat. All open trade offers are
cancelled when a turn ends.

## 3. Buying and auctions

Landing on an unowned buyable tile opens a **buy decision**: buy at the printed price (you need the
cash) or decline. On decline, with `auctionOnDecline`, a **turn-order auction** starts:

- Bidders are all active players in seat order, starting with the player after the one who
  declined; the decliner bids last.
- On your turn you raise (first bid ≥ 1; later bids ≥ high bid + `auctionMinIncrement`; never more
  than your cash) or pass. **Passing removes you from that auction for good.**
- The last bidder left wins and pays the bank. If everyone passes without a bid, the tile stays with
  the bank.

## 4. Rent, taxes and special tiles

- **Property:** with buildings, the rent for that level; otherwise base rent, doubled when the owner
  has the whole group (see `doubleRentOnFullUnbuiltSet`, `mortgagedBreaksSetBonus`).
- **Transit:** `rent[n − 1]`, where n is how many transit tiles the owner has.
- **Utility:** dice total × `diceMultiplier[n − 1]`.
- No rent on mortgaged tiles or your own tiles, nor while the owner is in jail if
  `rentWhileInJail` is false.
- **Tax:** pay the amount to the bank (or the pot with the jackpot).
- **Free Parking:** nothing, or with the jackpot, collect the pot (then the bank reseeds it).
- **Go To Jail:** go straight to jail without passing GO; any extra roll from doubles is lost.
- **Card tiles:** draw a card _(milestone 2; no effect until then)_.

## 5. Cards _(milestone 2)_

## 6. Jail

You're in jail after a Go To Jail tile, a card _(M2)_ or too many doubles. Landing on the jail tile
normally is just visiting. In jail, at the start of your turn you can:

- **Pay the fine** (`jailFine`), then roll and move normally.
- **Use a jail card** _(milestone 2)_.
- **Roll for doubles:** doubles release you and you move by that roll, with no extra roll.
  Otherwise you stay and `turnsServed` goes up. On the `maxJailTurns`-th failed attempt the fine is
  forced; if you can't pay, a debt opens, and once it's paid you're released and move by that roll.

## 7. Building _(milestone 3)_

## 8. Mortgages _(milestone 3)_

## 9. Trades _(milestone 4)_

## 10. Debt and bankruptcy

A payment you can't afford **does not take your cash below zero.** It opens a **debt phase** for
you, and the game waits on you. You can `payDebt` once you have the cash. Raising cash by selling,
mortgaging and trading arrives in milestones 3–4. Or you can `declareBankruptcy`:

- **To one player:** your buildings are sold back to the bank at the sell-back rate. Then your
  cash, properties (mortgaged ones stay mortgaged) and jail cards go to that player.
- **To the bank (or the pot):** buildings return to supply, properties return to the bank unowned
  and unmortgaged, cash goes to the bank, and jail cards go under their decks. _(Milestone 4: the
  bank auctions the properties instead.)_
- **Several creditors** _(milestone 4)_: cash and the bank's auction proceeds are split in
  proportion to the amounts owed, up to each claim; the rest goes to the bank.

Bankrupt players are out: they can't act, and open trades involving them are cancelled. If the
bankrupt player had the turn, the turn passes on.

## 11. Speed die _(milestone 2)_

## 12. Ending the game

- **Last player standing:** the game ends as soon as only one player is left.
- **Turn limit / time limit:** survivors are ranked by **net worth**, then cash, then seat.
  Net worth = cash + each property's price (minus its mortgage value if mortgaged) + the full
  cost of its buildings. Everyone tied for the top net worth wins.
- Eliminated players are ranked after survivors; whoever lasted longer ranks higher.

## Host (system) actions

Only the host may send these (`actor: "system"`); players can't, and the host can't act as a
player. On the server, `actor` always comes from the authenticated session.

- `endByTimeLimit`: ends the game (§12).
- `timeout`: makes the default move for whoever the game is waiting on:

| Phase                   | Default move                                                     |
| ----------------------- | ---------------------------------------------------------------- |
| preRoll (incl. jail)    | roll                                                             |
| buyDecision             | decline (→ auction if enabled)                                   |
| auction                 | the pending bidder passes                                        |
| postRoll                | roll again if doubles allow it, otherwise end the turn           |
| debt                    | pay if cash covers it, otherwise declare bankruptcy              |
| speedChoice _(M2)_      | shortcut: the sum of both dice; triple: stay on the current tile |
| open trade offer _(M4)_ | rejected                                                         |
