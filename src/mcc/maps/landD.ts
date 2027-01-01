import { Canvas, dice, hills, mix, type Face } from './Canvas';
import { Plot, Site, type Pad } from './landKit';
import { level } from './landA';

const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/**
 * Frostpeak: a mountain in the middle of everything. A ski village at its
 * foot, a lift up to the observatory on the summit, slopes, a rink, a
 * frozen lake, hot springs, and an old mine that goes right through it, past
 * a cave of crystals.
 */
export function drawFrostpeak(c: Canvas): void {
  const TOP = 30;
  const h = (x: number, z: number): number => {
    const r = Math.hypot(x * 0.95, z * 1.05) + (hills(x, z, 14, 101) - 0.5) * 16;
    let y = 2 + hills(x, z, 15, 102) * 4 + (TOP + 3) * ease(1 - (r - 12) / 40);
    // Ledges: here and there the mountain goes up in steps.
    if (y > 9) y += (Math.round(y / 6) * 6 - y) * 0.55 * ease(hills(x, z, 11, 103) * 2 - 0.6);
    y += (-3 - y) * ease((11 - Math.hypot(x + 50, z + 50)) / 5);
    return y;
  };
  c.biome = () => 'snowy_plains';
  const L = (x0: number, z0: number, x1: number, z1: number, b = 5, up = 0) => level(h, x0, z0, x1, z1, b, up);
  const p = {
    top: [-15, -15, 15, 15, TOP, 5] as Pad, village: [-24, 48, 26, 64, 4, 6] as Pad, rink: [32, 44, 52, 58, 3, 4] as Pad, lowLift: [-34, 42, -28, 50, 4, 4] as Pad, east: L(54, -12, 64, 0, 5), mineA: [-62, -8, -50, 4, 4, 5] as Pad, mineB: [40, -42, 50, -32, 6, 5] as Pad,
    hut: L(-30, 16, -22, 23, 4), camp: L(18, -36, 26, -29, 4), springs: [-16, -66, 2, -54, 4, 5] as Pad, jump: L(50, 18, 58, 26, 4), north: L(20, -66, 30, -58, 4),
  };
  const starts: [number, number][] = [[28, 68], [-36, 66], [-69, 24], [-69, -30], [-30, -69], [44, -66], [70, -24], [70, 30]], flat = starts.map(([x, z]): Pad => [x - 2, z - 2, x + 2, z + 2, Math.max(1, Math.round(h(x, z))), 4]);
  const slope = (x: number, k: number, z: number) => (dice(x, k, z, 5) < 0.16 ? 'packed_ice' : 'snow_block'), path = (x: number, k: number, z: number) => (dice(x, k, z, 5) < 0.45 ? 'gravel' : dice(x, k, z, 5) < 0.6 ? 'coarse_dirt' : 'snow_block');
  const s = new Site(c, {
    h, sea: -1, low: -14, rim: [68, 17], soil: 'dirt', rock: 'stone', bed: 'gravel', cliff: mix('stone', 5, 'andesite', 2, 'tuff', 1, 'snow_block', 1), skin: () => 'snow_block', pads: [...Object.values(p), ...flat],
    roads: [
      // The road up, in wide bends round the mountain, and two slopes straight down.
      { at: [[0, 48], [14, 38], [34, 26], [42, 4], [34, -16], [16, -28], [-8, -27], [-26, -14], [-26, 2], [-14, 10]], w: 1.7, paint: path, steps: 'cobblestone', lamps: [15, 'spruce_fence', 'lantern'] },
      { at: [[-50, -2], [-36, -12], [-26, -14]], w: 1.2, paint: path, steps: 'cobblestone' }, { at: [[54, -6], [42, 4]], w: 1.2, paint: path, steps: 'cobblestone' }, { at: [[-7, -54], [-8, -40], [-8, -27]], w: 1.2, paint: path, steps: 'cobblestone' }, { at: [[16, -28], [22, -40], [25, -58]], w: 1.2, paint: path, steps: 'cobblestone' },
      { at: [[6, 15], [8, 30], [-2, 47]], w: 2.2, paint: slope, steps: 'snow_brick' },
    ],
  });
  starts.forEach(([x, z], i) => s.startAt(i, x, z));
  s.dropAt([0, 12], [-12, -6], [10, -11], [-10, 30], [26, 32], [-36, 30], [30, -24], [-30, -26], [-6, 53], [12, 4]);
  c.mark('watch', 0, 64 + TOP + 24, 30);
  for (let z = -66; z < -34; z++) for (let x = -66; x < -34; x++) if (s.ground(x, z) < -1) s.set(x, -1, z, dice(x, 1, z) < 0.2 ? 'packed_ice' : 'ice');

  const log = (base: number, trim = 'stripped_spruce_log') => (x: number, k: number, z: number) => ((k - base) % 4 === 0 ? trim : (x + z) % 9 === 0 ? 'spruce_planks' : 'spruce_log');
  const chalet = (at: [number, number, number, number], base: number, floors: number, axis: 'x' | 'z', doors: [Face, number, number?][], up: [number, number, Face][], rooms: string[], salt: number, glass = 'yellow_stained_glass') => {
    const t = s.home({ at, base, floors, wall: log(base), post: 'stripped_dark_oak_log', floor: 'spruce_planks', glass, open: 3, kind: 'spruce', doors, up, lid: null, plinth: 'cobblestone' });
    s.gable(at[0], at[1], at[2], at[3], t, axis, 'snow_brick', 'snow_bricks', 'stripped_spruce_log', 2); rooms.forEach((r, f) => s.fill(at[0] + 1, at[1] + 1, at[2] - 1, at[3] - 1, base + 1 + f * 4, r, salt + f)); return t;
  };
  // --- The village ---------------------------------------------------------------------------------------
  s.box(-24, 4, 48, 26, 4, 64, (x, k, z) => (Math.abs(z - 55) < 2 || Math.abs(x) < 2 ? (dice(x, k, z) < 0.4 ? 'stone_bricks' : 'cobblestone') : 'snow_block'));
  chalet([-20, 57, -8, 64], 4, 2, 'x', [['north', -14], ['north', -13], ['east', 60]], [[-19, 63, 'north']], ['living', 'study'], 111); s.box(-10, 5, 62, -9, 6, 63, 'air'); s.loot(-9, 5, 63, 0, 'north'); s.loot(-9, 9, 58, 1, 'west'); s.bed(-15, 9, 61, 'west');
  chalet([6, 58, 14, 64], 4, 1, 'z', [['north', 10], ['west', 61]], [], ['shop'], 113, 'orange_stained_glass'); s.loot(13, 5, 63, 0, 'north'); chalet([18, 57, 25, 64], 4, 2, 'x', [['north', 21], ['west', 60]], [[24, 63, 'north']], ['kitchen', 'living'], 115); s.loot(19, 5, 58, 0); s.loot(19, 9, 63, 0, 'north');
  // A tree with lights, stalls and a fire with benches.
  s.pine(-1, 5, 60, 11); for (const [x, k, z, l] of [[-3, 8, 61, 'ochre'], [1, 9, 61, 'pearlescent'], [0, 11, 59, 'verdant'], [-2, 13, 60, 'ochre'], [1, 7, 58, 'verdant'], [-3, 10, 58, 'pearlescent']] as const) s.set(x, k, z, `${l}_froglight`); s.set(-1, 18, 60, 'glowstone');
  for (const [x, a] of [[-22, 'red_wool'], [-14, 'green_wool'], [14, 'blue_wool']] as const) { for (const o of [0, 3]) for (const z of [49, 51]) s.box(x + o, 5, z, x + o, 7, z, 'spruce_fence'); s.box(x, 8, 49, x + 3, 8, 51, (q) => ((q - x) % 2 ? 'white_wool' : a)); s.box(x + 1, 5, 51, x + 2, 5, 51, 'barrel'); } s.loot(15, 5, 49, 0, 'north'); s.set(5, 5, 53, 'campfire'); for (const [x, z, f] of [[3, 53, 'west'], [7, 53, 'east'], [5, 51, 'north']] as const) s.stair(x, 5, z, 'spruce', f); for (const [x, z] of [[-5, 52], [9, 55], [-23, 56], [17, 55], [2, 57]]) s.lamp(x, 5, z, 'spruce_fence');
  // --- The rink ------------------------------------------------------------------------------------------------
  s.disc(42, 3, 51, 8, 'ice'); s.disc(42, 2, 51, 8, 'packed_ice'); s.disc(42, 4, 51, 9, (x, _k, z) => (Math.abs(x - 42) < 2 || Math.abs(z - 51) < 2 ? null : 'spruce_fence'), 8); for (const [x, z] of [[35, 45], [49, 45], [35, 57], [49, 57]]) s.lamp(x, 4, z, 'spruce_fence', 'sea_lantern', 4); s.home({ at: [50, 48, 54, 53], base: 3, floors: 1, wall: 'light_blue_concrete', post: 'white_concrete', floor: 'spruce_planks', kind: 'spruce', doors: [['west', 50], ['west', 51]], lid: 'snow_block' }); s.loot(53, 4, 52, 0, 'west'); s.loot(42, 4, 51, 1, 'west'); s.set(42, 3, 51, 'packed_ice');
  // --- The summit -----------------------------------------------------------------------------------------------
  s.box(-15, TOP, -15, 15, TOP, 15, (x, k, z) => { const r = Math.hypot(x, z); return r > 15.5 ? null : r > 14.3 ? 'packed_ice_bricks' : Math.abs(x) < 2 || Math.abs(z) < 2 ? 'polished_andesite' : dice(x, k, z) < 0.3 ? 'andesite' : 'snow_block'; });
  // The observatory: a round hall with a gallery, a dome that is open to one side, and the telescope.
  const oz = -3, hall = mix('snow_bricks', 5, 'light_gray_concrete', 1); for (let k = 1; k <= 7; k++) s.disc(0, TOP + k, oz, 8, (x, q, z) => (q === TOP + 7 || (Math.round(Math.atan2(z - oz, x) * 8 / Math.PI) & 1) === 0 ? 'packed_ice_bricks' : q > TOP + 1 && q < TOP + 5 ? 'light_blue_stained_glass' : hall(x, q, z)), 7); s.disc(0, TOP, oz, 8, 'polished_andesite'); s.disc(0, TOP + 5, oz, 7, 'spruce_planks', 4.4); s.disc(0, TOP + 6, oz, 4.9, (_x, _k, z) => (z > oz + 3 ? null : 'spruce_fence'), 4);
  s.ball(0, TOP + 7, oz, 8.4, (x, k, z) => (k <= TOP + 7 || Math.hypot(x, k - TOP - 7, z - oz) < 7.4 ? null : Math.abs(x) < 2 && z > oz - 2 ? null : 'cut_copper')); for (const [x, z] of [[0, 5], [0, -11], [8, oz], [-8, oz]]) s.box(x - (z === oz ? 0 : 1), TOP + 1, z - (z === oz ? 1 : 0), x + (z === oz ? 0 : 1), TOP + 3, z + (z === oz ? 1 : 0), 'air');
  s.flight(-5, TOP, oz + 3, 'north', 5, 'spruce', { wide: 2, under: 'spruce_planks', room: 4 }); s.box(-1, TOP + 1, oz - 1, 1, TOP + 2, oz + 1, 'polished_andesite'); s.set(0, TOP + 3, oz, 'iron_block'); for (let i = 0; i < 7; i++) s.box(-1, TOP + 4 + i, oz + i - 1, 1, TOP + 5 + i, oz + i, (x, k, z) => (x === 0 && (k + z) % 2 ? 'gold_block' : 'black_concrete'));
  s.loot(3, TOP + 1, oz - 1, 2, 'south'); s.loot(4, TOP + 6, oz - 4, 2, 'south'); s.table(-3, TOP + 1, oz - 4, 'south'); s.loot(6, TOP + 6, oz + 1, 1, 'west'); for (const [x, z] of [[-11, 9], [11, 9], [-11, -9], [12, -6]]) { s.pine(x, TOP + 1, z, 5, 'persistent_spruce_leaves', 'spruce_log', true); } for (const [x, z] of [[4, 11], [-4, 11]]) s.lamp(x, TOP + 1, z, 'iron_bars', 'sea_lantern', 3);
  // --- The lift ------------------------------------------------------------------------------------------------------
  const station = (x: number, k: number, z: number, door: Face, salt: number) => { s.home({ at: [x - 3, z - 3, x + 3, z + 3], base: k, floors: 1, tall: 4, wall: (_x, q) => (q === k + 1 ? 'cobblestone' : 'red_concrete'), post: 'stripped_dark_oak_log', floor: 'spruce_planks', glass: 'light_blue_stained_glass', kind: 'spruce', doors: [[door, door === 'north' || door === 'south' ? x : z]], lid: 'snow_block' }); void salt; };
  station(-31, 4, 46, 'east', 1); s.loot(-33, 5, 44, 0); s.box(-31, 5, 43, -31, 7, 43, 'air'); station(-13, TOP, 13, 'east', 2); s.loot(-15, TOP + 1, 15, 0, 'north'); s.box(-13, TOP + 1, 16, -13, TOP + 3, 16, 'air');
  const from = [-31, 14, 44], to = [-13, TOP + 8, 15]; for (let i = 0; i <= 60; i++) { const f = i / 60, x = Math.round(from[0] + (to[0] - from[0]) * f), z = Math.round(from[2] + (to[2] - from[2]) * f), k = Math.round(from[1] + (to[1] - from[1]) * f - Math.sin(f * Math.PI) * 1.5); s.set(x, k, z, 'black_concrete'); if (i === 20 || i === 42) { s.box(x, s.ground(x, z) + 1, z, x, k - 1, z, 'light_gray_concrete'); s.box(x - 1, k, z, x + 1, k, z, 'light_gray_concrete'); } if (i % 12 === 7) { s.box(x, k - 3, z, x, k - 1, z, 'iron_chain'); s.box(x - 1, k - 4, z, x + 1, k - 4, z, 'spruce_slab'); s.set(x, k - 4, z, 'spruce_planks'); } } for (const [x, k, z] of [[-31, 9, 46], [-13, TOP + 5, 13]]) { s.box(x, k, z, x, k + 4, z, 'light_gray_concrete'); s.disc(x, k + 4, z, 2, 'iron_block', 1); }
  // --- Huts on the way up --------------------------------------------------------------------------------------------
  chalet([-29, 17, -23, 22], p.hut[4], 1, 'x', [['south', -26], ['east', 19]], [], ['living'], 117); s.loot(-28, p.hut[4] + 1, 18, 1); chalet([19, -35, 25, -30], p.camp[4], 1, 'x', [['south', 22], ['west', -32]], [], ['kitchen'], 118); s.loot(24, p.camp[4] + 1, -34, 1); chalet([55, -11, 63, -2], p.east[4], 2, 'z', [['west', -6], ['south', 59]], [[56, -3, 'north']], ['store', 'living'], 119); s.loot(62, p.east[4] + 1, -10, 0); s.loot(62, p.east[4] + 5, -3, 1, 'north'); chalet([21, -65, 29, -59], p.north[4], 1, 'x', [['south', 25], ['east', -62]], [], ['work'], 121); s.loot(22, p.north[4] + 1, -64, 0);
  // --- The mine, right through the mountain -----------------------------------------------------------------------------
  const a = p.mineA[4], b = p.mineB[4], gallery = { floor: mix('gravel', 2, 'cobblestone', 1, 'coarse_dirt', 1), wall: mix('stone', 6, 'andesite', 2, 'coal_ore', 1, 'iron_ore', 1), steps: 'cobblestone', high: 4, light: 'lantern', every: 8 };
  s.tunnel([[-50, a + 1, -2], [-34, 3, -2], [-18, 3, 2], [0, 3, 0], [18, 4, -10], [32, 6, -26], [43, b + 1, -36]], 2, gallery); s.tunnel([[0, 3, 0], [4, 3, 18], [12, 4, 34], [14, s.ground(14, 44) + 1, 44]], 1, { ...gallery, high: 3 });
  for (let x = -48; x < -20; x += 6) { const z = -2 + (x > -34 ? (x + 34) * 0.25 : 0), k = x < -34 ? a + 1 + (3 - a - 1) * (x + 50) / 16 : 3; for (const q of [-2, 2]) s.box(x, Math.round(k), Math.round(z + q), x, Math.round(k) + 2, Math.round(z + q), 'spruce_log'); s.box(x, Math.round(k) + 3, Math.round(z - 2), x, Math.round(k) + 3, Math.round(z + 2), 'spruce_planks'); }
  s.box(-51, a + 1, -5, -50, a + 6, 1, (_x, k, z) => (z > -5 && z < 1 && k < a + 5 ? 'air' : 'spruce_log')); s.home({ at: [-61, -7, -55, -2], base: a, floors: 1, wall: 'spruce_planks', post: 'spruce_log', floor: 'cobblestone', kind: 'spruce', open: 3, glass: 'glass', doors: [['east', -4]], lid: 'snow_block' }); s.fill(-60, -6, -56, -3, a + 1, 'work', 123); s.loot(-60, a + 1, -3, 0, 'north'); s.heap(-56, a + 1, 1, ['coal_block', 'raw_iron_block', 'cobblestone'], 7, 3); for (const z of [-4, 0]) s.lamp(-52, a + 1, z, 'spruce_fence');
  s.box(43, b + 1, -40, 44, b + 6, -33, (_x, k, z) => (z > -40 && z < -33 && k < b + 5 && Math.abs(z + 36.5) < 3 ? 'air' : 'spruce_log')); s.heap(46, b + 1, -35, ['raw_iron_block', 'coal_block', 'barrel'], 6, 5); s.loot(47, b + 1, -40, 0, 'south'); s.lamp(45, b + 1, -32, 'spruce_fence');
  // The cave of crystals in its heart.
  const geode = (x: number, k: number, z: number) => (dice(x, k, z, 6) < 0.3 ? 'calcite' : dice(x, k, z, 6) < 0.34 ? 'sea_lantern' : 'amethyst_block'); s.ball(0, 9, 0, 11, (x, k, z) => (k < 2 ? null : geode(x, k, z)), 0.8); s.ball(0, 9, 0, 9.6, 'air', 0.78); s.box(-9, 2, -9, 9, 2, 9, (x, k, z) => (Math.hypot(x, z) < 9.4 ? (dice(x, k, z) < 0.3 ? 'calcite' : 'smooth_basalt') : null));
  for (const [x, z, n] of [[-5, -5, 7], [5, -4, 5], [-6, 5, 4], [6, 5, 6], [0, -8, 4]]) for (let i = 0; i < n; i++) s.disc(x + Math.round(i * 0.3 * Math.sign(-x || 1)), 3 + i, z, Math.max(0, 1.6 - i * 0.3), i % 3 === 1 ? 'pearlescent_froglight' : 'amethyst_block'); s.box(-9, 3, -2, 9, 6, 2, (x, k, z) => (s.free(x, k, z) ? null : 'air')); for (const f of [-1, 0, 1]) s.box(f, 3, 3, f, 6, 9, 'air');
  s.loot(3, 3, -6, 2, 'south'); s.loot(-3, 3, 7, 1, 'north'); s.loot(-35, 3, 0, 0, 'north'); s.loot(20, 4, -13, 0, 'south');
  // Shafts with ladders from the cave up to the summit.
  s.box(10, 12, 9, 14, TOP, 13, (x, k, z) => (x === 12 && z === 11 ? 'air' : k >= TOP - 1 ? null : s.free(x, k, z) ? 'stone' : null)); s.box(12, 4, 11, 12, TOP, 11, 'air'); s.box(12, 3, 10, 12, TOP - 1, 10, 'stone'); s.ladder(12, 11, 'south', 4, TOP); s.tunnel([[7, 3, 5], [12, 4, 12]], 1, { ...gallery, high: 3 }); s.ladder(12, 11, 'south', 4, TOP); s.box(12, 3, 10, 12, TOP - 1, 10, 'stone');
  for (const [x, z] of [[11, 10], [13, 10], [11, 12], [13, 12]]) s.box(x, TOP + 1, z, x, TOP + 3, z, 'spruce_fence'); s.box(11, TOP + 4, 10, 13, TOP + 4, 12, 'snow_block');
  // --- Hot springs, the jump, and a cabin on the lake ---------------------------------------------------------------------
  s.disc(-8, 4, -60, 7.5, mix('stone', 2, 'calcite', 2, 'andesite', 1)); s.disc(-10, 4, -61, 3.6, 'water'); s.disc(-10, 3, -61, 3.6, 'calcite'); s.disc(-4, 4, -58, 2.4, 'water'); s.disc(-4, 3, -58, 2.4, 'calcite'); for (const [x, z] of [[-14, -65], [1, -62], [-15, -56]]) s.rock(x, 5, z, 1.9, mix('calcite', 1, 'andesite', 1)); s.loot(-1, 5, -55, 0, 'north'); s.box(-6, 5, -65, -2, 5, -63, 'bamboo_planks'); for (const x of [-6, -2]) s.box(x, 6, -64, x, 8, -64, 'bamboo_fence'); s.box(-7, 9, -66, -1, 9, -62, 'bamboo_slab'); s.loot(-4, 6, -65, 1, 'south');
  const j = p.jump[4]; for (let i = 0; i < 12; i++) { s.box(51, j + 12 - Math.round(i * 0.75), 14 + i, 56, j + 12 - Math.round(i * 0.75), 14 + i, 'packed_ice'); if (i % 3 === 0) for (const x of [51, 56]) s.box(x, s.ground(x, 14 + i) + 1, 14 + i, x, j + 11 - Math.round(i * 0.75), 14 + i, 'spruce_log'); } s.box(50, j + 12, 10, 57, j + 12, 13, 'spruce_planks'); for (const x of [50, 57]) for (const z of [10, 13]) { s.box(x, s.ground(x, z) + 1, z, x, j + 16, z, 'spruce_log'); } s.box(50, j + 17, 10, 57, j + 17, 13, 'red_concrete'); s.ladder(53, 9, 'north', s.ground(53, 9) + 1, j + 12); s.box(53, s.ground(53, 10) + 1, 10, 53, j + 11, 10, 'spruce_log'); s.loot(56, j + 13, 11, 1, 'west'); s.take(48, 7, 58, 28);
  s.box(-53, -1, -52, -47, -1, -47, 'spruce_planks'); s.home({ at: [-53, -52, -48, -48], base: -1, floors: 1, wall: 'stripped_spruce_log', post: 'dark_oak_log', floor: 'spruce_planks', kind: 'spruce', open: 2, doors: [['south', -50]], lid: 'snow_block' }); s.loot(-52, 0, -51, 1, 'south'); s.set(-49, 0, -51, 'furnace');
  s.cache(-62, 44, 0, 'east', 'spruce_log'); s.cache(64, 48, 0, 'west', 'spruce_log'); s.cache(-64, -62, 0, 'south', 'packed_ice'); s.cache(62, -56, 0, 'west', 'andesite'); s.cache(-46, 24, 0, 'east', 'spruce_log'); s.cache(38, 20, 0, 'west', 'packed_ice');
  // --- Woods ---------------------------------------------------------------------------------------------------------------
  s.grove(-77, -77, 77, 77, 6, 130, (x, k, z, r) => { const q = Math.hypot(x, z); if (q < 22 || (q < 44 && r > 0.5) || r > 0.86) return; if (r < 0.07) s.rock(x, k, z, 1.8, mix('stone', 2, 'snow_block', 1)); else s.pine(x, k, z, 5 + Math.floor(dice(x, 8, z) * 6), 'persistent_spruce_leaves', 'spruce_log', true); }, 1);
  s.strew(0.14, 131, (_x, _k, _z, r) => (r < 0.8 ? 'snow' : null));
  s.hide(84, 31);
  s.mend();
}

/**
 * Bonefield: a park in the jungle that was given up when its beasts turned
 * out to be a little too much. Skeletons as long as streets, a visitors'
 * house round one of them, pens with bent bars, a dome for what flew, a
 * river with a fall, a tar pit, and a hill that still smokes.
 */
export function drawBonefield(c: Canvas): void {
  const river = (x: number) => 20 + Math.sin(x / 17) * 8 + Math.sin(x / 6) * 1.5, cone = (x: number, z: number) => Math.hypot(x - 46, z + 44);
  const h = (x: number, z: number): number => {
    let y = 3.2 + hills(x, z, 18, 141) * 7 + hills(x, z, 7, 142) * 1.4; const v = cone(x, z);
    y += ease(1 - v / 27) * 22; if (v < 8) y += (14 - y) * ease((8 - v) / 3.5);
    y += ease(1 - Math.hypot(x + 56, z - 2) / 22) * 11;
    return y + (-4 - y) * ease((7.5 - Math.abs(z - river(x))) / 5);
  };
  c.biome = (x, z) => (cone(x, z) < 26 ? 'savanna' : 'jungle');
  const L = (x0: number, z0: number, x1: number, z1: number, b = 5, up = 0) => level(h, x0, z0, x1, z1, b, up);
  const p = {
    house: [-17, -17, 17, 9, 6, 6] as Pad, dome: L(30, 38, 54, 62, 5), penA: [-52, -52, -28, -32, 5, 5] as Pad, penB: [-40, 38, -14, 58, 5, 5] as Pad, gate: [-8, 60, 8, 70, 4, 4] as Pad, lab: L(-66, 22, -56, 33, 4), pad: L(50, -8, 64, 6, 4), tower: L(14, -56, 20, -50, 3), tower2: L(-60, -10, -54, -4, 3), pit: L(20, -34, 32, -24, 4), dig: [0, 32, 20, 46, 3, 5] as Pad,
  };
  const starts: [number, number][] = [[20, 68], [-22, 68], [-70, 44], [-70, -22], [-26, -70], [18, -70], [71, -20], [71, 26]], flat = starts.map(([x, z]): Pad => [x - 2, z - 2, x + 2, z + 2, Math.max(1, Math.round(h(x, z))), 4]);
  const trail = (x: number, k: number, z: number) => (dice(x, k, z, 5) < 0.35 ? 'coarse_dirt' : dice(x, k, z, 5) < 0.55 ? 'packed_mud' : 'dirt_path');
  const s = new Site(c, {
    h, sea: 0, low: -14, rim: [69, 15], soil: 'dirt', rock: 'stone', bed: mix('mud', 2, 'clay', 1, 'sand', 1), cliff: (x, k, z) => (cone(x, z) < 30 ? (dice(x, k, z, 7) < 0.4 ? 'basalt' : dice(x, k, z, 7) < 0.7 ? 'blackstone' : 'tuff') : dice(x, k, z, 7) < 0.4 ? 'mossy_cobblestone' : 'stone'),
    skin: (x, k, z) => { const v = cone(x, z); return v < 25 + dice(x, k, z, 2) * 4 ? (v < 8 ? 'blackstone' : dice(x, k, z) < 0.3 ? 'basalt' : dice(x, k, z) < 0.6 ? 'tuff' : 'coarse_dirt') : k <= 0 ? 'mud' : hills(x, z, 5, 143) > 0.7 ? 'moss_block' : dice(x, k, z) < 0.06 ? 'podzol' : 'grass_block'; },
    pads: [...Object.values(p), ...flat],
    roads: [
      { at: [[0, 62], [0, 48], [-4, 34], [-2, 9]], w: 1.7, paint: trail, steps: 'mud_brick', lamps: [13, 'jungle_fence', 'lantern'] }, { at: [[17, -6], [34, -6], [50, -1]], w: 1.5, paint: trail, steps: 'mud_brick', lamps: [13, 'jungle_fence', 'lantern'] }, { at: [[-17, -6], [-30, -14], [-40, -32]], w: 1.5, paint: trail, steps: 'mud_brick', lamps: [13, 'jungle_fence', 'lantern'] },
      { at: [[-4, 34], [-14, 48]], w: 1.2, paint: trail, steps: 'mud_brick' }, { at: [[0, 48], [30, 50]], w: 1.2, paint: trail, steps: 'mud_brick' }, { at: [[0, -17], [4, -36], [17, -50]], w: 1.2, paint: trail, steps: 'mud_brick' }, { at: [[-30, -14], [-46, -10], [-56, -7]], w: 1.1, paint: trail, steps: 'mud_brick' }, { at: [[-40, 48], [-52, 42], [-60, 33]], w: 1.1, paint: trail, steps: 'mud_brick' }, { at: [[4, -36], [20, -30], [32, -34], [40, -38]], w: 1.2, paint: trail, steps: 'blackstone' },
    ],
  });
  starts.forEach(([x, z], i) => s.startAt(i, x, z));
  s.dropAt([0, 12], [-22, 6], [24, 4], [-8, -24], [26, -14], [-24, -22], [8, 28], [-20, 30], [34, 14], [-3, -4, 7]);
  c.mark('watch', 0, 64 + 36, 30);

  const bone = (x: number, k: number, z: number) => (dice(x, k, z, 4) < 0.12 ? 'calcite' : 'bone_block');
  /** A rib cage over a path along z: `n` pairs of ribs, `r` wide, with a spine on top. */
  const ribs = (x: number, k: number, z: number, n: number, r: number): void => { for (let i = 0; i < n; i++) { const zz = z + i * 4, w = r * (0.72 + 0.28 * Math.sin((i + 0.7) / n * Math.PI)); for (let a = 0; a <= 34; a++) { const t = a / 34 * Math.PI, bx = Math.round(x + Math.cos(t) * w), by = Math.round(k + Math.sin(t) * w * 1.15); if (Math.abs(bx - x) > 1 || i % 1 === 0) { s.set(bx, by, zz, bone); if (a < 5 || a > 29) s.set(bx, by - 1, zz, bone); } } } for (let zz = z - 3; zz <= z + (n - 1) * 4 + 6; zz++) { const i = (zz - z) / 4, w = r * (0.72 + 0.28 * Math.sin((Math.max(0, Math.min(n - 1, i)) + 0.7) / n * Math.PI)), y = Math.round(k + w * 1.15); s.set(x, y, zz, bone); if ((zz - z) % 2 === 0) s.set(x, y + 1, zz, bone); } };
  /** A skull as large as a hut, its mouth open to the south: one walks in between the teeth. */
  const skull = (x: number, k: number, z: number): void => { s.ball(x, k + 5, z, 5.4, (a, b, d) => (Math.hypot(a - x, b - k - 5, d - z) > 4.1 ? bone(a, b, d) : 'air'), 0.9); s.box(x - 3, k, z + 2, x + 3, k + 1, z + 11, bone); s.box(x - 2, k + 1, z - 2, x + 2, k + 4, z + 11, 'air'); s.box(x - 3, k + 5, z + 3, x + 3, k + 7, z + 11, bone); s.box(x - 2, k + 5, z + 3, x + 2, k + 5, z + 10, 'air'); for (let d = z + 4; d <= z + 11; d += 2) for (const e of [-3, 3]) { s.set(x + e, k + 2, d, 'calcite'); s.set(x + e, k + 4, d, 'calcite'); } for (const e of [-1, 1]) s.set(x + e, k + 4, z + 11, 'calcite'); for (const e of [-5, -4, 4, 5]) s.box(x + e, k + 6, z + 1, x + e, k + 7, z + 2, 'air'); };

  // --- The visitors' house, with the largest of them in its hall -------------------------------------------------------
  s.box(-17, 6, -17, 17, 6, 9, (x, _k, z) => (Math.max(Math.abs(x) - 14, Math.abs(z + 4) - 10) > 0 ? 'mud_bricks' : (x + z) % 2 ? 'polished_granite' : 'polished_diorite'));
  s.walls(-14, 7, -14, 14, 15, 6, (x, k, z) => { const a = Math.abs(x) === 14 ? z + 4 : x; return Math.abs(a) % 7 === 0 ? 'stripped_jungle_log' : k === 11 ? 'mud_bricks' : k > 11 ? 'green_stained_glass' : k === 7 ? 'mud_bricks' : k < 10 && Math.abs(a) % 7 === 3 && Math.abs(a) > 4 ? 'air' : 'packed_mud'; });
  for (const z of [-14, 6]) s.box(-2, 7, z, 2, 10, z, 'air'); for (const x of [-14, 14]) s.box(x, 7, -6, x, 10, -2, 'air');
  // A gallery all round, stairs on both sides; a roof of glass and beams.
  s.box(-13, 11, -13, 13, 11, 5, (x, _k, z) => (Math.abs(x) > 9 || z < -9 || z > 1 ? 'jungle_planks' : null)); s.walls(-9, 12, -9, 9, 12, 1, (x, _k, z) => (Math.abs(x) === 9 && Math.abs(z + 4) < 2 ? null : 'jungle_fence')); s.flight(-12, 6, 2, 'north', 5, 'jungle', { wide: 2, under: 'jungle_planks', room: 4 }); s.flight(11, 6, -10, 'south', 5, 'jungle', { wide: 2, under: 'jungle_planks', room: 4 });
  s.box(-15, 16, -15, 15, 16, 7, (x, _k, z) => (x % 5 === 0 || (z + 4) % 5 === 0 || Math.abs(x) > 12 || Math.abs(z + 4) > 8 ? 'jungle_planks' : 'glass')); s.walls(-15, 17, -15, 15, 17, 7, 'mud_brick_slab'); s.box(-6, 17, -9, 6, 17, 1, (x, _k, z) => (x % 5 === 0 || (z + 4) % 5 === 0 ? 'jungle_planks' : 'glass'));
  // The beast: legs, body, tail and a great head with teeth, over the middle of the hall.
  for (const x of [-2, 2]) { s.box(x, 7, -3, x, 9, -3, bone); s.box(x, 9, -2, x, 10, -2, bone); s.box(x, 7, -2, x, 7, -1, bone); } s.box(-1, 10, -4, 1, 10, -1, bone); for (let i = 0; i < 6; i++) s.set(0, 10 + Math.min(1, i >> 2), -5 - i, bone); for (let i = 0; i < 4; i++) { s.set(0, 11 + i, i - 1, bone); if (i) for (const e of [-1, 1]) { s.set(e * 2, 10 + i, i - 1, bone); s.set(e, 11 + i, i - 1, bone); } } s.box(-1, 14, 2, 1, 14, 5, bone); s.box(-1, 12, 2, 1, 12, 5, bone); for (const z of [3, 5]) for (const e of [-1, 1]) s.set(e, 13, z, 'calcite'); s.box(-1, 13, 2, 1, 13, 2, bone);
  s.loot(0, 7, -7, 2, 'north'); s.loot(-4, 12, -12, 1); s.loot(12, 12, 4, 2, 'north'); s.loot(-13, 7, -12, 0, 'east'); s.table(5, 7, -12, 'south'); s.loot(13, 7, 4, 0, 'west'); for (const [x, z] of [[-6, -6], [6, -6], [-6, 2], [6, 2]]) { s.set(x, 7, z, 'polished_andesite'); s.set(x, 8, z, x < 0 ? 'bone_block' : 'decorated_pot'); } for (const [x, z] of [[-10, -10], [10, -10], [-10, 2], [10, 2]]) s.set(x, 15, z, 'lantern_hanging');
  s.box(-5, 11, 7, 5, 11, 9, 'jungle_planks'); for (const x of [-5, 5]) s.box(x, 7, 9, x, 10, 9, 'stripped_jungle_log'); skullSign(s);
  // Under it, where they kept the eggs; a tunnel leads out to the pens and one to the laboratory.
  s.vault(-10, -10, 8, 2, -3, 5, mix('light_gray_concrete', 5, 'gray_concrete', 1), 'polished_andesite'); s.flight(-9, -4, -3, 'north', 10, 'polished_andesite', { under: 'light_gray_concrete', room: 4 }); s.box(-9, 6, -12, -9, 6, -7, 'air'); s.flight(-9, -4, -3, 'north', 10, 'polished_andesite', { under: 'light_gray_concrete', room: 4 });
  for (const [x, z] of [[-3, -7], [1, -7], [5, -7], [-3, -1], [1, -1], [5, -1]]) { s.set(x, -3, z, 'iron_block'); s.set(x, -2, z, dice(x, 1, z) < 0.5 ? 'turtle_egg' : 'sniffer_egg'); s.set(x, 1, z, 'verdant_froglight'); } s.loot(7, -3, -4, 1, 'west'); s.loot(-5, -3, 1, 0, 'north');
  const way = { floor: 'polished_andesite', wall: mix('light_gray_concrete', 4, 'gray_concrete', 1), steps: 'polished_andesite', light: 'lantern', every: 9 }; s.tunnel([[-11, -3, -6], [-26, -3, -14], [-38, -2, -36], [-38, p.penA[4] + 1, -44]], 1, way); s.tunnel([[-10, -3, 1], [-24, -4, 8], [-44, -3, 20], [-57, p.lab[4] + 1, 27]], 1, way);
  // --- Pens ------------------------------------------------------------------------------------------------------------------
  const pen = (x0: number, z0: number, x1: number, z1: number, k: number, gaps: [number, number][]) => { s.walls(x0, k + 1, z0, x1, k + 6, z1, (x, q, z) => (gaps.some(([a, b]) => Math.hypot(a - x, b - z) < 2.6) ? null : (x - x0) % 6 === 0 && (z - z0) % 6 === 0 || q <= k + 2 ? 'gray_concrete' : q === k + 6 ? 'yellow_concrete' : 'iron_bars')); for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { s.box(x, k + 1, z, x, k + 7, z, 'gray_concrete'); s.set(x, k + 8, z, 'redstone_lamp_lit'); } };
  let k = p.penA[4]; pen(-52, -52, -28, -32, k, [[-40, -32], [-52, -40], [-28, -46]]); skull(-46, k + 1, -48); s.loot(-46, k + 2, -50, 1); s.loot(-31, k + 1, -50, 0); s.disc(-35, k, -38, 3.4, 'water'); s.disc(-35, k - 1, -38, 3.4, 'mud'); s.take(-53, -53, -27, -31);
  k = p.penB[4]; pen(-40, 38, -14, 58, k, [[-14, 48], [-40, 48], [-26, 38]]); ribs(-27, k + 1, 42, 4, 6); s.loot(-27, k + 1, 45, 1, 'south'); s.loot(-38, k + 1, 56, 0, 'north'); s.rock(-18, k + 1, 54, 2, 'mossy_cobblestone'); s.take(-41, 37, -13, 59);
  // --- The dome -------------------------------------------------------------------------------------------------------------------
  k = p.dome[4]; s.disc(42, k, 50, 11, (x, q, z) => (dice(x, q, z) < 0.3 ? 'moss_block' : 'grass_block')); s.disc(42, k + 1, 50, 11.4, (x, _q, z) => (Math.abs(z - 50) < 2 || Math.abs(x - 42) < 2 ? null : 'mud_bricks'), 10.4); s.ball(42, k + 1, 50, 11.4, (x, q, z) => { const d = Math.hypot(x - 42, q - k - 1, z - 50); return q < k + 2 || d < 10.5 || (q < k + 5 && (Math.abs(z - 50) < 2 || Math.abs(x - 42) < 2)) ? null : (x - 42) % 4 === 0 || (z - 50) % 4 === 0 ? 'iron_bars' : q % 5 === 0 ? 'light_gray_concrete' : 'light_blue_stained_glass'; });
  s.tree(42, k + 1, 50, 'jungle', 7, 3.6); s.box(41, k + 1, 51, 41, k + 5, 51, 'jungle_log'); s.disc(42, k + 5, 50, 4, (x, _q, z) => (Math.abs(x - 42) < 1 && Math.abs(z - 50) < 1 ? null : 'jungle_planks')); s.ladder(41, 52, 'south', k + 1, k + 5); s.prune(42, k + 6, 50, 5, 3); s.loot(44, k + 6, 48, 1, 'south'); s.loot(36, k + 1, 54, 0, 'north'); s.disc(47, k, 55, 2.6, 'water'); s.disc(47, k - 1, 55, 2.6, 'clay'); for (const [x, z] of [[36, 46], [48, 45]]) { s.disc(x, k + 1, z, 1.5, 'hay_block', 0.8); s.set(x, k + 1, z, 'sniffer_egg'); } s.take(29, 37, 55, 63);
  // --- The gate -----------------------------------------------------------------------------------------------------------------------
  k = p.gate[4]; for (const x of [-6, 6]) { s.box(x - 1, k + 1, 63, x + 1, k + 11, 65, mix('mossy_cobblestone', 2, 'stone_bricks', 1, 'mud_bricks', 1)); s.set(x, k + 12, 64, 'campfire'); } s.box(-6, k + 8, 64, 6, k + 11, 64, 'dark_oak_planks'); s.box(-6, k + 12, 64, 6, k + 12, 64, 'dark_oak_slab'); s.c.write('DINO', -7, 64 + k + 13, 65, 'bone_block'); s.home({ at: [-15, 60, -10, 65], base: k, floors: 1, wall: 'yellow_terracotta', post: 'stripped_jungle_log', floor: 'jungle_planks', kind: 'jungle', open: 2, doors: [['east', 62]], lid: 'dark_oak_planks' }); s.loot(-14, k + 1, 64, 0, 'east'); s.put(Plot.car('green', 'car'), 6, k, 58, 0); s.put(Plot.car('red', 'car'), 11, k, 54, 1); s.take(-16, 50, 15, 67);
  // --- The laboratory, towers, the landing place -----------------------------------------------------------------------------------------
  k = p.lab[4]; const t = s.home({ at: [-65, 23, -57, 32], base: k, floors: 2, tall: 4, wall: (_x, q) => (q % 5 === 2 ? 'light_blue_concrete' : 'white_concrete'), post: 'light_gray_concrete', floor: 'light_gray_concrete', glass: 'light_blue_stained_glass', open: 3, kind: 'quartz', doors: [['east', 26], ['south', -61]], up: [[-64, 31, 'north']] }); s.fill(-64, 24, -58, 31, k + 1, 'lab', 151, 0.5, 4); s.fill(-64, 24, -58, 31, k + 6, 'lab', 152, 0.5, 4); s.loot(-58, k + 1, 31, 0, 'north'); s.loot(-58, k + 6, 24, 1, 'west'); s.parapet(-65, 23, -57, 32, t + 1, 'light_gray_concrete');
  for (const [x, z, q] of [[17, -53, p.tower[4]], [-57, -7, p.tower2[4]]]) { for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) s.box(x + a, q + 1, z + b, x + a, q + 11, z + b, 'stripped_jungle_log'); s.box(x - 3, q + 9, z - 3, x + 3, q + 9, z + 3, 'jungle_planks'); s.walls(x - 3, q + 10, z - 3, x + 3, q + 10, z + 3, 'jungle_fence'); s.box(x - 3, q + 12, z - 3, x + 3, q + 12, z + 3, 'mud_brick_slab'); s.box(x, q + 1, z - 1, x, q + 8, z - 1, 'jungle_log'); s.ladder(x, z, 'south', q + 1, q + 9); s.loot(x + 2, q + 10, z - 2, 1, 'south'); }
  k = p.pad[4]; s.disc(57, k, -1, 6.5, (x, _q, z) => (Math.hypot(x - 57, z + 1) > 5.4 ? 'yellow_concrete' : (Math.abs(x - 57) === 2 && Math.abs(z + 1) < 4) || (z === -1 && Math.abs(x - 57) < 3) ? 'white_concrete' : 'gray_concrete')); // a helicopter stands on it
  s.ball(57, k + 3, 0, 2.4, (_x, q, z) => (z > 0 && q > k + 2 ? 'light_blue_stained_glass' : 'orange_concrete')); s.box(57, k + 3, -8, 57, k + 3, -3, 'orange_concrete'); s.box(57, k + 3, -8, 57, k + 5, -8, 'red_concrete'); s.set(57, k + 5, 0, 'iron_bars'); s.set(57, k + 6, 0, 'iron_bars'); for (let i = -6; i <= 6; i++) { s.slab(57 + i, k + 7, 0, 'smooth_stone'); s.slab(57, k + 7, i, 'smooth_stone'); } for (const e of [-2, 2]) s.box(57 + e, k + 1, -2, 57 + e, k + 1, 3, 'gray_concrete'); s.loot(60, k + 1, -5, 0, 'south'); s.cache(64, 8, 0, 'west', 'barrel');
  // --- Tar, the dig, and bones over the paths -----------------------------------------------------------------------------------------------
  k = p.pit[4]; s.disc(26, k, -29, 5.5, 'black_concrete_powder'); s.disc(26, k, -29, 4.6, 'black_concrete'); for (const [x, z] of [[24, -31], [28, -28], [25, -26]]) { s.box(x, k + 1, z, x, k + 2, z, bone); s.set(x + 1, k + 2, z, 'bone_block_x'); } s.loot(27, k + 1, -32, 0, 'south'); s.take(19, -35, 33, -23);
  k = p.dig[4]; s.box(3, k - 2, 35, 17, k, 44, 'air'); s.box(3, k - 3, 35, 17, k - 3, 44, mix('sand', 2, 'coarse_dirt', 1, 'gravel', 1)); s.box(2, k - 2, 34, 18, k - 1, 45, (x, _q, z) => (x === 2 || x === 18 || z === 34 || z === 45 ? 'packed_mud' : null)); for (let i = 0; i < 9; i++) { s.set(5 + i, k - 2, 39, bone); if (i % 2 === 0) for (const e of [37, 38, 40, 41]) s.set(5 + i, k - 2, e, bone); } s.box(14, k - 2, 38, 15, k - 1, 40, bone); for (let i = 0; i < 2; i++) s.stair(4 - i, k - 2 + i, 43, 'mud_brick', 'west'); s.set(3, k - 2, 43, 'mud_bricks'); s.set(2, k - 1, 43, 'air'); s.set(2, k, 43, 'air'); s.stair(2, k, 43, 'mud_brick', 'west'); s.set(2, k - 1, 43, 'mud_bricks'); s.loot(16, k - 2, 36, 1, 'south'); for (const [x, z] of [[2, 33], [18, 46]]) s.lamp(x, k + 1, z, 'jungle_fence'); s.take(1, 32, 20, 47);
  { const z = 11; ribs(-1, s.ground(-1, 13), z + 1, 3, 5); } { const q = s.ground(-22, -10) + 1; skull(-26, q - 1, 8); s.loot(-26, q, 6, 1, 'south'); s.take(-33, 0, -20, 21); } ribs(4, s.ground(4, -30) + 1, -34, 4, 6);
  // --- The smoking hill: a ring of black rock, a little lava, and a cave that goes in ----------------------------------------------------------
  const v = Math.round(s.ground(46, -44)); for (let k = 1; k < 5; k++) s.disc(46, v + k, -44, 6.6, 'air'); s.disc(46, v, -44, 4.4, 'magma_block'); s.disc(46, v, -44, 3.4, 'lava'); s.disc(46, v - 1, -44, 5, 'blackstone'); s.disc(46, v, -44, 6.6, mix('blackstone', 2, 'basalt', 1), 4.4); s.tunnel([[42, v + 1, -40], [41, v, -32], [40, s.ground(40, -25) + 1, -25]], 1, { floor: 'blackstone', wall: mix('basalt', 2, 'blackstone', 2), steps: 'blackstone' }); s.loot(50, v + 1, -48, 1, 'north'); s.cache(56, -52, 0, 'west', 'basalt');
  s.tunnel([[40, 9, -30], [44, 6, -38], [50, 5, -42], [60, 7, -40], [66, Math.max(7, s.ground(66, -36) + 1), -36]], 1, { floor: mix('blackstone', 2, 'basalt', 1), wall: mix('basalt', 2, 'blackstone', 2, 'magma_block', 1), steps: 'blackstone', light: 'soul_lantern', every: 7 }); s.loot(51, 5, -44, 1, 'south'); s.box(51, 5, -43, 51, 6, -43, 'air');
  // --- Bridges over the river, and a fall -----------------------------------------------------------------------------------------------------------
  const bridge = (x: number, along: number, kind: string) => { const zc = Math.round(river(x)), q = Math.max(s.ground(x, zc - along), s.ground(x, zc + along), 3); for (let z = zc - along; z <= zc + along; z++) { const y = q - Math.round(Math.sin((z - zc + along) / (along * 2) * Math.PI) * 1); s.box(x - 1, y, z, x + 1, y, z, `${kind}_planks`); s.box(x - 1, y + 1, z, x + 1, y + 3, z, 'air'); for (const e of [-2, 2]) { s.set(x + e, y, z, `${kind}_slab_top`); s.set(x + e, y + 1, z, `${kind}_fence`); } } s.take(x - 2, zc - along, x + 2, zc + along); };
  bridge(-3, 9, 'jungle'); bridge(-46, 9, 'jungle'); bridge(34, 9, 'jungle'); bridge(56, 9, 'jungle');
  for (let z = Math.round(river(-69)) - 4; z <= Math.round(river(-69)) + 4; z++) for (let x = -72; x <= -66; x++) { if (Math.abs(z - river(-69)) < 2.5 && x > -71) s.box(x, 0, z, x, 9, z, x === -70 ? 'water' : 'stone'); }
  s.cache(-10, 26, 0, 'north', 'moss_block'); s.cache(-66, -50, 0, 'east', 'bone_block'); s.cache(64, 50, 0, 'west', 'mossy_cobblestone'); s.cache(38, -66, 0, 'south', 'basalt'); s.cache(-10, -58, 0, 'south', 'bone_block'); s.cache(20, 30, 0, 'north', 'jungle_log');
  // --- The jungle ---------------------------------------------------------------------------------------------------------------------------------------
  s.grove(-77, -77, 77, 77, 6, 160, (x, q, z, r) => { if (cone(x, z) < 24) { if (r < 0.14) s.dead(x, q, z, 4, 'dark_oak_log'); else if (r < 0.3) s.rock(x, q, z, 1.7, 'blackstone'); return; } const d = Math.hypot(x, z + 4); if (d < 24 && r > 0.3) return; if (r < 0.34) s.tree(x, q, z, 'jungle', 6 + Math.floor(r * 15), 3); else if (r < 0.5) s.palm(x, q, z, 6 + Math.floor((r - 0.34) * 20), dice(x, 4, z) < 0.5 ? 1 : -1); else if (r < 0.74) s.shrub(x, q, z, 'persistent_jungle_leaves', 1); else if (r < 0.8) { const n = 9 + Math.floor(dice(x, 7, z) * 5); s.box(x, q, z, x + 1, q + n, z + 1, 'jungle_wood'); s.ball(x, q + n + 1, z, 5.2, (a, b, e) => (dice(a, b, e, 5) < 0.9 ? 'persistent_jungle_leaves' : null), 0.55); } else if (r < 0.88) s.rock(x, q, z, 1.9, 'mossy_cobblestone'); }, 1);
  s.strew(0.42, 161, (x, _q, z, r) => (cone(x, z) < 25 ? null : r < 0.5 ? 'short_grass' : r < 0.66 ? 'fern' : r < 0.78 ? 'large_fern' : r < 0.84 ? 'tall_grass' : r < 0.87 ? 'melon' : r < 0.9 ? 'blue_orchid' : null));
  s.hide(84, 32);
  s.mend();
}
/** The sign over the door of the visitors' house: a skull in a ring. */
function skullSign(s: Plot): void { s.disc(0, 11, 8, 0, 'jungle_planks'); for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (Math.hypot(x, y) < 3.5) s.set(x, 15 + y, 8, Math.hypot(x, y) > 2.6 ? 'yellow_concrete' : Math.abs(x) === 1 && y === 1 || (y === -1 && x % 2 === 0) ? 'black_concrete' : 'bone_block'); }
