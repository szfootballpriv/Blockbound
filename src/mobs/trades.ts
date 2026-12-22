import { maxStack, type ItemStack } from '../inventory/Inventory';
import * as B from '../world/blocks';

/**
 * What villagers and wandering traders buy and sell (vanilla VillagerTrades,
 * 1.21), as far as this game has the items. Librarians and cartographers wait
 * for books and maps, and what vanilla sells enchanted is sold plain, at the
 * price without the enchantment.
 */

export const JOBS = ['none', 'farmer', 'fisherman', 'shepherd', 'fletcher', 'butcher', 'leatherworker', 'mason', 'toolsmith', 'weaponsmith', 'armorer', 'cleric'] as const;
export type Job = (typeof JOBS)[number];
export const JOB_NAMES: Record<Job, string> = {
  none: 'Villager', farmer: 'Farmer', fisherman: 'Fisherman', shepherd: 'Shepherd', fletcher: 'Fletcher', butcher: 'Butcher', leatherworker: 'Leatherworker',
  mason: 'Mason', toolsmith: 'Toolsmith', weaponsmith: 'Weaponsmith', armorer: 'Armorer', cleric: 'Cleric',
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
    : item === 'brewing_stand' ? 'cleric' : undefined;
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
interface Ware { a: [string, number]; b?: [string, number]; gives: [string, number]; max: number; xp: number; mult: number }
const buy = (item: string, count: number, max: number, xp: number, pays = 1): Ware => ({ a: [item, count], gives: ['emerald', pays], max, xp, mult: 0.05 });
const sell = (item: string, price: number, count: number, max: number, xp: number, mult = 0.05): Ware => ({ a: ['emerald', price], gives: [item, count], max, xp, mult });
const make = (from: string, n: number, to: string, count: number, max: number, xp: number): Ware => ({ a: ['emerald', 1], b: [from, n], gives: [to, count], max, xp, mult: 0.05 });
const SMITH = 0.2;

const COLOURS = B.SHEEP_WOOL_COLOURS as readonly string[];
const dyes = (colours: string[], max: number, xp: number) => colours.map((c) => buy(`${c}_dye`, 12, max, xp));

/** By job and level (index 0 is novice). A villager learns two of a level's lines when it gets there. */
export const TRADES: Record<Exclude<Job, 'none'>, Ware[][]> = {
  farmer: [
    [buy('wheat', 20, 16, 2), buy('potato', 26, 16, 2), buy('carrot', 22, 16, 2), sell('bread', 1, 6, 16, 1)],
    [sell('pumpkin_pie', 1, 4, 12, 5), sell('apple', 1, 4, 16, 5)],
    [sell('cookie', 3, 18, 12, 10)],
    [sell('suspicious_stew', 1, 1, 12, 15)],
    [sell('golden_carrot', 3, 3, 12, 30)],
  ],
  fisherman: [
    [buy('string', 20, 16, 2), buy('coal', 10, 16, 2), make('cod', 6, 'cooked_cod', 6, 16, 1), sell('cod_bucket', 3, 1, 16, 1)],
    [buy('cod', 15, 16, 10), make('salmon', 6, 'cooked_salmon', 6, 16, 5)],
    [buy('salmon', 13, 16, 20)],
    [buy('tropical_fish', 6, 12, 30)],
    [buy('pufferfish', 4, 12, 30)],
  ],
  shepherd: [
    [...['white', 'brown', 'black', 'gray'].map((c) => buy(`${c}_wool`, 18, 16, 2)), sell('shears', 2, 1, 12, 1)],
    [...dyes(['white', 'gray', 'black', 'light_blue', 'lime'], 16, 10), ...COLOURS.map((c) => sell(`${c}_wool`, 1, 1, 16, 5)), ...COLOURS.map((c) => sell(`${c}_carpet`, 1, 4, 16, 5))],
    [...dyes(['yellow', 'light_gray', 'orange', 'red', 'pink'], 16, 20), sell('white_bed', 3, 1, 12, 10)],
    [...dyes(['brown', 'purple', 'blue', 'green', 'magenta', 'cyan'], 16, 30)],
    [],
  ],
  fletcher: [
    [buy('stick', 32, 16, 2), sell('arrow', 1, 16, 12, 1), make('gravel', 10, 'flint', 10, 12, 1)],
    [buy('flint', 26, 12, 10), sell('bow', 2, 1, 12, 5)],
    [buy('string', 14, 16, 20), sell('crossbow', 3, 1, 12, 10)],
    [buy('feather', 24, 16, 30)],
    [buy('tripwire_hook', 8, 12, 30)],
  ],
  butcher: [
    [buy('chicken', 14, 16, 2), buy('porkchop', 7, 16, 2), buy('rabbit', 4, 16, 2), sell('rabbit_stew', 1, 1, 12, 1)],
    [buy('coal', 15, 16, 2), sell('cooked_porkchop', 1, 5, 16, 5), sell('cooked_chicken', 1, 8, 16, 5)],
    [buy('mutton', 7, 16, 20), buy('beef', 10, 16, 20)],
    [],
    [buy('sweet_berries', 10, 12, 30)],
  ],
  leatherworker: [
    [buy('leather', 6, 16, 2), sell('leather_leggings', 3, 1, 12, 1, SMITH), sell('leather_chestplate', 7, 1, 12, 1, SMITH)],
    [buy('flint', 26, 12, 10), sell('leather_helmet', 5, 1, 12, 5, SMITH), sell('leather_boots', 4, 1, 12, 5, SMITH)],
    [buy('rabbit_hide', 9, 12, 20), sell('leather_chestplate', 7, 1, 12, 1, SMITH)],
    [buy('turtle_scute', 4, 12, 30), sell('leather_horse_armor', 6, 1, 12, 15, SMITH)],
    [sell('saddle', 6, 1, 12, 30, SMITH), sell('leather_helmet', 5, 1, 12, 30, SMITH)],
  ],
  mason: [
    [buy('clay_ball', 10, 16, 2), sell('brick', 1, 10, 16, 1)],
    [buy('stone', 20, 16, 10), sell('chiseled_stone_bricks', 1, 4, 16, 5)],
    [...['granite', 'andesite', 'diorite'].map((s) => buy(s, 16, 16, 20)), ...['granite', 'andesite', 'diorite'].map((s) => sell(`polished_${s}`, 1, 4, 16, 10))],
    [...['white', 'orange', 'yellow', 'light_gray', 'brown', 'red'].map((c) => sell(`${c}_terracotta`, 1, 1, 12, 15))],
    [],
  ],
  toolsmith: [
    [buy('coal', 15, 16, 2), ...['axe', 'shovel', 'pickaxe', 'hoe'].map((t) => sell(`stone_${t}`, 1, 1, 12, 1, SMITH))],
    [buy('iron_ingot', 4, 12, 10)],
    [buy('flint', 30, 12, 20), sell('iron_axe', 1, 1, 3, 10, SMITH), sell('iron_shovel', 2, 1, 3, 10, SMITH), sell('iron_pickaxe', 3, 1, 3, 10, SMITH), sell('diamond_hoe', 4, 1, 3, 10, SMITH)],
    [buy('diamond', 1, 12, 30), sell('diamond_axe', 12, 1, 3, 15, SMITH), sell('diamond_shovel', 5, 1, 3, 15, SMITH)],
    [sell('diamond_pickaxe', 13, 1, 3, 30, SMITH)],
  ],
  weaponsmith: [
    [buy('coal', 15, 16, 2), sell('iron_axe', 3, 1, 12, 1, SMITH), sell('iron_sword', 2, 1, 3, 1)],
    [buy('iron_ingot', 4, 12, 10)],
    [buy('flint', 24, 12, 20)],
    [buy('diamond', 1, 12, 30), sell('diamond_axe', 12, 1, 3, 15, SMITH)],
    [sell('diamond_sword', 8, 1, 3, 30, SMITH)],
  ],
  armorer: [
    [buy('coal', 15, 16, 2), sell('iron_leggings', 7, 1, 12, 1, SMITH), sell('iron_boots', 4, 1, 12, 1, SMITH), sell('iron_helmet', 5, 1, 12, 1, SMITH), sell('iron_chestplate', 9, 1, 12, 1, SMITH)],
    [buy('iron_ingot', 4, 12, 10), sell('chainmail_boots', 1, 1, 12, 5, SMITH), sell('chainmail_leggings', 3, 1, 12, 5, SMITH)],
    [buy('lava_bucket', 1, 12, 20), buy('diamond', 1, 12, 20), sell('chainmail_helmet', 1, 1, 12, 10, SMITH), sell('chainmail_chestplate', 4, 1, 12, 10, SMITH)],
    [sell('diamond_leggings', 14, 1, 3, 15, SMITH), sell('diamond_boots', 8, 1, 3, 15, SMITH)],
    [sell('diamond_helmet', 8, 1, 3, 30, SMITH), sell('diamond_chestplate', 16, 1, 3, 30, SMITH)],
  ],
  cleric: [
    [buy('rotten_flesh', 32, 16, 2), sell('redstone', 1, 2, 12, 1)],
    [buy('gold_ingot', 3, 12, 10), sell('lapis_lazuli', 1, 1, 12, 5)],
    [buy('rabbit_foot', 2, 12, 20), sell('glowstone', 4, 1, 12, 10)],
    [buy('turtle_scute', 4, 12, 30), buy('glass_bottle', 9, 12, 30)],
    [],
  ],
};

/** The wandering trader's lists (vanilla WANDERING_TRADER_TRADES) and how many lines it brings from each. */
export const TRADER_STOCK: { pick: number; wares: Ware[] }[] = [
  { pick: 2, wares: [buy('water_bucket', 1, 2, 1, 2), buy('milk_bucket', 1, 2, 1, 2), buy('baked_potato', 4, 2, 1), buy('hay_block', 1, 2, 1)] },
  { pick: 2, wares: [
    sell('gunpowder', 1, 4, 2, 1), sell('podzol', 3, 3, 6, 1), ...['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak'].map((w) => sell(`${w}_log`, 1, 8, 4, 1)),
    sell('iron_pickaxe', 1, 1, 1, 1, SMITH), sell('invisibility_potion', 5, 1, 1, 1),
  ] },
  { pick: 5, wares: [
    sell('tropical_fish_bucket', 3, 1, 4, 1), sell('pufferfish_bucket', 3, 1, 4, 1), sell('slime_ball', 4, 1, 5, 1), sell('glowstone', 2, 1, 5, 1),
    sell('fern', 1, 1, 12, 1), sell('sugar_cane', 1, 1, 8, 1), sell('cactus', 3, 1, 8, 1), sell('vine', 1, 3, 4, 1), sell('lily_pad', 1, 5, 2, 1),
    ...['dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower'].map((f) => sell(f, 1, 1, f === 'blue_orchid' ? 8 : 12, 1)),
    sell('lily_of_the_valley', 1, 1, 7, 1), sell('wheat_seeds', 1, 1, 12, 1), ...['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak'].map((w) => sell(`${w}_sapling`, 5, 1, 8, 1)),
    ...COLOURS.map((c) => sell(`${c}_dye`, 1, 3, 12, 1)), sell('brown_mushroom', 1, 3, 4, 1), sell('red_mushroom', 1, 3, 4, 1), sell('sand', 1, 8, 8, 1), sell('red_sand', 1, 4, 6, 1),
  ] },
];

const stack = ([item, count]: [string, number]): ItemStack => ({ item: `blockbound:${item}`, count });
export function offerOf(w: Ware): Offer {
  return { a: stack(w.a), b: w.b ? stack(w.b) : null, gives: stack(w.gives), uses: 0, maxUses: w.max, xp: w.xp, mult: w.mult, demand: 0, special: 0 };
}
/** Take `n` different wares from a list at random. */
export function pickWares(list: readonly Ware[], n: number, rand: () => number): Ware[] {
  const left = [...list], out: Ware[] = [];
  while (out.length < n && left.length) out.push(left.splice(Math.floor(rand() * left.length), 1)[0]);
  return out;
}
const sameOffer = (o: Offer, w: Ware) => o.a.item === `blockbound:${w.a[0]}` && o.gives.item === `blockbound:${w.gives[0]}`;
/**
 * What a villager learns on reaching `level`: two lines of that level, and
 * where this game has fewer, lines of the levels before that it does not
 * offer yet.
 */
export function learnt(job: Job, level: number, known: readonly Offer[], rand: () => number): Offer[] {
  if (job === 'none') return [];
  const list = TRADES[job], out: Offer[] = [];
  for (let l = level; l >= 1 && out.length < 2; l--) {
    const fresh = list[l - 1].filter((w) => ![...known, ...out].some((o) => sameOffer(o, w)));
    out.push(...pickWares(fresh, 2 - out.length, rand).map(offerOf));
  }
  return out;
}
export function traderOffers(rand: () => number): Offer[] {
  return TRADER_STOCK.flatMap((s) => pickWares(s.wares, s.pick, rand).map(offerOf));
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
