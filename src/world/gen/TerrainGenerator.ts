import {
  CHUNK_SIZE, COLUMN_AREA, SEA_LEVEL, SECTIONS_PER_CHUNK, SECTION_VOLUME, WORLD_HEIGHT,
  columnIndex, sectionIndex,
} from '../constants';
import * as B from '../blocks';
import * as BIO from '../biomes';
import { FractalNoise, lerp, smoothstep } from './noise';
import { hashFloat, hashInts, Random } from './random';

/** Result of generating one chunk column (transferable between threads). */
export interface GeneratedChunk {
  cx: number;
  cz: number;
  sections: (Uint16Array | null)[];
  biomes: Uint8Array;
}

/**
 * Common interface for every dimension's generator. Future dimensions
 * (nether, end, flat, void) implement this and are selected through
 * the dimension registry.
 */
export interface ChunkGenerator {
  readonly seed: number;
  readonly id: string;
  generate(cx: number, cz: number): GeneratedChunk;
  /** Approximate spawn column (x, z) near the origin. */
  findSpawnColumn(): { x: number; z: number };
}

export interface ColumnSample {
  /** y of the top terrain block (before water). */
  height: number;
  biome: number;
  mountain: number;
}

/** Feature placed by the generator, e.g. a tree. */
interface TreeSpec {
  x: number;
  y: number; // y of the lowest log
  z: number;
  kind: 'oak' | 'birch' | 'spruce';
  height: number;
  salt: number;
}

/** Shared mutable view while a chunk is generated. */
class ProtoChunk {
  readonly sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
  readonly biomes = new Uint8Array(COLUMN_AREA);
  constructor(readonly cx: number, readonly cz: number) {}

  get(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT) return B.AIR;
    const s = this.sections[y >> 4];
    return s ? s[sectionIndex(x, y & 15, z)] : B.AIR;
  }

  set(x: number, y: number, z: number, id: number): void {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    let s = this.sections[y >> 4];
    if (!s) {
      if (id === B.AIR) return;
      s = this.sections[y >> 4] = new Uint16Array(SECTION_VOLUME);
    }
    s[sectionIndex(x, y & 15, z)] = id;
  }

  /** Set using world coordinates, ignoring positions outside this chunk. */
  setWorld(wx: number, y: number, wz: number, id: number, replace: (prev: number) => boolean): void {
    const lx = wx - this.cx * CHUNK_SIZE;
    const lz = wz - this.cz * CHUNK_SIZE;
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
    if (replace(this.get(lx, y, lz))) this.set(lx, y, lz, id);
  }
}

const TREE_ATTEMPTS = 10;
const TREE_REACH = 3; // max horizontal leaf radius

/**
 * The overworld generator. Pipeline:
 *   1. climate + shape noise -> column height and biome
 *   2. base terrain (stone, water, bedrock)
 *   3. surface rules per biome (grass/dirt, sand/sandstone, snow, gravel)
 *   4. carvers (caves, ravines) - reserved for a later stage
 *   5. features (trees, vegetation; ores later)
 *   6. structures - reserved for a later stage
 * Every step is a pure function of (seed, coordinates), so the same seed
 * always yields the same world regardless of generation order.
 */
export class OverworldGenerator implements ChunkGenerator {
  readonly id = 'blockbound:overworld';
  private continental: FractalNoise;
  private erosion: FractalNoise;
  private peaks: FractalNoise;
  private detail: FractalNoise;
  private temperature: FractalNoise;
  private humidity: FractalNoise;
  private surfaceNoise: FractalNoise;

  constructor(readonly seed: number) {
    const rng = new Random(seed);
    this.continental = new FractalNoise(rng.nextUint(), 5, 0.5);
    this.erosion = new FractalNoise(rng.nextUint(), 4, 0.5);
    this.peaks = new FractalNoise(rng.nextUint(), 5, 0.5);
    this.detail = new FractalNoise(rng.nextUint(), 4, 0.5);
    this.temperature = new FractalNoise(rng.nextUint(), 3, 0.5);
    this.humidity = new FractalNoise(rng.nextUint(), 3, 0.5);
    this.surfaceNoise = new FractalNoise(rng.nextUint(), 2, 0.5);
  }

  /** Pure function of (seed, x, z). */
  sampleColumn(x: number, z: number): ColumnSample {
    const cont = this.continental.sample2(x / 1100, z / 1100) * 1.7 + 0.12;
    const eros = this.erosion.sample2(x / 520, z / 520) * 1.6;
    const ridge = this.peaks.ridged2(x / 400, z / 400);
    const detail = this.detail.sample2(x / 96, z / 96);

    const land = smoothstep(-0.24, -0.06, cont);
    const oceanH = SEA_LEVEL - 5 - smoothstep(-0.24, -0.7, cont) * 24;
    const landH = SEA_LEVEL + 2 + smoothstep(-0.06, 0.7, cont) * 20;
    let height = lerp(oceanH, landH, land);
    const hilliness = 3 + 10 * smoothstep(-0.05, 0.6, cont) * smoothstep(0.6, -0.1, eros);
    height += detail * (land * hilliness + (1 - land) * 4);
    const mountain = smoothstep(0.0, -0.55, eros) * smoothstep(-0.05, 0.25, cont);
    height += mountain * (ridge * ridge * 100 + ridge * 12);

    const h = Math.max(4, Math.min(WORLD_HEIGHT - 40, Math.floor(height)));
    const temp = this.temperature.sample2(x / 2200, z / 2200) * 1.8;
    const hum = this.humidity.sample2(x / 1900, z / 1900) * 1.8;
    return { height: h, biome: this.pickBiome(h, cont, mountain, temp, hum), mountain };
  }

  private pickBiome(h: number, cont: number, mountain: number, temp: number, hum: number): number {
    if (h < SEA_LEVEL - 1) return cont < -0.45 ? BIO.DEEP_OCEAN : BIO.OCEAN;
    if (mountain > 0.35 && h > 100) return BIO.MOUNTAINS;
    if (h <= SEA_LEVEL + 2 && cont < 0.1 && temp > -0.35) return BIO.BEACH;
    if (temp > 0.3 && hum < 0.05) return BIO.DESERT;
    if (temp < -0.4) return BIO.TAIGA;
    if (hum > 0.42) return BIO.BIRCH_FOREST;
    if (hum > 0.1) return BIO.FOREST;
    return BIO.PLAINS;
  }

  generate(cx: number, cz: number): GeneratedChunk {
    const chunk = new ProtoChunk(cx, cz);
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    // Sample an 18x18 area so slopes at the edges are known.
    const P = CHUNK_SIZE + 2;
    const heights = new Int32Array(P * P);
    const biomes = new Uint8Array(P * P);
    for (let dz = 0; dz < P; dz++) {
      for (let dx = 0; dx < P; dx++) {
        const s = this.sampleColumn(ox + dx - 1, oz + dz - 1);
        heights[dz * P + dx] = s.height;
        biomes[dz * P + dx] = s.biome;
      }
    }

    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const pi = (z + 1) * P + (x + 1);
        const h = heights[pi];
        const biome = biomes[pi];
        chunk.biomes[columnIndex(x, z)] = biome;
        const slope = Math.max(
          Math.abs(h - heights[pi - 1]), Math.abs(h - heights[pi + 1]),
          Math.abs(h - heights[pi - P]), Math.abs(h - heights[pi + P]),
        );
        this.fillColumn(chunk, x, z, ox + x, oz + z, h, biome, slope);
      }
    }

    // Carvers would run here (later stage).
    this.placeTrees(chunk);
    this.placeVegetation(chunk, heights, biomes);
    return { cx, cz, sections: chunk.sections, biomes: chunk.biomes };
  }

  private surfaceFor(wx: number, wz: number, h: number, biome: number, slope: number) {
    const n = this.surfaceNoise.sample2(wx / 24, wz / 24);
    const depth = 3 + Math.floor((n + 1) * 1.5);
    let top = B.GRASS_BLOCK, filler = B.DIRT, deep = B.STONE, deepDepth = 0;
    if (h < SEA_LEVEL) {
      // Underwater floor.
      const deepWater = h < SEA_LEVEL - 6;
      top = deepWater ? (n > 0.15 ? B.GRAVEL : B.SAND) : (n < -0.35 ? B.CLAY : B.SAND);
      if (deepWater && n < -0.3) top = B.DIRT;
      filler = top === B.CLAY ? B.SAND : top;
      if (top === B.DIRT) filler = B.DIRT;
    } else if (biome === BIO.DESERT) {
      top = B.SAND; filler = B.SAND; deep = B.SANDSTONE; deepDepth = 3;
    } else if (biome === BIO.BEACH) {
      top = B.SAND; filler = B.SAND; deep = B.SANDSTONE; deepDepth = 1;
    } else if (biome === BIO.MOUNTAINS) {
      const snowLine = 150 + Math.floor(n * 8);
      if (h >= snowLine) { top = B.SNOW_BLOCK; filler = slope > 3 ? B.STONE : B.SNOW_BLOCK; }
      else if (slope > 2) { top = B.STONE; filler = B.STONE; }
      else if (h > 125 && n > 0.2) { top = B.GRAVEL; filler = B.STONE; }
    } else if (slope > 4) {
      top = B.STONE; filler = B.STONE;
    }
    return { top, filler, depth, deep, deepDepth };
  }

  private fillColumn(chunk: ProtoChunk, x: number, z: number, wx: number, wz: number, h: number, biome: number, slope: number): void {
    const s = this.surfaceFor(wx, wz, h, biome, slope);
    const maxY = Math.max(h, SEA_LEVEL);
    for (let y = 0; y <= maxY; y++) {
      let id: number;
      if (y === 0 || (y <= 4 && hashFloat(this.seed, wx, y, wz, 11) < (5 - y) / 5)) id = B.BEDROCK;
      else if (y <= h) {
        const d = h - y;
        if (d === 0) id = s.top;
        else if (d <= s.depth) id = s.filler;
        else if (d <= s.depth + s.deepDepth) id = s.deep;
        else id = B.STONE;
      } else id = B.WATER;
      chunk.set(x, y, z, id);
    }
  }

  private treeDensity(biome: number): number {
    switch (biome) {
      case BIO.FOREST: return 0.75;
      case BIO.BIRCH_FOREST: return 0.7;
      case BIO.TAIGA: return 0.6;
      case BIO.PLAINS: return 0.025;
      case BIO.MOUNTAINS: return 0.06;
      default: return 0;
    }
  }

  /** Deterministic tree candidates rooted in chunk (cx, cz). */
  private treesInChunk(cx: number, cz: number, filter: (x: number, z: number) => boolean): TreeSpec[] {
    const out: TreeSpec[] = [];
    for (let i = 0; i < TREE_ATTEMPTS; i++) {
      const r = hashInts(this.seed, cx, cz, i, 0x7aee);
      const x = cx * CHUNK_SIZE + (r & 15);
      const z = cz * CHUNK_SIZE + ((r >>> 4) & 15);
      if (!filter(x, z)) continue;
      const s = this.sampleColumn(x, z);
      if (s.height < SEA_LEVEL) continue;
      if (hashFloat(this.seed, x, z, 0x7ee5) >= this.treeDensity(s.biome)) continue;
      // Only grow on gentle, grassy ground.
      const slope = Math.max(
        Math.abs(s.height - this.sampleColumn(x + 1, z).height),
        Math.abs(s.height - this.sampleColumn(x - 1, z).height),
        Math.abs(s.height - this.sampleColumn(x, z + 1).height),
        Math.abs(s.height - this.sampleColumn(x, z - 1).height),
      );
      const surf = this.surfaceFor(x, z, s.height, s.biome, slope);
      if (surf.top !== B.GRASS_BLOCK) continue;
      let kind: TreeSpec['kind'] = 'oak';
      if (s.biome === BIO.TAIGA || s.biome === BIO.MOUNTAINS) kind = 'spruce';
      else if (s.biome === BIO.BIRCH_FOREST) kind = (r >>> 8) % 5 === 0 ? 'oak' : 'birch';
      else if (s.biome === BIO.FOREST && (r >>> 8) % 5 === 0) kind = 'birch';
      const hr = (r >>> 12) & 0xff;
      const height = kind === 'oak' ? 4 + (hr % 3) : kind === 'birch' ? 5 + (hr % 3) : 6 + (hr % 4);
      if (s.height + height + 3 >= WORLD_HEIGHT) continue;
      out.push({ x, y: s.height + 1, z, kind, height, salt: r });
    }
    return out;
  }

  private placeTrees(chunk: ProtoChunk): void {
    const minX = chunk.cx * CHUNK_SIZE, minZ = chunk.cz * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1, maxZ = minZ + CHUNK_SIZE - 1;
    const reaches = (x: number, z: number) =>
      x + TREE_REACH >= minX && x - TREE_REACH <= maxX && z + TREE_REACH >= minZ && z - TREE_REACH <= maxZ;
    const isAir = (p: number) => p === B.AIR || p === B.SHORT_GRASS || p === B.FERN;
    const logOk = (p: number) => isAir(p) || p === B.OAK_LEAVES || p === B.BIRCH_LEAVES || p === B.SPRUCE_LEAVES;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const t of this.treesInChunk(chunk.cx + dx, chunk.cz + dz, reaches)) {
          const log = t.kind === 'oak' ? B.OAK_LOG : t.kind === 'birch' ? B.BIRCH_LOG : B.SPRUCE_LOG;
          const leaves = t.kind === 'oak' ? B.OAK_LEAVES : t.kind === 'birch' ? B.BIRCH_LEAVES : B.SPRUCE_LEAVES;
          const top = t.y + t.height - 1;
          const leaf = (x: number, y: number, z: number) => chunk.setWorld(x, y, z, leaves, isAir);
          if (t.kind === 'spruce') {
            leaf(t.x, top + 1, t.z);
            leaf(t.x, top + 2, t.z);
            const bottom = t.y + 2 + (t.salt >>> 20) % 2;
            for (let y = top; y >= bottom; y--) {
              const k = top + 1 - y;
              let r = k === 1 ? 1 : (k % 2 === 0 ? 1 : 2) + (k > 5 ? 1 : 0);
              if (y === bottom && r > 1) r--;
              for (let lz = -r; lz <= r; lz++) for (let lx = -r; lx <= r; lx++) {
                if (lx * lx + lz * lz > r * r + (r > 1 ? 1 : 0)) continue;
                if (r === 1 && lx !== 0 && lz !== 0) continue;
                leaf(t.x + lx, y, t.z + lz);
              }
            }
          } else {
            for (let y = top - 2; y <= top + 1; y++) {
              const dy = y - (top + 1);
              const r = dy >= -1 ? 1 : 2;
              for (let lz = -r; lz <= r; lz++) for (let lx = -r; lx <= r; lx++) {
                if (Math.abs(lx) === r && Math.abs(lz) === r) {
                  if (dy === 0) continue;
                  if (hashFloat(t.salt, lx, y, lz) < 0.5) continue;
                }
                leaf(t.x + lx, y, t.z + lz);
              }
            }
          }
          for (let y = t.y; y <= top; y++) chunk.setWorld(t.x, y, t.z, log, logOk);
          chunk.setWorld(t.x, t.y - 1, t.z, B.DIRT, (p) => p === B.GRASS_BLOCK);
        }
      }
    }
  }

  private placeVegetation(chunk: ProtoChunk, heights: Int32Array, biomes: Uint8Array): void {
    const P = CHUNK_SIZE + 2;
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const pi = (z + 1) * P + (x + 1);
        const h = heights[pi];
        if (h < SEA_LEVEL || h + 1 >= WORLD_HEIGHT) continue;
        const ground = chunk.get(x, h, z);
        if (chunk.get(x, h + 1, z) !== B.AIR) continue;
        const wx = chunk.cx * CHUNK_SIZE + x, wz = chunk.cz * CHUNK_SIZE + z;
        const r = hashFloat(this.seed, wx, wz, 0x9ea5);
        const biome = biomes[pi];
        let plant = B.AIR;
        if (ground === B.GRASS_BLOCK) {
          switch (biome) {
            case BIO.PLAINS:
              if (r < 0.2) plant = B.SHORT_GRASS;
              else if (r < 0.225) plant = r < 0.2125 ? B.DANDELION : B.POPPY;
              break;
            case BIO.FOREST:
            case BIO.BIRCH_FOREST:
              if (r < 0.1) plant = B.SHORT_GRASS;
              else if (r < 0.115) plant = r < 0.108 ? B.DANDELION : B.POPPY;
              break;
            case BIO.TAIGA:
              if (r < 0.08) plant = B.FERN;
              else if (r < 0.14) plant = B.SHORT_GRASS;
              break;
            case BIO.MOUNTAINS:
              if (r < 0.04) plant = B.SHORT_GRASS;
              break;
            default:
              if (r < 0.05) plant = B.SHORT_GRASS;
          }
        } else if (ground === B.SAND && biome === BIO.DESERT && r < 0.006) {
          plant = B.DEAD_BUSH;
        }
        if (plant !== B.AIR) chunk.set(x, h + 1, z, plant);
      }
    }
  }

  findSpawnColumn(): { x: number; z: number } {
    // Spiral outwards in 8-block steps looking for dry, gentle land.
    for (let ring = 0; ring < 64; ring++) {
      for (let i = -ring; i <= ring; i++) {
        for (const [dx, dz] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
          const x = dx * 8, z = dz * 8;
          const s = this.sampleColumn(x, z);
          if (s.height > SEA_LEVEL && s.height < 110 && s.biome !== BIO.BEACH) return { x, z };
        }
      }
    }
    return { x: 0, z: 0 };
  }
}

/** Dimension registry entry - future dimensions plug in here. */
export interface DimensionType {
  id: string;
  hasSkyLight: boolean;
  createGenerator(seed: number): ChunkGenerator;
}

export const DIMENSIONS: Record<string, DimensionType> = {
  'blockbound:overworld': {
    id: 'blockbound:overworld',
    hasSkyLight: true,
    createGenerator: (seed) => new OverworldGenerator(seed),
  },
};

export function createGenerator(dimension: string, seed: number): ChunkGenerator {
  const d = DIMENSIONS[dimension];
  if (!d) throw new Error(`Unknown dimension ${dimension}`);
  return d.createGenerator(seed);
}
