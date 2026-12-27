import { Canvas, dice, mix } from './Canvas';
import { Twin } from './twin';

const Y = 64;

/** The square in the middle: nine blocks of white wool in a frame, with ground below them. */
function square(c: Canvas, frame: string): void {
  c.box(-2, Y - 2, -2, 2, Y - 1, 2, 'smooth_quartz');
  c.box(-2, Y, -2, 2, Y, 2, frame);
  c.box(-1, Y, -1, 1, Y, 1, 'white_wool');
  c.mark('goal', 0, Y, 0);
}

/** Quartz and copper over a pool: three ways to the middle, two of them over bridges. */
export function drawCrossfire(c: Canvas): void {
  c.biome = () => 'warm_ocean';
  const t = new Twin(c, (n, side) => n.replace('TEAM', side ? 'red' : 'light_blue'));
  const floor = (x: number, _y: number, z: number) => ((x + z) & 1 ? 'smooth_quartz' : 'quartz_bricks');
  // A bowl with water at the bottom.
  c.disc(0, Y - 8, 0, 27, 'dark_prismarine');
  for (let y = Y - 7; y <= Y - 5; y++) { c.disc(0, y, 0, 27, 'prismarine_bricks', 25); c.disc(0, y, 0, 25, 'water'); }
  c.disc(0, Y - 4, 0, 27, 'dark_prismarine', 25);
  for (const a of [0, 1, 2, 3, 4, 5, 6, 7]) { const x = Math.round(Math.cos(a * Math.PI / 4 + 0.39) * 17), z = Math.round(Math.sin(a * Math.PI / 4 + 0.39) * 17); c.set(x, Y - 8, z, 'sea_lantern'); }
  // The island in the middle, on a foot that widens upward.
  for (let y = 0; y < 7; y++) c.disc(0, Y - 7 + y, 0, 2.5 + y * 0.75, y > 4 ? 'quartz_bricks' : 'prismarine_bricks');
  c.disc(0, Y, 0, 8, floor);
  square(c, 'waxed_cut_copper');
  // Low cover around the square: the same on every side.
  for (const [x, z] of [[4, 4], [-4, 4]]) { t.box(x, Y + 1, z, x, Y + 1, z, 'chiseled_quartz_block'); t.box(x + Math.sign(x), Y + 1, z, x + Math.sign(x), Y + 2, z, 'quartz_pillar'); t.set(x + Math.sign(x), Y + 3, z, 'lantern'); }
  t.box(-1, Y + 1, 6, 1, Y + 1, 6, 'smooth_quartz_slab');
  // Each end: a terrace with walls, and the ways out of it.
  t.box(-10, Y - 1, 17, 10, Y - 1, 25, 'quartz_bricks');
  t.box(-10, Y, 17, 10, Y, 25, floor);
  t.box(-7, Y, 19, 7, Y, 23, 'TEAM_terracotta');
  t.box(-5, Y, 20, 5, Y, 22, floor);
  t.box(-10, Y + 1, 25, 10, Y + 4, 25, (x) => (Math.abs(x) % 4 === 2 ? 'quartz_pillar' : 'quartz_bricks'));
  t.box(-10, Y + 5, 25, 10, Y + 5, 25, 'waxed_cut_copper_slab');
  for (const x of [-10, 10]) { t.box(x, Y + 1, 19, x, Y + 3, 25, 'quartz_bricks'); t.box(x, Y + 4, 19, x, Y + 4, 25, 'waxed_cut_copper_slab'); t.set(x, Y + 4, 22, 'lantern'); }
  t.box(-3, Y + 2, 25, 3, Y + 4, 25, 'TEAM_wool');
  t.set(0, Y + 3, 25, 'glowstone');
  for (const x of [-6, 6]) t.box(x, Y + 1, 18, x, Y + 1, 19, 'smooth_quartz_slab');
  for (const x of [-1, 0, 1]) t.box(x, Y + 1, 17, x, Y + 1, 17, 'quartz_bricks');
  // Straight on: broken stepping stones just wide enough.
  t.box(-1, Y, 9, 1, Y, 16, (x, _y, z) => (z === 12 && x === 0 ? 'waxed_copper_bulb' : 'waxed_cut_copper'));
  t.box(-1, Y - 1, 9, 1, Y - 1, 16, 'waxed_copper_grate');
  // The flanks: a copper way that rises, and comes to the middle from the side.
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 8; i++) t.box(s * 9 - 1, Y + Math.min(2, i >> 1), 16 - i, s * 9 + 1, Y + Math.min(2, i >> 1), 16 - i, i % 2 && i < 5 ? 'waxed_exposed_cut_copper' : 'waxed_cut_copper');
    for (let i = 1; i <= 4; i += 1) if (i % 2 === 1) for (let x = -1; x <= 1; x++) t.slab(s * 9 + x, Y + ((i + 1) >> 1), 16 - i, 'waxed_cut_copper');
    t.box(s * 9 - 1, Y + 2, 0, s * 9 + 1, Y + 2, 8, 'waxed_cut_copper');
    for (let z = 1; z <= 13; z += 3) t.set(s * 11, Y + 1 + (z < 13 ? 1 : 0), z, 'waxed_copper_grate');
    t.box(s * 11, Y + 3, 2, s * 11, Y + 3, 6, 'cyan_stained_glass');
    t.box(s * 7, Y + 1, 0, s * 7, Y + 1, 2, 'waxed_cut_copper');
    t.box(s * 7, Y + 2, 0, s * 7, Y + 2, 1, 'waxed_cut_copper_slab');
  }
  for (const s of [-1, 1]) c.pillar(s * 9, Y - 7, Y + 1, 0, 'quartz_pillar');
  for (const x of [-2, 0, 2]) for (const z of [21, 23]) if (x || z === 23) t.mark('start', x, Y + 1, z, { yaw: 0 });
  t.mark('start', 0, Y + 1, 21, { yaw: 0 });
  // Round it all: a ring of lights for whoever watches.
  c.disc(0, Y + 9, 0, 30, (x, _y, z) => (dice(x, 1, z, 3) < 0.12 ? 'glowstone' : 'smooth_quartz'), 28.6);
  c.zone('build', -13, Y, -16, 13, Y + 5, 16);
  c.mark('watch', 0, Y + 13, 0);
}

/** A ruined court, overgrown: walls to hide behind, a raised gallery, steps. */
export function drawOvergrown(c: Canvas): void {
  c.biome = () => 'lush_caves';
  const t = new Twin(c, (n, side) => n.replace('TEAM', side ? 'yellow' : 'purple'));
  const old = mix('mossy_stone_bricks', 5, 'stone_bricks', 4, 'cracked_stone_bricks', 3), rock = mix('stone', 5, 'andesite', 2, 'mossy_cobblestone', 2);
  c.isle(0, Y, 0, 31, (x, _y, z) => (Math.hypot(x, z) < 26 ? 'grass_block' : 'moss_block'), 'dirt', rock, 11, 0.7);
  c.disc(0, Y, 0, 9, old);
  c.disc(0, Y, 0, 6.4, 'polished_andesite', 5.4);
  square(c, 'chiseled_stone_bricks');
  // Paths, and four broken pillars about the middle.
  t.box(-1, Y, 8, 1, Y, 22, (x, y, z) => (dice(x, y, z, 2) < 0.75 ? old(x, y, z) : null));
  for (const [x, z, h] of [[5, 5, 3], [-5, 5, 2]]) { t.box(x, Y + 1, z, x, Y + h, z, old); t.set(x, Y + h + 1, z, 'moss_carpet'); }
  // Walls across each half with gaps in them.
  t.box(-13, Y + 1, 11, -5, Y + 2, 11, old); t.box(5, Y + 1, 11, 13, Y + 2, 11, old);
  t.box(-13, Y + 3, 11, -11, Y + 3, 11, old); t.box(7, Y + 3, 11, 9, Y + 3, 11, old);
  t.box(-3, Y + 1, 14, -2, Y + 1, 14, old); t.box(2, Y + 1, 14, 3, Y + 1, 14, old);
  // A gallery along the side with steps at both ends: over the wall with a view on the middle.
  t.box(11, Y + 1, -9, 14, Y + 3, 9, (x, y, z) => (x === 11 || z === -9 || z === 9 || y === Y + 3 ? old(x, y, z) : 'stone'));
  for (let i = 0; i < 3; i++) for (let x = 12; x <= 13; x++) t.stair(x, Y + 1 + i, 12 - i, 'stone_brick', 'north');
  for (let i = 0; i < 2; i++) t.box(12, Y + 1, 11 - i, 13, Y + 1 + i, 11 - i, 'stone_bricks');
  for (let i = 0; i < 3; i++) t.stair(12 + i, Y + 3 - i, 12 - 0, 'stone_brick', 'west');
  for (let i = 0; i < 3; i++) t.stair(10 - i, Y + 3 - i, 0, 'stone_brick', 'east');
  for (let i = 0; i < 2; i++) t.box(10 - i, Y + 1, 0, 10 - i, Y + 2 - i, 0, 'stone_bricks');
  for (const z of [-8, -4, 4, 8]) t.box(14, Y + 4, z, 14, Y + 4, z, 'mossy_stone_brick_wall');
  // Each end: a broken hall.
  t.box(-8, Y, 19, 8, Y, 27, 'TEAM_terracotta'); t.box(-7, Y, 20, 7, Y, 26, old);
  t.box(-8, Y + 1, 27, 8, Y + 4, 27, (x, y, z) => (dice(x, y, z, 9) < 1.15 - (y - Y) * 0.18 ? old(x, y, z) : null));
  for (const x of [-8, 8]) t.box(x, Y + 1, 21, x, Y + 3, 27, (a, y, z) => (dice(a, y, z, 8) < 1.2 - (y - Y) * 0.2 ? old(a, y, z) : null));
  t.box(-2, Y + 2, 27, 2, Y + 3, 27, 'TEAM_wool'); t.set(-3, Y + 1, 26, 'lantern'); t.set(3, Y + 1, 26, 'lantern');
  // Green.
  for (let z = -29; z <= 29; z++) for (let x = -29; x <= 29; x++) {
    const n = c.at(x, Y, z), top = c.at(x, Y + 1, z);
    if (top !== 0 || Math.hypot(x, z) > 28 || Math.hypot(x, z) < 9) continue;
    const r = dice(Math.abs(x) * 3 + (x * z > 0 ? 1 : 2), 1, Math.abs(z), 21);
    if (n && r < 0.1) c.set(x, Y + 1, z, 'short_grass'); else if (n && r < 0.13) c.set(x, Y + 1, z, 'fern'); else if (n && r < 0.15) c.set(x, Y + 1, z, 'moss_carpet');
  }
  for (const [x, z] of [[-20, 6], [-19, -12]]) { t.box(x, Y + 1, z, x, Y + 1, z, 'grass_block'); c.tree(x, Y + 1, z, 'oak', 6, 3.4); c.tree(-x, Y + 1, -z, 'oak', 6, 3.4); }
  t.box(-18, Y + 1, 0, -16, Y + 2, 2, rock); t.box(-17, Y + 3, 1, -16, Y + 3, 2, 'moss_block');
  for (const x of [-3, 0, 3]) t.mark('start', x, Y + 1, 24, { yaw: 0 });
  t.mark('start', 0, Y + 1, 22, { yaw: 0 });
  c.zone('build', -24, Y, -18, 24, Y + 6, 18);
  c.mark('watch', 0, Y + 14, 0);
}
