import type { Difficulty } from '../game/protocol';

/**
 * Local (regional) difficulty, vanilla DifficultyInstance: how dangerous a
 * spot is grows with the world's age, the time players have spent in that
 * chunk (inhabited time) and the moon's brightness. Mob equipment, item
 * pickup, spider effects, zombie fire and door breaking scale with it.
 */

/** Vanilla moon brightness per phase (DimensionType.MOON_BRIGHTNESS_PER_PHASE). */
export const MOON_BRIGHTNESS = [1, 0.75, 0.5, 0.25, 0, 0.25, 0.5, 0.75] as const;

/** Difficulty ids as vanilla numbers them. */
const DIFFICULTY_ID: Record<Difficulty, number> = { peaceful: 0, easy: 1, normal: 2, hard: 3 };

/** Ticks of inhabited time at which a chunk reaches its full share (vanilla: 50 hours). */
export const INHABITED_FULL = 3_600_000;

/**
 * Vanilla DifficultyInstance.calculateDifficulty: 0 on Peaceful, up to 1.5
 * on Easy, 4 on Normal and 6.75 on Hard.
 */
export function localDifficulty(difficulty: Difficulty, gameTime: number, inhabitedTime: number, moonBrightness: number): number {
  if (difficulty === 'peaceful') return 0;
  const hard = difficulty === 'hard';
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  let f = 0.75;
  const g = clamp((gameTime - 72000) / 1440000, 0, 1) * 0.25;
  f += g;
  let h = 0;
  h += clamp(inhabitedTime / INHABITED_FULL, 0, 1) * (hard ? 1 : 0.75);
  h += clamp(moonBrightness * 0.25, 0, g);
  if (difficulty === 'easy') h *= 0.5;
  f += h;
  return DIFFICULTY_ID[difficulty] * f;
}

/**
 * Vanilla DifficultyInstance.getSpecialMultiplier: 0 below 2, 1 above 4,
 * linear in between. Equipment and pickup chances use it.
 */
export function specialMultiplier(effective: number): number {
  if (effective < 2) return 0;
  if (effective > 4) return 1;
  return (effective - 2) / 2;
}

/** Does local difficulty exceed `v` (vanilla DifficultyInstance.isHarderThan)? */
export function harderThan(effective: number, v: number): boolean {
  return effective > v;
}
