import { z } from "zod";

/** Every rule toggle. Documented in docs/game/rules.md. */
export interface RuleConfig {
  // Setup
  startingCash: number;
  randomizeTurnOrder: boolean;
  /** 0 = off; else N random buyable tiles dealt free to each player at setup. */
  dealStartingProperties: number;

  // Movement and GO
  goSalary: number;
  /** Salary is doubled when landing exactly on GO. */
  goExactLandingBonus: boolean;
  speedDie: boolean;
  /** Rolling this many doubles in one turn sends you to jail. */
  maxConsecutiveDoubles: number;

  // Buying
  auctionOnDecline: boolean;
  /** Enum so a real-time mode can be added later without a schema change. */
  auctionMode: "turnOrder";
  auctionMinIncrement: number;

  // Rent
  doubleRentOnFullUnbuiltSet: boolean;
  rentWhileInJail: boolean;
  /** When true, a mortgaged lot in a group cancels the full-set rent bonus. */
  mortgagedBreaksSetBonus: boolean;

  // Free Parking
  freeParkingJackpot: boolean;
  /** Bank adds this to the pot at setup and each time the pot is paid out. */
  freeParkingJackpotSeed: number;

  // Jail
  jailFine: number;
  /** After this many failed doubles attempts the fine is forced and you move. */
  maxJailTurns: number;

  // Building
  evenBuild: boolean;
  limitedBuildings: boolean;
  houseSupply: number;
  hotelSupply: number;
  /** Fraction of the building cost refunded when selling (floored). */
  buildingSellbackRate: number;

  // Mortgage
  mortgageInterestPct: number;
  /** Receiving a mortgaged tile (trade or bankruptcy) costs its interest immediately. */
  mortgageTransferInterest: boolean;

  // Ending
  /** Rounds; null = no limit. */
  turnLimit: number | null;
  /** Enforced by the host, which sends {type:"endByTimeLimit"}. */
  timeLimitMinutes: number | null;

  /** Timers are data only; the host runs the clock. null = no timer. */
  timers: {
    turnSeconds: number | null;
    bidSeconds: number | null;
    tradeResponseSeconds: number | null;
    debtSeconds: number | null;
    choiceSeconds: number | null;
  };
}

export const DEFAULT_RULES: RuleConfig = {
  startingCash: 1500,
  randomizeTurnOrder: true,
  dealStartingProperties: 0,
  goSalary: 200,
  goExactLandingBonus: false,
  speedDie: false,
  maxConsecutiveDoubles: 3,
  auctionOnDecline: true,
  auctionMode: "turnOrder",
  auctionMinIncrement: 10,
  doubleRentOnFullUnbuiltSet: true,
  rentWhileInJail: true,
  mortgagedBreaksSetBonus: false,
  freeParkingJackpot: false,
  freeParkingJackpotSeed: 0,
  jailFine: 50,
  maxJailTurns: 3,
  evenBuild: true,
  limitedBuildings: true,
  houseSupply: 32,
  hotelSupply: 12,
  buildingSellbackRate: 0.5,
  mortgageInterestPct: 10,
  mortgageTransferInterest: true,
  turnLimit: null,
  timeLimitMinutes: null,
  timers: {
    turnSeconds: null,
    bidSeconds: null,
    tradeResponseSeconds: null,
    debtSeconds: null,
    choiceSeconds: null,
  },
};

/** Suggested timers for online rooms (Phase 3 hosts apply these). */
export const ONLINE_TIMERS: RuleConfig["timers"] = {
  turnSeconds: 90,
  bidSeconds: 15,
  tradeResponseSeconds: 30,
  debtSeconds: 120,
  choiceSeconds: 20,
};

const money = z.number().int().nonnegative();
const seconds = z.number().int().positive().nullable();

export const ruleConfigSchema = z.strictObject({
  startingCash: money,
  randomizeTurnOrder: z.boolean(),
  dealStartingProperties: z.number().int().min(0).max(10),
  goSalary: money,
  goExactLandingBonus: z.boolean(),
  speedDie: z.boolean(),
  maxConsecutiveDoubles: z.number().int().min(2).max(10),
  auctionOnDecline: z.boolean(),
  auctionMode: z.literal("turnOrder"),
  auctionMinIncrement: z.number().int().positive(),
  doubleRentOnFullUnbuiltSet: z.boolean(),
  rentWhileInJail: z.boolean(),
  mortgagedBreaksSetBonus: z.boolean(),
  freeParkingJackpot: z.boolean(),
  freeParkingJackpotSeed: money,
  jailFine: money,
  maxJailTurns: z.number().int().min(1).max(10),
  evenBuild: z.boolean(),
  limitedBuildings: z.boolean(),
  houseSupply: z.number().int().min(0).max(1000),
  hotelSupply: z.number().int().min(0).max(1000),
  buildingSellbackRate: z.number().min(0).max(1),
  mortgageInterestPct: z.number().int().min(0).max(100),
  mortgageTransferInterest: z.boolean(),
  turnLimit: z.number().int().positive().nullable(),
  timeLimitMinutes: z.number().int().positive().nullable(),
  timers: z.strictObject({
    turnSeconds: seconds,
    bidSeconds: seconds,
    tradeResponseSeconds: seconds,
    debtSeconds: seconds,
    choiceSeconds: seconds,
  }),
}) satisfies z.ZodType<RuleConfig>;

/** Rule tweaks a preset or room may apply on top of the defaults. */
export type RuleOverrides = Partial<Omit<RuleConfig, "timers">> & {
  timers?: Partial<RuleConfig["timers"]>;
};

export function resolveRules(...layers: RuleOverrides[]): RuleConfig {
  let rules: RuleConfig = structuredClone(DEFAULT_RULES);
  for (const layer of layers) {
    const { timers, ...rest } = layer;
    rules = { ...rules, ...rest, timers: { ...rules.timers, ...timers } };
  }
  return rules;
}
