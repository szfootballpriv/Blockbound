import * as B from '../../blocks';
import type { BiomeDef } from '../../biomes';
import type { DeepOre } from '../../deepBlocks';
import { mix32 } from '../random';
import { CHUNK_SIZE, MAX_Y, MIN_Y } from '../../constants';

/**
 * Ore veins and underground stone blobs, using the vanilla "ore feature" shape:
 * a short random line segment swept by spheres whose radius peaks in the middle.
 *
 * ORE_FEATURES are those of worlds made before Stage 8.6, which end at y 0.
 * Their heights are adapted to that (y 0-255, sea level 62, bedrock 0-4),
 * following the pre-1.18 Java distributions plus the 1.18 mountain bonus for
 * coal, iron and emerald:
 *
 *   ore        veins/chunk  size  height
 *   coal       20           17    uniform 5..128, +mountains 128..200
 *   iron       16           9     uniform 5..64, +mountains 80..200
 *   copper     12           10    triangle 5..96 (peak 48)
 *   gold       4            9     uniform 5..32, +badlands 32..80 (x10)
 *   redstone   8            8     uniform 5..16
 *   lapis      2            7     triangle 0..32 (peak 16)
 *   diamond    1 (+50%)     8     uniform 5..16
 *   emerald    6 single     1     mountains only, uniform 5..100
 *
 * Blobs of granite, diorite, andesite, dirt and gravel are placed first; ores
 * replace stone and those three stone variants.
 */
export interface BlobFeature {
  name: string;
  block: number;
  size: number;
  /** Attempts per chunk (plus one more with probability extraChance). */
  count: number;
  extraChance: number;
  /** Map two uniform randoms in [0,1) to a y. */
  height: (u: number, v: number) => number;
  biomes: (b: BiomeDef) => boolean;
  /** Block ids this feature may replace. */
  replace: Uint8Array;
  /** What it is in deepslate and tuff, if something else. */
  deep?: number;
  /** The chance that a block of it which would show in a cave's wall is left out. */
  hidden?: number;
}

const replaceSet = (...ids: number[]) => {
  const a = new Uint8Array(B.BLOCK_COUNT);
  for (const id of ids) a[id] = 1;
  return a;
};
const STONE_ONLY = replaceSet(B.STONE);
const ORE_HOST = replaceSet(B.STONE, B.GRANITE, B.DIORITE, B.ANDESITE);
const uniform = (lo: number, hi: number) => (u: number) => Math.floor(lo + u * (hi - lo + 1));
const triangle = (lo: number, hi: number) => (u: number, v: number) => Math.floor(lo + ((u + v) / 2) * (hi - lo + 1));
const anywhere = () => true;
const mountains = (b: BiomeDef) => b.category === 'mountain';
const badlands = (b: BiomeDef) => b.category === 'badlands';

export const ORE_FEATURES: BlobFeature[] = [
  { name: 'dirt', block: B.DIRT, size: 33, count: 7, extraChance: 0, height: uniform(5, 160), biomes: anywhere, replace: STONE_ONLY },
  { name: 'gravel', block: B.GRAVEL, size: 33, count: 6, extraChance: 0, height: uniform(5, 160), biomes: anywhere, replace: STONE_ONLY },
  { name: 'granite', block: B.GRANITE, size: 33, count: 3, extraChance: 0.5, height: uniform(5, 100), biomes: anywhere, replace: STONE_ONLY },
  { name: 'diorite', block: B.DIORITE, size: 33, count: 3, extraChance: 0.5, height: uniform(5, 100), biomes: anywhere, replace: STONE_ONLY },
  { name: 'andesite', block: B.ANDESITE, size: 33, count: 3, extraChance: 0.5, height: uniform(5, 100), biomes: anywhere, replace: STONE_ONLY },
  { name: 'coal', block: B.COAL_ORE, size: 17, count: 20, extraChance: 0, height: uniform(5, 128), biomes: anywhere, replace: ORE_HOST },
  { name: 'coal_upper', block: B.COAL_ORE, size: 17, count: 10, extraChance: 0, height: uniform(128, 200), biomes: mountains, replace: ORE_HOST },
  { name: 'iron', block: B.IRON_ORE, size: 9, count: 16, extraChance: 0, height: uniform(5, 64), biomes: anywhere, replace: ORE_HOST },
  { name: 'iron_upper', block: B.IRON_ORE, size: 9, count: 8, extraChance: 0, height: uniform(80, 200), biomes: mountains, replace: ORE_HOST },
  { name: 'copper', block: B.COPPER_ORE, size: 10, count: 12, extraChance: 0, height: triangle(5, 96), biomes: anywhere, replace: ORE_HOST },
  { name: 'gold', block: B.GOLD_ORE, size: 9, count: 4, extraChance: 0, height: uniform(5, 32), biomes: anywhere, replace: ORE_HOST },
  { name: 'gold_badlands', block: B.GOLD_ORE, size: 9, count: 20, extraChance: 0, height: uniform(32, 80), biomes: badlands, replace: ORE_HOST },
  { name: 'redstone', block: B.REDSTONE_ORE, size: 8, count: 8, extraChance: 0, height: uniform(5, 16), biomes: anywhere, replace: ORE_HOST },
  { name: 'lapis', block: B.LAPIS_ORE, size: 7, count: 2, extraChance: 0, height: triangle(0, 32), biomes: anywhere, replace: ORE_HOST },
  { name: 'diamond', block: B.DIAMOND_ORE, size: 8, count: 1, extraChance: 0.5, height: uniform(5, 16), biomes: anywhere, replace: ORE_HOST },
  { name: 'emerald', block: B.EMERALD_ORE, size: 1, count: 6, extraChance: 0, height: uniform(5, 100), biomes: mountains, replace: ORE_HOST },
  // vanilla infested stone: silverfish in the rock of every mountain biome. Last, so that no other vein moves.
  { name: 'infested', block: B.INFESTED_STONE, size: 9, count: 14, extraChance: 0, height: uniform(5, 63), biomes: mountains, replace: STONE_ONLY },
];

/**
 * Since Stage 8.6 (generator version 4, and below y 0 in older worlds): veins
 * as in the newest Java Edition, for a world from -64 up. Heights are Java's
 * own; what of them is above 255 is not there.
 */
const BASE = replaceSet(B.STONE, B.GRANITE, B.DIORITE, B.ANDESITE, B.DEEPSLATE, B.TUFF), STONE_OR_SLATE = replaceSet(B.STONE, B.DEEPSLATE);
const deepOre = (ore: DeepOre, name: string, size: number, count: number, extraChance: number, height: BlobFeature['height'], hidden = 0, biomes: BlobFeature['biomes'] = anywhere): BlobFeature => ({
  name, block: B.blockIdByName(`blockbound:${ore}_ore`), deep: B.DEEP_ORE[ore], size, count, extraChance, height, biomes, hidden, replace: BASE,
});
const blob = (name: string, block: number, size: number, count: number, extraChance: number, height: BlobFeature['height'], replace = BASE): BlobFeature => ({ name, block, size, count, extraChance, height, biomes: anywhere, replace });
export const DEEP_ORE_FEATURES: BlobFeature[] = [
  blob('dirt', B.DIRT, 33, 7, 0, uniform(0, 160)),
  blob('gravel', B.GRAVEL, 33, 14, 0, uniform(-64, 255)),
  blob('granite_upper', B.GRANITE, 64, 0, 1 / 6, uniform(64, 128)), blob('granite_lower', B.GRANITE, 64, 2, 0, uniform(0, 60)),
  blob('diorite_upper', B.DIORITE, 64, 0, 1 / 6, uniform(64, 128)), blob('diorite_lower', B.DIORITE, 64, 2, 0, uniform(0, 60)),
  blob('andesite_upper', B.ANDESITE, 64, 0, 1 / 6, uniform(64, 128)), blob('andesite_lower', B.ANDESITE, 64, 2, 0, uniform(0, 60)),
  blob('tuff', B.TUFF, 64, 2, 0, uniform(-64, 0)),
  deepOre('coal', 'coal_upper', 17, 30, 0, uniform(136, 319)),
  deepOre('coal', 'coal_lower', 17, 20, 0, triangle(0, 192), 0.5),
  deepOre('iron', 'iron_upper', 9, 90, 0, triangle(80, 384)),
  deepOre('iron', 'iron_middle', 9, 10, 0, triangle(-24, 56)),
  deepOre('iron', 'iron_small', 4, 10, 0, uniform(-64, 72)),
  deepOre('gold', 'gold', 9, 4, 0, triangle(-64, 32), 0.5),
  deepOre('gold', 'gold_lower', 9, 0, 0.5, uniform(-64, -48), 0.5),
  deepOre('gold', 'gold_extra', 9, 50, 0, uniform(32, 256), 0, badlands),
  deepOre('redstone', 'redstone', 8, 4, 0, uniform(-64, 15)),
  deepOre('redstone', 'redstone_lower', 8, 8, 0, triangle(-96, -32)),
  deepOre('diamond', 'diamond', 4, 7, 0, triangle(-144, 16), 0.5),
  deepOre('diamond', 'diamond_medium', 8, 2, 0, uniform(-64, -4), 0.5),
  deepOre('diamond', 'diamond_large', 12, 0, 1 / 9, triangle(-144, 16), 0.7),
  deepOre('diamond', 'diamond_buried', 8, 4, 0, triangle(-144, 16), 1),
  deepOre('lapis', 'lapis', 7, 2, 0, triangle(-32, 32)),
  deepOre('lapis', 'lapis_buried', 7, 4, 0, uniform(-64, 64), 1),
  deepOre('copper', 'copper', 10, 16, 0, triangle(-16, 112)),
  deepOre('emerald', 'emerald', 3, 100, 0, triangle(-16, 480), 0, mountains),
  { name: 'infested', block: B.INFESTED_STONE, deep: B.INFESTED_DEEPSLATE, size: 9, count: 14, extraChance: 0, height: uniform(-64, 63), biomes: mountains, replace: STONE_OR_SLATE },
];
/** The stone about the ores of ice caves, and what of other rock can lie in their ice. */
const ICE_HOST = replaceSet(B.PACKED_ICE, B.CALCITE, B.STONE, B.GRANITE, B.DIORITE, B.ANDESITE, B.DEEPSLATE, B.TUFF);
export const ICE_BED: BlobFeature = { ...blob('ice_bed', B.STONE, 20, 1, 0, uniform(-64, 320), replaceSet(B.PACKED_ICE, B.CALCITE)), deep: B.DEEPSLATE };
export const BIG_COPPER: BlobFeature = deepOre('copper', 'copper_large', 20, 16, 0, triangle(-16, 112));
const ICY = new Map(DEEP_ORE_FEATURES.filter((f) => /gravel|diorite|andesite/.test(f.name)).map((f) => [f, { ...f, replace: ICE_HOST }]));
export const icy = (f: BlobFeature): BlobFeature => ICY.get(f) ?? f;
/** How far from its middle a vein of some size can come. */
export const blobReach = (size: number): number => (size <= 1 ? 0 : Math.ceil(size / 8 + (size / 8 + 1) / 2) + 1);

export interface BlobTarget {
  setWorld(x: number, y: number, z: number, id: number, replace: (prev: number) => boolean): void;
}

/** Which blocks of a chunk the vein being placed has been to: its balls lie one into another, and once is enough (vanilla keeps a BitSet). */
const been = new Uint32Array(CHUNK_SIZE * CHUNK_SIZE * (MAX_Y - MIN_Y));
let vein = 0;

/** Place one vein/blob centred near (x, y, z). Deterministic for a given salt. With `clip` only what is in the chunk that begins there is looked at, up to `highest`. */
export function placeBlob(target: BlobTarget, f: BlobFeature, x: number, y: number, z: number, salt: number, lowest = 1, clip: { x: number; z: number; highest: number } | null = null): void {
  let s = salt >>> 0;
  const rand = () => { s = mix32(s + 0x9e3779b9); return s / 4294967296; };
  const replace = (p: number) => f.replace[p] === 1;
  if (f.size <= 1) { target.setWorld(x, y, z, f.block, replace); return; }
  const n = f.size;
  const x00 = clip ? clip.x : -1e9, z00 = clip ? clip.z : -1e9, across = clip ? 15 : 2e9, highest = clip ? clip.highest : 1e9;
  if (clip && ++vein > 0xfffffff0) { been.fill(0); vein = 1; }
  const angle = rand() * Math.PI;
  const spread = n / 8;
  const x0 = x + 0.5 + Math.sin(angle) * spread, x1 = x + 0.5 - Math.sin(angle) * spread;
  const z0 = z + 0.5 + Math.cos(angle) * spread, z1 = z + 0.5 - Math.cos(angle) * spread;
  const y0 = y + Math.floor(rand() * 3) - 1, y1 = y + Math.floor(rand() * 3) - 1;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t, cz = z0 + (z1 - z0) * t;
    const radius = ((Math.sin(Math.PI * t) + 1) * rand() * n / 16 + 1) / 2;
    const r2 = radius * radius;
    const minX = Math.max(x00, Math.floor(cx - radius)), maxX = Math.min(x00 + across, Math.floor(cx + radius));
    const minY = Math.max(lowest, Math.floor(cy - radius)), maxY = Math.min(highest, Math.floor(cy + radius));
    const minZ = Math.max(z00, Math.floor(cz - radius)), maxZ = Math.min(z00 + across, Math.floor(cz + radius));
    if (minX > maxX || minZ > maxZ || minY > maxY) continue;
    for (let bx = minX; bx <= maxX; bx++) {
      const dx = bx + 0.5 - cx;
      if (dx * dx >= r2) continue;
      for (let by = minY; by <= maxY; by++) {
        const dy = by + 0.5 - cy, d = dx * dx + dy * dy;
        if (d >= r2) continue;
        for (let bz = minZ; bz <= maxZ; bz++) {
          const dz = bz + 0.5 - cz;
          if (d + dz * dz >= r2) continue;
          if (clip) {
            const at = ((by - MIN_Y) << 8) | ((bz - z00) << 4) | (bx - x00);
            if (been[at] === vein) continue;
            been[at] = vein;
          }
          target.setWorld(bx, by, bz, f.block, replace);
        }
      }
    }
  }
}
