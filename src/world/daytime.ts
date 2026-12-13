/**
 * Day/night cycle maths, following vanilla (DimensionType.timeOfDay,
 * Level.getSkyDarken, DimensionSpecialEffects.getSunriseColor). Shared by
 * the server (sleeping, later mob spawning) and the client (sky rendering).
 *
 * A day is 24000 ticks (20 minutes): 0 is sunrise, 6000 noon, 12000 sunset,
 * 18000 midnight.
 */
export const DAY_LENGTH = 24000;

/** Vanilla celestial angle in [0, 1): 0 at noon, 0.5 at midnight, with a slightly longer day. */
export function timeOfDay(dayTime: number): number {
  const d = (((dayTime / DAY_LENGTH - 0.25) % 1) + 1) % 1;
  const e = 0.5 - Math.cos(d * Math.PI) / 2;
  return (d * 2 + e) / 3;
}

/** Moon phase 0-7 (0 full moon), one step a day. */
export function moonPhase(dayTime: number): number {
  return Math.floor(dayTime / DAY_LENGTH) % 8;
}

/**
 * How many of the 15 sky light levels are lost to night and weather
 * (vanilla skyDarken, 0 at midday in clear weather, 11 at midnight), as a
 * smooth value.
 */
export function skyDarken(angle: number, rain: number, thunder: number): number {
  const f = 0.5 + 2 * Math.max(-0.25, Math.min(0.25, Math.cos(angle * Math.PI * 2)));
  return (1 - f * (1 - rain * 5 / 16) * (1 - thunder * 5 / 16)) * 11;
}

/** Is it day for sleeping (vanilla Level.isDay: skyDarken < 4)? */
export function isDay(dayTime: number, raining: boolean, thundering: boolean): boolean {
  return Math.floor(skyDarken(timeOfDay(dayTime), raining ? 1 : 0, thundering ? 1 : 0)) < 4;
}

/** Sky colour brightness factor for the angle (vanilla getSkyColor: cos*2 + 0.5, clamped). */
export function skyBrightness(angle: number): number {
  return Math.max(0, Math.min(1, Math.cos(angle * Math.PI * 2) * 2 + 0.5));
}

/** Star brightness (vanilla getStarBrightness), before rain. */
export function starBrightness(angle: number): number {
  const f = Math.max(0, Math.min(1, 1 - (Math.cos(angle * Math.PI * 2) * 2 + 0.25)));
  return f * f * 0.5;
}

/** Sunrise/sunset glow colour and strength near the horizon, or null in full day or night. */
export function sunriseColor(angle: number): [number, number, number, number] | null {
  const g = Math.cos(angle * Math.PI * 2);
  if (g < -0.4 || g > 0.4) return null;
  const i = g / 0.4 * 0.5 + 0.5;
  let j = 1 - (1 - Math.sin(i * Math.PI)) * 0.99;
  j *= j;
  return [i * 0.3 + 0.7, i * i * 0.7 + 0.2, 0.2, j];
}

/** Direction towards the sun for an angle: it rises in the east (+X) and sets in the west. */
export function sunDirection(angle: number): [number, number, number] {
  const t = angle * Math.PI * 2;
  return [-Math.sin(t), Math.cos(t), 0];
}
