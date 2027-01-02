import { enchantLevel } from './enchantments';
import type { ItemStack } from './Inventory';
import { getItem } from './items';

/** What the page and the server both know of tridents (vanilla TridentItem). */

/** Ticks it has to be held back before letting go throws it. */
export const HURL_TICKS = 10;
/** Blocks a tick it flies at. */
export const HURL_SPEED = 2.5;
/** Ticks Riptide spins whoever holds it, the damage of running into somebody then, and how far off the ground it lifts them at first. */
export const SPIN_TICKS = 20, SPIN_DAMAGE = 8, SPIN_LIFT = 1.1999999284744263;
/** How hard Riptide pulls along the look (blocks a tick). */
export const spinPush = (level: number): number => (level > 0 ? 1.5 + 0.75 * (level - 1) : 0);

/** Can it be thrown? Not with its last bit of durability; with Riptide only by somebody who is wet. */
export function mayHurl(s: ItemStack | null | undefined, wet: () => boolean): boolean {
  const def = s ? getItem(s.item) : undefined;
  return !!s && def?.use === 'hurl' && (s.damage ?? 0) < def.maxDamage - 1 && (!enchantLevel(s, 'riptide') || wet());
}
