import { Canvas, dice, hills, mix, type Paint } from './Canvas';
import { strew } from './skyKit';
import { lay, type Kit, type Look, type Low, type Obstacle } from './wayKit';
import * as P from './wayPieces';

/** Draws only where that is not in the way of the course. */
class Clear extends Canvas {
  constructor(private readonly to: Canvas, readonly low: Low) { super(); }
  override put(x: number, y: number, z: number, n: number): void { if (y <= this.low(x, z)) this.to.put(x, y, z, n); }
  override at(x: number, y: number, z: number): number { return this.to.at(x, y, z); }
}
/** How far everything reaches: a square with round corners, as the side ways run along it. */
const R = 90, ROUND = 30;
const edge = (x: number, z: number): number => { const a = Math.abs(x) - R + ROUND, b = Math.abs(z) - R + ROUND; return a > 0 || b > 0 ? R - ROUND + Math.hypot(Math.max(0, a), Math.max(0, b)) : Math.max(a, b) + R - ROUND; };
/** Ground all over: how high it is at a place, and what of. */
function ground(c: Clear, from: number, high: (x: number, z: number) => number, of: (x: number, y: number, z: number, deep: number) => string, water?: { y: number; p: string }): void {
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    if (edge(x, z) > R) continue;
    const h = Math.floor(Math.min(high(x, z), c.low(x, z)));
    for (let y = from; y <= h; y++) c.set(x, y, z, of(x, y, z, h - y));
    if (water && h < water.y) for (let y = h + 1; y <= water.y; y++) c.set(x, y, z, water.p);
  }
}
const look = (o: Partial<Look> & Pick<Look, 'floor' | 'rim' | 'pad' | 'under' | 'beam' | 'wall'>): Look => ({ cut: 'oak', post: 'oak_fence', light: 'glowstone', root: 'rock', deep: 10, ...o });

// --- Ways to the finish: all of them climb eight blocks ------------------------------------------------

const easy: Obstacle = (k) => { for (let i = 0; i < 8; i++) k.pad(i % 2 ? 0 : -2, i + 1, 2 + i * 3 + (i >> 1), 3, 2); return { len: 29, up: 8 }; };
const medium: Obstacle = (k) => {
  k.pads([0, 0, 2], [1, 1, 5], [-1, 1, 8, 3, 3]); k.box(-1, -2, 11, 1, 3, 13, k.look.wall); k.pad(-1, 5, 11, 3, 3, k.look.floor, 'none'); k.ladder(0, 1, 4, 10, 'north');
  k.pads([0, 5, 16], [1, 6, 19], [-1, 7, 22], [0, 8, 25, 1, 2]);
  return { len: 29, up: 8 };
};
const hard: Obstacle = (k) => { k.pads([0, 0, 0, 1, 2], [1, 1, 5], [0, 2, 8], [0, 2, 12], [-1, 3, 15], [1, 4, 18], [0, 5, 21, 1, 2], [0, 6, 25], [-1, 7, 28]); k.pad(-1, 8, 31, 3, 2, k.look.floor, 'none'); return { len: 33, up: 8 }; };
const ENDS: [Obstacle, Obstacle, Obstacle] = [easy, medium, hard];

// --- The Ascent: round a mountain, out of the woods and up into the snow --------------------------------

/** A giant of a tree that fell, and broke in two. */
const fallenTree: Obstacle = (k) => {
  for (const [z0, z1, x] of [[1, 8, 0], [12, 19, 1]]) for (let z = z0; z <= z1; z++) { for (let y = -5; y < 0; y++) for (let a = -2; a <= 2; a++) if (Math.hypot(a, y + 2.9) < 2.4) k.put(x + a, y, z, Math.hypot(a, y + 2.9) < 1.5 && (z === z0 || z === z1) ? 'stripped_oak_log' : 'oak_log'); for (let a = -1; a <= 1; a++) k.tops.push([(x + a) * k.side, 0, z]); if (dice(z, 1, 3) < 0.3) k.put(x - 1, 0, z, 'moss_carpet'); }
  k.box(-1, 0, 5, 1, 0, 5, 'mossy_cobblestone'); k.box(0, 0, 16, 2, 1, 16, 'persistent_oak_leaves'); k.pad(-2, 1, 14, 1, 1, 'mushroom_stem', 'none'); k.pad(-1, 2, 16, 1, 1, 'red_mushroom_block', 'none');
  return { len: 21, low: 0 };
};
/** Wet stones before a wall of falling water. */
const waterfall: Obstacle = (k) => {
  k.box(3, -14, 0, 5, 8, 20, (x, y, z) => (x === 3 ? (z > 2 && z < 18 ? 'water' : 'mossy_cobblestone') : y > 6 && dice(z, y, 1) < 0.5 ? 'moss_block' : mix('stone', 4, 'mossy_cobblestone', 2, 'andesite', 1)(x, y, z)));
  for (const [x, h, z] of [[0, 0, 2], [1, 0, 5], [-1, 1, 8], [1, 1, 11], [0, 2, 14], [1, 2, 17]]) k.pad(x, h, z, x === 1 ? 1 : 2, 1, (a, _y, b) => (dice(a, 2, b) < 0.5 ? 'mossy_cobblestone' : 'moss_block'));
  return { len: 20, up: 2 };
};
export function drawAscent(c: Canvas): void {
  const rock = mix('stone', 6, 'andesite', 3, 'cobblestone', 1);
  const woods = look({ floor: 'grass_block', rim: 'stripped_spruce_log', pad: 'grass_block', under: mix('dirt', 2, 'stone', 3), beam: 'spruce_log', wall: mix('mossy_cobblestone', 3, 'cobblestone', 2), cut: 'spruce', post: 'spruce_fence', deep: 14 });
  const stream = look({ floor: 'moss_block', rim: 'mossy_stone_bricks', pad: mix('moss_block', 2, 'mossy_cobblestone', 1), under: rock, beam: 'stripped_oak_log', wall: mix('mossy_stone_bricks', 2, 'stone_bricks', 2), cut: 'mossy_cobblestone', post: 'mossy_cobblestone_wall', light: 'sea_lantern', deep: 12 });
  const cliffs = look({ floor: 'polished_andesite', rim: 'stone_bricks', pad: mix('stone', 2, 'andesite', 2), under: rock, beam: 'stripped_spruce_log', wall: mix('stone_bricks', 4, 'cracked_stone_bricks', 1, 'andesite', 1), cut: 'stone_brick', post: 'cobblestone_wall', deep: 16 });
  const snow = look({ floor: 'snow_block', rim: 'spruce_planks', pad: 'snow_block', under: mix('stone', 2, 'packed_ice', 1), beam: 'spruce_planks', wall: mix('packed_ice', 3, 'snow_block', 2), cut: 'spruce', post: 'spruce_fence', light: 'sea_lantern', deep: 12 });
  const peak = look({ floor: 'calcite', rim: 'packed_ice', pad: mix('calcite', 2, 'snow_block', 2), under: mix('packed_ice', 2, 'blue_ice', 1), beam: 'packed_ice', wall: 'calcite', cut: 'quartz', post: 'diorite_wall', light: 'sea_lantern', deep: 9 });
  lay(c, {
    y: 64, from: 15,
    stages: [
      { look: woods, colour: 'lime_concrete', main: [P.stones, fallenTree, P.hurdles], bonus: [P.beams, P.caps, P.zigzag] },
      { look: stream, colour: 'light_blue_concrete', main: [P.planks, waterfall, P.climb], bonus: [P.pillars, P.ledge, P.diving] },
      { look: cliffs, colour: 'yellow_concrete', main: [P.ledge, P.towers, P.zigzag], bonus: [P.posts, P.shaft, P.leaps] },
      { look: snow, colour: 'orange_concrete', main: [P.floes, P.spiral, P.falls], bonus: [P.windows, P.needles, P.upAndOn] },
      { look: peak, colour: 'red_concrete', main: [P.pillars, P.lowRoof, P.needles], bonus: [P.swing, P.pins, P.bounce] },
    ],
    ends: { look: peak, ways: ENDS },
    scene(real, goal, low) {
      const s = new Clear(real, low), top = goal.y + 20;
      const peakAt = (x: number, z: number) => { const d = Math.hypot(x, z + 12), r = hills(x + 200, z + 200, 7, 5) * 9 + hills(x, z, 3, 8) * 3; return top - Math.max(0, d - 2) * (d < 18 ? 1.5 : 1.75) - (d < 3 ? 0 : r) + (d > 18 ? 4.5 : 0); };
      ground(s, 36, (x, z) => Math.max(peakAt(x, z), 41 + hills(x, z, 17, 1) * 13 + Math.max(0, edge(x, z) - 80) * 1.2), (x, y, z, deep) => (y > 92 + dice(x, 1, z) * 6 ? (deep < 3 ? 'snow_block' : 'stone') : y > 68 + dice(x, 1, z) * 5 ? (deep < 1 && dice(x, y, z, 4) < 0.2 ? 'snow_block' : rock(x, y, z)) : deep === 0 ? (y < 46 ? 'sand' : 'grass_block') : deep < 3 ? 'dirt' : 'stone'), { y: 45, p: 'water' });
      for (let z = -84; z <= 84; z += 5) for (let x = -84; x <= 84; x += 5) {
        const px = x + Math.floor(dice(x, 1, z) * 4), pz = z + Math.floor(dice(x, 2, z) * 4);
        if (edge(px, pz) > 86 || dice(x, 3, z) > 0.62) continue;
        let y = 84; while (y > 40 && !real.at(px, y, pz)) y--;
        const high = 5 + Math.floor(dice(x, 4, z) * 5);
        if (y < 47 || y > 76 || low(px, pz) < y + high + 2 || real.at(px, y, pz) === 0) continue;
        for (let i = 0; i < high - 1; i++) { const r = ((high - i) % 3) * 0.7 + (high - i) * 0.28; if (i > 1) s.disc(px, y + 1 + i, pz, r, 'persistent_spruce_leaves'); }
        s.pillar(px, y + 1, y + high, pz, 'spruce_log'); s.set(px, y + high + 1, pz, 'persistent_spruce_leaves');
      }
      strew(real, 88, ['grass_block'], ['short_grass', 6, 'fern', 3, 'dandelion', 1, 'poppy', 1, 'cornflower', 1, 'blue_orchid', 1], 0.22, 3, 70);
    },
  });
}

// --- The Depths: round a shaft of light in a cave without end -----------------------------------------------

/** Crystals as big as houses, broken off flat. */
const crystals: Obstacle = (k) => { const G = ['amethyst_block', 'purple_stained_glass', 'magenta_stained_glass']; for (const [x, h, z, r] of [[-1, 0, 3, 1], [1, 1, 7, 1], [-1, 2, 11, 1], [0, 1, 16, 1]]) { for (let y = 1; y < 14; y++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.abs(a) + Math.abs(b) < 2 || y < 3 - 1) k.put(x + a, h - y, z + b - Math.floor(y / 5), G[(y + a + b + 9) % 7 === 0 ? 1 : (y * 3 + a) % 11 === 0 ? 2 : 0]); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) k.tops.push([(x + a) * k.side, h, z + b]); } return { len: 19, up: 1 }; };
/** A mine railway on trestles, with pieces of it gone. */
const track: Obstacle = (k) => { for (const [z0, z1, h] of [[1, 6, 0], [9, 12, 0], [15, 21, 1]]) for (let z = z0; z <= z1; z++) { k.pad(-1, h, z, 3, 1, 'spruce_planks', 'none'); if (z !== z1) k.put(0, h, z, 'rail'); if (z % 3 === 0) { for (const x of [-1, 1]) k.box(x, h - 14, z, x, h - 2, z, 'spruce_log'); k.box(-1, h - 5, z, 1, h - 5, z, 'spruce_planks'); } } return { len: 23, up: 1 }; };
/** Between stones that hang from above and others that stand. */
const teeth: Obstacle = (k) => { for (const [x, h, z] of [[0, 0, 2], [2, 0, 5], [0, 1, 8], [-2, 1, 11], [0, 0, 14], [1, 1, 17]]) { k.pad(x, h, z, 1, 1, 'dripstone_block', 'pillar', 12); for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) k.box(x + a, h - 14, z + b, x + a, h - 4 - Math.floor(k.roll(x + a, z + b) * 4), z + b, k.look.under); } for (const [x, z] of [[-3, 3], [3, 9], [3, 14], [-3, 17], [-4, 8]]) { const d = 4 + Math.floor(k.roll(x, z, 5) * 3); k.box(x, d, z, x, 15, z, 'dripstone_block'); for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) k.box(x + a, d + 4, z + b, x + a, 15, z + b, 'dripstone_block'); } return { len: 20, up: 1 }; };
export function drawDepths(c: Canvas): void {
  const dark = mix('deepslate', 5, 'tuff', 2, 'smooth_basalt', 1);
  const mine = look({ glow: true, floor: 'spruce_planks', rim: 'stripped_spruce_log', pad: 'cobbled_deepslate', under: dark, beam: 'spruce_log', wall: mix('deepslate', 3, 'cobbled_deepslate', 2, 'coal_ore', 1), cut: 'cobbled_deepslate', post: 'spruce_fence', deep: 16 });
  const lush = look({ glow: true, floor: 'moss_block', rim: 'mossy_stone_bricks', pad: 'moss_block', under: mix('tuff', 2, 'moss_block', 1), beam: 'stripped_warped_stem', wall: mix('mossy_cobblestone', 2, 'moss_block', 1, 'tuff', 2), cut: 'mossy_cobblestone', post: 'mossy_cobblestone_wall', light: 'verdant_froglight', deep: 12 });
  const geode = look({ glow: true, floor: 'calcite', rim: 'amethyst_block', pad: 'amethyst_block', under: 'smooth_basalt', beam: 'purpur_block', wall: mix('calcite', 2, 'amethyst_block', 2), cut: 'quartz', post: 'diorite_wall', light: 'pearlescent_froglight', deep: 12 });
  const fire = look({ glow: true, floor: 'polished_blackstone_bricks', rim: 'gilded_blackstone', pad: 'blackstone', under: mix('basalt', 3, 'blackstone', 2), beam: 'polished_basalt', wall: mix('polished_blackstone_bricks', 3, 'cracked_polished_blackstone_bricks', 1), cut: 'polished_blackstone_brick', post: 'nether_brick_fence', light: 'shroomlight', root: 'pillar', deep: 18 });
  const old = look({ glow: true, floor: 'deepslate_tiles', rim: 'sea_lantern', pad: 'deepslate_bricks', under: dark, beam: 'oxidized_copper', wall: mix('deepslate_tiles', 3, 'deepslate_bricks', 2), cut: 'deepslate_tile', post: 'deepslate_brick_wall', light: 'sea_lantern', deep: 12 });
  lay(c, {
    y: 62, from: 15,
    stages: [
      { look: mine, colour: 'orange_concrete', main: [P.beams, track, P.climb], bonus: [P.pillars, P.rails, P.shaft] },
      { look: lush, colour: 'lime_concrete', main: [P.caps, P.planks, P.steps], bonus: [P.zigzag, P.posts, P.diving] },
      { look: geode, colour: 'magenta_concrete', main: [crystals, P.windows, P.spiral], bonus: [P.swing, P.ledge, P.bounce] },
      { look: fire, colour: 'red_concrete', main: [P.falls, P.rungs, teeth], bonus: [P.lowRoof, P.leaps, P.needles] },
      { look: old, colour: 'cyan_concrete', main: [P.beat, P.towers, P.upAndOn], bonus: [P.pins, P.needles, P.upAndOn] },
    ],
    ends: { look: geode, ways: ENDS },
    scene(real, goal, low) {
      const s = new Clear(real, low), roofAt = (x: number, z: number) => goal.y + 34 - Math.hypot(x, z) * 0.12 - hills(x, z, 9, 2) * 10;
      ground(s, 36, (x, z) => 40 + hills(x, z, 14, 3) * 14 + Math.max(0, edge(x, z) - 78) * 1.6, (x, _y, z, deep) => (deep < 1 && dice(x, 5, z) < 0.014 ? 'shroomlight' : deep < 1 && hills(x, z, 8, 6) > 0.55 ? 'moss_block' : dark(x, _y, z)), { y: 44, p: 'lava' });
      // Walls all round, and a roof with a hole in it that lets the sun in.
      for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
        const d = Math.hypot(x, z), e = edge(x, z), h = Math.round(roofAt(x, z)), round = Math.atan2(z, x) * 30;
        if (e > R) continue;
        if (e > 82) { for (let y = 40; y < h; y++) if (e > R - 1 || e > 88 - hills(round, y, 6, 7) * 6) s.set(x, y, z, dice(x, y, z, 7) < 0.02 ? 'ochre_froglight' : dark(x, y, z)); }
        // (Smaller holes all over it: a shaft of light every dozen steps.)
        const gx = Math.floor((x + 196) / 14), gz = Math.floor((z + 196) / 14), hole = Math.hypot(x + 196 - gx * 14 - 4.5 - dice(gx, 11, gz) * 5, z + 196 - gz * 14 - 4.5 - dice(gx, 12, gz) * 5) < 2.2 + dice(gx, 13, gz) * 2.6 + hills(x, z, 3, 3) * 0.8;
        if (d > 24 + hills(x, z, 5, 1) * 6 && !(hole && e < 86)) { for (let y = h; y < h + 2; y++) real.set(x, y, z, dark(x, y, z)); if (dice(x, 9, z) < 0.03 && low(x, z) === Infinity) { const long = 3 + Math.floor(dice(x, 8, z) * 16); real.box(x, h - long, z, x, h, z, dice(x, 7, z) < 0.3 ? 'glowstone' : 'dripstone_block'); } }
      }
      // What stands in the light: the greatest of all crystals, and small ones at its foot.
      for (const [x, z, r, h, lean] of [[0, -14, 8, goal.y + 22, 0.1], [-16, -8, 4, goal.y - 4, -0.25], [15, -12, 5, goal.y + 6, 0.2], [6, -28, 4, goal.y - 10, 0.1], [-10, -28, 4, goal.y + 2, -0.15]]) for (let y = 38; y < h; y++) {
        const w = Math.min(r, (h - y) * 0.45), cx = Math.round(x + (y - 38) * lean * 0.5);
        for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.max(Math.abs(a), Math.abs(b), (Math.abs(a) + Math.abs(b)) * 0.72) <= w) s.set(cx + a, y, z + b, (a + b * 2 + y) % 9 === 0 ? 'pearlescent_froglight' : dice(cx + a, y, z + b) < 0.25 ? 'purple_stained_glass' : 'amethyst_block');
      }
      // Mushrooms that glow.
      for (let i = 0; i < 40; i++) {
        const a = dice(i, 1, 1) * 6.28, d = 16 + dice(i, 2, 1) * 60, x = Math.round(Math.cos(a) * d), z = Math.round(Math.sin(a) * d), h = 4 + Math.floor(dice(i, 3, 1) * 9), r = 2 + Math.floor(dice(i, 4, 1) * 3);
        let y = 60; while (y > 40 && !real.at(x, y, z)) y--;
        if (y < 45 || low(x, z) < y + h + 2) continue;
        s.pillar(x, y + 1, y + h, z, 'mushroom_stem'); s.disc(x, y + h + 1, z, r, i % 2 ? 'warped_wart_block' : 'nether_wart_block'); s.disc(x, y + h, z, r, i % 2 ? 'warped_wart_block' : 'nether_wart_block', r - 1); s.disc(x, y + h, z, Math.max(1, r - 2), 'shroomlight');
      }
    },
  });
}

// --- The Playroom: as small as a toy, on a shelf of somebody's room -----------------------------------------

const TOYS = ['red_concrete', 'yellow_concrete', 'blue_concrete', 'lime_concrete', 'orange_concrete', 'light_blue_concrete', 'magenta_concrete'];
/** Dominoes in a row, each one higher than the last. */
const dominoes: Obstacle = (k) => { for (let i = 0; i < 6; i++) { const x = [0, 1, 0, -1, 0, 0][i], z = 2 + i * 3, h = i < 5 ? i : 4; k.box(x - 1, h - 9, z, x + 1, h - 1, z, (a, y) => ((a * k.side - x + y * 2 + i) % 5 === 0 ? 'black_concrete' : y === h - 5 ? 'gray_concrete' : 'white_concrete')); for (let a = -1; a <= 1; a++) k.tops.push([(x + a) * k.side, h, z]); } return { len: 20, up: 4 }; };
/** Books left lying on one another. */
const books: Obstacle = (k) => { [[-2, 1, 1, 4, 3], [0, 2, 5, 3, 3], [-2, 3, 9, 4, 3], [-1, 5, 13, 3, 4]].forEach(([x, h, z, w, d], i) => { k.pad(x, h, z, w, d, TOYS[i], 'none'); k.box(x, h - 2, z, x + w - 1, h - 2, z + d - 1, (_a, _y, b) => (b === z ? TOYS[i] : 'white_wool')); k.box(x, h - 3, z, x + w - 1, h - 3, z + d - 1, TOYS[i]); if (i === 2) { k.pad(1, 4, 11, 1, 1, TOYS[5], 'none'); } k.box(x + 1, h - 12, z + 1, x + w - 2, h - 4, z + d - 2, (_a, y) => (y % 3 ? 'white_wool' : TOYS[(i + 3) % 7])); }); return { len: 18, up: 5 }; };
/** Pencils from one thing to the next. */
const pencils: Obstacle = (k) => { [[0, 0, 1, 7], [2, 0, 9, 6], [0, 1, 16, 5]].forEach(([x, h, z, d], i) => { for (let b = 0; b < d; b++) { k.pad(x, h, z + b, 1, 1, b === 0 ? 'pink_concrete' : b === 1 ? 'light_gray_concrete' : b === d - 1 ? 'black_concrete' : b === d - 2 ? 'birch_planks' : TOYS[i * 2], 'none'); k.put(x, h - 2, z + b, b === 0 || b === d - 1 ? TOYS[i * 2] : TOYS[i * 2]); } }); return { len: 22, up: 1 }; };
/** The bars of a xylophone, short and shorter. */
const xylophone: Obstacle = (k) => { for (let i = 0; i < 7; i++) { const w = 4 - Math.floor(i / 2), z = 1 + i * 3; k.pad(-Math.floor(w / 2), 0, z, w, i < 4 ? 2 : 1, TOYS[i], 'none'); } for (const x of [-3, 3]) for (let z = 0; z < 21; z++) { k.put(x, -3, z, 'spruce_planks'); if (z % 7 === 3) k.box(x, -12, z, x, -4, z, 'spruce_log'); } return { len: 22 }; };
/** Building blocks with letters. */
const cubes: Obstacle = (k) => { [[-1, 1, 2], [1, 2, 7], [-1, 4, 12], [0, 5, 17]].forEach(([x, h, z], i) => { k.pad(x - 1, h, z, 3, 3, TOYS[i + 1], 'none'); k.box(x - 1, h - 3, z, x + 1, h - 2, z + 2, (a, y, b) => ((a + b + y) % 2 ? 'white_concrete' : TOYS[i + 1])); k.box(x, h - 14, z + 1, x, h - 4, z + 1, TOYS[(i + 4) % 7]); if (i === 1) k.pad(-1, 3, 9, 1, 1, TOYS[0], 'none'); }); return { len: 21, up: 5 }; };
export function drawPlayroom(c: Canvas): void {
  const bricks = (a: string, b: string, o: Partial<Look> = {}): Look => look({ floor: (x, _y, z) => ((x + z) % 2 ? a : 'white_concrete'), rim: b, pad: a, under: b, beam: 'birch_planks', wall: (x, y, z) => ((x + z + y * 2) % 4 < 2 ? a : b), cut: 'birch', post: 'birch_fence', light: 'sea_lantern', root: 'pillar', deep: 12, ...o });
  lay(c, {
    y: 64, from: 15,
    stages: [
      { look: bricks('yellow_concrete', 'orange_concrete'), colour: 'yellow_concrete', main: [cubes, pencils, xylophone], bonus: [P.zigzag, P.rungs, P.caps] },
      { look: bricks('light_blue_concrete', 'blue_concrete'), colour: 'light_blue_concrete', main: [P.lowRoof, books, P.beams], bonus: [P.windows, P.rails, P.honey] },
      { look: bricks('lime_concrete', 'green_concrete'), colour: 'lime_concrete', main: [dominoes, P.falls, P.shaft], bonus: [P.needles, P.posts, P.swing] },
      { look: bricks('pink_concrete', 'magenta_concrete'), colour: 'pink_concrete', main: [P.halves, P.beat, P.zigzag], bonus: [P.spiral, P.pins, P.leaps] },
      { look: bricks('red_concrete', 'black_concrete'), colour: 'red_concrete', main: [P.towers, P.rails, P.swing], bonus: [P.upAndOn, P.needles, P.bounce] },
    ],
    ends: { look: bricks('light_blue_concrete', 'white_concrete'), ways: ENDS },
    scene(real, goal, low) {
      const s = new Clear(real, low), F = 42;
      // Floor boards, a rug, walls with paper, a window to the north.
      for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
        const d = Math.hypot(x, z + 4), a = Math.atan2(z + 4, x);
        s.set(x, F, z, d < 40 ? (d > 36 ? 'white_wool' : Math.floor((a + 7) / 0.5236) % 2 ? 'red_wool' : 'orange_wool') : Math.floor(x / 5) % 2 ? 'oak_planks' : (z + Math.floor(x / 5) * 7) % 23 === 0 ? 'dark_oak_planks' : 'stripped_oak_log');
      }
      const paper: Paint = (x, y, z) => { const t = Math.abs(x) === R ? z : x; return y < F + 5 ? 'white_concrete' : y === F + 5 ? 'light_gray_concrete' : (Math.floor((t + 400) / 6) % 2 ? 'light_blue_terracotta' : 'light_blue_concrete'); };
      s.walls(-R, F, -R, R, F + 78, R, paper);
      s.box(-30, F + 24, -R, 30, F + 66, -R, (x, y) => (Math.abs(x) === 30 || y === F + 24 || y === F + 66 || x === 0 || y === F + 45 ? 'white_concrete' : 'light_blue_stained_glass'));
      for (const x of [-40, 40]) s.box(x - 7, F + 16, -R + 1, x + 7, F + 70, -R + 1, (a) => (a % 3 ? 'red_wool' : 'pink_wool'));
      // Pictures of a house, a tree and the sun.
      s.box(R, F + 30, -24, R, F + 56, 12, (_x, y, z) => (z === -24 || z === 12 || y === F + 30 || y === F + 56 ? 'spruce_planks' : Math.hypot(z - 2, y - F - 50) < 4 ? 'yellow_concrete' : y < F + 36 ? 'lime_concrete' : z > -18 && z < -8 && y < F + 44 ? 'red_concrete' : Math.abs(z + 13) < F + 50 - y && y >= F + 44 ? 'brown_concrete' : 'light_blue_concrete'));
      // A bed along the western wall, a chest of toys, and a bear that watches.
      s.box(-80, F + 1, -76, -62, F + 9, -30, (_x, y) => (y < F + 4 ? 'dark_oak_planks' : 'white_wool')); s.box(-80, F + 10, -60, -62, F + 11, -30, (x, _y, z) => (Math.floor(x / 4) + Math.floor(z / 4)) % 2 ? 'blue_wool' : 'light_blue_wool'); s.box(-78, F + 10, -74, -64, F + 13, -66, 'white_wool'); s.box(-81, F + 1, -79, -61, F + 20, -78, 'dark_oak_planks');
      s.walls(24, F + 1, -80, 62, F + 16, -66, 'spruce_planks'); s.box(25, F + 9, -79, 61, F + 12, -67, (x, _y, z) => TOYS[Math.floor(dice(x >> 2, 1, z >> 2) * 7)]); s.box(24, F + 16, -81, 62, F + 30, -81, 'spruce_planks');
      for (const [y, r, p] of [[6, 9, 'brown_wool'], [17, 7, 'brown_wool']] as const) s.ball(-26, F + y, -36, r, p);
      for (const x of [-32, -20]) { s.ball(x, F + 24, -36, 3, 'brown_wool'); s.ball(x - (x < -26 ? 3 : -3), F + 3, -28, 4, 'brown_wool'); s.ball(x - (x < -26 ? 3 : -3), F + 11, -31, 3, 'brown_wool'); } s.ball(-26, F + 15, -30, 3, 'orange_wool'); for (const x of [-29, -23]) s.ball(x, F + 19, -30, 1, 'black_wool'); s.set(-26, F + 16, -27, 'black_wool'); s.box(-28, F + 10, -30, -24, F + 10, -28, 'red_wool');
      // The rocket in the middle.
      for (let y = F + 1; y < goal.y + 30; y++) { const top = goal.y + 30 - y, r = y < F + 8 ? 5 : Math.min(7, top * 0.5); s.disc(0, y, -12, r, (x, h, z) => (y < F + 8 ? 'gray_concrete' : top < 12 ? 'red_concrete' : Math.hypot(x, z + 12) < r - 1.3 ? 'white_concrete' : Math.floor(h / 9) % 3 === 0 ? 'red_concrete' : 'white_concrete')); }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, -1]]) for (let i = 0; i < 9; i++) s.box(dx * (6 + i), F + 2, -12 + dz * (6 + i), dx * (6 + i), F + 22 - i * 2, -12 + dz * (6 + i), 'red_concrete');
      for (const y of [-30, -18, 12]) s.ball(0, goal.y + y, -6, 2, (_x, _y, z) => (z < -5 ? 'light_gray_concrete' : 'light_blue_stained_glass'));
      // Towers of building blocks all about.
      for (let i = 0; i < 34; i++) { const a = dice(i, 1, 7) * 6.28, d = 22 + dice(i, 2, 7) * 54, x = Math.round(Math.cos(a) * d), z = Math.round(Math.sin(a) * d), n = 1 + Math.floor(dice(i, 3, 7) * 5); if (x < -54 && z < -24) continue; for (let j = 0; j < n; j++) { const w = 2 + Math.floor(dice(i, j, 8) * 2); s.box(x - w, F + 1 + j * 5, z - w, x + w, F + 5 + j * 5, z + w, (p, y, q) => (Math.abs(p - x) === w || Math.abs(q - z) === w ? TOYS[(i + j) % 7] : y % 5 === 1 ? TOYS[(i + j) % 7] : 'white_concrete')); } }
    },
  });
}

// --- The Funfair: lights, wheels and tents at nightfall ------------------------------------------------------

const striped = (a: string, b = 'white_wool'): Paint => (x, _y, z) => ((x + z) % 2 ? a : b);
/** From horse to horse on a merry-go-round. */
const carousel: Obstacle = (k) => {
  k.c.disc(0, -3, 9, 7, 'spruce_planks'); k.c.disc(0, -4, 9, 7, 'gold_block', 6); k.box(0, -2, 9, 0, 7, 9, 'quartz_pillar'); k.c.disc(0, 7, 9, 8, (x, _y, z) => (Math.floor((Math.atan2(z - 9, x) + 7) / 0.785) % 2 ? 'red_wool' : 'white_wool')); k.c.disc(0, 8, 9, 5, 'red_wool'); k.c.disc(0, 9, 9, 2, 'gold_block');
  for (const [x, h, z, p] of [[0, 0, 3, 'white_concrete'], [-3, 1, 5, 'brown_concrete'], [-4, 0, 9, 'black_concrete'], [-3, 1, 13, 'white_concrete'], [0, 0, 15, 'orange_concrete']] as const) { k.pad(x, h, z, 1, 2, p, 'none'); k.box(x, h - 2, z, x, h - 2, z, 'gold_block'); k.put(x, h - 3, z, 'gold_block'); }
  for (const [x, z] of [[5, 4], [5, 14], [-6, 4], [-6, 14]]) k.lamp(x, 6, z);
  return { len: 18 };
};
/** The rails of a roller coaster, up hill and down. */
const coaster: Obstacle = (k) => { const at = [0, 1, 2, 3, 3, 3, 9, 2, 1, 0, 0, 9, 9, 1, 2, 3, 4, 4, 4, 3]; at.forEach((h, i) => { if (h === 9) return; k.pad(-1, h, i + 1, 3, 1, (x) => (x === 0 ? 'gray_concrete' : 'red_concrete'), 'none'); if (i % 4 === 1) for (const x of [-1, 1]) k.box(x, h - 16, i + 1, x, h - 2, i + 1, 'white_concrete'); }); return { len: 22, up: 3 }; };
/** Cups to hop into, and out of again. */
const cups: Obstacle = (k) => { [[-1, 0, 4, 0], [1, 1, 9, 3], [-1, 0, 14, 5]].forEach(([x, h, z, p]) => { k.c.disc(x * k.side, h - 2, z, 2, 'white_concrete'); k.c.disc(x * k.side, h - 1, z, 2, TOYS[p], 1); for (const [a, b] of [[0, 2], [0, -2], [2, 0], [-2, 0]]) k.tops.push([x * k.side + a, h, z + b]); k.box(x, h - 12, z, x, h - 3, z, 'quartz_pillar'); k.put(x, h - 1, z, 'glowstone'); }); return { len: 18 }; };
/** Over the roofs of the stalls. */
const stalls: Obstacle = (k) => { [[-2, 1, 1, 'red_wool'], [0, 2, 6, 'blue_wool'], [-2, 3, 11, 'lime_wool'], [-1, 4, 16, 'yellow_wool']].forEach(([x, h, z, p]) => { const X = x as number, H = h as number, Z = z as number; k.pad(X, H, Z, 4, 3, (a) => (a % 2 ? p as string : 'white_wool'), 'none'); for (const a of [X, X + 3]) for (const b of [Z, Z + 2]) k.box(a, H - 9, b, a, H - 2, b, 'oak_fence'); k.box(X, H - 8, Z, X + 3, H - 8, Z, 'spruce_planks'); k.put(X + 1, H - 2, Z + 1, 'glowstone'); }); return { len: 20, up: 4 }; };
/** The cabins of a wheel. */
const cabins: Obstacle = (k) => { [[-1, 1, 2, 0], [0, 2, 6, 1], [-1, 3, 10, 2], [0, 2, 14, 3], [-1, 1, 18, 4]].forEach(([x, H, z, p]) => { k.pad(x, H, z, 2, 2, TOYS[p], 'none'); k.box(x, H - 3, z, x + 1, H - 2, z + 1, (_a, y) => (y === H - 2 ? 'white_stained_glass' : TOYS[p])); k.box(x, H - 5, z, x, H - 4, z, 'iron_block'); }); k.c.disc(0, -6, 10, 1, 'iron_block'); return { len: 22, up: 1 }; };
export function drawFunfair(c: Canvas): void {
  const gay = (a: string, b: string, o: Partial<Look> = {}): Look => look({ floor: 'birch_planks', rim: a, pad: striped(a, b), under: 'spruce_planks', beam: 'stripped_birch_log', wall: (x, y, z) => ((x + z + y) % 3 === 0 ? 'white_concrete' : a.replace('_wool', '_concrete')), cut: 'birch', post: 'birch_fence', light: 'glowstone', root: 'pillar', deep: 14, ...o });
  lay(c, {
    y: 62, from: 15,
    stages: [
      { look: gay('red_wool', 'white_wool'), colour: 'red_concrete', main: [stalls, P.hurdles, cups], bonus: [P.rungs, P.zigzag, P.rails] },
      { look: gay('blue_wool', 'light_blue_wool'), colour: 'blue_concrete', main: [carousel, P.steps, P.beams], bonus: [P.caps, P.windows, P.honey] },
      { look: gay('purple_wool', 'magenta_wool'), colour: 'magenta_concrete', main: [P.lowRoof, coaster, P.posts], bonus: [P.ledge, P.swing, P.spiral] },
      { look: gay('orange_wool', 'yellow_wool'), colour: 'orange_concrete', main: [cabins, P.falls, P.spiral], bonus: [P.beat, P.pins, P.upAndOn] },
      { look: gay('black_wool', 'yellow_wool', { floor: 'polished_blackstone_bricks', light: 'ochre_froglight' }), colour: 'yellow_concrete', main: [P.beat, P.needles, P.zigzag], bonus: [P.needles, P.leaps, P.diving] },
    ],
    ends: { look: gay('yellow_wool', 'white_wool'), ways: ENDS },
    scene(real, goal, low) {
      const s = new Clear(real, low), F = 43;
      ground(s, 38, (x, z) => F + Math.max(0, edge(x, z) - 80) * 0.7 + (edge(x, z) > 78 ? hills(x, z, 6, 2) * 4 : 0) - (Math.hypot(x - 30, z + 20) < 11 ? 3 : 0), (x, y, z, deep) => { const a = (Math.atan2(z, x) + Math.PI) / (Math.PI / 4), d = Math.hypot(x, z), way = Math.abs(a - Math.round(a)) * d * 0.785 < 2.6 || Math.abs(d - 34) < 3; return deep === 0 ? (way ? mix('polished_andesite', 3, 'stone_bricks', 1)(x, y, z) : 'grass_block') : deep < 3 ? 'dirt' : 'stone'; }, { y: F - 1, p: 'water' });
      // The great wheel behind the finish.
      const W = 27, wy = goal.y + 6, wz = -16, tint = (i: number) => TOYS[i % 7];
      for (const z of [wz - 3, wz + 3]) { for (let i = 0; i < 360; i++) { const a = i * Math.PI / 180; for (const r of [W, W - 1, W * 0.55]) s.set(Math.round(Math.cos(a) * r), wy + Math.round(Math.sin(a) * r), z, r === W && i % 9 === 0 ? 'glowstone' : 'iron_block'); } for (let i = 0; i < 12; i++) for (let r = 0; r < W; r++) s.set(Math.round(Math.cos(i * Math.PI / 6) * r), wy + Math.round(Math.sin(i * Math.PI / 6) * r), z, r % 6 === 3 ? 'sea_lantern' : 'white_concrete'); for (const d of [-1, 1]) for (let y = F + 1; y < wy; y++) { const x = Math.round(d * (wy - y) * 0.42); s.box(x, y, z + (z < wz ? -1 : 1), x + 1, y, z + (z < wz ? -1 : 1), 'blue_concrete'); } }
      s.box(-1, wy - 1, wz - 4, 1, wy + 1, wz + 4, 'gold_block');
      for (let i = 0; i < 12; i++) { const x = Math.round(Math.cos(i * Math.PI / 6) * W), y = wy + Math.round(Math.sin(i * Math.PI / 6) * W) - 3; s.box(x - 2, y - 3, wz - 2, x + 2, y + 1, wz + 2, (a, h, b) => (h === y + 1 || h === y - 3 ? tint(i) : Math.abs(a - x) === 2 && Math.abs(b - wz) === 2 ? tint(i) : h === y - 2 ? (Math.abs(a - x) === 2 || Math.abs(b - wz) === 2 ? tint(i) : 'glowstone') : null)); }
      // Tents and stalls, lamps on posts, trees with lights in them.
      for (const [x, z, r, p] of [[-26, -30, 11, 'red_wool'], [30, 8, 9, 'blue_wool'], [-28, 8, 9, 'purple_wool'], [6, 32, 8, 'orange_wool'], [-66, 30, 8, 'lime_wool'], [70, -28, 8, 'yellow_wool'], [-40, -70, 8, 'magenta_wool'], [34, 68, 8, 'cyan_wool']] as const) {
        for (let y = 0; y < 5; y++) s.disc(x, F + 1 + y, z, r - 1, (a, _h, b) => (Math.floor((Math.atan2(b - z, a - x) + 7) / 0.524) % 2 ? p : 'white_wool'), r - 2);
        for (let i = 0; i <= r; i++) { const h = F + 6 + Math.round((i / r) ** 1.5 * 10); for (let y = h; y < F + 6 + Math.round(((i + 1) / r) ** 1.5 * 10) + 1; y++) s.disc(x, y, z, r - i, (a, _h, b) => (Math.floor((Math.atan2(b - z, a - x) + 7) / 0.524) % 2 ? p : 'white_wool'), r - i - 1.4); }
        s.pillar(x, F + 16, F + 20, z, 'oak_fence'); s.set(x, F + 21, z, 'gold_block');
      }
      for (let i = 0; i < 48; i++) { const a = (i / 24) * Math.PI * 2, d = i < 24 ? 39 : 29, x = Math.round(Math.cos(a) * d), z = Math.round(Math.sin(a) * d); s.pillar(x, F + 1, F + 5, z, 'spruce_fence'); s.set(x, F + 6, z, 'glowstone'); }
      for (let i = 0; i < 70; i++) { const a = dice(i, 1, 2) * 6.28, d = 42 + dice(i, 2, 2) * 36, x = Math.round(Math.cos(a) * d), z = Math.round(Math.sin(a) * d); let y = 56; while (y > 40 && !real.at(x, y, z)) y--; if (y < F || low(x, z) < y + 9 || Math.abs((((Math.atan2(z, x) + Math.PI) / (Math.PI / 4)) % 1) - 0.5) > 0.42) continue; const h = 4 + Math.floor(dice(i, 3, 2) * 3); s.ball(x, y + h + 1, z, 2.7, (p, q, r) => (dice(p, q, r, 3) < 0.09 ? 'glowstone' : 'persistent_dark_oak_leaves'), 0.8); s.pillar(x, y + 1, y + h, z, 'dark_oak_log'); }
      strew(real, 88, ['grass_block'], ['short_grass', 6, 'dandelion', 1, 'poppy', 1, 'oxeye_daisy', 1, 'azure_bluet', 1], 0.16, 5, 60);
    },
  });
}
export type { Kit };
/** The obstacles that belong to one course alone, by name: for the tests. */
export const OWN: Record<string, Obstacle> = { easy, medium, hard, fallenTree, waterfall, crystals, track, teeth, dominoes, books, pencils, xylophone, cubes, carousel, coaster, cups, stalls, cabins };
