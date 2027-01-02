import { BLOCKS } from './blocks';

/**
 * What land looks like from above, on a map (the colours vanilla's MapColor
 * has). Every one comes in four shades: a map keeps `colour * 4 + shade`.
 */
export const MAP_RGB = ('000000 7fb238 f7e9a3 c7c7c7 ff0000 a0a0ff a7a7a7 007c00 ffffff a4a8b8 976d4d 707070 4040ff 8f7748 fffcf5 d87f33 b24cd8 6699d8 e5e533 7fcc19 f27fa5 4c4c4c 999999 4c7f99 7f3fb2 334cb2 '
  + '664c33 667f33 993333 191919 faee4d 5cdbd5 4a80ff 00d93a 815631 700200 d1b1a1 9f5224 95576c 706c8a ba8524 677535 a04d4e 392923 876b62 575c5c 7a4958 4c3e5c 4c3223 4c522a 8e3c2e 251610 '
  + 'bd3031 943f61 5c191d 167e86 3a8e8c 562c3e 14b485 646464 d8af93 7fa796').split(' ').map((h) => parseInt(h, 16));
/** How bright each shade is, of 255. */
export const SHADES = [180, 220, 255, 135] as const;
const NAMES = 'none grass sand wool fire ice metal plant snow clay dirt stone water wood quartz orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black gold diamond lapis emerald podzol nether'.split(' ');
export const MAP = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<string, number>;
const COLOURS = 'white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ');
const cloth = (c: string): number => (c === 'white' ? MAP.snow : MAP[c]);

/** By what a block is called; the first that fits counts. 0: what is under it shows. */
const RULES: [RegExp, number | ((m: RegExpMatchArray) => number)][] = [
  [/^(structure_void|lightning_rod|scaffolding_none|cocoa)$|copper_(chain|bars)$|_candle_cake$|^candle_cake$/, 0], [/^(ender_chest|straw_bed)$/, 0], [/^(jigsaw|structure_block|test_block|test_instance_block|lava_cauldron|powder_snow_cauldron|crafter)$/, 11], [/copper_lantern$/, MAP.metal],
  [/^(air|cave_air|void_air|light|barrier|tripwire|tripwire_hook|lever|ladder|flower_pot|cobweb_none)$|_button$|^(redstone_wire|redstone_dust|repeater|comparator|end_rod|iron_chain|item_frame)$|_pane$|^(glass|iron_bars)$|(^|_)rail$|torch$|(^|_)cake$|_head$|_skull$|_candle$|^candle$/, 0],
  [/^(\w+?)_glazed_terracotta$/, (m) => cloth(m[1])],
  [/^(\w+?)_terracotta$/, (m) => 36 + COLOURS.indexOf(m[1])],
  [/^terracotta$/, MAP.orange],
  [/^(white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black)_(wool|carpet|concrete|concrete_slab|concrete_stairs|concrete_powder|bed|shulker_box|stained_glass)$/, (m) => cloth(m[1])],
  [/^end_stone_brick/, MAP.sand], [/^purpur_/, MAP.magenta], [/^(chorus_plant|chorus_flower.*|shulker_box.*)$/, MAP.purple], [/^(dragon_egg|end_portal|end_gateway)$/, MAP.black], [/^(\w+?)_shulker_box_\w+$/, (m) => cloth(m[1])], [/^(end_rod|dragon_head)/, 0],
  [/^(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)$/, MAP.water],
  [/^lava$|^fire$|^soul_fire$|^tnt$|^redstone_block$/, MAP.fire],
  [/^warped_wart_block$/, 58], [/^crimson_nylium$/, 52], [/^warped_nylium$/, 55],
  [/crimson_hyphae/, 54], [/warped_hyphae/, 57], [/^(stripped_)?crimson_/, 53], [/^(stripped_)?warped_/, 56],
  [/^(raw_iron_block)$/, 60], [/^glow_lichen$/, 61],
  [/deepslate/, 59],
  [/^(blue_|packed_|frosted_|brittle_)?ice(_\d)?$|^(chiseled_)?packed_ice|^ice_crystal|^icicle/, MAP.ice], [/^(polished_|chiseled_|potent_)?sulfur/, MAP.yellow], [/cinnabar/, MAP.red], [/calcite/, 36],
  [/^(stripped_)?(cherry|poplar|bamboo)|_poplar_leaves|^torchflower|^open_eye/, MAP.orange], [/^(stripped_)?pale_oak|^pale_|^creaking|^closed_eye|^dead_\w+_coral/, MAP.stone], [/^(stripped_)?mangrove(?!_(leaves|propagule))|^red_shrub|^fire_coral/, MAP.red], [/^muddy_mangrove|^mud$|^mycelium/, MAP.stone],
  [/^resin|^horn_coral|^wildflowers|^sunflower|^golden_dand/, MAP.yellow], [/^tube_coral/, MAP.ice], [/^powder_snow/, MAP.snow], [/^kelp|^mangrove_(leaves|propagule)|^sea_pickle|^bush|^firefly|^dried_kelp/, MAP.green],
  [/^cave_vines|^glow_lichen|dripleaf/, MAP.green],
  [/^(snow|snow_block|powder_snow|snow_layer.*)$/, MAP.snow],
  [/^(iron_block|iron_door|iron_trapdoor|heavy_weighted_pressure_plate|anvil|chipped_anvil|damaged_anvil|grindstone|lantern|soul_lantern|brewing_stand|heavy_core)$/, MAP.metal],
  [/^(gold_block|raw_gold_block|bell|light_weighted_pressure_plate)$/, MAP.gold],
  [/^(diamond_block|beacon|prismarine_brick.*|dark_prismarine.*|conduit)$/, MAP.diamond], [/^prismarine/, MAP.cyan], [/^sea_lantern$/, MAP.quartz],
  [/^lapis_block$/, MAP.lapis], [/^emerald_block$/, MAP.emerald],
  [/^((?:\w+_)?grass_block|slime_block)$/, MAP.grass], [/^mycelium$/, MAP.purple], [/^(podzol|campfire|soul_campfire)$/, MAP.podzol],
  [/^(moss_block|moss_carpet)$/, MAP.green], [/^sculk/, MAP.black], [/^mud$/, 45], [/^(packed_mud|mud_brick.*)$/, 44], [/mangrove_roots/, MAP.podzol],
  [/^(dirt|coarse_dirt|rooted_dirt|dirt_path|farmland|jukebox|granite.*|polished_granite.*|brown_mushroom_block)$|^jungle_(planks|slab|stairs|fence|door|trapdoor)/, MAP.dirt],
  [/red_sand/, MAP.orange], [/sand(stone.*)?$|sandstone|^(birch_|stripped_birch_|end_stone|glowstone|bone_block|turtle_egg|scaffolding|ochre_froglight)/, MAP.sand],
  [/^clay$/, MAP.clay], [/^gravel$/, MAP.stone],
  [/quartz|^diorite|^polished_diorite|_diorite/, MAP.quartz], [/^calcite$/, 36], [/^pointed_dripstone|^dripstone_block/, 48],
  [/^(oxidized)_/, 56], [/^weathered_/, 55], [/^exposed_/, 44], [/copper/, MAP.orange],
  [/^cherry_leaves$/, MAP.pink], [/^cherry_/, 36], [/^pale_/, MAP.quartz],
  [/^acacia_|^stripped_acacia|^(carved_pumpkin|jack_o_lantern|pumpkin|honey_block|honeycomb_block)$/, MAP.orange],
  [/_leaves$|_sapling$|_roots$|vine|_fern|^fern$|_grass$|^(short_grass|grass|cactus|lily_pad|melon|wheat|carrots|potatoes|beetroots|sugar_cane|bamboo|sweet_berry_bush|azalea|flowering_azalea|hay_block)$|_tulip$|_stem$|orchid|daisy|dandelion|poppy|allium|bluet|cornflower|lily|rose|peony|lilac|sunflower|bush|_mushroom$|_coral/, (m) => (m[0] === 'hay_block' ? MAP.yellow : /_stem$/.test(m[0]) && !/pumpkin|melon/.test(m.input!) ? MAP.wood : MAP.plant)],
  [/^spruce_|^stripped_spruce/, MAP.podzol], [/^dark_oak_|^stripped_dark_oak/, MAP.brown], [/^mangrove_|^stripped_mangrove/, MAP.red], [/^bamboo_/, MAP.yellow], [/^brown_mushroom/, MAP.dirt],
  [/^soul_|^(command_block|note_block)$/, MAP.brown], [/^(repeating_)command_block$/, MAP.purple], [/^chain_command_block$/, MAP.green],
  [/^(netherrack|magma_block|.*nether_brick.*|nether_gold_ore|nether_quartz_ore|crimson_roots)$/, MAP.nether], [/^nether_wart(_block)?$|^shroomlight$|^red_mushroom_block$/, MAP.red],
  [/basalt|blackstone|obsidian|coal_block|netherite|ancient_debris|respawn_anchor/, MAP.black],
  [/^(brick|bricks|enchanting_table|resin).*/, MAP.red], [/^(cobweb|mushroom_stem)$/, MAP.wool],
  [/^tuff|^polished_tuff|^chiseled_tuff/, 43], [/^amethyst|^budding|_amethyst_/, MAP.purple], [/^target$/, MAP.quartz],
  [/(planks|log|wood|_door|_trapdoor|_fence|_fence_gate|_slab|_stairs|_sign|_shelf|_pressure_plate)$|^(chest|trapped_chest|barrel|crafting_table|bookshelf|chiseled_bookshelf|lectern|loom|composter|fletching_table|smithing_table|cartography_table|beehive|bee_nest|daylight_detector|decorated_pot)/,
    (m) => (/stone|brick|andesite|cobble/.test(m.input!) ? MAP.stone : /_banner$/.test(m.input!) ? MAP.wood : MAP.wood)],
  [/banner$/, MAP.wood],
];
function colourOf(name: string, solid: boolean): number {
  for (const [re, c] of RULES) { const m = name.match(re); if (m) return typeof c === 'number' ? c : c(m); }
  return solid ? MAP.stone : 0;
}
/** The colour of every block, by its id. */
export const MAP_COLOUR = new Uint8Array(BLOCKS.length);
for (const b of BLOCKS) MAP_COLOUR[b.id] = colourOf(b.name.replace(/^blockbound:/, ''), b.solid);
