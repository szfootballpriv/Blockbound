import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { WorldSim } from '../../src/server/WorldSim';
import { PAD_AREA, PAD_VOLUME, meshSection, padIndex } from '../../src/engine/mesher';
import { craftingResult } from '../../src/inventory/recipes';
import { creativeItems, getItem } from '../../src/inventory/items';
import { creativeTabs } from '../../src/inventory/creativeTabs';
import { lootFor } from '../../src/interaction/breaking';
import { FACE_UP } from '../../src/engine/tiles';
import { blockSounds } from '../../src/audio/blocks';
import { BIOMES, DESERT, PLAINS, SAVANNA, biomeById } from '../../src/world/biomes';
import { canSurvive } from '../../src/world/rules';
import { flattens } from '../../src/world/uses';
import * as B from '../../src/world/blocks';
import { flatWorld } from './helpers';

const id = (n: string) => B.blockIdByName(`blockbound:${n}`), YELLOW = id('savanna_grass_block'), ORANGE = id('dappled_forest_grass_block');

describe('the grass of each landscape as a block', () => {
  it('there is one for every colour of grass there is, but for near twins', () => {
    expect(B.GRASSES).toHaveLength(19);
    expect(getItem('blockbound:savanna_grass_block')!.displayName).toBe('Savanna Grass Block');
    const far = (a: number, b: number) => Math.hypot((a >> 16) - (b >> 16), (a >> 8 & 255) - (b >> 8 & 255), (a & 255) - (b & 255));
    for (const b of BIOMES) expect(Math.min(...B.GRASS_KINDS.map(([, , c]) => far(c, b.grassColor))), b.name).toBeLessThan(14);
    expect(biomeById(SAVANNA).grassColor).toBe(B.getBlock(YELLOW).dye);
    // They stand together in the creative inventory, beside the plain one.
    const all = creativeItems().map((i) => i.id), at = all.indexOf('blockbound:grass_block');
    expect(all.slice(at + 1, at + 19).every((n) => n.endsWith('_grass_block'))).toBe(true);
    expect(new Set(all).size).toBe(all.length);
    for (const g of B.GRASSES) expect(creativeTabs(B.getBlock(g).name)).toContain('natural');
  });

  it('keeps its colour in any biome, and what grows on it has it too', () => {
    const mesh = (cells: [number, number, number, number][], biome: number) => {
      const blocks = new Uint16Array(PAD_VOLUME), light = new Uint8Array(PAD_VOLUME).fill(0xf0);
      for (const [x, y, z, b] of cells) blocks[padIndex(x, y, z)] = b;
      return meshSection({ blocks, light, biomes: new Uint8Array(PAD_AREA).fill(biome), sectionY: 0, fancyLeaves: true, smoothLighting: true }).opaque!;
    };
    const colours = (m: ReturnType<typeof mesh>) => new Set(Array.from({ length: m.tint.length / 4 }, (_, i) => m.tint[i * 4] << 16 | m.tint[i * 4 + 1] << 8 | m.tint[i * 4 + 2]));
    const plains = biomeById(PLAINS).grassColor, yellow = 0xbfb755;
    for (const [block, biome, want] of [[B.GRASS_BLOCK, PLAINS, plains], [B.GRASS_BLOCK, DESERT, biomeById(DESERT).grassColor], [YELLOW, PLAINS, yellow], [ORANGE, PLAINS, 0xdf6827]] as const) expect([...colours(mesh([[5, 5, 5, block]], biome))]).toEqual([want]);
    expect([...colours(mesh([[5, 5, 5, YELLOW], [5, 6, 5, B.SHORT_GRASS], [8, 5, 5, YELLOW], [8, 6, 5, B.TALL_GRASS], [8, 7, 5, B.TALL_GRASS_UPPER]], PLAINS))]).toEqual([yellow]);
    // On plain grass, and a flower on a yellow one: as ever.
    expect([...colours(mesh([[5, 5, 5, B.GRASS_BLOCK], [5, 6, 5, B.TALL_GRASS], [5, 7, 5, B.TALL_GRASS_UPPER]], PLAINS))]).toEqual([plains]);
    expect([...colours(mesh([[5, 5, 5, YELLOW], [5, 6, 5, B.POPPY]], PLAINS))].sort()).toEqual([yellow, 0xffffff].sort());
  });

  it('is grass in every other way', () => {
    const w = flatWorld(1, 64);
    w.setBlock(4, 63, 4, YELLOW);
    for (const p of [B.SHORT_GRASS, B.POPPY, B.SAPLINGS.oak[0], B.SUGAR_CANE]) { if (p === B.SUGAR_CANE) w.setBlock(5, 63, 4, B.WATER); expect(canSurvive(w, 4, 64, 4, p), B.getBlock(p).name).toBe(true); }
    expect(flattens(YELLOW)).toBe(true);
    expect(blockSounds(YELLOW)).toEqual(blockSounds(B.GRASS_BLOCK));
    expect(lootFor(YELLOW, null, () => 0.5).map((s) => s.item)).toEqual(['blockbound:dirt']);
    expect(lootFor(YELLOW, { item: 'blockbound:diamond_shovel', ench: { silk_touch: 1 } }, () => 0.5).map((s) => s.item)).toEqual(['blockbound:savanna_grass_block']);
  });

  it('spreads its own colour over dirt, and dies under a stone', () => {
    const w = flatWorld(1, 64), sim = new WorldSim(w, () => [{ x: 5, y: 64, z: 5 }]);
    for (let x = 2; x < 9; x++) for (let z = 2; z < 9; z++) w.setBlock(x, 63, z, B.DIRT);
    w.setBlock(5, 63, 5, YELLOW);
    const tick = (sim as unknown as { randomTick(x: number, y: number, z: number, id: number): void }).randomTick.bind(sim);
    for (let i = 0; i < 400; i++) for (let x = 2; x < 9; x++) for (let z = 2; z < 9; z++) { const at = w.getBlock(x, 63, z); if (B.IS_GRASS[at]) tick(x, 63, z, at); }
    let yellow = 0;
    for (let x = 2; x < 9; x++) for (let z = 2; z < 9; z++) { const at = w.getBlock(x, 63, z); expect([YELLOW, B.DIRT]).toContain(at); if (at === YELLOW) yellow++; }
    expect(yellow).toBeGreaterThan(20);
    w.setBlock(5, 63, 5, YELLOW); w.setBlock(5, 64, 5, B.STONE);
    tick(5, 63, 5, YELLOW);
    expect(w.getBlock(5, 63, 5)).toBe(B.DIRT);
  });

  it('is made from any grass and something of its landscape, and back', () => {
    const about = (grass: string, middle: string) => craftingResult(Array.from({ length: 9 }, (_, i) => ({ item: `blockbound:${i === 4 ? middle : grass}`, count: 1 })), 3);
    expect(about('grass_block', 'acacia_sapling')).toMatchObject({ item: 'blockbound:savanna_grass_block', count: 8 });
    expect(about('savanna_grass_block', 'bone_meal')).toMatchObject({ item: 'blockbound:grass_block', count: 8 });
    expect(about('dirt', 'acacia_sapling')).toBeNull();
    const made = new Set(['acacia_sapling', 'red_sand', 'dandelion', 'oak_sapling', 'birch_sapling', 'dark_oak_sapling', 'poplar_sapling', 'pale_oak_sapling', 'jungle_sapling', 'lily_pad', 'spruce_sapling', 'snowball', 'gravel', 'cornflower', 'calcite', 'cherry_sapling', 'clay_ball', 'sulfur', 'bone_meal'].map((m) => about('grass_block', m)?.item));
    expect(made).toEqual(new Set(B.GRASSES.map((g) => B.getBlock(g).name)));
  });

  it('can be tilled, and grows grass with bone meal', () => {
    const world = flatWorld(2, 64), server = new GameServer(world, { seed: 5, spawn: { x: 10.5, y: 64, z: 10.5 } }), p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: () => {} });
    server.addPlayer(p);
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) world.setBlock(x, 63, z, YELLOW);
    const use = (item: string, x: number, z: number) => { p.inventory.setSlot(0, { item: `blockbound:${item}`, count: 8 }); p.inventory.select(0); server.handle('p', { t: 'placeBlock', x, y: 63, z, face: FACE_UP }); };
    use('wooden_hoe', 2, 0);
    expect(world.getBlock(2, 63, 0)).toBe(B.FARMLAND[0]);
    use('bone_meal', -2, 0);
    let grass = 0;
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) if (world.getBlock(x, 64, z) === B.SHORT_GRASS) grass++;
    expect(grass).toBeGreaterThan(8);
  });
});
