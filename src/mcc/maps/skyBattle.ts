import { BLOCKS } from '../../world/blocks';
import { dice, mix, type Canvas, type Face, type Paint } from './Canvas';
import { piece, stamp } from './stamp';

/**
 * Sky Battle is played on islands over nothing: eight to start on in a ring,
 * smaller ones with better chests between them and the middle, and the best
 * chest of all on the big one in the middle. Every map is of its own kind;
 * the eight a round starts on are the same, turned, so nobody is better off.
 */
export const SKY = 76;

/** A place on a ring: 0 is south, and then on like the hands of a clock, eight of them all round. */
export const at = (k: number, r: number): [number, number] => { const a = (k * Math.PI) / 4; return [Math.round(-Math.sin(a) * r), Math.round(Math.cos(a) * r)]; };
const STANDS = ['oak_planks', 'light_gray_concrete', 'cyan_concrete', 'purple_concrete', 'gold_block'];
/** A chest to be searched, on a block that says how good it is. */
export function loot(c: Canvas, x: number, y: number, z: number, tier: number, face: Face = 'south', of?: number): void {
  c.set(x, y - 1, z, STANDS[tier]);
  c.set(x, y, z, face === 'south' ? 'chest' : `chest_single_${face}`);
  c.mark('chest', x, y, z, { tag: String(tier), ...(of === undefined ? {} : { of }) });
}
/** Four who start here, beside one another. */
const starts = (c: Canvas, spots: [number, number][], y = 1): void => { for (const [x, z] of spots) c.mark('start', x, y, z); };
/** A roof of steps, round by round smaller. Returns how high it got. */
function roof(c: Canvas, x: number, y: number, z: number, rx: number, rz: number, kind: string, cap: Paint, rounds = 99): number {
  let i = 0;
  for (; i < rounds && rx - i > 0 && rz - i > 0; i++) {
    const a = rx - i, b = rz - i, h = y + i;
    for (let k = -a; k <= a; k++) { c.stair(x + k, h, z + b, kind, 'north'); c.stair(x + k, h, z - b, kind, 'south'); }
    for (let k = -b + 1; k < b; k++) { c.stair(x - a, h, z + k, kind, 'east'); c.stair(x + a, h, z + k, kind, 'west'); }
  }
  c.box(x - (rx - i), y + i - (rounds < 99 ? 1 : 0), z - (rz - i), x + (rx - i), y + i - (rounds < 99 ? 1 : 0), z + (rz - i), cap);
  return y + i;
}
/** Plants here and there on what is on top. */
function strew(c: Canvas, r: number, on: string[], things: (string | number)[], much: number, salt: number): void {
  const pick = mix(...things);
  for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) for (let y = 6; y >= -6; y--) {
    const n = c.at(x, y, z);
    if (!n) continue;
    if (c.at(x, y + 1, z) === 0 && on.includes(nameOf(n)) && dice(x, y, z, salt) < much && !near(c, x, y + 1, z)) c.set(x, y + 1, z, pick(x, y, z));
    break;
  }
}
const nameOf = (n: number): string => BLOCKS[n].name.slice(11);
const near = (c: Canvas, x: number, y: number, z: number): boolean => [...(c.marks.start ?? []), ...(c.marks.chest ?? [])].some((m) => Math.abs(m.y - y) < 2 && Math.hypot(m.x - 0.5 - x, m.z - 0.5 - z) < 1.6);

interface Plan {
  /** What everybody starts on, drawn as the southern one, looking north to the middle. */
  home: Canvas; far: number;
  /** Those between: how far along the ring (0 to 8), how far out, how high, which, and turned how often. */
  between: [k: number, r: number, y: number, what: Canvas, quarters?: number][];
  middle: Canvas; high?: number;
}
function lay(c: Canvas, o: Plan): void {
  for (let k = 0; k < 8; k++) { const [x, z] = at(k, o.far); stamp(c, o.home, x, SKY, z, Math.floor(k / 2), { of: k }); }
  o.between.forEach(([k, r, y, what, q], i) => { const [x, z] = at(k, r); stamp(c, what, x, SKY + y, z, q ?? Math.floor(((k % 8) + 0.5) / 2), { of: 10 + i }); });
  stamp(c, o.middle, 0, SKY + (o.high ?? 2), 0, 0, { of: 100 });
  // Where one can walk about on each of them: at a chest that stands on its ground.
  for (const of of [...Array(8).keys(), ...o.between.map((_, i) => 10 + i), 100]) {
    const own = c.marks.chest.filter((m) => m.of === of), low = Math.min(...own.map((m) => m.y));
    for (const m of own.filter((q) => q.y === low)) c.mark('isle', m.x - 0.5, m.y, m.z - 0.5, { of });
  }
  // Everybody looks to the middle at first.
  for (const m of c.marks.start) m.yaw = Math.atan2(m.x - 0.5, m.z - 0.5);
  c.mark('watch', 0, SKY + 30, 30);
}
/** The same thing eight or four times, evenly round. */
const ring = (n: 4 | 8, from: number, r: number, y: number | number[], ...what: Canvas[]): Plan['between'] => Array.from({ length: n }, (_, i) => [from + (i * 8) / n, r, typeof y === 'number' ? y : y[i % y.length], what[i % what.length]]);

// --- Blossom: pagodas under cherry trees ------------------------------------------------------

const STONE = mix('stone', 6, 'andesite', 3, 'tuff', 2, 'mossy_cobblestone', 1);
function cherry(c: Canvas, x: number, y: number, z: number, high: number, crown: number): void {
  c.tree(x, y, z, 'cherry', high, crown);
  for (let i = 0; i < crown * 5; i++) { const dx = Math.round((dice(x, i, z, 8) - 0.5) * crown * 2), dz = Math.round((dice(z, i, x, 9) - 0.5) * crown * 2); if (Math.hypot(dx, dz) > 1.5 && Math.hypot(dx, dz) < crown + 0.5) c.add(x + dx, y + high - crown + 1, z + dz, 'persistent_cherry_leaves'); }
}
/** Red posts with beams over them, that one walks through. */
function gate(c: Canvas, y: number, z: number, w = 3): void {
  for (const x of [-w, w]) { c.set(x, y, z, 'polished_blackstone'); c.pillar(x, y + 1, y + 4, z, 'red_concrete'); }
  c.box(-w - 1, y + 4, z, w + 1, y + 4, z, 'red_concrete'); c.box(-w - 2, y + 5, z, w + 2, y + 5, z, 'black_concrete');
  c.slab(-w - 3, y + 5, z, 'polished_blackstone', true); c.slab(w + 3, y + 5, z, 'polished_blackstone', true);
  c.set(0, y + 3, z, 'lantern_hanging');
}
export function drawBlossom(c: Canvas): void {
  c.biome = () => 'cherry_grove';
  const grass = 'grass_block', petals = ['pink_petals', 6, 'short_grass', 3, 'pink_tulip', 1, 'azure_bluet', 1];
  const home = piece((p) => {
    p.isle(0, 0, 1, 8, grass, 'dirt', STONE, 3);
    p.box(-1, 0, -7, 1, 0, 3, mix('stone_bricks', 3, 'mossy_stone_bricks', 1, 'cobblestone', 1));
    gate(p, 1, -5);
    cherry(p, -5, 1, 4, 5, 3);
    // A tea house, open on all sides.
    p.box(2, 0, 2, 6, 0, 6, 'cherry_planks');
    for (const [x, z] of [[2, 2], [6, 2], [2, 6], [6, 6]]) p.pillar(x, 1, 3, z, 'stripped_mangrove_log');
    roof(p, 4, 4, 4, 3, 3, 'dark_oak', 'dark_oak_planks');
    p.set(4, 3, 4, 'lantern_hanging');
    loot(p, 4, 1, 5, 0, 'north'); loot(p, -4, 1, 0, 0, 'east'); loot(p, 0, 1, 7, 0, 'north');
    starts(p, [[-1, 1], [1, 1], [-2, 3], [1, 4]]);
    strew(p, 9, [grass], petals, 0.5, 4);
  });
  const garden = piece((p) => {
    p.isle(0, 0, 0, 5, grass, 'dirt', STONE, 12);
    cherry(p, 2, 1, 2, 4, 3);
    p.set(-2, 1, -2, 'stone_brick_wall'); p.set(-2, 2, -2, 'lantern'); p.set(-3, 1, 2, 'stone_brick_wall'); p.set(-3, 2, 2, 'lantern');
    loot(p, -1, 1, 1, 1, 'north'); strew(p, 6, [grass], petals, 0.6, 5);
  });
  const shrine = piece((p) => {
    p.isle(0, 0, 0, 6, mix(grass, 5, 'moss_block', 2), 'dirt', STONE, 17);
    p.box(-3, 0, -3, 3, 0, 3, 'polished_andesite'); p.box(-2, 1, -2, 2, 1, 2, 'cherry_planks');
    for (const s of [-1, 0, 1]) { p.stair(s, 1, -3, 'cherry', 'south'); p.stair(s, 1, 3, 'cherry', 'north'); }
    for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) p.pillar(x, 2, 4, z, 'red_concrete');
    for (const z of [-1, 0, 1]) for (const x of [-2, 2]) p.box(x, 2, z, x, 4, z, z ? 'white_concrete' : 'cherry_fence');
    p.box(-2, 5, -2, 2, 5, 2, 'dark_oak_planks'); roof(p, 0, 5, 0, 4, 4, 'dark_oak', 'dark_oak_planks', 2); roof(p, 0, 7, 0, 2, 2, 'dark_oak', 'gold_block');
    p.set(0, 4, 0, 'lantern_hanging');
    loot(p, 0, 2, 0, 2, 'north'); strew(p, 7, [grass, 'moss_block'], petals, 0.45, 6);
  });
  const rock = piece((p) => { p.isle(0, 0, 0, 3.4, 'moss_block', STONE, STONE, 20, 1.5); cherry(p, -1, 1, -1, 3, 2); loot(p, 1, 1, 1, 3, 'south'); strew(p, 4, ['moss_block'], petals, 0.7, 7); });
  const middle = piece((p) => {
    p.isle(0, 0, 0, 14, grass, 'dirt', STONE, 31, 0.9);
    const path = mix('stone_bricks', 4, 'mossy_stone_bricks', 1, 'polished_andesite', 2);
    p.box(-1, 0, -14, 1, 0, 14, (x, y, z) => (p.at(x, y, z) ? path(x, y, z) : null)); p.box(-14, 0, -1, 14, 0, 1, (x, y, z) => (p.at(x, y, z) ? path(x, y, z) : null));
    // A pagoda of three floors; one climbs it inside, by ladders.
    p.box(-6, 1, -6, 6, 1, 6, 'polished_andesite');
    for (const s of [-1, 0, 1]) { p.stair(s, 1, -7, 'stone_brick', 'south'); p.stair(s, 1, 7, 'stone_brick', 'north'); p.stair(-7, 1, s, 'stone_brick', 'east'); p.stair(7, 1, s, 'stone_brick', 'west'); }
    let y = 1;
    for (const [i, r] of [5, 4, 3].entries()) {
      p.box(-r, y, -r, r, y, r, 'cherry_planks');
      p.walls(-r, y + 1, -r, r, y + 4, r, (x, h, z) => { const a = Math.abs(x), b = Math.abs(z); return a === r && b === r ? 'red_concrete' : Math.min(a, b) <= 1 && h < y + 4 ? null : h === y + 4 ? 'red_concrete' : 'white_concrete'; });
      p.box(-r, y + 5, -r, r, y + 5, r, 'dark_oak_planks');
      roof(p, 0, y + 5, 0, r + 2, r + 2, 'dark_oak', 'dark_oak_planks', 2);
      p.set(-r + 1, y + 3, -r + 1, 'shroomlight'); p.set(r - 1, y + 3, r - 1, 'shroomlight');
      if (i < 2) { p.box(r - 1, y + 5, -r + 1, r - 1, y + 6, -r + 1, 'air'); }
      y += 6;
    }
    roof(p, 0, y, 0, 3, 3, 'dark_oak', 'gold_block'); p.pillar(0, y + 4, y + 6, 0, 'gold_block');
    for (const [i, r] of [5, 4].entries()) for (let h = 1 + i * 6 + 1; h <= 1 + i * 6 + 6; h++) p.set(r - 1, h, -r + 1, 'ladder');
    loot(p, 0, 14, 0, 4, 'south'); loot(p, 0, 8, 2, 3, 'north'); loot(p, -3, 2, 3, 3, 'north'); loot(p, 3, 2, 3, 2, 'north');
    for (const [x, z, h] of [[-9, -7, 6], [9, 8, 6], [-8, 9, 5], [8, -9, 5]]) cherry(p, x, 1, z, h, 4);
    loot(p, -10, 1, 3, 2, 'east'); loot(p, 10, 1, -3, 2, 'west');
    strew(p, 15, [grass], petals, 0.4, 8);
  });
  lay(c, { home, far: 54, middle, high: -3, between: [...ring(8, 0.5, 40, [-1, -2], garden, shrine), ...ring(4, 0, 27, -2, rock), ...ring(4, 1, 29, -3, rock)] });
}

// --- Copperworks: airships round a clock tower ------------------------------------------------

/** A wheel with teeth that stands upright, across z. */
function cog(c: Canvas, x: number, y: number, z: number, r: number, p: Paint): void {
  for (let a = -r - 1; a <= r + 1; a++) for (let b = -r - 1; b <= r + 1; b++) { const d = Math.hypot(a, b), t = Math.atan2(b, a) * 8 / Math.PI; if ((d <= r && d > r - 1.6) || (d > r - 0.4 && d <= r + 1.2 && Math.round(t) % 2 === 0) || d < 1 || (d < r && (a === 0 || b === 0))) c.set(x + a, y + b, z, p); }
}
export function drawCopperworks(c: Canvas): void {
  c.biome = () => 'windswept_hills';
  const cut = mix('waxed_cut_copper', 6, 'waxed_copper_block', 2, 'waxed_exposed_cut_copper', 1), old = mix('waxed_oxidized_cut_copper', 4, 'waxed_weathered_cut_copper', 2, 'waxed_oxidized_copper', 1), tile = mix('deepslate_tiles', 5, 'cracked_deepslate_tiles', 1, 'polished_deepslate', 2);
  const home = piece((p) => {
    // An airship at anchor: a hull of planks under a striped balloon.
    for (let z = -8; z <= 8; z++) {
      const w = z < -5 ? 8 + z : z > 6 ? 3 : 4;
      for (let d = 0; d <= 3; d++) { const h = w - d; if (h < 0 || (z < -5 + d && d)) continue; for (let x = -h; x <= h; x++) p.set(x, -d, z, d === 0 ? 'spruce_planks' : Math.abs(x) === h || d === 3 ? 'dark_oak_planks' : 'spruce_planks'); }
      for (const x of [-w, w]) if (z % 4 || z < -5) p.set(x, 1, z, 'spruce_fence'); else p.set(x, 1, z, 'dark_oak_planks');
    }
    p.box(0, 0, -9, 0, 0, -12, 'stripped_spruce_log_z');
    for (let z = -8; z <= 9; z++) for (let x = -5; x <= 5; x++) for (let y = -4; y <= 4; y++) { const d = Math.hypot(x / 5, y / 4, (z - 0.5) / 9); if (d <= 1 && d > 0.72) p.set(x, 12 + y, z, (((z + 40) >> 1) & 1) ? 'orange_wool' : 'white_wool'); }
    for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { p.set(x, 1, z, 'dark_oak_planks'); p.pillar(x, 2, 9, z, 'iron_chain'); }
    // The cabin at the back, its roof a deck one gets to by the ladder.
    p.walls(-3, 1, 4, 3, 3, 8, (x, y, z) => (z === 4 && Math.abs(x) <= 1 && y < 3 ? null : y === 2 && (Math.abs(x) === 3 || Math.abs(x) === 2) && z === 6 ? 'glass' : 'spruce_planks'));
    p.box(-3, 4, 4, 3, 4, 8, 'spruce_planks'); p.set(0, 3, 6, 'lantern_hanging');
    loot(p, 2, 1, 7, 0, 'north'); loot(p, -2, 1, 7, 0, 'north'); loot(p, 0, 1, -5, 0, 'south');
    cog(p, 0, 2, 10, 2, cut); p.set(0, 2, 9, 'waxed_copper_block');
    starts(p, [[-2, -2], [2, -2], [-2, 1], [2, 1]]);
  });
  const chimney = piece((p) => {
    for (let d = 0; d < 6; d++) p.disc(0, -d, 0, 5 - d * 0.8, d ? tile : cut);
    p.walls(-1, 1, -1, 1, 7, 1, mix('bricks', 5, 'terracotta', 1)); p.box(-1, 8, -1, 1, 8, 1, 'brick_slab'); p.set(0, 7, 0, 'campfire'); p.set(0, 6, 0, 'bricks'); p.set(0, 8, 0, 'air');
    loot(p, 0, 1, 3, 1, 'south'); p.pillar(-3, 1, 2, -2, 'waxed_copper_block'); p.set(-3, 3, -2, 'waxed_copper_bulb_lit'); p.pillar(3, 1, 1, -2, 'waxed_cut_copper'); p.set(3, 2, -2, 'waxed_copper_bulb_lit');
  });
  const works = piece((p) => {
    p.box(-5, 0, -4, 5, 0, 4, tile); p.box(-4, -1, -3, 4, -1, 3, tile); p.box(-2, -2, -2, 2, -3, 2, cut); p.box(-1, -4, -1, 1, -7, 1, old);
    for (const [x, z] of [[-5, -4], [5, -4], [-5, 4], [5, 4]]) p.pillar(x, 1, 4, z, 'waxed_oxidized_copper');
    p.box(-5, 5, -4, 5, 5, 4, (x, _y, z) => (Math.abs(x) === 5 || Math.abs(z) === 4 ? 'waxed_oxidized_cut_copper' : 'waxed_oxidized_copper_grate')); roof(p, 0, 6, 0, 4, 3, 'waxed_oxidized_cut_copper', 'waxed_oxidized_cut_copper');
    cog(p, -2, 3, 4, 2, 'waxed_copper_block'); cog(p, 2, 3, -4, 2, 'waxed_copper_block');
    p.box(-1, 1, 0, -1, 1, 0, 'blast_furnace'); p.set(-2, 1, 0, 'smithing_table'); loot(p, 1, 1, 0, 2, 'south'); p.set(0, 4, 0, 'lantern_hanging');
  });
  const crate = piece((p) => { p.box(-2, 0, -2, 2, 0, 2, 'waxed_copper_grate'); p.box(-1, -1, -1, 1, -1, 1, cut); for (const [x, z] of [[-2, -2], [2, 2], [-2, 2], [2, -2]]) p.pillar(x, 1, 9, z, 'iron_chain'); p.box(-3, 10, -3, 3, 10, 3, 'dark_oak_planks'); p.ball(0, 13, 0, 3, 'red_wool'); p.box(1, 1, -1, 1, 2, -1, 'barrel'); loot(p, 0, 1, 1, 3, 'south'); });
  const middle = piece((p) => {
    for (let d = 0; d < 9; d++) p.disc(0, -d, 0, 14 - d * 1.5 - (d ? 1 : 0), d === 0 ? (x, y, z) => (Math.hypot(x, z) > 12.6 ? cut(x, y, z) : (Math.abs(x) <= 1 || Math.abs(z) <= 1) ? 'waxed_exposed_cut_copper' : tile(x, y, z)) : d < 3 ? tile : old);
    // The tower: a hall below, stairs of ladders, clocks on all four sides, the best chest beside the bell.
    p.walls(-4, 1, -4, 4, 20, 4, (x, y, z) => { const a = Math.abs(x), b = Math.abs(z), k = Math.min(a, b); return a === 4 && b === 4 ? 'waxed_copper_block' : (y <= 3 && k <= 1) || (y >= 17 && y <= 19 && k <= 2) ? null : y % 6 === 4 ? cut(x, y, z) : mix('deepslate_bricks', 5, 'deepslate_tiles', 2)(x, y, z); });
    for (const y of [6, 11, 16]) p.box(-3, y, -3, 3, y, 3, (x, _y, z) => (x === 3 && z === 3 ? 'ladder_north' : 'spruce_planks'));
    p.pillar(3, 1, 16, 3, 'ladder_north');
    for (const s of [-1, 1]) { for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (Math.hypot(a, b) <= 3.3) { const hand = (a === 0 && b >= 0 && b < 3) || (b === 0 && a >= 0 && a < 2); p.set(a, 12 + b, s * 5, hand ? 'black_concrete' : Math.hypot(a, b) > 2.6 ? 'gold_block' : 'white_concrete'); p.set(s * 5, 12 + b, a, hand ? 'black_concrete' : Math.hypot(a, b) > 2.6 ? 'gold_block' : 'white_concrete'); } }
    p.box(-4, 20, -4, 4, 20, 4, 'waxed_cut_copper'); roof(p, 0, 21, 0, 5, 5, 'waxed_oxidized_cut_copper', 'gold_block');
    p.set(0, 19, 0, 'lantern_hanging'); loot(p, 0, 17, 0, 4, 'south'); loot(p, 0, 12, -2, 3, 'south'); loot(p, -2, 7, 0, 3, 'east'); loot(p, 0, 1, 0, 2, 'south');
    for (const y of [5, 10, 15]) p.set(0, y, 0, 'waxed_copper_bulb_lit');
    for (const [x, z] of [[-9, -8], [9, 8], [-8, 9], [8, -9]]) { p.pillar(x, 1, 5, z, 'waxed_cut_copper'); p.set(x, 6, z, 'waxed_copper_bulb_lit'); }
    cog(p, 9, 4, -8, 3, 'waxed_exposed_copper'); cog(p, -9, 4, 8, 3, 'waxed_exposed_copper'); loot(p, 10, 1, 2, 2, 'west'); loot(p, -10, 1, -2, 2, 'east');
  });
  lay(c, { home, far: 55, middle, high: -3, between: [...ring(8, 0.5, 42, [-1, -2], chimney, works), ...ring(8, 0, 28, [-2, -3], crate, chimney)] });
}

// --- Frostfall: a palace of ice --------------------------------------------------------------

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
export function drawFrostfall(c: Canvas): void {
  c.biome = () => 'snowy_plains';
  const top = 'snow_block', deep = mix('packed_ice', 5, 'snow_block', 2, 'blue_ice', 1), rock = mix('stone', 4, 'packed_ice', 3, 'blue_ice', 1);
  const home = piece((p) => {
    p.isle(0, 0, 1, 8, top, deep, rock, 41);
    // A round house of snow.
    for (let y = 0; y <= 4; y++) for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) { const d = Math.hypot(x, y * 1.05, z); if (d <= 4.2 && d > 3.2 && !(z < 0 && Math.abs(x) <= 0 && y >= 0 && y <= 1)) p.set(x - 1, 1 + y, z + 4, dice(x, y, z, 2) < 0.12 ? 'packed_ice' : 'snow_block'); }
    p.set(-1, 4, 4, 'lantern_hanging'); loot(p, -1, 1, 6, 0, 'north'); loot(p, 5, 1, 0, 0, 'west'); loot(p, -6, 1, -1, 0, 'east');
    firs(p, 5, 1, 4, 7); spike(p, -5, 1, -4, 5, 1.6, 3); spike(p, 4, 1, -4, 4, 1.3, 4);
    starts(p, [[-1, -2], [1, -2], [-2, -4], [2, 0]]);
  });
  const wood = piece((p) => { p.isle(0, 0, 0, 5.5, top, deep, rock, 45); firs(p, -2, 1, -2, 8); firs(p, 3, 1, 1, 6); firs(p, -2, 1, 3, 6); loot(p, 1, 1, -2, 1, 'south'); });
  const spikes = piece((p) => { p.isle(0, 0, 0, 5, mix('snow_block', 4, 'packed_ice', 2), deep, rock, 49, 1.3); spike(p, -2, 1, -2, 9, 2, 5); spike(p, 3, 1, -1, 6, 1.6, 6); spike(p, -1, 1, 3, 5, 1.4, 7); loot(p, 1, 1, 1, 2, 'south'); p.set(2, 1, 2, 'soul_lantern'); });
  const floe = piece((p) => { p.isle(0, 0, 0, 3.2, 'snow_block', deep, 'blue_ice', 52, 1.4); spike(p, -2, 1, 0, 4, 1.2, 8); loot(p, 1, 1, 0, 3, 'south'); });
  const middle = piece((p) => {
    p.isle(0, 0, 0, 15, top, deep, rock, 55, 0.9);
    const wall = mix('packed_ice', 6, 'blue_ice', 1, 'snow_block', 1), tower = (x: number, z: number, h: number, r: number): void => {
      for (let y = 1; y <= h; y++) p.disc(x, y, z, r, wall, y < h ? r - 1 : -1);
      for (let i = 0, k = r + 1; k > 0; i++, k -= 0.5) p.disc(x, h + 1 + i, z, k, 'blue_ice');
      p.set(x, 1, z, 'snow_block');
    };
    p.box(-8, 0, -8, 8, 0, 8, mix('packed_ice', 1, 'snow_block', 3));
    p.walls(-8, 1, -8, 8, 6, 8, (x, y, z) => { const k = Math.min(Math.abs(x), Math.abs(z)); return k <= 2 && y <= 4 - (k === 2 ? 1 : 0) ? null : y >= 3 && y <= 4 && k >= 4 && k <= 5 ? 'light_blue_stained_glass' : wall(x, y, z); });
    for (const s of [-1, 1]) for (let k = -8; k <= 8; k += 2) { p.set(k, 7, s * 8, 'snow_block'); p.set(s * 8, 7, k, 'snow_block'); }
    p.box(-7, 6, -7, 7, 6, 7, (x, _y, z) => (Math.max(Math.abs(x), Math.abs(z)) >= 5 ? 'packed_ice' : null));
    for (const [x, z] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) tower(x, z, 11, 2.4);
    // The throne room: a stair of snow up to the best chest, under a tall spire.
    for (let i = 0; i < 4; i++) p.box(-4 + i, 1 + i, -4 + i, 4 - i, 1 + i, 4 - i, i === 3 ? 'blue_ice' : 'snow_block');
    for (let i = 0; i < 4; i++) for (const s of [-1, 0, 1]) { p.slab(s, 1 + i, -5 + i, 'smooth_quartz'); p.slab(s, 1 + i, 5 - i, 'smooth_quartz'); }
    loot(p, 0, 5, 0, 4, 'south');
    for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { p.pillar(x, 1, 9, z, 'packed_ice'); p.set(x, 5, z, 'sea_lantern'); }
    for (let i = 0; i < 9; i++) p.disc(0, 10 + i * 2, 0, 5.6 - i * 0.6, 'blue_ice', 5.6 - i * 0.6 - 1.2), p.disc(0, 11 + i * 2, 0, 5.4 - i * 0.6, 'packed_ice', 5.4 - i * 0.6 - 1.2);
    loot(p, -6, 1, 0, 3, 'east'); loot(p, 6, 1, 0, 3, 'west'); loot(p, 0, 7, 6, 2, 'north'); loot(p, 0, 1, -11, 2, 'south'); loot(p, 0, 1, 11, 2, 'north');
    p.pillar(6, 1, 6, 5, 'packed_ice'); p.pillar(6, 1, 6, 4, 'ladder_north');
    firs(p, 12, 1, 3, 7); firs(p, -12, 1, -3, 7); spike(p, 11, 1, -6, 6, 1.7, 9); spike(p, -11, 1, 6, 6, 1.7, 10);
  });
  lay(c, { home, far: 54, middle, high: -3, between: [...ring(8, 0.5, 39, [-1, -2], wood, spikes), ...ring(8, 0, 27, [-2, -3], floe)] });
}

// --- Castaway: palms, sand and a stranded ship ------------------------------------------------

function palm(c: Canvas, x: number, y: number, z: number, high: number, lean: [number, number]): void {
  let px = x, pz = z;
  for (let h = 0; h <= high; h++) { px = Math.round(x + lean[0] * (h / high) ** 2); pz = Math.round(z + lean[1] * (h / high) ** 2); c.set(px, y + h, pz, 'jungle_log'); }
  const t = y + high, leaf = 'persistent_jungle_leaves';
  c.set(px, t + 1, pz, leaf);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (let k = 1; k <= (dx && dz ? 2 : 4); k++) c.add(px + dx * k, t + (k < 3 ? 1 : k === 3 ? 0 : -1), pz + dz * k, leaf);
}
export function drawCastaway(c: Canvas): void {
  c.biome = () => 'beach';
  const sand = mix('sand', 9, 'sandstone', 1), below = mix('sandstone', 5, 'smooth_sandstone', 2, 'stone', 1), rock = mix('stone', 4, 'andesite', 2, 'prismarine', 2);
  const home = piece((p) => {
    p.isle(0, 0, 1, 8, sand, 'sandstone', below, 61);
    // A hut on short legs, with a roof of leaves.
    for (const [x, z] of [[-6, 2], [-2, 2], [-6, 6], [-2, 6]]) p.pillar(x, 0, 4, z, 'stripped_jungle_log');
    p.box(-6, 0, 2, -2, 0, 6, 'bamboo_mosaic'); p.box(-6, 1, 6, -2, 2, 6, 'bamboo_planks'); p.box(-6, 1, 3, -6, 2, 5, 'bamboo_planks');
    roof(p, -4, 4, 4, 3, 3, 'bamboo', 'hay_block'); p.set(-4, 3, 4, 'lantern_hanging');
    palm(p, 5, 1, 3, 6, [-2, -2]); palm(p, 3, 1, 6, 5, [2, 1]);
    p.set(1, 1, 3, 'campfire'); p.set(2, 1, 1, 'barrel');
    loot(p, -4, 1, 5, 0, 'north'); loot(p, 5, 1, -1, 0, 'west'); loot(p, -4, 1, -3, 0, 'east');
    starts(p, [[-1, -2], [1, -2], [-1, 0], [1, -4]]); strew(p, 9, ['sand'], ['dead_bush', 1], 0.05, 3);
  });
  const palms = piece((p) => { p.isle(0, 0, 0, 5, sand, 'sandstone', below, 65); palm(p, -2, 1, 2, 6, [-1, -2]); palm(p, 2, 1, -1, 5, [2, 1]); loot(p, 0, 1, 0, 1, 'south'); p.set(1, 1, 2, 'barrel'); });
  const light = piece((p) => {
    p.isle(0, 0, 0, 5.5, mix('stone', 3, 'mossy_cobblestone', 2, 'sand', 2), rock, rock, 68, 1.2);
    for (let y = 1; y <= 10; y++) p.disc(0, y, 0, 2.2, (y - 1) % 4 < 2 ? 'white_concrete' : 'red_concrete', 1.2);
    p.box(0, 1, -2, 0, 2, -2, 'air'); p.pillar(0, 1, 10, 1, 'ladder_north'); p.disc(0, 10, 0, 3, (x, _y, z) => (x === 0 && z === 1 ? 'ladder_north' : 'smooth_stone')); p.disc(0, 11, 0, 3, 'iron_bars', 2);
    p.set(-1, 11, 0, 'sea_lantern'); p.set(-1, 12, 0, 'sea_lantern'); for (const [x, z] of [[-2, -1], [2, -1], [-2, 1], [2, 1]]) p.pillar(x, 11, 13, z, 'dark_oak_fence'); roof(p, 0, 14, 0, 2, 2, 'red_nether_brick', 'red_nether_bricks');
    loot(p, 0, 11, -1, 2, 'south');
  });
  const wreck = piece((p) => { p.isle(0, 0, 0, 3.2, sand, 'sandstone', below, 71, 1.2); p.pillar(-2, 1, 3, 0, 'stripped_spruce_log'); p.box(-3, 3, 0, 0, 3, 0, 'stripped_spruce_log_x'); p.box(-3, 1, 0, -3, 2, 0, 'white_wool'); p.set(2, 1, -1, 'barrel'); loot(p, 1, 1, 1, 3, 'south'); });
  const middle = piece((p) => {
    p.isle(0, 0, 0, 15, sand, 'sandstone', below, 74, 0.75);
    // The ship: aground, bow to the north. Below deck there is more to be found.
    const wide = (z: number): number => (z < -9 ? 13 + z : z > 9 ? 4 : 5);
    for (let z = -12; z <= 12; z++) for (let y = 1; y <= 6; y++) {
      const w = Math.min(wide(z), 2 + y); if (w < 0) continue;
      for (const s of [-1, 1]) p.set(s * w, y, z, y === 5 ? 'stripped_dark_oak_log_z' : mix('dark_oak_planks', 6, 'spruce_planks', 1)(s * w, y, z));
      if (y === 1 || z === -12 || z === 12) p.box(-w, y, z, w, y, z, 'dark_oak_planks');
      if (y === 5) p.box(-w + 1, y, z, w - 1, y, z, (x) => (Math.abs(x) <= 1 && Math.abs(z) <= 2 ? null : 'spruce_planks'));
    }
    p.box(5, 2, 4, 3, 3, 6, 'air'); p.box(-5, 2, -3, -3, 3, -5, 'air');
    for (let i = 0; i < 4; i++) p.box(-1, 2 + i, 2 - i, 1, 2 + i, 2 - i, 'spruce_slab');
    // The cabin at the back, and the wheel on its roof.
    p.walls(-4, 6, 7, 4, 9, 12, (x, y, z) => (z === 7 && Math.abs(x) <= 1 && y < 9 ? null : z === 12 && y === 8 && Math.abs(x) % 2 === 1 ? 'glass' : 'dark_oak_planks')); p.box(-4, 10, 7, 4, 10, 12, 'spruce_planks');
    p.pillar(3, 6, 10, 6, 'ladder_north'); for (let x = -4; x <= 4; x++) p.set(x, 11, 12, 'dark_oak_fence'); for (let z = 7; z <= 12; z++) { p.set(-4, 11, z, 'dark_oak_fence'); if (z > 7) p.set(4, 11, z, 'dark_oak_fence'); }
    for (const [z, h] of [[-5, 20], [4, 17]] as const) {
      p.pillar(0, 6, h + 2, z, 'stripped_spruce_log');
      for (const [y0, y1, w] of [[h - 8, h - 4, 6], [h - 2, h + 1, 4]]) { p.box(-w, y1 + 1, z, w, y1 + 1, z, 'stripped_spruce_log_x'); for (let y = y0; y <= y1; y++) for (let x = -w; x <= w; x++) if (dice(x, y, z, 12) < 0.93) p.set(x, y, z - 1 - ((y - y0) % 5 === 2 ? 1 : 0), 'white_wool'); }
    }
    p.box(-1, 23, -5, 1, 24, -5, 'black_wool'); p.box(0, 6, -13, 0, 8, -15, 'stripped_spruce_log_z');
    loot(p, 0, 11, 10, 4, 'north'); loot(p, 2, 6, 10, 3, 'north'); loot(p, -2, 6, 10, 2, 'north'); loot(p, 0, 2, -7, 3, 'south'); loot(p, 2, 6, -7, 2, 'south');
    p.set(0, 9, 10, 'lantern_hanging'); p.set(0, 4, -3, 'lantern_hanging'); p.set(0, 4, 6, 'lantern_hanging');
    palm(p, -10, 1, -5, 7, [-2, -2]); palm(p, 11, 1, 2, 7, [1, 3]); palm(p, 9, 1, -9, 6, [1, -2]); palm(p, -10, 1, 8, 6, [-3, 0]);
    loot(p, 10, 1, -3, 2, 'west'); loot(p, -9, 1, 3, 2, 'east');
  });
  lay(c, { home, far: 54, middle, high: -3, between: [...ring(8, 0.5, 40, [-1, -2], palms, light), ...ring(8, 0, 28, [-2, -3], wreck)] });
}

// --- Kingdom: a castle in the clouds ----------------------------------------------------------

export function drawKingdom(c: Canvas): void {
  c.biome = () => 'plains';
  const grass = 'grass_block', brick = mix('stone_bricks', 7, 'cracked_stone_bricks', 1, 'mossy_stone_bricks', 1, 'andesite', 1), rock = mix('stone', 5, 'cobblestone', 2, 'andesite', 2);
  const flowers = ['short_grass', 8, 'poppy', 1, 'dandelion', 1, 'cornflower', 1, 'oxeye_daisy', 1];
  const home = piece((p) => {
    p.isle(0, 0, 1, 8, grass, 'dirt', rock, 81);
    // A farmhouse, half timbered, and a field beside it.
    p.box(1, 0, 2, 6, 0, 7, 'cobblestone');
    p.walls(1, 1, 2, 6, 3, 7, (x, y, z) => ((x === 1 || x === 6) && (z === 2 || z === 7) ? 'oak_log' : z === 2 && x === 3 && y < 3 ? null : y === 2 && (x === 4 || x === 5 || z === 4 || z === 5) ? 'glass' : 'white_terracotta'));
    for (let i = 0; i < 4; i++) for (let z = 1; z <= 8; z++) { p.stair(i, 4 + i, z, 'spruce', 'east'); p.stair(7 - i, 4 + i, z, 'spruce', 'west'); }
    for (const z of [2, 7]) for (let i = 1; i < 4; i++) p.box(i + 1 - (i > 3 ? 1 : 0), 3 + i, z, 6 - i, 3 + i, z, 'white_terracotta');
    p.set(4, 3, 5, 'lantern_hanging');
    p.box(-6, 0, 2, -3, 0, 6, 'farmland'); p.box(-6, 1, 2, -3, 1, 6, 'wheat_7'); p.box(-2, 1, 6, -2, 2, 6, 'hay_block'); p.set(-1, 1, 6, 'hay_block');
    loot(p, 5, 1, 6, 0, 'north'); loot(p, -5, 1, -2, 0, 'east'); loot(p, 5, 1, -2, 0, 'west');
    p.pillar(-3, 1, 2, -5, 'oak_fence'); p.set(-3, 3, -5, 'lantern'); p.pillar(3, 1, 2, -5, 'oak_fence'); p.set(3, 3, -5, 'lantern');
    starts(p, [[-1, -2], [1, -2], [-1, 0], [1, 0]]); strew(p, 9, [grass], flowers, 0.35, 11);
  });
  const mill = piece((p) => {
    p.isle(0, 0, 0, 5.5, grass, 'dirt', rock, 85);
    for (let y = 1; y <= 9; y++) p.disc(0, y, 1, 2.6 - y * 0.08, y < 4 ? 'cobblestone' : 'white_terracotta', 1.5);
    p.box(0, 1, 3, 0, 2, 4, 'air'); for (let i = 0; i < 4; i++) p.disc(0, 10 + i, 1, 3 - i * 0.9, 'spruce_planks'); p.set(0, 8, -2, 'oak_log_z'); p.set(0, 8, -3, 'oak_log_z');
    for (let k = 1; k <= 5; k++) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { p.set(a * k, 8 + b * k, -3, 'oak_planks'); if (k > 1) p.set(a * k, 8 + b * (k - 1), -3, 'white_wool'); }
    loot(p, 0, 1, 1, 2, 'south'); p.set(1, 1, 1, 'hay_block'); strew(p, 6, [grass], flowers, 0.4, 12);
  });
  const ruin = piece((p) => { p.isle(0, 0, 0, 5, grass, 'dirt', rock, 88); p.walls(-3, 1, -3, 3, 4, 3, (x, y, z) => (dice(x, 1, z, 14) * 5 > y - 0.4 && Math.min(Math.abs(x), Math.abs(z)) > 0 ? brick(x, y, z) : null)); p.tree(3, 1, 3, 'oak', 5, 2.4); loot(p, 0, 1, 0, 1, 'south'); strew(p, 6, [grass], flowers, 0.5, 13); });
  const post = piece((p) => { p.isle(0, 0, 0, 3.2, grass, 'dirt', rock, 91, 1.3); p.pillar(-2, 1, 5, 0, 'oak_log'); p.box(-1, 4, 0, 0, 5, 0, 'red_wool'); loot(p, 1, 1, 0, 3, 'south'); strew(p, 4, [grass], flowers, 0.5, 14); });
  const middle = piece((p) => {
    p.isle(0, 0, 0, 16, grass, 'dirt', rock, 95, 0.85);
    // Walls that can be walked on, four round towers, a gate on each side.
    p.box(-10, 0, -10, 10, 0, 10, mix('cobblestone', 4, 'gravel', 1, 'stone_bricks', 2));
    p.walls(-10, 1, -10, 10, 5, 10, (x, y, z) => { const k = Math.min(Math.abs(x), Math.abs(z)); return k <= 1 && y <= 3 ? null : brick(x, y, z); });
    for (const s of [-1, 1]) for (let k = -10; k <= 10; k++) { if (k % 2 === 0) { p.set(k, 6, s * 10, brick); p.set(s * 10, 6, k, brick); } if (Math.abs(k) < 10) { p.add(k, 5, s * 9, 'stone_brick_slab_top'); p.add(s * 9, 5, k, 'stone_brick_slab_top'); } }
    for (const [x, z] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) { for (let y = 1; y <= 9; y++) p.disc(x, y, z, 2.7, brick, y === 9 ? -1 : 1.7); for (let i = 0; i < 5; i++) p.disc(x, 10 + i, z, 3.4 - i * 0.8, 'blue_terracotta'); p.pillar(x, 15, 17, z, 'oak_fence'); }
    // The keep: a hall, a floor above it, and the best chest on the roof.
    p.walls(-5, 1, -5, 5, 13, 5, (x, y, z) => { const k = Math.min(Math.abs(x), Math.abs(z)); return (k <= 1 && y <= 3) || (y >= 8 && y <= 10 && k === 3) ? null : brick(x, y, z); });
    p.box(-4, 6, -4, 4, 6, 4, 'spruce_planks'); p.box(-4, 12, -4, 4, 12, 4, 'stone_bricks');
    for (const s of [-1, 1]) for (let k = -5; k <= 5; k += 2) { p.set(k, 14, s * 5, brick); p.set(s * 5, 14, k, brick); }
    p.pillar(4, 1, 12, 4, 'ladder_north'); p.set(-3, 5, -3, 'lantern_hanging'); p.set(3, 5, 3, 'lantern_hanging'); p.set(0, 11, 0, 'lantern_hanging');
    for (const s of [-1, 1]) { p.box(s * 3, 9, -6, s * 2, 12, -6, 'red_wool'); p.box(s * 3, 9, 6, s * 2, 12, 6, 'red_wool'); }
    // Steps up the outer wall, inside, on two sides.
    for (let i = 0; i < 5; i++) { p.box(-9, 1, -7 + i, -8, 1 + i, -7 + i, brick); p.box(8, 1, 7 - i, 9, 1 + i, 7 - i, brick); }
    loot(p, 0, 13, 0, 4, 'south'); loot(p, 0, 7, -2, 3, 'south'); loot(p, 0, 1, 0, 2, 'south'); loot(p, -9, 6, 4, 3, 'east'); loot(p, 9, 6, -4, 3, 'west'); loot(p, 7, 1, -7, 2, 'south'); loot(p, -7, 1, 7, 2, 'north');
    p.tree(13, 1, 4, 'oak', 6, 2.8); p.tree(-13, 1, -4, 'oak', 6, 2.8); strew(p, 17, [grass], flowers, 0.35, 15);
  });
  lay(c, { home, far: 55, middle, high: -3, between: [...ring(8, 0.5, 41, [-1, -2], mill, ruin), ...ring(8, 0, 29, [-2, -3], post)] });
}

// --- Glowcap: giant mushrooms at night ---------------------------------------------------------

function cap(c: Canvas, x: number, y: number, z: number, high: number, r: number, skin: string, spots = true): void {
  for (let h = 0; h <= high; h++) c.disc(x, y + h, z, high > 7 ? 1 : 0, 'mushroom_stem');
  for (let i = 0; i <= 3; i++) { const k = r - (i === 3 ? 2 : i === 0 ? 0 : i * 0.7); c.disc(x, y + high + i, z, k, (a, b, d) => (spots && dice(a, b, d, 21) < 0.1 ? 'shroomlight' : skin), i === 3 ? -1 : k - 1.4); }
  c.disc(x, y + high + 1, z, r - 1, 'mushroom_stem');
}
export function drawGlowcap(c: Canvas): void {
  c.biome = () => 'mushroom_fields';
  const top = mix('mycelium', 7, 'podzol', 1), rock = mix('deepslate', 5, 'tuff', 3, 'moss_block', 1), small = ['red_mushroom', 2, 'brown_mushroom', 3, 'fern', 2, 'fern', 1];
  const home = piece((p) => {
    p.isle(0, 0, 1, 8, top, 'dirt', rock, 101);
    // A house in a mushroom.
    for (let y = 1; y <= 4; y++) p.disc(-3, y, 4, 2.6, 'mushroom_stem', 1.6);
    p.box(-3, 1, 1, -3, 2, 2, 'air'); p.box(-5, 2, 4, -5, 2, 4, 'glass');
    for (let i = 0; i < 4; i++) p.disc(-3, 5 + i, 4, 4.4 - i * 1.1, (x, y, z) => (dice(x, y, z, 22) < 0.12 ? 'shroomlight' : 'red_mushroom_block'));
    p.set(-3, 4, 4, 'lantern_hanging'); cap(p, 5, 1, 4, 5, 3, 'brown_mushroom_block');
    p.set(4, 1, -4, 'shroomlight'); p.set(-5, 1, -3, 'verdant_froglight');
    loot(p, -3, 1, 5, 0, 'north'); loot(p, 5, 1, -1, 0, 'west'); loot(p, 1, 1, 7, 0, 'north');
    starts(p, [[-1, -2], [1, -2], [-1, -4], [1, 0]]); strew(p, 9, ['mycelium', 'podzol'], small, 0.16, 16);
  });
  const red = piece((p) => { p.isle(0, 0, 0, 5, top, 'dirt', rock, 105); cap(p, -1, 1, -1, 7, 4, 'red_mushroom_block'); loot(p, 2, 1, 1, 1, 'south'); p.set(-3, 1, 2, 'ochre_froglight'); strew(p, 6, ['mycelium', 'podzol'], small, 0.25, 17); });
  const blue = piece((p) => {
    p.isle(0, 0, 0, 5, 'warped_nylium', 'netherrack', mix('blackstone', 3, 'basalt', 2), 108, 1.3); cap(p, 2, 1, -2, 6, 3, 'warped_wart_block'); cap(p, -3, 1, 1, 4, 2.4, 'warped_wart_block'); loot(p, 1, 1, 2, 2, 'south'); p.set(-1, 1, -2, 'shroomlight');
    strew(p, 6, ['warped_nylium'], ['warped_fungus', 1, 'warped_roots', 3, 'nether_sprouts', 3], 0.4, 18);
  });
  const perch = piece((p) => { cap(p, 0, -9, 0, 7, 3.4, 'brown_mushroom_block', false); p.disc(0, 1, 0, 1.5, 'brown_mushroom_block'); loot(p, 0, 2, 0, 3, 'south'); });
  const middle = piece((p) => {
    p.isle(0, 0, 0, 15, top, 'dirt', rock, 111, 0.85);
    // The oldest of them all: a stem one climbs inside, floors like shelves, and a hat as wide as the island.
    for (let y = 1; y <= 21; y++) p.disc(0, y, 0, 4 - Math.min(1, y / 21), 'mushroom_stem', 3 - Math.min(1, y / 21));
    for (const s of [-1, 1]) { p.box(-1, 1, s * 3, 1, 3, s * 4, 'air'); p.box(s * 3, 1, -1, s * 4, 3, 1, 'air'); }
    for (const [i, y] of [7, 14].entries()) { p.disc(0, y, 0, 8 - i, (x, _y, z) => (Math.hypot(x, z) < 3.2 ? 'spruce_planks' : mix('brown_mushroom_block', 5, 'shroomlight', 1)(x, y, z))); for (const s of [-1, 1]) p.box(-1, y + 1, s * 3, 1, y + 3, s * 4, 'air'); }
    p.pillar(2, 1, 21, 0, 'ladder_west'); p.disc(0, 21, 0, 2.4, (x, _y, z) => (x === 2 && z === 0 ? 'ladder_west' : 'spruce_planks'));
    for (let i = 0; i < 5; i++) { const k = 11 - i * i * 0.55; p.disc(0, 21 + i, 0, k, (x, y, z) => (dice(x >> 1, y, z >> 1, 23) < 0.12 ? 'shroomlight' : 'red_mushroom_block'), i === 4 ? 3.4 : k - 2.6); }
    loot(p, 0, 22, -1, 4, 'south'); loot(p, -6, 8, 0, 3, 'east'); loot(p, 5, 15, 0, 3, 'west'); loot(p, 0, 1, 0, 2, 'south'); loot(p, 0, 8, 6, 2, 'north');
    cap(p, -10, 1, -7, 6, 3.4, 'red_mushroom_block'); cap(p, 10, 1, 7, 6, 3.4, 'brown_mushroom_block'); cap(p, 9, 1, -8, 4, 2.6, 'brown_mushroom_block'); cap(p, -9, 1, 8, 4, 2.6, 'red_mushroom_block');
    loot(p, 11, 1, -1, 2, 'west'); loot(p, -11, 1, 1, 2, 'east'); for (const [x, z] of [[6, -11], [-6, 11], [12, 3], [-12, -3]]) p.set(x, 1, z, 'pearlescent_froglight');
    strew(p, 16, ['mycelium', 'podzol'], small, 0.18, 19);
  });
  lay(c, { home, far: 54, middle, high: -3, between: [...ring(8, 0.5, 40, [-1, -2], red, blue), ...ring(8, 0, 28, [-3, -4], perch)] });
}
