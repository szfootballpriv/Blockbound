import { Canvas, dice, type Face, type Paint } from './Canvas';
import { sides } from './battleBox';
import { Twin } from './twin';

/** The floor of every arena of Parkour Tag. */
export const TAG_FLOOR = 64;
/** The lowest and the highest block anybody stands on in one. */
export const TAG_LOW = TAG_FLOOR - 8, TAG_TOP = TAG_FLOOR + 27;
const Y = TAG_FLOOR;
/** So high nobody gets out of one. */
const SKY = 31;

const STEP: Record<Face, readonly [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const BACK: Record<Face, Face> = { north: 'south', south: 'north', east: 'west', west: 'east' };
/** Only where `where` says so. */
export const only = (p: string, where: (x: number, y: number, z: number) => boolean): Paint => (x, y, z) => (where(x, y, z) ? p : null);

export interface Look {
  floor: Paint; /** What the ground is made of, down to the lowest cellar. */ under: Paint;
  /** What stands round the arena, and how high; above it is nothing to be seen, and no way out. */ wall: Paint; high: number; trim: string;
  room: Paint; roomFloor: Paint; roof: Paint; light: string;
  /** Where the runners are let in. */ runs: readonly (readonly [number, number] | readonly [number, number, number])[];
}
export interface House {
  at: readonly [number, number, number, number]; /** The height its ground floor lies at. */ base?: number;
  floors: number; /** Room between floor and ceiling. */ tall?: number;
  wall: Paint; post: string; floor: string; trim?: string; glass?: string;
  /** Every so manieth window has nothing in it: in and out one goes. */ open?: number;
  /** A flight of steps on each floor: where it begins, and where it goes up to. */ up?: readonly (readonly [number, number, Face])[]; kind: string;
  doors?: readonly (readonly [Face, number, number?])[];
  /** Is there a lid on top of the last floor? */ lid?: string | null;
}

/**
 * An arena, drawn round its own middle (heights from the floor). `Twin`
 * makes a second one of it for the other hunt, so that both sides run over
 * exactly the same.
 */
export class Court {
  readonly t: Twin;
  /** How far its own middle is from that of the map. (None at all: one arena, both halves of it the same.) */
  constructor(readonly c: Canvas, readonly hx: number, readonly hz: number, protected readonly at = hz + 10, t?: Twin) { this.t = t ?? new Twin(c, sides); }
  /** What the brush gives for a place is kept: the second arena gets the very same, also where the brush looks at what is there already. */
  private p(p: Paint): Paint {
    if (typeof p === 'string') return p;
    const had = new Map<number, string | null>();
    return (x, y, z) => { const k = (x + 512) * 1048576 + (y + 64) * 1024 + z + 512; let n = had.get(k); if (n === undefined) had.set(k, n = p(x, y - Y, z - this.at)); return n; };
  }
  box(x0: number, h0: number, z0: number, x1: number, h1: number, z1: number, p: Paint): void { this.t.box(x0, Y + h0, z0 + this.at, x1, Y + h1, z1 + this.at, this.p(p)); }
  set(x: number, h: number, z: number, p: Paint): void { this.t.set(x, Y + h, z + this.at, this.p(p)); }
  walls(x0: number, h0: number, z0: number, x1: number, h1: number, z1: number, p: Paint): void { this.t.walls(x0, Y + h0, z0 + this.at, x1, Y + h1, z1 + this.at, this.p(p)); }
  disc(x: number, h: number, z: number, r: number, p: Paint, inner = -1): void { this.t.disc(x, Y + h, z + this.at, r, this.p(p), inner); }
  ball(x: number, h: number, z: number, r: number, p: Paint, squash = 1): void { this.t.ball(x, Y + h, z + this.at, r, this.p(p), squash); }
  stair(x: number, h: number, z: number, kind: string, face: Face, top = false): void { this.t.stair(x, Y + h, z + this.at, kind, face, top); }
  slab(x: number, h: number, z: number, kind: string, top = false): void { this.t.slab(x, Y + h, z + this.at, kind, top); }
  on(x: number, h: number, z: number, name: string, face: Face): void { this.t.on(x, Y + h, z + this.at, name, face); }
  mark(name: string, x: number, h: number, z: number, yaw = 0): void { this.t.mark(name, x, Y + h, z + this.at, { yaw }); }
  /** What is there already. */
  there(x: number, h: number, z: number): number { return this.c.at(x, Y + h, z + this.at); }
  /** Rungs that look towards `face`, on whatever is behind them. */
  ladder(x: number, z: number, face: Face, h0: number, h1: number): void {
    const name = (f: Face) => (f === 'south' ? 'ladder' : `ladder_${f}`);
    for (let h = h0; h <= h1; h++) { this.c.set(x, Y + h, z + this.at, name(face)); this.c.set(-x, Y + h, -z - this.at, name(BACK[face])); }
  }
  /** Something to jump on to: a top on a stem, `h` high. */
  post(x: number, z: number, h: number, top: Paint, stem: Paint, from = 1): void { if (h > from) this.box(x, from, z, x, h - 1, z, stem); this.set(x, h, z, top); }
  posts(all: readonly (readonly [number, number, number])[], top: Paint, stem: Paint): void { for (const [x, z, h] of all) this.post(x, z, h, top, stem); }

  /** Steps from a floor at `h` up towards `face`, `n` of them and `wide` across, with room over the heads and something below. */
  flight(x: number, h: number, z: number, face: Face, n: number, kind: string, o: { wide?: number; under?: Paint; room?: number } = {}): void {
    const [dx, dz] = STEP[face], wide = o.wide ?? 1;
    for (let i = 0; i < n; i++) for (let w = 0; w < wide; w++) {
      const sx = x + dx * i + (dz ? w : 0), sz = z + dz * i + (dx ? w : 0);
      this.box(sx, h + 1 + i, sz, sx, h + (o.room ?? 3) + 1 + i, sz, 'air');
      if (o.under && i) this.box(sx, h + 1, sz, sx, h + i, sz, o.under); else if (i) this.stair(sx, h + i, sz, kind, BACK[face], true);
      this.stair(sx, h + 1 + i, sz, kind, face);
    }
  }
  /** A house with rooms in it on every floor. Gives back the height of its lid. */
  house(o: House): number {
    const [x0, z0, x1, z1] = o.at, tall = o.tall ?? 3, base = o.base ?? 0, trim = o.trim ?? o.floor, paint = (x: number, h: number, z: number) => (typeof o.wall === 'string' ? o.wall : o.wall(x, h, z));
    for (let f = 0; f < o.floors; f++) {
      const b = base + f * (tall + 1);
      this.box(x0 + 1, b + 1, z0 + 1, x1 - 1, b + tall, z1 - 1, 'air');
      this.walls(x0, b + 1, z0, x1, b + tall, z1, (x, h, z) => {
        const ex = x === x0 || x === x1, ez = z === z0 || z === z1;
        if (ex && ez) return o.post;
        const along = ex ? z - z0 : x - x0, end = ex ? z1 - z : x1 - x;
        if (along % 4 === 2 && end > 1 && h > b + 1 && h <= b + 3 && h < b + tall + 1) { const n = (along - 2) / 4 + f + (ex ? (x === x0 ? 0 : 1) : z === z0 ? 2 : 3); if (o.open && n % o.open === 0) return 'air'; if (o.glass) return o.glass; }
        return paint(x, h, z);
      });
      if (f < o.floors - 1 || o.lid !== null) { const lid = f === o.floors - 1 && o.lid ? o.lid : o.floor; this.box(x0, b + tall + 1, z0, x1, b + tall + 1, z1, (x, _h, z) => (x === x0 || x === x1 || z === z0 || z === z1 ? trim : lid)); }
    }
    (o.up ?? []).forEach(([x, z, face], f) => this.flight(x, base + f * (tall + 1), z, face, tall + 1, o.kind));
    for (const [side, at, f] of o.doors ?? []) { const b = base + (f ?? 0) * (tall + 1), x = side === 'west' ? x0 : side === 'east' ? x1 : at, z = side === 'north' ? z0 : side === 'south' ? z1 : at; this.box(x, b + 1, z, x, b + 2, z, 'air'); }
    return base + o.floors * (tall + 1);
  }
  /** A roof of steps on both sides of a ridge along `axis`, one can run up and down on it. `h`: the height of its eaves. Gives back the height of the ridge. */
  gable(x0: number, z0: number, x1: number, z1: number, h: number, axis: 'x' | 'z', kind: string, ridge: string, fill: Paint, over = 1): number {
    const a = (axis === 'x' ? z0 : x0) - over, b = (axis === 'x' ? z1 : x1) + over, e0 = (axis === 'x' ? x0 : z0), e1 = (axis === 'x' ? x1 : z1), put = (u: number, v: number, f: (x: number, z: number) => void) => (axis === 'x' ? f(v, u) : f(u, v));
    let i = 0;
    for (; a + i <= b - i; i++) for (let v = e0 - over; v <= e1 + over; v++) {
      const l = a + i, r = b - i;
      if (l === r) { put(l, v, (x, z) => this.set(x, h + i, z, ridge)); continue; }
      put(l, v, (x, z) => this.stair(x, h + i, z, kind, axis === 'x' ? 'south' : 'east')); put(r, v, (x, z) => this.stair(x, h + i, z, kind, axis === 'x' ? 'north' : 'west'));
      if (v === e0 || v === e1) for (let u = l + 1; u < r; u++) put(u, v, (x, z) => this.set(x, h + i, z, fill));
    }
    return h + i - 1;
  }
  /** Cloth over a stall, on four poles, in two colours by turns. */
  stall(x0: number, z0: number, x1: number, z1: number, h: number, a: string, b: string, pole: string, along: 'x' | 'z' = 'x'): void {
    for (const x of [x0, x1]) for (const z of [z0, z1]) this.box(x, 1, z, x, h - 1, z, pole);
    this.box(x0, h, z0, x1, h, z1, (x, _h, z) => (((along === 'x' ? x - x0 : z - z0) & 1) === 0 ? a : b));
  }
  /** A tree whose leaves one can stand on. */
  tree(x: number, h: number, z: number, wood: string, high: number, crown: number, leaves = `persistent_${wood}_leaves`, squash = 0.75): void {
    this.ball(x, h + high, z, crown, (bx, by, bz) => (dice(bx, by, bz, 5) < 0.9 || Math.hypot(bx - x, by - h - high, bz - z) < crown - 1 ? leaves : null), squash);
    this.box(x, h, z, x, h + high, z, `${wood}_log`);
  }
  /** Things lying about: one in so many free places gets something small. */
  scatter(x0: number, z0: number, x1: number, z1: number, h: number, one: number, what: readonly string[], on?: readonly string[], salt = 3): void {
    void on;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (this.there(x, h, z) === 0 && this.there(x, h - 1, z) !== 0 && dice(x, h, z, salt) * one < 1) this.set(x, h, z, what[Math.floor(dice(x, h, z, salt + 1) * what.length)]);
  }

  /** Ground, what stands round it, the hunter's balcony on one side and the room of the runners' team on the other. */
  frame(o: Look): void {
    const { c, t, hx, hz } = this, clear = 'barrier';
    this.box(-hx - 1, -9, -hz - 1, hx + 1, -1, hz + 1, o.under);
    this.box(-hx, 0, -hz, hx, 0, hz, o.floor);
    this.walls(-hx - 1, 0, -hz - 1, hx + 1, o.high, hz + 1, o.wall);
    this.walls(-hx - 1, o.high - 1, -hz - 1, hx + 1, o.high - 1, hz + 1, (x, _h, z) => ((x + z) % 2 === 0 ? 'TEAM_terracotta' : o.trim));
    this.walls(-hx - 1, o.high + 1, -hz - 1, hx + 1, SKY, hz + 1, clear);
    // The hunter's balcony: one looks down into the arena from it.
    this.box(-5, 0, hz + 2, 5, 11, hz + 7, o.wall);
    this.box(-4, 6, hz + 1, 4, 9, hz + 6, 'air');
    this.box(-4, 5, hz + 1, 4, 5, hz + 6, o.roomFloor);
    this.box(-5, 10, hz + 2, 5, 11, hz + 7, (x, h, z) => (h === 10 && Math.abs(x) === 3 && (z - hz) % 3 === 0 ? o.light : typeof o.roof === 'string' ? o.roof : o.roof(x, h, z)));
    this.box(-4, 6, hz + 1, 4, 8, hz + 1, 'glass'); this.box(-4, 9, hz + 1, 4, 9, hz + 1, o.trim);
    t.zone('gate', -4, Y + 6, this.at + hz + 1, 4, Y + 8, this.at + hz + 1);
    this.box(-4, 5, hz - 1, 4, 5, hz, o.roomFloor); this.box(-9, 1, hz - 1, 9, 9, hz, 'air'); this.box(-4, 5, hz - 1, 4, 5, hz, o.roomFloor); this.flight(-9, 0, hz - 1, 'east', 5, 'stone_brick', { under: o.trim, wide: 2 }); this.flight(9, 0, hz - 1, 'west', 5, 'stone_brick', { under: o.trim, wide: 2 });
    this.mark('den', 0, 6, hz + 4, 0);
    // The room between the arenas, with a window to one's own, and the bell of the hunter.
    t.box(-9, Y - 1, 0, 9, Y + 6, 8, o.room); t.box(-8, Y + 1, 1, 8, Y + 4, 7, 'air');
    t.box(-8, Y, 1, 8, Y, 7, (x, y, z) => (Math.abs(x) === 8 || z === 1 || z === 7 ? 'TEAM_terracotta' : typeof o.roomFloor === 'string' ? o.roomFloor : o.roomFloor(x, y, z)));
    t.box(-6, Y + 2, 8, 6, Y + 3, 9, 'glass');
    for (const x of [-6, -2, 2, 6]) t.set(x, Y + 5, 4, o.light);
    t.box(-8, Y + 1, 1, -8, Y + 1, 7, o.trim); t.box(8, Y + 1, 1, 8, Y + 1, 7, o.trim);
    t.set(0, Y + 1, 4, 'gold_block'); c.set(0, Y + 2, 4, 'bell'); c.set(0, Y + 2, -4, 'bell');
    t.mark('bell', 0, Y + 2, 4);
    for (const x of [-5, -2, 2, 5]) t.mark('start', x, Y + 1, 2, { yaw: Math.PI });
    for (const [x, z, h] of o.runs) this.mark('run', x, h ?? 1, z, Math.PI);
    this.mark('centre', 0, 4, 0);
    if (!c.marks.watch) c.mark('watch', 0, Y + 24, 0);
  }
}
