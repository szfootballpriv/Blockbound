import { dice, hills, mix, type Canvas, type Paint } from './Canvas';
import { piece } from './stamp';
import { brook, cave, flight, land, lay, loot, mound, ring, roof, starts, storeys, strew } from './skyKit';

// --- Blossom: temples on a mountain ------------------------------------------------------------

const STONE = mix('stone', 6, 'andesite', 3, 'tuff', 2, 'mossy_cobblestone', 1);
function cherry(c: Canvas, x: number, y: number, z: number, high: number, crown: number): void {
  c.tree(x, y, z, 'cherry', high, crown);
  for (let i = 0; i < crown * 5; i++) { const dx = Math.round((dice(x, i, z, 8) - 0.5) * crown * 2), dz = Math.round((dice(z, i, x, 9) - 0.5) * crown * 2); if (Math.hypot(dx, dz) > 1.5 && Math.hypot(dx, dz) < crown + 0.5) c.add(x + dx, y + high - crown + 1, z + dz, 'persistent_cherry_leaves'); }
}
/** Red posts with beams over them, that one walks through. */
function gate(c: Canvas, y: number, z: number, w = 3, along: 'x' | 'z' = 'x'): void {
  const p = (a: number, h: number, what: Paint) => (along === 'x' ? c.set(a, h, z, what) : c.set(z, h, a, what));
  for (const a of [-w, w]) { p(a, y, 'polished_blackstone'); for (let h = y + 1; h <= y + 4; h++) p(a, h, 'red_concrete'); }
  for (let a = -w - 1; a <= w + 1; a++) p(a, y + 4, 'red_concrete'); for (let a = -w - 2; a <= w + 2; a++) p(a, y + 5, 'black_concrete');
  p(0, y + 3, 'lantern_hanging');
}
export function drawBlossom(c: Canvas): void {
  c.biome = () => 'cherry_grove';
  const grass = 'grass_block', petals = ['pink_petals', 6, 'short_grass', 3, 'pink_tulip', 1, 'azure_bluet', 1], path = mix('stone_bricks', 4, 'mossy_stone_bricks', 1, 'polished_andesite', 2);
  const home = piece((p) => {
    // A hill with a tea house on it and a grotto under it, and a brook over the edge.
    land(p, 0, 1, 11, { top: (x, z) => mound(-5, 5, 5, 2.6, 1)(x, z), skin: grass, soil: 'dirt', rock: STONE, salt: 3, deep: 1.1 });
    p.box(-1, 0, -9, 1, 0, 2, (x, y, z) => (p.at(x, y, z) && !p.at(x, y + 1, z) ? path(x, y, z) : null));
    flight(p, 2, 1, 6, 'west', 5, 'stone_brick', 1, 'stone_bricks', 4);
    p.box(-8, 5, 4, -3, 5, 9, 'cherry_planks');
    for (const [x, z] of [[-8, 4], [-3, 4], [-8, 9], [-3, 9]]) p.pillar(x, 6, 8, z, 'stripped_mangrove_log');
    p.box(-8, 9, 4, -3, 9, 9, 'dark_oak_planks'); roof(p, -6, 9, 6, 4, 4, 'dark_oak', 'dark_oak_planks'); p.set(-5, 8, 6, 'lantern_hanging');
    // From the tea house a walk juts out towards the middle.
    p.box(-8, 5, 3, -6, 5, -3, 'cherry_planks'); for (const z of [-3, 1]) { p.pillar(-8, 0, 4, z, 'stripped_mangrove_log'); p.set(-8, 6, z, 'cherry_fence'); p.set(-8, 7, z, 'lantern'); }
    cave(p, [[-3, 1, 0], [-4, 1, 4], [-4, 1, 8]], 1.4, 'moss_block'); p.set(-6, 2, 5, 'shroomlight'); p.set(-2, 2, 7, 'shroomlight');
    gate(p, 1, -6); cherry(p, 6, 1, 3, 5, 3);
    brook(p, 4, 0, 8, 'south', 1); p.disc(4, 0, 8, 1.6, (x, y, z) => (p.at(x, y - 1, z) ? 'water' : null));
    loot(p, -7, 6, 8, 0, 'east'); loot(p, -4, 1, 9, 0, 'north'); loot(p, 6, 1, -2, 0, 'west');
    starts(p, [[-1, -2], [1, -2], [1, 0], [3, -4]]); strew(p, 13, [grass], petals, 0.5, 4);
  });
  const needle = piece((p) => {
    // A finger of rock, with a ledge half way down it.
    land(p, 0, 0, 4.6, { skin: mix(grass, 4, 'moss_block', 2), soil: 'dirt', rock: STONE, salt: 12, deep: 3.4 });
    p.disc(0, -6, 0, 4.4, (x, y, z) => (Math.hypot(x, z) > 2.2 ? mix('moss_block', 2, 'stone', 3)(x, y, z) : null)); p.disc(0, -7, 0, 3.4, STONE); p.disc(0, -8, 0, 2.6, STONE);
    for (let y = -5; y <= -3; y++) p.disc(0, y, 0, 4.4, 'air', 2.1); for (let y = -5; y <= -1; y++) p.disc(0, y, 0, 2, STONE);
    p.pillar(0, -5, 0, 3, 'ladder'); p.box(0, -5, 2, 0, -1, 2, 'stone'); p.set(0, 0, 2, grass); p.box(0, -2, 4, 0, -1, 4, 'air');
    cherry(p, -1, 1, -2, 4, 3); loot(p, 2, 1, 1, 1, 'south'); loot(p, 0, -5, -3, 2, 'north'); p.set(3, -5, 1, 'lantern'); strew(p, 6, [grass, 'moss_block'], petals, 0.6, 5);
  });
  const shrine = piece((p) => {
    land(p, 0, 0, 7.5, { skin: mix(grass, 5, 'moss_block', 2), soil: 'dirt', rock: STONE, salt: 17, deep: 1.2 });
    p.box(-4, 0, -4, 4, 0, 4, path);
    const [low, high] = storeys(p, 0, 0, 0, [3, 2], { floor: 'cherry_planks', post: 'red_concrete', wall: 'white_concrete', beam: 'dark_oak_planks', roof: 'dark_oak', cap: 'dark_oak_planks', light: 'lantern_hanging', eaves: 1 });
    loot(p, -1, low, -1, 1, 'south'); loot(p, -1, high, 0, 2, 'east');
    brook(p, 5, 0, 1, 'east'); strew(p, 9, [grass, 'moss_block'], petals, 0.45, 6);
  });
  // What is left of the bridges that once led up to the mountain.
  const arch = piece((p) => {
    p.box(-2, 0, -4, 2, 0, 4, (x, y, z) => (Math.abs(x) === 2 && dice(x, y, z, 3) < 0.35 ? null : Math.abs(z) === 4 && dice(x, 1, z, 4) < 0.5 ? null : path(x, y, z)));
    for (let d = 1; d <= 9; d++) { const r = Math.max(1, 3.2 - d * 0.5); p.box(-1, -d, -Math.round(r), 1, -d, Math.round(r), STONE); }
    for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) { p.set(x, 0, z, 'stone_bricks'); p.set(x, 1, z, 'stone_brick_wall'); } p.set(2, 2, -2, 'lantern'); p.set(-2, 2, 2, 'lantern');
    loot(p, 0, 1, 0, 3, 'south');
  });
  const stump = piece((p) => { land(p, 0, 0, 3.6, { skin: 'moss_block', soil: STONE, rock: STONE, salt: 20, deep: 2.2 }); cherry(p, -1, 1, -1, 3, 2); loot(p, 1, 1, 1, 2, 'south'); strew(p, 5, ['moss_block'], petals, 0.7, 7); });
  const middle = piece((p) => {
    // A mountain with a flat top: steps up on four sides, tunnels through it, and the pagoda over everything.
    land(p, 0, 0, 19, { top: (_x, _z, d) => (d < 8.6 ? 10 : Math.max(0, 10 - (d - 8.6) * 2.3)), skin: grass, soil: mix('dirt', 2, 'stone', 2), rock: STONE, salt: 31, deep: 0.8, rough: 0.12 });
    for (const f of ['north', 'south', 'east', 'west'] as const) { const s = { north: [0, 17], south: [0, -17], east: [-17, 0], west: [17, 0] }[f]; flight(p, s[0], 1, s[1], f, 10, 'stone_brick', 1, STONE, 5); }
    p.box(-7, 10, -7, 7, 10, 7, (x, y, z) => (Math.hypot(x, z) < 8.4 ? path(x, y, z) : null));
    cave(p, [[11, 1, 11], [0, 1, 0], [-11, 1, -11]], 1.5, 'mossy_cobblestone'); cave(p, [[11, 1, -11], [0, 1, 0], [-11, 1, 11]], 1.5, 'mossy_cobblestone'); cave(p, [[-0.5, 1, 0], [0.5, 1, 0]], 4.5, path, 5);
    for (const [x, z] of [[3, 3], [-3, -3], [3, -3], [-3, 3]]) { p.pillar(x, 1, 5, z, 'stripped_mangrove_log'); p.set(x, 4, z, 'shroomlight'); } for (const s of [-1, 1]) for (const q of [-1, 1]) p.set(s * 8, 4, q * 8, 'shroomlight');
    const [hall, top] = storeys(p, 0, 10, 0, [5, 3], { floor: 'cherry_planks', post: 'red_concrete', wall: 'white_concrete', beam: 'dark_oak_planks', roof: 'dark_oak', cap: 'gold_block', light: 'lantern_hanging' });
    gate(p, 11, 8, 2); gate(p, 11, -8, 2); gate(p, 11, 8, 2, 'z'); gate(p, 11, -8, 2, 'z');
    loot(p, 0, top, 0, 4, 'south'); loot(p, -3, hall, 3, 3, 'north'); loot(p, 3, hall, 3, 3, 'north'); loot(p, 0, 1, 0, 3, 'south'); loot(p, 13, 1, 5, 2, 'west'); loot(p, -13, 1, -5, 2, 'east');
    for (const [x, z, h] of [[14, -6, 5], [-14, 6, 5], [6, 14, 5], [-6, -14, 5]]) cherry(p, x, 1, z, h, 3.4);
    strew(p, 21, [grass], petals, 0.45, 8);
  });
  lay(c, { home, far: 60, middle, high: -3, between: [...ring(8, 0.5, 43, [4, -2], needle, shrine), ...ring(4, 0, 30, -2, arch), ...ring(4, 1, 31, -3, stump)] });
}

// --- Copperworks: airships round a clock tower over an engine ------------------------------------

/** A wheel with teeth that stands upright, across z. */
function cog(c: Canvas, x: number, y: number, z: number, r: number, p: Paint): void {
  for (let a = -r - 1; a <= r + 1; a++) for (let b = -r - 1; b <= r + 1; b++) { const d = Math.hypot(a, b), t = Math.atan2(b, a) * 8 / Math.PI; if ((d <= r && d > r - 1.6) || (d > r - 0.4 && d <= r + 1.2 && Math.round(t) % 2 === 0) || d < 1 || (d < r && (a === 0 || b === 0))) c.set(x + a, y + b, z, p); }
}
/** One that lies flat and can be walked on. */
function wheel(c: Canvas, y: number, r: number, rim: Paint, in_: Paint): void {
  c.disc(0, y, 0, r, (x, h, z) => (Math.hypot(x, z) > r - 1.2 ? pickOf(rim, x, h, z) : Math.abs(x) <= 1 || Math.abs(z) <= 1 || Math.hypot(x, z) < 2 ? pickOf(rim, x, h, z) : pickOf(in_, x, h, z)));
  for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; c.disc(Math.round(Math.cos(a) * (r + 1)), y, Math.round(Math.sin(a) * (r + 1)), 0.6, rim); }
}
const pickOf = (p: Paint, x: number, y: number, z: number): string | null => (typeof p === 'string' ? p : p(x, y, z));
export function drawCopperworks(c: Canvas): void {
  c.biome = () => 'windswept_hills';
  const cut = mix('waxed_cut_copper', 6, 'waxed_copper_block', 2, 'waxed_exposed_cut_copper', 1), old = mix('waxed_oxidized_cut_copper', 4, 'waxed_weathered_cut_copper', 2, 'waxed_oxidized_copper', 1), tile = mix('deepslate_tiles', 5, 'cracked_deepslate_tiles', 1, 'polished_deepslate', 2);
  const home = piece((p) => {
    // An airship at anchor: a hold below deck, a cabin with a deck of its own on top, and a striped balloon over it all.
    const wide = (z: number): number => (z < -6 ? 10 + z : z > 7 ? 4 : 5);
    for (let z = -9; z <= 9; z++) for (let d = 0; d <= 6; d++) {
      const h = wide(z) - [0, 0, 0, 0, 1, 2, 3][d]; if (h < 0 || (d > 1 && z < -9 + d)) continue;
      for (let x = -h; x <= h; x++) { const shell = Math.abs(x) === h || z === 9 || z === -9 + d || d >= 4; p.set(x, -d, z, d === 0 ? (Math.abs(x) === h ? 'stripped_dark_oak_log_z' : 'spruce_planks') : shell ? (d === 2 ? 'stripped_spruce_log_z' : 'dark_oak_planks') : 'air'); }
    }
    for (let z = -8; z <= 9; z++) for (const s of [-1, 1]) if (z % 4 || z < -6) p.set(s * wide(z), 1, z, 'spruce_fence'); else p.set(s * wide(z), 1, z, 'dark_oak_planks');
    for (const s of [-1, 1]) { p.box(s * 5, -2, 2, s * 5, -2, 3, 'glass'); p.box(s * 5, 1, -2, s * 5, 1, -1, 'air'); }
    p.box(0, 0, -10, 0, 0, -13, 'stripped_spruce_log_z');
    for (let z = -11; z <= 11; z++) for (let x = -6; x <= 6; x++) for (let y = -5; y <= 5; y++) { const d = Math.hypot(x / 6, y / 4.6, z / 10.6); if (d <= 1 && d > 0.74) p.set(x, 15 + y, z, (((z + 40) >> 1) & 1) ? 'orange_wool' : 'white_wool'); }
    for (const [x, z] of [[-5, -4], [5, -4], [-5, 4], [5, 4]]) { p.set(x, 1, z, 'dark_oak_planks'); p.pillar(x, 2, 12, z, 'iron_chain'); }
    p.walls(-3, 1, 4, 3, 3, 8, (x, y, z) => (z === 4 && Math.abs(x) <= 1 && y < 3 ? null : y === 2 && Math.abs(x) >= 2 && z === 6 ? 'glass' : 'spruce_planks'));
    p.box(-3, 4, 4, 3, 4, 8, 'dark_oak_planks'); p.set(0, 3, 6, 'lantern_hanging'); for (let x = -3; x <= 3; x++) p.set(x, 5, 8, 'spruce_fence'); for (let z = 6; z <= 7; z++) for (const s of [-3, 3]) p.set(s, 5, z, 'spruce_fence');
    p.pillar(-2, 1, 4, 3, 'ladder_north');
    p.pillar(3, -3, 0, 1, 'ladder_north'); p.pillar(3, -3, -1, 2, 'dark_oak_log'); p.set(0, -1, 4, 'lantern_hanging'); p.set(0, -1, -3, 'lantern_hanging'); p.box(-3, -3, 7, -2, -2, 7, 'barrel'); p.set(3, -3, 6, 'barrel');
    loot(p, -3, -3, 3, 0, 'east'); loot(p, 2, 5, 7, 0, 'north'); loot(p, 0, 1, -7, 0, 'south');
    cog(p, 0, 2, 10, 2, cut); p.set(0, 2, 9, 'waxed_copper_block');
    starts(p, [[-2, -2], [2, -4], [-2, 0], [1, 0]]);
  });
  const gears = piece((p) => {
    // Three wheels on one shaft.
    wheel(p, 0, 5.4, cut, 'waxed_copper_grate'); wheel(p, 6, 3.8, 'waxed_exposed_cut_copper', 'waxed_exposed_copper_grate'); wheel(p, -6, 4.4, old, 'waxed_oxidized_copper_grate');
    for (let y = -11; y <= 8; y++) p.disc(0, y, 0, 1, (x, _y, z) => (x && z ? null : 'waxed_copper_block')); p.set(0, 9, 0, 'end_rod');
    p.pillar(0, -5, 6, 2, 'ladder');
    for (const [x, y, z] of [[1, 2, 0], [-1, 2, 0], [1, -3, 0], [-1, 8, 0]]) p.set(x, y, z, 'waxed_copper_bulb_lit');
    loot(p, 0, 1, -3, 1, 'north'); loot(p, 0, 7, -3, 2, 'north'); loot(p, 3, -5, 0, 1, 'east');
  });
  const works = piece((p) => {
    // A workshop with a yard on its roof, and its furnaces hanging below.
    p.box(-6, 0, -5, 6, 0, 5, tile); p.box(-5, -1, -4, 5, -1, 4, tile); p.box(-3, -2, -3, 3, -4, 3, old); p.box(-1, -5, -1, 1, -9, 1, 'bricks'); for (const s of [-1, 1]) p.box(s * 3, -3, -1, s * 3, -3, 1, 'shroomlight');
    p.walls(-4, 1, -3, 4, 4, 3, (x, y, z) => { const k = Math.min(Math.abs(x), Math.abs(z)); return k <= 1 && y < 4 ? null : y === 2 ? 'orange_stained_glass' : 'bricks'; });
    p.box(-5, 5, -4, 5, 5, 4, cut); for (let x = -5; x <= 5; x += 2) for (const s of [-4, 4]) p.set(x, 6, s, 'waxed_cut_copper_slab'); for (let z = -2; z <= 2; z += 2) for (const s of [-5, 5]) p.set(s, 6, z, 'waxed_cut_copper_slab');
    p.pillar(3, 1, 5, 2, 'ladder_north'); p.box(-3, 6, -2, -2, 9, -1, 'bricks'); p.set(-3, 10, -2, 'campfire'); p.set(-2, 10, -1, 'campfire');
    cog(p, 0, 3, 5, 2, 'waxed_copper_block'); cog(p, 0, 3, -5, 2, 'waxed_copper_block'); p.box(-1, 1, 5, 1, 3, 5, 'air'); p.box(-1, 1, -5, 1, 3, -5, 'air');
    p.set(-3, 1, 0, 'blast_furnace'); p.set(-3, 1, 1, 'smithing_table'); p.set(0, 4, 0, 'lantern_hanging'); loot(p, 2, 1, -1, 1, 'south'); loot(p, 2, 6, -2, 2, 'south');
  });
  const lift = piece((p) => {
    p.box(-2, 0, -2, 2, 0, 2, (x, _y, z) => (Math.abs(x) === 2 || Math.abs(z) === 2 ? 'waxed_cut_copper' : 'waxed_copper_grate')); p.box(-1, -1, -1, 1, -1, 1, cut); p.set(0, -2, 0, 'waxed_copper_bulb_lit');
    for (const [x, z] of [[-2, -2], [2, 2], [-2, 2], [2, -2]]) p.pillar(x, 1, 9, z, 'iron_chain'); p.box(-3, 10, -3, 3, 10, 3, 'dark_oak_planks'); p.ball(0, 13, 0, 3, 'red_wool'); p.set(1, 1, -1, 'barrel'); loot(p, 0, 1, 1, 3, 'south');
  });
  const pipe = piece((p) => {
    // A length of pipe, open at both ends: on top of it or through it.
    for (let z = -6; z <= 6; z++) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); if (d === 2 && Math.abs(x) + Math.abs(y) < 4) p.set(x, y, z, Math.abs(z) % 6 === 0 ? 'waxed_copper_block' : old(x, y, z)); }
    for (const s of [-1, 1]) { p.box(s * 2, 0, -3, s * 2, 0, 3, (_x, _y, z) => (z % 2 ? 'waxed_oxidized_copper_grate' : null)); }
    p.set(0, 1, 0, 'lantern_hanging'); p.pillar(1, -1, 2, -4, 'ladder_west'); loot(p, 0, -1, 0, 3, 'north'); loot(p, 0, 3, 3, 1, 'north'); p.set(0, 1, 0, 'waxed_copper_bulb_lit');
  });
  const middle = piece((p) => {
    // A plate with the tower on it; below it the engine room, and round that a catwalk.
    p.disc(0, 0, 0, 15, (x, y, z) => (Math.hypot(x, z) > 13.6 ? cut(x, y, z) : Math.abs(x) <= 1 || Math.abs(z) <= 1 ? 'waxed_exposed_cut_copper' : tile(x, y, z))); p.disc(0, -1, 0, 14, old);
    for (let y = -2; y >= -6; y--) p.disc(0, y, 0, 11, (x, h, z) => (h === -6 ? tile(x, h, z) : Math.hypot(x, z) > 9.6 ? (h === -3 && Math.round(Math.atan2(z, x) * 8 / Math.PI) % 2 ? 'orange_stained_glass' : mix('deepslate_bricks', 4, 'waxed_copper_block', 1)(x, h, z)) : 'air'));
    for (let d = 7; d <= 12; d++) p.disc(0, -d, 0, 11 - (d - 6) * 1.7, d % 2 ? old : tile);
    for (const s of [-1, 1]) { p.box(-1, -5, s * 9, 1, -3, s * 12, 'air'); p.box(s * 9, -5, -1, s * 12, -3, 1, 'air'); p.box(-1, -6, s * 9, 1, -6, s * 19, 'waxed_copper_grate'); p.box(s * 9, -6, -1, s * 19, -6, 1, 'waxed_copper_grate'); }
    p.disc(0, -6, 0, 20, (x, _y, z) => (p.at(x, -6, z) ? null : 'waxed_cut_copper'), 17.4); for (let k = 0; k < 16; k++) { const a = (k + 0.5) * Math.PI / 8; p.pillar(Math.round(Math.cos(a) * 19.4), -5, -4, Math.round(Math.sin(a) * 19.4), (_x, y) => (y === -4 ? 'waxed_copper_bulb_lit' : 'waxed_cut_copper')); }
    // The engine: a fire behind glass, and two ladders up to the plate.
    p.box(-2, -5, -2, 2, -2, 2, 'waxed_copper_block'); p.box(-1, -4, -2, 1, -3, 2, 'orange_stained_glass'); p.box(-2, -4, -1, 2, -3, 1, 'orange_stained_glass'); p.box(-1, -4, -1, 1, -3, 1, 'lava');
    for (const s of [-1, 1]) { p.pillar(s * 7, -5, -1, 7 * s, 'waxed_cut_copper'); p.pillar(s * 7, -5, 0, 6 * s, s > 0 ? 'ladder_north' : 'ladder'); cog(p, s * 5, -4, s * -7, 2, 'waxed_exposed_copper'); }
    p.walls(-4, 1, -4, 4, 20, 4, (x, y, z) => { const a = Math.abs(x), b = Math.abs(z), k = Math.min(a, b); return a === 4 && b === 4 ? 'waxed_copper_block' : (y <= 3 && k <= 1) || (y >= 12 && y <= 14 && k <= 1) || (y >= 17 && y <= 19 && k <= 2) ? null : y % 6 === 4 ? cut(x, y, z) : mix('deepslate_bricks', 5, 'deepslate_tiles', 2)(x, y, z); });
    for (const y of [6, 11, 16]) p.box(-3, y, -3, 3, y, 3, 'spruce_planks');
    p.pillar(3, 1, 16, 3, 'ladder_north');
    // A gallery all round the tower; the clocks hang over it.
    p.box(-7, 11, -7, 7, 11, 7, (x, _y, z) => (Math.max(Math.abs(x), Math.abs(z)) < 5 ? null : Math.max(Math.abs(x), Math.abs(z)) === 7 ? 'waxed_cut_copper' : 'waxed_copper_grate')); for (const [x, z] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) { p.pillar(x, 12, 13, z, 'waxed_copper_block'); p.set(x, 14, z, 'waxed_copper_bulb_lit'); }
    for (const [x, z] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) p.pillar(x, 1, 10, z, 'waxed_cut_copper');
    for (const s of [-1, 1]) for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (Math.hypot(a, b) <= 3.3) { const hand = (a === 0 && b >= 0 && b < 3) || (b === 0 && a >= 0 && a < 2), face = hand ? 'black_concrete' : Math.hypot(a, b) > 2.6 ? 'gold_block' : 'white_concrete'; p.set(a, 24 + b, s * 5, face); p.set(s * 5, 24 + b, a, face); }
    p.box(-4, 20, -4, 4, 28, 4, (x, y, z) => (y === 20 || Math.max(Math.abs(x), Math.abs(z)) === 4 ? cut(x, y, z) : null)); roof(p, 0, 28, 0, 6, 6, 'waxed_oxidized_cut_copper', 'gold_block');
    p.set(0, 19, 0, 'lantern_hanging'); for (const y of [5, 10, 15]) p.set(0, y, 0, 'waxed_copper_bulb_lit');
    loot(p, 0, 17, 0, 4, 'south'); loot(p, 0, 12, -2, 3, 'south'); loot(p, -2, 7, 0, 3, 'east'); loot(p, 0, 1, 0, 2, 'south'); loot(p, 0, -5, 5, 3, 'south'); loot(p, 0, -5, -5, 3, 'north');
    for (const [x, z] of [[-9, -8], [9, 8], [-8, 9], [8, -9]]) { p.pillar(x, 1, 5, z, 'waxed_cut_copper'); p.set(x, 6, z, 'waxed_copper_bulb_lit'); }
    cog(p, 9, 4, -8, 3, 'waxed_exposed_copper'); cog(p, -9, 4, 8, 3, 'waxed_exposed_copper'); loot(p, 11, 1, 2, 2, 'west'); loot(p, -11, 1, -2, 2, 'east');
  });
  lay(c, { home, far: 59, middle, high: -3, between: [...ring(8, 0.5, 42, [1, -2], gears, works), ...ring(8, 0, 30, [-6, -3], pipe, lift)] });
}

// --- Frostfall: a palace on a broken glacier ----------------------------------------------------

function firs(c: Canvas, x: number, y: number, z: number, high: number): void {
  for (let h = high, r = 0.5; h >= 2; h--, r = r >= 2.6 ? 1.2 : r + 0.7) c.disc(x, y + h, z, r, (a, b, d) => (dice(a, b, d, 6) < 0.93 ? 'persistent_spruce_leaves' : null));
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) for (let h = high + 1; h > 1; h--) if (c.at(x + dx, y + h, z + dz)) { if (dice(x + dx, h, z + dz, 7) < 0.8) c.set(x + dx, y + h + 1, z + dz, 'snow'); break; }
  c.pillar(x, y, y + high - 1, z, 'spruce_log');
}
/** A spike of ice, leaning a little. */
function spike(c: Canvas, x: number, y: number, z: number, high: number, r: number, salt = 0): void {
  const lx = (dice(x, 1, z, salt) - 0.5) * high * 0.3, lz = (dice(x, 2, z, salt) - 0.5) * high * 0.3;
  for (let h = -1; h <= high; h++) { const t = Math.max(0, h) / high; c.disc(Math.round(x + lx * t), y + h, Math.round(z + lz * t), r * (1 - t), mix('packed_ice', 6, 'blue_ice', 2)); }
}
/** Ice that hangs from the underside of what is there. */
function icicles(c: Canvas, r: number, much: number, salt: number): void {
  for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) { if (dice(x, 1, z, salt) > much) continue; for (let y = -26; y < 0; y++) if (c.at(x, y, z)) { const n = 2 + Math.floor(dice(x, 2, z, salt) * 5); c.pillar(x, y - n, y - 1, z, 'blue_ice'); break; } }
}
export function drawFrostfall(c: Canvas): void {
  c.biome = () => 'snowy_plains';
  const top = 'snow_block', deep = mix('packed_ice', 5, 'snow_block', 2, 'blue_ice', 1), rock = mix('stone', 4, 'packed_ice', 3, 'blue_ice', 1), ice = mix('packed_ice', 6, 'blue_ice', 1, 'snow_block', 1);
  const home = piece((p) => {
    // A ridge along the back that one walks up from its end, an ice cave under it, and a round house of snow.
    land(p, 0, 2, 11.5, { top: (x, z) => Math.max(0, Math.min(6, 6.6 - Math.max(0, x + 3) * 0.62 - Math.abs(z - 5) * 1.5)), skin: top, soil: deep, rock, salt: 41, deep: 1.1 });
    for (let y = 0; y <= 4; y++) for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) { const d = Math.hypot(x, y * 1.05, z); if (d <= 3.9 && d > 2.9 && !(x > 0 && Math.abs(z) <= 1 && y <= 2)) p.set(x - 6, 1 + y, z - 1, dice(x, y, z, 2) < 0.12 ? 'packed_ice' : 'snow_block'); else if (d <= 2.9) p.set(x - 6, 1 + y, z - 1, 'air'); }
    p.set(-6, 3, -1, 'lantern_hanging');
    cave(p, [[3, 1, 1], [2, -1, 4], [-2, -3, 7]], 1.5, 'packed_ice'); p.set(-4, -2, 8, 'sea_lantern'); p.set(0, 0, 7, 'sea_lantern');
    firs(p, 7, 1, -1, 6); spike(p, 7, 1, 8, 6, 1.6, 4); icicles(p, 14, 0.16, 6);
    loot(p, -8, 1, -1, 0, 'east'); loot(p, -3, 7, 6, 0, 'north'); loot(p, -3, -3, 8, 0, 'north');
    starts(p, [[0, -4], [2, -4], [0, -2], [3, -2]]);
  });
  const arch = piece((p) => {
    // A bow of ice between two stumps.
    for (const s of [-1, 1]) land(p, 0, s * 6, 3.6, { skin: top, soil: deep, rock, salt: 45 + s, deep: 1.6 });
    for (let z = -6; z <= 6; z++) { const h = Math.min(5, 7 - Math.abs(z)); for (let x = -1; x <= 1; x++) { p.box(x, Math.max(1, h - 1 - (Math.abs(z) > 3 ? 1 : 0)), z, x, h, z, 'packed_ice'); p.set(x, h, z, x ? 'snow_block' : 'packed_ice'); } }
    spike(p, -3, 1, 7, 5, 1.3, 5); spike(p, 3, 1, -7, 6, 1.4, 6); icicles(p, 10, 0.3, 9);
    for (const z of [-2, 2]) p.pillar(1, 2, 3, z, 'blue_ice');
    loot(p, 0, 6, 0, 2, 'east'); loot(p, 2, 1, 7, 1, 'north'); p.set(-2, 1, -7, 'soul_lantern');
  });
  const wood = piece((p) => {
    land(p, 0, 0, 7.5, { top: mound(1, 1, 4, 1.4, 0.95), skin: top, soil: deep, rock, salt: 46, deep: 1.2 });
    firs(p, 3, 4, 3, 6); firs(p, -5, 1, -2, 7); firs(p, 2, 1, -5, 5); loot(p, 0, 5, 1, 2, 'north');
    cave(p, [[-5, 1, 2], [1, 1, 1], [4, 1, -3]], 1.2, 'packed_ice', 2); loot(p, 1, 1, 2, 1, 'north'); p.set(-1, 2, 0, 'sea_lantern'); icicles(p, 9, 0.2, 10);
  });
  const floe = piece((p) => { land(p, 0, 0, 3.8, { skin: 'snow_block', soil: deep, rock: 'blue_ice', salt: 52, deep: 2 }); spike(p, -2, 1, -1, 5, 1.3, 8); loot(p, 1, 1, 0, 3, 'south'); icicles(p, 5, 0.4, 12); });
  const middle = piece((p) => {
    // A crevasse round the palace with bridges over it, and a frozen hall under the throne.
    land(p, 0, 0, 20, { skin: top, soil: deep, rock, salt: 55, deep: 0.85, rough: 0.12 });
    for (let z = -13; z <= 13; z++) for (let x = -13; x <= 13; x++) { const k = Math.max(Math.abs(x), Math.abs(z)), n = Math.min(Math.abs(x), Math.abs(z)), e = 11.6 + hills(x, z, 3, 8) * 0.8; if (k < e || k > e + 1.8) continue; if (n <= 1) { p.set(x, 0, z, 'packed_ice'); p.box(x, -1, z, x, -24, z, 'air'); if (n === 1) p.set(x, 0, z, 'packed_ice_bricks'); } else p.box(x, 0, z, x, -24, z, 'air'); }
    const tower = (x: number, z: number): void => {
      for (let y = 1; y <= 11; y++) p.disc(x, y, z, 2.4, ice, 1.4); p.disc(x, 0, z, 2.4, 'packed_ice'); p.disc(x, 11, z, 2.4, 'packed_ice');
      // Round inside, with a ladder to a lookout on top.
      const lz = z + Math.sign(-z), dz = Math.sign(-z); p.pillar(x, 1, 11, lz, dz > 0 ? 'ladder_north' : 'ladder'); p.box(x, 1, lz + dz, x, 11, lz + dz, 'packed_ice'); p.box(x + Math.sign(-x), 1, z, x + Math.sign(-x) * 3, 2, z, 'air');
      for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) p.pillar(x + a, 11, 14, z + b, 'packed_ice'); for (let i = 0, k = 3.4; k > 0; i++, k -= 0.7) p.disc(x, 15 + i, z, k, 'blue_ice'); p.set(x, 14, z, 'sea_lantern');
    };
    p.box(-8, 0, -8, 8, 0, 8, mix('packed_ice', 1, 'snow_block', 3));
    p.walls(-8, 1, -8, 8, 6, 8, (x, y, z) => { const k = Math.min(Math.abs(x), Math.abs(z)); return k <= 2 && y <= 4 - (k === 2 ? 1 : 0) ? null : y >= 3 && y <= 4 && k >= 4 && k <= 5 ? 'light_blue_stained_glass' : ice(x, y, z); });
    for (const s of [-1, 1]) for (let k = -8; k <= 8; k += 2) { p.set(k, 7, s * 8, 'snow_block'); p.set(s * 8, 7, k, 'snow_block'); }
    p.box(-7, 6, -7, 7, 6, 7, (x, _y, z) => (Math.max(Math.abs(x), Math.abs(z)) >= 5 ? 'packed_ice' : null));
    for (const [x, z] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) tower(x, z);
    for (let i = 0; i < 4; i++) p.box(-4 + i, 1 + i, -4 + i, 4 - i, 1 + i, 4 - i, i === 3 ? 'blue_ice' : 'snow_block');
    for (let i = 0; i < 4; i++) for (const s of [-1, 0, 1]) { p.slab(s, 1 + i, -5 + i, 'smooth_quartz'); p.slab(s, 1 + i, 5 - i, 'smooth_quartz'); }
    for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { p.pillar(x, 1, 9, z, 'packed_ice'); p.set(x, 5, z, 'sea_lantern'); }
    for (let i = 0; i < 9; i++) { p.disc(0, 10 + i * 2, 0, 5.6 - i * 0.6, 'blue_ice', 5.6 - i * 0.6 - 1.2); p.disc(0, 11 + i * 2, 0, 5.4 - i * 0.6, 'packed_ice', 5.4 - i * 0.6 - 1.2); }
    cave(p, [[-0.5, -5, 0], [0.5, -5, 0]], 6, mix('packed_ice', 4, 'blue_ice', 2), 4); cave(p, [[-6, 1, 5], [-6, -5, -1], [0, -5, 0]], 1.3, 'packed_ice'); cave(p, [[6, 1, -5], [6, -5, 1], [0, -5, 0]], 1.3, 'packed_ice');
    for (const [x, z] of [[3, 3], [-3, -3]]) { spike(p, x, -4, z, 3, 1.1, 11); } p.set(3, -1, -3, 'sea_lantern'); p.set(-3, -1, 3, 'sea_lantern');
    loot(p, 0, 5, 0, 4, 'south'); loot(p, 0, -5, 0, 3, 'south'); loot(p, 6, 1, 1, 3, 'west'); loot(p, 0, 7, 6, 2, 'north'); loot(p, 0, 7, -6, 3, 'south'); loot(p, 3, 1, -16, 2, 'south'); loot(p, -3, 1, 16, 2, 'north');
    p.pillar(5, 1, 6, 7, 'ladder_north'); p.pillar(-5, 1, 6, -7, 'ladder');
    for (const [x, z] of [[16, 5], [-16, -5], [5, -16], [-5, 16]]) firs(p, x, 1, z, 6); spike(p, 15, 1, -7, 7, 1.7, 9); spike(p, -15, 1, 7, 7, 1.7, 10); icicles(p, 20, 0.12, 13);
  });
  lay(c, { home, far: 60, middle, high: -3, between: [...ring(8, 0.5, 43, [-1, 2], arch, wood), ...ring(8, 0, 30, [-3, -4], floe)] });
}
