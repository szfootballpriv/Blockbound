import * as BIO from '../../biomes';
import { FractalNoise, SimplexNoise } from '../noise';
import { Random } from '../random';

/**
 * The shape of the End (vanilla noise settings "end" and EndIslandDensity-
 * Function): one island around the middle, a thousand blocks of nothing, and
 * islands without end beyond it. Heights come from a coarse map of where the
 * islands are and from the same rough noise the Nether is cut from; both are
 * sampled every 8 blocks across and 4 up. Pure functions of the seed and the
 * position.
 */
export const END_TOP = 128;
const LEVELS = END_TOP / 4 + 1;
const CACHE = 4000;
/** Cells of 16 blocks nearer to the middle than this belong to it. */
const NEAR = 4096;

function kept<T>(m: Map<number, T>, a: number, b: number, make: () => T): T {
  const key = (a + 0x1000000) * 0x2000000 + (b + 0x1000000);
  let v = m.get(key);
  if (v !== undefined) return v;
  v = make();
  if (m.size >= CACHE) { let n = CACHE >> 2; for (const k of m.keys()) { m.delete(k); if (--n <= 0) break; } }
  m.set(key, v);
  return v;
}

export class EndShape {
  private readonly islands: SimplexNoise;
  private readonly low: FractalNoise; private readonly high: FractalNoise; private readonly pick: FractalNoise;
  private readonly values = new Map<number, number>();
  private readonly columns = new Map<number, Float32Array>();
  private readonly fields = new Map<number, [number, number, number][]>();

  constructor(seed: number) {
    const r = new Random(seed ^ 0x0e4d1);
    this.islands = new SimplexNoise(r.nextUint());
    this.low = new FractalNoise(r.nextUint(), 5); this.high = new FractalNoise(r.nextUint(), 5); this.pick = new FractalNoise(r.nextUint(), 3);
  }

  /** The islands that begin in a square of 16 by 16 cells: where, and how steeply they fall off. */
  private field(fx: number, fz: number): [number, number, number][] {
    return kept(this.fields, fx, fz, () => {
      const out: [number, number, number][] = [];
      for (let z = fz * 16; z < fz * 16 + 16; z++) for (let x = fx * 16; x < fx * 16 + 16; x++) {
        if (x * x + z * z > NEAR && this.islands.noise2(x, z) < -0.9) out.push([x, z, (Math.abs(x) * 3439 + Math.abs(z) * 147) % 13 + 9]);
      }
      return out;
    });
  }
  /** How much land there is around a place, -100 to 80; places are eighths of blocks. */
  private value(x: number, z: number): number {
    return kept(this.values, x, z, () => {
      const cx = Math.trunc(x / 2), cz = Math.trunc(z / 2);
      let f = Math.max(-100, Math.min(80, 100 - Math.sqrt(x * x + z * z) * 8));
      for (let fz = (cz - 12) >> 4; fz <= (cz + 12) >> 4; fz++) for (let fx = (cx - 12) >> 4; fx <= (cx + 12) >> 4; fx++) for (const [ix, iz, steep] of this.field(fx, fz)) {
        if (Math.abs(ix - cx) > 12 || Math.abs(iz - cz) > 12) continue;
        f = Math.max(f, Math.min(80, 100 - Math.hypot(x - ix * 2, z - iz * 2) * steep));
      }
      return f;
    });
  }
  private land(x: number, z: number): number { return (this.value(x, z) - 8) / 128; }

  /** Vanilla TheEndBiomeSource: one biome for each chunk. */
  biomeAt(x: number, z: number): number {
    const cx = x >> 4, cz = z >> 4;
    if (cx * cx + cz * cz <= NEAR) return BIO.THE_END;
    const v = this.land(cx * 2 + 1, cz * 2 + 1);
    return v > 0.25 ? BIO.END_HIGHLANDS : v >= -0.0625 ? BIO.END_MIDLANDS : v < -0.21875 ? BIO.SMALL_END_ISLANDS : BIO.END_BARRENS;
  }

  private column(lx: number, lz: number): Float32Array {
    return kept(this.columns, lx, lz, () => {
      const c = new Float32Array(LEVELS), x = lx * 8, z = lz * 8, base = this.land(lx, lz);
      // (So little land that no noise makes any of it.)
      if (base < -0.75) return c.fill(-1);
      for (let l = 0; l < LEVELS; l++) {
        const y = l * 4, t = Math.min(1, Math.max(0, 0.5 + 6 * this.pick.sample3(x / 60, y / 120, z / 60)));
        const a = t < 1 ? this.low.sample3(x / 191, y / 191, z / 191) : 0, b = t > 0 ? this.high.sample3(x / 191, y / 191, z / 191) : 0;
        let d = base + 0.55 * (a + (b - a) * t);
        // It thins out quickly above, and a little below (vanilla slideEnd).
        const top = Math.min(1, Math.max(0, 1 - (y - 56) / 256)), low = Math.min(1, Math.max(0, (y - 4) / 28));
        d = -23.4375 + (d + 23.4375) * top;
        c[l] = -0.234375 + (d + 0.234375) * low;
      }
      return c;
    });
  }

  /** Which blocks of a chunk are rock: 1 in out[y << 8 | z << 4 | x]; false when there are none. */
  rock(cx: number, cz: number, out: Uint8Array): boolean {
    let any = false;
    for (let gz = 0; gz < 2; gz++) for (let gx = 0; gx < 2; gx++) {
      const lx = cx * 2 + gx, lz = cz * 2 + gz, c00 = this.column(lx, lz), c10 = this.column(lx + 1, lz), c01 = this.column(lx, lz + 1), c11 = this.column(lx + 1, lz + 1);
      for (let dz = 0; dz < 8; dz++) for (let dx = 0; dx < 8; dx++) {
        const w11 = dx * dz / 64, w10 = dx / 8 - w11, w01 = dz / 8 - w11, w00 = 1 - dx / 8 - dz / 8 + w11, col = (gz * 8 + dz) << 4 | (gx * 8 + dx);
        let d0 = c00[0] * w00 + c10[0] * w10 + c01[0] * w01 + c11[0] * w11;
        for (let l = 0; l < LEVELS - 1; l++) {
          const o = l + 1, d1 = c00[o] * w00 + c10[o] * w10 + c01[o] * w01 + c11[o] * w11;
          if (d0 > 0 || d1 > 0) for (let i = 0; i < 4; i++) if (d0 + (d1 - d0) * i / 4 > 0) { out[(l * 4 + i) << 8 | col] = 1; any = true; }
          d0 = d1;
        }
      }
    }
    return any;
  }
}
