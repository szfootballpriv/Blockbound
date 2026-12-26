import { getItem } from './items';
import { POTION_FORMS, POTION_IDS, potionItem, type PotionForm, type PotionId } from './potions';

/**
 * What a brewing stand makes of what (vanilla PotionBrewing). Kinds are data:
 * from a potion and an ingredient to another potion, the same whether it is to
 * drink, to throw or to linger; and from one of those forms to the next.
 */
export const BREW_TICKS = 400;
/** Brews to a piece of blaze powder. */
export const FUEL_USES = 20;
export const BREWING_FUEL = 'blockbound:blaze_powder';

const MIXES = new Map<string, PotionId>();
const INGREDIENTS = new Set<string>();
const mix = (from: PotionId, item: string, to: PotionId) => { MIXES.set(`${from}+blockbound:${item}`, to); INGREDIENTS.add(`blockbound:${item}`); };

// Water: what makes a base, and what comes to nothing much.
mix('water', 'nether_wart', 'awkward');
mix('water', 'glowstone_dust', 'thick');
for (const i of ['redstone', 'sugar', 'rabbit_foot', 'glistering_melon_slice', 'spider_eye', 'magma_cream', 'blaze_powder', 'ghast_tear',
  'breeze_rod', 'cobweb', 'slime_block', 'stone', 'ice_ball']) mix('water', i, 'mundane');
mix('water', 'fermented_spider_eye', 'weakness');
// Awkward potions take one thing each.
for (const [i, to] of [['sugar', 'swiftness'], ['rabbit_foot', 'leaping'], ['glistering_melon_slice', 'healing'], ['spider_eye', 'poison'], ['pufferfish', 'water_breathing'], ['magma_cream', 'fire_resistance'],
  ['golden_carrot', 'night_vision'], ['blaze_powder', 'strength'], ['ghast_tear', 'regeneration'], ['turtle_helmet', 'turtle_master'], ['phantom_membrane', 'slow_falling'],
  ['stone', 'infested'], ['slime_block', 'oozing'], ['cobweb', 'weaving'], ['breeze_rod', 'wind_charged'], ['ice_ball', 'freezing']] as const) mix('awkward', i, to);
// Redstone lengthens and glowstone strengthens, where there is such a potion.
const kind = new Set<string>(POTION_IDS);
for (const id of POTION_IDS) {
  if (kind.has(`long_${id}`)) mix(id, 'redstone', `long_${id}` as PotionId);
  if (kind.has(`strong_${id}`)) mix(id, 'glowstone_dust', `strong_${id}` as PotionId);
}
// A fermented eye turns them into their opposite.
for (const [from, to] of [['healing', 'harming'], ['strong_healing', 'strong_harming'], ['poison', 'harming'], ['long_poison', 'harming'], ['strong_poison', 'strong_harming'], ['swiftness', 'slowness'], ['long_swiftness', 'long_slowness'],
  ['leaping', 'slowness'], ['long_leaping', 'long_slowness'], ['night_vision', 'invisibility'], ['long_night_vision', 'long_invisibility']] as const) mix(from, 'fermented_spider_eye', to);

/** Which form an ingredient makes of another (vanilla containerMixes). */
const FORMS: Record<string, [PotionForm, PotionForm]> = { 'blockbound:gunpowder': ['drink', 'splash'], 'blockbound:dragon_breath': ['splash', 'lingering'] };
for (const i of Object.keys(FORMS)) INGREDIENTS.add(i);

const formOf = (item: string): PotionForm => { const d = getItem(item)!; return d.lingers ? 'lingering' : d.splash ? 'splash' : 'drink'; };

/** The item a bottle becomes with an ingredient, or null when the two do nothing together. */
export function brew(bottle: string, ingredient: string): string | null {
  const id = getItem(bottle)?.potion;
  if (!id) return null;
  const form = formOf(bottle), step = FORMS[ingredient];
  // (Potions of luck come from nowhere and go nowhere, as in vanilla.)
  if (step) return step[0] === form && id !== 'luck' ? potionItem(id, step[1]) : null;
  const to = MIXES.get(`${id}+${ingredient}`);
  return to ? potionItem(to, form) : null;
}

export const isIngredient = (item: string): boolean => INGREDIENTS.has(item);
/** What can stand under the spouts: any bottle, full or empty. */
export const isBottle = (item: string): boolean => item === 'blockbound:glass_bottle' || !!getItem(item)?.potion;

/** Every brew there is: bottle, ingredient, result. */
export function allBrews(): [string, string, string][] {
  return POTION_FORMS.flatMap((form) => POTION_IDS.flatMap((id) => [...INGREDIENTS].flatMap((i) => {
    const from = potionItem(id, form), to = brew(from, i);
    return to ? [[from, i, to] as [string, string, string]] : [];
  })));
}

/** The shortest way to a potion, from a water bottle, as its ingredients one after another. */
export function brewPath(item: string): string[] | null {
  const start = potionItem('water', 'drink'), seen = new Map<string, string[]>([[start, []]]), queue = [start];
  for (let at = queue.shift(); at; at = queue.shift()) {
    if (at === item) return seen.get(at)!;
    for (const i of INGREDIENTS) { const to = brew(at, i); if (to && !seen.has(to)) { seen.set(to, [...seen.get(at)!, i]); queue.push(to); } }
  }
  return null;
}
