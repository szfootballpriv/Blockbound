import type { ItemStack } from './Inventory';
import { getItem } from './items';

/** How full something is (vanilla getRedstoneSignalFromContainer): 0 when empty, else 1 to 15. */
export function fullness(items: readonly (ItemStack | null)[]): number {
  let sum = 0, any = false;
  for (const s of items) if (s) { any = true; sum += s.count / Math.min(64, getItem(s.item)?.maxStack ?? 64); }
  return any ? Math.floor(sum / items.length * 14) + 1 : 0;
}
