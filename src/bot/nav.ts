import { AIR, CACTUS, COBWEB, COLLISION, FIRE_AGE, FLUID_KIND, FLUID_LAVA } from '../world/blocks';
import { PLAYER_HEIGHT, PLAYER_WIDTH } from '../player/physics';
import { findPath, type PathNode } from '../server/mobs/pathfinding';
import type { World } from '../world/World';

const solid = (id: number) => !Number.isNaN(COLLISION[id * 6]);
const burns = (id: number) => FLUID_KIND[id] === FLUID_LAVA || FIRE_AGE[id] >= 0 || id === CACTUS;

/** What it would mean to stand in a column with the feet at `y`. `falls`: how deep a drop is nothing to be afraid of. */
export type Footing = 'free' | 'step' | 'wall' | 'drop' | 'harm' | 'web';

export function footing(world: World, x: number, y: number, z: number, falls = 3): Footing {
  const bx = Math.floor(x), by = Math.floor(y + 0.01), bz = Math.floor(z);
  const feet = world.getBlock(bx, by, bz), head = world.getBlock(bx, by + 1, bz);
  if (burns(feet) || burns(head)) return 'harm';
  if (feet === COBWEB || head === COBWEB) return 'web';
  if (solid(head)) return 'wall';
  if (solid(feet)) return solid(world.getBlock(bx, by + 2, bz)) ? 'wall' : 'step';
  for (let d = 1; d <= falls + 1; d++) {
    const below = world.getBlock(bx, by - d, bz);
    if (burns(below)) return 'harm';
    if (below !== AIR && solid(below)) return 'free';
  }
  return 'drop';
}

/** The worst footing for a body at a place: its middle and corners. */
export function bodyFooting(world: World, x: number, y: number, z: number, falls = 3): Footing {
  const h = PLAYER_WIDTH / 2;
  let worst: Footing = 'free';
  const rank: Record<Footing, number> = { free: 0, step: 1, wall: 2, web: 3, drop: 4, harm: 5 };
  for (const [dx, dz] of [[0, 0], [-h, -h], [h, -h], [-h, h], [h, h]]) {
    const f = footing(world, x + dx, y, z + dz, falls);
    // A drop only counts under the middle: a corner over an edge still stands.
    if (f === 'drop' && (dx || dz)) continue;
    if (rank[f] > rank[worst]) worst = f;
  }
  return worst;
}

/** Would a body at this place be burnt, or as good as? (A hand's breadth is kept from it: what walks does not go quite straight.) */
export function singes(world: World, x: number, y: number, z: number): boolean {
  const h = PLAYER_WIDTH / 2 + 0.12, by = Math.floor(y + 0.01);
  for (let bx = Math.floor(x - h); bx <= Math.floor(x + h); bx++) for (let bz = Math.floor(z - h); bz <= Math.floor(z + h); bz++) if (burns(world.getBlock(bx, by, bz)) || burns(world.getBlock(bx, by + 1, bz))) return true;
  return footing(world, x, y, z) === 'harm';
}

/** Can one simply run from here to there (hopping up single blocks)? */
export function clearRun(world: World, x: number, y: number, z: number, tx: number, tz: number): boolean { return runTo(world, x, y, z, tx, tz) !== null; }
/** The same, and at which height that ends. */
export function runTo(world: World, x: number, y: number, z: number, tx: number, tz: number, falls = 3): number | null {
  const d = Math.hypot(tx - x, tz - z), n = Math.ceil(d / 0.45);
  let h = y;
  for (let i = 1; i <= n; i++) {
    const px = x + (tx - x) * i / n, pz = z + (tz - z) * i / n, f = bodyFooting(world, px, h, pz, falls);
    if (f === 'step') h = Math.floor(h + 0.01) + 1;
    else if (f !== 'free') return null;
    // Down again on the far side.
    while (h > y - falls && footing(world, px, h - 1, pz, falls) === 'free' && !solid(world.getBlock(Math.floor(px), Math.floor(h - 0.99), Math.floor(pz)))) h--;
  }
  return h;
}

/** Finds the way when there is something in it, and remembers it for a while. */
export class Navigator {
  private path: PathNode[] = [];
  private step = 0;
  private searched = -100;
  private goal = { x: 0, z: 0 };
  /** How deep it goes down without a second thought. */
  falls = 3;
  /** Searches made, for the performance tests. */
  searches = 0;

  constructor(protected world: World) {}

  reset(): void { this.path = []; this.searched = -100; }

  /** Where to head now to get to (tx, ty, tz) in the end. */
  toward(now: number, x: number, y: number, z: number, tx: number, ty: number, tz: number): { x: number; z: number; direct: boolean } {
    if (clearRun(this.world, x, y, z, tx, tz)) { this.path = []; return { x: tx, z: tz, direct: true }; }
    const strayed = Math.hypot(tx - this.goal.x, tz - this.goal.z) > 2.5;
    if (now - this.searched >= (this.path.length && !strayed ? 40 : 10)) {
      this.searched = now;
      this.searches++;
      this.goal = { x: tx, z: tz };
      const p = findPath(this.world, { x, y, z, width: PLAYER_WIDTH, height: PLAYER_HEIGHT }, Math.floor(tx), Math.floor(ty + 0.01), Math.floor(tz), 300, 1);
      this.path = p?.nodes ?? [];
      this.step = 0;
    }
    while (this.step < this.path.length) {
      const n = this.path[this.step];
      if (Math.hypot(n.x + 0.5 - x, n.z + 0.5 - z) > 0.55) break;
      this.step++;
    }
    // Cut corners: the farthest node that can be run to.
    let best = this.path[this.step];
    for (let i = Math.min(this.path.length - 1, this.step + 6); i > this.step; i--) {
      const n = this.path[i];
      if (clearRun(this.world, x, y, z, n.x + 0.5, n.z + 0.5)) { best = n; break; }
    }
    return best ? { x: best.x + 0.5, z: best.z + 0.5, direct: false } : { x: tx, z: tz, direct: false };
  }
}
