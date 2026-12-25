/**
 * Deterministic integer hashing and PRNGs. Only integer arithmetic (Math.imul,
 * shifts) is used so results are identical in every JS engine.
 */

/** Convert a user seed string into a 32-bit integer seed. */
export function seedFromString(text: string): number {
  const t = text.trim();
  if (t === '') return randomSeed();
  if (/^-?\d+$/.test(t)) {
    // Numeric seeds: fold a 64-bit two's-complement value into 32 bits.
    const big = BigInt.asIntN(64, BigInt(t));
    if (big >= -2147483648n && big <= 2147483647n) return Number(big);
    const lo = Number(BigInt.asIntN(32, big));
    const hi = Number(BigInt.asIntN(32, big >> 32n));
    return (lo ^ hi) | 0;
  }
  // Java String#hashCode for text seeds.
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (Math.imul(31, h) + t.charCodeAt(i)) | 0;
  return h;
}

export function randomSeed(): number {
  const a = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a);
  else a[0] = (Math.random() * 0xffffffff) >>> 0;
  return a[0] | 0;
}

/** Strong 32-bit integer mix (lowbias32). */
export function mix32(x: number): number {
  x |= 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Hash an arbitrary list of integers into an unsigned 32-bit value. */
export function hashInts(...v: number[]): number {
  let h = 0x9e3779b9;
  for (let i = 0; i < v.length; i++) h = mix32(h ^ Math.imul(v[i] | 0, 0x85ebca6b) ^ i);
  return h;
}

/** Hash to a float in [0, 1). */
export function hashFloat(...v: number[]): number {
  return hashInts(...v) / 4294967296;
}

/** Small deterministic PRNG (mulberry32). */
export class Random {
  private state: number;
  constructor(seed: number) {
    this.state = seed | 0;
  }
  nextUint(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  /** Float in [0, 1). */
  next(): number {
    return this.nextUint() / 4294967296;
  }
  /** Integer in [0, n). */
  pick<T>(of: readonly T[]): T { return of[this.nextInt(of.length)]; }
  nextInt(n: number): number {
    return Math.floor(this.next() * n);
  }
}
