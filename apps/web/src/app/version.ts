import { useSyncExternalStore } from "react";
import type { BuildInfo } from "../../../../scripts/build-info";
import { serverUrl } from "../online/server-url";
import { activateNewWorker } from "./new-worker";

/**
 * Which build this is, and whether the game server runs a different one. The web app and the
 * server are released together, so after a deploy an app that stayed open (or an installed app
 * still on its cached copy) is older than the server it plays on.
 */

/** Set at build time by vite.config.ts from the root package.json and the commit. */
declare const __BUILD_INFO__: BuildInfo;
export const BUILD_INFO: BuildInfo = __BUILD_INFO__;
export const VERSION_LABEL = `WayPlay v${BUILD_INFO.version} · ${BUILD_INFO.commit}`;

export interface MismatchState {
  /** The server runs another version than this app. */
  outdated: boolean;
  reload: "idle" | "working" | /** The new web app isn't served yet (mid-deploy). */ "notReady";
}

const NONE: MismatchState = { outdated: false, reload: "idle" };
const listeners = new Set<() => void>();
let state = NONE;

function set(next: MismatchState) {
  state = next;
  for (const l of listeners) l();
}

/** The version in a /health or /version.json answer; null if it has none (older server, a page). */
export function versionIn(body: unknown): string | null {
  const version = typeof body === "object" && body ? (body as Partial<BuildInfo>).version : null;
  return typeof version === "string" && version ? version : null;
}

async function fetchVersion(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return res.ok ? versionIn(await res.json()) : null;
  } catch {
    return null; // offline, mid-restart, or a host without a game server (PR previews)
  }
}

/**
 * Compares this app with the game server: on Play online, and each time a room is joined, rejoined
 * or refused. A server that doesn't say its version changes nothing. Off in development, where
 * the two are restarted separately.
 */
export async function checkServerVersion(): Promise<void> {
  if (import.meta.env.DEV) return;
  const url = `${serverUrl().replace(/^ws/, "http").replace(/\/+$/, "")}/health`;
  const server = await fetchVersion(url);
  if (server === null) return;
  const outdated = server !== BUILD_INFO.version;
  if (outdated !== state.outdated) set({ ...NONE, outdated });
}

/**
 * Loads the version the web host serves now. While that is still this one (the server restarted
 * first), it says so instead of reloading into the same app again.
 */
export async function reloadToNewVersion(): Promise<void> {
  if (state.reload === "working") return;
  set({ ...state, reload: "working" });
  const served = await fetchVersion("/version.json");
  if (served === null || served === BUILD_INFO.version) {
    set({ ...state, reload: "notReady" });
    return;
  }
  await activateNewWorker();
  window.location.reload();
}

/** Hides the prompt until the next check. */
export function dismissMismatch(): void {
  set(NONE);
}

export function useVersionMismatch(): MismatchState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
