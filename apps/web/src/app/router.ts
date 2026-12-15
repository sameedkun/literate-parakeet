import { useSyncExternalStore } from "react";

/** A tiny client-side router: the URL path is the screen (docs/proposals/0002 §2). */
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

window.addEventListener("popstate", notify);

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
