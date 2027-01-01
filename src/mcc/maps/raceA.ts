import { Canvas, dice, hills, mix, type Paint } from './Canvas';
import { beat, begin, crag, finish, legs, needle, ropes, strata, terrain, way, type Deck } from './raceKit';
import { cave, strew } from './skyKit';

const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
const ease = (t: number): number => { const k = clamp(t); return k * k * (3 - 2 * k); };

/** Large patches of one sort of ground beside another. */
const patches = (a: string, b: string, d: string, size = 6, salt = 9) => (x: number, _y: number, z: number): string => { const h = hills(x, z, size, salt) + (dice(x, 2, z, salt) - 0.5) * 0.12; return h > 0.68 ? d : h < 0.34 ? b : a; };

// --- Red Gorge -------------------------------------------------------------------------------------

/** A deep gorge of red rock with a river at the bottom. Three ways: old rope bridges, needles of rock, and a mine. */
export function drawCliffs(c: Canvas): void {
  c.biome = () => 'badlands';
  const rock = strata(['terracotta', 'orange_terracotta', 'red_terracotta', 'orange_terracotta', 'white_terracotta', 'brown_terracotta', 'orange_terracotta', 'yellow_terracotta'], 2), cap = mix('red_sand', 5, 'orange_terracotta', 3, 'coarse_dirt', 2);
  const river = (x: number) => Math.sin(x / 15) * 9 + Math.sin(x / 7) * 2;
  terrain(c, 78, (x, z) => {
    const e = hills(x, z, 9, 3) * 7, w = ease((Math.abs(z) - 41 - e) / 5), side = ease((Math.abs(x) - 30 - e) / 7) * ease((Math.abs(z - river(x)) - 9) / 9);
    const bed = Math.abs(z - river(x)) < 4.5 + e * 0.2 ? 28 : 32 + hills(x, z, 11, 5) * 7, top = 64 + (Math.abs(x) > 14 ? hills(x, z, 13, 8) * 9 * ease((Math.abs(x) - 14) / 12) : 0);
    return Math.max(bed + (top - bed) * w, bed + (58 + e * 2 - bed) * side);
  }, { skin: (x, y, z) => (y > 50 ? cap(x, y, z) : y < 34 ? mix('red_sand', 4, 'gravel', 2, 'terracotta', 2)(x, y, z) : rock(x, y, z)), soil: rock, rock, sea: 30, bed: 'gravel' });
  const deck: Deck = { floor: mix('smooth_red_sandstone', 5, 'cut_red_sandstone', 3), rim: 'dark_oak_planks', post: 'stripped_dark_oak_log', light: 'lantern', under: rock };
  begin(c, 65, deck); finish(c, 65, deck);
  c.box(-20, 65, 47, 20, 72, 53, 'air'); c.box(-20, 65, -52, 20, 78, -47, 'air');
  const edge = (x0: number, x1: number, z0: number, z1: number) => { c.box(x0, 64, z0, x1, 64, z1, cap); c.box(x0, 58, z0, x1, 63, z1, rock); };
  for (const [a, b] of [[-19, -10], [-4, 4], [11, 20]]) { edge(a, b, 45, 53); edge(a, b, -52, -47); }
  edge(-20, 20, 50, 54); edge(-20, 20, -53, -51);

  // The rope bridges.
  const wood = mix('oak_planks', 5, 'spruce_planks', 2), R = { floor: wood, rope: 'oak_fence' };
  crag(c, -14, 38, 3, 65, 30, rock, cap, 1);
  ropes(c, -14, 65, 34, 23, { ...R, gone: [30, 31, 26, 25] });
  crag(c, -15, 18, 4, 65, 30, rock, cap, 2);
  c.box(-18, 65, 12, -12, 69, 15, rock); c.box(-18, 70, 12, -12, 70, 15, cap); c.pillar(-15, 65, 70, 16, 'ladder'); c.pillar(-14, 65, 70, 16, 'ladder');
  c.box(-15, 70, -1, -15, 70, 11, 'stripped_oak_log'); c.box(-15, 70, 4, -15, 70, 5, 'air');
  crag(c, -15, -5, 3, 71, 30, rock, cap, 3);
  needle(c, -18, 69, -13, 32, rock, cap); needle(c, -15, 67, -18, 32, rock, cap); needle(c, -18, 65, -23, 32, rock, cap);
  beat(c, 0, -17, 65, -31, -15, -26); beat(c, 1, -17, 65, -37, -15, -32);
  for (const z of [-25, -31, -38]) for (const x of [-18, -14]) { c.pillar(x, 62, 66, z, 'stripped_dark_oak_log'); c.set(x, 67, z, 'lantern'); legs(c, x, 61, z, 'dark_oak_fence'); }
  crag(c, -15, -42, 3, 65, 30, rock, cap, 4);
  way(c, 0, [-14, 65, 47], [-14, 65, 38], [-14, 65, 28], [-15, 65, 18], [-15, 71, 13], [-15, 71, -4], [-18, 69, -13], [-15, 67, -18], [-18, 65, -23], [-15, 65, -42], [-14, 65, -49]);

  // The needles.
  const needles: [number, number, number][] = [[0, 65, 41], [-3, 65, 37], [0, 65, 33], [3, 66, 30], [1, 66, 26]];
  for (const [x, y, z] of needles) needle(c, x, y, z, 30, rock, cap);
  crag(c, 0, 20, 3, 65, 30, rock, cap, 5);
  for (const [x, y, z] of [[2, 66, 13], [-1, 66, 9], [-3, 67, 5], [0, 67, 1]] as const) needle(c, x, y, z, 30, rock, cap);
  crag(c, 0, -6, 3, 67, 30, rock, cap, 6);
  for (const [x, y, z] of [[1, 67, -13], [4, 67, -17], [1, 66, -21], [-2, 66, -25], [0, 66, -29]] as const) needle(c, x, y, z, 30, rock, cap);
  crag(c, 0, -36, 3, 66, 30, rock, cap, 7); needle(c, 1, 65, -43, 30, rock, cap);
  way(c, 1, [0, 65, 47], [0, 65, 33], [0, 65, 20], [0, 67, 1], [0, 67, -6], [1, 66, -21], [0, 66, -36], [0, 65, -49]);

  // The mine: no great jumps, but a longer way.
  const frame = 'dark_oak_fence', rail = (x0: number, x1: number, y: number, z0: number, z1: number, gone: number[] = []) => {
    for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) { if (!gone.includes(z)) c.box(x0, y - 1, z, x1, y - 1, z, mix('dark_oak_planks', 5, 'spruce_planks', 3)); if (z % 5 === 0) for (const x of [x0 - 1, x1 + 1]) { c.pillar(x, y - 1, y + 1, z, frame); legs(c, x, y - 2, z, frame); } }
    for (const x of [x0 - 1, x1 + 1]) c.box(x, y, Math.min(z0, z1), x, y, Math.max(z0, z1), frame);
  };
  rail(14, 16, 65, 44, 33);
  crag(c, 17, 24, 8, 75, 30, rock, cap, 8); crag(c, 21, 19, 5, 79, 30, rock, cap, 9);
  cave(c, [[15, 65, 34], [14, 65, 27], [19, 65, 22], [18, 65, 15], [17, 65, 12]], 1.6, mix('gravel', 3, 'coarse_dirt', 3, 'oak_planks', 1));
  for (const [x, z] of [[14, 30], [17, 24], [19, 19]]) { c.box(x - 2, 68, z, x + 2, 68, z, 'dark_oak_planks'); c.pillar(x - 2, 65, 67, z, frame); c.pillar(x + 2, 65, 67, z, frame); c.set(x, 67, z, 'lantern_hanging'); }
  for (const [x, y, z, o] of [[12, 66, 27, 'gold_ore'], [21, 66, 24, 'copper_ore'], [21, 67, 20, 'gold_ore'], [16, 66, 20, 'iron_ore'], [12, 67, 30, 'redstone_ore']] as const) c.set(x, y, z, o);
  for (let i = 0; i < 4; i++) rail(16, 18, 65 - i, 14 - i * 2, 13 - i * 2);
  rail(16, 18, 61, 6, -2, [3, 2]);
  crag(c, 17, -10, 6, 69, 30, rock, cap, 10); c.box(16, 61, -4, 18, 63, -3, 'air'); c.box(16, 60, -4, 18, 60, -2, 'dark_oak_planks'); c.pillar(17, 61, 68, -4, 'ladder'); c.box(16, 61, -5, 18, 68, -5, rock); c.box(16, 68, -5, 18, 68, -5, cap); c.box(17, 69, -4, 17, 71, -4, 'air');
  rail(15, 17, 67, -18, -27, [-21, -22]); rail(13, 15, 66, -28, -37, [-32, -33]);
  crag(c, 15, -42, 3, 65, 30, rock, cap, 11);
  way(c, 2, [15, 65, 47], [15, 65, 36], [14, 65, 27], [19, 65, 21], [17, 65, 13], [17, 61, 5], [17, 61, -3], [17, 69, -6], [17, 69, -13], [16, 67, -20], [14, 66, -30], [15, 65, -42], [15, 65, -49]);

  // Water from the rim, and what grows there.
  for (const [x, z] of [[-30, 46], [27, -46]]) c.box(x, 31, z, x + 2, 64, z, 'water');
  strew(c, 74, ['red_sand', 'orange_terracotta', 'coarse_dirt'], ['dead_bush', 6, 'short_dry_grass', 3, 'cactus', 0.4], 0.05, 21, 76);
  for (let i = 0; i < 26; i++) { const x = Math.round((dice(i, 1, 1, 4) - 0.5) * 130), z = Math.round(river(x) + (i & 1 ? 9 : -9)); for (let y = 42; y > 28; y--) if (c.at(x, y, z)) { c.tree(x, y + 1, z, 'acacia', 4 + (i % 3), 2); break; } }
}

// --- Treetops ----------------------------------------------------------------------------------------------

/** High up in a forest of giants, from house to house. What bridges there were have fallen down: bring your own. */
export function drawTreetops(c: Canvas): void {
  c.biome = () => 'old_growth_pine_taiga';
  const brook = (x: number) => Math.sin(x / 12) * 10 - 4;
  terrain(c, 78, (x, z) => (Math.abs(z - brook(x)) < 3.5 ? 36 : 39 + hills(x, z, 14, 2) * 6), { skin: patches('grass_block', 'moss_block', 'podzol', 5), soil: 'dirt', rock: 'stone', sea: 38, bed: 'gravel' });
  const bark = 'spruce_wood', plank = mix('spruce_planks', 5, 'oak_planks', 1);
  const LEAVES = [['persistent_oak_leaves', 'persistent_birch_leaves'], ['persistent_azalea_leaves', 'persistent_flowering_azalea_leaves'], ['persistent_birch_leaves', 'persistent_azalea_leaves'], ['persistent_jungle_leaves', 'persistent_oak_leaves']];
  /** One of the giants: a deck round its trunk (feet at `y`), branches towards others, a crown above. */
  const giant = (x: number, z: number, y: number, r: number, o: { deck?: number; crown?: number; to?: [number, number, number][]; hut?: boolean; up?: number; /** So long a ladder hangs from its southern edge. */ rope?: number } = {}): void => {
    const d = o.deck ?? 4, top = y + (o.up ?? 12), R = o.crown ?? 6.5, kind = LEAVES[(Math.abs(x * 7 + z) >> 1) & 3], leaf = mix(kind[0], 4, kind[1], 2);
    const blob = (bx: number, by: number, bz: number, q: number) => c.ball(bx, by, bz, q, (a, b, e) => (b > y + 6 && dice(a, b, e, 6) < 0.9 && Math.hypot(a - bx, (b - by) / 0.6, e - bz) > q * 0.5 ? leaf(a, b, e) : null), 0.6);
    blob(x, top + 3, z, R); for (let i = 0; i < 3; i++) { const a = i * 2.1 + z; blob(Math.round(x + Math.cos(a) * R * 0.7), top - 1 + i * 2, Math.round(z + Math.sin(a) * R * 0.7), R * 0.62); }
    for (let h = 37; h <= top; h++) { const k = r + (h < 48 ? (48 - h) * 0.28 : 0) - (h > y + 6 ? 0.6 : 0), n = Math.ceil(k); for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) if (Math.hypot(a, b) <= k + 0.2) c.set(x + a, h, z + b, bark); }
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + x, len = R * 0.7; for (let k = 1; k < len; k++) c.set(Math.round(x + Math.cos(a) * k), top - 3 + (k >> 1), Math.round(z + Math.sin(a) * k), bark); }
    if (d > 0) {
      c.disc(x, y - 1, z, d, plank, r - 0.3); c.disc(x, y - 1, z, d, 'stripped_spruce_log', d - 1);
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const q = Math.round(d * 0.7); c.set(x + a * q, y, z + b * q, 'spruce_fence'); c.set(x + a * q, y + 1, z + b * q, 'lantern'); for (let k = 1; k < q; k++) c.set(x + a * k, y - 1 - (q - k), z + b * k, 'dark_oak_log'); }
    }
    if (o.hut) { const s = r + 1; for (const h of [3, 4]) c.disc(x, y + h, z, s + 4 - h, 'spruce_planks', r - 0.5); c.disc(x, y + 5, z, s, 'spruce_planks', r - 0.5); }
    if (o.rope) { c.pillar(x, y - 2 - o.rope, y - 1, z + d, 'stripped_spruce_log'); c.pillar(x, y - 1 - o.rope, y - 1, z + d + 1, 'ladder'); c.box(x - 1, y - 2 - o.rope, z + d, x + 1, y - 2 - o.rope, z + d + 2, plank); }
    // Branches that reach out: what is left of the old bridges.
    for (const [tx, tz, len] of o.to ?? []) { const l = Math.hypot(tx - x, tz - z); for (let k = d; k <= d + len; k += 0.5) c.set(Math.round(x + ((tx - x) / l) * k), y - 1, Math.round(z + ((tz - z) / l) * k), 'stripped_dark_oak_wood'); }
  };
  const deck: Deck = { floor: plank, rim: 'stripped_spruce_log', post: 'stripped_dark_oak_log', light: 'lantern', under: 'dark_oak_planks' };
  for (const [x, z] of [[-8, 66], [8, 66]]) giant(x, z, 65, 3, { deck: 0, crown: 10, up: 15 });
  begin(c, 65, deck); finish(c, 66, deck);
  for (const x of [-9, 9]) { c.box(x - 1, 38, -61, x + 1, 63, -59, bark); }
  const T: [number, number, number, Parameters<typeof giant>[4]][] = [
    [-13, 41, 66, { to: [[-20, 23, 3], [1, 26, 2]], hut: true }], [10, 41, 64, { to: [[1, 26, 2], [19, 22, 3]] }],
    [-20, 23, 69, { to: [[-11, 6, 3]], up: 11, rope: 2 }], [1, 25, 65, { to: [[-11, 6, 2], [11, 4, 2]], hut: true, up: 14 }], [20, 22, 62, { to: [[11, 4, 3]], up: 15 }],
    [-11, 5, 67, { to: [[-21, -13, 3], [1, -12, 2]], up: 13 }], [11, 4, 64, { to: [[1, -12, 3], [20, -14, 2]], hut: true, rope: 1 }],
    [-21, -13, 70, { to: [[-10, -31, 3]], up: 10, rope: 2 }], [1, -13, 64, { to: [[-10, -31, 3], [12, -32, 2]], up: 14 }], [20, -15, 67, { to: [[12, -32, 3]], hut: true, rope: 2 }],
    [-10, -32, 67, { to: [[-4, -50, 5]], hut: true, rope: 2 }], [12, -33, 65, { to: [[6, -50, 4]], up: 14 }],
  ];
  for (const [x, z, y, o] of T) giant(x, z, y, 2, o);
  for (const [x, z, y] of [[-40, 30, 60], [40, 36, 60], [-44, -8, 60], [42, 0, 60], [-38, -40, 60], [40, -36, 60], [-30, 58, 60], [32, 62, 60], [-28, -66, 60], [30, -64, 60], [-58, 10, 60], [60, 18, 60], [0, 76, 60], [-56, 46, 60], [58, -20, 60]]) giant(x, z, y, 2.6, { deck: 0, crown: 11, up: 16 + ((x + z) & 3) });
  const at = (i: number): [number, number, number] => { const [x, z, y] = T[i]; return [x + (x < 0 ? 3 : x > 2 ? -3 : 3), y, z]; }, go = (of: number, ...l: number[]) => way(c, of, [T[l[0]][0] < 0 ? -7 : 7, 65, 54], ...l.map(at), [0, 66, -55]);
  go(0, 0, 2, 5, 7, 10); go(1, 1, 3, 5, 8, 10); go(2, 1, 4, 6, 9, 11); go(3, 0, 3, 6, 8, 11);
  c.zone('build', -34, 50, -58, 34, 92, 53);
  strew(c, 70, ['moss_block', 'grass_block', 'podzol'], ['fern', 6, 'short_grass', 5, 'red_mushroom', 1, 'brown_mushroom', 1, 'azalea', 1], 0.22, 31, 60);
}

// --- Cold Run --------------------------------------------------------------------------------------------------

/** From the top of a frozen mountain down chutes of ice, over the floes, to the camp on the other shore. */
export function drawGlacier(c: Canvas): void {
  c.biome = () => 'snowy_slopes';
  // How high the mountain is along the way, and the three chutes in it.
  const slope = (z: number) => 64 + 32 * ease((z - 4) / 48), snow = mix('snow_block', 8, 'powder_snow', 0), stone = mix('stone', 5, 'andesite', 2, 'packed_ice', 1);
  const mid = (z: number) => Math.round(Math.sin((z - 50) / 9) * 2.5), left = (z: number) => Math.round(-15 + Math.sin(z / 7) * 2.5), right = (z: number) => Math.round(16 + Math.sin(z / 6 + 2) * 2);
  terrain(c, 78, (x, z) => {
    const e = hills(x, z, 10, 4), far = Math.abs(x);
    if (z < 4) { const shore = ease((-44 - z + e * 5) / 6) * 8 + ease((far - 40 - e * 8) / 10) * (12 + e * 16); return 56 + shore + (z < -70 ? e * 6 : 0); }
    return slope(z) - 1 + (far > 22 ? (far - 22) * 0.55 + e * 10 * ease((far - 22) / 12) : e * 1.2);
  }, { skin: snow, soil: mix('snow_block', 3, 'packed_ice', 1), rock: stone, sea: 61, bed: 'gravel' });
  const deck: Deck = { floor: mix('spruce_planks', 5, 'stripped_spruce_log', 1), rim: 'dark_oak_planks', post: 'stripped_spruce_log', light: 'lantern', under: 'packed_ice' };
  c.box(-12, 97, 44, 12, 108, 66, 'air'); begin(c, 97, deck);
  c.box(-22, 90, 48, 22, 95, 53, snow); c.box(-22, 96, 48, 22, 96, 53, 'snow_block'); c.box(-22, 97, 48, 22, 104, 53, 'air');
  // Chutes: always a step down, never up, with a wall of snow on either side.
  const chute = (at: (z: number) => number, w: number, floor: Paint, holes: [number, number][] = []): void => {
    for (let z = 48; z >= 2; z--) {
      const y = Math.round(slope(z)), x = at(z);
      for (let k = -w - 1; k <= w + 1; k++) {
        c.box(x + k, y + 1, z, x + k, y + 7, z, 'air');
        if (Math.abs(k) > w) { c.box(x + k, y - 4, z, x + k, y + 1, z, snow); continue; }
        const gone = holes.some(([a, b]) => z <= a && z >= b);
        if (gone) { c.box(x + k, y - 9, z, x + k, y, z, 'air'); c.set(x + k, y - 10, z, 'powder_snow'); c.zone('pit', x + k, y - 9, z, x + k, y - 3, z); } else { c.box(x + k, y - 3, z, x + k, y - 1, z, 'packed_ice'); c.set(x + k, y, z, floor); }
      }
    }
  };
  chute(mid, 2, mix('blue_ice', 3, 'packed_ice', 1), [[39, 37], [26, 23], [14, 12]]);
  chute(left, 1, mix('packed_ice', 3, 'snow_block', 2), [[33, 32]]);
  chute(right, 2, (_x, _y, z) => (z % 9 < 4 ? 'snow_block' : 'blue_ice'), [[30, 28]]);
  // The left one goes through the ice itself.
  for (let z = 30; z >= 10; z--) { const x = left(z), y = Math.round(slope(z)); for (let k = -3; k <= 3; k++) { c.box(x + k, y + 5, z, x + k, y + 9 - Math.abs(k), z, 'packed_ice'); if (Math.abs(k) > 1) c.box(x + k, y, z, x + k, y + 5, z, Math.abs(k) === 2 && z % 5 === 0 ? 'sea_lantern' : 'packed_ice'); } }
  // Snowmen and firs beside the chutes; rocks that stick out.
  for (const [x, z] of [[-8, 42], [9, 40], [-7, 24], [8, 20], [24, 34], [-24, 30], [26, 14], [-25, 12]]) { const y = Math.round(slope(z)) + 2; for (let i = 0; i < 4; i++) c.disc(x, y + 1 + i * 2, z, 3 - i * 0.8, (a, h, b) => (dice(a, h, b, 2) < 0.25 ? 'snow_block' : 'persistent_spruce_leaves')); c.pillar(x, y - 1, y + 7, z, 'spruce_log'); }

  // The floes.
  const floe = (x: number, z: number, r: number, y = 64, p: Paint = 'snow_block') => { c.disc(x, y - 1, z, r, p); c.disc(x, y - 2, z, r, 'packed_ice'); c.disc(x, y - 3, z, r - 0.8, 'blue_ice'); };
  const ice = mix('packed_ice', 1, 'snow_block', 5);
  for (const [x, z, r] of [[-15, 0, 3], [-17, -8, 2], [-13, -14, 2], [-16, -21, 2], [-20, -27, 2], [-15, -32, 2], [-12, -38, 2]]) floe(x, z, r);
  for (const [x, z, r] of [[1, 0, 4], [-2, -8, 2], [2, -13, 1.4], [0, -18, 2], [-3, -23, 1.4], [1, -27, 1.4], [4, -31, 2], [0, -35, 1.4], [-2, -40, 1.4]]) floe(x, z, r, 64, ice);
  floe(16, 0, 4); beat(c, 0, 15, 64, -10, 17, -5); beat(c, 1, 15, 64, -16, 17, -11); floe(16, -20, 3); beat(c, 1, 15, 64, -29, 17, -24); beat(c, 0, 15, 64, -35, 17, -30); floe(15, -39, 3);
  c.box(-22, 61, -53, 22, 62, -44, 'packed_ice'); c.box(-22, 63, -53, 22, 63, -44, snow); c.box(-22, 64, -53, 22, 74, -44, 'air');
  finish(c, 64, deck);
  // Icebergs, a ship held fast, and the camp.
  const berg = (x: number, z: number, r: number, h: number) => { for (let y = 58; y < 62 + h; y++) { const k = r * (1 - ((y - 58) / (h + 5)) ** 1.5), n = Math.ceil(k); for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) if (Math.hypot(a, b * 1.2) + hills(x + a, z + b + y, 3, 5) * 1.5 <= k) c.set(x + a, y, z + b, y > 60 + h * 0.7 ? 'snow_block' : dice(a, y, b, 7) < 0.3 ? 'blue_ice' : 'packed_ice'); } };
  berg(-30, -12, 7, 15); berg(30, -6, 6, 11); berg(-34, -32, 6, 10); berg(33, -28, 8, 18); berg(-7, -27, 2.4, 5); berg(9, -14, 2.4, 6); berg(-9, -4, 2, 4);
  for (let i = 0; i < 13; i++) { const w = i < 3 ? i + 1 : i > 10 ? 2 : 3; c.box(-29 - w, 62, -20 + i - 2, -29 + w, 65, -20 + i - 2, (x, y) => (y < 65 && Math.abs(x + 29) < w ? null : 'dark_oak_planks')); c.box(-29 - w + 1, 63, -22 + i, -29 + w - 1, 63, -22 + i, 'spruce_planks'); }
  c.pillar(-29, 64, 78, -16, 'stripped_spruce_log'); c.box(-33, 70, -16, -25, 76, -16, (x, y) => (dice(x, y, 1, 3) < 0.8 ? 'white_wool' : null));
  way(c, 0, [-15, 97, 50], [left(40), Math.round(slope(40)) + 1, 40], [left(22), Math.round(slope(22)) + 1, 22], [-15, 64, 0], [-17, 64, -8], [-16, 64, -21], [-15, 64, -32], [-12, 64, -38], [-8, 64, -48]);
  way(c, 1, [0, 97, 50], [mid(42), Math.round(slope(42)) + 1, 42], [mid(30), Math.round(slope(30)) + 1, 30], [mid(18), Math.round(slope(18)) + 1, 18], [1, 64, 0], [0, 64, -18], [4, 64, -31], [0, 64, -48]);
  way(c, 2, [16, 97, 50], [right(40), Math.round(slope(40)) + 1, 40], [right(20), Math.round(slope(20)) + 1, 20], [16, 64, 0], [16, 64, -20], [15, 64, -39], [10, 64, -48]);
}

// --- The Siege ------------------------------------------------------------------------------------------------------

/** Up a hill, over a moat, through the gates of a castle and up to its roof, with arrows coming the other way. */
export function drawSiege(c: Canvas): void {
  c.biome = () => 'plains';
  const up = (z: number) => 60 + 5 * ease((50 - z) / 26), turf = mix('grass_block', 8, 'coarse_dirt', 2, 'dirt_path', 1), wall = mix('stone_bricks', 7, 'cracked_stone_bricks', 2, 'mossy_stone_bricks', 2, 'andesite', 1), floor = mix('cobblestone', 4, 'stone', 2, 'gravel', 1, 'andesite', 2);
  terrain(c, 78, (x, z) => {
    const e = hills(x, z, 16, 6), far = Math.hypot(Math.max(0, Math.abs(x) - 26), Math.max(0, Math.abs(z + 20) - 46));
    const ring = Math.max(Math.abs(x) - 24, z > 0 ? z - 14 : -62 - z);
    if (ring > -6 + 2 && ring <= 6 && z < 21) return 55; // the moat all round
    return z > 14 || ring > 6 ? up(Math.min(50, Math.max(20, z))) - 1 + e * 2 * clamp(far / 8) + Math.max(0, Math.abs(x) - 34) * 0.12 * e * 3 : 64;
  }, { skin: turf, soil: 'dirt', rock: mix('stone', 4, 'cobblestone', 1), sea: 58, bed: 'gravel' });
  const deck: Deck = { floor: mix('oak_planks', 4, 'stripped_oak_log', 1), rim: 'dark_oak_planks', post: 'stripped_dark_oak_log', light: 'lantern', under: 'dirt' };
  c.box(-10, 60, 53, 10, 66, 63, 'air'); begin(c, 61, deck); c.box(-10, 58, 53, 10, 58, 63, 'dirt');
  // The camp: tents, a catapult, banners, fires.
  for (const [x, z, p] of [[-18, 58, 'red_wool'], [18, 59, 'blue_wool'], [-20, 48, 'yellow_wool'], [21, 49, 'lime_wool']] as const) { const y = Math.round(up(z)); for (let i = 0; i < 4; i++) for (let k = -3; k <= 3; k++) { c.set(x - 3 + i, y + i, z + k, k % 2 ? p : 'white_wool'); c.set(x + 3 - i, y + i, z + k, k % 2 ? p : 'white_wool'); } c.set(x, y, z, 'campfire'); }
  for (const s of [-1, 1]) { const x = s * 27, y = Math.round(up(36)); c.box(x - 2, y, 32, x + 2, y, 40, 'stripped_oak_log'); for (const k of [-2, 2]) for (let i = 0; i < 5; i++) c.set(x + k, y + i, 36, 'oak_log'); for (let i = 0; i < 9; i++) c.set(x, y + 3 + (i >> 1) * 1, 40 - i, 'stripped_oak_log'); c.ball(x, y + 8, 31, 1.3, 'cobblestone'); }
  // The field: trenches to jump, walls of earth to climb, spikes of wood.
  for (const [z, h] of [[45, 0], [34, 0]]) { const y = Math.round(up(z)); c.box(-22, y - 8, z, 22, y - 1 + h, z + 2, 'air'); c.box(-22, y - 9, z, 22, y - 8, z + 2, 'mud'); c.zone('pit', -22, y - 7, z, 22, y - 3, z + 2); for (const x of [-16, 3, 15]) c.box(x, y - 1, z, x + 1, y - 1, z + 2, 'oak_planks'); }
  for (const [z, x0, x1] of [[40, -14, -3], [40, 5, 16], [29, -20, -9], [29, -2, 10], [29, 17, 22]]) { const y = Math.round(up(z)); c.box(x0, y, z, x1, y, z + 1, 'packed_mud'); c.box(x0 + 1, y + 1, z, x1 - 1, y + 1, z, 'mud_bricks'); for (let x = x0; x <= x1; x += 3) c.pillar(x, y + 1, y + 2, z, 'dark_oak_fence'); }
  c.box(-23, 63, 20, 23, 64, 24, (x, y, z) => (y === 64 ? turf(x, y, z) : 'dirt')); c.box(-23, 65, 20, 23, 72, 24, 'air');

  // The moat (z 19 to 9) and the outer wall (z 8 to 4), twelve high.
  c.box(-24, 61, 9, 24, 74, 19, 'air');
  c.box(-24, 52, 4, 24, 76, 8, (x, y, z) => (y === 76 && (z === 4 || z === 8) ? ((x & 1) ? 'stone_brick_wall' : wall(x, y, z)) : y > 72 && z > 4 && z < 8 ? null : wall(x, y, z)));
  for (const x of [-24, 24, -7, 7]) { c.box(x - 3, 52, 3, x + 3, 79, 9, (a, y, z) => (Math.abs(a - x) === 3 || z === 3 || z === 9 || y < 73 || y === 79 ? (y === 79 && ((a + z) & 1) ? null : wall(a, y, z)) : null)); c.set(x, 70, 10, 'wall_torch_south'); }
  // In the middle the bridge, which comes and goes, and two gates one behind the other.
  beat(c, 0, -2, 65, 15, 2, 19); beat(c, 1, -2, 65, 10, 2, 14);
  c.box(-3, 64, 3, 3, 64, 9, floor); c.box(-2, 65, 3, 2, 69, 9, 'air'); c.zone('shut', -2, 65, 8, 2, 68, 8, 0); c.zone('shut', -2, 65, 4, 2, 68, 4, 1); c.box(-2, 69, 3, 2, 69, 9, 'dark_oak_planks');
  c.box(-4, 65, 9, 4, 71, 9, (x, y) => (Math.abs(x) > 2 || y > 69 ? 'polished_andesite' : null));
  // On the left a breach: stones in the water, rubble, and a hole in the wall.
  for (const [x, z] of [[-16, 17], [-13, 14], [-16, 11]]) { c.box(x, 58, z, x + 1, 64, z + 1, wall); }
  for (let z = 9; z >= 3; z--) for (let x = -19; x <= -12; x++) { const h = 65 + Math.max(0, 3 - Math.abs(z - 6)) + (Math.abs(x + 15) > 1 && dice(x >> 1, 1, z, 3) < 0.25 ? 1 : 0); c.box(x, h, z, x, 76, z, (a, y, b) => (y <= 74 - Math.abs(x + 15.5) * 0.9 || y === 76 || (y > 72 && b > 4 && b < 8) ? 'air' : wall(a, y, b))); c.box(x, 62, z, x, h - 1, z, mix('cobblestone', 4, 'stone_bricks', 2, 'gravel', 1, 'cracked_stone_bricks', 2)); }
  // On the right a tower on wheels, with steps inside: over the wall.
  c.box(13, 58, 11, 19, 64, 20, mix('dark_oak_planks', 3, 'oak_planks', 2));
  c.walls(13, 65, 10, 19, 77, 17, (x, y, z) => ((x === 13 || x === 19) && (z === 10 || z === 17) ? 'stripped_dark_oak_log' : z === 17 && x > 14 && x < 18 && y < 68 ? null : z === 10 && x > 14 && x < 18 && y > 72 && y < 76 ? null : (x + y + z) % 5 === 0 ? null : 'dark_oak_planks'));
  for (const y of [68, 72]) c.box(14, y, 11, 18, y, 16, 'oak_planks');
  c.pillar(18, 65, 68, 12, 'ladder'); c.set(18, 69, 12, 'air'); c.pillar(14, 69, 72, 12, 'ladder'); c.set(14, 73, 12, 'air'); c.box(18, 65, 11, 18, 68, 11, 'dark_oak_planks'); c.box(14, 69, 11, 14, 72, 11, 'dark_oak_planks');
  c.box(15, 72, 8, 17, 72, 10, 'oak_planks'); c.box(15, 73, 8, 17, 75, 10, 'air'); c.box(12, 73, 4, 20, 75, 8, (x, y, z) => (z === 4 && y > 73 && x !== 15 && x !== 16 ? wall(x, y, z) : 'air')); c.box(13, 78, 10, 19, 78, 17, 'dark_oak_slab');

  // The yard: paved, with stalls, a well, and bows over it.
  c.box(-23, 64, -26, 23, 64, 3, floor); c.box(-23, 65, -26, 23, 84, 3, 'air');
  for (const s of [-1, 1]) c.box(s * 24, 60, -62, s * 26, 78, 3, wall);
  for (const [x, z, p] of [[-16, -6, 'red_wool'], [14, -8, 'blue_wool'], [-8, -16, 'yellow_wool'], [17, -18, 'lime_wool'], [5, -3, 'orange_wool']] as const) { c.box(x - 2, 65, z, x + 2, 65, z, 'barrel'); for (const k of [-2, 2]) c.pillar(x + k, 66, 67, z, 'oak_fence'); c.box(x - 2, 68, z - 1, x + 2, 68, z + 1, (a) => (a & 1 ? p : 'white_wool')); }
  c.walls(-2, 65, -12, 1, 65, -9, 'stone_brick_wall'); c.box(-1, 64, -11, 0, 64, -10, 'water'); for (const x of [-2, 1]) c.pillar(x, 66, 67, -9, 'dark_oak_fence'); c.box(-2, 68, -12, 1, 68, -9, 'dark_oak_slab');
  // Down from the wall on the right: a hay cart under it.
  c.box(14, 65, 0, 18, 65, 2, 'hay_block');
  // The inner wall: feet at 72 on top, with three ways up, and gates.
  c.box(-23, 60, -34, 23, 71, -27, wall); c.box(-23, 71, -34, 23, 71, -27, 'polished_andesite');
  for (let x = -23; x <= 23; x++) if (Math.abs(x) > 3 && Math.abs(x + 15) > 2 && Math.abs(x - 16) > 2) c.set(x, 72, -27, x & 1 ? 'stone_brick_wall' : 'stone_bricks');
  for (let i = 0; i < 7; i++) { c.box(-3, 65 + i, -20 - i, 3, 72 + i, -20 - i, 'air'); for (let x = -3; x <= 3; x++) c.stair(x, 65 + i, -20 - i, 'stone_brick', 'north'); c.box(-3, 60, -20 - i, 3, 64 + i, -20 - i, wall); } c.box(-3, 72, -27, 3, 76, -27, 'air');
  c.zone('shut', -3, 65, -19, 3, 69, -19, 1); for (const s of [-4, 4]) { c.pillar(s, 65, 70, -19, 'polished_andesite'); c.set(s, 71, -19, 'lantern'); } c.box(-4, 70, -19, 4, 70, -19, 'polished_andesite'); c.box(-3, 65, -19, 3, 69, -19, 'air');
  c.box(-17, 65, -26, -13, 65, -24, 'hay_block'); c.box(-16, 66, -26, -14, 66, -25, 'hay_block'); c.pillar(-15, 67, 71, -26, 'ladder'); c.pillar(-14, 67, 71, -26, 'ladder');
  for (const [x, y, z] of [[12, 65, -21], [15, 66, -22], [18, 67, -22], [20, 68, -24], [17, 69, -25], [15, 70, -25], [16, 71, -26]]) c.box(x, y, z, x + 1, y, z, 'stone_bricks');
  // The keep: a hall with a carpet, or round it along the ledge; up to the roof where the barn is.
  c.box(-23, 60, -46, 23, 77, -35, (x, y, z) => (y < 72 ? wall(x, y, z) : y === 77 ? 'polished_andesite' : Math.abs(x) < 21 && z < -35 && z > -46 && y > 71 ? null : (Math.abs(x) % 6 === 3 && y < 76 ? 'glass' : wall(x, y, z))));
  c.box(-20, 72, -45, 20, 76, -36, 'air'); c.box(-20, 71, -45, 20, 71, -36, (x, _y, z) => (Math.abs(x) < 2 ? 'red_wool' : (x + z) & 1 ? 'polished_andesite' : 'polished_diorite'));
  for (const x of [0, -15, 16]) { c.box(x - 2, 72, -35, x + 2, 75, -35, 'air'); } c.zone('shut', -2, 72, -35, 2, 75, -35, 0);
  for (const x of [-10, 10, -18, 18]) for (const z of [-39, -43]) { c.pillar(x, 72, 76, z, 'polished_andesite'); } for (const x of [-6, 6]) c.set(x, 76, -40, 'lantern_hanging');
  for (let i = 0; i < 6; i++) for (const m of [-8, 8]) { c.box(m - 1, 72 + i, -40 - i, m + 1, 77 + i, -40 - i, 'air'); for (let x = m - 1; x <= m + 1; x++) c.stair(x, 72 + i, -40 - i, 'stone_brick', 'north'); if (i) c.box(m - 1, 71 + i, -40 - i, m + 1, 71 + i, -40 - i, wall); }
  c.box(-23, 60, -62, 23, 76, -46, (x, y, z) => (z === -46 || z === -62 || Math.abs(x) === 23 || y > 74 ? wall(x, y, z) : null)); c.box(-23, 77, -62, 23, 77, -46, 'polished_andesite'); c.box(-23, 78, -62, 23, 82, -46, 'air');
  for (const m of [-8, 8]) c.box(m - 1, 77, -45, m + 1, 77, -45, 'polished_andesite');
  finish(c, 78, { floor: 'polished_andesite', rim: 'stone_bricks', post: 'stone_bricks', light: 'lantern', under: wall });
  for (const s of [-1, 1]) { c.box(s * 23 - 4, 56, -66, s * 23 + 4, 92, -58, (x, y, z) => (Math.hypot(x - s * 23, z + 62) <= 4.3 ? (y > 90 && ((x + z) & 1) ? null : wall(x, y, z)) : null)); c.pillar(s * 23, 93, 98, -62, 'dark_oak_fence'); c.box(s * 23 + 1, 96, -62, s * 23 + 5, 98, -62, s < 0 ? 'red_wool' : 'blue_wool'); }
  // Bows: on the gate towers over the field, and on the inner wall over the yard.
  for (const [x, y, z, of] of [[-7, 74, 11, 0], [7, 74, 11, 35], [-20, 74, 11, 20], [-9, 74, -26, 10], [9, 74, -26, 45], [-19, 73, -26, 28]]) c.mark('bow', x, y, z, { yaw: Math.PI, of, tag: '70,1.3' });
  const gy = (z: number) => Math.round(up(z) - 1) + 1;
  way(c, 0, [-15, 60, 52], [-15, gy(44), 44], [-16, gy(32), 32], [-7, 65, 27], [-15, 65, 21], [-15, 65, 9], [-15, 65, 1], [-12, 65, -12], [-15, 65, -22], [-15, 72, -28], [-15, 72, -38], [-8, 78, -47]);
  way(c, 1, [3, 60, 52], [3, gy(44), 44], [0, gy(38), 38], [3, gy(32), 32], [-4, 65, 27], [0, 65, 21], [0, 65, 6], [0, 65, 1], [4, 65, -10], [0, 65, -17], [0, 72, -28], [0, 72, -38], [8, 72, -39], [8, 78, -47]);
  way(c, 2, [15, 60, 52], [15, gy(44), 44], [18, gy(38), 38], [15, gy(32), 32], [13, 65, 27], [16, 65, 19], [17, 69, 14], [16, 73, 14], [16, 73, 6], [16, 66, 1], [10, 65, -10], [12, 66, -21], [16, 72, -28], [16, 72, -38], [8, 78, -47]);
  // (The places out on the field stand on whatever the ground is there.)
  for (const m of c.marks.via) if (m.z > 20) { let y = m.y + 3; while (y > m.y - 4 && !c.at(Math.floor(m.x), y - 1, Math.floor(m.z))) y--; m.y = y; }
  strew(c, 74, ['grass_block'], ['short_grass', 9, 'poppy', 1, 'dandelion', 1, 'oxeye_daisy', 1], 0.14, 41, 78);
}
