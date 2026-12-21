import { useSyncExternalStore } from "react";
import { getSettings, subscribeSettings, type Settings } from "./settings";

/**
 * Light / Dark / System colour mode. The chosen mode is set as data-theme on <html>, which
 * switches the design tokens (styles/tokens.css). index.html sets it before the first paint
 * from the saved setting, so a dark page never flashes light; this module keeps it in step
 * with the setting and, on "System", with the device.
 */
export type ColorMode = "light" | "dark";

/** Browser chrome colour (status bar on phones): the page colour of each mode. */
export const THEME_COLORS: Record<ColorMode, string> = { light: "#d3ecfb", dark: "#121130" };

export function resolveColorMode(choice: Settings["theme"], systemDark: boolean): ColorMode {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

const QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();
let mode: ColorMode = "light";

function media(): MediaQueryList | null {
  return typeof window !== "undefined" && window.matchMedia ? window.matchMedia(QUERY) : null;
}

function apply(): void {
  const next = resolveColorMode(getSettings().theme, media()?.matches ?? false);
  if (next === mode && document.documentElement.dataset.theme === next) return;
  mode = next;
  document.documentElement.dataset.theme = next;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[next]);
  for (const l of listeners) l();
}

if (typeof document !== "undefined") {
  apply();
  subscribeSettings(apply);
  media()?.addEventListener("change", apply);
}

export function getColorMode(): ColorMode {
  return mode;
}

/** The mode in use now, for the few colours set from code (map themes). */
export function useColorMode(): ColorMode {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => mode,
  );
}
