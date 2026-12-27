import { Canvas, dice, id, mix, type Paint } from './Canvas';
import { GLASS, HIGH, WIDE, Y, middle, rooms, shell, sides } from './battleBox';
import { Twin } from './twin';

/** How far from the middle, along the axis where it is more. */
const ring = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(z));

/** A garden of cherry trees: a moat round the wool with a bridge on each side, and tea houses one can stand on. */
export function drawSakura(c: Canvas): void {
  c.biome = () => 'cherry_grove';
  const t = new Twin(c, sides), way = mix('polished_andesite', 5, 'andesite', 2, 'smooth_stone', 2);
  c.isle(0, Y - 1, 0, 40, 'grass_block', 'dirt', mix('stone', 4, 'calcite', 2), 23, 0.5);
  shell(c, t, 'grass_block', 'dirt', (x, y, z) => ((x + z) % 5 === 0 ? 'dark_oak_log' : y === Y + 1 || y === Y ? 'stone_bricks' : y === Y + HIGH ? 'dark_oak_planks' : 'white_terracotta'), 'dark_oak_planks');
  t.box(-1, Y, 9, 1, Y, 19, way); c.box(-14, Y, -1, 14, Y, 1, way);
  rooms(c, t, { wall: 'white_terracotta', floor: way, roof: 'dark_oak_planks', pillar: 'dark_oak_log', shelf: 'cherry', sign: 'cherry', light: 'ochre_froglight' });
  // The moat, and four arched bridges.
  for (let z = -8; z <= 8; z++) for (let x = -8; x <= 8; x++) if (ring(x, z) >= 6 && !(Math.abs(x) === 8 && Math.abs(z) === 8)) { c.set(x, Y, z, 'water'); c.set(x, Y - 1, z, dice(x, 0, z, 3) < 0.12 ? 'sea_lantern' : 'gravel'); }
  for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) {
    for (const d of [6, 7, 8]) { c.set(i, Y, s * d, 'cherry_planks'); c.set(s * d, Y, i, 'cherry_planks'); }
    for (const d of [6, 7]) { c.slab(i, Y + 1, s * d, 'cherry'); c.slab(s * d, Y + 1, i, 'cherry'); }
  }
  middle(c, 'stripped_cherry_log', 'stone_bricks', 'cherry');
  for (const [x, z] of [[7, 3], [6, 7], [3, 8], [8, 5]]) t.set(x, Y + 1, z, 'lily_pad');
  // A tea house on each side of each room: a floor on posts with steps up at the back, and a roof with wide eaves.
  for (const s of [-1, 1]) {
    const x0 = 8, x1 = 14;
    t.box(s * x0, Y + 3, 8, s * x1, Y + 3, 13, 'cherry_planks');
    for (const x of [x0, x1]) for (const z of [8, 13]) t.box(s * x, Y + 1, z, s * x, Y + 6, z, 'dark_oak_log');
    t.box(s * (x0 - 1), Y + 7, 7, s * WIDE, Y + 7, 14, (x, _y, z) => (Math.abs(x) === x0 - 1 || Math.abs(z) === 7 || Math.abs(z) === 14 ? 'dark_oak_slab' : 'dark_oak_planks'));
    t.box(s * (x0 + 2), Y + 8, 9, s * (x1 - 2), Y + 8, 12, 'dark_oak_slab');
    for (let i = 0; i < 3; i++) for (let x = 12; x <= 13; x++) { t.box(s * x, Y + 1, 16 - i, s * x, Y + i, 16 - i, 'dark_oak_planks'); t.stair(s * x, Y + 1 + i, 16 - i, 'cherry', 'north'); }
    t.box(s * 12, Y + 4, 13, s * 13, Y + 6, 13, 'air');
    t.set(s * 11, Y + 6, 10, 'lantern_hanging'); t.box(s * 10, Y + 4, 8, s * 11, Y + 4, 8, 'dark_oak_fence'); t.set(s * 8, Y + 4, 10, 'dark_oak_fence'); t.set(s * 8, Y + 4, 11, 'dark_oak_fence');
    // Low hedges and a stone lantern in front of the room.
    t.box(s * 4, Y + 1, 12, s * 6, Y + 1, 12, 'persistent_flowering_azalea_leaves'); t.set(s * 5, Y + 2, 12, 'persistent_azalea_leaves');
    t.set(s * 3, Y + 1, 16, 'stone_brick_wall'); t.set(s * 3, Y + 2, 16, 'lantern');
  }
  t.set(13, Y + 1, 0, 'chiseled_stone_bricks'); t.mark('potion', 13, Y + 2, 0);
  for (const [x, z] of [[10, 4], [-10, 5]]) { t.set(x, Y, z, 'dirt'); c.tree(x, Y + 1, z, 'cherry', 6, 3.3); c.tree(-x, Y + 1, -z, 'cherry', 6, 3.3); }
  for (const [x, z] of [[21, 9], [22, -8], [20, 0]]) { t.set(x, Y, z, 'grass_block'); c.tree(x, Y, z, 'cherry', 10, 4.4); c.tree(-x, Y, -z, 'cherry', 10, 4.4); }
  for (let z = -GLASS + 1; z < GLASS; z++) for (let x = -WIDE; x <= WIDE; x++) if (c.at(x, Y + 1, z) === 0 && c.at(x, Y, z) === id('grass_block')) { const r = dice(x * Math.sign(z || 1), 2, Math.abs(z), 8); if (r < 0.3) c.set(x, Y + 1, z, `pink_petals${r < 0.1 ? '' : r < 0.2 ? '_east_2' : '_east_3'}`); else if (r < 0.36) c.set(x, Y + 1, z, 'short_grass'); }
}

/** Deepslate and iron: catwalks above, trenches below, and fire behind glass. */
export function drawFoundry(c: Canvas): void {
  c.biome = () => 'badlands';
  const t = new Twin(c, sides), plate = mix('deepslate_tiles', 6, 'cracked_deepslate_tiles', 1, 'polished_deepslate', 2), hot: Paint = (_x, y) => (y >= Y + 6 && y <= Y + 7 ? 'orange_stained_glass' : null);
  const wall: Paint = (x, y, z) => ((x + z) % 7 === 0 ? 'polished_basalt' : y === Y + 5 || y === Y + 8 ? 'iron_block' : 'polished_blackstone_bricks');
  shell(c, t, plate, 'deepslate', wall, 'polished_blackstone', Y - 2);
  // Glowing furnaces high up in both long walls.
  for (const s of [-1, 1]) for (const z of [-15, -9, -3, 3, 9, 15]) { c.box(s * (WIDE + 1), Y + 6, z - 1, s * (WIDE + 1), Y + 7, z + 1, hot); c.box(s * (WIDE + 2), Y + 6, z - 1, s * (WIDE + 2), Y + 7, z + 1, 'shroomlight'); }
  t.box(-1, Y, 5, 1, Y, 19, (x, _y, z) => (x === 0 ? 'TEAM_terracotta' : z % 4 === 0 ? 'ochre_froglight' : 'polished_deepslate'));
  rooms(c, t, { wall: 'polished_blackstone_bricks', floor: plate, roof: 'polished_deepslate', pillar: 'polished_basalt', shelf: 'dark_oak', sign: 'dark_oak', light: 'ochre_froglight' });
  middle(c, 'chiseled_polished_blackstone', 'polished_blackstone', 'polished_blackstone_brick');
  // A trench along each side, three deep, with steps down at both ends; what is under it glows.
  c.box(-WIDE - 1, Y - 5, -GLASS, WIDE + 1, Y - 3, GLASS, 'deepslate');
  for (const s of [-1, 1]) {
    c.box(s * 8, Y - 2, -13, s * 10, Y, 13, 'air');
    c.box(s * 8, Y - 3, -13, s * 10, Y - 3, 13, (x, _y, z) => (Math.abs(x) === 9 && z % 3 === 0 ? 'ochre_froglight' : 'waxed_copper_grate'));
    for (const e of [-1, 1]) for (let i = 0; i < 3; i++) for (let x = 8; x <= 10; x++) { c.box(s * x, Y - 2, e * (13 - i), s * x, Y - 1 - i, e * (13 - i), 'polished_deepslate'); c.stair(s * x, Y - i, e * (13 - i), 'deepslate_tile', e > 0 ? 'south' : 'north'); }
    // Two ways out of it in the middle.
    for (let i = 0; i < 3; i++) for (const z of [-4, 4]) { c.box(s * 8, Y - 2, z + i * Math.sign(z), s * 8, Y - 3 + 3 - i, z + i * Math.sign(z), 'polished_deepslate'); }
    // The catwalk over the edge, and stairs up to it from the rooms.
    c.box(s * 12, Y + 4, -12, s * WIDE, Y + 4, 12, 'waxed_exposed_copper_grate');
    for (const z of [-10, -5, 0, 5, 10]) c.box(s * 12, Y + 1, z, s * 12, Y + 3, z, 'polished_basalt');
    for (const z of [-12, -10, -8, 8, 10, 12]) c.set(s * 12, Y + 5, z, 'iron_bars');
    for (let i = 0; i < 4; i++) for (let x = 13; x <= WIDE; x++) { t.box(s * x, Y + 1, 16 - i, s * x, Y + i, 16 - i, 'polished_deepslate'); t.stair(s * x, Y + 1 + i, 16 - i, 'deepslate_tile', 'north'); }
  }
  // Lamps in the floor and on the posts.
  for (const [x, z] of [[-6, 9], [6, 9], [-3, 17], [3, 17], [12, 14], [-12, 14], [6, 2], [-6, 2]]) t.set(x, Y, z, 'ochre_froglight');
  for (const s of [-1, 1]) for (const z of [-5, 5]) c.set(s * 12, Y + 3, z, 'ochre_froglight');
  // Two catwalks right across, before the wool.
  t.box(-11, Y + 4, 7, 11, Y + 4, 8, 'waxed_exposed_copper_grate');
  for (const x of [-7, 7]) t.box(x, Y + 1, 8, x, Y + 3, 8, 'iron_chain');
  for (const x of [-4, 4]) t.set(x, Y + 5, 7, 'iron_bars');
  // Machines to hide behind.
  t.box(-4, Y + 1, 12, -2, Y + 2, 12, 'blast_furnace'); t.box(2, Y + 1, 12, 4, Y + 1, 13, 'barrel'); t.set(4, Y + 2, 13, 'barrel'); t.set(-3, Y + 3, 12, 'iron_bars');
  t.set(6, Y + 1, 5, 'cauldron'); t.box(-6, Y + 1, 5, -5, Y + 2, 5, 'iron_block'); t.set(6, Y + 1, 16, 'anvil'); t.box(-6, Y + 1, 16, -6, Y + 2, 16, 'polished_basalt');
  t.set(9, Y - 2, 0, 'iron_block'); t.mark('potion', 9, Y - 1, 0);
}

/** Ice: the wool lies on top of a hill, and along both sides there is a slide. */
export function drawIcecap(c: Canvas): void {
  c.biome = () => 'frozen_peaks';
  const t = new Twin(c, sides), brick = mix('packed_ice_bricks', 5, 'packed_ice', 2), floor: Paint = (x, _y, z) => (dice(x, 0, z, 41) < 0.12 ? 'packed_ice' : 'snow_block');
  c.isle(0, Y - 1, 0, 40, 'snow_block', 'packed_ice', mix('packed_ice', 3, 'blue_ice', 1, 'stone', 1), 31, 0.6);
  shell(c, t, floor, 'packed_ice', (x, y, z) => (y > Y + 6 && dice(x, y, z, 17) < (y - Y - 6) * 0.2 ? 'snow_block' : (x + z) % 6 === 0 ? 'blue_ice' : brick(x, y, z)), (x, y, z) => (dice(x, y, z, 18) < 0.6 ? 'snow_bricks' : 'air'));
  rooms(c, t, { wall: brick, floor: 'snow_bricks', roof: 'snow_bricks', pillar: 'blue_ice', shelf: 'spruce', sign: 'spruce', light: 'pearlescent_froglight' });
  // The hill: three terraces, half steps all round.
  for (const [r, h] of [[9, 1], [7, 2], [5, 3]]) {
    c.box(-r, Y + h, -r, r, Y + h, r, (x, _y, z) => (ring(x, z) === r ? 'packed_ice_bricks' : floor(x, 0, z) as string));
    for (let i = -r; i <= r; i++) for (const s of [-1, 1]) { c.slab(i, Y + h, s * (r + 1), 'snow_brick'); c.slab(s * (r + 1), Y + h, i, 'snow_brick'); }
  }
  middle(c, 'chiseled_packed_ice', 'packed_ice', 'packed_ice_brick', Y + 4);
  // The slides: blue ice between low walls, from one room to the other.
  for (const s of [-1, 1]) {
    c.box(s * 13, Y, -17, s * 14, Y, 17, 'blue_ice');
    for (let z = -15; z <= 15; z++) if (Math.abs(z) > 1 && Math.abs(z) !== 8) c.box(s * 12, Y + 1, z, s * 12, Y + (Math.abs(z) % 5 === 0 ? 3 : 2), z, Math.abs(z) % 5 === 0 ? 'packed_ice' : 'snow_bricks');
    c.set(s * 15, Y + 1, 0, 'chiseled_packed_ice');
  }
  t.mark('potion', 15, Y + 2, 0);
  // Spikes, and a small house of snow on the way out of each room.
  for (const [x, z, h] of [[-9, 13, 4], [9, 15, 3], [4, 13, 2], [-5, 17, 2]]) { t.box(x, Y + 1, z, x, Y + h, z, 'packed_ice'); t.box(x + 1, Y + 1, z, x + 1, Y + Math.ceil(h / 2), z, 'packed_ice'); t.set(x, Y + h + 1, z, 'blue_ice'); }
  for (const [dx, dz, h] of [[-2, 0, 2], [2, 0, 2], [-2, -1, 2], [2, -1, 2], [-1, -2, 2], [1, -2, 2], [-2, 1, 1], [2, 1, 1]]) t.box(7 + dx, Y + 1, 14 + dz - 1, 7 + dx, Y + h, 14 + dz - 1, 'snow_bricks');
  t.box(6, Y + 3, 12, 8, Y + 3, 13, 'snow_bricks');
  for (const x of [-3, 3]) { t.set(x, Y + 1, 16, 'snow_brick_wall'); t.set(x, Y + 2, 16, 'soul_lantern'); }
}

/** A temple under the sea that has run dry: down the steps to the wool, or along the bridge over it. */
export function drawSunken(c: Canvas): void {
  c.biome = () => 'warm_ocean';
  const t = new Twin(c, sides), old = mix('prismarine_bricks', 5, 'prismarine', 3), floor: Paint = (x, _y, z) => ((Math.abs(x) + Math.abs(z)) % 7 === 0 ? 'dark_prismarine' : old(x, 0, z));
  shell(c, t, floor, 'prismarine', (x, y, z) => (y === Y + 5 ? 'dark_prismarine' : (x + z) % 6 === 0 ? 'quartz_pillar' : old(x, y, z)), 'dark_prismarine', Y - 2);
  rooms(c, t, { wall: old, floor: 'dark_prismarine', roof: 'dark_prismarine', pillar: 'quartz_pillar', shelf: 'warped', sign: 'warped', light: 'sea_lantern' });
  // Three times down, half a block at a time.
  c.box(-11, Y - 6, -11, 11, Y - 3, 11, 'prismarine');
  for (let z = -10; z <= 10; z++) for (let x = -10; x <= 10; x++) {
    const d = ring(x, z), y = d >= 9 ? Y - 1 : d >= 7 ? Y - 2 : Y - 3;
    c.box(x, y + 1, z, x, Y, z, 'air');
    c.set(x, y, z, d === 5 && (x + z) % 4 === 0 ? 'sea_lantern' : old(x, y, z));
    if (d === 10 || d === 8 || d === 6) c.slab(x, y + 1, z, 'dark_prismarine');
  }
  middle(c, 'chiseled_quartz_block', 'dark_prismarine', 'dark_prismarine', Y - 2);
  // The bridge from side to side, broken off over the wool, and steps up to it along the walls.
  for (const s of [-1, 1]) {
    c.box(s * 4, Y + 4, -1, s * WIDE, Y + 4, 1, 'quartz_bricks');
    for (const z of [-2, 2]) for (let x = 6; x <= WIDE; x += 3) c.set(s * x, Y + 4, z, 'dark_prismarine_slab');
    c.box(s * 11, Y + 1, -1, s * 11, Y + 3, 1, (_x, _y, z) => (z ? 'quartz_pillar' : null));
    for (let i = 0; i < 4; i++) for (let x = 13; x <= WIDE; x++) for (const e of [-1, 1]) { c.box(s * x, Y + 1, e * (5 - i), s * x, Y + i, e * (5 - i), old); c.stair(s * x, Y + 1 + i, e * (5 - i), 'prismarine_brick', e > 0 ? 'north' : 'south'); }
    t.box(s * 13, Y + 1, 8, s * 13, Y + 3, 8, 'quartz_pillar'); t.box(s * 13, Y + 1, 15, s * 13, Y + 2, 15, 'quartz_pillar'); t.set(s * 13, Y + 4, 8, 'sea_lantern');
  }
  t.set(5, Y + 5, 0, 'dark_prismarine_slab'); t.mark('potion', 5, Y + 6, 0);
  // Fallen pillars and corals.
  for (let i = 0; i < 4; i++) t.set(-9 + i, Y + 1, 13 , 'quartz_pillar_x');
  t.box(-9, Y + 1, 14, -9, Y + 3, 14, 'quartz_pillar'); t.box(5, Y + 1, 12, 8, Y + 2, 12, old); t.box(7, Y + 3, 12, 8, Y + 3, 12, old);
  t.box(-2, Y + 1, 14, 2, Y + 1, 14, 'dark_prismarine'); t.set(0, Y + 2, 14, 'sea_lantern');
  for (const [x, z, n] of [[-12, 17, 'tube_coral_block'], [11, 18, 'fire_coral_block'], [12, 12, 'brain_coral_block'], [-6, 17, 'horn_coral_block']] as const) { t.set(x, Y + 1, z, n); t.set(x + 1, Y + 1, z, n); t.set(x, Y + 2, z, n); }
  for (const x of [-4, 4]) { t.set(x, Y + 1, 17, 'prismarine_wall'); t.set(x, Y + 2, 17, 'sea_lantern'); }
}
