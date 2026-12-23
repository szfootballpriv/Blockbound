import { BLOCKS, getBlock } from '../world/blocks';
import type { Material } from './synth';

/**
 * Which material a block sounds like (vanilla SoundType): dirt and farmland
 * crunch like gravel, plants and leaves rustle like grass, ice and glass
 * clink, cactus and wool thud softly, torches and beds sound like wood.
 */
function classify(id: number): Material {
  const b = getBlock(id);
  const n = b.name.replace('blockbound:', '');
  if (/^(sand|red_sand|soul_sand)$/.test(n)) return 'sand';
  if (/snow/.test(n)) return 'snow';
  if (/glass|^ice$|^frosted_ice/.test(n)) return 'glass';
  if (/wool|carpet|cactus/.test(n)) return 'wool';
  if (/(^|_)(log|planks|wood|stem(_[xz])?|hyphae(_[xz])?)$|crafting_table|torch|bed_|mushroom_(stem|block)|_mushroom_block/.test(n)) return 'wood';
  if (/^(dirt|coarse_dirt|podzol|gravel|clay|farmland.*)$/.test(n)) return 'gravel';
  if (/^hay_block/.test(n)) return 'grass';
  if (n === 'grass_block' || n === 'mycelium') return 'grass';
  if (b.renderType === 'cross' || b.renderType === 'crop' || b.renderType === 'vine' || b.renderType === 'flat' || b.renderType === 'seagrass' || /leaves/.test(n)) return 'grass';
  if (/^(bookshelf|melon)$/.test(n)) return 'wood';
  if (b.tool === 'shovel') return 'gravel';
  if (b.tool === 'axe') return 'wood';
  return 'stone';
}

const TABLE: Material[] = [];
for (const b of BLOCKS) TABLE[b.id] = classify(b.id);

export function soundTypeOf(id: number): Material {
  return TABLE[id] ?? 'stone';
}

