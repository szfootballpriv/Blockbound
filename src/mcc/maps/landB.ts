import { Canvas, dice, hills, mix, type Face } from './Canvas';
import { Site, type Pad } from './landKit';
import { level } from './landA';

const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const HEAP = ['hay_block', 'barrel', 'hay_block', 'composter'];

/**
 * Harvest: farm country in autumn. A village round a church, a windmill on
 * its hill, red barns, a maze in the maize, a mill at the river, a train at
 * the station, and over the fields a scarecrow as high as a house. Cellars
 * and an old cider tunnel lie under it.
 */
export function drawHarvest(c: Canvas): void {
  const river = (z: number) => -34 + Math.sin(z / 19) * 9 + Math.sin(z / 7) * 2;
  const h = (x: number, z: number): number => {
    let y = 3.4 + hills(x, z, 24, 51) * 6 + hills(x, z, 9, 52) * 1.2;
    y += ease(1 - Math.hypot(x + 52, z + 46) / 26) * 9 + ease(1 - Math.hypot(x - 56, z + 40) / 24) * 5;
    return y + (-4 - y) * ease((8 - Math.abs(x - river(z))) / 6);
  };
  c.biome = (x, z) => (hills(x, z, 30, 53) < 0.5 ? 'plains' : 'savanna');
  const L = (x0: number, z0: number, x1: number, z1: number, b = 5, up = 0) => level(h, x0, z0, x1, z1, b, up);
  const p = {
    square: [-13, -14, 17, 15, 5, 7] as Pad, mill: L(-57, -51, -47, -41, 6, 1), barnA: L(36, -34, 53, -19), barnB: L(-26, 42, -11, 55), farm: L(22, 42, 33, 51), maze: L(40, 14, 66, 40, 4), water: [-31, 15, -23, 23, 2, 4] as Pad, station: [-4, -66, 30, -50, 5, 5] as Pad, east: [-25, -6, -18, 0, 6, 6] as Pad, west: [-50, -6, -46, 0, 6, 5] as Pad, crow: L(8, 52, 16, 60, 4), still: L(-62, 8, -52, 17), silo: L(55, -34, 61, -28, 3),
  };
  const starts: [number, number][] = [[40, -69], [-20, -69], [-67, -20], [-66, 38], [-38, 66], [36, 66], [70, 6], [70, -48]], flat = starts.map(([x, z]): Pad => [x - 2, z - 2, x + 2, z + 2, Math.max(1, Math.round(h(x, z))), 4]);
  const dirt = (x: number, k: number, z: number) => (dice(x, k, z, 5) < 0.3 ? 'coarse_dirt' : dice(x, k, z, 5) < 0.4 ? 'gravel' : 'dirt_path');
  const s = new Site(c, {
    h, sea: 1, low: -14, rim: [69, 12], bed: mix('sand', 2, 'gravel', 2, 'dirt', 1, 'clay', 1), soil: 'dirt', rock: 'stone', cliff: mix('stone', 4, 'andesite', 2, 'mossy_cobblestone', 1),
    skin: (x, k, z) => (k <= 1 ? 'sand' : hills(x, z, 6, 54) > 0.72 ? 'podzol' : 'grass_block'), pads: [...Object.values(p), ...flat],
    roads: [
      { at: [[3, -14], [6, -30], [10, -50]], w: 1.4, paint: dirt, steps: 'cobblestone', lamps: [13, 'dark_oak_fence', 'lantern'] }, { at: [[17, 0], [32, -6], [46, -10], [46, -19]], w: 1.4, paint: dirt, steps: 'cobblestone', lamps: [13, 'dark_oak_fence', 'lantern'] }, { at: [[46, -10], [60, 2], [58, 14]], w: 1, paint: dirt, steps: 'cobblestone' },
      { at: [[3, 15], [2, 32], [-10, 42]], w: 1.4, paint: dirt, steps: 'cobblestone', lamps: [13, 'dark_oak_fence', 'lantern'] }, { at: [[2, 32], [22, 40], [40, 40]], w: 1, paint: dirt, steps: 'cobblestone' }, { at: [[-13, -2], [-26, -3]], w: 1.4, paint: dirt, steps: 'cobblestone' }, { at: [[-44, -3], [-54, -18], [-52, -40]], w: 1.2, paint: dirt, steps: 'cobblestone' }, { at: [[-44, -3], [-56, 4], [-56, 8]], w: 1, paint: dirt, steps: 'cobblestone' },
    ],
  });
  starts.forEach(([x, z], i) => s.startAt(i, x, z));
  s.dropAt([2, -2, 6], [24, -16], [-18, 26], [26, 22], [2, 26], [-20, -18], [20, 33], [30, 2], [-15, -28]);
  c.mark('watch', 0, 64 + 32, 28);

  // --- The village ------------------------------------------------------------------------------------
  let b = 5, t = 0;
  s.box(-13, 5, -14, 17, 5, 15, (x, k, z) => (Math.hypot(x - 2, z + 2) < 6.5 ? (Math.hypot(x - 2, z + 2) > 5.4 ? 'polished_andesite' : 'stone_bricks') : dice(x, k, z, 2) < 0.5 ? 'cobblestone' : dice(x, k, z, 2) < 0.75 ? 'gravel' : 'andesite'));
  // (The well in the middle is the way down into the old cellars.)
  s.disc(6, 5, 7, 2, 'stone_bricks'); s.disc(6, 6, 7, 2, 'cobblestone_wall', 1); s.box(5, 6, 9, 7, 6, 9, 'air'); s.box(6, -6, 7, 6, 6, 7, 'air'); for (const x of [4, 8]) s.box(x, 6, 7, x, 8, 7, 'dark_oak_fence'); s.box(4, 9, 6, 8, 9, 8, 'dark_oak_slab'); s.box(5, -6, 6, 7, 5, 8, (x, _k, z) => (x === 6 && z === 7 ? 'air' : 'stone_bricks')); s.ladder(6, 7, 'south', -6, 6);
  const plaster = (timber: string, fill: string) => (x: number, k: number, z: number) => ((k - 5) % 4 === 0 || (x + z) % 4 === 0 ? timber : fill);
  const cot = (at: [number, number, number, number], base: number, floors: number, axis: 'x' | 'z', o: { wall: (x: number, k: number, z: number) => string; roof: string; doors: [Face, number, number?][]; up?: [number, number, Face][]; post?: string; rooms: string[]; salt: number; open?: number }) => {
    const top = s.home({ at, base, floors, wall: o.wall, post: o.post ?? 'dark_oak_log', floor: 'spruce_planks', glass: 'yellow_stained_glass', open: o.open ?? 3, kind: 'spruce', doors: o.doors, lid: null, ...(o.up ? { up: o.up } : {}) });
    s.gable(at[0], at[1], at[2], at[3], top, axis, o.roof, `${o.roof}_planks`, 'spruce_planks');
    o.rooms.forEach((r, f) => s.fill(at[0] + 1, at[1] + 1, at[2] - 1, at[3] - 1, base + 1 + f * 4, r, o.salt + f));
    return top;
  };
  cot([-12, -13, -4, -6], 5, 2, 'x', { wall: plaster('stripped_dark_oak_log', 'white_terracotta'), roof: 'dark_oak', doors: [['south', -7], ['east', -10]], up: [[-11, -7, 'north']], rooms: ['shop', 'living'], salt: 61 }); s.loot(-5, 6, -12, 0, 'west'); s.loot(-5, 10, -7, 1, 'west');
  cot([8, -13, 16, -6], 5, 2, 'z', { wall: plaster('stripped_spruce_log', 'yellow_terracotta'), roof: 'poplar', doors: [['south', 12], ['west', -9]], up: [[15, -12, 'south']], rooms: ['kitchen', 'study'], salt: 63 }); s.loot(9, 6, -12, 0, 'east'); s.loot(9, 10, -7, 0, 'east');
  // The church: a nave, and a tower one sees from everywhere and can climb.
  t = s.home({ at: [-12, 4, -3, 14], base: 5, floors: 1, tall: 6, wall: mix('stone_bricks', 5, 'andesite', 2, 'cracked_stone_bricks', 1), post: 'polished_andesite', floor: 'spruce_planks', glass: 'orange_stained_glass', kind: 'stone_brick', lid: null, doors: [['north', -8], ['north', -7], ['east', 12]] });
  s.gable(-12, 4, -3, 14, t, 'z', 'dark_oak', 'dark_oak_planks', 'stone_bricks'); for (let z = 7; z <= 11; z += 2) { s.stair(-10, 6, z, 'spruce', 'south'); s.stair(-9, 6, z, 'spruce', 'south'); s.stair(-6, 6, z, 'spruce', 'south'); s.stair(-5, 6, z, 'spruce', 'south'); } s.box(-8, 6, 13, -7, 6, 13, 'chiseled_stone_bricks'); s.loot(-10, 6, 13, 1, 'north'); s.set(-8, 7, 13, 'lantern'); s.box(-7, 11, 8, -7, 12, 8, 'iron_chain'); s.set(-7, 10, 8, 'lantern_hanging');
  s.home({ at: [-13, -2, -8, 4], base: 5, floors: 4, tall: 4, wall: mix('stone_bricks', 5, 'andesite', 2, 'mossy_stone_bricks', 1), post: 'polished_andesite', floor: 'stone_bricks', open: 2, glass: 'orange_stained_glass', kind: 'stone_brick', doors: [['north', -10], ['east', 1], ['south', -10]], up: [[-12, 3, 'north'], [-9, 0, 'south'], [-12, 3, 'north']] });
  s.box(-12, 21, -1, -9, 25, 3, 'air'); s.set(-10, 24, 2, 'bell_ceiling_north'); s.set(-11, 24, 1, 'bell_ceiling_north'); s.loot(-9, 21, 3, 2, 'west'); for (let i = 0; i < 4; i++) s.box(-14 + i, 26 + i * 2, -3 + i, -7 - i, 27 + i * 2, 5 - i, 'dark_oak_planks'); s.box(-11, 34, 1, -10, 36, 2, 'dark_oak_fence');
  // Market stalls.
  for (const [x, z, a, n] of [[8, -2, 'red_wool', 0], [12, 3, 'orange_wool', 1], [-2, 5, 'yellow_wool', 2]] as const) { for (const ox of [0, 3]) for (const oz of [0, 2]) s.box(x + ox, 6, z + oz, x + ox, 8, z + oz, 'dark_oak_fence'); s.box(x, 9, z, x + 3, 9, z + 2, (q) => ((q - x) % 2 ? 'white_wool' : a)); s.box(x + 1, 6, z, x + 2, 6, z, ['pumpkin', 'hay_block', 'melon'][n]); s.set(x + 1, 7, z, ['carved_pumpkin', 'flower_pot', 'decorated_pot'][n]); } s.loot(9, 6, 0, 0, 'north');
  for (const [x, z] of [[-3, -12], [4, 13], [14, 10], [-1, 1], [7, 2]]) s.lamp(x, 6, z, 'dark_oak_fence');
  // Under it: cellars full of barrels, a passage to the barn in the south and one to the river.
  s.vault(0, 2, 13, 12, -6, 4, mix('stone_bricks', 3, 'mossy_stone_bricks', 1, 'cobblestone', 1), 'spruce_planks'); s.ladder(6, 7, 'south', -6, 6); s.box(6, -7, 6, 6, -7, 8, 'stone_bricks'); s.box(6, -6, 6, 6, 4, 6, 'stone_bricks'); for (const x of [1, 3, 10, 12]) for (const z of [3, 11]) { s.set(x, -6, z, 'barrel'); if (x % 4 !== 2) s.set(x, -5, z, 'barrel'); } for (const x of [3, 10]) s.set(x, -3, 7, 'lantern_hanging'); s.table(10, -6, 7, 'west'); s.loot(0, -6, 9, 1, 'east');
  const way = { floor: mix('packed_mud', 2, 'gravel', 1, 'cobblestone', 1), wall: mix('cobblestone', 3, 'mossy_cobblestone', 1, 'stone_bricks', 1), steps: 'cobblestone', light: 'lantern', every: 10 };
  s.tunnel([[4, -6, 13], [-2, -6, 30], [-14, -6, 44]], 1, way); s.tunnel([[-1, -6, 5], [-14, -4, 12], [-22, 2, 20]], 1, way);

  // --- The windmill, on its hill -----------------------------------------------------------------------
  b = p.mill[4]; s.disc(-52, b, -46, 6, 'cobblestone');
  for (let k = 1; k <= 16; k++) s.disc(-52, b + k, -46, 4.6 - k * 0.11, k < 5 ? mix('cobblestone', 2, 'stone_bricks', 1) : 'white_terracotta', 3.6 - k * 0.11);
  for (const f of [5, 10]) s.disc(-52, b + f, -46, 3.4, 'spruce_planks'); for (const f of [6, 11]) { s.box(-52, b + f + 1, -50, -52, b + f + 2, -50, 'air'); s.box(-48, b + f + 1, -46, -47, b + f + 2, -46, 'yellow_stained_glass'); } s.box(-52, b + 1, -42, -52, b + 2, -40, 'air'); s.box(-52, b + 1, -46, -52, b + 15, -46, 'stripped_spruce_log'); s.ladder(-52, -45, 'south', b + 1, b + 10);
  for (let i = 0; i < 5; i++) s.disc(-52, b + 17 + i, -46, 4.4 - i, 'dark_oak_planks'); s.loot(-54, b + 11, -45, 1, 'east'); s.loot(-50, b + 1, -47, 0, 'west'); s.heap(-54, b + 6, -47, HEAP, 4, 7);
  s.box(-52, b + 14, -42, -52, b + 14, -40, 'stripped_dark_oak_log_z'); for (let i = 1; i <= 9; i++) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { s.set(-52 + dx * i, b + 14 + dy * i, -40, 'stripped_dark_oak_log'); if (i > 1) { s.set(-52 + dx * i, b + 14 + dy * (i - 1), -40, dy > 0 === dx > 0 ? 'white_wool' : 'light_gray_wool'); if (i > 3) s.set(-52 + dx * i, b + 14 + dy * (i - 2), -40, 'white_wool'); } }

  // --- Barns, silos, the farm ---------------------------------------------------------------------------
  const barn = (x0: number, z0: number, x1: number, z1: number, base: number, axis: 'x' | 'z', doors: [Face, number][], salt: number, colour = 'red') => {
    s.box(x0, base, z0, x1, base, z1, (x, k, z) => (dice(x, k, z, 4) < 0.3 ? 'hay_block' : 'coarse_dirt')); s.box(x0, base - 5, z0, x1, base - 1, z1, (x, k, z) => (s.free(x, k, z) ? 'cobblestone' : null));
    s.walls(x0, base + 1, z0, x1, base + 6, z1, (x, k, z) => { const e = (x === x0 || x === x1) && (z === z0 || z === z1), a = x === x0 || x === x1 ? z - z0 : x - x0; return e || a % 6 === 0 || k === base + 6 ? 'white_concrete' : (a % 6 === 3 && k === base + 3) ? 'air' : `${colour}_concrete`; });
    for (const [f, q] of doors) { const x = f === 'west' ? x0 : x1, z = f === 'north' ? z0 : z1; if (f === 'north' || f === 'south') { s.box(q - 2, base + 1, z, q + 2, base + 4, z, 'air'); s.box(q - 2, base + 5, z, q + 2, base + 5, z, 'white_concrete'); } else { s.box(x, base + 1, q - 2, x, base + 4, q + 2, 'air'); s.box(x, base + 5, q - 2, x, base + 5, q + 2, 'white_concrete'); } }
    // A hay loft on one side all along, and a ladder up to it.
    if (axis === 'x') { s.box(x0 + 1, base + 5, z0 + 1, x1 - 1, base + 5, z0 + 4, 'spruce_planks'); s.ladder(x0 + 3, z0 + 5, 'south', base + 1, base + 5); s.box(x0 + 3, base + 1, z0 + 4, x0 + 3, base + 4, z0 + 4, 'spruce_log'); for (let x = x0 + 9; x < x1; x += 6) s.box(x, base + 1, z0 + 4, x, base + 4, z0 + 4, 'spruce_log'); for (let x = x0 + 6; x < x1 - 1; x += 3) s.heap(x, base + 6, z0 + 1, ['hay_block'], 4, salt + x); }
    else { s.box(x0 + 1, base + 5, z0 + 1, x0 + 4, base + 5, z1 - 1, 'spruce_planks'); s.ladder(x0 + 5, z0 + 3, 'east', base + 1, base + 5); s.box(x0 + 4, base + 1, z0 + 3, x0 + 4, base + 4, z0 + 3, 'spruce_log'); for (let z = z0 + 9; z < z1; z += 6) s.box(x0 + 4, base + 1, z, x0 + 4, base + 4, z, 'spruce_log'); for (let z = z0 + 6; z < z1 - 1; z += 3) s.heap(x0 + 1, base + 6, z, ['hay_block'], 4, salt + z); }
    s.gable(x0, z0, x1, z1, base + 7, axis, 'dark_oak', 'dark_oak_planks', `${colour}_concrete`); s.take(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
  };
  b = p.barnA[4]; barn(37, -33, 52, -20, b, 'x', [['south', 45], ['west', -27]], 70); s.loot(50, b + 1, -32, 0); s.loot(39, b + 6, -32, 1); s.heap(41, b + 1, -24, HEAP, 7, 3); s.set(45, b + 7, -27, 'lantern');
  b = p.barnB[4]; barn(-25, 43, -12, 54, b, 'z', [['north', -17], ['east', 50]], 71); s.loot(-14, b + 1, 53, 0, 'north'); s.loot(-24, b + 6, 53, 0, 'east'); s.vault(-20, 42, -12, 52, -6, 4, mix('cobblestone', 2, 'mossy_cobblestone', 1), 'packed_mud'); s.heap(-14, -6, 50, ['barrel', 'decorated_pot', 'hay_block'], 6, 2); s.loot(-20, -6, 47, 1, 'east'); s.table(-18, -6, 44, 'east'); s.set(-16, -3, 47, 'lantern_hanging'); s.box(-19, -6, 51, -19, b, 51, 'air'); s.box(-19, -6, 52, -19, b - 1, 52, 'cobblestone'); s.c.box(-19, 64 - 6, 51, -19, 64 + b, 51, 'ladder_north'); s.set(-19, b + 1, 52, 'hay_block');
  b = p.silo[4]; for (const [x, z, n] of [[56, -33, 13], [60, -29, 10]]) { s.disc(x, b, z, 3, 'stone_bricks'); for (let k = 1; k <= n; k++) s.disc(x, b + k, z, 3, k % 4 === 0 ? 'iron_block' : 'light_gray_concrete', 2); s.disc(x, b + 1, z, 2, 'hay_block'); s.ball(x, b + n, z, 3.3, (_x, k) => (k > b + n ? 'light_gray_concrete' : null)); s.ladder(x, z + 4, 'south', b + 1, b + n); } s.take(52, -37, 64, -25);
  b = p.farm[4]; cot([23, 43, 32, 50], b, 2, 'x', { wall: (x, _k, z) => ((x + z) % 4 === 0 ? 'stripped_birch_log' : 'birch_planks'), roof: 'cherry', doors: [['north', 27], ['north', 28], ['east', 47]], up: [[24, 49, 'north']], rooms: ['kitchen', 'living'], salt: 72, post: 'white_concrete' }); s.loot(31, b + 1, 49, 0, 'north'); s.loot(31, b + 5, 44, 1, 'west'); s.bed(29, b + 5, 49, 'east');
  // The mill at the water, its wheel in the river.
  b = 2; cot([-30, 16, -24, 22], b, 2, 'z', { wall: (_x, k) => (k < 7 ? 'cobblestone' : 'spruce_planks'), roof: 'spruce', doors: [['east', 19], ['north', -27]], up: [[-25, 17, 'south']], rooms: ['work', 'store'], salt: 73 }); s.loot(-29, b + 1, 17, 0, 'south'); s.loot(-29, b + 5, 21, 0, 'north'); for (let k = -4; k <= 4; k++) for (let z = -4; z <= 4; z++) { const r = Math.hypot(k, z); if (r < 4.4 && r > 3.2 || (r <= 3.2 && (k === 0 || z === 0))) s.set(-32, 3 + k, 19 + z, r > 3.2 ? 'dark_oak_planks' : 'dark_oak_log'); }
  // A shed where cider is made, over the river.
  b = p.still[4]; cot([-61, 9, -53, 16], b, 1, 'x', { wall: plaster('stripped_dark_oak_log', 'mud_bricks'), roof: 'dark_oak', doors: [['east', 12], ['north', -57]], rooms: ['store'], salt: 74 }); s.loot(-60, b + 1, 15, 0, 'north'); s.heap(-50, s.ground(-50, 14) + 1, 14, ['barrel'], 6, 9); s.loot(-54, b + 1, 15, 0, 'west');

  // --- Bridges --------------------------------------------------------------------------------------------
  const span = (x0: number, x1: number, z: number, up: number, kind: string) => { for (let x = x0; x <= x1; x++) { const k = up + Math.round(Math.sin((x - x0) / (x1 - x0) * Math.PI) * 2); s.box(x, k, z - 1, x, k, z + 1, `${kind}_planks`); s.box(x, k + 1, z - 1, x, k + 4, z + 1, 'air'); for (const e of [z - 2, z + 2]) { s.set(x, k, e, 'dark_oak_log_x'); s.set(x, k + 1, e, 'dark_oak_fence'); } if ((x - x0) % 6 === 3) for (const e of [z - 2, z + 2]) s.box(x, -4, e, x, k - 1, e, 'dark_oak_log'); } s.take(x0, z - 3, x1, z + 3); };
  span(-45, -25, -3, 5, 'spruce'); { const rx = Math.round(river(42)); span(rx - 11, rx + 11, 42, 4, 'dark_oak'); } for (const x of [-45, -25]) for (const z of [-5, -1]) { s.box(x, 5, z, x, 8, z, 'dark_oak_log'); s.set(x, 9, z, 'lantern'); }

  // --- The station ---------------------------------------------------------------------------------------------
  for (let x = -60; x <= 78; x++) { const k = 5; for (let z = -64; z <= -60; z++) { if (x < -38 || x > 62) continue; s.box(x, k + 1, z, x, k + 5, z, 'air'); if (x >= -38 && x <= 62) s.set(x, k, z, 'gravel'); for (let q = k - 1; q > -4 && s.free(x, q, z) && x >= -38 && x <= 62; q--) if (q === k - 1 || x % 6 === 0) s.set(x, q, z, 'dark_oak_log'); } if (x >= -38 && x <= 62) for (const z of [-63, -61]) s.set(x, k + 1, z, 'rail_east_west'); }
  for (const x of [-38, 62]) { s.box(x, 5, -65, x, 11, -59, 'stone_bricks'); s.box(x, 6, -64, x, 9, -60, 'black_concrete'); } s.take(-40, -65, 64, -59);
  s.box(-2, 6, -58, 28, 6, -52, 'stone_brick_slab'); s.box(-2, 6, -58, 28, 6, -58, 'polished_andesite_slab'); for (let x = 0; x <= 26; x += 6) { s.box(x, 7, -57, x, 9, -57, 'dark_oak_fence'); } s.box(-2, 10, -58, 28, 10, -54, 'dark_oak_slab');
  cot([6, -56, 20, -51], 6, 1, 'x', { wall: (x, k, z) => (k === 7 ? 'bricks' : (x + z) % 4 === 0 ? 'stripped_dark_oak_log' : 'red_terracotta'), roof: 'dark_oak', doors: [['north', 9], ['north', 16], ['south', 12], ['south', 13]], rooms: ['office'], salt: 75 }); s.loot(7, 7, -52, 0, 'east'); s.stair(12, 6, -50, 'cobblestone', 'north'); s.stair(13, 6, -50, 'cobblestone', 'north');
  // The engine, and two cars: one of them open, one with a chest in it.
  s.box(-16, 7, -63, -6, 7, -61, 'black_concrete'); s.box(-15, 8, -63, -9, 10, -61, (_x, k, z) => (k === 9 || z === -62 ? 'gray_concrete' : null)); s.box(-8, 8, -63, -6, 10, -61, (x, k, z) => (x === -7 && z === -62 ? 'air' : k === 9 && z !== -62 ? 'glass' : 'red_concrete')); s.box(-9, 11, -64, -5, 11, -60, 'black_concrete'); s.box(-14, 11, -62, -14, 13, -62, 'black_concrete'); s.set(-14, 14, -62, 'cobblestone_wall'); s.set(-12, 11, -62, 'gold_block'); s.box(-17, 7, -62, -17, 7, -62, 'iron_block'); s.set(-16, 9, -62, 'ochre_froglight');
  s.box(-3, 7, -63, 6, 7, -61, 'spruce_planks'); s.walls(-3, 8, -63, 6, 8, -61, 'spruce_planks'); s.box(-2, 8, -62, 5, 8, -62, 'coal_block'); s.set(1, 9, -62, 'coal_block'); s.box(9, 7, -63, 20, 7, -61, 'spruce_planks'); s.walls(9, 8, -63, 20, 10, -61, 'red_concrete'); s.box(9, 11, -63, 20, 11, -61, 'dark_oak_planks'); s.box(13, 8, -61, 15, 9, -61, 'air'); s.box(10, 8, -62, 19, 10, -62, 'air'); s.loot(19, 8, -62, 1, 'west'); s.set(10, 8, -62, 'barrel'); s.box(13, 6, -60, 15, 8, -59, 'air'); for (const q of [13, 14, 15]) { s.set(q, 6, -59, 'spruce_slab'); s.set(q, 6, -60, 'spruce_planks'); s.set(q, 7, -60, 'spruce_slab'); }

  // --- Fields --------------------------------------------------------------------------------------------------
  const field = (x0: number, z0: number, x1: number, z1: number, crop: string, along: 'x' | 'z' = 'z') => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const k = s.ground(x, z), a = along === 'z' ? x - x0 : z - z0; if (!s.isFree(x, z) || k <= 1 || !s.free(x, k + 1, z)) continue; if (a % 6 === 3) { const level_ = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([p_, q]) => s.ground(x + p_, z + q) >= k); s.set(x, k, z, level_ ? 'water' : 'dirt_path'); continue; } s.set(x, k, z, 'farmland_7'); s.set(x, k + 1, z, crop); } s.take(x0, z0, x1, z1); };
  field(22, -40, 33, -24, 'wheat_7'); field(20, 8, 36, 20, 'wheat_7', 'x'); field(-22, -44, -8, -32, 'carrots_7'); field(40, 46, 54, 58, 'potatoes_7', 'x'); field(56, -18, 70, -6, 'beetroots_3'); field(-62, 46, -50, 62, 'wheat_7', 'x');
  for (let z = 24; z <= 38; z++) for (let x = 6; x <= 20; x++) { const k = s.ground(x, z); if (!s.isFree(x, z) || !s.free(x, k + 1, z)) continue; if ((x + z * 2) % 7 === 0) s.set(x, k + 1, z, dice(x, k, z) < 0.25 ? 'carved_pumpkin' : 'pumpkin'); else if (dice(x, 1, z) < 0.1) s.set(x, k + 1, z, 'melon'); } s.take(6, 24, 20, 38);
  // The maze: maize three blocks high, and a chest in the heart of it.
  b = p.maze[4]; const maze = ['#############', '#...#.....#.#', '#.#.#.###.#.#', '#.#...#.....#', '#.#####.###.#', '#.....#...#.#', '#####.#C#.#.#', '#...#...#...#', '#.#.#####.#.#', '#.#.......#.#', '#.#####.###.#', '#.......#...#', '###.#######.#'];
  for (let z = 0; z < 26; z++) for (let x = 0; x < 26; x++) { const q = maze[z >> 1][x >> 1]; s.set(40 + x, b, 14 + z, q === '#' ? 'farmland_7' : dirt); if (q === '#') s.box(40 + x, b + 1, 14 + z, 40 + x, b + 3, 14 + z, (a, k, d) => (k === b + 3 && dice(a, k, d) < 0.35 ? null : dice(a, k, d, 3) < 0.16 ? 'hay_block' : 'persistent_yellow_poplar_leaves')); } s.loot(54, b + 1, 27, 1, 'north'); s.take(39, 13, 66, 40);
  // The scarecrow.
  b = p.crow[4]; s.box(12, b + 1, 56, 12, b + 16, 56, 'dark_oak_log'); s.box(4, b + 12, 56, 20, b + 12, 56, 'dark_oak_log_x'); s.box(9, b + 7, 55, 15, b + 13, 57, (x, k, z) => (x === 12 && z === 56 ? null : (x + k) % 4 === 0 ? 'orange_wool' : 'brown_wool')); for (const d of [-1, 1]) s.box(12 + d * 4, b + 11, 55, 12 + d * 7, b + 13, 57, (x, k, z) => (k === b + 12 && z === 56 ? null : (x + k) % 4 === 0 ? 'orange_wool' : 'brown_wool')); for (const x of [4, 20]) s.ball(x, b + 12, 56, 1.3, 'hay_block'); s.box(10, b + 4, 55, 14, b + 6, 57, (x, k, z) => (x === 12 && z === 56 ? null : k === b + 4 && (x + z) % 2 ? null : 'blue_wool'));
  s.ball(12, b + 17, 56, 3.3, (x, k, z) => { if (z < 54) { const e = x === 10 || x === 14, m = k === b + 15 && x > 9 && x < 15; return e && k === b + 18 || m ? 'ochre_froglight' : 'orange_concrete'; } return (x % 2 ? 'orange_concrete' : 'orange_terracotta'); }); s.disc(12, b + 20, 56, 4, 'brown_wool'); s.disc(12, b + 21, 56, 2, 'brown_wool'); s.disc(12, b + 22, 56, 2, 'brown_wool'); s.set(12, b + 23, 56, 'brown_wool'); s.ladder(12, 57, 'south', b + 1, b + 6); s.loot(14, b + 14, 56, 1, 'south'); s.box(8, b + 1, 52, 8, b + 1, 52, 'hay_block'); s.loot(9, b + 1, 59, 0, 'east'); s.box(11, b + 14, 57, 15, b + 15, 58, 'air'); s.ladder(12, 58, 'south', b + 1, b + 13); s.box(12, b + 1, 57, 12, b + 6, 57, 'dark_oak_log'); s.box(12, b + 14, 57, 12, b + 14, 58, 'air');

  // More houses by the way, and what people have left lying about.
  cot([21, -12, 28, -6], Math.max(5, s.ground(24, -9)), 1, 'x', { wall: plaster('stripped_dark_oak_log', 'orange_terracotta'), roof: 'spruce', doors: [['south', 24], ['west', -9]], rooms: ['work'], salt: 81 }); s.loot(27, Math.max(5, s.ground(24, -9)) + 1, -11, 0, 'west'); s.take(20, -13, 29, -5);
  cot([-24, -14, -17, -7], Math.max(4, s.ground(-20, -10)), 1, 'z', { wall: plaster('stripped_spruce_log', 'white_terracotta'), roof: 'poplar', doors: [['south', -20], ['east', -10]], rooms: ['living'], salt: 82 }); s.loot(-18, Math.max(4, s.ground(-20, -10)) + 1, -13, 0); s.take(-25, -15, -16, -6);
  s.cache(-66, 4, 0, 'west', 'cherry_log'); s.cache(-44, 34, 0, 'north', 'hay_block'); s.cache(60, 50, 0, 'west', 'hay_block'); s.cache(-16, -56, 0, 'south', 'barrel'); s.cache(66, -58, 0, 'south', 'pumpkin'); s.loot(42, p.maze[4] + 1, 38, 0, 'east'); s.cache(24, 14, 0, 'south', 'hay_block'); s.cache(-60, -60, 1, 'east', 'mossy_cobblestone');

  // --- An orchard, woods, and what grows by the way ------------------------------------------------------------
  for (let z = -4; z <= 12; z += 6) for (let x = -78; x <= -62; x += 6) { const k = s.ground(x, z); if (s.isFree(x, z, 1) && Math.abs(x) < 76) { s.tree(x, k + 1, z, 'cherry', 4, 2.5); s.take(x - 1, z - 1, x + 1, z + 1); } }
  const autumn = ['persistent_orange_poplar_leaves', 'persistent_red_poplar_leaves', 'persistent_yellow_poplar_leaves', 'persistent_oak_leaves'];
  s.grove(-76, -76, 76, 76, 9, 76, (x, k, z, r) => { const edge = Math.max(Math.abs(x), Math.abs(z)) > 56, wood = Math.hypot(x + 20, z + 50) < 18 || Math.hypot(x - 62, z - 54) < 16; if (!edge && !wood && r > 0.42) return; const q = Math.floor(dice(x, 8, z) * 4); if (r < 0.06) s.rock(x, k, z, 1.7, 'andesite'); else if (r < 0.1) s.heap(x, k, z, ['hay_block'], 3, 5); else s.tree(x, k, z, q === 3 ? 'oak' : 'poplar', 5 + Math.floor(dice(x, 9, z) * 4), 2.6 + dice(x, 10, z), autumn[q], q === 3 ? 0.75 : 1.15); }, 1);
  s.strew(0.34, 77, (_x, _k, _z, r) => (r < 0.42 ? 'short_grass' : r < 0.56 ? 'short_dry_grass' : r < 0.62 ? 'poppy' : r < 0.67 ? 'dandelion' : r < 0.7 ? 'sunflower' : r < 0.78 ? 'tall_grass' : r < 0.81 ? 'cornflower' : null));
  for (let z = -60; z <= 74; z += 1) { const x = Math.round(river(z)) + (dice(1, 2, z) < 0.5 ? -6 : 6), k = s.ground(x, z); if (dice(2, 3, z) < 0.3 && k >= 1 && k <= 2 && s.free(x, k + 1, z) && s.isFree(x, z)) s.box(x, k + 1, z, x, k + 2 + Math.floor(dice(3, 4, z) * 2), z, 'sugar_cane'); }
  s.hide(84, 11);
  s.mend();
}
