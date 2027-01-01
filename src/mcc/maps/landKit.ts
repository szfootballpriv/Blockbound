import { AIR, IS_OPAQUE, IS_SOLID, SHAPE_STATE, getBlock } from '../../world/blocks';
import { CLIMBABLE } from '../../player/physics';
import { Court, TAG_FLOOR, type House } from './arena';
import { Canvas, dice, hills, type Face, type Paint } from './Canvas';
import { stamp } from './stamp';
import { Solo } from './twin';

/**
 * Survival Games: one big piece of land, 160 by 160, that one has to get to
 * know: hills, roads, houses with rooms in them, and ways under the ground.
 * All heights are counted from `Y` (0: the ground on the level).
 *
 * Marks: `start` (eight places round the edge, `of` which, four to each),
 * `chest` (`tag` how good: 0 to 2), `drop` (where a crate may come down),
 * `table` (an enchanting table), `watch`.
 */
export const Y = TAG_FLOOR;
/** So far the land goes to each side. */
export const WIDE = 80;
const FACES: Face[] = ['north', 'east', 'south', 'west'];
const BACK: Record<Face, Face> = { north: 'south', south: 'north', east: 'west', west: 'east' };
const AWAY: Record<Face, readonly [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

/** What stands along the walls of a room, and on its floor. */
export const ROOMS: Readonly<Record<string, { walls: readonly string[]; rug?: string; light: string }>> = {
  kitchen: { walls: ['furnace', 'smoker', 'barrel', 'cauldron', 'crafting_table', 'barrel'], light: 'lantern' },
  living: { walls: ['bookshelf', 'flower_pot', 'barrel', 'bookshelf', 'decorated_pot'], rug: 'red', light: 'lantern' },
  study: { walls: ['bookshelf', 'bookshelf', 'lectern', 'cartography_table', 'bookshelf'], rug: 'green', light: 'lantern' },
  store: { walls: ['barrel', 'hay_block', 'barrel', 'composter', 'decorated_pot'], light: 'lantern' },
  work: { walls: ['crafting_table', 'loom', 'stonecutter', 'grindstone', 'barrel', 'smoker'], light: 'lantern' },
  lab: { walls: ['cauldron', 'iron_block', 'brewing_stand', 'light_gray_concrete', 'sea_lantern'], light: 'sea_lantern' },
  shop: { walls: ['barrel', 'melon', 'pumpkin', 'decorated_pot', 'barrel', 'hay_block'], light: 'lantern' },
  office: { walls: ['bookshelf', 'quartz_block', 'flower_pot', 'lectern', 'quartz_block'], rug: 'light_blue', light: 'sea_lantern' },
  ruin: { walls: ['cobweb', 'mossy_cobblestone', 'decorated_pot', 'bone_block'], light: 'soul_lantern' },
};

/** Draws with heights that begin at the ground; pieces of a map are drawn with it too, and then put where they belong. */
export class Plot extends Court {
  constructor(c: Canvas) { super(c, WIDE, WIDE, 0, new Solo(c)); }
  /** A thing drawn by itself round its own middle, standing on height 0. */
  static piece(draw: (o: Plot) => void): Canvas { const c = new Canvas(); draw(new Plot(c)); return c; }
  put(what: Canvas, x: number, h: number, z: number, quarters = 0, paint?: (name: string) => string): void { stamp(this.c, what, x, h, z, quarters, paint ? { paint } : {}); }
  free(x: number, h: number, z: number): boolean { return this.there(x, h, z) === AIR; }

  /** No leaves here: room to stand on a deck in a tree. */
  prune(x: number, h: number, z: number, r: number, high: number): void { for (let k = h; k < h + high; k++) this.disc(x, k, z, r, (a, q, b) => (/leaves$/.test(getBlock(this.there(a, q, b)).name) ? 'air' : null)); }
  /** A ladder: where the ground is lower than it begins, down to there, with something for it to hang on. */
  override ladder(x: number, z: number, face: Face, h0: number, h1: number): void {
    const bx = x - AWAY[face][0], bz = z - AWAY[face][1], back = (h: number) => this.there(bx, h, bz);
    for (let n = 0; n < 16 && h0 > -14 && this.free(x, h0 - 1, z); n++) { h0--; if (back(h0) === AIR && back(h0 + 1) !== AIR) this.c.put(bx, Y + h0, bz, back(h0 + 1)); }
    for (let h = h0; h <= h1; h++) this.c.set(x, Y + h, z, face === 'south' ? 'ladder' : `ladder_${face}`);
  }
  /** A chest with its back to a wall. */
  loot(x: number, h: number, z: number, tier = 0, face: Face = 'south'): void {
    this.c.set(x, Y + h, z, face === 'south' ? 'chest' : `chest_single_${face}`);
    const over = this.there(x, h + 1, z);
    if (over !== AIR && IS_OPAQUE[over]) this.c.set(x, Y + h + 1, z, 'air');
    this.c.mark('chest', x, Y + h, z, { tag: String(tier) });
  }
  /** A bed with its foot at a place, and its head further on towards `face`. */
  bed(x: number, h: number, z: number, face: Face): void { const [dx, dz] = AWAY[face]; this.c.set(x, Y + h, z, `white_bed_foot_${face}`); this.c.set(x + dx, Y + h, z + dz, `white_bed_head_${face}`); }
  /** An enchanting table, with books round three sides of it. `open`: the side one comes from. */
  table(x: number, h: number, z: number, open: Face, shelves: Paint = 'bookshelf'): void {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) {
      const [ox, oz] = AWAY[open];
      if (dx * ox + dz * oz > 0) continue;
      this.box(x + dx, h, z + dz, x + dx, h + 1, z + dz, shelves);
    }
    this.set(x, h, z, 'enchanting_table');
    const [ox, oz] = AWAY[open];
    this.c.mark('table', x + ox, Y + h, z + oz);
  }
  /** A house on a floor of its own, with ground under it. Gives back the height of its lid. */
  home(o: House & { plinth?: Paint }): number {
    const [x0, z0, x1, z1] = o.at, b = o.base ?? 0;
    this.box(x0, b, z0, x1, b, z1, o.floor);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (let h = b - 1; h > b - 12 && this.free(x, h, z); h--) this.set(x, h, z, o.plinth ?? 'cobblestone');
    return this.house(o);
  }
  /** What is in a room: things along its walls, a table or a rug in the middle, a light under the ceiling. Nothing in front of doors, windows one goes through, or stairs. */
  fill(x0: number, z0: number, x1: number, z1: number, h: number, kind: string, salt = 1, much = 0.55, tall = 3): void {
    const r = ROOMS[kind], mid = [(x0 + x1) >> 1, (z0 + z1) >> 1];
    const open = (x: number, z: number) => !IS_SOLID[this.there(x, h, z)] || !IS_SOLID[this.there(x, h + 1, z)], step = (x: number, z: number) => SHAPE_STATE[this.there(x, h, z)]?.kind === 'stairs' || !!CLIMBABLE[this.there(x, h, z)];
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (!this.free(x, h, z) || !this.free(x, h + 1, z) || this.free(x, h - 1, z)) continue;
      const wall = [[x0 - 1 === x - 1, x - 1, z], [x1 === x, x + 1, z], [z0 === z, x, z - 1], [z1 === z, x, z + 1]].filter((w) => w[0]) as [boolean, number, number][];
      if (!wall.length || wall.some(([, a, b]) => open(a, b)) || [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([dx, dz]) => step(x + dx, z + dz))) continue;
      // (One may always pass: nothing beside a way in either.)
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => { const a = x + dx, b = z + dz; return (a < x0 || a > x1 || b < z0 || b > z1 ? false : (a === x0 || a === x1 || b === z0 || b === z1) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ex, ez]) => { const q = a + ex, w = b + ez; return (q < x0 || q > x1 || w < z0 || w > z1) && open(q, w); })); })) continue;
      if (dice(x, h, z, salt) > much) continue;
      const what = r.walls[Math.floor(dice(x, h, z, salt + 1) * r.walls.length)];
      this.set(x, h, z, what);
      if (what === 'bookshelf' && dice(x, h, z, salt + 2) < 0.6) this.set(x, h + 1, z, 'bookshelf'); else if (what === 'barrel' && dice(x, h, z, salt + 2) < 0.3) this.set(x, h + 1, z, 'barrel');
    }
    if (r.rug && x1 - x0 >= 4 && z1 - z0 >= 4) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (this.free(mid[0] + dx, h, mid[1] + dz) && !this.free(mid[0] + dx, h - 1, mid[1] + dz) && IS_OPAQUE[this.there(mid[0] + dx, h - 1, mid[1] + dz)]) this.set(mid[0] + dx, h, mid[1] + dz, dx || dz ? `${r.rug}_carpet` : 'white_carpet');
    if (this.free(mid[0], h + tall - 1, mid[1]) && IS_SOLID[this.there(mid[0], h + tall, mid[1])]) this.set(mid[0], h + tall - 1, mid[1], r.light === 'lantern' || r.light === 'soul_lantern' ? `${r.light}_hanging` : r.light);
  }
  /** A low wall round a flat roof. */
  parapet(x0: number, z0: number, x1: number, z1: number, h: number, p: Paint): void { this.walls(x0, h, z0, x1, h, z1, p); }
  /** A lamp on a post. */
  lamp(x: number, h: number, z: number, post = 'oak_fence', light = 'lantern', high = 3): void { this.box(x, h, z, x, h + high - 1, z, post); this.set(x, h + high, z, light); }
  /** Bales, barrels and the like in a heap. */
  heap(x: number, h: number, z: number, what: readonly string[], n = 5, salt = 1): void { for (let i = 0; i < n; i++) { const a = Math.floor(dice(x + i, h, z, salt) * 3), b = Math.floor(dice(x, h, z + i, salt + 1) * 3); let k = h; while (!this.free(x + a, k, z + b) && k < h + 3) k++; if (k < h + 2) this.set(x + a, k, z + b, what[Math.floor(dice(x + i, h, z + i, salt + 2) * what.length)]); } }

  // --- What grows (feet of the trunk at `h`) --------------------------------------------------------

  pine(x: number, h: number, z: number, high: number, leaves = 'persistent_spruce_leaves', trunk = 'spruce_log', snow = false): void {
    for (let i = 2; i <= high + 1; i++) { const k = (high + 1 - i) / (high - 1), r = i === high + 1 ? 0 : Math.max(0.8, k * (1.2 + high * 0.24)) * (i % 2 ? 1 : 0.62); this.disc(x, h + i, z, r, leaves); }
    this.box(x, h, z, x, h + high, z, trunk); this.set(x, h + high + 1, z, leaves);
    if (snow) { const r = Math.ceil(2 + high * 0.25); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) for (let k = h + high + 3; k > h + 1; k--) if (!this.free(x + a, k, z + b)) { if (this.free(x + a, k + 1, z + b) && /* leaves only */ !IS_OPAQUE[this.there(x + a, k, z + b)]) this.set(x + a, k + 1, z + b, 'snow'); break; } }
  }
  palm(x: number, h: number, z: number, high: number, lean = 1): void {
    let a = x; for (let i = 0; i <= high; i++) { if (i === Math.floor(high * 0.45) || i === Math.floor(high * 0.8)) a += lean; this.set(a, h + i, z, 'jungle_log'); }
    const t = h + high + 1; this.set(a, t, z, 'persistent_jungle_leaves');
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { for (let i = 1; i <= 4; i++) this.set(a + dx * i, t - (i > 2 ? i - 2 : 0), z + dz * i, 'persistent_jungle_leaves'); this.set(a + dx * 2, t + 1 - 1, z + dz * 2, 'persistent_jungle_leaves'); }
    for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) for (let i = 1; i <= 2; i++) this.set(a + dx * i, t - (i > 1 ? 1 : 0), z + dz * i, 'persistent_jungle_leaves');
  }
  dead(x: number, h: number, z: number, high: number, wood = 'oak_log'): void {
    this.box(x, h, z, x, h + high, z, wood);
    for (let i = 0; i < 3; i++) { const [dx, dz] = AWAY[FACES[Math.floor(dice(x, i, z, 4) * 4)]], at = h + high - 1 - i, n = 1 + Math.floor(dice(x, i, z, 5) * 3); for (let k = 1; k <= n; k++) this.set(x + dx * k, at + (k > 1 ? 1 : 0), z + dz * k, dx ? `${wood}_x` : `${wood}_z`); }
  }
  shrub(x: number, h: number, z: number, leaves: string, r = 1): void { this.ball(x, h, z, r + 0.4, leaves, 0.8); }
  rock(x: number, h: number, z: number, r: number, p: Paint): void { this.ball(x, h, z, r, (a, b, c) => (dice(a, b, c, 8) < 0.94 || Math.hypot(a - x, b - h, c - z) < r - 0.9 ? (typeof p === 'string' ? p : p(a, b, c)) : null), 0.75); }

  /** A car, its nose to the north. */
  static car(colour: string, kind: 'car' | 'van' | 'bus' | 'truck' = 'car'): Canvas {
    return Plot.piece((o) => {
      const n = kind === 'bus' ? 6 : kind === 'truck' ? 5 : 3, body = `${colour}_concrete`, glass = 'light_blue_stained_glass';
      for (const z of [-n + 1, n - 1]) for (const x of [-1, 1]) o.set(x, 1, z, 'black_concrete');
      o.box(-1, 1, -n + 2, 1, 1, n - 2, 'gray_concrete');
      o.box(-1, 2, -n, 1, 2, n, body); o.box(0, 1, -n + 1, 0, 1, n - 1, 'gray_concrete');
      if (kind === 'car') { o.box(-1, 3, -1, 1, 3, 2, glass); o.box(0, 3, 0, 0, 3, 1, body); for (let x = -1; x <= 1; x++) for (let z = -1; z <= 2; z++) o.slab(x, 4, z, 'smooth_stone'); }
      if (kind === 'van') { o.box(-1, 3, -n + 1, 1, 4, n, body); o.box(-1, 3, -n + 1, 1, 3, -n + 2, glass); }
      if (kind === 'bus') { o.box(-1, 3, -n, 1, 4, n, (_x, h, z) => (h === 3 && Math.abs(z) % 3 !== 0 || z === -n && h === 3 ? glass : body)); for (let z = -n; z <= n; z++) for (const x of [-1, 0, 1]) o.slab(x, 5, z, 'smooth_quartz'); }
      if (kind === 'truck') { o.box(-1, 3, -n, 1, 4, -n + 1, (_x, h) => (h === 3 ? glass : body)); o.box(-1, 3, -n + 3, 1, 5, n, 'white_concrete'); o.box(-1, 2, -n + 2, 1, 2, -n + 2, 'gray_concrete'); }
      o.set(-1, 2, -n, 'ochre_froglight'); o.set(1, 2, -n, 'ochre_froglight'); o.set(-1, 2, n, 'redstone_block'); o.set(1, 2, n, 'redstone_block');
    });
  }
}

/** A flat piece of land: [x0, z0, x1, z1, height, how far round it the land runs up to it]. */
export type Pad = readonly [number, number, number, number, number, number?];
export interface Road { at: readonly (readonly [number, number])[]; w: number; paint: Paint; /** What its steps are of where it climbs. */ steps?: string; /** Lamps along it, every so many blocks. */ lamps?: [every: number, post: string, light: string] }
export interface Lay {
  /** The height of the land at a place. */
  h: (x: number, z: number) => number;
  skin: (x: number, h: number, z: number) => string; soil: Paint; rock: Paint;
  /** Down to where it is solid. */
  low?: number;
  /** Up to where there is water, and what lies under it. */
  sea?: number; wet?: string; bed?: Paint;
  pads?: readonly Pad[]; roads?: readonly Road[];
  /** From how far out the land rises to what closes it off, and how high. */
  rim?: readonly [from: number, rise: number];
  /** What a slope is made of that is too steep to walk up. */
  cliff?: Paint;
  /** The heights may be changed once more, when roads and places are in it. */
  salt?: number;
}
const N = WIDE * 2 + 1;
const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

export class Site extends Plot {
  private high = new Float32Array(N * N);
  /** Where something stands already, or a road goes. */
  private taken = new Uint8Array(N * N);
  readonly sea: number;
  constructor(c: Canvas, readonly lay: Lay) {
    super(c);
    const low = lay.low ?? -14, H = this.high, k = (x: number, z: number) => (z + WIDE) * N + x + WIDE;
    this.sea = lay.sea ?? -999;
    for (let z = -WIDE; z <= WIDE; z++) for (let x = -WIDE; x <= WIDE; x++) {
      let h = lay.h(x, z);
      if (lay.rim) { const [from, rise] = lay.rim, d = Math.max(Math.abs(x), Math.abs(z)) + (hills(x, z, 9, 77) - 0.5) * 7; h += ease((d - from) / (WIDE - from)) * (rise + (hills(x, z, 13, 78) - 0.5) * rise * 0.7); }
      H[k(x, z)] = h;
    }
    const core = new Uint8Array(N * N);
    for (const [x0, z0, x1, z1, h, blend = 6] of lay.pads ?? []) for (let z = Math.max(-WIDE, z0 - blend); z <= Math.min(WIDE, z1 + blend); z++) for (let x = Math.max(-WIDE, x0 - blend); x <= Math.min(WIDE, x1 + blend); x++) {
      const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)), t = ease(1 - d / (blend + 1)), i = k(x, z);
      H[i] += (h - H[i]) * t;
      if (!d) core[i] = this.taken[i] = 1;
    }
    const paved = new Map<number, Road>();
    for (const r of lay.roads ?? []) for (let s = 0; s + 1 < r.at.length; s++) {
      const [ax, az] = r.at[s], [bx, bz] = r.at[s + 1], len = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az))), ux = (bx - ax) / len, uz = (bz - az) / len;
      const on = (i: number) => { const x = Math.round(ax + ux * i), z = Math.round(az + uz * i); return H[k(Math.max(-WIDE, Math.min(WIDE, x)), Math.max(-WIDE, Math.min(WIDE, z)))]; }, line = Array.from({ length: len + 1 }, (_, i) => on(i));
      // (The ends stay as high as they are: that is where the next piece goes on.)
      const even = line.map((_, i) => { const n = Math.min(6, i, len - i); let sum = 0; for (let j = -n; j <= n; j++) sum += line[i + j]; return sum / (n * 2 + 1); });
      const reach = r.w + 4, was = new Map<number, [number, number]>();
      for (let z = Math.floor(Math.min(az, bz) - reach); z <= Math.max(az, bz) + reach; z++) for (let x = Math.floor(Math.min(ax, bx) - reach); x <= Math.max(ax, bx) + reach; x++) {
        if (Math.abs(x) > WIDE || Math.abs(z) > WIDE) continue;
        const t = Math.max(0, Math.min(len, (x - ax) * ux + (z - az) * uz)), d = Math.hypot(x - ax - ux * t, z - az - uz * t), i = k(x, z);
        if (d > reach || core[i]) { if (d <= r.w + 0.3 && core[i]) paved.set(i, r); continue; }
        if (H[i] < this.sea + 0.5 && even[Math.round(t)] < this.sea + 0.5) continue; // water: that wants a bridge
        was.set(i, [even[Math.round(t)], d]);
      }
      for (const [i, [h, d]] of was) { H[i] += (h - H[i]) * ease(1 - (d - r.w) / 4); if (d <= r.w + 0.3) { paved.set(i, r); this.taken[i] = 1; } }
    }
    for (let i = 0; i < H.length; i++) H[i] = Math.round(H[i]);
    this.open();
    const rel = (p: Paint) => (x: number, y: number, z: number) => (typeof p === 'string' ? p : p(x, y - Y, z))!, soil = rel(lay.soil), rock = rel(lay.rock), cliff = rel(lay.cliff ?? lay.rock), bed = rel(lay.bed ?? lay.soil);
    for (let z = -WIDE; z <= WIDE; z++) for (let x = -WIDE; x <= WIDE; x++) {
      const i = k(x, z), h = H[i], wet = h < this.sea, road = paved.get(i);
      // (How far it goes up or down within two blocks: what is steep is rock, and bare here and there.)
      let steep = 0; for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) if (Math.abs(x + a) <= WIDE && Math.abs(z + b) <= WIDE) steep = Math.max(steep, Math.abs(H[k(x + a, z + b)] - h));
      for (let y = Y + low; y < Y + h - 2; y++) c.set(x, y, z, rock);
      for (let y = Y + Math.max(low, h - 2); y < Y + h; y++) c.set(x, y, z, steep > 2 ? cliff : soil);
      c.set(x, Y + h, z, wet ? bed : road ? rel(road.paint) : steep > 3 && dice(x, h, z, 91) < 0.3 + (steep - 3) * 0.15 ? cliff : lay.skin(x, h, z));
      for (let y = h + 1; wet && y <= this.sea; y++) c.set(x, Y + y, z, lay.wet ?? 'water');
    }
    // Steps where a road climbs, and its lamps.
    for (const [i, r] of paved) if (r.steps) { const x = i % N - WIDE, z = Math.floor(i / N) - WIDE, up = FACES.filter((f) => paved.get(k(x + AWAY[f][0], z + AWAY[f][1])) && this.ground(x + AWAY[f][0], z + AWAY[f][1]) === H[i] + 1); if (up.length === 1 && this.ground(x - AWAY[up[0]][0], z - AWAY[up[0]][1]) <= H[i]) this.stair(x, H[i] + 1, z, r.steps, up[0]); else if (up.length) this.slab(x, H[i] + 1, z, r.steps); }
    for (const r of lay.roads ?? []) if (r.lamps) { let left = r.lamps[0] / 2, side = 1; for (let s = 0; s + 1 < r.at.length; s++) { const [ax, az] = r.at[s], [bx, bz] = r.at[s + 1], len = Math.hypot(bx - ax, bz - az); for (let t = 0; t < len; t++) if (--left <= 0) { left = r.lamps[0]; side = -side; const x = Math.round(ax + (bx - ax) * t / len - (bz - az) / len * (r.w + 1.4) * side), z = Math.round(az + (bz - az) * t / len + (bx - ax) / len * (r.w + 1.4) * side); if (Math.abs(x) < 74 && Math.abs(z) < 74 && !paved.has(k(x, z)) && !core[k(x, z)] && this.ground(x, z) >= this.sea) { this.lamp(x, this.ground(x, z) + 1, z, r.lamps[1], r.lamps[2]); this.taken[k(x, z)] = 1; } } } }
  }
  /** No hollow one falls into and does not get out of again: a way is cut up through the lowest part of its side. */
  private open(): void {
    const H = this.high, sea = this.sea, steps = [1, -1, N, -N], edge = (i: number) => i % N < 2 || i % N > N - 3 || i < N * 2 || i >= N * (N - 2);
    const may = (a: number, b: number): boolean => H[b] <= (H[a] < sea ? sea : H[a] + 1);
    for (let i = N; i < H.length - N; i++) if (H[i] >= sea) { const rim = Math.min(...steps.map((d) => H[i + d])); if (rim > H[i] + 1) H[i] = rim - 1; }
    for (let round = 0; round < 60; round++) {
      // Everything one can get to the middle from, as seen from there.
      const home = new Uint8Array(N * N), q = [WIDE * N + WIDE]; home[q[0]] = 1;
      while (q.length) { const b = q.pop()!; for (const d of steps) { const a = b - d; if (a >= 0 && a < H.length && !home[a] && !edge(a) && may(a, b)) { home[a] = 1; q.push(a); } } }
      let most: number[] = [];
      const seen = new Uint8Array(N * N);
      for (let i = 0; i < H.length; i++) { if (home[i] || seen[i] || edge(i)) continue; const g = [i]; seen[i] = 1; for (let n = 0; n < g.length; n++) for (const d of steps) { const b = g[n] + d; if (b >= 0 && b < H.length && !home[b] && !seen[b] && !edge(b)) { seen[b] = 1; g.push(b); } } if (g.length > most.length) most = g; }
      if (!most.length) return;
      // Out of its lowest part by the way that needs the least cut away.
      const low = most.reduce((a, b) => (H[b] < H[a] ? b : a)), cost = new Map([[low, 0]]), from = new Map<number, number>(), at = new Map([[low, Math.max(H[low], sea)]]), open = [low], done = new Set<number>();
      let out = -1;
      while (open.length) {
        let k = 0; for (let n = 1; n < open.length; n++) if (cost.get(open[n])! < cost.get(open[k])!) k = n;
        const a = open.splice(k, 1)[0]; if (done.has(a)) continue; done.add(a);
        if (home[a] && at.get(a) === Math.max(H[a], sea)) { out = a; break; }
        for (const d of steps) { const b = a + d; if (b < 0 || b >= H.length || edge(b) || done.has(b)) continue; const top = at.get(a)! + (H[a] < sea ? 0 : 1), h = Math.min(Math.max(H[b], sea), top), c = cost.get(a)! + (Math.max(H[b], sea) - h) * 2 + 0.2; if (!cost.has(b) || c < cost.get(b)!) { cost.set(b, c); at.set(b, h); from.set(b, a); open.push(b); } }
      }
      if (out < 0) return;
      for (let a = out; a !== low; a = from.get(a)!) if (H[a] > at.get(a)!) { H[a] = at.get(a)!; for (const d of steps) { const b = a + d; if (b !== from.get(a) && !edge(b) && H[b] > H[a] + 2) H[b] = H[a] + 2; } }
    }
  }
  /**
   * Chests in the corners nobody has thought of yet, up to so many in all:
   * in rooms, cellars and nooks of the rock one gets to on foot, well apart
   * from one another, and never where anybody has to pass.
   */
  hide(most: number, salt = 1): void {
    const LOW = -14, HIGH = 46, W = WIDE * 2 + 1, T = HIGH - LOW, been = new Uint8Array(W * W * T), at = (x: number, h: number, z: number) => ((z + WIDE) * W + x + WIDE) * T + h - LOW;
    const id = (x: number, h: number, z: number) => this.there(x, h, z), solid = (x: number, h: number, z: number) => IS_SOLID[id(x, h, z)] === 1, clear = (x: number, h: number, z: number) => !solid(x, h, z) && !solid(x, h + 1, z);
    const floor = (b: number) => IS_OPAQUE[b] === 1 || /(slab|stairs|slab_top|planks|ice|glass|path|farmland)/.test(getBlock(b).name), stand = (x: number, h: number, z: number) => h > LOW && h < HIGH - 3 && Math.abs(x) < 77 && Math.abs(z) < 77 && clear(x, h, z) && floor(id(x, h - 1, z)), climb = (x: number, h: number, z: number) => !!CLIMBABLE[id(x, h, z)];
    const q: [number, number, number][] = [], go = (x: number, h: number, z: number) => { const i = at(x, h, z); if (!been[i]) { been[i] = 1; q.push([x, h, z]); } };
    const marks = (kind: string) => (this.c.marks[kind] ?? []).map((m) => [Math.floor(m.x), m.y - Y, Math.floor(m.z)] as const);
    for (const [x, h, z] of marks('start')) if (stand(x, h, z)) go(x, h, z);
    for (let n = 0; n < q.length; n++) {
      const [x, h, z] = q[n], on = climb(x, h, z);
      if (on) { if (climb(x, h + 1, z)) go(x, h + 1, z); if (climb(x, h - 1, z) || stand(x, h - 1, z)) go(x, h - 1, z); }
      for (const f of FACES) {
        const a = x + AWAY[f][0], b = z + AWAY[f][1];
        if (stand(a, h, b) || climb(a, h, b)) go(a, h, b);
        else if (!solid(x, h + 2, z) && stand(a, h + 1, b)) go(a, h + 1, b);
        else if (clear(a, h, b)) for (let k = 1; k <= 3; k++) if (solid(a, h - k, b)) break; else if (stand(a, h - k, b)) { go(a, h - k, b); break; }
      }
    }
    const got = (x: number, h: number, z: number) => been[at(x, h, z)] === 1 && !climb(x, h, z);
    this.study(q, got);
    // Crates come down where there is open sky over firm ground that one can walk to: a place built over since is moved to the nearest such.
    const open = ([x, h, z]: readonly [number, number, number]) => { if (!got(x, h, z) || id(x, h, z) !== AIR || !IS_OPAQUE[id(x, h - 1, z)]) return false; for (let k = h + 1; k < 90; k++) if (id(x, k, z) !== AIR) return false; return true; };
    for (const m of this.c.marks.drop ?? []) {
      const was = [Math.floor(m.x), m.y - Y, Math.floor(m.z)] as const, off = (c: readonly [number, number, number]) => Math.hypot(c[0] - was[0], c[2] - was[2]) + Math.abs(c[1] - was[1]) * 0.7;
      if (open(was)) continue;
      let best: readonly [number, number, number] | null = null;
      for (const c of q) if (off(c) < (best ? off(best) : 20) && open(c)) best = c;
      if (best) Object.assign(m, { x: best[0] + 0.5, y: best[1] + Y, z: best[2] + 0.5 });
    }
    const taken = [...marks('chest')], keep = [...marks('table'), ...marks('drop')], starts = marks('start');
    const along: typeof found = [], found: { x: number; h: number; z: number; face: Face; roofed: boolean; roll: number }[] = [];
    for (const [x, h, z] of q) {
      if (Math.abs(x) > 72 || Math.abs(z) > 72 || id(x, h, z) !== AIR || id(x, h + 1, z) !== AIR || !IS_OPAQUE[id(x, h - 1, z)]) continue;
      const shut = (f: Face) => IS_OPAQUE[id(x + AWAY[f][0], h, z + AWAY[f][1])] === 1, ew = shut('east') ? 'east' : shut('west') ? 'west' : null, ns = shut('north') ? 'north' : shut('south') ? 'south' : null;
      const d = dice(x, h, z, salt), one = ew ?? ns;
      if (!one) continue;
      if (!ew || !ns) {
        // (Its back to the one wall, and room on the three other sides.)
        const [a, b] = AWAY[one], side = [[-a, -b], [b, a], [-b, -a]];
        if (d < 0.25 && side.every(([i, k]) => got(x + i, h, z + k) && SHAPE_STATE[id(x + i, h - 1, z + k)]?.kind !== 'stairs')) along.push({ x, h, z, face: BACK[one], roofed: false, roll: dice(x, h, z, salt + 1) });
        continue;
      }
      const ox = -AWAY[ew][0], oz = -AWAY[ns][1];
      if (!got(x + ox, h, z) || !got(x, h, z + oz) || !got(x + ox, h, z + oz)) continue;
      let steps = false; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const k of [h - 1, h]) { const o = id(x + a, k, z + b); if (SHAPE_STATE[o]?.kind === 'stairs' || CLIMBABLE[o]) steps = true; }
      if (steps) continue;
      let roofed = false; for (let k = h + 2; k < h + 8 && !roofed; k++) roofed = IS_OPAQUE[id(x, k, z)] === 1;
      found.push({ x, h, z, face: d < 0.5 ? (ox > 0 ? 'east' : 'west') : oz > 0 ? 'south' : 'north', roofed, roll: dice(x, h, z, salt + 1) });
    }
    found.sort((a, b) => a.roll - b.roll); along.sort((a, b) => a.roll - b.roll);
    const far = (c: { x: number; h: number; z: number }, l: readonly (readonly [number, number, number])[], r: number) => l.every(([x, h, z]) => Math.hypot(c.x - x, c.z - z) + Math.abs(c.h - h) * 1.6 >= r);
    const put = (c: (typeof found)[number]) => { this.loot(c.x, c.h, c.z, dice(c.x, c.h, c.z, salt + 2) < 0.22 ? 1 : 0, c.face); taken.push([c.x, c.h, c.z]); };
    // First of all as many close to where each side starts: there, along one wall will do as well.
    const sides = new Map<number, (typeof starts)[number]>();
    for (const m of this.c.marks.start ?? []) if (!sides.has(m.of ?? 0)) sides.set(m.of ?? 0, [Math.floor(m.x), m.y - Y, Math.floor(m.z)]);
    for (const [x, h, z] of sides.values()) {
      const near = (l: typeof found) => l.filter((c) => Math.hypot(c.x - x, c.z - z) < 31), count = () => taken.filter((c) => Math.hypot(c[0] - x, c[2] - z) < 31).length;
      for (const r of [9, 6]) for (const l of [near(found), near(along)]) for (const c of l) if (count() < 8 && far(c, taken, r) && far(c, keep, 4) && far(c, starts, 5)) put(c);
      void h;
    }
    let inside = Math.round((most - taken.length) * 0.7);
    for (const r of [13, 10, 8]) for (const only of [true, false]) for (const c of found) {
      if (taken.length >= most || (only && (!c.roofed || inside <= 0)) || !far(c, taken, r) || !far(c, keep, 4) || !far(c, starts, 9)) continue;
      put(c); if (only) inside--;
    }
  }
  /** A second enchanting table, in the corner of a room as far as may be from the first: books along both walls, and the table before them. */
  private study(floor: readonly (readonly [number, number, number])[], got: (x: number, h: number, z: number) => boolean): void {
    const have = this.c.marks.table ?? [];
    if (have.length > 1) return;
    const shut = (x: number, h: number, z: number) => IS_OPAQUE[this.there(x, h, z)] === 1, empty = (x: number, h: number, z: number) => this.there(x, h, z) === AIR;
    let best: { x: number; h: number; z: number; a: number; b: number; wide: number } | null = null, most = 0;
    for (const [x, h, z] of floor) for (const a of [1, -1]) for (const b of [1, -1]) {
      if (!shut(x - a, h, z) || !shut(x, h, z - b) || !shut(x - a, h + 1, z) || !shut(x, h + 1, z - b)) continue;
      let wide = 0;
      for (const n of [5, 4]) {
        let ok = true;
        for (let i = 0; i < n && ok; i++) for (let k = 0; k < n && ok; k++) ok = !!got(x + i * a, h, z + k * b) && empty(x + i * a, h, z + k * b) && empty(x + i * a, h + 1, z + k * b) && shut(x + i * a, h - 1, z + k * b) && (!!(i && k) || (i ? shut(x + i * a, h, z - b) : shut(x - a, h, z + k * b)));
        if (ok) { wide = n; break; }
      }
      if (!wide) continue;
      let roof = false; for (let k = h + 2; k < h + 8 && !roof; k++) roof = shut(x + a, k, z + b);
      const away = Math.min(70, ...have.map((m) => Math.hypot(m.x - x, m.z - z))), v = away + wide * 4 - Math.max(0, Math.hypot(x, z) - 45) * 1.5;
      if (roof && v > most) { most = v; best = { x, h, z, a, b, wide }; }
    }
    if (!best) return;
    const { x, h, z, a, b, wide } = best;
    for (let i = 0; i < wide; i++) { this.box(x + i * a, h, z, x + i * a, h + 1, z, 'bookshelf'); this.box(x, h, z + i * b, x, h + 1, z + i * b, 'bookshelf'); }
    this.set(x + 2 * a, h, z + 2 * b, 'enchanting_table');
    this.c.mark('table', x + 3 * a, Y + h, z + 2 * b);
  }
  /** Last of all: no hole between trunks and rocks, one block wide, that one does not get out of. */
  mend(): void {
    for (let n = 0; n < 2; n++) for (let z = -76; z <= 76; z++) for (let x = -76; x <= 76; x++) {
      const g = this.ground(x, z) + 1, solid = (a: number, k: number, b: number) => IS_SOLID[this.there(a, k, b)] === 1;
      for (let h = g, under = solid(x, h - 1, z), here = solid(x, h, z), over; h < g + 26; h++, under = here, here = over) {
        over = solid(x, h + 1, z);
        if (here || over || !under || h <= this.sea) continue;
        const shut = (a: number, b: number) => solid(a, h + 1, b) || (solid(a, h, b) && (solid(a, h + 2, b) || solid(x, h + 2, z)));
        if (shut(x + 1, z) && shut(x - 1, z) && shut(x, z + 1) && shut(x, z - 1)) { this.c.put(x, Y + h, z, this.there(x, h - 1, z)); here = true; }
      }
    }
  }
  /** The height of the topmost block of the land. */
  ground(x: number, z: number): number { return Math.abs(x) > WIDE || Math.abs(z) > WIDE ? 99 : this.high[(z + WIDE) * N + x + WIDE]; }
  isFree(x: number, z: number, r = 0): boolean { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.abs(x + a) > WIDE || Math.abs(z + b) > WIDE || this.taken[(z + b + WIDE) * N + x + a + WIDE]) return false; return true; }
  take(x0: number, z0: number, x1: number, z1: number): void { for (let z = Math.max(-WIDE, z0); z <= Math.min(WIDE, z1); z++) for (let x = Math.max(-WIDE, x0); x <= Math.min(WIDE, x1); x++) this.taken[(z + WIDE) * N + x + WIDE] = 1; }

  /** Things that stand in a wood, about `gap` from one another: `plant` is told where, at which height, and a number of its own. Nowhere something stands already, in water or where it is steep. */
  grove(x0: number, z0: number, x1: number, z1: number, gap: number, salt: number, plant: (x: number, h: number, z: number, roll: number) => void, room = 1): void {
    for (let gz = z0; gz <= z1; gz += gap) for (let gx = x0; gx <= x1; gx += gap) {
      const x = Math.round(gx + dice(gx, 1, gz, salt) * (gap - 1)), z = Math.round(gz + dice(gx, 2, gz, salt) * (gap - 1)), h = this.ground(x, z);
      if (x > x1 || z > z1 || Math.abs(x) > 78 || Math.abs(z) > 78 || h < this.sea + 1 && this.sea > -900 || !this.isFree(x, z, room) || !this.free(x, h + 1, z) || this.near(x, z)) continue;
      const steep = Math.max(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => Math.abs(this.ground(x + a, z + b) - h)));
      if (steep > 2) continue;
      plant(x, h + 1, z, dice(x, 3, z, salt));
      this.take(x - 1, z - 1, x + 1, z + 1);
    }
  }
  private near(x: number, z: number, r = 3): boolean { return (this.c.marks.start ?? []).some((m) => Math.hypot(m.x - x, m.z - z) < r) || (this.c.marks.drop ?? []).some((m) => Math.hypot(m.x - x, m.z - z) < r + 1) || (this.c.marks.chest ?? []).some((m) => Math.hypot(m.x - x, m.z - z) < 2); }
  /** Small plants on whatever is free: what grows at a place, or nothing. */
  strew(much: number, salt: number, what: (x: number, h: number, z: number, roll: number) => string | null): void {
    for (let z = -WIDE; z <= WIDE; z++) for (let x = -WIDE; x <= WIDE; x++) {
      if (dice(x, 5, z, salt) >= much) continue;
      const h = this.ground(x, z), i = (z + WIDE) * N + x + WIDE;
      if (h < this.sea || this.taken[i] === 1 && !this.free(x, h + 1, z) || this.taken[i] === 1 || !this.free(x, h + 1, z) || this.near(x, z, 1.2)) continue;
      const n = what(x, h, z, dice(x, 6, z, salt));
      if (n) { this.set(x, h + 1, z, n); if (/^(tall_grass|large_fern|rose_bush|lilac|peony|sunflower|tall_dry_grass)$/.test(n) && n !== 'tall_dry_grass') this.set(x, h + 2, z, `${n}_upper`); }
    }
  }
  /** A chest out in the land, with something beside it that catches the eye. */
  cache(x: number, z: number, tier: number, face: Face, beside: string = 'barrel'): void { const h = this.ground(x, z) + 1; this.box(x, h, z, x, h + 1, z, 'air'); this.loot(x, h, z, tier, face); const s = AWAY[face], a = x + s[1], b = z + s[0]; if (this.free(a, this.ground(a, b) + 1, b)) this.set(a, this.ground(a, b) + 1, b, beside); this.take(x - 1, z - 1, x + 1, z + 1); }
  /** One of the places people start at, and four marks there looking to the middle. */
  startAt(of: number, x: number, z: number): void {
    const a = Math.atan2(x, z);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const sx = x + dx, sz = z + dz; this.c.mark('start', sx, Y + this.ground(sx, sz) + 1, sz, { of, yaw: a }); }
    this.take(x - 2, z - 2, x + 2, z + 2);
  }
  /** Where a crate may come down: nothing over it. */
  dropAt(...all: (readonly [number, number, number?])[]): void { for (const [x, z, h] of all) { this.c.mark('drop', x, Y + (h ?? this.ground(x, z) + 1), z); if (h === undefined) this.take(x - 1, z - 1, x + 1, z + 1); } }

  /** A way under the ground from place to place (heights of the feet), with a lining, and steps where it climbs. */
  tunnel(pts: readonly (readonly [number, number, number])[], r: number, o: { floor: Paint; wall: Paint; steps: string; high?: number; light?: string; every?: number }): void {
    const high = o.high ?? 3, cells = new Map<number, { x: number; z: number; h: number; d: number }>(), key = (x: number, z: number) => (z + 100) * 256 + x + 100;
    let run = 0; const lights: [number, number, number][] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ah, az] = pts[i], [bx, bh, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, len = Math.sqrt(l), out = r + 1;
      for (let z = Math.floor(Math.min(az, bz) - out); z <= Math.max(az, bz) + out + 1; z++) for (let x = Math.floor(Math.min(ax, bx) - out); x <= Math.max(ax, bx) + out + 1; x++) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)), d = Math.hypot(x - ax - dx * t, z - az - dz * t), k = key(x, z), was = cells.get(k);
        if (d <= out + 0.4 && (!was || d < was.d)) cells.set(k, { x, z, h: Math.round(ah + (bh - ah) * t), d });
      }
      for (let t = 0; t < len; t++) if (++run % (o.every ?? 9) === 4) lights.push([Math.round(ax + dx * t / len), Math.round(ah + (bh - ah) * t / len), Math.round(az + dz * t / len)]);
    }
    for (const q of cells.values()) if (q.d > r + 0.4) for (let h = q.h - 1; h <= q.h + high; h++) if (!this.free(q.x, h, q.z) && h <= this.ground(q.x, q.z)) this.set(q.x, h, q.z, o.wall);
    const inside = [...cells.values()].filter((q) => q.d <= r + 0.4);
    for (const q of inside) { if (q.h + high <= this.ground(q.x, q.z)) this.set(q.x, q.h + high, q.z, o.wall); this.box(q.x, q.h, q.z, q.x, q.h + high - 1, q.z, 'air'); }
    for (const q of inside) if (this.free(q.x, q.h - 1, q.z) || IS_SOLID[this.there(q.x, q.h - 1, q.z)]) this.set(q.x, q.h - 1, q.z, o.floor);
    for (const q of inside) { const up = FACES.find((f) => { const n = cells.get(key(q.x + AWAY[f][0], q.z + AWAY[f][1])); return n && n.d <= r + 0.4 && n.h === q.h + 1; }); if (!up) continue; this.stair(q.x, q.h, q.z, o.steps, up); if (!this.free(q.x, q.h + high, q.z)) this.set(q.x, q.h + high, q.z, 'air'); if (q.h + high + 1 <= this.ground(q.x, q.z)) this.set(q.x, q.h + high + 1, q.z, o.wall); }
    if (o.light) for (const [x, h, z] of lights) if (this.free(x, h + high - 1, z) && !this.free(x, h + high, z)) this.set(x, h + high - 1, z, `${o.light}_hanging`);
  }
  /** A room under the ground: walls, floor and lid, and nothing in it. Heights of the feet and of the room. */
  vault(x0: number, z0: number, x1: number, z1: number, h: number, high: number, wall: Paint, floor: Paint, lid: Paint = wall): void {
    this.box(x0 - 1, h - 1, z0 - 1, x1 + 1, h + high, z1 + 1, wall); this.box(x0, h + high, z0, x1, h + high, z1, lid); this.box(x0, h - 1, z0, x1, h - 1, z1, floor); this.box(x0, h, z0, x1, h + high - 1, z1, 'air');
  }
}
