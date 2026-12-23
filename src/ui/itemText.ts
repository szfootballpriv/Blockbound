import { enchantList, isEnchanted } from '../inventory/enchantments';
import { LINGERING_SCALE, POTIONS, type PotionEffect, type PotionId } from '../inventory/potions';
import { EFFECTS, clock, effectName } from '../mobs/effects';
import type { ItemStack } from '../inventory/Inventory';
import { getItem, type ItemDef } from '../inventory/items';
import { UPGRADE } from '../inventory/stations';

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

/** What a potion does, for how long, and what that means for whoever drinks it (vanilla PotionContents.addPotionTooltip). */
function potionLines(id: PotionId, lingers: boolean): string[] {
  const { effects } = POTIONS[id];
  if (!effects.length) return ['<span class="lore">No Effects</span>'];
  const bad = (e: PotionEffect) => (e.id === 'instant_damage' || (e.id !== 'instant_health' && !!EFFECTS[e.id].bad));
  const lines = effects.map((e) => `<span class="${bad(e) ? 'curse' : 'boon'}">${esc(effectName(e.id, e.amplifier))}${e.duration > 20 ? ` (${clock(lingers ? e.duration * LINGERING_SCALE : e.duration)})` : ''}</span>`);
  const does = effects.flatMap((e) => {
    const n = e.amplifier + 1;
    const [by, what] = e.id === 'speed' ? [`+${20 * n}%`, 'Speed'] : e.id === 'slowness' ? [`-${15 * n}%`, 'Speed'] : e.id === 'strength' ? [`+${3 * n}`, 'Attack Damage']
      : e.id === 'weakness' ? [`-${4 * n}`, 'Attack Damage'] : e.id === 'jump_boost' ? [`+${n}`, 'Safe Fall Distance'] : e.id === 'luck' ? [`+${n}`, 'Luck'] : ['', ''];
    return by ? [`<span class="${by[0] === '-' ? 'curse' : 'boon'}">${by} ${what}</span>`] : [];
  });
  return does.length ? [...lines, '', '<span class="applied">When Applied:</span>', ...does] : lines;
}

const WORN_ON = { head: 'Head', chest: 'Body', legs: 'Legs', feet: 'Feet' } as const;
/** What it adds while held or worn (vanilla ItemStack.addAttributeTooltips): a weapon's own numbers in green, bonuses in blue. */
function attributeLines(def: ItemDef): string[] {
  const num = (n: number) => String(Math.round(n * 100) / 100), when = (s: string) => ['', `<span class="lore">When ${s}:</span>`];
  const plus = (n: number | undefined, what: string) => (n ? [`<span class="boon">+${num(n)} ${what}</span>`] : []);
  if (def.tool && def.tool.kind !== 'shears') return [...when('in Main Hand'), ` <span class="own">${num(def.tool.attackDamage)} Attack Damage</span>`, ` <span class="own">${num(def.tool.attackSpeed)} Attack Speed</span>`];
  const a = def.armor, h = def.horseArmor;
  // Knockback resistance is shown ten times over: a tenth of a knock is one point.
  if (a) return [...when(`on ${WORN_ON[a.slot]}`), ...plus(a.defense, 'Armor'), ...plus(a.toughness, 'Armor Toughness'), ...plus((a.steady ?? 0) * 10, 'Knockback Resistance')];
  if (h) return [...when('Equipped'), ...plus(h.defense, 'Armor'), ...plus(h.toughness, 'Armor Toughness'), ...plus(h.material === 'netherite' ? 1 : 0, 'Knockback Resistance')];
  return [];
}

/** The whole tooltip as HTML ('' for nothing). */
export function tooltipHtml(s: ItemStack | null | undefined): string {
  if (!s) return '';
  const def = getItem(s.item), lines = [nameHtml(s)];
  if (def?.potion) lines.push(...potionLines(def.potion, !!def.lingers));
  // vanilla SmithingTemplateItem: what it is for.
  if (s.item === UPGRADE) lines.push('<span class="lore">Smithing Template</span>', '', '<span class="lore">Applies to:</span>', ' <span class="applies">Diamond Equipment</span>', '<span class="lore">Ingredients:</span>', ' <span class="applies">Netherite Ingot</span>');
  if (s.loaded) lines.push('Projectile: Arrow'); // vanilla ChargedProjectiles.addToTooltip
  for (const { name, curse } of enchantList(s.ench)) lines.push(`<span class="${curse ? 'curse' : 'lore'}">${esc(name)}</span>`);
  if (def) lines.push(...attributeLines(def));
  if (def && def.maxDamage > 0 && s.damage) lines.push(`Durability: ${def.maxDamage - s.damage} / ${def.maxDamage}`);
  return lines.join('\n');
}
