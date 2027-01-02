import { Geodes } from './features/geodes';
import { Hollows } from './features/hollows';
import { Seas } from './features/seas';
import { needsWide, Plants, tree, TREE_SOIL, woodCount } from './features/plants';
import { Ground, type Plot } from './java/ground';
import { JavaLand, type LandKind } from './java/land';
import { flatTop, type FlatPlan } from './variants';
import { breath } from './breath';
import {
  CHUNK_SIZE, COLUMN_AREA, MAX_Y, MIN_Y, SEA_LEVEL, SECTIONS_PER_CHUNK, SECTION_ZERO, LAND_TOP, columnIndex,
} from '../constants';
import * as B from '../blocks';
import * as BIO from '../biomes';
import { FractalNoise, smoothstep } from './noise';
import { vineBehind, vineHolds } from '../rules';
import { Random, mix32 } from './random';
import { ProtoChunk, hash4, hashF } from './proto';
import { Deep } from './deep';
import { putUnder } from '../deepen';
import { Climate, newColumnClimate, type ColumnClimate } from './climate';
import {
  F_CHEESE, F_NOODLE_A, F_NOODLE_B, F_SPAG_A, F_SPAG_B, F_TERRAIN, F_WIDTH, FIELDS, LAT_H, NoiseLattice, columnLevels, levelValue,
} from './lattice';
import { growTree, nestSpot, MAX_TREE_REACH, type TreeKind, type TreeSpec, type TreeWriter } from './features/trees';
import { ORE_FEATURES, placeBlob, type BlobFeature } from './features/ores';
import { columnOver, CURRENT } from '../bubbles';
import { Ruins, type RuinLand } from './ruins';
import { readExplored, Structures } from './structures';
import { hauntsIn, type HauntPlace } from './structures/haunts';
import { KINDS } from './structures/kinds';
import { Page, type Remains } from './structures/page';
import type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';

/**
 * Stage 2 overworld generator (version 2; version 3 adds the steps marked 3;
 * version 4 has the underground of deep.ts in place of steps 4, 5, 7 and 11,
 * and the versions before get theirs from it below y 0).
 *
 * Pipeline per chunk column:
 *   1. climate       2D climate noise -> terrain height, 3D amplitude, biome (climate.ts)
 *   2. terrain       stone from a 3D density (heightmap + interpolated 3D noise for
 *                    overhangs and cliffs), bedrock floor, sea filled to SEA_LEVEL
 *   3. surface       biome surface rules (grass/dirt, sand/sandstone, terracotta bands,
 *                    snow, gravel, podzol, ...), badlands hoodoos
 *   4. carvers       noise caves: cheese caverns, spaghetti tunnels, noodle caves and
 *                    ravines. Caves under seas and rivers are flooded; dry caves get
 *                    lava lakes below y = 10; a stone barrier separates the two.
 *   5. ores          granite/diorite/andesite/dirt/gravel blobs, then 8 ores with
 *                    depth distributions (features/ores.ts)
 *   6. lakes         small surface lakes in flat ground
 *   7. springs       water/lava sources in cave and cliff walls (they flow into
 *                    waterfalls once loaded; see fluidTicks)
 *  7b. structures    5: villages, temples, dungeons (structures/index.ts); 3: ruined portals (ruins.ts)
 *   8. trees         13 tree / huge-mushroom shapes chosen per biome (features/trees.ts)
 *   9. vegetation    grass, ferns, flowers, tall plants, mushrooms, cacti, sugar cane,
 *                    lily pads, dead bushes
 *  10. freeze        ice on cold water, snow layers on cold ground and leaves
 *  11. magma         3: magma on the floors of flooded caves, and the bubble columns over it
 *
 * Everything is a pure function of (seed, position): features that cross chunk
 * borders (trees, lakes, ore blobs) are computed from deterministic candidates
 * in the 3x3 neighbouring chunks and validated with pure terrain queries, so a
 * chunk's content never depends on generation order.
 *
 * Version 6 (Stage 12) has Java Edition's own land in place of steps 1 to 3
 * (java/land.ts, java/ground.ts), its woods and plants in 8 and 9
 * (features/plants.ts), and what grows in the caves that are biomes of their own.
 *
 * Worlds of versions 2 to 4 get the structures as well, but only where nobody
 * has been (`explored`): there the depths come just before 7b.
 */

const BORDER = 2; // climate is sampled for the chunk plus a 2-column border
const P = CHUNK_SIZE + BORDER * 2; // 20
const LAVA_LEVEL = 10;
const TREE_CACHE_LIMIT = 4096;
const CLIMATE_CACHE_LIMIT = 50000;

export interface TerrainColumn {
  climate: ColumnClimate;
  /** Top solid block before carving (exact, including 3D shaping). */
  surface: number;
}

/** Sea, river and ocean columns: surface below sea level. */
function isWetHeight(h: number): boolean {
  return Math.floor(h) < SEA_LEVEL;
}

/**
 * Seagrass per biome: the share of the floor it covers and how much of it is
 * tall (vanilla SEAGRASS_* placements: 32 to 80 tries a chunk, 30-80% tall;
 * none under the ice).
 */
const SEAGRASS: Record<string, [number, number]> = {
  ocean: [0.17, 0.3], cold_ocean: [0.12, 0.3], lukewarm_ocean: [0.17, 0.3], warm_ocean: [0.27, 0.3],
  deep_ocean: [0.17, 0.8], deep_cold_ocean: [0.14, 0.8], deep_lukewarm_ocean: [0.17, 0.8], deep_warm_ocean: [0.27, 0.8],
  river: [0.17, 0.4], swamp: [0.22, 0.6], mangrove_swamp: [0.22, 0.6],
};

/** Vanilla HAS_RUINED_PORTAL_* biome tags. */
function ruinLand(biome: number): RuinLand {
  const name = BIO.biomeById(biome).name.slice('blockbound:'.length);
  return /ocean/.test(name) ? 'ocean' : name === 'desert' ? 'desert' : /jungle/.test(name) ? 'jungle' : /swamp/.test(name) ? 'swamp'
    : /badlands|windswept|plateau|peaks|slopes|stony|meadow|cherry_grove/.test(name) ? 'mountain' : 'plain';
}

// Replacement rules for tree placement.
const PLANTLIKE = new Uint8Array(B.BLOCK_COUNT);
for (const b of B.BLOCKS) {
  PLANTLIKE[b.id] = b.id === B.AIR || b.renderType === 'cross' || b.renderType === 'vine' || b.id === B.SNOW ? 1 : 0;
}
const IS_LEAVES = new Uint8Array(B.BLOCK_COUNT);
for (const id of [B.OAK_LEAVES, B.BIRCH_LEAVES, B.SPRUCE_LEAVES, B.JUNGLE_LEAVES, B.ACACIA_LEAVES, B.DARK_OAK_LEAVES]) IS_LEAVES[id] = 1;
const canLeaf = (p: number) => PLANTLIKE[p] === 1;
const canLog = (p: number) => PLANTLIKE[p] === 1 || IS_LEAVES[p] === 1;
const isAirOnly = (p: number) => p === B.AIR;
const STONELIKE = new Uint8Array(B.BLOCK_COUNT);
for (const id of [B.STONE, B.GRANITE, B.DIORITE, B.ANDESITE]) STONELIKE[id] = 1;

/** Cave carving parameters (tuned so roughly 6-10% of the underground is open). */
const CAVE_MIN_Y = 5;

interface LakeSpec {
  x: number; y: number; z: number;
  blobs: [number, number, number, number, number][]; // cx, cz, rx, ry, rz (centred at y)
  minX: number; maxX: number; minZ: number; maxZ: number;
}

export class OverworldGenerator implements ChunkGenerator {
  /** The caves and all else underground since version 4, and what is below y 0 in versions before. */
  readonly deep: Deep;
  /** The new underground, all the way up? */
  private readonly whole: boolean;
  readonly id = 'blockbound:overworld';
  readonly climate: Climate;
  readonly lattice: NoiseLattice;
  private surfaceNoise: FractalNoise;
  private patchNoise: FractalNoise;
  private ravineMask: FractalNoise;
  private ravineLine: FractalNoise;
  private ravineFloor: FractalNoise;
  private hoodoo: FractalNoise;
  private flowerNoise: FractalNoise;
  private badlandsBands: Uint16Array;
  private climateCache = new Map<number, ColumnClimate>();
  private surfaceCache = new Map<number, number>();
  private treeCache = new Map<number, TreeSpec[]>();
  private lakeCache = new Map<number, LakeSpec | null>();
  private levels = new Float64Array(LAT_H * FIELDS);

  /** Java's land and what it is made of, and what grows on it, in worlds that have it (version 6). */
  readonly land: JavaLand | null;
  private readonly soil: Ground | null;
  private readonly plants: Plants | null;
  private readonly hollows: Hollows | null;
  private readonly column = new Float64Array((MAX_Y - MIN_Y) / 8 + 1);

  /** Amethyst geodes, in worlds that have them. */
  readonly geodes: Geodes | null;
  /** Kelp, reefs, icebergs and glow lichen, likewise. */
  readonly seas: Seas | null;

  /** Ruined portals, in worlds that have them. */
  readonly ruins: Ruins | null;

  /** Villages, temples, dungeons and all the rest, in worlds that have them. */
  readonly structures: Structures | null;

  /** How high land may be, and where the sea stands. */
  private readonly roof: number = LAND_TOP;
  private readonly sea: number = SEA_LEVEL;
  /** A superflat world of layers: what it is made of, and its top. */
  readonly flat: FlatPlan | null;
  private readonly flatAt: ColumnClimate | null = null;
  /** The one biome there is, in such a world. */
  private readonly only: number | undefined;

  constructor(readonly seed: number, readonly version = 2, explored?: string, kind: LandKind & { bare?: boolean; flat?: FlatPlan | null } = {}) {
    if (kind.amplified) this.roof = MAX_Y;
    this.only = kind.biome;
    const flat = this.flat = kind.flat ?? null;
    if (flat) {
      this.roof = MAX_Y; this.sea = MIN_Y - 1;
      this.flatAt = { ...newColumnClimate(), height: flatTop(flat), amp: 0, biome: flat.biome };
    }
    this.land = version < 6 || flat ? null : new JavaLand(seed, undefined, kind);
    this.soil = version < 6 ? null : new Ground(seed, this.roof);
    this.plants = version < 6 ? null : new Plants(seed, { top: (x, z) => this.surfaceAt(x, z), biome: (x, z) => this.climateAt(x, z).biome, sea: this.sea, roof: this.roof });
    this.ruins = version < 3 || kind.bare || (flat && !flat.portals) ? null : new Ruins(seed, {
      land: (x, z) => ruinLand(this.climateAt(x, z).biome), surface: (x, z) => this.surfaceAt(x, z), column: (x, z) => this.groundColumn(x, z),
      cold: (x, y, z) => BIO.isColdAt(BIO.biomeById(this.climateAt(x, z).biome), y),
    });
    this.hollows = version < 6 || flat ? null : new Hollows(seed, {
      probe: (x, y, z) => { const s = this.surfaceAt(x, z); return y > s ? (y <= SEA_LEVEL ? B.WATER : B.AIR) : this.openAt(x, y, z, s); },
      biome: (x, y, z) => this.land!.below(x, y, z), top: (x, z) => this.surfaceAt(x, z), layers: (x, z) => this.land!.layers(this.land!.near(x, z)),
      soil: (x, z) => this.rootsOk(x, z, this.surfaceAt(x, z), false) && !this.structures?.covers(x, z) && !this.ruins?.covers(x, z),
    });
    this.geodes = version < 6 ? null : new Geodes(seed, (x, y, z) => y < this.surfaceAt(x, z) && this.openAt(x, y, z, this.surfaceAt(x, z)) < 0 && !this.lakesNear(x, z, 0));
    this.seas = version < 6 ? null : new Seas(seed, { biome: (x, z) => this.climateAt(x, z).biome, floor: (x, z) => this.surfaceAt(x, z) });
    const known = flat ? null : readExplored(explored), older = new Set(explored?.split(' '));
    this.structures = (version < 5 && !known) || kind.bare || (flat && !flat.structures.length) ? null : new Structures(flat ? KINDS.filter((k) => flat.structures.includes(k.name)) : KINDS, {
      seed, surface: (x, z) => this.surfaceAt(x, z), column: (x, z) => this.groundColumn(x, z), biome: (x, z) => this.climateAt(x, z).biome, ...(this.land && { below: (x: number, y: number, z: number) => this.land!.below(x, y, z) }), ...(flat && { below: () => flat.biome }),
      wet: (x, z) => (flat ? flat.layers.at(-1)?.[0] === B.WATER : isWetHeight(this.climateAt(x, z).height)), lake: (x, z, margin) => this.lakesNear(x, z, margin) !== null,
    }, known, (b) => this.ruins?.boxes(b) ?? [], version >= 7 ? undefined : version < 5 || explored === undefined ? () => true : (cx, cz) => older.has(`t:${cx},${cz}`));
    this.climate = new Climate(seed);
    this.whole = version >= 4;
    this.deep = new Deep(seed, { surface: (x, z) => this.surfaceAt(x, z), biome: (x, z) => this.climateAt(x, z).biome, ...(this.land && { below: (x: number, y: number, z: number) => this.land!.below(x, y, z) }) }, !this.whole, this.roof);
    if (!this.whole) this.under = (cx, cz) => this.deep.under(cx, cz);
    this.lattice = new NoiseLattice(seed);
    const rng = new Random(seed ^ 0x0f7e2a);
    this.surfaceNoise = new FractalNoise(rng.nextUint(), 3, 0.5);
    this.patchNoise = new FractalNoise(rng.nextUint(), 2, 0.5);
    this.ravineMask = new FractalNoise(rng.nextUint(), 2, 0.5);
    this.ravineLine = new FractalNoise(rng.nextUint(), 3, 0.5);
    this.ravineFloor = new FractalNoise(rng.nextUint(), 2, 0.5);
    this.hoodoo = new FractalNoise(rng.nextUint(), 2, 0.5);
    this.flowerNoise = new FractalNoise(rng.nextUint(), 2, 0.5);
    this.badlandsBands = this.makeBands(rng);
  }

  /** Worlds from before version 4 end at y 0: what goes below (see world/deepen.ts). */
  readonly under?: (cx: number, cz: number) => GeneratedChunk;

  // ---------------------------------------------------------------------------
  // Pure column queries (shared by generation and cross-chunk features)
  // ---------------------------------------------------------------------------

  private static key(x: number, z: number): number {
    return (x + 0x2000000) * 0x4000000 + (z + 0x2000000);
  }

  /** Climate of a column (cached; pure). */
  climateAt(x: number, z: number): ColumnClimate {
    if (this.flatAt) return this.flatAt;
    const k = OverworldGenerator.key(x, z);
    let c = this.climateCache.get(k);
    if (c) return c;
    c = this.land ? this.javaClimate(x, z) : this.climate.sample(x, z, newColumnClimate());
    // Keep overhangs away from the sea so shorelines stay heightmap-exact.
    if (c.amp > 0) c.amp = Math.min(c.amp, Math.max(0, c.height - SEA_LEVEL - 4));
    if (this.climateCache.size >= CLIMATE_CACHE_LIMIT) this.trim(this.climateCache, CLIMATE_CACHE_LIMIT);
    this.climateCache.set(k, c);
    return c;
  }

  /** Version 6: Java's climate of a column, and the top of its land with the pools of swamps and the spires of badlands. */
  private javaClimate(x: number, z: number): ColumnClimate {
    const s = this.land!.near(x, z), top = this.land!.top(x, z);
    const height = this.soil!.pool(s.biome, x, z, top) ? top - 1 : s.biome === BIO.ERODED_BADLANDS ? this.soil!.spire(x, z, top) : top;
    return { height, amp: 0, biome: s.biome, cont: s.c, eros: s.e, pv: s.pv, temp: s.t, humid: s.h, river: s.biome === BIO.RIVER || s.biome === BIO.FROZEN_RIVER ? 1 : 0, mountain: 0, plateau: 0 };
  }
  /** Is the land steep here, towards the north or the east (Java looks at no others)? */
  private steepAt(x: number, z: number): boolean {
    return this.surfaceAt(x, z + 1) >= this.surfaceAt(x, z - 1) + 4 || this.surfaceAt(x - 1, z) >= this.surfaceAt(x + 1, z) + 4;
  }

  /** Version 6: rock, sea and ground of one column. Returns its top. */
  private fillJava(chunk: ProtoChunk, x: number, z: number, wx: number, wz: number, biome: number, s: number, steep: boolean): number {
    const lv = this.column, land = this.land!, sure = land.column(wx, wz, lv), own = land.top(wx, wz), solid = (y: number) => y <= sure || y > own || JavaLand.solid(lv, y) > 0;
    this.deep.fill(chunk, x, z, 4);
    for (let y = 5; y <= s; y++) {
      if (y > SEA_LEVEL ? solid(y) : y <= sure || solid(y)) chunk.set(x, y, z, y < 8 && hashF(this.seed ^ 0xdee9, wx, y, wz) < 1 - y / 8 ? B.DEEPSLATE : B.STONE);
      else if (y <= SEA_LEVEL) chunk.set(x, y, z, B.WATER);
    }
    for (let y = s + 1; y <= SEA_LEVEL; y++) chunk.set(x, y, z, B.WATER);
    const get = (y: number) => chunk.get(x, y, z), set = (y: number, id: number) => chunk.set(x, y, z, id);
    this.soil!.lay({ x: wx, z: wz, biome, steep }, Math.max(s, s < SEA_LEVEL ? SEA_LEVEL : s), Math.max(8, Math.min(sure, s) - 40), Math.min(sure, s), get, set);
    const berg = this.soil!.berg(biome, wx, wz, false);
    if (berg) for (let y = this.roof - 2; y > s; y--) { const id = berg(y, y <= SEA_LEVEL); if (id) chunk.set(x, y, z, id); }
    const under = land.layers(land.near(wx, wz));
    if (under) for (let i = 0; i < under.length; i++) {
      const b = under[i];
      if (b !== BIO.SULFUR_CAVES && b !== BIO.ICE_CAVES) continue;
      for (let y = MIN_Y + i * 4, k = 0; k < 4; k++, y++) { const cur = chunk.get(x, y, z); if (cur !== B.STONE && cur !== B.DEEPSLATE) continue; const id = this.soil!.bandBelow(b, wx, y, wz); if (id) chunk.set(x, y, z, id); }
    }
    return s;
  }

  private trim<K, V>(m: Map<K, V>, limit: number): void {
    let n = limit >> 2;
    for (const k of m.keys()) { m.delete(k); if (--n <= 0) break; }
  }

  /** Terrain density at y for a column with the given climate and lattice levels. */
  private density(c: ColumnClimate, levels: Float64Array, y: number): number {
    const base = Math.floor(c.height) + 0.5;
    return base - y + (c.amp > 0 ? c.amp * levelValue(levels, F_TERRAIN, y) * 1.6 : 0);
  }

  /** Exact top solid y before carving (pure; cached). */
  surfaceAt(x: number, z: number): number {
    const c = this.climateAt(x, z);
    if (c.amp === 0) return Math.floor(c.height);
    const k = OverworldGenerator.key(x, z);
    const hit = this.surfaceCache.get(k);
    if (hit !== undefined) return hit;
    columnLevels(this.lattice, x, z, this.levels);
    const s = this.scanSurface(c, this.levels);
    if (this.surfaceCache.size >= CLIMATE_CACHE_LIMIT) this.trim(this.surfaceCache, CLIMATE_CACHE_LIMIT);
    this.surfaceCache.set(k, s);
    return s;
  }

  private scanSurface(c: ColumnClimate, levels: Float64Array): number {
    if (c.amp === 0) return Math.floor(c.height);
    const top = Math.min(this.roof - 2, Math.ceil(c.height + c.amp * 1.7) + 1);
    const bottom = Math.max(1, Math.floor(c.height - c.amp * 1.7) - 1);
    for (let y = top; y >= bottom; y--) if (this.density(c, levels, y) > 0) return y;
    return bottom;
  }

  /** Ravine shape for a column, or null. Pure 2D. */
  private ravineAt(x: number, z: number): { floor: number; strength: number; dist: number } | null {
    const m = this.ravineMask.sample2(x / 380, z / 380);
    if (m < 0.38) return null;
    const strength = smoothstep(0.38, 0.5, m);
    const dist = Math.abs(this.ravineLine.sample2(x / 140, z / 140));
    if (dist > 0.03) return null;
    const floor = 16 + Math.floor((this.ravineFloor.sample2(x / 90, z / 90) + 1) * 12);
    return { floor, strength, dist };
  }

  /**
   * Is the block carved by a cave or ravine? `s` = surface before carving,
   * `levels` = lattice levels of this column. Pure (flood rules applied separately).
   */
  private carved(y: number, s: number, levels: Float64Array, rav: { floor: number; strength: number; dist: number } | null): boolean {
    if (y < CAVE_MIN_Y || y > s) return false;
    const depth = s - y;
    // Ravines: a lens-shaped crack, widest halfway between floor and surface.
    if (rav && y >= rav.floor) {
      const mid = (rav.floor + s) / 2, half = (s - rav.floor) / 2 + 1;
      const t = (y - mid) / half;
      const w = 0.03 * rav.strength * Math.sqrt(Math.max(0, 1 - t * t * t * t));
      if (rav.dist < w) return true;
    }
    const width = levelValue(levels, F_WIDTH, y);
    // Cheese caves: big caverns and pillars, never too close to the surface.
    if (depth >= 8) {
      const c = levelValue(levels, F_CHEESE, y);
      const th = 0.36 - 0.08 * smoothstep(48, 12, y) + 0.5 * smoothstep(20, 8, depth);
      if (c > th) return true;
    }
    // Spaghetti tunnels; where the width noise is high they may break the surface (cave entrances).
    if (depth >= 4 || (width > 0.3 && depth >= -1)) {
      const a = levelValue(levels, F_SPAG_A, y), b = levelValue(levels, F_SPAG_B, y);
      const tw = 0.05 + 0.04 * (width + 0.6);
      if (a * a + b * b < tw * tw) return true;
    }
    // Noodle caves: thin, winding, only in some regions.
    if (y < 110 && depth >= 6 && width < -0.12) {
      const a = levelValue(levels, F_NOODLE_A, y), b = levelValue(levels, F_NOODLE_B, y);
      if (a * a + b * b < 0.0012) return true;
    }
    return false;
  }

  /** Pure single-block query: is (x, y, z) open (carved) after the cave stage? */
  isCarvedAt(x: number, y: number, z: number): boolean {
    const s = this.surfaceAt(x, z);
    if (this.whole) return this.openAt(x, y, z, s) >= 0;
    if (y > s || y < CAVE_MIN_Y) return false;
    columnLevels(this.lattice, x, z, this.levels);
    const c = this.climateAt(x, z);
    const wet = isWetHeight(c.height);
    if (!wet && y <= SEA_LEVEL + 1 && this.nearWet(x, z)) return false;
    return this.carved(y, s, this.levels, this.ravineAt(x, z));
  }

  /** Version 4: what the caves leave of a block, -1 for rock. */
  private openAt(x: number, y: number, z: number, s: number): number {
    if (y > s || this.flat) return -1;
    const floor = this.seaFloor(x, z), what = this.deep.openAt(x, y, z, s, floor);
    if (what >= 0 || !this.gorge(y, s, this.ravineAt(x, z))) return what;
    return floor === null ? this.deep.caves.content(x, y, z, -1) : s < SEA_LEVEL && y <= SEA_LEVEL ? B.WATER : -1;
  }
  /** Version 4: the lowest floor of a sea or river on this column or within two of it, or null. */
  private seaFloor(x: number, z: number): number | null {
    let low: number | null = null;
    for (let dz = -BORDER; dz <= BORDER; dz++) for (let dx = -BORDER; dx <= BORDER; dx++) {
      const h = this.climateAt(x + dx, z + dz).height;
      if (isWetHeight(h) && (low === null || h < low)) low = Math.floor(h);
    }
    return low;
  }
  /** Is this block in a ravine that is open to the sky? */
  private gorge(y: number, s: number, rav: { floor: number; strength: number; dist: number } | null): boolean {
    if (!rav || y < rav.floor || y > s) return false;
    const t = (y - (rav.floor + s) / 2) / ((s - rav.floor) / 2 + 1);
    return rav.dist < 0.03 * rav.strength * Math.sqrt(Math.max(0, 1 - t * t * t * t));
  }

  /** What of a column is rock, once caves are cut into it. */
  private groundColumn(x: number, z: number): (y: number) => boolean {
    if (this.whole) { const s = this.surfaceAt(x, z); return (y) => y <= s && this.openAt(x, y, z, s) < 0; }
    const s = this.surfaceAt(x, z), levels = new Float64Array(LAT_H * FIELDS), rav = this.ravineAt(x, z), dry = !isWetHeight(this.climateAt(x, z).height), kept = dry && this.nearWet(x, z);
    columnLevels(this.lattice, x, z, levels);
    return (y) => y <= s && ((kept && y <= SEA_LEVEL + 1) || !this.carved(y, s, levels, rav));
  }

  private nearWet(x: number, z: number): boolean {
    for (let dz = -BORDER; dz <= BORDER; dz++) for (let dx = -BORDER; dx <= BORDER; dx++) {
      if (isWetHeight(this.climateAt(x + dx, z + dz).height)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Generation
  // ---------------------------------------------------------------------------

  generate(cx: number, cz: number): GeneratedChunk {
    const chunk = new ProtoChunk(cx, cz);
    if (this.flat) return this.layered(chunk, this.flat);
    const ox = cx * CHUNK_SIZE, oz = cz * CHUNK_SIZE;

    // 1. Climate for the chunk plus a border (for slopes and the flood barrier).
    const cols: ColumnClimate[] = new Array(P * P);
    const wet = new Uint8Array(P * P);
    for (let dz = 0; dz < P; dz++, breath.take?.()) for (let dx = 0; dx < P; dx++) {
      const c = this.climateAt(ox + dx - BORDER, oz + dz - BORDER);
      cols[dz * P + dx] = c;
      wet[dz * P + dx] = isWetHeight(c.height) ? 1 : 0;
    }
    // Exact surfaces for the chunk and a 1-column ring (slopes).
    const surf = new Int32Array(P * P);
    for (let dz = 1; dz < P - 1; dz++, breath.take?.()) for (let dx = 1; dx < P - 1; dx++) {
      surf[dz * P + dx] = this.surfaceAt(ox + dx - BORDER, oz + dz - BORDER);
    }
    const finalTop = new Int32Array(COLUMN_AREA); // top terrain block after hoodoos (pre-carve)
    const levels = new Float64Array(LAT_H * FIELDS), floors: (number | null)[] = [], top = (x: number, z: number) => surf[(z + BORDER) * P + x + BORDER];

    for (let z = 0; z < CHUNK_SIZE; z++) {
      breath.take?.();
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const pi = (z + BORDER) * P + (x + BORDER);
        const c = cols[pi];
        const wx = ox + x, wz = oz + z;
        chunk.biomes[columnIndex(x, z)] = c.biome;
        columnLevels(this.lattice, wx, wz, levels);
        const s = surf[pi];
        const slope = Math.max(
          Math.abs(s - surf[pi - 1]), Math.abs(s - surf[pi + 1]),
          Math.abs(s - surf[pi - P]), Math.abs(s - surf[pi + P]),
        );
        // 2-3. Terrain, sea and surface materials.
        const top = this.land ? this.fillJava(chunk, x, z, wx, wz, c.biome, s, surf[pi + P] >= surf[pi - P] + 4 || surf[pi - 1] >= surf[pi + 1] + 4) : this.fillColumn(chunk, x, z, wx, wz, c, levels, s, slope);
        finalTop[columnIndex(x, z)] = top;

        // 4. Carvers with flood rules.
        let nearWetCol = false;
        if (!wet[pi]) {
          for (let dz = -BORDER; dz <= BORDER && !nearWetCol; dz++) for (let dx = -BORDER; dx <= BORDER; dx++) {
            if (wet[pi + dz * P + dx]) { nearWetCol = true; break; }
          }
        }
        if (this.whole) {
          let low: number | null = null;
          for (let dz = -BORDER; dz <= BORDER; dz++) for (let dx = -BORDER; dx <= BORDER; dx++) { const i = pi + dz * P + dx; if (wet[i] && (low === null || cols[i].height < low)) low = Math.floor(cols[i].height); }
          floors.push(low);
          continue;
        }
        const rav = this.ravineAt(wx, wz);
        for (let y = CAVE_MIN_Y; y <= s; y++) {
          if (!this.carved(y, s, levels, rav)) continue;
          const cur = chunk.get(x, y, z);
          if (cur === B.AIR || cur === B.BEDROCK || B.FLUID_KIND[cur]) continue;
          if (wet[pi]) chunk.set(x, y, z, y <= SEA_LEVEL ? B.WATER : B.AIR);
          else if (nearWetCol && y <= SEA_LEVEL + 1) continue; // stone barrier between flooded and dry caves
          else chunk.set(x, y, z, y <= LAVA_LEVEL ? B.LAVA : B.AIR);
        }
        // A plant or snow can't float over a carved opening.
        if (s + 1 < this.roof && chunk.get(x, s, z) === B.AIR) chunk.set(x, s + 1, z, chunk.get(x, s + 1, z) === B.WATER ? B.WATER : B.AIR);
      }
    }

    if (this.whole) {
      this.deep.carve(chunk, top, (x, z) => floors[z << 4 | x], (x, z) => { const rav = this.ravineAt(ox + x, oz + z); return rav && ((y) => this.gorge(y, top(x, z), rav)); });
      for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
        const s = top(x, z);
        if (s + 1 < this.roof && (chunk.get(x, s, z) === B.AIR || B.FLUID_KIND[chunk.get(x, s, z)])) chunk.set(x, s + 1, z, chunk.get(x, s + 1, z) === B.WATER ? B.WATER : B.AIR);
      }
    }

    // 5. Stone blobs and ores.
    if (this.whole) this.deep.ores(chunk); else this.placeOres(chunk, cols);
    breath.take?.();
    // 6. Lakes.
    this.placeLakes(chunk);
    // 7. Springs, and water in caves that has somewhere to go.
    if (this.whole) {
      this.deep.springs(chunk, top, (x, z) => wet[(z + BORDER) * P + x + BORDER] > 0);
      this.deep.flows(chunk, (x, z) => Math.min(top(x, z), SEA_LEVEL), (x, y, z) => this.openAt(x, y, z, this.surfaceAt(x, z)));
    } else this.placeSprings(chunk, surf, wet);
    if (!this.whole) {
      const under = this.deep.under(cx, cz);
      putUnder(chunk.sections, under.sections);
      for (const t of under.fluidTicks!) chunk.fluidTicks.push(t);
    }
    breath.take?.();
    this.geodes?.draw(chunk);
    this.plants?.discs(chunk);
    this.hollows?.early(chunk);
    // 7b. Structures, and ruined portals.
    const page = this.structures && new Page(chunk, finalTop, this.seed);
    if (page) { this.structures!.draw(page); page.done(); }
    const chests: Remains['blockEntities'] = page?.left.blockEntities ?? [];
    this.ruins?.draw({
      cx, cz, get: (x, y, z) => chunk.getWorld(x, y, z), chest: (c) => chests.push(c),
      set: (x, y, z, id) => { chunk.set(x - ox, y, z - oz, id); if (id === B.LAVA) chunk.fluidTicks.push(y << 8 | (z - oz) << 4 | (x - ox)); },
    });
    breath.take?.();
    this.hollows?.draw(chunk);
    // 8. Trees and huge mushrooms.
    breath.take?.();
    this.placeTrees(chunk);
    breath.take?.();
    // 9. Vegetation.
    const tops = (x: number, z: number) => finalTop[columnIndex(x, z)];
    this.seas?.draw(chunk);
    this.placeVegetation(chunk, cols, finalTop);
    this.plants?.draw(chunk);
    if (this.seas) {
      this.seas.kelp(chunk, tops);
      this.seas.lichen(chunk, tops);
    }
    // 10. Ice and snow.
    this.freeze(chunk, cols);
    breath.take?.();
    // 11. Magma under water.
    if (this.whole) this.deep.magma(chunk); else if (this.version >= 3) this.placeMagma(chunk, surf);

    return { cx, cz, sections: chunk.sections, biomes: chunk.biomes, fluidTicks: Int32Array.from(new Set(chunk.fluidTicks)), ...(chests.length || page?.left.mobs.length ? { left: { blockEntities: chests, mobs: page?.left.mobs ?? [] } } : {}) };
  }

  /** A chunk of a superflat world: its layers, its structures, and what its biome has where it is told to. */
  private layered(chunk: ProtoChunk, flat: FlatPlan): GeneratedChunk {
    const { cx, cz } = chunk, ox = cx * CHUNK_SIZE, oz = cz * CHUNK_SIZE, tops = new Int32Array(COLUMN_AREA).fill(Math.floor(this.flatAt!.height));
    chunk.biomes.fill(flat.biome);
    let y = MIN_Y;
    for (const [id, n] of flat.layers) for (let k = 0; k < n; k++, y++) if (id !== B.AIR) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) chunk.set(x, y, z, id);
    // vanilla VoidStartPlatformFeature: 33 by 33 of stone, with a cobblestone in the middle.
    if (flat.biome === BIO.THE_VOID && flat.features && Math.abs(cx) <= 1 && Math.abs(cz) <= 1) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
      const dx = ox + x - 8, dz = oz + z - 8;
      if (Math.max(Math.abs(dx), Math.abs(dz)) <= 16) chunk.set(x, MIN_Y + 3, z, dx || dz ? B.STONE : B.COBBLESTONE);
    }
    if (flat.features && flat.layers.length) this.deep.ores(chunk);
    if (flat.lakes) this.placeLakes(chunk);
    const cols: ColumnClimate[] = new Array(P * P).fill(this.flatAt!);
    if (flat.features) this.plants?.discs(chunk);
    const page = this.structures && new Page(chunk, tops, this.seed);
    if (page) { this.structures!.draw(page); page.done(); }
    const chests: Remains['blockEntities'] = page?.left.blockEntities ?? [];
    this.ruins?.draw({
      cx, cz, get: (x, y, z) => chunk.getWorld(x, y, z), chest: (c) => chests.push(c),
      set: (x, y, z, id) => { chunk.set(x - ox, y, z - oz, id); if (id === B.LAVA) chunk.fluidTicks.push(y << 8 | (z - oz) << 4 | (x - ox)); },
    });
    if (flat.features && flat.layers.length) {
      breath.take?.();
      this.placeTrees(chunk);
      this.placeVegetation(chunk, cols, tops);
      this.plants?.draw(chunk);
      this.freeze(chunk, cols);
    }
    return { cx, cz, sections: chunk.sections, biomes: chunk.biomes, fluidTicks: Int32Array.from(new Set(chunk.fluidTicks)), ...(chests.length || page?.left.mobs.length ? { left: { blockEntities: chests, mobs: page?.left.mobs ?? [] } } : {}) };
  }

  private makeBands(rng: Random): Uint16Array {
    const bands = new Uint16Array(64).fill(B.TERRACOTTA_BLOCK);
    const put = (id: number, count: number, width: number) => {
      for (let i = 0; i < count; i++) {
        const at = Math.floor(rng.next() * 64), w = 1 + Math.floor(rng.next() * width);
        for (let k = 0; k < w; k++) bands[(at + k) % 64] = id;
      }
    };
    put(B.ORANGE_TERRACOTTA, 9, 2);
    put(B.YELLOW_TERRACOTTA, 3, 2);
    put(B.BROWN_TERRACOTTA, 3, 1);
    put(B.RED_TERRACOTTA, 4, 2);
    put(B.WHITE_TERRACOTTA, 3, 1);
    put(B.LIGHT_GRAY_TERRACOTTA, 3, 2);
    return bands;
  }

  private band(wx: number, y: number, wz: number): number {
    const off = Math.round(this.surfaceNoise.sample2(wx / 160, wz / 160) * 3);
    return this.badlandsBands[(((y + off) % 64) + 64) % 64];
  }

  /** Fill terrain, sea and surface materials for one column. Returns the top terrain y. */
  private fillColumn(chunk: ProtoChunk, x: number, z: number, wx: number, wz: number, c: ColumnClimate, levels: Float64Array, s: number, slope: number): number {
    if (this.whole) this.deep.fill(chunk, x, z, 4);
    // Bedrock floor: solid at 0, thinning out by y = 4.
    else chunk.set(x, 0, z, B.BEDROCK);
    if (!this.whole) for (let y = 1; y <= 4; y++) chunk.set(x, y, z, hashF(this.seed, wx, y, wz) < (5 - y) / 5 ? B.BEDROCK : B.STONE);
    // Stone body (3D band only where amp > 0).
    const bandLo = c.amp > 0 ? Math.max(5, Math.floor(c.height - c.amp * 1.7) - 1) : s + 1;
    for (let y = 5; y < Math.min(bandLo, s + 1); y++) chunk.set(x, y, z, B.STONE);
    if (c.amp > 0) {
      const bandHi = Math.min(this.roof - 2, Math.ceil(c.height + c.amp * 1.7) + 1);
      for (let y = bandLo; y <= bandHi; y++) if (this.density(c, levels, y) > 0) chunk.set(x, y, z, B.STONE);
    }
    if (this.whole) for (let y = 5; y < 8; y++) if (hashF(this.seed ^ 0xdee9, wx, y, wz) < 1 - y / 8) chunk.set(x, y, z, B.DEEPSLATE);
    let top = s;
    const biome = c.biome;
    const n = this.surfaceNoise.sample2(wx / 24, wz / 24);

    // Badlands hoodoos: terracotta spires in eroded badlands.
    if (biome === BIO.ERODED_BADLANDS && s > SEA_LEVEL + 4) {
      const hv = this.hoodoo.sample2(wx / 16, wz / 16);
      if (hv > 0.28) {
        const extra = Math.min(28, Math.floor((hv - 0.28) * 90));
        for (let y = s + 1; y <= s + extra; y++) chunk.set(x, y, z, B.STONE);
        top = s + extra;
      }
    }

    // Surface materials from the top down.
    const m = this.surfaceRule(biome, wx, wz, top, slope, n, c);
    let depth = 0;
    for (let y = top; y >= Math.max(5, top - 40); y--) {
      const cur = chunk.get(x, y, z);
      if (cur !== B.STONE) { if (depth > 0) break; continue; }
      let id: number;
      if (m.bands) id = depth < m.topDepth ? m.top : this.band(wx, y, wz);
      else if (depth === 0) id = m.top;
      else if (depth < m.topDepth) id = m.top;
      else if (depth < m.topDepth + m.fillerDepth) id = m.filler;
      else if (depth < m.topDepth + m.fillerDepth + m.underDepth) id = m.under;
      else break;
      if (id !== B.STONE) chunk.set(x, y, z, id);
      depth++;
      if (!m.bands && depth >= m.topDepth + m.fillerDepth + m.underDepth) break;
      if (m.bands && depth > 30) break;
    }
    // Sea / rivers.
    for (let y = s + 1; y <= SEA_LEVEL; y++) if (chunk.get(x, y, z) === B.AIR) chunk.set(x, y, z, B.WATER);
    return top;
  }

  private surfaceRule(biome: number, wx: number, wz: number, s: number, slope: number, n: number, c: ColumnClimate) {
    const r = { top: B.GRASS_BLOCK, topDepth: 1, filler: B.DIRT, fillerDepth: 3 + (n > 0.2 ? 1 : 0), under: B.STONE, underDepth: 0, bands: false };
    const def = BIO.biomeById(biome);
    if (s < SEA_LEVEL) {
      // Sea, river and lake floors.
      const p = this.patchNoise.sample2(wx / 18, wz / 18);
      if (def.category === 'river' || biome === BIO.SWAMP) { r.top = p > 0.25 ? B.GRAVEL : p < -0.3 ? B.CLAY : biome === BIO.SWAMP ? B.DIRT : B.SAND; }
      else if (biome === BIO.WARM_OCEAN || biome === BIO.LUKEWARM_OCEAN || biome === BIO.DEEP_LUKEWARM_OCEAN) r.top = p < -0.45 ? B.CLAY : B.SAND;
      else if (biome === BIO.FROZEN_OCEAN || biome === BIO.DEEP_FROZEN_OCEAN || biome === BIO.COLD_OCEAN || biome === BIO.DEEP_COLD_OCEAN) r.top = p > -0.2 ? B.GRAVEL : B.SAND;
      else if (s < SEA_LEVEL - 12) r.top = p > -0.1 ? B.GRAVEL : B.SAND;
      else r.top = p > 0.35 ? B.GRAVEL : p < -0.45 ? B.CLAY : B.SAND;
      r.filler = r.top === B.CLAY ? B.SAND : r.top;
      r.topDepth = 1; r.fillerDepth = 3;
      if (def.category === 'badlands' || biome === BIO.DESERT) { r.top = r.filler = def.category === 'badlands' ? B.RED_SAND : B.SAND; }
      return r;
    }
    switch (def.category) {
      case 'desert':
        r.top = B.SAND; r.topDepth = 1; r.filler = B.SAND; r.fillerDepth = 3 + (n > 0 ? 1 : 0); r.under = B.SANDSTONE; r.underDepth = 3 + Math.floor((n + 1) * 2);
        break;
      case 'beach':
        if (biome === BIO.STONY_SHORE) { r.top = r.filler = this.patchNoise.sample2(wx / 9, wz / 9) > 0.3 ? B.GRAVEL : B.STONE; break; }
        r.top = B.SAND; r.filler = B.SAND; r.fillerDepth = 2 + (n > 0 ? 1 : 0); r.under = B.SANDSTONE; r.underDepth = 1 + (n > 0.3 ? 1 : 0);
        break;
      case 'badlands': {
        const highWooded = biome === BIO.WOODED_BADLANDS && s > 96;
        if (highWooded) {
          r.top = this.patchNoise.sample2(wx / 8, wz / 8) > 0.1 ? B.GRASS_BLOCK : B.COARSE_DIRT; r.filler = B.COARSE_DIRT; r.fillerDepth = 1;
          r.under = B.TERRACOTTA_BLOCK; r.underDepth = 0; r.bands = true; r.topDepth = 2;
          break;
        }
        r.bands = true;
        if (slope < 3 && s < 84) { r.top = B.RED_SAND; r.topDepth = 2 + (n > 0.3 ? 1 : 0); }
        else { r.topDepth = 0; }
        break;
      }
      case 'savanna':
        if (this.patchNoise.sample2(wx / 10, wz / 10) > 0.48) r.top = B.COARSE_DIRT;
        break;
      case 'taiga': {
        const p = this.patchNoise.sample2(wx / 10, wz / 10);
        if (p > 0.42) r.top = B.PODZOL; else if (p < -0.55) r.top = B.COARSE_DIRT;
        break;
      }
      case 'mountain':
        if (biome === BIO.JAGGED_PEAKS || biome === BIO.SNOWY_SLOPES) {
          if (slope >= 4) { r.top = r.filler = B.STONE; }
          else { r.top = B.SNOW_BLOCK; r.filler = B.SNOW_BLOCK; r.fillerDepth = 2; r.under = B.STONE; }
        } else if (biome === BIO.STONY_PEAKS) {
          const p = this.patchNoise.sample2(wx / 12, wz / 12);
          r.top = r.filler = p > 0.4 ? B.ANDESITE : p < -0.5 ? B.GRAVEL : B.STONE;
        } else if (biome === BIO.WINDSWEPT_HILLS) {
          if (slope >= 3) { r.top = r.filler = B.STONE; }
          else if (s > 120 && this.patchNoise.sample2(wx / 11, wz / 11) > 0.35) { r.top = r.filler = B.GRAVEL; r.fillerDepth = 2; }
        } else if (slope >= 5) { r.top = r.filler = B.STONE; }
        break;
      default:
        // Steep cliffs on hills and plateau edges show stone.
        if (slope >= 6 || (c.plateau > 0.1 && c.plateau < 0.9 && slope >= 4)) { r.top = r.filler = B.STONE; }
    }
    return r;
  }

  // ---------------------------------------------------------------------------
  // Ores and stone blobs
  // ---------------------------------------------------------------------------

  private placeOres(chunk: ProtoChunk, cols: ColumnClimate[]): void {
    const centre = cols[(BORDER + 8) * P + BORDER + 8];
    // Biome-restricted features use the source chunk's centre biome (a pure query,
    // so neighbouring chunks agree on which veins exist).
    const srcBiomes: BIO.BiomeDef[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const biome = dx === 0 && dz === 0 ? centre.biome
        : this.climateAt((chunk.cx + dx) * 16 + 8, (chunk.cz + dz) * 16 + 8).biome;
      srcBiomes.push(BIO.biomeById(biome));
    }
    for (let fi = 0; fi < ORE_FEATURES.length; fi++) {
      const f = ORE_FEATURES[fi];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!f.biomes(srcBiomes[(dz + 1) * 3 + dx + 1])) continue;
        this.placeOreFeature(chunk, f, fi, chunk.cx + dx, chunk.cz + dz);
      }
    }
  }

  private placeOreFeature(chunk: ProtoChunk, f: BlobFeature, fi: number, scx: number, scz: number): void {
    const count = f.count + (hashF(this.seed, scx, scz, fi * 977 + 13) < f.extraChance ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const h = hash4(this.seed ^ (fi * 0x3c6ef372), scx, scz, i);
      const x = scx * 16 + (h & 15), z = scz * 16 + ((h >>> 4) & 15);
      const y = f.height(((h >>> 8) & 0xffff) / 65536, ((h >>> 24) & 0xff) / 256);
      if (y < 1 || y >= this.roof - 1) continue;
      placeBlob(chunk, f, x, y, z, hash4(this.seed, x, y, z ^ fi));
    }
  }

  // ---------------------------------------------------------------------------
  // Lakes
  // ---------------------------------------------------------------------------

  private lakeIn(scx: number, scz: number): LakeSpec | null {
    const k = OverworldGenerator.key(scx, scz);
    if (this.lakeCache.has(k)) return this.lakeCache.get(k)!;
    const spec = this.computeLake(scx, scz);
    if (this.lakeCache.size >= TREE_CACHE_LIMIT) this.trim(this.lakeCache, TREE_CACHE_LIMIT);
    this.lakeCache.set(k, spec);
    return spec;
  }

  private computeLake(scx: number, scz: number): LakeSpec | null {
    if (hashF(this.seed, scx, scz, 0x1a4e) >= 1 / 9) return null;
    const h = hash4(this.seed, scx, scz, 0x1a4f);
    const x = scx * 16 + 4 + (h & 7), z = scz * 16 + 4 + ((h >>> 3) & 7);
    const c = this.climateAt(x, z);
    const def = BIO.biomeById(c.biome);
    if (c.amp > 0 || isWetHeight(c.height) || def.category === 'desert' || def.category === 'badlands'
      || def.category === 'ocean' || def.category === 'river' || def.category === 'beach' || c.biome === BIO.SWAMP) return null;
    const y = this.surfaceAt(x, z);
    if (y <= this.sea + 1 || y > 150) return null;
    const blobs: LakeSpec['blobs'] = [];
    const nb = 3 + ((h >>> 6) % 3);
    let minX = x, maxX = x, minZ = z, maxZ = z;
    for (let i = 0; i < nb; i++) {
      const g = hash4(this.seed, scx, scz, 0x1a50 + i);
      const bx = x + ((g & 7) - 3.5) * 0.8, bz = z + (((g >>> 3) & 7) - 3.5) * 0.8;
      const rx = 2 + ((g >>> 6) & 7) * 0.35, rz = 2 + ((g >>> 9) & 7) * 0.35, ry = 2 + ((g >>> 12) & 3) * 0.4;
      blobs.push([bx, bz, rx, ry, rz]);
      minX = Math.min(minX, Math.floor(bx - rx)); maxX = Math.max(maxX, Math.ceil(bx + rx));
      minZ = Math.min(minZ, Math.floor(bz - rz)); maxZ = Math.max(maxZ, Math.ceil(bz + rz));
    }
    // Validate: flat, dry ground all around, and no caves under the basin.
    const levels = new Float64Array(LAT_H * FIELDS);
    for (let zz = minZ - 1; zz <= maxZ + 1; zz++) for (let xx = minX - 1; xx <= maxX + 1; xx++) {
      const cc = this.climateAt(xx, zz);
      if (cc.amp > 0) return null;
      const s = Math.floor(cc.height);
      if (s < y || s > y + 3) return null;
      columnLevels(this.lattice, xx, zz, levels);
      const rav = this.ravineAt(xx, zz);
      if (this.whole) { for (let yy = y - 5; yy <= s; yy++) if (this.openAt(xx, yy, zz, s) >= 0) return null; continue; }
      for (let yy = y - 5; yy <= s; yy++) if (this.carved(yy, s, levels, rav)) return null;
    }
    return { x, y, z, blobs, minX, maxX, minZ, maxZ };
  }

  private inLake(l: LakeSpec, x: number, y: number, z: number): boolean {
    for (const [bx, bz, rx, ry, rz] of l.blobs) {
      const dx = (x + 0.5 - bx) / rx, dy = (y + 0.5 - (l.y + 0.5)) / ry, dz = (z + 0.5 - bz) / rz;
      if (dx * dx + dy * dy + dz * dz < 1) return true;
    }
    return false;
  }

  private lakesNear(x: number, z: number, margin: number): LakeSpec | null {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const l = this.lakeIn(cx + dx, cz + dz);
      if (l && x >= l.minX - margin && x <= l.maxX + margin && z >= l.minZ - margin && z <= l.maxZ + margin) return l;
    }
    return null;
  }

  private placeLakes(chunk: ProtoChunk): void {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const l = this.lakeIn(chunk.cx + dx, chunk.cz + dz);
      if (!l) continue;
      for (let z = l.minZ; z <= l.maxZ; z++) for (let x = l.minX; x <= l.maxX; x++) {
        if (chunk.getWorld(x, l.y, z) < 0) continue;
        for (let y = l.y - 4; y <= l.y + 4; y++) {
          if (!this.inLake(l, x, y, z)) continue;
          chunk.setWorld(x, y, z, y <= l.y ? B.WATER : B.AIR, (p) => p !== B.BEDROCK);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Springs (waterfalls and lavafalls)
  // ---------------------------------------------------------------------------

  private placeSprings(chunk: ProtoChunk, surf: Int32Array, wet: Uint8Array): void {
    const tryAt = (i: number, fluid: number, minY: number, maxYOff: number) => {
      const h = hash4(this.seed, chunk.cx, chunk.cz, i);
      const x = 1 + (h % 14), z = 1 + ((h >>> 4) % 14);
      const pi = (z + BORDER) * P + x + BORDER;
      if (wet[pi]) return;
      const maxY = Math.min(surf[pi] + maxYOff, this.roof - 2);
      if (maxY <= minY) return;
      const y = minY + ((h >>> 8) % (maxY - minY));
      if (!STONELIKE[chunk.get(x, y, z)] || !STONELIKE[chunk.get(x, y + 1, z)] || !STONELIKE[chunk.get(x, y - 1, z)]) return;
      let air = 0, rock = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = chunk.get(x + dx, y, z + dz);
        if (n === B.AIR) air++;
        else if (STONELIKE[n] || n === B.DIRT || n === B.GRAVEL) rock++;
      }
      if (air !== 1 || rock !== 3) return;
      chunk.set(x, y, z, fluid);
      chunk.fluidTicks.push((y << 8) | (z << 4) | x);
    };
    for (let i = 0; i < 40; i++) tryAt(0x5000 + i, B.WATER, 12, 0);
    for (let i = 0; i < 12; i++) tryAt(0x6000 + i, B.LAVA, 6, -20);
  }

  // ---------------------------------------------------------------------------
  // Trees
  // ---------------------------------------------------------------------------

  /** Number of tree attempts and the tree choice for a biome. */
  private treeAttempts(biome: number): number {
    switch (biome) {
      case BIO.FOREST: case BIO.BIRCH_FOREST: case BIO.TAIGA: case BIO.SNOWY_TAIGA: return 10;
      case BIO.FLOWER_FOREST: return 6;
      case BIO.DARK_FOREST: return 18;
      case BIO.JUNGLE: return 34;
      case BIO.BAMBOO_JUNGLE: return 16;
      case BIO.SPARSE_JUNGLE: return 6;
      case BIO.SWAMP: return 3;
      case BIO.SAVANNA: case BIO.SAVANNA_PLATEAU: return 2;
      case BIO.WOODED_BADLANDS: return 5;
      case BIO.WINDSWEPT_HILLS: return 1;
      case BIO.MEADOW: return 1;
      case BIO.PLAINS: case BIO.SNOWY_PLAINS: return 1;
      default: return 0;
    }
  }

  private chooseTree(biome: number, r: number, y: number): { kind: TreeKind; height: number } | null {
    const pick = (r2: number) => mix32(Math.floor(r * 4294967296) ^ 0x51ed) / 4294967296 < r2;
    const hv = mix32(Math.floor(r * 4294967296) ^ 0x7ab) >>> 0;
    const range = (lo: number, hi: number) => lo + (hv % (hi - lo + 1));
    switch (biome) {
      case BIO.PLAINS: return r < 0.07 ? (pick(0.15) ? { kind: 'fancy_oak', height: range(8, 12) } : { kind: 'oak', height: range(4, 6) }) : null;
      case BIO.SNOWY_PLAINS: return r < 0.04 ? { kind: 'spruce', height: range(6, 9) } : null;
      case BIO.MEADOW: return r < 0.08 ? (pick(0.5) ? { kind: 'birch', height: range(5, 7) } : { kind: 'fancy_oak', height: range(7, 10) }) : null;
      case BIO.FOREST:
        if (pick(0.2)) return { kind: 'birch', height: range(5, 7) };
        return pick(0.1) ? { kind: 'fancy_oak', height: range(8, 13) } : { kind: 'oak', height: range(4, 6) };
      case BIO.FLOWER_FOREST: return pick(0.25) ? { kind: 'birch', height: range(5, 7) } : { kind: 'oak', height: range(4, 6) };
      case BIO.BIRCH_FOREST: return pick(0.12) ? { kind: 'tall_birch', height: range(9, 13) } : { kind: 'birch', height: range(5, 7) };
      case BIO.DARK_FOREST:
        if (pick(0.06)) return { kind: pick(0.5) ? 'huge_red_mushroom' : 'huge_brown_mushroom', height: range(5, 7) };
        return pick(0.75) ? { kind: 'dark_oak', height: range(6, 9) } : pick(0.5) ? { kind: 'birch', height: range(5, 7) } : { kind: 'oak', height: range(4, 6) };
      case BIO.TAIGA: return pick(0.33) ? { kind: 'pine', height: range(7, 11) } : { kind: 'spruce', height: range(6, 10) };
      case BIO.SNOWY_TAIGA: return pick(0.33) ? { kind: 'pine', height: range(7, 10) } : { kind: 'spruce', height: range(6, 9) };
      case BIO.WINDSWEPT_HILLS: return r < 0.5 ? (pick(0.66) ? { kind: 'spruce', height: range(6, 9) } : { kind: 'oak', height: range(4, 6) }) : null;
      case BIO.JUNGLE:
        if (pick(0.1)) return { kind: 'mega_jungle', height: range(14, 28) };
        if (pick(0.5)) return { kind: 'jungle_bush', height: 1 };
        return pick(0.25) ? { kind: 'fancy_oak', height: range(8, 12) } : { kind: 'jungle', height: range(5, 10) };
      case BIO.BAMBOO_JUNGLE:
        // vanilla BAMBOO_VEGETATION: mostly giants and bushes above the canes.
        if (pick(0.05)) return { kind: 'fancy_oak', height: range(8, 12) };
        if (pick(0.3)) return { kind: 'mega_jungle', height: range(14, 28) };
        return pick(0.5) ? { kind: 'jungle_bush', height: 1 } : null;
      case BIO.SPARSE_JUNGLE: return pick(0.4) ? { kind: 'jungle_bush', height: 1 } : { kind: 'jungle', height: range(5, 9) };
      case BIO.SWAMP: return { kind: 'swamp_oak', height: range(5, 7) };
      case BIO.SAVANNA: case BIO.SAVANNA_PLATEAU: return pick(0.8) ? { kind: 'acacia', height: range(5, 7) } : { kind: 'oak', height: range(4, 6) };
      case BIO.WOODED_BADLANDS: return y > 96 ? { kind: 'oak', height: range(4, 6) } : null;
    }
    void y;
    return null;
  }

  /** Validated trees rooted in chunk (scx, scz). Pure; cached per worker. */
  treesIn(scx: number, scz: number): TreeSpec[] {
    const k = OverworldGenerator.key(scx, scz);
    const hit = this.treeCache.get(k);
    if (hit) return hit;
    if (this.land) { const woods = this.woodsIn(scx, scz); if (this.treeCache.size >= TREE_CACHE_LIMIT) this.trim(this.treeCache, TREE_CACHE_LIMIT); this.treeCache.set(k, woods); return woods; }
    const out: TreeSpec[] = [];
    const centre = this.climateAt(scx * 16 + 8, scz * 16 + 8);
    const attempts = Math.max(this.treeAttempts(centre.biome), centre.biome === BIO.PLAINS ? 1 : 0) + 1;
    const used = new Set<number>();
    for (let i = 0; i < attempts; i++) {
      const h = hash4(this.seed ^ 0x7ee5, scx, scz, i);
      const x = scx * 16 + (h & 15), z = scz * 16 + ((h >>> 4) & 15);
      const c = this.climateAt(x, z);
      if (this.treeAttempts(c.biome) === 0) continue;
      // Thin out attempts where the actual biome is sparser than the chunk centre's.
      if (hashF(this.seed, x, z, 0x7ee6) * attempts >= this.treeAttempts(c.biome) + 0.5) continue;
      const choice = this.chooseTree(c.biome, hashF(this.seed, x, z, 0x7ee7), this.surfaceAt(x, z));
      if (!choice) continue;
      const s = this.surfaceAt(x, z);
      if (s < this.sea || s + choice.height + 6 >= this.roof) continue;
      const wide = choice.kind === 'mega_jungle' || choice.kind === 'dark_oak';
      const foot = wide ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
      let ok = true;
      for (const [fx, fz] of foot) {
        const key = (x + fx) * 31 + (z + fz);
        if (used.has(key)) { ok = false; break; }
        if (!this.groundOk(x + fx, z + fz, s)) { ok = false; break; }
      }
      if (!ok || this.ruins?.covers(x, z) || this.structures?.covers(x, z)) continue;
      // Keep trunks apart (no two trees within 1 block of each other).
      for (let dz = -1; dz <= 2; dz++) for (let dx = -1; dx <= 2; dx++) used.add((x + dx) * 31 + (z + dz));
      out.push({ kind: choice.kind, x, y: s + 1, z, height: choice.height, salt: hash4(this.seed, x, s, z) });
    }
    if (this.treeCache.size >= TREE_CACHE_LIMIT) this.trim(this.treeCache, TREE_CACHE_LIMIT);
    this.treeCache.set(k, out);
    return out;
  }

  /** Version 6: Java's woods, boulders and spikes of ice that begin in a chunk. */
  private woodsIn(scx: number, scz: number): TreeSpec[] {
    const out: TreeSpec[] = [], r = new Random(hash4(this.seed ^ 0x3ee5, scx, scz, 0)), taken = new Set<number>(), x0 = scx * 16, z0 = scz * 16, at = (x: number, z: number) => x * 4099 + z;
    // As many tries as its richest corner has; each then stands or falls by the biome of its own place.
    let most = 0;
    for (const [a, b] of [[8, 8], [1, 1], [14, 1], [1, 14], [14, 14]]) most = Math.max(most, woodCount(this.climateAt(x0 + a, z0 + b).biome));
    const tries = Math.floor(most) + (r.next() < most % 1 ? 1 : 0);
    for (let i = 0; i < tries; i++) {
      const x = x0 + r.nextInt(16), z = z0 + r.nextInt(16), own = new Random(r.nextUint()), biome = this.climateAt(x, z).biome, count = woodCount(biome);
      if (!count || own.next() * Math.max(1, tries) >= Math.max(count, tries === 1 ? 1 : 0)) continue;
      if (tries === 1 && most !== count && own.next() >= count) continue;
      const t = tree(biome, own);
      if (!t) continue;
      const s = this.surfaceAt(x, z), marsh = t.kind === 'mangrove';
      if ((marsh ? s < this.sea - 5 : s < this.sea) || s + t.height + 8 >= this.roof) continue;
      const feet = needsWide(t.kind) ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
      if (feet.some(([a, b]) => taken.has(at(x + a, z + b)) || !this.rootsOk(x + a, z + b, s, marsh))) continue;
      if (this.ruins?.covers(x, z) || this.structures?.covers(x, z)) continue;
      const apart = t.kind === 'jungle_bush' ? 1 : 2;
      for (let b = -1; b <= apart; b++) for (let a = -1; a <= apart; a++) taken.add(at(x + a, z + b));
      out.push({ kind: t.kind, x, y: s + 1, z, height: t.height, salt: own.nextUint(), variant: t.variant, litter: t.litter });
    }
    // Boulders of old taigas, spikes of ice.
    for (let i = 0; i < 3; i++) {
      const x = x0 + r.nextInt(16), z = z0 + r.nextInt(16), salt = r.nextUint(), biome = this.climateAt(x, z).biome, ice = biome === BIO.ICE_SPIKES;
      if (!ice && (i > 1 || (biome !== BIO.OLD_GROWTH_PINE_TAIGA && biome !== BIO.OLD_GROWTH_SPRUCE_TAIGA))) continue;
      const s = this.surfaceAt(x, z);
      if (s < this.sea || this.isCarvedAt(x, s, z) || this.ruins?.covers(x, z) || this.structures?.covers(x, z)) continue;
      out.push({ kind: ice ? 'ice_spike' : 'rock', x, y: s + 1, z, height: 0, salt });
    }
    return out;
  }
  /** Version 6: may roots take hold in the ground of this column, whose top is at y? */
  private rootsOk(x: number, z: number, y: number, marsh: boolean): boolean {
    const c = this.climateAt(x, z);
    if (this.surfaceAt(x, z) !== y || (y < this.sea && !marsh) || this.isCarvedAt(x, y, z) || this.isCarvedAt(x, y - 1, z) || (!marsh && this.lakesNear(x, z, 2))) return false;
    if (marsh && y < this.sea) return true;
    const ground = this.soil!.onTop({ x, z, biome: c.biome, steep: this.steepAt(x, z) } satisfies Plot, y);
    return TREE_SOIL[ground] === 1 || ((ground === B.SNOW_BLOCK || ground === B.POWDER_SNOW) && (c.biome === BIO.GROVE || c.biome === BIO.ICE_SPIKES));
  }

  /** Can a trunk stand on column (x, z) whose ground is at y? Pure. */
  private groundOk(x: number, z: number, y: number): boolean {
    const c = this.climateAt(x, z);
    if (this.surfaceAt(x, z) !== y || isWetHeight(c.height)) return false;
    // Ground material must be soil (no sand, stone cliffs or snow blocks).
    const slope = Math.max(
      Math.abs(y - this.surfaceAt(x + 1, z)), Math.abs(y - this.surfaceAt(x - 1, z)),
      Math.abs(y - this.surfaceAt(x, z + 1)), Math.abs(y - this.surfaceAt(x, z - 1)),
    );
    const m = this.surfaceRule(c.biome, x, z, y, slope, this.surfaceNoise.sample2(x / 24, z / 24), c);
    if (m.bands ? m.top !== B.GRASS_BLOCK : !(m.top === B.GRASS_BLOCK || m.top === B.PODZOL || m.top === B.COARSE_DIRT || m.top === B.DIRT)) return false;
    if (c.biome === BIO.ERODED_BADLANDS) return false;
    if (this.isCarvedAt(x, y, z) || this.isCarvedAt(x, y - 1, z)) return false;
    if (this.lakesNear(x, z, 2)) return false;
    return true;
  }

  private placeTrees(chunk: ProtoChunk): void {
    const minX = chunk.cx * 16 - MAX_TREE_REACH, maxX = chunk.cx * 16 + 15 + MAX_TREE_REACH;
    const minZ = chunk.cz * 16 - MAX_TREE_REACH, maxZ = chunk.cz * 16 + 15 + MAX_TREE_REACH;
    const vines: { x: number; y: number; z: number; id: number }[] = [];
    const w: TreeWriter = {
      log: (x, y, z, id) => chunk.setWorld(x, y, z, id, canLog),
      leaf: (x, y, z, id) => chunk.setWorld(x, y, z, id, canLeaf),
      vine: (x, y, z, id) => { chunk.setWorld(x, y, z, id, isAirOnly); if (this.land && B.BLOCKS[id].survive === 'vine') vines.push({ x, y, z, id }); },
      ground: (x, y, z) => chunk.setWorld(x, y, z, B.DIRT, (p) => p === B.GRASS_BLOCK || p === B.PODZOL || p === B.MYCELIUM),
      ...(this.version >= 7 && { cocoa: (x: number, y: number, z: number, id: number) => chunk.setWorld(x, y, z, id, (p) => p === B.AIR || PLANTLIKE[p] === 1) }),
      ...(this.land && {
        floor: (x: number, z: number) => this.surfaceAt(x, z),
        mass: (x: number, y: number, z: number, id: number, soilOnly?: boolean) => chunk.setWorld(x, y, z, id, (p) => (soilOnly ? p === B.GRASS_BLOCK || p === B.DIRT || p === B.COARSE_DIRT : PLANTLIKE[p] === 1 || TREE_SOIL[p] === 1 || p === B.SNOW_BLOCK || p === B.ICE || (id === B.PACKED_ICE && p === B.POWDER_SNOW))),
        root: (x: number, y: number, z: number) => chunk.setWorld(x, y, z, B.MANGROVE_ROOTS, (p) => PLANTLIKE[p] === 1 || p === B.WATER || p === B.MUD || p === B.MOSS_CARPET || p === B.GRASS_BLOCK || p === B.DIRT),
      }),
    };
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      for (const t of this.treesIn(chunk.cx + dx, chunk.cz + dz)) {
        if (t.x < minX || t.x > maxX || t.z < minZ || t.z > maxZ) continue;
        growTree(t, w);
      }
    }
    // Where one vine grew into another, or a later tree into both, what is left hanging on nothing goes: it would fall within a minute.
    // (What hangs on the next chunk cannot be judged from here.)
    vines.sort((a, b) => b.y - a.y);
    for (const { x, y, z, id } of vines) {
      if (chunk.getWorld(x, y, z) !== id) continue;
      const [dx, dz] = vineBehind(id), behind = chunk.getWorld(x + dx, y, z + dz);
      if (behind >= 0 && !vineHolds(id, behind, chunk.getWorld(x, y + 1, z))) chunk.setWorld(x, y, z, B.AIR, () => true);
    }
    // Bee nests hang on some of them, after every tree so that no other's leaves cover one.
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      for (const t of this.treesIn(chunk.cx + dx, chunk.cz + dz)) this.placeNest(chunk, t);
    }
  }

  /** Chance that a tree carries a bee nest (vanilla TREES_PLAINS, FLOWER_FOREST, MEADOW, BIRCH and OAK_AND_BIRCH bees). */
  private nestChance(biome: number): number {
    switch (biome) {
      case BIO.MEADOW: return 1;
      case BIO.PLAINS: case BIO.SUNFLOWER_PLAINS: case BIO.CHERRY_GROVE: return 0.05;
      case BIO.FLOWER_FOREST: return 0.02;
      case BIO.FOREST: case BIO.BIRCH_FOREST: case BIO.OLD_GROWTH_BIRCH_FOREST: return 0.002;
      default: return 0;
    }
  }

  private placeNest(chunk: ProtoChunk, t: TreeSpec): void {
    if (!/^(oak|fancy_oak|swamp_oak|dark_oak|birch|tall_birch|cherry)$/.test(t.kind) || t.x < chunk.cx * 16 - 1 || t.x > chunk.cx * 16 + 16 || t.z < chunk.cz * 16 - 1 || t.z > chunk.cz * 16 + 15) return;
    if (hashF(this.seed, t.x, t.z, 0xbee5) >= this.nestChance(this.climateAt(t.x, t.z).biome)) return;
    const n = nestSpot(t);
    if (!n || this.surfaceAt(n.x, n.z) >= n.y || this.surfaceAt(n.x, n.z + 1) >= n.y) return;
    chunk.setWorld(n.x, n.y, n.z, B.BEE_NEST, canLeaf);
    const x = n.x - chunk.cx * 16, z = n.z - chunk.cz * 16;
    // Its bees move in with the chunk's first tick (WorldSim.onNest).
    if (x >= 0 && x < 16 && z >= 0 && z < 16 && chunk.get(x, n.y, z) === B.BEE_NEST) chunk.fluidTicks.push((n.y << 8) | (z << 4) | x);
  }

  // ---------------------------------------------------------------------------
  // Vegetation, cave decoration, freezing
  // ---------------------------------------------------------------------------

  private placeVegetation(chunk: ProtoChunk, cols: ColumnClimate[], tops: Int32Array): void {
    const ox = chunk.cx * 16, oz = chunk.cz * 16;
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const wx = ox + x, wz = oz + z;
        const c = cols[(z + BORDER) * P + x + BORDER];
        const y = tops[columnIndex(x, z)];
        if (y + 3 >= this.roof || y < 1) continue;
        const ground = chunk.get(x, y, z);
        const above = chunk.get(x, y + 1, z);
        const r = hashF(this.seed, wx, wz, 0x9ea5);
        const r2 = hashF(this.seed, wx, wz, 0x9ea6);
        if (above === B.WATER && ground !== B.WATER) {
          // Lily pads float on shallow swamp water.
          if (c.biome === BIO.SWAMP && !this.plants && r < 0.1) {
            let sy = y + 1;
            while (sy < this.roof - 1 && chunk.get(x, sy + 1, z) === B.WATER) sy++;
            if (sy - y <= 3 && chunk.get(x, sy + 1, z) === B.AIR) chunk.set(x, sy + 1, z, B.LILY_PAD);
          }
          const grass = SEAGRASS[BIO.biomeById(c.biome).name.slice('blockbound:'.length)];
          if (grass && B.IS_OPAQUE[ground] && hashF(this.seed, wx, wz, 0x5ea9) < grass[0]) {
            const tall = hashF(this.seed, wx, wz, 0x5eaa) < grass[1] && chunk.get(x, y + 2, z) === B.WATER;
            chunk.set(x, y + 1, z, tall ? B.TALL_SEAGRASS : B.SEAGRASS);
            if (tall) chunk.set(x, y + 2, z, B.TALL_SEAGRASS_UPPER);
          }
          continue;
        }
        if (above !== B.AIR || (this.plants && c.biome !== BIO.BAMBOO_JUNGLE)) continue;
        if (c.biome === BIO.BAMBOO_JUNGLE && ground === B.GRASS_BLOCK && this.flowerNoise.sample2(wx / 11, wz / 11) > 0.22) chunk.set(x, y, z, B.PODZOL);
        const plant = this.pickPlant(chunk, c.biome, ground, x, y, z, wx, wz, r, r2);
        if (plant === B.AIR) continue;
        if (B.BAMBOO_STATE[plant]) this.placeBamboo(chunk, x, y + 1, z, 5 + Math.floor(r2 * 12));
        else if (plant === B.CACTUS || plant === B.SUGAR_CANE) {
          const h = 1 + Math.floor(r2 * 3);
          for (let k = 1; k <= h; k++) {
            if (chunk.get(x, y + k, z) !== B.AIR) break;
            if (plant === B.CACTUS && !this.cactusSpace(chunk, x, y + k, z)) break;
            chunk.set(x, y + k, z, plant);
          }
        } else if (B.BLOCKS[plant].survive === 'double_lower') {
          if (chunk.get(x, y + 2, z) === B.AIR) {
            chunk.set(x, y + 1, z, plant);
            chunk.set(x, y + 2, z, plant + 1); // upper half is registered right after the lower
          }
        } else chunk.set(x, y + 1, z, plant);
      }
    }
    // Sweet berry bushes in taigas (vanilla PATCH_BERRY_COMMON: one chunk in 32, a patch of 96
    // tries within 7 blocks of a spot, ripe bushes on grass blocks with air above). Version 6 has them in its patches, as it has melons.
    if (!this.plants) {
      const h = hash4(this.seed, chunk.cx, chunk.cz, 0xbe77);
      const sx = h & 15, sz = (h >>> 4) & 15;
      const biome = cols[(sz + BORDER) * P + sx + BORDER].biome;
      if ((biome === BIO.TAIGA || biome === BIO.SNOWY_TAIGA) && (h >>> 8) % 32 === 0) {
        for (let i = 0; i < 96; i++) {
          const k = hash4(this.seed, chunk.cx, chunk.cz, 0xbe80 + i);
          const x = sx + (k & 7) - ((k >>> 3) & 7), z = sz + ((k >>> 6) & 7) - ((k >>> 9) & 7);
          if (x < 0 || x > 15 || z < 0 || z > 15) continue;
          const y = tops[columnIndex(x, z)] + ((k >>> 12) & 3) - ((k >>> 14) & 3);
          if (y < 1 || y + 1 >= this.roof) continue;
          if (chunk.get(x, y, z) === B.GRASS_BLOCK && chunk.get(x, y + 1, z) === B.AIR) chunk.set(x, y + 1, z, B.SWEET_BERRY_BUSH[3]);
        }
      }
    }
    // Melons in the grass of jungles (vanilla PATCH_MELON: one chunk in 6, or in 64 where they are sparse, and 64 tries within 7 blocks of a spot).
    if (!this.plants) {
      const h = hash4(this.seed, chunk.cx, chunk.cz, 0x3e10);
      const sx = h & 15, sz = (h >>> 4) & 15, biome = cols[(sz + BORDER) * P + sx + BORDER].biome;
      const one = biome === BIO.JUNGLE || biome === BIO.BAMBOO_JUNGLE ? 6 : biome === BIO.SPARSE_JUNGLE ? 64 : 0;
      if (one && (h >>> 8) % one === 0) {
        for (let i = 0; i < 64; i++) {
          const k = hash4(this.seed, chunk.cx, chunk.cz, 0x3e20 + i);
          const x = sx + (k & 7) - ((k >>> 3) & 7), z = sz + ((k >>> 6) & 7) - ((k >>> 9) & 7);
          if (x < 0 || x > 15 || z < 0 || z > 15) continue;
          const y = tops[columnIndex(x, z)] + ((k >>> 12) & 3) - ((k >>> 14) & 3);
          if (y < 1 || y + 1 >= this.roof || chunk.get(x, y, z) !== B.GRASS_BLOCK) continue;
          const over = chunk.get(x, y + 1, z);
          if (over === B.AIR || (B.IS_REPLACEABLE[over] === 1 && B.FLUID_KIND[over] === 0 && B.BLOCKS[over].survive !== 'double_lower')) chunk.set(x, y + 1, z, B.MELON);
        }
      }
    }
    // A lone cane here and there in ordinary jungles (vanilla BAMBOO_LIGHT: one chunk in 4).
    {
      const h = hash4(this.seed, chunk.cx, chunk.cz, 0xba3b);
      const x = h & 15, z = (h >>> 4) & 15, y = tops[columnIndex(x, z)];
      if ((h >>> 8) % 4 === 0 && cols[(z + BORDER) * P + x + BORDER].biome === BIO.JUNGLE && y > 0 && y + 18 < this.roof && chunk.get(x, y, z) === B.GRASS_BLOCK) {
        if (chunk.get(x, y + 1, z) === B.AIR) this.placeBamboo(chunk, x, y + 1, z, 5 + ((h >>> 12) % 12));
      }
    }
    // Mushrooms on dark cave floors.
    if (this.whole) { this.deep.mushrooms(chunk, (x, z) => tops[columnIndex(x, z)]); return; }
    for (let i = 0; i < 6; i++) {
      const h = hash4(this.seed, chunk.cx, chunk.cz, 0x3a00 + i);
      const x = h & 15, z = (h >>> 4) & 15;
      const yTop = Math.min(tops[columnIndex(x, z)] - 4, 120);
      if (yTop < 12) continue;
      const y = 8 + ((h >>> 8) % (yTop - 8));
      if (chunk.get(x, y, z) === B.AIR && B.IS_OPAQUE[chunk.get(x, y - 1, z)] && chunk.get(x, y - 1, z) !== B.BEDROCK) {
        chunk.set(x, y, z, (h >>> 20) & 1 ? B.RED_MUSHROOM : B.BROWN_MUSHROOM);
      }
    }
  }

  /** A grown cane (vanilla BambooFeature): thick stalks with large, large and small leaves at the top. */
  private placeBamboo(chunk: ProtoChunk, x: number, y: number, z: number, height: number): void {
    let n = 0;
    while (n < height && y + n + 1 < this.roof && chunk.get(x, y + n, z) === B.AIR) n++;
    // vanilla needs 3 blocks of cane for the leafy top.
    for (let k = 0; k < n; k++) {
      const top = n - 1 - k;
      chunk.set(x, y + k, z, n < 4 || top > 2 ? B.bamboo(true) : B.bamboo(true, top === 2 ? 'small' : 'large', top === 0));
    }
  }

  private cactusSpace(chunk: ProtoChunk, x: number, y: number, z: number): boolean {
    if (x === 0 || z === 0 || x === 15 || z === 15) return false;
    return chunk.get(x + 1, y, z) === B.AIR && chunk.get(x - 1, y, z) === B.AIR && chunk.get(x, y, z + 1) === B.AIR && chunk.get(x, y, z - 1) === B.AIR;
  }

  private nextToWater(chunk: ProtoChunk, x: number, y: number, z: number): boolean {
    if (x === 0 || z === 0 || x === 15 || z === 15) return false;
    return chunk.get(x + 1, y, z) === B.WATER || chunk.get(x - 1, y, z) === B.WATER || chunk.get(x, y, z + 1) === B.WATER || chunk.get(x, y, z - 1) === B.WATER;
  }

  private pickPlant(chunk: ProtoChunk, biome: number, ground: number, x: number, y: number, z: number, wx: number, wz: number, r: number, r2: number): number {
    const soil = ground === B.GRASS_BLOCK || ground === B.PODZOL || ground === B.COARSE_DIRT || ground === B.DIRT;
    const sandy = ground === B.SAND || ground === B.RED_SAND;
    if ((soil || sandy) && r < 0.12 && this.nextToWater(chunk, x, y, z)) return B.SUGAR_CANE;
    const cat = BIO.biomeById(biome).category;
    if (sandy || ground === B.TERRACOTTA_BLOCK || (ground >= B.TERRACOTTA_BLOCK && ground <= B.RED_TERRACOTTA)) {
      if (cat !== 'desert' && cat !== 'badlands' && cat !== 'beach') return B.AIR;
      if (cat === 'beach') return B.AIR;
      const cactusChance = cat === 'badlands' ? 0.008 : 0.004;
      if (sandy && r < cactusChance && this.cactusSpace(chunk, x, y + 1, z)) return B.CACTUS;
      if (r > 0.99 - (cat === 'badlands' ? 0.02 : 0.006)) return B.DEAD_BUSH;
      return B.AIR;
    }
    if (!soil) return B.AIR;
    const flowerPatch = this.flowerNoise.sample2(wx / 48, wz / 48);
    const pickFrom = (list: number[]) => list[Math.floor(r2 * list.length) % list.length];
    switch (biome) {
      case BIO.PLAINS:
        if (r < 0.26) return B.SHORT_GRASS;
        if (r < 0.3) return B.TALL_GRASS;
        if (r < 0.3 + Math.max(0.004, flowerPatch * 0.06)) return pickFrom([B.DANDELION, B.POPPY, B.AZURE_BLUET, B.OXEYE_DAISY, B.CORNFLOWER, B.RED_TULIP, B.ORANGE_TULIP, B.WHITE_TULIP, B.PINK_TULIP]);
        return B.AIR;
      case BIO.MEADOW:
        if (r < 0.4) return B.SHORT_GRASS;
        if (r < 0.48) return B.TALL_GRASS;
        if (r < 0.56) return pickFrom([B.ALLIUM, B.AZURE_BLUET, B.OXEYE_DAISY, B.CORNFLOWER, B.DANDELION, B.POPPY]);
        return B.AIR;
      case BIO.FOREST: case BIO.BIRCH_FOREST:
        if (r < 0.14) return B.SHORT_GRASS;
        if (r < 0.155) return pickFrom([B.DANDELION, B.POPPY, B.LILY_OF_THE_VALLEY]);
        if (r < 0.159) return pickFrom([B.LILAC, B.ROSE_BUSH, B.PEONY]);
        if (r < 0.161) return r2 < 0.5 ? B.BROWN_MUSHROOM : B.RED_MUSHROOM;
        return B.AIR;
      case BIO.FLOWER_FOREST:
        if (r < 0.28) return pickFrom([B.DANDELION, B.POPPY, B.ALLIUM, B.AZURE_BLUET, B.RED_TULIP, B.ORANGE_TULIP, B.WHITE_TULIP, B.PINK_TULIP, B.OXEYE_DAISY, B.CORNFLOWER, B.LILY_OF_THE_VALLEY]);
        if (r < 0.31) return pickFrom([B.LILAC, B.ROSE_BUSH, B.PEONY]);
        if (r < 0.38) return B.SHORT_GRASS;
        return B.AIR;
      case BIO.DARK_FOREST:
        if (r < 0.08) return B.SHORT_GRASS;
        if (r < 0.1) return r2 < 0.5 ? B.BROWN_MUSHROOM : B.RED_MUSHROOM;
        if (r < 0.103) return pickFrom([B.LILAC, B.ROSE_BUSH, B.PEONY]);
        return B.AIR;
      case BIO.TAIGA:
        if (r < 0.1) return B.FERN;
        if (r < 0.17) return B.SHORT_GRASS;
        if (r < 0.19) return B.LARGE_FERN;
        if (r < 0.193) return B.BROWN_MUSHROOM;
        return B.AIR;
      case BIO.SNOWY_TAIGA:
        if (r < 0.04) return B.FERN;
        if (r < 0.06) return B.SHORT_GRASS;
        return B.AIR;
      case BIO.SNOWY_PLAINS:
        return r < 0.02 ? B.SHORT_GRASS : B.AIR;
      case BIO.SAVANNA: case BIO.SAVANNA_PLATEAU:
        if (r < 0.34) return B.SHORT_GRASS;
        if (r < 0.4) return B.TALL_GRASS;
        if (r < 0.402) return B.DANDELION;
        return B.AIR;
      case BIO.BAMBOO_JUNGLE: {
        // vanilla: up to 160 tries a chunk, thick and thin with a noise.
        const cane = Math.max(0.05, Math.min(0.34, 0.18 + flowerPatch * 0.4));
        if (r < cane) return B.bamboo(true);
        if (r < 0.5) return B.SHORT_GRASS;
        if (r < 0.6) return B.FERN;
        if (r < 0.62) return B.LARGE_FERN;
        return B.AIR;
      }
      case BIO.JUNGLE: case BIO.SPARSE_JUNGLE:
        if (r < 0.22) return B.SHORT_GRASS;
        if (r < 0.36) return B.FERN;
        if (r < 0.39) return B.LARGE_FERN;
        if (r < 0.395) return B.POPPY;
        return B.AIR;
      case BIO.SWAMP:
        if (r < 0.1) return B.SHORT_GRASS;
        if (r < 0.115) return B.BLUE_ORCHID;
        if (r < 0.135) return r2 < 0.5 ? B.BROWN_MUSHROOM : B.RED_MUSHROOM;
        return B.AIR;
      case BIO.WINDSWEPT_HILLS: case BIO.STONY_SHORE:
        return r < 0.06 ? B.SHORT_GRASS : B.AIR;
      case BIO.WOODED_BADLANDS:
        return r < 0.05 ? B.SHORT_GRASS : r > 0.99 ? B.DEAD_BUSH : B.AIR;
      case BIO.RIVER: case BIO.BEACH:
        return r < 0.08 ? B.SHORT_GRASS : B.AIR;
      default:
        return r < 0.05 ? B.SHORT_GRASS : B.AIR;
    }
  }

  /**
   * Magma on the floors of flooded caves and ravines (vanilla
   * UnderwaterMagmaFeature), where rock closes it in on every side but the top,
   * and the columns of bubbles over all magma there is under water.
   */
  private placeMagma(chunk: ProtoChunk, surf: Int32Array): void {
    const shut = (x: number, y: number, z: number) => { const id = chunk.get(x, y, z); return id !== B.AIR && !B.FLUID_KIND[id]; };
    const r = new Random(hash4(this.seed, chunk.cx, chunk.cz, 0x3a63a));
    for (let i = 0; i < 24; i++) {
      const x = r.nextInt(16), z = r.nextInt(16), y0 = 5 + r.nextInt(SEA_LEVEL - 5), rolls = r.nextUint();
      if (y0 > surf[(z + BORDER) * P + x + BORDER] - 2 || chunk.get(x, y0, z) !== B.WATER) continue;
      let y = y0;
      while (y > y0 - 5 && chunk.get(x, y, z) === B.WATER) y--;
      if (!shut(x, y, z)) continue;
      for (let k = 0; k < 27; k++) {
        const a = x + k % 3 - 1, b = y + Math.floor(k / 9) - 1, c = z + Math.floor(k / 3) % 3 - 1;
        if (!(rolls >>> k & 1) || a < 1 || c < 1 || a > 14 || c > 14 || b < 5 || !shut(a, b, c) || !shut(a, b - 1, c) || !shut(a + 1, b, c) || !shut(a - 1, b, c) || !shut(a, b, c + 1) || !shut(a, b, c - 1)) continue;
        chunk.set(a, b, c, B.MAGMA_BLOCK);
      }
    }
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) for (let y = 5; y <= SEA_LEVEL; y++) {
      const id = columnOver(chunk.get(x, y - 1, z));
      if (id && chunk.get(x, y, z) === B.WATER) for (; chunk.get(x, y, z) === B.WATER && !CURRENT[chunk.get(x, y, z)]; y++) chunk.set(x, y, z, id);
    }
  }

  private freeze(chunk: ProtoChunk, cols: ColumnClimate[]): void {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const biome = BIO.biomeById(cols[(z + BORDER) * P + x + BORDER].biome);
        if (biome.temperature >= 0.6) continue;
        // Top non-air block in the column.
        let y = this.roof - 2;
        const topSection = (() => { for (let s = SECTIONS_PER_CHUNK - 1; s >= 0; s--) if (chunk.sections[s]) return s; return 0; })();
        y = Math.min(y, (topSection - SECTION_ZERO) * 16 + 15);
        while (y > 0 && chunk.get(x, y, z) === B.AIR) y--;
        if (!BIO.isColdAt(biome, y)) continue;
        const id = chunk.get(x, y, z);
        if (id === B.WATER) { chunk.set(x, y, z, B.ICE); continue; }
        if (y + 1 >= this.roof) continue;
        if (B.IS_OPAQUE[id] || IS_LEAVES[id]) chunk.set(x, y + 1, z, B.SNOW);
      }
    }
  }

  haunts(fx: number, fz: number): HauntPlace[] { return hauntsIn(this.structures, fx, fz); }

  findSpawnColumn(): { x: number; z: number } {
    if (this.flat) return this.flat.biome === BIO.THE_VOID ? { x: 8, z: 8 } : { x: 0, z: 0 };
    for (let ring = 0; ring < 96; ring++) {
      for (let i = -ring; i <= ring; i++) {
        for (const [dx, dz] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
          const x = dx * 16 + 8, z = dz * 16 + 8;
          const c = this.climateAt(x, z);
          const cat = BIO.biomeById(c.biome).category;
          if ((this.only === undefined && (cat === 'ocean' || cat === 'river' || cat === 'beach')) || c.amp > 0) continue;
          // Well inside a land, not on an island or by a river (vanilla spawn_target of the overworld's noise settings).
          if (this.land) { const l = this.land.near(x, z); if (l.c < -0.11 || Math.abs(l.w) < 0.16) continue; }
          const s = this.surfaceAt(x, z);
          if (s > SEA_LEVEL && s < (this.roof > LAND_TOP ? 200 : 130) && !this.isCarvedAt(x, s, z)) return { x, z };
        }
      }
    }
    return { x: 0, z: 0 };
  }
}
