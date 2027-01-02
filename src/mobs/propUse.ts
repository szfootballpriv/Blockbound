import { getItem } from '../inventory/items';
import { isFrame, touchedSlot, type Prop } from './props';
import type { MobType } from './defs';

/** Where an armor stand has something, or puts it. */
export type StandSlot = 'feet' | 'legs' | 'chest' | 'head' | 'mainhand' | 'offhand';

/** Where a thing is worn or held (vanilla getEquipmentSlotForItem). */
export function slotFor(item: string): StandSlot {
  const d = getItem(item);
  if (d?.armor) return d.armor.slot;
  if (d?.hat || /_(skull|head)$|:carved_pumpkin$/.test(item)) return 'head';
  return d?.use === 'block' ? 'offhand' : 'mainhand';
}
const BAR: Record<StandSlot, number> = { mainhand: 0, feet: 1, legs: 2, chest: 3, head: 4, offhand: 5 };

/**
 * Which slot of an armor stand a hand with this (or nothing) in it gets at,
 * touching it so far above its foot; null when nothing comes of it
 * (vanilla ArmorStand.interactAt and swapItem).
 */
export function standSlot(p: Prop, has: (slot: StandSlot) => boolean, item: string | null, count: number, high: number): StandSlot | null {
  const s = p.stand ?? {}, bars = s.barred ?? 0, shut = (slot: StandSlot) => (bars >> BAR[slot] & 1) !== 0 || (slot === 'offhand' && !s.arms);
  if (s.spot || item === 'blockbound:name_tag') return null;
  let slot: StandSlot;
  if (!item) {
    const at = touchedSlot(high, !!s.small, has);
    slot = shut(at) ? 'mainhand' : at;
    if (!has(slot)) return null;
  } else {
    slot = slotFor(item);
    if (shut(slot) || ((slot === 'mainhand' || slot === 'offhand') && !s.arms)) return null;
  }
  const was = has(slot);
  if ((was && bars >> BAR[slot] + 8 & 1) || (!was && bars >> BAR[slot] + 16 & 1)) return null;
  return item && count > 1 && was ? null : slot;
}

/** Does a hand on it do something (so that what is in the hand is not used as well)? */
export function propActs(type: MobType, p: Prop, has: (slot: StandSlot) => boolean, item: string | null, count: number, high: number, sneaking: boolean): boolean {
  if (isFrame(type)) return !p.fixed && (!!p.item || !!item);
  if (type === 'armor_stand') return standSlot(p, has, item, count, high) !== null;
  return type === 'cushion' ? !sneaking : type === 'interaction' && !!p.answers;
}
