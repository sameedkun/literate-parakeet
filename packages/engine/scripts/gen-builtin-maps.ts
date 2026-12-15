/**
 * Generates the built-in map JSON files (classic.json, pakistan.json).
 *
 * The economy is our own (decision 0002): a geometric price ladder per group, uneven prices
 * within a group, a smooth rent curve, and our own card decks. Edit this script, then run
 * `pnpm --filter @game/engine gen:maps`. New community maps can simply be hand-written JSON.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { CardDef, DeckDef, MapDefinition, TileDef } from "../src/games/estates/maps/schema";

const round5 = (n: number) => Math.round(n / 5) * 5;

/** Group base prices: geometric ladder (×1.31 per group), starting at 55. */
const GROUP_BASE = [55, 75, 95, 125, 165, 220, 290, 360].map(round5);
/** Price factors for lots within a group (cheapest first). */
const LOT_FACTORS: Record<number, number[]> = { 2: [1, 1.15], 3: [1, 1.06, 1.16] };
/** House cost as a share of the group's base price. */
const houseCostFor = (base: number) => round5(base * 0.62);

/** Rent multipliers of the price per level, blended from cheap to expensive lots. */
const CHEAP = [0.07, 0.35, 1.0, 2.7, 4.6, 6.5];
const DEAR = [0.07, 0.45, 1.35, 3.3, 4.0, 4.8];
export function rentCurve(price: number): [number, number, number, number, number, number] {
  const t = Math.min(1, Math.max(0, (price - 55) / (420 - 55)));
  const levels = CHEAP.map((c, i) => {
    const v = price * (c + ((DEAR[i] ?? c) - c) * t);
    return i === 0 ? Math.max(2, Math.round(v)) : round5(v);
  });
  return levels as [number, number, number, number, number, number];
}

interface GroupSpec {
  id: string;
  name: string;
  color: string;
  lots: { id: string; name: string }[];
}

const TRANSIT = { price: 180, rent: [20, 45, 90, 180] };
const UTILITY = { price: 130, diceMultiplier: [5, 12] };

/** Board skeleton: "g<n>" = next lot of group n, other entries are literal tiles. */
type Slot = `g${number}` | "T" | "U" | TileDef;

function buildMap(opts: {
  id: string;
  name: string;
  currency: MapDefinition["currency"];
  groups: GroupSpec[];
  transit: { id: string; name: string }[];
  utilities: { id: string; name: string }[];
  layout: Slot[];
  decks: DeckDef[];
}): MapDefinition & { $schema: string } {
  const groupPos = opts.groups.map(() => 0);
  let transitIdx = 0;
  let utilityIdx = 0;
  // Groups are priced by rank; a 3-lot top group gets the last base price.
  const tiles: TileDef[] = opts.layout.map((slot) => {
    if (typeof slot !== "string") return slot;
    if (slot === "T") {
      const t = opts.transit[transitIdx++];
      if (!t) throw new Error("not enough transit names");
      return { kind: "transit", ...t, ...TRANSIT };
    }
    if (slot === "U") {
      const u = opts.utilities[utilityIdx++];
      if (!u) throw new Error("not enough utility names");
      return { kind: "utility", ...u, ...UTILITY };
    }
    const g = Number(slot.slice(1));
    const group = opts.groups[g];
    const base = GROUP_BASE[g];
    if (!group || base === undefined) throw new Error(`bad group ${slot}`);
    const pos = groupPos[g] ?? 0;
    groupPos[g] = pos + 1;
    const lot = group.lots[pos];
    const factor = LOT_FACTORS[group.lots.length]?.[pos];
    if (!lot || factor === undefined) throw new Error(`group ${group.id} lot ${pos}`);
    const price = round5(base * factor);
    return { kind: "property", ...lot, group: group.id, price, rent: rentCurve(price) };
  });
  return {
    $schema: "./map.schema.json",
    schemaVersion: 1,
    id: opts.id,
    name: opts.name,
    currency: opts.currency,
    groups: opts.groups.map((g, i) => ({
      id: g.id,
      name: g.name,
      color: g.color,
      houseCost: houseCostFor(GROUP_BASE[i] ?? 0),
    })),
    tiles,
    decks: opts.decks,
  };
}

const card = (id: string, text: string, effect: CardDef["effect"], copies?: number): CardDef =>
  copies ? { id, text, effect, copies } : { id, text, effect };

const COLORS = [
  "#8a5a3c",
  "#6cc0c9",
  "#b04fa0",
  "#f08a3c",
  "#cf3b3b",
  "#e0b520",
  "#3a9a5b",
  "#3557b7",
];

// ------------------------------------------------------------------------------------------
// Classic (original)
// ------------------------------------------------------------------------------------------

const classic = buildMap({
  id: "classic",
  name: "Classic",
  currency: { symbol: "$", position: "prefix" },
  groups: [
    {
      id: "old-town",
      name: "Old Town",
      lots: [
        { id: "mill-lane", name: "Mill Lane" },
        { id: "tanners-yard", name: "Tanners Yard" },
      ],
    },
    {
      id: "riverside",
      name: "Riverside",
      lots: [
        { id: "willow-walk", name: "Willow Walk" },
        { id: "ferry-road", name: "Ferry Road" },
        { id: "boathouse-row", name: "Boathouse Row" },
      ],
    },
    {
      id: "market",
      name: "Market District",
      lots: [
        { id: "spice-street", name: "Spice Street" },
        { id: "cloth-hall", name: "Cloth Hall" },
        { id: "corn-exchange", name: "Corn Exchange" },
      ],
    },
    {
      id: "university",
      name: "University Quarter",
      lots: [
        { id: "scholars-lane", name: "Scholars Lane" },
        { id: "library-square", name: "Library Square" },
        { id: "observatory-hill", name: "Observatory Hill" },
      ],
    },
    {
      id: "theatre",
      name: "Theatre Row",
      lots: [
        { id: "lantern-street", name: "Lantern Street" },
        { id: "curtain-lane", name: "Curtain Lane" },
        { id: "opera-place", name: "Opera Place" },
      ],
    },
    {
      id: "harbour",
      name: "Harbourfront",
      lots: [
        { id: "anchor-quay", name: "Anchor Quay" },
        { id: "lighthouse-point", name: "Lighthouse Point" },
        { id: "marina-parade", name: "Marina Parade" },
      ],
    },
    {
      id: "gardens",
      name: "Garden Hills",
      lots: [
        { id: "orchard-avenue", name: "Orchard Avenue" },
        { id: "rose-terrace", name: "Rose Terrace" },
        { id: "conservatory-drive", name: "Conservatory Drive" },
      ],
    },
    {
      id: "skyline",
      name: "Skyline",
      lots: [
        { id: "summit-boulevard", name: "Summit Boulevard" },
        { id: "crown-heights", name: "Crown Heights" },
      ],
    },
  ].map((g, i) => ({ ...g, color: COLORS[i] ?? "#888888" })),
  transit: [
    { id: "north-station", name: "North Station" },
    { id: "east-station", name: "East Station" },
    { id: "south-station", name: "South Station" },
    { id: "west-station", name: "West Station" },
  ],
  utilities: [
    { id: "power-works", name: "Power Works" },
    { id: "water-works", name: "Water Works" },
  ],
  layout: [
    { kind: "go", name: "Start" },
    "g0",
    { kind: "card", name: "Fortune", deck: "fortune" },
    "g0",
    "T",
    "g1",
    "g1",
    { kind: "tax", name: "City Levy", amount: 160 },
    "g1",
    { kind: "card", name: "Community Fund", deck: "fund" },
    { kind: "jail", name: "Jail" },
    "g2",
    "g2",
    "U",
    "g2",
    { kind: "card", name: "Fortune", deck: "fortune" },
    "g3",
    "g3",
    "T",
    "g3",
    { kind: "freeParking", name: "Town Square" },
    "g4",
    { kind: "card", name: "Community Fund", deck: "fund" },
    "g4",
    "g4",
    "T",
    "g5",
    "U",
    "g5",
    "g5",
    { kind: "goToJail", name: "Go To Jail" },
    "g6",
    "g6",
    { kind: "card", name: "Community Fund", deck: "fund" },
    "g6",
    { kind: "tax", name: "Luxury Levy", amount: 80 },
    "T",
    "g7",
    { kind: "card", name: "Fortune", deck: "fortune" },
    "g7",
  ],
  decks: [
    {
      id: "fortune",
      name: "Fortune",
      cards: [
        card("to-lighthouse", "A sea breeze calls. Advance to Lighthouse Point.", {
          kind: "moveTo",
          tile: 28,
          collectGo: true,
        }),
        card("to-library", "Overdue books! Hurry to Library Square.", {
          kind: "moveTo",
          tile: 17,
          collectGo: true,
        }),
        card("to-summit", "Rooftop party invitation. Advance to Summit Boulevard.", {
          kind: "moveTo",
          tile: 37,
          collectGo: true,
        }),
        card("to-east-station", "Your train leaves soon. Go to East Station.", {
          kind: "moveTo",
          tile: 18,
          collectGo: true,
        }),
        card(
          "nearest-station",
          "Rail strike detour: go to the nearest station. If it is owned, pay the owner twice the rent.",
          { kind: "moveToNearest", tileKind: "transit", rentMultiplier: 2 },
        ),
        card(
          "nearest-utility",
          "The lights flicker. Go to the nearest utility. If it is owned, roll and pay eight times the dice.",
          { kind: "moveToNearest", tileKind: "utility", fixedDiceMultiplier: 8 },
        ),
        card("tailwind", "Tailwind! Move forward four spaces.", { kind: "moveBy", steps: 4 }),
        card("detour", "Road closed. Move back four spaces.", { kind: "moveBy", steps: -4 }),
        card("arrested", "Mistaken identity. Go directly to Jail.", { kind: "goToJail" }),
        card("pardon", "Pardon. Keep this card to leave Jail for free.", { kind: "getOutOfJail" }),
        card("renovation", "Renovation season: pay 30 per house and 90 per hotel.", {
          kind: "repairs",
          perHouse: 30,
          perHotel: 90,
        }),
        card("lottery", "Scratch card winner! Collect 75.", { kind: "bank", amount: 75 }),
        card("patent", "Your patent was licensed. Collect 120.", { kind: "bank", amount: 120 }),
        card("speed-camera", "Speed camera flash. Pay 30.", { kind: "bank", amount: -30 }),
        card("phone-repair", "Cracked phone screen. Pay 60.", { kind: "bank", amount: -60 }),
        card("round-of-drinks", "You lost a bet. Pay every player 25.", {
          kind: "eachPlayer",
          amount: -25,
        }),
      ],
    },
    {
      id: "fund",
      name: "Community Fund",
      cards: [
        card("to-start", "Fresh start. Advance to Start.", {
          kind: "moveTo",
          tile: 0,
          collectGo: true,
        }),
        card("misplaced-wallet", "You misplaced your wallet. Go back two spaces.", {
          kind: "moveBy",
          steps: -2,
        }),
        card("summons", "You ignored a court summons. Go directly to Jail.", { kind: "goToJail" }),
        card("good-conduct", "Good conduct certificate. Keep this card to leave Jail for free.", {
          kind: "getOutOfJail",
        }),
        card("pension", "A forgotten pension pot turns up. Collect 150.", {
          kind: "bank",
          amount: 150,
        }),
        card("garage-sale", "Garage sale success. Collect 80.", { kind: "bank", amount: 80 }),
        card("freelance", "Weekend freelance gig. Collect 60.", { kind: "bank", amount: 60 }),
        card("cashback", "Credit card cashback. Collect 40.", { kind: "bank", amount: 40 }),
        card("quiz-night", "You won the pub quiz. Collect 30.", { kind: "bank", amount: 30 }),
        card("boiler", "The boiler broke down. Pay 120.", { kind: "bank", amount: -120 }),
        card("gym", "Annual gym membership. Pay 80.", { kind: "bank", amount: -80 }),
        card("library-fine", "Library fine. Pay 40.", { kind: "bank", amount: -40 }),
        card("potluck", "Potluck dinner at your place. Collect 20 from every player.", {
          kind: "eachPlayer",
          amount: 20,
        }),
        card("roof-levy", "Neighbourhood roof levy: pay 35 per house and 120 per hotel.", {
          kind: "repairs",
          perHouse: 35,
          perHotel: 120,
        }),
      ],
    },
  ],
});

// ------------------------------------------------------------------------------------------
// Pakistan
// ------------------------------------------------------------------------------------------

const pakistan = buildMap({
  id: "pakistan",
  name: "Pakistan",
  currency: { symbol: "₨", position: "prefix" },
  groups: [
    {
      id: "gilgit-baltistan",
      name: "Gilgit-Baltistan",
      lots: [
        { id: "skardu", name: "Skardu" },
        { id: "gilgit", name: "Gilgit" },
      ],
    },
    {
      id: "balochistan",
      name: "Balochistan",
      lots: [
        { id: "turbat", name: "Turbat" },
        { id: "gwadar", name: "Gwadar" },
        { id: "quetta", name: "Quetta" },
      ],
    },
    {
      id: "interior-sindh",
      name: "Interior Sindh",
      lots: [
        { id: "larkana", name: "Larkana" },
        { id: "sukkur", name: "Sukkur" },
        { id: "hyderabad", name: "Hyderabad" },
      ],
    },
    {
      id: "khyber-pakhtunkhwa",
      name: "Khyber Pakhtunkhwa",
      lots: [
        { id: "mardan", name: "Mardan" },
        { id: "abbottabad", name: "Abbottabad" },
        { id: "peshawar", name: "Peshawar" },
      ],
    },
    {
      id: "south-punjab",
      name: "South Punjab",
      lots: [
        { id: "dera-ghazi-khan", name: "Dera Ghazi Khan" },
        { id: "bahawalpur", name: "Bahawalpur" },
        { id: "multan", name: "Multan" },
      ],
    },
    {
      id: "central-punjab",
      name: "Central Punjab",
      lots: [
        { id: "sialkot", name: "Sialkot" },
        { id: "gujranwala", name: "Gujranwala" },
        { id: "faisalabad", name: "Faisalabad" },
      ],
    },
    {
      id: "potohar",
      name: "Potohar",
      lots: [
        { id: "murree", name: "Murree" },
        { id: "rawalpindi", name: "Rawalpindi" },
      ],
    },
    {
      id: "big-three",
      name: "The Big Three",
      lots: [
        { id: "islamabad", name: "Islamabad" },
        { id: "lahore", name: "Lahore" },
        { id: "karachi", name: "Karachi" },
      ],
    },
  ].map((g, i) => ({ ...g, color: COLORS[i] ?? "#888888" })),
  transit: [
    { id: "karachi-cantt", name: "Karachi Cantonment Station" },
    { id: "lahore-junction", name: "Lahore Junction" },
    { id: "rawalpindi-station", name: "Rawalpindi Station" },
    { id: "allama-iqbal-airport", name: "Allama Iqbal Airport" },
  ],
  utilities: [
    { id: "tarbela", name: "Tarbela Hydropower" },
    { id: "indus-waterworks", name: "Indus Waterworks" },
  ],
  layout: [
    { kind: "go", name: "Start" },
    "g0",
    { kind: "card", name: "Qismat", deck: "qismat" },
    "g0",
    "T",
    "g1",
    "g1",
    { kind: "tax", name: "Income Tax", amount: 160 },
    "g1",
    { kind: "card", name: "Baitul Maal", deck: "baitul-maal" },
    { kind: "jail", name: "Jail" },
    "g2",
    "g2",
    "U",
    "g2",
    { kind: "card", name: "Qismat", deck: "qismat" },
    "g3",
    "g3",
    "T",
    "g3",
    { kind: "freeParking", name: "Chai Dhaba" },
    "g4",
    { kind: "card", name: "Baitul Maal", deck: "baitul-maal" },
    "g4",
    "g4",
    "T",
    "g5",
    "U",
    "g5",
    "g5",
    { kind: "goToJail", name: "Go To Jail" },
    "g6",
    "g6",
    { kind: "card", name: "Baitul Maal", deck: "baitul-maal" },
    "T",
    "g7",
    { kind: "tax", name: "Motorway Toll", amount: 80 },
    "g7",
    { kind: "card", name: "Qismat", deck: "qismat" },
    "g7",
  ],
  decks: [
    {
      id: "qismat",
      name: "Qismat",
      cards: [
        card("to-multan", "Mango season! Advance to Multan.", {
          kind: "moveTo",
          tile: 24,
          collectGo: true,
        }),
        card("to-peshawar", "Craving chapli kebab. Advance to Peshawar.", {
          kind: "moveTo",
          tile: 19,
          collectGo: true,
        }),
        card("to-lahore", "Basant weekend. Advance to Lahore.", {
          kind: "moveTo",
          tile: 37,
          collectGo: true,
        }),
        card("to-lahore-junction", "Catch the Green Line at Lahore Junction.", {
          kind: "moveTo",
          tile: 18,
          collectGo: true,
        }),
        card(
          "nearest-station",
          "Flight cancelled! Go to the nearest station or airport. If it is owned, pay the owner twice the rent.",
          { kind: "moveToNearest", tileKind: "transit", rentMultiplier: 2 },
        ),
        card(
          "nearest-utility",
          "Load-shedding inspection. Go to the nearest utility. If it is owned, roll and pay eight times the dice.",
          { kind: "moveToNearest", tileKind: "utility", fixedDiceMultiplier: 8 },
        ),
        card("motorway", "Empty motorway. Move forward four spaces.", { kind: "moveBy", steps: 4 }),
        card("baraat", "Stuck behind a baraat procession. Move back four spaces.", {
          kind: "moveBy",
          steps: -4,
        }),
        card("challan", "Wrong-way driving. Go directly to Jail.", { kind: "goToJail" }),
        card("sifarish", "A well-placed sifarish. Keep this card to leave Jail for free.", {
          kind: "getOutOfJail",
        }),
        card("monsoon", "Monsoon damage: pay 30 per house and 90 per hotel.", {
          kind: "repairs",
          perHouse: 30,
          perHotel: 90,
        }),
        card("cricket-pool", "You won the office cricket pool. Collect 75.", {
          kind: "bank",
          amount: 75,
        }),
        card("truck-art", "Your truck-art designs went viral. Collect 120.", {
          kind: "bank",
          amount: 120,
        }),
        card("rickshaw", "Rickshaw fare dispute. Pay 30.", { kind: "bank", amount: -30 }),
        card("generator", "Generator repair. Pay 60.", { kind: "bank", amount: -60 }),
        card("dinner", "You're hosting the family dinner. Pay every player 25.", {
          kind: "eachPlayer",
          amount: -25,
        }),
      ],
    },
    {
      id: "baitul-maal",
      name: "Baitul Maal",
      cards: [
        card("to-start", "A fresh start. Advance to Start.", {
          kind: "moveTo",
          tile: 0,
          collectGo: true,
        }),
        card("cnic", "Forgot your CNIC at home. Go back two spaces.", {
          kind: "moveBy",
          steps: -2,
        }),
        card("paperwork", "Your paperwork went missing. Go directly to Jail.", {
          kind: "goToJail",
        }),
        card("technicality", "Released on a technicality. Keep this card to leave Jail for free.", {
          kind: "getOutOfJail",
        }),
        card("prize-bond", "Your prize bond came up. Collect 150.", { kind: "bank", amount: 150 }),
        card("eidi", "Eidi from your elders. Collect 80.", { kind: "bank", amount: 80 }),
        card("tuition", "Evening tuition classes. Collect 60.", { kind: "bank", amount: 60 }),
        card("motorbike", "You sold your old motorbike. Collect 40.", { kind: "bank", amount: 40 }),
        card("street-cricket", "Man of the match in street cricket. Collect 30.", {
          kind: "bank",
          amount: 30,
        }),
        card("hospital", "Hospital bill. Pay 120.", { kind: "bank", amount: -120 }),
        card("wedding-gift", "Wedding gift for a distant cousin. Pay 80.", {
          kind: "bank",
          amount: -80,
        }),
        card("water-tanker", "Water tanker delivery. Pay 40.", { kind: "bank", amount: -40 }),
        card("nikah", "Your nikah! Collect 20 from every player.", {
          kind: "eachPlayer",
          amount: 20,
        }),
        card("road-repair", "Road repair contribution: pay 35 per house and 120 per hotel.", {
          kind: "repairs",
          perHouse: 35,
          perHotel: 120,
        }),
      ],
    },
  ],
});

const dir = fileURLToPath(new URL("../src/games/estates/maps/", import.meta.url));
for (const map of [classic, pakistan]) {
  writeFileSync(`${dir}${map.id}.json`, JSON.stringify(map, null, 2) + "\n");
  console.log(`Wrote ${map.id}.json`);
  for (const t of map.tiles) {
    if (t.kind === "property")
      console.log(`  ${t.name.padEnd(20)} ${String(t.price).padStart(4)}  ${t.rent.join(" / ")}`);
  }
}
