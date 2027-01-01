import { Canvas, dice, hills, mix, type Face } from './Canvas';
import { Plot, Site, type Pad } from './landKit';

const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
type Shop = { at: [number, number, number, number]; floors: number; wall: (x: number, k: number, z: number) => string; post: string; glass: string; floor: string; kind: string; doors: [Face, number, number?][]; rooms: string[]; salt: number; open?: number; solid?: number };

/**
 * Downtown: a city between hills at dusk. Towers one can go up in, roofs
 * with planks from one to the next, a building site with its crane, a park
 * with a lake, a car park, and a railway under the streets.
 */
export function drawDowntown(c: Canvas): void {
  const h = (x: number, z: number) => 2 + (hills(x, z, 11, 31) - 0.5) * 0.8;
  c.biome = () => 'plains';
  const street = (x: number, z: number): 'road' | 'walk' | null => {
    // Streets every 32 blocks, and one wide one that crosses the city.
    let d = 99; for (const q of [-48, -16, 16, 48]) { d = Math.min(d, Math.abs(x - q), Math.abs(z - q)); }
    return Math.max(Math.abs(x), Math.abs(z)) > 64 ? null : d <= 3 ? 'road' : d <= 5 ? 'walk' : null;
  };
  const starts: [number, number][] = [[32, 68], [-32, 68], [-68, 32], [-68, -32], [-32, -68], [32, -68], [68, -32], [68, 32]];
  const s = new Site(c, {
    h, low: -16, soil: 'dirt', rock: 'stone', cliff: mix('stone', 4, 'andesite', 2), rim: [71, 16], pads: [[-66, -66, 66, 66, 2, 3], ...starts.map(([x, z]): Pad => [x - 2, z - 2, x + 2, z + 2, 2, 2])],
    skin: (x, k, z) => {
      const q = street(x, z);
      if (q === 'walk') return (x + z) % 2 ? 'smooth_stone' : 'polished_andesite';
      if (q === 'road') { const mid = [-48, -16, 16, 48], lx = mid.some((m) => x === m), lz = mid.some((m) => z === m); return lx !== lz && ((lx ? z : x) & 3) < 2 ? 'yellow_concrete' : dice(x, k, z, 3) < 0.12 ? 'black_concrete_powder' : 'gray_concrete'; }
      return Math.max(Math.abs(x), Math.abs(z)) < 64 && !(Math.abs(x) < 11 && Math.abs(z) < 11) ? (dice(x, k, z) < 0.4 ? 'light_gray_concrete' : 'smooth_stone') : 'grass_block';
    },
  });
  s.take(-53, -53, 53, 53); for (const q of [-48, -16, 16, 48]) { s.take(q - 5, -64, q + 5, 64); s.take(-64, q - 5, 64, q + 5); }
  starts.forEach(([x, z], i) => s.startAt(i, x, z));
  s.dropAt([0, 16, 3], [0, -16, 3], [16, 0, 3], [-16, 0, 3], [9, 9, 3], [-16, 32, 3], [32, -16, 3], [16, 32, 3], [-32, -16, 3]);
  c.mark('watch', 0, 64 + 40, 20);

  // --- Towers -------------------------------------------------------------------------------------------
  // `floors` of them have rooms; what is above is only there to be seen (`solid`).
  const tower = (o: Shop): number => {
    const [x0, z0, x1, z1] = o.at, up = Array.from({ length: o.floors }, (_, f): [number, number, Face] => (f % 2 ? [x1 - 1, z0 + 1, 'south'] : [x0 + 1, z1 - 1, 'north']));
    s.box(x0, 2, z0, x1, 2, z1, 'smooth_stone');
    const t = s.house({ at: o.at, base: 2, floors: o.floors, tall: 4, wall: o.wall, post: o.post, floor: o.floor, glass: o.glass, open: o.open ?? 4, up, kind: o.kind, doors: o.doors, trim: o.post });
    o.rooms.forEach((r, f) => s.fill(x0 + 1, z0 + 1, x1 - 1, z1 - 1, 3 + f * 5, r, o.salt + f, 0.5, 4));
    s.walls(x0, t + 1, z0, x1, t + 1, z1, o.post);
    // (The way up comes out on the roof.)
    if (o.solid) { const a = x0 + 3, b = x1 - 3, d = z0 + 3, e = z1 - 3; s.box(a, t + 1, d, b, t + o.solid, e, 'gray_concrete'); s.walls(a, t + 1, d, b, t + o.solid, e, (x, k, z) => ((k - t) % 4 && ((x === a || x === b ? z : x) & 1) ? (dice(x, k, z, 7) < 0.45 ? 'ochre_froglight' : o.glass) : o.post)); s.box(a + 1, t + o.solid + 1, d + 1, b - 1, t + o.solid + 1, e - 1, o.post); s.box((a + b) >> 1, t + o.solid + 2, (d + e) >> 1, (a + b) >> 1, t + o.solid + 8, (d + e) >> 1, 'iron_bars'); s.set((a + b) >> 1, t + o.solid + 9, (d + e) >> 1, 'redstone_block'); }
    return t;
  };
  const brick = (a: string, b: string) => (x: number, k: number, z: number) => ((k - 2) % 5 === 0 ? b : dice(x, k, z, 6) < 0.14 ? b : a), bands = (a: string, b: string) => (_x: number, k: number) => ((k - 2) % 5 <= 1 ? a : b);
  // (Blocks of houses lie between the streets: from 22 to 42, from 54 on, and the middle one is the park.)
  const T: Record<string, number> = {};
  T.nw = tower({ at: [-40, -40, -28, -28], floors: 4, wall: bands('light_gray_concrete', 'cyan_concrete'), post: 'white_concrete', glass: 'light_blue_stained_glass', floor: 'light_gray_concrete', kind: 'quartz', doors: [['south', -34], ['south', -33], ['east', -34]], rooms: ['office', 'office', 'study', 'lab'], salt: 11, solid: 14 });
  T.nw2 = tower({ at: [-26, -41, -22, -24], floors: 2, wall: brick('bricks', 'red_terracotta'), post: 'stone_bricks', glass: 'yellow_stained_glass', floor: 'spruce_planks', kind: 'spruce', doors: [['south', -24], ['east', -30]], rooms: ['shop', 'kitchen'], salt: 15, open: 3 });
  T.n = tower({ at: [-9, -42, 9, -26], floors: 3, wall: brick('polished_blackstone_bricks', 'gray_concrete'), post: 'polished_blackstone', glass: 'orange_stained_glass', floor: 'dark_oak_planks', kind: 'dark_oak', doors: [['south', -1], ['south', 0], ['south', 1], ['north', 4], ['west', -34]], rooms: ['living', 'study', 'office'], salt: 21, solid: 18 });
  T.ne = tower({ at: [24, -41, 32, -24], floors: 3, wall: brick('orange_terracotta', 'brown_terracotta'), post: 'stone_bricks', glass: 'white_stained_glass', floor: 'oak_planks', kind: 'oak', doors: [['south', 28], ['west', -33], ['west', -32]], rooms: ['shop', 'living', 'kitchen'], salt: 24, open: 3 });
  T.ne2 = tower({ at: [34, -41, 42, -31], floors: 2, wall: brick('yellow_terracotta', 'white_terracotta'), post: 'stone_bricks', glass: 'light_blue_stained_glass', floor: 'oak_planks', kind: 'oak', doors: [['south', 38], ['north', 38]], rooms: ['store', 'living'], salt: 27, open: 3 });
  T.w = tower({ at: [-41, -9, -25, 1], floors: 3, wall: brick('deepslate_tiles', 'polished_deepslate'), post: 'polished_deepslate', glass: 'cyan_stained_glass', floor: 'spruce_planks', kind: 'spruce', doors: [['east', -4], ['east', -3], ['south', -33], ['north', -36]], rooms: ['work', 'office', 'living'], salt: 31, solid: 10 });
  T.w2 = tower({ at: [-41, 3, -31, 10], floors: 1, wall: brick('bricks', 'terracotta'), post: 'stone_bricks', glass: 'yellow_stained_glass', floor: 'spruce_planks', kind: 'spruce', doors: [['south', -36], ['east', 6]], rooms: ['kitchen'], salt: 34 });
  T.sw = tower({ at: [-41, 24, -30, 36], floors: 4, wall: bands('white_concrete', 'pink_terracotta'), post: 'quartz_block', glass: 'pink_stained_glass', floor: 'birch_planks', kind: 'birch', doors: [['north', -36], ['north', -35], ['east', 30]], rooms: ['living', 'living', 'study', 'kitchen'], salt: 36, solid: 8 });
  T.s = tower({ at: [-9, 25, 3, 41], floors: 2, wall: brick('bricks', 'brown_terracotta'), post: 'polished_andesite', glass: 'yellow_stained_glass', floor: 'spruce_planks', kind: 'spruce', doors: [['north', -4], ['north', -3], ['west', 33], ['south', -4]], rooms: ['shop', 'store'], salt: 41, open: 3 });
  T.s2 = tower({ at: [5, 27, 10, 41], floors: 3, wall: brick('mud_bricks', 'packed_mud'), post: 'dark_oak_log', glass: 'white_stained_glass', floor: 'oak_planks', kind: 'oak', doors: [['north', 7], ['east', 34]], rooms: ['work', 'living', 'store'], salt: 44, open: 3 });
  // Chests in them.
  s.loot(-29, 3, -39, 0); s.loot(-39, 13, -39, 1); s.loot(-38, T.nw + 1, -29, 1, 'north'); s.loot(-25, 8, -25, 0, 'north'); s.loot(8, 3, -41, 0); s.loot(8, 13, -27, 1, 'north'); s.loot(-8, T.n + 1, -41, 0); s.loot(31, 3, -40, 0); s.loot(25, 13, -40, 0, 'east'); s.loot(41, 8, -32, 1, 'west');
  s.loot(-40, 3, -8, 0); s.loot(-26, 13, 0, 1, 'north'); s.loot(-32, 3, 9, 0, 'north'); s.loot(-31, 8, 35, 0, 'north'); s.loot(-31, 18, 25, 1, 'west'); s.loot(-8, 3, 40, 0, 'north'); s.loot(2, 8, 40, 0, 'west'); s.loot(9, 13, 40, 1, 'west');
  // From roof to roof.
  const plank = (x0: number, z0: number, x1: number, z1: number, k: number) => { s.box(x0, k, z0, x1, k, z1, 'spruce_slab_top'); s.box(x0, k + 1, z0, x1, k + 3, z1, (x, q, z) => (s.free(x, q, z) ? null : 'air')); };
  plank(-28, -33, -26, -32, T.nw2 + 1); s.box(-28, T.nw2 + 2, -33, -28, T.nw2 + 3, -32, 'air'); plank(3, 34, 5, 35, T.s + 1); s.box(5, T.s + 2, 34, 5, T.s + 3, 35, 'air'); plank(32, -36, 34, -35, T.ne2 + 1); s.box(32, T.ne2 + 2, -36, 32, T.ne2 + 3, -35, 'air'); plank(-36, 1, -35, 3, T.w2 + 1); s.box(-36, T.w2 + 2, 1, -35, T.w2 + 3, 1, 'air');
  // Ladders up the outside (fire escapes), and water tanks on the roofs.
  s.ladder(33, -28, 'east', 3, T.ne + 1); s.box(32, T.ne + 2, -28, 32, T.ne + 2, -28, 'air'); s.ladder(-5, 42, 'south', 3, T.s + 1); s.ladder(-24, -23, 'south', 3, T.nw2 + 1);
  for (const [x, z, k] of [[29, -28, T.ne], [-5, 38, T.s], [39, -38, T.ne2]] as const) { for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.box(x + a, k + 1, z + b, x + a, k + 3, z + b, 'dark_oak_fence'); for (let q = 4; q < 8; q++) s.disc(x, k + q, z, 2, 'spruce_planks'); s.disc(x, k + 8, z, 1, 'dark_oak_planks'); s.set(x, k + 9, z, 'dark_oak_slab'); }
  // Names in lights.
  s.box(-11, 21, -28, 10, 27, -28, 'black_concrete'); for (const x of [-10, 9]) s.box(x, 18, -28, x, 20, -28, 'iron_bars'); s.c.write('HOTEL', -10, 64 + 22, -27, 'shroomlight'); s.box(-8, 9, 24, 2, 9, 24, 'dark_oak_planks'); s.c.write('CAFE', -9, 64 + 11, 24, 'pearlescent_froglight'); for (let x = -40; x <= -32; x += 1) s.slab(x, 7, 11, x % 2 ? 'red_wool' : 'smooth_quartz');

  // --- The park ------------------------------------------------------------------------------------------------
  s.box(-10, 2, -10, 10, 2, 10, 'grass_block'); for (let z = -10; z <= 10; z++) for (let x = -10; x <= 10; x++) { const d = Math.hypot(x, z); if (Math.abs(x) < 2 || Math.abs(z) < 2 || (d > 6.5 && d < 8.2)) s.set(x, 2, z, 'dirt_path'); }
  s.disc(0, 2, 0, 5.4, 'stone_bricks'); s.disc(0, 3, 0, 5.4, (x, _k, z) => (Math.abs(x) < 2 || Math.abs(z) < 2 ? null : 'stone_brick_slab'), 4.4); s.disc(0, 2, 0, 4.2, 'water'); s.disc(0, 1, 0, 4.2, 'prismarine_bricks'); s.box(0, 2, 0, 0, 6, 0, 'quartz_pillar'); s.disc(0, 6, 0, 1.5, 'smooth_quartz_slab'); s.box(-1, 3, -1, 1, 3, 1, 'smooth_quartz'); s.set(0, 7, 0, 'sea_lantern'); s.loot(1, 4, 0, 2, 'east'); s.loot(-1, 4, 0, 2, 'west');
  for (const [x, z] of [[-8, -8], [8, -8], [-8, 8]]) s.tree(x, 3, z, 'cherry', 5, 3); for (const [x, z] of [[4, 9], [-9, 4], [9, -4], [-4, -9]]) s.lamp(x, 3, z, 'iron_bars', 'lantern', 3); for (const [x, z, f] of [[6, 3, 'west'], [-6, -3, 'east']] as const) s.stair(x, 3, z, 'spruce', f);

  // --- The building site, with its crane --------------------------------------------------------------------------
  s.box(22, 2, 22, 42, 2, 42, (x, k, z) => (dice(x, k, z) < 0.5 ? 'coarse_dirt' : dice(x, k, z) < 0.75 ? 'gravel' : 'dirt')); s.walls(21, 3, 21, 43, 5, 43, (x, k, z) => (Math.abs(x - 32) < 3 || Math.abs(z - 32) < 3 ? null : k === 5 ? 'yellow_concrete' : (x + z) % 4 === 0 ? 'spruce_log' : 'spruce_planks'));
  for (let f = 0; f < 5; f++) { const k = 2 + f * 5; for (const x of [25, 30, 35]) for (const z of [25, 30, 35]) if (f < 4 || x < 35) s.box(x, k + 1, z, x, k + 5, z, f > 2 ? 'iron_bars' : 'light_gray_concrete'); if (f) s.box(24, k, 24, 36, k, 36, (x, q, z) => (f === 4 && x + z > 62 ? null : f === 3 && dice(x, q, z, 2) < 0.12 ? null : 'light_gray_concrete')); }
  for (let f = 0; f < 4; f++) s.flight(f % 2 ? 33 : 27, 2 + f * 5, f % 2 ? 26 : 34, f % 2 ? 'south' : 'north', 5, 'cobblestone', { wide: 2, room: 4 }); s.loot(35, 8, 24, 0); s.loot(24, 18, 24, 1, 'east'); s.loot(26, 3, 31, 0, 'east'); s.heap(38, 3, 24, ['bricks', 'stone_bricks', 'light_gray_concrete_powder'], 7, 2); s.heap(38, 3, 38, ['oak_log', 'oak_planks', 'gravel'], 7, 3);
  for (const [a, b] of [[39, 30], [41, 30], [39, 32], [41, 32]]) s.box(a, 3, b, a, 34, b, 'yellow_concrete'); for (let k = 3; k < 35; k += 3) s.walls(39, k, 30, 41, k, 32, 'yellow_concrete'); s.box(40, 3, 31, 40, 34, 31, 'iron_block'); s.box(39, 3, 31, 39, 34, 31, 'air'); s.ladder(39, 31, 'west', 3, 35); s.box(38, 35, 29, 42, 35, 33, (x, _k, z) => (x === 39 && z === 31 ? 'ladder_west' : 'yellow_concrete'));
  for (let x = 6; x <= 50; x++) { s.box(x, 40, 31, x, 40, 31, 'yellow_concrete'); if (x % 3 === 0) s.set(x, 41, 31, 'yellow_concrete'); else s.set(x, 41, 31, 'iron_bars'); } for (const x of [38, 42]) for (const z of [29, 33]) s.box(x, 36, z, x, 39, z, 'yellow_concrete'); s.box(38, 40, 29, 42, 40, 33, 'yellow_concrete'); s.box(47, 37, 30, 50, 39, 32, 'gray_concrete'); s.box(20, 24, 31, 20, 39, 31, 'iron_chain'); s.box(18, 21, 30, 22, 21, 32, 'spruce_planks'); s.box(18, 22, 30, 22, 23, 32, (x, k, z) => (dice(x, k, z) < 0.6 ? 'bricks' : null)); s.loot(41, 36, 32, 1, 'north');

  // --- A car park, a filling station ---------------------------------------------------------------------------------
  s.box(24, 2, -9, 42, 2, 9, 'light_gray_concrete'); for (const f of [0, 1, 2]) { const k = 2 + f * 5; if (f) s.box(24, k, -9, 42, k, 9, 'light_gray_concrete'); for (const x of [24, 30, 36, 42]) for (const z of [-9, 0, 9]) if (f < 2) s.box(x, k + 1, z, x, k + 4, z, 'yellow_concrete'); s.walls(24, k + 1, -9, 42, k + 1, 9, (x, _q, z) => (f === 0 && (Math.abs(z) < 3 && x === 24 || x > 30 && x < 36) ? null : f ? 'white_concrete' : 'light_gray_concrete')); }
  for (const f of [0, 1]) s.flight(f ? 40 : 26, 2 + f * 5, -7, f ? 'west' : 'east', 5, 'smooth_quartz', { wide: 2, under: 'light_gray_concrete', room: 4 }); for (const [x, z, k, q, col, kind] of [[28, 5, 2, 0, 'red', 'car'], [33, 5, 2, 0, 'white', 'car'], [39, 5, 2, 2, 'lime', 'van'], [28, 5, 7, 2, 'blue', 'car'], [38, 4, 7, 0, 'black', 'car'], [33, 4, 12, 0, 'orange', 'car']] as const) s.put(Plot.car(col, kind), x, k, z, q);
  s.loot(41, 3, -8, 0); s.loot(41, 8, 8, 0, 'north'); s.loot(25, 13, 8, 1, 'north'); s.c.write('P', 41, 64 + 14, 10, 'blue_concrete');
  // Cars in the streets, lamps and trees along them.
  for (const [x, z, q, col, kind] of [[-18, -33, 0, 'yellow', 'car'], [14, -40, 2, 'white', 'van'], [18, 6, 0, 'red', 'car'], [-14, 24, 2, 'blue', 'bus'], [-30, -18, 1, 'yellow', 'car'], [32, 14, 3, 'green', 'truck'], [-34, 18, 1, 'black', 'car'], [46, -20, 2, 'light_blue', 'van'], [50, 24, 0, 'red', 'bus'], [-50, 4, 0, 'orange', 'truck'], [-46, -38, 2, 'pink', 'car'], [4, -50, 3, 'lime', 'bus'], [-20, 46, 1, 'white', 'car'], [26, 50, 3, 'yellow', 'car'], [8, 18, 1, 'purple', 'car']] as const) s.put(Plot.car(col, kind), x, 2, z, q);
  for (const q of [-48, -16, 16, 48]) for (let v = -60; v <= 60; v += 10) for (const side of [-5, 5]) { const near = [-48, -16, 16, 48].some((m) => Math.abs(v - m) < 7); if (near) continue; for (const [x, z] of [[q + side, v], [v, q + side]]) if (s.free(x, 3, z) && s.free(x, 5, z) && !s.free(x, 2, z)) { if (((v + 60) / 10 + (side > 0 ? 1 : 0)) % 2) s.lamp(x, 3, z, 'iron_bars', 'sea_lantern', 4); else { s.set(x, 2, z, 'grass_block'); s.tree(x, 3, z, 'oak', 4, 2.1); } } }

  // --- The railway under the streets --------------------------------------------------------------------------------------
  const tile = mix('white_concrete', 5, 'light_gray_concrete', 1), hall = (x0: number, z0: number, x1: number, z1: number) => s.vault(x0, z0, x1, z1, -6, 5, tile, 'polished_andesite', 'light_gray_concrete');
  s.tunnel([[16, -7, -66], [16, -7, 66]], 2, { floor: 'gravel', wall: mix('stone_bricks', 3, 'gray_concrete', 1), steps: 'stone_brick', high: 4, light: 'lantern', every: 12 }); s.tunnel([[-66, -7, 16], [66, -7, 16]], 2, { floor: 'gravel', wall: mix('stone_bricks', 3, 'gray_concrete', 1), steps: 'stone_brick', high: 4, light: 'lantern', every: 12 });
  hall(8, 6, 24, 26); s.box(14, -7, 5, 18, -4, 27, 'air'); s.box(14, -8, 5, 18, -8, 27, 'gravel'); s.box(7, -7, 14, 25, -4, 18, 'air'); s.box(7, -8, 14, 25, -8, 18, 'gravel'); for (const [x, z] of [[11, 9], [11, 23], [21, 9], [21, 23]]) { s.box(x, -6, z, x, -2, z, 'polished_andesite'); s.set(x, -3, z, 'sea_lantern'); }
  for (const [x, z] of [[9, 7], [23, 25]]) s.loot(x, -6, z, 1, z < 16 ? 'south' : 'north'); for (const z of [-66, 66]) s.box(13, -7, z, 19, -3, z, 'black_concrete'); for (const x of [-66, 66]) s.box(x, -7, 13, x, -3, 19, 'black_concrete');
  for (let v = -65; v <= 65; v++) { if (Math.abs(v - 16) > 3) { s.set(16, -7, v, 'rail'); s.set(v, -7, 16, 'rail_east_west'); } }
  // A train that will not leave any more, with things in it.
  s.box(14, -6, -30, 18, -4, -10, (x, k, z) => (x === 14 || x === 18 || z === -30 || z === -10 ? (k === -5 && z % 3 ? 'light_blue_stained_glass' : 'light_gray_concrete') : 'air')); s.box(14, -7, -30, 18, -7, -10, 'gray_concrete'); s.box(14, -3, -30, 18, -3, -10, 'red_concrete'); s.box(15, -6, -30, 17, -5, -30, 'air'); s.box(15, -6, -10, 17, -5, -10, 'air'); for (let z = -27; z < -12; z += 4) { s.stair(15, -6, z, 'spruce', 'west'); s.stair(17, -6, z, 'spruce', 'east'); } s.loot(17, -6, -20, 1, 'west'); s.set(16, -4, -25, 'lantern_hanging'); s.set(16, -4, -15, 'lantern_hanging'); for (const z of [-31, -9]) s.slab(16, -7, z, 'smooth_stone');
  // Down from the streets: by stairs at four corners.
  for (const [x, z, f] of [[10, 12, 'east'], [22, 20, 'west']] as const) { const d = f === 'east' ? 1 : -1; for (let i = 0; i < 9; i++) { s.box(x - d * (i + 1), -6 + i, z, x - d * (i + 1), -2 + i, z + 1, 'air'); for (const w of [z - 1, z + 2]) s.box(x - d * (i + 1), -6 + i, w, x - d * (i + 1), Math.min(2, -2 + i), w, tile); for (const w of [z, z + 1]) { s.stair(x - d * (i + 1), -6 + i, w, 'stone_brick', f === 'east' ? 'west' : 'east'); s.set(x - d * (i + 1), -7 + i, w, 'stone_bricks'); } } for (let i = 3; i < 10; i++) { s.set(x - d * i, 3, z - 1, 'iron_bars'); s.set(x - d * i, 3, z + 2, 'iron_bars'); } s.box(x - d * 3, 3, z, x - d * 3, 3, z + 1, 'iron_bars'); s.box(x - d * 10, 3, z - 1, x - d * 10, 5, z - 1, 'polished_andesite'); s.set(x - d * 10, 6, z - 1, 'verdant_froglight'); }
  // (And two ladders, far out on the lines.)
  for (const [x, z] of [[-40, 14], [18, -50]]) { const a = x === 18 ? x + 1 : x, b = x === 18 ? z : z - 1; s.box(a, -7, b, a, 2, b, 'air'); for (const [q, w] of [[-1, 0], [1, 0], [0, -1]]) s.box(a + q, -3, b + w, a + q, 1, b + w, 'stone_bricks'); s.box(a, -7, b - 1, a, 2, b - 1, 'stone_bricks'); s.ladder(a, b, 'south', -7, 2); s.box(a, -7, b + 1, a, -4, b + 1, 'air'); }
  s.loot(-38, -7, 18, 0, 'north'); s.loot(14, -7, -48, 0, 'east'); s.loot(50, -7, 14, 0, 'south');
  s.vault(-12, -12, -4, -4, -6, 4, 'stone_bricks', 'polished_andesite'); s.tunnel([[-3, -6, -8], [8, -6, -8], [13, -7, -8]], 1, { floor: 'polished_andesite', wall: 'stone_bricks', steps: 'stone_brick' }); s.table(-8, -6, -9, 'south'); s.set(-5, -4, -5, 'sea_lantern'); s.loot(-11, -6, -5, 1, 'north'); s.box(-12, -6, -12, -12, -6, -12, 'decorated_pot');

  // --- Out to the hills: houses with gardens, and a motorway on pillars --------------------------------------------------------
  let n = 0; for (const [x, z, face] of [[-60, -8, 'east'], [-60, 24, 'east'], [58, -4, 'west'], [58, -28, 'west'], [-8, 58, 'north'], [22, 58, 'north'], [-4, -60, 'south'], [-28, -60, 'south']] as const) {
    const [x0, z0, x1, z1] = [x - 3, z - 3, x + 4, z + 4], col = ['white_terracotta', 'light_blue_terracotta', 'yellow_terracotta', 'pink_terracotta', 'lime_terracotta', 'orange_terracotta', 'white_terracotta', 'cyan_terracotta'][n], t = s.home({ at: [x0, z0, x1, z1], base: 2, floors: 1, wall: (_x, k) => (k === 3 ? 'bricks' : col), post: 'white_concrete', floor: 'oak_planks', glass: 'yellow_stained_glass', kind: 'oak', open: 3, lid: null, doors: [[face, face === 'east' || face === 'west' ? z : x], [face === 'east' ? 'west' : face === 'west' ? 'east' : face === 'north' ? 'south' : 'north', face === 'east' || face === 'west' ? z + 1 : x + 1]] });
    s.gable(x0, z0, x1, z1, t, n % 2 ? 'x' : 'z', ['dark_oak', 'brick', 'deepslate_tile', 'mangrove'][n % 4], ['dark_oak_planks', 'bricks', 'deepslate_tiles', 'mangrove_planks'][n % 4], col); s.fill(x0 + 1, z0 + 1, x1 - 1, z1 - 1, 3, ['living', 'kitchen', 'study', 'store'][n % 4], 50 + n); if (n % 2 === 0) s.loot(x1 - 1, 3, z0 + 1, 0, 'south'); else s.loot(x0 + 1, 3, z1 - 1, 0, 'north'); s.take(x0 - 1, z0 - 1, x1 + 1, z1 + 1); n++;
  }
  s.grove(-77, -77, 77, 77, 6, 60, (x, k, z, r) => { if (Math.max(Math.abs(x), Math.abs(z)) < 62 && r > 0.3) return; if (r < 0.12) s.shrub(x, k, z, 'persistent_azalea_leaves', 1); else s.tree(x, k, z, r < 0.6 ? 'oak' : 'birch', 4 + Math.floor(r * 4), 2.5); }, 1);
  s.strew(0.2, 61, (_x, _k, _z, r) => (r < 0.6 ? 'short_grass' : r < 0.7 ? 'dandelion' : r < 0.78 ? 'poppy' : null));
  s.hide(84, 21);
  s.mend();
}
void ease;
