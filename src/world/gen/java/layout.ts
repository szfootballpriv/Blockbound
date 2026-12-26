import * as B from '../../biomes';

/**
 * Which biome lies where: Java Edition's OverworldBiomeBuilder. Its table
 * covers all climates with boxes, so the box a climate falls in can be found
 * straight away instead of measured against each of them.
 */
export interface Climate { t: number; h: number; c: number; e: number; w: number }

const step = (v: number, at: readonly number[]): number => { let i = 0; while (i < at.length && v >= at[i]) i++; return i; };
const T = [-0.45, -0.15, 0.2, 0.55], H = [-0.35, -0.1, 0.1, 0.3], E = [-0.78, -0.375, -0.2225, 0.05, 0.45, 0.55];
const W = [-0.93333334, -0.7666667, -0.56666666, -0.4, -0.26666668, -0.05, 0.05, 0.26666668, 0.4, 0.56666666, 0.7666667, 0.93333334];
type Slice = 'mid' | 'high' | 'peak' | 'low' | 'valley';
const SLICES: Slice[] = ['mid', 'high', 'peak', 'high', 'mid', 'low', 'valley', 'low', 'mid', 'high', 'peak', 'high', 'mid'];
/** Inland: how far from the coast. */
const COAST = 0, NEAR = 1, MID = 2, FAR = 3;

const OCEANS = [[B.DEEP_FROZEN_OCEAN, B.DEEP_COLD_OCEAN, B.DEEP_OCEAN, B.DEEP_LUKEWARM_OCEAN, B.WARM_OCEAN], [B.FROZEN_OCEAN, B.COLD_OCEAN, B.OCEAN, B.LUKEWARM_OCEAN, B.WARM_OCEAN]];
const MIDDLE = [
  [B.SNOWY_PLAINS, B.SNOWY_PLAINS, B.SNOWY_PLAINS, B.SNOWY_TAIGA, B.TAIGA],
  // (The dry corner of the cool climates is the dappled forest's since 26.3.)
  [B.DAPPLED_FOREST, B.PLAINS, B.FOREST, B.TAIGA, B.OLD_GROWTH_SPRUCE_TAIGA],
  [B.FLOWER_FOREST, B.PLAINS, B.FOREST, B.BIRCH_FOREST, B.DARK_FOREST],
  [B.SAVANNA, B.SAVANNA, B.FOREST, B.JUNGLE, B.JUNGLE],
  [B.DESERT, B.DESERT, B.DESERT, B.DESERT, B.DESERT],
];
const MIDDLE_ODD: (number | null)[][] = [
  [B.ICE_SPIKES, null, B.SNOWY_TAIGA, null, null],
  [null, null, null, null, B.OLD_GROWTH_PINE_TAIGA],
  [B.SUNFLOWER_PLAINS, null, null, B.OLD_GROWTH_BIRCH_FOREST, null],
  [null, null, B.PLAINS, B.SPARSE_JUNGLE, B.BAMBOO_JUNGLE],
  [null, null, null, null, null],
];
const PLATEAU = [
  [B.SNOWY_PLAINS, B.SNOWY_PLAINS, B.SNOWY_PLAINS, B.SNOWY_TAIGA, B.SNOWY_TAIGA],
  [B.MEADOW, B.MEADOW, B.FOREST, B.TAIGA, B.OLD_GROWTH_SPRUCE_TAIGA],
  [B.MEADOW, B.MEADOW, B.MEADOW, B.MEADOW, B.DARK_FOREST],
  [B.SAVANNA_PLATEAU, B.SAVANNA_PLATEAU, B.FOREST, B.FOREST, B.JUNGLE],
  [B.BADLANDS, B.BADLANDS, B.BADLANDS, B.WOODED_BADLANDS, B.WOODED_BADLANDS],
];
const PLATEAU_ODD: (number | null)[][] = [
  [B.ICE_SPIKES, null, null, null, null],
  [B.CHERRY_GROVE, null, B.MEADOW, B.MEADOW, B.OLD_GROWTH_PINE_TAIGA],
  [B.CHERRY_GROVE, B.CHERRY_GROVE, B.FOREST, B.BIRCH_FOREST, B.PALE_GARDEN],
  [null, null, null, null, null],
  [B.ERODED_BADLANDS, B.ERODED_BADLANDS, null, null, null],
];
const SHATTERED: (number | null)[][] = [
  [B.WINDSWEPT_GRAVELLY_HILLS, B.WINDSWEPT_GRAVELLY_HILLS, B.WINDSWEPT_HILLS, B.WINDSWEPT_FOREST, B.WINDSWEPT_FOREST],
  [B.WINDSWEPT_GRAVELLY_HILLS, B.WINDSWEPT_GRAVELLY_HILLS, B.WINDSWEPT_HILLS, B.WINDSWEPT_FOREST, B.WINDSWEPT_FOREST],
  [B.WINDSWEPT_HILLS, B.WINDSWEPT_HILLS, B.WINDSWEPT_HILLS, B.WINDSWEPT_FOREST, B.WINDSWEPT_FOREST],
  [null, null, null, null, null], [null, null, null, null, null],
];

/** The biome at the top of the land. */
export function biomeOnTop(p: Climate): number {
  const t = step(p.t, T), c = p.c;
  if (c < -1.05) return B.MUSHROOM_FIELDS;
  if (c < -0.19) return OCEANS[c < -0.455 ? 0 : 1][t];
  const h = step(p.h, H), e = step(p.e, E), w = step(p.w, W), odd = p.w >= -0.05 /* (all of a valley counts as the odd side) */, slice = SLICES[w], inland = c < -0.11 ? COAST : c < 0.03 ? NEAR : c < 0.3 ? MID : FAR;
  const middle = (odd ? MIDDLE_ODD[t][h] : null) ?? MIDDLE[t][h];
  const badlands = () => (h < 2 ? (odd ? B.ERODED_BADLANDS : B.BADLANDS) : h < 3 ? B.BADLANDS : B.WOODED_BADLANDS);
  const warm = () => (t === 4 ? badlands() : middle);
  const plateau = () => (odd ? PLATEAU_ODD[t][h] : null) ?? PLATEAU[t][h];
  const slope = () => (t >= 3 ? plateau() : h <= 1 ? B.SNOWY_SLOPES : B.GROVE);
  const either = () => (t === 0 ? slope() : warm());
  const peak = () => (t <= 2 ? (odd ? B.FROZEN_PEAKS : B.JAGGED_PEAKS) : t === 3 ? B.STONY_PEAKS : badlands());
  const beach = () => (t === 0 ? B.SNOWY_BEACH : t === 4 ? B.DESERT : B.BEACH);
  const windy = (other: number) => (t > 1 && h < 4 && odd ? B.WINDSWEPT_SAVANNA : other);
  const shattered = () => SHATTERED[t][h] ?? middle;
  const swamp = () => (t === 0 ? null : t < 3 ? B.SWAMP : B.MANGROVE_SWAMP);
  if (slice === 'valley') {
    const river = t === 0 ? B.FROZEN_RIVER : B.RIVER;
    if (inland === COAST) return river;
    if (e === 6) return swamp() ?? river;
    return e < 2 && inland >= MID ? warm() : river;
  }
  if (slice === 'low') {
    if (inland === COAST) return e < 3 ? B.STONY_SHORE : e === 5 ? windy(odd ? middle : beach()) : beach();
    if (e === 6) return swamp() ?? middle;
    if (e < 2) return inland === NEAR ? warm() : either();
    if (e < 4) return inland === NEAR ? middle : warm();
    return e === 5 && inland === NEAR ? windy(middle) : middle;
  }
  if (slice === 'mid') {
    if (inland === COAST) return e < 3 ? B.STONY_SHORE : e === 3 ? middle : e === 5 ? windy(odd ? middle : beach()) : odd ? middle : beach();
    if (e === 6) return swamp() ?? middle;
    if (e === 0) return slope();
    if (e === 1) return inland === FAR ? (t === 0 ? slope() : plateau()) : either();
    if (e === 2) return inland === NEAR ? middle : inland === MID ? warm() : plateau();
    if (e === 3) return inland === NEAR ? middle : warm();
    return e === 4 ? middle : inland === NEAR ? windy(middle) : shattered();
  }
  if (e === 4 || e === 6) return middle;
  if (e === 5) return inland <= NEAR ? windy(slice === 'peak' ? shattered() : middle) : shattered();
  if (e >= 2) return inland <= NEAR ? middle : inland === MID && e === 3 ? warm() : plateau();
  if (slice === 'peak') return e === 0 || inland >= MID ? peak() : either();
  if (inland === COAST) return middle;
  return e === 0 ? (inland === NEAR ? slope() : peak()) : inland === NEAR ? either() : slope();
}

/** How far a value is from a stretch, squared. */
const off = (v: number, lo: number, hi: number): number => { const d = v < lo ? lo - v : v > hi ? v - hi : 0; return d * d; };

/**
 * The biome at a depth (Java's: 0 at the top of the land, 1 a good way down;
 * a step of 128 blocks). Caves have theirs where the climate is nearer to
 * them than the depth is to the land above.
 */
export function biomeBelow(p: Climate, depth: number, top: number): number {
  if (depth <= 0.02) return top;
  let best = Math.min(off(depth, 0, 0), off(depth, 1, 1)), biome = top;
  const cave = off(depth, 0.2, 0.9);
  const nearer = (d: number, b: number) => { if (d < best) { best = d; biome = b; } };
  nearer(cave + off(p.c, 0.8, 1), B.DRIPSTONE_CAVES);
  nearer(cave + off(p.h, 0.7, 1), B.LUSH_CAVES);
  nearer(off(depth, 1.1, 1.1) + off(p.e, -1, -0.375), B.DEEP_DARK);
  nearer(cave + off(p.w, -1.1, -0.85) + off(p.c, -0.19, 0.55) + off(p.e, 0.45, 1), B.SULFUR_CAVES);
  nearer(cave + off(p.t, -1, -0.8) + off(p.c, -1.05, -0.19) + off(p.h, -1, 0.7) + off(p.w, 0.5, 1.1), B.ICE_CAVES);
  return biome;
}
