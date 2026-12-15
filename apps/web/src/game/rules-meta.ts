import type { estates } from "@game/engine";

type Rules = estates.RuleConfig;

/** A rule as the setup screen shows it: a label, a one-line explanation, and its control. */
export type RuleMeta =
  | { key: keyof Rules; label: string; hint: string; kind: "toggle" }
  | {
      key: keyof Rules;
      label: string;
      hint: string;
      kind: "number";
      min: number;
      max: number;
      step: number;
      /** Shown as a percentage (stored as a fraction). */
      percent?: boolean;
      /** The value null means "off" (e.g. no round limit). */
      nullable?: boolean;
    };

/**
 * The rule toggles of docs/game/rules.md, grouped as in the setup screen (proposal 0002 §2).
 * Host-only settings (timers, the time limit, the auction mode) are left out of local games.
 */
export const RULE_GROUPS: { title: string; rules: RuleMeta[] }[] = [
  {
    title: "Money",
    rules: [
      {
        key: "startingCash",
        label: "Starting cash",
        hint: "What each player starts with.",
        kind: "number",
        min: 200,
        max: 5000,
        step: 100,
      },
      {
        key: "goSalary",
        label: "Salary at Start",
        hint: "Collected each time you pass Start.",
        kind: "number",
        min: 0,
        max: 1000,
        step: 25,
      },
      {
        key: "goExactLandingBonus",
        label: "Double salary on Start",
        hint: "Landing exactly on Start pays twice.",
        kind: "toggle",
      },
      {
        key: "freeParkingJackpot",
        label: "Jackpot on the rest corner",
        hint: "Taxes and fees go into a pot; landing on the rest corner collects it.",
        kind: "toggle",
      },
      {
        key: "freeParkingJackpotSeed",
        label: "Jackpot seed",
        hint: "The bank adds this to the pot at the start and each time it is collected.",
        kind: "number",
        min: 0,
        max: 1000,
        step: 50,
      },
    ],
  },
  {
    title: "Movement",
    rules: [
      {
        key: "speedDie",
        label: "Speed die",
        hint: "A third die that can move you further or let you pick where to go.",
        kind: "toggle",
      },
      {
        key: "maxConsecutiveDoubles",
        label: "Doubles before jail",
        hint: "Rolling this many doubles in one turn sends you to jail.",
        kind: "number",
        min: 2,
        max: 5,
        step: 1,
      },
      {
        key: "randomizeTurnOrder",
        label: "Random turn order",
        hint: "Shuffle who plays first.",
        kind: "toggle",
      },
    ],
  },
  {
    title: "Buying",
    rules: [
      {
        key: "auctionOnDecline",
        label: "Auction unbought lots",
        hint: "If you don't buy, everyone bids for it in turn.",
        kind: "toggle",
      },
      {
        key: "auctionMinIncrement",
        label: "Smallest raise",
        hint: "Each bid must beat the last by at least this.",
        kind: "number",
        min: 1,
        max: 100,
        step: 1,
      },
      {
        key: "dealStartingProperties",
        label: "Lots dealt at the start",
        hint: "Each player starts with this many random lots (0 = none).",
        kind: "number",
        min: 0,
        max: 5,
        step: 1,
      },
    ],
  },
  {
    title: "Rent",
    rules: [
      {
        key: "doubleRentOnFullUnbuiltSet",
        label: "Double rent on a full set",
        hint: "Owning a whole colour group doubles its rent before building.",
        kind: "toggle",
      },
      {
        key: "rentWhileInJail",
        label: "Collect rent from jail",
        hint: "Owners in jail still collect rent.",
        kind: "toggle",
      },
      {
        key: "mortgagedBreaksSetBonus",
        label: "Mortgages break the set bonus",
        hint: "A mortgaged lot cancels the full-set double rent.",
        kind: "toggle",
      },
    ],
  },
  {
    title: "Jail",
    rules: [
      {
        key: "jailFine",
        label: "Jail fine",
        hint: "What it costs to leave jail.",
        kind: "number",
        min: 0,
        max: 500,
        step: 10,
      },
      {
        key: "maxJailTurns",
        label: "Tries for doubles",
        hint: "After this many failed tries you pay the fine and move.",
        kind: "number",
        min: 1,
        max: 5,
        step: 1,
      },
    ],
  },
  {
    title: "Building",
    rules: [
      {
        key: "evenBuild",
        label: "Build evenly",
        hint: "Houses go up one at a time across a set.",
        kind: "toggle",
      },
      {
        key: "limitedBuildings",
        label: "Limited houses and hotels",
        hint: "The bank only has so many.",
        kind: "toggle",
      },
      {
        key: "houseSupply",
        label: "Houses in the bank",
        hint: "If limited.",
        kind: "number",
        min: 4,
        max: 80,
        step: 4,
      },
      {
        key: "hotelSupply",
        label: "Hotels in the bank",
        hint: "If limited.",
        kind: "number",
        min: 1,
        max: 30,
        step: 1,
      },
      {
        key: "buildingSellbackRate",
        label: "Selling buildings refunds",
        hint: "Share of the building cost you get back.",
        kind: "number",
        min: 0,
        max: 1,
        step: 0.05,
        percent: true,
      },
    ],
  },
  {
    title: "Mortgages",
    rules: [
      {
        key: "mortgageInterestPct",
        label: "Mortgage interest (%)",
        hint: "Added when you pay a mortgage off.",
        kind: "number",
        min: 0,
        max: 50,
        step: 1,
      },
      {
        key: "mortgageTransferInterest",
        label: "Interest on transfer",
        hint: "Receiving a mortgaged lot costs its interest straight away.",
        kind: "toggle",
      },
    ],
  },
  {
    title: "Ending",
    rules: [
      {
        key: "turnLimit",
        label: "Round limit",
        hint: "After this many rounds the richest player wins (off = play to the end).",
        kind: "number",
        min: 5,
        max: 200,
        step: 5,
        nullable: true,
      },
    ],
  },
];
