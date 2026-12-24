import type { BlockInit } from './blocks';
import { registerShapes, type Family, type Registrar } from './netherBlocks';

/**
 * The blocks of Stage 8.6: what lies under y 8. Deepslate and what is made of
 * it, tuff and its kin, calcite, the ores in deepslate, and raw ore in blocks
 * for the great veins. Called once by blocks.ts after everything older, so
 * that the ids of older blocks stay as they were.
 */

const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

const FAMILIES: Family[] = [
  { base: 'cobbled_deepslate', display: 'Cobbled Deepslate', hardness: 3.5, tool: 'pickaxe', side: 'cobbled_deepslate', wall: true },
  { base: 'polished_deepslate', display: 'Polished Deepslate', hardness: 3.5, tool: 'pickaxe', side: 'polished_deepslate', wall: true },
  { base: 'deepslate_brick', display: 'Deepslate Brick', hardness: 3.5, tool: 'pickaxe', side: 'deepslate_bricks', wall: true },
  { base: 'deepslate_tile', display: 'Deepslate Tile', hardness: 3.5, tool: 'pickaxe', side: 'deepslate_tiles', wall: true },
  { base: 'tuff', display: 'Tuff', hardness: 1.5, tool: 'pickaxe', side: 'tuff', wall: true },
  { base: 'polished_tuff', display: 'Polished Tuff', hardness: 1.5, tool: 'pickaxe', side: 'polished_tuff', wall: true },
  { base: 'tuff_brick', display: 'Tuff Brick', hardness: 1.5, tool: 'pickaxe', side: 'tuff_bricks', wall: true },
];

export const DEEP_ORES = ['coal', 'iron', 'copper', 'gold', 'redstone', 'lapis', 'diamond', 'emerald'] as const;
export type DeepOre = (typeof DEEP_ORES)[number];

export function registerDeep(reg: Registrar) {
  const { register, logAxes, idOf } = reg;
  const B = (n: string) => `blockbound:${n}`;
  const id = (init: BlockInit) => register(init).id;
  const pick = { tool: 'pickaxe' as const, requiresTool: true, resistance: 6 };
  const cube = (name: string, hardness: number, more: Partial<BlockInit> = {}) => id({ ...pick, name: B(name), displayName: title(name), hardness, ...more });

  // Deepslate has a grain, as logs have.
  const pillar = (name: string, common: Partial<BlockInit>, side: string, end: string): number => {
    const base = { displayName: title(name), item: B(name), ...common };
    const y = id({ ...base, name: B(name), textures: { side, top: end, bottom: end } });
    const x = id({ ...base, name: B(`${name}_x`), creative: false, textures: { east: end, west: end, top: side, bottom: side, north: side, south: side }, rotatedFaces: 4 | 8 | 16 | 32 });
    const z = id({ ...base, name: B(`${name}_z`), creative: false, textures: { north: end, south: end, top: side, bottom: side, east: side, west: side }, rotatedFaces: 1 | 2 });
    const all: [number, number, number] = [y, x, z];
    for (const i of all) logAxes.set(i, all);
    return y;
  };
  const DEEPSLATE = pillar('deepslate', { ...pick, hardness: 3, drops: B('cobbled_deepslate') }, 'deepslate', 'deepslate_top');
  const INFESTED_DEEPSLATE = pillar('infested_deepslate', { hardness: 1.5, resistance: 0.75, tool: 'pickaxe', drops: null }, 'deepslate', 'deepslate_top');
  const COBBLED_DEEPSLATE = cube('cobbled_deepslate', 3.5);
  const POLISHED_DEEPSLATE = cube('polished_deepslate', 3.5);
  const DEEPSLATE_BRICKS = cube('deepslate_bricks', 3.5);
  const CRACKED_DEEPSLATE_BRICKS = cube('cracked_deepslate_bricks', 3.5);
  const DEEPSLATE_TILES = cube('deepslate_tiles', 3.5);
  const CRACKED_DEEPSLATE_TILES = cube('cracked_deepslate_tiles', 3.5);
  const CHISELED_DEEPSLATE = cube('chiseled_deepslate', 3.5);
  const TUFF = cube('tuff', 1.5);
  const POLISHED_TUFF = cube('polished_tuff', 1.5);
  const TUFF_BRICKS = cube('tuff_bricks', 1.5);
  const CHISELED_TUFF = cube('chiseled_tuff', 1.5, { textures: { all: 'chiseled_tuff', top: 'polished_tuff' } });
  const CHISELED_TUFF_BRICKS = cube('chiseled_tuff_bricks', 1.5, { textures: { all: 'chiseled_tuff_bricks', top: 'tuff_bricks' } });
  const CALCITE = cube('calcite', 0.75, { resistance: 0.75 });
  const RAW_IRON_BLOCK = cube('raw_iron_block', 5, { displayName: 'Block of Raw Iron', harvestLevel: 1 });
  const RAW_COPPER_BLOCK = cube('raw_copper_block', 5, { displayName: 'Block of Raw Copper', harvestLevel: 1 });

  /** By the ore in stone: the same one in deepslate (vanilla: half as hard again to dig, and gives the same). */
  const DEEP_ORE = {} as Record<DeepOre, number>;
  const IN_DEEPSLATE: Record<number, number> = {};
  for (const ore of DEEP_ORES) {
    const host = reg.defOf(idOf(B(`${ore}_ore`)));
    DEEP_ORE[ore] = cube(`deepslate_${ore}_ore`, 4.5, { displayName: `Deepslate ${host.displayName}`, resistance: 3, harvestLevel: host.harvestLevel, drops: host.drops });
    IN_DEEPSLATE[host.id] = DEEP_ORE[ore];
  }
  registerShapes(reg, FAMILIES, [], []);
  return {
    DEEPSLATE, INFESTED_DEEPSLATE, COBBLED_DEEPSLATE, POLISHED_DEEPSLATE, DEEPSLATE_BRICKS, CRACKED_DEEPSLATE_BRICKS, DEEPSLATE_TILES, CRACKED_DEEPSLATE_TILES, CHISELED_DEEPSLATE,
    TUFF, POLISHED_TUFF, TUFF_BRICKS, CHISELED_TUFF, CHISELED_TUFF_BRICKS, CALCITE, RAW_IRON_BLOCK, RAW_COPPER_BLOCK, DEEP_ORE, IN_DEEPSLATE,
  };
}
