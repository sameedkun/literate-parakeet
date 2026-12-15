import type { estates } from "@game/engine";

type Board = Pick<estates.EstatesState, "config" | "players">;

const grouping = new Intl.NumberFormat("en-US");

export function money(state: Pick<estates.EstatesState, "config">, amount: number): string {
  const { symbol, position } = state.config.map.currency;
  const n = grouping.format(Math.abs(amount));
  const sign = amount < 0 ? "−" : "";
  return position === "prefix" ? `${sign}${symbol}${n}` : `${sign}${n} ${symbol}`;
}

export function tileName(state: Pick<estates.EstatesState, "config">, tile: number): string {
  return state.config.map.tiles[tile]?.name ?? `tile ${tile}`;
}

export function playerName(state: Board, id: string): string {
  return state.players.find((p) => p.id === id)?.name ?? id;
}

/** Name of a money party: a player, the bank, or the Free Parking pot (named after its tile). */
export function partyName(state: Board, party: string): string {
  if (party === "bank") return "the bank";
  if (party === "pot") {
    const fp = state.config.map.tiles.find((t) => t.kind === "freeParking");
    return fp ? `the ${fp.name} pot` : "the pot";
  }
  return playerName(state, party);
}

export function deckName(state: Pick<estates.EstatesState, "config">, deck: string): string {
  return state.config.map.decks.find((d) => d.id === deck)?.name ?? deck;
}
