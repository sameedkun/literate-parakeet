import { estates } from "@game/engine";
import { money, playerName, tileName } from "./format";

type State = estates.EstatesState;
type Bundle = estates.TradeBundle;

export const EMPTY_BUNDLE: Bundle = { cash: 0, tiles: [], jailCards: [] };

export function isEmptyBundle(b: Bundle): boolean {
  return b.cash === 0 && b.tiles.length === 0 && b.jailCards.length === 0;
}

/** One lot a player could put into a trade. `blocked` says why it can't go in, if it can't. */
export interface TradeTile {
  tile: number;
  name: string;
  /** Colour group name, or "Station"/"Utility". */
  group: string;
  color: string;
  mortgaged: boolean;
  blocked: string | null;
}

/**
 * Everything `owner` holds that a trade could include, in board order. Lots in a set with
 * buildings are listed but blocked (the engine refuses them), with the reason in plain words.
 */
export function tradeTiles(s: State, owner: string): TradeTile[] {
  const map = s.config.map;
  return Object.entries(s.properties)
    .filter(([, ps]) => ps.owner === owner)
    .map(([key, ps]) => {
      const tile = Number(key);
      const t = map.tiles[tile];
      const group = t?.kind === "property" ? map.groups.find((g) => g.id === t.group) : undefined;
      const built =
        t?.kind === "property" &&
        estates.groupTileIndices(map, t.group).some((i) => (s.properties[i]?.buildings ?? 0) > 0);
      return {
        tile,
        name: tileName(s, tile),
        group: group?.name ?? (t?.kind === "transit" ? "Station" : "Utility"),
        color: group?.color ?? "var(--corner)",
        mortgaged: ps.mortgaged,
        blocked: built ? `Sell the ${group?.name ?? ""} buildings first` : null,
      };
    })
    .sort((a, b) => a.tile - b.tile);
}

/** Plain words for a bundle: "Mill Lane, North Station and $120". */
export function bundleText(s: State, b: Bundle): string {
  const parts = [
    ...b.tiles.map((t) => tileName(s, t)),
    ...b.jailCards.map(() => "a jail card"),
    ...(b.cash > 0 ? [money(s, b.cash)] : []),
  ];
  if (parts.length === 0) return "nothing";
  if (parts.length === 1) return parts[0] as string;
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

export interface TradeNote {
  tone: "good" | "warn" | "info";
  text: string;
}

/** Groups that `owner` would complete by also owning `extra` (and that they don't own yet). */
function completedGroups(s: State, owner: string, extra: number[], losing: number[]): string[] {
  const map = s.config.map;
  const names: string[] = [];
  for (const g of map.groups) {
    const tiles = estates.groupTileIndices(map, g.id);
    if (!tiles.some((i) => extra.includes(i))) continue;
    const ownsAll = tiles.every(
      (i) => extra.includes(i) || (s.properties[i]?.owner === owner && !losing.includes(i)),
    );
    if (ownsAll) names.push(g.name);
  }
  return names;
}

/**
 * What a trade does, from `me`'s side: sets it completes for either player and mortgage interest
 * due on receiving mortgaged lots (proposal 0002 §3, "what it does for them").
 */
export function tradeNotes(
  s: State,
  me: string,
  partner: string,
  give: Bundle,
  receive: Bundle,
): TradeNote[] {
  const notes: TradeNote[] = [];
  for (const g of completedGroups(s, me, receive.tiles, give.tiles))
    notes.push({ tone: "good", text: `Completes your ${g} set` });
  for (const g of completedGroups(s, partner, give.tiles, receive.tiles))
    notes.push({ tone: "warn", text: `Completes ${playerName(s, partner)}'s ${g} set` });
  const interest = estates.transferInterest(s, receive.tiles);
  if (interest > 0)
    notes.push({
      tone: "info",
      text: `Mortgaged: you pay ${money(s, interest)} interest on receiving it`,
    });
  const theirInterest = estates.transferInterest(s, give.tiles);
  if (theirInterest > 0)
    notes.push({
      tone: "info",
      text: `${playerName(s, partner)} pays ${money(s, theirInterest)} interest on the mortgaged lots`,
    });
  return notes;
}

/** Refusals for a trade the player is putting together, in plain words. */
export function tradeProblem(code: string | null): string | null {
  switch (code) {
    case null:
      return null;
    case "INSUFFICIENT_FUNDS":
      return "Not enough cash on one side for this trade and its mortgage interest.";
    case "HAS_BUILDINGS":
      return "Sell the set's buildings before trading its lots.";
    case "TRADE_LIMIT":
      return "No more offers this turn.";
    case "WRONG_PHASE":
      return "Trades can't be offered right now.";
    case "TRADE_STALE":
    case "TRADE_NOT_FOUND":
      return "That offer is no longer open.";
    default:
      return "That trade isn't possible.";
  }
}

/** One thing in a trade bundle, for lists: a lot (with its colour), a jail card, or cash. */
export interface BundleItem {
  key: string;
  label: string;
  /** Colour group name, "Station", "Utility", "Jail card" or "Cash". */
  meta: string;
  color: string;
  kind: "tile" | "card" | "cash";
  mortgaged: boolean;
}

export function bundleItems(s: State, b: Bundle): BundleItem[] {
  const map = s.config.map;
  const tiles = [...b.tiles]
    .sort((x, y) => x - y)
    .map((tile): BundleItem => {
      const t = map.tiles[tile];
      const group = t?.kind === "property" ? map.groups.find((g) => g.id === t.group) : undefined;
      return {
        key: `t${tile}`,
        label: tileName(s, tile),
        meta: group?.name ?? (t?.kind === "transit" ? "Station" : "Utility"),
        color: group?.color ?? "var(--corner)",
        kind: "tile",
        mortgaged: s.properties[tile]?.mortgaged ?? false,
      };
    });
  const cards = b.jailCards.map((c): BundleItem => ({
    key: `c${c.deck}:${c.card}`,
    label: "Jail card",
    meta: "Get out of jail",
    color: "var(--accent)",
    kind: "card",
    mortgaged: false,
  }));
  const cash: BundleItem[] =
    b.cash > 0
      ? [
          {
            key: "cash",
            label: money(s, b.cash),
            meta: "Cash",
            color: "var(--money-in)",
            kind: "cash",
            mortgaged: false,
          },
        ]
      : [];
  return [...tiles, ...cards, ...cash];
}
