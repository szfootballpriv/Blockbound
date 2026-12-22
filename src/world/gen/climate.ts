import { SEA_LEVEL } from '../constants';
import * as BIO from '../biomes';
import { FractalNoise, lerp, smoothstep } from './noise';
import { Random } from './random';

/**
 * Climate sampler: the 2D half of the Stage 2 overworld generator.
 *
 * Like Java Edition 1.18+, terrain and biomes come from a handful of smooth
 * "climate" noises:
 *   continentalness  ocean -> coast -> inland
 *   erosion          mountainous (low) -> flat (high)
 *   weirdness        folded into peaks-and-valleys (pv)
 *   temperature, humidity
 * plus a river noise whose zero-crossings carve river channels and valleys.
 *
 * `sample(x, z)` is a pure function of (seed, x, z). It returns the terrain
 * height (before 3D shaping), the 3D noise amplitude for overhangs and cliffs,
 * and the biome. Because neighbouring columns share smooth climate values,
 * biomes change gradually: deserts never border snowy plains, and beaches,
 * rivers and plateaus blend into their surroundings.
 */
export interface ColumnClimate {
  /** Terrain height (float). The top solid block is floor(height) where amp = 0. */
  height: number;
  /** Amplitude of the 3D density noise (0 = plain heightmap; mountains and cliffs > 0). */
  amp: number;
  biome: number;
  cont: number;
  eros: number;
  pv: number;
  temp: number;
  humid: number;
  /** 0..1 river channel strength (1 = centre of a river). */
  river: number;
  /** 0..1 mountain factor. */
  mountain: number;
  /** 0..1 plateau factor. */
  plateau: number;
}

export function newColumnClimate(): ColumnClimate {
  return { height: 0, amp: 0, biome: 0, cont: 0, eros: 0, pv: 0, temp: 0, humid: 0, river: 0, mountain: 0, plateau: 0 };
}

// Base height as a function of continentalness (piecewise linear).
const CONT_SPLINE: [number, number][] = [
  [-1.4, 26], [-0.55, 31], [-0.35, 42], [-0.22, 52], [-0.15, 58], [-0.1, 61.5], [-0.05, 64],
  [0.08, 66.5], [0.3, 72], [0.6, 80], [1.0, 88], [1.6, 94],
];
function contHeight(c: number): number {
  const s = CONT_SPLINE;
  if (c <= s[0][0]) return s[0][1];
  for (let i = 1; i < s.length; i++) {
    if (c <= s[i][0]) {
      const t = (c - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
      return s[i - 1][1] + (s[i][1] - s[i - 1][1]) * t;
    }
  }
  return s[s.length - 1][1];
}

/** Temperature / humidity index 0..4 (vanilla-like parameter slices). */
export function tempIndex(t: number): number {
  return t < -0.45 ? 0 : t < -0.15 ? 1 : t < 0.2 ? 2 : t < 0.55 ? 3 : 4;
}
export function humidIndex(h: number): number {
  return h < -0.35 ? 0 : h < -0.1 ? 1 : h < 0.1 ? 2 : h < 0.3 ? 3 : 4;
}

const MIDDLE: number[][] = [
  [BIO.SNOWY_PLAINS, BIO.SNOWY_PLAINS, BIO.SNOWY_PLAINS, BIO.SNOWY_TAIGA, BIO.SNOWY_TAIGA],
  [BIO.PLAINS, BIO.PLAINS, BIO.FOREST, BIO.TAIGA, BIO.TAIGA],
  [BIO.FLOWER_FOREST, BIO.PLAINS, BIO.FOREST, BIO.BIRCH_FOREST, BIO.DARK_FOREST],
  [BIO.SAVANNA, BIO.SAVANNA, BIO.FOREST, BIO.SPARSE_JUNGLE, BIO.JUNGLE],
  [BIO.DESERT, BIO.DESERT, BIO.DESERT, BIO.DESERT, BIO.DESERT],
];
const OCEANS = [BIO.FROZEN_OCEAN, BIO.COLD_OCEAN, BIO.OCEAN, BIO.LUKEWARM_OCEAN, BIO.WARM_OCEAN];
const DEEP_OCEANS = [BIO.DEEP_FROZEN_OCEAN, BIO.DEEP_COLD_OCEAN, BIO.DEEP_OCEAN, BIO.DEEP_LUKEWARM_OCEAN, BIO.WARM_OCEAN];

export class Climate {
  private continental: FractalNoise;
  private erosion: FractalNoise;
  private weird: FractalNoise;
  private temperature: FractalNoise;
  private humidity: FractalNoise;
  private detail: FractalNoise;
  private ridges: FractalNoise;
  private plateauN: FractalNoise;
  private riverN: FractalNoise;
  private jitter: FractalNoise;

  constructor(readonly seed: number) {
    const rng = new Random(seed ^ 0x5eed2);
    this.continental = new FractalNoise(rng.nextUint(), 6, 0.5);
    this.erosion = new FractalNoise(rng.nextUint(), 5, 0.5);
    this.weird = new FractalNoise(rng.nextUint(), 4, 0.5);
    this.temperature = new FractalNoise(rng.nextUint(), 4, 0.5);
    this.humidity = new FractalNoise(rng.nextUint(), 4, 0.5);
    this.detail = new FractalNoise(rng.nextUint(), 4, 0.5);
    this.ridges = new FractalNoise(rng.nextUint(), 4, 0.45);
    this.plateauN = new FractalNoise(rng.nextUint(), 3, 0.5);
    this.riverN = new FractalNoise(rng.nextUint(), 4, 0.45);
    this.jitter = new FractalNoise(rng.nextUint(), 2, 0.5);
  }

  sample(x: number, z: number, out: ColumnClimate = newColumnClimate()): ColumnClimate {
    const cont = this.continental.sample2(x / 1500, z / 1500) * 2.2 + 0.08;
    const eros = this.erosion.sample2(x / 720, z / 720) * 2.0;
    const w = this.weird.sample2(x / 480, z / 480) * 2.0;
    const pv = 1 - Math.abs(3 * Math.abs(Math.max(-1, Math.min(1, w))) - 2);
    const j = this.jitter.sample2(x / 36, z / 36) * 0.035;
    const temp = this.temperature.sample2(x / 2000, z / 2000) * 2.0 + j;
    const humid = this.humidity.sample2(x / 1700, z / 1700) * 2.0 - j;
    const detail = this.detail.sample2(x / 110, z / 110);

    const land = smoothstep(-0.16, -0.02, cont);
    let h = contHeight(cont);

    // Rolling hills: stronger where erosion is low, gentle on eroded flats.
    const hillAmp = (2.5 + 15 * smoothstep(0.75, -0.35, eros)) * land;
    h += detail * hillAmp + pv * hillAmp * 0.45;
    // Underwater relief on the sea floor.
    h += detail * 4 * (1 - land);

    // Mountains: low erosion inland; peaks along ridged crests, lifted further by pv.
    const mountain = smoothstep(-0.12, -0.62, eros) * smoothstep(0.0, 0.3, cont);
    const pvp = (pv + 1) * 0.5;
    if (mountain > 0) {
      const crest = this.ridges.ridged2(x / 300, z / 300);
      h += mountain * (18 + 135 * crest * crest * (0.35 + 0.65 * pvp));
    }

    // Plateaus: flat-topped highlands with steep, rugged edges.
    const pn = this.plateauN.sample2(x / 560, z / 560);
    const plateau = smoothstep(0.2, 0.245, pn) * smoothstep(0.12, 0.3, cont) * (1 - mountain) * smoothstep(0.55, 0.15, eros);
    if (plateau > 0) {
      const top = 104 + detail * 5; // flat shelf with mild undulation
      h = lerp(h, Math.max(h, top), plateau);
    }

    // Swamps: flat, humid lowland pulled down to just around sea level.
    const ti = tempIndex(temp), hi = humidIndex(humid);
    const swamp = smoothstep(0.42, 0.62, eros) * smoothstep(-0.12, 0.0, cont) * smoothstep(0.42, 0.22, cont)
      * smoothstep(0.0, 0.15, humid) * (ti >= 1 && ti <= 3 ? 1 : 0) * (1 - mountain);
    if (swamp > 0) h = lerp(h, SEA_LEVEL - 0.4 + detail * 1.6, swamp);

    // Rivers: channels where the river noise crosses zero, inside widening valleys.
    let river = 0;
    if (land > 0) {
      const d = Math.abs(this.riverN.sample2(x / 900, z / 900));
      const channel = 1 - smoothstep(0.011, 0.026, d);
      const valleyWidth = 0.06 + Math.max(0, h - 70) / 520;
      const valley = 1 - smoothstep(0.026, 0.026 + valleyWidth, d);
      if (valley > 0) {
        const t = valley * valley * land;
        h = lerp(h, Math.min(h, SEA_LEVEL + 2.5), t);
        if (channel > 0) {
          river = channel * land;
          h = Math.min(h, lerp(h, SEA_LEVEL - 2.5 - channel * 2, river));
        }
      }
    }

    h = Math.max(6, Math.min(244, h));
    // 3D density amplitude: overhangs on mountains, ragged cliffs at plateau edges.
    const amp = mountain * (4 + 8 * pvp) * (1 - river) + plateau * (1 - plateau) * 4 * 6;

    out.height = h;
    out.amp = amp < 0.05 ? 0 : amp;
    out.cont = cont;
    out.eros = eros;
    out.pv = pv;
    out.temp = temp;
    out.humid = humid;
    out.river = river;
    out.mountain = mountain;
    out.plateau = plateau;
    out.biome = this.pickBiome(out, ti, hi, swamp);
    if (out.biome === BIO.JUNGLE && w > 0) out.biome = BIO.BAMBOO_JUNGLE; // vanilla: the jungle's variant where weirdness is positive
    // Badlands mountains erode into mesas, not needles: soften their 3D relief.
    const b = out.biome;
    if (b === BIO.BADLANDS || b === BIO.WOODED_BADLANDS || b === BIO.ERODED_BADLANDS) out.amp *= 0.35;
    return out;
  }

  private pickBiome(c: ColumnClimate, ti: number, hi: number, swamp: number): number {
    const h = c.height;
    if (c.cont < -0.42 && h < SEA_LEVEL - 12) return DEEP_OCEANS[ti];
    if (c.cont < -0.16 && h < SEA_LEVEL - 1) return OCEANS[ti];
    if (c.river > 0.5 && h < SEA_LEVEL) return ti === 0 ? BIO.FROZEN_RIVER : BIO.RIVER;
    // Coast: beaches on low shores, stony shores where the coast is steep.
    if (c.cont < -0.08 && h <= SEA_LEVEL + 3) {
      if (c.eros < -0.35 || c.mountain > 0.2) return BIO.STONY_SHORE;
      if (ti === 0) return BIO.SNOWY_BEACH;
      if (ti === 4) return BIO.DESERT;
      return BIO.BEACH;
    }
    if (swamp > 0.5 && h < SEA_LEVEL + 4) return BIO.SWAMP;
    // Mountains: peaks, slopes and windswept hills by height and temperature.
    if (c.mountain > 0.35 && h > 150) return ti <= 2 ? BIO.JAGGED_PEAKS : BIO.STONY_PEAKS;
    if (c.mountain > 0.3 && h > 118) {
      if (ti <= 1) return BIO.SNOWY_SLOPES;
      if (ti <= 2) return c.pv < 0 && hi >= 2 ? BIO.MEADOW : BIO.WINDSWEPT_HILLS;
      return ti === 3 ? BIO.SAVANNA_PLATEAU : BIO.BADLANDS;
    }
    if (c.mountain > 0.2 && h > 92 && ti <= 2) return ti === 0 ? BIO.SNOWY_SLOPES : BIO.WINDSWEPT_HILLS;
    // Plateaus.
    if (c.plateau > 0.5) {
      if (ti === 4) return hi >= 3 ? BIO.WOODED_BADLANDS : BIO.BADLANDS;
      if (ti === 3) return BIO.SAVANNA_PLATEAU;
      if (ti === 0) return BIO.SNOWY_PLAINS;
      return BIO.MEADOW;
    }
    // Hot, dry inland highlands become badlands.
    if (ti === 4 && c.cont > 0.25 && c.eros < 0.15) {
      if (c.pv > 0.45) return BIO.ERODED_BADLANDS;
      return hi >= 3 ? BIO.WOODED_BADLANDS : BIO.BADLANDS;
    }
    return MIDDLE[ti][hi];
  }
}
