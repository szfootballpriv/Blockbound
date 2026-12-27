import type { ItemStack } from '../inventory/Inventory';
import type { Enchants } from '../inventory/enchantments';

/** What lies in the chests of the games in which one starts with little. A line: the thing, how often it comes, how many, and what it is enchanted with. */
type Line = [item: string, weight: number, count?: number | [number, number], enchants?: Record<string, number>];
/** Out of each group so many lines, no line twice. */
type Table = readonly { take: number | [number, number]; from: readonly Line[] }[];

const many = (n: number | [number, number] | undefined, r: () => number): number => (n === undefined ? 1 : typeof n === 'number' ? n : n[0] + Math.floor(r() * (n[1] - n[0] + 1)));
export function pull(t: Table, r: () => number): ItemStack[] {
  const out: ItemStack[] = [];
  for (const g of t) {
    const left = [...g.from];
    for (let k = many(g.take, r); k > 0 && left.length; k--) {
      let x = r() * left.reduce((n, l) => n + l[1], 0), i = 0;
      while (i < left.length - 1 && (x -= left[i][1]) >= 0) i++;
      const [item, , count, enchants] = left.splice(i, 1)[0];
      out.push({ item: `blockbound:${item}`, count: many(count, r), ...(enchants ? { ench: { ...enchants } as Enchants } : {}) });
    }
  }
  return out;
}

const IRON: Line[] = [['iron_helmet', 3], ['iron_chestplate', 3], ['iron_leggings', 3], ['iron_boots', 3]];
/** Sky Battle: from the chests one starts beside (0) to the golden one in the middle (4). */
export const SKY_LOOT: readonly Table[] = [
  [
    { take: 1, from: [['iron_helmet', 1], ['iron_boots', 1], ['chainmail_chestplate', 1], ['chainmail_leggings', 1]] },
    { take: 1, from: [['cooked_beef', 2, 4], ['bread', 2, 6]] },
    { take: [1, 2], from: [['arrow', 3, [3, 5]], ['snowball', 3, 6], ['egg', 1, 6], ['cobweb', 1, 1]] },
  ],
  [
    { take: [1, 2], from: IRON },
    { take: [2, 3], from: [['iron_sword', 3], ['stone_axe', 2], ['arrow', 4, [4, 8]], ['snowball', 3, 8], ['cobweb', 2, 2], ['tnt', 3, 2], ['creeper_spawn_egg', 2, 1], ['fishing_rod', 2], ['shield', 2], ['golden_apple', 2, 1], ['bread', 1, 4], ['swiftness_potion', 2], ['leaping_potion', 1], ['healing_potion', 2]] },
  ],
  [
    { take: [1, 2], from: [...IRON.map(([i, w]): Line => [i, w, 1, { protection: 1 }]), ['diamond_helmet', 2], ['diamond_boots', 2]] },
    { take: [3, 4], from: [['iron_sword', 3, 1, { sharpness: 1 }], ['iron_axe', 2], ['bow', 2, 1, { power: 1 }], ['arrow', 4, [6, 10]], ['crossbow', 1], ['tnt', 3, [2, 4]], ['creeper_spawn_egg', 3, 2], ['cobweb', 2, 3], ['golden_apple', 3, 1], ['ender_pearl', 2, 1], ['splash_healing_potion', 2, 1], ['splash_harming_potion', 2, 1], ['splash_slowness_potion', 1, 1], ['wind_charge', 2, 3]] },
  ],
  [
    { take: [1, 2], from: [['diamond_chestplate', 2], ['diamond_leggings', 2], ['diamond_helmet', 2, 1, { protection: 1 }], ['diamond_boots', 2, 1, { protection: 1 }], ['iron_chestplate', 2, 1, { protection: 2 }]] },
    { take: [3, 4], from: [['diamond_sword', 3], ['diamond_axe', 2], ['bow', 2, 1, { power: 2 }], ['crossbow', 2, 1, { quick_charge: 2 }], ['arrow', 3, [8, 12]], ['spectral_arrow', 1, 6], ['golden_apple', 4, 2], ['ender_pearl', 3, 2], ['strength_potion', 2], ['regeneration_potion', 2], ['splash_healing_potion', 2, 2], ['tnt', 2, 5], ['creeper_spawn_egg', 2, 3]] },
  ],
  [
    { take: 1, from: [['diamond_sword', 2, 1, { sharpness: 2 }], ['diamond_axe', 1, 1, { sharpness: 1 }], ['bow', 1, 1, { power: 3, punch: 1 }]] },
    { take: 1, from: [['diamond_chestplate', 2, 1, { protection: 2 }], ['diamond_leggings', 1, 1, { protection: 2 }]] },
    { take: 1, from: [['golden_apple', 1, 3]] },
    { take: 2, from: [['ender_pearl', 2, 3], ['strength_potion', 1], ['arrow', 2, 16], ['splash_healing_potion', 1, 3]] },
  ],
];
