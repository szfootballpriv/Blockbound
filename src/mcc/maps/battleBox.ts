import { BOX_KITS } from '../games';
import { Canvas, dice, id, mix, type Face, type Paint } from './Canvas';
import { Twin } from './twin';

/**
 * Battle Box is played in a box: high walls all round, a room for each side
 * behind glass at either end, nine blocks of wool in the middle, a way past
 * it left and right with something to heal at half-way, and higher ground
 * over that. Both halves are the same, turned about the middle. Red has the
 * southern end (side 0).
 */
export const Y = 64;
/** Half the width inside the walls, where the glass stands, and where the rooms end. */
export const WIDE = 15, GLASS = 20, BACK = 28, HIGH = 9;

export const sides = (n: string, side: number): string => n.replace('TEAM', side ? 'blue' : 'red');

/** Nine blocks of white wool in a frame, raised by one, with steps all round. */
export function middle(c: Canvas, frame: Paint, base: Paint, step: string, y = Y + 1): void {
  c.box(-3, y - 2, -3, 3, y - 1, 3, base);
  c.box(-3, y, -3, 3, y, 3, frame);
  c.box(-1, y, -1, 1, y, 1, 'white_wool');
  c.box(-1, y - 1, -1, 1, y - 1, 1, 'glowstone');
  for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) { c.slab(i, y, s * 4, step); c.slab(s * 4, y, i, step); }
  c.mark('goal', 0, y, 0);
  c.zone('loose', -1, y, -1, 1, y, 1);
  // A lid of glass: for the first seconds nobody gets at it.
  c.box(-1, y + 1, -1, 1, y + 1, 1, 'glass');
  c.zone('lid', -1, y + 1, -1, 1, y + 1, 1);
}

export interface Room { wall: Paint; floor: Paint; roof: Paint; pillar: string; shelf: string; sign: string; light: string }

/** Where a side waits: five kits on the back wall, glass towards the middle. */
export function rooms(c: Canvas, t: Twin, o: Room): void {
  const w = 6;
  t.box(-w - 1, Y - 1, GLASS, w + 1, Y, BACK + 1, o.floor);
  t.box(-w, Y, GLASS + 1, w, Y, BACK, (x, _y, z) => (Math.abs(x) === w || z === GLASS + 1 || z === BACK ? 'TEAM_terracotta' : typeof o.floor === 'string' ? o.floor : o.floor(x, Y, z)));
  t.box(-w, Y + 1, GLASS, w, Y + 5, BACK, 'air');
  t.walls(-w - 1, Y + 1, GLASS, w + 1, Y + 5, BACK + 1, o.wall);
  t.box(-w - 1, Y + 6, GLASS, w + 1, Y + 6, BACK + 1, o.roof);
  for (const x of [-w - 1, w + 1]) for (const z of [GLASS, BACK + 1]) t.box(x, Y + 1, z, x, Y + 6, z, o.pillar);
  // The front: all glass.
  t.box(-w, Y + 1, GLASS, w, Y + 4, GLASS, 'TEAM_stained_glass');
  t.box(-w, Y + 5, GLASS, w, Y + 5, GLASS, 'TEAM_wool');
  t.zone('gate', -w, Y + 1, GLASS, w, Y + 4, GLASS);
  t.zone('room', -w, Y + 1, GLASS + 1, w, Y + 5, BACK);
  // The kits, each in a niche of the side's colour.
  t.box(-w, Y + 1, BACK + 1, w, Y + 4, BACK + 1, 'TEAM_wool');
  BOX_KITS.forEach((k, i) => {
    const x = (i - 2) * 2;
    t.box(x, Y + 1, BACK, x, Y + 1, BACK, o.pillar);
    face(c, x, Y + 2, BACK, o.shelf, 'shelf');
    face(c, x, Y + 3, BACK, o.sign, 'wall_sign');
    t.mark('kit', x, Y + 2, BACK, { tag: k });
  });
  for (const x of [-5, -3, -1, 1, 3, 5]) t.box(x, Y + 1, BACK, x, Y + 3, BACK, o.pillar);
  // Lamps over the kits, in the ceiling and low in the side walls.
  t.box(-w, Y + 4, BACK, w, Y + 4, BACK, (x, y, z) => (x % 2 === 0 ? o.light : typeof o.wall === 'string' ? o.wall : o.wall(x, y, z)));
  for (const x of [-w - 1, w + 1]) for (const z of [GLASS + 3, GLASS + 6]) t.box(x, Y + 2, z, x, Y + 2, z, o.light);
  for (const x of [-4, 0, 4]) for (const z of [GLASS + 2, GLASS + 4, GLASS + 6]) t.set(x, Y + 6, z, o.light);
  for (const x of [-3, 3]) t.set(x, Y, GLASS + 4, o.light);
  for (const x of [-3, -1, 1, 3]) { t.mark('start', x + Math.sign(x), Y + 1, GLASS + 3, { yaw: Math.PI }); t.mark('line', x * 1.5, Y + 1, GLASS + 1, { yaw: 0 }); }
}
/** Something on the back wall that looks into the room. */
function face(c: Canvas, x: number, y: number, z: number, wood: string, what: 'shelf' | 'wall_sign'): void {
  const name = (f: Face) => (what === 'shelf' && f === 'south' ? `${wood}_shelf` : `${wood}_${what}_${f}`);
  c.set(x, y, z, name('north')); c.set(-x, y, -z, name('south'));
}

/** Ground, and walls all round it as high as one sees. */
export function shell(c: Canvas, t: Twin, floor: Paint, under: Paint, wall: Paint, top: Paint, low = Y + 1): void {
  c.box(-WIDE - 1, Y - 2, -GLASS - 1, WIDE + 1, Y - 1, GLASS + 1, under);
  c.box(-WIDE, Y, -GLASS, WIDE, Y, GLASS, floor);
  c.box(-WIDE - 2, Y - 1, -GLASS - 1, -WIDE - 1, Y + HIGH, GLASS + 1, wall); c.box(WIDE + 1, Y - 1, -GLASS - 1, WIDE + 2, Y + HIGH, GLASS + 1, wall);
  t.box(-WIDE - 2, Y - 1, GLASS, WIDE + 2, Y + HIGH, GLASS + 1, wall);
  c.box(-WIDE - 2, Y + HIGH + 1, -GLASS - 1, -WIDE - 1, Y + HIGH + 1, GLASS + 1, top); c.box(WIDE + 1, Y + HIGH + 1, -GLASS - 1, WIDE + 2, Y + HIGH + 1, GLASS + 1, top);
  t.box(-WIDE - 2, Y + HIGH + 1, GLASS, WIDE + 2, Y + HIGH + 1, GLASS + 1, top);
  c.zone('build', -WIDE, low, -GLASS + 1, WIDE, Y + HIGH - 1, GLASS - 1);
  c.mark('watch', 0, Y + HIGH + 4, 0);
}

/** Quartz and copper, lit up: steps, bridges and long views. */
export function drawCrossfire(c: Canvas): void {
  c.biome = () => 'warm_ocean';
  const t = new Twin(c, sides);
  const tiles = (x: number, _y: number, z: number) => ((x + z) & 1 ? 'smooth_quartz' : 'quartz_bricks'), cut = mix('waxed_cut_copper', 5, 'waxed_exposed_cut_copper', 2);
  shell(c, t, tiles, 'smooth_stone', (x, y, z) => (y === Y + 4 ? 'waxed_cut_copper' : (x + z) % 6 === 0 ? 'quartz_pillar' : 'quartz_bricks'), 'waxed_cut_copper');
  // Lines on the floor that lead to the middle, in the colour of whose half it is.
  t.box(-1, Y, 5, 1, Y, 19, (x, _y, z) => (x === 0 ? 'TEAM_terracotta' : z % 4 === 0 ? 'sea_lantern' : 'smooth_quartz'));
  t.box(-14, Y, 1, 14, Y, 1, 'waxed_cut_copper'); c.box(-14, Y, 0, 14, Y, 0, 'waxed_copper_grate');
  rooms(c, t, { wall: 'quartz_bricks', floor: tiles, roof: 'smooth_quartz', pillar: 'quartz_pillar', shelf: 'birch', sign: 'birch', light: 'sea_lantern' });
  middle(c, 'waxed_chiseled_copper', 'smooth_quartz', 'waxed_cut_copper');
  // Cover: two blocks to duck behind before the middle, and a wall with a gap farther back.
  for (const x of [-6, 6]) { t.box(x - 1, Y + 1, 6, x + 1, Y + 2, 6, 'quartz_bricks'); t.box(x - 1, Y + 3, 6, x + 1, Y + 3, 6, 'smooth_quartz_slab'); }
  t.box(-2, Y + 1, 11, 2, Y + 1, 11, 'chiseled_quartz_block'); t.box(-2, Y + 2, 11, 2, Y + 2, 11, 'smooth_quartz_slab');
  t.box(-9, Y + 1, 13, -6, Y + 3, 13, 'quartz_bricks'); t.box(6, Y + 1, 13, 9, Y + 3, 13, 'quartz_bricks');
  // Along both walls: a copper gallery on pillars, with stairs up from each room and a drop to the middle. Below it a passage with the potion.
  c.box(-WIDE, Y + 4, -11, -11, Y + 4, 11, cut); c.box(11, Y + 4, -11, WIDE, Y + 4, 11, cut);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) for (let x = 13; x <= WIDE; x++) { t.box(s * x, Y + 1, 15 - i, s * x, Y + i, 15 - i, 'quartz_bricks'); t.stair(s * x, Y + 1 + i, 15 - i, 'waxed_cut_copper', 'north'); }
    for (const z of [2, 6, 10]) t.box(s * 11, Y + 1, z, s * 11, Y + 3, z, 'quartz_pillar');
    for (let z = 1; z <= 11; z++) if (z < 4 || z > 6) t.set(s * 11, Y + 5, z, z === 2 || z === 9 ? 'waxed_chiseled_copper' : 'waxed_copper_grate');
    t.box(s * 12, Y + 3, 4, s * 14, Y + 3, 4, (x) => (Math.abs(x) === 13 ? 'waxed_copper_bulb' : null));
    // From the gallery straight over the middle, broken off half-way.
    c.box(s * 6, Y + 4, -1, s * 10, Y + 4, 1, cut);
  }
  t.box(13, Y + 1, 0, 13, Y + 1, 0, 'waxed_chiseled_copper'); t.mark('potion', 13, Y + 2, 0);
  for (const [x, z] of [[-11, 17], [11, 17], [-4, 16], [4, 16]]) { t.set(x, Y + 1, z, 'quartz_pillar'); t.set(x, Y + 2, z, 'lantern'); }
}

/** The court of a ruin: grass between old stones, a gallery, a fallen tower, trees that look over the wall. */
export function drawOvergrown(c: Canvas): void {
  c.biome = () => 'lush_caves';
  const t = new Twin(c, sides);
  const old = mix('mossy_stone_bricks', 5, 'stone_bricks', 4, 'cracked_stone_bricks', 3), rock = mix('stone', 5, 'andesite', 2, 'mossy_cobblestone', 2);
  c.isle(0, Y - 1, 0, 40, (x, _y, z) => (Math.hypot(x, z) < 36 ? 'grass_block' : 'moss_block'), 'dirt', rock, 11, 0.5);
  shell(c, t, (x, _y, z) => (dice(Math.abs(x), 1, Math.abs(z), 6) < 0.16 ? 'moss_block' : 'grass_block'), 'dirt', (x, y, z) => (y > Y + 6 && dice(x, y, z, 13) < (y - Y - 6) * 0.24 ? 'mossy_cobblestone' : old(x, y, z)), (x, y, z) => (dice(x, y, z, 14) < 0.55 ? old(x, y, z) : null));
  // Paths of old slabs.
  t.box(-1, Y, 5, 1, Y, 19, (x, y, z) => (dice(x, y, z, 2) < 0.8 ? old(x, y, z) : null));
  t.box(2, Y, 0, 14, Y, 1, (x, y, z) => (dice(x, y, z, 4) < 0.7 ? old(x, y, z) : null));
  rooms(c, t, { wall: old, floor: old, roof: old, pillar: 'chiseled_stone_bricks', shelf: 'spruce', sign: 'spruce', light: 'shroomlight' });
  middle(c, 'chiseled_stone_bricks', old, 'mossy_stone_brick');
  // Cover: broken walls, no two alike, and stumps of pillars.
  t.box(-9, Y + 1, 8, -4, Y + 2, 8, old); t.box(-9, Y + 3, 8, -8, Y + 3, 8, old);
  t.box(3, Y + 1, 12, 7, Y + 2, 12, old); t.box(6, Y + 3, 12, 7, Y + 3, 12, old);
  t.box(-2, Y + 1, 13, -2, Y + 3, 13, 'chiseled_stone_bricks'); t.box(6, Y + 1, 6, 6, Y + 2, 6, old); t.set(6, Y + 3, 6, 'moss_carpet');
  t.box(-6, Y + 1, 16, -5, Y + 1, 16, 'mossy_cobblestone');
  // East of the southern room: a gallery on arches, steps up at the near end, a jump down to the middle. West: a tunnel through a fallen tower.
  t.box(11, Y + 4, -5, WIDE, Y + 4, 12, old);
  for (let i = 0; i < 4; i++) for (let x = 13; x <= WIDE; x++) { t.box(x, Y + 1, 16 - i, x, Y + i, 16 - i, 'stone_bricks'); t.stair(x, Y + 1 + i, 16 - i, 'stone_brick', 'north'); }
  for (const z of [-5, 0, 5, 10]) t.box(11, Y + 1, z, 11, Y + 3, z, 'chiseled_stone_bricks');
  for (const z of [-5, -4, -1, 6, 7, 10, 11]) t.set(11, Y + 5, z, 'mossy_stone_brick_wall');
  t.box(12, Y + 4, -5, 14, Y + 5, -5, (x, y, z) => (y === Y + 5 ? 'mossy_stone_brick_wall' : old(x, y, z)));
  t.box(13, Y + 1, 2, 13, Y + 1, 2, 'chiseled_stone_bricks'); t.mark('potion', 13, Y + 2, 2);
  for (const z of [-3, 3, 8]) t.set(13, Y + 3, z, 'lantern');
  // Green.
  const green = new Set([id('grass_block'), id('moss_block')]);
  for (let z = -GLASS + 1; z < GLASS; z++) for (let x = -WIDE; x <= WIDE; x++) {
    if (c.at(x, Y + 1, z) !== 0 || Math.max(Math.abs(x), Math.abs(z)) < 5 || !green.has(c.at(x, Y, z))) continue;
    const r = dice(x * Math.sign(z || 1), 1, Math.abs(z), 21);
    if (r < 0.09) c.set(x, Y + 1, z, 'short_grass'); else if (r < 0.12) c.set(x, Y + 1, z, 'fern'); else if (r < 0.15) c.set(x, Y + 1, z, 'moss_carpet');
  }
  for (const [x, z] of [[21, 10], [22, -9], [20, 1]]) { t.set(x, Y, z, 'grass_block'); c.tree(x, Y, z, 'oak', 9, 4.2); c.tree(-x, Y, -z, 'oak', 9, 4.2); }
}
