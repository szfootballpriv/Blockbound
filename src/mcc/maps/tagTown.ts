import { Canvas, dice, mix, type Face, type Paint } from './Canvas';
import { Court, only } from './arena';

const EVERY: Face[] = ['north', 'south', 'east', 'west'];

/**
 * An old town: a clock tower on the square, a church, an inn, a market hall
 * and a town wall, with roofs to run on, rooms to run through, and a cistern
 * with pillars under all of it.
 */
export function drawRooftops(c: Canvas): void {
  c.biome = () => 'plains';
  const o = new Court(c, 30, 30), street = mix('cobblestone', 5, 'stone_bricks', 3, 'andesite', 2), brick = mix('bricks', 9, 'mud_bricks', 1), old = mix('stone_bricks', 6, 'mossy_stone_bricks', 2, 'cracked_stone_bricks', 1);
  const timber = (fill: string, beam: string): Paint => (x, h, z) => ((h % 4 === 0 || (x + z) % 4 === 0) ? beam : fill);
  o.frame({
    floor: (x, h, z) => (Math.abs(x) <= 2 || Math.abs(z) <= 2 ? street(x, h, z) : dice(x, h, z) < 0.25 ? 'stone_bricks' : 'cobblestone'), under: 'stone', high: 9, trim: 'spruce_planks',
    wall: (x, h, z) => { const a = x + z + 200, n = Math.floor(a / 9) % 4, k = a % 9; return k === 0 || h === 5 ? 'stripped_spruce_log' : h < 2 ? 'stone_bricks' : (k === 3 || k === 6) && (h === 3 || h === 4 || h === 7) ? 'light_blue_stained_glass' : ['white_terracotta', 'bricks', 'yellow_terracotta', 'light_gray_terracotta'][n]; },
    room: brick, roomFloor: 'spruce_planks', roof: 'spruce_planks', light: 'ochre_froglight', runs: [[-2, -28], [2, -28], [-10, -20], [11, -20]],
  });
  // The cistern under the square, with four ways down.
  o.box(-13, -5, -13, 13, -5, 13, old); o.box(-13, -4, -13, 13, -2, 13, 'air');
  for (let x = -10; x <= 10; x += 5) for (let z = -10; z <= 10; z += 5) { o.box(x, -4, z, x, -2, z, 'polished_andesite'); o.set(x, -3, z, 'ochre_froglight'); }
  o.box(-13, -5, -1, 13, -5, 1, 'prismarine_bricks'); o.box(-1, -5, -13, 1, -5, 13, 'prismarine_bricks');
  for (const [x, z] of [[-7, -7], [7, 8], [-8, 7], [8, -7], [2, 7], [-2, -8]]) o.box(x, -4, z, x, dice(x, 1, z) < 0.5 ? -4 : -3, z, 'barrel');
  o.flight(-1, -5, -14, 'north', 5, 'stone_brick', { wide: 3, under: 'stone_bricks' }); o.flight(-1, -5, 14, 'south', 5, 'stone_brick', { wide: 3, under: 'stone_bricks' });
  o.flight(14, -5, -1, 'east', 5, 'stone_brick', { wide: 3, under: 'stone_bricks' }); o.flight(-14, -5, -1, 'west', 5, 'stone_brick', { wide: 3, under: 'stone_bricks' });

  // The clock tower: four floors, a walk round it half way up, and bells under an open roof.
  o.house({ at: [-3, -3, 3, 3], floors: 4, tall: 4, wall: (x, h, z) => (h % 5 === 0 ? 'stone_bricks' : (x + h + z) % 5 === 0 ? 'polished_andesite' : 'bricks'), post: 'stripped_dark_oak_log', floor: 'spruce_planks', trim: 'stone_bricks', open: 2, glass: 'yellow_stained_glass', kind: 'spruce', up: [[-2, 2, 'north'], [2, -2, 'south'], [-2, 2, 'north'], [2, -2, 'south']] });
  for (const s of [-1, 1]) { o.box(-1, 1, s * 3, 1, 3, s * 3, 'air'); o.box(s * 3, 1, -1, s * 3, 3, 1, 'air'); o.box(0, 11, s * 3, 0, 12, s * 3, 'air'); o.box(s * 3, 11, 0, s * 3, 12, 0, 'air'); }
  o.box(-5, 10, -5, 5, 10, 5, (x, _h, z) => (Math.abs(x) > 3 || Math.abs(z) > 3 ? ((x + z) % 2 === 0 ? 'spruce_planks' : 'dark_oak_planks') : null));
  for (const x of [-5, 5]) for (const z of [-5, 5]) { o.set(x, 11, z, 'spruce_fence'); o.set(x, 12, z, 'lantern'); }
  for (const [s, f] of [[-1, 'north'], [1, 'south']] as const) { void f; o.disc(0, 17, s * 4, 0, 'gold_block'); o.box(-1, 16, s * 4, 1, 18, s * 4, (x, h) => (x === 0 && h === 17 ? 'gold_block' : 'smooth_quartz')); }
  for (const x of [-3, 3]) for (const z of [-3, 3]) o.box(x, 21, z, x, 24, z, 'stripped_dark_oak_log');
  o.gable(-3, -3, 3, 3, 25, 'x', 'dark_oak', 'dark_oak_planks', 'stripped_dark_oak_log'); o.set(0, 23, 0, 'gold_block'); o.set(0, 22, 0, 'gold_block'); o.box(0, 24, 0, 0, 25, 0, 'iron_chain');

  // --- North-west: merchants' houses round a court ------------------------------------------------
  const ob = { kind: 'spruce', glass: 'light_blue_stained_glass' };
  o.house({ ...ob, at: [-30, -30, -20, -22], floors: 3, wall: timber('white_terracotta', 'stripped_dark_oak_log'), post: 'dark_oak_log', floor: 'dark_oak_planks', open: 3, up: [[-29, -23, 'north'], [-21, -29, 'south'], [-29, -23, 'north']], doors: [['east', -26], ['south', -25], ['south', -24], ['east', -26, 1]] });
  const a = o.house({ ...ob, at: [-16, -30, -5, -22], floors: 2, wall: brick, post: 'stone_bricks', floor: 'spruce_planks', open: 2, up: [[-15, -23, 'north']], doors: [['south', -10], ['south', -11], ['west', -26], ['east', -26], ['west', -26, 1]] });
  o.gable(-16, -30, -5, -22, a, 'x', 'dark_oak', 'dark_oak_planks', 'bricks');
  o.house({ ...ob, at: [-30, -17, -22, -5], floors: 2, wall: timber('yellow_terracotta', 'stripped_spruce_log'), post: 'spruce_log', floor: 'spruce_planks', open: 2, up: [[-29, -6, 'north'], [-23, -16, 'south']], doors: [['east', -11], ['east', -10], ['north', -26], ['south', -26], ['east', -14, 1]] });
  o.house({ ...ob, at: [-17, -17, -11, -11], floors: 3, wall: timber('light_blue_terracotta', 'stripped_dark_oak_log'), post: 'dark_oak_log', floor: 'dark_oak_planks', open: 2, up: [[-16, -12, 'north'], [-12, -16, 'south'], [-16, -12, 'north']], doors: [['east', -14], ['south', -14], ['west', -14], ['north', -14, 1], ['west', -14, 1]] });
  o.box(-21, 4, -14, -18, 4, -14, 'dark_oak_planks'); o.box(-14, 4, -21, -14, 4, -18, 'dark_oak_planks'); o.box(-19, 4, -26, -17, 4, -26, 'dark_oak_planks'); // small bridges over the lanes
  o.tree(-19, 1, -19, 'oak', 5, 3);

  // --- North-east: the church ------------------------------------------------------------------------
  o.house({ at: [13, -29, 24, -11], floors: 1, tall: 8, wall: (x, h, z) => (h > 2 && h < 8 && (Math.abs(x + z) % 4 === 1) ? ['red_stained_glass', 'blue_stained_glass', 'yellow_stained_glass'][Math.floor(Math.abs(x + z) / 4) % 3] : 'stone_bricks'), post: 'polished_andesite', floor: 'stone_bricks', kind: 'stone_brick', lid: 'stone_bricks', doors: [] });
  o.box(18, 1, -11, 19, 3, -11, 'air'); o.box(13, 1, -20, 13, 2, -19, 'air'); o.box(24, 1, -20, 24, 2, -19, 'air'); o.box(18, 1, -29, 19, 2, -29, 'air');
  o.gable(13, -29, 24, -11, 9, 'z', 'deepslate_tile', 'deepslate_tiles', 'stone_bricks');
  for (const z of [-26, -23, -17, -14]) for (const x of [15, 16, 21, 22]) o.stair(x, 1, z, 'spruce', 'north'); // pews
  o.box(14, 5, -28, 23, 5, -24, 'spruce_planks'); o.flight(14, 0, -19, 'north', 5, 'spruce', { under: 'spruce_planks' }); o.flight(23, 0, -19, 'north', 5, 'spruce', { under: 'spruce_planks' }); // the gallery
  o.box(18, 6, -29, 19, 7, -29, 'air'); o.box(13, 6, -26, 13, 7, -26, 'air'); o.box(24, 6, -26, 24, 7, -26, 'air'); o.box(17, 5, -30, 20, 5, -30, 'stone_bricks');
  o.house({ at: [5, -30, 10, -23], floors: 3, tall: 4, wall: 'stone_bricks', post: 'polished_andesite', floor: 'spruce_planks', trim: 'polished_andesite', glass: 'blue_stained_glass', open: 2, kind: 'stone_brick', up: [[6, -24, 'north'], [9, -29, 'south'], [6, -24, 'north']], doors: [['west', -27], ['east', -27], ['south', 7], ['south', 8], ['east', -26, 1]] });
  o.box(11, 5, -27, 12, 5, -25, 'stone_bricks');
  for (const [x, z] of [[5, -30], [10, -30], [5, -23], [10, -23]]) o.box(x, 16, z, x, 18, z, 'polished_andesite'); o.box(5, 19, -30, 10, 19, -23, 'deepslate_tiles'); o.box(7, 17, -27, 8, 18, -26, 'gold_block');

  // --- East: the town wall, one walks along the top of it --------------------------------------------
  o.box(27, 1, -30, 30, 6, 30, (x, h, z) => ((x === 28 || x === 29) && h < 4 && (z + 60) % 12 > 1 ? 'air' : old(x, h, z)));
  for (let z = -27; z <= 27; z += 9) o.box(27, 1, z, 29, 3, z + 1, 'air');
  for (let z = -30; z <= 30; z++) if ((z + 60) % 4 < 2) o.set(27, 7, z, 'stone_bricks');
  for (const z of [-24, 0, 24]) { o.box(26, 7, z - 2, 30, 11, z + 2, (x, h, y) => (h === 11 ? 'stone_bricks' : x > 26 && x < 30 && Math.abs(y - z) < 2 || y === z && h < 10 ? 'air' : old(x, h, y))); o.box(26, 1, z - 2, 26, 6, z + 2, old); o.box(28, 7, z - 2, 28, 9, z + 2, 'air'); for (const [x, y] of [[26, -2], [26, 2], [26, 0], [30, -2], [30, 2]]) o.set(x, 12, z + y, 'stone_bricks'); o.box(28, 8, z, 28, 11, z, 'air'); }
  o.flight(26, 0, -14, 'north', 6, 'stone_brick', { under: 'stone_bricks' }); o.flight(26, 0, 13, 'south', 6, 'stone_brick', { under: 'stone_bricks' }); o.flight(26, 0, -5, 'north', 6, 'stone_brick', { under: 'stone_bricks' }); o.flight(26, 0, 5, 'south', 6, 'stone_brick', { under: 'stone_bricks' });
  for (const z of [-24, 0, 24]) { o.ladder(28, z + 1, 'north', 7, 11); o.set(28, 11, z + 1, 'ladder_north'); }

  // --- South-east: the market hall, and houses behind it --------------------------------------------
  o.box(10, 6, 9, 22, 6, 19, (x, _h, z) => (x === 10 || x === 22 || z === 9 || z === 19 ? 'stripped_oak_log' : 'oak_planks'));
  for (const x of [10, 14, 18, 22]) for (const z of [9, 14, 19]) { o.box(x, 1, z, x, 5, z, 'stripped_oak_log'); if (z !== 14) o.box(x, 7, z, x, 10, z, 'stripped_oak_log'); }
  o.gable(10, 9, 22, 19, 11, 'x', 'brick', 'bricks', 'oak_planks'); o.box(15, 11, 12, 17, 16, 16, 'air');
  o.flight(12, 0, 17, 'north', 6, 'oak', { wide: 2 }); o.flight(20, 0, 11, 'south', 6, 'oak');
  for (const [x, z, m] of [[11, 10, 'orange'], [16, 16, 'lime'], [16, 10, 'magenta']] as const) { o.box(x, 1, z, x + 1, 1, z + 1, 'barrel'); o.set(x, 2, z, `${m}_wool`); }
  o.house({ ...ob, at: [5, 23, 15, 30], floors: 2, wall: timber('orange_terracotta', 'stripped_spruce_log'), post: 'spruce_log', floor: 'spruce_planks', open: 2, up: [[6, 29, 'north'], [14, 24, 'south']], doors: [['north', 10], ['north', 9], ['west', 27], ['east', 27], ['east', 27, 1]] });
  o.house({ ...ob, at: [18, 23, 25, 30], floors: 3, wall: brick, post: 'stone_bricks', floor: 'dark_oak_planks', open: 3, up: [[19, 29, 'north'], [24, 24, 'south'], [19, 29, 'north']], doors: [['west', 27], ['north', 21], ['north', 22], ['west', 27, 1]] });
  o.box(16, 4, 27, 17, 4, 27, 'spruce_planks');

  // --- South-west: the inn, a bakery, a garden on a roof ------------------------------------------------
  const inn = o.house({ ...ob, at: [-30, 5, -20, 15], floors: 2, tall: 4, wall: timber('white_terracotta', 'stripped_dark_oak_log'), post: 'dark_oak_log', floor: 'dark_oak_planks', open: 2, up: [[-29, 14, 'north']], doors: [['east', 9], ['east', 10], ['north', -25], ['south', -25], ['east', 11, 1], ['south', -25, 1]] });
  o.gable(-30, 5, -20, 15, inn, 'z', 'spruce', 'spruce_planks', 'white_terracotta'); o.box(-19, 5, 9, -18, 5, 13, 'dark_oak_planks'); for (const z of [9, 13]) o.box(-18, 1, z, -18, 4, z, 'dark_oak_fence');
  o.house({ ...ob, at: [-16, 9, -10, 17], floors: 2, wall: 'pink_terracotta', post: 'stripped_birch_log', floor: 'birch_planks', open: 2, up: [[-15, 16, 'north'], [-11, 10, 'south']], doors: [['east', 13], ['west', 11], ['north', -13], ['south', -13], ['west', 13, 1]] });
  o.box(-17, 4, 13, -17, 4, 13, 'dark_oak_planks');
  o.house({ ...ob, at: [-30, 19, -22, 30], floors: 2, wall: brick, post: 'stone_bricks', floor: 'spruce_planks', lid: 'grass_block', open: 2, up: [[-29, 29, 'north'], [-23, 20, 'south']], doors: [['east', 24], ['east', 25], ['north', -26], ['east', 28, 1]] });
  for (const [x, z] of [[-28, 22], [-25, 27]]) o.tree(x, 9, z, 'birch', 3, 2); o.scatter(-29, 20, -23, 29, 9, 6, ['poppy', 'dandelion', 'short_grass', 'cornflower']);
  const d = o.house({ ...ob, at: [-18, 22, -5, 30], floors: 2, wall: timber('light_gray_terracotta', 'stripped_dark_oak_log'), post: 'dark_oak_log', floor: 'dark_oak_planks', open: 2, up: [[-17, 29, 'north']], doors: [['north', -11], ['north', -12], ['east', 26], ['west', 26], ['west', 28, 1]] });
  o.gable(-18, 22, -5, 30, d, 'x', 'brick', 'bricks', 'light_gray_terracotta'); o.box(-21, 4, 28, -19, 4, 28, 'dark_oak_planks');

  // --- The square and the streets ----------------------------------------------------------------------
  o.stall(-9, -9, -6, -6, 4, 'red_wool', 'white_wool', 'oak_fence'); o.stall(6, 6, 9, 8, 4, 'blue_wool', 'white_wool', 'oak_fence'); o.stall(6, -9, 9, -6, 4, 'green_wool', 'white_wool', 'oak_fence'); o.stall(-9, 5, -6, 8, 4, 'yellow_wool', 'white_wool', 'oak_fence');
  for (const [x, z] of [[-9, -8], [9, -8], [-8, 8], [8, 7]]) { o.box(x, 1, z, x, 1, z, 'barrel'); }
  // Ways up by lamp posts and boxes: from stall to stall, over the lanes, and on to the walk round the tower.
  o.posts([[-10, -5, 1], [-10, -3, 2], [-9, -4, 3], [-7, -3, 5], [-8, 0, 6], [-7, 3, 7], [-8, 10, 6], [-6, 11, 7], [-4, 8, 8], [-1, 8, 9], [10, -5, 1], [10, -3, 2], [9, -4, 3], [8, -2, 5], [8, 2, 6], [7, 4, 7], [7, -12, 6], [4, -10, 7], [5, -8, 8], [1, -8, 9], [-4, -12, 6], [-3, -15, 7], [-7, -14, 5], [-9, -14, 5], [9, 4, 5]], 'ochre_froglight', 'oak_fence');
  o.posts([[3, -18, 3], [3, -21, 4], [0, -22, 5], [-3, -21, 6], [3, 20, 3], [0, 21, 4], [-3, 20, 5], [-4, 18, 6], [-7, 19, 7], [3, 24, 5], [2, 27, 6]], 'ochre_froglight', 'oak_fence');
  o.posts([[-20, -2, 2], [-19, 1, 3], [-16, 2, 4], [-16, -2, 5], [-18, -4, 6], [-19, 3, 5], [17, -3, 2], [19, -1, 3], [19, 2, 4], [17, 4, 5], [19, 6, 6], [16, -6, 4], [17, -8, 5], [21, -3, 5], [24, -4, 6]], 'ochre_froglight', 'oak_fence');
  // Lines with washing from roof to roof.
  for (const [z, x0, x1] of [[-20, -21, -17], [20, -21, -19]] as const) for (let x = x0; x <= x1; x++) o.set(x, 9, z, ['pink_wool', 'light_blue_wool', 'white_wool'][(x + 60) % 3]);
  for (const [x, z, h] of [[-27, -28, 13], [-12, -12, 13], [-28, -14, 9], [22, 28, 13], [7, 25, 9], [-11, 16, 9]]) o.box(x, h, z, x, h + 1, z, 'bricks');
  for (const [x, z] of [[-18, -8], [-8, -19], [12, -7], [25, 8], [-19, 17], [4, 20], [17, 22], [-20, 26]]) { o.set(x, 1, z, 'hay_block'); }
  for (const [x, z] of [[-4, -25], [4, -14], [12, 5], [-3, 24], [-20, -4], [24, 21]]) { o.set(x, 1, z, 'barrel'); o.set(x, 2, z, 'lantern'); }
  // The roofs of the rest of the town.
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const z = -30 + i * 13, h = 10 + Math.floor(dice(i, s, 3) * 4), x0 = s < 0 ? -42 : 33, kind = (['brick', 'dark_oak', 'deepslate_tile', 'spruce'] as const)[(i + (s > 0 ? 2 : 0)) % 4], ridge = { brick: 'bricks', dark_oak: 'dark_oak_planks', deepslate_tile: 'deepslate_tiles', spruce: 'spruce_planks' }[kind];
    o.walls(x0, 0, z, x0 + 9, h - 1, z + 10, 'white_terracotta'); o.gable(x0, z, x0 + 9, z + 10, h, i % 2 ? 'x' : 'z', kind, ridge, 'white_terracotta', 0);
  }
  for (let i = 0; i < 4; i++) { const x = -30 + i * 12 + (i > 1 ? 15 : 0), h = 9 + Math.floor(dice(i, 9, 3) * 4); o.walls(x, 0, 32, x + 9, h - 1, 38, 'yellow_terracotta'); o.gable(x, 32, x + 9, 38, h, 'x', i % 2 ? 'brick' : 'dark_oak', i % 2 ? 'bricks' : 'dark_oak_planks', 'yellow_terracotta', 0); }
  void EVERY; void only;
}
