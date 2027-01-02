import * as B from '../../blocks';
import * as BIO from '../../biomes';
import { CHUNK_SIZE, LAND_TOP, SEA_LEVEL } from '../../constants';
import { FractalNoise } from '../noise';
import type { ProtoChunk } from '../proto';
import { Random, hashInts, mix32 } from '../random';
import { GROWS, PATCHES } from './patches';
import type { TreeKind } from './trees';

/**
 * What grows on the land of generator version 6: Java's patches of plants
 * (patches.ts), its woods, and the sand, gravel, clay and pale moss it lays
 * down. Every patch belongs to the chunk its middle is in, and each chunk
 * draws what falls into it, so patches cross borders without a seam.
 */
const { AIR, WATER } = B, SOUTHWARD = ['north', 'east', 'south', 'west'] as const;
const setOf = (...ids: number[]): Uint8Array => { const s = new Uint8Array(B.BLOCK_COUNT); for (const i of ids) s[i] = 1; return s; };
const SOIL = setOf(B.GRASS_BLOCK, B.DIRT, B.COARSE_DIRT, B.PODZOL, B.MYCELIUM, B.MUD, B.MOSS_BLOCK, B.PALE_MOSS, B.ROOTED_DIRT);
const DRY = setOf(B.SAND, B.RED_SAND, B.TERRACOTTA_BLOCK, B.ORANGE_TERRACOTTA, B.YELLOW_TERRACOTTA, B.BROWN_TERRACOTTA, B.RED_TERRACOTTA, B.WHITE_TERRACOTTA, B.LIGHT_GRAY_TERRACOTTA);
const SAND = setOf(B.SAND, B.RED_SAND);
export const TREE_SOIL = setOf(B.GRASS_BLOCK, B.DIRT, B.COARSE_DIRT, B.PODZOL, B.MYCELIUM, B.MUD, B.MOSS_BLOCK, B.PALE_MOSS);
const MOSSY = setOf(B.STONE, B.GRANITE, B.DIORITE, B.ANDESITE, B.TUFF, B.DEEPSLATE, B.GRASS_BLOCK, B.DIRT, B.COARSE_DIRT, B.PODZOL, B.MYCELIUM, B.MUD, B.MOSS_BLOCK);
const HIGH = [B.POPPY, B.AZURE_BLUET, B.OXEYE_DAISY, B.CORNFLOWER], LOW = [B.ORANGE_TULIP, B.RED_TULIP, B.PINK_TULIP, B.WHITE_TULIP], TALLS = [B.LILAC, B.ROSE_BUSH, B.PEONY, B.LILY_OF_THE_VALLEY];
const BLOOMS = [B.DANDELION, B.POPPY, B.ALLIUM, B.AZURE_BLUET, B.RED_TULIP, B.ORANGE_TULIP, B.WHITE_TULIP, B.PINK_TULIP, B.OXEYE_DAISY, B.CORNFLOWER, B.LILY_OF_THE_VALLEY];
const MEADOW = [B.TALL_GRASS, B.ALLIUM, B.POPPY, B.AZURE_BLUET, B.DANDELION, B.CORNFLOWER, B.OXEYE_DAISY, B.SHORT_GRASS];
const petals = (of: 'pink_petals' | 'wildflowers' | 'leaf_litter', v: number, most: number): number => B.stBlock({ kind: 'petals', of, facing: SOUTHWARD[v & 3], amount: 1 + ((v >>> 2) % most) });

export interface Meadow {
  /** The highest block of the ground, and the biome, of any column. */
  top(x: number, z: number): number;
  biome(x: number, z: number): number;
  /** The highest y of the sea, where that is another than usual; and as high as anything grows. */
  sea?: number; roof?: number;
}
const short = (biome: number): string => BIO.biomeById(biome).name.slice('blockbound:'.length);

export class Plants {
  private readonly salt: number;
  private readonly sea: number;
  private readonly noise: FractalNoise;
  private readonly lists = new Map<number, readonly number[]>();
  constructor(readonly seed: number, private readonly land: Meadow) {
    this.salt = hashInts(seed, 0x9ea6);
    this.sea = land.sea ?? SEA_LEVEL;
    this.noise = new FractalNoise(hashInts(seed, 0x2345), 1);
  }
  private grows(biome: number): readonly number[] {
    let l = this.lists.get(biome);
    if (!l) this.lists.set(biome, l = GROWS[short(biome)] ?? []);
    return l;
  }

  /** What one try of a patch puts down (the lower half of what is two high). */
  private pick(plant: string, x: number, z: number, v: number): number {
    const u = (v >>> 8) / 16777216;
    switch (plant) {
      case 'grass': return B.SHORT_GRASS;
      case 'tall_grass': return B.TALL_GRASS;
      case 'dry_grass': return u < 0.5 ? B.SHORT_DRY_GRASS : B.TALL_DRY_GRASS;
      case 'dead_bush': return B.DEAD_BUSH;
      case 'brown_mushroom': return B.BROWN_MUSHROOM;
      case 'red_mushroom': return B.RED_MUSHROOM;
      case 'grass_jungle': return u < 0.75 ? B.SHORT_GRASS : B.FERN;
      case 'taiga_grass': return u < 0.2 ? B.SHORT_GRASS : B.FERN;
      case 'large_fern': return B.LARGE_FERN;
      case 'flower_default': return u < 0.6667 ? B.POPPY : B.DANDELION;
      case 'flower_plain': return this.noise.sample2(x * 0.005, z * 0.005) < -0.55 ? LOW[v & 3] : u < 0.3333 ? HIGH[v & 3] : B.DANDELION;
      case 'flower_flower_forest': return BLOOMS[Math.min(BLOOMS.length - 1, Math.floor(Math.max(0, (1 + this.noise.sample2(x / 48, z / 48) * 1.5) / 2) * BLOOMS.length))];
      case 'flower_meadow': { const kinds = 1 + Math.floor(Math.abs(this.noise.sample2(x / 1024 + 9, z / 1024)) * 5) % 3, at = Math.floor((1 + this.noise.sample2(x / 8, z / 8)) / 2 * kinds * 0.999); return MEADOW[mix32(Math.floor(this.noise.sample2(x / 900 + at * 31, z / 900) * 40) + at * 7919) % MEADOW.length]; }
      case 'flower_swamp': return B.BLUE_ORCHID;
      case 'flower_cherry': return petals('pink_petals', v, 4);
      case 'wildflower': return petals('wildflowers', v, 4);
      case 'leaf_litter': return petals('leaf_litter', v, 3);
      case 'bush': return B.BUSH;
      case 'firefly_bush': return B.FIREFLY_BUSH;
      case 'red_shrub': return B.RED_SHRUB;
      case 'pale_forest_flower': case 'flower_pale_garden': return B.CLOSED_EYEBLOSSOM;
      case 'sunflower': return B.SUNFLOWER;
      case 'berry_bush': return B.SWEET_BERRY_BUSH[3];
      case 'pumpkin': return B.PUMPKIN;
      case 'melon': return B.MELON;
      case 'waterlily': return B.LILY_PAD;
      case 'cactus': return B.CACTUS;
      case 'sugar_cane': return B.SUGAR_CANE;
      default: return AIR;
    }
  }

  private put(c: ProtoChunk, x: number, y: number, z: number, id: number, v: number): void {
    if (y + 4 >= (this.land.roof ?? LAND_TOP) || c.get(x, y, z) !== AIR) return;
    const under = c.get(x, y - 1, z);
    if (id === B.LILY_PAD) { if (under === WATER) c.set(x, y, z, id); return; }
    if (id === B.SUGAR_CANE) {
      if ((!SOIL[under] && !SAND[under]) || !this.beside(c, x, y - 1, z, WATER)) return;
      const high = 2 + (v >>> 20) % (1 + (v >>> 16 & 15) % 3);
      for (let k = 0; k < high && c.get(x, y + k, z) === AIR; k++) c.set(x, y + k, z, id);
      return;
    }
    if (id === B.CACTUS) {
      const high = 1 + (v >>> 20) % (1 + (v >>> 16 & 15) % 3);
      if (!SAND[under]) return;
      let k = 0;
      for (; k < high; k++) { if (!this.clear(c, x, y + k, z)) return; c.set(x, y + k, z, id); }
      if ((v >>> 28) < 4 && c.get(x, y + k, z) === AIR) c.set(x, y + k, z, B.CACTUS_FLOWER);
      return;
    }
    const mushroom = id === B.BROWN_MUSHROOM || id === B.RED_MUSHROOM, dry = id === B.DEAD_BUSH || id === B.SHORT_DRY_GRASS || id === B.TALL_DRY_GRASS;
    if (id === B.PUMPKIN || id === B.MELON || id === B.SWEET_BERRY_BUSH[3] ? under !== B.GRASS_BLOCK : mushroom ? !B.IS_OPAQUE[under] : !SOIL[under] && !(dry && DRY[under])) return;
    if (id === B.LARGE_FERN || id === B.TALL_GRASS || B.BLOCKS[id].survive === 'double_lower') {
      if (c.get(x, y + 1, z) !== AIR) return;
      c.set(x, y + 1, z, id === B.SUNFLOWER ? B.SUNFLOWER_UPPER : id + 1);
    }
    c.set(x, y, z, id);
  }
  /** Is this beside a block (over the edge of the chunk: is there sea or river)? */
  private beside(c: ProtoChunk, x: number, y: number, z: number, id: number): boolean {
    for (const [dx, dz] of SIDES) { const a = x + dx, b = z + dz; if (((a | b) & ~15 ? (y <= this.sea && this.land.top(c.cx * 16 + a, c.cz * 16 + b) < y ? WATER : 0) : c.get(a, y, b)) === id) return true; }
    return false;
  }
  private clear(c: ProtoChunk, x: number, y: number, z: number): boolean {
    if (c.get(x, y, z) !== AIR) return false;
    for (const [dx, dz] of SIDES) { const a = x + dx, b = z + dz; if ((a | b) & ~15 ? this.land.top(c.cx * 16 + a, c.cz * 16 + b) >= y : c.get(a, y, b) !== AIR) return false; }
    return true;
  }

  draw(c: ProtoChunk): void {
    const ox = c.cx * CHUNK_SIZE, oz = c.cz * CHUNK_SIZE, land = this.land;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const cx = c.cx + dx, cz = c.cz + dz, r = new Random(hashInts(this.salt, cx, cz)), x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
      // (Nearly every chunk has one biome or two: its corners and its middle say which patches to roll for.)
      const biomes = new Set([land.biome(x0 + 8, z0 + 8), land.biome(x0 + 1, z0 + 1), land.biome(x0 + 14, z0 + 1), land.biome(x0 + 1, z0 + 14), land.biome(x0 + 14, z0 + 14)]), done = new Set<number>();
      for (const biome of biomes) for (const k of this.grows(biome)) {
        if (done.has(k)) continue;
        done.add(k);
        const [plant, count, oneIn, tries, out, up, wet] = PATCHES[k], salt = hashInts(this.salt, k, cx, cz), roll = new Random(salt);
        for (let i = 0; i < count; i++) {
          if (oneIn > 1 && roll.nextInt(oneIn)) continue;
          const px = x0 + roll.nextInt(CHUNK_SIZE), pz = z0 + roll.nextInt(CHUNK_SIZE), own = roll.nextUint();
          if (px + out < ox || px - out > ox + 15 || pz + out < oz || pz - out > oz + 15 || !this.grows(land.biome(px, pz)).includes(k)) continue;
          const top = land.top(px, pz), y = plant === 'waterlily' ? Math.max(top, this.sea) + 1 : top + 1;
          if (top < this.sea && plant !== 'waterlily') continue;
          if (wet && !SIDES.some(([a, b]) => land.top(px + a, pz + b) < Math.min(top, this.sea + 1) && top === this.sea)) continue;
          const one = plant === 'forest_flowers' ? TALLS[own & 3] : 0;
          for (let n = 0; n < tries; n++) {
            const v = mix32(own + n * 0x9e3779b1), x = px + tri(v, out) - ox;
            if (x & ~15) continue;
            const w = mix32(v ^ 0x51ed), z = pz + tri(w, out) - oz;
            if (z & ~15) continue;
            const h = mix32(w ^ 0x7ab3), py = y + (up ? tri(h, up) : 0), id = one || this.pick(plant, px, pz, mix32(h ^ 0x1f35));
            this.put(c, x, py, z, id, mix32(h ^ 0x2b71));
          }
        }
      }
      this.pale(c, cx, cz, r);
    }
  }

  /** Pale moss in pale gardens, and what grows on it (vanilla pale_moss_patch). */
  private pale(c: ProtoChunk, cx: number, cz: number, r: Random): void {
    const px = cx * CHUNK_SIZE + r.nextInt(CHUNK_SIZE), pz = cz * CHUNK_SIZE + r.nextInt(CHUNK_SIZE), rx = 3 + r.nextInt(3), rz = 3 + r.nextInt(3), own = r.nextUint();
    if (this.land.biome(px, pz) !== BIO.PALE_GARDEN) return;
    const ox = c.cx * CHUNK_SIZE, oz = c.cz * CHUNK_SIZE, mid = this.land.top(px, pz);
    for (let dz = -rz; dz <= rz; dz++) for (let dx = -rx; dx <= rx; dx++) {
      const x = px + dx - ox, z = pz + dz - oz, ex = Math.abs(dx) === rx, ez = Math.abs(dz) === rz, v = hashInts(own, dx, dz), u = (v & 1023) / 1024;
      if ((x | z) & ~15 || (ex && ez) || ((ex || ez) && u > 0.75)) continue;
      const y = this.land.top(px + dx, pz + dz);
      if (Math.abs(y - mid) > 5 || !MOSSY[c.get(x, y, z)]) continue;
      c.set(x, y, z, B.PALE_MOSS);
      if ((v >>> 10 & 1023) / 1024 >= 0.3 || c.get(x, y + 1, z) !== AIR) continue;
      const n = (v >>> 20) % 60;
      if (n < 25) c.set(x, y + 1, z, B.stBlock({ kind: 'pale_carpet', base: true, sides: 0 }));
      else this.put(c, x, y + 1, z, n < 50 ? B.SHORT_GRASS : B.TALL_GRASS, v);
    }
  }

  /** Sand, gravel and clay under shallow water, and grass on the mud of mangrove swamps (vanilla disk_*). */
  discs(c: ProtoChunk): void {
    const ox = c.cx * CHUNK_SIZE, oz = c.cz * CHUNK_SIZE;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x0 = (c.cx + dx) * CHUNK_SIZE, z0 = (c.cz + dz) * CHUNK_SIZE, r = new Random(hashInts(this.salt, c.cx + dx, c.cz + dz, 3));
      for (let i = 0; i < 6; i++) {
        const px = x0 + r.nextInt(CHUNK_SIZE), pz = z0 + r.nextInt(CHUNK_SIZE), id = i < 3 ? B.SAND : i === 3 ? B.CLAY : i === 4 ? B.GRAVEL : B.GRASS_BLOCK, rad = 2 + r.nextInt(i < 3 || i === 5 ? 5 : i === 3 ? 2 : 4), half = i === 3 ? 1 : 2;
        if (px + rad < ox || px - rad > ox + 15 || pz + rad < oz || pz - rad > oz + 15) continue;
        const biome = this.land.biome(px, pz), swamp = biome === BIO.SWAMP || biome === BIO.MANGROVE_SWAMP, y = this.land.top(px, pz);
        if (i === 5 ? biome !== BIO.MANGROVE_SWAMP || y < this.sea : y >= this.sea || (swamp && i !== 3)) continue;
        for (let b = -rad; b <= rad; b++) for (let a = -rad; a <= rad; a++) {
          const x = px + a - ox, z = pz + b - oz;
          if ((x | z) & ~15 || a * a + b * b > rad * rad) continue;
          for (let k = half; k >= -half; k--) {
            const at = c.get(x, y + k, z);
            if (i === 5) { if (at === B.MUD || at === B.DIRT) { const over = c.get(x, y + k + 1, z); c.set(x, y + k, z, over === AIR || !(B.IS_OPAQUE[over] || B.FLUID_KIND[over]) ? B.GRASS_BLOCK : B.DIRT); } } else if (at === B.DIRT || (at === B.GRASS_BLOCK && i !== 3)) c.set(x, y + k, z, id);
          }
        }
      }
      // Packed ice let into the snow between ice spikes (vanilla ice_patch, twice a chunk).
      const q = new Random(hashInts(this.salt, c.cx + dx, c.cz + dz, 4));
      for (let i = 0; i < 2; i++) {
        const px = x0 + q.nextInt(CHUNK_SIZE), pz = z0 + q.nextInt(CHUNK_SIZE), rad = 2 + q.nextInt(2);
        if (px + rad < ox || px - rad > ox + 15 || pz + rad < oz || pz - rad > oz + 15 || this.land.biome(px, pz) !== BIO.ICE_SPIKES) continue;
        const y = this.land.top(px, pz);
        if (y < this.sea) continue;
        for (let b = -rad; b <= rad; b++) for (let a = -rad; a <= rad; a++) {
          const x = px + a - ox, z = pz + b - oz;
          if ((x | z) & ~15 || a * a + b * b > rad * rad) continue;
          for (let k = 1; k >= -1; k--) if (ICE_TAKES.has(c.get(x, y + k, z))) c.set(x, y + k, z, B.PACKED_ICE);
        }
      }
    }
  }
}
const ICE_TAKES = new Set([B.DIRT, B.GRASS_BLOCK, B.SNOW_BLOCK, B.ICE, ...['podzol', 'coarse_dirt', 'mycelium'].map((n) => B.blockByName(`blockbound:${n}`)!.id)]);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** Java's trapezoid without a level top: the difference of two throws. */
function tri(v: number, out: number): number { return (v >>> 4) % (out + 1) - (v >>> 16) % (out + 1); }

/** A tree of a wood: what and how high, or nothing. */
export type Wood = { kind: TreeKind; height: number; litter?: boolean; variant?: number } | null;
type Pick = readonly [chance: number, kind: TreeKind];
interface Woods { count: number; of: readonly Pick[]; or: TreeKind | null; litter?: boolean }
const DOWN = 0.0125;
const taiga: Pick[] = [[0.33333, 'pine'], [DOWN, 'fallen_spruce']], windy: Pick[] = [[0.008325, 'fallen_spruce'], [0.666, 'spruce'], [0.1, 'fancy_oak'], [DOWN, 'fallen_oak']];
const savanna: Pick[] = [[0.8, 'acacia'], [DOWN, 'fallen_oak']], plains: Pick[] = [[0.33333, 'fancy_oak'], [DOWN, 'fallen_oak']], birch: Pick[] = [[DOWN, 'fallen_birch']];
/** Java's woods: tries a chunk, what of them by turns, and what else. */
const WOODS = new Map<number, Woods>([
  [BIO.PLAINS, { count: 0.05, of: plains, or: 'oak' }], [BIO.SUNFLOWER_PLAINS, { count: 0.05, of: plains, or: 'oak' }],
  [BIO.FOREST, { count: 10.1, of: [[0.0025, 'fallen_birch'], [0.2, 'birch'], [0.1, 'fancy_oak'], [DOWN, 'fallen_oak']], or: 'oak', litter: true }],
  [BIO.FLOWER_FOREST, { count: 6.1, of: [[0.0025, 'fallen_birch'], [0.2, 'birch'], [0.1, 'fancy_oak']], or: 'oak' }],
  [BIO.BIRCH_FOREST, { count: 10.1, of: birch, or: 'birch' }], [BIO.OLD_GROWTH_BIRCH_FOREST, { count: 10.1, of: [[0.5, 'tall_birch'], [DOWN, 'fallen_birch']], or: 'birch' }],
  [BIO.DARK_FOREST, { count: 16, of: [[0.025, 'huge_brown_mushroom'], [0.05, 'huge_red_mushroom'], [0.66667, 'dark_oak'], [0.0025, 'fallen_birch'], [0.2, 'birch'], [DOWN, 'fallen_oak'], [0.1, 'fancy_oak']], or: 'oak', litter: true }],
  [BIO.JUNGLE, { count: 50.1, of: [[0.1, 'fancy_oak'], [0.5, 'jungle_bush'], [0.33333, 'mega_jungle'], [DOWN, 'fallen_jungle']], or: 'jungle' }],
  [BIO.BAMBOO_JUNGLE, { count: 30.1, of: [[0.05, 'fancy_oak'], [0.15, 'jungle_bush'], [0.7, 'mega_jungle']], or: null }],
  [BIO.SPARSE_JUNGLE, { count: 2.1, of: [[0.1, 'fancy_oak'], [0.5, 'jungle_bush'], [DOWN, 'fallen_jungle']], or: 'jungle' }],
  [BIO.SWAMP, { count: 2.1, of: [], or: 'swamp_oak' }], [BIO.MANGROVE_SWAMP, { count: 25, of: [], or: 'mangrove' }],
  [BIO.SAVANNA, { count: 1.1, of: savanna, or: 'oak' }], [BIO.SAVANNA_PLATEAU, { count: 1.1, of: savanna, or: 'oak' }], [BIO.WINDSWEPT_SAVANNA, { count: 2.1, of: savanna, or: 'oak' }],
  [BIO.WOODED_BADLANDS, { count: 5.1, of: [[DOWN, 'fallen_oak']], or: 'oak', litter: true }],
  [BIO.TAIGA, { count: 10.1, of: taiga, or: 'spruce' }], [BIO.SNOWY_TAIGA, { count: 10.1, of: taiga, or: 'spruce' }], [BIO.GROVE, { count: 10.1, of: [[0.33333, 'pine']], or: 'spruce' }],
  [BIO.OLD_GROWTH_PINE_TAIGA, { count: 10.1, of: [[0.025641, 'mega_spruce'], [0.30769, 'mega_pine'], ...taiga], or: 'spruce' }],
  [BIO.OLD_GROWTH_SPRUCE_TAIGA, { count: 10.1, of: [[0.33333, 'mega_spruce'], ...taiga], or: 'spruce' }],
  [BIO.SNOWY_PLAINS, { count: 0.1, of: [[DOWN, 'fallen_spruce']], or: 'spruce' }], [BIO.ICE_SPIKES, { count: 0.1, of: [[DOWN, 'fallen_spruce']], or: 'spruce' }],
  [BIO.WINDSWEPT_HILLS, { count: 0.1, of: windy, or: 'oak' }], [BIO.WINDSWEPT_GRAVELLY_HILLS, { count: 0.1, of: windy, or: 'oak' }], [BIO.WINDSWEPT_FOREST, { count: 3.1, of: windy, or: 'oak' }],
  [BIO.MEADOW, { count: 0.01, of: [[0.5, 'fancy_oak']], or: 'tall_birch' }], [BIO.CHERRY_GROVE, { count: 10.1, of: [], or: 'cherry' }],
  [BIO.PALE_GARDEN, { count: 16, of: [[0.1, 'pale_oak_heart']], or: 'pale_oak' }], [BIO.MUSHROOM_FIELDS, { count: 1, of: [[0.5, 'huge_red_mushroom']], or: 'huge_brown_mushroom' }],
  [BIO.DAPPLED_FOREST, { count: 6, of: [], or: 'poplar', litter: true }], [BIO.RIVER, { count: 0.1, of: [[0.1, 'fancy_oak']], or: 'oak' }],
]);
/** Heights as Java's trunk placers throw them: at least, and up to how much more, twice. */
const HIGH_OF: Partial<Record<TreeKind, readonly [number, number, number?]>> = {
  oak: [4, 2], birch: [5, 2], tall_birch: [5, 2, 6], fancy_oak: [6, 7], spruce: [5, 2, 1], pine: [6, 4], swamp_oak: [5, 3], jungle: [4, 8], mega_jungle: [14, 2, 14], jungle_bush: [1, 0], acacia: [5, 2, 2], dark_oak: [6, 2, 1],
  huge_red_mushroom: [5, 2], huge_brown_mushroom: [5, 2], cherry: [7, 1], pale_oak: [6, 2, 1], pale_oak_heart: [6, 2, 1], mega_spruce: [13, 2, 14], mega_pine: [13, 2, 14], poplar: [9, 5],
};
export const woodCount = (biome: number): number => WOODS.get(biome)?.count ?? 0;
export const needsWide = (k: TreeKind): boolean => k === 'mega_jungle' || k === 'dark_oak' || k === 'pale_oak' || k === 'pale_oak_heart' || k === 'mega_spruce' || k === 'mega_pine';
export function tree(biome: number, r: Random): Wood {
  const w = WOODS.get(biome);
  if (!w) return null;
  let kind: TreeKind | null = w.or, variant: number | undefined;
  for (const [chance, k] of w.of) if (r.next() < chance) { kind = k; break; }
  if (kind === 'poplar') { // red 200, orange 240, yellow 90, spruce 27, fallen 120
    const n = r.nextInt(677);
    if (n < 530) variant = n < 200 ? 1 : n < 440 ? 0 : 2; else kind = n < 557 ? 'spruce' : 'fallen_poplar';
  }
  if (!kind) return null;
  if (kind === 'mangrove') { const tall = r.next() < 0.85; return { kind, height: tall ? 4 + r.nextInt(2) + r.nextInt(10) : 2 + r.nextInt(2) + r.nextInt(5) }; }
  const [low, a, b = 0] = HIGH_OF[kind] ?? [1, 0];
  return { kind, height: low + r.nextInt(a + 1) + r.nextInt(b + 1), litter: w.litter && !/^(huge|fallen)|spruce/.test(kind), variant };
}
