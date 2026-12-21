import { useSyncExternalStore } from "react";
import type { Speed } from "../game/animation";
import type { SoundCategory } from "./sound";
import type { HandoverMode } from "../game/store";

/**
 * Settings (proposal 0002 §2, §4, §8): kept on this device in localStorage. Where storage is
 * blocked they still work for the session, falling back to the defaults on the next visit.
 */
export interface Settings {
  handover: HandoverMode;
  botSpeed: Speed;
  /** Single-key shortcuts (R roll, B buy…). Off for WCAG 2.1.4; Esc and Tab always work. */
  shortcuts: boolean;
  /** Colour mode; "system" follows prefers-color-scheme (applied by app/theme-mode.ts). */
  theme: "system" | "light" | "dark";
  /** "system" follows prefers-reduced-motion. */
  motion: "system" | "reduced";
  /** First-game hints: short tips the first time each kind of move comes up. */
  hints: boolean;
  /** Ids of the hints already shown (see game/hints.ts). */
  hintsSeen: string[];
  /** The install note on Home was dismissed. */
  installNudgeDismissed: boolean;
  /** Visits to Home, for the install note (shown from the second visit). */
  visits: number;
  /** A game has been started on this device (also earns the install note). */
  playedOnce: boolean;
  /** Master volume, 0 to 1. */
  soundVolume: number;
  /** The mute button in the game screen. */
  soundMuted: boolean;
  /** Sound categories turned off (app/sound.ts). */
  soundOff: SoundCategory[];
  /** Short vibrations on phones that support them (your turn, rent paid, jail). */
  haptics: boolean;
  /** Online: show quick reactions (others' floating emojis and the reaction buttons). */
  reactions: boolean;
  /** Online: a browser notification for your turn while the tab is in the background. */
  turnNotify: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  handover: "turnChanges",
  botSpeed: "normal",
  shortcuts: true,
  theme: "system",
  motion: "system",
  hints: true,
  hintsSeen: [],
  installNudgeDismissed: false,
  visits: 0,
  playedOnce: false,
  soundVolume: 0.7,
  soundMuted: false,
  soundOff: [],
  haptics: true,
  reactions: true,
  turnNotify: false,
};

const CATEGORIES: readonly SoundCategory[] = ["moves", "money", "events", "alerts", "chat", "ui"];

/** index.html reads `theme` from this key before the app loads, so keep the two in step. */
const KEY = "estates.settings";
const listeners = new Set<() => void>();

function read(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    return sanitize(typeof parsed === "object" && parsed ? parsed : {});
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Keeps only known keys with valid values, so an old or hand-edited entry can't break the app. */
export function sanitize(raw: Partial<Record<keyof Settings, unknown>>): Settings {
  const pick = <K extends keyof Settings>(key: K, ok: (v: unknown) => boolean): Settings[K] =>
    ok(raw[key]) ? (raw[key] as Settings[K]) : DEFAULT_SETTINGS[key];
  const oneOf = (values: readonly unknown[]) => (v: unknown) => values.includes(v);
  const bool = (v: unknown) => typeof v === "boolean";
  return {
    handover: pick("handover", oneOf(["turnChanges", "everyChange", "never"])),
    botSpeed: pick("botSpeed", oneOf(["relaxed", "normal", "fast", "instant"])),
    shortcuts: pick("shortcuts", bool),
    theme: pick("theme", oneOf(["system", "light", "dark"])),
    motion: pick("motion", oneOf(["system", "reduced"])),
    hints: pick("hints", bool),
    hintsSeen: pick(
      "hintsSeen",
      (v) => Array.isArray(v) && v.every((x) => typeof x === "string") && v.length < 50,
    ),
    installNudgeDismissed: pick("installNudgeDismissed", bool),
    visits: pick("visits", (v) => typeof v === "number" && Number.isInteger(v) && v >= 0),
    playedOnce: pick("playedOnce", bool),
    soundVolume: pick("soundVolume", (v) => typeof v === "number" && v >= 0 && v <= 1),
    soundMuted: pick("soundMuted", bool),
    soundOff: pick(
      "soundOff",
      (v) => Array.isArray(v) && v.every((c) => CATEGORIES.includes(c as SoundCategory)),
    ),
    haptics: pick("haptics", bool),
    reactions: pick("reactions", bool),
    turnNotify: pick("turnNotify", bool),
  };
}

let current: Settings = read();

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Storage blocked: the change still applies until the page closes.
  }
  for (const l of listeners) l();
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribeSettings, () => current);
}
