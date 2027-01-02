import { PAINTINGS } from '../mobs/props';
import { enchantList, isEnchanted } from '../inventory/enchantments';
import { ARROW_SCALE, LINGERING_SCALE, POTIONS, arrowName, type PotionEffect, type PotionId } from '../inventory/potions';
import { EFFECTS, clock, effectName } from '../mobs/effects';
import { TRIM_MATERIALS, TRIM_PATTERNS, trimTemplate } from '../inventory/trims';
import { BANNER_PATTERNS, bannerPattern } from '../inventory/bannerPatterns';
import { discOf } from '../inventory/discs';
import { COPIES } from '../inventory/books';
import { MAP_KINDS } from '../game/maps';
import { loadedTip, type ItemStack } from '../inventory/Inventory';
import { FIREWORK_INK, type Burst, type FireworkStar } from '../inventory/endItems';
import { getItem, type ItemDef } from '../inventory/items';
import { UPGRADE } from '../inventory/stations';
import { FULL, filled, isBundle, shownIn } from '../inventory/bundles';
import { stackHtml } from './icons';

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
export const glints = (s: ItemStack | null | undefined): boolean => !!s && (isEnchanted(s) || !!s.lodestone || !!getItem(s.item)?.glint);

export const nameOf = (s: ItemStack): string => s.name ?? (s.lodestone ? 'Lodestone Compass' : undefined) ?? (s.map?.kind ? MAP_KINDS[s.map.kind].name : undefined) ?? (s.book?.signed?.title || undefined) ?? getItem(s.item)?.displayName ?? s.item;

const colourName = (c: string): string => c.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
export const nameHtml = (s: ItemStack): string => `<span class="${nameClass(s)}">${esc(nameOf(s))}</span>`;

/** What a potion does, for how long, and what that means for whoever drinks it (vanilla PotionContents.addPotionTooltip). */
function potionLines(id: PotionId, scale: number): string[] {
  const { effects } = POTIONS[id];
  if (!effects.length) return ['<span class="lore">No Effects</span>'];
  const bad = (e: PotionEffect) => (e.id === 'instant_damage' || (e.id !== 'instant_health' && !!EFFECTS[e.id].bad));
  const lines = effects.map((e) => `<span class="${bad(e) ? 'curse' : 'boon'}">${esc(effectName(e.id, e.amplifier))}${e.duration > 20 ? ` (${clock(Math.floor(e.duration * scale))})` : ''}</span>`);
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
  const a = def.armor, h = def.horseArmor ?? def.nautilusArmor;
  // Knockback resistance is shown ten times over: a tenth of a knock is one point.
  if (a) return [...when(`on ${WORN_ON[a.slot]}`), ...plus(a.defense, 'Armor'), ...plus(a.toughness, 'Armor Toughness'), ...plus((a.steady ?? 0) * 10, 'Knockback Resistance')];
  if (h) return [...when('Equipped'), ...plus(h.defense, 'Armor'), ...plus(h.toughness, 'Armor Toughness'), ...plus(h.material === 'netherite' ? 1 : 0, 'Knockback Resistance')];
  return [];
}

const SHAPES: Record<Burst, string> = { small_ball: 'Small Ball', large_ball: 'Large Ball', star: 'Star-shaped', creeper: 'Creeper-shaped', burst: 'Burst' };
const inkName = (c: number): string => { const n = Object.keys(FIREWORK_INK).find((k) => FIREWORK_INK[k] === c); return n ? colourName(n) : 'Custom'; };
/** What a firework star does (vanilla FireworkExplosion.addToTooltip). */
function starLines(s: FireworkStar): string[] {
  return [SHAPES[s.shape], s.colours.map(inkName).join(', '), ...(s.fades ? [`Fade to ${s.fades.map(inkName).join(', ')}`] : []), ...(s.trail ? ['Trail'] : []), ...(s.twinkle ? ['Twinkle'] : [])];
}

/** What lies in a bundle, in rows of four from the bottom up, and how full it is (vanilla ClientBundleTooltip). */
function bundleHtml(s: ItemStack): string {
  const all = s.bundle ?? [], n = shownIn(all.length), rows = Math.ceil(all.length > 12 ? 3 : all.length / 4), full = filled(s) / FULL, cells: string[] = [];
  if (!all.length) cells.push('<p>Can hold a mixed stack of items</p>');
  for (let i = all.length > 12 ? n + 1 : n; i < rows * 4; i++) cells.push('<i class="none"></i>');
  for (let i = 0; i < n; i++) cells.push(`<i${i === s.chosen ? ' class="on"' : ''}>${stackHtml(all[i])}</i>`);
  if (all.length > n) cells.push(`<i class="none">+${all.slice(n).reduce((k, o) => k + o.count, 0)}</i>`);
  const next = s.chosen !== undefined ? all[s.chosen] : undefined;
  return `<div class="bundle-tip">${next ? `<b>${nameHtml(next)}</b>` : ''}${cells.join('')}<u class="${full >= 1 ? 'full' : ''}"><s style="width:${Math.min(1, full) * 100}%"></s><em>${full >= 1 ? 'Full' : all.length ? '' : 'Empty'}</em></u></div>`;
}

/** The whole tooltip as HTML ('' for nothing). */
export function tooltipHtml(s: ItemStack | null | undefined): string {
  if (!s) return '';
  const def = getItem(s.item), lines = [nameHtml(s)];
  if (isBundle(s)) lines[0] += bundleHtml(s);
  if (def?.potion) lines.push(...potionLines(def.potion, def.lingers ? LINGERING_SCALE : 1));
  if (def?.tip) lines.push(...potionLines(def.tip, ARROW_SCALE));
  // vanilla SmithingTemplateItem: what it is for.
  if (s.item === UPGRADE) lines.push('<span class="lore">Smithing Template</span>', '', '<span class="lore">Applies to:</span>', ' <span class="applies">Diamond Equipment</span>', '<span class="lore">Ingredients:</span>', ' <span class="applies">Netherite Ingot</span>');
  const template = Object.keys(TRIM_PATTERNS).find((k) => trimTemplate(k) === s.item);
  if (template) lines.push('<span class="lore">Smithing Template</span>', '', '<span class="lore">Applies to:</span>', ' <span class="applies">Armor</span>', '<span class="lore">Ingredients:</span>', ' <span class="applies">Ingots &amp; Crystals</span>');
  const disc = discOf(s.item), sheet = BANNER_PATTERNS.find((b) => b.item === s.item);
  // vanilla PaintingVariant tooltip: what it is called, by whom, and how large; one that is not chosen yet says so.
  if (s.item === 'blockbound:painting') { const p = s.art && PAINTINGS[s.art]; lines.push(...(p ? [`<span class="painted">${esc(p[2])}</span>`, '<span class="lore">BLOCKBOUND</span>', `<span class="lore white">${p[0]}x${p[1]}</span>`] : ['<span class="lore">Random variant</span>'])); }
  // vanilla WrittenBookContent.addToTooltip.
  if (s.book?.signed) lines.push(...(s.book.signed.author ? [`<span class="lore">by ${esc(s.book.signed.author)}</span>`] : []), `<span class="lore">${COPIES[s.book.signed.copy]}</span>`);
  if (s.map) lines.push(`<span class="lore">${s.map.turn === 'grow' ? 'Bigger' : s.map.turn === 'lock' ? 'Locked' : `#${s.map.id}`}</span>`);
  if (s.contents) {
    // vanilla ItemContainerContents.addToTooltip: the first five things, and how many more.
    const all = s.contents.filter((c): c is ItemStack => !!c);
    for (const c of all.slice(0, 5)) lines.push(`<span class="lore white">${esc(c.name || (getItem(c.item)?.displayName ?? c.item))} x${c.count}</span>`);
    if (all.length > 5) lines.push(`<span class="lore white"><i>and ${all.length - 5} more...</i></span>`);
  }
  if (s.item === 'blockbound:firework_rocket') {
    lines.push(`<span class="lore">Flight Duration: ${s.rocket?.flight ?? 1}</span>`);
    for (const star of s.rocket?.stars ?? []) lines.push(...starLines(star).map((l, i) => `<span class="lore">${i ? '&nbsp;&nbsp;' : ''}${l}</span>`));
  }
  if (s.star) lines.push(...starLines(s.star).map((l) => `<span class="lore">${l}</span>`));
  if (disc) lines.push(`<span class="lore">BLOCKBOUND - ${esc(disc.title)}</span>`);
  if (sheet) lines.push(`<span class="lore">${esc(sheet.name)}</span>`);
  for (const [pattern, colour] of s.patterns ?? []) lines.push(`<span class="lore">${esc(colourName(colour))} ${esc(bannerPattern(pattern)?.name ?? '')}</span>`);
  if (s.trim) { const m = TRIM_MATERIALS[s.trim.material], c = `#${m.colour.toString(16).padStart(6, '0')}`; lines.push('<span class="lore">Upgrade:</span>', ` <span style="color:${c}">${esc(TRIM_PATTERNS[s.trim.pattern].name)} Armor Trim</span>`, ` <span style="color:${c}">${esc(m.name)} Material</span>`); }
  if (s.loaded) lines.push(`Projectile: ${/rocket/i.test(s.loaded) ? 'Firework Rocket' : /spectral/i.test(s.loaded) ? 'Spectral Arrow' : loadedTip(s.loaded) ? arrowName(loadedTip(s.loaded)!) : 'Arrow'}`); // vanilla ChargedProjectiles.addToTooltip
  for (const { name, curse } of enchantList(s.ench)) lines.push(`<span class="${curse ? 'curse' : 'lore'}">${esc(name)}</span>`);
  if (def) lines.push(...attributeLines(def));
  if (def && def.maxDamage > 0 && s.damage) lines.push(`Durability: ${def.maxDamage - s.damage} / ${def.maxDamage}`);
  if (s.entity) lines.push('<span class="lore"><i>(With what it holds)</i></span>');
  if (TIPS.advanced) {
    // vanilla F3+H.
    if (def && def.maxDamage > 0 && !s.damage) lines.push(`Durability: ${def.maxDamage} / ${def.maxDamage}`);
    lines.push(`<span class="faint">${esc(s.item.replace('blockbound:', 'minecraft:'))}</span>`);
    const parts = Object.keys(s).filter((k) => k !== 'item' && k !== 'count').length;
    if (parts) lines.push(`<span class="faint">${parts} component(s)</span>`);
  }
  return isBundle(s) ? lines[0] + lines.slice(1).join('\n') : lines.join('\n');
}
/** More about every thing one points at (F3+H). */
export const TIPS = { advanced: false };
