import { ENCHANTED_BOOK, ENCHANTMENTS, cleanEnchants, compatible, enchantability, enchantment, minCost, selectEnchants, toEnchants, type EnchantId, type Enchants, type Pick } from './enchantments';
import { copyStack, type ItemStack } from './Inventory';
import { TAGS, getItem } from './items';
import { TRIM_MATERIALS, TRIM_PATTERNS, trimTemplate } from './trims';
import { Random, mix32 } from '../world/gen/random';

/**
 * What enchanting tables, anvils and grindstones make of what is put in them
 * (vanilla EnchantmentMenu, AnvilMenu and GrindstoneMenu). Nothing here
 * changes anything: the server's menus and the tests ask the same questions.
 */

// --- Enchanting tables ------------------------------------------------------------

/** Bookshelves count for no more than this many. */
export const MAX_POWER = 15;
/** Where a bookshelf may stand, seen from the table: two blocks out, level with it or one higher, with nothing in between. */
export const SHELF_SPOTS: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [];
  for (let y = 0; y <= 1; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (Math.abs(x) === 2 || Math.abs(z) === 2) out.push([x, y, z]);
  return out;
})();

/** Is there a shelf at this spot that the table can draw on? The block between them (halfway, toward the table) has to be open. */
export function shelfAt(isShelf: (dx: number, dy: number, dz: number) => boolean, isOpen: (dx: number, dy: number, dz: number) => boolean, [x, y, z]: readonly [number, number, number]): boolean {
  return isShelf(x, y, z) && isOpen(Math.trunc(x / 2), y, Math.trunc(z / 2));
}

/** One of the three offers: the level it asks for (0: nothing to offer), and the one enchantment it gives away. */
export interface TableOffer { level: number; hint: Pick | null }

/** Can a table do anything with this? Only what takes enchantments and has none yet. */
export const enchantable = (s: ItemStack | null): boolean => !!s && !s.ench && enchantability(getItem(s.item)) > 0;

/** What the offer in place `i` would put on the item. The same until the seed changes (vanilla getEnchantmentList). */
export function offered(s: ItemStack, seed: number, i: number, level: number): { picks: Pick[]; rand: Random } {
  const rand = new Random(mix32((seed + i) | 0)), picks = selectEnchants(() => rand.next(), getItem(s.item)!, level);
  // A book gives up one of them if there are more.
  if (s.item === 'blockbound:book' && picks.length > 1) picks.splice(rand.nextInt(picks.length), 1);
  return { picks, rand };
}

/** The three offers for an item (vanilla EnchantmentMenu.slotsChanged and getEnchantmentCost). */
export function tableOffers(s: ItemStack | null, power: number, seed: number): TableOffer[] {
  if (!enchantable(s)) return [0, 1, 2].map(() => ({ level: 0, hint: null }));
  const shelves = Math.min(MAX_POWER, power), rand = new Random(mix32(seed | 0));
  const levels = [0, 1, 2].map((i) => {
    const j = rand.nextInt(8) + 1 + (shelves >> 1) + rand.nextInt(shelves + 1);
    const level = i === 0 ? Math.max(Math.floor(j / 3), 1) : i === 1 ? Math.floor((j * 2) / 3) + 1 : Math.max(j, shelves * 2);
    return level < i + 1 ? 0 : level;
  });
  return levels.map((level, i) => {
    if (!level) return { level, hint: null };
    const { picks, rand: r } = offered(s!, seed, i, level);
    return { level, hint: picks.length ? picks[r.nextInt(picks.length)] : null };
  });
}

/** The item with an offer's enchantments on it (a book becomes an enchanted one). */
export function enchanted(s: ItemStack, picks: Pick[]): ItemStack {
  const out = copyStack(s, 1);
  if (out.item === 'blockbound:book') out.item = ENCHANTED_BOOK;
  out.ench = toEnchants(picks);
  return out;
}

// --- Anvils -------------------------------------------------------------------------

/** From this many levels on an anvil refuses, except in creative. */
export const TOO_EXPENSIVE = 40;
const MAX_PRIOR = 2147483647;
/** Each working doubles what the next one costs extra. */
export const raisedPrior = (prior: number): number => Math.min(prior * 2 + 1, MAX_PRIOR);

const TIER_MATERIAL: Record<string, string[]> = { wooden: TAGS.planks, stone: TAGS.stone_tool_materials, copper: ['blockbound:copper_ingot'], iron: ['blockbound:iron_ingot'], golden: ['blockbound:gold_ingot'], diamond: ['blockbound:diamond'], netherite: ['blockbound:netherite_ingot'] };
const ARMOR_MATERIAL: Record<string, string> = { leather: 'leather', copper: 'copper_ingot', chainmail: 'iron_ingot', iron: 'iron_ingot', golden: 'gold_ingot', diamond: 'diamond', netherite: 'netherite_ingot', turtle: 'turtle_scute' };
/** Does this material mend that item (vanilla minecraft:repairable)? */
export function mends(material: string, item: string): boolean {
  const def = getItem(item);
  if (!def || def.maxDamage <= 0) return false;
  if (def.tool?.tier) return TIER_MATERIAL[def.tool.tier.name].includes(material);
  if (item === 'blockbound:elytra') return material === 'blockbound:phantom_membrane';
  if (def.armor) return material === `blockbound:${ARMOR_MATERIAL[def.armor.material]}`;
  if (item === 'blockbound:wolf_armor') return material === 'blockbound:armadillo_scute';
  return item === 'blockbound:shield' && TAGS.planks.includes(material);
}

export interface AnvilWork {
  result: ItemStack | null;
  /** Levels it takes; 0 when there is nothing to do. Shown even when it is too much. */
  cost: number;
  /** How much of the second stack is used up. */
  uses: number;
}
const NOTHING: AnvilWork = { result: null, cost: 0, uses: 0 };

/**
 * What an anvil makes (vanilla AnvilMenu.createResult): mend `a` with its
 * material, or join `b`'s durability and enchantments onto it, and give it a
 * name. `name` is what is written in the field; empty takes a name away.
 */
export function anvilWork(a: ItemStack | null, b: ItemStack | null, name: string, creative = false): AnvilWork {
  if (!a) return NOTHING;
  const def = getItem(a.item)!, out = copyStack(a), max = def.maxDamage, book = b?.item === ENCHANTED_BOOK;
  let price = 0, uses = 0;
  if (b) {
    if (max > 0 && mends(b.item, a.item)) {
      // A quarter of its durability for each unit of the material.
      let damage = a.damage ?? 0;
      if (damage <= 0) return NOTHING;
      while (damage > 0 && uses < b.count) { damage -= Math.min(damage, Math.floor(max / 4)); uses++; price++; }
      setDamage(out, damage);
    } else {
      if (!book && (b.item !== a.item || max <= 0)) return NOTHING;
      uses = b.count;
      if (max > 0 && !book) {
        const left = (max - (a.damage ?? 0)) + (max - (b.damage ?? 0)) + Math.floor((max * 12) / 100), damage = Math.max(0, max - left);
        if (damage < (a.damage ?? 0)) { setDamage(out, damage); price += 2; }
      }
      const ench: Enchants = { ...a.ench };
      let took = false, refused = false;
      for (const e of ENCHANTMENTS) {
        const theirs = b.ench?.[e.id];
        if (!theirs) continue;
        const mine = ench[e.id] ?? 0;
        let fits = creative || a.item === ENCHANTED_BOOK || e.on(def);
        for (const other of Object.keys(ench) as EnchantId[]) if (other !== e.id && !compatible(e.id, other)) { fits = false; price++; }
        if (!fits) { refused = true; continue; }
        took = true;
        const level = Math.min(e.max, mine === theirs ? theirs + 1 : Math.max(mine, theirs));
        ench[e.id] = level;
        price += (book ? Math.max(1, e.anvil >> 1) : e.anvil) * level;
        if (a.count > 1) price = TOO_EXPENSIVE;
      }
      if (refused && !took) return NOTHING;
      out.ench = cleanEnchants(ench);
      if (!out.ench) delete out.ench;
    }
  }
  let naming = 0;
  if (name) {
    if (name !== (a.name ?? def.displayName)) { naming = 1; out.name = name; }
  } else if (a.name) { naming = 1; delete out.name; }
  price += naming;
  if (price <= 0) return NOTHING;
  const prior = (a.prior ?? 0) + (b?.prior ?? 0), renamed = naming === price;
  let cost = Math.min(prior + price, MAX_PRIOR);
  // A name alone is never too much, and is no work that makes the next more costly.
  if (renamed) { cost = Math.min(cost, TOO_EXPENSIVE - 1); uses = 0; }
  if (cost >= TOO_EXPENSIVE && !creative) return { result: null, cost, uses: 0 };
  const most = Math.max(a.prior ?? 0, b?.prior ?? 0), next = renamed ? most : raisedPrior(most);
  if (next) out.prior = next; else delete out.prior;
  return { result: out, cost, uses };
}

function setDamage(s: ItemStack, damage: number): void {
  if (damage > 0) s.damage = damage; else delete s.damage;
}

/** The chance that using an anvil wears it. */
export const ANVIL_WEAR_CHANCE = 0.12;

// --- Smithing tables --------------------------------------------------------------------

export const UPGRADE = 'blockbound:netherite_upgrade_smithing_template', UPGRADE_WITH = 'blockbound:netherite_ingot';
/** What a diamond thing becomes under a netherite upgrade, or null (vanilla netherite_*_smithing recipes). */
export function upgradeOf(item: string): string | null {
  const to = item.startsWith('blockbound:diamond_') ? item.replace(':diamond_', ':netherite_') : '';
  // (What is worn or wielded: a block of diamond stays one.)
  return to && getItem(to) && getItem(item)?.maxStack === 1 ? to : null;
}
/** Which of the three slots of a smithing table something goes in: template, thing to upgrade, material; -1 for none. */
export const smithSlot = (item: string): number => (item === UPGRADE || trimPattern(item) ? 0 : upgradeOf(item) || trimmable(item) ? 1 : item === UPGRADE_WITH || trimMaterial(item) ? 2 : -1);
/** Armor that takes a trim (vanilla #trimmable_armor: every piece people wear). */
export const trimmable = (item: string): boolean => !!getItem(item)?.armor && item !== 'blockbound:elytra';
const PATTERN_OF = new Map(Object.keys(TRIM_PATTERNS).map((p) => [trimTemplate(p), p]));
export const trimPattern = (item: string): string | undefined => PATTERN_OF.get(item);
const MATERIAL_OF = new Map(Object.entries(TRIM_MATERIALS).map(([id, m]) => [`blockbound:${m.item}`, id]));
export const trimMaterial = (item: string): string | undefined => MATERIAL_OF.get(item);
/** What a smithing table makes: the same thing in netherite, with its enchantments, name, wear and all (vanilla SmithingTransformRecipe). */
export function smithResult(template: ItemStack | null, base: ItemStack | null, addition: ItemStack | null): ItemStack | null {
  const pattern = template && trimPattern(template.item), material = addition && trimMaterial(addition.item);
  if (base && pattern && material && trimmable(base.item)) {
    // vanilla SmithingTrimRecipe: the same trim again makes nothing.
    if (base.trim?.pattern === pattern && base.trim.material === material) return null;
    return { ...copyStack(base, 1), trim: { pattern, material } };
  }
  const to = base && upgradeOf(base.item);
  if (!to || template?.item !== UPGRADE || addition?.item !== UPGRADE_WITH) return null;
  return { ...copyStack(base, 1), item: to };
}

// --- Grindstones ----------------------------------------------------------------------

/** May this lie on a grindstone at all? */
export const grindable = (s: ItemStack): boolean => (getItem(s.item)?.maxDamage ?? 0) > 0 || !!s.ench;

/** What a grindstone makes: one item without its enchantments, or two of a kind as one with their durability together. Curses stay on (vanilla GrindstoneMenu.computeResult). */
export function grindResult(a: ItemStack | null, b: ItemStack | null): ItemStack | null {
  if ((a && a.count > 1) || (b && b.count > 1)) return null;
  const one = a ?? b;
  if (!one) return null;
  const out = copyStack(one), curses: Enchants = {};
  if (a && b) {
    const max = getItem(a.item)?.maxDamage ?? 0;
    if (a.item !== b.item || max <= 0) return null;
    const left = (max - (a.damage ?? 0)) + (max - (b.damage ?? 0)) + Math.floor((max * 5) / 100);
    setDamage(out, Math.max(0, max - left));
  } else if (!one.ench) return null;
  for (const s of [a, b]) for (const e of Object.keys(s?.ench ?? {}) as EnchantId[]) if (enchantment(e).curse) curses[e] = Math.max(curses[e] ?? 0, s!.ench![e]!);
  const kept = cleanEnchants(curses);
  if (kept) out.ench = kept; else delete out.ench;
  if (!kept && out.item === ENCHANTED_BOOK) out.item = 'blockbound:book';
  let prior = 0;
  for (let i = 0; i < Object.keys(kept ?? {}).length; i++) prior = raisedPrior(prior);
  if (prior) out.prior = prior; else delete out.prior;
  return out;
}

/** Experience for the enchantments ground off: at least half of what they are worth (vanilla getExperienceAmount). */
export function grindXp(stacks: (ItemStack | null)[], rand: () => number): number {
  let worth = 0;
  for (const s of stacks) for (const [e, l] of Object.entries(s?.ench ?? {}) as [EnchantId, number][]) if (!enchantment(e).curse) worth += minCost(enchantment(e), l);
  if (worth <= 0) return 0;
  const half = Math.ceil(worth / 2);
  return half + Math.floor(rand() * half);
}
