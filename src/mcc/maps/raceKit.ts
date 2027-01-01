import { AIR } from '../../world/blocks';
import { Canvas, dice, hills, type Paint } from './Canvas';

/**
 * To Get to the Other Side: everybody starts in the south (+z) and has to get
 * to the chickens in front of the red barn in the north (-z), a good hundred
 * blocks away. What lies between is different on every map. Falling, and
 * anything wet or burning, takes one back to the start.
 *
 * Marks: `start` (8), `hen`, `via` (the ways across as bots take them: `of`
 * which way, in order; `tag` `pad:n` one is thrown from there, `cut:n` n
 * blocks of wool to cut through north of it), `land` (`of` a pad: where it
 * throws one, `tag` how high above), `track` (how far along one is), `bow`
 * (`of` when, `tag` every so many ticks, and how fast), `watch`.
 * Zones: `build`, `loose` (may be broken), `beat` and `shut` (come and go),
 * `pad`, `fast`, `pit`.
 */

/** What may be different about a round. */
export type Mod = 'double' | 'one_life' | 'lights' | 'slap' | 'crumble' | 'early' | 'bow' | 'tnt';
const ANY: readonly Mod[] = ['one_life', 'slap', 'early', 'bow'];
export interface RaceInfo {
  /** The highest place one ever stands on. */
  high: number;
  /** What suits it. */
  mods: readonly Mod[];
  /** One has wool to build with, and shears. */
  wool?: true;
  /** One has snowballs, always. */
  snow?: true;
  /** The line that says what to do. */
  hint: string;
}

export const RACES: Readonly<Record<string, RaceInfo>> = {
  cliffs: { high: 82, mods: [...ANY, 'double', 'lights'], hint: 'Bridges on the left, needles in the middle, a mine on the right' },
  treetops: { high: 90, wool: true, mods: [...ANY, 'crumble', 'tnt'], hint: 'Build from tree to tree' },
  glacier: { high: 100, snow: true, mods: [...ANY, 'double'], hint: 'Down the ice, then over the floes' },
  siege: { high: 84, mods: [...ANY, 'double', 'lights'], hint: 'Through the gate, the breach, or over the wall' },
  span: { high: 90, wool: true, mods: [...ANY, 'crumble', 'tnt'], hint: 'The road has gaps: bridge them, or go beside it' },
  rainbow: { high: 106, mods: [...ANY, 'double'], hint: 'Green pads throw you to the next cloud' },
  well: { high: 152, mods: [...ANY, 'double', 'lights'], hint: 'Down, floor by floor. Keep out of water and lava' },
  walls: { high: 74, wool: true, mods: [...ANY, 'crumble', 'tnt'], hint: 'Seven walls: cut, climb, build and wait your way through' },
};

export interface Deck { floor: Paint; rim: Paint; post: Paint; light: string; under: Paint }
const LINE = (x: number, _y: number, z: number): string => ((x + z) & 1 ? 'white_concrete' : 'black_concrete');
/** Where everybody starts, feet at `y`: nineteen wide, a line in front, and a gate behind. */
export function begin(c: Canvas, y: number, d: Deck, z = 58): void {
  c.box(-9, y - 1, z - 4, 9, y - 1, z + 4, d.floor); c.box(-9, y - 2, z - 4, 9, y - 2, z + 4, d.under);
  for (const s of [-9, 9]) { c.box(s, y - 1, z - 4, s, y - 1, z + 4, d.rim); c.pillar(s, y, y + 2, z + 4, d.post); c.set(s, y + 3, z + 4, d.light); c.set(s, y, z - 4, d.light); }
  c.box(-9, y - 1, z + 4, 9, y - 1, z + 4, d.rim); c.box(-9, y - 1, z - 4, 9, y - 1, z - 4, LINE);
  for (let i = 0; i < 8; i++) c.mark('start', -7 + i * 2, y, z - 1, { yaw: 0 });
  if (!c.marks.watch) c.mark('watch', 0, y + 24, 20);
  if (!c.marks.track) c.mark('track', 0, y, z);
}
/** The other side: a deck with a line, chickens on bales of hay, and the red barn they live in. */
export function finish(c: Canvas, y: number, d: Deck, z = -58, last = true): void {
  c.box(-11, y - 1, z - 5, 11, y - 1, z + 5, d.floor); c.box(-11, y - 2, z - 5, 11, y - 2, z + 5, d.under);
  for (const s of [-11, 11]) c.box(s, y - 1, z - 5, s, y - 1, z + 5, d.rim);
  c.box(-11, y - 1, z + 5, 11, y - 1, z + 5, LINE);
  // The word one runs under.
  for (const s of [-11, 11]) { c.box(s, y, z + 4, s, y + 13, z + 4, d.post); c.set(s, y + 14, z + 4, d.light); }
  c.box(-11, y + 7, z + 3, 11, y + 13, z + 3, 'gray_concrete');
  c.write('FINISH', -(Canvas.width('FINISH') >> 1), y + 8, z + 4, 'gold_block');
  for (const x of [-8, -4, 0, 4, 8]) { c.set(x, y, z - 2, 'hay_block'); c.mark('hen', x, y + 1, z - 2, { yaw: Math.PI }); c.box(x, y + 1, z - 2, x, y + 2, z - 2, 'air'); }
  for (const x of [-10, -6, -2, 2, 6, 10]) c.set(x, y, z - 4, d.light);
  // The barn.
  const b = z - 5;
  c.box(-8, y - 2, b - 9, 8, y - 1, b, d.under); c.box(-7, y - 1, b - 8, 7, y - 1, b - 1, 'coarse_dirt');
  c.walls(-7, y, b - 8, 7, y + 5, b - 1, (x, h, k) => (Math.abs(x) === 7 && (k === b - 1 || k === b - 8) ? 'white_concrete' : h === y + 5 ? 'white_concrete' : (x + h) % 4 === 0 ? 'red_terracotta' : 'red_concrete'));
  for (let i = 0; i < 6; i++) { const r = 8 - i * 1.5 | 0; c.box(-r, y + 6 + i, b - 9, r, y + 6 + i, b, i === 5 ? 'dark_oak_planks' : (x) => (Math.abs(x) >= r - 1 ? 'dark_oak_planks' : 'red_concrete')); if (i < 5) c.box(-r + 2, y + 6 + i, b - 8, r - 2, y + 6 + i, b - 2, 'air'); }
  c.box(-2, y, b - 1, 2, y + 3, b - 1, 'air'); c.walls(-3, y + 4, b - 1, 3, y + 4, b - 1, 'white_concrete'); c.box(-3, y, b - 1, -3, y + 4, b - 1, 'white_concrete'); c.box(3, y, b - 1, 3, y + 4, b - 1, 'white_concrete');
  for (const [x, k] of [[-5, -3], [-4, -6], [4, -3], [5, -5], [5, -6]]) c.set(x, y, b + k, 'hay_block');
  for (const x of [-5, 5]) c.set(x, y + 3, b - 1, 'glowstone');
  c.set(5, y + 1, b - 6, 'hay_block'); c.set(0, y, b - 6, d.light);
  if (last) c.mark('track', 0, y, z - 2);
}
/** One of the ways across, place by place. */
export function way(c: Canvas, of: number, ...pts: [x: number, y: number, z: number, tag?: string][]): void { for (const [x, y, z, tag] of pts) c.mark('via', x, y, z, { of, ...(tag ? { tag } : {}) }); }
/** A pad that throws whoever steps on it over to a place, `rise` blocks above the higher of the two. */
export function pad(c: Canvas, of: number, x0: number, y: number, z0: number, x1: number, z1: number, to: [number, number, number], rise: number): void {
  c.box(x0, y - 1, z0, x1, y - 1, z1, 'slime_block');
  c.zone('pad', x0, y, z0, x1, y + 1, z1, of);
  c.mark('land', to[0], to[1], to[2], { of, tag: String(rise) });
}
/** A strip that makes one fast. */
export function fast(c: Canvas, x0: number, y: number, z0: number, x1: number, z1: number, p: Paint): void { c.box(x0, y - 1, z0, x1, y - 1, z1, p); c.zone('fast', x0, y, z0, x1, y + 1, z1); }
/** A floor that comes and goes: orange first, then blue. */
export function beat(c: Canvas, of: 0 | 1, x0: number, y: number, z0: number, x1: number, z1: number): void { c.box(x0, y - 1, z0, x1, y - 1, z1, of ? 'light_blue_concrete' : 'orange_concrete'); c.zone('beat', x0, y - 1, z0, x1, y - 1, z1, of); }

/** Layers of different rock, a little uneven. */
export const strata = (bands: readonly string[], size = 2, salt = 7) => (x: number, y: number, z: number): string => { const i = Math.floor((y + hills(x, z, 15, salt) * 4) / size); return bands[((i % bands.length) + bands.length) % bands.length]; };
/** Land over the whole map: `h` says how high it is at a place (nothing: none there); up to `sea` there is water. */
export function terrain(c: Canvas, r: number, h: (x: number, z: number) => number | null, o: { skin: Paint; soil: Paint; rock: Paint; sea?: number; deep?: number; bed?: Paint; wet?: string }): void {
  const n = r * 2 + 3, all = new Float32Array(n * n).fill(NaN), at = (x: number, z: number) => all[(z + r + 1) * n + x + r + 1];
  for (let z = -r - 1; z <= r + 1; z++) for (let x = -r - 1; x <= r + 1; x++) { const v = Math.hypot(x, z) > r * 1.28 ? null : h(x, z); if (v !== null) all[(z + r + 1) * n + x + r + 1] = Math.round(v); }
  for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) {
    const t = at(x, z);
    if (Number.isNaN(t)) continue;
    const near = [at(x + 1, z), at(x - 1, z), at(x, z + 1), at(x, z - 1)].map((v) => (Number.isNaN(v) ? t - 9 : v)), low = Math.min(t - (o.deep ?? 2), ...near.map((v) => v + 1)), wet = o.sea !== undefined && t < o.sea;
    for (let y = t; y >= low; y--) c.set(x, y, z, y === t ? (wet ? o.bed ?? o.soil : o.skin) : y > t - 3 ? o.soil : o.rock);
    if (wet) for (let y = t + 1; y <= o.sea!; y++) c.set(x, y, z, o.wet ?? 'water');
  }
}
/** A crag from the ground up, flat on top: feet at `y`. */
export function crag(c: Canvas, x: number, z: number, r: number, y: number, low: number, rock: Paint, cap: Paint, salt = 0, flare = 0.22): void {
  for (let h = low; h < y; h++) {
    const k = r + Math.max(0, (low + 14 - h) * flare) + (h < y - 2 ? (hills(h * 3, salt * 17, 5, salt) - 1) * 1.3 : 0), n = Math.ceil(k) + 1;
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const e = h >= y - 2 ? 0 : (dice(x + a, h >> 2, z + b, salt) - 0.5) * 0.7; if (Math.hypot(a, b) <= k + 0.3 + e) c.set(x + a, h, z + b, h === y - 1 ? cap : rock); }
  }
}
/** A needle of rock with a flat top of two by two (feet at `y`), thicker further down. */
export function needle(c: Canvas, x: number, y: number, z: number, low: number, rock: Paint, cap: Paint, w = 2, d = 2): void {
  c.box(x, y - 1, z, x + w - 1, y - 1, z + d - 1, cap);
  for (let h = y - 2; h >= low; h--) {
    const k = h < low + 8 ? 2 : h < y - 14 ? 1 : 0;
    for (let b = -k; b < d + k; b++) for (let a = -k; a < w + k; a++) { const out = (a < 0 || a >= w ? 1 : 0) + (b < 0 || b >= d ? 1 : 0); if (out < 2 || k === 2 && dice(x + a, h, z + b, 3) < 0.4) c.set(x + a, h, z + b, rock); }
  }
}
/** Posts down to whatever is below, for things that stand high up. */
export function legs(c: Canvas, x: number, y: number, z: number, p: Paint, most = 60): void { for (let h = y; h > y - most && c.at(x, h, z) === AIR; h--) c.set(x, h, z, p); }
/** A footbridge along z with ropes: `gone` says which rows are missing. */
export function ropes(c: Canvas, x: number, y: number, z0: number, z1: number, o: { floor: Paint; rope: Paint; gone?: number[]; wide?: number }): void {
  const w = o.wide ?? 1, a = Math.min(z0, z1), b = Math.max(z0, z1);
  for (let z = a; z <= b; z++) {
    if (!o.gone?.includes(z)) for (let k = -w; k <= w; k++) if (Math.abs(k) < w || dice(x + k, y, z, 9) < 0.85 || w === 0) c.set(x + k, y - 1, z, o.floor);
    if (w > 0) for (const s of [-w - 1, w + 1]) c.set(x + s, y + ((z - a) % 6 === 0 || z === b ? 0 : 0), z, o.rope);
  }
}
