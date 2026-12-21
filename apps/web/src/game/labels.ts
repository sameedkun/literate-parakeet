import type { estates } from "@game/engine";

/**
 * Made-up labels are three letters: at the 11 px minimum a phone tile fits three, not four.
 * (Maps may hand-pick up to five for corners, which are wider.)
 */
export const LABEL_MAX = 3;

const CORNER_LABELS: Partial<Record<estates.TileDef["kind"], string>> = {
  go: "START",
  jail: "JAIL",
  goToJail: "GO TO JAIL",
};

/**
 * A tile's tiny label for boards too small for names (phones): the map's hand-picked `label`,
 * or one made from the name for maps without labels.
 */
export function tileLabel(tile: estates.TileDef): string {
  return tile.label ?? CORNER_LABELS[tile.kind] ?? defaultLabel(tile.shortName ?? tile.name);
}

/** The first word's first three letters, in capitals. */
export function defaultLabel(name: string): string {
  const first = name.split(/[\s\-–./]+/u).find((w) => w.length > 0) ?? "?";
  return [...first.toUpperCase()].slice(0, LABEL_MAX).join("");
}
