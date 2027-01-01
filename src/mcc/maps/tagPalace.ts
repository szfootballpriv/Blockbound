import { type Canvas, dice, mix, type Face } from './Canvas';
import { Court } from './arena';

/**
 * The garden of a winter palace: a frozen lake with a cave of ice under it, a
 * walk on pillars round it, a maze of hedges, a glass house, a hill to slide
 * down from, and a fir one can climb.
 */
export function drawIceGarden(c: Canvas): void {
  c.biome = () => 'snowy_plains';
  const o = new Court(c, 30, 30), path = mix('polished_diorite', 6, 'diorite', 2, 'smooth_quartz', 1), ring = (x: number, z: number) => Math.hypot(x, z);
  o.frame({
    floor: (x, h, z) => (ring(x, z) < 17 && ring(x, z) > 12 || Math.abs(x) < 2 || Math.abs(z) < 2 ? path(x, h, z) : 'snow_block'), under: (_x, h) => (h > -3 ? 'packed_ice' : 'stone'), high: 10, trim: 'smooth_quartz',
    wall: (x, h, z) => { const k = (x + z + 200) % 9; return h === 0 ? 'polished_diorite' : k === 0 ? 'quartz_pillar' : h === 7 ? 'light_blue_terracotta' : k === 4 && h > 1 && h < 6 ? 'light_blue_stained_glass' : h === 1 ? 'polished_diorite' : 'quartz_bricks'; },
    room: 'quartz_bricks', roomFloor: 'polished_diorite', roof: 'packed_ice', light: 'pearlescent_froglight', runs: [[-3, -17], [3, -17], [-11, -19], [11, -19]],
  });
  // --- The lake, and the cave one sees through it ------------------------------------------------------------
  o.disc(0, -6, 0, 12, 'packed_ice'); for (let h = -5; h < 0; h++) o.disc(0, h, 0, 12, 'air'); o.disc(0, 0, 0, 11, (x, _h, z) => (dice(x, 1, z) < 0.12 ? 'packed_ice' : 'ice')); o.disc(0, 0, 0, 12, 'blue_ice', 11);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.3, r = i % 2 ? 9 : 5.5, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r); o.box(x, -5, z, x + (i % 2), -1, z, i % 2 ? 'packed_ice' : 'blue_ice'); o.set(x, -3, z, 'sea_lantern'); }
  for (const [x, z, h] of [[2, 3, -4], [-3, 1, -3], [-8, -2, -4], [6, -3, -3], [1, -8, -4], [-4, 8, -4]]) o.box(x, -5, z, x + 1, h, z, 'snow_block');
  o.box(-1, -5, -18, 1, -2, -11, 'air'); o.flight(-1, -5, -14, 'north', 5, 'stone_brick', { wide: 3, under: 'packed_ice' }); o.box(-1, -5, 11, 1, -2, 14, 'air'); o.flight(-1, -5, 14, 'south', 5, 'stone_brick', { wide: 3, under: 'packed_ice' });
  const tunnel = (x0: number, z0: number, x1: number, z1: number) => { o.box(x0, -6, z0, x1, -6, z1, 'packed_ice'); o.box(x0, -5, z0, x1, -3, z1, 'air'); };
  tunnel(-24, -1, -11, 1); o.flight(-25, -5, -1, 'west', 5, 'stone_brick', { wide: 3, under: 'packed_ice' }); tunnel(11, -1, 20, 1); tunnel(18, 1, 20, 12); o.flight(18, -5, 13, 'south', 5, 'stone_brick', { wide: 3, under: 'packed_ice' });
  for (const [x, z] of [[-15, 0], [-21, 0], [15, 0], [19, 6]]) o.set(x, -2, z, 'sea_lantern');
  // An island with a pavilion, and two bridges that rise to it.
  o.disc(0, 1, 0, 4.2, 'smooth_quartz'); o.disc(0, 1, 0, 2.6, 'polished_diorite'); for (const [x, z, f] of [[0, 5, 'north'], [0, -5, 'south'], [5, 0, 'west'], [-5, 0, 'east']] as const) for (const w of [-1, 0, 1]) o.stair(x + (x ? 0 : w), 1, z + (z ? 0 : w), 'smooth_quartz', f);
  for (const [x, z] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) o.box(x, 2, z, x, 5, z, 'quartz_pillar'); o.disc(0, 6, 0, 5, (x, _h, z) => (ring(x, z) > 4 ? 'smooth_quartz' : 'light_blue_concrete')); o.disc(0, 7, 0, 2.5, 'quartz_bricks'); o.disc(0, 8, 0, 1.3, 'quartz_bricks'); o.set(0, 9, 0, 'blue_ice'); o.set(0, 5, 0, 'pearlescent_froglight');
  // --- The walk round the lake, on pillars; it has fallen in at two places -------------------------------------
  for (let z = -16; z <= 16; z++) for (let x = -16; x <= 16; x++) {
    const r = ring(x, z), a = Math.atan2(z, x);
    if (r > 15.4 || r < 12.6) continue;
    const gone = Math.abs(a - 0.9) < 0.1 || Math.abs(a + 2.3) < 0.1;
    if (!gone) o.set(x, 6, z, r > 14.6 || r < 13.4 ? 'smooth_quartz' : 'polished_diorite');
  }
  for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2, x = Math.round(Math.cos(a) * 14), z = Math.round(Math.sin(a) * 14); o.box(x, 1, z, x, 5, z, 'quartz_pillar'); if (i % 2) o.set(x, 5, z, 'pearlescent_froglight'); }
  o.flight(-16, 0, 5, 'north', 6, 'quartz', { under: 'quartz_bricks' }); o.flight(16, 0, -5, 'south', 6, 'quartz', { under: 'quartz_bricks' }); o.flight(5, 0, 16, 'west', 6, 'quartz', { under: 'quartz_bricks' }); o.flight(-5, 0, -16, 'east', 6, 'quartz', { under: 'quartz_bricks' });
  for (const s of [-1, 1]) { o.box(s * 6, 6, 0, s * 12, 6, 1, (x) => (Math.abs(x) === 9 ? null : 'smooth_quartz')); } o.posts([[3, -8, 6], [-2, -10, 7], [-3, 8, 6], [2, 10, 7]], 'packed_ice', 'quartz_pillar');

  // --- The palace: a hall with a gallery, two towers, and a roof to run over ---------------------------------------
  const win = { glass: 'light_blue_stained_glass', post: 'quartz_pillar', floor: 'polished_diorite', trim: 'smooth_quartz', kind: 'quartz' };
  o.house({ ...win, at: [-11, -30, 11, -21], floors: 2, tall: 5, wall: 'quartz_bricks', open: 3, doors: [] });
  o.box(-1, 1, -21, 1, 4, -21, 'air'); o.box(-7, 1, -21, -6, 3, -21, 'air'); o.box(6, 1, -21, 7, 3, -21, 'air'); o.box(-5, 6, -27, 5, 6, -24, 'air'); o.flight(-9, 0, -23, 'north', 6, 'quartz', { under: 'quartz_bricks' }); o.flight(9, 0, -23, 'north', 6, 'quartz', { under: 'quartz_bricks' }); o.flight(-4, 6, -29, 'east', 6, 'quartz', {});
  o.box(-3, 7, -21, -2, 8, -21, 'air'); o.box(2, 7, -21, 3, 8, -21, 'air'); o.box(-4, 6, -20, 4, 6, -19, 'smooth_quartz'); for (const x of [-4, 4]) o.box(x, 1, -19, x, 5, -19, 'quartz_pillar'); // a balcony
  for (const x of [-4, 4]) for (const z of [-28, -23]) o.box(x, 1, z, x, 5, z, 'quartz_pillar'); o.box(0, 5, -26, 0, 5, -25, 'pearlescent_froglight');
  for (const [x0, x1, d] of [[-21, -12, 'east'], [12, 21, 'west']] as const) {
    const l = d === 'east'; o.house({ ...win, at: [x0, -30, x1, -21], floors: 3, tall: 4, wall: mix('quartz_bricks', 8, 'smooth_quartz', 1), open: 2, lid: 'packed_ice', up: l ? [[x0 + 1, -22, 'north'], [x0 + 1, -29, 'east'], [x1 - 1, -28, 'south']] : [[x1 - 1, -22, 'north'], [x1 - 1, -29, 'west'], [x0 + 1, -28, 'south']], doors: [['south', x0 + 4], ['south', x0 + 5], [l ? 'west' : 'east', -26], [l ? 'east' : 'west', -25]] });
    const e = l ? x1 : x0; o.box(Math.min(e, e + (l ? 1 : -1)), 1, -25, Math.max(e, e + (l ? 1 : -1)), 2, -24, 'air'); o.box(Math.min(e, e + (l ? 1 : -1)), 11, -26, Math.max(e, e + (l ? 1 : -1)), 14, -25, 'air'); o.box(Math.min(e, e + (l ? 1 : -1)), 7, -26, Math.max(e, e + (l ? 1 : -1)), 9, -25, 'air'); o.box(l ? x1 : x0 - 1, 10, -26, l ? x1 + 1 : x0, 10, -25, 'smooth_quartz');
    for (const x of [x0, x1]) for (const z of [-30, -21]) { o.box(x, 16, z, x, 18, z, 'quartz_pillar'); o.set(x, 19, z, 'blue_ice'); }
  }
  for (let x = -11; x <= 11; x += 2) { o.set(x, 13, -21, 'smooth_quartz'); o.set(x, 13, -30, 'smooth_quartz'); } o.box(-2, 13, -27, 2, 13, -24, 'quartz_bricks'); o.box(-1, 14, -26, 1, 15, -25, 'light_blue_concrete'); o.posts([[-7, -18, 7], [-9, -18, 8], [8, -18, 7]], 'packed_ice', 'quartz_pillar');

  // --- The maze in the west: one runs in it, or along on top of the hedges ------------------------------------------
  const X0 = -30, Z0 = -19, W = 5, L = 11, leaf = 'persistent_spruce_leaves';
  o.box(X0, 1, Z0, X0 + W * 3, 3, Z0 + L * 3, 'air'); o.box(X0, 0, Z0, X0 + W * 3, 0, Z0 + L * 3, mix('snow_block', 3, 'gravel', 3, 'polished_diorite', 2));
  for (let i = 0; i <= W; i++) for (let k = 0; k <= L; k++) {
    const x = X0 + i * 3, z = Z0 + k * 3; o.box(x, 1, z, x, 3, z, leaf);
    // From every cell one gets on to the north or to the west, so to all of it; some more is open by chance.
    const up = (a: number, b: number) => a === 0 || (b > 0 && dice(a, 7, b, 9) < 0.5);
    if (i < W && (k === 0 || k === L ? i !== 2 : !up(i, k) && dice(i, 1, k, 5) < 0.72)) o.box(x + 1, 1, z, x + 2, 3, z, leaf);
    if (k < L && (i === 0 ? false : i === W ? k % 3 !== 1 : up(i, k) && dice(i, 2, k, 6) < 0.72)) o.box(x, 1, z + 1, x, 3, z + 2, leaf);
  }
  for (const [x, z] of [[-26, -3], [-20, -9], [-23, 8], [-17, 1]]) { o.box(x - 1, 1, z, x - 1, 1, z, 'snow_block'); o.box(x, 1, z, x, 2, z, 'snow_block'); } for (const [x, z] of [[-27, -13], [-21, -1], [-27, 5], [-18, -16]]) { o.set(x, 4, z, 'packed_ice'); o.set(x, 5, z, 'pearlescent_froglight'); }
  o.flight(-25, -5, -1, 'west', 5, 'stone_brick', { wide: 3, under: 'packed_ice' }); o.box(-29, 1, -1, -25, 3, 1, 'air');
  // --- The glass house in the east ------------------------------------------------------------------------------------------
  const gl = (x: number, h: number, z: number) => ((z + 60) % 5 === 0 || h === 5 || (x === 18 || x === 30) && h === 1 ? 'smooth_quartz' : 'light_blue_stained_glass');
  o.walls(18, 1, -18, 30, 7, 10, gl); o.box(18, 0, -18, 30, 0, 10, mix('moss_block', 5, 'grass_block', 3, 'podzol', 1)); for (let z = -18; z <= 10; z++) o.box(24, 0, z, 24, 0, z, 'polished_diorite');
  for (let i = 0; i < 5; i++) o.box(18 + i, 8 + Math.min(i, 3), -18, 30 - i, 8 + Math.min(i, 3), 10, (x, h, z) => ((x === 18 + i || x === 30 - i || i === 3) && (i < 4) ? gl(x, h === 8 ? 6 : 6, z) : z === -18 || z === 10 ? 'light_blue_stained_glass' : null));
  for (const [x, z] of [[18, -12], [18, -2], [18, 5], [30, -8]]) o.box(x, 1, z, x, 3, z + 1, 'air'); o.box(23, 1, -18, 25, 3, -18, 'air'); o.box(23, 1, 10, 25, 3, 10, 'air');
  o.box(19, 5, -17, 20, 5, 9, 'spruce_planks'); o.box(28, 5, -17, 29, 5, 9, 'spruce_planks'); o.box(21, 5, -7, 27, 5, -6, (x) => (x === 24 ? null : 'spruce_planks')); o.box(21, 5, 4, 27, 5, 4, (x) => (x === 23 || x === 25 ? null : 'spruce_planks')); o.flight(21, 0, -16, 'south', 5, 'spruce', {}); o.flight(27, 0, 8, 'north', 5, 'spruce', {}); o.box(21, 5, -11, 21, 5, -10, 'spruce_planks'); o.box(27, 5, 2, 27, 5, 3, 'spruce_planks');
  for (const [x, z] of [[22, -13], [26, -11], [22, -3], [26, 0], [22, 7]]) { o.box(x, 1, z, x + 1, 1, z + 2, 'moss_block'); o.set(x, 2, z, 'flowering_azalea'); o.set(x + 1, 2, z + 2, 'azalea'); } for (const [x, z] of [[18, -8], [18, 2], [30, -14], [30, 4]]) o.box(x, 6, z, x, 7, z + 1, 'air');
  o.tree(25, 1, -2, 'jungle', 6, 3); o.box(17, 7, 1, 17, 7, 3, 'smooth_quartz'); o.posts([[17, -10, 6], [17, -12, 7]], 'smooth_quartz', 'quartz_pillar');

  // --- The hill in the south-west, with slides of ice, and a hut ------------------------------------------------------------
  const H = (x: number, z: number) => (z > 27 && x > -12 ? 0 : Math.max(0, Math.min(8, Math.floor(10.5 - Math.hypot(x + 21, z - 22) * 0.95))));
  o.box(-30, 1, 13, -9, 8, 30, (x, h, z) => { const t = H(x, z); return h > t ? null : h === t ? 'snow_block' : 'packed_ice'; });
  for (const [dx, dz] of [[1, 0], [0, -1]] as const) for (let i = 0; i < 12; i++) { const x = -21 + dx * i, z = 22 + dz * i; for (const w of [0, 1]) { const a = x + (dz ? w : 0), b = z + (dx ? w : 0), t = H(a, b); if (t > 0) o.set(a, t, b, 'blue_ice'); } }
  o.box(-23, 1, 21, -19, 3, 23, 'air'); o.box(-21, 1, 23, -21, 3, 30, 'air'); o.box(-30, 1, 22, -22, 3, 22, 'air'); o.box(-21, 1, 13, -20, 3, 22, 'air'); o.set(-21, 4, 22, 'sea_lantern'); o.box(-23, 9, 20, -19, 9, 24, (x, _h, z) => (Math.abs(x + 21) === 2 && Math.abs(z - 22) === 2 ? 'spruce_log' : null)); for (const [x, z] of [[-23, 20], [-19, 20], [-23, 24], [-19, 24]]) o.box(x, 9, z, x, 11, z, 'spruce_log'); o.box(-23, 12, 20, -19, 12, 24, 'spruce_planks'); o.posts([[-17, 21, 10], [-17, 23, 11]], 'spruce_planks', 'spruce_log');
  // --- The winter market and its fir in the south-east ------------------------------------------------------------------------------
  const fx = 21, fz = 21; for (const [h, r] of [[3, 5], [6, 4.2], [9, 3.3], [12, 2.3], [15, 1.3]]) { o.disc(fx, h, fz, r, (x, y, z) => (dice(x, y, z) < 0.07 ? ['red_concrete', 'gold_block', 'light_blue_concrete'][(x + z) % 3] : leaf)); o.disc(fx, h + 1, fz, r - 1.5, leaf); } o.box(fx, 1, fz, fx, 16, fz, 'spruce_log'); o.set(fx, 17, fz, 'gold_block'); o.set(fx, 18, fz, 'ochre_froglight');
  for (const [x, z, h] of [[5, 3, 1], [4, 5, 2], [4, 2, 5], [3, -3, 5], [-3, 2, 8], [2, 3, 8], [2, -2, 11], [-2, 1, 11], [1, 2, 14]]) { const open = h > 2 ? 2 : 0; if (open) o.box(fx + x, h, fz + z, fx + x, h, fz + z, 'gold_block'); else o.box(fx + x, 1, fz + z, fx + x, h, fz + z, ['red_wool', 'lime_wool'][h - 1]); }
  for (const [x, z, f] of [[5, 0, 'north'], [-4, 1, 'south'], [3, 1, 'north'], [-2, 0, 'south']] as [number, number, Face][]) void [x, z, f];
  o.stall(11, 14, 14, 17, 4, 'red_wool', 'white_wool', 'spruce_fence'); o.stall(13, 22, 15, 25, 4, 'green_wool', 'white_wool', 'spruce_fence', 'z'); o.stall(4, 19, 7, 22, 4, 'light_blue_wool', 'white_wool', 'spruce_fence'); o.stall(-7, 18, -4, 21, 4, 'red_wool', 'white_wool', 'spruce_fence'); for (const [x, z] of [[11, 15], [14, 24], [5, 19], [-5, 21]]) o.set(x, 1, z, 'barrel');
  o.posts([[10, 19, 2], [9, 17, 3], [9, 21, 5], [11, 20, 5], [2, 21, 5], [0, 19, 6], [-2, 20, 5], [-9, 20, 5], [16, 18, 5], [15, 20, 6], [-9, 16, 3], [-11, 14, 2]], 'snow_block', 'spruce_log'); for (const [x, z] of [[8, 25], [-9, 25], [27, 15], [12, 11], [-12, 12], [28, 28]]) { o.set(x, 1, z, 'snow_block'); o.set(x, 2, z, 'snow_block'); o.set(x, 3, z, 'carved_pumpkin'); }
  // --- Firs and mountains outside --------------------------------------------------------------------------------------------------------
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const z = -28 + i * 11, x = s * (37 + Math.floor(dice(i, s, 2) * 6)), h = 11 + Math.floor(dice(i, s, 3) * 7); o.box(x, 0, z, x, h, z, 'spruce_log'); for (let k = 0; k < 5; k++) o.disc(x, 3 + k * Math.floor(h / 5), z, 4.5 - k * 0.8, leaf); o.disc(x, 0, z, 6, 'snow_block'); }
  for (const s of [-1, 1]) for (let i = 0; i < 16; i++) o.disc(s * 52, i, s * 8, 17 - i, i > 8 ? 'snow_block' : 'packed_ice');
}
