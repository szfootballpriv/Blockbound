import { getBlock } from '../world/blocks';
import type { GameMode } from '../game/protocol';

/** Survival reach (Java 1.20.5+) and creative reach in blocks. */
export const REACH_SURVIVAL = 4.5;
export const REACH_CREATIVE = 5;

export function reachFor(mode: GameMode): number {
  return mode === 'creative' ? REACH_CREATIVE : REACH_SURVIVAL;
}

/**
 * Ticks needed to break a block by hand, following the vanilla formula:
 * damage/tick = speed / hardness / (canHarvest ? 30 : 100), divided by 5 when
 * airborne or underwater. Tools (later stage) raise `speed`.
 */
export function breakTicks(blockId: number, mode: GameMode, onGround: boolean, inWater: boolean, toolSpeed = 1): number {
  const def = getBlock(blockId);
  if (mode === 'creative') return 0;
  if (def.hardness < 0) return Infinity;
  if (def.hardness === 0) return 0;
  const canHarvest = !def.requiresTool;
  let dmg = toolSpeed / def.hardness / (canHarvest ? 30 : 100);
  if (!onGround) dmg /= 5;
  if (inWater) dmg /= 5;
  return Math.ceil(1 / dmg);
}

/** Item a block drops when broken in survival by hand (null = nothing). */
export function dropFor(blockId: number): string | null {
  const def = getBlock(blockId);
  if (def.requiresTool) return null; // no tools exist yet
  return def.drops;
}
