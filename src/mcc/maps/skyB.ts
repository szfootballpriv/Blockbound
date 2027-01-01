import { dice, hills, mix, type Canvas } from './Canvas';
import { piece } from './stamp';
import { brook, cave, flight, land, lay, loot, mound, ring, roof, starts, strew } from './skyKit';

// --- Castaway: a volcano among lagoons and wrecks ------------------------------------------------

function palm(c: Canvas, x: number, y: number, z: number, high: number, lean: [number, number]): void {
  let px = x, pz = z;
  for (let h = 0; h <= high; h++) { px = Math.round(x + lean[0] * (h / high) ** 2); pz = Math.round(z + lean[1] * (h / high) ** 2); c.set(px, y + h, pz, 'jungle_log'); }
  const t = y + high, leaf = 'persistent_jungle_leaves';
  c.set(px, t + 1, pz, leaf);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (let k = 1; k <= (dx && dz ? 2 : 4); k++) c.add(px + dx * k, t + (k < 3 ? 1 : k === 3 ? 0 : -1), pz + dz * k, leaf);
}
const CORAL = ['tube_coral_block', 'brain_coral_block', 'bubble_coral_block', 'fire_coral_block', 'horn_coral_block'];
/** A pool of clear water with sand and coral at the bottom. */
function lagoon(c: Canvas, x: number, z: number, r: number, salt: number): void {
  c.disc(x, -2, z, r, (a, y, b) => (dice(a, y, b, salt) < 0.25 ? CORAL[Math.floor(dice(a, 9, b, salt) * 5)] : 'sand')); c.disc(x, -1, z, r - 0.8, 'water'); c.disc(x, 0, z, r, 'water'); c.disc(x, 1, z, r, 'air');
}
export function drawCastaway(c: Canvas): void {
  c.biome = () => 'beach';
  const sand = mix('sand', 9, 'sandstone', 1), below = mix('sandstone', 5, 'smooth_sandstone', 2, 'stone', 1), rock = mix('stone', 4, 'andesite', 2, 'prismarine', 2), basalt = mix('basalt', 3, 'smooth_basalt', 3, 'blackstone', 3, 'deepslate', 1);
  const home = piece((p) => {
    // A hut on stilts over a lagoon, and a smugglers' cave.
    land(p, 0, 1, 11, { skin: sand, soil: 'sandstone', rock: below, salt: 61, deep: 1.1 });
    lagoon(p, 4, 6, 3.4, 5);
    for (const [x, z] of [[1, 3], [7, 3], [1, 9], [7, 9], [4, 9], [4, 3]]) p.pillar(x, -2, 8, z, 'stripped_jungle_log');
    p.box(0, 5, 2, 8, 5, 10, 'bamboo_mosaic'); p.walls(1, 6, 3, 7, 8, 9, (x, y, z) => ((x === 1 || x === 7) && (z === 3 || z === 9) ? 'stripped_jungle_log' : z === 3 && Math.abs(x - 4) <= 1 && y < 8 ? null : x === 1 && z === 6 && y < 8 ? null : y === 7 && Math.abs(x - 4) !== 3 ? null : 'bamboo_planks'));
    roof(p, 4, 9, 6, 4, 4, 'bamboo', 'hay_block'); p.set(4, 8, 6, 'lantern_hanging');
    flight(p, -5, 1, 6, 'east', 5, 'jungle', 1); for (const z of [5, 7]) { p.pillar(-1, 0, 4, z, 'jungle_log'); p.pillar(-3, 0, 2, z, 'jungle_log'); }
    // A jetty from the hut towards the middle.
    p.box(6, 5, 1, 8, 5, -4, 'jungle_planks'); for (const z of [-4, -1]) { p.pillar(8, 0, 4, z, 'jungle_log'); p.set(8, 6, z, 'jungle_fence'); p.set(8, 7, z, 'lantern'); }
    cave(p, [[-5, 1, -4], [-5, -3, 1], [-2, -4, 4]], 1.5, 'sandstone'); p.set(-4, -2, 6, 'sea_lantern'); p.set(-6, -1, -1, 'sea_lantern'); p.set(-5, -4, 5, 'barrel');
    palm(p, -8, 1, -1, 6, [2, -2]); palm(p, -4, 1, 9, 5, [-2, 1]); p.set(3, 1, -4, 'campfire'); p.set(-2, 1, 0, 'barrel');
    loot(p, 2, 6, 8, 0, 'north'); loot(p, -1, -4, 5, 0, 'north'); loot(p, 4, 1, -7, 0, 'south');
    starts(p, [[-1, -3], [1, -3], [-1, -5], [1, -1]]); strew(p, 12, ['sand'], ['dead_bush', 1], 0.03, 3);
  });
  const light = piece((p) => {
    land(p, 0, 0, 6, { skin: mix('stone', 3, 'mossy_cobblestone', 2, 'sand', 2), soil: rock, rock, salt: 68, deep: 1.5 });
    for (let y = 1; y <= 10; y++) p.disc(0, y, 0, 2.2, (y - 1) % 4 < 2 ? 'white_concrete' : 'red_concrete', 1.2);
    p.box(0, 1, -2, 0, 2, -2, 'air'); p.pillar(0, 1, 10, 1, 'ladder_north'); p.disc(0, 10, 0, 3.4, (x, _y, z) => (x === 0 && z === 1 ? 'ladder_north' : 'smooth_stone')); p.disc(0, 11, 0, 3.4, 'iron_bars', 2.8);
    // Half way up, a door to a walk outside.
    p.disc(0, 5, 0, 3.6, (x, _y, z) => (x === 0 && z === 1 ? null : 'dark_oak_planks')); p.box(0, 6, -2, 0, 7, -2, 'air'); p.box(1, 11, -4, -1, 11, -2, (x, y, z) => (p.at(x, y, z) ? 'air' : null));
    p.set(-1, 11, 0, 'sea_lantern'); p.set(-1, 12, 0, 'sea_lantern'); for (const [x, z] of [[-2, -1], [2, -1], [-2, 1], [2, 1]]) p.pillar(x, 11, 13, z, 'dark_oak_fence'); roof(p, 0, 14, 0, 2, 2, 'red_nether_brick', 'red_nether_bricks');
    loot(p, 1, 11, -1, 2, 'south'); loot(p, 3, 1, -2, 1, 'south'); p.set(-3, 1, 2, 'barrel');
  });
  const wreck = piece((p) => {
    // The bow of a ship on a sandbank: a hold, a deck, and what is left of the mast.
    land(p, 0, 1, 6.5, { skin: sand, soil: 'sandstone', rock: below, salt: 71, deep: 1.2 });
    const half = (z: number, y: number): number => Math.min(z < -3 ? 9 + z : 4, 2 + y);
    for (let z = -8; z <= 5; z++) for (let y = 1; y <= 5; y++) { const w = half(z, y); if (w < 0) continue; for (let x = -w; x <= w; x++) { const shell = Math.abs(x) === w || y === 1; if (z > 3 && dice(x, y, z, 6) < 0.5) continue; p.set(x, y, z, y === 5 ? (Math.abs(x) === w ? 'stripped_dark_oak_log_z' : 'spruce_planks') : shell ? mix('dark_oak_planks', 6, 'spruce_planks', 1)(x, y, z) : 'air'); } }
    for (let z = -7; z <= 2; z += 1) for (const s of [-1, 1]) if (z % 3) p.set(s * half(z, 5), 6, z, 'dark_oak_fence');
    p.box(0, 5, -9, 0, 7, -11, 'stripped_spruce_log_z'); p.pillar(0, 5, 14, -1, 'stripped_spruce_log'); p.box(-4, 12, -1, 4, 12, -1, 'stripped_spruce_log_x'); for (let y = 8; y <= 11; y++) for (let x = -4; x <= 4; x++) if (dice(x, y, 1, 12) < 0.72) p.set(x, y, -2, 'white_wool');
    p.box(-1, 2, 4, 1, 4, 6, 'air'); p.box(-1, 1, 4, 1, 1, 6, 'spruce_slab'); p.pillar(2, 2, 5, -2, 'ladder'); p.pillar(2, 2, 4, -3, 'dark_oak_log'); p.set(0, 4, -3, 'lantern_hanging');
    loot(p, -1, 2, -3, 1, 'south'); loot(p, 1, 6, -5, 2, 'south'); p.set(-2, 2, 0, 'barrel'); p.set(3, 1, 6, 'barrel');
  });
  const bar = piece((p) => { land(p, 0, 0, 4, { skin: sand, soil: 'sandstone', rock: below, salt: 74, deep: 1.8 }); palm(p, -2, 1, 1, 5, [-1, -2]); loot(p, 1, 1, 0, 3, 'south'); p.set(2, 1, 2, CORAL[3]); p.set(-1, 1, -3, CORAL[0]); });
  const middle = piece((p) => {
    const crater = (d: number): number => (d < 4.6 ? 8 : d < 7.6 ? 12 : Math.max(0, 12 - (d - 7.6) * 1.55));
    land(p, 0, 0, 20, { top: (_x, _z, d) => crater(d), skin: (x, y, z) => (y < 1 ? sand(x, y, z) : y < 4 && dice(x, y, z, 3) < 0.5 ? 'grass_block' : basalt(x, y, z)), soil: (x, y, z) => (y < 0 ? 'sandstone' : basalt(x, y, z)), rock: mix('stone', 2, 'basalt', 3, 'deepslate', 2), salt: 77, deep: 0.9, rough: 0.14 });
    // Two ways wind up to the rim, one on each side.
    for (const s of [1, -1]) for (let t = 0; t <= 1; t += 1 / 260) {
      const a = t * Math.PI * 1.6, rr = 15.6 - 9 * t, px = Math.cos(a) * rr * s, pz = Math.sin(a) * rr * s, h = Math.round(12 * t);
      for (let z = Math.floor(pz - 1.2); z <= pz + 1.5; z++) for (let x = Math.floor(px - 1.2); x <= px + 1.5; x++) if (Math.hypot(x - px, z - pz) <= 1.4) { p.box(x, h + 1, z, x, h + 4, z, 'air'); p.set(x, h, z, h < 1 ? sand : mix('polished_basalt', 1, 'gravel', 3, 'andesite', 2)); for (let y = h - 1; y > h - 4; y--) p.add(x, y, z, basalt); }
    }
    // The crater: a lake of fire, a rock in it with the best chest, stepping stones to it.
    p.disc(0, 8, 0, 5.4, 'lava'); p.disc(0, 7, 0, 5.6, 'obsidian'); p.disc(0, 9, 0, 6, 'air'); p.disc(0, 10, 0, 6.4, 'air'); p.disc(0, 11, 0, 6.8, 'air'); p.disc(0, 12, 0, 6.6, 'air'); p.disc(0, 8, 0, 6.6, basalt, 5.2);
    p.disc(0, 8, 0, 1.6, 'obsidian'); p.disc(0, 9, 0, 1.2, 'polished_blackstone');
    for (const s of [-1, 1]) { p.box(-1, 8, s * 2, 0, 8, s * 6, 'polished_basalt'); p.box(s * 2, 8, 0, s * 6, 8, 1, 'polished_basalt'); }
    for (const [x, z, f] of [[8, 0, 'west'], [-8, 0, 'east'], [0, 8, 'north'], [0, -8, 'south']] as const) { const [dx, dz] = f === 'west' ? [-1, 0] : f === 'east' ? [1, 0] : f === 'north' ? [0, -1] : [0, 1]; for (let i = 0; i < 4; i++) for (let k = -1; k <= 1; k++) { const px = x + dx * i + dz * k, pz = z + dz * i + dx * k; p.box(px, 13 - i, pz, px, 16, pz, 'air'); p.box(px, 9, pz, px, 12 - i, pz, basalt); } }
    // Under it one goes straight through, past the fire.
    cave(p, [[16, 1, 2], [0, 1, 0], [-16, 1, -2]], 1.6, 'polished_basalt'); cave(p, [[2, 1, -16], [0, 1, 0], [-2, 1, 16]], 1.6, 'polished_basalt'); cave(p, [[-0.5, 1, 0], [0.5, 1, 0]], 5, mix('polished_basalt', 2, 'blackstone', 3), 4);
    for (const [x, z] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) { p.pillar(x, 0, 6, z, 'orange_stained_glass'); p.set(x, 2, z, 'shroomlight'); p.set(x, 4, z, 'shroomlight'); } for (const [x, z] of [[9, 3], [-9, -3], [3, -9], [-3, 9]]) p.set(x, 2, z, 'shroomlight');
    loot(p, 0, 10, 0, 4, 'south'); loot(p, 0, 1, 2, 3, 'north'); loot(p, 0, 1, -2, 3, 'south'); loot(p, 6, 13, 4, 3, 'west'); loot(p, -6, 13, -4, 3, 'east'); loot(p, 15, 1, -7, 2, 'west'); loot(p, -15, 1, 7, 2, 'east');
    for (const [x, z, a, b] of [[15, 9, 1, 2], [-15, -9, -1, -2], [8, -15, 2, -1], [-8, 15, -2, 1]] as const) palm(p, x, 1, z, 6, [a, b]);
    for (const [x, y, z] of [[1, 20, 1], [-1, 24, 0], [1, 28, 2], [-2, 31, 1]]) p.ball(x, y, z, 1.8 + (y - 18) * 0.13, (a, b, d) => (dice(a, b, d, 4) < 0.55 ? 'gray_wool' : 'light_gray_wool'), 0.6);
  });
  lay(c, { home, far: 60, middle, high: -3, between: [...ring(8, 0.5, 43, [-1, 2], light, wreck), ...ring(8, 0, 30, [-2, -4], bar)] });
}

// --- Kingdom: a castle over its own dungeon -------------------------------------------------------

export function drawKingdom(c: Canvas): void {
  c.biome = () => 'plains';
  const grass = 'grass_block', brick = mix('stone_bricks', 7, 'cracked_stone_bricks', 1, 'mossy_stone_bricks', 1, 'andesite', 1), rock = mix('stone', 5, 'cobblestone', 2, 'andesite', 2), cobble = mix('cobblestone', 4, 'mossy_cobblestone', 1, 'stone', 1);
  const flowers = ['short_grass', 8, 'poppy', 1, 'dandelion', 1, 'cornflower', 1, 'oxeye_daisy', 1];
  const home = piece((p) => {
    // A farmhouse with a cellar and a loft, a field, and a watchtower that looks to the castle.
    land(p, 0, 1, 11, { skin: grass, soil: 'dirt', rock, salt: 81, deep: 1.1 });
    p.box(1, 0, 3, 8, 0, 9, 'spruce_planks');
    p.walls(1, 1, 3, 8, 7, 9, (x, y, z) => { const post = (x === 1 || x === 8) && (z === 3 || z === 9); return post ? 'oak_log' : z === 3 && (x === 4 || x === 5) && y < 3 ? null : y === 4 ? 'oak_log_x' : (y === 2 || y === 6) && (x === 3 || x === 6 || z === 5 || z === 7) ? 'glass' : 'white_terracotta'; });
    for (const x of [1, 8]) p.box(x, 4, 4, x, 4, 8, 'oak_log_z');
    p.box(2, 4, 4, 7, 4, 8, 'spruce_planks');
    for (let i = 0; i < 4; i++) for (let x = 0; x <= 9; x++) { p.stair(x, 7 + i, 2 + i, 'spruce', 'south'); p.stair(x, 7 + i, 10 - i, 'spruce', 'north'); } for (let x = 0; x <= 9; x++) p.slab(x, 11, 6, 'spruce'); for (const x of [1, 8]) for (let i = 1; i < 4; i++) p.box(x, 7 + i, 3 + i, x, 7 + i, 9 - i, 'white_terracotta');
    p.pillar(7, -3, 4, 8, 'ladder_north'); p.box(3, -3, 4, 7, -1, 8, 'air'); p.pillar(7, -3, 0, 8, 'ladder_north'); p.box(2, -4, 3, 8, -4, 9, 'cobblestone'); for (const x of [2, 8]) p.box(x, -3, 3, x, -1, 9, cobble); for (const z of [3, 9]) p.box(2, -3, z, 8, -1, z, cobble); p.pillar(7, -3, 0, 8, 'ladder_north');
    p.set(4, 3, 6, 'lantern_hanging'); p.set(4, -1, 6, 'lantern_hanging'); p.set(4, 8, 6, 'lantern'); p.set(4, 8, 6, 'air'); p.set(3, 5, 7, 'lantern'); p.set(3, -3, 7, 'barrel'); p.set(3, -2, 7, 'barrel');
    p.box(-8, 0, 3, -4, 0, 8, (x, y, z) => (p.at(x, y, z) ? (x === -6 ? 'water' : 'farmland') : null)); p.box(-8, 1, 3, -4, 1, 8, (x, y, z) => (x !== -6 && p.at(x, y - 1, z) ? 'wheat_7' : null)); p.box(-1, 1, 6, -1, 2, 7, 'hay_block'); p.set(-2, 1, 7, 'hay_block');
    p.walls(-7, 1, -6, -4, 5, -3, (x, y, z) => ((x === -7 || x === -4) && (z === -6 || z === -3) ? 'oak_log' : y < 5 ? null : 'oak_planks')); p.box(-8, 5, -7, -3, 5, -2, 'oak_planks'); p.pillar(-5, 1, 5, -3, 'oak_log'); p.pillar(-5, 1, 5, -2, 'ladder');
    for (let k = -8; k <= -3; k++) { for (const z of [-7, -2]) if (k !== -5 && (k + 20) % 2) p.set(k, 6, z, 'oak_fence'); } p.set(-8, 6, -7, 'oak_fence'); p.set(-8, 7, -7, 'lantern');
    loot(p, 4, -3, 4, 0, 'south'); loot(p, 3, 5, 5, 0, 'south'); loot(p, -6, 6, -5, 0, 'south');
    starts(p, [[-1, -2], [1, -2], [-1, 0], [1, 0]]); strew(p, 13, [grass], flowers, 0.35, 11);
  });
  const mill = piece((p) => {
    land(p, 0, 0, 6.8, { skin: grass, soil: 'dirt', rock, salt: 85, deep: 1.3 });
    for (let y = 1; y <= 11; y++) p.disc(0, y, 1, 3, y < 5 ? cobble : 'white_terracotta', 2);
    for (const y of [5, 9]) p.disc(0, y, 1, y === 5 ? 4.3 : 2, 'spruce_planks'); p.disc(0, 6, 1, 4.3, (x, _y, z) => ((x + z) % 2 && !(x === 0 && z < 0) ? 'spruce_fence' : null), 3.5);
    p.box(0, 1, 3, 0, 3, 5, 'air'); p.box(0, 6, -3, 0, 7, -2, 'air'); p.box(0, 6, 4, 0, 7, 4, 'air'); p.pillar(2, 1, 9, 2, 'air'); p.pillar(1, 1, 9, 0, 'oak_log'); p.pillar(1, 1, 9, 1, 'ladder');
    for (let i = 0; i < 4; i++) p.disc(0, 12 + i, 1, 3.6 - i, 'spruce_planks'); p.box(0, 11, -2, 0, 11, -3, 'oak_log_z');
    for (let k = 1; k <= 6; k++) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { p.set(a * k, 11 + b * k, -4, 'oak_planks'); if (k > 1) p.set(a * k, 11 + b * (k - 1), -4, 'white_wool'); }
    loot(p, -1, 1, 1, 1, 'south'); loot(p, -1, 10, 1, 2, 'east'); p.set(0, 4, 1, 'lantern_hanging'); p.set(-1, 6, 2, 'hay_block'); strew(p, 8, [grass], flowers, 0.4, 12, 1);
  });
  const aqueduct = piece((p) => {
    // A piece of an aqueduct: two arches on a rock, and the channel on top one can run along.
    land(p, 0, 0, 5.4, { skin: grass, soil: 'dirt', rock, salt: 88, deep: 1.5 });
    for (let z = -8; z <= 8; z++) for (let y = -2; y <= 6; y++) { const a = ((z + 24) % 8) - 4, hole = y < 5 && Math.hypot(a, Math.max(0, y - 1)) < 3.2; for (const x of [-1, 0, 1]) if (!hole && (Math.abs(z) < 8 || dice(x, y, z, 5) < 0.55)) p.set(x, y, z, brick); }
    p.box(-2, 7, -7, 2, 7, 7, (x, y, z) => (dice(x, y, z, 14) < 0.06 && x ? null : brick(x, y, z))); for (const s of [-1, 1]) for (let z = -7; z <= 7; z++) if (dice(s, 8, z, 15) < 0.7) p.set(s * 2, 8, z, 'stone_brick_wall');
    p.pillar(2, 1, 7, -1, 'ladder_east'); p.pillar(1, 1, 7, -1, brick); p.set(2, 8, -1, 'air'); p.set(2, 8, 0, 'air');
    loot(p, 0, 8, 2, 2, 'north'); loot(p, -3, 1, 0, 1, 'west'); p.set(0, 3, 0, 'air'); strew(p, 7, [grass], flowers, 0.35, 13, 1);
  });
  const post = piece((p) => { land(p, 0, 0, 4, { skin: grass, soil: 'dirt', rock, salt: 91, deep: 2 }); p.pillar(-2, 1, 6, 0, 'oak_log'); p.box(-1, 5, 0, 1, 6, 0, 'red_wool'); loot(p, 1, 1, 0, 3, 'south'); p.box(-2, 1, 2, 1, 1, 2, 'cobblestone_wall'); strew(p, 5, [grass], flowers, 0.5, 14); });
  const middle = piece((p) => {
    land(p, 0, 0, 21, { skin: grass, soil: 'dirt', rock, salt: 95, deep: 0.85, rough: 0.12 });
    // A moat, walls one walks on, four towers, and the keep on a step of its own.
    for (let z = -15; z <= 15; z++) for (let x = -15; x <= 15; x++) { const k = Math.max(Math.abs(x), Math.abs(z)), n = Math.min(Math.abs(x), Math.abs(z)); if (k >= 13 && k <= 14 && n <= 12 && p.at(x, -2, z)) { if (n <= 1) p.box(x, 0, z, x, 0, z, 'spruce_planks'); else { p.box(x, 1, z, x, 2, z, 'air'); p.set(x, 0, z, 'water'); p.set(x, -1, z, 'water'); p.set(x, -2, z, 'gravel'); } } }
    p.box(-11, 0, -11, 11, 0, 11, mix('cobblestone', 4, 'gravel', 1, 'stone_bricks', 2));
    p.walls(-11, 1, -11, 11, 6, 11, (x, y, z) => { const k = Math.min(Math.abs(x), Math.abs(z)); return k <= 1 && y <= 4 ? null : brick(x, y, z); });
    for (const s of [-1, 1]) for (let k = -11; k <= 11; k++) { if (k % 2 === 0) { p.set(k, 7, s * 11, brick); p.set(s * 11, 7, k, brick); } if (Math.abs(k) < 10) for (const d of [9, 10]) { p.set(k, 6, s * d, 'stone_brick_slab_top'); p.set(s * d, 6, k, 'stone_brick_slab_top'); } }
    for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
      const sx = Math.sign(-x), sz = Math.sign(-z);
      for (let y = 1; y <= 12; y++) p.disc(x, y, z, 2.8, brick, y === 12 || y === 6 ? -1 : 1.8); p.disc(x, 0, z, 2.8, brick); p.disc(x, 13, z, 3.4, (a, y, b) => ((a + b) % 2 ? brick(a, y, b) : null), 2.8); p.disc(x, 12, z, 3.4, brick);
      // In at the foot and from the wall, and up inside to the top.
      p.box(x + sx, 1, z, x + sx * 3, 2, z, 'air'); p.box(x + sx, 7, z + sz, x + sx * 3, 8, z + sz, 'air'); p.box(x + sx, 7, z + sz, x + sx, 8, z + sz * 3, 'air'); p.pillar(x - sx, 1, 12, z, sx > 0 ? 'ladder_east' : 'ladder_west'); p.pillar(x - sx * 2, 1, 12, z, brick);
      p.pillar(x - sx, 13, 17, z - sz, 'oak_fence'); p.box(x - sx, 16, z - sz, x + sx, 17, z - sz, 'blue_wool'); p.set(x, 5, z, 'lantern_hanging'); p.set(x, 11, z, 'lantern_hanging');
    }
    p.box(-6, 1, -6, 6, 2, 6, brick); for (const f of ['north', 'south', 'east', 'west'] as const) { const s = { north: [0, 8], south: [0, -8], east: [-8, 0], west: [8, 0] }[f]; flight(p, s[0], 1, s[1], f, 2, 'stone_brick', 1, undefined, 3); }
    p.walls(-5, 3, -5, 5, 15, 5, (x, y, z) => { const k = Math.min(Math.abs(x), Math.abs(z)); return (k <= 1 && y <= 5) || (y >= 10 && y <= 11 && k === 3) ? null : brick(x, y, z); });
    p.box(-4, 8, -4, 4, 8, 4, 'spruce_planks'); p.box(-4, 14, -4, 4, 14, 4, 'stone_bricks');
    for (const s of [-1, 1]) for (let k = -5; k <= 5; k += 2) { p.set(k, 16, s * 5, brick); p.set(s * 5, 16, k, brick); }
    p.pillar(4, 3, 14, 4, 'ladder_north'); p.set(-3, 7, -3, 'lantern_hanging'); p.set(3, 7, 3, 'lantern_hanging'); p.set(0, 13, 0, 'lantern_hanging');
    for (const s of [-1, 1]) { p.box(s * 3, 11, -6, s * 2, 14, -6, 'red_wool'); p.box(s * 3, 11, 6, s * 2, 14, 6, 'red_wool'); }
    // From the keep two arches lead over to the walls.
    for (const s of [-1, 1]) { p.box(s * 6, 8, -1, s * 8, 8, 1, brick); p.box(s * 5, 9, 0, s * 5, 10, 0, 'air'); for (const z of [-1, 1]) for (let x = 6; x <= 8; x++) p.set(s * x, 9, z, 'stone_brick_wall'); p.box(s * 9, 7, -1, s * 9, 7, 1, brick); }
    for (let i = 0; i < 6; i++) { p.box(-10, 1, -7 + i, -9, 1 + i, -7 + i, brick); p.box(9, 1, 7 - i, 10, 1 + i, 7 - i, brick); p.box(-10, 2 + i, -7 + i, -9, 5 + i, -7 + i, 'air'); p.box(9, 2 + i, 7 - i, 10, 5 + i, 7 - i, 'air'); }
    // The dungeon: two ways down from the yard, cells on both sides.
    p.box(-8, -6, -5, 8, -2, 5, cobble); p.box(-7, -5, -4, 7, -3, 4, 'air'); for (const s of [-1, 1]) { for (let x = -6; x <= 6; x++) p.box(x, -5, s * 2, x, -3, s * 2, Math.abs(x) % 4 === 2 ? brick : x % 4 === 0 ? 'air' : 'iron_bars'); for (const x of [-2, 2, -6, 6]) p.box(x, -5, s * 3, x, -3, s * 4, brick); }
    cave(p, [[-8, 1, 7], [-8, -5, 1], [-5, -5, 0]], 1.1, cobble); cave(p, [[8, 1, -7], [8, -5, -1], [5, -5, 0]], 1.1, cobble); for (const x of [-4, 0, 4]) p.set(x, -3, 0, 'lantern_hanging'); p.set(-4, -5, 4, 'hay_block'); p.set(4, -5, -4, 'hay_block');
    loot(p, 0, 15, 0, 4, 'south'); loot(p, 0, 9, -2, 3, 'south'); loot(p, 0, 3, 0, 2, 'south'); loot(p, 0, -5, 4, 3, 'north'); loot(p, 0, -5, -4, 3, 'south'); loot(p, -10, 7, 5, 2, 'east'); loot(p, 10, 7, -5, 2, 'west'); loot(p, 11, 13, 11, 3, 'north'); loot(p, -11, 13, -11, 3, 'south'); loot(p, 17, 1, 4, 2, 'west'); loot(p, -17, 1, -4, 2, 'east');
    p.tree(4, 1, 17, 'oak', 5, 2.4); p.tree(-4, 1, -17, 'oak', 5, 2.4); p.tree(18, 1, -4, 'oak', 5, 2.2); p.tree(-18, 1, 4, 'oak', 5, 2.2); strew(p, 23, [grass], flowers, 0.35, 15);
  });
  lay(c, { home, far: 61, middle, high: -3, between: [...ring(8, 0.5, 44, [1, -3], mill, aqueduct), ...ring(8, 0, 31, [-2, -3], post)] });
}

// --- Glowcap: giant mushrooms at night, one over the other --------------------------------------------

function cap(c: Canvas, x: number, y: number, z: number, high: number, r: number, skin: string, spots = true): void {
  for (let h = 0; h <= high; h++) c.disc(x, y + h, z, high > 7 ? 1 : 0, 'mushroom_stem');
  for (let i = 0; i <= 3; i++) { const k = r - (i === 3 ? 2 : i === 0 ? 0 : i * 0.7); c.disc(x, y + high + i, z, k, (a, b, d) => (spots && dice(a, b, d, 21) < 0.1 ? 'shroomlight' : skin), i === 3 ? -1 : k - 1.4); }
  c.disc(x, y + high + 1, z, r - 1, 'mushroom_stem');
}
/** A flat hat to walk on, `y` its top, on a stem that goes down and comes to an end in the air. */
function table(c: Canvas, x: number, y: number, z: number, r: number, down: number, skin: string): void {
  for (let h = 0; h <= down; h++) c.disc(x, y - h, z, h > down - 3 ? 0.4 : r > 4 ? 1.2 : 0.9, 'mushroom_stem');
  c.disc(x, y - 1, z, r, (a, b, d) => (dice(a, b, d, 24) < 0.16 ? 'shroomlight' : skin), r - 1.6); c.disc(x, y - 1, z, r - 1.6, 'mushroom_stem');
  c.disc(x, y, z, r, (a, b, d) => (dice(a >> 1, b, d >> 1, 21) < 0.14 ? 'mushroom_stem' : skin)); c.disc(x, y - 2, z, r + 0.4, skin, r - 0.9);
}
export function drawGlowcap(c: Canvas): void {
  c.biome = () => 'mushroom_fields';
  const top = mix('mycelium', 7, 'podzol', 1), rock = mix('deepslate', 5, 'tuff', 3, 'moss_block', 1), small = ['red_mushroom', 2, 'brown_mushroom', 3, 'fern', 3], red = 'red_mushroom_block', brown = 'brown_mushroom_block', warped = 'warped_wart_block';
  const home = piece((p) => {
    // A house in a mushroom, a great one beside it with a ladder in its stem up to the hat, and a glowing cave.
    land(p, 0, 1, 11, { top: mound(-7, 5, 2, 1.5, 0.7), skin: top, soil: 'dirt', rock, salt: 101, deep: 1.1 });
    for (let y = 1; y <= 4; y++) p.disc(5, y, 6, 2.8, 'mushroom_stem', 1.8); p.disc(5, 0, 6, 2.6, 'spruce_planks');
    p.box(5, 1, 3, 5, 2, 4, 'air'); p.box(2, 2, 6, 2, 2, 6, 'glass'); p.box(8, 2, 6, 8, 2, 6, 'glass');
    for (let i = 0; i < 4; i++) p.disc(5, 5 + i, 6, 4.6 - i * 1.2, (x, y, z) => (dice(x, y, z, 22) < 0.12 ? 'shroomlight' : brown)); p.set(5, 4, 6, 'lantern_hanging');
    p.disc(-4, 7, 1, 5.2, (x, y, z) => (dice(x >> 1, y, z >> 1, 21) < 0.14 ? 'mushroom_stem' : red)); p.disc(-4, 6, 1, 5.6, (x, y, z) => (dice(x, y, z, 24) < 0.16 ? 'shroomlight' : red), 4); p.disc(-4, 6, 1, 4, 'mushroom_stem'); p.disc(-4, 5, 1, 5.8, red, 4.9);
    for (let y = 0; y <= 6; y++) p.disc(-4, y, 1, 1.2, 'mushroom_stem'); p.pillar(-4, 1, 7, 1, 'ladder'); p.pillar(-4, 1, 7, 0, 'mushroom_stem'); p.box(-4, 1, 2, -4, 2, 3, 'air');
    cave(p, [[3, 1, 1], [-1, -3, 6], [-5, -3, 7]], 1.5, 'moss_block'); p.set(-2, -3, 8, 'ochre_froglight'); p.set(-6, -2, 5, 'verdant_froglight'); p.set(1, 0, 6, 'ochre_froglight');
    p.set(7, 1, -3, 'verdant_froglight'); p.set(-5, 1, -5, 'shroomlight');
    loot(p, 5, 1, 7, 0, 'north'); loot(p, -6, 8, 2, 0, 'east'); loot(p, -6, -3, 8, 0, 'north');
    starts(p, [[0, -3], [2, -3], [0, -5], [2, -1]]); strew(p, 13, ['mycelium', 'podzol'], small, 0.16, 16);
  });
  const shelf = piece((p) => {
    // Three hats at three heights, held together by one stem.
    for (let y = -14; y <= 8; y++) p.disc(0, y, 0, y > -8 ? 1.3 : 0.6, 'mushroom_stem');
    table(p, 0, 0, 0, 5.6, 2, red); table(p, 2, 6, -1, 3.6, 2, brown); table(p, -2, -6, 1, 4.2, 2, warped); for (let y = -14; y <= 7; y++) p.disc(0, y, 0, y > -8 ? 1.3 : 0.6, 'mushroom_stem');
    p.pillar(1, -5, 6, 2, 'ladder'); p.pillar(1, -5, 6, 1, 'mushroom_stem'); p.set(0, 8, 0, 'pearlescent_froglight');
    loot(p, -3, 1, 2, 1, 'east'); loot(p, 3, 7, -2, 2, 'south'); loot(p, -4, -5, 2, 1, 'east'); p.set(3, 1, -3, 'ochre_froglight');
  });
  const blue = piece((p) => {
    land(p, 0, 0, 7, { top: mound(-2, 1, 3, 1.3, 0.8), skin: 'warped_nylium', soil: 'netherrack', rock: mix('blackstone', 3, 'basalt', 2), salt: 108, deep: 1.3 });
    cap(p, 3, 1, -3, 6, 3, warped); cap(p, -2, 4, 2, 5, 2.6, warped); cap(p, 4, 1, 3, 4, 2.2, 'nether_wart_block');
    cave(p, [[-4, 1, -4], [-2, 1, 1], [1, 1, 5]], 1.3, 'blackstone', 2); loot(p, -1, 1, 1, 1, 'south'); loot(p, -2, 4, 0, 2, 'north'); p.set(-4, 2, 1, 'shroomlight'); p.set(0, 1, -5, 'shroomlight'); brook(p, 3, 0, 0, 'east');
    strew(p, 8, ['warped_nylium'], ['warped_fungus', 1, 'warped_roots', 3, 'nether_sprouts', 3], 0.4, 18);
  });
  const perch = piece((p) => { table(p, 0, 0, 0, 3.4, 9, brown); loot(p, 0, 1, 0, 3, 'south'); p.set(2, 1, 1, 'brown_mushroom'); });
  const low = piece((p) => { table(p, 0, 0, 0, 3.8, 8, red); table(p, 1, 6, 1, 2.4, 6, red); loot(p, -2, 1, -1, 2, 'south'); });
  const middle = piece((p) => {
    land(p, 0, 0, 19, { top: (x, z, d) => (d > 8 ? Math.max(0, hills(x, z, 5, 9) * 5 - 2.2) * Math.min(1, (d - 8) / 3) : 0), skin: top, soil: 'dirt', rock, salt: 111, deep: 0.9, rough: 0.14 });
    // The oldest of them all: a stem one climbs inside, three hats one over the other, and a hall between its roots.
    for (let y = 1; y <= 22; y++) p.disc(0, y, 0, 4, 'mushroom_stem', 3); p.disc(0, 0, 0, 4, 'spruce_planks');
    for (const s of [-1, 1]) { p.box(-1, 1, s * 3, 1, 3, s * 5, 'air'); p.box(s * 3, 1, -1, s * 5, 3, 1, 'air'); }
    for (const [i, y] of [7, 14].entries()) {
      const r = 10 - i * 2, skin = i ? warped : brown;
      p.disc(0, y, 0, r, (x, h, z) => (Math.hypot(x, z) < 3.2 ? 'spruce_planks' : dice(x >> 1, h, z >> 1, 21) < 0.14 ? 'mushroom_stem' : skin)); p.disc(0, y - 1, 0, r, (x, h, z) => (dice(x, h, z, 23) < 0.14 ? 'shroomlight' : skin), r - 2); p.disc(0, y - 2, 0, r + 0.5, skin, r - 0.9);
      for (const s of [-1, 1]) { p.box(-1, y + 1, s * 3, 1, y + 3, s * 4, 'air'); p.box(s * 3, y + 1, -1, s * 4, y + 3, 1, 'air'); }
    }
    for (let i = 0; i < 5; i++) { const k = 11.5 - i * i * 0.55; p.disc(0, 21 + i, 0, k, (x, y, z) => (dice(x >> 1, y, z >> 1, 23) < 0.12 ? 'shroomlight' : red), i === 4 ? 3.4 : k - 2.6); } p.disc(0, 20, 0, 11.8, red, 10.6);
    p.disc(0, 21, 0, 3, (x, _y, z) => (x === 2 && z === 2 ? null : 'spruce_planks')); p.disc(0, 21, 0, 9.5, 'mushroom_stem', 3.2); p.pillar(2, -5, 21, 2, 'ladder_west');
    for (const s of [-1, 1]) { p.box(s * 3, 22, -1, s * 4, 24, 1, 'air'); p.box(-1, 22, s * 3, 1, 24, s * 4, 'air'); }
    // The hall between the roots, with four ways out through the side of the island.
    cave(p, [[-0.5, -5, 0], [0.5, -5, 0]], 7, mix('moss_block', 3, 'mycelium', 2), 4); cave(p, [[-17, 1, 4], [-11, -4, 3], [0, -5, 0]], 1.4, 'moss_block'); cave(p, [[17, 1, -4], [11, -4, -3], [0, -5, 0]], 1.4, 'moss_block');
    for (let k = 0; k < 7; k++) { const a = k * 0.9; for (let y = -5; y <= -1; y++) p.set(Math.round(Math.cos(a) * (5 - (y + 5) * 0.5)), y, Math.round(Math.sin(a) * (5 - (y + 5) * 0.5)), 'mushroom_stem'); p.set(Math.round(Math.cos(a + 0.45) * 7), -3, Math.round(Math.sin(a + 0.45) * 7), k % 2 ? 'ochre_froglight' : 'verdant_froglight'); }
    p.pillar(3, -5, 0, 2, 'mushroom_stem'); p.pillar(2, -5, 0, 2, 'ladder_west'); p.box(1, -5, 1, 1, -3, 2, 'air');
    loot(p, 0, 22, -1, 4, 'south'); loot(p, -7, 8, 0, 3, 'east'); loot(p, 6, 15, 0, 3, 'west'); loot(p, 0, 1, 1, 2, 'south'); loot(p, 0, 8, 7, 2, 'north'); loot(p, 0, -5, -4, 3, 'south'); loot(p, 0, -5, 4, 3, 'north');
    cap(p, -11, 1, -9, 7, 3.6, red); cap(p, 11, 1, 9, 7, 3.6, brown); cap(p, 10, 1, -10, 5, 3, warped); cap(p, -10, 1, 10, 5, 3, warped);
    loot(p, 14, 2, 1, 2, 'west'); loot(p, -14, 2, -1, 2, 'east'); for (const [x, z] of [[6, -14], [-6, 14], [15, 5], [-15, -5]]) for (let y = 4; y >= 0; y--) if (p.at(x, y, z)) { p.set(x, y + 1, z, 'pearlescent_froglight'); break; }
    strew(p, 21, ['mycelium', 'podzol'], small, 0.18, 19);
  });
  lay(c, { home, far: 60, middle, high: -3, between: [...ring(8, 0.5, 43, [3, -2], shelf, blue), ...ring(8, 0, 30, [-4, -5], perch, low)] });
}
