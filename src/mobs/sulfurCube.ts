/**
 * Sulfur cubes: what one becomes with a block inside it. The numbers and the
 * lists of blocks are the game's own (Java 26.4.1, sulfur_cube_archetype and
 * the item tags of the same names).
 */
export interface Archetype {
  /** Added to its knockback resistance: below 0 it flies the further. */
  resist: number;
  /** How much of its speed a bounce gives back. */
  bounce: number;
  /** Change of the grip of the ground and of the drag of the air (-0.9: a tenth is left). */
  grip: number; drag: number;
  /** A blow: how hard it sends it off, and up. */
  hit: number; lift: number;
  floats: boolean;
  /** When a push is heard: seconds between two, and the least one. */
  pause: number; push: number;
  /** Whose sounds it has. */
  voice: ArchetypeName;
}
export const ARCHETYPE_NAMES = ['regular', 'bouncy', 'slow_bouncy', 'slow_flat', 'fast_flat', 'light', 'fast_sliding', 'slow_sliding', 'high_resistance', 'sticky', 'explosive', 'hot', 'cold'] as const;
export type ArchetypeName = (typeof ARCHETYPE_NAMES)[number];
const a = (voice: ArchetypeName, resist: number, bounce: number, grip: number, drag: number, hit: number, lift: number, floats: 0 | 1, pause: number, push: number): Archetype => ({ resist, bounce, grip, drag, hit, lift, floats: floats === 1, pause, push, voice });
export const ARCHETYPES: Record<ArchetypeName, Archetype> = {
  regular: a('regular', -1, 0.5, -0.7, -0.9, 0.4125, 0.09, 1, 0.5, 0.2),
  bouncy: a('bouncy', -2, 0.9, -0.7, -0.99, 0.4125, 0.105, 1, 0.7, 0.3),
  slow_bouncy: a('slow_bouncy', 0.4, 0.6, -0.7, -0.95, 0.4125, 0.24, 0, 0.5, 0.05),
  slow_flat: a('slow_flat', 0.5, 0.4, -0.6, -0.9, 0.4125, 0.105, 0, 0.9, 0.03),
  fast_flat: a('fast_flat', -1, 0.5, -0.8, -0.99, 0.9125, 0.09, 0, 0.9, 0.03),
  light: a('light', -1, 1.0, -0.7, 0.8, 0.4125, 0.18, 1, 0.7, 0.2),
  fast_sliding: a('fast_sliding', 0.5, 0.1, -0.95, -0.99, 0.6625, 0.09, 0, 1.0, 0.05),
  slow_sliding: a('slow_sliding', 0.8, 0.1, -0.95, -0.99, 0.4125, 0.09, 0, 1.0, 0.02),
  high_resistance: a('high_resistance', 0.7, 0.2, 0, -0.99, 0.4125, 0.09, 0, 0.7, 0.03),
  sticky: a('sticky', -2, 0, 1, -0.99, 0.4125, 0.09, 0, 0.5, 0.05),
  explosive: a('explosive', -1, 0.5, -0.7, -0.7, 0.4125, 0.09, 1, 0.7, 0.1),
  hot: a('hot', -1, 0.5, -0.7, -0.9, 0.4125, 0.09, 1, 0.7, 0.2),
  cold: a('fast_sliding', 0.5, 0.1, -0.95, -0.99, 0.6625, 0.09, 0, 1.0, 0.05),
};
const BLOCKS_OF: Record<ArchetypeName, string> = {
  regular: 'white_concrete_powder orange_concrete_powder magenta_concrete_powder light_blue_concrete_powder yellow_concrete_powder lime_concrete_powder pink_concrete_powder gray_concrete_powder '
    + 'light_gray_concrete_powder cyan_concrete_powder purple_concrete_powder blue_concrete_powder brown_concrete_powder green_concrete_powder red_concrete_powder black_concrete_powder mud '
    + 'muddy_mangrove_roots packed_mud coal_block dirt coarse_dirt rooted_dirt podzol grass_block clay bone_block',
  bouncy: 'oak_planks spruce_planks birch_planks jungle_planks acacia_planks dark_oak_planks pale_oak_planks crimson_planks warped_planks mangrove_planks bamboo_planks cherry_planks poplar_planks '
    + 'bamboo_mosaic dark_oak_log dark_oak_wood stripped_dark_oak_log stripped_dark_oak_wood pale_oak_log pale_oak_wood stripped_pale_oak_log stripped_pale_oak_wood oak_log oak_wood '
    + 'stripped_oak_log stripped_oak_wood acacia_log acacia_wood stripped_acacia_log stripped_acacia_wood birch_log birch_wood stripped_birch_log stripped_birch_wood jungle_log jungle_wood '
    + 'stripped_jungle_log stripped_jungle_wood spruce_log spruce_wood stripped_spruce_log stripped_spruce_wood mangrove_log mangrove_wood stripped_mangrove_log stripped_mangrove_wood cherry_log '
    + 'cherry_wood stripped_cherry_log stripped_cherry_wood poplar_log poplar_wood stripped_poplar_log stripped_poplar_wood crimson_stem stripped_crimson_stem crimson_hyphae stripped_crimson_hyphae '
    + 'warped_stem stripped_warped_stem warped_hyphae stripped_warped_hyphae bamboo_block stripped_bamboo_block',
  slow_bouncy: 'amethyst_block andesite basalt blackstone bricks chiseled_cinnabar chiseled_deepslate chiseled_nether_bricks chiseled_polished_blackstone chiseled_quartz_block chiseled_red_sandstone '
    + 'chiseled_sandstone chiseled_stone_bricks chiseled_sulfur chiseled_tuff chiseled_tuff_bricks cinnabar cinnabar_bricks cobbled_deepslate cobblestone cracked_deepslate_bricks '
    + 'cracked_deepslate_tiles cracked_nether_bricks cracked_polished_blackstone_bricks cracked_stone_bricks crimson_nylium crying_obsidian cut_red_sandstone cut_sandstone dark_prismarine deepslate '
    + 'deepslate_bricks deepslate_tiles diamond_block diorite dripstone_block emerald_block end_stone end_stone_bricks gilded_blackstone glowstone granite lapis_block mossy_cobblestone '
    + 'mossy_stone_bricks mud_bricks nether_bricks netherrack observer obsidian polished_andesite polished_basalt polished_blackstone polished_blackstone_bricks polished_cinnabar polished_deepslate '
    + 'polished_diorite polished_granite polished_sulfur polished_tuff prismarine prismarine_bricks purpur_block purpur_pillar quartz_block quartz_bricks nether_quartz_ore quartz_pillar '
    + 'red_nether_bricks red_sandstone redstone_lamp sandstone sea_lantern smooth_basalt smooth_quartz smooth_red_sandstone smooth_sandstone smooth_stone stone stone_bricks sulfur sulfur_bricks '
    + 'tuff tuff_bricks warped_nylium white_concrete orange_concrete magenta_concrete light_blue_concrete yellow_concrete lime_concrete pink_concrete gray_concrete light_gray_concrete cyan_concrete '
    + 'purple_concrete blue_concrete brown_concrete green_concrete red_concrete black_concrete coal_ore deepslate_coal_ore lapis_ore deepslate_lapis_ore redstone_ore deepslate_redstone_ore '
    + 'diamond_ore deepslate_diamond_ore emerald_ore deepslate_emerald_ore terracotta white_terracotta orange_terracotta magenta_terracotta light_blue_terracotta yellow_terracotta lime_terracotta '
    + 'pink_terracotta gray_terracotta light_gray_terracotta cyan_terracotta purple_terracotta blue_terracotta brown_terracotta green_terracotta red_terracotta black_terracotta '
    + 'white_glazed_terracotta orange_glazed_terracotta magenta_glazed_terracotta light_blue_glazed_terracotta yellow_glazed_terracotta lime_glazed_terracotta pink_glazed_terracotta '
    + 'gray_glazed_terracotta light_gray_glazed_terracotta cyan_glazed_terracotta purple_glazed_terracotta blue_glazed_terracotta brown_glazed_terracotta green_glazed_terracotta '
    + 'red_glazed_terracotta black_glazed_terracotta calcite calcite_pillar polished_calcite polished_calcite_bricks chiseled_soulshale',
  slow_flat: 'iron_block gold_block raw_copper_block raw_gold_block raw_iron_block gold_ore nether_gold_ore deepslate_gold_ore iron_ore deepslate_iron_ore copper_ore deepslate_copper_ore netherite_block '
    + 'ancient_debris copper_block exposed_copper weathered_copper oxidized_copper waxed_copper_block waxed_exposed_copper waxed_weathered_copper waxed_oxidized_copper copper_bulb '
    + 'exposed_copper_bulb weathered_copper_bulb oxidized_copper_bulb waxed_copper_bulb waxed_exposed_copper_bulb waxed_weathered_copper_bulb waxed_oxidized_copper_bulb cut_copper '
    + 'exposed_cut_copper weathered_cut_copper oxidized_cut_copper waxed_cut_copper waxed_exposed_cut_copper waxed_weathered_cut_copper waxed_oxidized_cut_copper chiseled_copper '
    + 'exposed_chiseled_copper weathered_chiseled_copper oxidized_chiseled_copper waxed_chiseled_copper waxed_exposed_chiseled_copper waxed_weathered_chiseled_copper waxed_oxidized_chiseled_copper',
  fast_flat: 'tube_coral_block brain_coral_block bubble_coral_block fire_coral_block horn_coral_block dead_tube_coral_block dead_brain_coral_block dead_bubble_coral_block dead_fire_coral_block '
    + 'dead_horn_coral_block sponge wet_sponge dried_kelp_block moss_block pale_moss_block resin_block resin_bricks chiseled_resin_bricks melon hay_block pumpkin carved_pumpkin jack_o_lantern '
    + 'ochre_froglight pearlescent_froglight verdant_froglight',
  light: 'white_wool orange_wool magenta_wool light_blue_wool yellow_wool lime_wool pink_wool gray_wool light_gray_wool cyan_wool purple_wool blue_wool brown_wool green_wool red_wool black_wool',
  fast_sliding: 'packed_ice packed_ice_bricks chiseled_packed_ice snow_block snow_bricks',
  slow_sliding: 'brown_mushroom_block red_mushroom_block mushroom_stem mycelium nether_wart_block warped_wart_block shroomlight',
  high_resistance: 'soul_sand soul_soil',
  sticky: 'honeycomb_block',
  explosive: 'tnt',
  hot: 'magma_block',
  cold: 'blue_ice',
};
/** Every block one can swallow, always in this order (a bucket remembers which by its number). */
export const SWALLOWABLE: readonly string[] = ARCHETYPE_NAMES.flatMap((n) => BLOCKS_OF[n].split(' ').map((b) => `blockbound:${b}`));
const KIND_OF = new Map(ARCHETYPE_NAMES.flatMap((n) => BLOCKS_OF[n].split(' ').map((b): [string, ArchetypeName] => [`blockbound:${b}`, n])));
/** What a block makes of it, or null when it does not swallow that. */
export const archetypeOf = (item: string | null | undefined): ArchetypeName | null => (item ? KIND_OF.get(item) ?? null : null);
/** What cannot hurt one with a block in it (vanilla #sulfur_cube_with_block_immune_to, as this game names its causes). */
export const SHRUGS_OFF: ReadonlySet<string> = new Set(['player', 'mob', 'arrow', 'trident', 'thrown', 'spear', 'maceSmash', 'explosion', 'badRespawn', 'fall', 'cactus', 'freeze', 'hotFloor', 'sulfurCubeHot', 'sweetBerryBush', 'sting', 'dryOut', 'fallingBlock', 'fallingAnvil', 'fallingStalactite', 'stalagmite', 'windCharge', 'spit', 'trident']);
export const CUBE_FUSE = 120, CUBE_POWER = 3;
