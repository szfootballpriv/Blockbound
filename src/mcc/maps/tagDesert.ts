import { type Canvas, dice, mix } from './Canvas';
import { Court } from './arena';

/**
 * A dig in the desert: a pit in steps down to an old street, four obelisks at
 * its corners, a pyramid with a way through and over it, a pillared temple, an
 * aqueduct to run along, and the tents of those who dig.
 */
export function drawObelisks(c: Canvas): void {
  c.biome = () => 'desert';
  const o = new Court(c, 30, 30), sand = mix('sandstone', 6, 'smooth_sandstone', 2, 'cut_sandstone', 2), dark = mix('red_sandstone', 5, 'cut_red_sandstone', 2, 'smooth_red_sandstone', 1);
  o.frame({
    floor: (x, h, z) => (dice(Math.floor(x / 3), 1, Math.floor(z / 3), 2) < 0.2 ? 'smooth_sandstone' : mix('sand', 9, 'sandstone', 2)(x, h, z)), under: (_x, h) => (h > -2 ? 'sandstone' : h % 2 ? 'cut_sandstone' : 'smooth_sandstone'), high: 10, trim: 'cut_red_sandstone',
    wall: (x, h, z) => { const k = (x + z + 200) % 8; return h === 0 || h === 7 ? 'cut_red_sandstone' : k === 0 ? 'chiseled_sandstone' : h === 4 && k % 2 ? 'blue_terracotta' : h === 3 || h === 5 ? 'smooth_sandstone' : 'sandstone'; },
    room: sand, roomFloor: 'smooth_sandstone', roof: 'cut_sandstone', light: 'ochre_froglight', runs: [[-3, -28], [3, -28], [-10, -28], [6, -28]],
  });
  // --- The pit: terraces, each two deep, with steps and ramps ---------------------------------------------
  for (let i = 0; i < 3; i++) { const r = 13 - i * 3, h = -2 * i - 1; o.box(-r, h - 1, -r, r, 0, r, 'air'); o.box(-r, h - 1, -r, r, h - 1, r, (x, y, z) => (Math.max(Math.abs(x), Math.abs(z)) === r ? 'cut_sandstone' : sand(x, y, z))); }
  for (const [x, z, f] of [[-1, 13, 'south'], [-1, -13, 'north'], [13, -1, 'east'], [-13, -1, 'west']] as const) for (let i = 0; i < 3; i++) { const d = i * 3, s = f === 'south' ? -1 : f === 'north' ? 1 : 0, e = f === 'east' ? -1 : f === 'west' ? 1 : 0; o.flight(x + e * (d + 1), -2 * i - 2, z + s * (d + 1), f, 2, 'sandstone', { wide: 3, under: 'sandstone' }); }
  // An old street at the bottom, a well in the middle, and passages that lead out of it.
  o.box(-7, -7, -7, 7, -7, 7, (x, h, z) => (Math.abs(x) <= 1 || Math.abs(z) <= 1 ? 'smooth_red_sandstone' : sand(x, h, z))); o.box(-7, -6, -7, 7, -6, 7, 'air'); o.disc(0, -6, 0, 2.5, 'chiseled_sandstone', 1.5); o.disc(0, -6, 0, 1.4, 'lapis_block');
  for (const [x, z] of [[-5, -5], [5, 5], [5, -5], [-5, 5]]) { o.box(x, -6, z, x, -4 + (x > 0 ? 1 : 0), z, 'cut_sandstone'); o.set(x, -3 + (x > 0 ? 1 : 0), z, 'ochre_froglight'); }
  const tunnel = (x0: number, z0: number, x1: number, z1: number) => { o.box(x0, -7, z0, x1, -7, z1, 'smooth_red_sandstone'); o.box(x0, -6, z0, x1, -4, z1, 'air'); };
  tunnel(-26, -5, -8, -3); tunnel(-26, -5, -24, 14); o.flight(-26, -7, 15, 'south', 7, 'red_sandstone', { wide: 3, under: 'red_sandstone' });
  tunnel(8, 3, 26, 5); tunnel(24, -14, 26, 5); o.flight(24, -7, -15, 'north', 7, 'red_sandstone', { wide: 3, under: 'red_sandstone' });
  tunnel(3, -24, 5, -8); tunnel(3, -24, 18, -22); o.flight(19, -7, -24, 'east', 7, 'red_sandstone', { wide: 3, under: 'red_sandstone' });
  tunnel(-5, 8, -3, 20); tunnel(-16, 18, -3, 20); o.flight(-17, -7, 18, 'west', 7, 'red_sandstone', { wide: 3, under: 'red_sandstone' });
  for (const [x, z] of [[-14, -4], [-20, -4], [-25, 4], [-25, 10], [14, 4], [20, 4], [25, -5], [4, -14], [4, -19], [12, -23], [-4, 13], [-10, 19]]) o.set(x, -3, z, 'ochre_froglight');
  // Scaffolding over the pit: planks from rim to rim at two heights.
  const beam = (x0: number, z0: number, x1: number, z1: number, h: number) => { o.box(Math.min(x0, x1), h, Math.min(z0, z1), Math.max(x0, x1), h, Math.max(z0, z1), (x, _h, z) => ((x + z) % 7 === 3 ? 'stripped_acacia_log' : 'acacia_planks')); };
  beam(-13, -8, 13, -7, 0); beam(7, -13, 8, 13, 0); beam(-8, -13, -7, -2, 0); beam(-8, 2, -7, 13, 0); beam(-7, 7, 2, 8, 0);
  for (const [x, z] of [[-8, -8], [7, -8], [7, 7], [-8, 7]]) { o.box(x, -6, z, x, 7, z, 'acacia_log'); }
  beam(-8, -8, 7, -8, 4); beam(7, -8, 7, 7, 4); beam(-8, -2, -8, 7, 4); beam(-3, 7, 7, 7, 4); beam(-9, -9, -6, -6, 8); beam(6, 6, 9, 9, 8); o.flight(-4, 0, -7, 'west', 4, 'acacia'); o.flight(8, 0, 4, 'north', 4, 'acacia');
  o.posts([[-6, -8, 5], [-6, -6, 0], [3, 7, 5], [6, 4, 6], [9, 5, 7], [-9, -4, 6], [-10, -7, 7]], 'acacia_planks', 'acacia_fence');
  // --- Obelisks at the corners: one climbs from stone to stone up round them --------------------------------
  for (const [x, z, s] of [[-16, -16, 1], [16, -16, -1], [16, 16, 1], [-16, 16, -1]]) {
    o.box(x - 2, 1, z - 2, x + 2, 1, z + 2, 'cut_red_sandstone'); o.box(x - 1, 2, z - 1, x + 1, 17, z + 1, (bx, h, bz) => (h % 5 === 0 ? 'chiseled_red_sandstone' : bx === x || bz === z ? (h % 5 === 2 ? 'lapis_block' : 'smooth_red_sandstone') : 'red_sandstone')); o.box(x, 18, z, x, 20, z, 'gold_block'); o.box(x - 1, 18, z, x + 1, 18, z, 'gold_block'); o.box(x, 18, z - 1, x, 18, z + 1, 'gold_block');
    const way = [[2, 0], [2, 2], [0, 2], [-2, 2], [-2, 0], [-2, -2], [0, -2], [2, -2]]; // round and round, one higher each time
    for (let i = 0; i < 11; i++) { const [a, b] = way[(i + (s > 0 ? 0 : 4)) % 8]; o.set(x + a, 2 + i, z + b * s, 'cut_sandstone'); }
    o.disc(x, 13, z, 3.3, (bx, _h, bz) => (Math.max(Math.abs(bx - x), Math.abs(bz - z)) < 2 ? null : 'smooth_sandstone'));
    o.box(x + 2, 13, z - 2, x + 2, 13, z + 2, 'smooth_sandstone'); for (let i = 8; i < 11; i++) { const [a, b] = way[(i + (s > 0 ? 0 : 4)) % 8], [e, f] = i < 10 ? way[(i + 1 + (s > 0 ? 0 : 4)) % 8] : [a, b]; o.box(x + Math.min(a, e), 13, z + Math.min(b * s, f * s), x + Math.max(a, e), 15, z + Math.max(b * s, f * s), 'air'); }
  }
  // --- The pyramid in the west, up its steps or right through it ------------------------------------------------
  const px = -22, pz = -1; void pz;
  for (let i = 0; i < 9; i++) o.box(px - 8 + i, 1 + i, -11 + i, px + 8 - i, 1 + i, 9 - i, (x, h, z) => (i % 3 === 2 && Math.max(Math.abs(x - px) - 8, Math.abs(z + 1) - 10) + i === 0 ? 'cut_red_sandstone' : sand(x, h, z)));
  o.box(px - 8, 1, -2, px + 8, 3, 0, 'air'); o.box(px - 1, 1, -11, px + 1, 3, 9, 'air'); o.box(px - 3, 1, -4, px + 3, 4, 2, 'air'); o.box(px - 2, 6, -3, px + 2, 8, 1, 'air'); o.box(px + 2, 6, -1, px + 5, 7, -1, 'air');
  o.flight(px - 3, 0, 2, 'north', 5, 'sandstone', { room: 2 }); o.box(px - 3, 6, -3, px - 3, 7, -1, 'air'); o.flight(px + 2, 5, 1, 'north', 4, 'sandstone', { room: 2 });
  for (const [x, z] of [[px - 6, -2], [px + 6, 0], [px - 1, -8], [px + 1, 6], [px + 2, -4]]) o.set(x, 4, z, 'ochre_froglight'); o.set(px, 8, 2, 'ochre_froglight');
  // --- A temple with pillars in the north-east --------------------------------------------------------------
  o.box(8, 1, -29, 28, 1, -19, 'smooth_sandstone'); o.box(8, 1, -18, 28, 1, -18, 'cut_sandstone'); for (let x = 8; x <= 28; x++) o.stair(x, 1, -17, 'sandstone', 'north');
  o.box(8, 7, -29, 28, 7, -19, (x, _h, z) => (x === 8 || x === 28 || z === -29 || z === -19 ? 'cut_red_sandstone' : 'smooth_sandstone'));
  for (const x of [9, 13, 17, 21, 27]) for (const z of [-28, -20]) o.box(x, 2, z, x, 6, z, (_x, h) => (h === 2 || h === 6 ? 'chiseled_sandstone' : 'cut_sandstone'));
  o.box(19, 0, -24, 25, 3, -22, 'air'); o.flight(19, -7, -24, 'east', 7, 'red_sandstone', { wide: 3, under: 'red_sandstone' }); o.box(26, 1, -24, 26, 1, -22, 'smooth_sandstone'); o.box(26, 0, -24, 26, 0, -22, 'smooth_sandstone'); for (const z of [-24, -23, -22]) o.stair(26, 1, z, 'sandstone', 'east'); o.box(26, 2, -24, 26, 4, -22, 'air');
  o.flight(10, 1, -25, 'east', 6, 'sandstone', { wide: 2 }); o.house({ at: [12, -28, 22, -21], base: 7, floors: 1, tall: 3, wall: sand, post: 'chiseled_sandstone', floor: 'smooth_sandstone', trim: 'cut_red_sandstone', open: 1, kind: 'sandstone', up: [[13, -22, 'north']], doors: [['south', 17], ['south', 18], ['west', -24], ['east', -25]] });
  o.box(16, 1, -28, 17, 5, -27, (_x, h) => (h === 1 || h === 5 ? 'gold_block' : 'lapis_block'));
  // --- The aqueduct along the east side --------------------------------------------------------------------------
  o.box(24, 7, -17, 27, 7, 26, (x, _h, z) => (x === 24 || x === 27 ? 'cut_sandstone' : z % 9 === 0 ? 'smooth_red_sandstone' : 'light_blue_terracotta')); for (let z = -17; z <= 26; z++) if ((z + 30) % 6 < 3) o.set(27, 8, z, 'cut_sandstone');
  for (let z = -16; z <= 26; z += 6) { o.box(24, 1, z, 27, 6, z, dark); for (const s of [-1, 1]) for (const x of [24, 25, 26, 27]) if (z + s > -18 && z + s < 27) o.stair(x, 6, z + s, 'sandstone', s < 0 ? 'south' : 'north', true); }
  o.box(24, 7, 10, 27, 7, 11, 'air'); o.flight(23, 0, 17, 'north', 7, 'sandstone', { under: 'sandstone' }); o.flight(23, 0, -4, 'south', 7, 'sandstone', { under: 'sandstone' }); o.box(23, 7, 10, 23, 7, 10, 'cut_sandstone'); o.box(25, 7, -18, 26, 7, -18, 'cut_sandstone');
  o.posts([[20, -14, 9], [20, -10, 8], [20, 12, 9], [21, 8, 8], [14, 11, 8]], 'cut_sandstone', 'sandstone_wall');
  // --- Tents and the store of the diggers --------------------------------------------------------------------------
  const tent = (x: number, z: number, n: number, m: string) => { for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { o.box(x + s * (3 - i), 1 + i, z, x + s * (3 - i), 1 + i, z + n, (_x, _h, bz) => ((bz - z) % 3 === 2 ? 'white_wool' : m)); if (i < 3) o.box(x + s * (3 - i), 2 + i, z, x + s * (3 - i), 2 + i, z + n, (_x, _h, bz) => ((bz - z) % 3 === 2 ? 'white_wool' : m)); } o.box(x, 1, z, x, 3, z, 'acacia_fence'); };
  tent(-25, 22, 7, 'orange_wool'); tent(14, 21, 7, 'light_blue_wool'); tent(-13, 23, 5, 'red_wool');
  o.box(0, 1, 15, 5, 1, 18, 'barrel'); o.box(1, 2, 15, 3, 2, 17, 'barrel'); o.box(1, 3, 15, 1, 3, 15, 'barrel'); o.posts([[-2, 17, 2], [-4, 15, 3], [-7, 16, 4], [-10, 15, 5], [-13, 13, 6]], 'acacia_planks', 'acacia_fence');
  o.posts([[3, 19, 4], [5, 21, 5], [8, 20, 6], [10, 18, 7], [13, 19, 8]], 'acacia_planks', 'acacia_fence');
  for (const [x, z] of [[-28, 18], [22, 29], [-29, -14], [-6, -25], [11, 29], [-20, -27]]) { const h = 5 + Math.floor(dice(x, 1, z) * 3); o.box(x, 1, z, x, h, z, 'jungle_log'); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [0, 0]]) if (Math.abs(x + a) < 31 && Math.abs(z + b) < 31) o.set(x + a, h + (Math.abs(a) + Math.abs(b) < 2 ? 1 : 0), z + b, 'persistent_jungle_leaves'); }
  // Broken walls of the old town in the north.
  for (const [x0, z0, x1, z1, h] of [[-26, -26, -16, -26, 4], [-26, -26, -26, -20, 3], [-12, -24, -12, -18, 3], [-9, -21, -2, -21, 4], [-22, -21, -18, -21, 2], [0, -24, 0, -18, 5], [-5, -17, 1, -17, 3]]) o.box(x0, 1, z0, x1, h, z1, (x, y, z) => (y === h && dice(x, y, z) < 0.45 ? null : (x + z + 90) % 5 === 2 && y < 3 ? 'air' : sand(x, y, z)));
  o.box(-26, 5, -26, -16, 5, -25, 'smooth_sandstone'); o.flight(-15, 0, -25, 'west', 5, 'sandstone', { under: 'sandstone' }); o.box(-26, 5, -26, -20, 5, -25, 'smooth_sandstone'); o.posts([[-28, -22, 4], [-23, -22, 3], [-10, -23, 5], [-7, -23, 5], [-4, -23, 6]], 'cut_sandstone', 'sandstone_wall');
  o.scatter(-30, -30, 30, 27, 1, 42, ['dead_bush', 'dead_bush', 'short_dry_grass'], ['sand']);
  // --- Dunes and a great pyramid beyond the wall -----------------------------------------------------------------------
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const n = 12 - i; o.box(s * 46 - n, 1 + i, -6 - n, s * 46 + n, 1 + i, -6 + n, (x, h, z) => (Math.abs(x) < 33 ? null : h === 12 ? 'gold_block' : sand(x, h, z))); }
  o.box(-46, -1, -32, 46, 0, 36, (x, h, z) => (Math.abs(x) < 32 && Math.abs(z) < 32 ? null : o.there(x, h, z) ? null : 'sand'));
}
