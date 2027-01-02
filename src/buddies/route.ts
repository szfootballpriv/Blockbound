import * as B from '../world/blocks';
import { CLIMBABLE, type BlockSource } from '../player/physics';

/**
 * How a companion gets from one place to another: over land and through
 * water, up ladders, through doors, and where there is no way, by making
 * one: digging, pillaring up, bridging a gap. What it may dig is for whoever
 * asks to say; what people built it leaves standing.
 */

// --- What a block is to somebody on their way ----------------------------------------

export const FREE = 0, FULL = 1, LOW = 2, TALL = 3, WATER = 4, BAD = 5, DOOR = 6, CLIMB = 7, HOT = 8, EDGE = 9;
/** One of the above for every block; EDGE is the end of the world that is loaded. */
export const WAY = new Uint8Array(B.BLOCK_COUNT);
for (const b of B.BLOCKS) {
  const n = b.name.slice(11), box = b.collisionBox, shape = B.SHAPE_STATE[b.id];
  WAY[b.id] = B.FLUID_KIND[b.id] === B.FLUID_LAVA || /^(fire|soul_fire|cactus|sweet_berry_bush|wither_rose|nether_portal|end_portal|end_gateway|cobweb|campfire|soul_campfire|lava)/.test(n) ? BAD
    : /^(magma_block|pointed_dripstone)/.test(n) ? HOT
    : B.FLUID_KIND[b.id] === B.FLUID_WATER || /^(seagrass|tall_seagrass|kelp|bubble)/.test(n) ? WATER
    : CLIMBABLE[b.id] ? CLIMB
    : B.DOOR_STATE[b.id] || shape?.kind === 'gate' ? (/iron/.test(n) ? TALL : DOOR)
    : b.renderType === 'stairs' ? FULL
    : shape?.kind === 'slab' ? (shape.half === 'bottom' ? LOW : FULL)
    : shape?.kind === 'wall' || shape?.kind === 'trapdoor' || B.IS_FENCE[b.id] || /pane|bars|_chain|lantern|chorus|scaffold|piston|bamboo/.test(n) ? TALL
    : !box || !b.solid ? FREE
    : box[4] <= 0.57 ? LOW
    : box[4] >= 0.87 && box[4] <= 1 && box[3] - box[0] > 0.85 && box[5] - box[2] > 0.85 ? FULL : TALL;
}
/** What grows or lies in the land by itself: a companion may dig through it on its way. */
export const NATURAL = new Uint8Array(B.BLOCK_COUNT);
for (const b of B.BLOCKS) {
  const n = b.name.slice(11);
  if (b.hardness >= 0 && /^(stone|(?:\w+_)?grass_block|dirt|coarse_dirt|podzol|mycelium|mud|sand|red_sand|gravel|sandstone|red_sandstone|clay|granite|diorite|andesite|deepslate|cobbled_deepslate|cobblestone|tuff|calcite|snow|snow_block|ice|packed_ice|blue_ice|netherrack|basalt|blackstone|soul_sand|soul_soil|crimson_nylium|warped_nylium|nether_wart_block|warped_wart_block|end_stone|terracotta|mushroom_stem|red_mushroom_block|brown_mushroom_block|\w+_ore|infested_\w+|dripstone_block|\w*leaves|vine\w*|bamboo\w*|cactus\w*|sculk)$/.test(n)
    && !Object.values(B.PERSISTENT_LEAVES).includes(b.id)) NATURAL[b.id] = 1;
}
const FALLS = new Uint8Array(B.BLOCK_COUNT);
for (const b of B.BLOCKS) if (/^(sand|red_sand|gravel|\w*anvil)$/.test(b.name.slice(11))) FALLS[b.id] = 1;

const way = (w: BlockSource, x: number, y: number, z: number): number => { const id = w.getBlockOr(x, y, z, 65535); return id === 65535 ? EDGE : WAY[id]; };

/** Can somebody stand with their feet in this cell? */
export function standable(w: BlockSource, x: number, y: number, z: number): boolean {
  const at = way(w, x, y, z), up = way(w, x, y + 1, z);
  if ((at !== FREE && at !== LOW && at !== DOOR && at !== CLIMB) || (up !== FREE && up !== DOOR && up !== CLIMB)) return false;
  return at === LOW || at === CLIMB || way(w, x, y - 1, z) === FULL;
}
/** The nearest cell to stand in around a place, going up and down a little first. */
export function footing(w: BlockSource, x: number, y: number, z: number, r = 4, ok: (x: number, y: number, z: number) => boolean = () => true): { x: number; y: number; z: number } | null {
  x = Math.floor(x); y = Math.floor(y + 0.01); z = Math.floor(z);
  let best: { x: number; y: number; z: number } | null = null, least = Infinity;
  for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const d = dx * dx + dz * dz + dy * dy * 1.5;
    if (d < least && standable(w, x + dx, y + dy, z + dz) && ok(x + dx, y + dy, z + dz)) { least = d; best = { x: x + dx, y: y + dy, z: z + dz }; }
  }
  return best;
}

// --- Asking for a way ----------------------------------------------------------------

export interface Goal {
  test(x: number, y: number, z: number): boolean;
  /** At least how many blocks there still are to go. */
  guess(x: number, y: number, z: number): number;
}
const { abs, max, floor, hypot } = Math;
/** Up is slower than along: what is above counts this much more, or everything on the level is looked at first and the way out of a cave is never found. */
const RISE = 3;
const height = (dy: number, r = 0): number => dy > 0 ? max(0, dy - r) * RISE : max(0, -dy - r);
/** Within `r` blocks of a place, on much the same height. */
export const near = (px: number, py: number, pz: number, r: number): Goal => {
  const gx = floor(px), gy = floor(py + 0.01), gz = floor(pz);
  return { test: (x, y, z) => hypot(x - gx, z - gz) <= r && abs(y - gy) <= max(1, r), guess: (x, y, z) => max(0, hypot(x - gx, z - gz) - r) + height(gy - y, max(1, r)) };
};
/** In this very cell. */
export const at = (gx: number, gy: number, gz: number): Goal => ({ test: (x, y, z) => x === gx && y === gy && z === gz, guess: (x, y, z) => hypot(x - gx, z - gz) + height(gy - y) });
/** Where a block can be reached with the hand, without standing in it (or, to dig it: on nothing else). */
export const touching = (gx: number, gy: number, gz: number, reach = 4.2): Goal => {
  const far = (x: number, y: number, z: number) => hypot(x - gx, y + 1.62 - gy - 0.5, z - gz);
  return { test: (x, y, z) => far(x, y, z) <= reach && !(x === gx && z === gz && (y === gy || y + 1 === gy)), guess: (x, y, z) => max(0, far(x, y, z) - reach) };
};
/** At least `r` blocks from a place. */
export const away = (px: number, pz: number, r: number): Goal => ({ test: (x, _y, z) => hypot(x - px, z - pz) >= r, guess: (x, _y, z) => max(0, r - hypot(x - px, z - pz)) });
/** At a height, wherever. */
export const depth = (gy: number): Goal => ({ test: (_x, y) => y === gy, guess: (_x, y) => abs(y - gy) });

export interface Able {
  /** Ticks it takes to dig this block; Infinity: it is to be left alone. */
  dig(id: number, x: number, y: number, z: number): number;
  /** Blocks at hand to build with on the way. */
  blocks: number;
  /** How far down it may drop. */
  fall: number;
  fly?: boolean;
  /** Extra ticks a place costs (danger); Infinity: not there. */
  shun?: (x: number, y: number, z: number) => number;
}
export type How = 'walk' | 'up' | 'drop' | 'jump' | 'pillar' | 'swim' | 'climb' | 'fly' | 'sink';
export interface Step { x: number; y: number; z: number; how: How; /** Blocks to be dug first, and one to be put under the feet to go on. */ dig: [number, number, number][]; put: [number, number, number] | null }
export interface Route { steps: Step[]; /** It ends where it was to; else as near as it came. */ whole: boolean; left: number }

/** Shared by all who think in a tick, so that together they never hold up the game. */
export class Clock {
  private until = 0;
  begin(ms: number): void { this.until = performance.now() + ms; }
  get over(): boolean { return performance.now() >= this.until; }
}

const SPAN = 512, KEY = (x: number, y: number, z: number): number => ((x + SPAN) * 1024 + (z + SPAN)) * 512 + (y + 64);
const HOWS: How[] = ['walk', 'up', 'drop', 'jump', 'pillar', 'swim', 'climb', 'fly', 'sink'];
const PACE = 3.7;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, SLANTS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** Best first over the cells around, a little at a time: `most` cells at the most. Null: there is nowhere to go at all. */
export function* findRoute(w: BlockSource, from: { x: number; y: number; z: number }, goal: Goal, can: Able, clock: Clock, most = 12_000): Generator<void, Route | null> {
  const ox = from.x, oz = from.z;
  const X: number[] = [], Y: number[] = [], Z: number[] = [], G: number[] = [], F: number[] = [], P: number[] = [], H: number[] = [], U: number[] = [], done: boolean[] = [];
  const seen = new Map<number, number>();
  // A heap of nodes by F.
  const heap: number[] = [];
  const push = (n: number) => {
    let i = heap.length; heap.push(n);
    while (i > 0) { const p = (i - 1) >> 1; if (F[heap[p]] <= F[n]) break; heap[i] = heap[p]; i = p; }
    heap[i] = n;
  };
  const pop = (): number => {
    const top = heap[0], n = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && F[heap[c + 1]] < F[heap[c]]) c++; if (F[heap[c]] >= F[n]) break; heap[i] = heap[c]; i = c; }
      heap[i] = n;
    }
    return top;
  };
  let digs: [number, number, number][] = [], put: [number, number, number] | null = null, slow = 1;
  /** What it takes to make a cell of its body free: ticks, or Infinity. */
  const open = (x: number, y: number, z: number, head = false): number => {
    const id = w.getBlockOr(x, y, z, 65535);
    if (id === 65535) return Infinity;
    const k = WAY[id];
    if (k === FREE || k === WATER || k === CLIMB || (k === LOW && !head)) return 0;
    if (k === DOOR) return 6;
    const t = can.dig(id, x, y, z);
    if (t === Infinity) return Infinity;
    // Nothing that holds lava back is dug, and what holds water back only if need be; what would come down is counted.
    let more = 3;
    for (const [dx, dz] of SIDES) { const n = way(w, x + dx, y, z + dz); if (B.FLUID_KIND[w.getBlockOr(x + dx, y, z + dz, 0)] === B.FLUID_LAVA) return Infinity; if (n === WATER) more += 25; }
    const above = w.getBlockOr(x, y + 1, z, 0);
    if (B.FLUID_KIND[above] === B.FLUID_LAVA) return Infinity;
    if (WAY[above] === WATER) more += 40;
    if (FALLS[above]) more += 30;
    digs.push([x, y, z]);
    return t * slow + more;
  };
  const stands = (x: number, y: number, z: number): number => { const f = way(w, x, y - 1, z); return f === FULL ? 0 : f === HOT ? 40 : way(w, x, y, z) === LOW || way(w, x, y, z) === CLIMB ? 0 : Infinity; };

  let current = -1;
  /** The moves from a cell: `go` is told of each, with what it costs. */
  const moves = (x: number, y: number, z: number, used: number, go: (x: number, y: number, z: number, cost: number, how: number, uses: number) => void) => {
    if (can.fly) {
      for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy && !dz) continue;
        digs = []; put = null;
        let c = 0;
        // Every cell its box passes through has to be free.
        for (const ax of dx ? [0, dx] : [0]) for (const az of dz ? [0, dz] : [0]) for (const ay of dy ? [0, dy] : [0]) for (const h of [0, 1]) c += (ax && az) || !(dx && dz) ? open(x + ax, y + ay + h, z + az, h > 0) : way(w, x + ax, y + ay + h, z + az) === FREE ? 0 : Infinity;
        if (c < Infinity) go(x + dx, y + dy, z + dz, c + hypot(dx, dy, dz) * 2.4, 7, 0);
      }
      return;
    }
    const here = way(w, x, y, z), wet = here === WATER, climbing = here === CLIMB;
    const held = !wet;
    // Afloat it digs five times slower, and with its head under water five times slower again.
    slow = !wet ? 1 : (way(w, x, y - 1, z) === FULL ? 1 : 5) * (way(w, x, y + 1, z) === WATER ? 5 : 1);
    for (const [dx, dz] of SIDES) {
      const nx = x + dx, nz = z + dz;
      // On the level, down, over a gap or across it.
      digs = []; put = null;
      const c = open(nx, y, nz) + open(nx, y + 1, nz, true);
      if (c < Infinity) {
        const into = way(w, nx, y, nz), s = stands(nx, y, nz);
        if (into === WATER) go(nx, y, nz, c + (way(w, nx, y + 1, nz) === WATER ? 14 : 9), 5, 0);
        else if (s < Infinity) go(nx, y, nz, c + s + (wet ? 8 : PACE), 0, 0);
        else {
          let k = 1, below = 0;
          for (; k <= 40; k++) { below = way(w, nx, y - k, nz); if (below !== FREE) break; }
          if (below === WATER || below === CLIMB) go(nx, y - k, nz, c + PACE + k * 2, 2, 0);
          else if (below === LOW ? k <= can.fall : (below === FULL || below === HOT) && k - 1 <= can.fall) { const d = below === LOW ? k : k - 1; go(nx, y - d, nz, c + PACE + d * 2.5 + (below === HOT ? 40 : 0), 2, 0); }
          const floorId = w.getBlockOr(nx, y - 1, nz, 65535);
          if (held && used < can.blocks && floorId !== 65535 && B.IS_REPLACEABLE[floorId] && way(w, x, y - 1, z) !== WATER) { put = [nx, y - 1, nz]; go(nx, y, nz, c + 16, 0, 1); put = null; }
          // A gap of one: a running jump.
          if (held && !digs.length && way(w, nx, y, nz) === FREE && way(w, nx, y + 1, nz) === FREE && way(w, x, y + 2, z) === FREE && way(w, nx, y + 2, nz) === FREE) {
            const fx = nx + dx, fz = nz + dz;
            for (const ny of [y, y - 1]) if (way(w, fx, y + 1, fz) === FREE && way(w, fx, y + 2, fz) === FREE && way(w, fx, y, fz) === FREE && way(w, fx, ny, fz) === FREE && stands(fx, ny, fz) === 0) { go(fx, ny, fz, below === FREE || below === BAD || k > can.fall + 2 ? 45 : 11, 3, 0); break; }
          }
        }
      }
      // A step up.
      digs = []; put = null;
      const f = way(w, nx, y, nz);
      if (f === FULL || f === HOT) {
        const u = open(x, y + 2, z, true) + open(nx, y + 1, nz) + open(nx, y + 2, nz, true);
        if (u < Infinity) go(nx, y + 1, nz, u + 7 + (f === HOT ? 40 : 0), 1, 0);
      } else if (f === LOW && way(w, nx, y + 1, nz) === LOW) { /* two slabs: no way */ }
    }
    if (!wet) for (const [dx, dz] of SLANTS) {
      const nx = x + dx, nz = z + dz;
      const free = (ax: number, az: number) => { const a = way(w, ax, y, az); return (a === FREE || a === LOW) && way(w, ax, y + 1, az) === FREE; };
      if (!free(x + dx, z) || !free(x, z + dz) || !free(nx, nz)) continue;
      // (Not past the edge of something that hurts.)
      if (way(w, x + dx, y - 1, z) === BAD || way(w, x, y - 1, z + dz) === BAD) continue;
      digs = []; put = null;
      const s = stands(nx, y, nz);
      if (s < Infinity) go(nx, y, nz, s + PACE * 1.42, 0, 0);
    }
    // Up: a ladder, water, or a pillar under the feet.
    digs = []; put = null;
    const up = open(x, y + 2, z, true);
    if (up < Infinity) {
      if (climbing || (wet && way(w, x, y + 1, z) !== FREE)) go(x, y + 1, z, up + 7, climbing ? 6 : 5, 0);
      else if (held && used < can.blocks && here === FREE && stands(x, y, z) < Infinity) { put = [x, y, z]; go(x, y + 1, z, up + 13, 4, 1); put = null; }
    }
    // Down: under water, down a ladder, or by digging the floor out.
    digs = []; put = null;
    const under = way(w, x, y - 1, z);
    if (under === WATER || under === CLIMB) go(x, y - 1, z, under === WATER ? 9 : 8, under === WATER ? 5 : 6, 0);
    else if (under === FULL || under === LOW || under === TALL) {
      const c = open(x, y - 1, z, true);
      if (c < Infinity) {
        let k = 2; while (k < 6 && way(w, x, y - k, z) === FREE) k++;
        const b = way(w, x, y - k, z);
        if ((b === FULL && k - 2 <= can.fall) || (b === LOW && k - 1 <= can.fall) || b === WATER) go(x, y - (b === FULL ? k - 1 : k), z, c + 6 + (wet ? 200 : 0) /* (a shaft under water fills as it goes down) */, 8, 0);
      }
    }
  };
  const add = (x: number, y: number, z: number, g: number, parent: number, how: number, used: number) => {
    if (abs(x - ox) >= SPAN || abs(z - oz) >= SPAN) return;
    if (can.shun) g += can.shun(x, y, z);
    if (g === Infinity) return;
    const key = KEY(x - ox, y, z - oz), old = seen.get(key);
    if (old !== undefined && G[old] <= g) return;
    const n = X.length;
    X.push(x); Y.push(y); Z.push(z); G.push(g); F.push(g + goal.guess(x, y, z) * PACE * 1.35); P.push(parent); H.push(how); U.push(used); done.push(false);
    if (old !== undefined) done[old] = true;
    seen.set(key, n);
    push(n);
  };
  add(from.x, from.y, from.z, 0, -1, 0, 0);
  let best = 0, nearest = goal.guess(from.x, from.y, from.z), end = -1, count = 0;
  while (heap.length) {
    current = pop();
    if (done[current]) continue;
    done[current] = true;
    const x = X[current], y = Y[current], z = Z[current];
    if (goal.test(x, y, z)) { end = current; break; }
    const g = goal.guess(x, y, z);
    if (g < nearest - 0.01) { nearest = g; best = current; }
    if (++count >= most) break;
    moves(x, y, z, U[current], (ax, ay, az, cost, how, uses) => add(ax, ay, az, G[current] + cost, current, how, U[current] + uses));
    if ((count & 15) === 0) while (clock.over) yield;
  }
  const whole = end >= 0, last = whole ? end : best;
  if (!whole && best === 0) return null;
  const line: number[] = [];
  for (let n = last; n > 0; n = P[n]) line.push(n);
  line.reverse();
  // What each step takes is found out once more, only for those that are taken.
  const steps: Step[] = line.map((n) => {
    const p = P[n], s: Step = { x: X[n], y: Y[n], z: Z[n], how: HOWS[H[n]], dig: [], put: null };
    moves(X[p], Y[p], Z[p], U[p], (ax, ay, az, cost, how) => { if (ax === s.x && ay === s.y && az === s.z && how === H[n] && abs(G[p] + cost + (can.shun?.(ax, ay, az) ?? 0) - G[n]) < 1e-6) { s.dig = [...digs]; s.put = put; } });
    return s;
  });
  return { steps, whole, left: nearest };
}
