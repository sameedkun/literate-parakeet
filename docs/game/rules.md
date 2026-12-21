# Game rules — WayPlay's property-trading game (code name `estates`)

Every rule, its config key (`RuleConfig`, `packages/engine/src/games/estates/config/rules.ts`),
its default, and the exact behaviour. Everything here is implemented and tested in
`packages/engine`.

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
| `speedDie`                   | false         | Speed die (§11).                                                                                                                                                                                                                        |
| `maxConsecutiveDoubles`      | 3             | Rolling this many doubles in one turn sends you to jail instead of moving.                                                                                                                                                              |
| `auctionOnDecline`           | true          | Declining a purchase starts an auction; when false the tile stays with the bank.                                                                                                                                                        |
| `auctionMode`                | `"turnOrder"` | Only mode implemented (§3).                                                                                                                                                                                                             |
| `auctionMinIncrement`        | 10            | Each bid after the first must beat the high bid by at least this. The first bid can be any amount ≥ 1.                                                                                                                                  |
| `doubleRentOnFullUnbuiltSet` | true          | Base rent doubles when the owner has the whole group and the landed tile has no buildings.                                                                                                                                              |
| `rentWhileInJail`            | true          | When false, owners in jail collect no rent.                                                                                                                                                                                             |
| `mortgagedBreaksSetBonus`    | false         | When true, any mortgaged lot in a group cancels the full-set doubling.                                                                                                                                                                  |
| `freeParkingJackpot`         | false         | Taxes, jail fines, card fees and repairs go to the pot instead of the bank; Free Parking pays out the pot.                                                                                                                              |
| `freeParkingJackpotSeed`     | 0             | The bank puts this in the pot at setup and after every payout.                                                                                                                                                                          |
| `jailFine`                   | 50            | Fine to leave jail.                                                                                                                                                                                                                     |
| `maxJailTurns`               | 3             | Failed doubles attempts allowed; on the last one the fine is forced and you move.                                                                                                                                                       |
| `evenBuild`                  | true          | Build and sell evenly within a group (§7).                                                                                                                                                                                              |
| `limitedBuildings`           | true          | Finite building supply; when false, supply is unlimited (`bank.houses/hotels = null`).                                                                                                                                                  |
| `houseSupply`                | 32            | Houses in the bank at setup.                                                                                                                                                                                                            |
| `hotelSupply`                | 12            | Hotels in the bank at setup.                                                                                                                                                                                                            |
| `buildingSellbackRate`       | 0.5           | Fraction of the building cost refunded when selling (floored).                                                                                                                                                                          |
| `mortgageInterestPct`        | 10            | Interest on unmortgaging (§8) and on receiving a mortgaged tile (see below).                                                                                                                                                            |
| `mortgageTransferInterest`   | true          | Receiving a mortgaged tile from another player (trade **or** bankruptcy) costs its interest immediately (§8). Off: no interest on transfers.                                                                                            |
| `turnLimit`                  | null          | Rounds. When the round counter would exceed it, the game ends and net worth decides (§12).                                                                                                                                              |
| `timeLimitMinutes`           | null          | Enforced by the host, which sends `endByTimeLimit`; net worth decides (§12).                                                                                                                                                            |
| `timers.*`                   | null          | `turnSeconds`, `bidSeconds`, `tradeResponseSeconds`, `debtSeconds`, `choiceSeconds`. Data only: `pending()` reports them; the host runs the clock and sends `timeout`. `ONLINE_TIMERS` holds suggested online values (90/15/30/120/20). |

Presets: **Classic** (`randomizeTurnOrder true`) and **Quick** (`randomizeTurnOrder true`,
`startingCash 2500`, `dealStartingProperties 2`, `turnLimit 30`, `speedDie true`). Both state the
random turn order explicitly, so it stays on even if the default changes. A room's config = defaults ← preset ← room tweaks.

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
   (§7–8) and proposing trades (§9) also happen here and in preRoll.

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
- **Card tiles:** draw the top card of that deck (§5).

## 5. Cards

Each map defines its decks, card text and typed effects (see `maps.md`). Decks are shuffled
with the seeded RNG at setup. A drawn card goes straight to the **bottom** of its deck; a
get-out-of-jail card is instead **kept** by the player until it is used or traded (or returned
under its deck if the holder goes bankrupt to the bank). Decks never reshuffle.

| Effect          | Behaviour                                                                                                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `moveTo`        | Advance forward to the tile; salary if you pass Start and `collectGo` is true. Then resolve the tile.                                                                                                                         |
| `moveBy`        | Forward: like a normal move (salary when passing Start). Backward: no salary. Then resolve the tile.                                                                                                                          |
| `moveToNearest` | Advance to the next tile of that kind (salary when passing Start). If someone else owns it: transit rent × `rentMultiplier`; utility rent = `fixedDiceMultiplier` × a **fresh** roll of two dice. If unowned, you may buy it. |
| `bank`          | Collect from the bank, or pay the bank (the pot with the jackpot).                                                                                                                                                            |
| `eachPlayer`    | Collect from every other active player (each one who can't pay gets their own debt; the turn resumes when all are settled), or pay every other active player (one debt with several creditors if you can't).                  |
| `repairs`       | Pay `perHouse` for each house and `perHotel` for each hotel you own.                                                                                                                                                          |
| `goToJail`      | Go directly to jail; any extra roll from doubles is lost.                                                                                                                                                                     |
| `getOutOfJail`  | Keep the card (§6).                                                                                                                                                                                                           |

Effects chain: a card that moves you onto Go To Jail jails you; onto another card tile draws again;
onto a property resolves rent or a purchase as usual.

## 6. Jail

You're in jail after a Go To Jail tile, a card or too many doubles. Landing on the jail tile
normally is just visiting. In jail, at the start of your turn you can:

- **Pay the fine** (`jailFine`), then roll and move normally.
- **Use a jail card** you hold (§5); it goes back under its deck.
- **Roll for doubles:** doubles release you and you move by that roll, with no extra roll.
  Otherwise you stay and `turnsServed` goes up. On the `maxJailTurns`-th failed attempt the fine is
  forced; if you can't pay, a debt opens, and once it's paid you're released and move by that roll.

## 7. Building

Who and when: the turn player in preRoll or postRoll. During a buy decision, or as the debtor in a
debt phase, you may only **sell and mortgage** (to raise cash), not build or unmortgage.

**Building** one level on a property (levels 1–4 are houses, 5 is a hotel) requires:

- you own the whole colour group and no lot in it is mortgaged;
- with `evenBuild`, the tile is at the group's lowest level (no lot may get two levels ahead);
- supply (with `limitedBuildings`): a house needs one house in the bank; a hotel needs one hotel
  in the bank and **returns four houses** to it;
- the cash: the group's `houseCost` (or `hotelCost` for the hotel).

**Selling** one level refunds `floor(cost × buildingSellbackRate)` (half by default). With
`evenBuild`, you sell from the group's highest level first. A hotel turns back into four houses,
which must come from the bank. **Hotel break-down:** if the bank has fewer than four houses, the
hotel drops to as many houses as the bank has (possibly none), and you're refunded for everything
removed. The even-build rule is relaxed for this forced sale.

**Building shortage:** with `limitedBuildings` (32 houses, 12 hotels by default), when the bank is
out of houses or hotels, nobody can build that level until some are sold back. Bankruptcy returns
buildings to the bank too.

## 8. Mortgages

- **Mortgage** an unmortgaged tile you own to receive its mortgage value (`floor(price / 2)` unless
  the map sets it). A property can only be mortgaged when its whole group has no buildings.
  Transit and utilities can always be mortgaged.
- A mortgaged tile collects **no rent**. With `mortgagedBreaksSetBonus` off (default), it still
  counts towards a full set's doubled rent on the other lots; buildings can't be added to a group
  with any mortgaged lot.
- **Unmortgage** for the mortgage value plus `mortgageInterestPct` interest, rounded up
  (10% by default).
- **Receiving a mortgaged tile** from another player, through a trade or a bankruptcy, follows one
  rule, `mortgageTransferInterest` (default **on**): the receiver pays its mortgage interest
  (`mortgageInterestPct`, rounded up) to the bank immediately, and unmortgaging later costs the
  full value plus interest again. When off, mortgaged tiles change hands free of interest.

## 9. Trades

A trade swaps any mix of **properties, cash and get-out-of-jail cards** between two players.

- **Proposing:** only the turn player (in preRoll or postRoll), or the current debtor during a
  debt phase. Each player may have **one open outgoing offer** at a time.
- **Answering:** the addressed player may **accept, reject or counter**, even when it isn't their
  turn, but only while the game is in preRoll, postRoll or debt (never mid-auction, mid-purchase or
  mid-choice). A **counter** replaces the offer with a new one in the other direction (it counts as
  the responder's outgoing offer). The proposer may **cancel** their own offer.
- **What can be traded:** tiles you own (mortgaged ones included) whose colour group has **no
  buildings**, cash up to what you have, and jail cards you hold. An offer can't be empty.
- **Mortgaged tiles** change hands still mortgaged; with `mortgageTransferInterest` (default on)
  the receiver pays the interest to the bank immediately (§8).
- **Never a debt:** a trade is refused (`INSUFFICIENT_FUNDS`) if either side couldn't cover its cash
  and any mortgage interest from cash.
- **Re-validated at acceptance:** an offer records the state of every asset in it. If anything
  changed since (owner, mortgage, buildings, card holder), acceptance fails as stale
  (`TRADE_STALE`).
- **Auto-cancel:** all open offers are cancelled when the turn ends, when a party goes bankrupt
  or resigns, and as soon as an asset in an offer changes hands.
- **At most 3 offers per player per turn** (proposals and counters both count; the count resets
  when the next turn starts). Further offers are refused (`TRADE_LIMIT`) and aren't listed as
  legal.
- **Timers:** trades never pause, extend or reset the turn clock: the turn has one clock (key
  `turn:<round>:<player>`) however much trading happens. Each open, answerable offer is listed in
  `pending().replies` with its own `tradeResponseSeconds` timer (key `trade:<id>`). When it runs
  out, the host sends `{ type: "timeout", reply: "trade:<id>" }` and that offer is rejected.

## 10. Debt and bankruptcy

A payment you can't afford **does not take your cash below zero.** It opens a **debt phase** for
you, and the game waits on you. Several debts can queue up (e.g. "collect from every player"):
debtors settle one at a time, then the turn resumes where it was. You raise cash by selling
buildings, mortgaging (§7–8) and proposing trades (§9), then `payDebt`. Or you can
`declareBankruptcy`:

- **To one player** (e.g. rent): your buildings are sold back to the bank at the sell-back rate,
  then your cash, properties (mortgaged ones stay mortgaged) and jail cards go to that player.
  Mortgaged tiles cost the receiver their interest, as in a trade (`mortgageTransferInterest`, §8);
  if they can't pay it, it becomes their debt, settled before the turn passes on.
- **To the bank or the pot** (tax, fees, fines): buildings are sold back to the bank, and your cash
  pays what you owe (to the pot if that's the creditor), with the rest going to the bank. Jail cards
  go under their decks. Your properties return to the bank unmortgaged and are **auctioned one by
  one** (turn-order auctions, bidders starting after you).
- **Several creditors** (e.g. "pay every player"): as for the bank, but your cash is split **in
  proportion to the amount owed** to each creditor. Each auction's proceeds then go to the
  creditors in proportion, until each has been paid what it's owed; anything beyond that goes to
  the bank. Splits are whole numbers: everyone gets the floor of their share, and leftover units
  go one at a time in seat order, starting after you.

Bankrupt players are out: they can't act, any auction they were in carries on without them, and
open trades involving them are cancelled. If the bankrupt player had the turn, the turn passes on
once any auctions are done.

### Resigning

A player may `resign` at any time. It is always allowed, so it isn't listed by `getLegalActions`.
It counts as bankruptcy to the bank: on your own turn your properties are auctioned straight away;
otherwise they're auctioned when the current turn ends, so nobody else's turn is interrupted. You
leave any running auction, your debts are dropped, and payments owed to you are cancelled.

## 11. Speed die

With `speedDie`, after a player's first pass of Start, every normal roll adds a third die with
faces `1, 2, 3, express, express, shortcut`. It isn't used for jail rolls. Doubles (and the
three-doubles rule) look at the two white dice only.

- **1, 2, 3:** move by the sum of all three dice.
- **Triples** (the speed die shows the same number as both white dice): move to **any tile** you
  choose. No extra roll.
- **Express:** move by the white dice and resolve the tile. Then advance to the next unowned
  buyable tile, or if everything is owned, to the next tile where you owe rent, and resolve that.
  If the first tile interrupts (a purchase, auction or debt), the express move happens once it's
  settled. Being sent to jail cancels it.
- **Shortcut:** choose to move by either white die or their sum.

Salary is paid as usual when a speed-die move passes Start.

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
- `timeout` (no `reply`): the main actor's clock ran out; makes the default move for whoever the
  game is waiting on. It never touches trade offers.
- `timeout` with `reply: "trade:<id>"`: that offer's reply timer ran out; the offer is rejected.

Hosts keep **one deadline per clock key** (`pending().timeout.clock`, `replies[].timeout.clock`):
start it the first time the key appears and never extend or reset it while the key is unchanged.

Default moves for a plain `timeout`:

| Phase                | Default move                                                     |
| -------------------- | ---------------------------------------------------------------- |
| preRoll (incl. jail) | roll                                                             |
| buyDecision          | decline (→ auction if enabled)                                   |
| auction              | the pending bidder passes                                        |
| postRoll             | roll again if doubles allow it, otherwise end the turn           |
| debt                 | pay if cash covers it, otherwise declare bankruptcy              |
| speedChoice          | shortcut: the sum of both dice; triple: stay on the current tile |
