import { enchantList, isEnchanted } from '../inventory/enchantments';
import type { ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';

/** What an item says about itself: its name, coloured by how rare it is, and the lines under it (vanilla ItemStack.getTooltipLines). */

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const RISEN = { common: 'rare', uncommon: 'rare', rare: 'epic', epic: 'epic' } as const;

/** The colour class of a name: enchanted things are a step rarer (vanilla ItemStack.getRarity). */
export function nameClass(s: ItemStack): string {
  const own = getItem(s.item)?.rarity ?? 'common';
  const rarity = isEnchanted(s) ? RISEN[own] : own;
  return `${rarity === 'common' ? '' : `rarity-${rarity}`}${s.name ? ' named' : ''}`.trim();
}

/** Does it shimmer (vanilla ItemStack.hasFoil)? */
export const glints = (s: ItemStack | null | undefined): boolean => !!s && (isEnchanted(s) || !!getItem(s.item)?.glint);

export const nameOf = (s: ItemStack): string => s.name ?? getItem(s.item)?.displayName ?? s.item;

export const nameHtml = (s: ItemStack): string => `<span class="${nameClass(s)}">${esc(nameOf(s))}</span>`;

/** The whole tooltip as HTML ('' for nothing). */
export function tooltipHtml(s: ItemStack | null | undefined): string {
  if (!s) return '';
  const def = getItem(s.item), lines = [nameHtml(s)];
  if (s.loaded) lines.push('Projectile: Arrow'); // vanilla ChargedProjectiles.addToTooltip
  for (const { name, curse } of enchantList(s.ench)) lines.push(`<span class="${curse ? 'curse' : 'lore'}">${esc(name)}</span>`);
  if (def && def.maxDamage > 0 && s.damage) lines.push(`Durability: ${def.maxDamage - s.damage} / ${def.maxDamage}`);
  return lines.join('\n');
}
