import * as B from './blocks';
import { FLUID_KIND, FLUID_LAVA, FLUID_LEVEL, FLUID_WATER, IS_SOLID, fluidBlock } from './blocks';
import { MAX_Y, MIN_Y } from './constants';

/**
 * Water and lava flow, following Java Edition's FlowingFluid rules:
 *  - "Amount" is 8 for sources and falling fluid, 8 - level for flowing fluid.
 *  - A flowing block takes the highest amount among its horizontal neighbours
 *    minus the drop-off (water 1, lava 2); fluid above makes it falling.
 *  - Water with two or more horizontal source neighbours over solid ground
 *    (or a source) becomes a source (infinite water).
 *  - Fluid falls into the block below first. Sources, and blocks that cannot
 *    fall, spread sideways toward the nearest drop within 4 blocks (water) or
 *    2 (lava); with no drop in reach, they spread in every open direction.
 *  - Lava touching water turns into obsidian (source) or cobblestone
 *    (flowing); lava flowing down onto water makes stone.
 *  - Flowing fluid washes away non-solid plants.
 *
 * Every change goes through `world.setBlock`, so the server's neighbour
 * updates schedule the next fluid ticks (water every 5 game ticks, lava 30).
 */
export interface FluidWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number): boolean;
  isLoadedAt(x: number, z: number): boolean;
  /** Where it is as hot as in the Nether, lava runs three times as fast and twice as far (vanilla ultraWarm). */
  readonly dimension?: { readonly ultraWarm: boolean };
  /** The lowest blocks there are (without it: the lowest anywhere). */
  readonly minY?: number;
  /** Water between sources stays what it is, and lava becomes one, where the game rules have it so. */
  readonly noWells?: boolean;
  readonly lavaWells?: boolean;
}

const floorOf = (w: FluidWorld): number => w.minY ?? MIN_Y;

export const WATER_TICK_DELAY = 5;
export const LAVA_TICK_DELAY = 30;

export function tickDelay(kind: number, ultraWarm = false): number {
  return kind === FLUID_LAVA ? (ultraWarm ? 10 : LAVA_TICK_DELAY) : WATER_TICK_DELAY;
}

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Blocks a flowing fluid may wash away and replace. */
const WASHABLE = new Uint8Array(B.BLOCK_COUNT);
for (const b of B.BLOCKS) {
  WASHABLE[b.id] = !b.fluid && !IS_SOLID[b.id] && b.id !== B.SUGAR_CANE && !B.WET_OF.has(b.id) && b.id !== B.LILY_PAD && b.renderType !== 'portal' ? 1 : 0;
}

/** Does a fluid that is poured or flows into this break it and take its place (vanilla: plants, crops, torches, rails, dust, anything one walks through)? */
export const givesWay = (id: number): boolean => WASHABLE[id] === 1;

export function amountOf(id: number): number {
  if (!FLUID_KIND[id]) return 0;
  const l = FLUID_LEVEL[id];
  return l === 0 || l === 8 ? 8 : 8 - l;
}

function isSourceOf(id: number, kind: number): boolean {
  return FLUID_KIND[id] === kind && FLUID_LEVEL[id] === 0;
}

function dropOff(w: FluidWorld, kind: number): number {
  return kind === FLUID_LAVA && !w.dimension?.ultraWarm ? 2 : 1;
}

function slopeDistance(w: FluidWorld, kind: number): number {
  return kind === FLUID_LAVA && !w.dimension?.ultraWarm ? 2 : 4;
}

/** Can fluid of `kind` move into a block currently holding `id` (ignoring amounts)? */
function canPass(id: number, kind: number): boolean {
  return WASHABLE[id] === 1 || (FLUID_KIND[id] === kind && FLUID_LEVEL[id] !== 0);
}

/** The state a non-source fluid block at (x, y, z) should have now (vanilla getNewLiquid). */
export function newFluidState(w: FluidWorld, x: number, y: number, z: number, kind: number): number {
  let best = 0, sources = 0;
  for (const [dx, dz] of DIRS) {
    const n = w.getBlock(x + dx, y, z + dz);
    if (FLUID_KIND[n] !== kind) continue;
    if (FLUID_LEVEL[n] === 0) sources++;
    best = Math.max(best, amountOf(n));
  }
  if (sources >= 2 && (kind === FLUID_WATER ? !w.noWells : w.lavaWells)) {
    const below = w.getBlock(x, y - 1, z);
    if (IS_SOLID[below] || isSourceOf(below, kind)) return fluidBlock(kind, 0);
  }
  if (y + 1 < MAX_Y && FLUID_KIND[w.getBlock(x, y + 1, z)] === kind) return fluidBlock(kind, 8);
  const amount = best - dropOff(w, kind);
  return amount > 0 ? fluidBlock(kind, 8 - amount) : B.AIR;
}

/**
 * Lava next to water hardens (vanilla LiquidBlock.shouldSpreadLiquid).
 * Returns true when the lava block was replaced.
 */
export function reactLava(w: FluidWorld, x: number, y: number, z: number): boolean {
  const id = w.getBlock(x, y, z);
  if (FLUID_KIND[id] !== FLUID_LAVA) return false;
  const touching = FLUID_KIND[w.getBlock(x, y + 1, z)] === FLUID_WATER
    || DIRS.some(([dx, dz]) => FLUID_KIND[w.getBlock(x + dx, y, z + dz)] === FLUID_WATER);
  if (!touching) return false;
  w.setBlock(x, y, z, FLUID_LEVEL[id] === 0 ? B.OBSIDIAN : B.COBBLESTONE);
  return true;
}

/** Process one scheduled fluid tick at (x, y, z). */
export function tickFluid(w: FluidWorld, x: number, y: number, z: number): void {
  let id = w.getBlock(x, y, z);
  const kind = FLUID_KIND[id];
  if (!kind) return;
  // Do not flow into unloaded chunks (the tick is re-run once neighbours exist).
  if (!w.isLoadedAt(x + 1, z) || !w.isLoadedAt(x - 1, z) || !w.isLoadedAt(x, z + 1) || !w.isLoadedAt(x, z - 1)) return;
  if (kind === FLUID_LAVA && reactLava(w, x, y, z)) return;
  if (FLUID_LEVEL[id] !== 0) {
    const next = newFluidState(w, x, y, z, kind);
    if (next !== id) {
      w.setBlock(x, y, z, next);
      id = next;
      if (next === B.AIR) return;
    }
  }
  spread(w, x, y, z, id, kind);
}

function spread(w: FluidWorld, x: number, y: number, z: number, id: number, kind: number): void {
  if (y > floorOf(w)) {
    const below = w.getBlock(x, y - 1, z);
    // Down first. Over its own kind that is done already: then a source spreads out to the sides as well, so one poured
    // in mid-air comes down as five columns (vanilla FlowingFluid.spread, WaterFluid.canBeReplacedWith).
    if (WASHABLE[below] === 1 || (kind === FLUID_LAVA && FLUID_KIND[below] === FLUID_WATER)) {
      w.setBlock(x, y - 1, z, kind === FLUID_LAVA && FLUID_KIND[below] === FLUID_WATER ? B.STONE : fluidBlock(kind, 8));
      if (countSourceNeighbours(w, x, y, z, kind) >= 3) spreadSides(w, x, y, z, id, kind);
      return;
    }
    if (FLUID_LEVEL[id] !== 0 && isHole(w, x, y - 1, z, kind)) return;
  }
  spreadSides(w, x, y, z, id, kind);
}

function countSourceNeighbours(w: FluidWorld, x: number, y: number, z: number, kind: number): number {
  let n = 0;
  for (const [dx, dz] of DIRS) if (isSourceOf(w.getBlock(x + dx, y, z + dz), kind)) n++;
  return n;
}

/** Fluid at (x, y, z) could drain downward into this position. */
function isHole(w: FluidWorld, x: number, y: number, z: number, kind: number): boolean {
  if (y < floorOf(w)) return false;
  const id = w.getBlock(x, y, z);
  return FLUID_KIND[id] === kind || WASHABLE[id] === 1;
}

function spreadSides(w: FluidWorld, x: number, y: number, z: number, id: number, kind: number): void {
  if (FLUID_LEVEL[id] !== 8 && amountOf(id) <= dropOff(w, kind)) return;
  for (const d of spreadDirections(w, x, y, z, kind)) {
    const [dx, dz] = DIRS[d];
    const nx = x + dx, nz = z + dz;
    const n = w.getBlock(nx, y, nz);
    if (!WASHABLE[n] && (FLUID_KIND[n] !== kind || FLUID_LEVEL[n] === 0 || FLUID_LEVEL[n] === 8)) continue;
    // What it would become by itself (vanilla getSpread): anything else, and the two would take turns for ever.
    const target = newFluidState(w, nx, y, nz, kind);
    if (WASHABLE[n] || amountOf(n) < amountOf(target)) w.setBlock(nx, y, nz, target);
  }
}

/** Directions (indexes into DIRS) toward the nearest drop, vanilla getSpread. */
function spreadDirections(w: FluidWorld, x: number, y: number, z: number, kind: number): number[] {
  let best = 1000;
  const out: number[] = [];
  for (let d = 0; d < 4; d++) {
    const [dx, dz] = DIRS[d];
    const nx = x + dx, nz = z + dz;
    const n = w.getBlock(nx, y, nz);
    if (!canPass(n, kind) && !(FLUID_KIND[n] === kind && FLUID_LEVEL[n] !== 0)) continue;
    if (isSourceOf(n, kind)) continue;
    const dist = isHole(w, nx, y - 1, nz, kind) ? 0 : slope(w, nx, y, nz, 1, d ^ 1, kind);
    if (dist < best) { best = dist; out.length = 0; }
    if (dist === best) out.push(d);
  }
  return out;
}

function slope(w: FluidWorld, x: number, y: number, z: number, depth: number, from: number, kind: number): number {
  let best = 1000;
  for (let d = 0; d < 4; d++) {
    if (d === from) continue;
    const [dx, dz] = DIRS[d];
    const nx = x + dx, nz = z + dz;
    const n = w.getBlock(nx, y, nz);
    if (!canPass(n, kind) || isSourceOf(n, kind)) continue;
    if (isHole(w, nx, y - 1, nz, kind)) return depth;
    if (depth < slopeDistance(w, kind)) best = Math.min(best, slope(w, nx, y, nz, depth + 1, d ^ 1, kind));
  }
  return best;
}
