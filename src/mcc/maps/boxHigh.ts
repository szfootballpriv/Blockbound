import { type Canvas, dice, mix, type Paint } from './Canvas';
import { Box } from './boxArena';

const far = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(z));

/** Crossfire: a hall of quartz and copper. The wool lies in a basin, galleries look down on it, a bridge of glass goes over it, and passages lead in from below. */
export function drawCrossfire(c: Canvas): void {
  c.biome = () => 'warm_ocean';
  const b = new Box(c), tiles: Paint = (x, _h, z) => ((x + z) & 1 ? 'smooth_quartz' : 'quartz_bricks'), copper = mix('waxed_cut_copper', 5, 'waxed_exposed_cut_copper', 2), green = mix('waxed_oxidized_cut_copper', 4, 'waxed_weathered_cut_copper', 2), Q = 'quartz_bricks';
  b.base({
    floor: tiles, under: 'smooth_stone', high: 12, trim: 'waxed_cut_copper',
    wall: (x, h, z) => { const k = (x + z + 200) % 8; return k === 0 || k === 4 ? 'quartz_pillar' : h > 5 && h < 11 && k !== 1 && k !== 7 ? 'light_blue_stained_glass' : h === 5 || h === 11 ? 'waxed_cut_copper' : Q; },
    room: { wall: Q, floor: tiles, roof: 'smooth_quartz', pillar: 'quartz_pillar', shelf: 'birch', sign: 'birch', light: 'sea_lantern' },
  });
  b.box(-1, 0, 5, 1, 0, 25, (x, _h, z) => (x === 0 ? 'TEAM_terracotta' : z % 4 === 0 ? 'sea_lantern' : 'smooth_quartz'));
  // The basin, four deep, with broad steps on all four sides and gardens in its corners.
  b.box(-12, -5, -13, 12, -5, 13, (x, _h, z) => (Math.abs(Math.hypot(x, z) - 9) < 0.6 ? 'waxed_cut_copper' : tiles(x, 0, z))); b.box(-12, -4, -13, 12, 0, 13, 'air'); b.walls(-13, -4, -14, 13, 0, 14, (x, h, z) => (h === 0 ? 'waxed_cut_copper' : (x + z) % 4 === 0 ? 'quartz_pillar' : Q));
  b.flight(-4, -5, 9, 'south', 5, 'smooth_quartz', { wide: 9, under: Q }); b.flight(8, -5, -3, 'east', 5, 'smooth_quartz', { wide: 7, under: Q });
  for (const s of [-1, 1]) { b.box(s * 8, -4, 8, s * 11, -4, 12, Q); b.box(s * 9, -4, 9, s * 11, -4, 12, 'moss_block'); b.tree(s * 10, -3, 11, 'cherry', 5, 2.6); b.set(s * 9, -3, 9, 'flowering_azalea'); b.box(s * 7, -4, 5, s * 8, -2, 5, 'waxed_chiseled_copper'); b.set(s * 6, -4, 7, Q); }
  b.wool(-5, 'waxed_chiseled_copper', 'smooth_quartz', 'waxed_cut_copper');
  // Passages from behind the hall into the corners of the basin.
  for (const s of [-1, 1]) { b.box(s * 13, -6, 7, s * 19, -1, 23, (x, h, z) => (h === -5 ? 'polished_andesite' : h === -1 && (z + x) % 5 === 0 ? 'sea_lantern' : Q)); b.box(s * 15, -4, 8, s * 17, -2, 22, 'air'); b.box(s * 13, -4, 8, s * 15, -2, 10, 'air'); b.box(s * 12, -4, 8, s * 12, -2, 10, 'air'); b.box(s * 12, -4, 8, s * 9, -3, 8, 'air'); }
  b.flight(15, -5, 18, 'south', 5, 'smooth_quartz', { wide: 3, under: Q }); b.flight(-17, -5, 18, 'south', 5, 'smooth_quartz', { wide: 3, under: Q }); b.box(-20, 0, 7, -18, 0, 17, tiles);
  // Galleries along both sides, five up, and what goes over the basin from one to the other.
  for (const s of [-1, 1]) {
    b.box(s * 15, 5, 0, s * 20, 5, 17, copper); for (let z = 1; z <= 17; z += 4) { b.box(s * 15, 1, z, s * 15, 4, z, 'quartz_pillar'); b.set(s * 15, 6, z, 'waxed_chiseled_copper'); b.set(s * 15, 6, z + 1, 'waxed_copper_grate'); } b.box(s * 18, 4, 4, s * 18, 4, 4, 'sea_lantern'); b.box(s * 18, 4, 12, s * 18, 4, 12, 'sea_lantern');
    b.flight(s > 0 ? 18 : -20, 0, 22, 'north', 5, 'waxed_cut_copper', { wide: 3, under: Q }); b.box(s * 15, 5, 13, s * 13, 5, 17, green); b.box(s * 13, 1, 15, s * 13, 4, 15, 'quartz_pillar');
  }
  b.box(3, 5, -1, 20, 5, 1, (x, _h, z) => (z === 0 && x < 15 ? 'glass' : 'waxed_cut_copper')); b.box(-20, 5, -1, -3, 5, 1, (x, _h, z) => (z === 0 && x > -15 ? 'glass' : 'waxed_cut_copper')); b.box(-3, 5, -3, 3, 5, 3, (x, _h, z) => (far(x, z) === 3 ? 'waxed_cut_copper' : 'air'));
  for (const s of [-1, 1]) for (const x of [7, 11]) b.set(s * x, 6, 1, 'waxed_copper_grate');
  // In front of the room: a screen with two gaps, statues, benches.
  b.box(-10, 1, 20, -4, 3, 20, Q); b.box(4, 1, 20, 10, 3, 20, Q); b.box(-10, 4, 20, -4, 4, 20, 'smooth_quartz_slab'); b.box(4, 4, 20, 10, 4, 20, 'smooth_quartz_slab'); b.box(-2, 1, 17, 2, 1, 17, 'chiseled_quartz_block');
  for (const [x, z] of [[-8, 16], [8, 16]]) { b.box(x - 1, 1, z - 1, x + 1, 1, z + 1, Q); b.box(x, 2, z, x, 3, z, 'waxed_oxidized_copper'); b.set(x, 4, z, 'waxed_copper_bulb'); }
  b.set(17, 1, 1, 'waxed_chiseled_copper'); b.t.mark('potion', 17, 66, 1);
  // A roof of ribs, the sea outside.
  for (let z = -24; z <= 24; z += 8) for (let x = -21; x <= 21; x++) b.c.set(x, 64 + 13 + Math.round(5 * Math.cos(x / 21 * 1.5)), z, 'waxed_copper_grate'); for (let z = -26; z <= 26; z++) b.c.set(0, 64 + 18, z, 'waxed_cut_copper');
  b.box(-52, -4, -44, -23, -3, 44, 'water'); b.box(23, -4, -44, 52, -3, 44, 'water'); b.box(-52, -5, -44, 52, -5, 44, (x) => (Math.abs(x) > 22 ? 'sand' : null));
  for (const [x, z, r] of [[36, 8, 7], [-40, 20, 6], [42, -20, 8]]) { b.disc(x, -3, z, r, 'quartz_bricks'); b.disc(x, 0, z, r - 2, 'smooth_quartz'); b.box(x - 2, -3, z - 2, x + 2, 12, z + 2, (u, h, v) => (Math.abs(u - x) === 2 && Math.abs(v - z) === 2 ? 'quartz_pillar' : h % 5 === 0 ? 'waxed_cut_copper' : Math.abs(u - x) === 2 || Math.abs(v - z) === 2 ? 'light_blue_stained_glass' : null)); for (let i = 0; i < 4; i++) b.disc(x, 13 + i, z, 3.6 - i, 'waxed_oxidized_cut_copper'); }
  b.seal();
}

/** Overgrown: a stepped temple in the jungle with the wool on top, tunnels under it, a cliff path on one side and a gorge on the other. */
export function drawOvergrown(c: Canvas): void {
  c.biome = () => 'jungle';
  const b = new Box(c), old = mix('mossy_stone_bricks', 5, 'stone_bricks', 4, 'cracked_stone_bricks', 3), rock = mix('stone', 5, 'andesite', 2, 'mossy_cobblestone', 3), leaf = 'persistent_jungle_leaves';
  b.base({
    floor: (x, _h, z) => (Math.abs(x) < 2 && dice(x, 1, z) < 0.75 ? old(x, 0, z) : mix('grass_block', 6, 'moss_block', 4, 'podzol', 1)(x, 0, z)), under: (x, h, z) => (h > -3 ? 'dirt' : rock(x, h, z)),
    room: { wall: old, floor: old, roof: old, pillar: 'chiseled_stone_bricks', shelf: 'jungle', sign: 'jungle', light: 'shroomlight' },
  });
  // The temple: two tiers and the top, stairs on all four sides.
  for (const [r, h0, h1] of [[11, 1, 2], [8, 3, 4], [5, 5, 5]]) b.box(-r, h0, -r, r, h1, r, (x, h, z) => (h === h1 && far(x, z) === r ? 'chiseled_stone_bricks' : old(x, h, z)));
  for (const [x, z] of [[11, 11], [-11, 11], [8, 8], [-8, 8]]) { const h = Math.abs(x) === 11 ? 3 : 5; b.box(x, h, z, x, h + 1, z, 'mossy_cobblestone'); b.set(x, h + 2, z, 'shroomlight'); }
  b.flight(-2, 0, 14, 'north', 4, 'mossy_stone_brick', { wide: 5, under: old }); b.box(-2, 1, 9, 2, 4, 10, old); b.box(-2, 5, 8, 2, 8, 10, 'air'); b.flight(-2, 4, 6, 'north', 1, 'mossy_stone_brick', { wide: 5, under: old });
  b.flight(14, 0, -2, 'west', 4, 'mossy_stone_brick', { wide: 5, under: old }); b.box(9, 1, -2, 10, 4, 2, old); b.box(8, 5, -2, 10, 8, 2, 'air'); b.flight(6, 4, -2, 'west', 1, 'mossy_stone_brick', { wide: 5, under: old });
  b.wool(4, 'chiseled_stone_bricks', old, 'mossy_stone_brick');
  // Under it, from side to side: a passage for each half, and one between the two.
  b.box(4, 1, -11, 6, 3, 11, 'air'); b.box(-6, 1, -11, -4, 3, 11, 'air'); b.box(-4, 1, 4, 4, 3, 5, 'air'); b.box(4, 4, -8, 6, 4, 8, old); b.box(-6, 4, -8, -4, 4, 8, old); for (const z of [-6, 0, 6]) { b.set(5, 4, z, 'shroomlight'); b.set(-5, 4, z, 'shroomlight'); } b.box(4, 1, 0, 4, 1, 0, 'chiseled_stone_bricks'); b.flight(7, 0, 9, 'east', 2, 'mossy_stone_brick', { wide: 2, under: old });
  // West of the southern room: a path along the cliff on arches, six up, with a fallen trunk over to the temple.
  b.box(-20, 1, -6, -16, 6, 20, (x, h, z) => (h === 6 ? (dice(x, 2, z) < 0.3 ? 'moss_block' : old(x, h, z)) : x === -16 ? ((z + 60) % 6 < 2 || h === 5 ? old(x, h, z) : 'air') : x === -20 ? rock(x, h, z) : 'air')); b.flight(-20, 0, 25, 'north', 6, 'mossy_stone_brick', { wide: 3, under: old }); b.box(-20, 6, 18, -18, 6, 20, old);
  for (const z of [-5, 1, 7, 13]) { b.set(-16, 7, z, 'mossy_stone_brick_wall'); b.set(-16, 7, z + 1, 'mossy_stone_brick_wall'); } b.box(-16, 6, 4, -8, 6, 5, (x) => (x > -9 ? null : 'jungle_log')); b.box(-10, 5, 4, -9, 5, 5, 'jungle_log'); b.box(-8, 5, 4, -8, 6, 5, 'air'); b.flight(-12, 0, -7, 'west', 1, 'stone', {}); b.box(-20, 1, -7, -16, 6, -7, (x, h, z) => (h < 4 && x > -20 && x < -16 ? 'air' : old(x, h, z)));
  // East of it: a gorge, five deep, with a bridge of ropes and a cave that leads out under the temple.
  b.box(13, -6, 3, 20, 0, 22, (x, h, z) => (Math.abs(x - 16.5) + Math.max(0, h + 2) * -0.5 > 3.2 && h < -1 ? null : h === -6 ? mix('mud', 2, 'moss_block', 3, 'mossy_cobblestone', 2)(x, h, z) : 'air')); b.flight(14, -6, 16, 'south', 6, 'mossy_stone_brick', { wide: 4, under: old }); b.box(14, 0, 22, 17, 0, 25, old);
  b.box(10, -6, 5, 13, -1, 9, rock); b.box(8, -5, 6, 14, -3, 8, 'air'); b.box(8, -6, 6, 14, -6, 8, 'mossy_cobblestone'); b.flight(9, -6, 6, 'west', 6, 'mossy_stone_brick', { wide: 3, under: old }); b.box(4, 0, 6, 6, 0, 8, old); b.box(3, 1, 6, 6, 3, 8, 'air'); b.set(11, -3, 9, 'shroomlight'); b.box(13, 0, 11, 20, 0, 12, 'jungle_planks'); for (const x of [13, 20]) b.box(x, 1, 10, x, 2, 10, 'jungle_log');
  // Broken walls, a fallen head, trees.
  b.box(-12, 1, 18, -6, 2, 18, old); b.box(-12, 3, 18, -10, 3, 18, old); b.box(5, 1, 20, 9, 2, 20, old); b.box(8, 3, 20, 9, 3, 20, old); b.box(-1, 1, 19, 1, 2, 19, 'chiseled_stone_bricks'); b.box(7, 1, 15, 9, 3, 16, old); b.set(7, 2, 15, 'shroomlight'); b.set(9, 2, 15, 'shroomlight'); b.box(-9, 1, 22, -8, 1, 23, 'mossy_cobblestone');
  for (const [x, z, h] of [[-13, 14, 12], [11, 23, 11]]) { b.box(x, 0, z, x + 1, h, z + 1, 'jungle_log'); b.ball(x, h + 1, z, 5.4, (u, v, w) => (dice(u, v, w) < 0.85 ? leaf : null), 0.5); for (const [u, w] of [[-1, 0], [2, 1], [0, -1]]) b.set(x + u, 1, z + w, 'jungle_log'); }
  b.set(-18, 1, 2, 'chiseled_stone_bricks'); b.t.mark('potion', -18, 66, 2);
  b.cliffs(rock, mix('grass_block', 5, 'moss_block', 4), 6, 17, 12, 3);
  for (const [x, z] of [[27, 12], [-27, -6], [26, -14], [-28, 22], [14, 38], [-15, 39], [29, 30]]) { const h = 20; b.box(x, 6, z, x + 1, h, z + 1, 'jungle_log'); b.ball(x, h, z, 6.5, (u, v, w) => (dice(u, v, w) < 0.85 ? leaf : null), 0.55); }
  for (const z of [6, 7, 8]) { b.box(21, -5, z, 21, 11, z, 'water'); b.set(21, 12, z, 'water'); } b.box(21, -6, 5, 21, -6, 9, 'mossy_cobblestone');
  b.scatter(-20, 1, 20, 25, 1, 9, ['short_grass', 'fern', 'short_grass', 'moss_carpet']);
  b.seal();
}

/** Foundry: fire under glass, the wool on a pillar over the pit, catwalks above, pipes and trenches below. */
export function drawFoundry(c: Canvas): void {
  c.biome = () => 'badlands';
  const b = new Box(c), plate = mix('deepslate_tiles', 6, 'cracked_deepslate_tiles', 1, 'polished_deepslate', 2), B = 'polished_blackstone_bricks', grate = 'waxed_copper_grate';
  b.base({
    floor: plate, under: 'deepslate', high: 14, trim: 'polished_blackstone', deep: 7,
    wall: (x, h, z) => { const k = (x + z + 210) % 7; return k === 0 ? 'polished_basalt' : h === 6 || h === 12 ? 'iron_block' : h > 7 && h < 11 && k > 1 && k < 6 ? 'orange_stained_glass' : B; },
    room: { wall: B, floor: plate, roof: 'polished_deepslate', pillar: 'polished_basalt', shelf: 'dark_oak', sign: 'dark_oak', light: 'ochre_froglight' },
  });
  b.walls(-24, 7, -30, 24, 12, 30, 'polished_blackstone'); b.walls(-23, 7, -29, 23, 11, 29, 'shroomlight');
  b.box(-1, 0, 11, 1, 0, 25, (x, _h, z) => (x === 0 ? 'TEAM_terracotta' : z % 4 === 0 ? 'ochre_froglight' : 'polished_deepslate'));
  // The pit, six deep: lava behind glass in its floor, and the pillar with the wool in the middle.
  b.box(-14, -8, -10, 14, -8, 10, 'deepslate'); b.box(-14, -7, -10, 14, -7, 10, (x, _h, z) => (far(x, z) < 6 ? 'deepslate' : 'shroomlight')); b.box(-14, -6, -10, 14, -6, 10, (x, _h, z) => ((x + 20) % 4 < 2 && (z + 20) % 4 < 2 ? 'orange_stained_glass' : (x + z) % 2 ? grate : 'polished_deepslate')); b.box(-14, -5, -10, 14, 0, 10, 'air'); b.walls(-15, -5, -11, 15, 0, 11, (x, h, z) => (h === 0 ? 'iron_block' : (x + z) % 5 === 0 ? 'polished_basalt' : B));
  b.box(-4, -5, -4, 4, 0, 4, (x, h, z) => (far(x, z) === 4 && (x === z || x === -z) ? 'polished_basalt' : h === 0 ? plate(x, 0, z) : far(x, z) === 4 && h === -3 ? 'ochre_froglight' : B)); b.wool(-1, 'chiseled_polished_blackstone', 'polished_blackstone', 'polished_blackstone_brick');
  b.box(-4, -5, -1, 4, -3, 1, 'air'); b.box(-1, -5, 2, 1, -3, 4, 'air'); b.set(0, -2, 0, 'shroomlight'); // one can go through under it
  b.box(-1, 0, 5, 1, 0, 11, grate); b.box(5, 0, -1, 15, 0, 1, grate); b.box(-15, 0, -1, -5, 0, 1, grate); for (const s of [-1, 1]) { b.box(s * 2, 1, 6, s * 2, 1, 7, 'polished_blackstone_brick_wall'); b.box(s * 2, 1, 10, s * 2, 2, 10, 'polished_basalt'); }
  b.flight(-14, -6, 5, 'south', 6, 'deepslate_tile', { wide: 3, under: B }); b.flight(12, -6, 5, 'south', 6, 'deepslate_tile', { wide: 3, under: B }); b.box(-14, 0, 11, -12, 0, 12, plate); b.box(12, 0, 11, 14, 0, 12, plate);
  // Crucibles in the pit, pipes that lead into it from the back of the hall.
  for (const [x, z] of [[8, 7], [-8, 7], [10, -4]]) { b.box(x - 1, -5, z - 1, x + 1, -3, z + 1, (u, h, v) => (h === -3 && u === x && v === z ? 'shroomlight' : 'cut_copper')); }
  b.box(-10, -6, 11, -6, -1, 24, B); b.box(-9, -5, 11, -7, -3, 21, 'air'); b.box(-9, -6, 11, -7, -6, 24, grate); b.box(-10, -5, 11, -6, -5, 11, (x) => (Math.abs(x + 8) < 2 ? 'air' : null)); b.flight(-9, -6, 18, 'south', 6, 'deepslate_tile', { wide: 3, under: B }); for (const z of [13, 16]) b.set(-8, -2, z, 'ochre_froglight');
  // Catwalks, six up: along both sides and across, open over the wool, with stairs from behind.
  for (const s of [-1, 1]) { b.box(s * 9, 6, -18, s * 11, 6, 18, (x) => (Math.abs(x) === 10 ? grate : 'polished_deepslate')); for (const z of [-13, -5, 3, 11, 17]) b.set(s * 9, 7, z, 'polished_blackstone_brick_wall'); for (const z of [14]) { b.box(s * 9, 1, z, s * 9, 5, z, 'polished_basalt'); b.box(s * 11, 1, z, s * 11, 5, z, 'polished_basalt'); } }
  b.box(2, 6, 7, 8, 6, 9, grate); b.box(-8, 6, 7, -2, 6, 9, grate); b.box(-2, 6, 7, 2, 6, 7, 'polished_deepslate'); b.flight(9, 0, 24, 'north', 6, 'deepslate_tile', { wide: 3, under: B }); b.flight(-17, 0, 18, 'east', 6, 'deepslate_tile', { wide: 2, under: B }); b.box(-11, 6, 18, -9, 6, 19, 'polished_deepslate');
  // The great ladle over the middle, chains, and machines for cover on the floor.
  b.box(-2, 11, -2, 2, 11, 2, 'iron_block'); b.walls(-3, 12, -3, 3, 14, 3, 'iron_block'); b.box(-2, 12, -2, 2, 13, 2, 'shroomlight'); for (const [x, z] of [[3, 3], [-3, 3]]) b.box(x, 15, z, x, 24, z, 'iron_chain'); b.box(-20, 25, -1, 20, 26, 1, 'polished_basalt');
  for (const [x, z] of [[17, 15], [-18, 20], [17, 21]]) { b.box(x - 1, 1, z - 1, x + 2, 3, z + 1, (u, h, v) => (h === 2 && v === z - 1 && (u === x || u === x + 1) ? 'ochre_froglight' : 'deepslate_bricks')); b.box(x, 4, z, x, 12, z, 'waxed_cut_copper'); }
  b.box(-6, 1, 15, -3, 2, 15, B); b.box(3, 1, 15, 6, 2, 15, B); b.box(-1, 1, 20, 1, 1, 20, 'iron_block'); b.box(-5, 1, 21, -4, 2, 22, 'barrel'); b.box(5, 1, 19, 6, 1, 20, 'barrel'); b.set(5, 2, 19, 'barrel');
  b.set(18, 1, 3, 'chiseled_polished_blackstone'); b.t.mark('potion', 18, 66, 3); b.box(16, 1, 6, 17, 3, 6, B);
  // Chimneys outside, and the red hills.
  for (const [x, z, h] of [[30, 10, 26], [34, -12, 22], [-31, -4, 24], [-33, 18, 20]]) for (let i = -8; i <= h; i++) b.disc(x, i, z, i > h - 3 ? 3.6 : 3, i % 6 === 0 ? 'iron_block' : 'bricks', i === h ? 1.5 : 1.8);
  for (let z = -46; z <= 46; z++) for (let x = -50; x <= 50; x++) if (Math.abs(x) > 23 || Math.abs(z) > 37) { const h = -6 + Math.round(dice(Math.floor(x / 5), 1, Math.floor(z / 5), 4) * 5); b.c.box(x, 64 - 8, z, x, 64 + h, z, (_x, y) => (['red_terracotta', 'orange_terracotta', 'terracotta'][((y % 3) + 3) % 3])); }
  b.seal();
}
