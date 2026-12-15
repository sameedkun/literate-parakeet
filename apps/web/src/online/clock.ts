/**
 * Countdowns for the server's deadlines (proposal 0004 §5). The room state gives each running
 * clock's end time on the server's clock; the offset from the welcome and snapshots turns that
 * into time left on this device.
 */
import type { ClockInfo } from "@game/server/protocol";
import { useEffect, useState } from "react";

/** Milliseconds left on a clock (never negative). Paused clocks keep their remaining time. */
export function msLeft(clock: ClockInfo, offset: number, now: number): number {
  if (clock.endsAt === 0) return Math.max(0, clock.remainingMs);
  return Math.max(0, clock.endsAt - (now + offset));
}

/** "0:42", "12:05", "1:02:00". */
export function formatLeft(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

const KIND_WORDS: Record<string, string> = {
  turn: "for this turn",
  bid: "to bid",
  tradeResponse: "to answer the offer",
  debt: "to pay the debt",
  choice: "to choose",
};

/** "0:42 left to bid". */
export function clockText(clock: ClockInfo, ms: number): string {
  return `${formatLeft(ms)} left ${KIND_WORDS[clock.kind] ?? ""}`.trim();
}

/** The clock that runs out first among those waiting on `actor`. */
export function soonest(
  clocks: readonly ClockInfo[],
  actor: string,
  offset: number,
  now: number,
): { clock: ClockInfo; ms: number } | null {
  let best: { clock: ClockInfo; ms: number } | null = null;
  for (const c of clocks) {
    if (c.actor !== actor) continue;
    const ms = msLeft(c, offset, now);
    if (!best || ms < best.ms) best = { clock: c, ms };
  }
  return best;
}

/** The current time, updated every `ms` while `active`. */
export function useNow(ms = 500, active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms, active]);
  return now;
}
