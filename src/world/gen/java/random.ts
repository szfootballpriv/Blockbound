/**
 * The random numbers Java Edition's world is made from since 1.18
 * (xoroshiro128++, seeded by a world's seed and by the MD5 sum of a name), so
 * that a seed gives the same land here as there. 64-bit numbers are kept as
 * pairs of 32-bit halves: BigInt would be many times slower.
 */
const T = Math.imul;
/** The sum of a short ASCII text, as four big-endian words. */
export function md5(text: string): [number, number, number, number] {
  const n = text.length, words = new Int32Array((((n + 8) >> 6) + 1) * 16);
  for (let i = 0; i < n; i++) words[i >> 2] |= text.charCodeAt(i) << (i % 4 * 8);
  words[n >> 2] |= 0x80 << (n % 4 * 8);
  words[words.length - 2] = n * 8;
  let a = 0x67452301, b = 0xefcdab89 | 0, c = 0x98badcfe | 0, d = 0x10325476;
  for (let o = 0; o < words.length; o += 16) {
    const a0 = a, b0 = b, c0 = c, d0 = d;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      const f = r === 0 ? (b & c) | (~b & d) : r === 1 ? (d & b) | (~d & c) : r === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = r === 0 ? i : r === 1 ? (5 * i + 1) & 15 : r === 2 ? (3 * i + 5) & 15 : (7 * i) & 15;
      const v = (a + f + SINES[i] + words[o + g]) | 0, s = SHIFTS[r][i & 3];
      a = d; d = c; c = b; b = (b + ((v << s) | (v >>> (32 - s)))) | 0;
    }
    a = (a + a0) | 0; b = (b + b0) | 0; c = (c + c0) | 0; d = (d + d0) | 0;
  }
  return [swap(a), swap(b), swap(c), swap(d)];
}
const swap = (v: number): number => ((v & 0xff) << 24) | ((v & 0xff00) << 8) | ((v >>> 8) & 0xff00) | (v >>> 24);
const SINES = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));
const SHIFTS = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];

/** The whole of a 32 by 32 bit product's upper half. */
function high(a: number, b: number): number {
  const al = a & 0xffff, ah = a >>> 16, bl = b & 0xffff, bh = b >>> 16;
  const t = T(ah, bl) + ((al * bl) >>> 16) >>> 0, carry = (ah * bl + Math.floor(al * bl / 65536)) >= 4294967296 ? 65536 : 0;
  const u = (t & 0xffff) + al * bh;
  return (ah * bh + (t >>> 16) + carry + Math.floor(u / 65536)) >>> 0;
}

export class Xoro {
  private a = 0; private b = 0; private c = 0; private d = 0; // (lo: a high, b low; hi: c high, d low)
  /** What the last step gave. */
  private rh = 0; private rl = 0;
  constructor(loH: number, loL: number, hiH: number, hiL: number) {
    this.a = loH | 0; this.b = loL | 0; this.c = hiH | 0; this.d = hiL | 0;
    if (!(this.a | this.b | this.c | this.d)) { this.a = 0x9e3779b9 | 0; this.b = 0x7f4a7c15; this.c = 0x6a09e667; this.d = 0xf3bcc909 | 0; }
  }
  /** As Java's `new XoroshiroRandomSource(seed)`; the seed is a whole number of up to 64 bits. */
  static of(seed: bigint | number): Xoro {
    const M = 0xffffffffffffffffn, mix = (v: bigint): bigint => {
      v = ((v ^ (v >> 30n)) * 0xbf58476d1ce4e5b9n) & M;
      v = ((v ^ (v >> 27n)) * 0x94d049bb133111ebn) & M;
      return v ^ (v >> 31n);
    };
    const lo = (BigInt.asUintN(64, BigInt(seed)) ^ 0x6a09e667f3bcc909n) & M, hi = (lo + 0x9e3779b97f4a7c15n) & M, p = mix(lo), q = mix(hi);
    return new Xoro(Number(p >> 32n) | 0, Number(p & 0xffffffffn) | 0, Number(q >> 32n) | 0, Number(q & 0xffffffffn) | 0);
  }
  private step(): void {
    const ah = this.a, al = this.b;
    let ch = this.c, cl = this.d;
    // rotl(lo + hi, 17) + lo
    let l = (al >>> 0) + (cl >>> 0), h = (ah + ch + (l > 4294967295 ? 1 : 0)) | 0;
    l |= 0;
    const rh = (h << 17) | (l >>> 15), rl = (l << 17) | (h >>> 15);
    const s = (rl >>> 0) + (al >>> 0);
    this.rl = s | 0; this.rh = (rh + ah + (s > 4294967295 ? 1 : 0)) | 0;
    ch ^= ah; cl ^= al;
    // rotl(lo, 49) ^ hi ^ (hi << 21): by 49 is by 17 with the halves changed about
    h = (al << 17) | (ah >>> 15); l = (ah << 17) | (al >>> 15);
    this.a = h ^ ch ^ ((ch << 21) | (cl >>> 11)); this.b = l ^ cl ^ (cl << 21);
    this.c = (ch << 28) | (cl >>> 4); this.d = (cl << 28) | (ch >>> 4);
  }
  long(): [high: number, low: number] { this.step(); return [this.rh, this.rl]; }
  double(): number { this.step(); return ((this.rh >>> 0) * 2097152 + (this.rl >>> 11)) * 1.1102230246251565e-16; }
  int(bound: number): number {
    this.step();
    let low = T(this.rl, bound) >>> 0;
    if (low < bound) {
      const least = (4294967296 - bound) % bound;
      while (low < least) { this.step(); low = T(this.rl, bound) >>> 0; }
    }
    return high(this.rl, bound);
  }
  /** Java's forkPositional: from here on, others by name or place. */
  fork(): Fork { const [a, b] = this.long(), [c, d] = this.long(); return new Fork(a, b, c, d); }
}

export class Fork {
  constructor(private a: number, private b: number, private c: number, private d: number) {}
  named(name: string): Xoro { const m = md5(name); return new Xoro(m[0] ^ this.a, m[1] ^ this.b, m[2] ^ this.c, m[3] ^ this.d); }
}
