import type { estates } from "@game/engine";

type Event = estates.EstatesEvent;

export type Speed = "relaxed" | "normal" | "fast" | "instant";

export const SPEED_FACTOR: Record<Speed, number> = {
  relaxed: 1.5,
  normal: 1,
  fast: 0.45,
  instant: 0,
};

/** One thing the screen shows, for `ms` milliseconds, before the next step. */
export type Step =
  /** A token passes over a tile on its way somewhere (the event itself lands it). */
  | { kind: "hop"; player: string; tile: number; ms: number }
  /** Apply an event to the display, with a visual effect while it lasts. */
  | { kind: "event"; event: Event; ms: number; fx: Fx | null }
  /** A player's choice is shown on the stage (the button they "pressed"). */
  | { kind: "decision"; actor: string; label: string; ms: number };

export type Fx =
  | { kind: "dice"; dice: [number, number]; speed?: estates.SpeedFace }
  | { kind: "card"; deck: string; text: string; player: string }
  | { kind: "money"; from: string; to: string; amount: number }
  | { kind: "tile"; tile: number }
  | { kind: "player"; player: string };

export interface StepOptions {
  boardSize: number;
  speed: Speed;
  reducedMotion: boolean;
}

/** Base durations (ms) at normal speed. */
const MS = {
  dice: 700,
  hop: 110,
  maxTravel: 1400,
  jump: 450,
  money: 520,
  card: 2200,
  tile: 320,
  player: 650,
  quiet: 120,
  decision: 480,
};

/**
 * Turns an action's events into animation steps. Pure, so it can be tested without a browser.
 * Tokens travel tile by tile (or jump, with reduced motion); dice tumble; money moves; cards show.
 */
export function stepsFor(events: readonly Event[], opts: StepOptions): Step[] {
  const k = SPEED_FACTOR[opts.speed];
  const t = (ms: number) => Math.round(ms * k);
  const steps: Step[] = [];
  for (const e of events) {
    switch (e.type) {
      case "diceRolled":
        steps.push({
          kind: "event",
          event: e,
          ms: t(opts.reducedMotion ? 250 : MS.dice),
          fx: dice(e),
        });
        break;
      case "moved": {
        if (e.via === "teleport" || opts.reducedMotion) {
          steps.push({ kind: "event", event: e, ms: t(MS.jump), fx: { kind: "tile", tile: e.to } });
          break;
        }
        const n = opts.boardSize;
        const dir = e.via === "forward" ? 1 : -1;
        const distance = dir === 1 ? (e.to - e.from + n) % n : (e.from - e.to + n) % n;
        const perHop = Math.min(MS.hop, MS.maxTravel / Math.max(1, distance));
        for (let i = 1; i < distance; i++) {
          steps.push({
            kind: "hop",
            player: e.player,
            tile: (e.from + dir * i + n) % n,
            ms: t(perHop),
          });
        }
        steps.push({
          kind: "event",
          event: e,
          ms: t(perHop + 160),
          fx: { kind: "tile", tile: e.to },
        });
        break;
      }
      case "transfer":
        steps.push({
          kind: "event",
          event: e,
          ms: e.amount > 0 ? t(MS.money) : 0,
          fx: { kind: "money", from: e.from, to: e.to, amount: e.amount },
        });
        break;
      case "cardDrawn":
        steps.push({
          kind: "event",
          event: e,
          ms: t(MS.card),
          fx: { kind: "card", deck: e.deck, text: e.text, player: e.player },
        });
        break;
      case "propertyAcquired":
      case "propertyReturned":
      case "buildingChanged":
      case "mortgageChanged":
        steps.push({ kind: "event", event: e, ms: t(MS.tile), fx: { kind: "tile", tile: e.tile } });
        break;
      case "jailed":
      case "releasedFromJail":
      case "resigned":
      case "bankrupt":
        steps.push({
          kind: "event",
          event: e,
          ms: t(MS.player),
          fx: { kind: "player", player: e.player },
        });
        break;
      default:
        steps.push({ kind: "event", event: e, ms: t(MS.quiet), fx: null });
    }
  }
  return steps;
}

export function decisionStep(actor: string, label: string, speed: Speed): Step {
  return { kind: "decision", actor, label, ms: Math.round(MS.decision * SPEED_FACTOR[speed]) };
}

function dice(e: Extract<Event, { type: "diceRolled" }>): Fx {
  return e.roll.speed === undefined
    ? { kind: "dice", dice: e.roll.dice }
    : { kind: "dice", dice: e.roll.dice, speed: e.roll.speed };
}
