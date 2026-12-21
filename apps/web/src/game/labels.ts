import type { estates } from "@game/engine";

/** The longest label a tile shows (the map schema allows 1–5 characters). */
export const LABEL_MAX = 5;

const CORNER_LABELS: Partial<Record<estates.TileDef["kind"], string>> = {
  go: "GO",
  jail: "JAIL",
  goToJail: "JAIL!",
};

/**
 * A tile's tiny label for boards too small for names (phones): the map's hand-picked `label`,
 * or one made from the name for maps without labels.
 */
export function tileLabel(tile: estates.TileDef): string {
  return tile.label ?? CORNER_LABELS[tile.kind] ?? defaultLabel(tile.shortName ?? tile.name);
}

/** The first word in capitals, cut to four letters when it is longer than five. */
export function defaultLabel(name: string): string {
  const first = name.split(/[\s\-–./]+/u).find((w) => w.length > 0) ?? "?";
  const word = first.toUpperCase();
  return [...word].length <= LABEL_MAX ? word : [...word].slice(0, 4).join("");
}
