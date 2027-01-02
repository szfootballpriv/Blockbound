import { sanitize, type ItemStack } from './Inventory';

/**
 * Nine hotbars kept for later, for all worlds of this device (vanilla
 * HotbarManager): saved with one key held and a number, brought back with
 * another, in creative mode.
 */
export const SAVED_HOTBARS = 9;
export type Hotbar = (ItemStack | null)[];
const KEY = 'blockbound:hotbars';

export function readHotbars(): Hotbar[] {
  let v: unknown = null;
  try { v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* none, or not to be read */ }
  return Array.from({ length: SAVED_HOTBARS }, (_, row) => {
    const r = Array.isArray(v) && Array.isArray(v[row]) ? (v[row] as unknown[]) : [];
    return Array.from({ length: 9 }, (_, i) => { const s = r[i] as ItemStack | null | undefined; return s && typeof s === 'object' && typeof s.item === 'string' ? sanitize(s) : null; });
  });
}
export function saveHotbar(row: number, bar: readonly (ItemStack | null)[]): void {
  const all = readHotbars();
  all[row] = Array.from({ length: 9 }, (_, i) => (bar[i] ? structuredClone(bar[i]) : null));
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage full / disabled */ }
}
