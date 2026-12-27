import { copyStack, type ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { BOX_KITS, type BoxKit } from './games';

/** A thing of a kit: what, how many, and what it is enchanted with. */
type Thing = string | [item: string, count: number, enchants?: Record<string, number>];
interface Kit { /** In place of what everybody has. */ weapon?: string; things: Thing[] }
/** What everybody has on a map besides shears and wool without end, and what each kit adds to that. */
interface Loadout { weapon: string; ranged: Thing[]; kits: Record<BoxKit, Kit> }

/**
 * Nobody wears more than leather boots in Battle Box; only a scrapper finds
 * more, on some maps. Every map has kits of its own.
 */
const LOADOUTS: Record<string, Loadout> = {
  crossfire: {
    weapon: 'stone_sword', ranged: ['bow', ['arrow', 8]],
    kits: {
      scrapper: { weapon: 'iron_sword', things: ['regeneration_potion'] },
      sharpshooter: { things: [['crossbow', 1, { quick_charge: 1 }], ['arrow', 8]] },
      gadgeteer: { things: [['cobweb', 3], ['splash_slowness_potion', 2]] },
      flanker: { things: ['swiftness_potion', 'splash_harming_potion'] },
      healer: { things: [['splash_healing_potion', 2], 'splash_regeneration_potion'] },
    },
  },
  overgrown: {
    weapon: 'wooden_sword', ranged: ['bow', ['arrow', 9]],
    kits: {
      scrapper: { weapon: 'stone_sword', things: ['chainmail_chestplate'] },
      sharpshooter: { things: [['crossbow', 1, { quick_charge: 2 }], ['arrow', 6]] },
      gadgeteer: { things: [['oak_planks', 16], 'splash_poison_potion', ['cobweb', 2]] },
      flanker: { weapon: 'wooden_axe', things: ['invisibility_potion', 'splash_harming_potion'] },
      healer: { things: [['splash_regeneration_potion', 2], 'splash_healing_potion'] },
    },
  },
  sakura: {
    weapon: 'stone_sword', ranged: ['bow', ['arrow', 8]],
    kits: {
      scrapper: { weapon: 'stone_axe', things: ['golden_apple'] },
      sharpshooter: { things: [['spectral_arrow', 8]] },
      gadgeteer: { things: [['wind_charge', 4], ['cobweb', 2]] },
      flanker: { things: ['swiftness_potion', 'ender_pearl'] },
      healer: { things: ['healing_potion', ['splash_healing_potion', 2]] },
    },
  },
  foundry: {
    weapon: 'wooden_axe', ranged: ['crossbow', ['arrow', 12]],
    kits: {
      scrapper: { weapon: 'stone_sword', things: ['chainmail_chestplate', 'regeneration_potion'] },
      sharpshooter: { things: [['bow', 1, { power: 1 }], ['arrow', 6]] },
      gadgeteer: { things: [['splash_harming_potion', 2], 'splash_weakness_potion'] },
      flanker: { weapon: 'stone_sword', things: ['swiftness_potion', 'leaping_potion'] },
      healer: { things: [['splash_healing_potion', 2], 'splash_regeneration_potion'] },
    },
  },
  icecap: {
    weapon: 'stone_sword', ranged: ['bow', ['arrow', 8]],
    kits: {
      scrapper: { weapon: 'iron_sword', things: ['chainmail_chestplate'] },
      sharpshooter: { things: [['crossbow', 1, { multishot: 1 }], ['arrow', 6]] },
      gadgeteer: { things: [['snowball', 16], ['splash_slowness_potion', 2]] },
      flanker: { things: [['swiftness_potion', 2]] },
      healer: { things: [['splash_regeneration_potion', 2], 'splash_healing_potion'] },
    },
  },
  sunken: {
    weapon: 'stone_sword', ranged: ['bow', ['arrow', 10]],
    kits: {
      scrapper: { weapon: 'stone_axe', things: ['regeneration_potion', 'splash_harming_potion'] },
      sharpshooter: { things: [['crossbow', 1, { quick_charge: 1, piercing: 1 }], ['arrow', 6]] },
      gadgeteer: { things: [['cobweb', 3], 'splash_poison_potion'] },
      flanker: { things: ['invisibility_potion', 'swiftness_potion'] },
      healer: { things: [['splash_healing_potion', 2], 'healing_potion'] },
    },
  },
};
export const BOX_MAPS = Object.keys(LOADOUTS);

const made = (t: Thing): ItemStack => { const [item, count, ench] = typeof t === 'string' ? [t, 1] as const : t; return { item: `blockbound:${item}`, count, ...(ench ? { ench: { ...ench } } : {}) }; };
const cache = new Map<string, { weapon: ItemStack; ranged: ItemStack[]; things: ItemStack[] }>();
/** What a kit is made of on a map: the weapon, what everybody has to shoot with, and its own things. */
export function boxKit(map: string, kit: BoxKit): { weapon: ItemStack; ranged: ItemStack[]; things: ItemStack[] } {
  const key = `${map} ${kit}`, l = LOADOUTS[map] ?? LOADOUTS.crossfire, k = l.kits[kit];
  let o = cache.get(key);
  if (!o) cache.set(key, o = { weapon: made(k.weapon ?? l.weapon), ranged: l.ranged.map(made), things: k.things.map(made) });
  return { weapon: copyStack(o.weapon), ranged: o.ranged.map((s) => copyStack(s)), things: o.things.map((s) => copyStack(s)) };
}
/** One stack for each slot it takes. */
export const spread = (all: ItemStack[]): ItemStack[] => all.flatMap((s) => { const max = getItem(s.item)?.maxStack ?? 64, o: ItemStack[] = []; for (let n = s.count; n > 0; n -= max) o.push({ ...copyStack(s), count: Math.min(n, max) }); return o; });
/** What sets a kit apart at a glance: a better weapon, and its own things. */
export function boxKitShown(map: string, kit: BoxKit): ItemStack[] {
  const o = boxKit(map, kit), usual = `blockbound:${(LOADOUTS[map] ?? LOADOUTS.crossfire).weapon}`;
  return [...(o.weapon.item === usual ? [] : [o.weapon]), ...o.things];
}
for (const l of Object.values(LOADOUTS)) for (const k of BOX_KITS) if (!l.kits[k]) throw new Error('A kit is missing');
