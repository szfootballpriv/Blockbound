import { railOf, climbs, ENDS, IS_RAIL } from '../../world/rails';
import { BLOCKS, rsBlock } from '../../world/blocks';
import type { RailKind, RailShape } from '../../world/redstoneBlocks';
import { BUTTON, COMPARATOR, DAYLIGHT, HOOK, JUKEBOX, KIND, LEVER, OBSERVER, PLATE, POWER, RAIL, REPEATER, TARGET, TORCH, TRAPPED, WIRE } from '../../world/signals';
import { TELL, type Part, type Redstone } from './engine';

/** Blocks that can give a signal (vanilla isSignalSource): news of these makes a rail with three ways choose again. */
const GIVES: ReadonlySet<number> = new Set([BUTTON, COMPARATOR, DAYLIGHT, HOOK, JUKEBOX, LEVER, OBSERVER, PLATE, POWER, REPEATER, TARGET, TORCH, TRAPPED, WIRE]);
type Cell = [x: number, y: number, z: number];
type Shape = RailShape;
/** How far a powered rail hands on its signal along the track. */
const REACH = 8;
const KNOWN = { ns: 'north_south', ew: 'east_west' } as const;

/** A rail and what it is joined to, while it and its neighbours settle how they lie (vanilla RailState). */
class Track {
  joined: Cell[] = [];
  constructor(private r: Redstone, readonly x: number, readonly y: number, readonly z: number, private id: number) { this.follow(railOf(id)!.shape); }
  private get kind(): RailKind { return railOf(this.id)!.rail; }
  /** Every kind but the plain one runs straight only. */
  private get straight(): boolean { return this.kind !== 'rail'; }
  private follow(s: Shape): void {
    const up = climbs(s);
    // (An end that goes up leads to the block above the neighbour.)
    this.joined = ENDS[s].map(([dx, dy, dz]) => [this.x + dx, this.y + (up && dy === 0 ? 1 : 0), this.z + dz]);
  }
  private rail(x: number, y: number, z: number): boolean { return IS_RAIL[this.r.getBlock(x, y, z)] === 1; }
  /** The rail at a neighbour's place, a block above it or a block below. */
  private at([x, y, z]: Cell): Track | null {
    for (const dy of [0, 1, -1]) { const id = this.r.getBlock(x, y + dy, z); if (IS_RAIL[id]) return new Track(this.r, x, y + dy, z, id); }
    return null;
  }
  private leadsTo(o: { x: number; z: number }): boolean { return this.joined.some(([x, , z]) => x === o.x && z === o.z); }
  /** Forget ends that nothing answers. */
  private prune(): void {
    this.joined = this.joined.flatMap((c) => { const o = this.at(c); return o?.leadsTo(this) ? [[o.x, o.y, o.z] as Cell] : []; });
  }
  private takes(o: Track): boolean { return this.leadsTo(o) || this.joined.length !== 2; }
  private wants(dx: number, dz: number): boolean {
    const o = this.at([this.x + dx, this.y, this.z + dz]);
    if (!o) return false;
    o.prune();
    return o.takes(this);
  }
  /** On how many sides there is a rail at all. */
  get ways(): number { return ([[0, -1], [0, 1], [-1, 0], [1, 0]] as const).filter(([dx, dz]) => this.at([this.x + dx, this.y, this.z + dz])).length; }

  /** Straight ones rise towards a rail that lies a block higher. */
  private rising(s: Shape | null): Shape | null {
    const { x, y, z } = this;
    if (s === KNOWN.ns) {
      if (this.rail(x, y + 1, z - 1)) s = 'ascending_north';
      if (this.rail(x, y + 1, z + 1)) s = 'ascending_south';
    } else if (s === KNOWN.ew) {
      if (this.rail(x + 1, y + 1, z)) s = 'ascending_east';
      if (this.rail(x - 1, y + 1, z)) s = 'ascending_west';
    }
    return s;
  }
  private corner(n: boolean, s: boolean, w: boolean, e: boolean): Shape | null {
    if (this.straight) return null;
    if (s && e && !n && !w) return 'south_east';
    if (s && w && !n && !e) return 'south_west';
    if (n && w && !s && !e) return 'north_west';
    if (n && e && !s && !w) return 'north_east';
    return null;
  }
  private lie(s: Shape): void { this.id = rsBlock({ kind: 'rail', rail: this.kind, shape: s, powered: railOf(this.id)!.powered }); }

  /** A new neighbour joins on. */
  private join(o: Track): void {
    this.joined.push([o.x, o.y, o.z]);
    const to = (dx: number, dz: number) => this.leadsTo({ x: this.x + dx, z: this.z + dz }), n = to(0, -1), s = to(0, 1), w = to(-1, 0), e = to(1, 0);
    let shape: Shape | null = n || s ? KNOWN.ns : null;
    if (w || e) shape = KNOWN.ew;
    this.lie(this.rising(this.corner(n, s, w, e) ?? shape) ?? KNOWN.ns);
    this.r.put(this.x, this.y, this.z, this.id, TELL);
  }

  /** Lie as the rails around want it: straight, up, or round a corner; between more than two ways the signal decides. */
  place(powered: boolean, first: boolean): number {
    const was = railOf(this.id)!.shape;
    const n = this.wants(0, -1), s = this.wants(0, 1), w = this.wants(-1, 0), e = this.wants(1, 0), ns = n || s, ew = w || e;
    let shape: Shape | null = ns && !ew ? KNOWN.ns : ew && !ns ? KNOWN.ew : null;
    shape = this.corner(n, s, w, e) ?? shape;
    if (!shape) {
      shape = ns && ew ? was : ns ? KNOWN.ns : ew ? KNOWN.ew : null;
      if (!this.straight) {
        const all: [boolean, Shape][] = [[s && e, 'south_east'], [s && w, 'south_west'], [n && e, 'north_east'], [n && w, 'north_west']];
        for (const [is, c] of powered ? all : all.reverse()) if (is) shape = c;
      }
    }
    shape = this.rising(shape) ?? was;
    this.follow(shape);
    this.lie(shape);
    if (first || this.r.getBlock(this.x, this.y, this.z) !== this.id) {
      this.r.put(this.x, this.y, this.z, this.id, TELL);
      for (const c of [...this.joined]) {
        const o = this.at(c);
        if (!o) continue;
        o.prune();
        if (o.takes(this)) o.join(this);
      }
    }
    return this.id;
  }
}

/** What rails do about the news they hear (vanilla BaseRailBlock, RailBlock, PoweredRailBlock, DetectorRailBlock). */
export function railPart(r: Redstone): Part & { detect(x: number, y: number, z: number): void } {
  /** Does a signal reach a powered rail along its track, up to eight away? */
  const along = (x: number, y: number, z: number, id: number, on: boolean, far: number): boolean => {
    if (far >= REACH) return false;
    const { shape, rail } = railOf(id)!;
    let flat = true, axis: Shape = KNOWN.ew;
    switch (shape) {
      case 'north_south': z += on ? 1 : -1; axis = KNOWN.ns; break;
      case 'east_west': x += on ? -1 : 1; break;
      case 'ascending_east': if (on) x--; else { x++; y++; flat = false; } break;
      case 'ascending_west': if (on) { x--; y++; flat = false; } else x++; break;
      case 'ascending_north': axis = KNOWN.ns; if (on) z++; else { z--; y++; flat = false; } break;
      case 'ascending_south': axis = KNOWN.ns; if (on) { z++; y++; flat = false; } else z--; break;
      default: return false;
    }
    const same = (sy: number): boolean => {
      const n = r.getBlock(x, sy, z), s = railOf(n);
      if (!s || s.rail !== rail || !s.powered) return false;
      if ((axis === KNOWN.ew) !== (s.shape === KNOWN.ew || s.shape === 'ascending_east' || s.shape === 'ascending_west')) return false;
      return r.powered(x, sy, z) || along(x, sy, z, n, on, far + 1);
    };
    return same(y) || (flat && same(y - 1));
  };
  const switchOn = (x: number, y: number, z: number, id: number) => {
    const s = railOf(id)!, on = r.powered(x, y, z) || along(x, y, z, id, true, 0) || along(x, y, z, id, false, 0);
    if (on === s.powered) return;
    const now = rsBlock({ kind: 'rail', ...s, powered: on });
    r.put(x, y, z, now, TELL);
    r.around(x, y - 1, z, now);
    if (climbs(s.shape)) r.around(x, y + 1, z, now);
  };
  /** A detector rail looks whether a cart stands on it. */
  const detect = (x: number, y: number, z: number, id: number) => {
    const s = railOf(id)!, on = r.cartOn(x, y, z) !== null;
    if (on !== s.powered) {
      const now = rsBlock({ kind: 'rail', ...s, powered: on });
      r.put(x, y, z, now, TELL);
      for (const [cx, cy, cz] of ends(x, y, z, s.shape)) r.tell(cx, cy, cz, now);
      r.around(x, y, z, now);
      r.around(x, y - 1, z, now);
      id = now;
    }
    if (on) r.schedule(x, y, z, id, 20);
    r.outputChanged(x, y, z);
  };
  const ends = (x: number, y: number, z: number, shape: Shape): Cell[] => ENDS[shape].map(([dx, dy, dz]) => [x + dx, y + (climbs(shape) && dy === 0 ? 1 : 0), z + dz]);
  const hear = (x: number, y: number, z: number, id: number, by: number) => {
    const s = railOf(id)!;
    if (!r.host.holds(x, y, z, id)) return; // it is about to break
    if (s.rail === 'powered_rail' || s.rail === 'activator_rail') switchOn(x, y, z, id);
    else if (s.rail === 'rail' && (GIVES.has(KIND[by]) || (KIND[by] === RAIL && BLOCKS[by].name.includes('detector')))) {
      const t = new Track(r, x, y, z, id);
      if (t.ways === 3) t.place(r.powered(x, y, z), false);
    }
  };
  return {
    detect: (x, y, z) => { const id = r.getBlock(x, y, z); if (railOf(id)?.rail === 'detector_rail') detect(x, y, z, id); },
    tell: hear,
    tick: (x, y, z, id) => { if (railOf(id)!.powered) detect(x, y, z, id); },
    placed: (x, y, z, id) => {
      id = new Track(r, x, y, z, id).place(r.powered(x, y, z), true);
      const s = railOf(id)!;
      if (s.rail === 'rail' || r.getBlock(x, y, z) !== id) return;
      hear(x, y, z, id, id);
      if (s.rail === 'detector_rail') detect(x, y, z, r.getBlock(x, y, z));
    },
    gone: (x, y, z, prev, moved) => {
      const s = railOf(prev)!;
      if (moved) return;
      if (climbs(s.shape)) r.around(x, y + 1, z, prev);
      if (s.rail !== 'rail') { r.around(x, y, z, prev); r.around(x, y - 1, z, prev); }
    },
  };
}
