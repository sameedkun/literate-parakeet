import { useSyncExternalStore } from "react";
import { BUILD_INFO } from "./version";
import notes from "./whats-new.json";

/**
 * "What's new in vX.Y": shown once on Home after an update. The text is in whats-new.json, written
 * for players from the changelog, one entry per minor version (patch releases have none).
 *
 * Imported early in main.tsx: it tells a returning player from a new one by what earlier visits
 * left in localStorage, before this visit writes anything.
 */
export const NOTES: Readonly<Record<string, readonly string[]>> = notes;

const KEY = "estates.seenVersion";
/** Every key the app keeps in localStorage starts with this. */
const APP_KEYS = "estates.";

const parts = (version: string) => version.split(".").map((n) => Number.parseInt(n, 10) || 0);

/** "0.5.2" → "0.5": the version players see news about. */
export const minorOf = (version: string) => parts(version).slice(0, 2).join(".");

function isNewerMinor(a: string, b: string): boolean {
  const [aMajor = 0, aMinor = 0] = parts(a);
  const [bMajor = 0, bMinor = 0] = parts(b);
  return aMajor !== bMajor ? aMajor > bMajor : aMinor > bMinor;
}

/**
 * Whether to show the news. `seen` is the version last seen here: null for new players, and for
 * those who played before versions existed (`returning`).
 */
export function hasNews(version: string, seen: string | null, returning: boolean): boolean {
  if (!NOTES[minorOf(version)]) return false;
  return seen === null ? returning : isNewerMinor(version, seen);
}

function remember() {
  try {
    window.localStorage.setItem(KEY, BUILD_INFO.version);
  } catch {
    // Storage blocked: nothing was shown either (see `start`).
  }
}

function start(): boolean {
  try {
    const seen = window.localStorage.getItem(KEY);
    const returning = Object.keys(window.localStorage).some((k) => k.startsWith(APP_KEYS));
    if (seen === null && !returning) remember();
    return hasNews(BUILD_INFO.version, seen, returning);
  } catch {
    return false; // it could never be remembered, so it would show on every visit
  }
}

const listeners = new Set<() => void>();
let unseen = typeof window !== "undefined" && start();

export function markNewsSeen(): void {
  if (!unseen) return;
  remember();
  unseen = false;
  for (const l of listeners) l();
}

export function useUnseenNews(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => unseen,
  );
}
