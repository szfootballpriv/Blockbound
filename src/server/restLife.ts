import * as B from '../world/blocks';
import { AIR, FLUID_KIND, FLUID_WATER } from '../world/blocks';
import type { Random } from '../world/gen/random';
import { RANDOM_TICKING } from '../world/restless';
import type { World } from '../world/World';

/**
 * What the last blocks do by themselves: cocoa ripens, eyeblossoms in pots
 * open at night, and cauldrons out in the weather fill. Part of the
 * simulation; what people do to these blocks is in restUses.
 */

const potted = (id: number): 'closed' | 'open' | null => { const s = B.ST_STATE[id]; return s?.kind === 'pot' ? s.plant === 'closed_eyeblossom' ? 'closed' : s.plant === 'open_eyeblossom' ? 'open' : null : null; };
export const REST_GROWS = Uint8Array.from(B.BLOCKS, (b) => { const s = B.ST_STATE[b.id]; return (s?.kind === 'cocoa' && s.age < 2) || potted(b.id) ? 1 : 0; });
REST_GROWS.forEach((on, id) => { if (on) RANDOM_TICKING[id] = 1; });

/** vanilla CocoaBlock: a step riper; false when it is ripe. */
export function ripen(w: World, x: number, y: number, z: number): boolean {
  const s = B.stOf(w.getBlock(x, y, z), 'cocoa');
  if (!s || s.age >= 2) return false;
  w.setBlock(x, y, z, B.stBlock({ ...s, age: s.age + 1 }));
  return true;
}

export function restRandomTick(w: World, x: number, y: number, z: number, id: number, rng: Random, night: boolean, sound: (name: string, x: number, y: number, z: number, volume?: number, pitch?: number) => void): void {
  if (B.stOf(id, 'cocoa')) { if (rng.nextInt(5) === 0) ripen(w, x, y, z); return; }
  // vanilla FlowerPotBlock.randomTick: as the flower does that grows wild.
  const was = potted(id);
  if (!was || !w.dimension.natural || (was === 'open') === night) return;
  w.setBlock(x, y, z, B.stBlock({ kind: 'pot', plant: night ? 'open_eyeblossom' : 'closed_eyeblossom' }));
  sound(`block.eyeblossom.${night ? 'open' : 'close'}_long`, x + 0.5, y + 0.5, z + 0.5, 0.8, 0.9 + rng.next() * 0.2);
}

/** Rain or snow falls into a cauldron (vanilla CauldronBlock.handlePrecipitation and LayeredCauldronBlock). */
export function catchesWeather(w: World, x: number, y: number, z: number, falls: 'rain' | 'snow', rng: Random): boolean {
  const id = w.getBlock(x, y, z), water = B.CAULDRON_LEVEL[id], snow = B.stOf(id, 'full_cauldron');
  if (water < 0 && !snow) return false;
  if (rng.next() >= (falls === 'rain' ? 0.05 : 0.1)) return true;
  if (falls === 'rain') { if (water >= 0 && water < 3) w.setBlock(x, y, z, B.CAULDRONS[water + 1]); }
  else if (water === 0) w.setBlock(x, y, z, B.SNOW_CAULDRONS[0]);
  else if (snow?.of === 'powder_snow' && snow.level < 3) w.setBlock(x, y, z, B.SNOW_CAULDRONS[snow.level]);
  return true;
}

/** What stands in a cauldron stands in this (vanilla isEntityInsideContent), given its feet and head. */
export function cauldronHolds(id: number, y: number, feet: number, head: number): 'water' | 'lava' | 'powder_snow' | null {
  const level = B.CAULDRON_LEVEL[id], full = level > 0 ? null : B.stOf(id, 'full_cauldron');
  if (level <= 0 && !full) return null;
  const top = full?.of === 'lava' ? 15 / 16 : (6 + (full ? full.level : level) * 3) / 16;
  return feet < y + top && head > y + 0.25 ? full ? full.of : 'water' : null;
}
/** Someone on fire went out in it: a third of the water is gone, and of snow what is left has melted. */
export function dousedIn(w: World, x: number, y: number, z: number): void {
  const id = w.getBlock(x, y, z), level = B.CAULDRON_LEVEL[id] > 0 ? B.CAULDRON_LEVEL[id] : B.stOf(id, 'full_cauldron')?.level ?? 0;
  if (level > 0) w.setBlock(x, y, z, B.CAULDRONS[level - 1]);
}
/** Is the cell over this one water (nothing but water goes into a cauldron under it)? */
export const drowned = (w: World, x: number, y: number, z: number): boolean => FLUID_KIND[w.getBlockOr(x, y + 1, z, AIR)] === FLUID_WATER;
