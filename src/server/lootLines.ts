/** How loot tables are written down: pools, each rolled so many times, a roll taking one line by its weight. */
export type Count = number | readonly [min: number, max: number];
export interface Line {
  item: string | null; w: number; n: Count;
  /** One of these enchantments, at any level ('any': whatever fits it). */
  ench?: string | readonly string[];
  /** Enchanted as a table would with so many levels. */
  levels?: Count;
  /** The part of its durability that remains. */
  left?: readonly [number, number];
  /** Another table is rolled in its place. */
  table?: string;
  /** A map to the nearest place of this kind. */
  map?: string;
  /** What the item keeps as its number (how bad an omen a bottle holds). */
  data?: Count;
}
export interface Pool { rolls: Count; lines: Line[]; /** How often the pool is rolled at all. */ chance?: number }
/** An item: its weight, how many, and what is special about it. */
export const L = (item: string, w = 1, n: Count = 1, more: Omit<Line, 'item' | 'w' | 'n'> = {}): Line => ({ item, w, n, ...more });
export const T = (table: string, w = 1): Line => ({ item: null, w, n: 0, table });
export const none = (w: number): Line => ({ item: null, w, n: 0 });
