import { ARMOR_SLOTS, getItem } from '../../inventory/items';
import type { ItemStack } from '../../inventory/Inventory';
import { enchantLevel } from '../../inventory/enchantments';
import type { Want } from './teamTalk';

export const bare = (s: ItemStack | null | undefined): string => s?.item.slice(11) ?? '';
/** What a thing is worth to have, to tell better from worse. */
export const armorOf = (s: ItemStack | null | undefined): number => { const a = s ? getItem(s.item)?.armor : undefined; return a ? a.defense * 2 + a.toughness + enchantLevel(s, 'protection') * 1.5 : 0; };
export const bladeOf = (s: ItemStack | null | undefined): number => { const t = s ? getItem(s.item)?.tool : undefined; return t && (t.kind === 'sword' || t.kind === 'axe') ? t.attackDamage * Math.min(t.attackSpeed, 2) + enchantLevel(s, 'sharpness') * 1.2 : 0; };

interface Bag { slots: readonly (ItemStack | null)[]; armor?: readonly (ItemStack | null)[] }
const KINDS: Record<Exclude<Want, 'armor' | 'weapon' | 'anything'>, RegExp> = {
  food: /^(cooked_|bread$|golden_carrot$|baked_potato$|apple$)/, arrows: /arrow$/, bow: /^(bow|crossbow)$/, blocks: /(_wool|_concrete|_planks|^cobblestone|^stone)$/, potion: /potion$/, pearl: /^ender_pearl$/, apple: /golden_apple$/, lapis: /^lapis_lazuli$/,
};
const WORN = ['helmet', 'chestplate', 'leggings', 'boots'];

/**
 * What one can do without for somebody else: in which slot it is, how many of
 * it, and what it is called. Nobody gives away the only sword they have.
 * `to`: what the other one has, so that it is of use to them.
 */
export function spare(from: Bag, what: Want, to?: Bag): { slot: number; n: number | 'all'; name: string } | null {
  const s = from.slots, name = (i: number) => getItem(s[i]!.item)?.displayName.toLowerCase() ?? 'something';
  if (what === 'armor') {
    let best = -1, most = 0.01;
    s.forEach((o, i) => { const part = o && getItem(o.item)?.armor?.slot; if (!part || !WORN.some((w) => bare(o).endsWith(w))) return; const k = ARMOR_SLOTS.indexOf(part), better = armorOf(o) - Math.max(armorOf(to?.armor?.[k]), ...(to?.slots ?? []).map((q) => (q && getItem(q.item)?.armor?.slot === part ? armorOf(q) : 0))); if (better > most) { most = better; best = i; } });
    return best < 0 ? null : { slot: best, n: 'all', name: name(best) };
  }
  if (what === 'weapon') {
    const mine = s.map((o, i) => ({ i, v: bladeOf(o) })).filter((o) => o.v > 0).sort((a, b) => b.v - a.v)[1];
    return mine && (!to || mine.v > Math.max(0, ...to.slots.map(bladeOf)) + 0.01) ? { slot: mine.i, n: 'all', name: name(mine.i) } : null;
  }
  if (what === 'anything') { for (const w of ['armor', 'weapon', 'apple', 'food', 'arrows', 'blocks'] as const) { const g = spare(from, w, to); if (g) return g; } return null; }
  const all = s.map((o, i) => ({ i, o })).filter(({ o }) => o && KINDS[what].test(bare(o))), total = all.reduce((n, { o }) => n + o!.count, 0), least = all.sort((a, b) => a.o!.count - b.o!.count)[0];
  if (!least) return null;
  const only = all.length === 1;
  // The bow with the arrows stays, and so does the last bite.
  if (what === 'bow') return only ? null : { slot: least.i, n: 'all', name: name(least.i) };
  if (what === 'food' && total < 2) return null;
  return { slot: least.i, n: !only || total === 1 ? 'all' : what === 'apple' || what === 'pearl' || what === 'potion' ? 1 : Math.min(8, Math.ceil(total / 2)), name: name(least.i) };
}
