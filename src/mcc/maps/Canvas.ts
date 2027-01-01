import { AIR, blockByName } from '../../world/blocks';
import { SECTIONS_PER_CHUNK, SECTION_VOLUME, SECTION_ZERO, chunkKey, sectionIndex } from '../../world/constants';

/** A place on a map that means something: where somebody starts, a chest, a checkpoint. In blocks, at the middle of where feet stand. */
export interface Mark { x: number; y: number; z: number; yaw?: number; /** Which team, stage or island it belongs to. */ of?: number; tag?: string }
/** A box of blocks, both ends in it. */
export interface Zone { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; /** Which one it is, as with marks. */ of?: number }

const ids = new Map<string, number>();
export function id(name: string): number {
  let n = ids.get(name);
  if (n === undefined) {
    const b = blockByName(`blockbound:${name}`);
    if (!b) throw new Error(`No block called ${name}`);
    ids.set(name, n = b.id);
  }
  return n;
}
export type Paint = string | ((x: number, y: number, z: number) => string | null);

/** A number from 0 to 1 that belongs to a place: the same always and everywhere. */
export function dice(x: number, y: number, z: number, salt = 0): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth hills between 0 and 1. */
export function hills(x: number, z: number, size: number, salt = 0): number {
  const fx = x / size, fz = z / size, x0 = Math.floor(fx), z0 = Math.floor(fz), s = (t: number) => t * t * (3 - 2 * t), u = s(fx - x0), v = s(fz - z0);
  const a = dice(x0, 7, z0, salt), b = dice(x0 + 1, 7, z0, salt), c = dice(x0, 7, z0 + 1, salt), d = dice(x0 + 1, 7, z0 + 1, salt);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
/** One of these, the first ones more often the bigger their number: `mix('stone', 6, 'andesite', 2)`. */
export function mix(...parts: (string | number)[]): (x: number, y: number, z: number) => string {
  const names = parts.filter((_, i) => i % 2 === 0) as string[], weights = parts.filter((_, i) => i % 2 === 1) as number[], sum = weights.reduce((a, b) => a + b, 0);
  return (x, y, z) => { let r = dice(x, y, z, 91) * sum; for (let i = 0; i < names.length; i++) if ((r -= weights[i]) < 0) return names[i]; return names[0]; };
}

const FACES = ['north', 'east', 'south', 'west'] as const;
export type Face = (typeof FACES)[number];

const INSIDE: [number, number, number][] = [];
for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) INSIDE[sectionIndex(x, y, z)] = [x, y, z];

/** Where a map is drawn, block by block, round its own middle at 0, 0. */
export class Canvas {
  readonly chunks = new Map<number, (Uint16Array | null)[]>();
  readonly marks: Record<string, Mark[]> = {};
  readonly zones: Record<string, Zone[]> = {};
  /** The biome its grass and sky are of, by place. */
  biome: (x: number, z: number) => string = () => 'plains';
  min = { x: 0, z: 0 };
  max = { x: 0, z: 0 };

  put(x: number, y: number, z: number, n: number): void {
    const cx = x >> 4, cz = z >> 4, key = chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (!c) { if (n === AIR) return; this.chunks.set(key, c = new Array<Uint16Array | null>(SECTIONS_PER_CHUNK).fill(null)); this.places.set(c, [cx, cz]); }
    const s = (y >> 4) + SECTION_ZERO;
    if (s < 0 || s >= SECTIONS_PER_CHUNK) return;
    (c[s] ??= new Uint16Array(SECTION_VOLUME))[sectionIndex(x & 15, y & 15, z & 15)] = n;
    if (x < this.min.x) this.min.x = x; if (x > this.max.x) this.max.x = x;
    if (z < this.min.z) this.min.z = z; if (z > this.max.z) this.max.z = z;
  }
  private readonly places = new Map<(Uint16Array | null)[], [number, number]>();
  /** Which chunk these sections are of. */
  placeOf(s: (Uint16Array | null)[]): [number, number] { return this.places.get(s)!; }
  /** What place in its section a number stands for. */
  static inside(k: number): [number, number, number] { return INSIDE[k]; }
  at(x: number, y: number, z: number): number { return this.chunks.get(chunkKey(x >> 4, z >> 4))?.[(y >> 4) + SECTION_ZERO]?.[sectionIndex(x & 15, y & 15, z & 15)] ?? AIR; }
  set(x: number, y: number, z: number, p: Paint): void { const n = typeof p === 'string' ? p : p(x, y, z); if (n !== null) this.put(x, y, z, id(n)); }
  /** Only where there is nothing yet. */
  add(x: number, y: number, z: number, p: Paint): void { if (this.at(x, y, z) === AIR) this.set(x, y, z, p); }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Paint): void {
    [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)]; [y0, y1] = [Math.min(y0, y1), Math.max(y0, y1)]; [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)];
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, p);
  }
  /** The four sides of a box, without floor and lid. */
  walls(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Paint): void {
    this.box(x0, y0, z0, x1, y1, z0, p); this.box(x0, y0, z1, x1, y1, z1, p); this.box(x0, y0, z0, x0, y1, z1, p); this.box(x1, y0, z0, x1, y1, z1, p);
  }
  /** Round, `r` blocks from the middle; `inner`: a ring that begins there. */
  disc(cx: number, y: number, cz: number, r: number, p: Paint, inner = -1): void {
    const n = Math.ceil(r);
    for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) { const d = Math.hypot(x, z); if (d <= r + 0.3 && d > inner + 0.3) this.set(cx + x, y, cz + z, p); }
  }
  pillar(x: number, y0: number, y1: number, z: number, p: Paint): void { for (let y = y0; y <= y1; y++) this.set(x, y, z, p); }
  ball(cx: number, cy: number, cz: number, r: number, p: Paint, squash = 1): void {
    const n = Math.ceil(r);
    for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) if (Math.hypot(x, y / squash, z) <= r) this.set(cx + x, cy + y, cz + z, p);
  }
  /** A floating island: grass or whatever is on top, and rock that thins out below. */
  isle(cx: number, top: number, cz: number, r: number, skin: Paint, soil: Paint, rock: Paint, salt = 0, deep = 1): void {
    const n = Math.ceil(r + 2);
    for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) {
      const a = Math.atan2(z, x), edge = r + (hills(Math.cos(a) * 9 + cx, Math.sin(a) * 9 + cz, 4, salt) - 0.5) * r * 0.35, d = Math.hypot(x, z) / edge;
      if (d > 1) continue;
      const down = Math.round((1 - d * d) * r * 0.95 * deep + dice(cx + x, 3, cz + z, salt) * 2);
      this.set(cx + x, top, cz + z, skin);
      for (let y = 1; y <= down; y++) this.set(cx + x, top - y, cz + z, y <= 2 ? soil : rock);
    }
  }

  mark(name: string, x: number, y: number, z: number, more: Omit<Mark, 'x' | 'y' | 'z'> = {}): void { (this.marks[name] ??= []).push({ x: x + 0.5, y, z: z + 0.5, ...more }); }
  zone(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, of?: number): void { (this.zones[name] ??= []).push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), ...(of === undefined ? {} : { of }) }); }

  /** Steps that go up towards `face`; `top`: hanging upside down. */
  stair(x: number, y: number, z: number, kind: string, face: Face, top = false): void { this.set(x, y, z, `${kind}_stairs${face === 'north' && !top ? '' : `_${face}`}${top ? '_top' : ''}`); }
  slab(x: number, y: number, z: number, kind: string, top = false): void { this.set(x, y, z, `${kind}_slab${top ? '_top' : ''}`); }

  /** A tree of the usual sort: trunk, and a round crown of leaves that do not wither. */
  tree(x: number, y: number, z: number, wood: string, high: number, crown: number, leaves = `persistent_${wood}_leaves`): void {
    this.ball(x, y + high, z, crown, (bx, by, bz) => (dice(bx, by, bz, 5) < 0.88 || Math.hypot(bx - x, by - y - high, bz - z) < crown - 1 ? leaves : null), 0.8);
    this.pillar(x, y, y + high, z, `${wood}_log`);
  }

  /** Letters and numbers of blocks, five high, along x (or z). */
  write(text: string, x: number, y: number, z: number, p: Paint, along: 'x' | 'z' = 'x', back = false): number {
    let at = 0;
    for (const ch of text.toUpperCase()) {
      const rows = FONT[ch];
      if (!rows) { at += 2; continue; }
      const w = rows[0].length;
      rows.forEach((row, r) => { for (let i = 0; i < w; i++) if (row[i] === '#') { const o = (back ? -1 : 1) * (at + i); if (along === 'x') this.set(x + o, y + 4 - r, z, p); else this.set(x, y + 4 - r, z + o, p); } });
      at += w + 1;
    }
    return at - 1;
  }
  static width(text: string): number { let n = 0; for (const ch of text.toUpperCase()) n += (FONT[ch]?.[0].length ?? 1) + 1; return n - 1; }
}

/** An own small alphabet, five rows high. */
const FONT: Record<string, string[]> = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'], D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'], G: ['.##', '#..', '#.#', '#.#', '.##'], H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['#', '#', '#', '#', '#'], J: ['..#', '..#', '..#', '#.#', '.#.'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'], N: ['#..#', '##.#', '#.##', '#..#', '#..#'], O: ['.#.', '#.#', '#.#', '#.#', '.#.'], P: ['##.', '#.#', '##.', '#..', '#..'],
  Q: ['.#.', '#.#', '#.#', '.#.', '..#'], R: ['##.', '#.#', '##.', '#.#', '#.#'], S: ['.##', '#..', '.#.', '..#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'], V: ['#.#', '#.#', '#.#', '#.#', '.#.'], W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'], X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'], Z: ['###', '..#', '.#.', '#..', '###'],
  1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['##.', '..#', '.#.', '#..', '###'], 3: ['##.', '..#', '.#.', '..#', '##.'], 4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '##.', '..#', '##.'], 6: ['.##', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'], 9: ['###', '#.#', '###', '..#', '##.'], 0: ['###', '#.#', '#.#', '#.#', '###'],
};
