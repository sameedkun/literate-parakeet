import type { estates } from "@game/engine";
import { useEffect, useRef } from "react";
import { buzz } from "../app/haptics";
import { getSettings } from "../app/settings";
import { play } from "../app/sound";
import { playerName } from "../game/format";
import type { Snapshot } from "../game/store";

/**
 * "Your turn" alerts for online games: a short chime, the tab title flashing while the tab is in
 * the background, and (if allowed in Settings and by the browser) a notification. The chime is
 * synthesized with Web Audio, so it needs no file and works offline.
 */

let flashTimer: ReturnType<typeof setInterval> | null = null;
let restoreTitle: string | null = null;

function onLookedAt(): void {
  if (document.visibilityState === "visible" && document.hasFocus()) stopFlash();
}

/** Flashes the tab title until the tab is looked at again. */
export function flashTitle(text: string): void {
  stopFlash();
  restoreTitle = document.title;
  let on = false;
  flashTimer = setInterval(() => {
    on = !on;
    document.title = on ? `● ${text}` : (restoreTitle ?? document.title);
  }, 1000);
  document.title = `● ${text}`;
  on = true;
  window.addEventListener("focus", onLookedAt);
  document.addEventListener("visibilitychange", onLookedAt);
}

export function stopFlash(): void {
  window.removeEventListener("focus", onLookedAt);
  document.removeEventListener("visibilitychange", onLookedAt);
  if (flashTimer !== null) clearInterval(flashTimer);
  flashTimer = null;
  if (restoreTitle !== null) document.title = restoreTitle;
  restoreTitle = null;
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

/** Asks the browser for permission; true if notifications may be shown. */
export async function askNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  return (await Notification.requestPermission()) === "granted";
}

function notify(text: string, body: string): void {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  try {
    const n = new Notification(text, { body, tag: "your-turn", icon: "/icon-192.png" });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Some mobile browsers only allow notifications from a service worker: the title still flashes.
  }
}

/**
 * What the game wants from `you` now, as a key that changes only when something new needs them
 * (so one turn chimes once, not after each of their own moves), and the words for it.
 */
export function alertFor(
  snap: Pick<Snapshot, "human" | "animating" | "committed">,
  you: string | null,
): { key: string; text: string } | null {
  const human = snap.human;
  if (!you || !human || human.actor !== you || snap.animating) return null;
  const s: estates.EstatesState = snap.committed;
  const offer = human.legal.some((l) => l.type === "acceptTrade")
    ? s.trades.find((t) => t.to === you)
    : undefined;
  if (offer)
    return {
      key: `trade:${offer.id}`,
      text: `${playerName(s, offer.from)} sent you a trade offer`,
    };
  const phase = s.turn.phase.kind;
  if (s.turn.player === you) return { key: `turn:${s.round}:${you}`, text: "Your turn" };
  return {
    key: `other:${s.round}:${s.turn.player}:${phase}`,
    text: phase === "auction" ? "Your bid" : "Your move",
  };
}

/** Plays the alerts when something new needs this player. */
export function useTurnAlerts(snap: Snapshot, you: string | null, room: string): void {
  const last = useRef<string | null>(null);
  const alert = alertFor(snap, you);
  const key = alert?.key ?? null;
  const text = alert?.text ?? "";
  useEffect(() => {
    if (!key || key === last.current) return;
    last.current = key;
    const settings = getSettings();
    // The chime is the "alerts" sound (Settings → Sound), with a buzz on phones.
    play(key.startsWith("trade:") ? "offer" : "turn");
    buzz("turn");
    const away = document.visibilityState !== "visible" || !document.hasFocus();
    if (away) {
      flashTitle(text);
      if (settings.turnNotify && document.visibilityState !== "visible")
        notify(text, `Room ${room}`);
    }
  }, [key, text, room]);
  useEffect(() => stopFlash, []);
}
