import type { World } from '../world/World';
import * as B from '../world/blocks';
import { BURN_ODDS, FIRE_AGE, FIRE_AGES, IGNITE_ODDS, IS_SOLID, LAVA_LEVELS } from '../world/blocks';
import { canSurvive, hasFlammableNeighbour, sturdyTop } from '../world/rules';
import { biomeById } from '../world/biomes';
import type { Random } from '../world/gen/random';
import { MAX_Y } from '../world/constants';

/**
 * Fire spread and burning, following vanilla FireBlock and LavaFluid:
 *
 * - every 30-39 ticks a fire ages (0-15), may go out (rain, no fuel, old
 *   age), burns away flammable neighbours (sometimes leaving fire in their
 *   place) and lights air cells near flammable blocks, up to 4 above;
 * - flammable blocks next to lava catch fire on lava's random ticks;
 * - humid biomes (jungle, swamp, peaks) burn out faster.
 *
 * The world and its random source are passed in; `remove` deletes a block
 * without dropping loot (things that burn leave nothing behind).
 */
export interface FireContext {
  world: World;
  rng: Random;
  /** Is it raining on this cell (open sky, rain falling in its biome)? */
  rainingAt(x: number, y: number, z: number): boolean;
  /** Is it raining anywhere (vanilla level.isRaining)? */
  raining: boolean;
  /** Difficulty id: 0 peaceful .. 3 hard (fire spreads a little more on harder difficulties). */
  difficulty: number;
  /** Fire neither spreads nor burns anything away: it dies down as on bare stone. */
  still?: boolean;
  /** Is somebody near enough for it to spread and burn here (vanilla canSpreadFireAround)? */
  spreads?(x: number, y: number, z: number): boolean;
  /** Remove a block that burned away: no loot. */
  remove(x: number, y: number, z: number): void;
  /** TNT that was here is lit. */
  explosive?(x: number, y: number, z: number): void;
  /** Set a block, as burning does (no loot from what it replaces). */
  set(x: number, y: number, z: number, id: number): void;
}

/** Vanilla FireBlock.getFireTickDelay: 30 + 0..9 ticks. */
export function fireTickDelay(rng: Random): number {
  return 30 + rng.nextInt(10);
}

/** Vanilla #increased_fire_burnout biomes (the ones this world has or may get). */
const HUMID = new Set(['jungle', 'bamboo_jungle', 'swamp', 'mangrove_swamp', 'mushroom_fields', 'snowy_slopes', 'frozen_peaks', 'jagged_peaks'].map((n) => `blockbound:${n}`));

function humidAt(w: World, x: number, z: number): boolean {
  const c = w.getChunk(Math.floor(x / 16), Math.floor(z / 16));
  if (!c) return false;
  return HUMID.has(biomeById(c.getBiome(x & 15, z & 15)).name);
}

function isNearRain(ctx: FireContext, x: number, y: number, z: number): boolean {
  return ctx.rainingAt(x, y, z) || ctx.rainingAt(x - 1, y, z) || ctx.rainingAt(x + 1, y, z) || ctx.rainingAt(x, y, z - 1) || ctx.rainingAt(x, y, z + 1);
}

/** Vanilla FireBlock.getIgniteOdds: how readily the air cell at (x,y,z) catches fire. */
function igniteOddsAt(w: World, x: number, y: number, z: number): number {
  if (w.getBlock(x, y, z) !== B.AIR) return 0;
  let odds = 0;
  odds = Math.max(odds, IGNITE_ODDS[w.getBlock(x + 1, y, z)], IGNITE_ODDS[w.getBlock(x - 1, y, z)]);
  odds = Math.max(odds, IGNITE_ODDS[w.getBlock(x, y + 1, z)], IGNITE_ODDS[w.getBlock(x, y - 1, z)]);
  odds = Math.max(odds, IGNITE_ODDS[w.getBlock(x, y, z + 1)], IGNITE_ODDS[w.getBlock(x, y, z - 1)]);
  return odds;
}

/** The fire block of an age that can exist at (x,y,z), or -1 if fire cannot. */
export function fireStateAt(w: World, x: number, y: number, z: number, age: number): number {
  const id = canSurvive(w, x, y, z, B.SOUL_FIRE) ? B.SOUL_FIRE : FIRE_AGES[Math.max(0, Math.min(15, age))];
  return canSurvive(w, x, y, z, id) ? id : -1;
}

/** Scheduled tick of a fire block. Returns true if it is still burning (schedule the next tick). */
export function tickFire(ctx: FireContext, x: number, y: number, z: number): boolean {
  const w = ctx.world, r = ctx.rng;
  const id = w.getBlock(x, y, z);
  const age = FIRE_AGE[id];
  if (age < 0) return false;
  if (!canSurvive(w, x, y, z, id)) { ctx.remove(x, y, z); return false; }
  if (ctx.spreads && !ctx.spreads(x, y, z)) return true; // (too far from everyone: vanilla leaves it as it is)
  if (id === B.SOUL_FIRE) return false; // it burns as it is for as long as its ground is there
  if (ctx.raining && isNearRain(ctx, x, y, z) && r.next() < 0.2 + age * 0.03) { ctx.remove(x, y, z); return false; }
  // vanilla #infiniburn: netherrack and magma feed a fire for ever.
  const below = w.getBlock(x, y - 1, z), forever = below === B.NETHERRACK || below === B.MAGMA_BLOCK || (below === B.BEDROCK && w.dimension.id === 'the_end');
  const newAge = Math.min(15, age + (r.nextInt(3) >> 1));
  if (newAge !== age) ctx.set(x, y, z, FIRE_AGES[newAge]);
  if (!forever && (ctx.still || !hasFlammableNeighbour(w, x, y, z))) {
    if (!sturdyTop(w.getBlock(x, y - 1, z)) || age > 3) { ctx.remove(x, y, z); return false; }
    return true;
  }
  if (!forever && age === 15 && r.nextInt(4) === 0 && BURN_ODDS[w.getBlock(x, y - 1, z)] === 0 && IGNITE_ODDS[w.getBlock(x, y - 1, z)] === 0) {
    ctx.remove(x, y, z);
    return false;
  }
  if (ctx.still) return true;
  const humid = humidAt(w, x, z);
  const k = humid ? -50 : 0;
  burnOut(ctx, x + 1, y, z, 300 + k, age);
  burnOut(ctx, x - 1, y, z, 300 + k, age);
  burnOut(ctx, x, y - 1, z, 250 + k, age);
  burnOut(ctx, x, y + 1, z, 250 + k, age);
  burnOut(ctx, x, y, z - 1, 300 + k, age);
  burnOut(ctx, x, y, z + 1, 300 + k, age);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 4; dy++) {
    if (dx === 0 && dy === 0 && dz === 0) continue;
    const tx = x + dx, ty = y + dy, tz = z + dz;
    if (ty < w.minY || ty >= w.maxY || !w.isLoadedAt(tx, tz)) continue;
    const div = dy > 1 ? 100 + (dy - 1) * 100 : 100;
    const odds = igniteOddsAt(w, tx, ty, tz);
    if (odds <= 0) continue;
    let o = Math.floor((odds + 40 + ctx.difficulty * 7) / (age + 30));
    if (humid) o = Math.floor(o / 2);
    if (o > 0 && r.nextInt(div) <= o && !(ctx.raining && isNearRain(ctx, tx, ty, tz))) {
      const s = fireStateAt(w, tx, ty, tz, Math.min(15, age + (r.nextInt(5) >> 2)));
      if (s >= 0) ctx.set(tx, ty, tz, s);
    }
  }
  return w.getBlock(x, y, z) === FIRE_AGES[newAge];
}

/** Vanilla FireBlock.checkBurnOut: a flammable neighbour burns away, sometimes catching fire. */
function burnOut(ctx: FireContext, x: number, y: number, z: number, chance: number, age: number): void {
  const w = ctx.world, r = ctx.rng;
  if (y < w.minY || y >= w.maxY || !w.isLoadedAt(x, z)) return;
  const burn = BURN_ODDS[w.getBlock(x, y, z)];
  const what = w.getBlock(x, y, z);
  if (r.nextInt(chance) >= burn) return;
  // (Whether it burns up or catches fire, TNT goes off: vanilla TntBlock.prime.)
  if (what === B.TNT) { ctx.remove(x, y, z); ctx.explosive?.(x, y, z); return; }
  if (r.nextInt(age + 10) < 5 && !ctx.rainingAt(x, y, z)) {
    // The block becomes fire (removed first so the new fire's survival sees the cell empty).
    ctx.remove(x, y, z);
    const s = fireStateAt(w, x, y, z, Math.min(age + (r.nextInt(5) >> 2), 15));
    if (s >= 0) ctx.set(x, y, z, s);
  } else {
    ctx.remove(x, y, z);
  }
}

const IS_LAVA = new Uint8Array(B.BLOCK_COUNT);
for (const id of LAVA_LEVELS) IS_LAVA[id] = 1;

/** Vanilla LavaFluid.randomTick: set fire to flammable blocks near lava. */
export function lavaRandomTick(ctx: FireContext, x: number, y: number, z: number): void {
  const w = ctx.world, r = ctx.rng;
  if (!IS_LAVA[w.getBlock(x, y, z)] || (ctx.spreads && !ctx.spreads(x, y, z))) return;
  const n = r.nextInt(3);
  if (n > 0) {
    let px = x, py = y, pz = z;
    for (let j = 0; j < n; j++) {
      px += r.nextInt(3) - 1; py += 1; pz += r.nextInt(3) - 1;
      if (py >= MAX_Y || !w.isLoadedAt(px, pz)) return;
      const id = w.getBlock(px, py, pz);
      if (id === B.AIR) {
        if (hasFlammableNeighbour(w, px, py, pz)) {
          const s = fireStateAt(w, px, py, pz, 0);
          if (s >= 0) ctx.set(px, py, pz, s);
          return;
        }
      } else if (IS_SOLID[id]) return;
    }
  } else {
    for (let k = 0; k < 3; k++) {
      const px = x + r.nextInt(3) - 1, pz = z + r.nextInt(3) - 1;
      if (!w.isLoadedAt(px, pz) || y + 1 >= MAX_Y) return;
      if (w.getBlock(px, y + 1, pz) === B.AIR && IGNITE_ODDS[w.getBlock(px, y, pz)] > 0) {
        const s = fireStateAt(w, px, y + 1, pz, 0);
        if (s >= 0) ctx.set(px, y + 1, pz, s);
      }
    }
  }
}
