import { getSettings } from "./settings";

/**
 * Short vibrations on phones that support them (Android browsers; iPhones' Safari has no
 * vibration API, so nothing happens there). Off in Settings turns them off.
 */
export type Haptic = "turn" | "rent" | "jail";

const PATTERNS: Record<Haptic, number | number[]> = {
  turn: [30, 60, 30],
  rent: 40,
  jail: [80, 40, 80],
};

export function hapticsSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

export function buzz(kind: Haptic): void {
  if (!getSettings().haptics || !hapticsSupported()) return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    // Some browsers refuse vibration without a recent tap: nothing to do.
  }
}
