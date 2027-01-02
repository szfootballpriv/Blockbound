import { copyStack, fitsInBox, maxStack, sameItem, type ItemStack } from './Inventory';
import { getItem } from './items';

/**
 * Bundles: a bag for odds and ends. There is room for a stack's worth in all,
 * whatever it is made up of (vanilla BundleContents, BundleItem). What lies in
 * one is a list with the last thing put in at its head, and never changed in
 * place. Both sides of the line go by these rules (net/bag.ts).
 */

/** A bundle full to the brim, in parts of sixty-four. */
export const FULL = 64;
export const isBundle = (s: ItemStack | null | undefined): s is ItemStack => !!s && getItem(s.item)?.use === 'pouch';

/** How much room one of these takes up: what fits sixteen times in a slot fits sixteen times in here, and a bundle counts with all that is in it. */
export function weightOf(s: ItemStack): number {
  if (isBundle(s)) return FULL / 16 + filled(s);
  const { hive, item } = s as ItemStack;
  return hive?.bees.length ? FULL : FULL / maxStack(item);
}
export const filled = (b: ItemStack): number => (b.bundle ?? []).reduce((n, s) => n + weightOf(s) * s.count, 0);
/** How many of `s` there is still room for. */
export const roomIn = (b: ItemStack, s: ItemStack): number => (fitsInBox(s.item) ? Math.max(0, Math.floor((FULL - filled(b)) / weightOf(s))) : 0);

/** So many of `s` go into `b` as there is room for. Says how many; `s` stays as it is. */
export function putIn(b: ItemStack, s: ItemStack): number {
  const n = Math.min(s.count, roomIn(b, s));
  if (n <= 0) return 0;
  const inside = b.bundle ?? [], i = maxStack(s.item) > 1 ? inside.findIndex((o) => sameItem(o, s)) : -1;
  const whole = copyStack(s, n + (i >= 0 ? inside[i].count : 0));
  delete whole.chosen;
  b.bundle = [whole, ...inside.filter((_, k) => k !== i)];
  return n;
}
/** What was chosen comes out of it, or the last thing that went in. */
export function takeOut(b: ItemStack): ItemStack | null {
  const inside = b.bundle ?? [], i = b.chosen !== undefined && b.chosen < inside.length ? b.chosen : 0;
  delete b.chosen;
  if (!inside.length) return null;
  if (inside.length > 1) b.bundle = inside.filter((_, k) => k !== i); else delete b.bundle;
  return copyStack(inside[i]);
}

/** How many things its picture shows, in rows of four: with more than twelve kinds the last place says how many others there are (vanilla getNumberOfItemsToShow). */
export function shownIn(kinds: number): number {
  const over = kinds % 4;
  return Math.min(kinds, (kinds > 12 ? 11 : 12) - (over ? 4 - over : 0));
}
/** The next one along with the wheel: from none chosen down to the first or up to the last, and round (vanilla ScrollWheelHandler). */
export function nextChoice(now: number | undefined, step: number, kinds: number): number {
  const n = shownIn(kinds);
  return n ? (Math.max(-1, (now ?? -1) + Math.sign(step)) + n) % n : -1;
}

/** One of the things in it is pointed at, to come out next; -1: none of them (vanilla handleBundleItemSelectedPacket). */
export function pointAt(s: ItemStack | null, index: number): void {
  if (!isBundle(s)) return;
  if (index >= 0 && index < shownIn(s.bundle?.length ?? 0)) s.chosen = index; else delete s.chosen;
}

export interface BundleClick { c: ItemStack | null; s: ItemStack | null; /** What it sounds like. */ sound: 'insert' | 'insert_fail' | 'remove_one' | null }
/**
 * A click with `c` at the pointer and `s` in the slot, when one of them is a
 * bundle: what the two are then; null where it is a click like any other
 * (vanilla overrideStackedOnOther and overrideOtherStackedOnMe). `whole`: what
 * lies in the slot can only be taken all at once.
 */
export function bundleClick(c: ItemStack | null, s: ItemStack | null, button: 0 | 1, whole = false, may: (s: ItemStack) => boolean = () => true, most: (item: string) => number = maxStack): BundleClick | null {
  const less = (x: ItemStack, n: number) => (x.count > n ? copyStack(x, x.count - n) : null);
  if (button === 0 && isBundle(c) && s) {
    const b = copyStack(c), n = whole && roomIn(b, s) < s.count ? 0 : putIn(b, s);
    return { c: b, s: n ? less(s, n) : s, sound: n ? 'insert' : 'insert_fail' };
  }
  if (whole) return null;
  if (button === 1 && isBundle(c) && !s) {
    const b = copyStack(c), out = takeOut(b);
    if (!out) return { c, s, sound: null };
    const n = may(out) ? Math.min(out.count, most(out.item)) : 0;
    if (n < out.count) putIn(b, copyStack(out, out.count - n));
    return { c: b, s: n ? copyStack(out, n) : null, sound: n === out.count ? 'remove_one' : null };
  }
  if (!isBundle(s) || (button === 0) !== !!c) return null;
  const b = copyStack(s);
  if (!c) return { c: takeOut(b), s: b, sound: s.bundle ? 'remove_one' : null };
  const n = putIn(b, c);
  delete b.chosen;
  return { c: n ? less(c, n) : c, s: b, sound: n ? 'insert' : 'insert_fail' };
}

let deep = 0;
/** What a save or a message says lies in one: only what there is, and no more than fits. */
export function cleanBundle(v: unknown, clean: (s: ItemStack) => ItemStack): ItemStack[] | undefined {
  if (!Array.isArray(v) || deep >= 16) return undefined;
  deep++;
  const b: ItemStack = { item: 'blockbound:bundle', count: 1 };
  for (const o of v.slice(0, FULL).reverse()) if (o && typeof o.item === 'string' && getItem(o.item) && o.count > 0) putIn(b, clean(o));
  deep--;
  return b.bundle;
}
