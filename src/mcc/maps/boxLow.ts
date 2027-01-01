import { type Canvas, dice, hills, mix, type Paint } from './Canvas';
import { Box } from './boxArena';

const far = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(z));

/** Sakura: a garden on a river. The wool lies under a great gate one can climb, tea houses of two floors stand on the banks, and hills with cherry trees behind them. */
export function drawSakura(c: Canvas): void {
  c.biome = () => 'cherry_grove';
  const b = new Box(c), way = mix('polished_andesite', 5, 'andesite', 2, 'smooth_stone', 2), red = 'mangrove_planks', wall: Paint = (x, h, z) => (h % 4 === 0 || (x + z + 90) % 3 === 0 ? 'stripped_dark_oak_log' : 'white_terracotta');
  b.base({
    floor: 'grass_block', under: (_x, h) => (h > -3 ? 'dirt' : 'stone'), up: 3,
    room: { wall: 'white_terracotta', floor: way, roof: 'dark_oak_planks', pillar: 'dark_oak_log', shelf: 'cherry', sign: 'cherry', light: 'ochre_froglight' },
  });
  // The river from side to side, and stones in it.
  b.box(-20, -4, -6, 20, -4, 6, mix('gravel', 4, 'sand', 2, 'stone', 1)); b.box(-20, -3, -6, 20, 0, 6, (x, h, z) => (Math.abs(z) + (hills(x, z, 5, 4) - 0.5) * 2 > 6.3 ? null : h < -2 ? 'water' : 'air')); for (const s of [-1, 1]) for (const x of [-16, -9, 8, 15]) b.stair(x, 0, s * 6, 'stone_brick', s > 0 ? 'south' : 'north');
  for (const [x, z] of [[9, 3], [-10, 2], [14, -2], [17, 3], [-17, -1], [6, -5]]) { b.box(x, -3, z, x + 1, -2, z + 1, 'mossy_cobblestone'); b.set(x, -1, z, dice(x, 1, z) < 0.5 ? 'moss_carpet' : 'short_grass'); } for (const [x, z] of [[11, 0], [-12, 4], [5, 5], [-15, 2]]) b.set(x, -2, z, 'lily_pad');
  b.flight(18, -4, 4, 'south', 4, 'stone_brick', { wide: 2, under: 'stone_bricks' }); b.flight(-13, -4, 4, 'south', 4, 'stone_brick', { wide: 2, under: 'stone_bricks' });
  // The island in the middle, and a gate of two floors over it: the upper one has a hole, right over the wool.
  b.box(-6, -4, -6, 6, 0, 6, (x, h, z) => (Math.abs(x) + Math.abs(z) > 10 ? null : h === 0 ? way(x, h, z) : 'stone_bricks')); b.box(-3, -3, -6, -2, -1, 6, 'air'); b.box(2, -3, -6, 3, -1, 6, 'air'); // (and one can wade through below)
  b.wool(0, 'stripped_cherry_log', 'stone_bricks', 'cherry');
  for (const [x, z] of [[5, 5], [-5, 5]]) b.box(x, 1, z, x, 12, z, red); b.box(-6, 6, -6, 6, 6, 6, (x, _h, z) => (far(x, z) < 3 ? null : far(x, z) === 6 ? 'dark_oak_planks' : 'cherry_planks')); for (let i = -6; i <= 6; i += 2) { b.set(i, 7, 6, 'dark_oak_fence'); b.set(6, 7, i, 'dark_oak_fence'); b.set(-6, 7, i, 'dark_oak_fence'); } b.box(-1, 7, 6, 1, 7, 6, 'air'); b.box(6, 7, -1, 6, 7, 1, 'air'); b.box(-6, 7, -1, -6, 7, 1, 'air');
  for (let i = 0; i < 4; i++) { const r = 8 - i * 2; for (let k = -r; k <= r; k++) { b.stair(k, 11 + i, r, 'dark_prismarine', 'north'); if (Math.abs(k) < r) { b.stair(r, 11 + i, k, 'dark_prismarine', 'west'); } } b.box(-r + 1, 11 + i, -r + 1, r - 1, 11 + i, r - 1, i < 1 ? (x, _h, z) => (far(x, z) > 5 ? 'dark_prismarine' : null) : (x, _h, z) => (far(x, z) > r - 2 ? 'dark_prismarine' : null)); } b.box(-1, 15, -1, 1, 15, 1, 'gold_block'); for (const x of [-4, 4]) b.set(x, 10, 4, 'ochre_froglight');
  // Bridges to it, and the way up to its floor over the roofs of the bridge houses.
  b.box(-1, 0, 5, 1, 0, 8, 'cherry_planks'); for (const s of [-1, 1]) { b.set(s * 2, 1, 6, 'dark_oak_fence'); b.set(s * 2, 1, 7, 'dark_oak_fence'); b.set(s * 2, 1, 8, red); b.set(s * 2, 2, 8, 'lantern'); } b.box(7, 0, -1, 20, 0, 1, (x) => (x < 20 ? 'cherry_planks' : null)); b.box(-20, 0, -1, -7, 0, 1, 'cherry_planks'); for (const x of [9, 13, 17]) { b.set(x, 1, 1, 'dark_oak_fence'); b.set(-x, 1, 1, 'dark_oak_fence'); }
  b.flight(-1, 0, 13, 'north', 6, 'cherry', { wide: 3, under: 'dark_oak_planks' }); b.box(-1, 6, 7, 1, 6, 7, 'cherry_planks'); b.box(-1, 1, 7, 1, 3, 11, 'air'); b.box(-1, 5, 8, 1, 5, 8, 'dark_oak_planks'); b.box(-1, 1, 12, 1, 1, 13, 'dark_oak_planks'); b.flight(-1, 0, 13, 'north', 6, 'cherry', { wide: 3 });
  // From the terrace of the room down to the garden.
  b.box(-13, 1, 21, 13, 3, 25, (x, h, z) => (h === 3 ? way(x, h, z) : (x + z) % 4 === 0 ? 'chiseled_stone_bricks' : 'stone_bricks')); b.flight(-3, 0, 18, 'south', 3, 'stone_brick', { wide: 7, under: 'stone_bricks' }); for (const s of [-1, 1]) { b.flight(s * 16, 0, 22, s > 0 ? 'west' : 'east', 3, 'stone_brick', { wide: 3, under: 'stone_bricks' }); for (const x of [5, 8, 11]) b.set(s * x, 4, 21, 'stone_brick_wall'); b.set(s * 4, 4, 21, 'stone_bricks'); b.set(s * 4, 5, 21, 'lantern'); }
  // East of it a tea house of two floors with a balcony on the river; west a hill with a grotto through it.
  const top = b.house({ at: [8, 8, 18, 16], floors: 2, wall, post: 'dark_oak_log', floor: 'cherry_planks', trim: 'dark_oak_planks', open: 2, kind: 'cherry', up: [[9, 15, 'east']], doors: [['south', 12], ['south', 13], ['west', 11], ['west', 12], ['north', 12], ['north', 13], ['east', 11], ['north', 12, 1], ['north', 13, 1], ['west', 10, 1], ['west', 11, 1]] });
  b.gable(8, 8, 18, 16, top, 'x', 'dark_prismarine', 'dark_prismarine', 'white_terracotta'); b.box(8, 4, 5, 18, 4, 7, 'cherry_planks'); for (const x of [8, 13, 18]) b.box(x, 0, 5, x, 3, 5, red); for (const x of [8, 9, 15, 16, 18]) b.set(x, 5, 5, 'dark_oak_fence'); b.box(2, 6, 9, 7, 6, 10, 'cherry_planks'); b.flight(6, 4, 9, 'west', 2, 'cherry', { wide: 2 }); b.box(7, 4, 9, 7, 4, 11, 'cherry_planks'); b.box(3, 1, 10, 3, 5, 10, red); b.set(13, 3, 12, 'ochre_froglight'); b.box(6, 6, 9, 7, 6, 10, 'air'); b.flight(6, 4, 9, 'west', 2, 'cherry', { wide: 2 });
  const H = (x: number, z: number) => Math.max(0, Math.min(6, Math.round(8.2 - Math.hypot((x + 14) * 0.95, z - 13)))); b.box(-20, 1, 6, -5, 6, 20, (x, h, z) => (h > H(x, z) ? null : h === H(x, z) ? 'grass_block' : h < H(x, z) - 2 ? 'stone' : 'dirt'));
  b.box(-20, 1, 12, -5, 3, 14, (x, _h, z) => (H(x, z) > 3 || H(x, z) > 0 && _h <= H(x, z) ? 'air' : null)); b.box(-15, 1, 6, -13, 3, 14, 'air'); b.box(-17, 4, 11, -11, 4, 15, 'dirt'); b.set(-14, 4, 13, 'ochre_froglight'); b.tree(-14, 6, 14, 'cherry', 6, 3.6); b.box(-17, 7, 9, -12, 7, 9, 'persistent_flowering_azalea_leaves');
  for (const [x, z, h] of [[5, 17, 7], [-6, 8, 6], [19, 19, 7]]) b.tree(x, 1, z, 'cherry', h, 3.4); b.box(4, 1, 13, 5, 2, 13, 'persistent_azalea_leaves'); b.box(-8, 1, 17, -5, 2, 17, 'persistent_flowering_azalea_leaves'); b.box(-3, 1, 15, -3, 1, 15, 'stone_brick_wall'); b.set(-3, 2, 15, 'lantern'); b.set(3, 1, 15, 'stone_brick_wall'); b.set(3, 2, 15, 'lantern');
  b.set(19, 1, 3, 'chiseled_stone_bricks'); b.t.mark('potion', 19, 66, 3); b.box(18, 0, 2, 20, 0, 4, 'stone_bricks'); b.box(18, 1, 1, 20, 3, 1, 'air'); b.box(18, 0, 1, 20, 0, 1, 'cherry_planks');
  // Behind it all: slopes with more trees, and a mountain.
  b.cliffs(mix('stone', 4, 'calcite', 1), 'grass_block', 3, 12, 11, 7); for (const [x, z] of [[26, 16], [-26, 4], [27, -4], [-27, 22], [15, 39], [-16, 38], [28, 28]]) b.tree(x, 8, z, 'cherry', 9, 4.6);
  for (const s of [-1, 1]) { b.box(s * 21, -4, -5, s * 30, -3, 5, 'water'); b.box(s * 21, -2, -4, s * 30, 9, 4, (x, h) => (h < (Math.abs(x) - 20) * 0.9 ? 'water' : 'air')); }
  b.scatter(-20, 7, 20, 20, 1, 4, ['pink_petals', 'pink_petals_east_2', 'pink_petals_east_3', 'short_grass']); b.scatter(-20, 7, 20, 20, 6, 4, ['pink_petals', 'pink_petals_east_2']);
  b.seal();
}

/** Icecap: the wool on top of a glacier, a cave of blue ice through it, towers of ice to shoot from, and slides down both sides. */
export function drawIcecap(c: Canvas): void {
  c.biome = () => 'snowy_plains';
  const b = new Box(c), ice = mix('packed_ice', 5, 'blue_ice', 2, 'snow_block', 1), W: Paint = (x, h, z) => ((x + z + h) % 5 === 0 ? 'packed_ice' : 'snow_bricks');
  b.base({
    floor: mix('snow_block', 7, 'packed_ice', 1), under: (_x, h) => (h > -3 ? 'packed_ice' : 'stone'),
    room: { wall: W, floor: 'packed_ice_bricks', roof: 'snow_block', pillar: 'packed_ice', shelf: 'spruce', sign: 'spruce', light: 'sea_lantern' },
  });
  // The glacier: higher towards the middle, a step at a time, hollow underneath.
  const H = (x: number, z: number): number => Math.max(0, Math.min(6, Math.round(10.4 - Math.hypot(x * 0.8, z * 0.88) + (hills(x, z, 5, 9) - 0.5) * 1.6)));
  for (let z = 0; z <= 16; z++) for (let x = -17; x <= 17; x++) { if (z === 0 && x < 0) continue; const h = H(x, z); if (h) b.box(x, 1, z, x, h, z, (_x, y) => (y === h ? 'snow_block' : ice(x, y, z))); }
  b.box(-5, 6, -5, 5, 6, 5, 'snow_block'); b.wool(6, 'packed_ice_bricks', 'packed_ice', 'packed_ice_brick'); b.box(-5, 7, -5, 5, 7, 5, (x, _h, z) => (Math.abs(x) === 5 && Math.abs(z) > 2 && Math.abs(z) < 5 ? 'packed_ice' : null)); for (const [x, z] of [[5, 5], [-5, 5]]) { b.box(x, 7, z, x, 9, z, 'blue_ice'); b.set(x, 10, z, 'sea_lantern'); }
  // The cave: in on all four sides, a hall under the wool, and a deep cleft with a bridge.
  b.box(-6, 1, -5, 6, 4, 5, (x, h, z) => (Math.hypot(x, z * 1.15) > 6.2 - Math.max(0, h - 3) ? null : 'air')); b.box(-1, 1, 0, 1, 3, 16, 'air'); b.box(0, 1, -1, 17, 3, 1, 'air'); b.box(-17, 1, -1, 0, 3, 1, 'air'); b.box(-5, 5, -5, 5, 5, 5, 'packed_ice'); b.disc(0, 0, 0, 5, 'blue_ice'); for (const [x, z] of [[4, 3], [-4, 3], [1, 9], [9, 1], [-9, 1]]) b.set(x, 4, z, 'sea_lantern'); for (const [x, z] of [[3, 2], [-2, 3], [-4, 0]]) { b.box(x, 1, z, x, 2 + (x & 1), z, 'blue_ice'); } b.box(3, 4, -2, 3, 4, -2, 'blue_ice');
  b.box(-5, 1, 12, -4, 1, 12, 'snow_block');
  // Slides of blue ice, from the top to the side.
  for (let i = 5; i <= 15; i++) for (const w of [2, 3]) { const h = H(i, w); if (h) b.set(i, h, w, 'blue_ice'); const g = H(-w - 4, i); if (g) b.set(-w - 4, g, i, 'blue_ice'); }
  // A tower of ice at each corner, a wall walk between tower and room, and a tunnel under that.
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? 13 : -19; b.house({ at: [x0, 15, x0 + 6, 21], floors: 2, tall: 3, wall: W, post: 'packed_ice', floor: 'packed_ice_bricks', open: 1, kind: 'snow_brick', up: [[x0 + 1, 20, 'north'], [x0 + 5, 16, 'south']], doors: [['south', x0 + 3], ['north', x0 + 3], [s > 0 ? 'west' : 'east', 18], ['north', x0 + 3, 1]], lid: 'packed_ice' });
    b.walls(x0, 9, 15, x0 + 6, 9, 21, (x, _h, z) => ((x + z) % 2 ? 'snow_bricks' : null)); b.box(s * 12, 4, 17, s * 7, 4, 19, (x) => (Math.abs(x) === 9 ? null : 'snow_bricks')); b.box(s * 13, 5, 18, s * 13, 6, 18, 'air'); b.box(s * 7, 1, 18, s * 7, 3, 18, 'packed_ice'); b.box(s * 11, 1, 17, s * 11, 3, 17, 'packed_ice'); b.set(x0 + 3, 4, 18, 'sea_lantern'); b.flight(s * 6, 0, 17, s > 0 ? 'east' : 'west', 1, 'snow_brick', { wide: 3 });
  }
  b.box(-6, 1, 17, -4, 3, 19, 'air'); b.flight(-3, 0, 17, 'west', 4, 'snow_brick', { wide: 3, under: 'packed_ice' }); b.box(4, 1, 17, 6, 3, 19, 'air'); b.flight(3, 0, 17, 'east', 4, 'snow_brick', { wide: 3, under: 'packed_ice' });
  // A frozen lake in the west, an igloo in the east, fences of snow.
  b.disc(-15, 0, 8, 4, (x, _h, z) => (dice(x, 1, z) < 0.2 ? 'packed_ice' : 'blue_ice')); b.ball(16, 0, 10, 3.6, (_x, h) => (h > 0 ? 'snow_block' : null)); b.ball(16, 0, 10, 2.5, (_x, h) => (h > 0 ? 'air' : null)); b.box(16, 1, 6, 16, 2, 14, 'air'); b.box(12, 1, 10, 20, 2, 10, 'air'); b.box(-3, 1, 21, 3, 2, 21, 'snow_bricks'); b.box(-9, 1, 22, -7, 2, 22, 'snow_bricks'); b.box(7, 1, 22, 9, 2, 22, 'snow_bricks'); b.box(0, 1, 21, 0, 2, 21, 'air'); for (const [x, z] of [[-18, 24], [18, 24]]) { b.box(x, 1, z, x, 5, z, 'spruce_log'); for (const [h, r] of [[3, 2.4], [5, 1.6], [7, 0.8]]) b.disc(x, h, z, r, 'persistent_spruce_leaves'); }
  b.set(16, 0, 10, 'sea_lantern'); b.t.mark('potion', 16, 65, 10);
  b.cliffs(mix('packed_ice', 3, 'stone', 4, 'blue_ice', 1), 'snow_block', 6, 20, 13, 12); for (const [x, z, h] of [[27, 6, 16], [-26, 14, 18], [26, -18, 15], [-28, -10, 17]]) for (let i = 0; i < h; i++) b.disc(x, 8 + i, z, Math.max(0, 3 - i * 3 / h), 'blue_ice');
  b.seal();
}

/** Sunken: a temple at the bottom of the sea, under a dome of glass. Three floors: the pit with the wool, the halls round it, and the walks above. */
export function drawSunken(c: Canvas): void {
  c.biome = () => 'warm_ocean';
  const b = new Box(c), P = mix('prismarine_bricks', 6, 'prismarine', 3), D = 'dark_prismarine', sandy = mix('sand', 5, 'prismarine', 2, 'gravel', 1);
  b.base({
    floor: (x, _h, z) => ((x + 100) % 5 === 0 || (z + 100) % 5 === 0 ? D : P(x, 0, z)), under: 'prismarine', high: 11, trim: D,
    wall: (x, h, z) => { const k = (x + z + 204) % 6; return k === 0 ? D : h < 2 || h === 11 ? P(x, h, z) : k === 3 && h === 6 ? 'sea_lantern' : 'light_blue_stained_glass'; },
    room: { wall: P, floor: P, roof: D, pillar: D, shelf: 'warped', sign: 'warped', light: 'sea_lantern' },
  });
  // The pit: seven down in two steps, with the wool at the bottom.
  b.box(-13, -4, -13, 13, 0, 13, 'air'); b.box(-13, -4, -13, 13, -4, 13, P); b.walls(-14, -3, -14, 14, 0, 14, (x, h, z) => (h === 0 ? D : (x + z) % 4 === 0 ? D : P(x, h, z))); b.box(-8, -7, -8, 8, -3, 8, 'air'); b.box(-8, -7, -8, 8, -7, 8, (x, _h, z) => ((Math.abs(x) === 6 || Math.abs(z) === 6) ? D : sandy(x, 0, z))); b.walls(-9, -6, -9, 9, -4, 9, (x, h, z) => (h === -4 ? D : P(x, h, z)));
  b.wool(-7, 'sea_lantern', D, 'dark_prismarine');
  b.flight(-2, -7, 6, 'south', 3, 'prismarine_brick', { wide: 5, under: P }); b.flight(6, -7, -2, 'east', 3, 'prismarine_brick', { wide: 5, under: P }); b.flight(-10, -4, 10, 'south', 4, 'prismarine_brick', { wide: 4, under: P }); b.flight(7, -4, 10, 'south', 4, 'prismarine_brick', { wide: 4, under: P }); b.flight(10, -4, 4, 'east', 4, 'prismarine_brick', { wide: 3, under: P });
  for (const [x, z] of [[-4, 11], [4, 11], [11, 0], [-11, 5], [12, 9]]) { b.box(x, -3, z, x, 5, z, (_x, h) => (h === -3 || h === 5 ? D : 'prismarine_bricks')); } for (const [x, z, k] of [[-6, 6, 'tube'], [6, 7, 'brain'], [7, 3, 'fire'], [-7, 2, 'bubble'], [3, 7, 'horn']] as const) { b.box(x, -6, z, x, -5, z, `${k}_coral_block`); b.set(x, -4, z, 'sea_lantern'); }
  // The halls at the height of the rooms: a colonnade right and left, with a cellar that leads down into the pit.
  for (const s of [-1, 1]) { b.box(s * 15, 6, -18, s * 20, 6, 18, (x, _h, z) => (Math.abs(x) === 15 ? D : P(x, 6, z))); for (const z of [1, 7, 13, 18]) { b.box(s * 15, 1, z, s * 15, 5, z, 'prismarine_bricks'); b.set(s * 15, 7, z, 'prismarine_wall'); b.set(s * 15, 7, z - 1, 'prismarine_wall'); } b.set(s * 18, 6, 4, 'sea_lantern'); b.set(s * 18, 6, 12, 'sea_lantern'); b.flight(s > 0 ? 18 : -20, 0, 24, 'north', 6, 'prismarine_brick', { wide: 3, under: P }); }
  b.box(14, -5, 5, 20, -1, 9, 'prismarine'); b.box(14, -3, 6, 19, -1, 8, 'air'); b.box(14, -4, 6, 19, -4, 8, D); b.box(17, -3, 6, 19, -1, 8, 'air'); b.box(17, -5, 9, 20, -1, 17, 'prismarine'); b.flight(17, -4, 9, 'south', 4, 'prismarine_brick', { wide: 3, under: P }); b.set(16, -1, 7, 'sea_lantern');
  // The walks above: round the pit and over it, broken where the roof came down.
  b.box(-3, 6, 9, 3, 6, 18, (x, _h, z) => (dice(x, 6, z) < 0.05 ? null : P(x, 6, z))); b.box(-14, 6, 15, 14, 6, 18, (x, _h, z) => (Math.abs(x) > 3 && dice(x, 5, z) < 0.04 ? null : P(x, 6, z))); b.box(4, 6, 9, 14, 6, 10, (x) => (x === 9 ? null : D)); b.box(-3, 6, 3, -2, 6, 9, D); b.box(2, 6, 3, 3, 6, 9, D); for (const [x, z] of [[-3, 18], [3, 18], [-9, 18], [9, 18]]) b.box(x, 1, z, x, 5, z, 'prismarine_bricks'); for (const x of [-3, 3]) for (const z of [11, 14]) b.set(x, 7, z, 'prismarine_wall');
  // What has fallen: a column, a head of stone, sand that has drifted in.
  b.box(-12, 1, 20, -6, 1, 20, 'prismarine_bricks'); b.box(-12, 2, 20, -10, 2, 20, 'prismarine_bricks'); b.box(6, 1, 20, 10, 2, 20, P); b.box(-1, 1, 21, 1, 2, 21, D); b.box(-10, -3, 4, -9, -2, 5, 'prismarine_bricks'); b.ball(11, 0, 22, 2.2, (_x, h) => (h > 0 && h < 3 ? 'sand' : null)); b.ball(-16, 0, 11, 2.6, (_x, h) => (h > 0 && h < 3 ? 'sand' : null)); b.box(8, -3, -11, 9, -2, -11, P);
  b.set(18, 1, 2, 'sea_lantern'); b.t.mark('potion', 18, 66, 2);
  // The dome, and the sea outside with its reefs.
  for (let z = -27; z <= 27; z++) for (let x = -21; x <= 21; x++) { const h = 12 + Math.round(6 * Math.sqrt(Math.max(0, 1 - (x / 23) ** 2))); b.c.set(x, 64 + h, z, z % 6 === 0 || x % 7 === 0 ? 'dark_prismarine' : 'light_blue_stained_glass'); if (Math.abs(z) === 27) for (let k = 12; k < h; k++) b.c.set(x, 64 + k, z, 'light_blue_stained_glass'); }
  for (let z = -40; z <= 40; z++) for (let x = -34; x <= 34; x++) { if (Math.abs(x) < 23 && Math.abs(z) < (Math.abs(x) < 9 ? 37 : 29)) continue; const edge = Math.abs(x) === 34 || Math.abs(z) === 40, g = -5 + Math.round(hills(x, z, 6, 5) * 5); b.c.box(x, 64 - 8, z, x, 64 + g, z, 'sand'); b.c.box(x, 64 + g + 1, z, x, 64 + 20, z, edge ? 'blue_stained_glass' : 'water'); const k = dice(x, 1, z, 77); if (!edge && k < 0.06) b.c.box(x, 64 + g + 1, z, x, 64 + g + 1 + Math.floor(k * 60), z, `${['tube', 'brain', 'bubble', 'fire', 'horn'][Math.floor(k * 1000) % 5]}_coral_block`); else if (!edge && k < 0.07) b.c.set(x, 64 + g, z, 'sea_lantern'); }
  b.seal(12);
}
