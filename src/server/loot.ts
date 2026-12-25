import { ENCHANTED_BOOK, ENCHANTMENTS, selectEnchants, toEnchants, type EnchantId } from '../inventory/enchantments';
import { getItem } from '../inventory/items';
import type { ItemStack } from '../inventory/Inventory';
import { maxStack } from '../inventory/Inventory';
import { Random } from '../world/gen/random';
import { L, none, type Count, type Line, type Pool } from './lootLines';
import { STRUCTURE_LOOT } from './structureLoot';

/**
 * What the chests of structures hold (vanilla loot tables of the same names,
 * 26.4). A pool is rolled so many times, each roll taking one line by weight.
 */
/** An enchanted one, perhaps worn: `left` is the part of its durability that remains. */
const E = (item: string, w = 1, left?: readonly [number, number], ench: 'any' | EnchantId = 'any'): Line => L(item, w, 1, { ench, left });
const template = (nothing: number): Pool => ({ rolls: 1, lines: [...(nothing ? [none(nothing)] : []), L('netherite_upgrade_smithing_template')] });
const trim = (name: string, nothing: number): Pool => ({ rolls: 1, lines: [none(nothing), L(`${name}_armor_trim_smithing_template`)] });

export const LOOT: Record<string, Pool[]> = {
  nether_bridge: [
    { rolls: [2, 4], lines: [
      L('diamond', 5, [1, 3]), L('iron_ingot', 5, [1, 5]), L('gold_ingot', 15, [1, 3]), L('golden_sword', 5), L('golden_chestplate', 5), L('flint_and_steel', 5), L('nether_wart', 5, [3, 7]),
      L('saddle', 10), L('golden_horse_armor', 8), L('copper_horse_armor', 5), L('iron_horse_armor', 5), L('diamond_horse_armor', 3), L('obsidian', 2, [2, 4]),
    ] },
    trim('rib', 14),
  ],
  bastion_bridge: [
    { rolls: 1, lines: [L('lodestone')] },
    { rolls: [1, 2], lines: [
      E('crossbow', 1, [0.1, 0.5]), L('spectral_arrow', 1, [10, 28]), L('gilded_blackstone', 1, [8, 12]), L('crying_obsidian', 1, [3, 8]), L('gold_block'), L('gold_ingot', 1, [4, 9]), L('iron_ingot', 1, [4, 9]), L('golden_sword'),
      E('golden_chestplate'), E('golden_helmet'), E('golden_leggings'), E('golden_boots'), E('golden_axe'),
    ] },
    { rolls: [2, 4], lines: [L('string', 1, [1, 6]), L('leather', 1, [1, 3]), L('arrow', 1, [5, 17]), L('iron_nugget', 1, [2, 6]), L('gold_nugget', 1, [2, 6])] },
    trim('snout', 11), template(9),
  ],
  bastion_hoglin_stable: [
    { rolls: 1, lines: [
      E('diamond_shovel', 15, [0.15, 0.8]), E('diamond_pickaxe', 12, [0.15, 0.95]), L('netherite_scrap', 8), L('ancient_debris', 12), L('ancient_debris', 5, 2), L('saddle', 12), L('gold_block', 16, [2, 4]),
      L('golden_carrot', 10, [8, 17]), L('golden_apple', 10),
    ] },
    { rolls: [3, 4], lines: [
      E('golden_axe'), L('crying_obsidian', 1, [1, 5]), L('glowstone', 1, [3, 6]), L('gilded_blackstone', 1, [2, 5]), L('soul_sand', 1, [2, 7]), L('crimson_nylium', 1, [2, 7]), L('gold_nugget', 1, [2, 8]), L('leather', 1, [1, 3]),
      L('arrow', 1, [5, 17]), L('string', 1, [3, 8]), L('porkchop', 1, [2, 5]), L('cooked_porkchop', 1, [2, 5]), L('crimson_fungus', 1, [2, 7]), L('crimson_roots', 1, [2, 7]),
    ] },
    trim('snout', 11), template(9),
  ],
  bastion_other: [
    { rolls: 1, lines: [
      E('diamond_pickaxe', 6), L('diamond_shovel', 6), E('crossbow', 6, [0.1, 0.9]), L('spectral_arrow', 10, [10, 22]), L('piglin_banner_pattern', 9), L('music_disc_pigstep', 5), L('ancient_debris', 12), L('netherite_scrap', 4), L('golden_carrot', 12, [6, 17]), L('golden_apple', 9), E('book', 10, undefined, 'soul_speed'),
    ] },
    { rolls: 2, lines: [
      E('iron_sword', 2, [0.1, 0.9]), L('iron_block', 2), E('golden_boots', 1, undefined, 'soul_speed'), E('golden_axe'), L('gold_block', 2), L('crossbow'), L('gold_ingot', 2, [1, 6]), L('iron_ingot', 2, [1, 6]),
      L('golden_sword'), L('golden_chestplate'), L('golden_helmet'), L('golden_leggings'), L('golden_boots'), L('crying_obsidian', 2, [1, 5]),
    ] },
    { rolls: [3, 4], lines: [
      L('gilded_blackstone', 2, [1, 5]), L('magma_cream', 2, [2, 6]), L('bone_block', 1, [3, 6]), L('iron_nugget', 1, [2, 8]), L('obsidian', 1, [4, 6]), L('gold_nugget', 1, [2, 8]), L('string', 1, [4, 6]), L('arrow', 2, [5, 17]), L('cooked_porkchop'), L('iron_chain', 1, [2, 10]),
    ] },
    trim('snout', 11), template(9),
  ],
  bastion_treasure: [
    { rolls: 3, lines: [
      L('netherite_ingot', 15), L('ancient_debris', 10), L('netherite_scrap', 8), L('ancient_debris', 4, 2),
      ...['sword', 'spear', 'chestplate', 'helmet', 'leggings', 'boots'].map((k) => E(`diamond_${k}`, 6, [0.8, 1])),
      L('diamond_sword', 6), L('diamond_chestplate', 5), L('diamond_helmet', 5), L('diamond_boots', 5), L('diamond_leggings', 5), L('diamond', 5, [2, 6]), L('diamond_spear', 6), L('enchanted_golden_apple', 2),
    ] },
    { rolls: [3, 4], lines: [
      L('gold_block', 1, [2, 5]), L('iron_block', 1, [2, 5]), L('gold_ingot', 1, [3, 9]), L('iron_ingot', 1, [3, 9]), L('crying_obsidian', 1, [3, 5]), L('quartz', 1, [8, 23]), L('gilded_blackstone', 1, [5, 15]), L('magma_cream', 1, [3, 8]), L('spectral_arrow', 1, [12, 25]),
    ] },
    trim('snout', 11), template(0),
  ],
};

/** Near a ruined portal: what it takes to mend and light one, and gold. */
LOOT.ruined_portal = [
  { rolls: [4, 8], lines: [
    L('obsidian', 40, [1, 2]), L('flint', 40, [1, 4]), L('iron_nugget', 40, [9, 18]), L('flint_and_steel', 40), L('fire_charge', 40), L('golden_apple', 15), L('gold_nugget', 15, [4, 24]),
    ...['sword', 'axe', 'hoe', 'shovel', 'pickaxe', 'boots', 'chestplate', 'helmet', 'leggings'].map((k) => E(`golden_${k}`, 15)),
    L('glistering_melon_slice', 5, [4, 12]), L('golden_horse_armor', 5), L('light_weighted_pressure_plate', 5), L('golden_carrot', 5, [4, 12]), L('clock', 5), L('gold_ingot', 5, [2, 8]), L('enchanted_golden_apple'), L('bell'), L('gold_block', 1, [1, 2]),
  ] },
  { rolls: 1, lines: [none(1), L('lodestone', 2, [1, 2])] },
];

Object.assign(LOOT, STRUCTURE_LOOT);

/** Where a map in a chest leads is for the world to say (server/maps.ts): what is put in its place, or null for nothing. */
export type MapMaker = (to: string) => ItemStack | null;
const many = (n: Count, r: Random): number => (typeof n === 'number' ? n : n[0] + r.nextInt(n[1] - n[0] + 1));

/** What one filling of a chest comes to (vanilla LootTable.getRandomItems). */
export function rollLoot(table: string, seed: number, maps?: MapMaker): ItemStack[] {
  const out: ItemStack[] = [];
  roll(table, new Random(seed), out, maps);
  return out;
}
function roll(table: string, r: Random, out: ItemStack[], maps?: MapMaker): void {
  for (const p of LOOT[table] ?? []) {
    if (p.chance !== undefined && r.next() >= p.chance) continue;
    const total = p.lines.reduce((a, l) => a + l.w, 0);
    for (let i = many(p.rolls, r); i > 0; i--) {
      let at = r.nextInt(total);
      const l = p.lines.find((q) => (at -= q.w) < 0)!;
      if (l.table) { roll(l.table, r, out, maps); continue; }
      const s = l.item ? make(l, r, maps) : null;
      if (s) out.push(s);
    }
  }
}
function make(l: Line, r: Random, maps?: MapMaker): ItemStack | null {
  if (l.map) return maps?.(l.map) ?? null;
  const s: ItemStack = { item: `blockbound:${l.item}`, count: many(l.n, r) }, def = getItem(s.item), rand = () => r.next();
  if (!def || s.count < 1) return null;
  if (l.left && def.maxDamage > 0) { const d = Math.floor((1 - (l.left[0] + r.next() * (l.left[1] - l.left[0]))) * def.maxDamage); if (d > 0) s.damage = d; }
  if (l.data !== undefined) { const n = many(l.data, r); if (n) s.data = n; }
  if (l.levels !== undefined) {
    // vanilla enchant_with_levels, with the treasures a table does not give.
    const picks = selectEnchants(rand, def, many(l.levels, r), RANDOM_POOL);
    if (picks.length) { s.ench = toEnchants(picks); if (l.item === 'book') s.item = ENCHANTED_BOOK; }
  } else if (l.ench) {
    // vanilla enchant_randomly: any one that fits it, at any of its levels.
    const pool = ENCHANTMENTS.filter((e) => (l.ench === 'any' ? !e.elsewhere && (l.item === 'book' || e.on(def)) : l.ench === e.id || l.ench!.includes(e.id))), e = pool[r.nextInt(pool.length)];
    if (e) { s.ench = { [e.id]: 1 + r.nextInt(e.max) }; if (l.item === 'book') s.item = ENCHANTED_BOOK; }
  }
  return s;
}
/** vanilla #on_random_loot. */
const RANDOM_POOL = ENCHANTMENTS.filter((e) => !e.elsewhere);

/** Spread it over a chest: stacks are split at random while there is room (vanilla LootTable.fill and shuffleAndSplitItems). */
export function fillChest(items: (ItemStack | null)[], table: string, seed: number, maps?: MapMaker): void {
  const r = new Random(seed ^ 0x10075eed), free = items.flatMap((s, i) => (s ? [] : [i]));
  for (let i = free.length - 1; i > 0; i--) { const j = r.nextInt(i + 1); [free[i], free[j]] = [free[j], free[i]]; }
  const whole: ItemStack[] = [], split: ItemStack[] = [];
  for (const s of rollLoot(table, seed, maps)) {
    const max = maxStack(s.item);
    for (let left = s.count; left > 0; left -= max) { const n = Math.min(left, max); (n > 1 ? split : whole).push({ ...s, count: n }); }
  }
  while (free.length - whole.length - split.length > 0 && split.length > 0) {
    const s = split.splice(r.nextInt(split.length), 1)[0], n = 1 + r.nextInt(Math.floor(s.count / 2));
    for (const half of [{ ...s, count: s.count - n }, { ...s, count: n }]) (half.count > 1 && r.next() < 0.5 ? split : whole).push(half);
  }
  const all = [...whole, ...split];
  for (let i = all.length - 1; i > 0; i--) { const j = r.nextInt(i + 1); [all[i], all[j]] = [all[j], all[i]]; }
  for (const s of all) { const slot = free.pop(); if (slot === undefined) return; items[slot] = s; }
}
