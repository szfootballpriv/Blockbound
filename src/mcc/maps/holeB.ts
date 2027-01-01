import { Canvas, dice, hills, mix } from './Canvas';
import { TOP, block, line, platform, seats, sides } from './holeKit';

// --- Moon Temple ------------------------------------------------------------------------------

/** A garden at night under cherry trees: gates of red wood over dark water, a pagoda, paper lights going up. */
export function drawMoonTemple(c: Canvas): void {
  c.biome = () => 'cherry_grove';
  const sea = 68, stone = mix('stone_bricks', 5, 'mossy_stone_bricks', 3, 'cracked_stone_bricks', 1);
  for (let z = -66; z <= 66; z++) for (let x = -66; x <= 66; x++) {
    const d = Math.hypot(x, z), lane = Math.min(Math.abs(x), Math.abs(z)), n = hills(x, z, 13, 5);
    if (d > 66) continue;
    // Water about the platform and in the four lanes; gardens in the corners, hills behind.
    const in0 = Math.max(0, Math.min(1, (d - 25 - n * 4) / 4)) * Math.max(0, Math.min(1, (lane - 13) / 3)), back = Math.max(0, d - 46) * 1.1 * n, h = Math.round(sea - 7 + in0 * (10 + n * 4 + back));
    c.set(x, sea - 8, z, 'stone');
    for (let y = sea - 7; y <= Math.max(h, sea - 1); y++) c.set(x, y, z, y > h ? 'water' : h >= sea ? (y === h ? 'grass_block' : y > h - 3 ? 'dirt' : 'stone') : 'mud');
    if (h < sea && dice(x, 1, z, 3) < 0.05) c.set(x, sea, z, 'lily_pad');
    if (h >= sea) { const r = dice(x, 2, z, 3); if (r < 0.28) c.set(x, h + 1, z, 'pink_petals'); else if (r < 0.34) c.set(x, h + 1, z, 'short_grass'); }
  }
  const ground = (x: number, z: number): number => { let y = TOP + 30; while (y > sea - 8 && (!c.at(x, y, z) || y > TOP + 14)) y--; return y + 1; };
  // The gates: three behind one another on each side.
  sides((put) => { for (const [d, up] of [[28, 0], [36, 1], [44, 2]] as const) {
    for (const s of [-1, 1]) { for (let y = sea - 7; y <= TOP + 12 + up; y++) for (const [q, e] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(s * (12 + up) + (s > 0 ? q : -q), y, d + e, y < sea + 2 ? 'black_concrete' : 'red_concrete'); }
    block(put, -15 - up, TOP + 9 + up, d, 15 + up, TOP + 9 + up, d + 1, 'red_concrete');
    block(put, -17 - up, TOP + 13 + up, d - 1, 17 + up, TOP + 13 + up, d + 2, 'red_concrete'); block(put, -18 - up, TOP + 14 + up, d - 1, 18 + up, TOP + 14 + up, d + 2, 'black_concrete');
    for (const s of [-1, 1]) { block(put, Math.min(s * (18 + up), s * (20 + up)), TOP + 15 + up, d - 1, Math.max(s * (18 + up), s * (20 + up)), TOP + 15 + up, d + 2, 'black_concrete'); }
    block(put, -1, TOP + 10 + up, d, 1, TOP + 12 + up, d, 'gold_block'); put(0, TOP + 11 + up, d - 1, 'shroomlight');
    for (const a of [-9, -5, 5, 9]) { put(a, TOP + 8 + up, d, 'iron_chain'); if (up) { put(a, TOP + 7 + up, d, 'lantern_hanging'); } }
  } }, c);
  // Cherry trees, lights of stone, and a path of them.
  const cherry = (x: number, z: number, high: number): void => { const y = ground(x, z); line(c, [x, y - 1, z], [x + 1, y + high, z], 'cherry_log', 0); for (const [dx, dz, h] of [[3, 1, 0], [-3, 2, 1], [1, -3, 1], [0, 0, 3]] as const) { line(c, [x + 1, y + high - 2, z], [x + 1 + dx, y + high + h, z + dz], 'cherry_log'); c.ball(x + 1 + dx, y + high + h + 1, z + dz, 3.1, (bx, by, bz) => (dice(bx, by, bz, 4) < 0.9 ? 'persistent_cherry_leaves' : null), 0.7); } };
  for (const [x, z, h] of [[24, 26, 7], [38, 22, 8], [22, 40, 9], [-27, 24, 8], [-22, 38, 7], [-40, 27, 8], [26, -25, 7], [42, -23, 9], [-24, -27, 6], [-43, -22, 8], [-20, -46, 7], [44, 40, 8], [-44, 42, 9]] as const) cherry(x, z, h);
  for (const [x, z] of [[20, 20], [-20, 20], [20, -20], [-20, -20], [30, 18], [18, 31], [-31, 18], [-18, 31], [31, -18], [-31, -18]]) { const y = Math.max(sea, ground(x, z)); c.box(x, sea - 7, z, x, y, z, stone); c.set(x, y + 1, z, 'stone_brick_wall'); c.set(x, y + 2, z, 'chiseled_stone_bricks'); c.set(x, y + 3, z, 'shroomlight'); c.set(x, y + 4, z, 'stone_brick_slab'); }
  // A pagoda of five roofs in the one corner, a great bell in another, and a bridge.
  { const x = 33, z = -38; let y = ground(x, z) - 1; c.box(x - 9, y - 4, z - 9, x + 9, y, z + 9, stone); for (let f = 0; f < 5; f++) { const r = 6 - f; c.walls(x - r, y + 1, z - r, x + r, y + 4, z + r, (bx, by, bz) => ((Math.abs(bx - x) === r && Math.abs(bz - z) === r) || (bx - x + bz - z) % 3 === 0 ? 'red_concrete' : by === y + 3 ? 'ochre_froglight' : 'white_concrete')); for (let k = 0; k < 3; k++) { const q = r + 3 - k; c.walls(x - q, y + 5 + k, z - q, x + q, y + 5 + k, z + q, 'dark_prismarine'); } for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.set(x + sx * (r + 4), y + 6, z + sz * (r + 4), 'dark_prismarine'); c.set(x + sx * (r + 3), y + 4, z + sz * (r + 3), 'lantern_hanging'); } c.box(x - r, y + 7, z - r, x + r, y + 7, z + r, 'dark_prismarine'); y += 7; } for (let k = 1; k < 8; k++) c.set(x, y + k, z, k > 5 ? 'gold_block' : 'iron_chain'); c.set(x, y + 1, z, 'gold_block'); }
  { const x = -34, z = -35, y = ground(x, z); for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) c.pillar(x + dx, y - 2, y + 9, z + dz, 'red_concrete'); for (let k = 0; k < 4; k++) c.box(x - 6 + k, y + 10 + k, z - 6 + k, x + 6 - k, y + 10 + k, z + 6 - k, 'dark_prismarine'); for (let k = 0; k < 5; k++) c.disc(x, y + 4 + k, z, k === 4 ? 1 : 2, 'gold_block', k < 4 ? 1 : -1); c.set(x, y + 9, z, 'iron_chain'); }
  for (let i = -8; i <= 8; i++) { const y = Math.round(sea + 2 + 4 * Math.cos(i / 8 * 1.5)); for (let w = -1; w <= 1; w++) { const x = -26 + i, z = 15 + w + 14; c.set(x, y, z, 'dark_oak_planks'); if (w) c.set(x, y + 1, z, 'red_concrete'); } }
  // The moon, low over the hills, and lights of paper on their way up to it.
  c.ball(-44, TOP + 34, -44, 9, (x, y, z) => (Math.hypot(x + 39, y - TOP - 38, z + 39) < 7.4 ? null : hills(x * 2 + y, z * 2, 5, 3) > 0.66 ? 'calcite' : 'pearlescent_froglight'));
  for (let i = 0; i < 40; i++) { const a = dice(i, 1, 2) * 6.283, r = 19 + dice(i, 2, 2) * 34, y = TOP + 16 + Math.floor(dice(i, 3, 2) * 26), x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r); if (c.at(x, y, z) || c.at(x, y + 1, z)) continue; c.set(x, y, z, 'shroomlight'); c.set(x, y + 1, z, i % 3 ? 'orange_wool' : 'red_wool'); }
  platform(c, {
    look: 8, stage: (x, z) => { const a = Math.abs(x), b = Math.abs(z), s = a + b, m = Math.min(a, b); return s > 12 ? null : s > 10 ? 1 : s > 8 && m > 1 ? 2 : m > 3 ? 3 : m > 2 ? 4 : 0; },
    top: (x, _y, z) => { const a = Math.abs(x), b = Math.abs(z), m = Math.min(a, b); return m === 0 && Math.max(a, b) % 3 === 0 ? 'ochre_froglight' : a === 4 && b === 4 ? 'pearlescent_froglight' : a + b > 10 ? 'dark_oak_planks' : Math.max(a, b) === 8 ? 'red_concrete' : m === 2 ? 'dark_oak_planks' : m < 2 ? ((x + z) & 1 ? 'bamboo_mosaic' : 'bamboo_planks') : Math.hypot(a - 4, b - 4) < 1.2 ? 'pink_concrete' : 'birch_planks'; },
    under: 'dark_oak_planks',
  });
  seats(c, -19, TOP + 13, 19);
}

// --- Sugar Rush -------------------------------------------------------------------------------

/** All of it can be eaten: cake, gingerbread, lollipops like trees, and a pool of syrup to fall into. */
export function drawSugarRush(c: Canvas): void {
  c.biome = () => 'sunflower_plains';
  const pool = 64, cream = mix('white_concrete', 6, 'snow_block', 3), sponge = mix('yellow_terracotta', 5, 'smooth_sandstone', 3);
  for (let z = -64; z <= 64; z++) for (let x = -64; x <= 64; x++) {
    const d = Math.hypot(x, z), lane = Math.min(Math.abs(x), Math.abs(z)), n = hills(x, z, 12, 7);
    if (d > 64) continue;
    const in0 = Math.max(0, Math.min(1, (d - 24 - n * 5) / 5)) * Math.max(0, Math.min(1, (lane - 12) / 3)), h = Math.round(pool + in0 * (2 + n * 9 + Math.max(0, d - 42) * 0.55));
    c.set(x, pool - 2, z, 'brown_concrete');
    for (let y = pool - 1; y <= h; y++) c.set(x, y, z, h <= pool ? (Math.sin(x * 0.35 + Math.sin(z * 0.3) * 2) > 0.75 ? 'orange_stained_glass' : 'honey_block') : y === h ? 'pink_concrete_powder' : y === h - 1 ? cream : Math.floor(y / 3) % 2 ? sponge : 'brown_concrete');
    if (h <= pool) c.set(x, pool - 1, z, 'ochre_froglight');
    else if (dice(x, 5, z, 2) < 0.045) c.set(x, h + 1, z, ['red_carpet', 'yellow_carpet', 'light_blue_carpet', 'lime_carpet', 'magenta_carpet'][Math.floor(dice(x, 6, z, 2) * 5)]);
  }
  const ground = (x: number, z: number): number => { let y = TOP + 8; while (y > pool - 2 && !c.at(x, y, z)) y--; return y + 1; };
  // Gates: fronts of gingerbread houses, icing along every edge.
  const ginger = mix('packed_mud', 5, 'brown_terracotta', 2, 'mud_bricks', 1);
  sides((put, s) => {
    const wide = 15, icing = 'snow_block', sweet = ['red_concrete', 'lime_concrete', 'light_blue_concrete', 'yellow_concrete', 'magenta_concrete'];
    for (let d = 28; d <= 38; d++) for (let y = pool - 1; y <= TOP + 26; y++) for (let a = -wide; a <= wide; a++) {
      const roof = TOP + 10 + (wide - Math.abs(a));
      if (y > roof + 1) continue;
      const hole = Math.abs(a) <= 11 && y >= TOP - 2 && y <= TOP + 7 - Math.max(0, Math.abs(a) - 8), front = d === 28 || d === 38, wall = front || Math.abs(a) === wide || y >= roof - 1;
      if (hole || (!wall && y < TOP - 2 && d > 29) || (!wall && y >= TOP - 2)) continue;
      put(a, y, d, y >= roof ? icing : ginger);
    }
    for (let a = -wide - 2; a <= wide + 2; a++) { const roof = TOP + 11 + (wide - Math.abs(a)); for (const d of [27, 39]) { put(a, roof, d, icing); if (dice(a, s, d, 4) < 0.6) put(a, roof - 1, d, icing); if (a % 3 === 0) put(a, roof + 1, d, sweet[((a + 30) / 3) % 5]); } }
    for (let a = -12; a <= 12; a++) for (let y = TOP - 2; y <= TOP + 9; y++) { const e = Math.abs(a) === 12 || y === TOP + 8 - Math.max(0, Math.abs(a) - 8); if (e && y <= TOP + 8 - Math.max(0, Math.abs(a) - 8)) put(a, y, 27, (a + y) % 4 < 2 ? 'red_concrete' : 'white_concrete'); }
    for (const a of [-5, 5]) for (let q = -1; q <= 1; q++) for (let e = 0; e < 3; e++) put(a + q, TOP + 12 + e, 28, 'ochre_froglight');
    for (let q = -1; q <= 1; q++) for (let e = -1; e <= 1; e++) put(q, TOP + 19 + e, 27, q || e ? 'pink_concrete' : 'red_concrete');
  }, c);
  const lolly = (x: number, z: number, high: number, r: number, a: string, b: string, along: 'x' | 'z'): void => { const y = ground(x, z); c.pillar(x, y - 1, y + high, z, 'white_concrete'); const m = y + high + r - 1; for (let u = -r; u <= r; u++) for (let v = -r; v <= r; v++) { const d = Math.hypot(u, v); if (d > r + 0.3) continue; const k = Math.sin(Math.atan2(v, u) * 2 + d * 1.2) > 0 ? a : b; for (const t of [0, 1]) if (along === 'x') c.set(x + u, m + v, z + t, k); else c.set(x + t, m + v, z + u, k); } };
  lolly(25, 27, 9, 6, 'red_concrete', 'white_concrete', 'x'); lolly(-26, 25, 11, 5, 'lime_concrete', 'yellow_concrete', 'z'); lolly(26, -28, 12, 6, 'light_blue_concrete', 'white_concrete', 'x'); lolly(-25, -27, 8, 5, 'magenta_concrete', 'pink_concrete', 'x');
  lolly(47, 21, 13, 7, 'purple_concrete', 'pink_concrete', 'z'); lolly(-46, 24, 14, 6, 'orange_concrete', 'yellow_concrete', 'z'); lolly(22, 47, 12, 6, 'cyan_concrete', 'lime_concrete', 'x'); lolly(-22, -48, 13, 7, 'red_concrete', 'pink_concrete', 'x');
  // Canes, cones, little cakes and a ring of dough with sprinkles.
  const cane = (x: number, z: number, high: number, dx: number): void => { const y = ground(x, z), p = (_x: number, q: number, z1: number) => (Math.floor((q + z1 + x * 2) / 2) % 2 ? 'red_concrete' : 'white_concrete'); for (let k = -1; k < high; k++) c.box(x, y + k, z, x + 1, y + k, z + 1, p); for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI, q = Math.round(x + dx * 3 - Math.cos(a) * 3 * dx), h = Math.round(y + high + Math.sin(a) * 3); c.box(q, h, z, q + 1, h, z + 1, (bx, by, bz) => p(bx, by + bx, bz)); } };
  cane(31, 19, 12, 1); cane(-32, 18, 14, -1); cane(33, -20, 13, 1); cane(-33, -19, 11, -1); cane(19, 34, 10, 1); cane(-19, 35, 12, -1); cane(18, -36, 13, 1); cane(-18, -34, 10, -1);
  for (const [x, z, a, b] of [[37, 36, 'pink_wool', 'light_blue_terracotta'], [-38, 36, 'white_wool', 'red_terracotta'], [39, -38, 'magenta_wool', 'yellow_terracotta'], [-39, -38, 'lime_wool', 'purple_terracotta']] as const) { const y = ground(x, z) - 1; for (let k = 0; k < 8; k++) c.disc(x, y + k, z, 6 + k * 0.35, (bx, _y, bz) => (Math.floor(Math.atan2(bz - z, bx - x) * 5) % 2 ? b : 'white_terracotta')); for (let k = 0; k < 9; k++) c.disc(x, y + 8 + k, z, 9 - k * 0.95 + (k % 3 === 0 ? 0.7 : 0), (bx, by, bz) => (dice(bx, by, bz, 3) < 0.05 ? 'yellow_wool' : a)); c.ball(x, y + 18, z, 2, 'red_concrete'); }
  for (const [x, z] of [[50, 6], [-50, -4]]) for (let i = 0; i < 90; i++) for (let j = 0; j < 20; j++) { const a = i / 90 * 6.283, b = j / 20 * 6.283, r = 9 + Math.cos(b) * 3.4, y = TOP + 26 + Math.sin(a) * r, q = Math.cos(a) * r, e = Math.sin(b) * 3.4; c.set(Math.round(x + e), Math.round(y), Math.round(z + q), dice(i, j, 3, 2) < 0.08 ? ['yellow_concrete', 'light_blue_concrete', 'lime_concrete'][(i + j) % 3] : e * -Math.sign(x) > -0.6 ? 'pink_concrete' : 'orange_terracotta'); }
  for (let i = 0; i < 12; i++) { const a = i * 0.52, r = 32 + (i % 4) * 7, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), y = TOP + 32 + (i * 5) % 12; for (const [dx, dz, q] of [[0, 0, 3], [3, 1, 2.3], [-3, 0, 2.5], [1, 2, 2]]) c.ball(x + dx, y, z + dz, q, i % 3 ? 'white_wool' : 'pink_wool', 0.6); }
  platform(c, {
    look: 1, stage: (x, z) => { const d = Math.hypot(x, z), a = Math.atan2(z, x); if (d > 8.6) return null; if (d < 4.4) return 0; const k = Math.floor((a + Math.PI + 0.01) / (Math.PI / 4)) % 8; return k % 4 === 0 ? 1 : k % 4 === 2 ? 2 : k % 4 === 1 ? 3 : 4; },
    top: (x, _y, z) => { const d = Math.hypot(x, z), a = Math.atan2(z, x), cut = Math.abs(((a / (Math.PI / 4)) % 1 + 1) % 1 - 0.5) > 0.44 && d > 2; return d < 1.5 ? 'red_concrete' : cut ? 'pink_concrete' : d > 7.6 ? 'snow_block' : dice(x, 2, z, 9) < 0.16 ? ['yellow_concrete', 'light_blue_concrete', 'lime_concrete', 'magenta_concrete'][Math.floor(dice(x, 3, z, 9) * 4)] : d < 4.4 ? 'pink_concrete' : 'white_concrete'; },
    under: 'brown_concrete',
  });
  seats(c, 20, TOP + 14, -20);
}

// --- Orbit ------------------------------------------------------------------------------------

/** A dock in space, over a blue world, with nothing under it at all. */
export function drawOrbit(c: Canvas): void {
  c.biome = () => 'the_void';
  const hull = mix('smooth_quartz', 7, 'quartz_block', 3, 'white_concrete', 3);
  // The world below: seas, land, ice and weather.
  c.ball(0, 6, 0, 37, (x, y, z) => { const d = Math.hypot(x, y - 6, z); if (d < 35 || y < 8) return null; const n = hills(x + y * 0.7, z - y * 0.5, 11, 4) * 0.7 + hills(x, z + y, 5, 8) * 0.3, w = hills(x * 1.3 + z * 0.4, z * 0.7 + y, 8, 11); return w > 0.72 ? 'white_wool' : n > 0.6 ? (n > 0.74 ? 'brown_terracotta' : n > 0.66 ? 'green_concrete' : 'lime_terracotta') : n > 0.56 ? 'sand' : n < 0.3 ? 'blue_concrete' : 'light_blue_concrete'; });
  // Four docks the walls come out of: rings of steel with lights that lead in.
  sides((put, s) => {
    const light = ['red_concrete', 'lime_concrete', 'light_blue_concrete', 'orange_concrete'][s];
    for (let d = 28; d <= 42; d++) for (let a = -17; a <= 17; a++) for (let y = TOP - 9; y <= TOP + 15; y++) {
      const r = Math.hypot(a, (y - TOP - 3) * 1.25), rib = (d - 28) % 7 === 0;
      if (r > (rib ? 16.5 : 15.5) || (r < 14 && d < 42)) { continue; }
      if (Math.abs(a) <= 11 && y >= TOP - 1 && y <= TOP + 7 && d < 42) continue;
      put(a, y, d, d === 42 ? (Math.abs(a) % 5 === 0 || (y - TOP) % 5 === 0 ? 'gray_concrete' : 'black_concrete') : rib ? 'gray_concrete' : (Math.round(Math.atan2(y - TOP - 3, a) * 6) + 24) % 6 === 0 ? 'sea_lantern' : hull);
    }
    for (let d = 29; d <= 41; d += 2) for (const a of [-12, 12]) { put(a, TOP - 2, d, light); put(a, TOP + 8, d, light); }
    for (let a = -11; a <= 11; a++) for (let d = 28; d <= 41; d++) put(a, TOP - 2, d, Math.abs(a) < 2 && (d % 4) < 2 ? 'yellow_concrete' : 'light_gray_concrete');
    // Arms with sails for the sun.
    for (const e of [-1, 1]) { for (let q = 17; q <= 20; q++) put(e * q, TOP + 3, 35, 'iron_block'); for (let q = 21; q <= 31; q++) for (let d = 31; d <= 39; d++) put(e * q, TOP + 3, d, q === 26 || d === 35 ? 'iron_block' : (q + d) % 3 === 0 ? 'blue_stained_glass' : 'lapis_block'); }
  }, c);
  // A world with a ring, a red moon full of holes, a small cold one.
  c.ball(42, TOP + 33, 42, 11, (_x, y, _z) => ['orange_terracotta', 'smooth_sandstone', 'yellow_terracotta', 'white_terracotta', 'orange_terracotta', 'brown_terracotta'][Math.floor((y + 40) / 3) % 6]);
  for (let z = -22; z <= 22; z++) for (let x = -22; x <= 22; x++) { const d = Math.hypot(x, z); if (d > 14 && d < 21 && Math.abs(d - 17.5) > 0.6) c.set(42 + x, TOP + 33 + Math.round(x * 0.28 + z * 0.16), 42 + z, d > 18 ? 'light_gray_stained_glass' : dice(x, 1, z) < 0.3 ? 'calcite' : 'smooth_sandstone'); }
  c.ball(-43, TOP + 24, -41, 9, (x, y, z) => { for (const [a, b, e, r] of [[-36, 27, -36, 4], [-43, 18, -33, 3], [-36, 20, -43, 3], [-41, 32, -37, 3.4]]) if (Math.hypot(x - a, y - TOP - b, z - e) < r) return Math.hypot(x - a, y - TOP - b, z - e) < r - 1 ? null : 'red_terracotta'; return hills(x + y, z, 4, 6) > 0.6 ? 'red_sandstone' : 'terracotta'; });
  c.ball(-40, TOP + 12, 43, 6, (x, y, z) => (hills(x, z + y, 4, 2) > 0.55 ? 'blue_ice' : 'packed_ice'));
  // A rocket on its way, and the trail behind it.
  { const at = (k: number): [number, number, number] => [30 + k * 0.45, TOP - 14 + k, -34 - k * 0.3]; for (let k = 0; k < 26; k++) { const [x, y, z] = at(k), r = k < 3 ? 2.4 : k < 18 ? 3 : 3 - (k - 18) * 0.38; c.disc(Math.round(x), Math.round(y), Math.round(z), Math.max(0, r), k > 17 ? 'red_concrete' : k === 9 || k === 10 ? 'light_blue_stained_glass' : k % 6 === 0 ? 'light_gray_concrete' : 'white_concrete'); if (k < 7) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let q = 3; q < 7 - k / 2; q++) c.set(Math.round(x) + dx * q, Math.round(y), Math.round(z) + dz * q, 'red_concrete'); } for (let k = 1; k < 16; k++) { const [x, y, z] = at(-k); c.ball(Math.round(x), Math.round(y), Math.round(z), 1 + (k % 3) * 0.6 + k * 0.05, (bx, by, bz) => (dice(bx, by, bz, 2) < 0.75 - k * 0.03 ? (k < 5 ? 'ochre_froglight' : k < 9 ? 'orange_concrete' : 'light_gray_wool') : null)); } }
  // Lumps of rock, a thing with a dish, and stars.
  for (let i = 0; i < 16; i++) { const a = i * 0.39 + 0.2, r = 30 + (i * 7) % 24, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), y = TOP - 16 + (i * 13) % 48; if (Math.min(Math.abs(x), Math.abs(z)) < 15) continue; c.ball(x, y, z, 1.5 + (i % 4) * 0.7, (bx, by, bz) => (c.at(bx, by, bz) ? null : mix('tuff', 3, 'andesite', 3, 'cobbled_deepslate', 2, 'raw_iron_block', 1)(bx, by, bz)), 0.8); }
  { const x = 34, y = TOP + 14, z = -40; c.box(x - 1, y - 1, z - 2, x + 1, y + 1, z + 2, 'gold_block'); for (let k = 3; k < 9; k++) for (let q = -1; q <= 1; q++) { c.set(x + q, y, z + k, 'lapis_block'); c.set(x + q, y, z - k, 'lapis_block'); } c.disc(x, y + 3, z, 3, 'white_concrete', 1); c.disc(x, y + 2, z, 2, 'white_concrete'); c.set(x, y + 4, z, 'redstone_block'); }
  for (let i = 0; i < 300; i++) { const u = dice(i, 1, 5) * 6.283, v = dice(i, 2, 5) * 2 - 0.85, r = 62 + dice(i, 3, 5) * 8, h = Math.sqrt(Math.max(0, 1 - Math.min(1, v * v))), x = Math.round(Math.cos(u) * h * r), y = Math.round(TOP + v * 62), z = Math.round(Math.sin(u) * h * r); if (Math.max(Math.abs(x), Math.abs(z)) > 72 || Math.hypot(x, z) < 20) continue; c.add(x, y, z, i % 9 === 0 ? 'ochre_froglight' : i % 7 === 0 ? 'pearlescent_froglight' : 'sea_lantern'); }
  platform(c, {
    look: 6, stage: (x, z) => { const a = Math.abs(x), b = Math.abs(z), m = Math.min(a, b), r = Math.max(a, b); if (m > 5 && a + b > 13) return null; if (m < 2 || r > 5) return 0; return r <= 2 ? 1 : r <= 3 ? 2 : r <= 4 ? 3 : 4; },
    top: (x, _y, z) => { const a = Math.abs(x), b = Math.abs(z), m = Math.min(a, b), r = Math.max(a, b); return r === 8 ? 'gray_concrete' : m === 0 && r % 3 === 0 ? 'sea_lantern' : (r === 3 && m === 3) || (r === 7 && m === 4) ? 'pearlescent_froglight' : m < 2 ? (m === 1 ? 'light_gray_concrete' : r % 2 ? 'yellow_concrete' : 'white_concrete') : r > 5 ? ((x + z) & 1 ? 'smooth_quartz' : 'white_concrete') : 'light_blue_concrete'; },
    under: 'iron_block',
  });
  seats(c, 19, TOP + 14, 19);
}
