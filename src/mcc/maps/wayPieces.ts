import type { Kit, Obstacle } from './wayKit';

/**
 * The obstacles of Parkour Warrior. Each begins where one leaves a rest
 * (z 0, height 0) and ends where the next one begins (`len`, `up`). They say
 * where one steps; what it is made of comes from the look of the stage.
 * Every one of them is run by a body with the game's own physics in
 * tests/unit/mccWarrior.test.ts.
 */
type Spot = [x: number, h: number, z: number, w?: number, d?: number];
const pads = (len: number, ups: number, all: Spot[], more?: (k: Kit) => void): Obstacle => (k) => { k.pads(...all); more?.(k); return { len, up: ups, low: Math.min(0, ...all.map((p) => p[1])) }; };
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

// --- Easy ones ---------------------------------------------------------------------------------

/** Broad stones, now left, now right. */
export const stones = pads(18, 0, [[-1, 0, 2, 2, 2], [1, 0, 6, 2, 2], [-2, 0, 10, 2, 2], [0, 0, 14, 2, 2]]);
/** Beams one runs along, and over to the next. */
export const beams: Obstacle = (k) => { for (const [x, z, d] of [[0, 1, 5], [2, 8, 5], [-1, 15, 5]]) { k.pad(x, 0, z, 1, d, k.look.beam); k.put(x, -2, z + 2, k.look.under); } return { len: 22 }; };
/** Broad steps up with gaps between them. */
export const steps = pads(19, 6, range(6, (i): Spot => [i % 2 ? 0 : -2, i + 1, 1 + i * 3, 3, 2]));
/** Low walls to hop over, and pits behind them. */
export const hurdles: Obstacle = (k) => {
  for (const [z, d] of [[0, 5], [7, 5], [14, 4]]) k.pad(-1, 0, z, 3, d, k.look.floor);
  for (const z of [3, 9, 15]) k.box(-1, 0, z, 1, 0, z, k.look.wall);
  return { len: 18 };
};
/** A hanging bridge that lacks most of its planks. */
export const planks: Obstacle = (k) => {
  for (let z = 0; z < 18; z++) {
    const dip = z < 3 || z > 14 ? 0 : -1, lacks = [4, 5, 9, 10, 13].includes(z);
    if (!lacks) { const x = z < 4 ? -1 : z < 9 ? (z % 2 ? -1 : 0) : z < 13 ? 0 : -1; k.pad(x, dip, z, z < 4 || z > 13 ? 3 : 2, 1, k.look.beam, 'none'); }
    for (const x of [-3, 3]) { k.put(x, dip - 1, z, k.look.post); if (z % 4 === 0) { k.put(x, dip, z, k.look.post); k.put(x, dip + 1, z, z % 8 ? k.look.post : k.look.light); } }
  }
  return { len: 18, low: -1 };
};
/** Up a wall by a ladder, and on over its top. */
export const climb: Obstacle = (k) => {
  k.pad(-1, 0, 0, 3, 3);
  k.box(-2, -4, 3, 2, 4, 6, k.look.wall); k.pad(-2, 5, 3, 5, 4, k.look.floor, 'none');
  k.ladder(0, 0, 4, 2, 'north'); for (const x of [-2, 2]) k.lamp(x, 5, 6);
  k.pads([0, 5, 9, 2, 2], [-2, 4, 13, 2, 2]);
  return { len: 17, up: 4 };
};
/** A tree trunk lying across, and mushrooms or boulders to hop on. */
export const boulders: Obstacle = (k) => {
  for (const [x, h, z, r] of [[-1, 0, 3, 2], [1, 1, 8, 2], [-1, 0, 13, 2]] as const) { k.ball(x, h - 3, z, r + 0.6, k.look.under, 0.9); k.pad(x - 1, h, z - 1, 3, 3, k.look.pad, 'rock'); }
  return { len: 17 };
};

// --- Middling ------------------------------------------------------------------------------------

/** One block wide each, up and down. */
export const pillars = pads(20, 1, [[0, 0, 2], [1, 1, 5], [-1, 0, 8], [0, 1, 11], [2, 2, 14], [0, 1, 17]]);
/** Along a wall, on what is left of a ledge. */
export const ledge: Obstacle = (k) => {
  k.box(1, -7, 0, 3, 5, 21, (x, y, z) => (y === 5 && (z + x) % 2 ? null : (x * 3 + y * 5 + z * 7) % 11 === 0 ? null : typeof k.look.wall === 'string' ? k.look.wall : k.look.wall(x, y, z)));
  for (const [x, h, z, d] of [[0, 0, 0, 4], [0, 0, 6, 3], [0, 1, 11, 2], [0, 1, 16, 2], [0, 0, 20, 2]]) { k.pad(x, h, z, 1, d, k.look.beam, 'none'); k.put(x, h - 2, z, k.look.wall); }
  for (const z of [4, 14]) k.lamp(1, 2, z);
  return { len: 22, low: 0 };
};
/** Three towers, each with a ladder up its front. */
export const towers: Obstacle = (k) => {
  const T: [number, number, number][] = [[-1, 4, 3], [0, 8, 10], [-1, 8, 16]];
  T.forEach(([x, h, z], i) => { k.pad(x, h, z, 3, 3, k.look.floor, 'pillar', i < 2 ? 12 : 9); k.box(x, h - 2, z, x + 2, h - 2, z + 2, k.look.wall); });
  k.pad(-1, 0, 0, 3, 2); k.ladder(0, 0, 3, 2, 'north');
  // (The second has a stoop half-way to jump to.)
  k.pad(0, 4, 8, 3, 1, k.look.beam, 'none'); k.ladder(1, 4, 7, 9, 'north');
  k.pad(1, 7, 21, 1, 1);
  return { len: 24, up: 7 };
};
/** Fence posts. */
export const posts: Obstacle = (k) => { for (const [x, z, h] of [[0, 1, 0], [1, 3, 0], [0, 5, 0], [-1, 8, 0], [0, 10, 0], [2, 12, 1], [1, 15, 0], [0, 17, 0]]) { k.put(x, h - 1, z, k.look.post); for (let y = h - 2; y > h - 7; y--) k.put(x, y, z, k.look.post); k.tops.push([x * k.side, h, z]); } return { len: 19 }; };
/** Round and round a column, higher with every step. */
export const spiral: Obstacle = (k) => {
  k.c.disc(0, -6, 6, 2, k.look.under);
  for (let y = -6; y < 13; y++) k.c.disc(0, y, 6, 1, y % 4 === 0 ? k.look.floor : k.look.wall);
  const at = range(13, (i) => { const a = Math.PI * (-0.5 - i / 4 * (12 / 12)); return [Math.round(Math.cos(a) * 3.3), i, 6 + Math.round(Math.sin(a) * 3.3)] as const; });
  k.pad(0, 0, 0, 1, 1);
  at.forEach(([x, h, z], i) => { k.pad(x, h, z, 1, 1, k.look.beam, 'none'); if (i % 4 === 2) k.lamp(Math.sign(x), h + 2, 6); });
  k.pad(-1, 12, 10, 3, 2, k.look.floor, 'none');
  return { len: 12, up: 12 };
};
/** A shaft with ladders now on this side, now on that. */
export const shaft: Obstacle = (k) => {
  for (const x of [-3, 3]) k.box(x, -4, -0, x, 13, 7, (_x, y, z) => ((y + z * 2) % 7 === 0 ? null : pickWall(k, 0, y, z)));
  for (const y of [3, 9]) for (const x of [-3, 3]) k.lamp(x, y, 4);
  k.pad(-2, 0, 0, 5, 7, k.look.floor);
  k.ladder(-2, 0, 3, 5, 'north'); k.pad(-2, 4, 6, 5, 1, k.look.floor, 'none'); k.box(-2, 0, 6, -2, 3, 6, k.look.wall);
  k.pad(2, 4, 3, 1, 3, k.look.beam, 'none'); k.ladder(2, 4, 7, 1, 'south'); k.box(2, 3, 0, 2, 7, 0, k.look.wall); k.pad(2, 4, 2, 1, 1, k.look.beam, 'none');
  k.pad(-2, 8, 0, 5, 1, k.look.floor, 'none'); k.pad(-1, 9, 3, 2, 1, k.look.beam, 'none'); k.pad(-1, 9, 6, 3, 2, k.look.floor, 'none');
  return { len: 8, up: 9 };
};
/** Under a low roof, from hole to hole. */
export const lowRoof: Obstacle = (k) => {
  for (const [z, d] of [[0, 3], [5, 2], [9, 2], [13, 2], [17, 3]]) { k.pad(-1, 0, z, 3, d, k.look.floor); }
  for (let z = 0; z < 20; z++) { k.box(-2, 3, z, 2, 3, z, z % 4 === 1 ? k.look.beam : k.look.wall); if (z % 4 === 1) { k.box(-2, 0, z, -2, 2, z, k.look.beam); k.box(2, 0, z, 2, 2, z, k.look.beam); } else if (z % 4 === 3) k.put(0, 4, z, k.look.light); }
  for (const z of [3, 11]) k.lamp(-2, 2, z);
  return { len: 20 };
};
/** Through windows in one wall after the other. */
export const windows: Obstacle = (k) => {
  const at = [0, 1, -1, -1];
  // (One looks for the next window on the wide stone in between, and jumps straight through.)
  at.slice(0, 3).forEach((x, i) => { const z = 2 + i * 6, n = at[i + 1]; k.box(-3, -2, z, 3, 5, z, (a, y) => (a * k.side === x && y >= 0 && y < 4 ? null : Math.abs(a) === 3 || y === 5 ? 'oak_log' : (a * k.side + y) % 5 === 4 ? null : pickWall(k, a, y, z))); k.pad(x, 0, z, 1, 1, k.look.beam, 'none'); k.pad(Math.min(x, n), 0, z + 3, Math.abs(x - n) + 1, 1); });
  k.pad(-1, 0, 0, 3, 1);
  return { len: 20 };
};
const pickWall = (k: Kit, x: number, y: number, z: number): string | null => (typeof k.look.wall === 'string' ? k.look.wall : k.look.wall(x, y, z));
/** Caps of giant mushrooms, buoys, cushions: whatever is round and high. */
export const caps: Obstacle = (k) => {
  for (const [x, h, z] of [[-1, 1, 3], [1, 2, 8], [-1, 3, 13], [1, 2, 18]]) { k.c.disc(x * k.side, h - 1, z, 1, k.look.pad); for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) k.tops.push([x * k.side + a, h, z + b]); k.box(x, h - 12, z, x, h - 2, z, k.look.under); }
  return { len: 21, up: 2 };
};
/** Down and down, from one small place to the next below. */
export const falls = pads(20, -12, [[1, -3, 3, 2, 2], [-2, -6, 7, 2, 2], [1, -8, 11, 1, 2], [-1, -11, 15, 2, 2]]);
/** Along the top of a thin wall that turns and turns. */
export const rails: Obstacle = (k) => {
  const way: [number, number][] = [];
  for (let z = 0; z < 20; z++) { const x = z < 5 ? 0 : z < 10 ? 2 : z < 15 ? -1 : 0; if ([5, 10, 15].includes(z)) { const was = way[way.length - 1][0]; for (let a = Math.min(was, x); a <= Math.max(was, x); a++) way.push([a, z]); } if (z !== 7 && z !== 12) way.push([x, z]); }
  for (const [x, z] of way) { k.put(x, -1, z, k.look.beam); k.tops.push([x * k.side, 0, z]); if ((x + z) % 3 === 0) k.box(x, -6, z, x, -2, z, k.look.post); }
  return { len: 20 };
};
/** From side to side, always at an angle. */
export const zigzag = pads(21, 2, [[-2, 0, 2], [1, 0, 5], [-1, 1, 8], [1, 1, 11], [-1, 2, 14], [1, 2, 17, 1, 2]]);
/** Short beams across the way. */
export const rungs: Obstacle = (k) => { [[-1, 0, 2], [1, 1, 5], [-2, 1, 9], [0, 2, 12], [-2, 2, 16]].forEach(([x, h, z]) => { k.pad(x, h, z, 3, 1, k.look.beam, 'none'); for (const a of [x, x + 2]) k.put(a, h - 2, z, k.look.post); k.box(x + 1, h - 9, z, x + 1, h - 2, z, k.look.under); }); return { len: 18, up: 2 }; };
/** Slabs, half a block higher each. */
export const halves: Obstacle = (k) => {
  range(7, (i) => { const x = [0, 1, 2, 1, 0, -1, 0][i], z = 1 + i * 3, y = Math.floor(i / 2); if (i % 2) k.pad(x, y + 1, z, 2, 1, k.look.pad, 'none'); else { for (const a of [x, x + 1]) { k.slab(a, y, z); k.tops.push([a * k.side, y, z]); } } k.put(x, y - (i % 2 ? 1 : 1), z, k.look.under); });
  return { len: 21, up: 4 };
};
/** Blocks that come and go: now these, now those. (Zones `beat`: `of` 0 and 1 take turns.) */
export const beat: Obstacle = (k) => {
  const all: [number, number, number][] = [[-1, 0, 3], [0, 0, 7], [-2, 0, 11], [-1, 0, 15]];
  all.forEach(([x, h, z], i) => { k.box(x, h - 1, z, x + 1, h - 1, z + 1, i % 2 ? 'light_blue_concrete' : 'orange_concrete'); k.zone('beat', x, h - 1, z, x + 1, h - 1, z + 1); const q = k.c.zones.beat; q[q.length - 1].of = i % 2; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) k.tops.push([(x + a) * k.side, h, z + b]); });
  for (const z of [1, 9, 17]) for (const x of [-4, 4]) { k.box(x, -6, z, x, 2, z, k.look.wall); k.lamp(x, 3, z); }
  return { len: 19 };
};
/** Floes of ice. */
export const floes: Obstacle = (k) => { for (const [x, z, n] of [[-1, 2, 3], [0, 8, 3], [-2, 14, 3], [-1, 20, 3]]) { k.pad(x, 0, z, n, n, (a, _y, b) => ((a * 7 + b * 3) % 5 === 0 ? 'blue_ice' : 'packed_ice'), 'rock', 6); } return { len: 25 }; };

// --- Hard ------------------------------------------------------------------------------------------

/** A run, and then as far as it goes. */
export const leaps: Obstacle = (k) => { for (const [x, z, d] of [[0, 0, 4], [-1, 8, 4], [0, 16, 4]]) k.pad(x, 0, z, 2, d, k.look.beam); return { len: 23 }; };
/** Three blocks on and one up, again and again. */
export const upAndOn = pads(21, 5, [[0, 0, 0, 1, 2], [1, 1, 5, 1, 2], [0, 2, 9, 1, 2], [-1, 3, 13, 1, 2], [0, 4, 17, 1, 2]], (k) => { k.pad(-1, 5, 20, 3, 1, k.look.floor, 'none'); });
/** One block wide, three apart. */
export const needles = pads(21, 1, [[0, 0, 2], [0, 0, 6], [1, 1, 9], [-1, 1, 12], [0, 0, 15], [0, 1, 18]]);
/** High and far down again. */
export const swing = pads(22, 0, [[0, 1, 2, 1, 1], [1, 2, 5, 1, 1], [0, 3, 8, 1, 1], [1, 0, 12, 1, 2], [0, -2, 17, 1, 2], [0, -1, 20, 1, 1]]);
/** Thin things, far apart. */
/** (Walls, not fences: those are half as wide, and a runner slides off.) */
export const pins: Obstacle = (k) => { const post = k.look.post.endsWith('_fence') ? 'diorite_wall' : k.look.post; for (const [x, z, h] of [[0, 2, 0], [1, 5, 0], [-1, 8, 0], [0, 10, 1], [0, 13, 0], [1, 16, 0]]) { for (let y = h - 1; y > h - 5; y--) k.put(x, y, z, post); k.put(x, h - 5, z, k.look.light); k.tops.push([x * k.side, h, z]); } return { len: 19 }; };
/** Slime throws one up: the deeper the fall, the higher. */
export const bounce: Obstacle = (k) => {
  k.pad(-1, 0, 0, 3, 2); k.pad(-1, -6, 3, 3, 3, 'slime_block'); k.pad(-1, -2, 7, 3, 2); k.pad(-1, -7, 10, 3, 3, 'slime_block'); k.pad(-1, -3, 15, 3, 3);
  return { len: 18, up: -3, low: -7, tricky: true };
};
/** Up in a column of bubbles, through water from ring to ring, and out at the top. */
export const diving: Obstacle = (k) => {
  const g = (x: number, y: number, z: number) => (y < 1 || (x + y + z) % 6 === 0 ? 'sea_lantern' : 'light_blue_stained_glass');
  k.box(-3, -2, 1, 3, 8, 17, (x, y, z) => (Math.abs(x) === 3 || y === -2 || z === 1 || z === 17 ? g(x, y, z) : 'water'));
  // A door in, where one drops in from above, and walls with holes to swim through.
  k.pad(-1, 9, 0, 3, 1, k.look.floor, 'none'); k.box(-1, 0, 0, 1, 8, 0, k.look.wall); k.ladder(0, 0, 8, -1, 'north');
  // (Gates, higher than one gets out of the water, and with nothing to go round on.)
  for (const [z, x, y] of [[5, -1, 1], [9, 1, 5], [13, -1, 2]]) k.box(-4, -2, z, 4, 12, z, (a, b) => (Math.abs(a * k.side - x) <= 1 && Math.abs(b - y) <= 1 ? 'water' : b === 12 || Math.abs(a) === 4 ? 'dark_prismarine' : b < 0 ? 'sea_lantern' : 'prismarine_bricks'));
  k.pad(-1, 9, 17, 3, 2, k.look.floor, 'none');
  return { len: 19, up: 9, low: -2, tricky: true };
};
/** Down along honey, and off it in time. */
export const honey: Obstacle = (k) => {
  k.pad(0, 0, 0, 1, 2); k.box(0, -9, 5, 0, 1, 5, 'honey_block'); k.box(0, -9, 6, 0, 2, 6, k.look.wall);
  k.pad(1, -6, 7, 2, 2); k.pad(0, -6, 11, 2, 2); k.pad(-1, -5, 15, 2, 2);
  return { len: 18, up: -5, low: -6, tricky: true };
};
