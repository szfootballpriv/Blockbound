import type { BotClient } from '../../bot/BotClient';
import { CLIMBABLE, PLAYER_HEIGHT, collectCollisions, tickPhysics, type MoveInput, type PhysicsState } from '../../player/physics';
import { IS_OPAQUE, AIR, CACTUS, FIRE_AGE, FLUID_KIND, FLUID_LAVA, MAGMA_BLOCK, SLIPPERINESS, ST_STATE } from '../../world/blocks';
import type { World } from '../../world/World';

/**
 * How a bot gets about on courses, islands and ruins. It plans over the
 * places one can stand on (running, hopping up, dropping, jumping gaps,
 * ladders, and bridging where it has blocks), and before a jump it tries
 * out in its head, with the game's own physics, whether jumping right now
 * would land on the other side. Then it presses the same keys as anybody:
 * forward, back, jump, sneak, use.
 */

/** A place to stand: a column and the height of the feet. `kind`: on a ladder, or on a block still to be placed. */
export interface Spot { x: number; z: number; h: number; kind: 'floor' | 'ladder' | 'gap' }
type How = 'walk' | 'hop' | 'drop' | 'jump' | 'climb' | 'bridge';
interface Step extends Spot { how: How }

const HALF = 0.3;
const nasty = (id: number) => id === CACTUS || id === MAGMA_BLOCK || FIRE_AGE[id] >= 0 || FLUID_KIND[id] === FLUID_LAVA;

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

/** Where one can stand and how one gets on from there, column by column, remembered until something there changes. Shared by all bots of a match. */
export class Ground {
  private columns = new Map<number, Spot[]>();
  private onward = new Map<number, Map<number, Ways>>();
  /** `drop`: the deepest fall anybody ever takes on purpose. */
  /** `leaps`: does anybody run and jump over gaps here? (Over the void, with blocks at hand, one builds.) */
  constructor(readonly world: World, readonly low: number, readonly high: number, readonly drop = 6, readonly leaps = true) {}

  forget(x: number, z: number): void {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.columns.delete(column(x + dx, z + dz));
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) this.onward.delete(column(x + dx, z + dz));
  }
  clear(): void { this.columns.clear(); this.onward.clear(); }

  /** Every step, hop, drop, climb and jump from a place. */
  ways(s: Spot): Ways {
    const c = column(s.x, s.z), k = codeOf(s);
    let l = this.onward.get(c);
    if (!l) this.onward.set(c, l = new Map());
    let w = l.get(k);
    if (!w) l.set(k, w = this.look(s));
    return w;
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
        if (Math.abs(dh) <= 0.6) { floor = true; if (this.free(cx + dx * 0.5, Math.max(h, t.h) + 0.01, cz + dz * 0.5, 1.8, 0.28)) reach(t, 'walk', d); }
        else if (dh > 0) { floor = true; if (this.free(cx, h, cz, 1.8 + dh)) reach(t, 'hop', d + 1.2); }
        // (Where there is a ladder nobody falls past it: one climbs down.)
        else if (!diag && this.free(t.x + 0.5, t.h, t.z + 0.5, h - t.h + 1.8) && !this.spots(t.x, t.z).some((q) => q.kind === 'ladder' && q.h > t.h - 0.5 && q.h < h + 0.5)) reach(t, 'drop', d + 0.6 + Math.min(4, -dh * 0.12));
      }
      if (!floor && !own && !diag) open.push([dx, dz]);
    }
    if (!this.leaps || s.kind === 'ladder' || !this.free(cx, h, cz, 1.8 + 0.6)) return { edges, open };
    for (const [dx, dz, d] of LEAPS) for (const t of this.spots(s.x + dx, s.z + dz)) {
      const dh = t.h - h;
      if (t.kind !== 'floor' || dh < -this.drop || d > leapFar(dh)) continue;
      let clear = true;
      const top = Math.max(h, t.h);
      for (let i = 1; i < 6 && clear; i++) { const f = i / 6, y = h + (t.h - h) * f * f + 1.1 * 4 * f * (1 - f) * 0.9; clear = this.free(cx + dx * f, Math.max(y, f > 0.75 ? t.h : 0, h + 0.05 - (dh < 0 ? f * f * -dh : 0)), cz + dz * f, 1.8, 0.29); }
      if (!clear || !this.free(t.x + 0.5, top, t.z + 0.5, 1.8)) continue;
      reach(t, 'jump', 1.4 + d * 0.95 + (d > 4 ? 1.5 : 0) + (dh > 0.6 ? 0.6 : 0) + (dh < -1.2 ? -dh * 0.15 : 0));
    }
    return { edges, open };
  }

  /** Is there room for a body whose feet are at `y`? */
  free(x: number, y: number, z: number, tall = PLAYER_HEIGHT, half = HALF): boolean {
    return collectCollisions(this.world, { minX: x - half + 1e-4, minY: y + 1e-3, minZ: z - half + 1e-4, maxX: x + half - 1e-4, maxY: y + tall - 1e-3, maxZ: z + half - 1e-4 }).length === 0;
  }
  spots(x: number, z: number): Spot[] {
    const k = x * 1048576 + z;
    let l = this.columns.get(k);
    if (l) return l;
    l = [];
    const w = this.world;
    if (w.isLoadedAt(x, z)) for (let y = this.low; y <= this.high; y++) {
      const id = w.getBlock(x, y, z);
      if (id === AIR) continue;
      if (CLIMBABLE[id]) { l.push({ x, z, h: y, kind: 'ladder' }); continue; }
      // (Under another whole block nobody stands.)
      if (nasty(id) || (IS_OPAQUE[id] && IS_OPAQUE[w.getBlock(x, y + 1, z)])) continue;
      const tops = new Set(collectCollisions(w, { minX: x + 0.4, maxX: x + 0.6, minZ: z + 0.4, maxZ: z + 0.6, minY: y + 0.01, maxY: y + 0.99 }).filter((b) => b.minY >= y - 1e-6).map((b) => b.maxY));
      for (const h of tops) if (this.free(x + 0.5, h, z + 0.5) && !nasty(w.getBlock(x, Math.floor(h + 0.01), z))) l.push({ x, z, h, kind: 'floor' });
    }
    this.columns.set(k, l);
    return l;
  }
  /** Which way a ladder looks: one hangs on that side of it. */
  faces(s: Spot): readonly [number, number] { const b = ST_STATE[this.world.getBlockOr(s.x, Math.floor(s.h), s.z, 0)], f = b?.kind === 'ladder' ? b.facing : ''; return f === 'north' ? [0, -1] : f === 'south' ? [0, 1] : f === 'east' ? [1, 0] : f === 'west' ? [-1, 0] : [0, 0]; }
  /** What a body at a place stands on: its own column first, else whichever it still has a foot on. */
  under(x: number, y: number, z: number): Spot | null {
    let best: Spot | null = null, near = Infinity;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const s of this.spots(Math.floor(x) + dx, Math.floor(z) + dz)) {
      const off = Math.max(0, Math.abs(s.x + 0.5 - x) - 0.5, Math.abs(s.z + 0.5 - z) - 0.5);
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
  /** Ways that did not work, by "from>to". */
  banned?: ReadonlySet<string>;
  /** Places not to go. */
  avoid?: (x: number, z: number, h: number) => boolean;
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
  interface N { s: Step; g: number; up: N | null; built: number; done?: boolean }
  const guess = (s: Spot) => Math.hypot(s.x + 0.5 - to.x, s.z + 0.5 - to.z) + Math.abs(s.h - to.y) * 0.6;
  const start: N = { s: { ...from, how: 'walk' }, g: 0, up: null, built: 0 }, open = new Heap<N>(), seen = new Map<number, N>([[codeOf(from), start]]);
  open.push(guess(from), start);
  let best = start, bestLeft = guess(from), count = 0;
  const most = o.most ?? 2500, banned = o.banned?.size ? o.banned : null;
  while (open.size && count < most) {
    const n = open.pop();
    if (n.done) continue;
    n.done = true; count++;
    const s = n.s, left = guess(s);
    if (left < bestLeft - 0.01) { best = n; bestLeft = left; }
    if (Math.hypot(s.x + 0.5 - to.x, s.z + 0.5 - to.z) <= near && Math.abs(s.h - to.y) < 1.1) { best = n; bestLeft = -1; break; }
    const reach = (t: Spot, how: How, cost: number) => {
      if (o.avoid?.(t.x, t.z, t.h) || (banned && banned.has(wayKey(s, t)))) return;
      const k = codeOf(t), was = seen.get(k), c = n.g + cost;
      if (was && was.g <= c) return;
      const m: N = { s: { x: t.x, z: t.z, h: t.h, kind: t.kind, how }, g: c, up: n, built: n.built + (how === 'bridge' ? 1 : 0) };
      if (was) was.done = true;
      seen.set(k, m); open.push(c + guess(t) * 1.15, m);
    };
    const w = g.ways(s);
    // (No jumps off the end of a bridge that is not there yet: there is no room for a run.)
    for (const e of w.edges) if (e.to.h - s.h >= -o.drop && !(s.kind === 'gap' && e.how === 'jump')) reach(e.to, e.how, e.cost);
    if (o.build && n.built < (o.blocks ?? 0) && s.kind !== 'ladder' && Math.abs(s.h - Math.round(s.h)) < 0.01) for (const [dx, dz] of w.open) {
      const x = s.x + dx, z = s.z + dz, y = Math.round(s.h) - 1;
      if (g.world.getBlock(x, y, z) === AIR && o.build(x, y, z) && g.free(x + 0.5, s.h, z + 0.5)) reach({ x, z, h: y + 1, kind: 'gap' }, 'bridge', 4.5);
    }
  }
  const steps: Step[] = [];
  for (let n: N | null = best; n; n = n.up) steps.push(n.s);
  return { steps: steps.reverse(), whole: bestLeft === -1 };
}

/** How far it is from a place to every other within `most`: by the number of the place (codeOf). */
/** `may`: only by way of places for which this holds. */
export function flood(g: Ground, from: Spot, most: number, drop = 99, may?: (k: number, far: number) => boolean): Map<number, { spot: Spot; far: number }> {
  const out = new Map<number, { spot: Spot; far: number }>(), open = new Heap<Spot>(), done = new Set<number>();
  out.set(codeOf(from), { spot: from, far: 0 }); open.push(0, from);
  while (open.size) {
    const s = open.pop(), k = codeOf(s);
    if (done.has(k)) continue;
    done.add(k);
    const at = out.get(k)!.far;
    for (const e of g.ways(s).edges) {
      const far = at + e.cost;
      if (far > most || e.to.h - s.h < -drop) continue;
      const q = codeOf(e.to), was = out.get(q);
      if ((was && was.far <= far) || (may && !may(q, far))) continue;
      out.set(q, { spot: e.to, far }); open.push(far, e.to);
    }
  }
  return out;
}

export type Going = 'going' | 'there' | 'stuck';

export class Legs {
  private path: Step[] = [];
  private at = 0;
  private whole = false;
  private goal = { x: 0, y: 0, z: 0 };
  private planned = -100;
  private banned = new Set<string>();
  private banAt = 0;
  /** In the air towards this place. */
  private flight: { x: number; y: number; z: number } | null = null;
  /** Going back for a run at a jump: to where, since when. */
  private run: { x: number; z: number; since: number } | null = null;
  private tries = 0;
  private tryFor = '';
  /** How often it went back for a run at each of them. */
  private tried = new Map<string, number>();
  /** The jump it is in the middle of. */
  private leapt = '';
  private pause = 0;
  private hold = 0;
  private wasAt = { x: 0, y: 0, z: 0, tick: 0 };
  /** Is a block to be put down next? */
  get building(): boolean { return this.path[this.at]?.how === 'bridge'; }
  /** Builds without sneaking all the way: only over the edge. */
  quick = false;
  /** How often it goes along in jumps where there is room for them, as people in a hurry do: 0 to 1. */
  bounds = 0;
  /** Counted for the tests. */
  bounced = 0; jumps = 0; plans = 0; placed = 0;

  /** `slips`: how often a jump goes wrong as it does for people, 0 to 1. */
  constructor(readonly ground: Ground, private slips = 0, private rand: () => number = Math.random) {}

  reset(): void { this.path = []; this.flight = null; this.run = null; this.tries = 0; this.planned = -100; this.banned.clear(); this.tried.clear(); this.pause = 0; }
  /** Where its way leads next, for whoever wants to know. */
  get next(): Spot | undefined { return this.path[this.at]; }
  get reachable(): boolean { return this.whole; }

  /** Press what it takes to get to a place. `near`: how close is close enough. */
  go(me: BotClient, to: { x: number; y: number; z: number }, o: WayOptions, near = 0.75): Going {
    const r = this.move(me, to, o, near), how = this.path[this.at]?.how;
    // Whatever it does: not over an edge with the speed that is left, unless down is where it wants to go.
    if (this.bounds && r !== 'there' && how !== 'drop' && how !== 'climb' && !me.input.jump) this.cling(me);
    return r;
  }
  private move(me: BotClient, to: { x: number; y: number; z: number }, o: WayOptions, near: number): Going {
    const p = me.physics, i = me.input, now = me.ticks, w = this.ground.world;
    i.forward = i.strafe = 0; i.jump = i.sneak = i.sprint = false; i.use = false;
    if (now - this.banAt > 300 && this.banned.size) { this.banned.clear(); this.tried.clear(); this.banAt = now; }
    if (Math.hypot(p.x - to.x, p.z - to.z) <= near && Math.abs(p.y - to.y) < 1.1 && (p.onGround || p.climbing)) { this.flight = null; return 'there'; }
    if (!p.onGround && !p.climbing) {
      const t = this.flight ?? this.nextInAir(p), rung = this.path[this.at];
      if (!this.flight && rung?.kind === 'ladder') this.climb(me, rung);
      else if (t) this.air(me, t); else this.steer(me, to.x, to.z, false);
      // Slid off before a jump: not that one again.
      if (!this.flight && rung?.how === 'jump' && this.at > 0 && p.y < this.path[this.at - 1].h - 0.4) this.ban();
      return 'going';
    }
    if (this.flight) {
      // Came down somewhere else than it wanted to: another way, not the same jump over and over.
      if (this.leapt && Math.abs(p.y - this.flight.y) > 0.7) { this.banned.add(this.leapt); if (this.banned.size === 1) this.banAt = now; this.path = []; }
      this.flight = null; this.run = null; this.leapt = '';
    }
    // Not a step further for a long while: think anew, and not of the same way.
    if (Math.hypot(p.x - this.wasAt.x, p.z - this.wasAt.z) + Math.abs(p.y - this.wasAt.y) > 0.8) this.wasAt = { x: p.x, y: p.y, z: p.z, tick: now };
    else if (now - this.wasAt.tick > 70) { this.ban(); this.wasAt.tick = now; this.path = []; }
    const here = this.ground.under(p.x, p.y, p.z);
    if (!here) { // on the very rim of something: towards the middle of whatever is next
      const n = this.path[this.at] ?? { x: Math.floor(p.x), z: Math.floor(p.z) };
      this.steer(me, n.x + 0.5, n.z + 0.5, false);
      if (p.horizontalCollision) i.jump = true;
      return 'going';
    }
    // One foot on it already, at the top of a ladder or beside a block: the rest of the way.
    if (here.kind === 'floor' && here.x === Math.floor(to.x) && here.z === Math.floor(to.z) && Math.abs(here.h - to.y) < 0.3) {
      this.steer(me, to.x, to.z, false);
      if (p.climbing || p.horizontalCollision) i.jump = to.y > p.y + 0.02;
      return 'going';
    }
    const moved = Math.hypot(to.x - this.goal.x, to.z - this.goal.z) + Math.abs(to.y - this.goal.y);
    let k = this.find(here);
    if (!this.path.length || k < 0 || moved > 1.5 || (k >= this.path.length - 1 && now - this.planned > 8)) {
      if (now - this.planned < 4 && this.planned >= 0) { i.forward = 0; return 'going'; }
      const r = findWay(this.ground, here, to, { ...o, banned: this.banned }, near);
      this.path = r.steps; this.whole = r.whole; this.goal = { ...to }; this.planned = now; this.plans++; this.run = null;
      k = 0;
      if (this.path.length < 2) { return 'stuck'; }
    }
    this.at = Math.min(k + 1, this.path.length - 1);
    if (this.pause > 0) { this.pause--; this.halt(me); return 'going'; }
    const n = this.path[this.at], key = wayKey(this.path[Math.max(0, this.at - 1)], n);
    if (key !== this.tryFor) { this.tryFor = key; this.tries = this.tried.get(key) ?? 0; this.run = null; }
    switch (n.how) {
      case 'jump': this.leap(me, this.path[this.at - 1], n); break;
      case 'climb': this.climb(me, n); break;
      case 'bridge': if (n.kind === 'gap' && w.getBlock(n.x, Math.round(n.h) - 1, n.z) === AIR) this.bridge(me, this.path[this.at - 1], n); else this.walk(me); break;
      // Over the edge at a run, if that comes down where it should.
      case 'drop': this.steer(me, n.x + 0.5, n.z + 0.5, this.lands(me, { x: n.x + 0.5, y: n.h, z: n.z + 0.5 }, 0.75, false)); break;
      case 'hop': {
        this.steer(me, n.x + 0.5, n.z + 0.5, true);
        const d = Math.hypot(n.x + 0.5 - p.x, n.z + 0.5 - p.z);
        if (p.onGround && (p.horizontalCollision || d < 1.35)) { i.jump = true; this.flight = this.aim(n); }
        break;
      }
      default: this.walk(me);
    }
    return 'going';
  }

  /** Where on the way it stands. */
  private find(here: Spot): number {
    const same = (s: Spot) => s.x === here.x && s.z === here.z && Math.abs(s.h - here.h) < 0.3;
    for (let k = Math.min(this.path.length - 1, this.at + 11); k >= Math.max(0, this.at - 2); k--) if (same(this.path[k])) return k;
    // At the foot of the ladder that comes next, or between two rungs.
    for (let k = Math.min(this.path.length - 1, this.at + 2); k >= Math.max(1, this.at - 1); k--) { const s = this.path[k]; if (s.kind === 'ladder' && s.x === here.x && s.z === here.z && here.h <= s.h + 0.3 && here.h > s.h - 1.4) return k - 1; }
    // A step beside the way, as when cutting a corner.
    for (let k = Math.min(this.path.length - 1, this.at + 8); k >= Math.max(0, this.at - 1); k--) { const s = this.path[k]; if (s.how === 'walk' && Math.abs(s.x - here.x) <= 1 && Math.abs(s.z - here.z) <= 1 && Math.abs(s.h - here.h) < 0.6) return Math.max(0, k - 1); }
    return -1;
  }
  private ban(): void { const a = this.path[this.at - 1], b = this.path[this.at]; if (a && b) { this.banned.add(wayKey(a, b)); this.banAt = this.banned.size === 1 ? this.wasAt.tick : this.banAt; } }
  private nextInAir(p: PhysicsState): { x: number; y: number; z: number } | null {
    const n = this.path[this.at];
    return n && Math.hypot(n.x + 0.5 - p.x, n.z + 0.5 - p.z) < 6 ? { x: n.x + 0.5, y: n.h, z: n.z + 0.5 } : null;
  }

  // --- Keys ----------------------------------------------------------------------------------

  private turn(me: BotClient, yaw: number, most = 0.7): void { let d = (yaw - me.yaw + Math.PI) % (Math.PI * 2); if (d < 0) d += Math.PI * 2; d -= Math.PI; me.yaw += Math.max(-most, Math.min(most, d)); }
  private grip(p: PhysicsState): number { return SLIPPERINESS[this.ground.world.getBlockOr(Math.floor(p.x), Math.floor(p.y - 0.5000001), Math.floor(p.z), 0)] * 0.91; }

  /** Run towards a place; where it is slippery, against what one slides aside. */
  private steer(me: BotClient, x: number, z: number, sprint: boolean): void {
    const p = me.physics, f = this.grip(p), k = f / (1 - f), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    const side = p.vx * -uz + p.vz * ux, along = p.vx * ux + p.vz * uz, brake = !sprint && along * k > d ? along * k - d : 0;
    const ax = dx - side * -uz * k - ux * brake * 1.5, az = dz - side * ux * k - uz * brake * 1.5;
    if (Math.hypot(ax, az) < 0.06) return;
    const want = Math.atan2(-ax, -az);
    this.turn(me, want);
    me.pitch += (-0.12 - me.pitch) * 0.2;
    let off = (want - me.yaw) % (Math.PI * 2); if (off > Math.PI) off -= Math.PI * 2; if (off < -Math.PI) off += Math.PI * 2;
    if (Math.abs(off) > 1.2) return;
    me.input.forward = 1;
    me.input.sprint = sprint && Math.abs(off) < 0.6;
  }
  private halt(me: BotClient): void {
    const p = me.physics, v = Math.hypot(p.vx, p.vz);
    if (v > 0.03 && this.grip(p) > 0.8) { this.turn(me, Math.atan2(p.vx, p.vz)); me.input.forward = 1; }
  }

  /** Straight to the farthest place of the way that has ground all along. */
  private walk(me: BotClient): void {
    const p = me.physics;
    let k = this.at;
    while (k + 1 < this.path.length && this.path[k + 1].how === 'walk' && k < this.at + 11 && this.solid(p, this.path[k + 1])) k++;
    const n = this.path[k], after = this.path[k + 1];
    // Slow down before what needs care.
    const d = Math.hypot(n.x + 0.5 - p.x, n.z + 0.5 - p.z), careful = (!after || ((after.how === 'drop' || after.how === 'climb') && !this.bounds) || after.how === 'bridge') && d < 1.6;
    // Room enough for a jump on the run, and facing that way already: that is faster than running.
    if (this.bounds && d > 3.4 && p.onGround && me.ticks >= this.nextBound && Math.hypot(p.vx, p.vz) > 0.11 && (p.vx * (n.x + 0.5 - p.x) + p.vz * (n.z + 0.5 - p.z)) / d > 0.1 && this.ground.free(p.x, p.y + 0.01, p.z, 3.05)) {
      if (this.rand() < this.bounds) {
        me.yaw = Math.atan2(-(n.x + 0.5 - p.x), -(n.z + 0.5 - p.z)); me.input.forward = 1; me.input.sprint = true; me.input.jump = true;
        this.flight = { x: n.x + 0.5, y: n.h, z: n.z + 0.5 }; this.bounced++;
        return;
      }
      this.nextBound = me.ticks + 12;
    }
    this.steer(me, n.x + 0.5, n.z + 0.5, !careful);
  }
  private nextBound = 0;
  private solid(p: PhysicsState, to: Spot): boolean {
    const dx = to.x + 0.5 - p.x, dz = to.z + 0.5 - p.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.3), sx = -dz / d * 0.25, sz = dx / d * 0.25;
    let h = p.y;
    for (let i = 1; i <= n; i++) {
      const x = p.x + dx * i / n, z = p.z + dz * i / n;
      for (const s of [-1, 1]) { const q = this.ground.spots(Math.floor(x + sx * s), Math.floor(z + sz * s)).find((t) => t.kind === 'floor' && Math.abs(t.h - h) <= 0.6); if (!q) return false; if (s === 1) h = q.h; }
      if (!this.ground.free(x, h + 0.01, z)) return false;
    }
    return Math.abs(h - to.h) < 0.6;
  }

  /** What to press in the air to come down on a place: forward while it would fall short, back when it would go past. */
  private airKeys(p: PhysicsState, t: { x: number; y: number; z: number }): { yaw: number; forward: number; sprint: boolean } {
    let y = p.y, vy = p.vy, n = 0;
    while (n < 60 && !(vy <= 0 && y <= t.y + 0.001)) { y += vy; vy = (vy - 0.08) * 0.98; n++; if (y < t.y - 3 && vy < 0) break; }
    const far = (1 - 0.91 ** n) / 0.09, dx = t.x - (p.x + p.vx * far), dz = t.z - (p.z + p.vz * far);
    const d = Math.hypot(dx, dz), rx = t.x - p.x, rz = t.z - p.z, r = Math.hypot(rx, rz) || 1, ahead = (dx * rx + dz * rz) / r;
    if (d < 0.08) return { yaw: Math.atan2(-rx, -rz), forward: 0, sprint: false };
    // Too far already: facing it, pull back.
    if (ahead < 0) return { yaw: Math.atan2(dx, dz), forward: -1, sprint: false };
    return { yaw: Math.atan2(-dx, -dz), forward: 1, sprint: d > 0.35 };
  }
  private air(me: BotClient, t: { x: number; y: number; z: number }): void {
    const a = this.airKeys(me.physics, t);
    me.yaw = a.yaw; me.input.forward = a.forward; me.input.sprint = a.sprint;
  }
  private input(me: BotClient, yaw: number, forward: number, sprint: boolean, jump: boolean): MoveInput {
    return { forward, strafe: 0, jump, descend: false, sneak: false, sprint, sprintOn: sprint, yaw, speed: me.stats.speed ?? 1, leap: me.level('jump_boost'), slowFalling: me.level('slow_falling') > 0 };
  }

  /** Would a jump in this very tick come down on `t`? */
  private lands(me: BotClient, t: { x: number; y: number; z: number }, half = 0.62, jump = true): boolean {
    const s: PhysicsState = { ...me.physics }, w = this.ground.world;
    const first = { yaw: Math.atan2(-(t.x - s.x), -(t.z - s.z)), forward: 1, sprint: true };
    tickPhysics(s, this.input(me, first.yaw, 1, true, jump), w);
    if (jump && !s.jumped) return false;
    // (Without a jump: first to the edge.)
    for (let n = 0; !jump && s.onGround && n < 6; n++) tickPhysics(s, this.input(me, first.yaw, 1, true, false), w);
    if (!jump && s.onGround) return true;
    for (let n = 0; n < 45; n++) {
      const a = this.airKeys(s, t);
      tickPhysics(s, this.input(me, a.yaw, a.forward, a.sprint, false), w);
      if (s.onGround) return Math.abs(s.y - t.y) < 0.12 && Math.abs(s.x - t.x) < half && Math.abs(s.z - t.z) < half;
      if (s.y < t.y - 1.2) return false;
    }
    return false;
  }

  /** Where on a block to come down: on the side where the way goes on, so as not to stop on it. */
  private aim(n: Step): { x: number; y: number; z: number } {
    const a = this.bounds ? this.path[this.at + 1] : undefined, dx = a ? a.x - n.x : 0, dz = a ? a.z - n.z : 0, d = Math.hypot(dx, dz);
    const f = a && d && a.kind === 'floor' && (a.how === 'jump' || a.how === 'walk' || a.how === 'hop') ? 0.26 / d : 0;
    return { x: n.x + 0.5 + dx * f, y: n.h, z: n.z + 0.5 + dz * f };
  }
  private leap(me: BotClient, from: Step, to: Step): void {
    const p = me.physics, t = this.aim(to), dx = t.x - from.x - 0.5, dz = t.z - from.z - 0.5, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
    if (this.run) {
      const r = Math.hypot(this.run.x - p.x, this.run.z - p.z);
      if (r > 0.3 && me.ticks - this.run.since < 40) { this.steer(me, this.run.x, this.run.z, false); if (me.ticks < this.hold) me.input.sneak = true; return; }
      this.run = null;
    }
    if (p.onGround && this.lands(me, t, this.bounds ? 0.5 : 0.62)) {
      const yaw = Math.atan2(-(t.x - p.x), -(t.z - p.z));
      me.yaw = yaw; me.input.forward = 1; me.input.sprint = true; me.input.jump = true;
      this.jumps++; this.leapt = this.tryFor;
      // Now and then it goes wrong, the farther the sooner, as it does for people.
      const slip = this.rand() < this.slips * (0.35 + d * 0.22), off = (this.rand() < 0.5 ? -1 : 1) * (0.9 + this.rand() * 0.7);
      this.flight = slip ? { x: t.x - uz * off - ux * 0.5, y: t.y, z: t.z + ux * off - uz * 0.5 } : t;
      return;
    }
    // A run-up along the line to it. One more step and there is nothing under the feet: back, and once more.
    const s: PhysicsState = { ...p }, yaw = Math.atan2(-(t.x - p.x), -(t.z - p.z));
    tickPhysics(s, this.input(me, yaw, 1, true, false), this.ground.world);
    if (!s.onGround || p.horizontalCollision) {
      this.tried.set(this.tryFor, ++this.tries);
      if (this.tries > (this.bounds ? 2 : 4)) { this.ban(); this.path = []; this.tries = 0; this.tried.delete(this.tryFor); return; }
      this.run = { ...this.runUp(from, ux, uz, this.tries), since: me.ticks };
      // Holding on to the edge while turning round.
      this.steer(me, this.run.x, this.run.z, false); me.input.sneak = true; this.hold = me.ticks + 4;
      return;
    }
    this.steer(me, t.x, t.z, true);
  }
  /** Not over the edge with whatever speed is left: hold on to it. */
  private cling(me: BotClient): void {
    const p = me.physics, s: PhysicsState = { ...p };
    if (!p.onGround) return;
    tickPhysics(s, this.input(me, me.yaw, me.input.forward, me.input.sprint, false), this.ground.world);
    if (!s.onGround && this.ground.free(s.x, s.y - 0.6, s.z, 0.5)) { me.input.sneak = true; me.input.sprint = false; }
  }
  /** As far back as there is ground in line with a jump; a little less each time it did not work. */
  private runUp(from: Spot, ux: number, uz: number, tries: number): { x: number; z: number } {
    const most = [3.2, 2, 4.4, 1.2][(tries - 1) % 4];
    let x = from.x + 0.5, z = from.z + 0.5, h = from.h;
    for (let d = 0.25; d <= most; d += 0.25) {
      const nx = from.x + 0.5 - ux * d, nz = from.z + 0.5 - uz * d, q = this.ground.spots(Math.floor(nx), Math.floor(nz)).find((t) => t.kind === 'floor' && Math.abs(t.h - h) <= 0.6);
      if (!q || !this.ground.free(nx, q.h + 0.01, nz)) {
        // On the last block with nothing behind it: right to its rim.
        if (d <= 0.75 && this.ground.free(nx, h + 0.01, nz)) { x = from.x + 0.5 - ux * 0.62; z = from.z + 0.5 - uz * 0.62; }
        break;
      }
      x = nx; z = nz; h = q.h;
    }
    return { x, z };
  }

  private climb(me: BotClient, n: Step): void {
    const p = me.physics, i = me.input;
    if (n.kind === 'ladder') {
      // Clear of the ladder itself, which is as thick as a hand: on top of it one would stand.
      const f = this.ground.faces(n), x = n.x + 0.5 + f[0] * 0.12, z = n.z + 0.5 + f[1] * 0.12, d = Math.hypot(x - p.x, z - p.z);
      if (d > 0.1) this.steer(me, x, z, false);
      const higher = this.path.slice(this.at).find((s) => s.kind === 'floor' || s.h !== n.h), up = n.h > p.y + 0.05 || (higher && higher.h > p.y + 0.05);
      // Up only with nothing over the head, and with a jump only to one that begins higher up.
      if (p.climbing) i.jump = !!up && (d < 0.25 || this.ground.free(p.x, p.y + 0.4, p.z)); else if (d < 1.2 && n.h > p.y + 0.3 && !this.ground.spots(n.x, n.z).some((q) => q.kind === 'ladder' && Math.abs(q.h - p.y) < 0.6)) i.jump = true;
      return;
    }
    this.steer(me, n.x + 0.5, n.z + 0.5, false);
    if (n.h > p.y + 0.05) i.jump = true;
  }

  // --- Bridges ----------------------------------------------------------------------------------

  /** Backwards over the edge, sneaking, looking at the side of the block one stands on, and a block against it. */
  private bridge(me: BotClient, from: Step, to: Step): void {
    const p = me.physics, i = me.input, dx = to.x - from.x, dz = to.z - from.z, y = Math.round(to.h) - 1;
    const slot = blockSlot(me);
    if (slot < 0) { this.ban(); this.path = []; return; }
    me.selectSlot(slot);
    // The line between the two blocks, and a little beyond it.
    const ex = from.x + 0.5 + dx * 0.5, ez = from.z + 0.5 + dz * 0.5, over = (p.x - ex) * dx + (p.z - ez) * dz, side = dx ? p.z - ez : p.x - ex;
    const back = Math.atan2(dx, dz); // facing away from where it goes
    i.sneak = !this.quick || over > -0.35 || Math.abs(side) > 0.3;
    if (Math.abs(side) > 0.3 && over < -0.05) { this.steer(me, from.x + 0.5, from.z + 0.5, false); i.sneak = true; return; }
    this.turn(me, back, 1.2);
    let off = (back - me.yaw) % (Math.PI * 2); if (off > Math.PI) off -= Math.PI * 2; if (off < -Math.PI) off += Math.PI * 2;
    if (Math.abs(off) > 0.3) return;
    if (over < 0.2) i.forward = -1;
    if (over > 0.06) {
      const eye = me.eyeY, hx = (dx ? ex : p.x) - p.x, hz = (dz ? ez : p.z) - p.z;
      me.pitch = Math.atan2(y + 0.55 - eye, Math.max(0.02, Math.hypot(hx, hz)));
      if (me.ticks >= this.nextPlace) { i.press('use'); this.nextPlace = me.ticks + 4; this.placed++; }
    } else me.pitch = -1.3;
  }
  private nextPlace = 0;
}

/** A place in the hotbar with blocks to build with. */
export function blockSlot(me: BotClient): number { return me.inventory.slots.findIndex((s, i) => i < 9 && !!s && BUILDS.test(s.item)); }
export const BUILDS = /(_concrete|_wool|_planks|cobblestone|_terracotta|stone_bricks|:stone)$/;
export function blocksOf(me: BotClient): number { return me.inventory.slots.reduce((n, s, i) => n + (i < 9 && s && BUILDS.test(s.item) ? s.count : 0), 0); }
