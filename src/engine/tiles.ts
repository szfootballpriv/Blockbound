import { BOAT_TYPES } from '../mobs/crafts';
import { CAVE_TILES } from '../world/caveBlocks';
import { COPPER_TILES } from '../world/copperBlocks';
import { ANCIENT_TILES } from '../world/ancientPlants';
import { HEAD_TILES } from '../world/headBlocks';
import { CREATURE_TILES } from './creatureTileNames';
import { GROVE_TILES } from '../world/groveBlocks';
import { COLOUR_TILES } from '../world/colourBlocks';
import { REST_TILES } from '../world/restBlocks';
import { PROP_TILES } from './propTileNames';
import { BLOCKS, BLOCK_COUNT, DYE_COLOURS, WOOD_KINDS } from '../world/blocks';
import { NETHER_WOODS } from '../world/netherBlocks';
import { DEEP_ORES } from '../world/deepBlocks';
import { STRUCTURE_TILES } from '../world/structureBlocks';
import { END_TILES } from '../world/endBlocks';
import { END_ITEM_TILES } from '../inventory/endItems';
import { STRUCTURE_ITEM_TILES } from '../inventory/structureItems';
import { HAND_TILES } from '../inventory/handItems';
import { ALL_WOODS } from '../world/buildingBlocks';
import { POTION_LOOKS } from '../inventory/potions';
import { MEAT_ANIMALS } from '../inventory/wildMeat';
import { EGG_TYPES, HORSE_ARMOR_MATERIALS } from '../mobs/defs';
const NAUTILUS_ARMOR_TILES = ['copper_nautilus_armor', 'iron_nautilus_armor', 'golden_nautilus_armor', 'diamond_nautilus_armor', 'netherite_nautilus_armor'] as const;

/**
 * Texture tile registry. Tiles are layers in a WebGL2 texture array, so each
 * face references a layer index. This module is pure data and is shared with
 * the meshing worker.
 */
export const TILE_SIZE = 16;

export const TILE_NAMES = [
  'stone', 'dirt', 'grass_top', 'grass_side', 'cobblestone', 'bedrock', 'sand', 'gravel', 'water',
  'oak_log', 'oak_log_top', 'oak_leaves', 'oak_planks',
  'birch_log', 'birch_log_top', 'birch_planks',
  'spruce_log', 'spruce_log_top', 'spruce_leaves', 'spruce_planks',
  'short_grass', 'fern', 'dandelion', 'poppy', 'dead_bush',
  'sandstone', 'sandstone_top', 'sandstone_bottom', 'snow', 'clay', 'glass',
  'bricks', 'stone_bricks', 'mossy_cobblestone', 'white_wool',
  // Stage 2
  'jungle_log', 'jungle_log_top', 'jungle_leaves', 'jungle_planks',
  'acacia_log', 'acacia_log_top', 'acacia_leaves', 'acacia_planks',
  'dark_oak_log', 'dark_oak_log_top', 'dark_oak_leaves', 'dark_oak_planks',
  'red_sand', 'red_sandstone', 'red_sandstone_top', 'red_sandstone_bottom',
  'terracotta', 'white_terracotta', 'orange_terracotta', 'yellow_terracotta', 'light_gray_terracotta',
  'brown_terracotta', 'red_terracotta', 'coarse_dirt', 'podzol_top', 'podzol_side',
  'granite', 'diorite', 'andesite', 'obsidian', 'ice',
  'coal_ore', 'iron_ore', 'copper_ore', 'gold_ore', 'redstone_ore', 'lapis_ore', 'diamond_ore', 'emerald_ore',
  'tall_grass_bottom', 'tall_grass_top', 'large_fern_bottom', 'large_fern_top',
  'lilac_bottom', 'lilac_top', 'rose_bush_bottom', 'rose_bush_top', 'peony_bottom', 'peony_top',
  'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip',
  'oxeye_daisy', 'cornflower', 'lily_of_the_valley', 'brown_mushroom', 'red_mushroom', 'sugar_cane',
  'cactus_side', 'cactus_top', 'cactus_bottom', 'lily_pad', 'vine',
  'mushroom_stem', 'mushroom_block_inside', 'red_mushroom_block', 'brown_mushroom_block',
  // Item sprites (not used by blocks)
  'coal', 'raw_iron', 'raw_copper', 'raw_gold', 'redstone', 'lapis_lazuli', 'diamond', 'emerald',
  // Stage 3: blocks
  'crafting_table_top', 'crafting_table_front', 'crafting_table_side',
  'furnace_front', 'furnace_front_on', 'furnace_side', 'furnace_top',
  // Stage 3: items
  'charcoal', 'iron_ingot', 'copper_ingot', 'gold_ingot', 'stick', 'bowl', 'clay_ball', 'brick', 'apple', 'mushroom_stew', 'shears', 'player_arm',
  ...(['wooden', 'stone', 'iron', 'golden', 'diamond'] as const).flatMap((t) => (['pickaxe', 'axe', 'shovel', 'hoe', 'sword'] as const).map((k) => `${t}_${k}` as const)),
  'destroy_stage_0', 'destroy_stage_1', 'destroy_stage_2', 'destroy_stage_3', 'destroy_stage_4',
  'destroy_stage_5', 'destroy_stage_6', 'destroy_stage_7', 'destroy_stage_8', 'destroy_stage_9',
  // Fire and animated lava: consecutive frames (see ANIMATIONS).
  ...frames('fire', 32), ...frames('lava', 32),
  'flint', 'flint_and_steel', 'farmland', 'farmland_moist', 'wheat_stage0', 'wheat_stage1', 'wheat_stage2', 'wheat_stage3', 'wheat_stage4', 'wheat_stage5', 'wheat_stage6', 'wheat_stage7', 'wheat_seeds', 'wheat', 'bread', 'oak_sapling', 'birch_sapling', 'spruce_sapling', 'jungle_sapling', 'acacia_sapling', 'dark_oak_sapling', 'bucket', 'water_bucket', 'lava_bucket',
  // Particle sprites.
  ...frames('smoke', 8), 'flame', 'lava_spark', 'soul_flame', ...frames('explosion', 8),
  // Torches and beds.
  'torch', 'bed_head_top', 'bed_foot_top', 'bed_head_side', 'bed_foot_side', 'bed_head_end', 'bed_foot_end', 'bed_bottom', 'white_bed',
  // Mob drops.
  'porkchop', 'cooked_porkchop', 'beef', 'cooked_beef', 'mutton', 'cooked_mutton', 'chicken', 'cooked_chicken',
  ...MEAT_ANIMALS.flatMap((a) => [`${a}_meat`, `cooked_${a}_meat`]),
  'rotten_flesh', 'spider_eye', 'leather', 'feather', 'egg', 'string', 'bone', 'bone_meal', 'milk_bucket',
  'arrow', 'bow', 'bow_pulling_0', 'bow_pulling_1', 'bow_pulling_2',
  'black_wool', 'gray_wool', 'light_gray_wool', 'brown_wool', 'pink_wool',
  // Armor: every material's helmet, chestplate, leggings and boots.
  ...(['leather', 'chainmail', 'iron', 'golden', 'diamond'] as const).flatMap((m) => (['helmet', 'chestplate', 'leggings', 'boots'] as const).map((k) => `${m}_${k}` as const)),
  // Combat particles: crit sparks, the sword sweep arc (4 frames) and damage hearts.
  'crit', 'sweep_0', 'sweep_1', 'sweep_2', 'sweep_3', 'damage', 'happy',
  // Stage 5: crops, dyes, wool, doors and spawn eggs, and the love heart particle.
  'heart', 'angry', ...frames('effect', 8),
  'carrots_stage0', 'carrots_stage1', 'carrots_stage2', 'carrots_stage3', 'potatoes_stage0', 'potatoes_stage1', 'potatoes_stage2', 'potatoes_stage3',
  'carrot', 'potato', 'baked_potato', 'poisonous_potato',
  ...DYE_COLOURS.map((c) => `${c}_dye` as const),
  ...DYE_COLOURS.filter((c) => !['white', 'black', 'gray', 'light_gray', 'brown', 'pink'].includes(c)).map((c) => `${c}_wool` as const),
  ...WOOD_KINDS.flatMap((k) => [`${k}_door_top`, `${k}_door_bottom`, `${k}_door`] as const),
  ...EGG_TYPES.map((t) => `${t}_spawn_egg` as const),
  // Stage 5 H: sweet berry bushes, berries, rabbit and fish food.
  'sweet_berry_bush_stage0', 'sweet_berry_bush_stage1', 'sweet_berry_bush_stage2', 'sweet_berry_bush_stage3', 'sweet_berries',
  'rabbit', 'cooked_rabbit', 'rabbit_stew', 'rabbit_hide', 'rabbit_foot', 'cod', 'cooked_cod', 'salmon', 'cooked_salmon', 'goat_horn',
  'armadillo_scute', 'brush', 'wolf_armor',
  'bamboo_stalk', 'bamboo_stalk_top', 'bamboo_small_leaves', 'bamboo_large_leaves', 'bamboo_sapling', 'bamboo', 'slime_ball', 'frogspawn', 'tadpole_bucket', 'sulfur_cube_bucket',
  // Stage 5 J: fish and squid.
  'tropical_fish', 'pufferfish', 'ink_sac', 'glow_ink_sac', 'cod_bucket', 'salmon_bucket', 'tropical_fish_bucket', 'pufferfish_bucket', 'axolotl_bucket',
  ...frames('seagrass', 12), ...frames('tall_seagrass_bottom', 12), ...frames('tall_seagrass_top', 12),
  'turtle_egg', 'turtle_egg_slightly_cracked', 'turtle_egg_very_cracked', 'turtle_egg_item', 'turtle_scute', 'turtle_helmet',
  // Stage 5 K: bees.
  'bee_nest_top', 'bee_nest_bottom', 'bee_nest_side', 'bee_nest_front', 'bee_nest_front_honey', 'beehive_end', 'beehive_side', 'beehive_front', 'beehive_front_honey',
  'honeycomb_block', 'honeycomb', 'glass_bottle', 'honey_bottle',
  // Stage 5 L: potions and what witches carry.
  'gunpowder', 'glowstone_dust', ...POTION_LOOKS.flatMap((p) => [`${p}_potion`, `splash_${p}_potion`, `lingering_${p}_potion`] as const), ...POTION_LOOKS.map((p) => `tipped_arrow_${p}` as const),
  // Stage 5 I: hay, chests, and what riding needs.
  'hay_block_side', 'hay_block_top', 'chest_side', 'chest_side_half', 'chest_top', 'chest_top_half', 'chest_lock',
  'sugar', 'paper', 'iron_nugget', 'gold_nugget', 'copper_nugget', 'golden_carrot', 'golden_apple', 'saddle', 'lead', 'name_tag', 'llama_spit',
  ...HORSE_ARMOR_MATERIALS.map((m) => `${m}_horse_armor` as const),
  ...NAUTILUS_ARMOR_TILES,
  // Stage 5 L: the blocks villagers work at, and what they sell.
  'smoker_front', 'smoker_front_on', 'smoker_side', 'smoker_top', 'smoker_bottom', 'blast_furnace_front', 'blast_furnace_front_on', 'blast_furnace_side', 'blast_furnace_top',
  'barrel_side', 'barrel_top', 'barrel_bottom', 'loom_side', 'loom_top', 'loom_bottom', 'loom_front', 'fletching_table_top', 'fletching_table_side', 'fletching_table_front',
  'smithing_table_top', 'smithing_table_bottom', 'smithing_table_side', 'smithing_table_front', 'composter_side', 'composter_top', 'composter_bottom', 'composter_compost', 'composter_ready',
  'cauldron_side', 'cauldron_top', 'cauldron_inner', 'stonecutter_side', 'stonecutter_top', 'stonecutter_bottom', ...frames('stonecutter_saw', 3),
  'grindstone_side', 'grindstone_round', 'grindstone_pivot', 'brewing_stand_base', 'brewing_stand_rod', 'brewing_stand',
  'polished_granite', 'polished_diorite', 'polished_andesite', 'chiseled_stone_bricks', 'glowstone', 'cookie', 'pumpkin_pie', 'suspicious_stew',
  // Stage 6: fighting.
  'cobweb', 'shield', 'shield_front_top', 'shield_front_bottom', 'shield_back_top', 'shield_back_bottom',
  // Stage 6.5: crossbows, what they need, and snowballs.
  'crossbow', 'crossbow_pulling_0', 'crossbow_pulling_1', 'crossbow_pulling_2', 'crossbow_arrow', 'tripwire_hook', 'snowball', 'ice_ball',
  // Stage 7: enchanting, anvils and brewing.
  ...frames('frosted_ice', 4), 'bookshelf', 'enchanting_table_top', 'enchanting_table_side', 'enchanting_book', 'anvil', 'anvil_top', 'chipped_anvil_top', 'damaged_anvil_top', 'anvil_top_x', 'chipped_anvil_top_x', 'damaged_anvil_top_x', 'iron_block',
  'melon_side', 'melon_top', 'soul_sand', 'nether_wart_stage0', 'nether_wart_stage1', 'nether_wart_stage2', 'brewing_stand_bottle', 'lectern_wood', 'lectern_top',
  'book', 'enchanted_book', 'melon_slice', 'glistering_melon_slice', 'ghast_tear', 'blaze_rod', 'blaze_powder', 'fermented_spider_eye', 'phantom_membrane', 'nether_wart', 'experience_bottle', 'dragon_breath', 'magma_cream', ...frames('rune', 4),
  // Stage 8: the Nether.
  'netherrack', 'nether_bricks', 'red_nether_bricks', 'cracked_nether_bricks', 'chiseled_nether_bricks', 'blackstone', 'blackstone_top', 'gilded_blackstone', 'polished_blackstone', 'polished_blackstone_bricks',
  'cracked_polished_blackstone_bricks', 'chiseled_polished_blackstone', 'basalt_side', 'basalt_top', 'polished_basalt_side', 'polished_basalt_top', 'smooth_basalt', 'bone_block_side', 'bone_block_top', 'soul_soil',
  ...frames('magma_block', 12), 'crying_obsidian', 'nether_quartz_ore', 'nether_gold_ore', 'ancient_debris_side', 'ancient_debris_top', 'netherite_block', 'gold_block',
  'quartz_block_side', 'quartz_block_top', 'quartz_block_bottom', 'quartz_bricks', 'chiseled_quartz_block', 'chiseled_quartz_block_top', 'quartz_pillar', 'quartz_pillar_top',
  ...NETHER_WOODS.flatMap((w) => [`${w}_nylium`, `${w}_nylium_side`, ...frames(`${w}_stem`, 16), `${w}_stem_top`, `${w}_planks`, `${w}_fungus`, `${w}_roots`, `${w}_door_top`, `${w}_door_bottom`, `${w}_door`, `${w}_trapdoor`] as const),
  'nether_wart_block', 'warped_wart_block', 'nether_sprouts', 'shroomlight', 'weeping_vines', 'weeping_vines_plant', 'twisting_vines', 'twisting_vines_plant',
  ...frames('soul_fire', 32), 'soul_torch', ...frames('nether_portal', 32), 'respawn_anchor_side0', 'respawn_anchor_side1', 'respawn_anchor_side2', 'respawn_anchor_side3', 'respawn_anchor_side4',
  ...frames('respawn_anchor_top', 16), 'respawn_anchor_top_off', 'respawn_anchor_bottom', 'spawner', 'wither_skeleton_skull_front', 'wither_skeleton_skull_side', 'wither_skeleton_skull_top',
  'quartz', 'nether_brick', 'netherite_scrap', 'netherite_ingot', 'netherite_upgrade_smithing_template', 'fire_charge', 'ender_pearl', 'warped_fungus_on_a_stick',
  ...(['pickaxe', 'axe', 'shovel', 'hoe', 'sword', 'helmet', 'chestplate', 'leggings', 'boots'] as const).map((k) => `netherite_${k}` as const),
  // Stage 8.5: stripped wood, signs, shelves, lanterns, campfires, pumpkins, banners, dried ghasts.
  ...ALL_WOODS.flatMap((w) => [`stripped_${w}_log`, `stripped_${w}_log_top`, `${w}_sign_face`, `${w}_hanging_sign_face`, `${w}_shelf`, `${w}_sign`, `${w}_hanging_sign`] as const),
  ...WOOD_KINDS.map((w) => `${w}_trapdoor` as const),
  'sign_chains', 'iron_chain', 'iron_chain_along', 'iron_chain_item', 'lantern', 'lantern_top', 'lantern_item', 'soul_lantern', 'soul_lantern_top', 'soul_lantern_item',
  'campfire_log', 'campfire_log_side', 'campfire_log_along', 'campfire_log_end', 'campfire_ash', 'campfire_log_lit', 'campfire_ash_lit', 'soul_campfire_log_lit', 'soul_campfire_ash_lit', 'campfire_item', 'soul_campfire_item',
  ...frames('campfire_fire', 8), ...frames('soul_campfire_fire', 8), 'lodestone_side', 'lodestone_top', 'raw_gold_block', 'jukebox_side', 'jukebox_top',
  'pumpkin_side', 'pumpkin_top', 'carved_pumpkin', 'jack_o_lantern', 'pumpkin_seeds', 'melon_seeds', 'stem', 'stem_attached_e', 'stem_attached_w', 'banner_pole', 'banner_pole_bar',
  ...DYE_COLOURS.map((c) => `${c}_banner` as const),
  ...([0, 1, 2, 3] as const).flatMap((h) => [`dried_ghast_${h}_side`, `dried_ghast_${h}_top`, `dried_ghast_${h}_front`, `dried_ghast_${h}_tentacles`] as const),
  // Stage 8.5: what points and tells the time, spears, fishing, discs, templates, harnesses.
  ...frames('compass', 32), ...frames('clock', 32), 'spectral_arrow', ...(['wooden', 'stone', 'iron', 'golden', 'diamond', 'netherite'] as const).flatMap((m) => [`${m}_spear`, `${m}_spear_held`] as const),
  ...BOAT_TYPES, 'motor_boat', 'expedition_boat', 'submarine', 'fishing_rod', 'fishing_rod_cast', 'fishing_bobber', 'note', 'music_disc_pigstep', 'music_disc_tears', 'music_disc_lava_chicken',
  'flower_banner_pattern', 'skull_banner_pattern', 'piglin_banner_pattern', 'field_masoned_banner_pattern', 'bordure_indented_banner_pattern', 'rib_armor_trim_smithing_template', 'snout_armor_trim_smithing_template',
  ...DYE_COLOURS.map((c) => `${c}_harness` as const),
  // Particles: a bubble, and a soul let out of the sand.
  'bubble', 'soul',
  // What ruined portals stand on.
  'mossy_stone_bricks', 'cracked_stone_bricks',
  // Stage 8.6: the deep.
  'deepslate', 'deepslate_top', 'cobbled_deepslate', 'polished_deepslate', 'deepslate_bricks', 'cracked_deepslate_bricks', 'deepslate_tiles', 'cracked_deepslate_tiles', 'chiseled_deepslate',
  'tuff', 'polished_tuff', 'tuff_bricks', 'chiseled_tuff', 'chiseled_tuff_bricks', 'calcite', 'raw_iron_block', 'raw_copper_block',
  ...DEEP_ORES.map((o) => `deepslate_${o}_ore` as const),
  // Stage 9: redstone, machines, rails and command blocks.
  'redstone_dust_dot', 'redstone_dust_line0', 'redstone_dust_line1', 'redstone_torch', 'redstone_torch_off', 'redstone_glow', 'lever', 'smooth_stone', 'repeater', 'repeater_on', 'comparator', 'comparator_on', 'redstone_block',
  'observer_side', 'observer_top', 'observer_front', 'observer_back', 'observer_back_on', 'target_top', 'target_side', 'daylight_detector_side', 'daylight_detector_top', 'daylight_detector_inverted_top',
  'redstone_lamp', 'redstone_lamp_on', 'note_block', 'tnt_side', 'tnt_top', 'tnt_bottom', 'piston_side', 'piston_bottom', 'piston_top', 'piston_top_sticky', 'piston_inner', 'piston_arm',
  'slime_block', 'honey_block_top', 'honey_block_side', 'honey_block_bottom', 'dispenser_front', 'dropper_front', 'dispenser_front_vertical', 'dropper_front_vertical', 'hopper_outside', 'hopper_inside', 'hopper_top',
  'iron_door_top', 'iron_door_bottom', 'iron_door', 'iron_trapdoor', 'chest_lock_trapped', 'tripwire_hook_metal', 'tripwire',
  'rail', 'rail_corner', 'powered_rail', 'powered_rail_on', 'detector_rail', 'detector_rail_on', 'activator_rail', 'activator_rail_on',
  ...(['command_block', 'repeating_command_block', 'chain_command_block'] as const).flatMap((b) => (['front', 'back', 'side', 'conditional'] as const).flatMap((s) => frames(`${b}_${s}`, 4))),
  'lever_item', 'repeater_item', 'comparator_item', 'hopper_item', 'minecart', 'chest_minecart', 'furnace_minecart', 'tnt_minecart', 'hopper_minecart', 'command_block_minecart',
  // Stage 10: what structures are built of, and what is found in them.
  ...STRUCTURE_TILES, ...STRUCTURE_ITEM_TILES,
  // Stage 11: the End.
  ...END_TILES, ...END_ITEM_TILES,
  // Stage 12: caves.
  ...CAVE_TILES, ...GROVE_TILES, ...HEAD_TILES, ...CREATURE_TILES, ...COPPER_TILES, ...ANCIENT_TILES, ...COLOUR_TILES, ...REST_TILES, ...PROP_TILES, ...HAND_TILES,
  ...(['pickaxe', 'axe', 'shovel', 'hoe', 'sword', 'spear', 'spear_held', 'helmet', 'chestplate', 'leggings', 'boots'] as const).map((k) => `copper_${k}` as const),
] as const;

function frames<N extends string>(base: N, n: number): `${N}_${number}`[] {
  return Array.from({ length: n }, (_, i) => `${base}_${i}` as `${N}_${number}`);
}

/**
 * Animated textures: the first frame's tile, the frame count and game ticks
 * per frame (vanilla .mcmeta "frametime"). Frames are consecutive layers; the
 * chunk shader picks the current one from the time.
 */
export const ANIMATIONS: { base: string; frames: number; ticksPerFrame: number }[] = [
  { base: 'fire_0', frames: 32, ticksPerFrame: 1 },
  { base: 'lava_0', frames: 32, ticksPerFrame: 2 },
  { base: 'seagrass_0', frames: 12, ticksPerFrame: 4 },
  { base: 'tall_seagrass_bottom_0', frames: 12, ticksPerFrame: 4 },
  { base: 'tall_seagrass_top_0', frames: 12, ticksPerFrame: 4 },
  { base: 'kelp_0', frames: 4, ticksPerFrame: 8 }, { base: 'kelp_plant_0', frames: 4, ticksPerFrame: 8 },
  { base: 'stonecutter_saw_0', frames: 3, ticksPerFrame: 1 },
  { base: 'magma_block_0', frames: 12, ticksPerFrame: 4 },
  { base: 'crimson_stem_0', frames: 16, ticksPerFrame: 4 },
  { base: 'warped_stem_0', frames: 16, ticksPerFrame: 4 },
  { base: 'soul_fire_0', frames: 32, ticksPerFrame: 1 },
  { base: 'campfire_fire_0', frames: 8, ticksPerFrame: 2 },
  { base: 'soul_campfire_fire_0', frames: 8, ticksPerFrame: 2 },
  { base: 'nether_portal_0', frames: 32, ticksPerFrame: 1 },
  { base: 'respawn_anchor_top_0', frames: 16, ticksPerFrame: 2 },
  { base: 'prismarine_0', frames: 4, ticksPerFrame: 4 },
  { base: 'sea_lantern_0', frames: 5, ticksPerFrame: 4 },
  { base: 'sculk_0', frames: 6, ticksPerFrame: 4 },
  ...['command_block', 'repeating_command_block', 'chain_command_block'].flatMap((b) => ['front', 'back', 'side', 'conditional'].map((s) => ({ base: `${b}_${s}_0`, frames: 4, ticksPerFrame: 4 }))),
];

export type TileName = (typeof TILE_NAMES)[number];
export const TILE_INDEX = new Map<string, number>(TILE_NAMES.map((n, i) => [n, i]));
export const TILE_COUNT = TILE_NAMES.length;

export function tileIndex(name: string): number {
  const i = TILE_INDEX.get(name);
  if (i === undefined) throw new Error(`Missing texture tile "${name}"`);
  return i;
}

/** Face order used everywhere: +X(east) -X(west) +Y(up) -Y(down) +Z(south) -Z(north). */
export const FACE_EAST = 0, FACE_WEST = 1, FACE_UP = 2, FACE_DOWN = 3, FACE_SOUTH = 4, FACE_NORTH = 5;

/**
 * Per layer: 0 when static, else frames | (ticksPerFrame - 1) << 6, as the
 * mesher stores it in the vertex tint alpha of animated faces.
 */
export const LAYER_ANIM = new Uint8Array(TILE_COUNT);
for (const a of ANIMATIONS) LAYER_ANIM[tileIndex(a.base)] = a.frames | ((a.ticksPerFrame - 1) << 6);

/** layer index per (block id * 6 + face). */
export const FACE_TILES = new Uint16Array(BLOCK_COUNT * 6);
for (const b of BLOCKS) {
  if (b.renderType === 'none') continue;
  const t = b.textures;
  const faces = [t.east, t.west, t.top, t.bottom, t.south, t.north];
  for (let f = 0; f < 6; f++) FACE_TILES[b.id * 6 + f] = tileIndex(faces[f]);
}
/** How many quarters a block face's texture is turned (logs on their side, and what faces one of six ways). */
export const FACE_ROT = new Uint8Array(BLOCK_COUNT * 6);
for (const b of BLOCKS) for (let f = 0; f < 6; f++) FACE_ROT[b.id * 6 + f] = b.faceTurns ? b.faceTurns[f] : (b.rotatedFaces >> f) & 1;
