import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { BIOMES, biomeById } from '../../src/world/biomes';
import { MAX_Y, MIN_Y, SEA_LEVEL, SECTION_ZERO } from '../../src/world/constants';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';
import { hashSections } from './helpers';

/**
 * Every biome of the land of generator version 6: where the world 2026 has it all round a chunk (tools/biomespots.tool.ts), and
 * what must stand, lie or grow in it there, from four blocks under the surface up.
 */
const PLACES: [name: string, cx: number, cz: number, want: string][] = [
  ['forest', 0, 0, 'oak_log birch_log ^grass_block$ leaf_litter'],
  ['plains', -3, -9, '^grass_block$ ^short_grass$'],
  ['old_growth_birch_forest', -3, 9, 'birch_log birch_leaves wildflowers'],
  ['cherry_grove', -12, -12, 'cherry_log cherry_leaves pink_petals'],
  ['birch_forest', -9, 15, 'birch_log wildflowers'],
  ['taiga', 15, -3, 'spruce_log ^fern$'],
  ['ocean', 6, -18, '^gravel$ seagrass ^water'],
  ['old_growth_spruce_taiga', 18, 15, 'spruce_log ^podzol$ ^mossy_cobblestone$'],
  ['meadow', -21, 12, '^short_grass$ (cornflower|oxeye|dandelion|poppy|azure|allium)'],
  ['flower_forest', -30, 9, '(tulip|cornflower|allium|oxeye|azure) (oak|birch)_log'],
  ['snowy_slopes', -33, -21, '^snow_block$ ^snow$'],
  ['old_growth_pine_taiga', 33, 12, 'spruce_log ^podzol$ ^mossy_cobblestone$'],
  ['sunflower_plains', -33, 27, '^sunflower'],
  ['snowy_plains', 39, -9, '^snow$'],
  ['snowy_taiga', 39, 3, '^snow$ spruce_log'],
  ['savanna', -42, 42, 'acacia_log ^tall_grass'],
  ['frozen_peaks', -39, -42, '^snow_block$ ^packed_ice$'],
  ['river', -33, 42, '^water ^sand$ seagrass'],
  ['cold_ocean', 42, 27, '^gravel$ kelp'],
  ['frozen_ocean', 45, -12, '^ice$ ^packed_ice$'],
  ['stony_shore', 24, 45, '^stone$'],
  ['snowy_beach', 48, -15, '^sand$ ^snow$'],
  ['lukewarm_ocean', -27, 57, '^sand$ kelp'],
  ['deep_ocean', 15, -60, '^gravel$ kelp'],
  ['deep_cold_ocean', 42, -60, '^gravel$ kelp'],
  ['sparse_jungle', -66, 66, 'jungle_log'],
  ['deep_lukewarm_ocean', -42, 69, '^sand$ kelp'],
  ['bamboo_jungle', -72, 81, '^bamboo ^podzol$ jungle_log'],
  ['deep_frozen_ocean', 81, -9, '^packed_ice$ ^water'],
  ['jungle', -81, -6, 'jungle_log ^vine'],
  ['dark_forest', 48, -87, 'dark_oak_log dark_oak_leaves (brown|red)_mushroom_block'],
  ['grove', 102, -63, 'spruce_log ^snow_block$ ^powder_snow$'],
  ['dappled_forest', 102, 78, 'poplar_log red_poplar_leaves orange_poplar_leaves yellow_poplar_leaves'],
  ['jagged_peaks', 105, -69, '^snow_block$ ^snow$'],
  ['savanna_plateau', -111, -102, 'acacia_log ^short_grass$'],
  ['beach', 21, -132, '^sand$'],
  ['windswept_hills', -132, 54, '^stone$ ^grass_block$'],
  ['windswept_forest', -141, 63, '(oak|spruce)_log ^stone$'],
  ['frozen_river', 144, 54, '^ice$'],
  ['mangrove_swamp', -12, -168, 'mangrove_log mangrove_roots ^mud$ mangrove_propagule'],
  ['swamp', 123, -174, '^vine blue_orchid ^lily_pad$ oak_log'],
  ['ice_spikes', 192, -84, '^packed_ice$ ^snow_block$'],
  ['windswept_savanna', -21, 195, '^coarse_dirt$ ^stone$'],
  ['warm_ocean', 21, -204, 'coral_block coral_fan sea_pickle ^sand$'],
  ['desert', -216, -213, '^sand$ ^sandstone$ ^cactus ^dead_bush$'],
  ['wooded_badlands', -243, -195, 'terracotta ^grass_block$ ^red_sand$ oak_log'],
  ['badlands', -249, -219, '^terracotta$ ^orange_terracotta$ ^red_sand$'],
  ['mushroom_fields', 84, 258, '^mycelium (red|brown)_mushroom$'],
  ['eroded_badlands', -261, -225, '^terracotta$ ^white_terracotta$ ^red_sand$'],
  ['stony_peaks', -147, -279, '^calcite$ ^stone$'],
  ['pale_garden', -72, 297, 'pale_oak_log ^pale_moss_block$ pale_hanging_moss'],
  ['windswept_gravelly_hills', -342, -90, '^gravel$'],
];
const SEA = /ocean|river/, NAMES = B.BLOCKS.map((b) => b.name.slice(11));
const gen = new OverworldGenerator(2026, 6);
const square = (g: OverworldGenerator, cx: number, cz: number, n = 9) => Array.from({ length: n }, (_, i) => g.generate(cx + i % 3 - 1, cz + Math.floor(i / 3) - 1));
const cell = (c: GeneratedChunk, x: number, y: number, z: number) => c.sections[(y >> 4) + SECTION_ZERO]?.[(y & 15) << 8 | z << 4 | x] ?? 0;
/** The highest block that is no air, water or plant. */
function ground(c: GeneratedChunk, x: number, z: number): number {
  for (let y = MAX_Y - 1; y >= MIN_Y; y--) { const id = cell(c, x, y, z); if (id && B.IS_OPAQUE[id] && !/ice$|leaves|log|mushroom_block|coral/.test(NAMES[id])) return y; }
  return MIN_Y;
}

describe('every biome of the land', () => {
  it('is on the list', () => {
    const own = BIOMES.map((b) => b.name.slice(11)).filter((n) => !/nether|soul|crimson|warped|basalt|^the_|^end_|end_islands|caves|deep_dark/.test(n));
    expect(PLACES.map((p) => p[0]).sort()).toEqual(own.sort());
  });
  for (const [name, cx, cz, want] of PLACES) it(`${name}: is where it should be, with all that belongs in it`, () => {
    const cs = square(gen, cx, cz), mid = cs[4], seen = new Set<string>();
    let own = 0;
    for (const b of mid.biomes) if (biomeById(b).name === `blockbound:${name}`) own++;
    expect(own).toBeGreaterThan(200);
    const look = (c: GeneratedChunk) => {
      let last = SECTION_ZERO;
      c.sections.forEach((s, i) => { if (s) last = i; });
      for (let i = 0; i < 256; i++) if (biomeById(c.biomes[i]).name === `blockbound:${name}`) for (let y = ground(c, i & 15, i >> 4) - 4; y < (last - SECTION_ZERO + 1) * 16; y++) { const id = cell(c, i & 15, y, i >> 4); if (id) seen.add(NAMES[id]); }
    };
    const missing = () => want.split(' ').filter((w) => ![...seen].some((k) => new RegExp(w).test(k)));
    for (const c of cs) look(c);
    // What is rarer (a cactus stands in every sixth chunk, Java says) is there within five chunks.
    for (let r = 2; r <= 5; r++) for (let i = -r; i < r && missing().length; i++) for (const [a, b] of [[i, -r], [r, i], [-i, r], [-r, -i]]) look(gen.generate(cx + a, cz + b));
    expect(missing()).toEqual([]);
    // The sea is over its floor, and the land out of the water.
    let wet = 0;
    for (let i = 0; i < 256; i++) if (ground(mid, i & 15, i >> 4) < SEA_LEVEL) wet++;
    if (SEA.test(name)) expect(wet).toBeGreaterThan(name.includes('river') ? 60 : 200);
    else if (!/swamp|beach|shore/.test(name)) expect(wet).toBeLessThan(128);
  }, 20_000);
});

describe('the new land everywhere', () => {
  it('is the same on whichever machine and in whichever order it is made', () => {
    for (const [cx, cz] of [[0, 0], [-187, 91], [1250, -640], [-125_000, 80_000]]) {
      const once = square(new OverworldGenerator(99, 6), cx, cz)[4], other = new OverworldGenerator(99, 6);
      expect(hashSections(other.generate(cx, cz).sections)).toBe(hashSections(once.sections));
    }
  }, 30_000);
  it('has peaks above y 180 and seas below y 35, and never reaches its roof', () => {
    let top = -99, low = 999;
    for (const n of ['jagged_peaks', 'frozen_peaks', 'stony_peaks', 'deep_ocean', 'deep_cold_ocean', 'deep_frozen_ocean', 'deep_lukewarm_ocean']) {
      const p = PLACES.find((q) => q[0] === n)!;
      for (let i = -6; i <= 6; i++) for (let k = -6; k <= 6; k++) { const y = gen.land!.top(p[1] * 16 + i * 24, p[2] * 16 + k * 24); top = Math.max(top, y); low = Math.min(low, y); }
    }
    expect(top).toBeGreaterThan(180); expect(top).toBeLessThan(300); expect(low).toBeLessThan(35);
  });
});
