import { getItem } from '../inventory/items';

/** One block of a building: where it goes (from the middle of the front, y 0 being the ground itself), and what. */
export interface Cell {
  x: number; y: number; z: number;
  /** The item to put there; null: nothing may be there. */
  item: string | null;
  /** The upper half (slabs, stairs upside down). */
  half?: 1;
  /** Which way to look while putting it: stairs rise that way, doors open away. */
  yaw?: number;
  /** Which neighbour to put it against. */
  on?: [number, number, number];
  /** Water is poured, farmland tilled. */
  kind?: 'water' | 'till';
  /** Goes in after everything else (doors, lights, furniture). */
  late?: boolean;
}
export interface Plan { name: string; cells: Cell[]; width: number; depth: number; height: number }

export interface Palette { wall: string; frame: string; floor: string; roof: string; glass: string; door: string; wood: string; light: string; trim: string }
const id = (n: string): string => `blockbound:${n}`;
const has = (n: string): boolean => !!getItem(id(n));

const WOODS = ['pale_oak', 'dark_oak', 'oak', 'birch', 'spruce', 'jungle', 'acacia', 'crimson', 'warped', 'cherry', 'mangrove', 'poplar', 'bamboo'];
/** What somebody means by a word for a material. */
const STUFF: [RegExp, Partial<Palette>][] = [
  [/stone ?bricks?/, { wall: 'stone_bricks', frame: 'polished_andesite', roof: 'stone_brick', floor: 'polished_andesite', trim: 'chiseled_stone_bricks' }],
  [/deepslate/, { wall: 'deepslate_bricks', frame: 'polished_deepslate', roof: 'deepslate_tile', floor: 'deepslate_tiles', trim: 'chiseled_deepslate' }],
  [/cobble(stone)?/, { wall: 'cobblestone', frame: 'cobblestone', roof: 'cobblestone', floor: 'cobblestone', trim: 'cobblestone' }],
  [/red ?sandstone/, { wall: 'red_sandstone', frame: 'cut_red_sandstone', roof: 'red_sandstone', floor: 'smooth_red_sandstone', trim: 'chiseled_red_sandstone' }],
  [/sand ?stone|desert/, { wall: 'sandstone', frame: 'cut_sandstone', roof: 'sandstone', floor: 'smooth_sandstone', trim: 'chiseled_sandstone' }],
  [/quartz|modern|white/, { wall: 'smooth_quartz', frame: 'quartz_pillar', roof: 'quartz', floor: 'polished_diorite', trim: 'chiseled_quartz_block' }],
  [/purpur|\bend\b/, { wall: 'purpur_block', frame: 'purpur_pillar', roof: 'purpur', floor: 'end_stone_bricks', trim: 'end_stone_bricks' }],
  [/nether ?bricks?/, { wall: 'nether_bricks', frame: 'red_nether_bricks', roof: 'nether_brick', floor: 'red_nether_bricks', trim: 'chiseled_nether_bricks' }],
  [/blackstone|black/, { wall: 'polished_blackstone_bricks', frame: 'polished_blackstone', roof: 'polished_blackstone_brick', floor: 'polished_blackstone', trim: 'chiseled_polished_blackstone' }],
  [/prismarine|ocean/, { wall: 'prismarine_bricks', frame: 'dark_prismarine', roof: 'dark_prismarine', floor: 'prismarine', trim: 'sea_lantern', light: 'sea_lantern' }],
  [/mud/, { wall: 'mud_bricks', frame: 'packed_mud', roof: 'mud_brick', floor: 'packed_mud', trim: 'packed_mud' }],
  [/bricks?/, { wall: 'bricks', frame: 'spruce_log', roof: 'brick', floor: 'spruce_planks', trim: 'stone_bricks' }],
  [/copper/, { wall: 'cut_copper', frame: 'copper_block', roof: 'cut_copper', floor: 'copper_block', trim: 'chiseled_copper' }],
  [/gold(en)?/, { wall: 'gold_block', frame: 'gold_block', roof: 'quartz', floor: 'gold_block', trim: 'gold_block' }],
  [/diamond/, { wall: 'diamond_block', frame: 'diamond_block', roof: 'quartz', floor: 'diamond_block', trim: 'diamond_block' }],
  [/emerald/, { wall: 'emerald_block', frame: 'emerald_block', roof: 'quartz', floor: 'emerald_block', trim: 'emerald_block' }],
  [/iron/, { wall: 'iron_block', frame: 'iron_block', roof: 'quartz', floor: 'polished_andesite', trim: 'iron_block' }],
  [/glass/, { wall: 'glass', frame: 'smooth_quartz', roof: 'quartz', floor: 'smooth_quartz', trim: 'glass' }],
  [/snow|ice/, { wall: 'snow_block', frame: 'packed_ice', roof: 'quartz', floor: 'snow_block', trim: 'blue_ice' }],
  [/stone/, { wall: 'stone_bricks', frame: 'cobblestone', roof: 'stone_brick', floor: 'cobblestone', trim: 'stone_bricks' }],
  [/dirt/, { wall: 'dirt', frame: 'dirt', roof: 'oak', floor: 'dirt', trim: 'dirt' }],
];
const wooden = (w: string): Palette => ({ wall: `${w}_planks`, frame: /crimson|warped/.test(w) ? `${w}_stem` : w === 'bamboo' ? 'bamboo_block' : `${w}_log`, floor: `${w}_planks`, roof: w, glass: 'glass_pane', door: `${w}_door`, wood: w, light: 'torch', trim: `${w}_planks` });
/** The materials of a building, by the words used for them. `plain`: of what the land gives easily. */
export function paletteFor(words: string, plain: boolean, wood = 'oak'): { palette: Palette; asked: boolean } {
  const w = WOODS.find((k) => new RegExp(k.replace('_', ' ?')).test(words)) ?? (/dark/.test(words) ? 'dark_oak' : wood), base = wooden(w);
  const colour = /(light blue|light gray|magenta|orange|yellow|lime|pink|gray|cyan|purple|blue|brown|green|red|black|white)( wool| terracotta)?/.exec(words), stuff = STUFF.find(([re]) => re.test(words));
  if (colour?.[2] && has(`${colour[1].replace(' ', '_')}_wool`)) { const c = colour[1].replace(' ', '_'), t = /terracotta/.test(words) ? 'terracotta' : 'wool'; return { palette: { ...base, wall: `${c}_${t}`, trim: `${c}_${t}` }, asked: true }; }
  if (stuff) return { palette: { ...base, ...stuff[1] }, asked: true };
  if (colour && has(`${colour[1].replace(' ', '_')}_wool`)) { const c = `${colour[1].replace(' ', '_')}_wool`; return { palette: { ...base, wall: c, trim: c }, asked: true }; }
  const asked = WOODS.some((k) => new RegExp(k.replace('_', ' ?')).test(words)) || /wood/.test(words);
  if (plain) return { palette: { ...base, floor: 'cobblestone', glass: '' }, asked };
  return { palette: { ...base, floor: w === 'spruce' ? 'dark_oak_planks' : 'spruce_planks', trim: 'stone_bricks' }, asked };
}

// Which way one looks (yaw 0 is towards -z; the front of a building is at +z, where its owner stands).
const N = 0, S = Math.PI, W = Math.PI / 2, E = -Math.PI / 2;

/** Puts cells together; the last word on a cell counts. */
class Drawing {
  private readonly map = new Map<string, Cell>();
  constructor(readonly p: Palette) {}
  set(x: number, y: number, z: number, item: string | null, more: Partial<Cell> = {}): void {
    if (item === '') return;
    const full = item && !item.includes(':') ? id(item) : item;
    if (full && !getItem(full)) return;
    this.map.set(`${x},${y},${z}`, { x, y, z, item: full, ...more });
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, item: string | null): void { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, item); }
  /** Four walls. */
  ring(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, item: string): void { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || z === z0 || z === z1) this.set(x, y, z, item); }
  door(x: number, y: number, z: number, yaw = N): void { this.set(x, y + 1, z, null); this.set(x, y, z, this.p.door, { yaw, late: true, on: [0, -1, 0] }); this.skip.add(`${x},${y + 1},${z}`); }
  /** The upper half of a door comes by itself. */
  private readonly skip = new Set<string>();
  light(x: number, y: number, z: number): void { this.set(x, y, z, this.p.light, { late: true }); }
  stairs(x: number, y: number, z: number, yaw: number, half?: 1): void { this.set(x, y, z, has(`${this.p.roof}_stairs`) ? `${this.p.roof}_stairs` : this.p.wall, { yaw, half }); }
  slab(x: number, y: number, z: number, half?: 1): void { this.set(x, y, z, has(`${this.p.roof}_slab`) ? `${this.p.roof}_slab` : this.p.wall, { half }); }
  /** A roof with its ridge along x over a box. */
  gable(x0: number, x1: number, y: number, z0: number, z1: number): number {
    let a = z0 - 1, b = z1 + 1, h = y;
    for (; a < b; a++, b--, h++) {
      for (let x = x0 - 1; x <= x1 + 1; x++) { this.stairs(x, h, a, S); this.stairs(x, h, b, N); }
      for (let z = a + 1; z < b; z++) { this.set(x0, h, z, this.p.wall); this.set(x1, h, z, this.p.wall); for (let x = x0 + 1; x < x1; x++) this.set(x, h, z, null); }
    }
    if (a === b) { for (let x = x0 - 1; x <= x1 + 1; x++) this.slab(x, h, a); h++; }
    return h;
  }
  done(name: string): Plan {
    // What is filled with water is dug out before.
    const wet = [...this.map.values()].filter((c) => c.kind === 'water').map((c): Cell => ({ x: c.x, y: c.y, z: c.z, item: null }));
    const cells = [...wet, ...this.map.values()].filter((c) => c.item || !this.skip.has(`${c.x},${c.y},${c.z}`)), at = (f: (c: Cell) => number) => cells.map(f);
    const span = (v: number[]) => v.reduce((m, n) => Math.max(m, n), -Infinity) - v.reduce((m, n) => Math.min(m, n), Infinity) + 1;
    return { name, cells, width: span(at((c) => c.x)), depth: span(at((c) => c.z)), height: span(at((c) => c.y)) };
  }
}

function house(d: Drawing, s: number, plain: boolean, floors = 1): void {
  const p = d.p, w = [2, 3, 4, 6][s], l = [4, 6, 8, 11][s], h = 3 + (s > 1 ? 1 : 0);
  let y = 0;
  d.box(-w, 0, -l, w, 0, 0, p.floor);
  for (let f = 0; f < floors; f++) {
    d.box(-w + 1, y + 1, -l + 1, w - 1, y + h, -1, null);
    d.ring(-w, y + 1, -l, w, y + h, 0, p.wall);
    for (const [x, z] of [[-w, 0], [w, 0], [-w, -l], [w, -l]]) for (let k = 1; k <= h; k++) d.set(x, y + k, z, p.frame);
    // Windows, two high in a tall room, never beside the door.
    for (let z = -2; z > -l + 1; z -= 3) for (const x of [-w, w]) for (let k = 2; k <= h - 1; k++) d.set(x, y + k, z, p.glass || null);
    for (let x = -w + 2; x <= w - 2; x += 2) { for (let k = 2; k <= h - 1; k++) { d.set(x, y + k, -l, p.glass || null); if (Math.abs(x) > 1 || f > 0) d.set(x, y + k, 0, p.glass || null); } }
    if (f < floors - 1) {
      d.box(-w + 1, y + h + 1, -l + 1, w - 1, y + h + 1, -1, p.floor); d.ring(-w, y + h + 1, -l, w, y + h + 1, 0, p.frame);
      // A ladder up the back wall, through a hole in the ceiling.
      for (let k = 1; k <= h + 1; k++) d.set(-w + 1, y + k, -l + 1, 'ladder', { on: [0, 0, -1], late: true });
    }
    for (const [x, z] of plain ? [[w - 1, -1]] : [[w - 1, -1], [w - 1, -l + 1], [-w + 1, -1]]) d.light(x, y + 1, z);
    y += h + 1;
  }
  d.gable(-w, w, y, -l, 0);
  d.door(0, 1, 0);
  if (p.glass) {
    d.set(-w + 1, 1, -2, 'crafting_table', { late: true }); d.set(-w + 1, 1, -3, 'furnace', { yaw: W, late: true });
    d.set(w - 1, 1, -3, 'chest', { yaw: E, late: true }); if (l > 5) d.set(w - 1, 1, -4, 'chest', { yaw: E, late: true });
    if (floors === 1 && l > 5) d.set(-1, 1, -l + 2, 'white_bed', { yaw: N, late: true });
    if (s > 1) for (let x = 0; x < 3; x++) d.set(x, 1, -l + 1, 'bookshelf', { late: true });
    for (const x of [-1, 1]) d.set(x, 1, 1, 'lantern', { late: true });
  } else d.set(-w + 1, 1, -2, 'crafting_table', { late: true });
}

function tower(d: Drawing, x0: number, z0: number, r: number, h: number, up = true): void {
  const p = d.p, inside = (x: number, z: number, q = r) => Math.hypot(x, z) <= q + 0.35;
  for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) {
    if (!inside(x, z)) continue;
    const edge = !inside(x + 1, z) || !inside(x - 1, z) || !inside(x, z + 1) || !inside(x, z - 1);
    d.set(x0 + x, 0, z0 + z, p.floor);
    for (let y = 1; y <= h; y++) d.set(x0 + x, y, z0 + z, edge ? (y % 5 === 0 ? p.trim : p.wall) : y % 5 === 0 ? p.floor : null);
    if (edge) { d.set(x0 + x, h + 1, z0 + z, p.wall); if ((x + z) % 2 === 0) d.set(x0 + x, h + 2, z0 + z, p.wall); }
  }
  for (let y = 3; y < h; y += 5) for (const [x, z] of up ? [[r, 0], [-r, 0]] : [[r, 0], [-r, 0], [0, -r]]) d.set(x0 + x, y, z0 + z, p.glass || null); // (the ladder needs its wall)
  if (up) for (let y = 1; y <= h; y++) d.set(x0, y, z0 - r + 1, 'ladder', { on: [0, 0, -1], late: true });
  for (let y = 1; y < h + 1; y += 5) if (r > 1) d.light(x0 + r - 1, y, z0);
  if (up) d.door(x0, 1, z0 + r);
}

function castle(d: Drawing, s: number): void {
  const p = d.p, w = [9, 12, 16, 20][s], h = [5, 6, 7, 8][s], r = s > 0 ? 3 : 2, zs = -w * 2;
  d.box(-w, 0, zs, w, 0, 0, p.floor);
  for (const [ax, az, bx, bz] of [[-w, 0, w, 0], [-w, zs, w, zs], [-w, zs, -w, 0], [w, zs, w, 0]]) {
    d.box(ax, 1, az, bx, h, bz, p.wall);
    for (let x = ax; x <= bx; x++) for (let z = az; z <= bz; z++) if ((x + z) % 2 === 0) d.set(x, h + 1, z, p.wall);
  }
  for (const [x, z] of [[-w, 0], [w, 0], [-w, zs], [w, zs]]) tower(d, x, z, r, h + 4, false);
  // The gate, and the keep in the middle of the yard.
  d.box(-1, 1, 0, 1, 3, 0, null); d.set(-2, 1, 1, 'lantern', { late: true }); d.set(2, 1, 1, 'lantern', { late: true });
  for (let y = 1; y <= 4; y++) for (const x of [-2, 2]) d.set(x, y, 0, p.trim);
  const k = Math.floor(w / 2.4), zc = -w;
  d.ring(-k, 1, zc - k, k, h + 3, zc + k, p.wall); d.box(-k + 1, 1, zc - k + 1, k - 1, h + 3, zc + k - 1, null);
  d.box(-k + 1, 5, zc - k + 1, k - 1, 5, zc + k - 1, p.floor); d.box(-k, h + 4, zc - k, k, h + 4, zc + k, p.floor);
  for (let i = -k; i <= k; i += 2) for (const [x, z] of [[i, zc - k], [i, zc + k], [-k, zc + i], [k, zc + i]]) d.set(x, h + 5, z, p.wall);
  for (const y of [3, 7]) for (let i = -k + 2; i <= k - 2; i += 2) for (const [x, z] of [[-k, zc + i], [k, zc + i], [i, zc - k]]) d.set(x, y, z, p.glass || null);
  for (let y = 1; y <= h + 4; y++) d.set(-k + 1, y, zc - k + 1, 'ladder', { on: [0, 0, -1], late: true });
  for (const y of [1, 6]) { d.light(k - 1, y, zc); d.light(0, y, zc - k + 1); }
  d.door(0, 1, zc + k);
}

/** Everything companions know how to build, and what it is called. */
const KNOWN: [RegExp, string, (d: Drawing, s: number, plain: boolean, words: string, n: number | null) => void][] = [
  [/castle|fort(ress)?|palace/, 'castle', (d, s) => castle(d, s)],
  [/mansion|villa\b/, 'mansion', (d, s, plain) => house(d, Math.max(2, s), plain, 2)],
  [/(two|2|three|3)[ -]?(stor(e?y|ies)|floors?)/, 'house', (d, s, plain, w) => house(d, s, plain, /three|3/.test(w) ? 3 : 2)],
  [/sky ?scraper|(high ?rise|apartment|office)/, 'skyscraper', (d, s, _p, _w, n) => {
    const w = 3 + s, h = Math.min(60, n ?? 18 + s * 10);
    d.box(-w, 0, -w * 2, w, 0, 0, d.p.floor);
    for (let y = 1; y <= h; y++) { d.ring(-w, y, -w * 2, w, y, 0, y % 4 === 0 ? d.p.wall : d.p.glass || 'glass'); for (const [x, z] of [[-w, 0], [w, 0], [-w, -w * 2], [w, -w * 2]]) d.set(x, y, z, d.p.frame); d.set(-w + 1, y, -w * 2, d.p.frame); d.box(-w + 1, y, -w * 2 + 1, w - 1, y, -1, y % 4 === 0 ? d.p.floor : null); if (y % 4 === 1) d.light(w - 1, y, -w); d.set(-w + 1, y, -w * 2 + 1, 'ladder', { on: [0, 0, -1], late: true }); }
    d.box(-w, h + 1, -w * 2, w, h + 1, 0, d.p.wall); d.door(0, 1, 0);
  }],
  [/light ?house/, 'lighthouse', (d, s) => {
    const h = 14 + s * 4; tower(d, 0, -2, 2, h);
    d.box(-1, h + 1, -3, 1, h + 1, -1, d.p.floor); d.set(0, h + 2, -2, 'glowstone'); d.set(0, h + 3, -2, 'glowstone');
    for (const [x, z] of [[-1, -3], [1, -3], [-1, -1], [1, -1]]) { d.set(x, h + 2, z, 'glass'); d.set(x, h + 3, z, 'glass'); }
    d.box(-1, h + 4, -3, 1, h + 4, -1, d.p.wall); d.set(0, h + 5, -2, d.p.trim);
  }],
  [/watch ?tower|tower/, 'tower', (d, s, _p, _w, n) => tower(d, 0, -3, s > 1 ? 4 : 3, Math.max(5, Math.min(60, n ?? 10 + s * 5)))],
  [/pyramid/, 'pyramid', (d, s, _p, _w, n) => { const r = Math.min(24, n ? Math.ceil(n / 2) : 5 + s * 4); for (let y = 0; y <= r; y++) d.ring(-r + y, y + 1, -2 * r + y, r - y, y + 1, -y, d.p.wall); d.box(0, 1, 0, 0, 2, 0, null); d.box(0, 1, -1, 0, 2, -1, null); }],
  [/fountain/, 'fountain', (d, s) => {
    const r = 2 + s; for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (Math.hypot(x, z) <= r + 0.4) { d.set(x, 0, z - r, d.p.trim); const edge = Math.hypot(x, z) > r - 0.7; d.set(x, 1, z - r, edge ? d.p.wall : null); }
    for (let y = 1; y <= 3; y++) d.set(0, y, -r, d.p.frame); d.set(0, 4, -r, 'water_bucket', { kind: 'water', late: true });
  }],
  [/(swimming )?pool|pond/, 'pool', (d, s) => { const w = 2 + s, l = 5 + s * 2; d.box(-w - 1, 0, -l - 1, w + 1, 0, 0, d.p.wall); d.box(-w, -1, -l, w, 0, -1, null); d.box(-w, -2, -l, w, -2, -1, d.p.wall); d.ring(-w - 1, -1, -l - 1, w + 1, -1, 0, d.p.wall); for (let z = -l; z <= -1; z++) for (let x = -w; x <= w; x++) { d.set(x, -1, z, 'water_bucket', { kind: 'water', late: true }); d.set(x, 0, z, 'water_bucket', { kind: 'water', late: true }); } }],
  [/barn|stable/, 'barn', (d, s, plain) => { const w = 4 + s, l = 8 + s * 2; d.box(-w, 0, -l, w, 0, 0, plain ? 'dirt' : 'hay_block'); d.ring(-w, 1, -l, w, 4, 0, d.p.wall); d.box(-w + 1, 1, -l + 1, w - 1, 4, -1, null); for (const [x, z] of [[-w, 0], [w, 0], [-w, -l], [w, -l]]) d.box(x, 1, z, x, 4, z, d.p.frame); d.gable(-w, w, 5, -l, 0); d.box(-1, 1, 0, 1, 3, 0, null); d.light(w - 1, 1, -l + 1); d.light(-w + 1, 1, -l + 1); }],
  [/pen\b|corral|animal (enclosure|farm)|fence/, 'pen', (d, s, _p, _w, n) => { const w = n ? Math.floor(n / 2) : 3 + s * 2, l = w * 2, f = `${d.p.wood}_fence`; d.ring(-w, 1, -l, w, 1, 0, f); d.set(0, 1, 0, `${d.p.wood}_fence_gate`, { yaw: N, late: true }); for (const [x, z] of [[-w, 0], [w, 0], [-w, -l], [w, -l]]) d.light(x, 2, z); }],
  [/farm|garden|field/, 'farm', (d, s) => {
    const w = [4, 4, 9, 13][s], l = [8, 8, 9, 17][s];
    d.ring(-w - 1, 0, -l - 1, w + 1, 0, 0, `${d.p.wood}_log`);
    for (let z = -l; z <= -1; z++) for (let x = -w; x <= w; x++) {
      if ((x % 9 === 0) && (z + 4) % 9 === 0) { d.set(x, -1, z, 'dirt'); d.set(x, 0, z, 'water_bucket', { kind: 'water', late: true }); continue; }
      d.set(x, 0, z, 'dirt', { kind: 'till' }); d.set(x, 1, z, 'wheat_seeds', { late: true, on: [0, -1, 0] });
    }
    for (const [x, z] of [[-w - 1, 0], [w + 1, 0], [-w - 1, -l - 1], [w + 1, -l - 1]]) d.light(x, 1, z);
  }],
  [/well\b/, 'well', (d) => { d.ring(-1, 0, -2, 1, 1, 0, d.p.trim); d.box(0, -2, -1, 0, -2, -1, d.p.trim); d.ring(-1, -1, -2, 1, -1, 0, d.p.trim); for (const y of [-1, 0]) d.set(0, y, -1, 'water_bucket', { kind: 'water' }); for (const [x, z] of [[-1, 0], [1, 0], [-1, -2], [1, -2]]) d.box(x, 2, z, x, 3, z, `${d.p.wood}_fence`); d.box(-1, 4, -2, 1, 4, 0, d.p.wall); }],
  [/bridge/, 'bridge', (d, s, _p, _w, n) => { const l = Math.min(80, n ?? 12 + s * 6); for (let z = -l; z <= 0; z++) { for (let x = -1; x <= 1; x++) d.set(x, 0, z, d.p.wall); for (const x of [-2, 2]) { d.set(x, 0, z, d.p.wall); d.set(x, 1, z, `${d.p.wood}_fence`); } if (z % 6 === 0) for (const x of [-2, 2]) d.light(x, 2, z); } }],
  [/road|path\b|street/, 'road', (d, _s, _p, _w, n) => { const l = Math.min(80, n ?? 20); for (let z = -l; z <= 0; z++) { for (let x = -1; x <= 1; x++) { d.set(x, 0, z, 'gravel'); } for (const x of [-2, 2]) d.set(x, 0, z, d.p.trim); if (z % 8 === 0) for (const x of [-2, 2]) { d.set(x, 1, z, `${d.p.wood}_fence`); d.set(x, 2, z, 'lantern', { late: true }); } } }],
  [/wall/, 'wall', (d, s, _p, w, n) => { const l = Math.min(80, n ?? 12 + s * 6), h = +(/(\d+) (?:high|tall)/.exec(w)?.[1] ?? 3 + s); for (let x = 0; x < l; x++) { const at = x - Math.floor(l / 2); d.box(at, 1, 0, at, Math.min(20, h), 0, d.p.wall); if (x % 2 === 0) d.set(at, Math.min(20, h) + 1, 0, d.p.wall); } }],
  [/dome|igloo/, 'dome', (d, s) => { const r = 3 + s; for (let y = 0; y <= r; y++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) { const q = Math.hypot(x, y, z); if (q <= r + 0.4) d.set(x, y, z - r, q > r - 0.7 ? d.p.wall : y === 0 ? d.p.floor : null); } d.box(0, 1, 0, 0, 2, 0, null); d.light(1, 1, -r); }],
  [/nether portal|portal/, 'portal', (d) => { for (let y = 0; y <= 4; y++) for (let x = -1; x <= 2; x++) { const side = x === -1 || x === 2, end = y === 0 || y === 4; if (side || end) d.set(x, y, 0, 'obsidian'); } }],
  [/platform|floor|square|plaza/, 'platform', (d, s, _p, _w, n) => { const w = Math.min(20, Math.floor((n ?? 7 + s * 4) / 2)); d.box(-w, 0, -w * 2, w, 0, 0, d.p.floor); }],
  [/stair(s|case)/, 'staircase', (d, s, _p, _w, n) => { const h = Math.min(40, n ?? 6 + s * 4); for (let k = 0; k < h; k++) for (let x = -1; x <= 1; x++) { d.stairs(x, k + 1, -k, N); if (k) d.set(x, k, -k, d.p.wall); } }],
  [/arch\b/, 'arch', (d, s) => { const r = 3 + s; for (let y = 1; y <= r + 2; y++) for (let x = -r; x <= r; x++) { const q = Math.hypot(x, Math.max(0, y - 2)); if (q <= r + 0.4 && q > r - 0.8) for (const z of [-1, 0]) d.set(x, y, z, d.p.wall); } }],
  [/statue|monument|obelisk/, 'monument', (d, s) => { const h = 8 + s * 4; d.box(-2, 1, -4, 2, 1, 0, d.p.trim); d.box(-1, 2, -3, 1, 2, -1, d.p.wall); d.box(0, 3, -2, 0, h, -2, d.p.frame); d.set(0, h + 1, -2, 'glowstone'); }],
  [/shelter|hut|cabin|shack/, 'hut', (d, _s, plain) => house(d, 0, plain)],
  [/house|home|base|cottage|place to (live|stay|sleep)/, 'house', (d, s, plain) => house(d, s, plain)],
];
export const buildable = (words: string): boolean => KNOWN.some(([re]) => re.test(words));
export const BUILDINGS = 'house, mansion, castle, tower, lighthouse, skyscraper, barn, pen, farm, wall, bridge, road, pool, fountain, well, pyramid, dome, arch, monument, staircase and portal';

/** 0 small to 3 huge, by the words for it. */
export const sizeOf = (words: string, usual = 1): number => (/tiny|small|little|mini/.test(words) ? 0 : /huge|giant|gigantic|massive|enormous/.test(words) ? 3 : /big|large|tall/.test(words) ? 2 : usual);

/** The plan of what is asked for. */
export function draw(words: string, survival: boolean, wood = 'oak'): Plan | null {
  const k = KNOWN.find(([re]) => re.test(words));
  if (!k) return null;
  const mats = words.replace(k[0], ' '), { palette } = paletteFor(mats, survival, wood);
  if (/castle|tower|lighthouse|pyramid|fountain|well|pool|monument|arch|wall/.test(k[1]) && !paletteFor(mats, survival, wood).asked) Object.assign(palette, survival ? { wall: 'cobblestone', frame: 'cobblestone', roof: 'cobblestone', floor: 'cobblestone', trim: 'cobblestone' } : k[1] === 'pyramid' ? { wall: 'sandstone' } : { wall: 'stone_bricks', frame: 'stone_bricks', roof: 'stone_brick', floor: 'polished_andesite', trim: 'chiseled_stone_bricks' });
  const d = new Drawing(palette), n = /(\d+)/.exec(words.replace(/(two|2|three|3)[ -]?(stor|floor)/, ''));
  k[2](d, sizeOf(words, survival ? 0 : 1), survival, words, n ? +n[1] : null);
  return d.done(k[1]);
}

/** Turn a plan by quarters and set it down: `quarters` 0 has its front at +z. */
export function placed(plan: Plan, x: number, y: number, z: number, quarters: number): Cell[] {
  return plan.cells.map((c) => {
    let [cx, cz] = [c.x, c.z], on = c.on, yaw = c.yaw;
    for (let i = 0; i < quarters; i++) { [cx, cz] = [-cz, cx]; if (on) on = [-on[2], on[1], on[0]]; if (yaw !== undefined) yaw -= Math.PI / 2; }
    return { ...c, x: x + cx, y: y + c.y, z: z + cz, on, yaw };
  });
}
