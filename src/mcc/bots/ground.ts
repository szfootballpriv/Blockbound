import { CLIMBABLE, PLAYER_HEIGHT, collectCollisions } from '../../player/physics';
import { AIR, BAMBOO_STATE, BEDROCK, CACTUS, COLLISION, FIRE_AGE, FLUID_KIND, FLUID_LAVA, FLUID_WATER, IS_OPAQUE, MAGMA_BLOCK, POWDER_SNOW, SHAPE_STATE, ST_STATE } from '../../world/blocks';
import { IS_SHAPED, shapeAt } from '../../world/shapes';
import type { World } from '../../world/World';

/**
 * Where one can stand on a map and how one gets on from there: steps, hops,
 * drops, ladders and jumps. All bots of a match share one of these; a map
 * nobody can change is looked over once for all its matches, a little in
 * every tick, before anybody has to run.
 */

/** A place to stand: a column and the height of the feet. `kind`: on a ladder, on a block still to be placed, or afloat in water too deep to stand in. `n`: its number on this ground. */
export interface Spot { x: number; z: number; h: number; kind: 'floor' | 'ladder' | 'gap' | 'water'; n: number; ways?: Ways | null; near?: Ways | null }
export type How = 'walk' | 'hop' | 'drop' | 'jump' | 'climb' | 'bridge' | 'swim';
export interface Step extends Spot { how: How }

const HALF = 0.3;
/** How high the feet are above the bottom of the block in which one floats. */
const AFLOAT = 0.4375;
/** Nobody wants to touch it, let alone stand on it. */
export const nasty = (id: number): boolean => id === CACTUS || id === MAGMA_BLOCK || FIRE_AGE[id] >= 0 || FLUID_KIND[id] === FLUID_LAVA;
/** What a block is to a body, by its number: 1 nothing, 2 a whole cube, 3 something else. */
const SORT = new Uint8Array(65536);
function sortOf(id: number): number {
  const o = id * 6;
  return SORT[id] || (SORT[id] = IS_SHAPED[id] || id === POWDER_SNOW || BAMBOO_STATE[id] ? 3 : Number.isNaN(COLLISION[o]) ? 1 : COLLISION[o] === 0 && COLLISION[o + 1] === 0 && COLLISION[o + 2] === 0 && COLLISION[o + 3] === 1 && COLLISION[o + 4] === 1 && COLLISION[o + 5] === 1 ? 2 : 3);
}

/** Offsets one may jump to, the near ones first. */
const LEAPS: [number, number, number][] = [];
for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) { const d = Math.hypot(x, z); if (d > 1.9 && d <= 5.7) LEAPS.push([x, z, d]); }
LEAPS.sort((a, b) => a[2] - b[2]);
/** How far from middle to middle a running jump goes that comes down so much higher or lower. */
const leapFar = (dh: number): number => (dh > 1.2 ? 0 : dh > 0.6 ? 4.2 : dh > 0.1 ? 4.6 : dh > -0.6 ? 5.05 : dh > -2 ? 5.4 : 5.7);

/** A way on from a place, and what it costs. */
export interface Edge { to: Spot; how: How; cost: number }
interface Ways { edges: Edge[]; /** Sides with nothing to step on: there one could build. */ open: [number, number][] }
const column = (x: number, z: number): number => x * 1048576 + z;

/** What is known of a map that is always the same, seen from its middle; its other half is this one turned round (`turned`), or something else. */
export class Chart {
  readonly columns = new Map<number, { h: number; kind: Spot['kind'] }[]>();
  readonly ways = new Map<number, { to: { x: number; z: number; h: number; kind: Spot['kind']; how: How; cost: number }[]; open: [number, number][] }>();
  /** How much room there is round a place to run on from it: the more, the harder to be cornered there. */
  readonly rooms = new Map<number, number>();
  done = false;
  constructor(readonly turned = true) {}
}

/** Where one can stand and how one gets on from there, column by column, remembered until something there changes. Shared by all bots of a match. */
export class Ground {
  private columns = new Map<number, Spot[]>();
  private numbers = new Map<number, number>();
  /** `drop`: the deepest fall anybody ever takes on purpose. */
  /** `leaps`: does anybody run and jump over gaps here? (Over the void, with blocks at hand, one builds.) */
  /** `chart`: what all matches on the same map share, and where the middle of this one is. */
  constructor(readonly world: World, readonly low: number, readonly high: number, readonly drop = 6, readonly leaps = true, private chart: { of: Chart; x: number; z: number } | null = null) {}

  /** Does anybody here swim? (Where nobody ever gets into deep water it is not looked for.) */
  swims = false;
  /** What half a heart lost in a fall counts for, in steps (falls deeper than three blocks hurt). */
  harm = 0;
  /** So much looking for ways in one tick, for all bots together; the rest have their turn in the next. */
  private asked = -1; private spent = 0;
  /** How many places may be looked at in one tick. */
  pace = 1500;
  left(now: number): number { if (now !== this.asked) { this.asked = now; this.spent = 0; } return this.pace - this.spent; }
  spend(n: number): void { this.spent += n; }

  /** How many places it has numbers for. */
  get size(): number { return this.numbers.size; }
  /** Columns where something has changed, and those with ways that may lead there: the chart of the map is right about them no longer. */
  private other = new Set<number>(); private near = new Set<number>();
  private side(z: number): 1 | -1 { const c = this.chart!; return !c.of.turned || z > c.z ? 1 : -1; }
  forget(x: number, z: number): void {
    const g = this.grid;
    if (g && x >= g.x && z >= g.z && x < g.x + g.w && z < g.z + g.d) for (let k = 0, i = ((z - g.z) * g.w + x - g.x) * g.h; k < g.h; k++, i++) { g.a[i] = sortOf(g.id[i] = this.world.getBlockOr(x, g.y + k, z, BEDROCK)); this.odds.delete(i); }
    if (this.chart) for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) { const k = column(x + dx, z + dz); this.near.add(k); if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) this.other.add(k); }
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) this.columns.delete(column(x + dx, z + dz));
      else for (const s of this.columns.get(column(x + dx, z + dz)) ?? []) s.ways = s.near = null;
    }
  }
  clear(): void { this.columns.clear(); }
  private spot(x: number, z: number, h: number, kind: Spot['kind']): Spot { const k = codeOf({ x, z, h, kind }); let n = this.numbers.get(k); if (n === undefined) this.numbers.set(k, n = this.numbers.size); return { x, z, h, kind, n, ways: null }; }

  /** Every step, hop, drop, climb and jump from a place. */
  ways(s: Spot): Ways {
    if (s.ways) return s.ways;
    const c = this.chart;
    if (!c || this.near.size && this.near.has(column(s.x, s.z))) return (s.ways = this.all(s));
    const side = this.side(s.z), k = codeOf({ x: (s.x - c.x) * side, z: (s.z - c.z) * side, h: s.h, kind: s.kind });
    let l = c.of.ways.get(k);
    if (!l) { const w = this.all(s); c.of.ways.set(k, { to: w.edges.map((e) => ({ x: (e.to.x - c.x) * side, z: (e.to.z - c.z) * side, h: e.to.h, kind: e.to.kind, how: e.how, cost: e.cost })), open: w.open.map(([x, z]) => [x * side, z * side]) }); return (s.ways = w); }
    const edges: Edge[] = [];
    for (const e of l.to) { const to = this.spots(e.x * side + c.x, e.z * side + c.z).find((t) => t.kind === e.kind && t.h === e.h); if (to) edges.push({ to, how: e.how, cost: e.cost }); }
    return (s.ways = { edges, open: l.open.map(([x, z]) => [x * side, z * side]) });
  }
  private warming: Spot[] | null = null; private next = 0;
  private warmedAll: Spot[] = [];
  private warmed: Uint8Array = new Uint8Array(0);
  /** Look over everything one gets to from these places, for so many milliseconds. True: that was all of it. */
  warm(from: () => (Spot | null)[], ms: number, rooms = true): boolean {
    if (this.chart?.of.done) return true;
    const end = performance.now() + ms, see = (s: Spot) => { if (s.n >= this.warmed.length) { const w = new Uint8Array(Math.max(4096, s.n * 2)); w.set(this.warmed); this.warmed = w; } if (!this.warmed[s.n]) { this.warmed[s.n] = 1; this.warming!.push(s); } };
    if (!this.warming) { this.warming = []; for (const s of from()) if (s) see(s); }
    const all = this.warmedAll;
    // (Those close to where they begin first: that is where everybody will be.)
    while (this.next < this.warming.length) { const s = this.warming[this.next++]; all.push(s); for (const e of this.ways(s).edges) see(e.to); if (performance.now() > end) return false; }
    while (rooms && all.length) { const s = all.pop()!; if (s.kind === 'floor') this.room(s); if (performance.now() > end) return false; }
    if (this.chart) this.chart.of.done = true;
    return true;
  }
  /** Places within a few steps, 0 to 1: little in corners and where there is no way on, a lot where ways cross. */
  room(s: Spot): number {
    const c = this.chart, side = c ? this.side(s.z) : 1, k = c ? codeOf({ x: (s.x - c.x) * side, z: (s.z - c.z) * side, h: s.h, kind: s.kind }) : 0;
    let r = c?.of.rooms.get(k);
    if (r === undefined) { r = Math.min(1, flood(this, s, 7, 6).size / 130); c?.of.rooms.set(k, r); }
    return r;
  }
  /** Every step, hop, drop and climb from a place, without the jumps. */
  private steady(s: Spot): Ways { return s.near ??= this.look(s); }
  /** How far it is to the places close by, for the last one asked about: a slate that is wiped by counting on. */
  private slate = new Float32Array(4096); private wiped = new Uint32Array(4096); private wipe = 0;
  private reached(s: Spot): number { return s.n < this.slate.length && this.wiped[s.n] === this.wipe ? this.slate[s.n] : Infinity; }
  private around(s: Spot, most: number): void {
    if (this.numbers.size + 2048 > this.slate.length) { this.slate = new Float32Array(this.numbers.size * 2 + 4096); this.wiped = new Uint32Array(this.slate.length); this.wipe = 0; }
    const t = ++this.wipe, bins: Spot[][] = [[s]];
    this.slate[s.n] = 0; this.wiped[s.n] = t;
    for (let b = 0; b < bins.length; b++) { const bin = bins[b]; if (bin) for (let i = 0; i < bin.length; i++) {
      const at = bin[i], d = this.slate[at.n];
      if (Math.floor(d) !== b) continue;
      for (const e of this.steady(at).edges) {
        // (Rounded as it is kept: or else it may lie in one bin and count as of the next, and its ways on are never looked at.)
        const far = Math.fround(d + e.cost), k = e.to.n;
        if (far > most || k >= this.slate.length) continue;
        if (this.wiped[k] !== t) this.wiped[k] = t; else if (this.slate[k] <= far) continue;
        this.slate[k] = far; (bins[Math.floor(far)] ??= []).push(e.to);
      }
    } }
  }
  private look(s: Spot): Ways {
    const edges: Edge[] = [], open: [number, number][] = [], reach = (to: Spot, how: How, cost: number) => { edges.push({ to, how, cost }); };
    const h = s.h, cx = s.x + 0.5, cz = s.z + 0.5;
    if (s.kind === 'ladder') for (const dy of [1, -1]) { const t = this.spots(s.x, s.z).find((q) => q.kind === 'ladder' && q.h === h + dy); if (t) reach(t, 'climb', dy > 0 ? 2.4 : 1.9); }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const own = !dx && !dz, diag = dx !== 0 && dz !== 0, d = Math.hypot(dx, dz);
      let floor = false;
      for (const t of this.spots(s.x + dx, s.z + dz)) {
        const dh = t.h - h;
        if (own && (codeOf(t) === codeOf(s) || (s.kind !== 'ladder' && t.kind === 'floor'))) continue;
        if (t.kind === 'water' || s.kind === 'water') {
          // Into the water from any height, along in it, and out of it where the bank is no higher than the block one floats in.
          const y = Math.max(h, t.h), out = s.kind === 'water' && t.kind !== 'water';
          if (own || dh > 0.6 || dh < (t.kind === 'water' ? -12 : -this.drop)) continue;
          if (!this.free(cx + dx * 0.5, y, cz + dz * 0.5, 1.8, 0.28) || (out && !this.free(cx, h, cz, 1.8 + 0.6)) || (diag && (!this.free(cx + dx, y, cz, 1.8) || !this.free(cx, y, cz + dz, 1.8)))) continue;
          if (dh < -1 && !this.free(t.x + 0.5, t.h, t.z + 0.5, h - t.h + 1.8)) continue;
          reach(t, dh < -1 ? 'drop' : 'swim', d * (out ? 1.6 : 2.4) + (out ? 1 : 0.3));
          continue;
        }
        if (t.kind === 'ladder' || s.kind === 'ladder') {
          if (diag || own && Math.abs(dh) > 1.2) continue;
          // On to a ladder at any height within reach, and off it at the top or the side.
          // (Not through the ladder itself from behind.)
          if (!own && !this.free(cx + dx * 0.5, Math.max(h, t.h), cz + dz * 0.5, 1.8, 0.28)) continue;
          if (t.kind === 'ladder' && s.kind !== 'ladder' && dh <= 1 && dh > -1.2 && this.free(t.x + 0.5, Math.max(h, t.h), t.z + 0.5, 1.8, 0.1)) reach(t, 'climb', d + 1);
          else if (s.kind === 'ladder' && t.kind !== 'ladder' && dh <= 1.05 && dh >= -0.6) reach(t, 'climb', d + 1);
          continue;
        }
        if (dh > 1.2 || dh < -this.drop) continue;
        if (diag) {
          // Round no corner that is in the way, nor over one where there is nothing to stand on for long.
          const y = Math.max(h, t.h);
          if (!this.free(cx + dx, y, cz, 1.8) || !this.free(cx, y, cz + dz, 1.8)) continue;
        }
        if (!diag && !own && Math.abs(dh) > 0.6 && Math.abs(dh) < 1.05 && this.steps(dh > 0 ? t : s, dh > 0 ? dx : -dx, dh > 0 ? dz : -dz)) { floor = true; if (this.free(cx + dx * 0.5, Math.max(h, t.h), cz + dz * 0.5, 1.8, 0.28)) { reach(t, 'walk', 1.2); continue; } }
        if (Math.abs(dh) <= 0.6) { floor = true; if (this.free(cx + dx * 0.5, Math.max(h, t.h) + 0.01, cz + dz * 0.5, 1.8, 0.28)) reach(t, 'walk', d * this.wade(t)); }
        else if (dh > 0) { floor = true; if (this.free(cx, h, cz, 1.8 + dh)) reach(t, 'hop', d + 1.2); }
        // (Where there is a ladder nobody falls past it: one climbs down.)
        else if (!diag && this.free(t.x + 0.5, t.h, t.z + 0.5, h - t.h + 1.8) && !this.spots(t.x, t.z).some((q) => q.kind === 'ladder' && q.h > t.h - 0.5 && q.h < h + 0.5)) reach(t, 'drop', d + 0.6 + Math.min(4, -dh * 0.12) + Math.max(0, Math.ceil(-dh - 3)) * this.harm);
      }
      if (!floor && !own && !diag) open.push([dx, dz]);
    }
    return { edges, open };
  }
  /** Through shallow water it takes nearly three times as long: round it is often quicker. */
  private wade(t: Spot): number { return this.swims && FLUID_KIND[this.block(t.x, Math.floor(t.h + 0.1), t.z)] === FLUID_WATER ? 2.8 : 1; }
  /** And the jumps as well. */
  private all(s: Spot): Ways {
    const { edges: steps, open } = this.steady(s), edges = steps.slice(), h = s.h, cx = s.x + 0.5, cz = s.z + 0.5, reach = (to: Spot, how: How, cost: number) => { edges.push({ to, how, cost }); };
    if (!this.leaps || s.kind === 'ladder' || s.kind === 'water' || !this.free(cx, h, cz, 1.8 + 0.6)) return { edges, open };
    this.around(s, 7.5);
    for (const [dx, dz, d] of LEAPS) for (const t of this.spots(s.x + dx, s.z + dz)) {
      const dh = t.h - h;
      if (t.kind !== 'floor' || dh < -this.drop || d > leapFar(dh)) continue;
      const cost = 1.4 + d * 0.95 + (d > 4 ? 1.5 : 0) + (dh > 0.6 ? (d > 3.9 ? 2.4 : 0.6) : 0) + (dh < -1.2 ? -dh * 0.15 : 0);
      if (this.reached(t) <= cost * 1.12 + 0.6) continue;
      // The long ones want a run-up on level ground, and all the height a jump has.
      const hard = d > (dh > 0.6 ? 3.9 : dh > -0.6 ? 4.3 : 4.9), up = d > 3.3 ? 1.24 : 0.99;
      if (up > 1 && !this.free(cx, h, cz, 3.04)) continue;
      if (hard && ![1, 1.9].every((k) => this.spots(Math.floor(cx - dx / d * k), Math.floor(cz - dz / d * k)).some((q) => q.kind === 'floor' && Math.abs(q.h - h) < 0.1))) continue;
      let clear = true;
      const top = Math.max(h, t.h);
      // (The middle first: that is where most ways are shut.)
      for (const i of [3, 4, 2, 5, 1]) { const f = i / 6, y = h + (t.h - h) * f * f + up * 4 * f * (1 - f); clear = this.free(cx + dx * f, Math.max(y, f > 0.75 ? t.h : 0, h + 0.05 - (dh < 0 ? f * f * -dh : 0)), cz + dz * f, 1.8, 0.29); if (!clear) break; }
      if (!clear || !this.free(t.x + 0.5, top, t.z + 0.5, 1.8)) continue;
      reach(t, 'jump', cost);
    }
    return { edges, open };
  }

  /** What is where, for a map that stays as it is: looked up once. */
  private grid: { x: number; y: number; z: number; w: number; h: number; d: number; a: Uint8Array; id: Uint16Array } | null = null;
  /** Learn a part of the world by heart. */
  learn(x0: number, z0: number, x1: number, z1: number): void {
    this.grid = this.draft = null;
    while (!this.learnSome(x0, z0, x1, z1, 999)) { /* all of it at once */ }
  }
  private draft: NonNullable<Ground['grid']> | null = null; private drawn = 0;
  /** The same, so many rows at a time, for a large land that is there already. True: that was all of it. */
  learnSome(x0: number, z0: number, x1: number, z1: number, rows: number): boolean {
    const y = this.low - 2, h = this.high + 5 - y, w = x1 - x0 + 1, d = z1 - z0 + 1;
    if (!this.draft) { this.draft = { x: x0, y, z: z0, w, h, d, a: new Uint8Array(w * h * d), id: new Uint16Array(w * h * d) }; this.drawn = 0; }
    const { a, id } = this.draft, to = Math.min(d, this.drawn + rows);
    for (let z = this.drawn, i = z * w * h; z < to; z++) for (let x = 0; x < w; x++) for (let k = 0; k < h; k++) a[i] = sortOf(id[i++] = this.world.getBlockOr(x0 + x, y + k, z0 + z, BEDROCK));
    if ((this.drawn = to) < d) return false;
    this.grid = this.draft; this.draft = null; this.odds.clear(); this.clear();
    return true;
  }
  private sortAt(x: number, y: number, z: number): number {
    const g = this.grid;
    if (g) { const i = x - g.x, j = y - g.y, k = z - g.z; if (i >= 0 && j >= 0 && k >= 0 && i < g.w && j < g.h && k < g.d) return g.a[(k * g.w + i) * g.h + j]; }
    return sortOf(this.world.getBlockOr(x, y, z, BEDROCK));
  }
  block(x: number, y: number, z: number): number {
    const g = this.grid;
    if (g) { const i = x - g.x, j = y - g.y, k = z - g.z; if (i >= 0 && j >= 0 && k >= 0 && i < g.w && j < g.h && k < g.d) return g.id[(k * g.w + i) * g.h + j]; }
    return this.world.getBlock(x, y, z);
  }
  /** What a block that is no whole cube is made of. */
  private odds = new Map<number, number[][]>();
  private boxes(i: number, x: number, y: number, z: number): number[][] {
    let l = this.odds.get(i);
    if (!l) {
      const id = this.world.getBlockOr(x, y, z, BEDROCK), o = id * 6;
      l = IS_SHAPED[id] ? shapeAt(this.world, id, x, y, z, true).map((f) => [x + f[0], y + f[1], z + f[2], x + f[3], y + f[4], z + f[5]]) : Number.isNaN(COLLISION[o]) ? [] : [[x + COLLISION[o], y + COLLISION[o + 1], z + COLLISION[o + 2], x + COLLISION[o + 3], y + COLLISION[o + 4], z + COLLISION[o + 5]]];
      this.odds.set(i, l);
    }
    return l;
  }
  /** Is there room for a body whose feet are at `y`? */
  free(x: number, y: number, z: number, tall = PLAYER_HEIGHT, half = HALF): boolean {
    const w = this.world, minX = x - half + 1e-4, minY = y + 1e-3, minZ = z - half + 1e-4, maxX = x + half - 1e-4, maxY = y + tall - 1e-3, maxZ = z + half - 1e-4;
    const x0 = Math.floor(minX), x1 = Math.floor(maxX), y0 = Math.floor(minY), y1 = Math.floor(maxY), z0 = Math.floor(minZ), z1 = Math.floor(maxZ);
    let odd = false;
    const g = this.grid;
    if (g && x0 >= g.x && z0 >= g.z && y0 > g.y && x1 < g.x + g.w && z1 < g.z + g.d && y1 < g.y + g.h) {
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
        let i = ((cz - g.z) * g.w + cx - g.x) * g.h + y0 - 1 - g.y;
        for (let cy = y0 - 1; cy <= y1; cy++, i++) {
          const k = g.a[i];
          if (k === 1) continue;
          if (k === 2) { if (cy >= y0) return false; continue; }
          for (const b of this.boxes(i, cx, cy, cz)) if (b[0] < maxX && b[3] > minX && b[1] < maxY && b[4] > minY && b[2] < maxZ && b[5] > minZ) return false;
        }
      }
      return true;
    }
    // (One row further down as well: fences reach half a block into the cell above them.)
    for (let cy = y0 - 1; cy <= y1; cy++) for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) { const k = this.sortAt(cx, cy, cz); if (k === 3) odd = true; else if (k === 2 && cy >= y0) return false; }
    return !odd || collectCollisions(w, { minX, minY, minZ, maxX, maxY, maxZ }).length === 0;
  }
  spots(x: number, z: number): Spot[] {
    const k = column(x, z);
    let l = this.columns.get(k);
    if (l) return l;
    const c = this.chart && !(this.other.size && this.other.has(k)) ? this.chart : null, side = c ? this.side(z) : 1, ck = c ? column((x - c.x) * side, (z - c.z) * side) : 0, known = c?.of.columns.get(ck);
    if (known) l = known.map((s) => this.spot(x, z, s.h, s.kind));
    else {
      l = [];
      const w = this.world, there = w.isLoadedAt(x, z);
      if (there) for (let y = this.low; y <= this.high; y++) {
        const id = this.block(x, y, z);
        if (id === AIR) continue;
        if (this.swims && FLUID_KIND[id] === FLUID_WATER) {
          // (Only on top of water that is two blocks deep or more; in less than that one walks.)
          if (FLUID_KIND[this.block(x, y + 1, z)] !== FLUID_WATER && FLUID_KIND[this.block(x, y - 1, z)] === FLUID_WATER && this.free(x + 0.5, y + AFLOAT, z + 0.5)) l.push(this.spot(x, z, y + AFLOAT, 'water'));
          if (sortOf(id) === 1) continue;
        }
        if (CLIMBABLE[id]) { l.push(this.spot(x, z, y, 'ladder')); continue; }
        const sort = sortOf(id);
        // (Under another whole block nobody stands.)
        if (sort === 1 || nasty(id) || (IS_OPAQUE[id] && IS_OPAQUE[this.block(x, y + 1, z)])) continue;
        const tops = sort === 2 ? [y + 1] : new Set(this.grid ? this.boxes(((z - this.grid.z) * this.grid.w + x - this.grid.x) * this.grid.h + y - this.grid.y, x, y, z).filter((b) => b[0] < x + 0.6 && b[3] > x + 0.4 && b[2] < z + 0.6 && b[5] > z + 0.4 && b[1] < y + 0.99 && b[4] > y + 0.01).map((b) => b[4]) : collectCollisions(w, { minX: x + 0.4, maxX: x + 0.6, minZ: z + 0.4, maxZ: z + 0.6, minY: y + 0.01, maxY: y + 0.99 }).filter((b) => b.minY >= y - 1e-6).map((b) => b.maxY));
        for (const h of tops) if (!(this.swims && FLUID_KIND[this.block(x, Math.floor(h + 1.2), z)] === FLUID_WATER) && this.free(x + 0.5, h, z + 0.5) && !nasty(this.block(x, Math.floor(h + 0.01), z))) l.push(this.spot(x, z, h, 'floor'));
      }
      if (!there) return l;
      if (c) c.of.columns.set(ck, l.map((s) => ({ h: s.h, kind: s.kind })));
    }
    this.columns.set(k, l);
    return l;
  }
  /** Is this the block of a flight of steps that one goes up this way? */
  steps(s: Spot, dx: number, dz: number): boolean { const b = SHAPE_STATE[this.block(s.x, Math.round(s.h) - 1, s.z)]; return b?.kind === 'stairs' && b.half === 'bottom' && (b.facing === 'north' ? dz < 0 : b.facing === 'south' ? dz > 0 : b.facing === 'east' ? dx > 0 : dx < 0); }
  /** Which way a ladder looks: one hangs on that side of it. */
  faces(s: Spot): readonly [number, number] { const b = ST_STATE[this.world.getBlockOr(s.x, Math.floor(s.h), s.z, 0)], f = b?.kind === 'ladder' ? b.facing : ''; return f === 'north' ? [0, -1] : f === 'south' ? [0, 1] : f === 'east' ? [1, 0] : f === 'west' ? [-1, 0] : [0, 0]; }
  /** What a body at a place stands on: its own column first, else whichever it still has a foot on. */
  under(x: number, y: number, z: number): Spot | null {
    let best: Spot | null = null, near = Infinity;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const s of this.spots(Math.floor(x) + dx, Math.floor(z) + dz)) {
      const off = Math.max(0, Math.abs(s.x + 0.5 - x) - 0.5, Math.abs(s.z + 0.5 - z) - 0.5);
      if (s.kind === 'water') { if (off > 0.01 || y > s.h + 0.9 || y < s.h - 8 || FLUID_KIND[this.block(s.x, Math.floor(y), s.z)] !== FLUID_WATER) continue; const d = 0.5 + Math.max(0, y - s.h) * 0.2; if (d < near) { near = d; best = s; } continue; }
      if (off > HALF + 0.01 || (s.kind === 'floor' ? Math.abs(s.h - y) > 0.6 : off > 0.01 || y < s.h - 0.5 || y > s.h + 1)) continue;
      const d = off + Math.abs(s.h - y) + (s.kind === 'ladder' ? 0.3 : 0);
      if (d < near) { near = d; best = s; }
    }
    return best;
  }
}

export interface WayOptions {
  /** Falling this far does no harm that matters. */
  drop: number;
  /** May a block be put there (for bridges)? With how many at hand. */
  build?: (x: number, y: number, z: number) => boolean;
  blocks?: number;
  /** What a block of a bridge counts for, next to a step on foot (for one that is settled already: hardly more). */
  toll?: number;
  /** Ways that did not work, by "from>to". */
  banned?: ReadonlySet<string>;
  /** Places not to go. */
  avoid?: (s: Spot) => boolean;
  most?: number;
}
/** A number that belongs to a place alone. */
export const codeOf = (s: { x: number; z: number; h: number; kind: Spot['kind'] }): number => (((s.x & 4095) * 4096 + (s.z & 4095)) * 8192 + Math.round(s.h * 16)) * 2 + (s.kind === 'ladder' ? 1 : 0);
const nameOf = (s: Spot) => `${s.x},${s.z},${Math.round(s.h * 16)}`;
export const wayKey = (a: Spot, b: Spot): string => `${nameOf(a)}>${nameOf(b)}`;

/** Smallest first. */
class Heap<T> {
  private a: { f: number; v: T }[] = [];
  get size(): number { return this.a.length; }
  push(f: number, v: T): void { const a = this.a, n = { f, v }; let i = a.length; a.push(n); while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= f) break; a[i] = a[p]; i = p; } a[i] = n; }
  pop(): T {
    const a = this.a, top = a[0], last = a.pop()!;
    if (a.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1].f < a[c].f) c++; if (a[c].f >= last.f) break; a[i] = a[c]; i = c; } a[i] = last; }
    return top.v;
  }
}

/** The way from one place to another, or as near to it as one gets. `near`: how close is there. */
export function findWay(g: Ground, from: Spot, to: { x: number; y: number; z: number }, o: WayOptions, near = 0.75): { steps: Step[]; whole: boolean } {
  const s = new Search(g, from, to, o, near);
  s.run(Infinity);
  return s.found();
}
/** `at`: the place itself, which remembers the ways on from it. */
interface Node { s: Step; at: Spot; g: number; up: Node | null; built: number; done?: boolean }
/** The same, a part of it at a time. */
export class Search {
  private open = new Heap<Node>();
  private seen = new Map<number, Node>();
  private best: Node; private bestLeft: number; private count = 0;
  constructor(private g: Ground, readonly from: Spot, readonly to: { x: number; y: number; z: number }, private o: WayOptions, private near = 0.75) {
    const start: Node = { s: { ...from, how: 'walk' }, at: from, g: 0, up: null, built: 0 };
    this.seen.set(codeOf(from), start); this.best = start; this.bestLeft = this.guess(from);
    this.open.push(this.bestLeft, start);
  }
  private guess(s: Spot): number { return Math.hypot(s.x + 0.5 - this.to.x, s.z + 0.5 - this.to.z) + Math.abs(s.h - this.to.y) * 0.6; }
  /** Look at so many places more. True: that was it. */
  run(places: number): boolean {
    const { g, o, to, near, open, seen } = this, most = o.most ?? 2500, banned = o.banned?.size ? o.banned : null, end = this.count + places, was_ = this.count;
    while (open.size && this.count < most) {
      if (this.count >= end) { g.spend(this.count - was_); return false; }
      const n = open.pop();
      if (n.done) continue;
      n.done = true; this.count++;
      const s = n.s, left = this.guess(s);
      if (left < this.bestLeft - 0.01) { this.best = n; this.bestLeft = left; }
      if (Math.hypot(s.x + 0.5 - to.x, s.z + 0.5 - to.z) <= near && Math.abs(s.h - to.y) < 1.1) { this.best = n; this.bestLeft = -1; break; }
      const reach = (t: Spot, how: How, cost: number) => {
        if (o.avoid?.(t) || (banned && banned.has(wayKey(s, t)))) return;
        const k = codeOf(t), was = seen.get(k), c = n.g + cost;
        if (was && was.g <= c) return;
        const m: Node = { s: { x: t.x, z: t.z, h: t.h, kind: t.kind, n: t.n, how }, at: t, g: c, up: n, built: n.built + (how === 'bridge' ? 1 : 0) };
        if (was) was.done = true;
        seen.set(k, m); open.push(c + this.guess(t) * 1.15, m);
      };
      const w = g.ways(n.at);
      // (No jumps off the end of a bridge that is not there yet: there is no room for a run.)
      for (const e of w.edges) if (e.to.h - s.h >= -o.drop && !(s.kind === 'gap' && e.how === 'jump')) reach(e.to, e.how, e.cost);
      if (o.build && n.built < (o.blocks ?? 0) && s.kind !== 'ladder' && Math.abs(s.h - Math.round(s.h)) < 0.01) for (const [dx, dz] of w.open) {
        const x = s.x + dx, z = s.z + dz, y = Math.round(s.h) - 1;
        if (g.block(x, y, z) === AIR && o.build(x, y, z) && g.free(x + 0.5, s.h, z + 0.5)) reach({ x, z, h: y + 1, kind: 'gap', n: -1 }, 'bridge', o.toll ?? 4.5);
      }
    }
    g.spend(this.count - was_);
    return true;
  }
  found(): { steps: Step[]; whole: boolean } {
    const steps: Step[] = [];
    for (let n: Node | null = this.best; n; n = n.up) steps.push(n.s);
    return { steps: steps.reverse(), whole: this.bestLeft === -1 };
  }
}

/** How far it is from a place to every other within reach. */
export class Far {
  /** Every place one gets to, the nearer ones first (more or less). */
  readonly spots: Spot[] = [];
  private far: Float32Array;
  constructor(room: number) { this.far = new Float32Array(Math.max(256, room)).fill(Infinity); }
  get size(): number { return this.spots.length; }
  /** Infinity: not to be got to. */
  of(s: Spot | null | undefined): number { return s && s.n >= 0 && s.n < this.far.length ? this.far[s.n] : Infinity; }
  has(s: Spot | null | undefined): boolean { return this.of(s) !== Infinity; }
  /** Nearer than it was known to be? */
  put(s: Spot, far: number): boolean {
    if (s.n >= this.far.length) { const f = new Float32Array(s.n * 2 + 64).fill(Infinity); f.set(this.far); this.far = f; }
    const was = this.far[s.n];
    if (was <= far) return false;
    if (was === Infinity) this.spots.push(s);
    this.far[s.n] = far;
    return true;
  }
}
/** How far it is from a place to every other within `most`. `may`: only by way of places for which this holds. */
export function flood(g: Ground, from: Spot, most: number, drop = 99, may?: (s: Spot, far: number) => boolean): Far {
  // No way costs less than 1, so whatever lies in one such bin is settled when its turn comes.
  const out = new Far(g.size + 64), bins: Spot[][] = [[from]];
  out.put(from, 0);
  for (let b = 0; b < bins.length; b++) { const bin = bins[b]; if (bin) for (let i = 0; i < bin.length; i++) {
    const s = bin[i], at = out.of(s);
    if (Math.floor(at) !== b) continue;
    for (const e of g.ways(s).edges) {
      // (Rounded as it is kept: see `around`.)
      const far = Math.fround(at + e.cost);
      if (far > most || e.to.h - s.h < -drop || out.of(e.to) <= far || (may && !may(e.to, far))) continue;
      out.put(e.to, far); (bins[Math.floor(far)] ??= []).push(e.to);
    }
  } }
  return out;
}
