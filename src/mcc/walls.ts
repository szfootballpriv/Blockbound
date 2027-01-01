import { placeAt, rowsAt, sideAt, type Glider, type Side } from '../world/gliding';

/**
 * What walls there are in Hole in the Wall: how their holes lie, which ways
 * they go, and whether what is under way can be got through at all. All of it
 * is plain reckoning, used by the server alone; the screens only hear of the
 * finished walls.
 */

/** Cells from the middle of the floor to its edge at most; to the end of a wall; and how many rows one has. */
export const FLOOR = 8, HALF = 9, HIGH = 5;
const WIDE = HALF * 2 + 1, FULL = (1 << WIDE) - 1;
/** Where its middle is when it first touches the floor, and where it is off it again. */
export const EDGE = FLOOR + 1, OFF = FLOOR + 5;

export type Kind = 'standard' | 'sike' | 'ender' | 'returning' | 'rush' | 'sprint' | 'waltz' | 'frozen' | 'morph' | 'sideswipe' | 'sandwich';
export const KINDS: Readonly<Record<Kind, { name: string; about: string }>> = {
  standard: { name: 'Standard', about: 'Straight across' }, sike: { name: 'Sike', about: 'Stops just before the platform' },
  ender: { name: 'Ender', about: 'Jumps to the other side' }, returning: { name: 'Returning', about: 'Comes back again' },
  rush: { name: 'Rush', about: 'Races up to the platform' }, sprint: { name: 'Sprint', about: 'Now slow, now fast' },
  waltz: { name: 'Waltz', about: 'Two blocks at a time' }, frozen: { name: 'Frozen', about: 'Stops on its way' },
  morph: { name: 'Morph', about: 'Changes its holes' }, sideswipe: { name: 'Sideswipe', about: 'Swings round the corner' },
  sandwich: { name: 'Sandwich', about: 'Two at once, from both sides' },
};
/** The first two are in every round; of these one comes from the start, and another with each third of it. */
export const TRICKS: readonly Kind[] = ['ender', 'returning', 'rush', 'sprint', 'waltz', 'frozen', 'morph', 'sideswipe', 'sandwich'];

/** What walls are made of on a map: the wall, and the cells round a hole. */
export const PALETTES: readonly (readonly [string, string])[] = [
  ['lime_concrete', 'sea_lantern'], ['magenta_concrete', 'pearlescent_froglight'], ['light_blue_concrete', 'sea_lantern'], ['orange_concrete', 'shroomlight'],
  ['purple_concrete', 'pearlescent_froglight'], ['yellow_concrete', 'ochre_froglight'], ['red_concrete', 'shroomlight'], ['cyan_concrete', 'verdant_froglight'],
  ['cherry_planks', 'pink_concrete'], ['dark_prismarine', 'sea_lantern'], ['warped_planks', 'verdant_froglight'], ['crimson_planks', 'shroomlight'],
  ['polished_blackstone_bricks', 'ochre_froglight'], ['blue_ice', 'white_concrete'], ['cut_copper', 'copper_block'], ['bamboo_mosaic', 'white_wool'],
  ['quartz_bricks', 'gold_block'], ['slime_block', 'lime_concrete'],
];

export type Rand = () => number;
const int = (r: Rand, a: number, b: number): number => a + Math.floor(r() * (b - a + 1));
const pick = <T>(r: Rand, l: readonly T[]): T => l[Math.floor(r() * l.length)];

// --- Holes ------------------------------------------------------------------------------------

/** How hard it is by now, 0 to 4. */
export interface Hard {
  /** Blocks a second. */
  speed: number;
  /** How far off one begins. */
  far: number;
  /** At most so many walls that really come at once. */
  many: number;
  /** So many ticks the next may reach the floor before the last is off it (below zero: a rest). */
  over: number;
  /** So many ticks at least from one wave to the next. */
  gap: number;
  /** How many ways through, how wide at most; how often one has to jump; how many of a hundred places one can get through from, for it to be fair. */
  gaps: [number, number]; wide: number; jump: number; fair: number;
  /** How often a trick, and how often one that only looks like it. */
  trick: number; sike: number;
}
export const HARD: readonly Hard[] = [
  { speed: 3.3, far: 26, many: 1, over: -14, gap: 84, gaps: [3, 4], wide: 3, jump: 0.1, fair: 0.97, trick: 0.15, sike: 0.1 },
  { speed: 4.2, far: 25, many: 2, over: 0, gap: 70, gaps: [3, 4], wide: 2, jump: 0.25, fair: 0.92, trick: 0.3, sike: 0.25 },
  { speed: 5.2, far: 24, many: 2, over: 8, gap: 58, gaps: [2, 4], wide: 2, jump: 0.35, fair: 0.82, trick: 0.4, sike: 0.35 },
  { speed: 6.4, far: 23, many: 2, over: 14, gap: 50, gaps: [2, 3], wide: 2, jump: 0.45, fair: 0.68, trick: 0.5, sike: 0.4 },
  { speed: 7.8, far: 22, many: 3, over: 18, gap: 44, gaps: [1, 3], wide: 1, jump: 0.5, fair: 0.5, trick: 0.55, sike: 0.4 },
];

/** Shapes one gets through, row by row from the top (`.` is open). Each has a way through for a body of two blocks. */
const SHAPES: readonly (readonly string[])[] = [
  ['#...#', '.....', '.....', '#...#', '##.##'], // a heart
  ['##.##', '#...#', '.....', '##.##', '##.##'], // an arrow up
  ['#...#', '.....', '.....', '.....', '.....'], // a gate
  ['.#.#.', '.....', '.....', '#...#', '.....'], // a crown, and room under it
  ['##.##', '#...#', '##.##', '#...#', '#.#.#'], // somebody
  ['.....', '.###.', '#.##.', '##..#', '##.##'], // a question
  ['###', '#.#', '...', '...', '#.#'], // a cross
  ['##.##', '##.##', '.....', '#...#', '#.#.#'], // a star
  ['#####', '#...#', '#.#.#', '.....', '.###.'], // a mushroom turned over
  ['...', '#..', '..#', '...', '...'], // a lightning
];

/** One wall's holes at some level: rows from the floor up. */
export function holes(r: Rand, h: Hard): number[] {
  const rows = new Array<number>(HIGH).fill(FULL), open = (x0: number, x1: number, y0: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = Math.max(0, x0); x <= Math.min(WIDE - 1, x1); x++) rows[y] &= ~(1 << x); };
  const kind = r();
  if (kind < 0.16) {
    // A low wall: jump it, along some of its length.
    const w = int(r, h.wide * 2 + 1, h.wide * 3 + 3), at = int(r, 1, WIDE - w - 1);
    open(at, at + w - 1, 1, HIGH - 1);
    if (h.gaps[1] > 2 || r() < 0.4) { const x = at > WIDE - at - w ? int(r, 1, Math.max(1, at - 3)) : int(r, Math.min(WIDE - 2, at + w + 2), WIDE - 2); open(x, x + h.wide - 1, 0, 2); }
    return rows;
  }
  if (kind < 0.3) {
    // A comb: a way through every few blocks.
    const step = h.wide > 2 ? 3 : h.wide > 1 ? 4 : 6, off = int(r, 1, step);
    for (let x = off; x < WIDE - 1; x += step) open(x, x, r() < h.jump * 0.6 ? 1 : 0, 3);
    return rows;
  }
  if (kind < 0.5 && h.wide > 1) {
    // Pictures.
    const n = h.gaps[1] - 1;
    for (let i = 0; i < n; i++) { const s = pick(r, SHAPES), w = s[0].length, part = Math.floor(WIDE / n), x = i * part + int(r, 1, Math.max(1, part - w)); s.forEach((line, k) => { for (let j = 0; j < w; j++) if (line[j] === '.') open(x + j, x + j, HIGH - 1 - k, HIGH - 1 - k); }); }
    return rows;
  }
  const n = int(r, h.gaps[0], h.gaps[1]), part = WIDE / n;
  for (let i = 0; i < n; i++) {
    const w = int(r, 1, h.wide), x = Math.floor(i * part) + int(r, i ? 0 : 1, Math.max(0, Math.floor(part) - w - (i === n - 1 ? 1 : 0)));
    if (r() < h.jump) open(x, x + w - 1, 1, int(r, 3, HIGH - 1)); else open(x, x + w - 1, 0, int(r, 1, 3));
  }
  return rows;
}
/** The same row from the other end: cells are counted from the west and the north, whichever way a wall looks. */
export const mirror = (row: number): number => { let m = 0; for (let i = 0; i < WIDE; i++) if (row >> i & 1) m |= 1 << (WIDE - 1 - i); return m; };
/** How one gets through at a cell: 0 not at all, 1 on foot, 2 with a jump. */
export function passAt(rows: readonly number[], i: number): 0 | 1 | 2 {
  const open = (y: number) => y >= rows.length || !(rows[y] >> i & 1);
  if (i < 0 || i >= WIDE) return 1;
  return open(0) && open(1) ? 1 : open(1) && open(2) && open(3) ? 2 : 0;
}

// --- Ways -------------------------------------------------------------------------------------

/** A wall to be made: when it begins, from where, how fast it goes (blocks a tick). */
export interface Plan { kind: Kind; side: Side; start: number; far: number; v: number; rows: number[]; look: number }
export const opposite = (s: Side): Side => ((s + 2) % 4) as Side;

/** The walls that come of it. `hold`: until when one that only looks like it waits. */
export function make(r: Rand, p: Plan, id: () => number, h: Hard, hold = 0): Glider[] {
  const { start: t0, far: D, v, side, rows, look } = p, at = (d: number) => t0 + Math.round((d + D) / v), one = (way: number[], more: Partial<Glider> = {}): Glider => ({ id: id(), side, rows, way: way.map((w) => Math.round(w * 1000) / 1000), look, ...more });
  switch (p.kind) {
    case 'sike': {
      const stop = -(EDGE + 0.7), t = at(stop), until = Math.max(t + 26, hold);
      // Gone again, or on it goes once nobody reckons with it any more.
      return [one(hold && r() < 0.35 ? [t0, -D, t, stop, until, stop, until + Math.round((OFF - stop) / v), OFF] : [t0, -D, t, stop, until, stop])];
    }
    case 'ender': { const d = -(EDGE + 4), t = at(d); return [one([t0, -D, t, d]), { id: id(), side: opposite(side), rows, look, way: [t, d, t + Math.round((OFF - d) / v), OFF] }]; }
    case 'returning': { const d = EDGE + 1.5, t = at(d), back = t + 8; return [one([t0, -D, t, d, back, d, back + Math.round((d + OFF) / v), -OFF])]; }
    case 'rush': { const d = -(EDGE + 1.5), t = t0 + Math.round((d + D) / Math.max(v * 3, 0.8)); return [one([t0, -D, t, d, t + Math.round((OFF - d) / v), OFF])]; }
    case 'sprint': {
      const way = [t0, -D];
      for (let t = t0, d = -D, fast = r() < 0.5; d < OFF; fast = !fast) { const n = int(r, 12, 20), by = Math.min(OFF - d, n * v * (fast ? 1.65 : 0.5)), k = Math.max(1, Math.round(by / (v * (fast ? 1.65 : 0.5)))); t += k; d += by; way.push(t, d); }
      return [one(way)];
    }
    case 'waltz': { const way = [t0, -D], beat = Math.max(7, Math.round(2 / v)), hop = Math.min(4, beat - 2); for (let t = t0, d = -D; d < OFF; t += beat) { d += 2; way.push(t + hop, d, t + beat, d); } return [one(way)]; }
    case 'frozen': {
      const way = [t0, -D], stops = [-(EDGE + int(r, 2, 6)), ...(r() < 0.7 ? [int(r, -FLOOR, FLOOR - 2)] : [])];
      let t = t0, d = -D;
      for (const s of stops) { t += Math.round((s - d) / v); d = s; way.push(t, d); t += int(r, 12, 26); way.push(t, d); }
      way.push(t + Math.round((OFF - d) / v), OFF);
      return [one(way)];
    }
    case 'morph': { const t = at(-(EDGE + 2 + v * 14)); return [one([t0, -D, at(OFF), OFF], { next: { at: t, rows: holes(r, h) } })]; }
    case 'sideswipe': { const d = -(EDGE + 5), t = at(d), round = 14; const right = r() < 0.5, to = ((side + (right ? 1 : 3)) % 4) as Side; return [one([t0, -D, t, d, t + round, d, t + round + Math.round((OFF - d) / v), OFF], { turn: { from: t, to: t + round, side: to }, ...(right === (side % 2 === 1) ? { next: { at: t + round, rows: rows.map(mirror) } } : {}) })]; }
    case 'sandwich': { const t = at(-1.05); return [one([t0, -D, t, -1.05]), { id: id(), side: opposite(side), rows: holes(r, h), look, way: [t0, -D, t, -1.05] }]; }
    default: return [one([t0, -D, at(OFF), OFF])];
  }
}
/** When it first touches the floor, and when it is off it for good; null: it never does. */
export function stay(g: Glider): [number, number] | null {
  let a = -1, b = -1;
  for (let t = g.way[0]; t <= g.way[g.way.length - 2]; t++) { const d = placeAt(g, t); if (d !== null && Math.abs(d) < EDGE) { if (a < 0) a = t; b = t; } }
  return a < 0 ? null : [a, b];
}

// --- Is there a way through? ------------------------------------------------------------------

export const SPAN = FLOOR * 2 + 1, CELLS = SPAN * SPAN;
export const cellOf = (x: number, z: number): number => (z + FLOOR) * SPAN + x + FLOOR;
/** What somebody knows of a wall: where it is at a tick, from which side, and its holes. */
export interface Seen { at(t: number): { d: number; side: Side; rows: readonly number[] } | null }
export const known = (g: Glider): Seen => ({ at: (t) => { const d = placeAt(g, t), side = d === null ? null : sideAt(g, t); return d === null || side === null ? null : { d, side, rows: rowsAt(g, t) }; } });

const WAYS = [0, 1, -1, SPAN, -SPAN] as const;
/**
 * From every cell of the floor and for each of the next moments: how many
 * more one can last from there, for whoever gets from one cell to the next in
 * `step` ticks. `floor(cell, t)`: is there something to stand on?
 */
export function outlook(walls: readonly Seen[], floor: (cell: number, t: number) => boolean, from: number, steps: number, step: number): { last: Uint8Array[]; shut: Uint8Array[] } {
  const shut: Uint8Array[] = [];
  for (let n = 0; n < steps; n++) {
    const a = new Uint8Array(CELLS), t = from + n * step;
    for (let c = 0; c < CELLS; c++) if (!floor(c, t + step)) a[c] = 1;
    for (const w of walls) {
      // All that it sweeps over in this moment.
      let side: Side | null = null, lo = Infinity, hi = -Infinity, rows: readonly number[] = [];
      for (let u = t; u <= t + step; u++) { const s = w.at(u); if (!s) continue; if (side !== null && side !== s.side) { lo = Infinity; hi = -Infinity; } side = s.side; rows = s.rows; lo = Math.min(lo, s.d); hi = Math.max(hi, s.d); }
      if (side === null || lo > EDGE || hi < -EDGE) continue;
      const sign = side === 0 || side === 3 ? 1 : -1, p0 = Math.max(-FLOOR, Math.ceil(lo - 0.8)), p1 = Math.min(FLOOR, Math.floor(hi + 0.8));
      for (let k = p0; k <= p1; k++) for (let i = -FLOOR; i <= FLOOR; i++) if (!passAt(rows, i + HALF)) a[side % 2 === 0 ? cellOf(i, k * sign) : cellOf(k * sign, i)] = 1;
    }
    shut.push(a);
  }
  const last: Uint8Array[] = [];
  let after = new Uint8Array(CELLS);
  for (let n = steps - 1; n >= 0; n--) {
    const a = new Uint8Array(CELLS), s = shut[n];
    for (let c = 0; c < CELLS; c++) {
      if (s[c]) continue;
      let best = after[c];
      const x = c % SPAN;
      for (let k = 1; k < 5; k++) { const to = c + WAYS[k]; if (to < 0 || to >= CELLS || (WAYS[k] === 1 && x === SPAN - 1) || (WAYS[k] === -1 && x === 0) || s[to]) continue; if (after[to] > best) best = after[to]; }
      a[c] = best + 1;
    }
    last[n] = after = a;
  }
  return { last, shut };
}
/** From how much of the floor can all of this be got through, by somebody who stands and looks first? */
export function chance(walls: readonly Glider[], floor: (cell: number, t: number) => boolean, now: number, look: number, step: number): number {
  const end = Math.max(now + 20, ...walls.map((g) => stay(g)?.[1] ?? 0)) + step, steps = Math.min(250, Math.ceil((end - now - look) / step)), { last } = outlook(walls.map(known), floor, now + look, steps, step);
  let all = 0, good = 0;
  for (let c = 0; c < CELLS; c++) if (floor(c, now + look)) { all++; if (last[0][c] >= steps) good++; }
  return all ? good / all : 0;
}
