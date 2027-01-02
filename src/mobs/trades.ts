import { maxStack, type ItemStack } from '../inventory/Inventory';
import { ENCHANTMENTS, selectEnchants, toEnchants, type Enchants } from '../inventory/enchantments';
import { getItem } from '../inventory/items';
import { POTIONS, POTION_IDS, arrowItem } from '../inventory/potions';
import type { MapKind } from '../game/maps';
import * as B from '../world/blocks';

/**
 * What villagers and wandering traders buy and sell (vanilla VillagerTrades,
 * 26.4), as far as this game has the items.
 */

export const JOBS = ['none', 'farmer', 'fisherman', 'shepherd', 'fletcher', 'butcher', 'leatherworker', 'mason', 'toolsmith', 'weaponsmith', 'armorer', 'cleric', 'librarian', 'cartographer', 'nitwit'] as const;
export type Job = (typeof JOBS)[number];
export const JOB_NAMES: Record<Job, string> = {
  none: 'Villager', farmer: 'Farmer', fisherman: 'Fisherman', shepherd: 'Shepherd', fletcher: 'Fletcher', butcher: 'Butcher', leatherworker: 'Leatherworker',
  mason: 'Mason', toolsmith: 'Toolsmith', weaponsmith: 'Weaponsmith', armorer: 'Armorer', cleric: 'Cleric', librarian: 'Librarian', cartographer: 'Cartographer', nitwit: 'Nitwit',
};
/** Novice to master (vanilla VillagerData), and the experience each level starts at. */
export const LEVEL_NAMES = ['', 'Novice', 'Apprentice', 'Journeyman', 'Expert', 'Master'];
export const LEVEL_XP = [0, 0, 10, 70, 150, 250];
export const MAX_LEVEL = 5;

/** The work each block gives (vanilla PoiTypes), by block id. */
const WORK: (Job | undefined)[] = [];
for (const b of B.BLOCKS) {
  const item = b.item?.replace('blockbound:', '');
  const job: Job | undefined = item === 'composter' ? 'farmer' : item === 'barrel' ? 'fisherman' : item === 'loom' ? 'shepherd' : item === 'fletching_table' ? 'fletcher' : item === 'smoker' ? 'butcher'
    : item === 'cauldron' ? 'leatherworker' : item === 'stonecutter' ? 'mason' : item === 'smithing_table' ? 'toolsmith' : item === 'grindstone' ? 'weaponsmith' : item === 'blast_furnace' ? 'armorer'
    : item === 'brewing_stand' ? 'cleric' : item === 'lectern' ? 'librarian' : item === 'cartography_table' ? 'cartographer' : undefined;
  if (job) WORK[b.id] = job;
}
export const jobAt = (block: number): Job | undefined => WORK[block];

/** One line of a trader's list (vanilla MerchantOffer). */
export interface Offer {
  /** What it costs, one or two stacks, and what it gives. */
  a: ItemStack;
  b: ItemStack | null;
  gives: ItemStack;
  uses: number;
  maxUses: number;
  /** Experience the villager gets for it. */
  xp: number;
  /** How strongly demand and reputation move the price. */
  mult: number;
  demand: number;
  /** What the customer of the moment pays less (or more): set when they start trading. */
  special: number;
}

/** What the first stack costs right now (vanilla MerchantOffer.getModifiedCostCount). */
export function priceOf(o: Offer): number {
  const demand = Math.max(0, Math.floor(o.a.count * o.demand * o.mult));
  return Math.max(1, Math.min(maxStack(o.a.item), o.a.count + demand + o.special));
}
export const soldOut = (o: Offer): boolean => o.uses >= o.maxUses;

/** A line in a list: the wares and how often they can be had before the villager must work again. */
interface Ware { a: [string, number]; b?: [string, number]; gives: [string, number]; max: number; xp: number; mult: number;
  /** Sold enchanted, which adds to the price: as if at a table with 5 to 19 levels, or a book with any one enchantment. */
  ench?: 'levels' | 'book';
  /** A map that leads somewhere. */
  map?: MapKind;
  /** Arrows dipped in any one potion. */
  tipped?: true }
const buy = (item: string, count: number, max: number, xp: number, pays = 1): Ware => ({ a: [item, count], gives: ['emerald', pays], max, xp, mult: 0.05 });
const sell = (item: string, price: number, count: number, max: number, xp: number, mult = 0.05): Ware => ({ a: ['emerald', price], gives: [item, count], max, xp, mult });
const make = (from: string, n: number, to: string, count: number, max: number, xp: number): Ware => ({ a: ['emerald', 1], b: [from, n], gives: [to, count], max, xp, mult: 0.05 });
const SMITH = 0.2;
const fine = (item: string, price: number, max: number, xp: number, mult = SMITH): Ware => ({ ...sell(item, price, 1, max, xp, mult), ench: 'levels' });
const tome = (xp: number): Ware => ({ a: ['emerald', 1], b: ['book', 1], gives: ['enchanted_book', 1], max: 12, xp, mult: 0.2, ench: 'book' });

const BELL = sell('bell', 36, 1, 12, 5, SMITH);
const COLOURS = B.SHEEP_WOOL_COLOURS as readonly string[];
const dyes = (colours: string[], max: number, xp: number) => colours.map((c) => buy(`${c}_dye`, 12, max, xp));

const chart = (map: MapKind, price: number, xp: number): Ware => ({ a: ['emerald', price], b: ['compass', 1], gives: ['filled_map', 1], max: 12, xp, mult: 0.2, map });

/** By job and level (index 0 is novice). A villager learns two of a level's lines when it gets there. */
export const TRADES: Record<Exclude<Job, 'none' | 'nitwit'>, Ware[][]> = {
  farmer: [
    [buy('wheat', 20, 16, 2), buy('potato', 26, 16, 2), buy('carrot', 22, 16, 2), buy('beetroot', 15, 16, 2), sell('bread', 1, 6, 16, 1)],
    [sell('pumpkin_pie', 1, 4, 12, 5), sell('apple', 1, 4, 16, 5), buy('pumpkin', 6, 12, 10)],
    [buy('melon', 4, 12, 20), sell('cookie', 3, 18, 12, 10)],
    [sell('suspicious_stew', 1, 1, 12, 15), sell('cake', 1, 1, 12, 15)],
    [sell('golden_carrot', 3, 3, 12, 30), sell('glistering_melon_slice', 4, 3, 12, 30)],
  ],
  fisherman: [
    [buy('string', 20, 16, 2), buy('coal', 10, 16, 2), make('cod', 6, 'cooked_cod', 6, 16, 1), sell('cod_bucket', 3, 1, 16, 1)],
    [buy('cod', 15, 16, 10), make('salmon', 6, 'cooked_salmon', 6, 16, 5), sell('campfire', 2, 1, 12, 5)],
    [buy('salmon', 13, 16, 20), fine('fishing_rod', 3, 3, 10)],
    [buy('tropical_fish', 6, 12, 30)],
    [buy('pufferfish', 4, 12, 30)],
  ],
  shepherd: [
    [...['white', 'brown', 'black', 'gray'].map((c) => buy(`${c}_wool`, 18, 16, 2)), sell('shears', 2, 1, 12, 1)],
    [...dyes(['white', 'gray', 'black', 'light_blue', 'lime'], 16, 10), ...COLOURS.map((c) => sell(`${c}_wool`, 1, 1, 16, 5)), ...COLOURS.map((c) => sell(`${c}_carpet`, 1, 4, 16, 5))],
    [...dyes(['yellow', 'light_gray', 'orange', 'red', 'pink'], 16, 20), ...COLOURS.map((c) => sell(`${c}_bed`, 3, 1, 12, 10))],
    [...dyes(['brown', 'purple', 'blue', 'green', 'magenta', 'cyan'], 16, 30), ...COLOURS.map((c) => sell(`${c}_banner`, 3, 1, 12, 15))],
    [sell('painting', 2, 3, 12, 30)],
  ],
  fletcher: [
    [buy('stick', 32, 16, 2), sell('arrow', 1, 16, 12, 1), make('gravel', 10, 'flint', 10, 12, 1)],
    [buy('flint', 26, 12, 10), sell('bow', 2, 1, 12, 5)],
    [buy('string', 14, 16, 20), sell('crossbow', 3, 1, 12, 10)],
    [buy('feather', 24, 16, 30), fine('bow', 2, 3, 15, 0.05)],
    [buy('tripwire_hook', 8, 12, 30), fine('crossbow', 3, 3, 15, 0.05), { a: ['emerald', 2], b: ['arrow', 5], gives: ['poison_arrow', 5], max: 12, xp: 30, mult: 0.05, tipped: true }],
  ],
  butcher: [
    [buy('chicken', 14, 16, 2), buy('porkchop', 7, 16, 2), buy('rabbit', 4, 16, 2), sell('rabbit_stew', 1, 1, 12, 1)],
    [buy('coal', 15, 16, 2), sell('cooked_porkchop', 1, 5, 16, 5), sell('cooked_chicken', 1, 8, 16, 5)],
    [buy('mutton', 7, 16, 20), buy('beef', 10, 16, 20)],
    [buy('dried_kelp_block', 10, 12, 30)],
    [buy('sweet_berries', 10, 12, 30)],
  ],
  leatherworker: [
    [buy('leather', 6, 16, 2), sell('leather_leggings', 3, 1, 12, 1, SMITH), sell('leather_chestplate', 7, 1, 12, 1, SMITH)],
    [buy('flint', 26, 12, 10), sell('leather_helmet', 5, 1, 12, 5, SMITH), sell('leather_boots', 4, 1, 12, 5, SMITH)],
    [buy('rabbit_hide', 9, 12, 20), sell('leather_chestplate', 7, 1, 12, 1, SMITH)],
    [buy('turtle_scute', 4, 12, 30), sell('leather_horse_armor', 6, 1, 12, 15, SMITH)],
    [sell('saddle', 6, 1, 12, 30, SMITH), sell('leather_helmet', 5, 1, 12, 5, SMITH)],
  ],
  mason: [
    [buy('clay_ball', 10, 16, 2), sell('brick', 1, 10, 16, 1)],
    [buy('stone', 20, 16, 10), sell('chiseled_stone_bricks', 1, 4, 16, 5)],
    [...['granite', 'andesite', 'diorite'].map((s) => buy(s, 16, 16, 20)), ...['granite', 'andesite', 'diorite'].map((s) => sell(`polished_${s}`, 1, 4, 16, 10)), sell('dripstone_block', 1, 4, 16, 10)],
    [buy('quartz', 12, 12, 30), ...COLOURS.map((c) => sell(`${c}_terracotta`, 1, 1, 12, 15)), ...COLOURS.map((c) => sell(`${c}_glazed_terracotta`, 1, 1, 12, 15))],
    [sell('quartz_block', 1, 1, 12, 30), sell('quartz_pillar', 1, 1, 12, 30)],
  ],
  toolsmith: [
    [buy('coal', 15, 16, 2), ...['axe', 'shovel', 'pickaxe', 'hoe'].map((t) => sell(`stone_${t}`, 1, 1, 12, 1, SMITH))],
    [buy('iron_ingot', 4, 12, 10), BELL],
    [buy('flint', 30, 12, 20), fine('iron_axe', 1, 3, 10), fine('iron_shovel', 2, 3, 10), fine('iron_pickaxe', 3, 3, 10), sell('diamond_hoe', 4, 1, 3, 10, SMITH)],
    [buy('diamond', 1, 12, 30), fine('diamond_axe', 12, 3, 15), fine('diamond_shovel', 5, 3, 15)],
    [fine('diamond_pickaxe', 13, 3, 30)],
  ],
  weaponsmith: [
    [buy('coal', 15, 16, 2), sell('iron_axe', 3, 1, 12, 1, SMITH), fine('iron_sword', 2, 3, 1)],
    [buy('iron_ingot', 4, 12, 10)],
    [buy('flint', 24, 12, 20)],
    [buy('diamond', 1, 12, 30), fine('diamond_axe', 12, 3, 15)],
    [fine('diamond_sword', 8, 3, 30)],
  ],
  armorer: [
    [buy('coal', 15, 16, 2), sell('iron_leggings', 7, 1, 12, 1, SMITH), sell('iron_boots', 4, 1, 12, 1, SMITH), sell('iron_helmet', 5, 1, 12, 1, SMITH), sell('iron_chestplate', 9, 1, 12, 1, SMITH)],
    [buy('iron_ingot', 4, 12, 10), BELL, sell('chainmail_boots', 1, 1, 12, 5, SMITH), sell('chainmail_leggings', 3, 1, 12, 5, SMITH)],
    [buy('lava_bucket', 1, 12, 20), buy('diamond', 1, 12, 20), sell('chainmail_helmet', 1, 1, 12, 10, SMITH), sell('chainmail_chestplate', 4, 1, 12, 10, SMITH), sell('shield', 5, 1, 12, 10, SMITH)],
    [fine('diamond_leggings', 14, 3, 15), fine('diamond_boots', 8, 3, 15)],
    [fine('diamond_helmet', 8, 3, 30), fine('diamond_chestplate', 16, 3, 30)],
  ],
  cleric: [
    [buy('rotten_flesh', 32, 16, 2), sell('redstone', 1, 2, 12, 1)],
    [buy('gold_ingot', 3, 12, 10), sell('lapis_lazuli', 1, 1, 12, 5)],
    [buy('rabbit_foot', 2, 12, 20), sell('glowstone', 4, 1, 12, 10)],
    [buy('turtle_scute', 4, 12, 30), buy('glass_bottle', 9, 12, 30), sell('ender_pearl', 5, 1, 12, 15)],
    [buy('nether_wart', 22, 12, 30), sell('experience_bottle', 3, 1, 12, 30)],
  ],
  librarian: [
    [buy('paper', 24, 16, 2), sell('bookshelf', 9, 1, 12, 1), tome(1)],
    [buy('book', 4, 12, 10), tome(5), sell('lantern', 1, 1, 12, 5)],
    [buy('ink_sac', 5, 12, 20), sell('glass', 1, 4, 12, 10), tome(10)],
    // (Two by the list, but a price is never more than one stack: vanilla MerchantOffer.getModifiedCostCount.)
    [buy('writable_book', 1, 12, 30), tome(15), sell('clock', 5, 1, 12, 15), sell('compass', 4, 1, 12, 15)],
    [sell('yellow_candle', 3, 1, 12, 30), sell('red_candle', 3, 1, 12, 30)],
  ],
  cartographer: [
    [buy('paper', 24, 12, 2), sell('map', 7, 1, 12, 1)],
    [buy('glass_pane', 11, 12, 10), chart('desert_village', 8, 5), chart('plains_village', 8, 5), chart('savanna_village', 8, 5), chart('snowy_village', 8, 5), chart('taiga_village', 8, 5), chart('jungle', 8, 5), chart('swamp', 8, 5)],
    [buy('compass', 1, 12, 20), chart('monument', 13, 10), chart('trial', 12, 10)],
    [sell('item_frame', 7, 1, 12, 15), ...COLOURS.map((c) => sell(`${c}_banner`, 2, 1, 12, 15))],
    [sell('globe_banner_pattern', 8, 1, 12, 30), chart('mansion', 14, 30)],
  ],
};

const TREES = ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak', 'cherry', 'pale_oak', 'poplar'];
/** The wandering trader's lists (vanilla WANDERING_TRADER_TRADES) and how many lines it brings from each. */
export const TRADER_STOCK: { pick: number; wares: Ware[] }[] = [
  { pick: 2, wares: [buy('water_potion', 1, 2, 1), buy('water_bucket', 1, 2, 1, 2), buy('milk_bucket', 1, 2, 1, 2), buy('fermented_spider_eye', 1, 2, 1, 3), buy('baked_potato', 4, 2, 1), buy('hay_block', 1, 2, 1)] },
  { pick: 2, wares: [
    sell('packed_ice', 1, 1, 6, 1), sell('blue_ice', 6, 1, 6, 1), sell('gunpowder', 1, 4, 2, 1), sell('podzol', 3, 3, 6, 1),
    ...[...TREES, 'mangrove'].map((w) => sell(`${w}_log`, 1, 8, 4, 1)), fine('iron_pickaxe', 1, 1, 1), sell('long_invisibility_potion', 5, 1, 1, 1),
  ] },
  { pick: 5, wares: [
    ...COLOURS.map((c) => sell(`${c}_dye`, 1, 3, 12, 1)),
    sell('tropical_fish_bucket', 3, 1, 4, 1), sell('pufferfish_bucket', 3, 1, 4, 1), sell('sea_pickle', 2, 1, 5, 1), sell('slime_ball', 4, 1, 5, 1), sell('glowstone', 2, 1, 5, 1), sell('nautilus_shell', 5, 1, 5, 1),
    sell('fern', 1, 1, 12, 1), sell('sugar_cane', 1, 1, 8, 1), sell('pumpkin', 1, 1, 4, 1), sell('kelp', 3, 1, 12, 1), sell('cactus', 3, 1, 8, 1),
    ...['dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower'].map((f) => sell(f, 1, 1, f === 'blue_orchid' ? 8 : 12, 1)),
    sell('lily_of_the_valley', 1, 1, 7, 1), sell('open_eyeblossom', 1, 1, 7, 1),
    ...['wheat', 'beetroot', 'pumpkin', 'melon'].map((s) => sell(`${s}_seeds`, 1, 1, 12, 1)),
    ...TREES.map((w) => sell(`${w}_sapling`, 5, 1, 8, 1)), sell('mangrove_propagule', 5, 1, 8, 1),
    ...['brain', 'bubble', 'fire', 'horn', 'tube'].map((c) => sell(`${c}_coral_block`, 3, 1, 8, 1)),
    sell('vine', 1, 3, 4, 1), sell('pale_hanging_moss', 1, 3, 4, 1), sell('brown_mushroom', 1, 3, 4, 1), sell('red_mushroom', 1, 3, 4, 1), sell('lily_pad', 1, 5, 2, 1),
    sell('sand', 1, 8, 8, 1), sell('red_sand', 1, 4, 6, 1), ...['small_dripleaf', 'pointed_dripstone', 'sulfur_spike', 'icicle', 'rooted_dirt', 'moss_block', 'pale_moss_block'].map((b) => sell(b, 1, 2, 5, 1)),
    sell('wildflowers', 1, 1, 12, 1), sell('tall_dry_grass', 1, 1, 12, 1), sell('firefly_bush', 3, 1, 12, 1), sell('golden_dandelion', 2, 1, 12, 1), sell('name_tag', 1, 1, 5, 1),
    sell('shelf_mushroom', 1, 3, 12, 1), sell('ice_crystal', 2, 1, 5, 1),
  ] },
];

const stack = ([item, count]: [string, number]): ItemStack => ({ item: `blockbound:${item}`, count });
/** What librarians have (vanilla #tradeable). */
const SOLD = ENCHANTMENTS.filter((e) => !e.elsewhere);
/** The enchantments of a ware, and the emeralds they cost on top (vanilla enchant_with_levels and enchant_randomly with their additional cost). */
function enchantWare(w: Ware, rand: () => number): { ench: Enchants; cost: number } {
  if (w.ench === 'book') {
    const e = SOLD[Math.floor(rand() * SOLD.length)], level = 1 + Math.floor(rand() * e.max);
    return { ench: { [e.id]: level }, cost: (2 + Math.floor(rand() * (5 + level * 10)) + 3 * level) * (e.treasure ? 2 : 1) - 1 };
  }
  const level = 5 + Math.floor(rand() * 15);
  let ench: Enchants = {};
  for (let i = 0; i < 20 && !Object.keys(ench).length; i++) ench = toEnchants(selectEnchants(rand, getItem(`blockbound:${w.gives[0]}`)!, level));
  return { ench, cost: level };
}
/** What the arrows a fletcher sells may be dipped in (vanilla #tradeable potions). */
const TIPS = POTION_IDS.filter((id) => POTIONS[id].effects.length > 0 && id !== 'luck');
export function offerOf(w: Ware, rand: () => number = Math.random): Offer {
  const a = stack(w.a), gives = stack(w.gives);
  if (w.tipped) gives.item = arrowItem(TIPS[Math.floor(rand() * TIPS.length)]);
  if (w.ench) {
    const { ench, cost } = enchantWare(w, rand);
    if (Object.keys(ench).length) gives.ench = ench;
    a.count = Math.min(64, a.count + cost);
  }
  return { a, b: w.b ? stack(w.b) : null, gives, uses: 0, maxUses: w.max, xp: w.xp, mult: w.mult, demand: 0, special: 0 };
}
/** Take `n` different wares from a list at random. */
export function pickWares(list: readonly Ware[], n: number, rand: () => number): Ware[] {
  const left = [...list], out: Ware[] = [];
  while (out.length < n && left.length) out.push(left.splice(Math.floor(rand() * left.length), 1)[0]);
  return out;
}
const sameOffer = (o: Offer, w: Ware) => o.gives.map?.kind === w.map && o.a.item === `blockbound:${w.a[0]}` && (w.tipped ? !!getItem(o.gives.item)?.tip : o.gives.item === `blockbound:${w.gives[0]}`);
/**
 * What a villager learns on reaching `level`: two lines of that level, and
 * where this game has fewer, lines of the levels before that it does not
 * offer yet.
 */
export function learnt(job: Job, level: number, known: readonly Offer[], rand: () => number, chart?: (kind: MapKind) => ItemStack | null): Offer[] {
  if (job === 'none' || job === 'nitwit') return [];
  const list = TRADES[job], out: Offer[] = [];
  for (let l = level; l >= 1 && out.length < 2; l--) {
    // (Every enchanted book is another one.)
    const fresh = list[l - 1].filter((w) => (w.ench === 'book' && l === level) || ![...known, ...out].some((o) => sameOffer(o, w)));
    for (const w of pickWares(fresh.filter((w) => !w.map || chart), 2 - out.length, rand)) {
      const o = offerOf(w, rand), map = w.map ? chart!(w.map) : null;
      if (w.map && !map) continue;
      out.push(map ? { ...o, gives: map } : o);
    }
  }
  return out;
}
export function traderOffers(rand: () => number): Offer[] {
  return TRADER_STOCK.flatMap((s) => pickWares(s.wares, s.pick, rand).map((w) => offerOf(w, rand)));
}
export function levelFor(xp: number): number {
  let l = 1;
  while (l < MAX_LEVEL && xp >= LEVEL_XP[l + 1]) l++;
  return l;
}

/** How a villager is dressed, for clients (carried as its variant): job, face and hair, level. */
export const FACES = 8;
export const villagerLook = (job: Job, face: number, level: number): string => `${job}:${face}:${level}`;
export function parseLook(v: string | undefined): { job: Job; face: number; level: number } {
  const [job, face, level] = (v ?? '').split(':');
  return { job: (JOBS as readonly string[]).includes(job) ? (job as Job) : 'none', face: Math.abs(Number(face) | 0) % FACES, level: Math.max(1, Math.min(MAX_LEVEL, Number(level) | 0 || 1)) };
}
