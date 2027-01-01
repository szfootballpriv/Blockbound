import { Canvas, dice, type Face, type Paint } from './Canvas';
import { stamp } from './stamp';

/**
 * Parkour Warrior: a course all round a landmark. Five stages of three
 * obstacles each lie on a ring, one higher than the other; where a stage
 * begins, three harder ones branch off outwards (bronze, silver, gold); and
 * at the end three ways lead in to the landmark in the middle: easy, medium,
 * hard. The obstacles (wayPieces.ts) only say where one steps; what that
 * looks like is up to the look of the stage they are in.
 */

/** What the things one runs over are made of, and how they are held up. */
export interface Look {
  /** Where one rests between two obstacles, and its rim. */
  floor: Paint; rim: Paint;
  /** What one jumps on, and what is under it. */
  pad: Paint; under: Paint;
  beam: Paint; wall: Paint;
  /** A sort of block with slabs and steps. */
  cut: string;
  /** A fence or a low wall. */
  post: string;
  light: string;
  /** How far down things go: rock that thins out, a pillar down to the ground, or nothing. */
  root: 'rock' | 'pillar' | 'none'; deep: number;
  /** Light from under what one jumps on, where it is dark. */
  glow?: true;
}

/** What an obstacle says of itself: how long it is, how much higher it ends, and the lowest one ever stands on it. */
export interface Piece { len: number; up?: number; low?: number; /** Bots leave it alone: it takes something they have not learnt. */ tricky?: true }
export type Obstacle = (k: Kit) => Piece;

const TURN: Record<Face, Face> = { north: 'north', south: 'south', east: 'west', west: 'east' };
/** A way ahead is +z, and the height one comes on with is 0. Everything can be drawn the other way round (`side`). */
export class Kit {
  readonly c = new Canvas();
  constructor(readonly look: Look, readonly side: 1 | -1, readonly salt: number) {}
  roll(x: number, z: number, n = 0): number { return dice(x * this.side, n, z, this.salt); }
  /** Where one stands on it: x, height, z, in the canvas. */
  readonly tops: [number, number, number][] = [];
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Paint): void { this.c.box(x0 * this.side, y0, z0, x1 * this.side, y1, z1, p); }
  put(x: number, y: number, z: number, p: Paint): void { this.c.set(x * this.side, y, z, p); }
  /** A place to stand, feet at `h`. */
  pad(x: number, h: number, z: number, w = 1, d = 1, top: Paint = this.look.pad, root = this.look.root, deep = this.look.deep): void {
    const l = this.look;
    this.box(x, h - 1, z, x + w - 1, h - 1, z + d - 1, top);
    for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) this.tops.push([(x + a) * this.side, h, z + b]);
    if (l.glow && top !== l.floor && (w * d < 5 || root !== 'none')) this.c.add((x + (w >> 1)) * this.side, h - 2, z + (d >> 1), l.light);
    if (root === 'none') return;
    const far = root === 'pillar' ? deep : Math.round(deep * (0.45 + this.roll(x, z) * 0.55)), small = w * d < 3;
    for (let y = 1; y <= far; y++) {
      const inset = root === 'pillar' ? 0 : Math.floor((y / far) * Math.min(w, d) * 0.5);
      for (let a = inset; a < w - inset; a++) for (let b = inset; b < d - inset; b++) if (small || root === 'pillar' || y < 2 || y < far * (0.55 + this.roll(x + a, z + b, 3) * 0.6)) this.c.add((x + a) * this.side, h - 1 - y, z + b, l.under);
    }
  }
  pads(...all: [x: number, h: number, z: number, w?: number, d?: number][]): void { for (const p of all) this.pad(...p); }
  ladder(x: number, y0: number, y1: number, z: number, face: Face): void { const f = this.side < 0 ? TURN[face] : face; for (let y = y0; y <= y1; y++) this.c.set(x * this.side, y, z, f === 'south' ? 'ladder' : `ladder_${f}`); }
  stair(x: number, y: number, z: number, kind: string, face: Face, top = false): void { this.c.stair(x * this.side, y, z, kind, this.side < 0 ? TURN[face] : face, top); }
  slab(x: number, y: number, z: number, kind = this.look.cut, top = false): void { this.c.slab(x * this.side, y, z, kind, top); }
  ball(x: number, y: number, z: number, r: number, p: Paint, squash = 1): void { this.c.ball(x * this.side, y, z, r, p, squash); }
  lamp(x: number, y: number, z: number): void { this.put(x, y, z, this.look.light); }
  /** A box that means something, in the map's zones. */
  zone(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void { this.c.zone(name, Math.min(x0 * this.side, x1 * this.side), y0, z0, Math.max(x0 * this.side, x1 * this.side), y1, z1); }
}

/** One of the five stages: how it looks, its three obstacles, and the three of its side way. */
export interface Stage { look: Look; main: [Obstacle, Obstacle, Obstacle]; bonus: [Obstacle, Obstacle, Obstacle]; colour: string }
/** How high what lies round the course may reach at a place, so as not to be in its way. */
export type Low = (x: number, z: number) => number;
export interface Course {
  /** The height one starts at, and how far along the southern side. */
  y: number; from: number;
  stages: [Stage, Stage, Stage, Stage, Stage];
  /** Easy, medium, hard: all of one length, and equally high. */
  ends: { look: Look; ways: [Obstacle, Obstacle, Obstacle] };
  /** What lies round it. */
  scene(c: Canvas, goal: { x: number; y: number; z: number }, low: Low): void;
}

/** From the middle to the ring, and how far outside it the side ways run. */
export const RING = 56, OUTER = 16;
const SIDE = RING * 2;
/** Blocks between two obstacles to rest on. */
const REST = 4;
export const MEDALS = ['bronze', 'silver', 'gold'] as const;
const METAL = ['copper_block', 'iron_block', 'gold_block'];
/** A word one reads on the way to it, with a board behind it. */
function sign(c: Canvas, word: string, x: number, y: number, z: number, colour: string): void {
  const w = Canvas.width(word), to = x + (w >> 1);
  c.write(word, to, y, z, colour, 'x', true);
  c.box(to - w, y - 1, z + 1, to + 1, y + 5, z + 1, 'gray_concrete');
}
/** A place on the ring: which side of it (clockwise from the southern one), and how far along. */
interface At { n: number; s: number }
const spot = (a: At, out: number): { x: number; z: number; q: number } => {
  const n = a.n % 4, s = a.s, r = RING + out;
  return n === 0 ? { x: RING - s, z: r, q: 1 } : n === 1 ? { x: -r, z: RING - s, q: 2 } : n === 2 ? { x: -RING + s, z: -r, q: 3 } : { x: r, z: -RING + s, q: 0 };
};
const spin = (q: number, x: number, z: number): [number, number] => (q === 0 ? [x, z] : q === 1 ? [-z, x] : q === 2 ? [-x, -z] : [z, -x]);
export const pick = (p: Paint, x: number, y: number, z: number): string | null => (typeof p === 'string' ? p : p(x, y, z));

/**
 * Marks: `start`; `check` (of: 0 to 15, where one rests on the main way); `bonus` (of: stage * 4 + 0 to 3, the last one where the way back is); `end` (of: 0 to 2); `finish`; `watch`.
 * Zones of the same names: who stands in one has got there. The `tag` of a mark: the height below which one has fallen off what comes after it, and `tricky`.
 */
export function lay(c: Canvas, o: Course): void {
  const course = new Canvas(), tops: [number, number, number][] = [], salt = o.y * 31;
  const put = (k: Kit, p: { x: number; z: number; q: number }, y: number, of?: number): void => {
    stamp(course, k.c, p.x, y, p.z, p.q, of === undefined ? {} : { of });
    for (const [x, h, z] of k.tops) { const [a, b] = spin(p.q, x, z); tops.push([p.x + a, y + h, p.z + b]); }
  };
  let y = o.y, at: At = { n: 0, s: o.from }, n = 0;
  const rest = (a: At, out: number, h: number, look: Look, name: string, of: number, tag: string, w = 2, far = REST): void => {
    const k = new Kit(look, 1, of + 7);
    k.pad(-w, 0, 0, w * 2 + 1, far, (x, _y, z) => pick(Math.abs(x) === w || z === 0 || z === far - 1 ? look.rim : look.floor, x, 0, z));
    for (const x of [-w, w]) { k.put(x, 0, 0, look.post); k.put(x, 1, 0, look.light); }
    k.zone(name, -w, 0, 0, w, 3, far - 1);
    k.c.mark(name, 0, 0, 1, { yaw: Math.PI, tag });
    put(k, spot(a, out), h, of);
  };
  /** Round the corner first, by a plain walk, if what comes next does not fit before it. */
  const turn = (a: At, out: number, need: number, h: number, look: Look): At => {
    const left = SIDE + out - a.s;
    if (need <= left + 1) return a;
    const k = new Kit(look, 1, 3);
    for (let i = 0; i < left - 2; i++) { k.pad(-1, 0, i, 3, 1, look.floor, 'none'); if (i % 5 === 2) for (const x of [-2, 2]) { k.put(x, -1, i, look.rim); k.put(x, 0, i, look.post); k.put(x, 1, i, look.light); } }
    k.pad(-2, 0, left - 2, 5, 5, look.floor);
    put(k, spot(a, out), h);
    return { n: a.n + 1, s: 3 - out };
  };
  const draw = (ob: Obstacle, look: Look, a: At, out: number, h: number, seed: number): Piece => {
    const k = new Kit(look, dice(seed, 1, 2) < 0.5 ? 1 : -1, seed), r = ob(k);
    put(k, spot({ n: a.n, s: a.s + REST }, out), h);
    return r;
  };
  const measure = (ob: Obstacle, look: Look, seed: number): Piece => ob(new Kit(look, 1, seed));
  const lowOf = (h: number, m: Piece): number => h + Math.min(0, m.up ?? 0, m.low ?? 0) - 3;

  // Where everybody starts: a wide floor with a gate of glass.
  const first = o.stages[0], l0 = first.look;
  { const k = new Kit(l0, 1, 1);
    k.pad(-5, 0, 0, 11, 11, (x, _y, z) => pick(Math.abs(x) === 5 || z === 0 ? l0.rim : z === 10 ? (x % 2 ? 'black_concrete' : 'white_concrete') : l0.floor, x, 0, z));
    for (const x of [-5, 5]) { k.box(x, 0, 9, x, 4, 9, l0.wall); k.lamp(x, 5, 9); for (let z = 1; z < 9; z += 2) k.put(x, 0, z, l0.post); }
    k.box(-5, 5, 9, 5, 5, 9, first.colour);
    sign(k.c, 'START', 0, 6, 9, first.colour);
    k.box(-4, 0, 9, 4, 3, 9, 'glass'); k.zone('gate', -4, 0, 9, 4, 3, 9);
    for (let i = 0; i < 8; i++) k.c.mark('start', -3 + (i % 4) * 2, 0, 3 + Math.floor(i / 4) * 3, { yaw: Math.PI });
    put(k, spot({ n: 0, s: at.s - 11 }, 0), y); }

  /** A plain walk on, if need be round the corner, until so far along the ring. */
  const stroll = (a: At, far: number, h: number, look: Look): At => {
    const n = far - (a.n * SIDE + a.s);
    if (n <= 0) return a;
    if (a.s + n > SIDE - 8) return turn(a, 0, SIDE, h, look);
    const k = new Kit(look, 1, 4);
    for (let i = 0; i < n; i++) { k.pad(-1, 0, i, 3, 1, look.floor, i % 4 === 1 ? 'rock' : 'none', 5); if (i % 5 === 2) for (const x of [-2, 2]) { k.put(x, -1, i, look.rim); k.put(x, 0, i, look.post); k.put(x, 1, i, look.light); } }
    put(k, spot(a, 0), h);
    return { n: a.n, s: a.s + n };
  };

  /** The way out of a stage's first rest, and the three that lie there. How far along the ring they end. */
  const side = (s: Stage, i: number, from: At, h0: number): number => {
    let h = h0, b: At = from;
    { const k = new Kit(s.look, 1, 5), m = s.look;
      // (Out is to the left of the way on.)
      for (let x = 4; x <= OUTER - 3; x++) k.pad(x, 0, 1, 1, 2, x % 2 ? s.colour : m.floor, 'none');
      for (const z of [0, 3]) k.box(5, -1, z, 5, 3, z, m.wall);
      METAL.forEach((p, j) => k.put(5, 4, j, p)); k.put(5, 4, 3, m.light); k.box(5, 3, 1, 5, 3, 2, m.wall);
      put(k, spot(from, 0), h); }
    s.bonus.forEach((ob, j) => {
      const seed = salt + 100 + i * 4 + j, m = measure(ob, s.look, seed);
      b = turn(b, OUTER, REST + m.len + 2, h, s.look);
      rest(b, OUTER, h, { ...s.look, rim: METAL[j] }, 'bonus', i * 4 + j, `${lowOf(h, m)}${m.tricky ? ' tricky' : ''}`);
      const r = draw(ob, s.look, b, OUTER, h, seed);
      b = { n: b.n, s: b.s + REST + r.len }; h += r.up ?? 0;
    });
    b = turn(b, OUTER, 7, h, s.look);
    rest(b, OUTER, h, { ...s.look, rim: 'gold_block', floor: 'gold_block' }, 'bonus', i * 4 + 3, String(h - 3), 2, 5);
    return b.n * SIDE + b.s + 5;
  };
  let free = 0;
  o.stages.forEach((s, i) => s.main.forEach((ob, j) => {
    const m = measure(ob, s.look, salt + n);
    // (Not before the side ways of the stage before are at an end.)
    if (!j) at = stroll(at, free + 3, y, s.look);
    at = turn(at, 0, REST + m.len + 2, y, s.look);
    rest(at, 0, y, s.look, 'check', n, String(lowOf(y, m)), j ? 2 : 3);
    if (!j) free = side(s, i, at, y);
    const r = draw(ob, s.look, at, 0, y, salt + n);
    at = { n: at.n, s: at.s + REST + r.len }; y += r.up ?? 0; n++;
  }));

  // The last rest, as wide as three ways; they lead in to the middle.
  const e = o.ends, sizes = e.ways.map((w, i) => measure(w, e.look, salt + 200 + i)), long = Math.max(...sizes.map((q) => q.len)), up = sizes[0].up ?? 0;
  at = turn(at, 0, 34, y, e.look);
  const p = spot({ n: at.n, s: at.s + 16 }, 0), q = (p.q + 1) % 4, colours = ['lime_concrete', 'yellow_concrete', 'red_concrete'], words = ['EASY', 'MEDIUM', 'HARD'], LANE = 11;
  { const k = new Kit(e.look, 1, 9);
    k.pad(-16, 0, -2, 33, 6, (x, _y, z) => pick(z === 3 ? colours[2 - Math.max(0, Math.min(2, Math.floor((x + 16.5) / LANE)))] : z === -2 || Math.abs(x) === 16 ? e.look.rim : e.look.floor, x, 0, z), e.look.root, 5);
    k.c.zone('check', -16, 0, -2, 16, 3, 3, 15); k.c.mark('check', 0, 0, 0, { yaw: Math.PI, tag: String(y - 3), of: 15 });
    for (let i = 0; i < 3; i++) {
      // (The easy one on the left, as one comes to them.)
      const x = (1 - i) * LANE;
      for (const s of [-4, 4]) { k.box(x + s, 0, 3, x + s, 3, 3, colours[i]); k.lamp(x + s, 4, 3); }
      k.box(x - 3, 4, 3, x + 3, 4, 3, colours[i]);
      if (i === 1) k.box(x, 5, 3, x, 12, 3, colours[i]);
      sign(k.c, words[i], x, i === 1 ? 13 : 6, 3, colours[i]);
      k.c.zone('end', x - 3, 0, 1, x + 3, 3, 3, i); k.c.mark('end', x, 0, 2, { yaw: Math.PI, of: i, tag: String(lowOf(y, sizes[i])) });
    }
    put(k, { ...p, q }, y); }
  e.ways.forEach((w, i) => {
    const k = new Kit(e.look, 1, salt + 200 + i), r = w(k);
    // (All three end at the same place: what is missing is a plain walk.)
    if (r.len < long) k.pad(-1, r.up ?? 0, r.len, 3, long - r.len, e.look.floor, 'none');
    const [dx, dz] = spin(q, (1 - i) * LANE, 4);
    put(k, { x: p.x + dx, z: p.z + dz, q }, y);
  });
  const g = spin(q, 0, 4 + long), goal = { x: p.x + g[0], y: y + up, z: p.z + g[1] };
  { const k = new Kit(e.look, 1, 11);
    k.pad(-16, 0, 0, 33, 9, (x, _y, z) => ((x + z) % 2 ? 'gold_block' : 'yellow_concrete'), 'none');
    k.box(-16, -2, 0, 16, -2, 8, e.look.under);
    k.c.zone('finish', -16, 0, 0, 16, 4, 8); k.c.mark('finish', 0, 0, 3, { yaw: Math.PI });
    sign(k.c, 'FINISH', 0, 9, 8, 'yellow_concrete');
    for (const x of [-15, 15]) { k.box(x, 0, 7, x, 7, 7, 'quartz_pillar'); k.lamp(x, 8, 7); }
    put(k, { ...goal, q }, goal.y); }

  // How low whatever lies round it has to stay, place by place.
  const R = 92, W = R * 2 + 1, roof = new Float32Array(W * W).fill(Infinity), FAR = 13;
  const one = new Map<number, number>();
  for (const [x, h, z] of tops) { const key = (z + R) * W + x + R; if (!(one.get(key)! <= h)) one.set(key, h); }
  for (const [key, h] of one) { const x = key % W, z = Math.floor(key / W);
    for (let b = -FAR; b <= FAR; b++) for (let a = -FAR; a <= FAR; a++) { const px = x + a, pz = z + b; if (px < 0 || pz < 0 || px >= W || pz >= W) continue; const d = Math.hypot(a, b), v = h - 8 + Math.max(0, d - 6) * 2, i = pz * W + px; if (d <= FAR && v < roof[i]) roof[i] = v; } }
  o.scene(c, goal, (x, z) => (Math.abs(x) > R || Math.abs(z) > R ? Infinity : roof[(z + R) * W + x + R]));
  stamp(c, course, 0, 0, 0);
  c.mark('watch', 0, goal.y + 18, 40);
}
