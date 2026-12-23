import * as BIO from '../../biomes';
import { FractalNoise, SimplexNoise } from '../noise';
import { Random } from '../random';

/**
 * The noises that shape the Nether (vanilla noise settings "nether"): which
 * biome is where, and the density of the rock, sampled every 4 blocks across
 * and 8 up and interpolated between. Pure functions of the seed and the
 * position, so that chunks meet without a seam.
 */
export const NETHER_TOP = 128;
export const LAVA_SURFACE = 32;
const LEVELS = NETHER_TOP / 8 + 1;
const FIELDS = 3; // density, and the two that make tunnels where both are near zero
const CACHE = 4000;
/** Levels at which all rock hangs together, below and above, and how large a mass has to be to float. */
const FLOOR = 2, ROOF = 14, ISLAND = 40;

/** Climate points of the five biomes (vanilla MultiNoiseBiomeSourceParameterList.NETHER): temperature, humidity, offset. */
const POINTS: readonly (readonly [number, number, number, number])[] = [
  [BIO.NETHER_WASTES, 0, 0, 0],
  [BIO.SOUL_SAND_VALLEY, 0, -0.5, 0],
  [BIO.CRIMSON_FOREST, 0.4, 0, 0],
  [BIO.WARPED_FOREST, 0, 0.5, 0.375],
  [BIO.BASALT_DELTAS, -0.5, 0, 0.175],
];

export class NetherNoise {
  private readonly low: FractalNoise; private readonly high: FractalNoise; private readonly pick: FractalNoise;
  private readonly tunnelA: FractalNoise; private readonly tunnelB: FractalNoise;
  private readonly temperature: FractalNoise; private readonly humidity: FractalNoise; private readonly edge: SimplexNoise;
  /** Two kinds of ground, patches of gravel and sand, the depth of the ground, and what breaks up the forest floor. */
  readonly state: SimplexNoise; readonly patch: FractalNoise; readonly soul: FractalNoise; readonly gravel: FractalNoise;
  readonly depth: FractalNoise; readonly bare: FractalNoise; readonly wart: FractalNoise;
  private readonly cache = new Map<number, Float32Array>();

  constructor(seed: number) {
    const r = new Random(seed ^ 0x4e7e4), fractal = (octaves: number, persistence = 0.5) => new FractalNoise(r.nextUint(), octaves, persistence);
    this.low = fractal(5); this.high = fractal(5); this.pick = fractal(3);
    this.tunnelA = fractal(1); this.tunnelB = fractal(1);
    this.temperature = fractal(2); this.humidity = fractal(2); this.edge = new SimplexNoise(r.nextUint());
    this.state = new SimplexNoise(r.nextUint());
    this.patch = fractal(2, 0.3); this.soul = fractal(4); this.gravel = fractal(4); this.depth = fractal(3);
    this.bare = fractal(3, 0.45); this.wart = fractal(3, 0.6);
  }

  biomeAt(x: number, z: number): number {
    // A little unrest, so that borders are ragged and not drawn with a compass.
    const w = this.edge.noise2(x / 23, z / 23) * 5, u = this.edge.noise2(z / 23 + 80, x / 23 - 80) * 5;
    const t = this.temperature.sample2((x + w) / 500, (z + u) / 500), h = this.humidity.sample2((x + w) / 500, (z + u) / 500);
    let best = 0, near = Infinity;
    for (const [id, pt, ph, off] of POINTS) {
      const d = (t - pt) ** 2 + (h - ph) ** 2 + off * off;
      if (d < near) { near = d; best = id; }
    }
    return best;
  }

  /** The levels at one point of the grid. */
  private column(lx: number, lz: number): Float32Array {
    const key = (lx + 0x100000) * 0x200000 + (lz + 0x100000);
    let c = this.cache.get(key);
    if (c) return c;
    c = new Float32Array(LEVELS * FIELDS);
    const x = lx * 4, z = lz * 4;
    for (let l = 0; l < LEVELS; l++) {
      const y = l * 8, o = l * FIELDS;
      // Vanilla BlendedNoise: one of two rough noises, switched between by a third, sharply.
      const t = Math.min(1, Math.max(0, 0.5 + 6 * this.pick.sample3(x / 60, y / 30, z / 60)));
      const a = t < 1 ? this.low.sample3(x / 191, y / 110, z / 191) : 0, b = t > 0 ? this.high.sample3(x / 191, y / 110, z / 191) : 0;
      let d = 0.55 * (a + (b - a) * t);
      // It closes toward the roof and the floor (vanilla slideNether).
      if (y > 104) d += (0.9375 - d) * Math.min(1, (y - 104) / 24);
      if (y < 24) d += (2.5 - d) * Math.min(1, (24 - y) / 32);
      c[o] = d;
      c[o + 1] = this.tunnelA.sample3(x / 82, y / 46, z / 82);
      c[o + 2] = this.tunnelB.sample3(x / 82, y / 46, z / 82);
    }
    if (this.cache.size >= CACHE) { let n = CACHE >> 2; for (const k of this.cache.keys()) { this.cache.delete(k); if (--n <= 0) break; } }
    this.cache.set(key, c);
    return c;
  }

  private readonly settledCache = new Map<number, Float32Array>();
  /**
   * The levels at one point with the islands taken out that would hang in the
   * air: small masses (by the grid) that reach neither the floor, the roof nor
   * anything that does. Which ones those are does not depend on where one
   * looks from, so all chunks agree.
   */
  private settled(lx: number, lz: number): Float32Array {
    const key = (lx + 0x100000) * 0x200000 + (lz + 0x100000);
    let c = this.settledCache.get(key);
    if (c) return c;
    c = this.column(lx, lz);
    let copy: Float32Array | null = null;
    for (let l = FLOOR + 1; l < ROOF; l++) {
      if (c[l * FIELDS] <= 0 || c[(l - 1) * FIELDS] > 0) continue; // the lower end of a run
      if (this.floats(lx, l, lz)) {
        copy ??= c.slice();
        for (let k = l; k < ROOF && c[k * FIELDS] > 0; k++) copy[k * FIELDS] = -0.05;
      }
    }
    c = copy ?? c;
    if (this.settledCache.size >= CACHE) { let n = CACHE >> 2; for (const k of this.settledCache.keys()) { this.settledCache.delete(k); if (--n <= 0) break; } }
    this.settledCache.set(key, c);
    return c;
  }

  /** Does the mass with this run in it hang in the air? Masses of more than ISLAND runs may. */
  private floats(lx: number, l: number, lz: number): boolean {
    const seen: number[] = [lx, l, lz], known = (x: number, y: number, z: number) => { for (let i = 0; i < seen.length; i += 3) if (seen[i] === x && seen[i + 1] === y && seen[i + 2] === z) return true; return false; };
    for (let i = 0; i < seen.length; i += 3) {
      if (seen.length > ISLAND * 3) return false;
      const x = seen[i], z = seen[i + 2], c = this.column(x, z);
      let hi = seen[i + 1];
      while (hi < ROOF && c[(hi + 1) * FIELDS] > 0) hi++;
      if (hi >= ROOF) return false;
      for (let d = 0; d < 4; d++) {
        const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), nz = z + (d === 2 ? 1 : d === 3 ? -1 : 0), n = this.column(nx, nz);
        for (let y = seen[i + 1]; y <= hi; y++) {
          if (n[y * FIELDS] <= 0) continue;
          let lo = y;
          while (lo > FLOOR && n[(lo - 1) * FIELDS] > 0) lo--;
          if (lo <= FLOOR) return false;
          if (!known(nx, lo, nz)) seen.push(nx, lo, nz);
        }
      }
    }
    return true;
  }

  /** Which blocks of a chunk are rock: 1 in out[y << 8 | z << 4 | x]. */
  rock(cx: number, cz: number, out: Uint8Array): void {
    for (let gz = 0; gz < 4; gz++) for (let gx = 0; gx < 4; gx++) {
      const lx = cx * 4 + gx, lz = cz * 4 + gz;
      const c00 = this.settled(lx, lz), c10 = this.settled(lx + 1, lz), c01 = this.settled(lx, lz + 1), c11 = this.settled(lx + 1, lz + 1);
      for (let dz = 0; dz < 4; dz++) for (let dx = 0; dx < 4; dx++) {
        const w11 = dx * dz / 16, w10 = dx / 4 - w11, w01 = dz / 4 - w11, w00 = 1 - dx / 4 - dz / 4 + w11;
        const col = (gz * 4 + dz) << 4 | (gx * 4 + dx);
        const at = (i: number) => c00[i] * w00 + c10[i] * w10 + c01[i] * w01 + c11[i] * w11;
        let d0 = at(0), a0 = at(1), b0 = at(2);
        for (let l = 0; l < LEVELS - 1; l++) {
          const o = (l + 1) * FIELDS, d1 = at(o), a1 = at(o + 1), b1 = at(o + 2);
          if (d0 > 0 || d1 > 0) for (let i = 0; i < 8; i++) {
            const f = i / 8;
            if (d0 + (d1 - d0) * f <= 0) continue;
            const a = a0 + (a1 - a0) * f, b = b0 + (b1 - b0) * f, y = l * 8 + i;
            // Tunnels stay out of the outermost rock, so that nothing opens onto the bedrock.
            if (y > 9 && y < 117 && a * a + b * b < 0.007) continue;
            out[y << 8 | col] = 1;
          }
          d0 = d1; a0 = a1; b0 = b1;
        }
      }
    }
  }
}
