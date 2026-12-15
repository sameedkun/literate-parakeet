import { useSyncExternalStore } from "react";

/** A tiny client-side router: the URL path is the screen (docs/proposals/0002 §2). */
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

/**
 * A screen that must not be left by the browser's Back button without asking (an unsaved game).
 * `onBlocked` gets the path the user tried to go to; the URL stays on the guarded screen.
 */
interface LeaveGuard {
  path: string;
  onBlocked: (to: string) => void;
}
let guard: LeaveGuard | null = null;

export function setLeaveGuard(next: LeaveGuard | null): void {
  guard = next;
}

window.addEventListener("popstate", () => {
  const here = window.location.pathname + window.location.search;
  if (guard && here !== guard.path) {
    // Stay on the guarded screen (pushing it back), and let it ask.
    window.history.pushState(null, "", guard.path);
    guard.onBlocked(here);
    return;
  }
  notify();
});

export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  if (opts.replace) window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  notify();
}

/** The current path without a trailing slash ("/" stays "/"). */
export function usePath(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => window.location.pathname.replace(/(.)\/+$/, "$1"),
  );
}
