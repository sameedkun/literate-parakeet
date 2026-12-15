import { useSyncExternalStore } from "react";
import { registerSW } from "virtual:pwa-register";

/**
 * The installable app (proposal 0002 §6): the service worker, its updates, and the browser's
 * install prompt. Imported first thing in main.tsx so `beforeinstallprompt` isn't missed.
 */

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface PwaState {
  /** A new version is downloaded and waits for a restart. */
  updateReady: boolean;
  /** How this browser installs the app: its own prompt, the iOS share sheet, or not at all. */
  install: "prompt" | "ios" | null;
}

const listeners = new Set<() => void>();
let installEvent: InstallPromptEvent | null = null;
let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null;

const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
const iosSafari = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

let state: PwaState = {
  updateReady: false,
  install: !standalone() && iosSafari() ? "ios" : null,
};

function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); // we offer it from Home instead of the browser's mini-bar
  installEvent = e as InstallPromptEvent;
  set({ install: "prompt" });
});
window.addEventListener("appinstalled", () => {
  installEvent = null;
  set({ install: null });
});

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  applyUpdate = registerSW({
    onNeedRefresh: () => set({ updateReady: true }),
  });
}

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** Shows the browser's install prompt (Chromium, Android). */
export async function promptInstall(): Promise<void> {
  const e = installEvent;
  if (!e) return;
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === "accepted") {
    installEvent = null;
    set({ install: null });
  }
}

/** Switches to the downloaded version (reloads the page). Only offered on Home and game over. */
export function restartToUpdate(): void {
  void applyUpdate?.(true);
}
