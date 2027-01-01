import { Canvas, dice, hills, mix } from './Canvas';
import { TOP, block, line, platform, seats, sides, sprite } from './holeKit';

const ring = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(z));

// --- Arcade -----------------------------------------------------------------------------------

const ART: readonly [readonly string[], Record<string, string>][] = [
  [['.rr...rr.', 'rrrr.rrrr', 'rwrrrrrrr', 'rwrrrrrrr', 'rrrrrrrrr', '.rrrrrrr.', '..rrrrr..', '...rrr...', '....r....'], { r: 'red_concrete', w: 'white_concrete' }],
  [['....y....', '....y....', '...yyy...', 'yyyyyyyyy', '.yykykyy.', '..ykyky..', '.yyyyyyy.', '.yyy.yyy.', 'yy.....yy'], { y: 'yellow_concrete', k: 'black_concrete' }],
  [['.ggggggg.', 'ggggggggg', 'gkkgggkkg', 'gkwgggkwg', 'ggggggggg', 'ggkkkkkgg', 'gggkkkggg', 'ggggggggg', 'g.gg.gg.g'], { g: 'lime_concrete', k: 'black_concrete', w: 'white_concrete' }],
  [['y...y...y', 'yy.yyy.yy', 'yyyyyyyyy', 'yyyyyyyyy', 'ybyyryybY', 'yyyyyyyyy', '.........', 'ooooooooo', 'ooooooooo'], { y: 'gold_block', Y: 'gold_block', b: 'light_blue_concrete', r: 'red_concrete', o: 'orange_concrete' }],
];

/** Four machines as high as houses, at night: the walls come out of their screens. */
export function drawArcade(c: Canvas): void {
  const ground = 60, lamp = ['pearlescent_froglight', 'sea_lantern', 'ochre_froglight', 'verdant_froglight'], body = ['magenta_concrete', 'light_blue_concrete', 'orange_concrete', 'lime_concrete'], dark = ['purple_concrete', 'blue_concrete', 'red_concrete', 'green_concrete'], words = ['HOLE', 'IN THE', 'WALL', 'ARCADE'];
  // The floor of the hall, a net of light in the dark, and the pool.
  for (let z = -62; z <= 62; z++) for (let x = -62; x <= 62; x++) {
    const d = Math.hypot(x, z), r = ring(x, z);
    if (d > 62) continue;
    c.set(x, ground - 1, z, 'black_concrete');
    if (r <= 21) c.set(x, ground, z, r === 21 ? 'pearlescent_froglight' : r === 20 ? 'white_concrete' : (Math.floor((x + 40) / 4) + Math.floor((z + 40) / 4)) % 2 ? 'slime_block' : 'lime_stained_glass');
    else c.set(x, ground, z, x % 6 === 0 || z % 6 === 0 ? (x % 6 === 0 && z % 6 === 0 ? 'sea_lantern' : d < 40 ? 'magenta_concrete' : 'purple_concrete') : 'black_concrete');
    if (r <= 19) c.set(x, ground - 1, z, 'verdant_froglight');
  }
  sides((put, s) => {
    const hi = TOP + 24;
    // The case: sides, back, and a front with the screen in it.
    block(put, -14, ground + 1, 29, 14, hi, 40, (_x, _y, _z) => body[s]);
    block(put, -13, ground + 1, 30, 13, hi - 1, 39, 'air');
    for (const e of [-14, 14]) for (let y = ground + 1; y <= hi; y++) { put(e, y, 28, dark[s]); put(e, y, 29, dark[s]); if (y % 2 === 0) put(e, y, 27, lamp[s]); }
    block(put, -13, TOP - 2, 29, 13, TOP + 8, 29, 'black_concrete');
    block(put, -11, TOP - 1, 29, 11, TOP + 7, 29, 'air');
    for (let y = TOP - 1; y <= TOP + 7; y++) for (let a = -11; a <= 11; a++) { put(a, y, 38, (a + 30) % 4 === 0 || (y - TOP + 1) % 4 === 0 ? dark[s] : 'black_concrete'); if (y === TOP - 1) for (let d = 30; d < 38; d++) put(a, y - 1, d, (a + d) % 5 ? 'black_concrete' : lamp[s]); }
    for (let d = 30; d < 38; d++) for (const a of [-12, 12]) for (let y = TOP - 2; y <= TOP + 8; y++) put(a, y, d, 'black_concrete');
    block(put, -12, TOP + 8, 30, 12, TOP + 8, 38, 'black_concrete');
    for (let a = -11; a <= 11; a += 2) { put(a, TOP + 8, 28, lamp[s]); put(a, TOP - 2, 28, lamp[s]); }
    // The name over it, lit from behind.
    block(put, -14, TOP + 11, 27, 14, TOP + 20, 28, dark[s]);
    for (let a = -14; a <= 14; a++) { put(a, TOP + 11, 26, a % 2 ? lamp[s] : 'white_concrete'); put(a, TOP + 20, 26, a % 2 ? 'white_concrete' : lamp[s]); }
    for (let y = TOP + 11; y <= TOP + 20; y++) for (const a of [-14, 14]) put(a, y, 26, y % 2 ? lamp[s] : 'white_concrete');
    const w = Canvas.width(words[s]), x0 = -Math.floor(w / 2), y = TOP + 13;
    if (s === 0) c.write(words[s], x0, y, -26, 'white_concrete'); else if (s === 2) c.write(words[s], -x0, y, 26, 'white_concrete', 'x', true);
    else if (s === 1) c.write(words[s], 26, y, x0, 'white_concrete', 'z'); else c.write(words[s], -26, y, -x0, 'white_concrete', 'z', true);
    // The desk with its stick and buttons, far below the screen.
    for (let d = 23; d <= 28; d++) for (let a = -14; a <= 14; a++) { const top = ground + 6 + Math.floor((d - 23) / 2); for (let q = ground + 1; q <= top; q++) put(a, q, d, Math.abs(a) === 14 ? dark[s] : q === top ? 'gray_concrete' : body[s]); }
    for (let q = 0; q < 5; q++) put(-8, ground + 8 + q, 25, 'light_gray_concrete');
    for (let q = -1; q <= 1; q++) for (let e = -1; e <= 1; e++) for (let h = 0; h < 3; h++) if (Math.abs(q) + Math.abs(e) + Math.abs(h - 1) < 3) put(-8 + q, ground + 12 + h, 25 + e, 'red_concrete');
    ([[2, 24], [6, 24], [10, 24], [4, 27], [8, 27]] as const).forEach(([a, d], i) => { for (const [q, e] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(a + q, ground + 8 + Math.floor((d - 23) / 2), d + e - 1, ['yellow_concrete', 'lime_concrete', 'light_blue_concrete', 'pink_concrete', 'white_concrete'][i]); });
  }, c);
  // Between them in the air: pictures of light, and stacks of coins.
  ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).forEach(([sx, sz], i) => {
    sprite(c, ART[i][0], ART[i][1], sx * 33, TOP - 4, sz * 33, i % 2 ? 'z' : 'x', 2);
    for (let k = 0; k < 5; k++) { const x = sx * (22 + (k % 3) * 5), z = sz * (22 + Math.floor(k / 2) * 6), h = 2 + Math.floor(dice(x, 1, z) * 7); for (let y = 0; y < h; y++) c.disc(x + (y % 3 === 1 ? 1 : 0), ground + 1 + y, z, 2, y % 2 ? 'gold_block' : 'yellow_concrete'); }
  });
  // And all over the sky above, little squares that fell out of some game.
  for (let i = 0; i < 46; i++) { const a = dice(i, 1, 1) * 6.283, r = 24 + dice(i, 2, 1) * 32, y = TOP + 20 + Math.floor(dice(i, 3, 1) * 30), x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), p = [...body, ...lamp][Math.floor(dice(i, 4, 1) * 8)]; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) c.add(x + dx, y + dy, z, p); }
  platform(c, {
    look: 0, stage: (x, z) => { const r = ring(x, z); return r >= 8 ? 1 : r >= 7 ? 2 : r >= 6 ? 3 : r >= 5 ? 4 : 0; },
    top: (x, _y, z) => (ring(x, z) === 8 ? ((x + z) & 1 ? 'white_concrete' : 'pearlescent_froglight') : (x === 0 && z === 0) || (Math.abs(x) % 4 === 2 && Math.abs(z) % 4 === 2) ? 'sea_lantern' : ring(x, z) === 4 ? 'light_blue_concrete' : (Math.floor((x + 9) / 2) + Math.floor((z + 9) / 2)) % 2 ? 'purple_concrete' : 'blue_concrete'),
    under: (x, _y, z) => (ring(x, z) === 8 ? 'magenta_concrete' : 'black_concrete'),
  });
  seats(c, 20, TOP + 15, 20);
}

// --- Magma Heart ------------------------------------------------------------------------------

/** Down in a mountain of fire: a ring of old stone over the lava, which goes from the middle outwards. */
export function drawMagmaHeart(c: Canvas): void {
  c.biome = () => 'basalt_deltas';
  const sea = 66, rock = mix('basalt', 5, 'smooth_basalt', 5, 'blackstone', 4, 'tuff', 1, 'deepslate', 2), hot = mix('magma_block', 3, 'blackstone', 2, 'smooth_basalt', 2);
  for (let z = -66; z <= 66; z++) for (let x = -66; x <= 66; x++) {
    const d = Math.hypot(x, z), a = Math.atan2(z, x);
    if (d > 66) continue;
    const lane = Math.min(Math.abs(x), Math.abs(z)), n = hills(x, z, 9, 2), wide = 27 + 7 * hills(Math.cos(a) * 12 + 40, Math.sin(a) * 12 + 40, 5, 6);
    // The wall of the crater: steep inside, torn on top, and gone down outside.
    const up = d < wide ? 0 : Math.min(1, (d - wide) / (5 + n * 7)), rim = TOP + 9 + n * 20 + 9 * hills(x + 90, z, 17, 3), fall = Math.max(0, d - 50) * 1.5;
    let h = Math.round(sea - 8 + (rim - sea + 8 - fall) * up);
    if (d < wide && d > 21 && dice(Math.floor(x / 3), 2, Math.floor(z / 3), 5) < 0.16) h = Math.round(sea + 2 + dice(Math.floor(x / 3), 4, Math.floor(z / 3), 5) * 9);
    const open = lane <= 11;
    c.set(x, sea - 9, z, 'blackstone');
    for (let y = sea - 8; y <= Math.max(h, sea); y++) {
      if (y > h) { c.set(x, y, z, 'lava'); continue; }
      // Where the walls come from there is a cave through the mountain.
      const arch = Math.round(8 - Math.max(0, lane - 7) * 0.9 + hills(x, z, 5, 8) * 2);
      if (open && y >= TOP - 3 && y <= TOP + arch && d < 47) continue;
      c.set(x, y, z, y > h - 2 && h > TOP + 12 && dice(x, y, z, 2) < 0.3 ? 'gilded_blackstone' : y <= sea + 1 + n * 4 ? hot : open && Math.abs(y - TOP - 2) < 11 && dice(x, y, z, 7) < 0.2 ? 'magma_block' : rock);
    }
  }
  // Falls of fire down the crater, each from a mouth in the rock.
  for (const [a, w] of [[0.78, 3], [2.35, 2], [3.93, 3], [5.5, 2], [1.13, 1], [4.2, 1]] as const) {
    let y = TOP + 14;
    for (let r = 48; r > 22; r--) {
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
      let top = y; while (top > sea && !c.at(x, top, z)) top--;
      for (let q = -w; q <= w; q++) { const px = x - Math.round(Math.sin(a) * q), pz = z + Math.round(Math.cos(a) * q); for (let h = top + 1; h <= Math.min(y, top + 12); h++) c.set(px, h, pz, 'lava'); c.set(px, top, pz, 'magma_block'); }
      y = Math.max(sea + 1, top + 1);
    }
  }
  // Teeth of glass about the gates, and lumps that hang in the heat.
  sides((put) => { for (const a of [-13, -12, 12, 13]) for (let y = sea; y <= TOP + 12 + (Math.abs(a) === 13 ? 3 : 0); y++) for (const d of [25, 26]) put(a, y, d, dice(a, y, d, 4) < 0.18 ? 'crying_obsidian' : 'obsidian'); for (let a = -11; a <= 11; a += 1) { const n = Math.floor(dice(a, 5, 5, 3) * 4); for (let k = 0; k < n; k++) put(a, TOP + 11 - k, 26, k === n - 1 ? 'magma_block' : 'obsidian'); put(a, TOP + 12, 26, 'obsidian'); put(a, TOP + 13, 26, a % 4 === 0 ? 'shroomlight' : 'obsidian'); } }, c);
  for (let i = 0; i < 9; i++) { const a = i * 0.698 + 0.3, r = 26 + (i % 3) * 5, y = TOP + 20 + (i * 7) % 15; c.ball(Math.round(Math.cos(a) * r), y, Math.round(Math.sin(a) * r), 2 + (i % 3) * 0.8, (x, q, z) => (dice(x, q, z, 3) < 0.25 ? 'magma_block' : rock(x, q, z)), 0.8); }
  platform(c, {
    look: 3, stage: (x, z) => { const d = Math.hypot(x, z); return d > 8.6 ? null : d < 1.5 ? 1 : d < 2.6 ? 2 : d < 3.7 ? 3 : d < 4.6 ? 4 : 0; },
    top: (x, _y, z) => { const d = Math.hypot(x, z), a = Math.atan2(z, x); return d > 7.6 ? 'polished_blackstone_bricks' : d < 1.5 ? 'shroomlight' : Math.abs(d - 4.9) < 0.5 ? 'gilded_blackstone' : Math.abs(Math.sin(a * 4)) < 0.18 ? 'magma_block' : mix('polished_basalt', 3, 'polished_blackstone', 4, 'chiseled_polished_blackstone', 1)(x, 1, z); },
    under: (x, _y, z) => (dice(x, 3, z) < 0.4 ? 'magma_block' : 'blackstone'),
  });
  seats(c, 19, TOP + 14, 19);
}

// --- Coral Lagoon -----------------------------------------------------------------------------

const palm = (c: Canvas, x: number, y: number, z: number, high: number, lean: [number, number]): void => {
  let px = x, pz = z;
  for (let i = 0; i < high; i++) { px = x + Math.round(lean[0] * (i / high) ** 2 * 4); pz = z + Math.round(lean[1] * (i / high) ** 2 * 4); c.set(px, y + i, pz, 'jungle_log'); }
  const t = y + high;
  c.set(px, t, pz, 'persistent_jungle_leaves');
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const n = dx && dz ? 3 : 5; for (let k = 1; k <= n; k++) { c.add(px + dx * k, t - (k > 3 ? 2 : k > 2 ? 1 : 0) + (k === 1 ? 0 : 0), pz + dz * k, 'persistent_jungle_leaves'); if (k === 3) c.add(px + dx * k, t, pz + dz * k, 'persistent_jungle_leaves'); } }
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0]]) c.add(px + dx, t - 1, pz + dz, 'brown_terracotta');
};

/** An island like a ring, warm clear water in it, and reefs in every colour below: whoever falls gets wet. */
export function drawCoralLagoon(c: Canvas): void {
  c.biome = () => 'warm_ocean';
  const sea = 71, sand = mix('sand', 9, 'sandstone', 1), corals = ['tube_coral_block', 'brain_coral_block', 'bubble_coral_block', 'fire_coral_block', 'horn_coral_block'];
  for (let z = -68; z <= 68; z++) for (let x = -68; x <= 68; x++) {
    const d = Math.hypot(x, z), a = Math.atan2(z, x);
    if (d > 68) continue;
    const lane = Math.min(Math.abs(x), Math.abs(z)), n = hills(x, z, 10, 3), land = Math.max(0, 1 - ((d - 42 - n * 5) / 11) ** 2) * Math.min(1, Math.max(0, lane - 11) / 6);
    const reef = d < 34 && hills(x + 60, z, 6, 9) > 0.62 ? 4 + hills(x, z, 3, 4) * 5 : 0, h = Math.round(sea - 12 + n * 3 + reef + land * (16 + 5 * hills(Math.cos(a) * 8, Math.sin(a) * 8, 3, 5)));
    c.set(x, sea - 13, z, 'sandstone');
    for (let y = sea - 12; y <= Math.max(h, sea - 1); y++) {
      if (y > h) { c.set(x, y, z, 'water'); continue; }
      c.set(x, y, z, reef && y > sea - 11 ? corals[Math.floor(hills(x * 1.3, z * 1.3, 5, 12) * 9) % 5] : h > sea + 3 && y === h ? 'grass_block' : h > sea + 3 && y > h - 3 ? 'dirt' : sand);
    }
    if (reef && h < sea - 2 && dice(x, 1, z, 6) < 0.25) c.set(x, h + 1, z, ['tube_coral', 'brain_coral', 'bubble_coral', 'fire_coral', 'horn_coral'][Math.floor(dice(x, 2, z, 6) * 5)]);
    else if (!reef && h < sea - 3 && dice(x, 1, z, 7) < 0.12) c.set(x, h + 1, z, 'seagrass');
    if (h > sea + 3 && dice(x, 3, z, 7) < 0.14) c.set(x, h + 1, z, dice(x, 4, z, 7) < 0.7 ? 'short_grass' : 'poppy');
  }
  const ground = (x: number, z: number): number => { let y = TOP + 20; while (y > sea - 13 && !c.at(x, y, z)) y--; return y + 1; };
  for (let i = 0; i < 26; i++) { const a = i * 0.2417 * Math.PI, r = 40 + dice(i, 1, 9) * 9, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), y = ground(x, z); if (Math.min(Math.abs(x), Math.abs(z)) > 15 && y > sea + 1) palm(c, x, y, z, 7 + Math.floor(dice(i, 2, 9) * 6), [dice(i, 3, 9) - 0.5, dice(i, 4, 9) - 0.5]); }
  // Gates of bones: the ribs of something that was very big.
  sides((put) => {
    for (const d of [27, 31, 35, 39]) { const k = (d - 27) / 4; for (let i = 0; i <= 40; i++) { const t = i / 40, y = Math.round(sea - 6 + t * (TOP + 10 - k - sea + 6)), a = Math.round(12.4 + Math.sin(t * Math.PI) * 3.4 - (t > 0.85 ? (t - 0.85) * 40 : 0)); for (const q of [0, 1]) { put(a + q, y, d, 'bone_block'); put(-a - q, y, d, 'bone_block'); } } }
    for (let d = 25; d <= 44; d++) { const y = TOP + 11 - Math.floor((d - 25) / 6); for (let a = -6; a <= 6; a++) if (Math.abs(a) < 3 || (d - 27) % 4 === 0) put(a, y + (Math.abs(a) < 2 ? 1 : 0), d, (d - 27) % 4 === 0 || Math.abs(a) < 2 ? 'bone_block' : 'calcite'); }
    for (const a of [-9, 9]) { put(a, TOP + 9, 27, 'iron_chain'); put(a, TOP + 8, 27, 'lantern_hanging'); }
  }, c);
  // A ship that ran aground, a light to warn the next one, and a castle somebody built of sand.
  const plank = mix('spruce_planks', 4, 'dark_oak_planks', 3, 'oak_planks', 1);
  for (let i = -11; i <= 11; i++) { const w = Math.round(4.4 * Math.sqrt(Math.max(0, 1 - (i / 12) ** 2))); for (let q = -w; q <= w; q++) for (let y = 0; y < 6; y++) if ((Math.abs(q) >= w - (y < 2 ? 2 - y : 0) || y === 4) && !(dice(i, y, q, 8) < 0.1)) c.set(-34 + i, sea - 3 + y + Math.round(i * 0.3), 33 + Math.round(i * 0.5) + q, plank); }
  line(c, [-34, sea + 2, 33], [-38, sea + 19, 30], 'spruce_log'); line(c, [-43, sea + 11, 33], [-31, sea + 14, 29], 'spruce_log'); for (let y = 0; y < 7; y++) for (let k = -4; k <= 4; k++) if (dice(k, y, 1, 3) > 0.22) c.add(-36 + k, sea + 5 + y, 31 - Math.round(k * 0.3), 'white_wool');
  { const x = 36, z = -36, y = ground(x, z); for (let k = -2; k < 24; k++) c.disc(x, y + k, z, 4 - Math.min(1.6, k * 0.08), Math.floor((k + 12) / 4) % 2 ? 'red_concrete' : 'white_concrete', k < 22 ? 2 - Math.min(1, k * 0.06) : -1); c.disc(x, y + 24, z, 4, 'dark_oak_planks'); for (let k = 25; k < 28; k++) c.disc(x, y + k, z, 2, 'sea_lantern'); c.disc(x, y + 28, z, 3, 'red_concrete'); c.disc(x, y + 29, z, 2, 'red_concrete'); c.set(x, y + 30, z, 'red_concrete'); }
  { const x = -35, z = -35, y = ground(x, z); c.box(x - 6, y - 2, z - 6, x + 6, y + 3, z + 6, 'smooth_sandstone'); for (const [dx, dz] of [[-6, -6], [6, -6], [6, 6], [-6, 6], [0, 0]]) { const h = dx ? 8 : 13; for (let k = 0; k < h; k++) c.disc(x + dx, y + k, z + dz, 2, k === h - 1 ? 'chiseled_sandstone' : 'sandstone'); for (const [ex, ez] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) c.set(x + dx + ex, y + h, z + dz + ez, 'smooth_sandstone'); c.pillar(x + dx, y + h, y + h + 3, z + dz, 'oak_fence'); c.box(x + dx, y + h + 2, z + dz, x + dx + 2, y + h + 3, z + dz, dx ? 'light_blue_wool' : 'orange_wool'); } }
  // Parasols and towels on the beach.
  for (const [x, z, p] of [[33, 27, 'red_wool'], [27, 34, 'yellow_wool'], [40, 33, 'cyan_wool'], [-24, -40, 'magenta_wool']] as const) { const y = ground(x, z); c.pillar(x, y, y + 4, z, 'bamboo_fence'); c.disc(x, y + 5, z, 3, (bx, _y, bz) => ((bx - x + bz - z) & 1 ? 'white_wool' : p)); c.set(x, y + 6, z, p); c.box(x + 2, y, z + 1, x + 2, y, z + 3, p.replace('wool', 'carpet')); }
  platform(c, {
    look: 2, stage: (x, z) => { const d = Math.hypot(x, z); return d > 8.6 ? null : d > 7.7 ? 1 : d > 6.8 ? 2 : d > 5.9 ? 3 : d > 5 ? 4 : 0; },
    top: (x, _y, z) => { const d = Math.hypot(x, z), a = Math.atan2(z, x), star = 3.4 + 2.2 * Math.cos(a * 5); return d < star - 1.1 ? 'orange_terracotta' : d < star ? 'orange_concrete' : d > 7.6 ? 'stripped_jungle_log' : d > 6.8 ? 'bamboo_mosaic' : mix('smooth_sandstone', 5, 'sandstone', 2, 'bamboo_planks', 1)(x, 1, z); },
    under: 'jungle_planks',
  });
  seats(c, 19, TOP + 12, 19);
}
