import { getItem } from './items';

/** The pages of the creative inventory (vanilla CreativeModeTabs), with what is drawn on them. A thing can be on more than one. */
export const CREATIVE_TABS = {
  all: ['Everything', 'compass'],
  building: ['Building Blocks', 'bricks'],
  colored: ['Colored Blocks', 'cyan_wool'],
  natural: ['Natural Blocks', 'grass_block'],
  functional: ['Functional Blocks', 'oak_sign'],
  redstone: ['Redstone Blocks', 'redstone'],
  tools: ['Tools & Utilities', 'diamond_pickaxe'],
  combat: ['Combat', 'netherite_sword'],
  food: ['Food & Drinks', 'golden_apple'],
  ingredients: ['Ingredients', 'iron_ingot'],
  eggs: ['Spawn Eggs', 'tiger_spawn_egg'],
  operator: ['Operator Utilities', 'command_block'],
} as const;
export type CreativeTab = keyof typeof CREATIVE_TABS;

/** As they stand on the redstone page. */
const REDSTONE = ('redstone redstone_torch redstone_block repeater comparator target sculk_sensor calibrated_sculk_sensor lever oak_button stone_button oak_pressure_plate stone_pressure_plate light_weighted_pressure_plate heavy_weighted_pressure_plate tripwire_hook string lectern daylight_detector '
  + 'piston sticky_piston slime_block honey_block dispenser dropper crafter hopper chest barrel furnace trapped_chest jukebox observer note_block composter cauldron rail powered_rail detector_rail activator_rail minecart hopper_minecart chest_minecart furnace_minecart tnt_minecart '
  + 'oak_door iron_door oak_fence_gate oak_trapdoor iron_trapdoor tnt redstone_lamp lightning_rod redstone_ore').split(' ');
const COLOUR = /^(white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black)_/;
const FUNCTIONAL = /^(painting|item_frame|glow_item_frame|armor_stand)$|_cushion$|copper_(chest|lantern|chain|torch)$|lightning_rod$|^(ender_chest|beacon|chiseled_bookshelf|scaffolding|straw_bed|crafter)$|_(sign|shelf|statue|bed|banner|candle|head|skull|shulker_box)$|^(shulker_box|dragon_egg|end_crystal|torch|soul_torch|redstone_torch|lantern|soul_lantern|iron_chain|end_rod|redstone_lamp|glowstone|shroomlight|sea_lantern|crafting_table|stonecutter|cartography_table|fletching_table|smithing_table|grindstone|loom|furnace|smoker|blast_furnace|campfire|soul_campfire|anvil|chipped_anvil|damaged_anvil|composter|note_block|jukebox|enchanting_table|brewing_stand|cauldron|bell|beehive|bee_nest|lodestone|ladder|bookshelf|lectern|chest|barrel|trapped_chest|respawn_anchor|magma_block|crying_obsidian|jack_o_lantern|dried_ghast|item_frame|painting|flower_pot|obsidian|spawner|cobweb|candle|decorated_pot|suspicious_sand|suspicious_gravel|infested_[a-z_]+|end_portal_frame|trial_spawner|vault|conduit|tinted_glass)$/;
const NATURAL = /(_ore|(?<!stripped_.{1,9})_log|_leaves|_sapling|_seeds|_nylium|_coral|_coral_block|_coral_fan|_tulip|_grass_block|_mushroom|_fungus|_roots|_vines|(?<!stripped_.{1,9})_stem|_froglight|(?<!dragon)_egg)$|^(grass_block|end_stone|chorus_plant|chorus_flower|sculk|sculk_vein|sculk_catalyst|sculk_sensor|sculk_shrieker|sulfur|potent_sulfur|cinnabar|sulfur_spike|icicle|ice_crystal|brittle_ice|amethyst_block|budding_amethyst|(small|medium|large)_amethyst_bud|amethyst_cluster|azalea|flowering_azalea|mushroom_stem|muddy_mangrove_roots|mangrove_propagule|pale_moss_block|pale_moss_carpet|pale_hanging_moss|creaking_heart|pink_petals|wildflowers|leaf_litter|kelp|dried_kelp_block|sea_pickle|bush|firefly_bush|short_dry_grass|tall_dry_grass|cactus_flower|red_shrub|closed_eyeblossom|open_eyeblossom|golden_dandelion|wither_rose|torchflower|sunflower|resin_clump|spore_blossom|glow_lichen|glow_berries|big_dripleaf|small_dripleaf|podzol|mycelium|dirt|coarse_dirt|rooted_dirt|dirt_path|farmland|mud|clay|gravel|sand|red_sand|sandstone|red_sandstone|ice|packed_ice|blue_ice|snow|snow_block|moss_block|moss_carpet|stone|deepslate|granite|diorite|andesite|calcite|tuff|dripstone_block|pointed_dripstone|bedrock|obsidian|crying_obsidian|netherrack|soul_sand|soul_soil|basalt|smooth_basalt|blackstone|magma_block|bone_block|ancient_debris|glowstone|shroomlight|cactus|sugar_cane|bamboo|kelp|seagrass|lily_pad|vine|pumpkin|carved_pumpkin|jack_o_lantern|melon|hay_block|bee_nest|honeycomb_block|cobweb|turtle_egg|frogspawn|sponge|wet_sponge|short_grass|tall_grass|fern|large_fern|dead_bush|bush|dandelion|poppy|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|sunflower|lilac|rose_bush|peony|nether_wart|nether_wart_block|warped_wart_block|nether_sprouts|cocoa_beans|sweet_berries|wheat_seeds|raw_(iron|copper|gold)_block|dried_ghast|slime_block|honey_block)$/;
const COMBAT = /_(sword|axe|spear|helmet|chestplate|leggings|boots|horse_armor|nautilus_armor)$|^(bow|crossbow|wind_charge|arrow|spectral_arrow|tipped_arrow|shield|trident|mace|snowball|egg|(blue|brown)_egg|fire_charge|splash_potion|lingering_potion|totem_of_undying|tnt|wolf_armor|end_crystal|firework_rocket|turtle_helmet|turtle_shell)$/;
const TOOLS = /_(pickaxe|axe|shovel|hoe|boat|raft|bucket|minecart|harness|goat_horn|bundle)$|^(bucket|bundle|fishing_rod|flint_and_steel|shears|brush|lead|name_tag|compass|recovery_compass|clock|map|spyglass|saddle|carrot_on_a_stick|warped_fungus_on_a_stick|minecart|submarine|bone_meal|ender_pearl|ender_eye|experience_bottle|fire_charge|goat_horn|elytra|firework_rocket|wind_charge|book|writable_book|rail|powered_rail|detector_rail|activator_rail)$|^music_disc_/;
const DRINKS = /potion$|_bottle$|^(milk_bucket|cake)$/;
const OPERATOR = /command_block|^(barrier|light|structure_void|structure_block|jigsaw|test_block|test_instance_block|debug_stick)$/;

/** The pages an item is on; one that fits nowhere is an ingredient, or something to build with. */
export function creativeTabs(item: string): CreativeTab[] {
  const id = item.slice(item.indexOf(':') + 1), d = getItem(item)!, out: CreativeTab[] = [];
  if (OPERATOR.test(id)) return ['operator'];
  if (id.endsWith('_spawn_egg')) return ['eggs'];
  if (COLOUR.test(id) && (d.block !== null || d.hangs) && !/_(ore|tulip|mushroom|mushroom_block|sand|sandstone|orchid)|_sand|nether_brick/.test(id)) out.push('colored');
  if (NATURAL.test(id)) out.push('natural');
  if (FUNCTIONAL.test(id)) out.push('functional');
  if (REDSTONE.includes(id)) out.push('redstone');
  if (TOOLS.test(id)) out.push('tools');
  if (COMBAT.test(id)) out.push('combat');
  if (d.food || DRINKS.test(id) && !/^(experience|glass)_bottle$/.test(id)) out.push('food');
  // What walls, floors and houses are made of: any block that has no other place, and the logs, stones and doors that have one too.
  if (d.block !== null && id !== 'heavy_core' && (!out.length || /_(planks|log|wood|stem|hyphae|slab|stairs|wall|fence|fence_gate|door|trapdoor|button|pressure_plate)$|^(stone|deepslate|granite|diorite|andesite|tuff|calcite|basalt|smooth_basalt|blackstone|sandstone|red_sandstone|netherrack|iron_door|iron_trapdoor|redstone_block|iron_chain)$/.test(id)) && !/_seeds$/.test(id)) out.push('building');
  if (d.block === null && !out.length || /^(heavy_core|redstone|string|wheat|egg|sugar|bone_meal|slime_ball|nether_wart|honeycomb|book|glass_bottle|experience_bottle)$/.test(id)) out.push('ingredients');
  return out;
}
/** Where one stands on a page: the redstone page has an order of its own. */
export const creativeRank = (tab: CreativeTab, item: string): number => (tab === 'redstone' ? REDSTONE.indexOf(item.slice(item.indexOf(':') + 1)) : 0);
