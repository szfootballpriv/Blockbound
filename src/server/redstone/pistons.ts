import { AIR, BLOCKS, MOVING, RS_STATE, rsBlock, stOf, type RsOf } from '../../world/blocks';
import { BREAKS, REACTION, STAYS, heading, headOf, holdTogether, openBase, shoveOf, sticks, type Box, type Moving } from '../../world/moving';
import { DOWN, DX, DY, DZ, FACES, HEAD, KIND, MOVING as ON_ITS_WAY, PISTON, UP, signalFrom } from '../../world/signals';
import { shoveBody, type Shoved } from '../../player/shove';
import { HIDE, MOVED, TELL, type Pushed, type Redstone } from './engine';

/** The most blocks one piston moves (vanilla MAX_PUSH_DEPTH). */
const MOST = 12;
/** What a piston is about to do (vanilla block events): put its head out; draw it back; draw it back and leave what it was pushing. */
const OUT = 0, BACK = 1, LET_GO = 2;
type Deed = typeof OUT | typeof BACK | typeof LET_GO;
interface Plan { x: number; y: number; z: number; /** PISTON or STICKY_PISTON. */ sticky: boolean; deed: Deed; dir: number }
interface Cell { x: number; y: number; z: number }

const piston = (id: number): RsOf<'piston'> => RS_STATE[id] as RsOf<'piston'>;
const same = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y && a.z === b.z;
const step = (c: Cell, d: number, n = 1): Cell => ({ x: c.x + DX[d] * n, y: c.y + DY[d] * n, z: c.z + DZ[d] * n });

/**
 * Pistons (vanilla PistonBaseBlock, PistonHeadBlock, PistonStructureResolver
 * and PistonMovingBlockEntity). A piston that hears of a signal plans what to
 * do; the plans of a tick are carried out together after all redstone had its
 * turn. What moves leaves its cell at once and is entered with the world's
 * moving blocks (world/moving.ts), each for the cell it is going to: nothing
 * is ever in two places, whatever is saved, unloaded or cut short meanwhile.
 */
export class Pistons {
  private plans = new Map<string, Plan>();
  /** Between the start of a server tick and the end of the pistons' turn in it (vanilla isHandlingTick). */
  busy = false;
  private ticks = 0;
  stats = { moves: 0, blocks: 0 };

  constructor(private rs: Redstone) {
    const { parts } = rs, check = (x: number, y: number, z: number) => this.check(x, y, z);
    parts[PISTON] = { tell: check, placed: (x, y, z) => { if (!this.world.moving.at(x, y, z)) this.check(x, y, z); } };
    parts[HEAD] = {
      // It hears for its piston, and goes when that is gone.
      tell: (x, y, z, id, by) => {
        const b = step({ x, y, z }, FACES[id] ^ 1);
        if (!this.onBase(id, b)) rs.put(x, y, z, AIR, TELL); else rs.tell(b.x, b.y, b.z, by);
      },
      gone: (x, y, z, prev) => { const b = step({ x, y, z }, FACES[prev] ^ 1); if (this.fits(prev, b)) rs.host.wreck(b.x, b.y, b.z); },
    };
    parts[ON_ITS_WAY] = { tell: (x, y, z) => { if (!this.world.moving.at(x, y, z)) rs.put(x, y, z, AIR, TELL); } };
  }
  private get world() { return this.rs.world; }

  private fits(head: number, b: Cell): boolean {
    const n = this.world.getBlock(b.x, b.y, b.z);
    return KIND[n] === PISTON && piston(n).extended && headOf(n) === head;
  }
  private onBase(head: number, b: Cell): boolean { return this.fits(head, b) || (this.world.getBlock(b.x, b.y, b.z) === MOVING && this.world.moving.at(b.x, b.y, b.z)?.dir === FACES[head]) || !this.world.isLoadedAt(b.x, b.z); }

  /** Does a signal reach it? Not through its face; but one at the block above counts too (vanilla getNeighborSignal, "quasi-connectivity"). */
  private powered(x: number, y: number, z: number, face: number): boolean {
    for (let d = 0; d < 6; d++) if (d !== face && signalFrom(this.rs, x + DX[d], y + DY[d], z + DZ[d], d) > 0) return true;
    if (signalFrom(this.rs, x, y, z, DOWN) > 0) return true;
    for (let d = 1; d < 6; d++) if (signalFrom(this.rs, x + DX[d], y + 1 + DY[d], z + DZ[d], d) > 0) return true;
    return false;
  }

  private check(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    if (KIND[id] !== PISTON) return;
    const { sticky, extended } = piston(id), dir = FACES[id], on = this.powered(x, y, z, dir);
    if (on && !extended) { if (this.resolve({ x, y, z }, dir, true)) this.plan({ x, y, z, sticky, deed: OUT, dir }); }
    else if (!on && extended) {
      // Still pushing: what it pushes stays where it is, for the signal was too short to take it back.
      const m = this.world.moving.at(x + DX[dir] * 2, y + DY[dir] * 2, z + DZ[dir] * 2);
      this.plan({ x, y, z, sticky, deed: m && m.dir === dir && m.extending && (m.was < 0.5 || this.moved === this.ticks || this.busy) ? LET_GO : BACK, dir });
    }
  }
  private plan(p: Plan): void { const k = `${p.x},${p.y},${p.z},${+p.sticky},${p.deed},${p.dir}`; if (!this.plans.has(k)) this.plans.set(k, p); }

  /** What was planned in this tick is done. */
  run(): void {
    const later: [string, Plan][] = [];
    let n = 0;
    this.ticks++;
    for (const [k, p] of this.plans) {
      this.plans.delete(k);
      // (One that sets another off, on and on: the rest waits for the next tick.)
      if (!this.rs.settled(p.x, p.z) || ++n > 65536) { if (this.world.isLoadedAt(p.x, p.z)) later.push([k, p]); continue; }
      const id = this.world.getBlock(p.x, p.y, p.z);
      if (KIND[id] === PISTON && piston(id).sticky === p.sticky) this.act(p, id);
    }
    for (const [k, p] of later) this.plans.set(k, p);
    this.busy = false;
  }

  private act({ x, y, z, deed }: Plan, id: number): void {
    const { rs, world: w } = this, dir = FACES[id], { sticky, facing } = piston(id), on = this.powered(x, y, z, dir), open = rsBlock({ kind: 'piston', sticky, facing, extended: true });
    if (on && deed !== OUT) { rs.put(x, y, z, open); return; }
    if (!on && deed === OUT) return;
    const sound = (out: boolean) => rs.host.sound(out ? 'block.piston.extend' : 'block.piston.contract', x + 0.5, y + 0.5, z + 0.5, 0.5, rs.host.rand() * (out ? 0.25 : 0.15) + 0.6);
    if (deed === OUT) {
      if (!this.move({ x, y, z }, dir, id, true)) return;
      rs.put(x, y, z, open, TELL | MOVED);
      sound(true);
      return;
    }
    const front = w.moving.at(x + DX[dir], y + DY[dir], z + DZ[dir]), group = w.moving.newGroup();
    if (front) this.settle(front);
    const shut = rsBlock({ kind: 'piston', sticky, facing, extended: false }), base = w.moving.add({ x, y, z, id: shut, dir, extending: false, source: true, group });
    rs.put(x, y, z, MOVING, HIDE);
    rs.around(x, y, z, MOVING);
    rs.watchers(x, y, z);
    rs.host.moving([base]);
    const hx = x + DX[dir], hy = y + DY[dir], hz = z + DZ[dir];
    if (sticky) {
      const far = step({ x, y, z }, dir, 2), m = w.moving.at(far.x, far.y, far.z), n = w.getBlock(far.x, far.y, far.z);
      if (m && m.dir === dir && m.extending) this.settle(m), rs.put(hx, hy, hz, AIR, TELL);
      else if (deed === BACK && n !== AIR && this.movable(n, far, dir ^ 1, false, dir) && REACTION[n] !== BREAKS) this.move({ x, y, z }, dir, id, false, group);
      else rs.put(hx, hy, hz, AIR, TELL);
    } else rs.put(hx, hy, hz, AIR, TELL);
    sound(false);
  }

  // --- What moves -------------------------------------------------------------------------------

  /** Something of what would have to move is not loaded. */
  private unknown = false;
  /** Can this block be moved `way` (vanilla PistonBaseBlock.isPushable)? `breaks`: or broken. `look`: which way the piston looks. */
  private movable(id: number, c: Cell, way: number, breaks: boolean, look: number): boolean {
    const w = this.world;
    if (c.y < w.minY || c.y >= w.maxY || !w.within(c.x, c.z)) return false;
    if (!w.isLoadedAt(c.x, c.z)) { this.unknown = true; return false; }
    if (id === AIR) return true;
    if ((way === DOWN && c.y === w.minY) || (way === UP && c.y === w.maxY - 1)) return false;
    if (KIND[id] === PISTON) return !piston(id).extended;
    // vanilla PUSH_ONLY: glazed terracotta is pushed, never pulled along.
    if (stOf(id, 'glazed')) return way === look;
    return REACTION[id] === STAYS ? false : REACTION[id] === BREAKS ? breaks : true;
  }

  /** All that moves with a piston, and what it breaks (vanilla PistonStructureResolver); null: it cannot. */
  private resolve(at: Cell, dir: number, out: boolean): { push: Cell[]; breaks: Cell[] } | null {
    const w = this.world, way = out ? dir : dir ^ 1, start = step(at, dir, out ? 1 : 2), push: Cell[] = [], breaks: Cell[] = [];
    const block = (c: Cell): number => { if (!w.isLoadedAt(c.x, c.z)) this.unknown = true; return w.getBlock(c.x, c.y, c.z); };
    const find = (c: Cell): number => push.findIndex((p) => same(p, c));
    /** A row of blocks from one that is stuck to the rest, as far as it goes on ahead. */
    const line = (from: Cell, look: number): boolean => {
      let n = block(from);
      if (n === AIR || !this.movable(n, from, way, false, look) || same(from, at) || find(from) >= 0) return true;
      let i = 1;
      if (i + push.length > MOST) return false;
      while (sticks(n)) {
        const c = step(from, way ^ 1, i), before = n;
        n = block(c);
        if (n === AIR || !holdTogether(before, n) || !this.movable(n, c, way, false, way ^ 1) || same(c, at)) break;
        if (++i + push.length > MOST) return false;
      }
      let added = 0;
      for (let k = i - 1; k >= 0; k--) { push.push(step(from, way ^ 1, k)); added++; }
      for (let j = 1; ; j++) {
        const c = step(from, way, j), k = find(c);
        if (k >= 0) {
          // It runs into others that move already: those behind them come first.
          push.splice(k, 0, ...push.splice(push.length - added, added));
          for (let q = 0; q <= k + added; q++) if (sticks(block(push[q])) && !branch(push[q])) return false;
          return true;
        }
        n = block(c);
        if (n === AIR) return !this.unknown;
        if (!this.movable(n, c, way, true, way) || same(c, at)) return false;
        if (REACTION[n] === BREAKS) { breaks.push(c); return true; }
        if (push.length >= MOST) return false;
        push.push(c);
        added++;
      }
    };
    const branch = (c: Cell): boolean => {
      const n = block(c);
      for (let d = 0; d < 6; d++) {
        if (d >> 1 === way >> 1) continue;
        const o = step(c, d);
        if (holdTogether(block(o), n) && !line(o, d)) return false;
      }
      return true;
    };
    this.unknown = false;
    const first = block(start);
    let ok: boolean;
    if (!this.movable(first, start, way, false, dir)) { ok = out && REACTION[first] === BREAKS && start.y >= w.minY && start.y < w.maxY && w.within(start.x, start.z); if (ok) breaks.push(start); }
    else {
      ok = line(start, way);
      for (let i = 0; ok && i < push.length; i++) if (sticks(block(push[i])) && !branch(push[i])) ok = false;
    }
    if (this.unknown) { this.rs.later(at.x, at.y, at.z); return null; }
    return ok ? { push, breaks } : null;
  }

  private move(at: Cell, dir: number, id: number, out: boolean, group = this.world.moving.newGroup()): boolean {
    const { rs, world: w } = this, front = step(at, dir);
    if (!out && KIND[w.getBlock(front.x, front.y, front.z)] === HEAD) rs.put(front.x, front.y, front.z, AIR, HIDE);
    const plan = this.resolve(at, dir, out);
    if (!plan) return false;
    const { push, breaks } = plan, way = out ? dir : dir ^ 1, was = push.map((c) => w.getBlock(c.x, c.y, c.z)), broken = breaks.map((c) => w.getBlock(c.x, c.y, c.z)), set: Moving[] = [];
    const left = push.filter((c) => !push.some((o) => same(step(o, way), c)) && !(out && same(front, c)));
    // (What stands on one of them must not fall off as an item while it is entered already.)
    rs.together(() => rs.host.quietly(push, () => {
      for (let i = breaks.length - 1; i >= 0; i--) rs.host.wreck(breaks[i].x, breaks[i].y, breaks[i].z);
      const send = (c: Cell, what: number, source: boolean) => {
        const m = w.moving.add({ x: c.x, y: c.y, z: c.z, id: what, dir, extending: out, source, group });
        rs.put(c.x, c.y, c.z, MOVING, MOVED);
        set.push(m);
      };
      for (let i = push.length - 1; i >= 0; i--) send(step(push[i], way), was[i], false);
      if (out) send(front, headOf(openBase(id)), true);
      for (const c of left) rs.put(c.x, c.y, c.z, AIR, MOVED);
      for (let i = breaks.length - 1; i >= 0; i--) rs.around(breaks[i].x, breaks[i].y, breaks[i].z, broken[i]);
      for (let i = push.length - 1; i >= 0; i--) rs.around(push[i].x, push[i].y, push[i].z, was[i]);
      if (out) rs.around(front.x, front.y, front.z, headOf(openBase(id)));
    }));
    this.stats.moves++;
    this.stats.blocks += push.length;
    rs.host.moving(set);
    return true;
  }

  // --- On their way -------------------------------------------------------------------------------

  /** When blocks last went a step. */
  private moved = -1;
  /** Once a tick, after everything that moves by itself: a step further, and those that are there are set down. */
  advance(): void {
    const w = this.world;
    if (!w.moving.size) return;
    this.moved = this.ticks;
    // (Whoever stands on one stands on something else in every tick.)
    w.changes++;
    const all = [...w.moving], going = all.filter((m) => m.now < 1);
    if (going.length) this.push(going);
    for (const m of all) {
      if (w.moving.at(m.x, m.y, m.z) !== m) continue;
      m.was = m.now;
      if (m.now < 1) m.now = Math.min(1, m.now + 0.5);
      else if (w.settled(m.x, m.z, 2)) this.settle(m, true);
    }
  }

  /** Set one down where it was going. */
  private settle(m: Moving, arrived = false): void {
    const { rs, world: w } = this, { x, y, z, id } = m;
    w.moving.drop(m);
    if (w.getBlock(x, y, z) !== MOVING) return;
    if (m.source && !arrived) { rs.put(x, y, z, AIR, TELL); return; }
    rs.put(x, y, z, id, TELL | (arrived ? MOVED : 0));
    if (w.getBlock(x, y, z) !== id) return;
    if (BLOCKS[id].survive !== 'none' && !rs.host.holds(x, y, z, id)) { w.setBlock(x, y, z, AIR); return; }
    rs.tell(x, y, z, id);
  }

  private push(going: Moving[]): void {
    const w = this.world, near: Pushed[] = [];
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const m of going) { x0 = Math.min(x0, m.x - 2); y0 = Math.min(y0, m.y - 2); z0 = Math.min(z0, m.z - 2); x1 = Math.max(x1, m.x + 3); y1 = Math.max(y1, m.y + 3); z1 = Math.max(z1, m.z + 3); }
    for (const b of this.rs.host.bodies()) if (b.at.x + b.half > x0 && b.at.x - b.half < x1 && b.at.y + b.height > y0 && b.at.y < y1 && b.at.z + b.half > z0 && b.at.z - b.half < z1) near.push(b);
    if (!near.length) return;
    for (const m of going) {
      for (const b of near) {
        const p = b.at, far = b.half + 2;
        if (Math.abs(p.x - m.x - 0.5) > far || Math.abs(p.z - m.z - 0.5) > far || p.y > m.y + 3 || p.y + b.height < m.y - 2) continue;
        const box: Box = { minX: p.x - b.half, minY: p.y, minZ: p.z - b.half, maxX: p.x + b.half, maxY: p.y + b.height, maxZ: p.z + b.half };
        const s = shoveOf(m, m.now, 0.5, box, p.onGround);
        if (!s) continue;
        w.moving.skip = heading(m);
        try { for (const one of s) shoveBody(w, p, b.half, b.height, one, this.shoved(p)); } finally { w.moving.skip = -1; }
        b.moved?.();
      }
    }
  }
  private pushedBy = new WeakMap<object, Shoved>();
  private shoved(o: object): Shoved {
    let s = this.pushedBy.get(o);
    if (!s) this.pushedBy.set(o, s = { tick: -1, by: [0, 0, 0] });
    if (s.tick !== this.ticks) { s.tick = this.ticks; s.by.fill(0); }
    return s;
  }
}
