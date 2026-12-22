import type { EffectId } from '../inventory/items';
import { POTIONS, type PotionId } from '../inventory/potions';

/**
 * Status effects as mobs carry them (vanilla MobEffects): their particle
 * colours, and the attribute changes they make. Players use the same ids.
 */
export interface EffectInstance {
  /** Ticks left, or -1 for an effect that never runs out (spawned spiders). */
  duration: number;
  /** Level - 1. */
  amplifier: number;
}

/** Vanilla effect colours (the swirl particles). */
export const EFFECT_COLOURS: Record<EffectId, number> = {
  speed: 0x33ebff,
  slowness: 0x8bafe0,
  strength: 0xffc700,
  weakness: 0x484d48,
  regeneration: 0xcd5cab,
  poison: 0x87a363,
  invisibility: 0xf6f6f6,
  hunger: 0x587653,
  absorption: 0x2552a5,
  nausea: 0x551d4a,
  dolphins_grace: 0x88a3be,
  water_breathing: 0x98dac0,
  fire_resistance: 0xff9900,
};

export const EFFECT_IDS: readonly EffectId[] = ['speed', 'slowness', 'strength', 'weakness', 'regeneration', 'poison', 'invisibility', 'hunger', 'absorption', 'nausea', 'dolphins_grace', 'water_breathing', 'fire_resistance'];

/** Colour of a potion: its effect's, and those of the two that act at once. */
export function potionColour(id: PotionId): number {
  const e = POTIONS[id].effect;
  return e === 'instant_health' ? 0xf82423 : e === 'instant_damage' ? 0xa9656a : EFFECT_COLOURS[e];
}

/** Fire and lava, which fire resistance keeps out (vanilla #is_fire). */
export const FIRE_CAUSES: ReadonlySet<string> = new Set(['inFire', 'onFire', 'lava']);

/** Undead mobs ignore these (vanilla LivingEntity.canBeAffected for the undead). */
export const UNDEAD_IMMUNE: ReadonlySet<EffectId> = new Set(['poison', 'regeneration']);

/**
 * The swirl colour of a set of effects (vanilla PotionContents.getColor):
 * each effect's colour weighted by its level. Null with no effects.
 */
export function effectColour(effects: Iterable<[EffectId, EffectInstance]>): number | null {
  let r = 0, g = 0, b = 0, n = 0;
  for (const [id, e] of effects) {
    const c = EFFECT_COLOURS[id], w = e.amplifier + 1;
    r += ((c >> 16) & 255) * w; g += ((c >> 8) & 255) * w; b += (c & 255) * w; n += w;
  }
  if (n === 0) return null;
  return (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
}

/** Movement speed multiplier from speed and slowness (vanilla attribute modifiers, multiply total). */
export function speedMultiplier(get: (id: EffectId) => EffectInstance | undefined): number {
  const s = get('speed'), sl = get('slowness');
  let f = 1;
  if (s) f *= 1 + 0.2 * (s.amplifier + 1);
  if (sl) f *= Math.max(0, 1 - 0.15 * (sl.amplifier + 1));
  return f;
}

/** Attack damage added by strength and taken by weakness (vanilla: +3 and -4 per level). */
export function attackBonus(get: (id: EffectId) => EffectInstance | undefined): number {
  const s = get('strength'), w = get('weakness');
  return (s ? 3 * (s.amplifier + 1) : 0) - (w ? 4 * (w.amplifier + 1) : 0);
}

/** Does an effect act this tick (vanilla MobEffect.shouldApplyEffectTickThisTick)? */
export function effectTicks(id: EffectId, duration: number, amplifier: number): boolean {
  if (id === 'poison') { const k = 25 >> amplifier; return k <= 0 || duration % k === 0; }
  if (id === 'regeneration') { const k = 50 >> amplifier; return k <= 0 || duration % k === 0; }
  return false;
}
