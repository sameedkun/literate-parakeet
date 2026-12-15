/**
 * Seeded, serializable RNG (sfc32 seeded with cyrb128).
 *
 * The state is four uint32 numbers stored inside the game state, so every game is reproducible
 * from its seed and action log. All functions are pure: they return the new state.
 */
export interface RngState {
  a: number;
  b: number;
  c: number;
  d: number;
}

function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export function nextUint32(rng: RngState): [number, RngState] {
  let { a, b, c, d } = rng;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  return [t >>> 0, { a: a >>> 0, b: b >>> 0, c: c >>> 0, d: d >>> 0 }];
}

export function seedRng(seed: string): RngState {
  const [a, b, c, d] = cyrb128(seed);
  let rng: RngState = { a, b, c, d };
  // Discard the first outputs so similar seeds diverge.
  for (let i = 0; i < 15; i++) rng = nextUint32(rng)[1];
  return rng;
}

const UINT32_RANGE = 2 ** 32;

/** Uniform integer in [0, n), without modulo bias. */
export function randomInt(rng: RngState, n: number): [number, RngState] {
  if (!Number.isInteger(n) || n <= 0 || n > UINT32_RANGE) {
    throw new RangeError(`randomInt: n must be an integer in 1..2^32, got ${n}`);
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % n);
  let state = rng;
  for (;;) {
    const [x, next] = nextUint32(state);
    state = next;
    if (x < limit) return [x % n, state];
  }
}

/** A fair die with faces 1..sides. */
export function rollDie(rng: RngState, sides: number): [number, RngState] {
  const [x, next] = randomInt(rng, sides);
  return [x + 1, next];
}

/** Fisher–Yates shuffle; returns a new array. */
export function shuffle<T>(rng: RngState, items: readonly T[]): [T[], RngState] {
  const out = items.slice();
  let state = rng;
  for (let i = out.length - 1; i > 0; i--) {
    const [j, next] = randomInt(state, i + 1);
    state = next;
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return [out, state];
}
