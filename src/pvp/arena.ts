import * as B from '../world/blocks';
import { BIOMES } from '../world/biomes';
import { hashFloat } from '../world/gen/random';

/**
 * The arenas of the PvP mode: three round fighting grounds, each a pure
 * function from a position to a block. Everything the fighters can touch
 * lies inside a ring of solid wall that runs on upwards, invisible, to a
 * ceiling as solid (barrier blocks), so there is no way out whatever is
 * dug, poured, burnt or climbed.
 */
export const ARENAS = ['colosseum', 'glade', 'ruins'] as const;
export type ArenaId = (typeof ARENAS)[number];
export const ARENA_NAMES: Record<ArenaId, string> = { colosseum: 'Colosseum', glade: 'Forest Glade', ruins: 'Desert Ruins' };

/** Feet stand at this height on the fighting floor. */
export const FLOOR = 64;
/** The fighting floor reaches this far from the middle; the wall is just outside it. */
export const RADIUS = 23;
/** The invisible ceiling: higher than wind charges, a wind burst or a pearl take anyone. */
export const CEILING = FLOOR + 150;
/** Nothing may be put higher than this above the floor. */
const BUILD = FLOOR + 10;

/** Where the two fighters start, facing one another. */
export const STARTS = [{ x: 0.5, y: FLOOR, z: 12.5, yaw: 0 }, { x: 0.5, y: FLOOR, z: -11.5, yaw: Math.PI }] as const;
/** Where the `i`th of a side starts: the first in the middle, the others three blocks to either side. */
export const startOf = (side: number, i = 0): { x: number; y: number; z: number; yaw: number } => ({ ...STARTS[side], x: STARTS[side].x + [0, -3, 3][i % 3] });
/** The same for a round of a match, a side of `of`: from left to right by turns, a step on every round, so that nobody always begins in the same place. */
export const placeIn = (side: number, i: number, of: number, round: number): ReturnType<typeof startOf> => ({ ...STARTS[side], x: STARTS[side].x + ((i + round) % of - (of - 1) / 2) * 3 });

const dist = (x: number, z: number) => Math.hypot(x, z);

/** Is this cell part of the fighting ground (where a match may place things)? */
export function inside(x: number, y: number, z: number): boolean {
  return dist(x, z) <= RADIUS && y >= FLOOR && y <= BUILD;
}

const n = (x: number, y: number, z: number, salt: number) => hashFloat(0x5e1f + salt, x, y, z);
/** One of `list` at random but always the same for a place; the first is the commonest. */
const mix = (x: number, y: number, z: number, list: readonly number[], salt = 1): number => {
  const r = n(x, y, z, salt);
  return list[Math.min(list.length - 1, Math.floor(r * r * list.length))];
};

/** Things on the fighting ground to go round, hide behind or jump on. Null: nothing here. */
type Feature = (x: number, h: number, z: number) => number | null;
/** The land around: height of its surface, and what it is made of. */
interface Theme {
  biome: string;
  floor(x: number, z: number): number;
  under: number;
  feature: Feature;
  /** The wall right round, `h` above the floor (null: open, with the barrier behind). */
  wall(x: number, h: number, z: number, d: number): number | null;
  /** Beyond the wall, out to where the country begins. */
  beyond(x: number, h: number, z: number, d: number): number | null;
  /** Height of the country above the fighting floor, and its blocks. */
  hill(x: number, z: number, d: number): number;
  ground(x: number, z: number, depth: number): number;
  tree(x: number, h: number, z: number, d: number): number | null;
}

/** Slow swells of land (a few sines, so it is the same in every worker). */
const swell = (x: number, z: number) => Math.sin(x * 0.045 + 1.3) * 2.2 + Math.cos(z * 0.052 - 0.6) * 2 + Math.sin((x + z) * 0.021) * 3;
const ease = (d: number, from: number, to: number) => { const t = Math.max(0, Math.min(1, (d - from) / (to - from))); return t * t * (3 - 2 * t); };

/** Trees standing on a jittered grid: a trunk with a round crown. `tall` gives the trunk, `r` the crown. */
function trees(x: number, y: number, z: number, cell: number, from: number, density: number, height: (cx: number, cz: number) => number, log: number, leaves: number, tall: number, r: number): number | null {
  const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
  for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iz = gz - 1; iz <= gz + 1; iz++) {
    if (n(ix, 7, iz, 11) > density) continue;
    const tx = ix * cell + Math.floor(n(ix, 1, iz, 12) * (cell - 1)), tz = iz * cell + Math.floor(n(ix, 2, iz, 13) * (cell - 1));
    if (dist(tx, tz) < from) continue;
    const dx = x - tx, dz = z - tz;
    if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
    const base = FLOOR + height(tx, tz), top = base + tall + Math.floor(n(ix, 3, iz, 14) * 3), h = y - base;
    if (dx === 0 && dz === 0 && h >= 0 && y < top) return log;
    const up = y - top;
    if (up < -3 || up > 1) continue;
    const reach = up >= 0 ? r - 1 : r - (up === -3 ? 0.6 : 0);
    if (dx * dx + dz * dz <= reach * reach + (n(x, y, z, 15) < 0.6 ? 1 : 0)) return leaves;
  }
  return null;
}

/** Pale dressed stone. */
const TRIM = B.WHITE_TERRACOTTA;
const STONES = [B.STONE_BRICKS, B.STONE_BRICKS, B.STONE_BRICKS, B.STONE, B.ANDESITE, B.COBBLESTONE] as const;
const SANDS = [B.SANDSTONE, B.SANDSTONE, B.SANDSTONE, B.SANDSTONE, B.TERRACOTTA_BLOCK] as const;

/** A pillar of `r` around (px, pz) up to `top`, wider at its foot and head. */
const pillar = (x: number, h: number, z: number, px: number, pz: number, r: number, top: number): boolean => {
  const d = Math.max(Math.abs(x - px), Math.abs(z - pz));
  return h < top && d <= (h === 0 || h === top - 1 ? r + 1 : r);
};

const THEMES: Record<ArenaId, Theme> = {
  colosseum: {
    biome: 'plains',
    under: B.STONE,
    floor(x, z) {
      const d = dist(x, z);
      if (d <= 2.4) return TRIM;
      if (Math.abs(d - 9) < 0.55 || Math.abs(d - 18) < 0.55 || (d > 9 && d < 18 && (x === 0 || z === 0))) return B.BRICKS;
      return mix(x, 0, z, [B.SANDSTONE, B.SANDSTONE, B.SANDSTONE, B.GRAVEL, B.COARSE_DIRT], 2);
    },
    feature(x, h, z) {
      for (const [px, pz] of [[12, 12], [-12, 12], [12, -12], [-12, -12]]) if (pillar(x, h, z, px, pz, 1, 7)) return mix(x, h, z, STONES, 3);
      // Broken walls, a block or two high.
      if (h < 2 && Math.abs(z) <= 2 && (x === 16 || x === -16) && (h === 0 || z * Math.sign(x) > 0)) return mix(x, h, z, [B.STONE_BRICKS, B.MOSSY_COBBLESTONE, B.COBBLESTONE], 4);
      return null;
    },
    wall: (x, h, z) => (h > 5 ? null : h === 5 ? TRIM : h === 3 && (Math.round(Math.atan2(z, x) * 12 / Math.PI * 2) % 3 === 0) ? B.RED_TERRACOTTA : mix(x, h, z, STONES, 5)),
    beyond(x, h, z, d) {
      // Rows of seats climbing outwards, then the arcade.
      if (d < 37) {
        const row = Math.floor((d - 24.5) / 1.6), seat = 5 + row;
        if (h < seat) return h === seat - 1 ? (row % 4 === 3 ? B.RED_TERRACOTTA : TRIM) : B.STONE_BRICKS;
        // The crowd's way up: lamps along the stairs.
        const a = Math.round(Math.atan2(z, x) * 180 / Math.PI + 360) % 45;
        if (h === seat && row % 3 === 1 && a === 22) return B.GLOWSTONE;
        return null;
      }
      const a = (Math.atan2(z, x) + Math.PI) * 40 / (Math.PI * 2), part = a - Math.floor(a);
      if (h >= 21) return h === 21 ? TRIM : h === 22 && part < 0.5 ? B.STONE_BRICKS : null;
      const level = h % 7, arch = part > 0.28 && part < 0.72 && level < (part > 0.38 && part < 0.62 ? 5 : 4) && h > 0;
      return arch ? null : level === 6 ? TRIM : mix(x, h, z, STONES, 6);
    },
    hill: (x, z, d) => Math.round(ease(d, 40, 90) * (swell(x, z) + 2)),
    ground: (_x, _z, depth) => (depth === 0 ? B.GRASS_BLOCK : depth < 4 ? B.DIRT : B.STONE),
    tree(x, h, z) { return trees(x, FLOOR + h, z, 13, 56, 0.55, (a, b) => this.hill(a, b, dist(a, b)), B.OAK_LOG, B.OAK_LEAVES, 5, 2); },
  },
  glade: {
    biome: 'forest',
    under: B.DIRT,
    floor(x, z) {
      const p = Math.sin(x * 0.4 + 1) + Math.cos(z * 0.37) + Math.sin((x - z) * 0.23);
      return p > 1.5 ? B.PODZOL : p < -1.7 ? B.COARSE_DIRT : B.GRASS_BLOCK;
    },
    feature(x, h, z) {
      // Two old trees, their crowns out of the way overhead.
      for (const [tx, tz, tall] of [[-10, 7, 7], [11, -8, 8]] as const) {
        const dx = x - tx, dz = z - tz;
        if ((dx === 0 || dx === 1) && (dz === 0 || dz === 1) && h < tall) return B.DARK_OAK_LOG;
        if (h === 0 && ((dx === -1 && dz === 1) || (dx === 2 && dz === 0) || (dx === 1 && dz === 2))) return B.DARK_OAK_LOG;
        const cx = dx - 0.5, cz = dz - 0.5, up = h - tall;
        if (up >= -2 && up <= 1 && cx * cx + cz * cz <= (up === -2 ? 12 : up === 1 ? 7 : 18) + n(x, h, z, 20) * 3) return B.DARK_OAK_LEAVES;
      }
      // Boulders and a fallen trunk to jump over.
      for (const [bx, bz, r] of [[9, 9, 2.3], [-12, -9, 1.9], [-3, -17, 1.5]] as const) {
        if ((x - bx) ** 2 + ((h + 0.3) * 1.25) ** 2 + (z - bz) ** 2 <= r * r) return mix(x, h, z, [B.MOSSY_COBBLESTONE, B.STONE, B.ANDESITE], 21);
      }
      if (h === 0 && z === 16 && x >= -4 && x <= 2) return B.SPRUCE_LOG;
      return null;
    },
    wall(x, h, z) {
      // A bank of mossy rock with hedge on it.
      const high = 3 + Math.floor(n(Math.floor(x / 3), 0, Math.floor(z / 3), 22) * 3);
      if (h < high) return mix(x, h, z, [B.MOSSY_COBBLESTONE, B.MOSSY_COBBLESTONE, B.STONE, B.COBBLESTONE, B.ANDESITE], 23);
      return h < high + 1 + Math.round(n(x, 1, z, 24)) ? B.OAK_LEAVES : null;
    },
    beyond: () => null,
    hill: (x, z, d) => Math.round(3 + ease(d, 24, 60) * (swell(x, z) * 1.2 + 6)),
    ground: (x, z, depth) => (depth === 0 ? (n(x, 0, z, 25) < 0.06 ? B.PODZOL : B.GRASS_BLOCK) : depth < 4 ? B.DIRT : B.STONE),
    tree(x, h, z) {
      const at = (a: number, b: number) => this.hill(a, b, dist(a, b));
      return trees(x, FLOOR + h, z, 7, 28, 0.75, at, B.OAK_LOG, B.OAK_LEAVES, 6, 3) ?? trees(x, FLOOR + h, z, 11, 30, 0.6, at, B.BIRCH_LOG, B.BIRCH_LEAVES, 7, 2);
    },
  },
  ruins: {
    biome: 'desert',
    under: B.SANDSTONE,
    floor(x, z) {
      const d = dist(x, z);
      // Old paving showing through the sand.
      if ((Math.abs(x) <= 1 || Math.abs(z) <= 1 || Math.abs(d - 13) < 1) && n(x, 0, z, 30) < 0.72) return mix(x, 0, z, [B.SANDSTONE, B.SANDSTONE, B.TERRACOTTA_BLOCK, B.RED_SANDSTONE], 31);
      return B.SAND;
    },
    feature(x, h, z) {
      // Columns, some of them broken off.
      const cols = [[7, 14, 6], [-7, 14, 3], [14, 5, 2], [-14, 5, 6], [14, -6, 5], [-14, -6, 1], [7, -15, 2], [-7, -15, 6]] as const;
      for (const [px, pz, top] of cols) if (x >= px && x <= px + 1 && z >= pz && z <= pz + 1 && h < top) return mix(x, h, z, SANDS, 32);
      // A sunken corner of a house, and steps going nowhere.
      if (h < 2 && ((x === -10 && z >= 9 && z <= 12) || (z === 9 && x >= -10 && x <= -8)) && (h === 0 || (x + z) % 2 === 0)) return B.SANDSTONE;
      if (x >= 9 && x <= 11 && z <= -10 && z >= -12 && h < x - 8) return B.SANDSTONE;
      return null;
    },
    wall: (x, h, z) => {
      const a = Math.floor((Math.atan2(z, x) + Math.PI) * 24 / (Math.PI * 2)), high = 4 + Math.floor(n(a, 0, 0, 33) * 4);
      return h >= high ? null : h === 2 ? B.TERRACOTTA_BLOCK : h === high - 1 ? B.RED_SANDSTONE : mix(x, h, z, SANDS, 34);
    },
    beyond(x, h, z, d) {
      if (d < 30 && h < 3) return h < 2 || n(x, 0, z, 35) < 0.5 ? B.SAND : null;
      return null;
    },
    hill: (x, z, d) => Math.round(2 + ease(d, 28, 70) * (swell(x, z) * 1.5 + 5) + ease(d, 80, 130) * Math.max(0, Math.sin(x * 0.06) * Math.cos(z * 0.055)) * 22),
    ground(x, z, depth) {
      const y = this.hill(x, z, dist(x, z)) - depth;
      if (y > 14) return [B.TERRACOTTA_BLOCK, B.ORANGE_TERRACOTTA, B.TERRACOTTA_BLOCK, B.WHITE_TERRACOTTA, B.RED_TERRACOTTA, B.TERRACOTTA_BLOCK, B.YELLOW_TERRACOTTA][y % 7];
      return depth < 4 ? B.SAND : depth < 8 ? B.SANDSTONE : B.STONE;
    },
    tree(x, h, z, d) {
      if (d < 34) return null;
      const up = h - this.hill(x, z, d);
      return up >= 0 && up < 2 + Math.floor(n(x, 1, z, 36) * 2) && x % 2 === 0 && z % 2 === 0 && n(x, 0, z, 37) < 0.012 ? B.CACTUS : null;
    },
  },
};

export const arenaBiome = (id: ArenaId): number => BIOMES.find((b) => b.name === `blockbound:${THEMES[id].biome}`)?.id ?? 0;

/** The block of an arena at a place, as it is before anyone has fought there. */
export function arenaBlock(id: ArenaId, x: number, y: number, z: number): number {
  const t = THEMES[id];
  if (y <= 0) return y === 0 ? B.BEDROCK : B.AIR;
  const d = dist(x, z), h = y - FLOOR;
  if (d <= RADIUS + 1.5) {
    if (h < -1) return h < -6 ? B.STONE : t.under;
    if (h === -1) return d <= RADIUS ? t.floor(x, z) : t.under;
    if (y >= CEILING) return y === CEILING ? B.BARRIER : B.AIR;
    if (d <= RADIUS) return t.feature(x, h, z) ?? B.AIR;
    return t.wall(x, h, z, d) ?? B.BARRIER;
  }
  if (id === 'colosseum' && d < 40) {
    if (h < 0) return h < -6 ? B.STONE : B.STONE_BRICKS;
    return t.beyond(x, h, z, d) ?? B.AIR;
  }
  const top = t.hill(x, z, d);
  if (h < top) return t.ground(x, z, top - 1 - h);
  return t.tree(x, h, z, d) ?? t.beyond(x, h, z, d) ?? B.AIR;
}
/** How high there is anything of an arena in a column: only the ring about the fighting ground goes all the way up. */
export const topOf = (x: number, z: number): number => (dist(x, z) <= RADIUS + 1.5 ? CEILING + 1 : FLOOR + 52);
