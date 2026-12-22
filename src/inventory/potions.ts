import type { EffectId } from './items';

/**
 * Potions (vanilla Potions): what each does, for how long and how strongly.
 * Healing and harming act at once. There is no brewing yet, so players get
 * them in creative, from witches that drop the bottle they were holding, or
 * thrown at them.
 */
export interface PotionDef {
  name: string;
  effect: EffectId | 'instant_health' | 'instant_damage';
  /** Ticks (0: at once). */
  duration: number;
}
export const POTIONS = {
  healing: { name: 'Healing', effect: 'instant_health', duration: 0 },
  harming: { name: 'Harming', effect: 'instant_damage', duration: 0 },
  swiftness: { name: 'Swiftness', effect: 'speed', duration: 3600 },
  slowness: { name: 'Slowness', effect: 'slowness', duration: 1800 },
  strength: { name: 'Strength', effect: 'strength', duration: 3600 },
  weakness: { name: 'Weakness', effect: 'weakness', duration: 1800 },
  regeneration: { name: 'Regeneration', effect: 'regeneration', duration: 900 },
  poison: { name: 'Poison', effect: 'poison', duration: 900 },
  fire_resistance: { name: 'Fire Resistance', effect: 'fire_resistance', duration: 3600 },
  water_breathing: { name: 'Water Breathing', effect: 'water_breathing', duration: 3600 },
  invisibility: { name: 'Invisibility', effect: 'invisibility', duration: 3600 },
} as const satisfies Record<string, PotionDef>;
export type PotionId = keyof typeof POTIONS;
export const POTION_IDS = Object.keys(POTIONS) as PotionId[];

/** Health given or taken at once (vanilla HealOrHarmMobEffect at level 1). */
export const INSTANT_HEALTH = 4;
export const INSTANT_DAMAGE = 6;
/** How far a splash reaches, and the shortest effect it leaves (vanilla ThrownSplashPotion). */
export const SPLASH_RANGE = 4;
export const SPLASH_MIN_TICKS = 20;

export const potionItem = (id: PotionId): string => `blockbound:${id}_potion`;
export const splashItem = (id: PotionId): string => `blockbound:splash_${id}_potion`;
