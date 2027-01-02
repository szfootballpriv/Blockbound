import { copyResult } from './books';
import { TRIM_PATTERNS, trimTemplate } from './trims';
import { BOAT_WOODS, boatType } from '../mobs/crafts';
import { NEW_TERRACOTTA } from '../world/structureBlocks';
import { PAINTS } from '../world/colourBlocks';
import { TAGS, dyeable, getItem } from './items';
import { DYE_LIGHT } from '../world/beacon';
import { ALL_WOODS, NEW_WOODS } from '../world/buildingBlocks';
import { arrowItem } from './potions';
import { copyStack, fitsInBox, type ItemStack } from './Inventory';
import { FIREWORK_INK, type Burst } from './endItems';
import { BOX_COLOURS, boxName } from '../world/endBlocks';
import { isBundle } from './bundles';
import { BUNDLE_COLOURS, bundleName } from './handItems';
import { STEW_FLOWERS } from './stew';
import { MEAT_ANIMALS } from './wildMeat';
import { cleanEnchants, enchantment, type EnchantId } from './enchantments';

/** An ingredient is an item id or a tag (`#planks`). */
export type Ingredient = string;

export interface ShapedRecipe {
  kind: 'shaped';
  id: string;
  pattern: string[];
  key: Record<string, Ingredient>;
  result: ItemStack;
}

export interface ShapelessRecipe {
  kind: 'shapeless';
  id: string;
  ingredients: Ingredient[];
  result: ItemStack;
}

export type CraftingRecipe = ShapedRecipe | ShapelessRecipe;

export interface SmeltingRecipe {
  input: Ingredient;
  result: string;
  /** Experience (kept for parity; there is no experience system yet). */
  xp: number;
  /** Cooking time in ticks (vanilla 200). */
  time: number;
}

const ns = (id: string) => (id.startsWith('#') || id.includes(':') ? id : `blockbound:${id}`);

export function matches(ing: Ingredient, item: string): boolean {
  if (ing.startsWith('#')) return TAGS[ing.slice(1)]?.includes(item) ?? false;
  return ing === item;
}

export const CRAFTING: CraftingRecipe[] = [];

function shaped(id: string, pattern: string[], key: Record<string, string>, result: string, count = 1): void {
  const k: Record<string, string> = {};
  for (const [c, v] of Object.entries(key)) k[c] = ns(v);
  CRAFTING.push({ kind: 'shaped', id, pattern, key: k, result: { item: ns(result), count } });
}
function shapeless(id: string, ingredients: string[], result: string, count = 1): void {
  CRAFTING.push({ kind: 'shapeless', id, ingredients: ingredients.map(ns), result: { item: ns(result), count } });
}

for (const wood of ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak']) shapeless(`${wood}_planks`, [`#${wood}_logs`], `${wood}_planks`, 4);
shaped('stick', ['#', '#'], { '#': '#planks' }, 'stick', 4);
shaped('crafting_table', ['##', '##'], { '#': '#planks' }, 'crafting_table');
shaped('furnace', ['###', '# #', '###'], { '#': '#stone_tool_materials' }, 'furnace');
const TOOL_MATERIALS: [string, string][] = [['wooden', '#planks'], ['stone', '#stone_tool_materials'], ['copper', 'copper_ingot'], ['iron', 'iron_ingot'], ['golden', 'gold_ingot'], ['diamond', 'diamond']];
for (const [tier, mat] of TOOL_MATERIALS) {
  const key = { X: mat, '#': 'stick' };
  shaped(`${tier}_pickaxe`, ['XXX', ' # ', ' # '], key, `${tier}_pickaxe`);
  shaped(`${tier}_axe`, ['XX', 'X#', ' #'], key, `${tier}_axe`);
  shaped(`${tier}_shovel`, ['X', '#', '#'], key, `${tier}_shovel`);
  shaped(`${tier}_hoe`, ['XX', ' #', ' #'], key, `${tier}_hoe`);
  shaped(`${tier}_sword`, ['X', 'X', '#'], key, `${tier}_sword`);
}
shaped('shield', ['WoW', 'WWW', ' W '], { W: '#planks', o: 'iron_ingot' }, 'shield');
shaped('shears', [' #', '# '], { '#': 'iron_ingot' }, 'shears');
// Archery (vanilla bow and arrow recipes).
shaped('bow', [' #X', '# X', ' #X'], { '#': 'stick', X: 'string' }, 'bow');
shaped('tripwire_hook', ['I', 'S', '#'], { I: 'iron_ingot', S: 'stick', '#': '#planks' }, 'tripwire_hook', 2);
shaped('crossbow', ['#&#', '~$~', ' # '], { '#': 'stick', '&': 'iron_ingot', '~': 'string', $: 'tripwire_hook' }, 'crossbow');
// Snowballs pack into a block, and blocks spread into layers (vanilla snow_block, snow).
shaped('snow_block', ['##', '##'], { '#': 'snowball' }, 'snow_block');
shaped('snow', ['###'], { '#': 'snow_block' }, 'snow', 6);
shaped('stick_from_bamboo', ['#', '#'], { '#': 'bamboo' }, 'stick');
shaped('brush', ['X', '#', 'I'], { X: 'feather', '#': 'copper_ingot', I: 'stick' }, 'brush');
shaped('wolf_armor', ['X  ', 'XXX', 'X X'], { X: 'armadillo_scute' }, 'wolf_armor');
shaped('arrow', ['X', '#', 'Y'], { X: 'flint', '#': 'stick', Y: 'feather' }, 'arrow', 4);
shaped('bowl', ['# #', ' # '], { '#': '#planks' }, 'bowl', 4);
shapeless('bone_meal', ['bone'], 'bone_meal', 3);
shapeless('beetroot_soup', ['bowl', 'beetroot', 'beetroot', 'beetroot', 'beetroot', 'beetroot', 'beetroot'], 'beetroot_soup');
shapeless('mushroom_stew', ['bowl', '#mushrooms', '#mushrooms'], 'mushroom_stew');
// A small flower in it too, and it is a suspicious one; which flower it was, only the eater finds out.
Object.keys(STEW_FLOWERS).forEach((f, i) => { shapeless(`suspicious_stew_from_${f.slice(11)}`, ['bowl', '#mushrooms', '#mushrooms', f], 'suspicious_stew'); CRAFTING[CRAFTING.length - 1].result.data = i + 1; });
shaped('clay', ['##', '##'], { '#': 'clay_ball' }, 'clay');
shaped('bricks', ['##', '##'], { '#': 'brick' }, 'bricks');
shaped('sandstone', ['##', '##'], { '#': 'sand' }, 'sandstone');
shaped('red_sandstone', ['##', '##'], { '#': 'red_sand' }, 'red_sandstone');
shaped('torch', ['C', '#'], { C: '#coals', '#': 'stick' }, 'torch', 4);
shaped('bread', ['WWW'], { W: 'wheat' }, 'bread');
shaped('cookie', ['WCW'], { W: 'wheat', C: 'cocoa_beans' }, 'cookie', 8);
shaped('bucket', ['I I', ' I '], { I: 'iron_ingot' }, 'bucket');
// Armor (vanilla): leather, iron ingots, gold ingots or diamonds in the piece's shape. Chainmail has no recipe.
for (const [material, x] of [['leather', 'leather'], ['copper', 'copper_ingot'], ['iron', 'iron_ingot'], ['golden', 'gold_ingot'], ['diamond', 'diamond']] as const) {
  shaped(`${material}_helmet`, ['XXX', 'X X'], { X: x }, `${material}_helmet`);
  shaped(`${material}_chestplate`, ['X X', 'XXX', 'XXX'], { X: x }, `${material}_chestplate`);
  shaped(`${material}_leggings`, ['XXX', 'X X', 'X X'], { X: x }, `${material}_leggings`);
  shaped(`${material}_boots`, ['X X', 'X X'], { X: x }, `${material}_boots`);
}
shaped('turtle_helmet', ['XXX', 'X X'], { X: 'turtle_scute' }, 'turtle_helmet');
shaped('white_bed', ['WWW', '###'], { W: 'white_wool', '#': '#planks' }, 'white_bed');
shaped('stone_bricks', ['##', '##'], { '#': 'stone' }, 'stone_bricks', 4);
shapeless('mossy_cobblestone', ['cobblestone', 'vine'], 'mossy_cobblestone');
shapeless('mossy_stone_bricks', ['stone_bricks', 'vine'], 'mossy_stone_bricks');
shapeless('flint_and_steel', ['iron_ingot', 'flint'], 'flint_and_steel');

// Stage 5: doors (vanilla: six planks of one wood make three doors).
for (const wood of ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak', ...NEW_WOODS]) {
  shaped(`${wood}_door`, ['##', '##', '##'], { '#': `${wood}_planks` }, `${wood}_door`, 3);
  shaped(`${wood}_fence`, ['#/#', '#/#'], { '#': `${wood}_planks`, '/': 'stick' }, `${wood}_fence`, 3);
}
// Dyes from flowers and materials, and mixed dyes (vanilla dye recipes).
const DYE_SOURCES: [string, string, number][] = [
  ['black', 'wither_rose', 1], ['orange', 'torchflower', 1], ['cyan', 'pitcher_plant', 2], ['red', 'beetroot', 1], ['orange', 'open_eyeblossom', 1], ['gray', 'closed_eyeblossom', 1], ['pink', 'pink_petals', 1], ['pink', 'cactus_flower', 1], ['yellow', 'wildflowers', 1], ['yellow', 'sunflower', 2], ['yellow', 'golden_dandelion', 1],
  ['black', 'ink_sac', 1], ['white', 'bone_meal', 1], ['white', 'lily_of_the_valley', 1],
  ['orange', 'orange_tulip', 1],
  ['magenta', 'allium', 1], ['magenta', 'lilac', 2],
  ['light_blue', 'blue_orchid', 1],
  ['yellow', 'dandelion', 1],
  ['pink', 'pink_tulip', 1], ['pink', 'peony', 2],
  ['light_gray', 'azure_bluet', 1], ['light_gray', 'oxeye_daisy', 1], ['light_gray', 'white_tulip', 1],
  ['blue', 'lapis_lazuli', 1], ['blue', 'cornflower', 1],
  ['red', 'poppy', 1], ['red', 'red_tulip', 1], ['red', 'rose_bush', 2],
];
for (const [c, from, n] of DYE_SOURCES) shapeless(`${c}_dye_from_${from}`, [from], `${c}_dye`, n);
const DYE_MIXES: [string, string[]][] = [
  ['orange', ['red_dye', 'yellow_dye']],
  ['magenta', ['purple_dye', 'pink_dye']],
  ['magenta', ['blue_dye', 'red_dye', 'pink_dye']],
  ['magenta', ['blue_dye', 'red_dye', 'red_dye', 'white_dye']],
  ['light_blue', ['blue_dye', 'white_dye']],
  ['lime', ['green_dye', 'white_dye']],
  ['pink', ['red_dye', 'white_dye']],
  ['gray', ['black_dye', 'white_dye']],
  ['light_gray', ['gray_dye', 'white_dye']],
  ['light_gray', ['black_dye', 'white_dye', 'white_dye']],
  ['cyan', ['blue_dye', 'green_dye']],
  ['purple', ['blue_dye', 'red_dye']],
];
for (const [c, ings] of DYE_MIXES) shapeless(`${c}_dye_mix_${ings.length}_${ings[0]}`, ings, `${c}_dye`, ings.length);
// Stage 5 H: rabbit hide tans into leather; rabbit stew with either mushroom (vanilla rabbit_stew_from_*_mushroom).
shaped('leather_from_rabbit_hide', ['HH', 'HH'], { H: 'rabbit_hide' }, 'leather');
for (const m of ['brown', 'red', 'shelf']) shapeless(`rabbit_stew_from_${m}_mushroom`, ['baked_potato', 'cooked_rabbit', 'bowl', 'carrot', `${m}_mushroom`], 'rabbit_stew');
// Stage 5 K: beekeeping.
shaped('beehive', ['###', 'HHH', '###'], { '#': '#planks', H: 'honeycomb' }, 'beehive');
shaped('honeycomb_block', ['##', '##'], { '#': 'honeycomb' }, 'honeycomb_block');
shaped('glass_bottle', ['# #', ' # '], { '#': 'glass' }, 'glass_bottle', 3);
shapeless('sugar_from_honey', ['honey_bottle'], 'sugar', 3);
// Stage 5 I: hay, chests, nuggets, and what riding needs (saddle 1.21.6, lead 1.21.6, name tag 26.1).
shaped('hay_block', ['WWW', 'WWW', 'WWW'], { W: 'wheat' }, 'hay_block');
shapeless('wheat_from_hay_block', ['hay_block'], 'wheat', 9);
shaped('chest', ['###', '# #', '###'], { '#': '#planks' }, 'chest');
// Stage 5 L: villagers' work blocks.
shaped('barrel', ['PSP', 'P P', 'PSP'], { P: '#planks', S: '#wooden_slabs' }, 'barrel');
shaped('composter', ['# #', '# #', '###'], { '#': '#wooden_slabs' }, 'composter');
shaped('loom', ['XX', '##'], { X: 'string', '#': '#planks' }, 'loom');
shaped('fletching_table', ['XX', '##', '##'], { X: 'flint', '#': '#planks' }, 'fletching_table');
shaped('smithing_table', ['XX', '##', '##'], { X: 'iron_ingot', '#': '#planks' }, 'smithing_table');
shaped('smoker', [' # ', '#X#', ' # '], { '#': '#any_logs', X: 'furnace' }, 'smoker');
shaped('blast_furnace', ['III', 'IXI', '###'], { '#': 'smooth_stone', X: 'furnace', I: 'iron_ingot' }, 'blast_furnace');
shaped('cauldron', ['# #', '# #', '###'], { '#': 'iron_ingot' }, 'cauldron');
shaped('stonecutter', [' I ', '###'], { I: 'iron_ingot', '#': 'stone' }, 'stonecutter');
shaped('grindstone', ['I-I', '# #'], { I: 'stick', '-': 'stone_slab', '#': '#planks' }, 'grindstone');
for (const s of ['granite', 'diorite', 'andesite']) shaped(`polished_${s}`, ['##', '##'], { '#': s }, `polished_${s}`, 4);
shaped('glowstone', ['##', '##'], { '#': 'glowstone_dust' }, 'glowstone');
/** What a stonecutter cuts a block into (vanilla stonecutting recipes, for the stone there is): one for one, but two slabs. */
const BLACKSTONE_CUTS = ['polished_blackstone_slab', 'polished_blackstone_stairs', 'polished_blackstone_wall', 'chiseled_polished_blackstone', 'polished_blackstone_bricks', 'polished_blackstone_brick_slab', 'polished_blackstone_brick_stairs', 'polished_blackstone_brick_wall'];
/** Each of these is cut from the one before it, too. */
const DEEP_CUTS = [['cobbled_deepslate', 'cobbled_deepslate'], ['polished_deepslate', 'polished_deepslate'], ['deepslate_bricks', 'deepslate_brick'], ['deepslate_tiles', 'deepslate_tile']] as const;
const TUFF_CUTS = ['polished_tuff_slab', 'polished_tuff_stairs', 'polished_tuff_wall', 'tuff_bricks', 'tuff_brick_slab', 'tuff_brick_stairs', 'tuff_brick_wall', 'chiseled_tuff_bricks'];
/** How many of it come out of one block: a copper block was made of four times as much. */
export const cutCount = (item: string, from = ''): number => (item.endsWith('_slab') ? 2 : 1) * (/:(waxed_)?(copper_block|(exposed|weathered|oxidized)_copper)$/.test(from) ? 4 : 1);
export const STONECUTTING: Record<string, string[]> = Object.fromEntries(Object.entries({
  stone: ['stone_slab', 'stone_stairs', 'stone_bricks', 'stone_brick_slab', 'stone_brick_stairs', 'stone_brick_wall', 'chiseled_stone_bricks'], stone_bricks: ['stone_brick_slab', 'stone_brick_stairs', 'stone_brick_wall', 'chiseled_stone_bricks'],
  ...Object.fromEntries(['granite', 'diorite', 'andesite'].flatMap((s) => { const fine = [`polished_${s}_slab`, `polished_${s}_stairs`]; return [[s, [`${s}_slab`, `${s}_stairs`, `${s}_wall`, `polished_${s}`, ...fine]], [`polished_${s}`, fine]]; })),
  ...Object.fromEntries([['cobblestone', 'cobblestone'], ['mossy_cobblestone', 'mossy_cobblestone'], ['mossy_stone_bricks', 'mossy_stone_brick'], ['bricks', 'brick'], ['sandstone', 'sandstone'], ['red_sandstone', 'red_sandstone']].map(([from, s]) => [from, [`${s}_slab`, `${s}_stairs`, `${s}_wall`]])),
  nether_bricks: ['nether_brick_slab', 'nether_brick_stairs', 'nether_brick_wall', 'chiseled_nether_bricks'], red_nether_bricks: ['red_nether_brick_slab', 'red_nether_brick_stairs', 'red_nether_brick_wall'],
  blackstone: ['blackstone_slab', 'blackstone_stairs', 'blackstone_wall', 'polished_blackstone', ...BLACKSTONE_CUTS], polished_blackstone: BLACKSTONE_CUTS,
  polished_blackstone_bricks: ['polished_blackstone_brick_slab', 'polished_blackstone_brick_stairs', 'polished_blackstone_brick_wall'], basalt: ['polished_basalt'],
  quartz_block: ['quartz_slab', 'quartz_stairs', 'quartz_bricks', 'chiseled_quartz_block', 'quartz_pillar'], smooth_quartz: ['smooth_quartz_slab', 'smooth_quartz_stairs'],
  ...Object.fromEntries(DEEP_CUTS.map(([from], i) => [from, DEEP_CUTS.slice(i).flatMap(([b, base], k) => [...(k ? [b] : []), `${base}_slab`, `${base}_stairs`, `${base}_wall`]).concat(i < 1 ? ['chiseled_deepslate'] : [])])),
  ...Object.fromEntries(['sulfur', 'cinnabar', 'calcite'].flatMap((s) => {
    const fine = `polished_${s}`, brick = s === 'calcite' ? 'polished_calcite_brick' : `${s}_brick`, three = (b: string) => [`${b}_slab`, `${b}_stairs`, `${b}_wall`], bricks = [`${brick}s`, ...three(brick)];
    return [[s, [...three(s), fine, ...three(fine), ...bricks, s === 'calcite' ? 'calcite_pillar' : `chiseled_${s}`]], [fine, [...three(fine), ...bricks]], [`${brick}s`, three(brick)]];
  })),
  packed_ice: ['packed_ice_bricks', 'packed_ice_brick_slab', 'packed_ice_brick_stairs', 'packed_ice_brick_wall', 'chiseled_packed_ice'], packed_ice_bricks: ['packed_ice_brick_slab', 'packed_ice_brick_stairs', 'packed_ice_brick_wall', 'chiseled_packed_ice'],
  resin_bricks: ['chiseled_resin_bricks', 'resin_brick_slab', 'resin_brick_stairs', 'resin_brick_wall'],
  tuff: ['tuff_slab', 'tuff_stairs', 'tuff_wall', 'chiseled_tuff', ...TUFF_CUTS], polished_tuff: TUFF_CUTS, tuff_bricks: TUFF_CUTS.slice(4),
}).map(([k, v]) => [ns(k), v.map(ns)]));
// Stage 12: woods, swamp, pale garden and sea.
for (const w of ['cherry', 'pale_oak', 'mangrove', 'poplar']) shapeless(`${w}_planks`, [`#${w}_logs`], `${w}_planks`, 4);
shapeless('bamboo_block', Array<string>(9).fill('bamboo'), 'bamboo_block');
shapeless('bamboo_planks', ['#bamboo_blocks'], 'bamboo_planks', 2);
shaped('bamboo_mosaic', ['#', '#'], { '#': 'bamboo_slab' }, 'bamboo_mosaic');
shapeless('muddy_mangrove_roots', ['mud', 'mangrove_roots'], 'muddy_mangrove_roots');
shaped('pale_moss_carpet', ['##'], { '#': 'pale_moss_block' }, 'pale_moss_carpet', 3);
shaped('resin_block', ['###', '###', '###'], { '#': 'resin_clump' }, 'resin_block'); shapeless('resin_clump', ['resin_block'], 'resin_clump', 9);
shaped('resin_bricks', ['##', '##'], { '#': 'resin_brick' }, 'resin_bricks'); shaped('chiseled_resin_bricks', ['#', '#'], { '#': 'resin_brick_slab' }, 'chiseled_resin_bricks');
shaped('resin_brick_slab', ['###'], { '#': 'resin_bricks' }, 'resin_brick_slab', 6); shaped('resin_brick_stairs', ['#  ', '## ', '###'], { '#': 'resin_bricks' }, 'resin_brick_stairs', 4); shaped('resin_brick_wall', ['###', '###'], { '#': 'resin_bricks' }, 'resin_brick_wall', 6);
shaped('creaking_heart', ['L', 'R', 'L'], { L: 'pale_oak_log', R: 'resin_block' }, 'creaking_heart');
shaped('dried_kelp_block', ['###', '###', '###'], { '#': 'dried_kelp' }, 'dried_kelp_block'); shapeless('dried_kelp', ['dried_kelp_block'], 'dried_kelp', 9);
shaped('golden_dandelion', ['###', '#X#', '###'], { '#': 'gold_nugget', X: 'dandelion' }, 'golden_dandelion');
// Stage 12: what caves are made of.
for (const [base, item] of [['sulfur', 'sulfur'], ['polished_sulfur', 'polished_sulfur'], ['sulfur_brick', 'sulfur_bricks'], ['cinnabar', 'cinnabar'], ['polished_cinnabar', 'polished_cinnabar'], ['cinnabar_brick', 'cinnabar_bricks'], ['calcite', 'calcite'], ['polished_calcite', 'polished_calcite'],
  ['polished_calcite_brick', 'polished_calcite_bricks'], ['packed_ice_brick', 'packed_ice_bricks'], ['snow_brick', 'snow_bricks']]) {
  shaped(`${base}_slab`, ['###'], { '#': item }, `${base}_slab`, 6); shaped(`${base}_stairs`, ['#  ', '## ', '###'], { '#': item }, `${base}_stairs`, 4); shaped(`${base}_wall`, ['###', '###'], { '#': item }, `${base}_wall`, 6);
}
for (const [from, to] of [['sulfur', 'polished_sulfur'], ['polished_sulfur', 'sulfur_bricks'], ['cinnabar', 'polished_cinnabar'], ['polished_cinnabar', 'cinnabar_bricks'], ['calcite', 'polished_calcite'], ['polished_calcite', 'polished_calcite_bricks'], ['packed_ice', 'packed_ice_bricks'], ['snow_block', 'snow_bricks']]) shaped(to, ['##', '##'], { '#': from }, to, 4);
for (const [slab, to] of [['sulfur_slab', 'chiseled_sulfur'], ['cinnabar_slab', 'chiseled_cinnabar'], ['packed_ice_brick_slab', 'chiseled_packed_ice']]) shaped(to, ['#', '#'], { '#': slab }, to);
shaped('calcite_pillar', ['#', '#'], { '#': 'calcite' }, 'calcite_pillar', 2);
shaped('sulfur', ['##', '##'], { '#': 'sulfur_spike' }, 'sulfur');
shapeless('potent_sulfur', Array<string>(9).fill('sulfur'), 'potent_sulfur');
shaped('dripstone_block', ['##', '##'], { '#': 'pointed_dripstone' }, 'dripstone_block');
shaped('amethyst_block', ['##', '##'], { '#': 'amethyst_shard' }, 'amethyst_block');
shaped('tinted_glass', [' S ', 'SGS', ' S '], { S: 'amethyst_shard', G: 'glass' }, 'tinted_glass', 2);
shaped('calibrated_sculk_sensor', [' # ', '#X#'], { '#': 'amethyst_shard', X: 'sculk_sensor' }, 'calibrated_sculk_sensor');
shaped('moss_carpet', ['##'], { '#': 'moss_block' }, 'moss_carpet', 3);
shapeless('mossy_cobblestone_from_moss_block', ['cobblestone', 'moss_block'], 'mossy_cobblestone');
shapeless('mossy_stone_bricks_from_moss_block', ['stone_bricks', 'moss_block'], 'mossy_stone_bricks');
// Stage 7: books, enchanting, anvils and what brewing needs.
shapeless('book', ['paper', 'paper', 'paper', 'leather'], 'book');
shaped('bookshelf', ['###', 'XXX', '###'], { '#': '#planks', X: 'book' }, 'bookshelf');
shaped('enchanting_table', [' B ', 'D#D', '###'], { B: 'book', D: 'diamond', '#': 'obsidian' }, 'enchanting_table');
shaped('iron_block', ['###', '###', '###'], { '#': 'iron_ingot' }, 'iron_block');
shapeless('iron_ingot_from_iron_block', ['iron_block'], 'iron_ingot', 9);
shaped('anvil', ['III', ' i ', 'iii'], { I: 'iron_block', i: 'iron_ingot' }, 'anvil');
shaped('lectern', ['SSS', ' B ', ' S '], { S: '#wooden_slabs', B: 'bookshelf' }, 'lectern');

// Redstone (vanilla, all of the newest version's).
shaped('redstone_block', ['###', '###', '###'], { '#': 'redstone' }, 'redstone_block');
shapeless('redstone_from_redstone_block', ['redstone_block'], 'redstone', 9);
shaped('redstone_torch', ['X', '#'], { '#': 'stick', X: 'redstone' }, 'redstone_torch');
shaped('lever', ['X', '#'], { '#': 'cobblestone', X: 'stick' }, 'lever');
shaped('repeater', ['#X#', 'III'], { '#': 'redstone_torch', X: 'redstone', I: 'stone' }, 'repeater');
shaped('comparator', [' # ', '#X#', 'III'], { '#': 'redstone_torch', X: 'quartz', I: 'stone' }, 'comparator');
shaped('observer', ['###', 'RRQ', '###'], { '#': 'cobblestone', R: 'redstone', Q: 'quartz' }, 'observer');
shaped('target', [' R ', 'RHR', ' R '], { H: 'hay_block', R: 'redstone' }, 'target');
shaped('daylight_detector', ['GGG', 'QQQ', 'WWW'], { G: 'glass', Q: 'quartz', W: '#wooden_slabs' }, 'daylight_detector');
shaped('redstone_lamp', [' R ', 'RGR', ' R '], { R: 'redstone', G: 'glowstone' }, 'redstone_lamp');
shaped('note_block', ['###', '#X#', '###'], { '#': '#planks', X: 'redstone' }, 'note_block');
shaped('tnt', ['X#X', '#X#', 'X#X'], { '#': '#tnt_sand', X: 'gunpowder' }, 'tnt');
shaped('piston', ['TTT', '#X#', '#R#'], { T: '#planks', '#': 'cobblestone', X: 'iron_ingot', R: 'redstone' }, 'piston');
shaped('sticky_piston', ['S', 'P'], { S: 'slime_ball', P: 'piston' }, 'sticky_piston');
shaped('slime_block', ['###', '###', '###'], { '#': 'slime_ball' }, 'slime_block');
shapeless('slime_ball', ['slime_block'], 'slime_ball', 9);
shaped('honey_block', ['##', '##'], { '#': 'honey_bottle' }, 'honey_block');
shapeless('honey_bottle', ['honey_block', 'glass_bottle', 'glass_bottle', 'glass_bottle', 'glass_bottle'], 'honey_bottle', 4);
shaped('dispenser', ['###', '#X#', '#R#'], { '#': 'cobblestone', X: 'bow', R: 'redstone' }, 'dispenser');
shaped('dropper', ['###', '# #', '#R#'], { '#': 'cobblestone', R: 'redstone' }, 'dropper');
shaped('copper_chest', ['###', '#X#', '###'], { '#': 'copper_ingot', X: 'chest' }, 'copper_chest');
for (const a of ['', 'exposed_', 'weathered_', 'oxidized_']) for (const k of ['copper_chest', 'copper_golem_statue']) shapeless(`waxed_${a}${k}`, [`${a}${k}`, 'honeycomb'], `waxed_${a}${k}`);
shaped('hopper', ['I I', 'ICI', ' I '], { I: 'iron_ingot', C: 'chest' }, 'hopper');
shapeless('trapped_chest', ['chest', 'tripwire_hook'], 'trapped_chest');
shaped('iron_door', ['##', '##', '##'], { '#': 'iron_ingot' }, 'iron_door', 3);
shaped('iron_trapdoor', ['##', '##'], { '#': 'iron_ingot' }, 'iron_trapdoor');
shaped('rail', ['X X', 'X#X', 'X X'], { '#': 'stick', X: 'iron_ingot' }, 'rail', 16);
shaped('powered_rail', ['X X', 'X#X', 'XRX'], { '#': 'stick', X: 'gold_ingot', R: 'redstone' }, 'powered_rail', 6);
shaped('detector_rail', ['X X', 'X#X', 'XRX'], { '#': 'stone_pressure_plate', X: 'iron_ingot', R: 'redstone' }, 'detector_rail', 6);
shaped('activator_rail', ['XSX', 'X#X', 'XSX'], { '#': 'redstone_torch', S: 'stick', X: 'iron_ingot' }, 'activator_rail', 6);
shaped('minecart', ['# #', '###'], { '#': 'iron_ingot' }, 'minecart');
for (const cargo of ['chest', 'furnace', 'tnt', 'hopper']) shapeless(`${cargo}_minecart`, [cargo, 'minecart'], `${cargo}_minecart`);
shaped('brewing_stand', [' B ', '###'], { B: 'blaze_rod', '#': '#stone_tool_materials' }, 'brewing_stand');
shapeless('blaze_powder', ['blaze_rod'], 'blaze_powder', 2);
shapeless('magma_cream', ['blaze_powder', 'slime_ball'], 'magma_cream');
shapeless('fermented_spider_eye', ['spider_eye', 'brown_mushroom', 'sugar'], 'fermented_spider_eye');
shaped('glistering_melon_slice', ['###', '#X#', '###'], { '#': 'gold_nugget', X: 'melon_slice' }, 'glistering_melon_slice');
shapeless('melon', Array(9).fill('melon_slice'), 'melon');
shapeless('sugar', ['sugar_cane'], 'sugar');
shaped('paper', ['###'], { '#': 'sugar_cane' }, 'paper', 3);
for (const [nugget, ingot] of [['iron_nugget', 'iron_ingot'], ['gold_nugget', 'gold_ingot'], ['copper_nugget', 'copper_ingot']]) {
  shapeless(nugget, [ingot], nugget, 9);
  shaped(`${ingot}_from_nuggets`, ['###', '###', '###'], { '#': nugget }, ingot);
}
shaped('golden_carrot', ['###', '#X#', '###'], { '#': 'gold_nugget', X: 'carrot' }, 'golden_carrot');
shaped('golden_apple', ['###', '#X#', '###'], { '#': 'gold_ingot', X: 'apple' }, 'golden_apple');
shaped('saddle', [' X ', 'X#X'], { X: 'leather', '#': 'iron_ingot' }, 'saddle');
shaped('leather_horse_armor', ['X X', 'XXX', 'X X'], { X: 'leather' }, 'leather_horse_armor');
shaped('lead', ['~~ ', '~~ ', '  ~'], { '~': 'string' }, 'lead', 2);
shaped('painting', ['###', '#X#', '###'], { '#': 'stick', X: '#wool' }, 'painting');
shaped('item_frame', ['###', '#X#', '###'], { '#': 'stick', X: 'leather' }, 'item_frame');
shapeless('glow_item_frame', ['item_frame', 'glow_ink_sac'], 'glow_item_frame');
shaped('armor_stand', ['///', ' / ', '/_/'], { '/': 'stick', _: 'smooth_stone_slab' }, 'armor_stand');
shapeless('name_tag', ['paper', '#metal_nuggets'], 'name_tag');
// Dyeing wool (vanilla 1.20+: one dye and one wool of another colour).
for (const c of ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black']) {
  shapeless(`dye_${c}_wool`, [`${c}_dye`, '#wool'], `${c}_wool`);
  shaped(`${c}_carpet`, ['##'], { '#': `${c}_wool` }, `${c}_carpet`, 3);
  shapeless(`dye_${c}_carpet`, [`${c}_dye`, '#carpets'], `${c}_carpet`);
  shaped(`${c}_wool_slab`, ['###'], { '#': `${c}_wool` }, `${c}_wool_slab`, 6);
  shaped(`${c}_wool_stairs`, ['#  ', '## ', '###'], { '#': `${c}_wool` }, `${c}_wool_stairs`, 4);
  shaped(`${c}_cushion`, ['###'], { '#': `${c}_wool_slab` }, `${c}_cushion`);
  shapeless(`dye_${c}_cushion`, [`${c}_dye`, '#cushions'], `${c}_cushion`);
  shapeless(`dye_${c}_wool_slab`, [`${c}_dye`, '#wool_slabs'], `${c}_wool_slab`);
  shapeless(`dye_${c}_wool_stairs`, [`${c}_dye`, '#wool_stairs'], `${c}_wool_stairs`);
}

// Stage 8: what the Nether is built of. (Stage 8.5: and the same shapes of the overworld's woods and stones.)
const OVERWORLD = ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak', ...NEW_WOODS, 'bamboo_mosaic'];
const STONE_FAMILIES = [['stone', 'stone', 0], ['cobblestone', 'cobblestone', 1], ['mossy_cobblestone', 'mossy_cobblestone', 1], ['stone_brick', 'stone_bricks', 1], ['mossy_stone_brick', 'mossy_stone_bricks', 1], ['brick', 'bricks', 1], ['sandstone', 'sandstone', 1], ['red_sandstone', 'red_sandstone', 1],
  ...['granite', 'diorite', 'andesite'].flatMap((s) => [[s, s, 1], [`polished_${s}`, `polished_${s}`, 0]] as const)] as readonly (readonly [string, string, number])[];
for (const wood of ALL_WOODS) {
  const nether = wood === 'crimson' || wood === 'warped', [trunk, bark] = nether ? ['stem', 'hyphae'] : wood === 'bamboo' ? ['block', ''] : ['log', 'wood'];
  if (bark) shaped(`${wood}_${bark}`, ['##', '##'], { '#': `${wood}_${trunk}` }, `${wood}_${bark}`, 3);
  if (bark) shaped(`stripped_${wood}_${bark}`, ['##', '##'], { '#': `stripped_${wood}_${trunk}` }, `stripped_${wood}_${bark}`, 3);
  shaped(`${wood}_sign`, ['###', '###', ' X '], { '#': `${wood}_planks`, X: 'stick' }, `${wood}_sign`, 3);
  shaped(`${wood}_hanging_sign`, ['X X', '###', '###'], { '#': `stripped_${wood}_${trunk}`, X: 'iron_chain' }, `${wood}_hanging_sign`, 6);
  shaped(`${wood}_shelf`, ['###', '   ', '###'], { '#': `stripped_${wood}_${trunk}` }, `${wood}_shelf`, 6);
  const p = { '#': `${wood}_planks` };
  if (nether) {
    shapeless(`${wood}_planks`, [`#${wood}_stems`], `${wood}_planks`, 4);
    shaped(`${wood}_door`, ['##', '##', '##'], p, `${wood}_door`, 3);
    shaped(`${wood}_fence`, ['#/#', '#/#'], { ...p, '/': 'stick' }, `${wood}_fence`, 3);
  }
  shaped(`${wood}_fence_gate`, ['/#/', '/#/'], { ...p, '/': 'stick' }, `${wood}_fence_gate`);
  shaped(`${wood}_trapdoor`, ['###', '###'], p, `${wood}_trapdoor`, 2);
  shapeless(`${wood}_button`, [`${wood}_planks`], `${wood}_button`);
  shaped(`${wood}_pressure_plate`, ['##'], p, `${wood}_pressure_plate`);
}
shapeless('stone_button', ['stone'], 'stone_button');
shaped('stone_pressure_plate', ['##'], { '#': 'stone' }, 'stone_pressure_plate');
shaped('light_weighted_pressure_plate', ['##'], { '#': 'gold_ingot' }, 'light_weighted_pressure_plate');
shaped('heavy_weighted_pressure_plate', ['##'], { '#': 'iron_ingot' }, 'heavy_weighted_pressure_plate');
shaped('chiseled_stone_bricks', ['#', '#'], { '#': 'stone_brick_slab' }, 'chiseled_stone_bricks');
shapeless('polished_blackstone_button', ['polished_blackstone'], 'polished_blackstone_button');
shaped('polished_blackstone_pressure_plate', ['##'], { '#': 'polished_blackstone' }, 'polished_blackstone_pressure_plate');
for (const [base, block, wall] of [['nether_brick', 'nether_bricks', 1], ['red_nether_brick', 'red_nether_bricks', 1], ['blackstone', 'blackstone', 1], ['polished_blackstone', 'polished_blackstone', 1],
  ...STONE_FAMILIES, ...OVERWORLD.map((w) => [w, w === 'bamboo_mosaic' ? w : `${w}_planks`, 0] as const),
  ...DEEP_CUTS.map(([block, base]) => [base, block, 1] as const), ['tuff', 'tuff', 1], ['polished_tuff', 'polished_tuff', 1], ['tuff_brick', 'tuff_bricks', 1],
  ['polished_blackstone_brick', 'polished_blackstone_bricks', 1], ['quartz', 'quartz_block', 0], ['smooth_quartz', 'smooth_quartz', 0], ['crimson', 'crimson_planks', 0], ['warped', 'warped_planks', 0]] as const) {
  // (Of sandstone and quartz the chiselled and the cut ones do as well.)
  shaped(`${base}_slab`, ['###'], { '#': /^(quartz|(red_)?sandstone)$/.test(base) ? `#${base}_for_slabs` : block }, `${base}_slab`, 6);
  shaped(`${base}_stairs`, ['#  ', '## ', '###'], { '#': /^(quartz|(red_)?sandstone)$/.test(base) ? `#${base}_for_slabs` : block }, `${base}_stairs`, 4);
  if (wall) shaped(`${base}_wall`, ['###', '###'], { '#': block }, `${base}_wall`, 6);
}
for (const [from, to] of [['blackstone', 'polished_blackstone'], ['polished_blackstone', 'polished_blackstone_bricks'], ['basalt', 'polished_basalt'], ['quartz_block', 'quartz_bricks'],
  ['cobbled_deepslate', 'polished_deepslate'], ['polished_deepslate', 'deepslate_bricks'], ['deepslate_bricks', 'deepslate_tiles'], ['tuff', 'polished_tuff'], ['polished_tuff', 'tuff_bricks']]) shaped(to, ['##', '##'], { '#': from }, to, 4);
for (const [slab, to] of [['polished_blackstone_slab', 'chiseled_polished_blackstone'], ['nether_brick_slab', 'chiseled_nether_bricks'], ['quartz_slab', 'chiseled_quartz_block'],
  ['cobbled_deepslate_slab', 'chiseled_deepslate'], ['tuff_slab', 'chiseled_tuff'], ['tuff_brick_slab', 'chiseled_tuff_bricks']]) shaped(to, ['#', '#'], { '#': slab }, to);
shaped('nether_bricks', ['NN', 'NN'], { N: 'nether_brick' }, 'nether_bricks');
shaped('red_nether_bricks', ['NW', 'WN'], { N: 'nether_brick', W: 'nether_wart' }, 'red_nether_bricks');
shaped('nether_brick_fence', ['#-#', '#-#'], { '#': 'nether_bricks', '-': 'nether_brick' }, 'nether_brick_fence', 6);
shaped('quartz_block', ['##', '##'], { '#': 'quartz' }, 'quartz_block');
shaped('quartz_pillar', ['#', '#'], { '#': 'quartz_block' }, 'quartz_pillar', 2);
shaped('nether_wart_block', ['###', '###', '###'], { '#': 'nether_wart' }, 'nether_wart_block');
shaped('magma_block', ['##', '##'], { '#': 'magma_cream' }, 'magma_block');
for (const [whole, part] of [['gold_block', 'gold_ingot'], ['netherite_block', 'netherite_ingot'], ['bone_block', 'bone_meal']]) {
  shaped(whole, ['###', '###', '###'], { '#': part }, whole);
  shapeless(`${part}_from_${whole}`, [whole], part, 9);
}
shaped('respawn_anchor', ['OOO', 'GGG', 'OOO'], { O: 'crying_obsidian', G: 'glowstone' }, 'respawn_anchor');
shaped('soul_torch', ['C', '/', 'S'], { C: '#coals', '/': 'stick', S: '#soul_fire_base' }, 'soul_torch', 4);
shapeless('fire_charge', ['gunpowder', 'blaze_powder', '#coals'], 'fire_charge', 3);
shaped('carrot_on_a_stick', ['# ', ' X'], { '#': 'fishing_rod', X: 'carrot' }, 'carrot_on_a_stick');
shaped('bundle', ['-', '#'], { '-': 'string', '#': 'leather' }, 'bundle');
for (const c of BUNDLE_COLOURS) if (c) shapeless(bundleName(c), ['#bundles', `${c}_dye`], bundleName(c));
shaped('spyglass', ['#', 'X', 'X'], { '#': 'amethyst_shard', X: 'copper_ingot' }, 'spyglass');
shapeless('writable_book', ['book', 'ink_sac', 'feather'], 'writable_book');
shapeless('creeper_banner_pattern', ['paper', 'creeper_head'], 'creeper_banner_pattern');
shapeless('mojang_banner_pattern', ['paper', 'enchanted_golden_apple'], 'mojang_banner_pattern');
shaped('warped_fungus_on_a_stick', ['# ', ' X'], { '#': 'fishing_rod', X: 'warped_fungus' }, 'warped_fungus_on_a_stick');
shapeless('netherite_ingot', [...Array(4).fill('netherite_scrap'), ...Array(4).fill('gold_ingot')], 'netherite_ingot');
shaped('netherite_upgrade_smithing_template', ['#S#', '#C#', '###'], { '#': 'diamond', S: 'netherite_upgrade_smithing_template', C: 'netherrack' }, 'netherite_upgrade_smithing_template', 2);

// Stage 8.5: lanterns, chains, campfires, lodestones, pumpkins, banners and their like.
for (const w of BOAT_WOODS) {
  shaped(boatType(w, false), ['# #', '###'], { '#': `${w}_planks` }, boatType(w, false));
  shapeless(boatType(w, true), ['chest', boatType(w, false)], boatType(w, true));
}
// The three watercraft (this game's own): an engine is a furnace with redstone behind it.
shaped('motor_boat', ['  F', 'IRI', 'III'], { F: 'furnace', R: 'redstone', I: 'iron_ingot' }, 'motor_boat');
shaped('expedition_boat', ['LCL', 'IFI', 'BBB'], { L: 'lantern', C: 'chest', I: 'iron_ingot', F: 'furnace', B: 'iron_block' }, 'expedition_boat');
shaped('submarine', ['GGG', 'IRI', 'BFB'], { G: 'glass', I: 'iron_ingot', R: 'redstone', B: 'iron_block', F: 'furnace' }, 'submarine');
shaped('lantern', ['XXX', 'X#X', 'XXX'], { X: 'iron_nugget', '#': 'torch' }, 'lantern');
shaped('soul_lantern', ['XXX', 'X#X', 'XXX'], { X: 'iron_nugget', '#': 'soul_torch' }, 'soul_lantern');
shaped('iron_chain', ['N', 'I', 'N'], { N: 'iron_nugget', I: 'iron_ingot' }, 'iron_chain');
shaped('campfire', [' S ', 'SCS', 'LLL'], { S: 'stick', C: '#coals', L: '#any_logs' }, 'campfire');
shaped('soul_campfire', [' S ', 'S#S', 'LLL'], { S: 'stick', '#': '#soul_fire_base', L: '#any_logs' }, 'soul_campfire');
shaped('lodestone', ['SSS', 'S#S', 'SSS'], { S: 'chiseled_stone_bricks', '#': 'iron_ingot' }, 'lodestone');
shaped('compass', [' # ', '#X#', ' # '], { '#': 'iron_ingot', X: 'redstone' }, 'compass');
shaped('clock', [' # ', '#X#', ' # '], { '#': 'gold_ingot', X: 'redstone' }, 'clock');
shaped('fishing_rod', ['  #', ' #X', '# X'], { '#': 'stick', X: 'string' }, 'fishing_rod');
shaped('spectral_arrow', [' # ', '#X#', ' # '], { '#': 'glowstone_dust', X: 'arrow' }, 'spectral_arrow', 2);
for (const [tier, of] of [['wooden', '#planks'], ['stone', '#stone_tool_materials'], ['copper', 'copper_ingot'], ['iron', 'iron_ingot'], ['golden', 'gold_ingot'], ['diamond', 'diamond']]) shaped(`${tier}_spear`, ['  X', ' # ', '#  '], { X: of, '#': 'stick' }, `${tier}_spear`);
for (const [pattern, { copy }] of Object.entries(TRIM_PATTERNS)) { const t = trimTemplate(pattern).slice(11); shaped(t, ['#S#', '#C#', '###'], { '#': 'diamond', S: t, C: pattern === 'bolt' ? '#copper_blocks' : copy }, t, 2); }
for (const [pattern, of] of [['flower', 'oxeye_daisy'], ['skull', 'wither_skeleton_skull'], ['bordure_indented', 'vine'], ['field_masoned', 'bricks']]) shapeless(`${pattern}_banner_pattern`, ['paper', of], `${pattern}_banner_pattern`);
shaped('jukebox', ['###', '#X#', '###'], { '#': '#planks', X: 'diamond' }, 'jukebox');
shaped('raw_gold_block', ['###', '###', '###'], { '#': 'raw_gold' }, 'raw_gold_block');
shapeless('raw_gold', ['raw_gold_block'], 'raw_gold', 9);
for (const m of ['iron', 'copper']) {
  shaped(`raw_${m}_block`, ['###', '###', '###'], { '#': `raw_${m}` }, `raw_${m}_block`);
  shapeless(`raw_${m}`, [`raw_${m}_block`], `raw_${m}`, 9);
}
shaped('jack_o_lantern', ['A', 'B'], { A: 'carved_pumpkin', B: 'torch' }, 'jack_o_lantern');
shapeless('pumpkin_pie', ['pumpkin', 'sugar', '#eggs'], 'pumpkin_pie');
shapeless('pumpkin_seeds', ['pumpkin'], 'pumpkin_seeds', 4);
shapeless('melon_seeds', ['melon_slice'], 'melon_seeds');
shaped('dried_ghast', ['###', '#X#', '###'], { '#': 'ghast_tear', X: 'soul_sand' }, 'dried_ghast');
const DYES = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
for (const c of DYES) shaped(`${c}_banner`, ['###', '###', ' | '], { '#': `${c}_wool`, '|': 'stick' }, `${c}_banner`);
for (const c of DYES) {
  shaped(`${c}_harness`, ['LLL', 'G#G'], { L: 'leather', G: 'glass', '#': `${c}_wool` }, `${c}_harness`);
  shapeless(`dye_${c}_harness`, [`${c}_dye`, '#harnesses'], `${c}_harness`);
}

export const SMELTING: SmeltingRecipe[] = [];
function smelt(input: string, result: string, xp: number): void {
  SMELTING.push({ input: ns(input), result: ns(result), xp, time: 200 });
}
smelt('raw_iron', 'iron_ingot', 0.7);
smelt('raw_gold', 'gold_ingot', 1);
smelt('raw_copper', 'copper_ingot', 0.7);
smelt('sand', 'glass', 0.1);
smelt('red_sand', 'glass', 0.1);
smelt('cobblestone', 'stone', 0.1);
smelt('clay_ball', 'brick', 0.3);
smelt('porkchop', 'cooked_porkchop', 0.35);
smelt('beef', 'cooked_beef', 0.35);
smelt('mutton', 'cooked_mutton', 0.35);
smelt('chicken', 'cooked_chicken', 0.35);
smelt('rabbit', 'cooked_rabbit', 0.35);
for (const a of MEAT_ANIMALS) smelt(`${a}_meat`, `cooked_${a}_meat`, 0.35);
smelt('cod', 'cooked_cod', 0.35);
smelt('salmon', 'cooked_salmon', 0.35);
smelt('clay', 'terracotta', 0.35);
smelt('#logs', 'charcoal', 0.15);
smelt('potato', 'baked_potato', 0.35);
smelt('cactus', 'green_dye', 1);
smelt('kelp', 'dried_kelp', 0.1);
smelt('sea_pickle', 'lime_dye', 0.1);
smelt('resin_clump', 'resin_brick', 0.1);
smelt('#leaves', 'leaf_litter', 0.1);
smelt('netherrack', 'nether_brick', 0.1);
smelt('stone_bricks', 'cracked_stone_bricks', 0.1);
smelt('nether_bricks', 'cracked_nether_bricks', 0.1);
smelt('polished_blackstone_bricks', 'cracked_polished_blackstone_bricks', 0.1);
smelt('basalt', 'smooth_basalt', 0.1);
smelt('quartz_block', 'smooth_quartz', 0.1);
smelt('nether_quartz_ore', 'quartz', 0.2);
smelt('nether_gold_ore', 'gold_ingot', 1);
smelt('ancient_debris', 'netherite_scrap', 2);
// Stage 8.6: the deep. (An ore taken whole with Silk Touch melts too, vanilla.)
smelt('cobbled_deepslate', 'deepslate', 0.1);
smelt('deepslate_bricks', 'cracked_deepslate_bricks', 0.1);
smelt('deepslate_tiles', 'cracked_deepslate_tiles', 0.1);
for (const [ore, item, xp] of [['coal', 'coal', 0.1], ['iron', 'iron_ingot', 0.7], ['copper', 'copper_ingot', 0.7], ['gold', 'gold_ingot', 1], ['redstone', 'redstone', 0.7], ['lapis', 'lapis_lazuli', 0.2], ['diamond', 'diamond', 1], ['emerald', 'emerald', 1]] as const) {
  smelt(`${ore}_ore`, item, xp);
  smelt(`deepslate_${ore}_ore`, item, xp);
}
// Iron and golden gear melts down to a nugget (vanilla *_nugget_from_smelting).
for (const [prefix, nugget, more] of [['iron', 'iron_nugget', 'chainmail'], ['golden', 'gold_nugget', null], ['copper', 'copper_nugget', null]] as const) {
  for (const t of ['pickaxe', 'shovel', 'axe', 'sword', 'hoe', 'helmet', 'chestplate', 'leggings', 'boots']) smelt(`${prefix}_${t}`, nugget, 0.1);
  if (more) for (const t of ['helmet', 'chestplate', 'leggings', 'boots']) smelt(`${more}_${t}`, nugget, 0.1);
  smelt(`${prefix}_horse_armor`, nugget, 0.1);
  smelt(`${prefix}_nautilus_armor`, nugget, 0.1);
}

// Validate every referenced item at startup so a typo fails loudly in tests.
for (const r of CRAFTING) {
  const ings = r.kind === 'shaped' ? Object.values(r.key) : r.ingredients;
  for (const i of [...ings, r.result.item]) if (!i.startsWith('#') && !getItem(i)) throw new Error(`Recipe ${r.id}: unknown item ${i}`);
}
for (const r of SMELTING) for (const i of [r.input, r.result]) if (!i.startsWith('#') && !getItem(i)) throw new Error(`Smelting: unknown item ${i}`);

/**
 * Find the recipe for a crafting grid (`size` 2 or 3, row-major). Shaped
 * recipes may sit anywhere in the grid and may be mirrored, like vanilla.
 */
export function findCraftingRecipe(grid: (ItemStack | null)[], size: number): CraftingRecipe | null {
  let minX = size, minY = size, maxX = -1, maxY = -1;
  const filled: string[] = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = grid[y * size + x];
    if (!s) continue;
    filled.push(s.item);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  if (filled.length === 0) return null;
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const at = (x: number, y: number) => grid[(minY + y) * size + minX + x];
  for (const r of CRAFTING) {
    if (r.kind === 'shapeless') {
      if (r.ingredients.length === filled.length && shapelessMatch(r.ingredients, filled)) return r;
      continue;
    }
    const pw = Math.max(...r.pattern.map((row) => row.length)), ph = r.pattern.length;
    if (pw !== w || ph !== h || pw > size || ph > size) continue;
    for (const mirror of [false, true]) {
      let ok = true;
      for (let y = 0; y < h && ok; y++) for (let x = 0; x < w && ok; x++) {
        const c = r.pattern[y][mirror ? w - 1 - x : x] ?? ' ';
        const s = at(x, y);
        if (c === ' ') ok = !s;
        else ok = !!s && matches(r.key[c], s.item);
      }
      if (ok) return r;
    }
  }
  return null;
}

/** Can each ingredient be matched to a distinct item? (backtracking; grids are tiny) */
function shapelessMatch(ings: Ingredient[], items: string[]): boolean {
  const used = new Array(items.length).fill(false);
  const go = (i: number): boolean => {
    if (i === ings.length) return true;
    for (let j = 0; j < items.length; j++) {
      if (used[j] || !matches(ings[i], items[j])) continue;
      used[j] = true;
      if (go(i + 1)) return true;
      used[j] = false;
    }
    return false;
  };
  return go(0);
}

/**
 * Tool repair (vanilla RepairItemRecipe): exactly two damageable items of
 * the same kind, anywhere in the grid, make one with their remaining
 * durability added together plus a 5% bonus of the maximum.
 */
export function repairResult(grid: (ItemStack | null)[]): ItemStack | null {
  const filled = grid.filter((s): s is ItemStack => !!s);
  if (filled.length !== 2) return null;
  const [a, b] = filled;
  const def = getItem(a.item);
  if (a.item !== b.item || !def || def.maxDamage <= 0 || def.maxStack !== 1 || a.count !== 1 || b.count !== 1) return null;
  const max = def.maxDamage;
  const remaining = (max - (a.damage ?? 0)) + (max - (b.damage ?? 0)) + Math.floor((max * 5) / 100);
  const damage = Math.max(0, max - remaining);
  // vanilla RepairItemRecipe: enchantments are lost, but curses stay.
  const ench = cleanEnchants(Object.fromEntries(Object.entries({ ...a.ench, ...b.ench }).filter(([e]) => enchantment(e as EnchantId).curse)));
  return { item: a.item, count: 1, ...(damage > 0 ? { damage } : {}), ...(ench ? { ench } : {}) };
}

/** Copies of a map, one for each empty one laid by it (vanilla MapCloningRecipe); eight sheets of paper around one make it bigger (vanilla MapExtendingRecipe). */
function mapResult(grid: (ItemStack | null)[]): ItemStack | null {
  const all = grid.filter((s): s is ItemStack => !!s), map = all.find((s) => s.map);
  if (!map || map.map!.turn || all.length < 2) return null;
  const rest = all.filter((s) => s !== map);
  if (rest.every((s) => s.item === 'blockbound:map')) return { ...copyStack(map, rest.length + 1) };
  if (grid.length === 9 && grid[4] === map && rest.length === 8 && rest.every((s) => s.item === 'blockbound:paper') && !map.map!.kind) return { ...copyStack(map, 1), map: { ...map.map!, turn: 'grow' } };
  return null;
}

/** Dyes in a grid, as the colours of a firework. */
const inksOf = (all: ItemStack[]): number[] => all.filter((s) => s.item.endsWith('_dye')).map((s) => FIREWORK_INK[s.item.slice(11, -4)]);
/** Rockets, their stars, and the colours stars fade to (vanilla FireworkRocketRecipe, FireworkStarRecipe, FireworkStarFadeRecipe). */
function fireworkResult(grid: (ItemStack | null)[]): ItemStack | null {
  const all = grid.filter((s): s is ItemStack => !!s), of = (item: string) => all.filter((s) => s.item === `blockbound:${item}`), powder = of('gunpowder').length, stars = of('firework_star');
  if (of('paper').length === 1 && powder >= 1 && powder <= 3 && 1 + powder + stars.length === all.length) {
    const lit = stars.flatMap((s) => (s.star ? [s.star] : []));
    return { item: 'blockbound:firework_rocket', count: 3, ...(powder > 1 || lit.length ? { rocket: { flight: powder, ...(lit.length ? { stars: lit } : {}) } } : {}) };
  }
  const colours = inksOf(all);
  if (stars.length === 1 && colours.length && colours.length + 1 === all.length) return stars[0].star ? { ...copyStack(stars[0], 1), star: { ...stars[0].star, fades: colours } } : null;
  if (powder !== 1 || !colours.length) return null;
  const shapes = all.flatMap((s): Burst[] => (s.item === 'blockbound:fire_charge' ? ['large_ball'] : s.item === 'blockbound:feather' ? ['burst'] : s.item === 'blockbound:gold_nugget' ? ['star'] : /_(skull|head)$/.test(s.item) ? ['creeper'] : []));
  const trail = of('diamond').length, twinkle = of('glowstone_dust').length;
  if (shapes.length > 1 || trail > 1 || twinkle > 1 || 1 + colours.length + shapes.length + trail + twinkle !== all.length) return null;
  return { item: 'blockbound:firework_star', count: 1, star: { shape: shapes[0] ?? 'small_ball', colours, ...(trail ? { trail: true as const } : {}), ...(twinkle ? { twinkle: true as const } : {}) } };
}

/** Eight arrows round a lingering potion take it up (vanilla crafting_imbue). */
function dippedResult(grid: (ItemStack | null)[]): ItemStack | null {
  const at = grid.length === 9 ? getItem(grid[4]?.item ?? '') : undefined;
  return at?.lingers && at.potion && grid.every((s, i) => i === 4 || s?.item === 'blockbound:arrow') ? { item: arrowItem(at.potion), count: 8 } : null;
}

/** Leather, a horse's of leather too, and a wolf's armor in the colour dyes make together, over the one it has (vanilla DyedItemColor.applyDyes). */
function dyedResult(grid: (ItemStack | null)[]): ItemStack | null {
  const all = grid.filter((s): s is ItemStack => !!s), worn = all.filter((s) => dyeable(s.item)), dyes = all.filter((s) => s.item.endsWith('_dye'));
  if (worn.length !== 1 || !dyes.length || dyes.length + 1 !== all.length) return null;
  return { ...copyStack(worn[0], 1), dye: mixDyes(worn[0].dye, dyes.map((s) => DYE_LIGHT[s.item.slice('blockbound:'.length, -'_dye'.length)])) };
}
export function mixDyes(has: number | undefined, dyes: readonly number[]): number {
  const all = has === undefined ? dyes : [has, ...dyes], sum = [0, 0, 0];
  let most = 0;
  for (const c of all) { const rgb = [c >> 16, c >> 8 & 255, c & 255]; most += Math.max(...rgb); rgb.forEach((v, i) => { sum[i] += v; }); }
  const mean = sum.map((v) => Math.floor(v / all.length)), bright = most / all.length, top = Math.max(...mean);
  const [r, g, b] = mean.map((v) => Math.floor(v * bright / top));
  return r << 16 | g << 8 | b;
}

/** What a crafting grid makes: a recipe's result, or a repaired tool. */
export function craftingResult(grid: (ItemStack | null)[], size: number): ItemStack | null {
  const maps = mapResult(grid);
  if (maps) return maps;
  const bang = fireworkResult(grid) ?? copyResult(grid);
  if (bang) return bang;
  const dipped = dippedResult(grid) ?? dyedResult(grid);
  if (dipped) return dipped;
  const r = findCraftingRecipe(grid, size);
  // A decorated pot shows what it was made of: back, left, right and front (vanilla DecoratedPotRecipe).
  if (r?.result.item === 'blockbound:decorated_pot') {
    const sherds = grid.filter((s) => s).map((s) => (s!.item === 'blockbound:brick' ? 'brick' : s!.item.slice(11).replace('_pottery_sherd', '')));
    return { ...r.result, ...(sherds.some((s) => s !== 'brick') ? { sherds } : {}) };
  }
  // A shulker box or a bundle is dyed with all that is in it, unless it has that colour (vanilla TransmuteRecipe).
  if (r && !fitsInBox(r.result.item)) { const box = grid.find((s) => s && !fitsInBox(s.item)); if (box) return box.item === r.result.item ? null : { ...copyStack(box, 1), item: r.result.item }; }
  const pouch = r && isBundle(r.result) ? grid.find(isBundle) : undefined;
  if (r && pouch) return pouch.item === r.result.item ? null : { ...copyStack(pouch, 1), item: r.result.item };
  if (r) return { ...r.result };
  return repairResult(grid);
}

export function findSmeltingRecipe(item: string): SmeltingRecipe | null {
  return SMELTING.find((r) => matches(r.input, item)) ?? null;
}

export function fuelTicks(item: string): number {
  return getItem(item)?.fuel ?? 0;
}

// --- Stage 10: what structures are built of ---------------------------------------------------------
{
  const four = (from: string, to: string, count = 4) => shaped(to, ['##', '##'], { '#': from }, to, count), two = (slab: string, to: string) => shaped(to, ['#', '#'], { '#': slab }, to);
  const cuts = (from: string, ...to: string[]) => { const l = (STONECUTTING[ns(from)] ??= []); for (const t of to) if (!l.includes(ns(t))) l.push(ns(t)); };
  const family = (base: string, block: string, stairs = true, wall = false) => {
    shaped(`${base}_slab`, ['###'], { '#': block }, `${base}_slab`, 6);
    if (stairs) shaped(`${base}_stairs`, ['#  ', '## ', '###'], { '#': block }, `${base}_stairs`, 4);
    if (wall) shaped(`${base}_wall`, ['###', '###'], { '#': block }, `${base}_wall`, 6);
    cuts(block, `${base}_slab`, ...(stairs ? [`${base}_stairs`] : []), ...(wall ? [`${base}_wall`] : []));
  };
  smelt('stone', 'smooth_stone', 0.1);
  family('smooth_stone', 'smooth_stone', false);
  for (const s of ['sandstone', 'red_sandstone']) {
    smelt(s, `smooth_${s}`, 0.1); four(s, `cut_${s}`); two(`${s}_slab`, `chiseled_${s}`);
    family(`cut_${s}`, `cut_${s}`, false); family(`smooth_${s}`, `smooth_${s}`);
    cuts(s, `cut_${s}`, `chiseled_${s}`, `cut_${s}_slab`);
  }
  for (const c of [...NEW_TERRACOTTA, 'white', 'light_gray', 'brown', 'red', 'orange', 'yellow']) shaped(`${c}_terracotta`, ['###', '#X#', '###'], { '#': 'terracotta', X: `${c}_dye` }, `${c}_terracotta`, 8);
  for (const c of PAINTS) shapeless(`${c}_concrete_powder`, [`${c}_dye`, 'sand', 'sand', 'sand', 'sand', 'gravel', 'gravel', 'gravel', 'gravel'], `${c}_concrete_powder`, 8);
  shapeless('packed_mud', ['mud', 'wheat'], 'packed_mud'); four('packed_mud', 'mud_bricks'); family('mud_brick', 'mud_bricks', true, true);
  shaped('prismarine', ['SS', 'SS'], { S: 'prismarine_shard' }, 'prismarine');
  shaped('prismarine_bricks', ['SSS', 'SSS', 'SSS'], { S: 'prismarine_shard' }, 'prismarine_bricks');
  shaped('dark_prismarine', ['SSS', 'SIS', 'SSS'], { S: 'prismarine_shard', I: 'black_dye' }, 'dark_prismarine');
  shaped('sea_lantern', ['SCS', 'CCC', 'SCS'], { S: 'prismarine_shard', C: 'prismarine_crystals' }, 'sea_lantern');
  family('prismarine', 'prismarine', true, true); family('prismarine_brick', 'prismarine_bricks'); family('dark_prismarine', 'dark_prismarine');
  smelt('wet_sponge', 'sponge', 0.15);
  // Grass of another landscape: eight blocks of any, about something that comes from there.
  for (const [kind, from] of Object.entries({
    savanna: 'acacia_sapling', badlands: 'red_sand', plains: 'dandelion', forest: 'oak_sapling', birch_forest: 'birch_sapling', dark_forest: 'dark_oak_sapling', dappled_forest: 'poplar_sapling', pale_garden: 'pale_oak_sapling', jungle: 'jungle_sapling',
    swamp: 'lily_pad', taiga: 'spruce_sapling', snowy: 'snowball', windswept: 'gravel', meadow: 'cornflower', stony_peaks: 'calcite', cherry_grove: 'cherry_sapling', river: 'clay_ball', sulfur_caves: 'sulfur', '': 'bone_meal',
  })) shaped(`${kind || 'plain'}_grass_block`, ['GGG', 'GFG', 'GGG'], { G: '#grass_blocks', F: from }, `${kind && `${kind}_`}grass_block`, 8);
  shaped('coarse_dirt', ['DG', 'GD'], { D: 'dirt', G: 'gravel' }, 'coarse_dirt', 4);
  shaped('diorite', ['CQ', 'QC'], { C: 'cobblestone', Q: 'quartz' }, 'diorite', 2); shapeless('granite', ['diorite', 'quartz'], 'granite'); shapeless('andesite', ['diorite', 'cobblestone'], 'andesite', 2);
  cuts('stone', 'cobblestone', 'cobblestone_slab', 'cobblestone_stairs', 'cobblestone_wall'); cuts('deepslate', 'cobbled_deepslate', ...STONECUTTING[ns('cobbled_deepslate')].map((i) => i.slice(11))); cuts('tuff', 'polished_tuff');
  for (const [tier, nugget] of [['iron', 'iron_nugget'], ['golden', 'gold_nugget'], ['copper', 'copper_nugget']]) for (const k of ['pickaxe', 'shovel', 'axe', 'hoe', 'sword', 'spear', 'helmet', 'chestplate', 'leggings', 'boots', 'horse_armor']) if (getItem(`blockbound:${tier}_${k}`)) smelt(`${tier}_${k}`, nugget, 0.1);
  shaped('packed_ice', ['###', '###', '###'], { '#': 'ice' }, 'packed_ice'); shaped('blue_ice', ['###', '###', '###'], { '#': 'packed_ice' }, 'blue_ice');
  for (const [block, of] of [['coal_block', 'coal'], ['lapis_block', 'lapis_lazuli'], ['diamond_block', 'diamond'], ['emerald_block', 'emerald'], ['copper_block', 'copper_ingot']]) { shaped(block, ['###', '###', '###'], { '#': of }, block); shapeless(`${of}_from_${block}`, [block], of, 9); }
  shapeless('copper_ingot_from_waxed_copper_block', ['waxed_copper_block'], 'copper_ingot', 9); shaped('white_wool_from_string', ['##', '##'], { '#': 'string' }, 'white_wool');
  for (const stage of ['', 'exposed_', 'weathered_', 'oxidized_']) {
    const block = stage ? `${stage}copper` : 'copper_block', parts = ['cut_copper', 'cut_copper_slab', 'cut_copper_stairs', 'chiseled_copper', 'copper_grate'];
    for (const w of ['', 'waxed_']) {
      const from = `${w}${block}`;
      four(from, `${w}${stage}cut_copper`); two(`${w}${stage}cut_copper_slab`, `${w}${stage}chiseled_copper`); family(`${w}${stage}cut_copper`, `${w}${stage}cut_copper`);
      shaped(`${w}${stage}copper_grate`, [' M ', 'M M', ' M '], { M: from }, `${w}${stage}copper_grate`, 4);
      shaped(`${w}${stage}copper_bulb`, [' C ', 'CBC', ' R '], { C: from, B: 'blaze_rod', R: 'redstone' }, `${w}${stage}copper_bulb`, 4);
      cuts(from, ...parts.map((p) => `${w}${stage}${p}`)); cuts(`${w}${stage}cut_copper`, `${w}${stage}chiseled_copper`);
    }
    for (const it of [block, ...parts.map((p) => `${stage}${p}`), `${stage}copper_bulb`, `${stage}copper_door`, `${stage}copper_trapdoor`]) shapeless(`waxed_${it}_from_honeycomb`, [it, 'honeycomb'], `waxed_${it}`);
  }
  shaped('copper_door', ['##', '##', '##'], { '#': 'copper_ingot' }, 'copper_door', 3); shaped('copper_trapdoor', ['##', '##'], { '#': 'copper_ingot' }, 'copper_trapdoor');
  shaped('glass_pane', ['###', '###'], { '#': 'glass' }, 'glass_pane', 16); shaped('iron_bars', ['###', '###'], { '#': 'iron_ingot' }, 'iron_bars', 16);
  shaped('ladder', ['# #', '###', '# #'], { '#': 'stick' }, 'ladder', 3);
  shaped('cartography_table', ['@@', '##', '##'], { '@': 'paper', '#': '#planks' }, 'cartography_table');
  shaped('flower_pot', ['# #', ' # '], { '#': 'brick' }, 'flower_pot');
  shaped('candle', ['S', 'H'], { S: 'string', H: 'honeycomb' }, 'candle');
  shaped('map', ['###', '#X#', '###'], { '#': 'paper', X: 'compass' }, 'map');
  shapeless('ender_eye', ['ender_pearl', 'blaze_powder'], 'ender_eye');
  shaped('recovery_compass', ['SSS', 'SCS', 'SSS'], { S: 'echo_shard', C: 'compass' }, 'recovery_compass');
  shaped('music_disc_5', ['###', '###', '###'], { '#': 'disc_fragment_5' }, 'music_disc_5');
  shapeless('wind_charge', ['breeze_rod'], 'wind_charge', 4); shaped('mace', ['#', 'I'], { '#': 'heavy_core', I: 'breeze_rod' }, 'mace');
  shaped('conduit', ['###', '#X#', '###'], { '#': 'nautilus_shell', X: 'heart_of_the_sea' }, 'conduit');
  // (Four sherds and bricks make a pot; what is painted on its sides is kept with it, see decorated pots in the crafting grid.)
  shaped('decorated_pot', [' # ', '# #', ' # '], { '#': '#decorated_pot_ingredients' }, 'decorated_pot');
}

// --- Stage 11: the End ----------------------------------------------------------------------------------
{
  const cuts = (from: string, ...to: string[]) => { const l = (STONECUTTING[ns(from)] ??= []); for (const t of to) if (!l.includes(ns(t))) l.push(ns(t)); };
  const BRICKS = ['end_stone_brick_slab', 'end_stone_brick_stairs', 'end_stone_brick_wall'];
  shaped('end_stone_bricks', ['##', '##'], { '#': 'end_stone' }, 'end_stone_bricks', 4);
  shaped('end_stone_brick_slab', ['###'], { '#': 'end_stone_bricks' }, 'end_stone_brick_slab', 6); shaped('end_stone_brick_stairs', ['#  ', '## ', '###'], { '#': 'end_stone_bricks' }, 'end_stone_brick_stairs', 4);
  shaped('end_stone_brick_wall', ['###', '###'], { '#': 'end_stone_bricks' }, 'end_stone_brick_wall', 6);
  cuts('end_stone', 'end_stone_bricks', ...BRICKS); cuts('end_stone_bricks', ...BRICKS);
  smelt('chorus_fruit', 'popped_chorus_fruit', 0.1);
  shaped('purpur_block', ['##', '##'], { '#': 'popped_chorus_fruit' }, 'purpur_block', 4);
  shaped('purpur_pillar', ['#', '#'], { '#': 'purpur_slab' }, 'purpur_pillar');
  shaped('purpur_slab', ['###'], { '#': '#purpur' }, 'purpur_slab', 6); shaped('purpur_stairs', ['#  ', '## ', '###'], { '#': '#purpur' }, 'purpur_stairs', 4);
  cuts('purpur_block', 'purpur_pillar', 'purpur_slab', 'purpur_stairs');
  shaped('end_rod', ['/', '#'], { '/': 'blaze_rod', '#': 'popped_chorus_fruit' }, 'end_rod', 4);
  shaped('end_crystal', ['GGG', 'GEG', 'GTG'], { G: 'glass', E: 'ender_eye', T: 'ghast_tear' }, 'end_crystal');
  shaped('shulker_box', ['-', '#', '-'], { '-': 'shulker_shell', '#': 'chest' }, 'shulker_box');
  for (const c of BOX_COLOURS) if (c) shaped(`${c}_stained_glass`, ['###', '#X#', '###'], { '#': 'glass', X: `${c}_dye` }, `${c}_stained_glass`, 8);
  for (const c of BOX_COLOURS) if (c) shapeless(boxName(c), ['#shulker_boxes', `${c}_dye`], boxName(c));
  shapeless('firework_rocket', ['gunpowder', 'paper'], 'firework_rocket', 3);
}

// --- Stage 13: what Java has and this had not yet ---------------------------------------------------------
{
  const cuts = (from: string, ...to: string[]) => { const l = (STONECUTTING[ns(from)] ??= []); for (const t of to) if (!l.includes(ns(t))) l.push(ns(t)); };
  for (const c of PAINTS) {
    if (c !== 'white') shaped(`${c}_bed`, ['WWW', '###'], { W: `${c}_wool`, '#': '#planks' }, `${c}_bed`);
    shapeless(`dye_${c}_bed`, [`${c}_dye`, '#beds'], `${c}_bed`);
    shapeless(`${c}_candle`, ['candle', `${c}_dye`], `${c}_candle`);
    shaped(`${c}_stained_glass_pane`, ['###', '###'], { '#': `${c}_stained_glass` }, `${c}_stained_glass_pane`, 16);
    shaped(`${c}_stained_glass_pane_from_glass_pane`, ['###', '#$#', '###'], { '#': 'glass_pane', $: `${c}_dye` }, `${c}_stained_glass_pane`, 8);
    smelt(`${c}_terracotta`, `${c}_glazed_terracotta`, 0.1);
    const k = `${c}_concrete`;
    shaped(`${k}_slab`, ['###'], { '#': k }, `${k}_slab`, 6); shaped(`${k}_stairs`, ['#  ', '## ', '###'], { '#': k }, `${k}_stairs`, 4);
    cuts(k, `${k}_slab`, `${k}_stairs`);
  }
  shaped('straw_bed', ['XXX'], { X: 'hay_block' }, 'straw_bed', 4);
  shaped('cake', ['AAA', 'BEB', 'CCC'], { A: 'milk_bucket', B: 'sugar', C: 'wheat', E: '#eggs' }, 'cake');
  shaped('copper_bars', ['###', '###'], { '#': 'copper_ingot' }, 'copper_bars', 16);
  shaped('copper_chain', ['N', 'I', 'N'], { N: 'copper_nugget', I: 'copper_ingot' }, 'copper_chain');
  shaped('copper_torch', ['C', 'X', '#'], { C: 'copper_nugget', X: '#coals', '#': 'stick' }, 'copper_torch', 4);
  shaped('copper_lantern', ['XXX', 'X#X', 'XXX'], { X: 'copper_nugget', '#': 'copper_torch' }, 'copper_lantern');
  shaped('lightning_rod', ['#', '#', '#'], { '#': 'copper_ingot' }, 'lightning_rod');
  for (const a of ['', 'exposed_', 'weathered_', 'oxidized_']) for (const k of ['copper_bars', 'copper_chain', 'copper_lantern', 'lightning_rod']) shapeless(`waxed_${a}${k}`, [`${a}${k}`, 'honeycomb'], `waxed_${a}${k}`);
  shaped('ender_chest', ['###', '#E#', '###'], { '#': 'obsidian', E: 'ender_eye' }, 'ender_chest');
  shaped('beacon', ['GGG', 'GSG', 'OOO'], { G: 'glass', S: 'nether_star', O: 'obsidian' }, 'beacon');
  shaped('crafter', ['###', '#C#', 'RDR'], { '#': 'iron_ingot', C: 'crafting_table', D: 'dropper', R: 'redstone' }, 'crafter');
  shaped('chiseled_bookshelf', ['###', 'XXX', '###'], { '#': '#planks', X: '#wooden_slabs' }, 'chiseled_bookshelf');
  shaped('scaffolding', ['I~I', 'I I', 'I I'], { I: 'bamboo', '~': 'string' }, 'scaffolding', 6);
  shapeless('brown_dye_from_cocoa_beans', ['cocoa_beans'], 'brown_dye');
}
