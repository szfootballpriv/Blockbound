import { WORLD_HEIGHT } from '../constants';
import { FractalNoise } from './noise';
import { Random } from './random';

/**
 * 3D noise fields sampled on a coarse lattice (every 4 blocks horizontally,
 * 8 blocks vertically) and trilinearly interpolated, like Java Edition's
 * noise chunks. Interpolating keeps 3D terrain and noise caves cheap, and
 * because the lattice is aligned to world coordinates, any single block can
 * be evaluated on its own with exactly the same result (needed by features
 * that check terrain in neighbouring chunks).
 *
 * Fields per lattice point:
 *   0 terrain   3D density offset for overhangs, arches and cliffs
 *   1 cheese    large caverns
 *   2 spagA     \ spaghetti tunnels: carved where spagA^2 + spagB^2 is small
 *   3 spagB     /
 *   4 noodleA   \ thin noodle caves
 *   5 noodleB   /
 *   6 width     tunnel width modulation
 */
export const LX = 4, LY = 8;
export const LAT_H = WORLD_HEIGHT / LY + 1; // 33 levels (y = 0, 8, ..., 256)
export const FIELDS = 7;
export const F_TERRAIN = 0, F_CHEESE = 1, F_SPAG_A = 2, F_SPAG_B = 3, F_NOODLE_A = 4, F_NOODLE_B = 5, F_WIDTH = 6;

const CACHE_LIMIT = 6000;

export class NoiseLattice {
  private terrain: FractalNoise;
  private cheese: FractalNoise;
  private spagA: FractalNoise;
  private spagB: FractalNoise;
  private noodleA: FractalNoise;
  private noodleB: FractalNoise;
  private width: FractalNoise;
  private cache = new Map<number, Float64Array>();

  constructor(seed: number) {
    const rng = new Random(seed ^ 0x1a771ce);
    this.terrain = new FractalNoise(rng.nextUint(), 3, 0.5);
    this.cheese = new FractalNoise(rng.nextUint(), 2, 0.5);
    this.spagA = new FractalNoise(rng.nextUint(), 2, 0.4);
    this.spagB = new FractalNoise(rng.nextUint(), 2, 0.4);
    this.noodleA = new FractalNoise(rng.nextUint(), 1, 0.5);
    this.noodleB = new FractalNoise(rng.nextUint(), 1, 0.5);
    this.width = new FractalNoise(rng.nextUint(), 1, 0.5);
  }

  /** All fields for lattice column (lx, lz): Float64Array[LAT_H * FIELDS]. Cached. */
  column(lx: number, lz: number): Float64Array {
    const key = (lx + 0x100000) * 0x200000 + (lz + 0x100000);
    let col = this.cache.get(key);
    if (col) return col;
    col = new Float64Array(LAT_H * FIELDS);
    const x = lx * LX, z = lz * LX;
    for (let ly = 0; ly < LAT_H; ly++) {
      const y = ly * LY;
      const o = ly * FIELDS;
      col[o + F_TERRAIN] = this.terrain.sample3(x / 52, y / 34, z / 52);
      col[o + F_CHEESE] = this.cheese.sample3(x / 90, y / 46, z / 90);
      col[o + F_SPAG_A] = this.spagA.sample3(x / 70, y / 42, z / 70);
      col[o + F_SPAG_B] = this.spagB.sample3(x / 70, y / 42, z / 70);
      col[o + F_NOODLE_A] = this.noodleA.sample3(x / 34, y / 30, z / 34);
      col[o + F_NOODLE_B] = this.noodleB.sample3(x / 34, y / 30, z / 34);
      col[o + F_WIDTH] = this.width.sample3(x / 120, y / 60, z / 120);
    }
    if (this.cache.size >= CACHE_LIMIT) {
      // Drop the oldest quarter (Map keeps insertion order).
      let n = CACHE_LIMIT >> 2;
      for (const k of this.cache.keys()) { this.cache.delete(k); if (--n <= 0) break; }
    }
    this.cache.set(key, col);
    return col;
  }

  /** Interpolated value of `field` at a single block position. */
  sample(field: number, x: number, y: number, z: number): number {
    const lx = Math.floor(x / LX), lz = Math.floor(z / LX), ly = Math.min(LAT_H - 2, Math.max(0, Math.floor(y / LY)));
    const fx = (x - lx * LX) / LX, fz = (z - lz * LX) / LX, fy = (y - ly * LY) / LY;
    const c00 = this.column(lx, lz), c10 = this.column(lx + 1, lz), c01 = this.column(lx, lz + 1), c11 = this.column(lx + 1, lz + 1);
    const o0 = ly * FIELDS + field, o1 = o0 + FIELDS;
    const v0 = bilerp(c00[o0], c10[o0], c01[o0], c11[o0], fx, fz);
    const v1 = bilerp(c00[o1], c10[o1], c01[o1], c11[o1], fx, fz);
    return v0 + (v1 - v0) * fy;
  }
}

function bilerp(a: number, b: number, c: number, d: number, fx: number, fz: number): number {
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
  return ab + (cd - ab) * fz;
}

/**
 * Bilinearly interpolated lattice levels for one block column (x, z):
 * out[ly * FIELDS + field] for ly in 0..LAT_H-1. The value at height y is then
 * a single lerp between levels (see `levelValue`). Used by chunk generation so
 * each block costs one interpolation per field it actually needs.
 */
export function columnLevels(lat: NoiseLattice, x: number, z: number, out: Float64Array): void {
  const lx = Math.floor(x / LX), lz = Math.floor(z / LX);
  const fx = (x - lx * LX) / LX, fz = (z - lz * LX) / LX;
  const a = lat.column(lx, lz), b = lat.column(lx + 1, lz), c = lat.column(lx, lz + 1), d = lat.column(lx + 1, lz + 1);
  for (let i = 0; i < LAT_H * FIELDS; i++) out[i] = bilerp(a[i], b[i], c[i], d[i], fx, fz);
}

export function levelValue(levels: Float64Array, field: number, y: number): number {
  const ly = Math.min(LAT_H - 2, y >> 3);
  const fy = (y - ly * LY) / LY;
  const v0 = levels[ly * FIELDS + field];
  return v0 + (levels[(ly + 1) * FIELDS + field] - v0) * fy;
}
