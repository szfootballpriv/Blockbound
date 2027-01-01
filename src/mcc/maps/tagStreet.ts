import { type Canvas, dice, mix, type Paint } from './Canvas';
import { Court } from './arena';

/**
 * A town of lanterns at night: a pagoda of five roofs in the middle, a sunken
 * lane with red bridges over it, rows of tiled houses, a bamboo grove, a tea
 * garden, and lines of lanterns from roof to roof.
 */
export function drawLanternStreet(c: Canvas): void {
  c.biome = () => 'cherry_grove';
  const o = new Court(c, 30, 30), street = mix('polished_andesite', 5, 'andesite', 2, 'stone_bricks', 2), red = 'red_concrete';
  const paper: Paint = (x, h, z) => (h % 4 === 0 || (x + z + 90) % 3 === 0 ? 'stripped_dark_oak_log' : 'white_terracotta');
  o.frame({
    floor: (x, h, z) => (Math.abs(x) < 3 || Math.abs(z + 14) < 2 || Math.abs(z - 15) < 2 ? street(x, h, z) : mix('cobblestone', 3, 'gravel', 1, 'andesite', 2)(x, h, z)), under: 'stone', high: 9, trim: 'dark_oak_planks',
    wall: (x, h, z) => { const k = (x + z + 200) % 6; return h === 0 ? 'stone_bricks' : k === 0 ? 'stripped_mangrove_log' : h === 1 || h === 7 ? 'dark_oak_planks' : h === 5 && k === 3 ? 'ochre_froglight' : 'white_terracotta'; },
    room: 'white_terracotta', roomFloor: 'spruce_planks', roof: 'dark_oak_planks', light: 'ochre_froglight', runs: [[-2, -27], [2, -27], [-10, -14], [10, -14]],
  });
  /** A roof of tiles that turns up at its corners, round a square. */
  const eaves = (x0: number, z0: number, x1: number, z1: number, h: number, kind = 'deepslate_tile') => {
    for (let x = x0; x <= x1; x++) { o.stair(x, h, z0, kind, 'south'); o.stair(x, h, z1, kind, 'north'); } for (let z = z0 + 1; z < z1; z++) { o.stair(x0, h, z, kind, 'east'); o.stair(x1, h, z, kind, 'west'); }
    for (const x of [x0, x1]) for (const z of [z0, z1]) { o.set(x, h, z, kind === 'deepslate_tile' ? 'deepslate_tiles' : kind); o.slab(x, h + 1, z, kind); }
  };
  // --- The sunken lane from west to east, four deep, with shops in its sides --------------------------------------------
  o.box(-30, -5, -4, 30, 0, 4, (x, h, z) => (Math.abs(x) < 9 ? null : h === -5 ? street(x, h, z) : 'air')); for (const s of [-1, 1]) o.box(-30, -4, s * 5, 30, 0, s * 5, (x, h, z) => (Math.abs(x) < 9 ? null : h === 0 ? 'polished_andesite' : (x + z + 90) % 5 === 0 ? 'stripped_dark_oak_log' : 'stone_bricks'));
  o.box(-9, -5, -2, 9, -5, 2, street); o.box(-9, -4, -2, 9, -2, 2, 'air'); for (const x of [-7, -3, 3, 7]) o.set(x, -1, 0, 'ochre_froglight');
  for (const [x, s] of [[-26, -1], [-19, 1], [-13, -1], [12, 1], [18, -1], [25, 1]] as const) { o.box(x - 1, -4, s > 0 ? 5 : -9, x + 2, -2, s > 0 ? 9 : -5, 'air'); o.box(x - 1, -5, s > 0 ? 5 : -9, x + 2, -5, s > 0 ? 9 : -5, 'spruce_planks'); o.set(x, -1, s * 7, 'ochre_froglight'); o.set(x + 2, -4, s * 9, 'barrel'); }
  const shaft = (x: number, z: number, f: 'north' | 'south') => o.flight(x, -5, z, f, 5, 'stone_brick', { wide: 2, under: 'stone_bricks' }); shaft(-26, -10, 'north'); shaft(-19, 10, 'south'); shaft(12, 10, 'south'); shaft(18, -10, 'north'); // out at the back of the shops
  o.flight(-29, -5, 3, 'east', 5, 'stone_brick', { wide: 2, under: 'stone_bricks' }); o.flight(28, -5, -4, 'west', 5, 'stone_brick', { wide: 2, under: 'stone_bricks' }); o.box(-24, 0, 3, -23, 0, 4, 'polished_andesite'); o.box(22, 0, -4, 23, 0, -3, 'polished_andesite');
  for (let x = -27; x <= 27; x += 6) for (const s of [-1, 1]) if (Math.abs(x) > 10 && o.there(x, -2, s * 5)) { o.set(x, -2, s * 5, 'ochre_froglight'); }
  // Red bridges that rise over it.
  for (const x of [-16, 15, 27, -28]) { for (const w of [0, 1]) { o.stair(x + w, 1, -5, 'mangrove', 'south'); o.stair(x + w, 1, 5, 'mangrove', 'north'); o.box(x + w, 1, -4, x + w, 1, 4, 'mangrove_planks'); o.stair(x + w, 2, -3, 'mangrove', 'south'); o.stair(x + w, 2, 3, 'mangrove', 'north'); o.box(x + w, 2, -2, x + w, 2, 2, 'mangrove_planks'); } for (const z of [-5, 0, 5]) for (const e of [-1, 2]) { if (Math.abs(x + e) < 31) { o.box(x + e, z ? 1 : 2, z, x + e, 3, z, red); o.set(x + e, 4, z, 'lantern'); } } }
  // --- The pagoda ----------------------------------------------------------------------------------------------------------------
  o.box(-8, 1, -8, 8, 1, 8, 'polished_andesite'); for (const [f, x, z] of [['south', -1, -9], ['north', -1, 9]] as const) for (const w of [0, 1, 2]) o.stair(x + w, 1, z, 'stone_brick', f); for (const [f, x, z] of [['east', -9, -1], ['west', 9, -1]] as const) for (const w of [0, 1, 2]) o.stair(x, 1, z + w, 'stone_brick', f);
  let base = 1; const sizes = [6, 5, 5, 4, 4];
  sizes.forEach((r, i) => {
    o.house({ at: [-r, -r, r, r], base, floors: 1, tall: 3, wall: (x, h, z) => (h === base + 3 || (x + z + 90) % 3 === 0 ? red : 'white_terracotta'), post: 'stripped_mangrove_log', floor: 'mangrove_planks', open: 1, kind: 'mangrove', doors: [['north', 0], ['south', 0], ['east', 0], ['west', 0]] });
    o.box(-r - 2, base + 4, -r - 2, r + 2, base + 4, r + 2, (x, _h, z) => (Math.max(Math.abs(x), Math.abs(z)) > r ? 'deepslate_tiles' : null)); eaves(-r - 3, -r - 3, r + 3, r + 3, base + 4); for (const x of [-r - 2, r + 2]) for (const z of [-r - 2, r + 2]) o.set(x, base + 3, z, 'lantern');
    const n = r - 1; if (i < 4) { if (i % 2 === 0) o.flight(-n + 1, base, -n, 'east', 4, 'mangrove', {}); else o.flight(n - 1, base, n, 'west', 4, 'mangrove', {}); }
    o.set(0, base + 3, 0, 'ochre_froglight'); base += 4;
  });
  for (let i = 0; i < 4; i++) o.box(-4 + i, base + 1 + i, -4 + i, 4 - i, base + 1 + i, 4 - i, 'deepslate_tiles'); o.box(0, base + 5, 0, 0, base + 7, 0, 'gold_block');
  // --- Houses of two and three floors, tiled ----------------------------------------------------------------------------------------
  const home = (x0: number, z0: number, x1: number, z1: number, floors: number, kind: string, ridge: string, axis: 'x' | 'z', doors: readonly (readonly ['north' | 'south' | 'east' | 'west', number, number?])[], wall: Paint = paper) => {
    const top = o.house({ at: [x0, z0, x1, z1], floors, wall, post: 'stripped_dark_oak_log', floor: 'spruce_planks', trim: 'dark_oak_planks', glass: 'yellow_stained_glass', open: 2, kind: 'dark_oak', up: [[x0 + 1, z1 - 1, 'north'], [x1 - 1, z0 + 1, 'south'], [x0 + 1, z1 - 1, 'north']].slice(0, floors - 1) as never, doors });
    o.gable(x0, z0, x1, z1, top, axis, kind, ridge, 'white_terracotta');
  };
  home(-30, -30, -21, -21, 2, 'deepslate_tile', 'deepslate_tiles', 'x', [['east', -25], ['south', -25], ['east', -25, 1]]); home(-17, -30, -7, -21, 2, 'dark_prismarine', 'dark_prismarine', 'x', [['west', -26], ['east', -26], ['south', -12], ['south', -11], ['west', -26, 1], ['east', -25, 1]]); home(7, -30, 17, -21, 2, 'deepslate_tile', 'deepslate_tiles', 'x', [['west', -26], ['east', -26], ['south', 12], ['south', 11], ['west', -25, 1], ['east', -25, 1]]); home(21, -30, 30, -21, 3, 'dark_prismarine', 'dark_prismarine', 'z', [['west', -26], ['south', 25], ['west', -25, 1], ['south', 25, 1]]);
  for (const x of [-20, 18]) o.box(x, 4, -26, x + 2, 4, -25, 'spruce_planks'); o.box(-6, 4, -26, 6, 4, -25, (x) => (x === -2 || x === 2 ? null : 'mangrove_planks')); for (const x of [-4, 0, 4]) o.box(x, 1, -25, x, 3, -25, red);
  home(-30, 18, -21, 30, 2, 'dark_prismarine', 'dark_prismarine', 'z', [['east', 24], ['north', -25], ['east', 23, 1]]); home(-18, 19, -10, 30, 2, 'deepslate_tile', 'deepslate_tiles', 'z', [['west', 24], ['east', 23], ['north', -14], ['west', 24, 1], ['east', 24, 1]]); o.box(-20, 4, 23, -19, 4, 24, 'spruce_planks');
  // A covered market in the south-east: a floor on posts, a roof over it.
  o.box(11, 5, 18, 30, 5, 29, (x, _h, z) => (x === 11 || x === 30 || z === 18 || z === 29 ? 'stripped_mangrove_log' : 'spruce_planks')); for (const x of [11, 17, 24, 30]) for (const z of [18, 23, 29]) { o.box(x, 1, z, x, 4, z, 'stripped_mangrove_log'); o.box(x, 6, z, x, 9, z, 'stripped_mangrove_log'); } o.gable(11, 18, 30, 29, 10, 'x', 'deepslate_tile', 'deepslate_tiles', 'dark_oak_planks'); o.box(19, 10, 22, 22, 17, 25, 'air');
  o.flight(13, 0, 20, 'east', 5, 'mangrove', { wide: 2 }); o.flight(28, 0, 27, 'west', 5, 'mangrove', { wide: 1 }); o.flight(26, 5, 20, 'west', 5, 'dark_oak', {}); for (const [x, z, m] of [[20, 20, 'red'], [25, 25, 'orange'], [14, 25, 'lime'], [20, 27, 'pink']] as const) { o.box(x, 1, z, x + 1, 1, z, 'barrel'); o.set(x, 2, z, `${m}_wool`); } for (const [x, z] of [[14, 23], [21, 23], [27, 23], [21, 19]]) { o.set(x, 4, z, 'ochre_froglight'); o.set(x, 9, z, 'ochre_froglight'); } o.set(16, 6, 27, 'barrel'); o.set(24, 6, 27, 'barrel');
  // --- A bamboo grove in the east, a tea house and a garden in the west -----------------------------------------------------------------
  for (let z = 7; z <= 13; z++) for (let x = 17; x <= 30; x++) if (dice(x, 3, z) < 0.13 && !(Math.abs(z - 10) < 1)) { const h = 6 + Math.floor(dice(x, 4, z) * 5); o.box(x, 1, z, x, h, z, 'bamboo_block'); o.set(x, h + 1, z, 'persistent_jungle_leaves'); } o.box(17, 0, 6, 30, 0, 13, mix('podzol', 3, 'moss_block', 3, 'grass_block', 2));
  for (let z = -13; z <= -6; z++) for (let x = 19; x <= 30; x++) if (dice(x, 5, z) < 0.15) { const h = 5 + Math.floor(dice(x, 6, z) * 5); o.box(x, 1, z, x, h, z, 'bamboo_block'); o.set(x, h + 1, z, 'persistent_jungle_leaves'); } o.box(20, 0, -12, 30, 0, -6, mix('podzol', 3, 'moss_block', 3, 'grass_block', 2)); shaft(18, -10, 'north');
  o.posts([[19, -18, 2], [21, -17, 3], [23, -18, 4], [25, -17, 5], [22, -15, 5], [20, -13, 6], [16, -17, 4], [14, -18, 5]], 'ochre_froglight', 'bamboo_block');
  o.box(-30, 0, 6, -12, 0, 14, mix('grass_block', 4, 'moss_block', 4)); shaft(-19, 10, 'south'); o.box(-29, 1, 7, -22, 1, 12, 'spruce_planks'); for (const x of [-29, -22]) for (const z of [7, 12]) o.box(x, 2, z, x, 4, z, 'stripped_dark_oak_log'); o.box(-29, 5, 7, -22, 5, 12, 'spruce_planks'); eaves(-30, 6, -21, 13, 5); o.box(-26, 2, 9, -25, 2, 10, 'stripped_spruce_log'); o.set(-26, 4, 9, 'ochre_froglight'); for (const z of [9, 10]) o.stair(-21, 1, z, 'spruce', 'west'); o.posts([[-20, 7, 2], [-18, 7, 3], [-18, 13, 2], [-16, 12, 4], [-14, 10, 5], [-15, 7, 5]], 'mossy_cobblestone', 'mossy_cobblestone');
  for (const [x, z] of [[-13, 13], [-29, -15], [-19, -18]]) o.tree(x, 1, z, 'cherry', 6, 3); o.box(-30, 1, -12, -22, 4, -7, (x, h, z) => (x === -30 || x === -22 || z === -12 || z === -7 ? ((z === -12 || z === -7) && Math.abs(x + 26) < 2 && h < 4 || (x === -22 && z > -11 && z < -8 && h < 4) ? 'air' : h === 4 ? 'dark_oak_planks' : 'stripped_mangrove_log') : h === 4 ? 'dark_oak_planks' : null)); eaves(-31 + 1, -13, -21, -6, 4, 'dark_prismarine'); o.box(-29, 5, -12, -22, 5, -7, (x, _h, z) => (x === -25 && z === -9 ? 'gold_block' : null)); shaft(-26, -10, 'north'); // a shrine, the steps come up in it
  o.posts([[-20, -8, 2], [-19, -10, 3], [-20, -12, 4]], 'stone_bricks', 'stone_bricks');
  // --- Gates and lines of lanterns: from roof to roof by whoever can jump ----------------------------------------------------------------------
  for (const z of [-18, 20]) { for (const x of [-4, 4]) o.box(x, 1, z, x, 7, z, red); o.box(-6, 8, z, 6, 8, z, 'blackstone'); o.box(-4, 6, z, 4, 6, z, red); o.set(0, 7, z, 'gold_block'); } o.posts([[-7, 20, 7], [-8, 17, 6], [6, 17, 7], [8, 19, 6]], 'ochre_froglight', 'spruce_fence'); o.ladder(4, 21, 'south', 1, 6);
  o.posts([[12, -8, 2], [13, -10, 3], [11, -11, 4], [9, -11, 5], [-11, -8, 2], [-12, -10, 3], [-10, -11, 4], [-8, -12, 5], [-5, -12, 6], [5, -12, 6], [2, -13, 7], [-2, -13, 7], [-6, -16, 8], [6, -16, 8], [11, 8, 2], [13, 9, 3], [11, 11, 4], [9, 12, 5], [-10, 11, 4], [-8, 12, 5], [-5, 13, 6], [5, 13, 6], [1, 13, 7], [-2, 14, 7], [12, 14, 5], [13, 16, 6]], 'ochre_froglight', 'spruce_fence');
  for (const [x, z] of [[-5, -28], [5, -22], [-19, -14], [-8, 28], [8, 24], [-7, 17], [20, 15], [-26, 16], [9, -18]]) { o.set(x, 1, z, 'barrel'); o.set(x, 2, z, 'lantern'); }
  for (const [x, z] of [[-6, -18], [6, -18], [-20, -15], [18, -19], [-4, 13], [4, 13], [-20, 17], [9, 16], [-9, -6], [9, -6], [-10, 6], [10, 6], [-5, 28], [6, 27]]) { o.box(x, 1, z, x, 3, z, 'stripped_mangrove_log'); o.set(x, 4, z, 'ochre_froglight'); }
  // --- The rest of the town, with lights in its windows --------------------------------------------------------------------------------------------
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const z = -30 + i * 13, h = 8 + Math.floor(dice(i, s, 3) * 5), x0 = s < 0 ? -43 : 33; o.walls(x0, 0, z, x0 + 10, h - 1, z + 10, (x, y, q) => (y % 4 === 2 && (x + q + 90) % 4 === 0 ? 'ochre_froglight' : (x + q + 90) % 4 === 2 ? 'stripped_dark_oak_log' : 'white_terracotta')); o.gable(x0, z, x0 + 10, z + 10, h, i % 2 ? 'x' : 'z', i % 2 ? 'dark_prismarine' : 'deepslate_tile', i % 2 ? 'dark_prismarine' : 'deepslate_tiles', 'white_terracotta', 1); }
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const x = s * 52, r = 5 - k, h = k * 6; o.walls(x - r, h, -2 - r, x + r, h + 5, -2 + r, (_x, y) => (y % 6 === 3 ? 'ochre_froglight' : red)); o.box(x - r - 2, h + 5, -4 - r, x + r + 2, h + 5, r, 'deepslate_tiles'); }
}
