import type { Fork, Xoro } from './random';

/**
 * Java Edition's noises, number for number: gradient noise (ImprovedNoise),
 * octaves of it (PerlinNoise), the sum of two of those (NormalNoise), and the
 * older blend of three that gives the land its overhangs (BlendedNoise).
 */
export class Improved {
  private readonly p = new Uint8Array(512);
  readonly ox: number; readonly oy: number; readonly oz: number;
  constructor(r: Xoro) {
    this.ox = r.double() * 256; this.oy = r.double() * 256; this.oz = r.double() * 256;
    const p = this.p;
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 0; i < 256; i++) { const j = i + r.int(256 - i), t = p[i]; p[i] = p[j]; p[j] = t; }
    p.copyWithin(256, 0, 256);
  }
  /** `flat`, `most`: BlendedNoise takes the height in steps. */
  at(x: number, y: number, z: number, flat = 0, most = 0): number {
    x += this.ox; y += this.oy; z += this.oz;
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), p = this.p;
    x -= i; y -= j; z -= k;
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
    if (flat !== 0) y -= Math.floor((most >= 0 && most < y ? most : y) / flat + 1.0000000116860974e-7) * flat;
    const X = i & 255, Y = j & 255, Z = k & 255, A = p[X] + Y, B = p[X + 1] + Y;
    const AA = (p[A & 255] + Z) & 255, AB = (p[(A + 1) & 255] + Z) & 255, BA = (p[B & 255] + Z) & 255, BB = (p[(B + 1) & 255] + Z) & 255;
    const n00 = grad(p[AA], x, y, z), n10 = grad(p[BA], x - 1, y, z), n01 = grad(p[AB], x, y - 1, z), n11 = grad(p[BB], x - 1, y - 1, z);
    const m00 = grad(p[AA + 1], x, y, z - 1), m10 = grad(p[BA + 1], x - 1, y, z - 1), m01 = grad(p[AB + 1], x, y - 1, z - 1), m11 = grad(p[BB + 1], x - 1, y - 1, z - 1);
    const a = n00 + u * (n10 - n00), b = n01 + u * (n11 - n01), c = m00 + u * (m10 - m00), d = m01 + u * (m11 - m01), e = a + v * (b - a);
    return e + w * (c + v * (d - c) - e);
  }
}
/** The twelve directions of Perlin's gradients (and four again), as numbers: quicker than asking which one it is. */
export const GX = Float64Array.of(1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, 0, -1, 0);
export const GY = Float64Array.of(1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, -1, 1, -1);
export const GZ = Float64Array.of(0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 1, 0, -1);
export function grad(h: number, x: number, y: number, z: number): number { h &= 15; return GX[h] * x + GY[h] * y + GZ[h] * z; }
/** Java keeps the numbers it asks its noises for small. */
const wrap = (v: number): number => v - Math.floor(v / 33554432 + 0.5) * 33554432;

export class Normal {
  private readonly a: Improved[] = []; private readonly b: Improved[] = [];
  private readonly f: number[] = []; private readonly k: number[] = [];
  constructor(r: Xoro, octave: number, amps: readonly number[]) {
    const n = amps.length;
    let lo = n, hi = -1;
    amps.forEach((a, i) => { if (a !== 0) { lo = Math.min(lo, i); hi = Math.max(hi, i); } });
    const all = 1 / 6 / (0.1 * (1 + 1 / (hi - lo + 1)));
    for (const into of [this.a, this.b]) { const by = r.fork(); amps.forEach((a, i) => { if (a !== 0) into.push(new Improved(by.named(`octave_${octave + i}`))); }); }
    amps.forEach((a, i) => { if (a !== 0) { this.f.push(2 ** (octave + i)); this.k.push(a * 2 ** (n - 1 - i) / (2 ** n - 1) * all); } });
  }
  at(x: number, y: number, z: number): number {
    let sum = 0;
    for (let i = 0; i < this.f.length; i++) {
      const f = this.f[i], g = f * 1.0181268882175227;
      sum += (this.a[i].at(wrap(x * f), wrap(y * f), wrap(z * f)) + this.b[i].at(wrap(x * g), wrap(y * g), wrap(z * g))) * this.k[i];
    }
    return sum;
  }
}

/** What lifts and hollows the land: between two noises a third chooses. Scales as in the overworld. */
export class Blended {
  private readonly lo: Improved[]; private readonly hi: Improved[]; private readonly main: Improved[];
  constructor(r: Xoro, private readonly sx = 0.25, private readonly sy = 0.125, private readonly fx = 80, private readonly fy = 160, private readonly smear = 8) {
    const octaves = (n: number) => Array.from({ length: n }, () => new Improved(r));
    this.lo = octaves(16); this.hi = octaves(16); this.main = octaves(8);
  }
  at(x: number, y: number, z: number): number {
    const dx = x * 684.412 * this.sx, dy = y * 684.412 * this.sy, dz = z * 684.412 * this.sx, mx = dx / this.fx, my = dy / this.fy, mz = dz / this.fx;
    const flat = 684.412 * this.sy * this.smear, thin = flat / this.fy;
    let n = 0, o = 1;
    for (let i = 0; i < 8; i++, o /= 2) n += this.main[i].at(wrap(mx * o), wrap(my * o), wrap(mz * o), thin * o, my * o) / o;
    const q = (n / 10 + 1) / 2;
    let a = 0, b = 0;
    o = 1;
    for (let i = 0; i < 16; i++, o /= 2) {
      const X = wrap(dx * o), Y = wrap(dy * o), Z = wrap(dz * o);
      if (q < 1) a += this.lo[i].at(X, Y, Z, flat * o, dy * o) / o;
      if (q > 0) b += this.hi[i].at(X, Y, Z, flat * o, dy * o) / o;
    }
    return (q <= 0 ? a : q >= 1 ? b : a + q * (b - a)) / 65536;
  }
}

/** One of Java's named noises. */
export const named = (from: Fork, name: string, octave: number, amps: readonly number[] = [1]): Normal => new Normal(from.named(`minecraft:${name}`), octave, amps);
