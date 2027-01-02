import type { DamageCause } from '../game/protocol';
import { getItem, type ItemDef } from './items';

/**
 * Enchantments (vanilla data/minecraft/enchantment, 26.4): what each may go
 * on, how rare and how costly it is, what it shuts out, and the numbers of
 * its effect. Everything that reads an enchanted item asks here.
 */
export type EnchantId =
  | 'binding_curse' | 'vanishing_curse' | 'frost_walker' | 'sharpness' | 'smite' | 'bane_of_arthropods' | 'power' | 'piercing' | 'sweeping_edge'
  | 'multishot' | 'fire_aspect' | 'flame' | 'knockback' | 'punch' | 'protection' | 'blast_protection' | 'fire_protection' | 'projectile_protection'
  | 'feather_falling' | 'fortune' | 'looting' | 'silk_touch' | 'efficiency' | 'quick_charge' | 'respiration' | 'aqua_affinity' | 'depth_strider' | 'soul_speed' | 'swift_sneak'
  | 'density' | 'breach' | 'wind_burst'
  | 'riptide' | 'channeling' | 'impaling' | 'loyalty'
  | 'thorns' | 'unbreaking' | 'infinity' | 'mending' | 'lunge' | 'lure' | 'luck_of_the_sea';
/** The enchantments on an item, with their levels. */
export type Enchants = Partial<Record<EnchantId, number>>;

export interface EnchantDef {
  id: EnchantId;
  name: string;
  /** How often it is picked, against the others that could be. */
  weight: number;
  max: number;
  /** Enchanting levels at which level l can come: base + per * (l - 1). */
  min: readonly [base: number, per: number];
  maxCost: readonly [base: number, per: number];
  /** Levels each of its levels costs at an anvil (half as much from a book). */
  anvil: number;
  /** Items it works on, and (when fewer) those an enchanting table puts it on. */
  on: (item: ItemDef) => boolean;
  primary?: (item: ItemDef) => boolean;
  /** Enchantments that share a group cannot be on one item. */
  group?: string;
  /** And these it shuts out by name. */
  shuts?: readonly EnchantId[];
  /** Not offered by an enchanting table. */
  treasure?: boolean;
  curse?: boolean;
  /** Not among what librarians sell or chests hold at random (vanilla: not in #tradeable). */
  elsewhere?: boolean;
}

const kind = (...kinds: string[]) => (i: ItemDef) => !!i.tool && kinds.includes(i.tool.kind);
const id = (...ids: string[]) => (i: ItemDef) => ids.includes(i.id.slice(11));
const either = (...f: ((i: ItemDef) => boolean)[]) => (i: ItemDef) => f.some((g) => g(i));
/** Wings are worn, but no armor: they take what keeps them whole, and curses. */
const wings = id('elytra');
const armor = (i: ItemDef) => !!i.armor && !wings(i);
const worn = (slot: string) => (i: ItemDef) => i.armor?.slot === slot && !wings(i);
const sword = kind('sword'), melee = kind('sword', 'spear'), blade = kind('sword', 'axe', 'spear'), spear = kind('spear'), mace = kind('mace'), trident = kind('trident'), rod = id('fishing_rod');
const digger = kind('pickaxe', 'axe', 'shovel', 'hoe'), miner = kind('pickaxe', 'axe', 'shovel', 'hoe', 'shears');
const bow = id('bow'), crossbow = id('crossbow');
const wears = either(armor, wings, blade, mace, trident, digger, miner, bow, crossbow, id('fishing_rod', 'warped_fungus_on_a_stick', 'carrot_on_a_stick', 'shield', 'flint_and_steel', 'brush'));

/** In the order their names are listed on an item (vanilla #tooltip_order). */
export const ENCHANTMENTS: readonly EnchantDef[] = [
  { id: 'binding_curse', name: 'Curse of Binding', weight: 1, max: 1, min: [25, 0], maxCost: [50, 0], anvil: 8, on: either(armor, wings, id('carved_pumpkin', 'wither_skeleton_skull', 'skeleton_skull', 'dragon_head', 'zombie_head', 'creeper_head', 'piglin_head', 'player_head')), treasure: true, curse: true },
  { id: 'vanishing_curse', name: 'Curse of Vanishing', weight: 1, max: 1, min: [25, 0], maxCost: [50, 0], anvil: 8, on: either(wears, id('compass', 'carved_pumpkin', 'wither_skeleton_skull', 'skeleton_skull', 'dragon_head', 'zombie_head', 'creeper_head', 'piglin_head', 'player_head')), treasure: true, curse: true },
  // Carries whoever throws it along, in water and rain; calls lightning down in a storm.
  { id: 'riptide', name: 'Riptide', weight: 2, max: 3, min: [17, 7], maxCost: [50, 0], anvil: 4, on: trident, shuts: ['loyalty', 'channeling'] },
  { id: 'channeling', name: 'Channeling', weight: 1, max: 1, min: [25, 0], maxCost: [50, 0], anvil: 8, on: trident },
  { id: 'frost_walker', name: 'Frost Walker', weight: 2, max: 2, min: [10, 10], maxCost: [25, 10], anvil: 4, on: worn('feet'), group: 'boots', treasure: true },
  // Thrusts whoever jabs with the spear forward (vanilla post_piercing_attack).
  { id: 'lunge', name: 'Lunge', weight: 5, max: 3, min: [5, 8], maxCost: [25, 8], anvil: 2, on: spear },
  { id: 'sharpness', name: 'Sharpness', weight: 10, max: 5, min: [1, 11], maxCost: [21, 11], anvil: 1, on: blade, primary: melee, group: 'damage' },
  { id: 'smite', name: 'Smite', weight: 5, max: 5, min: [5, 8], maxCost: [25, 8], anvil: 2, on: either(blade, mace), primary: either(melee, mace), group: 'damage' },
  { id: 'bane_of_arthropods', name: 'Bane of Arthropods', weight: 5, max: 5, min: [5, 8], maxCost: [25, 8], anvil: 2, on: either(blade, mace), primary: either(melee, mace), group: 'damage' },
  // Only for maces: harder the further one falls; armor counts for less; a burst of wind lifts whoever smashes.
  { id: 'density', name: 'Density', weight: 5, max: 5, min: [5, 8], maxCost: [25, 8], anvil: 2, on: mace, group: 'damage' },
  { id: 'breach', name: 'Breach', weight: 2, max: 4, min: [15, 9], maxCost: [65, 9], anvil: 4, on: mace, group: 'damage' },
  // Worse for what lives in the water.
  { id: 'impaling', name: 'Impaling', weight: 2, max: 5, min: [1, 8], maxCost: [21, 8], anvil: 4, on: trident, group: 'damage' },
  { id: 'power', name: 'Power', weight: 10, max: 5, min: [1, 10], maxCost: [16, 10], anvil: 1, on: bow },
  { id: 'piercing', name: 'Piercing', weight: 10, max: 4, min: [1, 10], maxCost: [50, 0], anvil: 1, on: crossbow, group: 'crossbow' },
  { id: 'sweeping_edge', name: 'Sweeping Edge', weight: 2, max: 3, min: [5, 9], maxCost: [20, 9], anvil: 4, on: sword },
  { id: 'multishot', name: 'Multishot', weight: 2, max: 1, min: [20, 0], maxCost: [50, 0], anvil: 4, on: crossbow, group: 'crossbow' },
  { id: 'fire_aspect', name: 'Fire Aspect', weight: 2, max: 2, min: [10, 20], maxCost: [60, 20], anvil: 4, on: either(melee, mace) },
  { id: 'flame', name: 'Flame', weight: 2, max: 1, min: [20, 0], maxCost: [50, 0], anvil: 4, on: bow },
  { id: 'knockback', name: 'Knockback', weight: 5, max: 2, min: [5, 20], maxCost: [55, 20], anvil: 2, on: melee },
  { id: 'punch', name: 'Punch', weight: 2, max: 2, min: [12, 20], maxCost: [37, 20], anvil: 4, on: bow },
  { id: 'protection', name: 'Protection', weight: 10, max: 4, min: [1, 11], maxCost: [12, 11], anvil: 1, on: armor, group: 'armor' },
  { id: 'blast_protection', name: 'Blast Protection', weight: 2, max: 4, min: [5, 8], maxCost: [13, 8], anvil: 4, on: armor, group: 'armor' },
  { id: 'fire_protection', name: 'Fire Protection', weight: 5, max: 4, min: [10, 8], maxCost: [18, 8], anvil: 2, on: armor, group: 'armor' },
  { id: 'projectile_protection', name: 'Projectile Protection', weight: 5, max: 4, min: [3, 6], maxCost: [9, 6], anvil: 2, on: armor, group: 'armor' },
  { id: 'feather_falling', name: 'Feather Falling', weight: 5, max: 4, min: [5, 6], maxCost: [11, 6], anvil: 2, on: worn('feet') },
  { id: 'fortune', name: 'Fortune', weight: 2, max: 3, min: [15, 9], maxCost: [65, 9], anvil: 4, on: digger, group: 'mining' },
  { id: 'looting', name: 'Looting', weight: 2, max: 3, min: [15, 9], maxCost: [65, 9], anvil: 4, on: melee },
  { id: 'silk_touch', name: 'Silk Touch', weight: 1, max: 1, min: [15, 0], maxCost: [65, 0], anvil: 8, on: digger, group: 'mining' },
  { id: 'luck_of_the_sea', name: 'Luck of the Sea', weight: 2, max: 3, min: [15, 9], maxCost: [65, 9], anvil: 4, on: rod },
  { id: 'efficiency', name: 'Efficiency', weight: 10, max: 5, min: [1, 10], maxCost: [51, 10], anvil: 1, on: miner },
  { id: 'quick_charge', name: 'Quick Charge', weight: 5, max: 3, min: [12, 20], maxCost: [50, 0], anvil: 2, on: crossbow },
  { id: 'lure', name: 'Lure', weight: 2, max: 3, min: [15, 9], maxCost: [65, 9], anvil: 4, on: rod },
  { id: 'respiration', name: 'Respiration', weight: 2, max: 3, min: [10, 10], maxCost: [40, 10], anvil: 4, on: worn('head') },
  { id: 'aqua_affinity', name: 'Aqua Affinity', weight: 2, max: 1, min: [1, 0], maxCost: [41, 0], anvil: 4, on: worn('head') },
  { id: 'depth_strider', name: 'Depth Strider', weight: 2, max: 3, min: [10, 10], maxCost: [25, 10], anvil: 4, on: worn('feet'), group: 'boots' },
  // Only piglins have it to give (and chests of their bastions).
  { id: 'soul_speed', name: 'Soul Speed', weight: 1, max: 3, min: [10, 10], maxCost: [25, 10], anvil: 8, on: worn('feet'), treasure: true, elsewhere: true },
  { id: 'swift_sneak', name: 'Swift Sneak', weight: 1, max: 3, min: [25, 25], maxCost: [75, 25], anvil: 8, on: worn('legs'), treasure: true, elsewhere: true },
  // Only out of ominous vaults.
  { id: 'wind_burst', name: 'Wind Burst', weight: 2, max: 3, min: [15, 9], maxCost: [65, 9], anvil: 4, on: mace, treasure: true, elsewhere: true },
  // It comes back.
  { id: 'loyalty', name: 'Loyalty', weight: 5, max: 3, min: [12, 7], maxCost: [50, 0], anvil: 2, on: trident },
  { id: 'thorns', name: 'Thorns', weight: 1, max: 3, min: [10, 20], maxCost: [60, 20], anvil: 8, on: armor, primary: worn('chest') },
  { id: 'unbreaking', name: 'Unbreaking', weight: 5, max: 3, min: [5, 8], maxCost: [55, 8], anvil: 2, on: wears },
  { id: 'infinity', name: 'Infinity', weight: 1, max: 1, min: [20, 0], maxCost: [50, 0], anvil: 8, on: bow, group: 'arrows' },
  { id: 'mending', name: 'Mending', weight: 2, max: 1, min: [25, 25], maxCost: [75, 25], anvil: 4, on: wears, group: 'arrows', treasure: true },
];
const BY_ID = new Map(ENCHANTMENTS.map((e) => [e.id, e]));
export const enchantment = (e: EnchantId): EnchantDef => BY_ID.get(e)!;
export const ENCHANTED_BOOK = 'blockbound:enchanted_book';

const NONE: Enchants = {};
/** Anything that may carry enchantments. */
type Enchanted = { item: string; ench?: Enchants } | null | undefined;
/** What works on this item. A book only stores its enchantments: held or worn, it does nothing. */
export const enchantsOf = (s: Enchanted): Enchants => (s?.ench && s.item !== ENCHANTED_BOOK ? s.ench : NONE);
export const enchantLevel = (s: Enchanted, e: EnchantId): number => enchantsOf(s)[e] ?? 0;
export const isEnchanted = (s: Enchanted): boolean => !!s?.ench;
export const minCost = (e: EnchantDef, level: number): number => e.min[0] + e.min[1] * (level - 1);
export const maxCost = (e: EnchantDef, level: number): number => e.maxCost[0] + e.maxCost[1] * (level - 1);

/** Can the two be on one item together? */
export function compatible(a: EnchantId, b: EnchantId): boolean {
  if (a === b) return false;
  const x = enchantment(a), y = enchantment(b);
  return !(x.group && x.group === y.group) && !x.shuts?.includes(b) && !y.shuts?.includes(a);
}

/** A clean copy: only enchantments that exist, in the order they are listed, at levels they reach. Undefined when none is left. */
export function cleanEnchants(v: unknown): Enchants | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const out: Enchants = {};
  let any = false;
  for (const e of ENCHANTMENTS) {
    const l = Math.floor(Number((v as Enchants)[e.id]));
    if (l >= 1) { out[e.id] = Math.min(l, e.max); any = true; }
  }
  return any ? out : undefined;
}

export function sameEnchants(a: Enchants | undefined, b: Enchants | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const k = Object.keys(a) as EnchantId[];
  return k.length === Object.keys(b).length && k.every((e) => a[e] === b[e]);
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
/** "Sharpness IV"; one with a single level goes without a number. */
export const enchantName = (e: EnchantId, level: number): string => (enchantment(e).max === 1 ? enchantment(e).name : `${enchantment(e).name} ${ROMAN[level] ?? level}`);
export const enchantList = (ench: Enchants | undefined): { id: EnchantId; level: number; name: string; curse: boolean }[] =>
  ENCHANTMENTS.filter((e) => ench?.[e.id]).map((e) => ({ id: e.id, level: ench![e.id]!, name: enchantName(e.id, ench![e.id]!), curse: !!e.curse }));

// --- Choosing enchantments ----------------------------------------------------

const TOOL_VALUE = { wooden: 15, stone: 5, copper: 13, iron: 14, golden: 22, diamond: 10, netherite: 15 } as const;
const ARMOR_VALUE = { leather: 15, copper: 8, chainmail: 12, iron: 9, golden: 25, diamond: 10, turtle: 9, netherite: 15 } as const;
/** How well an item takes enchantments (vanilla minecraft:enchantable); 0: not at a table. */
export function enchantability(item: ItemDef | undefined): number {
  if (!item) return 0;
  if (item.tool?.tier) return TOOL_VALUE[item.tool.tier.name];
  if (item.armor) return item.armor.material === 'elytra' ? 0 : ARMOR_VALUE[item.armor.material];
  if (mace(item)) return 15;
  return bow(item) || crossbow(item) || trident(item) || rod(item) || item.id === 'blockbound:book' ? 1 : 0;
}

export interface Pick { id: EnchantId; level: number }
export const TABLE_POOL = ENCHANTMENTS.filter((e) => !e.treasure);
/** What a villager may sell (vanilla #tradeable): everything but the wind and soul enchantments, which are not here. */
export const TRADE_POOL = ENCHANTMENTS;

/** Everything an item could get at this enchanting level, each at the highest level it allows (vanilla getAvailableEnchantmentResults). */
export function available(item: ItemDef, level: number, pool: readonly EnchantDef[] = TABLE_POOL): Pick[] {
  const book = item.id === 'blockbound:book', out: Pick[] = [];
  for (const e of pool) {
    if (!book && !(e.primary ?? e.on)(item)) continue;
    for (let l = e.max; l >= 1; l--) if (level >= minCost(e, l) && level <= maxCost(e, l)) { out.push({ id: e.id, level: l }); break; }
  }
  return out;
}

function weighted(rand: () => number, from: Pick[]): Pick | undefined {
  let r = Math.floor(rand() * from.reduce((n, p) => n + enchantment(p.id).weight, 0));
  return from.find((p) => (r -= enchantment(p.id).weight) < 0);
}

/**
 * Choose enchantments for an item (vanilla EnchantmentHelper.selectEnchantment):
 * the level is stretched by how enchantable the item is and by up to 15%
 * either way; after the first, more follow while luck and level last.
 */
export function selectEnchants(rand: () => number, item: ItemDef, level: number, pool: readonly EnchantDef[] = TABLE_POOL): Pick[] {
  const value = enchantability(item), int = (n: number) => Math.floor(rand() * n);
  if (value <= 0) return [];
  level += 1 + int(Math.floor(value / 4) + 1) + int(Math.floor(value / 4) + 1);
  level = Math.max(1, Math.round(level + level * (rand() + rand() - 1) * 0.15));
  let from = available(item, level, pool);
  const out: Pick[] = [], first = weighted(rand, from);
  if (!first) return out;
  out.push(first);
  while (int(50) <= level) {
    const last = out[out.length - 1];
    from = from.filter((p) => compatible(p.id, last.id));
    const next = weighted(rand, from);
    if (!next) break;
    out.push(next);
    level = Math.floor(level / 2);
  }
  return out;
}

export const toEnchants = (picks: readonly Pick[]): Enchants => cleanEnchants(Object.fromEntries(picks.map((p) => [p.id, p.level]))) ?? {};

// --- What they do ----------------------------------------------------------------

/** What the target of a blow is, for the enchantments that care. */
export interface TargetKind { undead: boolean; arthropod: boolean; aquatic?: boolean }

/** Damage a weapon's enchantments add to a blow at full strength. */
export function bonusDamage(s: Enchanted, target: TargetKind): number {
  const e = enchantsOf(s);
  let d = e.sharpness ? 0.5 + 0.5 * e.sharpness : 0;
  if (e.smite && target.undead) d += 2.5 * e.smite;
  if (e.bane_of_arthropods && target.arthropod) d += 2.5 * e.bane_of_arthropods;
  if (e.impaling && target.aquatic) d += 2.5 * e.impaling;
  return d;
}

/** Ticks of Slowness IV that Bane of Arthropods leaves on what it was made for. */
export const baneTicks = (level: number, rand: () => number): number => Math.floor((1.5 + rand() * 0.5 * (level - 1)) * 20);
/** Ticks a blow of Fire Aspect burns. */
export const fireAspectTicks = (level: number): number => 80 * level;
/** How much of the blow a sweep passes on (vanilla sweeping_damage_ratio). */
export const sweepRatio = (level: number): number => (level > 0 ? level / (level + 1) : 0);

const FIRE: ReadonlySet<DamageCause> = new Set(['inFire', 'onFire', 'lava', 'hotFloor', 'sulfurCubeHot']);
const PROJECTILE: ReadonlySet<DamageCause> = new Set(['arrow', 'trident', 'thrown', 'fireball', 'witherSkull']);

/**
 * How much of what armor lets through the enchantments on it keep out,
 * from 0 to 0.8 (vanilla getDamageProtection and CombatRules: 4% a point, 20 points at most).
 */
export function protection(pieces: Iterable<Enchanted>, cause: DamageCause): number {
  // vanilla #bypasses_invulnerability and #bypasses_effects: nothing worn helps against the void or an empty stomach.
  if (cause === 'outOfWorld' || cause === 'starve' || cause === 'sonicBoom') return 0;
  let points = 0;
  for (const s of pieces) {
    const e = enchantsOf(s);
    points += e.protection ?? 0;
    if (FIRE.has(cause)) points += 2 * (e.fire_protection ?? 0);
    if (cause === 'explosion' || cause === 'badRespawn') points += 2 * (e.blast_protection ?? 0);
    if (PROJECTILE.has(cause)) points += 2 * (e.projectile_protection ?? 0);
    if (cause === 'fall') points += 3 * (e.feather_falling ?? 0);
  }
  return Math.min(20, points) / 25;
}

/** How long what lights the wearer burns: 15% less for each level of Fire Protection worn (vanilla burning_time). */
export function burnTicks(ticks: number, pieces: Iterable<Enchanted>): number {
  let l = 0;
  for (const s of pieces) l += enchantLevel(s, 'fire_protection');
  return Math.ceil(ticks * Math.max(0, 1 - 0.15 * l));
}

export const THORNS_WEAR = 2;
/** Does this piece prick whoever struck its wearer, and how hard? */
export const thornsDamage = (level: number, rand: () => number): number => (level > 0 && rand() < 0.15 * level ? 1 + rand() * 4 : 0);

/** Wear that is left of `amount` after Unbreaking had its chance at every point of it. */
export function wearAfter(s: Enchanted, amount: number, rand: () => number): number {
  const l = enchantLevel(s, 'unbreaking');
  if (l <= 0 || amount <= 0) return amount;
  const spared = getItem(s!.item)?.armor ? 2 * l / (10 + 5 * (l - 1)) : l / (l + 1);
  let n = 0;
  for (let i = 0; i < amount; i++) if (rand() >= spared) n++;
  return n;
}

/** Durability a point of experience restores through Mending. */
export const MENDING = 2;
/** Ticks a crossbow takes to load: a quarter of a second less for each level of Quick Charge. */
export const loadTicks = (s: Enchanted): number => Math.max(0, 25 - 5 * enchantLevel(s, 'quick_charge'));
/** Damage Power adds to an arrow's own, before its speed counts. */
export const powerBonus = (level: number): number => (level > 0 ? 0.5 + 0.5 * level : 0);
/** Mining speed Efficiency adds to a tool that suits the block. */
export const efficiencyBonus = (level: number): number => (level > 0 ? level * level + 1 : 0);
