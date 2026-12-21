import { useSyncExternalStore } from "react";
import { getSettings, subscribeSettings, type Settings } from "./settings";

/**
 * Sound effects, all synthesized with Web Audio: no audio files, nothing to download, works
 * offline, and no licences to track (docs/sounds.md). Each sound is a short recipe of oscillators
 * and filtered noise.
 *
 * Browsers only allow audio after the person has tapped or pressed a key on the page. Until then
 * the sound is "locked": nothing plays (and nothing is queued to burst out later), and the mute
 * button shows it as off until the first tap.
 */

export type SoundCategory = "moves" | "money" | "events" | "alerts" | "chat" | "ui";

export const SOUND_CATEGORIES: { id: SoundCategory; label: string; hint: string }[] = [
  { id: "moves", label: "Dice and moves", hint: "Rolling, pieces stepping, doubles." },
  { id: "money", label: "Money", hint: "Buying, rent, salary, taxes, building, mortgages." },
  { id: "events", label: "Cards and events", hint: "Cards, jail, auctions, bankruptcy, winning." },
  { id: "alerts", label: "Alerts", hint: "Your turn and trade offers." },
  { id: "chat", label: "Chat and reactions", hint: "New messages and emoji reactions." },
  { id: "ui", label: "Button clicks", hint: "A soft tick on every button." },
];

export type SoundName =
  | "dice"
  | "step"
  | "doubles"
  | "buy"
  | "sold"
  | "rent"
  | "pay"
  | "salary"
  | "jail"
  | "freed"
  | "card"
  | "build"
  | "hotel"
  | "sell"
  | "mortgage"
  | "unmortgage"
  | "returned"
  | "deal"
  | "bankrupt"
  | "win"
  | "turn"
  | "offer"
  | "chat"
  | "reaction"
  | "click";

export const SOUND_CATEGORY: Record<SoundName, SoundCategory> = {
  dice: "moves",
  step: "moves",
  doubles: "moves",
  buy: "money",
  sold: "events",
  rent: "money",
  pay: "money",
  salary: "money",
  jail: "events",
  freed: "events",
  card: "events",
  build: "money",
  hotel: "money",
  sell: "money",
  mortgage: "money",
  unmortgage: "money",
  returned: "events",
  deal: "money",
  bankrupt: "events",
  win: "events",
  turn: "alerts",
  offer: "alerts",
  chat: "chat",
  reaction: "chat",
  click: "ui",
};

/** Whether a sound may play under these settings (ignores whether the browser allows audio). */
export function soundAllowed(settings: Settings, name: SoundName): boolean {
  return (
    !settings.soundMuted &&
    settings.soundVolume > 0 &&
    !settings.soundOff.includes(SOUND_CATEGORY[name])
  );
}

// --- Audio context and unlock -------------------------------------------------------------------

export type AudioState = "unsupported" | "locked" | "ready";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let state: AudioState = "locked";
const listeners = new Set<() => void>();

function setState(next: AudioState): void {
  if (state === next) return;
  state = next;
  for (const l of listeners) l();
}

function contextClass(): typeof AudioContext | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

/** Master volume: the slider is perceptual, so square it. */
function gainFor(settings: Settings): number {
  return settings.soundVolume * settings.soundVolume * 0.9;
}

/** Creates or resumes the audio context; call from a tap or key press. */
export function unlockAudio(): void {
  const Ctx = contextClass();
  if (!Ctx) return setState("unsupported");
  try {
    if (!ctx) {
      ctx = new Ctx();
      master = ctx.createGain();
      master.gain.value = gainFor(getSettings());
      master.connect(ctx.destination);
      ctx.onstatechange = () => setState(ctx?.state === "running" ? "ready" : "locked");
    }
    if (ctx.state === "running") setState("ready");
    else void ctx.resume().then(() => setState(ctx?.state === "running" ? "ready" : "locked"));
  } catch {
    setState("unsupported");
  }
}

let installed = false;

/** Unlocks audio on the first tap or key press anywhere (call once at start-up). */
export function installAudioUnlock(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  if (!contextClass()) {
    state = "unsupported";
    return;
  }
  const onGesture = () => {
    unlockAudio();
    if (state === "ready" || state === "unsupported") {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
    }
  };
  window.addEventListener("pointerdown", onGesture, true);
  window.addEventListener("keydown", onGesture, true);
  subscribeSettings(() => {
    if (master && ctx) master.gain.setTargetAtTime(gainFor(getSettings()), ctx.currentTime, 0.02);
  });
  // Button clicks: one soft tick for any button, anywhere in the app.
  window.addEventListener(
    "click",
    (e) => {
      const el =
        e.target instanceof Element ? e.target.closest("button, [role=radio], label") : null;
      if (el && !(el as HTMLButtonElement).disabled && !el.closest("[data-no-click-sound]")) {
        play("click");
      }
    },
    true,
  );
}

export function getAudioState(): AudioState {
  return state;
}

export function useAudioState(): AudioState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

// --- Playing ------------------------------------------------------------------------------------

/** The last time each sound started, so rapid repeats (steps at Fast speed) don't pile up. */
const lastPlayed = new Map<SoundName, number>();
const MIN_GAP: Partial<Record<SoundName, number>> = { step: 0.06, click: 0.04, rent: 0.15 };

/** Plays a sound if the settings allow it and audio is unlocked; otherwise does nothing. */
export function play(name: SoundName): void {
  if (!ctx || !master || ctx.state !== "running") return;
  if (!soundAllowed(getSettings(), name)) return;
  const now = ctx.currentTime;
  const last = lastPlayed.get(name);
  if (last !== undefined && now - last < (MIN_GAP[name] ?? 0.03)) return;
  lastPlayed.set(name, now);
  try {
    RECIPES[name](new Voice(ctx, master, now + 0.01));
  } catch {
    // A sound failing must never affect the game.
  }
}

// --- Synthesis ----------------------------------------------------------------------------------

let noiseBuffer: AudioBuffer | null = null;

/** Helpers that schedule notes and noise bursts from a start time `t0`. */
class Voice {
  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    readonly t0: number,
  ) {}

  /** A note: `at` seconds after t0, lasting `dur`, optionally gliding to `to` Hz. */
  tone(
    freq: number,
    at: number,
    dur: number,
    opts: { type?: OscillatorType; gain?: number; to?: number; attack?: number } = {},
  ): void {
    const t = this.t0 + at;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = opts.type ?? "sine";
    osc.frequency.setValueAtTime(freq, t);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    this.envelope(g, t, dur, opts.gain ?? 0.3, opts.attack ?? 0.005);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** A burst of filtered noise (rattles, thuds, whooshes). */
  noise(
    at: number,
    dur: number,
    opts: {
      freq?: number;
      to?: number;
      q?: number;
      type?: BiquadFilterType;
      gain?: number;
      attack?: number;
    } = {},
  ): void {
    const t = this.t0 + at;
    noiseBuffer ??= makeNoise(this.ctx);
    const src = this.ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.type ?? "bandpass";
    filter.frequency.setValueAtTime(opts.freq ?? 2000, t);
    if (opts.to) filter.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    filter.Q.value = opts.q ?? 1;
    const g = this.ctx.createGain();
    this.envelope(g, t, dur, opts.gain ?? 0.3, opts.attack ?? 0.002);
    src.connect(filter).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private envelope(g: GainNode, t: number, dur: number, peak: number, attack: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
}

function makeNoise(c: AudioContext): AudioBuffer {
  const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** A bright coin "ting". */
function coin(v: Voice, at: number, gain = 0.16, pitch = 1): void {
  v.tone(1975 * pitch, at, 0.12, { type: "square", gain: gain * 0.35 });
  v.tone(2637 * pitch, at + 0.05, 0.3, { type: "sine", gain });
}

/** Notes of a major arpeggio from `base` Hz. */
function arpeggio(v: Voice, base: number, steps: number[], gap: number, gain = 0.2): void {
  steps.forEach((semi, i) =>
    v.tone(base * 2 ** (semi / 12), i * gap, 0.25, { type: "triangle", gain }),
  );
}

const RECIPES: Record<SoundName, (v: Voice) => void> = {
  // Dice rattling in a hand, then landing.
  dice: (v) => {
    for (let i = 0; i < 6; i++) {
      v.noise(i * 0.045 + Math.random() * 0.01, 0.04, { freq: 2500 + i * 300, q: 4, gain: 0.25 });
    }
    v.noise(0.3, 0.07, { freq: 900, q: 3, gain: 0.35 });
    v.noise(0.37, 0.06, { freq: 1200, q: 3, gain: 0.25 });
  },
  // A light wooden tap per tile.
  step: (v) => {
    v.tone(820 + Math.random() * 60, 0, 0.06, { type: "triangle", gain: 0.12 });
    v.noise(0, 0.02, { freq: 3000, q: 2, gain: 0.05 });
  },
  doubles: (v) => {
    arpeggio(v, 784, [0, 4, 7, 12], 0.06, 0.16);
    v.noise(0.05, 0.4, { freq: 7000, type: "highpass", gain: 0.06 });
  },
  // Cha-ching: a register's two bells and the drawer.
  buy: (v) => {
    v.noise(0, 0.08, { freq: 1500, q: 2, gain: 0.2 });
    coin(v, 0.06, 0.18);
    coin(v, 0.16, 0.16, 1.26);
  },
  // Gavel: two wooden knocks, then a bright "sold".
  sold: (v) => {
    for (const at of [0, 0.18]) {
      v.tone(180, at, 0.12, { type: "triangle", gain: 0.45, to: 120 });
      v.noise(at, 0.05, { freq: 1200, q: 2, gain: 0.3 });
    }
    arpeggio(v, 659, [0, 7], 0.08, 0.14);
  },
  // Several coins changing hands.
  rent: (v) => {
    for (let i = 0; i < 4; i++) coin(v, i * 0.07, 0.11, 1 + (i % 2) * 0.12);
  },
  // Coins dropping away: paying the bank.
  pay: (v) => {
    coin(v, 0, 0.12, 1.1);
    coin(v, 0.09, 0.1, 0.85);
    v.tone(400, 0.05, 0.25, { type: "sine", gain: 0.08, to: 220 });
  },
  // Salary: a quick rising run and a shimmer.
  salary: (v) => {
    arpeggio(v, 523, [0, 4, 7, 12, 16], 0.05, 0.14);
    coin(v, 0.25, 0.12, 1.2);
  },
  // Cell door: a low metallic clang with a rattle.
  jail: (v) => {
    v.tone(110, 0, 0.6, { type: "sawtooth", gain: 0.18, to: 70 });
    v.tone(331, 0, 0.5, { type: "square", gain: 0.05, to: 300 });
    v.noise(0, 0.2, { freq: 600, q: 6, gain: 0.35 });
    v.noise(0.14, 0.12, { freq: 1800, q: 8, gain: 0.15 });
  },
  // A key turning, then a lift.
  freed: (v) => {
    v.noise(0, 0.03, { freq: 3500, q: 6, gain: 0.2 });
    v.noise(0.07, 0.03, { freq: 2800, q: 6, gain: 0.2 });
    arpeggio(v, 523, [0, 7, 12], 0.07, 0.15);
  },
  // A card flipping over: a short swish.
  card: (v) => {
    v.noise(0, 0.18, { freq: 900, to: 4500, q: 1.2, gain: 0.25, attack: 0.03 });
    v.tone(880, 0.16, 0.18, { type: "sine", gain: 0.08 });
  },
  // A house popping into place.
  build: (v) => {
    v.tone(300, 0, 0.12, { type: "sine", gain: 0.3, to: 600 });
    v.noise(0, 0.03, { freq: 2000, q: 2, gain: 0.12 });
  },
  hotel: (v) => {
    v.tone(220, 0, 0.16, { type: "sine", gain: 0.3, to: 440 });
    v.tone(330, 0.1, 0.2, { type: "sine", gain: 0.25, to: 880 });
    v.noise(0.1, 0.04, { freq: 2000, q: 2, gain: 0.12 });
  },
  sell: (v) => {
    v.tone(600, 0, 0.14, { type: "sine", gain: 0.22, to: 260 });
  },
  // A rubber stamp: a thud with a slap.
  mortgage: (v) => {
    v.tone(90, 0, 0.18, { type: "sine", gain: 0.6, to: 50 });
    v.noise(0, 0.06, { freq: 500, q: 1, type: "lowpass", gain: 0.4 });
  },
  unmortgage: (v) => {
    v.noise(0, 0.15, { freq: 3000, to: 1200, q: 1, gain: 0.15 });
    coin(v, 0.08, 0.1);
  },
  // A tile flipping back to the bank.
  returned: (v) => {
    v.noise(0, 0.1, { freq: 2500, to: 800, q: 1.5, gain: 0.12 });
  },
  // A trade accepted: a handshake "ding".
  deal: (v) => {
    v.tone(784, 0, 0.25, { type: "triangle", gain: 0.15 });
    v.tone(1175, 0.08, 0.35, { type: "triangle", gain: 0.13 });
  },
  // A sad trombone, in short.
  bankrupt: (v) => {
    [392, 370, 349, 294].forEach((f, i) =>
      v.tone(f, i * 0.22, i === 3 ? 0.6 : 0.2, {
        type: "sawtooth",
        gain: 0.08,
        to: i === 3 ? 260 : f,
      }),
    );
    v.tone(220, 0, 0.9, { type: "sine", gain: 0.1, to: 130 });
  },
  // A short fanfare.
  win: (v) => {
    const notes: [number, number, number][] = [
      [523, 0, 0.15],
      [523, 0.15, 0.1],
      [523, 0.25, 0.1],
      [698, 0.35, 0.5],
      [880, 0.35, 0.5],
      [784, 0.85, 0.15],
      [880, 1.0, 0.7],
      [1047, 1.0, 0.7],
    ];
    for (const [f, at, dur] of notes) v.tone(f, at, dur, { type: "triangle", gain: 0.16 });
    v.noise(1.0, 0.8, { freq: 8000, type: "highpass", gain: 0.05 });
  },
  // Your turn: two quick rising notes (the same chime as before sound settings existed).
  turn: (v) => {
    v.tone(659.25, 0, 0.32, { gain: 0.25, attack: 0.015 });
    v.tone(987.77, 0.13, 0.32, { gain: 0.25, attack: 0.015 });
  },
  // A trade offer: "ding-dong".
  offer: (v) => {
    v.tone(988, 0, 0.35, { type: "triangle", gain: 0.2 });
    v.tone(740, 0.2, 0.5, { type: "triangle", gain: 0.2 });
  },
  chat: (v) => {
    v.tone(1320, 0, 0.09, { gain: 0.12, to: 1760 });
  },
  reaction: (v) => {
    v.tone(600, 0, 0.12, { type: "sine", gain: 0.14, to: 1200 });
  },
  click: (v) => {
    v.tone(1800, 0, 0.025, { type: "triangle", gain: 0.06 });
  },
};

/** All the sound names, for tests and the sound check page. */
export const SOUND_NAMES = Object.keys(RECIPES) as SoundName[];
