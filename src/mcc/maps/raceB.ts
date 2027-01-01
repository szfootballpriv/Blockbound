import { Canvas, dice, hills, mix, type Paint } from './Canvas';
import { beat, begin, fast, finish, pad, strata, terrain, way, type Deck } from './raceKit';
import { strew } from './skyKit';

const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
const ease = (t: number): number => { const k = clamp(t); return k * k * (3 - 2 * k); };

// --- The Broken Span -------------------------------------------------------------------------------

/** A great old bridge over the sea that has come down in five places. Over the road with wool, along what is left of its parapets, on the scaffold under it, or over the aqueduct beside it. */
export function drawSpan(c: Canvas): void {
  c.biome = () => 'beach';
  const rock = strata(['stone', 'andesite', 'stone', 'diorite', 'tuff'], 3), brick = mix('stone_bricks', 7, 'cracked_stone_bricks', 2, 'mossy_stone_bricks', 1, 'andesite', 1), road = mix('polished_andesite', 4, 'andesite', 3, 'cobblestone', 2);
  terrain(c, 78, (x, z) => {
    const e = hills(x, z, 11, 4), cliff = ease((Math.abs(z) - 51 - e * 4 * ease((Math.abs(x) - 12) / 10) - Math.max(0, Math.abs(x) - 22) * 0.25) / 4);
    const reef = Math.max(0, 1 - Math.hypot(x - 36, z - 6) / 12) * 13 + Math.max(0, 1 - Math.hypot(x + 38, z + 22) / 10) * 10;
    return 35 + e * 2 + reef + (69 - 35 + (Math.abs(x) > 13 ? hills(x, z, 15, 9) * 7 * ease((Math.abs(x) - 13) / 9) : 0) - reef) * cliff;
  }, { skin: (x, y, z) => (y > 60 ? mix('grass_block', 8, 'coarse_dirt', 1)(x, y, z) : y < 43 ? 'sand' : rock(x, y, z)), soil: (x, y, z) => (y > 60 ? 'dirt' : rock(x, y, z)), rock, sea: 40, bed: 'sand' });
  const deck: Deck = { floor: road, rim: 'stone_bricks', post: 'polished_deepslate', light: 'lantern', under: brick };
  for (const s of [1, -1]) { c.box(-16, 62, s * 50, 16, 68, s * 54, brick); c.box(-16, 69, s * 49, 16, 69, s * 54, road); c.box(-17, 70, Math.min(s * 48, s * 64), 17, 86, Math.max(s * 48, s * 64), 'air'); }
  begin(c, 70, deck); finish(c, 70, deck);

  // The bridge: piers every sixteen blocks, arches between them, the road on top.
  const gaps: [number, number][] = [[46, 40], [26, 18], [-8, -16], [-24, -30], [-42, -46]], gone = (x: number, z: number, y: number): boolean => gaps.some(([a, b]) => { const r = y > 67 ? 0 : (dice(x, y, z > (a + b) / 2 ? 1 : 2, 8) - 0.25) * 3; return z <= a + r && z >= b - r; });
  for (let z = 48; z >= -48; z--) {
    const near = Math.min(...[48, 32, 16, 0, -16, -32, -48].map((p) => Math.abs(z - p))), u = 8 - near, under = near <= 2 ? 34 : Math.round(55 + 11 * Math.sqrt(Math.max(0, 1 - (u / 6) ** 2)));
    for (let x = -5; x <= 5; x++) for (let y = under; y <= 69; y++) { if (gone(x, z, y) && y > 46) continue; if (near > 2 && y < 66 && Math.abs(x) < 4) continue; c.set(x, y, z, y === 69 ? road : Math.abs(x) === 5 && y === 66 ? 'polished_andesite' : brick); }
    for (const s of [-1, 1]) {
      const over = s < 0 ? [1, 3] : [0, 2], k = gaps.findIndex(([a, b]) => z <= a && z >= b), stays = k < 0 || over.includes(k);
      if (stays) { c.set(s * 6, 69, z, 'polished_andesite'); c.set(s * 6, 70, z, brick); if (k < 0) c.set(s * 6, 68, z, brick); }
      if (k < 0 && Math.abs(z) % 16 === 8) { c.pillar(s * 7, 66, 73, z, 'polished_deepslate'); c.set(s * 7, 74, z, 'lantern'); c.set(s * 7, 65, z, 'polished_andesite'); }
    }
  }
  // What was on the road when it went: a coach, crates, a barricade.
  c.box(-3, 70, 33, -1, 72, 36, (x, y, z) => (y === 72 || ((x + z) & 1) ? 'dark_oak_planks' : 'red_wool')); c.box(2, 70, 30, 3, 70, 31, 'barrel'); c.set(2, 71, 30, 'barrel');
  for (let x = -5; x <= 5; x++) if (Math.abs(x) > 1) c.set(x, 70, 4, dice(x, 1, 1, 2) < 0.6 ? 'oak_fence' : 'barrel');
  c.box(-5, 70, -36, -2, 70, -36, 'hay_block'); c.box(-5, 71, -36, -4, 71, -36, 'hay_block'); c.box(3, 70, -20, 4, 71, -19, 'spruce_planks');
  way(c, 0, [0, 70, 49], [0, 70, 38], [0, 70, 15], [0, 70, -5], [0, 70, -20], [0, 70, -34], [0, 70, -49]);
  way(c, 1, [5, 70, 49], [6, 71, 47], [6, 71, 38], [-6, 71, 29], [-6, 71, 15], [6, 71, -6], [6, 71, -18], [-6, 71, -22], [-6, 71, -32], [0, 70, -40], [0, 70, -49]);

  // The scaffold on the right, seven lower: down the steps, along it, and up the cliff again.
  const plank = mix('spruce_planks', 5, 'oak_planks', 2);
  c.box(8, 63, 46, 11, 86, 53, 'air');
  for (let i = 0; i < 7; i++) { c.box(8, 62, 53 - i, 10, 68 - i, 53 - i, brick); for (let x = 8; x <= 10; x++) c.stair(x, 69 - i, 53 - i, 'stone_brick', 'south'); }
  const planks = (a: number, b: number) => { for (let z = a; z >= b; z--) { c.box(8, 62, z, 10, 62, z, plank); if (z % 6 === 0) { c.pillar(11, 62, 68, z, 'spruce_log'); c.box(7, 61, z, 11, 61, z, 'stripped_spruce_log'); c.set(11, 65, z, 'lantern_hanging'); } else c.set(11, 63, z, 'spruce_fence'); } };
  planks(46, 31); planks(26, 15); beat(c, 0, 8, 63, 9, 10, 14); beat(c, 1, 8, 63, 3, 10, 8); planks(2, -9); planks(-17, -33); planks(-38, -49);
  c.box(9, 62, 29, 9, 62, 28, plank);
  c.box(8, 63, -49, 10, 69, -49, 'air'); c.box(8, 62, -50, 10, 69, -50, brick); c.pillar(9, 63, 69, -49, 'ladder'); c.box(8, 70, -50, 10, 72, -50, 'air');
  way(c, 2, [8, 70, 55], [9, 63, 45], [9, 63, 32], [9, 63, 16], [9, 63, 0], [9, 63, -8], [9, 63, -20], [9, 63, -40], [9, 63, -48], [8, 70, -51]);

  // The aqueduct on the left, five higher, on thin legs.
  const duct = (a: number, b: number) => { for (let z = a; z >= b; z--) { c.box(-16, 73, z, -12, 73, z, brick); c.box(-15, 74, z, -13, 74, z, mix('mossy_stone_bricks', 3, 'stone_bricks', 3, 'moss_block', 1)); for (const x of [-16, -12]) c.set(x, 75, z, 'stone_brick_wall'), c.set(x, 74, z, brick); } };
  duct(49, 34); duct(28, 8); duct(0, -20); duct(-28, -49);
  for (const z of [44, 24, 11, -4, -17, -32, -46]) { c.box(-15, 35, z - 1, -13, 72, z + 1, brick); c.box(-16, 70, z - 2, -12, 72, z + 2, brick); }
  c.box(-16, 70, 50, -12, 80, 54, 'air'); c.box(-15, 70, 50, -13, 74, 50, brick); c.pillar(-14, 70, 74, 51, 'ladder'); c.box(-15, 75, 49, -13, 76, 50, 'air');
  for (let i = 0; i < 5; i++) { c.box(-15, 69, -50 - i, -13, 73 - i, -50 - i, brick); for (let x = -15; x <= -13; x++) c.stair(x, 74 - i, -50 - i, 'stone_brick', 'south'); c.box(-16, 75 - i, -50 - i, -12, 80, -50 - i, 'air'); }
  way(c, 3, [-14, 70, 53], [-14, 75, 48], [-14, 75, 35], [-14, 75, 10], [-14, 75, -2], [-14, 75, -19], [-14, 75, -30], [-14, 75, -47], [-13, 70, -56]);

  // A light on the rocks, a ship that lies there, and gulls' rocks.
  const ty = 48;
  for (let y = 44; y < ty + 22; y++) c.disc(36, y, 6, 4 - (y - ty) * 0.06, (x, h, z) => (Math.hypot(x - 36, z - 6) > 2.6 - (h - ty) * 0.06 ? ((h >> 2) & 1 ? 'white_concrete' : 'red_concrete') : null));
  c.disc(36, ty + 22, 6, 4.4, 'polished_deepslate'); c.disc(36, ty + 23, 6, 2, 'sea_lantern'); c.disc(36, ty + 24, 6, 2, 'sea_lantern'); for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) c.pillar(36 + a, ty + 23, ty + 25, 6 + b, 'polished_deepslate'); c.disc(36, ty + 26, 6, 3.6, 'red_concrete'); c.disc(36, ty + 27, 6, 2, 'red_concrete');
  for (let i = 0; i < 17; i++) { const w = i < 4 ? i + 1 : 4, z = -8 - i, tilt = i >> 2; c.box(-36 - w, 39 + tilt, z, -36 + w, 43 + tilt, z, (x, y) => (Math.abs(x + 36) < w && y > 39 + tilt ? y === 42 + tilt && dice(x, 1, z, 2) < 0.7 ? 'oak_planks' : null : dice(x, y, z, 5) < 0.85 ? 'dark_oak_planks' : null)); }
  c.pillar(-36, 43, 58, -14, 'stripped_dark_oak_log'); c.box(-40, 50, -14, -32, 56, -14, (x, y) => (dice(x, y, 2, 3) < 0.6 ? 'white_wool' : null));
  c.zone('build', -24, 44, -53, 24, 82, 53);
  strew(c, 74, ['grass_block'], ['short_grass', 9, 'poppy', 1, 'oxeye_daisy', 1, 'dandelion', 1], 0.16, 17, 80);
  for (let i = 0; i < 20; i++) { const x = (i & 1 ? 1 : -1) * (21 + Math.round(dice(i, 1, 1, 4) * 44)), z = (i & 2 ? 1 : -1) * (60 + Math.round(dice(i, 2, 1, 4) * 12)); for (let y = 82; y > 62; y--) if (c.at(x, y, z)) { c.tree(x, y + 1, z, 'oak', 4 + (i % 3), 2); break; } }
}

// --- Rainbow Run ------------------------------------------------------------------------------------------

const BOW = ['red_concrete', 'orange_concrete', 'yellow_concrete', 'lime_concrete', 'light_blue_concrete', 'blue_concrete', 'purple_concrete'];
/** Above the clouds: a road of seven colours, clouds that throw one on to the next, and a box of crayons. */
export function drawRainbow(c: Canvas): void {
  c.biome = () => 'plains';
  const fluff = mix('white_wool', 3, 'snow_block', 2);
  const cloud = (x: number, y: number, z: number, r: number): void => { c.disc(x, y - 1, z, r, fluff); c.disc(x, y - 2, z, r + 0.7, 'white_wool'); c.disc(x, y - 3, z, r - 0.4, fluff); if (r > 3) { c.disc(x + 1, y - 4, z - 1, r - 2, 'snow_block'); for (const [a, b] of [[1, 0.4], [-0.9, 0.6], [0.2, -1]]) c.ball(Math.round(x + a * r), y - 3, Math.round(z + b * r), r * 0.4, (_a, h) => (h < y - 1 ? 'white_wool' : null), 0.7); } };
  for (const [x, z, r] of [[-16, 56, 7], [-6, 59, 9], [6, 59, 9], [16, 56, 7], [0, 66, 8]]) cloud(x, 90, z, r);
  for (const [x, z, r] of [[-12, -56, 8], [0, -57, 10], [12, -56, 8], [-5, -69, 7], [6, -69, 7]]) cloud(x, 94, z, r);
  const deck: Deck = { floor: mix('white_concrete', 5, 'snow_block', 2), rim: 'yellow_concrete', post: 'quartz_pillar', light: 'sea_lantern', under: 'white_wool' };
  begin(c, 90, deck); finish(c, 94, deck);

  // The road.
  const road = (z0: number, z1: number, y: number): void => { for (let z = z0; z >= z1; z--) for (let x = -3; x <= 3; x++) { c.set(x, y - 1, z, BOW[x + 3]); if (Math.abs(x) < 3) c.set(x, y - 2, z, 'white_stained_glass'); } for (const z of [z0, z1]) for (const x of [-4, 4]) { c.set(x, y - 1, z, 'quartz_block'); c.set(x, y, z, 'sea_lantern'); } };
  const PAVE: Paint = (x, _y, z) => ((Math.abs(x) + z) & 1 ? 'white_concrete' : 'sea_lantern');
  const tile = (x: number, y: number, z: number, i: number): void => { c.box(x, y - 1, z, x + 1, y - 1, z + 1, BOW[i % 7]); c.box(x, y - 2, z, x + 1, y - 2, z + 1, 'white_stained_glass'); };
  road(53, 40, 90); fast(c, -2, 90, 44, 2, 50, PAVE);
  [[-2, 90, 36], [1, 91, 32], [-1, 92, 28], [2, 92, 24]].forEach(([x, y, z], i) => tile(x, y, z, i));
  road(20, 12, 92); pad(c, 0, -2, 92, 13, 2, 14, [0, 98, -5], 4);
  road(-2, -12, 98); [[-3, 97, -17], [0, 97, -21], [2, 96, -25]].forEach(([x, y, z], i) => tile(x, y, z, i + 4));
  road(-29, -33, 95); beat(c, 0, -3, 95, -38, 3, -34); beat(c, 1, -3, 95, -43, 3, -39); road(-44, -49, 94);
  way(c, 0, [0, 90, 50], [-1, 90, 41], [1, 91, 32], [2, 92, 24], [0, 92, 18], [0, 92, 14, 'pad:0'], [0, 98, -7], [0, 97, -21], [0, 95, -31], [0, 94, -46], [0, 94, -51]);

  // Clouds that throw one on.
  const hop: [number, number, number, number][] = [[-15, 90, 45, 4], [-18, 98, 28, 4.5], [-12, 92, 10, 4], [-19, 101, -10, 4.5], [-13, 95, -30, 5]];
  hop.forEach(([x, y, z, r], i) => { cloud(x, y, z, r); if (i < 4) { const [a, b, d] = hop[i + 1]; pad(c, i + 1, x - 1, y, z - 3, x + 1, z - 2, [a, b, d + 1], 5); } });
  cloud(-10, 95, -38, 2.5); cloud(-13, 95, -44, 2.5);
  way(c, 1, [-15, 90, 52], ...hop.slice(0, 4).map(([x, y, z], i): [number, number, number, string] => [x, y, z - 2, `pad:${i + 1}`]), [-13, 95, -31], [-10, 95, -38], [-13, 95, -44], [-10, 94, -52]);

  // Crayons, tops of two by two.
  const tips: [number, number, number][] = [[14, 90, 47], [17, 91, 43], [15, 92, 39], [12, 92, 35], [14, 93, 31], [18, 93, 28], [17, 94, 24]], more: [number, number, number][] = [[13, 95, 11], [16, 95, 7], [18, 96, 3], [15, 96, -1], [12, 97, -4]], last: [number, number, number][] = [[17, 97, -17], [14, 96, -21], [16, 95, -25], [13, 96, -28], [16, 96, -32], [18, 95, -36], [15, 94, -40], [12, 95, -43], [13, 94, -47]];
  const crayon = ([x, y, z]: [number, number, number], i: number): void => { const k = BOW[i % 7]; for (let h = y - 1; h > y - 20; h--) { const w = h < y - 3 ? 1 : 0, p = h === y - 4 || h === y - 15 ? 'white_concrete' : k; c.box(x - w, h, z - w, x + 1 + w, h, z + 1 + w, (a, _h, b) => (w && (a === x - 1 || a === x + 2) && (b === z - 1 || b === z + 2) ? null : p)); } };
  tips.forEach(crayon); cloud(15, 95, 17, 3.6); more.forEach((p, i) => crayon(p, i + 2)); cloud(15, 97, -11, 3.6); last.forEach((p, i) => crayon(p, i + 5));
  way(c, 2, [14, 90, 53], [15, 92, 39], [14, 93, 31], [15, 95, 17], [16, 95, 7], [12, 97, -4], [15, 97, -11], [16, 95, -25], [18, 95, -36], [13, 94, -47], [10, 94, -53]);

  // Rainbows, balloons, the sun, and clouds all about.
  const arch = (z: number, y: number, r: number, x = 0): void => { for (let a = -r; a <= r; a++) for (let b = 0; b <= r; b++) { const d = r - Math.hypot(a, b); if (d >= 0 && d < 7) c.set(x + a, y + b, z, BOW[Math.floor(d)]); } };
  arch(-76, 88, 46); arch(44, 78, 30, 50); arch(-24, 76, 30, -52);
  const balloon = (x: number, y: number, z: number, p: string, q: string): void => { c.ball(x, y, z, 6, (a, h, b) => (Math.hypot(a - x, (h - y) / 1.15, b - z) > 4.6 ? (Math.floor((Math.atan2(b - z, a - x) + 3.2) * 1.9) & 1 ? p : q) : null), 1.15); c.disc(x, y - 7, z, 2.6, q, 1.4); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) c.pillar(x + a * 2, y - 11, y - 8, z + b * 2, 'dark_oak_fence'); c.box(x - 2, y - 13, z - 2, x + 2, y - 12, z + 2, 'barrel'); c.box(x - 1, y - 12, z - 1, x + 1, y - 12, z + 1, 'air'); };
  balloon(-36, 110, 30, 'red_wool', 'white_wool'); balloon(38, 106, 8, 'yellow_wool', 'light_blue_wool'); balloon(-40, 104, -36, 'lime_wool', 'yellow_wool'); balloon(34, 116, -40, 'pink_wool', 'purple_wool');
  c.ball(44, 126, -60, 9, (x, y, z) => (Math.hypot(x - 44, y - 126, z + 60) > 7.4 ? 'yellow_concrete' : null));
  for (let i = 0; i < 26; i++) { const a = i * 0.83, r = 34 + dice(i, 1, 1, 6) * 30; const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r); if (Math.abs(x) > 26) cloud(x, 76 + Math.round(dice(i, 2, 1, 6) * 26), z, 3 + dice(i, 3, 1, 6) * 5); }
}

// --- The Well ----------------------------------------------------------------------------------------------------

/** The other side is down: a shaft of nine floors, each of another kind. Find the way down, and keep out of whatever is wet or glows. */
export function drawWell(c: Canvas): void {
  c.biome = () => 'jungle';
  const R = 17, TOP = 150, STEP = 12, floors = 8;
  /** Three ways down through every floor, each between two of the floor above. */
  const far = [0, 11, 9, 12, 8, 11, 12, 9, 11], hole = (k: number, l: number): [number, number] => { const a = ((60 * k + 120 * l) * Math.PI) / 180; return [Math.round(Math.sin(a) * far[k]), Math.round(Math.cos(a) * far[k])]; };
  const deckY = (k: number): number => TOP - STEP * k;
  interface Kind { floor: Paint; wall: Paint; light: string; more?: (y: number, holes: [number, number][], from: [number, number][]) => void }
  const radial = (y: number, from: [number, number][], p: Paint, high: number, a0 = 3, a1 = 14, turn = 30): void => { for (const [x, z] of from) for (const s of [-1, 1]) { const a = Math.atan2(x, z) + (s * turn * Math.PI) / 180; for (let r = a0; r <= a1; r += 0.5) c.box(Math.round(Math.sin(a) * r), y, Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), y + high - 1, Math.round(Math.cos(a) * r), p); } };
  /** Everything in the floor is this, but for what lies round where one comes down, round the next holes, and stones from one to the other. */
  const pool = (y: number, holes: [number, number][], from: [number, number][], wet: string, rim: Paint, under: Paint): void => {
    c.disc(0, y - 2, 0, R, under); c.disc(0, y - 1, 0, R - 0.5, wet);
    for (const [x, z] of from) c.disc(x, y - 1, z, 3, rim);
    for (const [x, z] of holes) { c.disc(x, y - 1, z, 3, rim); for (const [a, b] of from) { const d = Math.hypot(a - x, b - z); if (d > 17) continue; for (const t of [0.5]) { const sx = Math.round(a + (x - a) * t), sz = Math.round(b + (z - b) * t); c.box(sx, y - 1, sz, sx + 1, y - 1, sz + 1, rim); } } }
  };
  const kinds: Kind[] = [
    { floor: mix('mossy_stone_bricks', 4, 'stone_bricks', 3, 'moss_block', 2), wall: mix('mossy_stone_bricks', 3, 'stone_bricks', 4, 'cracked_stone_bricks', 1), light: 'lantern', more: (y, _h, from) => { radial(y, from, (x, h, z) => (dice(x, h, z, 2) < 0.75 - (h - y) * 0.2 ? 'mossy_cobblestone' : null), 2, 5, 14); for (const [x, z] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) c.pillar(x, y, y + (x || z ? 1 : 3), z, 'chiseled_stone_bricks'); } },
    { floor: mix('spruce_planks', 5, 'dark_oak_planks', 3), wall: (x, y, z) => (y % 4 === 1 ? 'dark_oak_planks' : (x + z) % 5 === 0 ? 'stripped_dark_oak_log' : 'bookshelf'), light: 'lantern', more: (y, _h, from) => { radial(y, from, 'bookshelf', 4, 4, 13); c.disc(0, y - 1, 0, 3, 'red_wool'); c.set(0, y, 0, 'lectern'); } },
    { floor: mix('mycelium', 6, 'podzol', 1, 'dirt', 1), wall: mix('mushroom_stem', 1, 'packed_mud', 4, 'mud_bricks', 2), light: 'shroomlight', more: (y, holes) => { for (let i = 0; i < 3; i++) { const a = Math.atan2(...holes[i]) + 0.52, x = Math.round(Math.sin(a) * 7), z = Math.round(Math.cos(a) * 7); c.pillar(x, y, y + 4, z, 'mushroom_stem'); c.disc(x, y + 5, z, 3, i & 1 ? 'brown_mushroom_block' : 'red_mushroom_block'); if (!(i & 1)) { c.disc(x, y + 6, z, 2, 'red_mushroom_block'); c.disc(x, y + 4, z, 3.4, 'red_mushroom_block', 2.6); } } strew(c, R - 1, ['mycelium'], ['red_mushroom', 1, 'brown_mushroom', 1], 0.07, 5, y + 1); } },
    { floor: mix('packed_ice', 3, 'blue_ice', 1), wall: mix('packed_ice', 4, 'snow_block', 2, 'blue_ice', 1), light: 'sea_lantern', more: (y, holes, from) => pool(y, holes, from, 'water', mix('calcite', 1, 'snow_block', 4), 'blue_ice') },
    { floor: 'blackstone', wall: mix('blackstone', 4, 'polished_blackstone_bricks', 3, 'magma_block', 1, 'gilded_blackstone', 0.4), light: 'shroomlight', more: (y, holes, from) => pool(y, holes, from, 'lava', mix('polished_blackstone', 3, 'blackstone', 3, 'polished_blackstone_bricks', 1), 'magma_block') },
    { floor: mix('calcite', 2, 'smooth_basalt', 5), wall: mix('amethyst_block', 5, 'smooth_basalt', 2, 'calcite', 1), light: 'sea_lantern', more: (y, _h, from) => { radial(y, from, 'amethyst_block', 2, 2, 9); for (const [x, z] of from) { const a = Math.atan2(x, z) + 0.52; for (let i = 0; i < 5; i++) c.pillar(Math.round(Math.sin(a + i * 0.12 - 0.24) * 14), y, y + 1 + ((i * 7) % 4), Math.round(Math.cos(a + i * 0.12 - 0.24) * 14), 'amethyst_block'); } } },
    { floor: mix('prismarine_bricks', 4, 'prismarine', 3), wall: mix('prismarine_bricks', 4, 'dark_prismarine', 3, 'prismarine', 2), light: 'sea_lantern', more: (y, holes, from) => { pool(y, holes, from, 'water', mix('prismarine_bricks', 3, 'dark_prismarine', 1), 'dark_prismarine'); } },
    { floor: mix('polished_deepslate', 4, 'deepslate_tiles', 4), wall: (x, y, z) => ((x * 3 + y * 5 + z) % 17 === 0 ? 'gold_block' : (y & 3) === 1 ? 'polished_deepslate' : 'deepslate_bricks'), light: 'lantern', more: (y, holes, from) => {
      // A treasury: walls with a doorway each between where one comes down and the next holes.
      radial(y, from, 'deepslate_bricks', 4, 2, 16); c.disc(0, y, 0, 2, 'gold_block'); c.disc(0, y + 1, 0, 1, 'gold_block');
      from.forEach(([x, z]) => { for (const s of [-1, 1]) { const a = Math.atan2(x, z) + (s * Math.PI) / 6, dx = Math.round(Math.sin(a) * 9), dz = Math.round(Math.cos(a) * 9); c.box(dx - 1, y, dz - 1, dx + 1, y + 2, dz + 1, 'air'); } });
      for (let i = 0; i < 30; i++) { const a = dice(i, 1, 1, 8) * 6.28, r = 4 + dice(i, 2, 1, 8) * 11; const x = Math.round(Math.sin(a) * r), z = Math.round(Math.cos(a) * r); if (c.at(x, y - 1, z) && !c.at(x, y, z) && [...from, ...holes].every(([p, q]) => Math.hypot(p - x, q - z) > 4) && dice(i, 4, 4, 4) < 0.6) c.set(x, y, z, 'gold_block'); } } },
  ];
  // Where it starts: an old temple in the jungle, with a hole in its floor.
  terrain(c, 60, (x, z) => { const d = Math.hypot(x, z); return d < R + 2 ? null : d > 56 + hills(x, z, 7, 2) * 4 ? null : TOP - 1 + (d > 31 ? hills(x, z, 9, 3) * 9 * ease((d - 31) / 10) : 0); }, { skin: mix('grass_block', 7, 'moss_block', 3, 'podzol', 1), soil: 'dirt', rock: 'stone', deep: 7 });
  const pave = mix('mossy_stone_bricks', 3, 'stone_bricks', 3, 'mossy_cobblestone', 2, 'moss_block', 1);
  c.box(-30, TOP, -30, 30, TOP + 26, 31, 'air'); c.disc(0, TOP - 1, 0, 29, pave, R + 0.4); c.disc(0, TOP, 0, R + 1.2, (_x, _y, z) => (z > 12 ? null : 'stone_brick_wall'), R + 0.2);
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6 + 0.26, x = Math.round(Math.sin(a) * 24), z = Math.round(Math.cos(a) * 24), h = 5 + Math.floor(dice(i, 3, 3, 3) * 8); if (z > 15 && Math.abs(x) < 14) continue; c.box(x - 1, TOP, z - 1, x + 1, TOP + h, z + 1, pave); c.box(x - 2, TOP, z - 2, x + 2, TOP, z + 2, 'chiseled_stone_bricks'); if (h > 9) c.box(x - 2, TOP + h + 1, z - 2, x + 2, TOP + h + 1, z + 2, 'chiseled_stone_bricks'); c.set(x, TOP + h + (h > 9 ? 2 : 1), z, 'lantern'); }
  c.mark('watch', 0, TOP - 3, 0);
  begin(c, TOP, { floor: pave, rim: 'chiseled_stone_bricks', post: 'stone_bricks', light: 'lantern', under: 'dirt' }, 24);
  c.box(-6, TOP - 1, 16, 6, TOP - 1, 20, 'chiseled_stone_bricks');

  // The shaft, and one floor after the other.
  const bottom = deckY(floors + 1);
  for (let y = deckY(floors) - 3; y < TOP; y++) { const k = Math.min(floors - 1, Math.max(0, Math.floor((TOP - y - 1) / STEP))); c.disc(0, y, 0, R + 1.6, (TOP - y) % STEP === 0 ? 'chiseled_stone_bricks' : kinds[k].wall, R + 0.2); }
  const lanes: [number, number, number][][] = [[], [], []];
  for (let k = 1; k <= floors; k++) {
    const y = deckY(k), q = kinds[k - 1], holes = [0, 1, 2].map((l) => hole(k, l)), from = k === 1 ? [[0, 12], [10, -6], [-10, -6]] as [number, number][] : [0, 1, 2].map((l) => hole(k - 1, l));
    c.disc(0, y - 1, 0, R + 0.2, q.floor); c.disc(0, y - 2, 0, R + 0.2, q.floor);
    q.more?.(y, holes, from);
    for (const [x, z] of from) c.disc(x, y, z, 1.5, 'air');
    for (const [x, z] of holes) { c.disc(x, y - 1, z, 2.3, 'chiseled_stone_bricks'); c.box(x - 1, y - 2, z - 1, x + 1, y + 2, z + 1, 'air'); }
    const lamp = q.light === 'lantern' ? 'glowstone' : q.light;
    for (let i = 0; i < 18; i++) { const a = (i * Math.PI) / 9 + 0.1; c.set(Math.round(Math.sin(a) * (R + 0.8)), y + (i & 1 ? 3 : 7), Math.round(Math.cos(a) * (R + 0.8)), lamp); }
    for (let i = 0; i < 13; i++) { const a = i * 2.4, r = Math.sqrt(i) * 4.2, x = Math.round(Math.sin(a) * r), z = Math.round(Math.cos(a) * r); if (k > 1 && c.at(x, y + 10, z)) c.set(x, y + 10, z, lamp); }
    c.mark('track', 0, y, 0);
    holes.forEach(([x, z], l) => lanes[l].push([x, y, z]));
  }
  // At the bottom the last room, and north of it a cave with a meadow in it, and the barn.
  const grot = strata(['deepslate', 'tuff', 'deepslate', 'stone'], 3), G = -42;
  for (let y = bottom - 4; y <= bottom + 18; y++) { const r = y < bottom ? 23 : 24 * Math.sqrt(Math.max(0, 1 - ((y - bottom) / 20) ** 2)); c.disc(0, y, G, r + 2, y < bottom ? (y === bottom - 1 ? mix('grass_block', 6, 'moss_block', 2) : 'dirt') : grot, y < bottom ? -1 : r); }
  const meadow = mix('grass_block', 6, 'moss_block', 2);
  for (let y = bottom; y < deckY(floors) - 2; y++) { c.disc(0, y, 0, R + 1.6, grot, R + 0.2); c.disc(0, y, 0, R, 'air'); }
  c.disc(0, bottom - 1, 0, R + 0.2, meadow); c.disc(0, bottom - 2, 0, R + 0.2, 'dirt');
  c.box(-9, bottom - 2, -26, 9, bottom + 9, -13, (x, y, z) => (y < bottom ? (y === bottom - 1 ? meadow(x, y, z) : 'dirt') : Math.hypot(x, (y - bottom) * 0.9) < 8 ? 'air' : c.at(x, y, z) ? null : grot(x, y, z)));
  for (const [x, z] of [[-13, 4], [13, 4], [-9, 11], [9, 11]]) { c.pillar(x, bottom, bottom + 8, z, 'mossy_cobblestone'); c.set(x, bottom + 3, z - 1, 'wall_torch_north'); }
  for (let i = 0; i < 40; i++) { const a = i * 2.4, h = 4 + (i % 7) * 2.2, r = 24 * Math.sqrt(1 - (h / 20) ** 2), x = Math.round(Math.sin(a) * r), z = Math.round(Math.cos(a) * r) + G; if (Math.abs(x) > 9 || z < G) c.ball(x, bottom + Math.round(h), z, 1, 'shroomlight'); }
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, x = Math.round(Math.sin(a) * (R + 0.8)), z = Math.round(Math.cos(a) * (R + 0.8)); if (Math.abs(x) > 9 || z > 0) c.set(x, bottom + 5, z, 'shroomlight'); }
  for (let z = -6; z >= -34; z -= 7) for (const x of [-5, 5]) { c.set(x, bottom, z, 'oak_fence'); c.set(x, bottom + 1, z, 'lantern'); }
  finish(c, bottom, { floor: mix('dirt_path', 4, 'coarse_dirt', 2), rim: 'oak_planks', post: 'stripped_oak_log', light: 'lantern', under: 'dirt' }, G);
  c.mark('track', 0, bottom, -20); { const t = c.marks.track, last = t.splice(t.length - 2, 1)[0]; t.push(last); }
  for (const [x, z] of [[-16, -36], [16, -34], [-17, -48], [17, -50]]) c.tree(x, bottom, z, 'oak', 4, 2);
  strew(c, 66, ['grass_block', 'moss_block'], ['short_grass', 8, 'poppy', 1, 'dandelion', 1], 0.2, 9, bottom + 1);
  lanes.forEach((l, i) => way(c, i, [i === 1 ? 5 : i === 2 ? -5 : 0, TOP, 17], ...l.map(([x, y, z], k): [number, number, number] => { const a = Math.atan2(x, z), r = Math.hypot(x, z) + (k & 1 ? 2 : -2); return [Math.round(Math.sin(a) * r), y, Math.round(Math.cos(a) * r)]; }), [0, bottom, -8], [0, bottom, -22], [0, bottom, -36]));
}

// --- Seven Walls --------------------------------------------------------------------------------------------------------

/** A long arena over water, and seven walls across it. Every one wants something else. */
export function drawSevenWalls(c: Canvas): void {
  c.biome = () => 'savanna';
  const sand = mix('smooth_sandstone', 5, 'cut_sandstone', 3, 'sandstone', 2), brick = mix('sandstone', 4, 'cut_sandstone', 2), W = 15, Y = 65;
  // The basin, and rows of seats on both sides with people in them.
  c.box(-W - 1, 48, -54, W + 1, 48, 54, 'sandstone'); c.box(-W, 49, -54, W, 52, 54, 'water');
  for (const s of [-1, 1]) {
    c.box(s * (W + 1), 48, -66, s * (W + 2), 72, 66, brick);
    for (let z = -66; z <= 66; z++) { c.set(s * (W + 1), 73, z, z & 1 ? 'sandstone_wall' : 'chiseled_sandstone'); if (z % 8 === 0) { c.pillar(s * W, 56, 72, z, 'smooth_sandstone'); c.set(s * W, 69, z, 'glowstone'); } }
    for (let i = 0; i < 12; i++) { const x = s * (W + 3 + i), y = 72 + i; c.box(x, y - 3, -66, x, y, 66, (a, h, z) => (h < y ? brick(a, h, z) : z % 22 === 0 ? 'smooth_sandstone' : sand(a, h, z))); for (let z = -64; z <= 64; z++) if (z % 22 !== 0 && dice(x, 1, z, 12) < 0.34) { const k = Math.floor(dice(x, 2, z, 3) * 6); c.set(x, y + 1, z, ['red_wool', 'blue_wool', 'yellow_wool', 'lime_wool', 'orange_wool', 'white_wool'][k]); if (dice(x, 3, z, 3) < 0.25) c.set(x, y + 2, z, ['yellow_carpet', 'white_carpet', 'red_carpet'][k % 3]); } }
    c.box(s * (W + 15), 48, -67, s * (W + 16), 90, 67, (x, y, z) => (((z + 200) % 9 < 5 && y % 11 > 2 && y % 11 < 9) ? null : brick(x, y, z))); c.box(s * (W + 14), 84, -67, s * (W + 17), 84, 67, 'cut_sandstone');
    for (const z of [-60, -36, -12, 12, 36, 60]) { const x = s * (W + 16); c.pillar(x, 91, 97, z, 'dark_oak_fence'); c.box(x, 94, z, x, 97, z + 3, ['red_wool', 'yellow_wool', 'blue_wool', 'lime_wool', 'purple_wool', 'orange_wool'][(z + 60) / 24]); }
  }
  const deck: Deck = { floor: sand, rim: 'chiseled_sandstone', post: 'smooth_red_sandstone', light: 'lantern', under: brick };
  for (const s of [1, -1]) c.box(-W, 53, Math.min(s * 54, s * 66), W, 64, Math.max(s * 54, s * 66), (x, y, z) => (y === 64 ? sand(x, y, z) : brick(x, y, z)));
  c.box(-W - 2, 53, 64, W + 2, 78, 66, brick); c.box(-W, 65, 54, W, 84, 63, 'air');
  begin(c, Y, deck); finish(c, Y, deck);

  const Z = [42, 28, 14, 0, -14, -28, -42], deep = [2, 2, 3, 2, 2, 3, 3];
  const ledge = (z: number, d: number) => { c.box(-W, 62, z - d, W, 64, z + d, (x, y, k) => (y === 64 ? sand(x, y, k) : y === 62 && Math.abs(k - z) === d ? null : brick(x, y, k))); for (const x of [-9, 0, 9]) c.box(x - 1, 49, z - 1, x + 1, 61, z + 1, brick); };
  Z.forEach((z, i) => ledge(z, deep[i]));
  const face = (z0: number, z1: number, high: number, p: Paint, trim: Paint) => { c.box(-W, Y, z1, W, Y + high - 1, z0, p); c.box(-W, Y + high - 1, z1, W, Y + high - 1, z0, trim); };
  const number = (i: number, z: number, y: number, p: string) => c.write(String(i), -(Canvas.width(String(i)) >> 1), y, z, p);

  // 1: patches of wool to cut.
  face(42, 41, 9, mix('terracotta', 3, 'orange_terracotta', 2), 'red_terracotta'); number(1, 43, Y + 3, 'white_concrete');
  for (const x of [-10, 0, 9]) { c.box(x, Y, 41, x + 1, Y + 1, 42, 'white_wool'); c.zone('loose', x, Y, 41, x + 1, Y + 1, 42); }
  // 2: one to climb, by what sticks out of it.
  face(28, 27, 6, mix('stone_bricks', 4, 'cracked_stone_bricks', 1), 'polished_andesite');
  for (const x0 of [-14, -4, 6]) for (let i = 0; i < 5; i++) c.set(x0 + i * 2, Y + i, 29, 'red_nether_bricks');
  // 3: a maze of hedges.
  for (const [k, gone] of [[16, [-12, 2, 12]], [14, [-5, 8]], [12, [-13, 0, 11]]] as [number, number[]][]) c.box(-W, Y, k, W, Y + 3, k, (x) => (gone.includes(x) || gone.includes(x - 1) ? null : 'persistent_oak_leaves'));
  c.box(-9, Y, 15, -9, Y + 3, 15, 'persistent_oak_leaves'); c.box(5, Y, 13, 5, Y + 3, 13, 'persistent_oak_leaves');
  // 4: doors that come and go.
  face(0, -1, 9, mix('quartz_bricks', 4, 'quartz_block', 2), 'chiseled_quartz_block'); number(4, 1, Y + 4, 'magenta_concrete');
  [-13, -7, -1, 5, 11].forEach((x, i) => { c.box(x, Y, -1, x + 2, Y + 2, 0, 'air'); c.zone('shut', x, Y, 0, x + 2, Y + 2, 0, 2 + (i & 1)); });
  // 5: windows, three up.
  face(-14, -15, 9, mix('mud_bricks', 4, 'packed_mud', 2), 'dark_oak_planks');
  for (const [x, s] of [[-10, -1], [0, 1], [9, 1]]) { c.box(x, Y + 3, -15, x + 1, Y + 4, -14, 'air'); c.set(x + (s > 0 ? 5 : -4), Y, -13, 'dark_oak_planks'); c.set(x + (s > 0 ? 3 : -2), Y + 1, -13, 'dark_oak_planks'); }
  // 6: wool all through, or up a ladder and over.
  const many = ['red_wool', 'orange_wool', 'yellow_wool', 'lime_wool', 'light_blue_wool', 'purple_wool', 'pink_wool'];
  c.box(-W, Y, -30, W, Y + 5, -27, (x, y, z) => (y > Y + 1 || Math.abs(x) > 13 ? mix('bricks', 1)(x, y, z) : many[(x + y + 40) % 7])); c.zone('loose', -13, Y, -30, 13, Y + 1, -27);
  for (const x of [-15, 15]) c.pillar(x, Y, Y + 5, -26, 'ladder');
  // 7: portcullises, two in a row.
  face(-41, -44, 9, mix('deepslate_bricks', 4, 'deepslate_tiles', 2), 'polished_deepslate'); number(7, -40, Y + 4, 'yellow_concrete');
  for (const x of [-10, -1, 8]) { c.box(x, Y, -44, x + 2, Y + 3, -41, 'air'); c.zone('shut', x, Y, -41, x + 2, Y + 3, -41, 0); c.zone('shut', x, Y, -44, x + 2, Y + 3, -44, 1); }

  way(c, 0, [-7, Y, 54], [-9, Y, 44], [-9, Y, 43, 'cut:2'], [-9, Y, 40], [-14, Y, 30], [-6, Y + 5, 29], [-6, Y + 6, 28], [-9, Y, 26], [-12, Y, 17], [-5, Y, 14], [-12, Y, 11], [-12, Y, 2], [-12, Y, -2], [-14, Y, -12], [-9, Y + 3, -15], [-9, Y, -16], [-9, Y, -26, 'cut:4'], [-9, Y, -31], [-9, Y, -39], [-9, Y, -45], [-7, Y, -53]);
  way(c, 1, [1, Y, 54], [0, Y, 44], [0, Y, 43, 'cut:2'], [0, Y, 40], [-4, Y, 30], [4, Y + 5, 29], [4, Y + 6, 28], [2, Y, 26], [2, Y, 17], [8, Y, 14], [1, Y, 11], [0, Y, 2], [0, Y, -2], [5, Y, -12], [1, Y + 3, -15], [1, Y, -16], [1, Y, -26, 'cut:4'], [1, Y, -31], [0, Y, -39], [0, Y, -45], [0, Y, -53]);
  way(c, 2, [7, Y, 54], [9, Y, 44], [9, Y, 43, 'cut:2'], [9, Y, 40], [6, Y, 30], [14, Y + 5, 29], [13, Y + 6, 28], [11, Y, 26], [12, Y, 17], [8, Y, 14], [11, Y, 11], [12, Y, 2], [12, Y, -2], [14, Y, -12], [10, Y + 3, -15], [10, Y, -16], [15, Y, -25], [14, Y + 6, -28], [12, Y, -31], [9, Y, -39], [9, Y, -45], [7, Y, -53]);
  c.zone('build', -W, 54, -53, W, 66, 53);
}
