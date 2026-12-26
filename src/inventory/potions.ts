import type { EffectId } from './items';

/**
 * Potions (vanilla Potions): what each does, for how long and how strongly.
 * Healing and harming act at once. `long_` ones have had redstone and
 * `strong_` ones glowstone dust. Every kind comes to drink, to throw
 * (splash), and to leave hanging in the air (lingering).
 */
export interface PotionEffect {
  id: EffectId | 'instant_health' | 'instant_damage';
  /** Ticks (0: at once). */
  duration: number;
  /** Level - 1. */
  amplifier: number;
}
export interface PotionDef {
  /** The end of its name: "Potion of ..." (or its whole name, for the ones brewed first). */
  name: string;
  effects: readonly PotionEffect[];
  /** Whose picture it shares: the plain kind, or water for those that do nothing. */
  look: PotionLook;
}

const NOTHING = ['water', 'mundane', 'thick', 'awkward'] as const;
type Nothing = (typeof NOTHING)[number];
/** The kinds with an effect: [plain, long, strong] as [ticks, level]; null where there is no such potion. */
type Forms = [name: string, effect: PotionEffect['id'], plain: [number, number], long: [number, number] | null, strong: [number, number] | null];
const KINDS = {
  healing: ['Healing', 'instant_health', [0, 1], null, [0, 2]],
  harming: ['Harming', 'instant_damage', [0, 1], null, [0, 2]],
  swiftness: ['Swiftness', 'speed', [3600, 1], [9600, 1], [1800, 2]],
  slowness: ['Slowness', 'slowness', [1800, 1], [4800, 1], [400, 4]],
  strength: ['Strength', 'strength', [3600, 1], [9600, 1], [1800, 2]],
  weakness: ['Weakness', 'weakness', [1800, 1], [4800, 1], null],
  regeneration: ['Regeneration', 'regeneration', [900, 1], [1800, 1], [450, 2]],
  poison: ['Poison', 'poison', [900, 1], [1800, 1], [432, 2]],
  fire_resistance: ['Fire Resistance', 'fire_resistance', [3600, 1], [9600, 1], null],
  water_breathing: ['Water Breathing', 'water_breathing', [3600, 1], [9600, 1], null],
  invisibility: ['Invisibility', 'invisibility', [3600, 1], [9600, 1], null],
  night_vision: ['Night Vision', 'night_vision', [3600, 1], [9600, 1], null],
  leaping: ['Leaping', 'jump_boost', [3600, 1], [9600, 1], [1800, 2]],
  slow_falling: ['Slow Falling', 'slow_falling', [1800, 1], [4800, 1], null],
  luck: ['Luck', 'luck', [6000, 1], null, null],
  infested: ['Infestation', 'infested', [3600, 1], null, null],
  oozing: ['Oozing', 'oozing', [3600, 1], null, null],
  weaving: ['Weaving', 'weaving', [3600, 1], null, null],
  wind_charged: ['Wind Charging', 'wind_charged', [3600, 1], null, null],
  freezing: ['Freezing', 'freezing', [900, 1], [1800, 1], null],
} as const satisfies Record<string, Forms>;
type Kind = keyof typeof KINDS | 'turtle_master';
/** A picture of a potion: one for each kind that does something, and one of water. */
export type PotionLook = Kind | 'water';
type LongKind = { [K in keyof typeof KINDS]: (typeof KINDS)[K][3] extends null ? never : K }[keyof typeof KINDS] | 'turtle_master';
type StrongKind = { [K in keyof typeof KINDS]: (typeof KINDS)[K][4] extends null ? never : K }[keyof typeof KINDS] | 'turtle_master';
export type PotionId = Nothing | Kind | `long_${LongKind}` | `strong_${StrongKind}`;

function build(): Record<PotionId, PotionDef> {
  const out: Record<string, PotionDef> = {};
  for (const id of NOTHING) out[id] = { name: id[0].toUpperCase() + id.slice(1), effects: [], look: 'water' };
  for (const [id, [name, effect, plain, long, strong]] of Object.entries(KINDS) as [Kind, Forms][]) {
    const one = (at: [number, number] | null, key: string) => { if (at) out[key] = { name, effects: [{ id: effect, duration: at[0], amplifier: at[1] - 1 }], look: id }; };
    one(plain, id); one(long, `long_${id}`); one(strong, `strong_${id}`);
  }
  // The turtle's two sides: slow as one, and as hard to hurt.
  const turtle = (ticks: number, slow: number, hard: number): PotionDef => ({
    name: 'the Turtle Master', look: 'turtle_master',
    effects: [{ id: 'slowness', duration: ticks, amplifier: slow - 1 }, { id: 'resistance', duration: ticks, amplifier: hard - 1 }],
  });
  out.turtle_master = turtle(400, 4, 3);
  out.long_turtle_master = turtle(800, 4, 3);
  out.strong_turtle_master = turtle(400, 6, 4);
  return out as Record<PotionId, PotionDef>;
}
export const POTIONS: Readonly<Record<PotionId, PotionDef>> = build();
export const POTION_IDS = Object.keys(POTIONS) as PotionId[];
/** Every picture there is to paint. */
export const POTION_LOOKS: readonly PotionLook[] = ['water', ...(Object.keys(KINDS) as Kind[]), 'turtle_master'];

/** Health given or taken at once at level 1; it doubles with each further level (vanilla HealOrHarmMobEffect). */
export const INSTANT_HEALTH = 4;
export const INSTANT_DAMAGE = 6;
/** How far a splash reaches, and the shortest effect it leaves (vanilla ThrownSplashPotion). */
export const SPLASH_RANGE = 4;
export const SPLASH_MIN_TICKS = 20;
/** A lingering potion's effects last a quarter as long, and what acts at once does half as much (vanilla potion_duration_scale; AreaEffectCloud). */
export const LINGERING_SCALE = 0.25;

/** How a potion is held: to drink, to throw, or to throw and leave hanging in the air. */
export type PotionForm = 'drink' | 'splash' | 'lingering';
export const POTION_FORMS: readonly PotionForm[] = ['drink', 'splash', 'lingering'];
export const potionItem = (id: PotionId, form: PotionForm = 'drink'): string => `blockbound:${form === 'drink' ? '' : `${form}_`}${id}_potion`;
/** An arrow dipped in it (vanilla tipped_arrow). */
export const arrowItem = (id: PotionId): string => `blockbound:${id}_arrow`;
/** An arrow carries an eighth of the time (vanilla TIPPED_ARROW's potion_duration_scale), and all of what acts at once. */
export const ARROW_SCALE = 0.125;
export const splashItem = (id: PotionId): string => potionItem(id, 'splash');

/** What a potion is called (vanilla item.minecraft.potion.effect.*). */
export function potionName(id: PotionId, form: PotionForm): string {
  const { name, look } = POTIONS[id], made = form === 'drink' ? '' : form === 'splash' ? 'Splash ' : 'Lingering ';
  if (id === 'water') return `${made}Water Bottle`;
  return look === 'water' ? `${name} ${made}Potion` : `${made}Potion of ${name}`;
}
/** What an arrow dipped in it is called (vanilla item.minecraft.tipped_arrow.effect.*). */
export const arrowName = (id: PotionId): string => (id === 'water' ? 'Arrow of Splashing' : POTIONS[id].look === 'water' ? 'Tipped Arrow' : `Arrow of ${POTIONS[id].name}`);
