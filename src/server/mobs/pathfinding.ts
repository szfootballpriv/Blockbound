import { BERRY_AGE, BLOCKS, BLOCK_COUNT, CAMPFIRE_STATE, COLLISION, DOOR_STATE, FIRE_AGE, MAGMA_BLOCK, FLUID_KIND, FLUID_LAVA, FLUID_WATER, CACTUS, BEDROCK, AIR, ANY_LEAF_KIND, IS_LOG } from '../../world/blocks';
import { IS_TALL } from '../../world/shapes';
import { CLIMBABLE, type BlockSource } from '../../player/physics';

/**
 * Ground pathfinding for mobs (after vanilla's PathFinder and
 * WalkNodeEvaluator): A* over block cells where a node is the cell the mob's
 * feet stand in. A mob may walk to a neighbour at the same height, step or
 * jump up one block, drop down up to three, and swim through water at a
 * cost. Lava, fire and cactus are never entered. Mobs wider than a block
 * (spiders) check a 2x2 footprint. Open doors are walked through (vanilla
 * PathType.DOOR_OPEN); closed ones block unless the mob can open them. A
 * trapdoor is firm ground to them, shut or not (vanilla PathType.TRAPDOOR):
 * over a hole covered with open ones they walk, and fall in.
 */
export interface PathNode {
  x: number;
  y: number;
  z: number;
}

export interface Path {
  nodes: PathNode[];
  /** The path ends at the target (otherwise at the closest reachable node). */
  reached: boolean;
}

export interface PathMob {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  /**
   * Closed wooden doors count as open (vanilla setCanOpenDoors: villagers,
   * and zombies that can break doors on Hard). Open doors are always passable.
   */
  canOpenDoors?: boolean;
  /** Goes up and down ladders: villagers, whose beds may be upstairs. */
  usesLadders?: boolean;
  /** Walks through sweet berry bushes without minding them (vanilla Fox: DAMAGE_OTHER malus 0). */
  bushProof?: boolean;
  /** Goes through the air in any direction (vanilla FlyNodeEvaluator). */
  flies?: boolean;
  /** Swims through water in any direction; a 'fish' never leaves it (vanilla SwimNodeEvaluator, AmphibiousNodeEvaluator). */
  swimmer?: 'fish' | 'amphibious' | null;
  /** Walks on lava as on ground (vanilla Strider: LAVA malus 0). */
  lavaWalker?: boolean;
  /** Fire and magma do not bother it (vanilla fireImmune: DAMAGE_FIRE and DANGER_FIRE malus 0). */
  fireproof?: boolean;
}

/** Most a mob may drop to reach a node (vanilla getMaxFallDistance: 3). */
const MAX_FALL = 3;
/** Extra cost of a node in water (vanilla PathType.WATER malus 8). */
const WATER_COST = 8;
/** Extra cost next to fire, lava or cactus (vanilla DANGER_* malus 8). */
const DANGER_COST = 8;
/** Extra cost of walking through a sweet berry bush (vanilla PathType.DAMAGE_OTHER malus 8; foxes 0). */
const BUSH_COST = 8;

function hasCollision(id: number): boolean {
  return !Number.isNaN(COLLISION[id * 6]);
}

/** What harms whoever touches it: 1 everybody, 2 all but the fireproof, 3 (lava) all but those who walk on it. */
const HARM = new Uint8Array(BLOCK_COUNT);
for (let id = 0; id < BLOCK_COUNT; id++) HARM[id] = id === CACTUS ? 1 : id === MAGMA_BLOCK || FIRE_AGE[id] >= 0 || CAMPFIRE_STATE[id]?.lit ? 2 : FLUID_KIND[id] === FLUID_LAVA ? 3 : 0;

/** Trapdoors, in whatever position. */
const TRAPDOOR = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) if (/trapdoor/.test(b.name)) TRAPDOOR[b.id] = 1;

/** Top of a block's collision box (0 when it has none). */
function collisionTop(id: number): number {
  const o = id * 6;
  return Number.isNaN(COLLISION[o]) ? 0 : COLLISION[o + 4];
}



/** Cell footprint of a mob: 1 for up to a block wide, 2 for spiders (vanilla floor(width + 1)). */
export function footprint(width: number): number {
  return Math.max(1, Math.floor(width + 1));
}

/** Where a mob stands at a node (vanilla getEntityPosAtNode). */
export function nodeCentre(n: PathNode, width: number): [number, number, number] {
  const half = footprint(width) * 0.5;
  return [n.x + half, n.y, n.z + half];
}

type Floor = 'solid' | 'water' | 'none' | 'danger';

/** One number per cell, for cells within 2048 blocks of each other (a search never goes further). */
const cellKey = (x: number, y: number, z: number): number => ((x & 4095) * 4096 + (z & 4095)) * 1024 + (y + 256);

class Evaluator {
  readonly fw: number;
  readonly fh: number;
  readonly doors: boolean;
  readonly bushProof: boolean;
  readonly ladders: boolean;
  readonly flies: boolean;
  readonly swimmer: 'fish' | 'amphibious' | null;
  readonly lavaWalker: boolean;
  readonly fireproof: boolean;
  /** What is known of each cell so far: a search asks the same of a cell many times, and nothing changes meanwhile. */
  private readonly free = new Map<number, boolean>();
  private readonly floors = new Map<number, Floor>();
  constructor(private world: BlockSource, mob: PathMob) {
    this.fw = footprint(mob.width);
    this.fh = Math.max(1, Math.ceil(mob.height));
    this.doors = mob.canOpenDoors === true;
    this.bushProof = mob.bushProof === true;
    this.ladders = mob.usesLadders === true;
    this.flies = mob.flies === true;
    this.swimmer = mob.swimmer ?? null;
    this.lavaWalker = mob.lavaWalker === true;
    this.fireproof = mob.fireproof === true;
  }

  /** Something it had better not touch. */
  harmful(id: number): boolean {
    const h = HARM[id];
    return h !== 0 && (h === 1 || (h === 2 ? !this.fireproof : !this.lavaWalker));
  }
  private lava(x: number, y: number, z: number): boolean { return FLUID_KIND[this.block(x, y, z)] === FLUID_LAVA; }

  /** A sweet berry bush in the body's cells (mobs go round them when they can). */
  inBush(x: number, y: number, z: number): boolean {
    if (this.bushProof) return false;
    for (let dy = 0; dy < this.fh; dy++) for (let dz = 0; dz < this.fw; dz++) for (let dx = 0; dx < this.fw; dx++) {
      if (BERRY_AGE[this.block(x + dx, y + dy, z + dz)] >= 0) return true;
    }
    return false;
  }

  /** The cell blocks a body: collision, except doors that are open (or that this mob opens). */
  blocks(id: number): boolean {
    if (TRAPDOOR[id]) return false;
    const door = DOOR_STATE[id];
    if (door) return !door.open && (!this.doors || door.kind === 'iron');
    return hasCollision(id) && !(this.ladders && CLIMBABLE[id]);
  }
  /** Up or down the ladder it is on (one at the top of it steps off like up any other step). */
  rungs(x: number, y: number, z: number): PathNode[] {
    const on = (dy: number) => CLIMBABLE[this.block(x, y + dy, z)] === 1, out: PathNode[] = [];
    if (on(0) && on(1) && this.bodyFree(x, y + 1, z)) out.push({ x, y: y + 1, z });
    if (on(-1) && this.bodyFree(x, y - 1, z)) out.push({ x, y: y - 1, z });
    return out;
  }

  block(x: number, y: number, z: number): number {
    return this.world.getBlockOr(x, y, z, BEDROCK);
  }

  /** The body fits with its feet in cell y (nothing solid, nothing that burns or pricks). */
  bodyFree(x: number, y: number, z: number): boolean {
    const k = cellKey(x, y, z);
    let v = this.free.get(k);
    if (v === undefined) this.free.set(k, v = this.findFree(x, y, z));
    return v;
  }

  private findFree(x: number, y: number, z: number): boolean {
    for (let dy = 0; dy < this.fh; dy++) for (let dz = 0; dz < this.fw; dz++) for (let dx = 0; dx < this.fw; dx++) {
      const id = this.block(x + dx, y + dy, z + dz);
      if (this.blocks(id) || this.harmful(id)) return false;
      // On lava, never down in it.
      if (this.lavaWalker && dy > 0 && FLUID_KIND[id] === FLUID_LAVA) return false;
    }
    return true;
  }

  /** Something to stand on under the footprint (at least one column, like an overhanging mob). */
  floor(x: number, y: number, z: number): Floor {
    const k = cellKey(x, y, z);
    let v = this.floors.get(k);
    if (v === undefined) this.floors.set(k, v = this.findFloor(x, y, z));
    return v;
  }

  private findFloor(x: number, y: number, z: number): Floor {
    let solid = false, water = false;
    for (let dz = 0; dz < this.fw; dz++) for (let dx = 0; dx < this.fw; dx++) {
      const feet = this.block(x + dx, y, z + dz);
      if (FLUID_KIND[feet] === FLUID_WATER) water = true;
      if (this.lavaWalker && (FLUID_KIND[feet] === FLUID_LAVA || this.lava(x + dx, y - 1, z + dz))) { solid = true; continue; }
      const below = this.block(x + dx, y - 1, z + dz);
      if (TRAPDOOR[feet] || TRAPDOOR[below]) { solid = true; continue; }
      if (this.harmful(below)) return 'danger';
      // A door is no floor (vanilla: the top of a door panel is never a walkable node).
      if (collisionTop(below) >= 0.4 /* turtle eggs too */ && !DOOR_STATE[below] && !IS_TALL[below]) solid = true;
    }
    return water ? 'water' : solid ? 'solid' : 'none';
  }

  /** Fire, lava or cactus right beside the body. */
  nearDanger(x: number, y: number, z: number): boolean {
    for (let dz = -1; dz <= this.fw; dz++) for (let dx = -1; dx <= this.fw; dx++) {
      if (dx >= 0 && dx < this.fw && dz >= 0 && dz < this.fw) continue;
      if (this.harmful(this.block(x + dx, y, z + dz))) return true;
    }
    return false;
  }

  /** The node a mob reaches moving from (x, y, z) into the column (nx, nz), or null. */
  neighbour(x: number, y: number, z: number, nx: number, nz: number): PathNode | null {
    if (this.bodyFree(nx, y, nz)) {
      // Level, or drop down to the ground below.
      for (let ny = y; ny >= y - MAX_FALL; ny--) {
        if (ny < y && !this.bodyFree(nx, ny, nz)) return null;
        const f = this.floor(nx, ny, nz);
        if (f === 'danger') return null;
        if (f !== 'none') return { x: nx, y: ny, z: nz };
      }
      return null;
    }
    // Blocked: jump up one block if there is head room above us and the step is free.
    if (!this.bodyFree(x, y + 1, z) || !this.bodyFree(nx, y + 1, nz)) return null;
    const f = this.floor(nx, y + 1, nz);
    return f === 'solid' || f === 'water' ? { x: nx, y: y + 1, z: nz } : null;
  }

  /**
   * The cells a flier reaches from (x, y, z): all 26 around it that have
   * room, slanting ones only when every straight way round is open too
   * (vanilla FlyNodeEvaluator.getNeighbors).
   */
  around(x: number, y: number, z: number): PathNode[] {
    const free = (dx: number, dy: number, dz: number) => (dx === 0 && dy === 0 && dz === 0) || this.bodyFree(x + dx, y + dy, z + dz);
    const out: PathNode[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((dx === 0 && dy === 0 && dz === 0) || !free(dx, dy, dz)) continue;
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1
        && !(free(dx, 0, 0) && free(0, dy, 0) && free(0, 0, dz) && free(dx, dy, 0) && free(dx, 0, dz) && free(0, dy, dz))) continue;
      out.push({ x: x + dx, y: y + dy, z: z + dz });
    }
    return out;
  }

  /** Room for the body with its feet in water. */
  wet(x: number, y: number, z: number): boolean {
    return FLUID_KIND[this.block(x, y, z)] === FLUID_WATER && this.bodyFree(x, y, z);
  }

  /** The cells a swimmer reaches through water: up, down, and all eight ways across, corners only when both sides are open. */
  through(x: number, y: number, z: number): PathNode[] {
    const out: PathNode[] = [];
    for (const dy of [-1, 1]) if (this.wet(x, y + dy, z)) out.push({ x, y: y + dy, z });
    for (const [dx, dz] of DIRS) {
      if (!this.wet(x + dx, y, z + dz) || (dx !== 0 && dz !== 0 && !(this.wet(x + dx, y, z) && this.wet(x, y, z + dz)))) continue;
      out.push({ x: x + dx, y, z: z + dz });
    }
    return out;
  }

  /** The cell a mob at (x, y, z) stands in, settling onto the ground below. */
  start(m: PathMob): PathNode | null {
    const half = (this.fw - 1) * 0.5;
    const x = Math.floor(m.x - half), z = Math.floor(m.z - half);
    let y = Math.floor(m.y + 1e-3);
    if (!this.bodyFree(x, y, z)) {
      if (this.bodyFree(x, y + 1, z)) y++;
      else return { x, y, z };
    }
    if (this.flies) return { x, y, z };
    if (this.swimmer === 'fish' && !this.wet(x, y, z)) return null;
    for (let i = 0; i < 8 && this.floor(x, y, z) === 'none' && this.bodyFree(x, y - 1, z); i++) y--;
    return { x, y, z };
  }
}

interface Open extends PathNode {
  g: number;
  f: number;
  h: number;
  parent: Open | null;
  closed: boolean;
  heap: number;
}

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * Find a path for `mob` to the cell (tx, ty, tz). Explores at most
 * `maxNodes` nodes (vanilla: follow range x 16). When the target is out of
 * reach the path leads to the explored node closest to it, like vanilla's
 * partial paths, so a mob still heads the right way.
 */
export function findPath(world: BlockSource, mob: PathMob, tx: number, ty: number, tz: number, maxNodes = 256, reach = 0): Path | null {
  const ev = new Evaluator(world, mob);
  const s = ev.start(mob);
  if (!s) return null;
  const key = (x: number, y: number, z: number) => ((x - s.x + 512) * 1024 + (z - s.z + 512)) * 1024 + (y + 512);
  const dist = (x: number, y: number, z: number) => Math.hypot(x - tx, y - ty, z - tz);
  const nodes = new Map<number, Open>();
  const heap: Open[] = [];
  const push = (n: Open) => { n.heap = heap.length; heap.push(n); up(n.heap); };
  const swap = (i: number, j: number) => { const a = heap[i], b = heap[j]; heap[i] = b; heap[j] = a; a.heap = j; b.heap = i; };
  const up = (i: number) => { while (i > 0) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break; swap(i, p); i = p; } };
  const down = (i: number) => {
    for (;;) {
      const l = i * 2 + 1, r = l + 1;
      let m = i;
      if (l < heap.length && heap[l].f < heap[m].f) m = l;
      if (r < heap.length && heap[r].f < heap[m].f) m = r;
      if (m === i) return;
      swap(i, m); i = m;
    }
  };
  const pop = (): Open => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) { heap[0] = last; last.heap = 0; down(0); }
    top.heap = -1;
    return top;
  };
  const h0 = dist(s.x, s.y, s.z);
  const start: Open = { ...s, g: 0, h: h0, f: h0, parent: null, closed: false, heap: -1 };
  nodes.set(key(s.x, s.y, s.z), start);
  push(start);
  let best = start;
  let visited = 0;
  let reached: Open | null = null;
  const straight: (PathNode | null)[] = [null, null, null, null];
  while (heap.length > 0 && visited < maxNodes) {
    const cur = pop();
    cur.closed = true;
    visited++;
    if (cur.h <= reach + 0.5 || (cur.x === tx && cur.z === tz && Math.abs(cur.y - ty) <= 1)) { reached = cur; break; }
    if (cur.h < best.h) best = cur;
    const visit = (n: PathNode, dx: number, dz: number) => {
      const k = key(n.x, n.y, n.z);
      let o = nodes.get(k);
      if (o?.closed) return;
      const inWater = ev.floor(n.x, n.y, n.z) === 'water';
      const cost = Math.hypot(dx, n.y - cur.y, dz) + (inWater && !ev.swimmer ? WATER_COST : 0) + (ev.nearDanger(n.x, n.y, n.z) ? DANGER_COST : 0) + (ev.inBush(n.x, n.y, n.z) ? BUSH_COST : 0);
      const g = cur.g + cost;
      if (!o) {
        const h = dist(n.x, n.y, n.z);
        o = { ...n, g, h, f: g + h, parent: cur, closed: false, heap: -1 };
        nodes.set(k, o);
        push(o);
      } else if (g < o.g) {
        o.g = g; o.f = g + o.h; o.parent = cur;
        up(o.heap);
      }
    };
    if (ev.flies) { for (const n of ev.around(cur.x, cur.y, cur.z)) visit(n, n.x - cur.x, n.z - cur.z); continue; }
    if (ev.swimmer && ev.wet(cur.x, cur.y, cur.z)) for (const n of ev.through(cur.x, cur.y, cur.z)) visit(n, n.x - cur.x, n.z - cur.z);
    if (ev.swimmer === 'fish') continue;
    if (ev.ladders) for (const n of ev.rungs(cur.x, cur.y, cur.z)) visit(n, 0, 0);
    // DIRS: the four straight ways first, then the slanting ones, which need the two beside them.
    for (let i = 0; i < 8; i++) {
      const [dx, dz] = DIRS[i];
      if (i >= 4) {
        // Diagonals only where both straight neighbours are open at this height (no corner cutting).
        const a = straight[dx > 0 ? 0 : 1], b = straight[dz > 0 ? 2 : 3];
        if (!a || !b || a.y !== cur.y || b.y !== cur.y) continue;
      }
      const n = ev.neighbour(cur.x, cur.y, cur.z, cur.x + dx, cur.z + dz);
      if (i < 4) straight[i] = n;
      if (!n || (i >= 4 && n.y > cur.y)) continue;
      visit(n, dx, dz);
    }
  }
  const end = reached ?? best;
  if (end === start && !reached) return null;
  const out: PathNode[] = [];
  for (let n: Open | null = end; n; n = n.parent) out.push({ x: n.x, y: n.y, z: n.z });
  out.reverse();
  return { nodes: out, reached: !!reached };
}

/** A random spot in water within `h` blocks across and `v` up or down (vanilla BehaviorUtils.getRandomSwimmablePos). */
export function randomSwimTarget(world: BlockSource, mob: PathMob, rand: () => number, h: number, v: number): PathNode | null {
  const ev = new Evaluator(world, mob);
  for (let i = 0; i < 10; i++) {
    const x = Math.floor(mob.x + (rand() * 2 - 1) * h), y = Math.floor(mob.y + (rand() * 2 - 1) * v), z = Math.floor(mob.z + (rand() * 2 - 1) * h);
    if (ev.wet(x, y, z)) return { x, y, z };
  }
  return null;
}

/** A random walkable spot within `h` blocks horizontally and `v` vertically (vanilla RandomPos/LandRandomPos). */
export function randomWalkTarget(
  world: BlockSource, mob: PathMob, rand: () => number, h: number, v: number,
  value: (x: number, y: number, z: number) => number, avoidWater: boolean,
): PathNode | null {
  const ev = new Evaluator(world, mob);
  let best: PathNode | null = null, bestValue = -Infinity;
  for (let i = 0; i < 10; i++) {
    const x = Math.floor(mob.x + Math.floor(rand() * (2 * h + 1)) - h);
    const z = Math.floor(mob.z + Math.floor(rand() * (2 * h + 1)) - h);
    let y = Math.floor(mob.y + Math.floor(rand() * (2 * v + 1)) - v);
    // Settle onto the ground: move up out of blocks, then down onto something solid.
    let k = 0;
    while (!ev.bodyFree(x, y, z) && k++ < v) y++;
    if (!ev.bodyFree(x, y, z)) continue;
    k = 0;
    while (ev.floor(x, y, z) === 'none' && k++ < v + 4) y--;
    const f = ev.floor(x, y, z);
    if (f === 'none' || f === 'danger' || !ev.bodyFree(x, y, z)) continue;
    if (f === 'water' && avoidWater && rand() > 0.001) continue;
    const val = value(x, y, z);
    if (val > bestValue) { bestValue = val; best = { x, y, z }; }
  }
  return best;
}

/** Is there a trunk or a crown against its sides (what a leopard can climb)? */
export function treeBy(w: BlockSource, m: { x: number; y: number; z: number; width: number }): boolean {
  const r = m.width / 2 + 0.25, y = Math.floor(m.y + 0.3);
  for (let z = Math.floor(m.z - r); z <= Math.floor(m.z + r); z++) for (let x = Math.floor(m.x - r); x <= Math.floor(m.x + r); x++) {
    const id = w.getBlockOr(x, y, z, AIR);
    if (IS_LOG[id] || ANY_LEAF_KIND[id]) return true;
  }
  return false;
}
