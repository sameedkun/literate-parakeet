import type { ComponentType } from "react";
import { Fuji, Minarets, Skyline, truckArtBorder, waveBorder } from "./art/Art";

/** Pieces, one per seat. */
export const PIECES = [
  "kite",
  "cup",
  "balloon",
  "plane",
  "crown",
  "anchor",
  "rocket",
  "star",
] as const;
export type Piece = (typeof PIECES)[number];

/**
 * Player colours, one per seat: saturated, distinct from each other, and none close to the
 * primary-action yellow. Every piece also has its own shape, so colour is never the only cue.
 */
export const PLAYER_COLORS = [
  "#ff3d7f",
  "#1e90ff",
  "#22c55e",
  "#ff8a00",
  "#8b5cf6",
  "#06b6d4",
  "#a0522d",
  "#475569",
];

const INK = "#1d1b4c";

function luminance(hex: string): number {
  const c = (hex.match(/\w\w/g) ?? [])
    .map((x) => parseInt(x, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
}

/** Ink or white, whichever reads better on a colour (for pieces drawn on an owner badge). */
export function inkOn(color: string): string {
  const l = luminance(color);
  return (l + 0.05) / (luminance(INK) + 0.05) >= 1.05 / (l + 0.05) ? INK : "#ffffff";
}

/** Token chosen for each player at setup (piece and colour index), by player id. */
let chosenTokens: Record<string, number> = {};

/** The game screen sets this from the game it shows. */
export function setTokens(tokens: Record<string, number>): void {
  chosenTokens = tokens;
}

export function seatIndex(
  players: readonly { id: string }[],
  id: string | null | undefined,
): number {
  const chosen = id ? chosenTokens[id] : undefined;
  return chosen ?? players.findIndex((p) => p.id === id);
}

export function playerColor(
  players: readonly { id: string }[],
  id: string | null | undefined,
): string {
  const i = seatIndex(players, id);
  return i < 0 ? "transparent" : (PLAYER_COLORS[i % PLAYER_COLORS.length] as string);
}

export function playerPiece(
  players: readonly { id: string }[],
  id: string | null | undefined,
): Piece {
  const i = seatIndex(players, id);
  return PIECES[(i < 0 ? 0 : i) % PIECES.length] as Piece;
}

/**
 * What a map may change (decision 0007): its frame, its centre art and its accents. The page and
 * the board surface stay the same on every map.
 */
export interface MapTheme {
  art: ComponentType<{ className?: string }>;
  /** CSS background for the board's frame, or null for the plain ink edge. */
  frame: string | null;
  /** Truck-art rosettes beside the logo. */
  rosettes: boolean;
  /** CSS variables: --accent (map name badge), --centre and --art-* (centre art), light mode. */
  vars: Record<string, string>;
  /** The same variables for dark mode (night versions: lit windows, deeper accents). */
  darkVars: Record<string, string>;
}

const THEMES: Record<string, MapTheme> = {
  classic: {
    art: Skyline,
    frame: null,
    rosettes: false,
    vars: {
      "--accent": "#b9ecd2",
      "--art-back": "#bfe9d4",
      "--art-front": "#93d9b6",
      "--art-window": "#ffffff",
      "--centre": "#e4f6ec",
    },
    darkVars: {
      "--centre": "#1d3a36",
      "--accent": "#1f5a43",
      "--art-back": "#22463e",
      "--art-front": "#2f6b58",
      "--art-window": "#f5d76e",
    },
  },
  pakistan: {
    art: Minarets,
    frame: truckArtBorder(26),
    rosettes: true,
    vars: {
      "--accent": "#ffd1dc",
      "--art-back": "#f6c7d2",
      "--art-front": "#e98fa4",
      "--art-window": "#fff4f6",
      "--centre": "#e4f6ec",
    },
    darkVars: {
      "--centre": "#2b1e40",
      "--accent": "#6b2a44",
      "--art-back": "#4a2442",
      "--art-front": "#8c3c5c",
      "--art-window": "#ffd98a",
    },
  },
  japan: {
    art: Fuji,
    frame: waveBorder(24),
    rosettes: false,
    vars: {
      "--accent": "#ffd6d6",
      "--art-back": "#b9cdea",
      "--art-front": "#e07a6a",
      "--art-window": "#ffffff",
      "--centre": "#e4f6ec",
    },
    darkVars: {
      "--centre": "#1a2442",
      "--accent": "#6e2c36",
      "--art-back": "#34507e",
      "--art-front": "#b0503f",
      "--art-window": "#e8eefc",
    },
  },
};

export function mapTheme(mapId: string): MapTheme {
  return THEMES[mapId] ?? (THEMES.classic as MapTheme);
}

/** A map's CSS variables for the colour mode in use. */
export function mapThemeVars(theme: MapTheme, mode: "light" | "dark"): Record<string, string> {
  return mode === "dark" ? theme.darkVars : theme.vars;
}

export const MAP_THEME_IDS = Object.keys(THEMES);
