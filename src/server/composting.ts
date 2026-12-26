import type { World } from '../world/World';
import { COMPOSTERS, COMPOST_LEVEL } from '../world/blocks';

/** How often each thing raises the compost by a layer (vanilla ComposterBlock.bootStrap), by item name. */
const CHANCE = new Map<string, number>();
const add = (chance: number, names: string) => { for (const n of names.split(' ')) CHANCE.set(`blockbound:${n}`, chance); };
const WOODS = ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak', 'cherry', 'pale_oak'];
add(0.3, 'short_grass seagrass sweet_berries wheat_seeds');
for (const w of WOODS) add(0.3, `${w}_leaves ${w}_sapling`);
add(0.5, 'melon_slice tall_grass cactus sugar_cane vine');
add(0.65, 'melon nether_wart apple carrot potato wheat fern large_fern lily_pad brown_mushroom red_mushroom mushroom_stem dandelion poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip pink_tulip oxeye_daisy cornflower lily_of_the_valley lilac rose_bush peony');
add(0.85, 'baked_potato bread cookie hay_block red_mushroom_block brown_mushroom_block');
add(1, 'pumpkin_pie');
add(0.3, 'moss_carpet small_dripleaf glow_berries hanging_roots azalea_leaves');
add(0.5, 'glow_lichen flowering_azalea_leaves');
add(0.65, 'moss_block azalea big_dripleaf spore_blossom');
add(0.85, 'flowering_azalea');
// Stage 12.
add(0.3, 'mangrove_leaves orange_poplar_leaves red_poplar_leaves yellow_poplar_leaves poplar_sapling mangrove_propagule kelp dried_kelp pink_petals wildflowers leaf_litter pale_moss_carpet pale_hanging_moss bush firefly_bush short_dry_grass tall_dry_grass cactus_flower red_shrub mangrove_roots');
add(0.5, 'dried_kelp_block');
add(0.65, 'sea_pickle shelf_mushroom pale_moss_block closed_eyeblossom open_eyeblossom golden_dandelion wither_rose sunflower');
add(0.85, 'torchflower pitcher_plant');
add(0.3, 'beetroot_seeds torchflower_seeds pitcher_pod');
add(0.65, 'beetroot');

export const compostChance = (item: string): number => CHANCE.get(item) ?? 0;

/**
 * Put one of an item in the composter at (x, y, z) (vanilla
 * ComposterBlock.addItem): an empty one always takes its first layer.
 * Returns whether the item was used up, and whether a layer was added.
 */
export function compost(world: World, x: number, y: number, z: number, item: string, rand: () => number): { used: boolean; grew: boolean } {
  const level = COMPOST_LEVEL[world.getBlockOr(x, y, z, 0)], chance = compostChance(item);
  if (level < 0 || level >= 7 || chance <= 0) return { used: false, grew: false };
  const grew = level === 0 || rand() < chance;
  if (grew) world.setBlock(x, y, z, COMPOSTERS[level + 1]);
  return { used: true, grew };
}

/** Take the bone meal out of a composter that is ready; false when it is not. */
export function emptyComposter(world: World, x: number, y: number, z: number): boolean {
  if (COMPOST_LEVEL[world.getBlockOr(x, y, z, 0)] !== 8) return false;
  world.setBlock(x, y, z, COMPOSTERS[0]);
  return true;
}
