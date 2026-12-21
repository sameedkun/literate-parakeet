/**
 * Generates the built-in map JSON files (classic.json, pakistan.json, japan.json).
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

interface Named {
  id: string;
  name: string;
  /** Shown on the board when the full name doesn't fit the tile. */
  shortName?: string;
}

interface GroupSpec {
  id: string;
  name: string;
  color: string;
  lots: Named[];
}

const TRANSIT = { price: 180, rent: [20, 45, 90, 180] };
const UTILITY = { price: 130, diceMultiplier: [5, 12] };

/**
 * The traditional sequence of tile types (decision 0002, revision 2026-12-15): "g<n>" = next lot
 * of group n (cheapest group first, sizes 2-3-3-3-3-3-3-2), T = station, U = utility, A/B = the
 * two card decks, TAX1 = the larger tax, TAX2 = the smaller.
 */
const LAYOUT = [
  "GO", "g0", "B", "g0", "TAX1", "T", "g1", "A", "g1", "g1",
  "JAIL", "g2", "U", "g2", "g2", "T", "g3", "B", "g3", "g3",
  "PARKING", "g4", "A", "g4", "g4", "T", "g5", "g5", "U", "g5",
  "GOTOJAIL", "g6", "g6", "B", "g6", "T", "A", "g7", "TAX2", "g7",
] as const; // prettier-ignore

type Slot = (typeof LAYOUT)[number];

/** The name, and the short name when there is one. */
const withShort = (d: { name: string; shortName?: string }) =>
  d.shortName ? { name: d.name, shortName: d.shortName } : { name: d.name };

function buildMap(opts: {
  id: string;
  name: string;
  currency: MapDefinition["currency"];
  groups: GroupSpec[];
  transit: Named[];
  utilities: Named[];
  corners: { go: string; jail: string; parking: string; goToJail: string };
  deckA: { id: string; name: string; shortName?: string };
  deckB: { id: string; name: string; shortName?: string };
  tax1: { name: string; shortName?: string; amount: number };
  tax2: { name: string; shortName?: string; amount: number };
  /** Decks, given a lookup from tile id to its index (so card destinations follow the layout). */
  decks: (at: (tileId: string) => number) => DeckDef[];
  /**
   * Hand-picked tile labels in board order, for boards too small for names (phones show them at
   * 11 px, where a tile fits three letters). null leaves a tile without one (the app's default).
   */
  labels: readonly (string | null)[];
}): MapDefinition & { $schema: string } {
  if (opts.labels.length !== LAYOUT.length) {
    throw new Error(`${opts.id}: ${opts.labels.length} labels for ${LAYOUT.length} tiles`);
  }
  const groupPos = opts.groups.map(() => 0);
  let transitIdx = 0;
  let utilityIdx = 0;
  const fixed: Partial<Record<Slot, TileDef>> = {
    GO: { kind: "go", name: opts.corners.go },
    JAIL: { kind: "jail", name: opts.corners.jail },
    PARKING: { kind: "freeParking", name: opts.corners.parking },
    GOTOJAIL: { kind: "goToJail", name: opts.corners.goToJail },
    A: { kind: "card", ...withShort(opts.deckA), deck: opts.deckA.id },
    B: { kind: "card", ...withShort(opts.deckB), deck: opts.deckB.id },
    TAX1: { kind: "tax", ...opts.tax1 },
    TAX2: { kind: "tax", ...opts.tax2 },
  };
  // Groups are priced by rank.
  const tiles: TileDef[] = LAYOUT.map((slot: Slot) => {
    const literal = fixed[slot];
    if (literal) return literal;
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
  }).map((tile, i) => {
    const label = opts.labels[i];
    return (label ? { ...tile, label } : tile) as TileDef;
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
    decks: opts.decks((tileId) => {
      const i = tiles.findIndex((t) => "id" in t && t.id === tileId);
      if (i < 0) throw new Error(`card destination ${tileId} is not on ${opts.id}`);
      return i;
    }),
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
        { id: "observatory-hill", name: "Observatory Hill", shortName: "Obs. Hill" },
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
        { id: "lighthouse-point", name: "Lighthouse Point", shortName: "Lighthouse" },
        { id: "marina-parade", name: "Marina Parade" },
      ],
    },
    {
      id: "gardens",
      name: "Garden Hills",
      lots: [
        { id: "orchard-avenue", name: "Orchard Avenue" },
        { id: "rose-terrace", name: "Rose Terrace" },
        { id: "conservatory-drive", name: "Conservatory Drive", shortName: "Conserv. Drive" },
      ],
    },
    {
      id: "skyline",
      name: "Skyline",
      lots: [
        { id: "summit-boulevard", name: "Summit Boulevard", shortName: "Summit Blvd" },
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
  corners: { go: "Start", jail: "Jail", parking: "Town Square", goToJail: "Go To Jail" },
  deckA: { id: "fortune", name: "Fortune" },
  deckB: { id: "fund", name: "Community Fund", shortName: "Fund" },
  tax1: { name: "City Levy", amount: 160 },
  tax2: { name: "Luxury Levy", amount: 80 },
  // prettier-ignore
  labels: [
    "START", "MIL", "FND", "TAN", "TAX", "NST", "WIL", "FOR", "FRY", "BOA",
    "JAIL", "SPC", "PWR", "CLO", "CRN", "EST", "SCH", "FND", "LIB", "OBS",
    "TOWN", "LAN", "FOR", "CUR", "OPR", "SST", "ANC", "LHP", "WTR", "MAR",
    null, "ORC", "ROS", "FND", "CON", "WST", "FOR", "SUM", "LUX", "CRW",
  ],
  decks: (at) => [
    {
      id: "fortune",
      name: "Fortune",
      cards: [
        card("to-lighthouse", "A sea breeze calls. Advance to Lighthouse Point.", {
          kind: "moveTo",
          tile: at("lighthouse-point"),
          collectGo: true,
        }),
        card("to-library", "Overdue books! Hurry to Library Square.", {
          kind: "moveTo",
          tile: at("library-square"),
          collectGo: true,
        }),
        card("to-summit", "Rooftop party invitation. Advance to Summit Boulevard.", {
          kind: "moveTo",
          tile: at("summit-boulevard"),
          collectGo: true,
        }),
        card("to-east-station", "Your train leaves soon. Go to East Station.", {
          kind: "moveTo",
          tile: at("east-station"),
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
        { id: "dera-ghazi-khan", name: "Dera Ghazi Khan", shortName: "D.G. Khan" },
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
      id: "lahore-potohar",
      name: "Lahore & Potohar",
      lots: [
        { id: "murree", name: "Murree" },
        { id: "rawalpindi", name: "Rawalpindi", shortName: "Pindi" },
        { id: "lahore", name: "Lahore" },
      ],
    },
    {
      id: "capitals",
      name: "The Capitals",
      lots: [
        { id: "islamabad", name: "Islamabad" },
        { id: "karachi", name: "Karachi" },
      ],
    },
  ].map((g, i) => ({ ...g, color: COLORS[i] ?? "#888888" })),
  transit: [
    { id: "karachi-cantt", name: "Karachi Cantonment Station", shortName: "Karachi Cantt" },
    { id: "lahore-junction", name: "Lahore Junction" },
    { id: "rawalpindi-station", name: "Rawalpindi Station", shortName: "Pindi Station" },
    { id: "allama-iqbal-airport", name: "Allama Iqbal Airport", shortName: "Iqbal Airport" },
  ],
  utilities: [
    { id: "tarbela", name: "Tarbela Hydropower", shortName: "Tarbela" },
    { id: "indus-waterworks", name: "Indus Waterworks", shortName: "Indus Water" },
  ],
  corners: { go: "Start", jail: "Jail", parking: "Chai Dhaba", goToJail: "Go To Jail" },
  deckA: { id: "qismat", name: "Qismat" },
  deckB: { id: "baitul-maal", name: "Baitul Maal" },
  tax1: { name: "Income Tax", amount: 160 },
  tax2: { name: "Motorway Toll", shortName: "Toll", amount: 80 },
  // prettier-ignore
  labels: [
    "START", "SKD", "MAL", "GIL", "TAX", "CNT", "TUR", "QSM", "GWD", "QTA",
    "JAIL", "LRK", "TRB", "SUK", "HYD", "LJN", "MRD", "MAL", "ABT", "PSH",
    "CHAI", "DGK", "QSM", "BWP", "MUL", "PST", "SKT", "GRW", "IND", "FSD",
    null, "MUR", "RWP", "MAL", "LHR", "IQB", "QSM", "ISB", "TOL", "KHI",
  ],
  decks: (at) => [
    {
      id: "qismat",
      name: "Qismat",
      cards: [
        card("to-multan", "Mango season! Advance to Multan.", {
          kind: "moveTo",
          tile: at("multan"),
          collectGo: true,
        }),
        card("to-peshawar", "Craving chapli kebab. Advance to Peshawar.", {
          kind: "moveTo",
          tile: at("peshawar"),
          collectGo: true,
        }),
        card("to-lahore", "Basant weekend. Advance to Lahore.", {
          kind: "moveTo",
          tile: at("lahore"),
          collectGo: true,
        }),
        card("to-lahore-junction", "Catch the Green Line at Lahore Junction.", {
          kind: "moveTo",
          tile: at("lahore-junction"),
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

// ------------------------------------------------------------------------------------------
// Japan
// ------------------------------------------------------------------------------------------

const japan = buildMap({
  id: "japan",
  name: "Japan",
  currency: { symbol: "¥", position: "prefix" },
  groups: [
    {
      id: "tohoku",
      name: "Tohoku",
      lots: [
        { id: "aomori", name: "Aomori" },
        { id: "sendai", name: "Sendai" },
      ],
    },
    {
      id: "chugoku-shikoku",
      name: "Chugoku & Shikoku",
      lots: [
        { id: "matsuyama", name: "Matsuyama" },
        { id: "okayama", name: "Okayama" },
        { id: "hiroshima", name: "Hiroshima" },
      ],
    },
    {
      id: "kyushu-okinawa",
      name: "Kyushu & Okinawa",
      lots: [
        { id: "naha", name: "Naha" },
        { id: "nagasaki", name: "Nagasaki" },
        { id: "fukuoka", name: "Fukuoka" },
      ],
    },
    {
      id: "hokkaido",
      name: "Hokkaido",
      lots: [
        { id: "hakodate", name: "Hakodate" },
        { id: "otaru", name: "Otaru" },
        { id: "sapporo", name: "Sapporo" },
      ],
    },
    {
      id: "chubu",
      name: "Chubu",
      lots: [
        { id: "nagano", name: "Nagano" },
        { id: "kanazawa", name: "Kanazawa" },
        { id: "nagoya", name: "Nagoya" },
      ],
    },
    {
      id: "kanto",
      name: "Kanto",
      lots: [
        { id: "nikko", name: "Nikko" },
        { id: "kamakura", name: "Kamakura" },
        { id: "yokohama", name: "Yokohama" },
      ],
    },
    {
      id: "kansai",
      name: "Kansai",
      lots: [
        { id: "nara", name: "Nara" },
        { id: "kobe", name: "Kobe" },
        { id: "kyoto", name: "Kyoto" },
      ],
    },
    {
      id: "great-cities",
      name: "The Great Cities",
      lots: [
        { id: "osaka", name: "Osaka" },
        { id: "tokyo", name: "Tokyo" },
      ],
    },
  ].map((g, i) => ({ ...g, color: COLORS[i] ?? "#888888" })),
  transit: [
    { id: "shin-osaka-station", name: "Shin-Osaka Station", shortName: "Shin-Osaka" },
    { id: "tokyo-station", name: "Tokyo Station" },
    { id: "nagoya-station", name: "Nagoya Station" },
    { id: "narita-airport", name: "Narita Airport" },
  ],
  utilities: [
    { id: "kurobe-dam", name: "Kurobe Dam" },
    { id: "lake-biwa-waterworks", name: "Lake Biwa Waterworks", shortName: "Biwa Water" },
  ],
  corners: { go: "Start", jail: "Jail", parking: "Onsen", goToJail: "Go To Jail" },
  deckA: { id: "omikuji", name: "Omikuji" },
  deckB: { id: "matsuri-fund", name: "Matsuri Fund", shortName: "Matsuri" },
  tax1: { name: "Income Tax", amount: 160 },
  tax2: { name: "Expressway Toll", shortName: "Toll", amount: 80 },
  // prettier-ignore
  labels: [
    "START", "AOM", "FES", "SEN", "TAX", "SHN", "MAT", "OMI", "OKY", "HIR",
    "JAIL", "NAH", "DAM", "NGS", "FUK", "TST", "HAK", "FES", "OTA", "SAP",
    "ONSEN", "NGN", "OMI", "KNZ", "NGY", "NST", "NIK", "KAM", "BIW", "YOK",
    null, "NAR", "KOB", "FES", "KYO", "NRT", "OMI", "OSA", "TOL", "TYO",
  ],
  decks: (at) => [
    {
      id: "omikuji",
      name: "Omikuji",
      cards: [
        card("to-nagoya", "Craving hitsumabushi. Advance to Nagoya.", {
          kind: "moveTo",
          tile: at("nagoya"),
          collectGo: true,
        }),
        card("to-sapporo", "Snow Festival week! Advance to Sapporo.", {
          kind: "moveTo",
          tile: at("sapporo"),
          collectGo: true,
        }),
        card("to-kyoto", "Cherry blossoms are out. Advance to Kyoto.", {
          kind: "moveTo",
          tile: at("kyoto"),
          collectGo: true,
        }),
        card("to-tokyo-station", "Catch the bullet train at Tokyo Station.", {
          kind: "moveTo",
          tile: at("tokyo-station"),
          collectGo: true,
        }),
        card(
          "nearest-station",
          "A typhoon grounds your flight! Go to the nearest station or airport. If it is owned, pay the owner twice the rent.",
          { kind: "moveToNearest", tileKind: "transit", rentMultiplier: 2 },
        ),
        card(
          "nearest-utility",
          "Earthquake safety inspection. Go to the nearest utility. If it is owned, roll and pay eight times the dice.",
          { kind: "moveToNearest", tileKind: "utility", fixedDiceMultiplier: 8 },
        ),
        card(
          "bullet-train",
          "The bullet train is on time to the second. Move forward four spaces.",
          {
            kind: "moveBy",
            steps: 4,
          },
        ),
        card("missed-stop", "You dozed off and missed your stop. Move back four spaces.", {
          kind: "moveBy",
          steps: -4,
        }),
        card("jaywalking", "Caught jaywalking at a busy crossing. Go directly to Jail.", {
          kind: "goToJail",
        }),
        card("omamori", "A lucky omamori charm. Keep this card to leave Jail for free.", {
          kind: "getOutOfJail",
        }),
        card("typhoon", "Typhoon season: pay 30 per house and 90 per hotel.", {
          kind: "repairs",
          perHouse: 30,
          perHotel: 90,
        }),
        card("daikichi", "Daikichi, great blessing! Collect 75.", { kind: "bank", amount: 75 }),
        card("fan-art", "Your anime fan art went viral. Collect 120.", {
          kind: "bank",
          amount: 120,
        }),
        card("last-train", "You missed the last train home. Taxi fare: pay 30.", {
          kind: "bank",
          amount: -30,
        }),
        card("umbrella", "Your new umbrella was left on the train. Pay 60.", {
          kind: "bank",
          amount: -60,
        }),
        card("karaoke", "Karaoke night is on you. Pay every player 25.", {
          kind: "eachPlayer",
          amount: -25,
        }),
      ],
    },
    {
      id: "matsuri-fund",
      name: "Matsuri Fund",
      cards: [
        card("to-start", "A fresh start. Advance to Start.", {
          kind: "moveTo",
          tile: 0,
          collectGo: true,
        }),
        card("transit-card", "Forgot your transit card. Go back two spaces.", {
          kind: "moveBy",
          steps: -2,
        }),
        card("hanko", "You stamped the wrong form with your hanko. Go directly to Jail.", {
          kind: "goToJail",
        }),
        card(
          "neighbours",
          "Your neighbours vouch for you. Keep this card to leave Jail for free.",
          {
            kind: "getOutOfJail",
          },
        ),
        card("bonus", "Your year-end bonus arrived. Collect 150.", { kind: "bank", amount: 150 }),
        card("otoshidama", "Otoshidama from your relatives. Collect 80.", {
          kind: "bank",
          amount: 80,
        }),
        card("tutoring", "Weekend tutoring classes. Collect 60.", { kind: "bank", amount: 60 }),
        card("manga", "You sold your old manga collection. Collect 40.", {
          kind: "bank",
          amount: 40,
        }),
        card("goldfish", "You won the goldfish-scooping game at the matsuri. Collect 30.", {
          kind: "bank",
          amount: 30,
        }),
        card("dentist", "Dentist bill. Pay 120.", { kind: "bank", amount: -120 }),
        card("wedding-gift", "Wedding gift envelope for a colleague. Pay 80.", {
          kind: "bank",
          amount: -80,
        }),
        card("recycling", "Fined for sorting the recycling wrong. Pay 40.", {
          kind: "bank",
          amount: -40,
        }),
        card("housewarming", "Housewarming party! Collect 20 from every player.", {
          kind: "eachPlayer",
          amount: 20,
        }),
        card("retrofit", "Earthquake retrofit: pay 35 per house and 120 per hotel.", {
          kind: "repairs",
          perHouse: 35,
          perHotel: 120,
        }),
      ],
    },
  ],
});

const dir = fileURLToPath(new URL("../src/games/estates/maps/", import.meta.url));
for (const map of [classic, pakistan, japan]) {
  writeFileSync(`${dir}${map.id}.json`, JSON.stringify(map, null, 2) + "\n");
  console.log(`Wrote ${map.id}.json`);
  for (const t of map.tiles) {
    if (t.kind === "property")
      console.log(`  ${t.name.padEnd(20)} ${String(t.price).padStart(4)}  ${t.rent.join(" / ")}`);
  }
}
