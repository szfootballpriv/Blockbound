import { Canvas, dice, hills, mix, type Face } from './Canvas';
import { Plot, Site, type Pad } from './landKit';

const OLD = mix('stone_bricks', 6, 'mossy_stone_bricks', 2, 'cracked_stone_bricks', 2, 'andesite', 1);
/** A flat place for a house, as high as the land is there. */
export const level = (h: (x: number, z: number) => number, x0: number, z0: number, x1: number, z1: number, blend = 5, up = 0): Pad => [x0, z0, x1, z1, Math.round(h((x0 + x1) / 2, (z0 + z1) / 2)) + up, blend];

/** A round tower one can go up in by a ladder, with a floor every five blocks and teeth on top. Gives back the height of its roof. */
export function tower(s: Plot, x: number, h: number, z: number, r: number, floors: number, wall: (x: number, h: number, z: number) => string | null, floor: string, o: { doors: Face[]; kind?: string; ruin?: number } = { doors: ['south'] }): number {
  const top = h + floors * 5;
  for (let k = h; k <= top; k++) s.disc(x, k, z, r, (a, b, c) => (o.ruin && b > h + o.ruin + hills(a * 2, c * 2, 5, 9) * 9 ? null : wall(a, b, c)), r - 1);
  for (let k = h + 1; k < top; k++) s.disc(x, k, z, r - 1, 'air');
  for (let f = 0; f <= floors; f++) s.disc(x, h + f * 5, z, r - 1, (a, b, c) => (o.ruin && f && dice(a, b, c, 3) < 0.35 ? null : floor));
  for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, tx = Math.round(x + Math.cos(a) * r), tz = Math.round(z + Math.sin(a) * r); if (k % 3 && !o.ruin) s.set(tx, top + 1, tz, wall); }
  for (const d of o.doors) { const [dx, dz] = d === 'north' ? [0, -1] : d === 'south' ? [0, 1] : d === 'east' ? [1, 0] : [-1, 0]; for (let i = r - 1; i <= r + 1; i++) s.box(x + dx * i, h + 1, z + dz * i, x + dx * i, h + 2, z + dz * i, 'air'); }
  // The ladder hangs on a post of its own, in the north-west.
  const q = Math.max(1, Math.round((r - 1) * 0.6));
  s.box(x - q, h + 1, z - q - 1, x - q, top, z - q - 1, wall); s.ladder(x - q, z - q, 'south', h + 1, top);
  for (let f = 0; f < floors; f++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (f % 2 === (dx ? 0 : 1)) s.box(x + dx * r, h + f * 5 + 2, z + dz * r, x + dx * r, h + f * 5 + 3, z + dz * r, (a, b, c) => (s.free(a, b, c) ? null : 'iron_bars'));
  return top;
}

/**
 * Crossroads: four lands that meet at a ruined citadel. Snow in the north,
 * sand in the east, a wood in the south, a swamp in the west, and under all
 * of it old passages that lead into the cellar of the keep.
 */
export function drawCrossroads(c: Canvas): void {
  type Kind = 'snow' | 'desert' | 'forest' | 'swamp';
  const warp = (x: number, z: number) => (hills(x, z, 13, 3) - 0.5) * 18, kind = (x: number, z: number): Kind => (Math.abs(x) + warp(x, z) > Math.abs(z) ? (x > 0 ? 'desert' : 'swamp') : z < 0 ? 'snow' : 'forest');
  const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
  const h = (x: number, z: number): number => {
    const a = x > 0 ? 1.4 + hills(x, z, 17, 11) * 6 : -3.2 + hills(x, z, 9, 12) * 4.6, b = z < 0 ? 4 + hills(x, z, 20, 13) * 10 : 2 + hills(x, z, 18, 14) * 8;
    let y = b + (a - b) * ease((Math.abs(x) + warp(x, z) - Math.abs(z)) / 22 + 0.5);
    // The lake in the snow, and the pool of the oasis.
    y += (-4 - y) * ease((12 - Math.hypot(x - 25, z + 58)) / 5); y += (-3 - y) * ease((6 - Math.hypot(x - 63, z - 24)) / 3);
    return y;
  };
  c.biome = (x, z) => ({ snow: 'snowy_plains', desert: 'desert', forest: 'forest', swamp: 'swamp' })[kind(x, z)];
  const L = (x0: number, z0: number, x1: number, z1: number, b = 5, up = 0) => level(h, x0, z0, x1, z1, b, up);
  const p = {
    lodge: L(-29, -60, -15, -48), cabin: L(12, -45, 21, -36), igloo: L(37, -56, 45, -48, 4), sand1: L(30, 12, 37, 19), sand2: L(42, 15, 51, 24), sand3: L(32, 26, 39, 32), pyramid: [44, -18, 64, 2, 2, 6] as Pad,
    wood: L(7, 43, 18, 53), ruin: L(26, 54, 34, 62), giant: L(-25, 49, -15, 59, 4), camp: L(-6, 64, 6, 72, 4), scout: L(-5, -66, 1, -60, 3), swampHouse: L(-44, -30, -36, -22, 4, 1),
  };
  const starts: [number, number][] = [[26, 64], [-27, 65], [-63, 27], [-66, -27], [-38, -66], [20, -71], [66, -28], [68, 30]], flat = starts.map(([x, z]): Pad => [x - 2, z - 2, x + 2, z + 2, Math.max(0, Math.round(h(x, z))), 4]);
  const paved = (x: number, k: number, z: number) => ({ snow: dice(x, k, z, 5) < 0.45 ? 'snow_block' : 'gravel', desert: dice(x, k, z, 5) < 0.3 ? 'sandstone' : 'smooth_sandstone', forest: dice(x, k, z, 5) < 0.3 ? 'gravel' : 'coarse_dirt', swamp: dice(x, k, z, 5) < 0.3 ? 'packed_mud' : 'mud_bricks' })[kind(x, z)];
  const s = new Site(c, {
    h, sea: -1, low: -16, rim: [68, 13], bed: mix('mud', 3, 'clay', 1, 'dirt', 1),
    skin: (x, k, z) => ({ snow: 'snow_block', desert: 'sand', forest: k < 0 ? 'coarse_dirt' : dice(x, k, z, 1) < 0.06 ? 'podzol' : 'grass_block', swamp: dice(x >> 1, k, z >> 1, 1) < 0.22 ? 'mud' : 'grass_block' })[kind(x, z)],
    soil: (x, _k, z) => ({ snow: 'dirt', desert: 'sandstone', forest: 'dirt', swamp: 'mud' })[kind(x, z)], rock: 'stone', cliff: (x, k, z) => ({ snow: dice(x, k, z, 7) < 0.3 ? 'andesite' : 'stone', desert: dice(0, k, 0, 7) < 0.3 ? 'orange_terracotta' : dice(0, k, 1, 7) < 0.4 ? 'smooth_sandstone' : 'sandstone', forest: dice(x, k, z, 7) < 0.25 ? 'mossy_cobblestone' : 'stone', swamp: dice(x, k, z, 7) < 0.4 ? 'mossy_cobblestone' : 'stone' })[kind(x, z)],
    pads: [[-20, -20, 20, 20, 5, 9], ...Object.values(p), ...flat],
    roads: [
      { at: [[0, -20], [-5, -34], [-9, -46], [-8, -62]], w: 1.4, paint: paved, steps: 'cobblestone', lamps: [14, 'spruce_fence', 'lantern'] }, { at: [[20, 0], [34, 3], [40, 11], [56, 30]], w: 1.4, paint: paved, steps: 'sandstone' },
      { at: [[0, 20], [3, 34], [2, 46], [0, 62]], w: 1.4, paint: paved, steps: 'cobblestone', lamps: [14, 'oak_fence', 'lantern'] }, { at: [[-20, 0], [-31, 0]], w: 1.4, paint: paved, steps: 'mud_brick' },
      { at: [[-9, -46], [12, -40], [36, -44], [47, -26], [40, 11]], w: 1, paint: paved, steps: 'cobblestone' }, { at: [[40, 11], [28, 36], [2, 46], [-20, 46], [-36, 30]], w: 1, paint: paved, steps: 'cobblestone' }, { at: [[-9, -46], [-30, -40], [-40, -20]], w: 1, paint: paved, steps: 'cobblestone' },
    ],
  });
  for (let z = -78; z <= 0; z++) for (let x = 0; x <= 60; x++) if (kind(x, z) === 'snow' && s.ground(x, z) < -1) s.set(x, -1, z, dice(x, 1, z) < 0.15 ? 'packed_ice' : 'ice');
  starts.forEach(([x, z], i) => s.startAt(i, x, z));
  s.dropAt([0, 30], [-30, -4], [31, 6], [-6, -33], [22, -26], [-24, 26], [26, 27], [-25, -27], [12, 13, 6]);
  c.mark('watch', 0, 64 + 34, 30);

  // --- The citadel ---------------------------------------------------------------------------------
  const gone = (x: number, k: number, z: number) => k > 7 && hills(x + z * 2, k * 3, 7, 21) > (x > 2 && z > 2 ? 0.42 : 0.74);
  const wall = (x: number, k: number, z: number) => (gone(x, k, z) ? null : OLD(x, k, z));
  s.box(-20, 5, -20, 20, 5, 20, (x, k, z) => (Math.max(Math.abs(x), Math.abs(z)) > 15 ? OLD(x, k, z) : Math.abs(x) < 2 || Math.abs(z) < 2 ? 'stone_bricks' : dice(x, k, z, 2) < 0.4 ? 'cobblestone' : dice(x, k, z, 2) < 0.7 ? 'grass_block' : 'coarse_dirt'));
  for (const i of [17, 18]) s.walls(-i, 6, -i, i, i === 18 ? 12 : 11, i, (x, k, z) => (k === 12 ? ((x + z) % 2 ? wall(x, k, z) : null) : wall(x, k, z)));
  s.walls(-16, 11, -16, 16, 11, 16, (x, k, z) => (gone(x, k, z) ? null : 'stone_bricks')); s.walls(-16, 10, -16, 16, 10, 16, (x, k, z) => ((x + z) % 5 === 0 && !gone(x, k, z) ? 'stone_bricks' : null));
  for (const [x0, z0, x1, z1] of [[-2, -19, 2, -16], [-2, 16, 2, 19], [-19, -2, -16, 2], [16, -2, 19, 2]]) { s.box(x0, 6, z0, x1, 9, z1, 'air'); }
  s.flight(-15, 5, -13, 'south', 6, 'stone_brick', { under: 'stone_bricks' }); s.flight(15, 5, 13, 'north', 6, 'stone_brick', { under: 'stone_bricks' }); s.flight(-9, 5, 15, 'west', 6, 'stone_brick', { under: 'stone_bricks' });
  for (const [x, z] of [[-17, -17], [17, -17], [-17, 17]] as const) { tower(s, x, 5, z, 4, 3, (a, k, b) => OLD(a, k, b), 'spruce_planks', { doors: [x < 0 ? 'east' : 'west'] }); for (const [dx, dz] of [[-Math.sign(x), 0], [0, -Math.sign(z)]]) s.box(x + dx * 3, 12, z + dz * 3, x + dx * 4, 13, z + dz * 4, 'air'); }
  for (let k = 6; k < 12; k++) s.disc(17, k, 17, 3, 'air');
  for (let k = 5; k < 12; k++) s.disc(17, k, 17, 4, (x, b, z) => (b > 6 + hills(x * 2, z * 2, 5, 4) * 5 ? null : OLD(x, b, z)), 3);
  s.box(12, 6, 15, 14, 8, 16, 'air'); s.box(15, 6, 12, 16, 8, 14, 'air');
  s.heap(13, 6, 13, ['cobblestone', 'mossy_cobblestone', 'stone_bricks'], 8, 4); s.heap(21, 5, 15, ['cobblestone', 'mossy_cobblestone'], 6, 5);
  // The keep: three floors, and a roof one sees everything from.
  s.home({ at: [-6, -6, 6, 6], base: 5, floors: 3, tall: 4, wall: (x, k, z) => OLD(x, k, z), post: 'polished_andesite', floor: 'dark_oak_planks', trim: 'stone_bricks', open: 3, glass: 'iron_bars', kind: 'dark_oak', up: [[-5, 4, 'north'], [5, -4, 'south'], [-5, 4, 'north']], doors: [['south', -1], ['south', 0], ['south', 1], ['north', -1], ['north', 0], ['north', 1], ['east', 0], ['west', 0]] });
  s.parapet(-6, -6, 6, 6, 21, (x, _k, z) => ((x + z) % 2 ? 'stone_bricks' : 'stone_brick_slab')); s.house({ at: [1, -5, 5, -1], base: 20, floors: 1, wall: 'stone_bricks', post: 'polished_andesite', floor: 'dark_oak_planks', kind: 'dark_oak', open: 1, doors: [['west', -3], ['south', 3]] });
  s.fill(-5, -5, 5, 5, 6, 'ruin', 2, 0.35, 4); s.fill(-5, -5, 5, 5, 11, 'store', 3, 0.5, 4);
  s.table(0, 16, -3, 'south'); s.loot(4, 16, 4, 1, 'west'); s.loot(-4, 11, 4, 1, 'north'); s.loot(3, 21, -4, 2, 'south'); s.loot(-3, 6, -5, 0, 'south');
  s.loot(-13, 6, -12, 0, 'east'); s.loot(-17, 11, 17, 0, 'north'); s.loot(17, 16, -15, 1, 'north');
  // Under it: a hall, and a passage into each of the four lands.
  s.vault(-9, -9, 9, 9, -2, 5, OLD, mix('deepslate_tiles', 3, 'cracked_deepslate_tiles', 1));
  for (const x of [-5, 0, 5]) for (const z of [-5, 5]) { s.box(x, -2, z, x, 2, z, 'polished_deepslate'); s.set(x, 1, z, 'soul_lantern'); }
  s.flight(3, -3, -2, 'south', 8, 'deepslate_brick', { under: 'deepslate_bricks', wide: 2, room: 4 }); s.box(3, 6, -2, 4, 6, 5, 'air'); s.box(3, 5, 1, 4, 5, 5, 'air'); s.flight(3, -3, -2, 'south', 8, 'deepslate_brick', { under: 'deepslate_bricks', wide: 2, room: 4 });
  s.set(0, -2, 0, 'chiseled_deepslate'); s.loot(0, -1, 0, 2, 'south'); s.loot(-8, -2, 8, 1, 'north'); s.heap(6, -2, -8, ['barrel', 'decorated_pot', 'bone_block'], 5, 8);
  const way = { floor: mix('cobbled_deepslate', 3, 'gravel', 1, 'mossy_cobblestone', 1), wall: OLD, steps: 'cobbled_deepslate', light: 'soul_lantern', every: 11 };
  s.tunnel([[0, -2, -9], [2, -2, -24], [5, s.ground(5, -40) + 1, -40], [6, s.ground(6, -43) + 1, -43]], 1, way); s.tunnel([[9, -2, 0], [26, -2, -4], [38, 0, -8], [45, 3, -8]], 1, way);
  s.tunnel([[0, -2, 9], [-4, -3, 24], [-9, s.ground(-9, 39) + 1, 39], [-10, s.ground(-10, 42) + 1, 42]], 1, way); s.tunnel([[-9, -2, 0], [-20, -4, -8], [-32, -3, -20], [-38, p.swampHouse[4] + 1, -23]], 1, way);

  // --- The snow ---------------------------------------------------------------------------------------
  let b = p.lodge[4], t = s.home({ at: [-28, -59, -16, -49], base: b, floors: 2, wall: (x, k, z) => ((k - b) % 4 === 1 ? 'stripped_spruce_log' : (x + z) % 7 === 0 ? 'spruce_planks' : 'spruce_log'), post: 'stripped_dark_oak_log', floor: 'spruce_planks', glass: 'white_stained_glass', open: 3, kind: 'spruce', up: [[-27, -50, 'north']], lid: null, doors: [['south', -22], ['south', -21], ['east', -54], ['north', -25]] });
  s.gable(-28, -59, -16, -49, t, 'x', 'snow_brick', 'snow_bricks', 'spruce_planks'); s.box(-18, b + 1, -60, -17, t + 6, -60, 'cobblestone');
  s.fill(-27, -58, -17, -50, b + 1, 'living', 5); s.fill(-27, -58, -17, -50, b + 5, 'study', 6, 0.5); s.bed(-20, b + 5, -57, 'east'); s.bed(-20, b + 5, -55, 'east'); s.loot(-22, b + 1, -58, 0); s.loot(-25, b + 5, -58, 1); s.loot(-17, b + 5, -51, 0, 'west');
  b = p.cabin[4]; t = s.home({ at: [13, -44, 20, -37], base: b, floors: 1, wall: 'spruce_planks', post: 'stripped_spruce_log', floor: 'spruce_planks', glass: 'white_stained_glass', kind: 'spruce', lid: null, doors: [['south', 16], ['west', -41]] });
  s.gable(13, -44, 20, -37, t, 'z', 'snow_brick', 'snow_bricks', 'stripped_spruce_log'); s.fill(14, -43, 19, -38, b + 1, 'kitchen', 7); s.loot(19, b + 1, -43, 0, 'west');
  b = p.igloo[4]; s.ball(41, b + 1, -52, 4, (x, k, z) => (k <= b ? null : Math.hypot(x - 41, k - b - 1, z + 52) > 3 ? 'snow_bricks' : 'air')); s.box(41, b + 1, -49, 41, b + 2, -47, 'air'); s.disc(41, b, -52, 3, 'packed_ice'); s.loot(41, b + 1, -55, 0); s.set(43, b + 1, -52, 'furnace'); s.set(39, b + 1, -52, 'lantern');
  b = p.scout[4]; for (const x of [-4, 0]) for (const z of [-65, -61]) s.box(x, b + 1, z, x, b + 15, z, 'spruce_log'); s.box(-5, b + 11, -66, 1, b + 11, -60, 'spruce_planks'); s.walls(-5, b + 12, -66, 1, b + 12, -60, 'spruce_fence'); s.box(-5, b + 16, -66, 1, b + 16, -60, 'snow_block'); s.box(-4, b + 17, -65, 0, b + 17, -61, 'snow_block'); s.box(-2, b + 1, -64, -2, b + 11, -64, 'spruce_log'); s.ladder(-2, -63, 'south', b + 1, b + 11); s.loot(0, b + 12, -65, 1, 'south');
  // A cave of ice in the hill.
  const gx = -44, gz = -60, gh = s.ground(gx, gz) - 6; s.ball(gx, gh, gz, 7, mix('packed_ice', 4, 'blue_ice', 1, 'snow_block', 1), 0.7); s.ball(gx, gh, gz, 5.6, 'air', 0.7); s.disc(gx, gh - 3, gz, 5, 'packed_ice'); s.box(gx - 5, gh - 4, gz - 5, gx + 5, gh - 4, gz + 5, 'packed_ice');
  s.tunnel([[gx + 3, gh - 2, gz + 1], [gx + 8, gh - 1, gz + 8], [-27, s.ground(-27, -43) + 1, -43]], 1, { floor: 'packed_ice', wall: mix('packed_ice', 2, 'snow_block', 1), steps: 'packed_ice_brick' }); s.loot(gx - 2, gh - 2, gz - 3, 1); for (const [x, z] of [[-3, 1], [2, 3], [1, -4]]) s.set(gx + x, gh - 2, gz + z, 'ice_crystal'); s.set(gx + 3, gh - 2, gz - 2, 'sea_lantern');
  s.grove(-74, -76, 74, -24, 6, 3, (x, k, z, r) => { if (kind(x, z) === 'snow') s.pine(x, k, z, 5 + Math.floor(r * 5), 'persistent_spruce_leaves', 'spruce_log', true); }, 2);

  // --- The sand ----------------------------------------------------------------------------------------
  for (let i = 0; i <= 10; i++) s.box(44 + i, 2 + i, -18 + i, 64 - i, 2 + i, 2 - i, (x, k, z) => (i > 6 && x + z > 48 + (i - 7) * 2 ? null : Math.max(Math.abs(x - 54), Math.abs(z + 8)) === 10 - i && dice(x, k, z, 6) < 0.16 ? null : i % 4 === 3 ? 'chiseled_sandstone' : dice(x, k, z) < 0.2 ? 'cut_sandstone' : 'sandstone'));
  s.vault(50, -12, 58, -4, 3, 4, 'smooth_sandstone', 'cut_sandstone'); s.box(43, 3, -9, 50, 5, -7, 'air'); s.box(43, 2, -9, 50, 2, -7, 'smooth_sandstone'); for (const z of [-10, -6]) s.box(43, 3, z, 43, 6, z, 'chiseled_sandstone'); s.box(43, 6, -10, 43, 6, -6, 'cut_sandstone');
  s.vault(49, -13, 59, -3, -6, 4, mix('sandstone', 3, 'cut_sandstone', 1), 'terracotta'); s.flight(57, -7, -12, 'south', 9, 'sandstone', { under: 'sandstone', room: 4 }); s.box(56, 2, -4, 56, 2, -4, 'cut_sandstone');
  for (const x of [51, 54]) for (const z of [-11, -5]) { s.box(x, -6, z, x, -3, z, 'chiseled_sandstone'); s.set(x, -5, z, 'shroomlight'); } s.loot(50, -6, -4, 1, 'east'); s.table(53, -6, -8, 'south', 'bookshelf'); s.loot(54, 3, -11, 0); s.box(54, 2, -8, 54, 2, -8, 'gold_block'); s.set(51, 3, -5, 'decorated_pot');
  s.tunnel([[49, -6, -9], [44, -4, -14], [36, s.ground(36, -20) + 1, -20]], 1, { floor: 'smooth_sandstone', wall: 'sandstone', steps: 'sandstone' });
  const adobe = { post: 'stripped_acacia_log', floor: 'smooth_sandstone', glass: 'orange_stained_glass', kind: 'sandstone', open: 3 };
  b = p.sand1[4]; t = s.home({ ...adobe, at: [30, 12, 37, 19], base: b, floors: 1, wall: (x, k, z) => (dice(x, k, z) < 0.15 ? 'cut_sandstone' : 'smooth_sandstone'), doors: [['east', 15], ['south', 33]] }); s.parapet(30, 12, 37, 19, t + 1, 'cut_sandstone'); s.ladder(38, 13, 'east', b + 1, t); s.box(37, t + 1, 13, 37, t + 2, 13, 'air'); s.fill(31, 13, 36, 18, b + 1, 'kitchen', 9); s.loot(31, b + 1, 18, 0, 'north'); s.loot(35, t + 1, 14, 0, 'south');
  b = p.sand2[4]; t = s.home({ ...adobe, at: [42, 15, 51, 24], base: b, floors: 2, wall: (x, k, z) => (k === b + 4 ? 'orange_terracotta' : dice(x, k, z) < 0.12 ? 'terracotta' : 'white_terracotta'), up: [[43, 23, 'north']], doors: [['west', 19], ['south', 47], ['south', 48]] }); s.parapet(42, 15, 51, 24, t + 1, 'terracotta'); s.fill(43, 16, 50, 23, b + 1, 'shop', 10); s.fill(43, 16, 50, 23, b + 5, 'living', 11); s.loot(49, b + 1, 16, 0); s.loot(50, b + 5, 22, 1, 'west');
  b = p.sand3[4]; t = s.home({ ...adobe, at: [32, 26, 39, 32], base: b, floors: 1, wall: 'smooth_sandstone', doors: [['north', 35], ['east', 29]] }); s.parapet(32, 26, 39, 32, t + 1, 'cut_sandstone'); s.fill(33, 27, 38, 31, b + 1, 'work', 12); s.loot(33, b + 1, 31, 0, 'east');
  b = s.ground(56, 12); s.box(54, b + 1, 9, 58, b + 1, 13, 'cut_sandstone'); s.box(55, b + 1, 10, 57, b + 1, 12, 'water'); for (const x of [54, 58]) for (const z of [9, 13]) s.box(x, b + 2, z, x, b + 4, z, 'acacia_fence'); s.box(54, b + 5, 9, 58, b + 5, 13, 'orange_terracotta'); s.take(53, 8, 59, 14);
  for (let i = 0; i < 6; i++) { const x = 24 + i * 3, z = -7 - (i % 2), k = s.ground(x, z), n = 3 + Math.floor(dice(x, 1, z) * 6); s.box(x, k + 1, z, x, k + n, z, 'cut_sandstone'); if (n > 6) s.box(x - 1, k + n, z, x + 1, k + n, z, 'smooth_sandstone_slab'); s.take(x, z, x, z); }
  s.grove(56, 16, 70, 32, 5, 31, (x, k, z, r) => s.palm(x, k, z, 5 + Math.floor(r * 3), r < 0.5 ? 1 : -1), 0); b = s.ground(69, 16); s.box(66, b + 1, 14, 70, b + 1, 18, (x, _k, z) => (x === 66 || z === 14 || x === 70 ? 'orange_wool' : null)); s.box(66, b + 2, 14, 70, b + 2, 18, (x, _k, z) => (x === 66 || z === 14 || x === 70 ? 'white_wool' : null)); s.box(66, b + 3, 14, 70, b + 3, 18, (x) => (x % 2 ? 'orange_wool' : 'white_wool')); s.box(66, b, 14, 70, b, 18, 'sandstone'); s.loot(68, b + 1, 15, 0); s.take(65, 13, 71, 19);
  s.grove(24, -70, 76, 70, 7, 32, (x, k, z, r) => { if (kind(x, z) !== 'desert') return; if (r < 0.6) s.box(x, k, z, x, k + 1 + Math.floor(r * 3), z, 'cactus'); else if (r < 0.75) s.rock(x, k, z, 1.8, 'sandstone'); }, 1);

  // --- The wood ------------------------------------------------------------------------------------------
  b = p.wood[4]; t = s.home({ at: [8, 44, 17, 52], base: b, floors: 2, wall: (x, k, z) => ((k - b) % 4 === 0 || (x + z) % 4 === 0 ? 'stripped_oak_log' : k < b + 4 ? 'cobblestone' : 'white_terracotta'), post: 'oak_log', floor: 'oak_planks', glass: 'light_blue_stained_glass', open: 4, kind: 'oak', up: [[9, 51, 'north']], lid: null, doors: [['west', 48], ['north', 13], ['south', 13]] });
  s.gable(8, 44, 17, 52, t, 'x', 'dark_oak', 'dark_oak_planks', 'stripped_oak_log'); s.fill(9, 45, 16, 51, b + 1, 'work', 13); s.fill(9, 45, 16, 51, b + 5, 'living', 14); s.loot(16, b + 1, 45, 0, 'west'); s.loot(16, b + 5, 50, 1, 'west'); s.heap(19, s.ground(19, 47) + 1, 47, ['oak_log', 'oak_log_x', 'oak_log_z'], 7, 2); s.take(18, 46, 22, 50);
  b = p.ruin[4]; tower(s, 30, b, 58, 4, 2, (x, k, z) => OLD(x, k, z), 'oak_planks', { doors: ['west', 'north'], ruin: 5 }); s.loot(31, b + 1, 60, 1, 'north'); s.loot(32, b + 6, 58, 0, 'west'); s.box(32, b + 5, 58, 32, b + 5, 58, 'stone_bricks'); s.heap(35, s.ground(35, 60) + 1, 60, ['mossy_cobblestone', 'cobblestone'], 5, 3);
  // The giant with a hut in its branches, and a bridge to its neighbour.
  const giant = (x: number, z: number, n: number) => { const k = s.ground(x, z) + 1; s.box(x - 1, k - 1, z - 1, x + 1, k + n, z + 1, 'oak_wood'); for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) s.box(x + dx, k - 1, z + dz, x + dx, k + Math.floor(dice(x + dx, 1, z + dz) * 3), z + dz, 'oak_wood'); s.ball(x, k + n + 2, z, 7, (a, q, d) => (q < k + n - 1 ? null : dice(a, q, d, 5) < 0.9 ? 'persistent_oak_leaves' : null), 0.7); return k; };
  const g1 = giant(-20, 54, 14), g2 = giant(-34, 62, 13), deck = g1 + 8; s.disc(-20, deck, 54, 5, (x, _k, z) => (Math.max(Math.abs(x + 20), Math.abs(z - 54)) <= 1 ? null : 'oak_planks')); s.disc(-20, deck + 1, 54, 5, 'oak_fence', 4); s.ladder(-20, 56, 'south', g1, deck); s.box(-20, deck + 1, 57, -20, deck + 1, 57, 'air');
  s.disc(-34, deck, 62, 4, (x, _k, z) => (Math.max(Math.abs(x + 34), Math.abs(z - 62)) <= 1 ? null : 'oak_planks')); s.disc(-34, deck + 1, 62, 4, 'oak_fence', 3); for (let i = 0; i <= 10; i++) { const x = -23 - i, z = Math.round(55 + i * 0.5); s.box(x, deck + 1, z, x, deck + 2, z + 1, 'air'); s.box(x, deck, z, x, deck, z + 1, 'oak_slab_top'); }
  s.prune(-20, deck + 1, 54, 5, 3); s.prune(-34, deck + 1, 62, 4, 3);
  s.loot(-18, deck + 1, 51, 1, 'south'); s.loot(-35, deck + 1, 65, 0, 'north'); void g2; s.take(-38, 50, -14, 67);
  b = p.camp[4]; for (const [x, z] of [[-4, 66], [3, 67]]) { for (let i = 0; i < 3; i++) { s.box(x - 2 + i, b + 1 + i, z - 1, x - 2 + i, b + 1 + i, z + 2, 'green_wool'); s.box(x + 2 - i, b + 1 + i, z - 1, x + 2 - i, b + 1 + i, z + 2, 'green_wool'); } s.box(x - 1, b + 1, z + 2, x + 1, b + 1, z + 2, 'green_wool'); s.set(x, b + 2, z + 2, 'green_wool'); } s.loot(-4, b + 1, 67, 0, 'north'); s.set(0, b + 1, 65, 'campfire'); s.set(3, b + 1, 68, 'barrel');
  s.grove(-70, 22, 70, 76, 5, 33, (x, k, z, r) => { if (kind(x, z) !== 'forest') return; if (r < 0.5) s.tree(x, k, z, 'oak', 4 + Math.floor(r * 6), 2.7); else if (r < 0.75) s.tree(x, k, z, 'birch', 5 + Math.floor((r - 0.5) * 8), 2.3); else if (r < 0.86) s.tree(x, k, z, 'dark_oak', 6, 3.4); else if (r < 0.93) s.rock(x, k, z, 1.9, mix('mossy_cobblestone', 2, 'stone', 1)); }, 1);

  // --- The swamp -----------------------------------------------------------------------------------------
  const deckOf = (x0: number, z0: number, x1: number, z1: number) => { s.box(x0, 2, z0, x1, 2, z1, (x, k, z) => (dice(x, k, z, 2) < 0.05 ? 'mangrove_slab_top' : 'mangrove_planks')); for (let z = z0; z <= z1; z += 3) for (let x = x0; x <= x1; x += 3) for (let k = 1; k > -6 && (s.free(x, k, z) || k > s.ground(x, z)); k--) s.set(x, k, z, 'mangrove_log'); s.take(x0 - 1, z0 - 1, x1 + 1, z1 + 1); };
  const hut = (x0: number, z0: number, x1: number, z1: number, doors: [Face, number][], salt: number, kindOf: string, roof: string) => { deckOf(x0 - 2, z0 - 2, x1 + 2, z1 + 2); const q = s.home({ at: [x0, z0, x1, z1], base: 2, floors: 1, wall: (x, k, z) => ((x + z + k) % 5 === 0 ? 'stripped_mangrove_log' : 'dark_oak_planks'), post: 'mangrove_log', floor: 'mangrove_planks', glass: 'green_stained_glass', kind: 'mangrove', open: 2, lid: null, doors, plinth: 'mangrove_log' }); s.gable(x0, z0, x1, z1, q, 'x', roof, `${roof}_planks`, 'mangrove_planks'); s.fill(x0 + 1, z0 + 1, x1 - 1, z1 - 1, 3, kindOf, salt); };
  deckOf(-62, -1, -31, 1); deckOf(-49, 1, -47, 12); deckOf(-60, -18, -58, -1); deckOf(-57, 12, -46, 14); s.flight(-30, 1, 0, 'west', 1, 'mangrove');
  hut(-62, -28, -55, -20, [['south', -59], ['south', -58], ['east', -24]], 15, 'study', 'dark_oak'); s.loot(-61, 3, -27, 1, 'south'); s.set(-56, 3, -27, 'cauldron'); hut(-64, 10, -58, 17, [['east', 13]], 16, 'store', 'mangrove'); s.loot(-63, 3, 11, 0, 'east'); hut(-49, 15, -42, 21, [['north', -47], ['north', -46], ['east', 18]], 17, 'living', 'mangrove'); s.loot(-43, 3, 20, 0, 'west');
  for (const [x, z] of [[-34, -2], [-46, 2], [-61, -2], [-50, 10]]) { s.set(x, 3, z, 'mangrove_fence'); s.set(x, 4, z, 'lantern'); }
  b = p.swampHouse[4]; for (const [x, z] of [[-43, -29], [-37, -29], [-43, -23], [-37, -28], [-40, -30], [-43, -26]]) { const n = 2 + Math.floor(dice(x, 2, z) * 4); s.box(x, b + 1, z, x, b + n, z, OLD); } s.box(-43, b, -29, -37, b, -23, OLD); s.loot(-42, b + 1, -28, 0, 'east'); s.set(-38, b + 1, -27, 'decorated_pot');
  // A boat that went aground.
  b = 0; for (let i = -6; i <= 6; i++) { const w = i < -4 ? 1 : 2, z = -40 + i, tilt = i > 2 ? 1 : 0; for (const q of [-w - 1, w + 1]) s.box(-68 + q, b - 1, z, -68 + q, b + 1 + tilt, z, 'dark_oak_planks'); s.box(-68 - w, b - 1, z, -68 + w, b - 1, z, 'spruce_planks'); s.box(-68 - w, b, z, -68 + w, b + 3, z, 'air'); } s.box(-69, b, -47, -67, b + 1, -47, 'dark_oak_planks'); s.box(-70, b - 1, -33, -66, b + 2, -33, 'dark_oak_planks'); s.box(-68, b, -40, -68, b + 8, -40, 'dark_oak_log'); s.box(-71, b + 6, -40, -65, b + 6, -40, 'dark_oak_log_x'); s.box(-70, b + 3, -40, -66, b + 5, -40, (x, k, z) => (dice(x, k, z) < 0.25 ? null : 'white_wool')); s.loot(-68, b, -34, 0, 'north'); s.take(-73, -48, -63, -32); s.flight(-64, b - 1, -40, 'west', 1, 'dark_oak'); s.box(-65, b, -40, -65, b + 2, -40, 'air');
  s.grove(-76, -60, -22, 60, 7, 34, (x, k, z, r) => { if (kind(x, z) !== 'swamp') return; if (r < 0.35) s.tree(x, k, z, 'mangrove', 5, 3.1); else if (r < 0.6) s.dead(x, k, z, 5, 'dark_oak_log'); else if (r < 0.75) { const n = 5 + Math.floor(r * 3); s.box(x, k, z, x, k + n, z, 'mushroom_stem'); s.disc(x, k + n + 1, z, 3, 'red_mushroom_block'); s.disc(x, k + n, z, 3.4, 'red_mushroom_block', 2.5); } else if (r < 0.9) s.shrub(x, k, z, 'persistent_mangrove_leaves', 1); }, 1);
  for (let z = -60; z <= 60; z++) for (let x = -76; x < -20; x++) if (s.ground(x, z) < -1 && s.free(x, 0, z) && dice(x, 9, z) < 0.07) s.set(x, 0, z, 'lily_pad');
  s.strew(0.3, 41, (x, k, z, r) => { switch (kind(x, z)) { case 'snow': return r < 0.5 ? 'snow' : null; case 'desert': return r < 0.16 ? 'dead_bush' : r < 0.26 ? 'short_dry_grass' : null; case 'forest': return r < 0.6 ? 'short_grass' : r < 0.72 ? 'fern' : r < 0.77 ? 'poppy' : r < 0.82 ? 'dandelion' : r < 0.86 ? 'large_fern' : r < 0.9 ? 'oxeye_daisy' : null; default: return k < 0 ? null : r < 0.5 ? 'short_grass' : r < 0.58 ? 'blue_orchid' : r < 0.64 ? 'brown_mushroom' : r < 0.7 ? 'red_mushroom' : null; } });
  s.hide(84, 1);
  s.mend();
}
