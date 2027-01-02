import { LAND_TOP, MAX_Y, MIN_Y, SEA_LEVEL } from '../../constants';
import { FACTOR, JAGGEDNESS, OFFSET, follow, turned, type Curve } from './curves';
import { biomeBelow, biomeOnTop, type Climate } from './layout';
import { Blended, named, type Normal } from './noise';
import { Xoro } from './random';

/**
 * The land of new worlds since Stage 12 (generator version 6): Java Edition's
 * own, from the same noises and curves, so that a seed's mountains, coasts,
 * rivers and biomes lie where they do there. Climate is known every 4 blocks,
 * how solid the land is every 4 by 8 by 4; what is between is interpolated.
 *
 * Every answer depends on the seed and the place alone.
 */
export interface Spot extends Climate {
  /** Peaks and valleys: the weirdness folded. */
  pv: number;
  offset: number; factor: number; jag: number;
  biome: number;
  /** Solidity by level (from MIN_Y, every 8), made when first asked for. */
  levels: Float64Array | null;
  /** All levels under this one are solid beyond doubt. */
  sure: number;
  /** The biomes of its caves, once asked for (see `layers`). */
  under?: Uint8Array | null;
}
/** What differs in other kinds of worlds (vanilla NoiseGeneratorSettings LARGE_BIOMES and AMPLIFIED, and a single biome). */
export interface LandKind { large?: boolean; amplified?: boolean; biome?: number }
const LY = 8, LEVELS = (LAND_TOP - MIN_Y) / LY + 1, DEEPS = (LAND_TOP - MIN_Y) / 4;
/** As much as the blended noise ever adds or takes away (measured: 0.9). */
const MOST = 1.3;

export class JavaLand {
  private readonly shift: Normal; private readonly cont: Normal; private readonly eros: Normal; private readonly ridge: Normal;
  private readonly temp: Normal; private readonly humid: Normal; private readonly jagged: Normal; private readonly blended: Blended;
  private readonly spots = new Map<number, Spot>();
  private readonly tops = new Map<number, Int16Array>();
  private readonly by = [0, 0, 0, 0];

  /** `kept`: how many places are remembered. */
  constructor(readonly seed: number, private readonly kept = 30000, private readonly kind: LandKind = {}) {
    const all = Xoro.of(seed).fork(), big = kind.large ? '_large' : '', by = kind.large ? 2 : 0;
    if (kind.amplified) {
      // vanilla TerrainProvider: getAmplifiedOffset, getAmplifiedFactor, getAmplifiedJaggedness.
      this.levelCount = (MAX_Y - MIN_Y) / LY + 1; this.fades = MAX_Y - 16; this.one = new Float64Array(this.levelCount);
      this.curves = [turned(OFFSET, (v) => (v < 0 ? v : v * 2)), turned(FACTOR, (v) => 1.25 - 6.25 / (v + 5)), turned(JAGGEDNESS, (v) => v * 2)];
    }
    this.shift = named(all, 'offset', -3, [1, 1, 1, 0]);
    this.cont = named(all, `continentalness${big}`, -9 - by, [1, 1, 2, 2, 2, 1, 1, 1, 1]);
    this.eros = named(all, `erosion${big}`, -9 - by, [1, 1, 0, 1, 1]);
    this.ridge = named(all, 'ridge', -7, [1, 2, 1, 0, 0, 0]);
    this.temp = named(all, `temperature${big}`, -10 - by, [1.5, 0, 1, 0, 0, 0]);
    this.humid = named(all, `vegetation${big}`, -8 - by, [1, 1, 0, 0, 0, 0]);
    this.jagged = named(all, 'jagged', -16, new Array(16).fill(1));
    this.blended = new Blended(all.named('minecraft:terrain'));
  }
  private static key(x: number, z: number): number { return (x + 0x1000000) * 0x2000000 + (z + 0x1000000); }

  /** What is known of the place 4 qx, 4 qz. */
  spot(qx: number, qz: number): Spot {
    const k = JavaLand.key(qx, qz);
    let s = this.spots.get(k);
    if (s) return s;
    const X = qx + this.shift.at(qx, 0, qz) * 4, Z = qz + this.shift.at(qz, qx, 0) * 4;
    const w = this.ridge.at(X, 0, Z), c = this.cont.at(X, 0, Z), e = this.eros.at(X, 0, Z), pv = -3 * (Math.abs(Math.abs(w) - 0.6666667) - 0.33333334), by = this.by;
    by[0] = c; by[1] = e; by[2] = pv; by[3] = w;
    s = { t: this.temp.at(X, 0, Z), h: this.humid.at(X, 0, Z), c, e, w, pv, offset: follow(this.curves[0], by) - 0.50375, factor: follow(this.curves[1], by), jag: follow(this.curves[2], by), biome: 0, levels: null, sure: 0 };
    s.biome = this.kind.biome ?? biomeOnTop(s);
    if (this.kind.biome !== undefined) s.under = null;
    if (this.spots.size >= this.kept) trim(this.spots, this.kept);
    this.spots.set(k, s);
    return s;
  }
  /** Java's depth at a height: 0 about the top of the land, more below. */
  depth(s: Spot, y: number): number { return 1 - y / 128 + s.offset; }

  private fill(s: Spot, qx: number, qz: number): Float64Array {
    const LEVELS = this.levelCount, v = s.levels = new Float64Array(LEVELS), fades = this.fades, x = qx * 4, z = qz * 4;
    const n = s.jag > 0 ? this.jagged.at(x * 1500, 0, z * 1500) : 0, up = s.offset + s.jag * (n > 0 ? n : n / 2);
    s.sure = MIN_Y;
    for (let i = LEVELS - 1; i >= 0; i--) {
      const y = MIN_Y + i * LY, d = (1 - y / 128 + up) * s.factor;
      let f = d > 0 ? 4 * d : d;
      if (f > MOST && s.sure === MIN_Y) s.sure = y;
      if (f < MOST && f > -MOST) f += this.blended.at(x, y, z);
      if (y > fades) { const t = Math.min(1, (y - fades) / 16); f = f + t * (-0.078125 - f); }
      v[i] = f;
    }
    return v;
  }
  private levelled(qx: number, qz: number): Spot { const s = this.spot(qx, qz); if (!s.levels) this.fill(s, qx, qz); return s; }

  /** How solid the land is along a column, by level, into `out`; and the height under which nothing of it is open. */
  column(x: number, z: number, out: Float64Array): number {
    const qx = Math.floor(x / 4), qz = Math.floor(z / 4), fx = (x - qx * 4) / 4, fz = (z - qz * 4) / 4;
    const a = this.levelled(qx, qz), b = this.levelled(qx + 1, qz), c = this.levelled(qx, qz + 1), d = this.levelled(qx + 1, qz + 1);
    const wa = (1 - fx) * (1 - fz), wb = fx * (1 - fz), wc = (1 - fx) * fz, wd = fx * fz, A = a.levels!, B = b.levels!, C = c.levels!, D = d.levels!;
    for (let i = 0, n = this.levelCount; i < n; i++) out[i] = A[i] * wa + B[i] * wb + C[i] * wc + D[i] * wd;
    return Math.min(a.sure, b.sure, c.sure, d.sure);
  }
  one = new Float64Array(LEVELS);
  levelCount = LEVELS;
  private fades = 240;
  private curves: readonly [number | Curve, number | Curve, number | Curve] = [OFFSET, FACTOR, JAGGEDNESS];
  static solid(levels: Float64Array, y: number): number {
    const t = (y - MIN_Y) / LY, i = Math.min(levels.length - 2, Math.floor(t));
    return levels[i] + (levels[i + 1] - levels[i]) * (t - i);
  }

  /** The highest block of the land, caves and the sea aside. */
  top(x: number, z: number): number {
    const qx = Math.floor(x / 4), qz = Math.floor(z / 4), k = JavaLand.key(qx, qz);
    let t = this.tops.get(k);
    if (!t) {
      t = new Int16Array(16);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        this.column(qx * 4 + i, qz * 4 + j, this.one);
        let n = this.levelCount - 1;
        while (n > 0 && this.one[n] <= 0) n--;
        let y = MIN_Y + n * LY + LY - 1;
        while (y > MIN_Y && JavaLand.solid(this.one, y) <= 0) y--;
        t[j << 2 | i] = y;
      }
      if (this.tops.size >= this.kept) trim(this.tops, this.kept);
      this.tops.set(k, t);
    }
    return t[(z - qz * 4) << 2 | (x - qx * 4)];
  }

  /** The place whose biome a block has: one of the four around it, so that borders do not run in steps of four (as Java's BiomeManager does it). */
  near(x: number, z: number): Spot {
    const ax = x - 2, az = z - 2, qx = Math.floor(ax / 4), qz = Math.floor(az / 4), fx = (ax - qx * 4) / 4, fz = (az - qz * 4) / 4;
    let best = Infinity, bi = 0, bj = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const h = scatter(this.seed, qx + i, qz + j), dx = fx - i + ((h & 1023) / 1024 - 0.5) * 0.9, dz = fz - j + ((h >>> 10 & 1023) / 1024 - 0.5) * 0.9, d = dx * dx + dz * dz;
      if (d < best) { best = d; bi = i; bj = j; }
    }
    return this.spot(qx + bi, qz + bj);
  }
  biome(x: number, z: number): number { return this.near(x, z).biome; }
  /** The biomes of the caves under a place, from MIN_Y up, four blocks at a time (0 where it is the one above them); nothing where there are none. */
  layers(s: Spot): Uint8Array | null {
    if (s.under !== undefined) return s.under;
    let u: Uint8Array | null = null;
    for (let i = 0; i < DEEPS; i++) { const b = biomeBelow(s, this.depth(s, MIN_Y + i * 4 + 2), s.biome); if (b !== s.biome) (u ??= new Uint8Array(DEEPS))[i] = b; }
    return s.under = u;
  }
  /** The biome of a block down below. */
  below(x: number, y: number, z: number): number { const s = this.near(x, z); return this.layers(s)?.[(y - MIN_Y) >> 2] || s.biome; }
  static readonly SEA = SEA_LEVEL;
}

function scatter(seed: number, x: number, z: number): number {
  let h = Math.imul(x, 0x85ebca6b) ^ Math.imul(z, 0xc2b2ae35) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}
function trim<V>(m: Map<number, V>, limit: number): void {
  let n = limit >> 2;
  for (const k of m.keys()) { m.delete(k); if (--n <= 0) break; }
}
