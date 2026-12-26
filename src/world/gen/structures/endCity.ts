import * as B from '../../blocks';
import type { Horizontal } from '../../blocks';
import type { Kind, Part, Plan, Start } from './index';
import { block, Brush, Frame, meets, OPPOSITE, type Box, type Page } from './page';

/**
 * End cities: a hall on the ground with a tower through it, more towers that
 * hang from it by bridges, a room on top of each, and sometimes a ship at a
 * pier. The buildings are our own. All is laid out in one frame whose front
 * looks towards whoever comes to the gate.
 *
 * Every tower has a stair that winds up along its walls, half a block a step
 * and eight blocks a turn. So the middle of each side is reached at a height
 * of its own, and that is where bridges can leave: the front at 0, 8, 16 ...,
 * the right two higher, then the back, then the left.
 */
const id = block;
const TURN = 8, LEVEL: Record<Horizontal, number> = { south: 0, east: 2, north: 4, west: 6 };
/** The way out of each side: right, and away from the front. */
const OUT: Record<Horizontal, readonly [a: number, d: number]> = { south: [0, -1], east: [1, 0], north: [0, 1], west: [-1, 0] };
const SIDES: readonly Horizontal[] = ['south', 'east', 'north', 'west'];
const BANNER_TURN: Record<Horizontal, number> = { south: 0, west: 4, north: 8, east: 12 };
/** The stair's sixteen cells, from the middle of the front on. */
const RING: readonly (readonly [number, number])[] = [[0, -2], [1, -2], [2, -2], [2, -1], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [-1, 2], [-2, 2], [-2, 1], [-2, 0], [-2, -1], [-2, -2], [-1, -2]];

type Room = 'treasure' | 'hall' | 'garden';
interface Tower { a: number; d: number; /** Where one stands at the foot of the stair. */ h: number; turns: number; room: Room; /** It begins in the air, or on the ground with a hall around it. */ hangs: boolean; gates: { side: Horizontal; h: number }[]; salt: number }
const BRICKS = B.END_STONE_BRICKS, PURPUR = B.PURPUR_BLOCK, PILLAR = B.PURPUR_PILLAR[0];
const CAP = 6, HALL = 8, SHAFT = 3;
const topOf = (t: Tower): number => t.h + t.turns * TURN;
const slab = (base: string, half: 'bottom' | 'top' = 'bottom'): number => B.shapeBlock({ kind: 'slab', base, half });
const rod = (facing: B.Way): number => B.stBlock({ kind: 'end_rod', facing });

function draws(f: Frame, box: Box, draw: (b: Brush, page: Page) => void): Part { return { box, draw: (page) => draw(new Brush(page, f), page) }; }

/** Walls of a tower: corners of pillars, courses of brick every four blocks, and a slit of glass here and there. */
const shaftWall = (b: Brush, t: Tower) => (x: number, y: number, z: number): number => {
  const [a, h, d] = b.f.into(x, y, z), u = Math.abs(a - t.a), v = Math.abs(d - t.d), up = h - t.h;
  if (u === SHAFT && v === SHAFT) return PILLAR;
  if (up % 4 === 3) return BRICKS;
  return Math.min(u, v) === 1 && up % 8 === 5 ? id('magenta_stained_glass') : PURPUR;
};

function drawTower(b: Brush, t: Tower): void {
  const { a, d, h } = t, top = topOf(t), R = SHAFT;
  b.walls(a - R, h - 1, d - R, a + R, top - 1, d + R, shaftWall(b, t)).fill(a - 2, h, d - 2, a + 2, top - 1, d + 2, B.AIR).fill(a - 2, h - 1, d - 2, a + 2, h - 1, d + 2, BRICKS);
  // A tower in the air ends in a point with a light on it.
  if (t.hangs) b.fill(a - 2, h - 2, d - 2, a + 2, h - 2, d + 2, PURPUR).fill(a - 1, h - 3, d - 1, a + 1, h - 3, d + 1, BRICKS).put(a, h - 4, d, PILLAR).put(a, h - 5, d, rod('down'));
  // The middle, with lights to all sides, and the stair round it.
  b.fill(a, h, d, a, top - 1, d, PILLAR);
  for (let y = h + 3; y < top - 2; y += 4) { const w = SIDES[((y - h) >> 2) % 4], [oa, od] = OUT[w]; b.put(a + oa, y, d + od, rod(b.f.way(w))); }
  for (let i = 1; i < t.turns * 16; i++) {
    const [ra, rd] = RING[i % 16], y = h + (i >> 1);
    b.put(a + ra, i % 2 ? y : y - 1, d + rd, i % 2 ? slab('purpur') : PURPUR);
  }
  // (The first one is entered from the hall around its foot.)
  for (const g of t.hangs ? t.gates : [{ side: 'south' as const, h }, ...t.gates]) {
    const [oa, od] = OUT[g.side], s = od ? 1 : 0;
    // (Three wide and three high, with the course over it.)
    b.fill(a + oa * R - s, g.h, d + od * R - (1 - s), a + oa * R + s, g.h + 2, d + od * R + (1 - s), B.AIR);
    for (const u of [-1, 0, 1]) b.put(a + oa * R + u * s, g.h - 1, d + od * R + u * (1 - s), BRICKS).put(a + oa * R + u * s, g.h + 3, d + od * R + u * (1 - s), BRICKS);
  }
  drawRoom(b, t, top);
}

/** The room on top: wider than the tower, windows all round, and a roof in steps. */
function drawRoom(b: Brush, t: Tower, y: number): void {
  const { a, d } = t, R = CAP, GLASS = id('magenta_stained_glass');
  for (const [r, h] of [[4, y - 3], [5, y - 2]]) b.fill(a - r, h, d - r, a + r, h, d + r, (x, yy, z) => { const [ga, , gd] = b.f.into(x, yy, z), u = Math.max(Math.abs(ga - a), Math.abs(gd - d)); return u <= SHAFT ? -1 : r === 5 && u === 5 ? PURPUR : BRICKS; });
  b.fill(a - R, y - 1, d - R, a + R, y - 1, d + R, (x, yy, z) => { const [ga, , gd] = b.f.into(x, yy, z), u = Math.max(Math.abs(ga - a), Math.abs(gd - d)); return u === R || u === SHAFT ? PURPUR : BRICKS; });
  b.fill(a - R + 1, y, d - R + 1, a + R - 1, y + 5, d + R - 1, B.AIR);
  b.walls(a - R, y, d - R, a + R, y + 5, d + R, (x, yy, z) => {
    const [ga, gy, gd] = b.f.into(x, yy, z), u = Math.abs(ga - a), v = Math.abs(gd - d), n = Math.min(u, v), up = gy - y;
    if (n === R) return PILLAR;
    if (up === 0 || up === 5) return BRICKS;
    return n === 3 || n === 5 ? PURPUR : up === 4 ? slab('purpur', 'top') : up === 1 && n > 3 ? PURPUR : GLASS;
  });
  // The last steps of the stair come up through the floor.
  for (let i = t.turns * 16 - 6; i < t.turns * 16; i++) { const [ra, rd] = RING[i % 16]; b.put(a + ra, y - 1, d + rd, B.AIR); }
  for (let i = t.turns * 16 - 6; i < t.turns * 16; i++) { const [ra, rd] = RING[i % 16], h = y - t.turns * TURN + (i >> 1); b.put(a + ra, i % 2 ? h : h - 1, d + rd, i % 2 ? slab('purpur') : PURPUR); }
  b.put(a, y - 1, d, PILLAR);
  for (let i = 0; i < 3; i++) b.fill(a - R + i * 2, y + 6 + i, d - R + i * 2, a + R - i * 2, y + 6 + i, d + R - i * 2, i === 1 ? PURPUR : BRICKS);
  b.fill(a - R - 1, y + 6, d - R - 1, a + R + 1, y + 6, d + R + 1, (x, yy, z) => { const [ga, , gd] = b.f.into(x, yy, z), u = Math.abs(ga - a), v = Math.abs(gd - d); return Math.max(u, v) === R + 1 ? (u === v ? slab('purpur') : u > v ? b.stairs('purpur', ga > a ? 'west' : 'east') : b.stairs('purpur', gd > d ? 'south' : 'north')) : -1; });
  b.put(a, y + 9, d, PILLAR).put(a, y + 10, d, rod('up'));
  for (const u of [-1, 1]) for (const v of [-1, 1]) b.put(a + u * (R + 1), y + 7, d + v * (R + 1), rod('up')).put(a + u * 3, y + 5, d + v * 3, rod('down'));
  for (const w of SIDES) { const [oa, od] = OUT[w]; b.put(a + oa * (R + 1), y + 5, d + od * (R + 1), B.bannerBlock({ colour: 'magenta', on: 'wall', turn: BANNER_TURN[b.f.way(w)] })); }
  if (t.room === 'treasure') {
    b.fill(a - 1, y, d + 5, a + 1, y, d + 5, PURPUR).chest(a - 1, y + 1, d + 5, 'south', 'end_city_treasure', 1).chest(a + 1, y + 1, d + 5, 'south', 'end_city_treasure', 2).put(a, y + 1, d + 5, rod('up'));
    b.put(a - 2, y, d + 5, b.stairs('purpur', 'east')).put(a + 2, y, d + 5, b.stairs('purpur', 'west'));
    b.mob('shulker', a - 4, y, d + 4).mob('shulker', a + 4, y, d + 4).mob('shulker', a + 4, y + 5, d - 4).mob('shulker', a - 4, y, d - 4);
  } else if (t.room === 'hall') {
    b.put(a - 5, y, d, PURPUR).chest(a - 5, y + 1, d, 'east', 'end_city_treasure', 3);
    for (const v of [-4, 4]) b.fill(a + 4, y, d + v, a + 5, y, d + v, PILLAR).put(a + 4, y + 1, d + v, rod('up'));
    b.mob('shulker', a + 5, y, d).mob('shulker', a - 4, y + 5, d + 4).mob('shulker', a - 4, y, d - 5);
  } else {
    // A bed of end stone with chorus in it.
    b.fill(a - 5, y, d + 4, a + 5, y, d + 5, (x, yy, z) => (b.f.into(x, yy, z)[2] === d + 4 ? slab('end_stone_brick') : B.END_STONE));
    for (const [u, n] of [[-4, 2], [-1, 3], [3, 2]]) b.fill(a + u, y + 1, d + 5, a + u, y + n, d + 5, B.CHORUS_PLANT).put(a + u, y + n + 1, d + 5, B.CHORUS_FLOWERS[5]);
    b.mob('shulker', a + 4, y, d - 4).mob('shulker', a - 4, y + 5, d);
  }
}

/** The hall around the foot of the first tower. */
function drawHall(b: Brush): void {
  const R = HALL, GLASS = id('magenta_stained_glass'), top = 7;
  b.fill(-R, 0, -R, R, top - 1, R, (x, y, z) => { const [a, , d] = b.f.into(x, y, z); return Math.max(Math.abs(a), Math.abs(d)) > SHAFT ? B.AIR : -1; });
  b.fill(-R - 1, 0, -R - 3, R + 1, 4, -R - 1, B.AIR);
  b.fill(-R, -1, -R, R, -1, R, (x, y, z) => { const [a, , d] = b.f.into(x, y, z), u = Math.max(Math.abs(a), Math.abs(d)); return u === R || u === 5 ? PURPUR : BRICKS; });
  for (let a = -R; a <= R; a++) for (let d = -R; d <= R; d++) b.pillar(a, -2, d, Math.max(Math.abs(a), Math.abs(d)) === R ? PURPUR : BRICKS, 24);
  b.walls(-R, 0, -R, R, top - 1, R, (x, y, z) => {
    const [a, h, d] = b.f.into(x, y, z), n = Math.min(Math.abs(a), Math.abs(d));
    if (n === R || n === 4) return PILLAR;
    if (h === 0 || h === top - 1) return BRICKS;
    return n > 4 && n < R && h > 1 && h < 5 ? (n === 6 ? GLASS : PURPUR) : PURPUR;
  });
  // The gate, with steps down to wherever the ground is.
  b.fill(-1, 0, -R, 1, 3, -R, B.AIR).put(-1, 3, -R, b.stairs('purpur', 'west', 'top')).put(1, 3, -R, b.stairs('purpur', 'east', 'top'));
  for (let i = 0; i < 9; i++) for (let a = -1; a <= 1; a++) { const h = -1 - i, d = -R - 1 - i, g = b.get(a, h, d); if (g >= 0 && g !== B.END_STONE) b.put(a, h, d, i ? b.stairs('end_stone_brick', 'north') : BRICKS).pillar(a, h - 1, d, BRICKS, 24); }
  for (const a of [-3, 3]) b.put(a, 4, -R - 1, B.bannerBlock({ colour: 'magenta', on: 'wall', turn: BANNER_TURN[b.f.way('south')] }));
  // The roof draws in towards the tower.
  for (let i = 0; i < 3; i++) { const r = R - i * 2; b.fill(-r, top + i, -r, r, top + i, r, (x, y, z) => { const [a, , d] = b.f.into(x, y, z), u = Math.max(Math.abs(a), Math.abs(d)); return u <= SHAFT ? -1 : u === r ? PURPUR : BRICKS; }); }
  for (const u of [-1, 1]) for (const v of [-1, 1]) b.put(u * R, top + 1, v * R, rod('up')).put(u * 6, top - 1, v * 6, rod('down')).fill(u * 6, 0, v * 6, u * 6, 0, v * 6, slab('purpur'));
  b.chest(-7, 0, 7, 'south', 'end_city_treasure', 4);
  b.mob('shulker', 7, 0, 7).mob('shulker', -7, 0, -7).mob('shulker', 6, 5, -1).mob('shulker', 1, 5, 6);
}

interface Bridge { from: [a: number, d: number]; way: Horizontal; long: number; h: number; pier: boolean }
/** A bridge: three to walk on between low walls, lights on posts, and arms that hold it at both ends. */
function drawBridge(b: Brush, g: Bridge): void {
  const [oa, od] = OUT[g.way], s = od ? 1 : 0, at = (i: number, u: number): [number, number] => [g.from[0] + oa * i + u * s, g.from[1] + od * i + u * (1 - s)];
  for (let i = 0; i < g.long; i++) {
    const end = Math.min(i, g.pier ? 99 : g.long - 1 - i);
    for (let u = -2; u <= 2; u++) {
      const [a, d] = at(i, u), edge = Math.abs(u) === 2;
      b.fill(a, g.h, d, a, g.h + 2, d, B.AIR).put(a, g.h - 1, d, edge ? PURPUR : (i + u) % 2 ? BRICKS : i % 4 === 0 && !u ? PURPUR : BRICKS);
      if (edge) b.put(a, g.h, d, i % 5 === 2 ? id('end_stone_brick_wall') : slab('purpur'));
      if (edge && i % 5 === 2) b.put(a, g.h + 1, d, rod('up'));
      if (end < 3) b.fill(a, g.h - 1 - (3 - end), d, a, g.h - 2, d, edge ? PURPUR : BRICKS);
    }
  }
}

/** A ship: `t` runs from stern to bow, `u` across; one stands on its deck at `h`. */
interface Ship { a: number; d: number; h: number; bow: Horizontal }
const SHIP = { back: -14, front: 15, half: 5, deep: 7, high: 20 };
function drawShip(b: Brush, s: Ship): void {
  const [oa, od] = OUT[s.bow], cross = od ? 1 : 0, at = (t: number, u: number): [number, number] => [s.a + oa * t + u * cross, s.d + od * t + u * (1 - cross)];
  const put = (t: number, h: number, u: number, p: number) => { const [a, d] = at(t, u); b.put(a, s.h + h, d, p); };
  const wide = (t: number, k: number): number => {
    const w = t > 5 ? 4 - Math.ceil((t - 5) * 4 / 9) : t < -10 ? 3 : 4; // the deck
    return t - 14 > -k || t + 14 < k - 1 ? -1 : k < 3 ? w : k < 5 ? w - 1 : w - 2;
  };
  for (let t = -14; t <= 14; t++) for (let k = 1; k <= 6; k++) {
    const w = wide(t, k);
    for (let u = -w; u <= w; u++) {
      const skin = k === 1 || k === 6 || Math.abs(u) === w || wide(t + 1, k) < Math.abs(u) || wide(t - 1, k) < Math.abs(u);
      put(t, -k, u, !skin ? B.AIR : k === 1 ? (Math.abs(u) === w ? PURPUR : BRICKS) : k === 3 ? BRICKS : PURPUR);
    }
  }
  // The rail, open where the pier meets it (to either side, so it fits any pier).
  for (let t = -14; t <= 14; t++) { const w = wide(t, 1); for (let u = -w; u <= w; u++) if ((Math.abs(u) === w || wide(t + 1, 1) < Math.abs(u)) && !(t >= -1 && t <= 1)) put(t, 0, u, t % 4 === 0 ? id('end_stone_brick_wall') : slab('purpur')); }
  // The cabin at the stern, with the brewer's corner.
  for (let t = -13; t <= -7; t++) for (let u = -3; u <= 3; u++) for (let h = 0; h <= 4; h++) {
    const wall = t === -13 || t === -7 || Math.abs(u) === 3;
    put(t, h, u, h === 4 ? BRICKS : !wall ? B.AIR : (t === -13 || t === -7) && Math.abs(u) === 3 ? PILLAR : h === 2 && (Math.abs(u) === 3 ? t % 2 === 0 : Math.abs(u) === 1 && t === -13) ? id('magenta_stained_glass') : PURPUR);
  }
  put(-7, 0, 0, B.AIR); put(-7, 1, 0, B.AIR);
  for (let t = -13; t <= -7; t++) for (const u of [-3, 3]) put(t, 5, u, slab('purpur'));
  for (let u = -2; u <= 2; u++) { put(-13, 5, u, slab('purpur')); put(-7, 5, u, slab('purpur')); }
  put(-13, 6, -3, rod('up')); put(-13, 6, 3, rod('up')); put(-10, 3, 0, rod('down')); put(-12, 0, 2, PURPUR); put(-12, 0, -2, id('crafting_table'));
  { const [a, d] = at(-12, 2), [x, y, z] = b.f.at(a, s.h + 1, d), drink = () => ({ item: 'blockbound:strong_healing_potion', count: 1 }); b.page.stand(x, y, z, [drink(), null, drink(), null, null]); }
  // The hold: down a ladder by the mast, and at its far end what it came for.
  const back = b.f.way(OPPOSITE[s.bow]), fore = b.f.way(s.bow);
  for (let k = 1; k <= 5; k++) { put(-4, -k, 0, B.FACING_OF[id('ladder')]![fore] ?? id('ladder')); put(-5, -k, 0, PILLAR); }
  for (const t of [-2, 2, 6]) put(t, -2, 0, rod('down'));
  const [ea, ed] = at(8, 0), shelf = b.f.at(ea, s.h - 4, ed);
  put(8, -5, 0, BRICKS); put(9, -4, 0, PURPUR); put(9, -5, 0, PURPUR); put(9, -3, 0, PURPUR);
  b.page.keep(...shelf, B.FACING_OF[id('warped_shelf')]?.[back] ?? id('warped_shelf'), { kind: 'shelf', items: [null, { item: 'blockbound:elytra', count: 1 }, null] });
  for (const u of [-1, 1]) { const [a, d] = at(7, u); b.chest(a, s.h - 5, d, OPPOSITE[s.bow], 'end_city_treasure', 5 + u); }
  for (const [t, h, u] of [[4, -5, 0], [0, -5, 1], [6, -2, 1]] as const) { const [a, d] = at(t, u); b.mob('shulker', a, s.h + h, d); }
  // The mast, a place to look out from, and the sail.
  for (let h = 0; h <= 17; h++) put(3, h, 0, h === 0 ? BRICKS : PILLAR);
  put(3, 18, 0, rod('up'));
  for (let t = 1; t <= 5; t++) for (let u = -2; u <= 2; u++) if (Math.abs(t - 3) + Math.abs(u) < 4 && (t !== 3 || u)) { put(t, 13, u, BRICKS); if (Math.max(Math.abs(t - 3), Math.abs(u)) === 2) put(t, 14, u, slab('purpur')); }
  for (let h = 3; h <= 11; h++) { const w = h === 3 || h === 11 ? 5 : 5 - (h === 7 ? 1 : 0), belly = h > 4 && h < 10 ? 1 : 0; for (let u = -w; u <= w; u++) if (h === 3 || h === 11) put(4, h, u, B.PURPUR_PILLAR[b.f.way(cross ? 'east' : 'north') === 'east' || b.f.way(cross ? 'east' : 'north') === 'west' ? 1 : 2]); else put(4 + belly, h, u, id(Math.abs(u) === 2 || h === 7 ? 'magenta_wool' : 'purple_wool')); }
  // The dragon at the bow looks ahead.
  put(13, 0, 0, PURPUR); put(14, 0, 0, PURPUR); put(14, 1, 0, slab('purpur'));
  put(15, 0, 0, B.stBlock({ kind: 'skull', skull: 'dragon', on: 'wall', turn: BANNER_TURN[fore] }));
}

function city(s: Start): Plan | null {
  const { r, land } = s, front = SIDES[r.nextInt(4)];
  let lo = Infinity, hi = 0;
  for (let z = -HALL; z <= HALL; z += 4) for (let x = -HALL; x <= HALL; x += 4) { const y = land.surface(s.x + x, s.z + z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  // Not at the brink, where it would stand on air.
  if (lo < 50 || hi < 58 || hi - lo > 14) return null;
  const f = new Frame(s.x, hi + 1, s.z, front), towers: Tower[] = [], bridges: { g: Bridge; box: Box }[] = [], taken: Box[] = [];
  let ship: { s: Ship; box: Box } | null = null;
  const boxes = (t: Tower): Box[] => { const top = topOf(t), n = t.hangs ? SHAFT : HALL + 2; return [f.box(t.a - n, t.hangs ? t.h - 5 : -26, t.d - n, t.a + n, t.hangs ? top : 10, t.d + n), f.box(t.a - SHAFT, t.h, t.d - SHAFT, t.a + SHAFT, top, t.d + SHAFT), f.box(t.a - CAP - 1, top - 3, t.d - CAP - 1, t.a + CAP + 1, top + 10, t.d + CAP + 1)]; };
  const wide = (b: Box): Box => ({ x0: b.x0 - 1, y0: b.y0 - 1, z0: b.z0 - 1, x1: b.x1 + 1, y1: b.y1 + 1, z1: b.z1 + 1 });
  const free = (bs: Box[], but: Box[]) => bs.every((b) => !taken.some((o) => !but.includes(o) && meets(o, wide(b))));
  const span = (t: Tower, side: Horizontal, h: number, long: number, pier: boolean): { g: Bridge; box: Box } => {
    const [oa, od] = OUT[side], a = t.a + oa * (SHAFT + 1), d = t.d + od * (SHAFT + 1), ea = a + oa * (long - 1), ed = d + od * (long - 1), s2 = od ? 2 : 0, t2 = od ? 0 : 2;
    return { g: { from: [a, d], way: side, long, h, pier }, box: f.box(Math.min(a, ea) - s2, h - 4, Math.min(d, ed) - t2, Math.max(a, ea) + s2, h + 3, Math.max(d, ed) + t2) };
  };
  const own = new Map<Tower, Box[]>();
  const add = (t: Tower) => { const b = boxes(t); own.set(t, b); taken.push(...b); towers.push(t); };
  /** Heights at which a side can have a gate: over the hall, and under the room on top. */
  const gatesOf = (t: Tower, side: Horizontal): number[] => { const out: number[] = []; for (let h = t.h + LEVEL[side]; h + 4 < topOf(t) - 3; h += TURN) if (t.hangs || h > 12) out.push(h); return out; };

  add({ a: 0, d: 0, h: 0, turns: 4 + r.nextInt(3), room: 'treasure', hangs: false, gates: [], salt: 0 });
  const grow = (t: Tower, left: number) => {
    const ways = SIDES.map((w) => ({ w, k: r.next() })).sort((p, q) => p.k - q.k).map((v) => v.w), want = t.hangs ? r.nextInt(2) : 2 + r.nextInt(2);
    let made = 0;
    for (const side of ways) {
      if (made >= want) break;
      const hs = gatesOf(t, side);
      if (!hs.length || t.gates.some((g) => g.side === side)) continue;
      const h = hs[r.nextInt(hs.length)], long = 11 + r.nextInt(8), into = OPPOSITE[side], m = r.nextInt(2), [oa, od] = OUT[side], step = SHAFT * 2 + 1 + long;
      const n: Tower = { a: t.a + oa * step, d: t.d + od * step, h: h - LEVEL[into] - TURN * m, turns: m + (into === 'south' ? 1 : 2) + r.nextInt(2), room: (['treasure', 'hall', 'garden', 'hall'] as const)[r.nextInt(4)], hangs: true, gates: [{ side: into, h }], salt: towers.length };
      const g = span(t, side, h, long, false);
      if (n.h < 6 || !free([...boxes(n), g.box], own.get(t)!)) continue;
      t.gates.push({ side, h });
      bridges.push(g); taken.push(g.box); add(n); own.get(n)!.push(g.box);
      made++;
      if (left > 0) grow(n, left - 1);
    }
  };
  grow(towers[0], 1);
  if (r.nextInt(2)) {
    search: for (const t of [...towers].reverse()) for (const side of SIDES) {
      if (t.gates.some((g) => g.side === side)) continue;
      for (const h of gatesOf(t, side).reverse()) {
        const long = 9, g = span(t, side, h, long, true), [oa, od] = OUT[side], bow = od ? (r.nextInt(2) ? 'east' : 'west') : r.nextInt(2) ? 'north' : 'south';
        const sh: Ship = { a: t.a + oa * (SHAFT + long + 5), d: t.d + od * (SHAFT + long + 5), h, bow }, [ba, bd] = OUT[bow];
        const box = f.box(Math.min(sh.a + ba * SHIP.back, sh.a + ba * SHIP.front) - (ba ? 0 : SHIP.half), h - SHIP.deep, Math.min(sh.d + bd * SHIP.back, sh.d + bd * SHIP.front) - (bd ? 0 : SHIP.half),
          Math.max(sh.a + ba * SHIP.back, sh.a + ba * SHIP.front) + (ba ? 0 : SHIP.half), h + SHIP.high, Math.max(sh.d + bd * SHIP.back, sh.d + bd * SHIP.front) + (bd ? 0 : SHIP.half));
        // (The ship lies against its pier; to all else it keeps its distance.)
        if (h < 14 || !free([g.box, box], own.get(t)!) || own.get(t)!.some((o) => meets(o, box))) continue;
        t.gates.push({ side, h }); bridges.push(g); ship = { s: sh, box };
        break search;
      }
    }
  }
  const parts: Part[] = [];
  const [main] = towers, all = (bs: Box[]): Box => bs.reduce((p, q) => ({ x0: Math.min(p.x0, q.x0), y0: Math.min(p.y0, q.y0), z0: Math.min(p.z0, q.z0), x1: Math.max(p.x1, q.x1), y1: Math.max(p.y1, q.y1), z1: Math.max(p.z1, q.z1) }));
  parts.push(draws(f, wide(boxes(main)[0]), (b) => drawHall(b)));
  for (const { g, box } of bridges) parts.push(draws(f, box, (b) => drawBridge(b, g)));
  for (const t of towers) parts.push(draws(f, wide(all(boxes(t).slice(t.hangs ? 0 : 1))), (b) => drawTower(b, t)));
  if (ship) { const sh = ship as { s: Ship; box: Box }; parts.push(draws(f, sh.box, (b) => drawShip(b, sh.s))); }
  return { parts, variant: ship ? 'ship' : 'city', heart: [s.x, hi + 1, s.z] };
}

export const END_CITY: Kind = { name: 'end_city', spacing: 20, separation: 11, salt: 10387313, triangular: true, biomes: /^end_(highlands|midlands)$/, reach: 112, lay: city };
