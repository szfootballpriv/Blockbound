import { canHarvest, lootFor } from '../interaction/breaking';
import { TAGS, getItem, ITEMS, type ToolKind } from '../inventory/items';
import { CRAFTING, SMELTING, matches, type CraftingRecipe, type Ingredient, type SmeltingRecipe } from '../inventory/recipes';
import { ingredientsOf, layOut } from '../inventory/recipeBook';
import * as B from '../world/blocks';

/**
 * What a companion knows about the world, as anybody does who has played
 * for a while: what a thing is made of, what it is dug from and with what,
 * which animal or monster leaves it, and how deep to look.
 */

const id = (n: string): string => (n.includes(':') ? n : `blockbound:${n}`);

/** Digging for something: which blocks give it, the tool and how good a one, how much a block gives, and where to look when none is in sight. */
export interface Dig { blocks: Set<number>; tool: ToolKind | null; level: number; each: number; where: 'land' | 'trees' | 'water' | number; /** What it is worth in trouble. */ cost: number; dimension?: 'nether' | 'end' }
const DIGS = new Map<string, Dig>();
const named = (...names: string[]): Set<number> => new Set(B.BLOCKS.filter((b) => names.includes(b.name.slice(11))).map((b) => b.id));
const lit = (n: string): Set<number> => { const s = named(n, `deepslate_${n}`); for (const b of B.BLOCKS) if (new RegExp(`^(deepslate_)?${n}(_lit)?$`).test(b.name.slice(11))) s.add(b.id); return s; };
const dig = (item: string, blocks: Set<number>, tool: ToolKind | null, level: number, where: Dig['where'], cost: number, each = 1, dimension?: Dig['dimension']): void => { DIGS.set(id(item), { blocks, tool, level, where, cost, each, dimension }); };

for (const w of B.WOOD_KINDS) {
  const logs = new Set(B.BLOCKS.filter((b) => b.name.startsWith(`blockbound:${w}_log`)).map((b) => b.id)), rare = /cherry|pale_oak|mangrove|poplar/.test(w);
  dig(`${w}_log`, logs, null, 0, 'trees', rare ? 14 : 8);
  if (w === 'mangrove') dig('mangrove_propagule', new Set([B.HANGING_PROPAGULE[4]]), null, 0, 'trees', 60);
  else dig(`${w}_sapling`, new Set(B.BLOCKS.filter((b) => b.name === `blockbound:${w}_leaves` || (w === 'poplar' && /_poplar_leaves$/.test(b.name))).map((b) => b.id)), null, 0, 'trees', 40, 0.05);
}
/** Trunks of any tree. */
export const TRUNKS = new Set(B.WOOD_KINDS.flatMap((w) => [...DIGS.get(id(`${w}_log`))!.blocks]));
dig('cobblestone', named('stone', 'cobblestone'), 'pickaxe', 0, 'land', 5);
dig('cobbled_deepslate', named('deepslate'), 'pickaxe', 0, -20, 12);
dig('dirt', named('dirt', ...B.GRASSES.map((g) => B.getBlock(g).name.slice(11)), 'coarse_dirt'), null, 0, 'land', 2);
dig('sand', named('sand'), null, 0, 'water', 4); dig('red_sand', named('red_sand'), null, 0, 'land', 8);
dig('gravel', named('gravel'), null, 0, 'land', 6); dig('flint', named('gravel'), null, 0, 'land', 40, 0.1);
dig('clay_ball', named('clay'), null, 0, 'water', 6, 4);
for (const s of ['granite', 'diorite', 'andesite', 'tuff', 'calcite', 'sandstone', 'red_sandstone', 'terracotta']) dig(s, named(s), 'pickaxe', 0, s === 'tuff' ? -20 : 'land', 9);
// The heights are those of the newest Java Edition, where most of each ore lies.
dig('coal', lit('coal_ore'), 'pickaxe', 0, 48, 15); dig('raw_iron', lit('iron_ore'), 'pickaxe', 1, 16, 25); dig('raw_copper', lit('copper_ore'), 'pickaxe', 1, 44, 22, 3);
dig('raw_gold', lit('gold_ore'), 'pickaxe', 2, -16, 70); dig('redstone', lit('redstone_ore'), 'pickaxe', 2, -58, 30, 4); dig('lapis_lazuli', lit('lapis_ore'), 'pickaxe', 1, 0, 40, 6);
dig('diamond', lit('diamond_ore'), 'pickaxe', 2, -58, 220); dig('emerald', lit('emerald_ore'), 'pickaxe', 2, 100, 600);
dig('obsidian', named('obsidian'), 'pickaxe', 3, -54, 200);
dig('snowball', named('snow', 'snow_block'), 'shovel', 0, 'land', 5, 1); dig('ice', named('ice'), 'pickaxe', 0, 'water', 900);
for (const n of ['pumpkin', 'cactus', 'sugar_cane', 'dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower', 'lily_of_the_valley', 'brown_mushroom', 'red_mushroom', 'lily_pad', 'lilac', 'rose_bush', 'peony', 'bamboo'])
  dig(n, new Set(B.BLOCKS.filter((b) => b.item === id(n) && !/carved/.test(b.name)).map((b) => b.id)), null, 0, n === 'sugar_cane' ? 'water' : 'land', 14);
dig('melon_slice', named('melon'), null, 0, 'land', 20, 5);
dig('wheat_seeds', named('short_grass', 'fern', 'tall_grass', 'large_fern'), null, 0, 'land', 8, 0.125);
dig('sweet_berries', new Set(B.BLOCKS.filter((b) => B.BERRY_AGE[b.id] === 3).map((b) => b.id)), null, 0, 'land', 15, 2);
dig('wheat', new Set(B.BLOCKS.filter((b) => B.WHEAT_AGE[b.id] === 7).map((b) => b.id)), null, 0, 'land', 20);
dig('carrot', new Set(B.BLOCKS.filter((b) => B.CROP_KIND[b.id] === 2 && B.CROP_AGE[b.id] === 7).map((b) => b.id)), null, 0, 'land', 25, 2);
dig('potato', new Set(B.BLOCKS.filter((b) => B.CROP_KIND[b.id] === 3 && B.CROP_AGE[b.id] === 7).map((b) => b.id)), null, 0, 'land', 25, 2);
dig('stick', named('dead_bush'), null, 0, 'land', 60, 1);
dig('apple', new Set(B.BLOCKS.filter((b) => /^(oak|dark_oak)_leaves$/.test(b.name.slice(11))).map((b) => b.id)), null, 0, 'trees', 200, 0.005);
dig('netherrack', named('netherrack'), 'pickaxe', 0, 'land', 3, 1, 'nether'); dig('quartz', named('nether_quartz_ore'), 'pickaxe', 0, 'land', 20, 1, 'nether');
dig('glowstone_dust', named('glowstone'), null, 0, 'land', 25, 3, 'nether'); dig('soul_sand', named('soul_sand'), null, 0, 'land', 10, 1, 'nether'); dig('soul_soil', named('soul_soil'), null, 0, 'land', 10, 1, 'nether');
dig('basalt', named('basalt'), 'pickaxe', 0, 'land', 6, 1, 'nether'); dig('blackstone', named('blackstone'), 'pickaxe', 0, 'land', 6, 1, 'nether'); dig('ancient_debris', named('ancient_debris'), 'pickaxe', 3, 15, 900, 1, 'nether');
dig('nether_wart', new Set(B.BLOCKS.filter((b) => B.WART_AGE[b.id] === 3).map((b) => b.id)), null, 0, 'land', 60, 2, 'nether');
dig('end_stone', named('end_stone'), 'pickaxe', 0, 'land', 4, 1, 'end'); dig('chorus_fruit', named('chorus_plant'), null, 0, 'land', 10, 0.5, 'end');
for (const [stem, tone] of [['crimson_stem', 'crimson'], ['warped_stem', 'warped']]) dig(stem, new Set(B.BLOCKS.filter((b) => b.name.startsWith(`blockbound:${tone}_stem`)).map((b) => b.id)), null, 0, 'land', 8, 1, 'nether');

/** Hunting: who leaves it, how much of it, and what that costs. */
export interface Hunt { mobs: string[]; each: number; cost: number }
const HUNTS = new Map<string, Hunt>();
const hunt = (item: string, mobs: string, each: number, cost: number): void => { HUNTS.set(id(item), { mobs: mobs.split(' '), each, cost }); };
hunt('beef', 'cow', 2, 12); hunt('porkchop', 'pig', 2, 12); hunt('mutton', 'sheep', 1.5, 12); hunt('chicken', 'chicken', 1, 14); hunt('rabbit', 'rabbit', 1, 25);
hunt('leather', 'cow horse donkey bison', 1, 18); hunt('feather', 'chicken parrot', 1, 16); hunt('egg', 'chicken', 0, 9999); hunt('cod', 'cod', 1, 25); hunt('salmon', 'salmon', 1, 25); hunt('ink_sac', 'squid', 2, 25);
hunt('rotten_flesh', 'zombie husk drowned zombie_villager frostbite', 1, 30); hunt('bone', 'skeleton stray bogged parched', 1, 30); hunt('arrow', 'skeleton stray pillager', 1, 30); hunt('string', 'spider cave_spider', 1, 30); hunt('spider_eye', 'spider cave_spider', 0.5, 50);
hunt('slime_ball', 'slime', 1, 80); hunt('gunpowder', 'creeper witch ghast', 0.8, 60); hunt('blaze_rod', 'blaze', 0.5, 150); hunt('ghast_tear', 'ghast', 0.5, 250); hunt('ender_pearl', 'enderman', 0.5, 120); hunt('magma_cream', 'magma_cube', 0.5, 90);
hunt('phantom_membrane', 'phantom', 0.5, 200); hunt('rabbit_hide', 'rabbit', 0.5, 40); hunt('prismarine_shard', 'guardian elder_guardian', 1, 90); hunt('shulker_shell', 'shulker', 0.5, 300);
for (const c of ['white', 'black', 'gray', 'light_gray', 'brown', 'pink']) hunt(`${c}_wool`, 'sheep', 1, c === 'white' ? 15 : 60);
for (const a of ['lion', 'tiger', 'bear', 'elephant', 'giraffe', 'bison', 'hippo', 'crocodile', 'shark', 'rhino', 'jaguar', 'anaconda', 'elephant_seal']) hunt(`${a}_meat`, a, 2, 80);
export const digOf = (item: string): Dig | undefined => DIGS.get(item);
export const huntOf = (item: string): Hunt | undefined => HUNTS.get(item);

export const RECIPES = new Map<string, CraftingRecipe[]>();
for (const r of CRAFTING) { const l = RECIPES.get(r.result.item) ?? []; l.push(r); RECIPES.set(r.result.item, l); }
export const MELTS = new Map<string, SmeltingRecipe[]>();
for (const r of SMELTING) { const l = MELTS.get(r.result) ?? []; l.push(r); MELTS.set(r.result, l); }
/** Does it take a crafting table? */
export const needsTable = (r: CraftingRecipe): boolean => !layOut(r, 2);
export const optionsFor = (ing: Ingredient): string[] => (ing.startsWith('#') ? TAGS[ing.slice(1)] ?? [] : [ing]);
/** How many of each thing a recipe takes. */
export function needs(r: CraftingRecipe): Map<Ingredient, number> {
  const out = new Map<Ingredient, number>();
  for (const i of ingredientsOf(r)) out.set(i, (out.get(i) ?? 0) + 1);
  return out;
}

// --- What it takes to come by something ------------------------------------------------

const trouble = new Map<string, number>();
const KINDS = [...B.WOOD_KINDS].sort((a, b) => b.length - a.length), woodOf = (item: string): string | undefined => KINDS.find((k) => item.startsWith(`blockbound:${k}_`) || item.startsWith(`blockbound:stripped_${k}_`));
/** The kind of tree that stands nearest: any other is a longer walk. */
let favourite: string | null = null;
export const prefer = (wood: string | null): void => { favourite = wood; };
/** The trouble of coming by one of these with empty hands, by the cheapest way; Infinity: no way it knows. */
export const troubleOf = (item: string): number => { const t = trouble.get(item) ?? Infinity, w = favourite && woodOf(item); return w && w !== favourite ? t * 5 : t; };
{
  for (const [k, d] of DIGS) trouble.set(k, (d.cost / Math.max(0.2, Math.min(1, d.each))) + (d.dimension ? 400 : 0));
  for (const [k, h] of HUNTS) trouble.set(k, Math.min(troubleOf(k), h.cost));
  // Until nothing gets any cheaper: a recipe costs what goes into it.
  for (let turn = 0, better = true; better && turn < 12; turn++) {
    better = false;
    const better_ = (item: string, c: number) => { if (c < troubleOf(item) - 0.01) { trouble.set(item, c); better = true; } };
    for (const r of CRAFTING) { let c = 1; for (const i of ingredientsOf(r)) c += Math.min(Infinity, ...optionsFor(i).map(troubleOf)); better_(r.result.item, c / r.result.count + 0.5); }
    for (const r of SMELTING) better_(r.result, Math.min(Infinity, ...optionsFor(r.input).map(troubleOf)) + 3);
  }
}

/** Ways to a thing, the least trouble first, given what is in the bag. */
export type Way = { how: 'dig'; dig: Dig } | { how: 'hunt'; hunt: Hunt } | { how: 'craft'; recipe: CraftingRecipe } | { how: 'smelt'; recipe: SmeltingRecipe };
export function waysTo(item: string, have: (item: string) => number, without: ReadonlySet<string> = new Set()): Way[] {
  const out: { way: Way; cost: number }[] = [], d = DIGS.get(item), h = HUNTS.get(item);
  if (d) out.push({ way: { how: 'dig', dig: d }, cost: d.cost / Math.max(0.05, d.each) + (d.dimension ? 400 : 0) });
  if (h) out.push({ way: { how: 'hunt', hunt: h }, cost: h.cost });
  const price = (i: string, n: number): number => { const got = Math.min(n, have(i)); return got * 0.1 + (n - got > 0 ? (without.has(i) ? Infinity : (n - got) * troubleOf(i)) : 0); };
  for (const r of RECIPES.get(item) ?? []) { let c = 1; for (const [i, n] of needs(r)) c += Math.min(Infinity, ...optionsFor(i).map((o) => price(o, n))); if (c < Infinity) out.push({ way: { how: 'craft', recipe: r }, cost: c / r.result.count }); }
  for (const r of MELTS.get(item) ?? []) { const c = Math.min(Infinity, ...optionsFor(r.input).map((o) => price(o, 1))); if (c < Infinity) out.push({ way: { how: 'smelt', recipe: r }, cost: c + 4 }); }
  return out.sort((a, b) => a.cost - b.cost).map((o) => o.way);
}
/** Of what may go into a recipe, what is least trouble with this in the bag. */
export function pick(ing: Ingredient, n: number, have: (item: string) => number, without: ReadonlySet<string> = new Set()): string | null {
  let best: string | null = null, least = Infinity;
  for (const o of optionsFor(ing)) { const got = Math.min(n, have(o)), c = got * 0.1 + (n - got > 0 ? (without.has(o) ? Infinity : (n - got) * troubleOf(o)) : 0); if (c < least) { least = c; best = o; } }
  return best;
}

export const isFuel = (item: string): boolean => (getItem(item)?.fuel ?? 0) > 0;
export const display = (item: string, n = 1): string => { const name = (getItem(item)?.displayName ?? item.replace(/^blockbound:/, '').replace(/_/g, ' ')).toLowerCase(); return n === 1 || /s$|wood$|wool$|dust$|coal$|iron$|gold$|copper$|leather$|bread$|meat$|flesh$|string$|sand$|gravel$|dirt$|beef$|mutton$|chicken$|cobblestone$|stone$|quartz$|lazuli$|redstone$|wheat$|glass$|obsidian$|planks$|charcoal$|cod$|salmon$/.test(name) ? name : /(sh|ch|x)$/.test(name) ? `${name}es` : /[^aeiou]y$/.test(name) ? `${name.slice(0, -1)}ies` : `${name}s`; };

export const TIERS_UP = ['wooden', 'stone', 'iron', 'diamond', 'netherite'];
/** How good a tool or weapon is. */
export const goodness = (item: string): number => { const d = getItem(item); return d?.tool?.tier ? d.tool.tier.speed + d.tool.tier.level * 3 : 0; };
export { ITEMS, SMELTING, canHarvest, lootFor, matches };
