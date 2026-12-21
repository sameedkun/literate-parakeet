import type { estates } from "@game/engine";
import { money } from "./format";

export interface HowToSection {
  id: string;
  title: string;
  /** Short paragraphs, already worded for the chosen rules. */
  lines: string[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The rules of one board and rule set in plain words, for the "How to play" page. It reads the
 * same config the engine plays by, so a tweaked preset explains itself correctly.
 */
export function howToPlay(config: estates.GameConfig): HowToSection[] {
  const { rules, map } = config;
  const m = (n: number) => money({ config }, n);
  const rest = map.tiles.find((t) => t.kind === "freeParking")?.name ?? "the rest corner";
  const jail = map.tiles.find((t) => t.kind === "jail")?.name ?? "Jail";
  const start = map.tiles.find((t) => t.kind === "go")?.name ?? "Start";
  const hasTransit = map.tiles.some((t) => t.kind === "transit");
  const hasUtility = map.tiles.some((t) => t.kind === "utility");
  return [
    {
      id: "goal",
      title: "The goal",
      lines: [
        `Everyone starts with ${m(rules.startingCash)}. Buy lots, collect rent from other players and build on your sets. When you can't pay what you owe, you are out.`,
        rules.turnLimit
          ? `The game ends after round ${rules.turnLimit}: the richest player (cash plus lots and buildings) wins. It also ends early if only one player is left.`
          : "The last player left in the game wins.",
        rules.dealStartingProperties > 0
          ? `Each player is dealt ${plural(rules.dealStartingProperties, "random lot")} for free at the start.`
          : "",
      ].filter(Boolean),
    },
    {
      id: "turn",
      title: "Your turn",
      lines: [
        `Roll the dice and move that many tiles clockwise.${
          rules.speedDie
            ? " A third, speed die can also move you extra steps or bring a bonus."
            : ""
        }`,
        `Rolling doubles gives you another turn. Roll doubles ${rules.maxConsecutiveDoubles} times in a row and you go to ${jail}.`,
        `Passing ${start} pays ${m(rules.goSalary)}${
          rules.goExactLandingBonus ? `, and landing exactly on it pays double` : ""
        }.`,
        "Press End turn when you're done. On a computer, R rolls, B buys, E ends your turn and ? lists every shortcut.",
      ],
    },
    {
      id: "buying",
      title: "Buying",
      lines: [
        "Land on a lot nobody owns and you can buy it for its price.",
        rules.auctionOnDecline
          ? `If you don't buy, the lot is auctioned: everyone bids in turn, raising by at least ${m(rules.auctionMinIncrement)} or passing, and the highest bid wins.`
          : "If you don't buy, the lot stays for sale for the next player who lands on it.",
        "Land on someone else's lot and you pay them rent. Rent goes up when they own the whole colour set" +
          (rules.doubleRentOnFullUnbuiltSet
            ? " (double on unbuilt lots) and with every building."
            : " and with every building."),
        hasTransit || hasUtility
          ? `${[hasTransit ? "Transit stops" : "", hasUtility ? "utilities" : ""]
              .filter(Boolean)
              .join(
                " and ",
              )} aren't in colour sets: their rent depends on how many of that kind the owner has${
              hasUtility ? " (utilities: on the dice you rolled)" : ""
            }.`
          : "",
        rules.rentWhileInJail
          ? "Owners collect rent even while they are in jail."
          : `Owners in ${jail} don't collect rent.`,
      ].filter(Boolean),
    },
    {
      id: "building",
      title: "Building and mortgages",
      lines: [
        `Own every lot of a colour set and you can build houses${
          rules.evenBuild ? ", evenly across the set" : ""
        }, then a hotel on top of four houses. Buildings raise rent a lot.`,
        rules.limitedBuildings
          ? `The bank has only ${rules.houseSupply} houses and ${rules.hotelSupply} hotels. When they run out, nobody can build more.`
          : "",
        `Selling a building gives back ${Math.round(rules.buildingSellbackRate * 100)}% of its cost.`,
        `Need cash? Mortgage a lot (no buildings on its set) for half its price. Paying it back costs ${rules.mortgageInterestPct}% extra.${
          rules.mortgagedBreaksSetBonus ? " A mortgaged lot cancels its set's bonus rent." : ""
        }`,
      ].filter(Boolean),
    },
    {
      id: "jail",
      title: jail,
      lines: [
        `You go to ${jail} from the "go to ${jail}" tile, from some cards, or for ${rules.maxConsecutiveDoubles} doubles in a row.`,
        `To get out: pay ${m(rules.jailFine)}, use a get-out-of-jail card, or roll doubles. After ${plural(rules.maxJailTurns, "failed try", "failed tries")} you pay the fine and move.`,
      ],
    },
    {
      id: "money",
      title: "Cards, taxes and extras",
      lines: [
        "Card tiles draw a card from one of two decks: they can pay you, charge you, move you or send you to jail.",
        "Tax tiles take money from you.",
        rules.freeParkingJackpot
          ? `Taxes and fees go into a pot on ${rest}. Landing there collects the whole pot.`
          : `${rest} is a free rest: nothing happens when you land there.`,
      ],
    },
    {
      id: "trades",
      title: "Trades and debts",
      lines: [
        "On your turn you can offer another player a trade: lots, cash and jail cards in either direction. They can accept, reject or counter. Everyone sees the offers.",
        "If you owe more than you have, sell buildings, mortgage lots or trade to raise the cash. If you can't, you go bankrupt and your lots go to the player you owed (or are auctioned if you owed the bank).",
      ],
    },
  ];
}
