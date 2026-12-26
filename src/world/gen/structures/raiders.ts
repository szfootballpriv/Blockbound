import * as B from '../../blocks';
import type { Horizontal } from '../../blocks';
import type { Kind, Part, Plan, Start } from './index';
import { BIO_NAME, lieOf, mixed, settleGround, turnAt } from './ground';
import { Random } from '../random';
import { block, Brush, Frame, type Box, type Page, type Paint } from './page';

/** Where the raiders live: watchtowers in the open land, and mansions deep in the dark forests. */

const id = block;
const slab = (base: string, half: 'bottom' | 'top' = 'bottom'): number => B.shapeBlock({ kind: 'slab', base, half });
const wide = (b: Box, n: number): Box => ({ ...b, x0: b.x0 - n, z0: b.z0 - n, x1: b.x1 + n, z1: b.z1 + n });

// --- Pillager outpost ------------------------------------------------------------------------------

function tower(b: Brush, page: Page): void {
  const L = id('dark_oak_log'), P = B.DARK_OAK_PLANKS, C = mixed(page, 21, [B.MOSSY_COBBLESTONE, 0.35], B.COBBLESTONE), BP = id('birch_planks'), F = id('dark_oak_fence'), W = id('cobblestone_wall'), st = (w: Horizontal, half: 'bottom' | 'top' = 'bottom') => b.stairs('dark_oak', w, half);
  for (let a = -4; a <= 4; a++) for (let d = 1; d <= 9; d++) b.pillar(a, -1, d, C, 12);
  b.fill(-4, 0, 1, 4, 0, 9, C).fill(-3, 1, 2, 3, 18, 8, B.AIR);
  for (const a of [-4, 4]) for (const d of [1, 9]) b.fill(a, 1, d, a, 20, d, L);
  // Stone below, with a gate on two sides; timber above.
  b.walls(-4, 1, 1, 4, 4, 9, C);
  for (const a of [-4, 4]) for (const d of [1, 9]) b.fill(a, 1, d, a, 4, d, L);
  b.fill(-1, 1, 1, 1, 3, 1, B.AIR).fill(-1, 1, 9, 1, 3, 9, B.AIR).put(-1, 3, 1, st('west', 'top')).put(1, 3, 1, st('east', 'top')).put(-1, 3, 9, st('west', 'top')).put(1, 3, 9, st('east', 'top')).fill(-4, 3, 4, -4, 3, 6, W).fill(4, 3, 4, 4, 3, 6, W);
  b.fill(-1, 0, 0, 1, 0, 0, b.stairs('cobblestone', 'north')).fill(-1, 0, 10, 1, 0, 10, b.stairs('cobblestone', 'south'));
  for (const h of [5, 10, 15]) {
    b.fill(-4, h, 1, 4, h, 9, BP).fill(-3, h, 1, 3, h, 1, id('dark_oak_log_x')).fill(-3, h, 9, 3, h, 9, id('dark_oak_log_x'));
    for (const a of [-4, 4]) b.fill(a, h, 2, a, h, 8, b.f.way('north') === 'north' || b.f.way('north') === 'south' ? id('dark_oak_log_z') : id('dark_oak_log_x'));
    if (b.f.way('north') === 'east' || b.f.way('north') === 'west') { b.fill(-3, h, 1, 3, h, 1, id('dark_oak_log_z')).fill(-3, h, 9, 3, h, 9, id('dark_oak_log_z')); }
    for (const a of [-4, 4]) for (const d of [1, 9]) b.put(a, h, d, L);
  }
  // First storey: boards with slits. Second: open, with a rail.
  b.walls(-4, 6, 1, 4, 9, 9, P);
  for (const a of [-4, 4]) for (const d of [1, 9]) b.fill(a, 6, d, a, 9, d, L);
  for (const a of [-2, 0, 2]) b.put(a, 7, 1, B.AIR).put(a, 7, 9, B.AIR).put(a, 8, 1, slab('dark_oak', 'top')).put(a, 8, 9, slab('dark_oak', 'top'));
  for (const d of [3, 5, 7]) b.put(-4, 7, d, B.AIR).put(4, 7, d, B.AIR);
  b.fill(-3, 11, 1, 3, 11, 1, F).fill(-3, 11, 9, 3, 11, 9, F).fill(-4, 11, 2, -4, 11, 8, F).fill(4, 11, 2, 4, 11, 8, F).fill(-3, 14, 1, 3, 14, 1, st('south', 'top')).fill(-3, 14, 9, 3, 14, 9, st('north', 'top'));
  b.fill(-1, 11, 1, 1, 13, 1, P).put(0, 12, 1, B.AIR).fill(-1, 11, 9, 1, 13, 9, P).put(0, 12, 9, B.AIR);
  // The platform, wider than the tower, under a roof.
  b.fill(-5, 15, 0, 5, 15, 0, st('north', 'top')).fill(-5, 15, 10, 5, 15, 10, st('south', 'top')).fill(-5, 15, 1, -5, 15, 9, st('east', 'top')).fill(5, 15, 1, 5, 15, 9, st('west', 'top'));
  b.walls(-5, 16, 0, 5, 16, 10, F);
  for (const a of [-5, 5]) for (const d of [0, 10]) b.fill(a, 15, d, a, 16, d, L).put(a, 17, d, B.TORCH);
  for (let i = 0; i <= 5; i++) { b.fill(-5 + i, 20 + (i >> 1), i, 5 - i, 20 + (i >> 1), 10 - i, i & 1 ? P : slab('dark_oak')); if (i < 5) b.fill(-4 + i, 20 + (i >> 1), 1 + i, 4 - i, 20 + (i >> 1), 9 - i, B.AIR); }
  b.fill(-4, 19, 1, 4, 19, 1, F).fill(-4, 19, 9, 4, 19, 9, F).fill(-4, 19, 1, -4, 19, 9, F).fill(4, 19, 1, 4, 19, 9, F);
  for (const a of [-4, 4]) for (const d of [1, 9]) b.fill(a, 16, d, a, 20, d, L);
  b.put(0, 22, 5, L).fill(0, 20, 5, 0, 21, 5, id('iron_chain')).put(0, 19, 5, id('lantern_hanging'));
  // The way up: a ladder in the corner.
  b.fill(3, 1, 8, 3, 15, 8, b.facing('ladder', 'south'));
  for (let h = 1; h <= 14; h++) if (h > 10 || h === 5) b.put(3, h, 9, h === 10 ? L : P);
  // What they have gathered.
  b.chest(0, 16, 8, 'south', 'pillager_outpost').put(-2, 16, 8, id('barrel')).put(-3, 16, 8, id('hay_block')).put(-3, 16, 7, id('barrel')).put(-3, 17, 8, id('potted_dead_bush'));
  b.put(-3, 6, 8, B.CRAFTING_TABLE).put(-2, 6, 8, id('fletching_table')).put(-3, 6, 7, id('barrel')).put(-3, 6, 2, id('hay_block')).put(-3, 1, 8, id('hay_block')).put(-2, 1, 8, id('hay_block')).put(-3, 2, 8, id('carved_pumpkin')).torch(2, 3, 8, 'south').torch(-2, 8, 8, 'south').put(-3, 11, 8, id('target'));
  const flag = b.f.way('south'), back = b.f.way('north');
  for (const h of [13, 9]) { b.put(-3, h, 0, wallBanner('gray', flag)).put(3, h, 0, wallBanner('gray', flag)); b.put(0, h, 10, wallBanner('gray', back)); }
  for (let i = 0; i < 3; i++) b.mob('pillager', -1 + i, 16, 5);
  b.mob('pillager', 0, 6, 5).mob('pillager', 1, 1, 5);
}
const wallBanner = (colour: string, way: Horizontal): number => block(`${colour}_wall_banner_${way}`);

/** What stands about the tower. */
type Yard = (b: Brush, page: Page) => void;
const YARDS: { w: number; d: number; name: string; draw: Yard }[] = [
  { name: 'cage', w: 7, d: 7, draw: (b) => {
    const L = id('dark_oak_log'), F = id('dark_oak_fence');
    b.fill(-3, 0, 0, 3, 0, 6, id('dark_oak_planks')).walls(-3, 1, 0, 3, 3, 6, F).fill(-3, 4, 0, 3, 4, 6, slab('dark_oak')).fill(-2, 1, 1, 2, 3, 5, B.AIR);
    for (const a of [-3, 3]) for (const d of [0, 6]) b.fill(a, 1, d, a, 4, d, L);
    // An iron golem, or three allays (vanilla feature_cage1 and feature_cage_with_allays). (Asked of the place, so nothing else about a post is otherwise than it was.)
    if (b.seedAt(...b.f.at(0, 1, 3), 0xa11) % 2) b.mob('iron_golem', 0, 1, 3);
    else for (const a of [-1, 0, 1]) b.mob('allay', a, 1, 3);
  } },
  { name: 'tent', w: 5, d: 6, draw: (b) => {
    for (let d = 0; d < 6; d++) for (let i = 0; i < 3; i++) b.put(-2 + i, 1 + i, d, id('white_wool')).put(2 - i, 1 + i, d, id(d % 5 ? 'white_wool' : 'light_gray_wool'));
    b.fill(-1, 1, 0, 1, 1, 5, B.AIR).fill(0, 2, 0, 0, 2, 5, B.AIR).put(0, 1, 4, id('hay_block')).put(1, 1, 4, id('barrel')).put(-1, 1, 3, B.CRAFTING_TABLE).put(0, 2, 5, id('dark_oak_fence')).put(0, 1, 5, id('dark_oak_fence'));
  } },
  { name: 'logs', w: 5, d: 5, draw: (b) => { const x = b.f.way('north') === 'north' || b.f.way('north') === 'south', l = id(`dark_oak_log_${x ? 'z' : 'x'}`); b.fill(-2, 1, 0, 1, 1, 4, l).fill(-1, 2, 0, 0, 2, 4, l).fill(-1, 3, 1, -1, 3, 3, l).put(2, 1, 2, id('dark_oak_log')).put(2, 2, 2, B.TORCH); } },
  { name: 'range', w: 5, d: 11, draw: (b) => { for (const a of [-2, 2]) b.put(a, 1, 9, id('hay_block')).put(a, 2, 9, id('target')).put(a, 3, 9, id('carved_pumpkin')); b.put(0, 1, 10, id('dark_oak_fence')).put(0, 2, 10, id('dark_oak_fence')).put(0, 3, 10, id('target')).fill(-2, 1, 0, 2, 1, 0, id('dark_oak_fence')).put(0, 1, 0, B.AIR).put(-2, 1, 1, id('barrel')); } },
  { name: 'fire', w: 7, d: 7, draw: (b) => { b.put(0, 0, 3, id('hay_block')).put(0, 1, 3, id('campfire')); for (const [a, d, w] of [[-2, 3, 'east'], [2, 3, 'west'], [0, 1, 'north'], [0, 5, 'south']] as [number, number, Horizontal][]) b.put(a, 1, d, b.stairs('dark_oak', w === 'east' ? 'west' : w === 'west' ? 'east' : w === 'north' ? 'south' : 'north')); b.mob('pillager', -1, 1, 1); } },
];
function outpost(s: Start): Plan | null {
  const front = turnAt(s.r.nextInt(4)), flat = new Frame(s.x, 0, s.z, front), foot = flat.box(-4, 0, 1, 4, 0, 9), lie = lieOf(s.land, foot);
  if (lie.wet || lie.lake || lie.hi - lie.lo > 8 || lie.lo < 62) return null;
  const f = new Frame(s.x, lie.mid, s.z, front), box = f.box(-5, -8, 0, 5, 25, 10);
  const parts: Part[] = [{ box: wide(box, 3), draw: (page) => { settleGround(page, foot, lie.mid, 4); tower(new Brush(page, f), page); } }];
  const turn = s.r.next() * 6.28, kinds = [...YARDS].sort((a, b) => (s.seed ^ a.name.length * 7919) % 97 - (s.seed ^ b.name.length * 7919) % 97);
  kinds.forEach((k, i) => {
    if (i > 0 && s.r.next() < 0.2) return;
    const t = turn + i * 6.28 / 5 + s.r.next() * 0.5, far = 17 + s.r.nextInt(8), x = s.x + Math.round(Math.cos(t) * far), z = s.z + 5 + Math.round(Math.sin(t) * far), face = turnAt(s.r.nextInt(4)), g = new Frame(x, 0, z, face), at = g.box(-(k.w >> 1), 0, 0, k.w >> 1, 0, k.d - 1), lay = lieOf(s.land, at, 2);
    if (lay.wet || lay.lake || lay.hi - lay.lo > 4) return;
    const h = new Frame(x, lay.mid, z, face);
    parts.push({ box: { ...wide(at, 2), y0: lay.lo - 2, y1: lay.hi + 6 }, draw: (page) => { settleGround(page, at, lay.mid, 2, 3); k.draw(new Brush(page, h), page); }, loose: true });
  });
  return { parts, clear: parts.map((p) => wide(p.box, 1)), heart: [s.x, lie.mid + 1, s.z] };
}

// --- Woodland mansion ------------------------------------------------------------------------------

const CELL = 8, WIDE = 7, DEEP = 5, STOREY = 6;
interface Room { name: string; draw(r: Hall): void }
/** One room: a and d from its left front corner, 1 to 7 inside its walls. `door`: the way its door is in. */
interface Hall { b: Brush; page: Page; a: number; h: number; d: number; r: Random; door: Horizontal; floor: number }
const at = (r: Hall, a: number, d: number): [number, number] => (r.door === 'south' ? [r.a + a, r.d + d] : [r.a + 8 - a, r.d + 8 - d]);
const put = (r: Hall, a: number, h: number, d: number, p: Paint): void => { const [x, z] = at(r, a, d); r.b.put(x, r.h + h, z, p); };
const box = (r: Hall, a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, p: Paint): void => { const [x, z] = at(r, a0, d0), [u, v] = at(r, a1, d1); r.b.fill(x, r.h + h0, z, u, r.h + h1, v, p); };
const way = (r: Hall, w: Horizontal): Horizontal => (r.door === 'south' ? w : ({ north: 'south', south: 'north', east: 'west', west: 'east' } as const)[w]);
const chest = (r: Hall, a: number, h: number, d: number, w: Horizontal): void => { const [x, z] = at(r, a, d); r.b.chest(x, r.h + h, z, way(r, w), 'woodland_mansion', r.floor); };
const mob = (r: Hall, type: string, a: number, d: number): void => { const [x, z] = at(r, a, d); r.b.mob(type, x, r.h + 1, z); };
const st = (r: Hall, base: string, w: Horizontal, half: 'bottom' | 'top' = 'bottom'): number => r.b.stairs(base, way(r, w), half);
/** Each room has its door in the middle of its front wall and its back to d 7. */
const ROOMS: Room[] = [
  { name: 'bedroom', draw: (r) => { box(r, 1, 1, 1, 7, 1, 7, id('red_carpet')); for (const a of [2, 6]) { const [x, z] = at(r, a, 6); r.b.bed(x, r.h + 1, z, way(r, 'north')); put(r, a === 2 ? 1 : 7, 1, 7, id('bookshelf')); put(r, a === 2 ? 1 : 7, 2, 7, id('candle')); } put(r, 4, 1, 7, id('bookshelf')); put(r, 4, 2, 7, id('potted_allium')); chest(r, 7, 1, 4, 'west'); mob(r, 'vindicator', 4, 4); } },
  { name: 'library', draw: (r) => { for (const d of [3, 5, 7]) box(r, 1, 1, d, 3, 3, d, id('bookshelf')), box(r, 5, 1, d, 7, 3, d, id('bookshelf')); box(r, 4, 1, 1, 4, 1, 7, id('green_carpet')); put(r, 4, 1, 7, id('lectern')); chest(r, 1, 1, 4, 'east'); } },
  { name: 'dining', draw: (r) => { box(r, 2, 1, 3, 6, 1, 5, id('dark_oak_fence')); box(r, 2, 2, 3, 6, 2, 5, slab('dark_oak')); for (const a of [2, 4, 6]) { put(r, a, 1, 2, st(r, 'dark_oak', 'south')); put(r, a, 1, 6, st(r, 'dark_oak', 'north')); } put(r, 3, 3, 4, id('candle')); put(r, 5, 3, 4, id('potted_red_tulip')); box(r, 1, 1, 7, 7, 1, 7, id('dark_oak_planks')); put(r, 2, 2, 7, id('smoker')); put(r, 6, 2, 7, id('barrel')); mob(r, 'vindicator', 7, 1); } },
  { name: 'council', draw: (r) => { box(r, 1, 1, 1, 7, 1, 7, id('gray_carpet')); box(r, 3, 1, 3, 5, 1, 5, id('dark_oak_planks')); put(r, 4, 2, 4, id('lantern')); put(r, 4, 1, 7, st(r, 'dark_oak', 'north')); for (const d of [3, 5]) { put(r, 1, 1, d, st(r, 'dark_oak', 'west')); put(r, 7, 1, d, st(r, 'dark_oak', 'east')); } mob(r, 'evoker', 4, 6); mob(r, 'vindicator', 2, 2); } },
  { name: 'store', draw: (r) => { for (const [a, d, n] of [[1, 7, 3], [2, 7, 2], [7, 7, 3], [7, 6, 1], [1, 6, 1], [7, 2, 2], [6, 7, 1]]) box(r, a, 1, d, a, n, d, id(a === 1 ? 'hay_block' : 'barrel')); box(r, 3, 1, 4, 5, 1, 5, id('dark_oak_log')); put(r, 4, 2, 4, id('pumpkin')); chest(r, 4, 1, 7, 'south'); put(r, 1, 3, 1, B.COBWEB); } },
  { name: 'smithy', draw: (r) => { box(r, 1, 0, 5, 7, 0, 7, id('polished_andesite')); put(r, 2, 1, 7, id('blast_furnace')); put(r, 3, 1, 7, id('furnace')); put(r, 5, 1, 6, id('anvil')); put(r, 6, 1, 7, id('smithing_table')); put(r, 7, 1, 7, id('grindstone')); put(r, 1, 1, 6, id('cauldron')); chest(r, 7, 1, 3, 'west'); mob(r, 'vindicator', 3, 3); } },
  { name: 'greenhouse', draw: (r) => { box(r, 1, 0, 3, 3, 0, 7, B.GRASS_BLOCK); box(r, 5, 0, 3, 7, 0, 7, B.GRASS_BLOCK); for (const [a, d, p] of [[1, 3, 'poppy'], [2, 5, 'allium'], [3, 7, 'dark_oak_sapling'], [1, 6, 'azure_bluet'], [5, 4, 'red_tulip'], [7, 3, 'fern'], [6, 6, 'cornflower'], [7, 7, 'birch_sapling'], [5, 7, 'brown_mushroom']] as [number, number, string][]) put(r, a, 1, d, id(p)); for (const d of [3, 5, 7]) put(r, 4, 1, d, id('potted_oxeye_daisy')); put(r, 4, 4, 5, id('lantern_hanging')); } },
  { name: 'cage', draw: (r) => { box(r, 2, 1, 3, 6, 4, 7, id('iron_bars')); box(r, 3, 1, 4, 5, 4, 6, B.AIR); put(r, 4, 1, 3, id('iron_bars')); put(r, 1, 1, 7, id('hay_block')); for (const a of [3, 4, 5]) mob(r, 'allay', a, 5); mob(r, 'vindicator', 1, 2); } },
  { name: 'trophies', draw: (r) => { box(r, 1, 1, 7, 7, 1, 7, id('polished_andesite')); put(r, 2, 2, 7, id('skeleton_skull')); put(r, 4, 2, 7, id('carved_pumpkin')); put(r, 6, 2, 7, id('skeleton_skull')); put(r, 1, 1, 4, id('decorated_pot')); put(r, 7, 1, 4, id('decorated_pot')); box(r, 3, 1, 2, 5, 1, 6, id('purple_carpet')); chest(r, 4, 1, 7, 'south'); mob(r, 'evoker', 4, 4); } },
  { name: 'studio', draw: (r) => { for (const [i, c] of ['white', 'orange', 'yellow', 'lime', 'light_blue', 'blue', 'purple'].entries()) box(r, 1 + i, 1, 7, 1 + i, 1 + (i * 3) % 4, 7, id(`${c}_wool`)); put(r, 2, 1, 4, id('loom')); put(r, 6, 1, 4, id('loom')); box(r, 3, 1, 2, 5, 1, 4, id('cyan_carpet')); chest(r, 1, 1, 2, 'east'); } },
  { name: 'webs', draw: (r) => { r.b.spawner(...((): [number, number, number] => { const [x, z] = at(r, 4, 5); return [x, r.h + 1, z]; })(), 'spider'); for (let i = 0; i < 14; i++) put(r, 1 + r.r.nextInt(7), 1 + r.r.nextInt(4), 2 + r.r.nextInt(6), (x, y, z) => (r.page.get(x, y, z) === B.AIR ? B.COBWEB : -1)); chest(r, 7, 1, 7, 'south'); } },
  { name: 'altar', draw: (r) => { box(r, 2, 1, 5, 6, 1, 7, id('polished_blackstone_bricks')); box(r, 3, 1, 4, 5, 1, 4, st(r, 'polished_blackstone_brick', 'north')); put(r, 4, 2, 7, B.OBSIDIAN); box(r, 4, 3, 7, 4, 3, 7, id('soul_lantern')); put(r, 2, 2, 7, id('candle')); put(r, 6, 2, 7, id('candle')); mob(r, 'evoker', 4, 3); } },
];
/** Rooms nobody can walk into: found by who breaks a wall that sounds hollow, or looks for a gap between two others. */
const SECRET: Room[] = [
  { name: 'hoard', draw: (r) => { box(r, 3, 1, 4, 5, 3, 6, B.OBSIDIAN); box(r, 4, 1, 5, 4, 3, 5, B.LAVA); put(r, 4, 2, 5, id('diamond_block')); chest(r, 1, 1, 7, 'south'); chest(r, 7, 1, 7, 'south'); } },
  { name: 'attic', draw: (r) => { for (let i = 0; i < 9; i++) put(r, 1 + r.r.nextInt(7), 1 + r.r.nextInt(3), 1 + r.r.nextInt(7), B.COBWEB); chest(r, 4, 1, 7, 'south'); put(r, 3, 1, 7, id('bookshelf')); put(r, 5, 1, 7, id('bookshelf')); put(r, 1, 1, 1, id('jukebox')); put(r, 7, 1, 1, id('decorated_pot')); } },
];

/** Which room is in each cell of a floor; the middle row is the passage. */
interface Layout { rooms: (Room | null)[]; secret: number; stairs: number }
function mansion(s: Start): Plan | null {
  const front = turnAt(s.r.nextInt(4)), w = WIDE * CELL + 1, d = DEEP * CELL + 1, a0 = -(w >> 1), flat = new Frame(s.x, 0, s.z, front), foot = flat.box(a0, 0, 0, a0 + w - 1, 0, d - 1), lie = lieOf(s.land, foot, 6);
  // (The land of version 6 has narrower woods and steeper ground: there Java's rule holds, the wood in the middle and dry land under it.)
  if (lie.wet || lie.hi - lie.lo > (s.land.below ? 24 : 18) || lie.lo < 62 || !s.land.below && ([[foot.x0, foot.z0], [foot.x1, foot.z0], [foot.x0, foot.z1], [foot.x1, foot.z1]] as const).some(([x, z]) => BIO_NAME(s.land.biome(x, z)) !== 'dark_forest')) return null;
  const y = lie.mid + 1, f = new Frame(s.x, y, s.z, front, s.r.next() < 0.5), floors: Layout[] = [], bag: Room[] = [];
  const next = (): Room => { if (!bag.length) { bag.push(...ROOMS); for (let i = bag.length - 1; i > 0; i--) { const j = s.r.nextInt(i + 1); [bag[i], bag[j]] = [bag[j], bag[i]]; } } return bag.pop()!; };
  for (let n = 0; n < 3; n++) {
    const rooms: (Room | null)[] = [];
    // Rows 0-1 and 3-4 of cells; row 2 is the passage. The stairs go up at one end, then at the other.
    for (let row = 0; row < 4; row++) for (let c = 0; c < WIDE; c++) rooms.push(next());
    floors.push({ rooms, secret: s.r.nextInt(WIDE - 2) + 1, stairs: n & 1 ? 0 : WIDE - 1 });
  }
  const whole = f.box(a0 - 1, -14, -5, a0 + w, STOREY * 3 + 12, d);
  const parts: Part[] = [{ box: whole, draw: (page) => {
    settleGround(page, foot, y - 1, 3);
    const b = new Brush(page, f), P = B.DARK_OAK_PLANKS, L = id('dark_oak_log'), C = mixed(page, 22, [B.MOSSY_COBBLESTONE, 0.2], B.COBBLESTONE), DS = (v: Horizontal, half: 'bottom' | 'top' = 'bottom') => b.stairs('dark_oak', v, half), a1 = a0 + w - 1, top = STOREY * 3;
    page.columns(foot, (x, z) => { const [a, , e] = f.into(x, 0, z); b.pillar(a, -1, e, C, 16); });
    b.fill(a0, 0, 0, a1, 0, d - 1, C).fill(a0 + 1, 1, 1, a1 - 1, top, d - 2, B.AIR);
    for (let n = 0; n < 3; n++) {
      const h = n * STOREY, plan = floors[n];
      if (n) b.fill(a0, h, 0, a1, h, d - 1, n === 1 ? id('birch_planks') : P); else b.fill(a0 + 1, 0, 1, a1 - 1, 0, d - 2, P);
      b.walls(a0, h + 1, 0, a1, h + STOREY, d - 1, P);
      // Posts and beams outside, windows between them.
      for (let c = 0; c <= WIDE; c++) for (const e of [0, d - 1]) b.fill(a0 + c * CELL, h + 1, e, a0 + c * CELL, h + STOREY, e, L);
      for (let c = 0; c <= DEEP; c++) for (const a of [a0, a1]) b.fill(a, h + 1, c * CELL, a, h + STOREY, c * CELL, L);
      if (n) { b.fill(a0, h, 0, a1, h, 0, C).fill(a0, h, d - 1, a1, h, d - 1, C).fill(a0, h, 0, a0, h, d - 1, C).fill(a1, h, 0, a1, h, d - 1, C); }
      for (let c = 0; c < WIDE; c++) for (const e of [0, d - 1]) if (!(n === 0 && e === 0 && c === WIDE >> 1)) b.fill(a0 + c * CELL + 3, h + 2, e, a0 + c * CELL + 5, h + 4, e, id('glass_pane')).fill(a0 + c * CELL + 3, h + 5, e, a0 + c * CELL + 5, h + 5, e, DS(e ? 'south' : 'north', 'top'));
      for (let c = 0; c < DEEP; c++) for (const a of [a0, a1]) b.fill(a, h + 2, c * CELL + 3, a, h + 4, c * CELL + 5, id('glass_pane'));
      // Walls between the rooms, the passage with its carpet and lamps.
      for (let c = 1; c < WIDE; c++) b.fill(a0 + c * CELL, h + 1, 1, a0 + c * CELL, h + STOREY - 1, 15, P).fill(a0 + c * CELL, h + 1, 25, a0 + c * CELL, h + STOREY - 1, d - 2, P);
      for (const e of [8, 16, 24, 32]) b.fill(a0 + 1, h + 1, e, a1 - 1, h + STOREY - 1, e, P);
      for (let c = 0; c < WIDE; c++) for (const e of [16, 24]) b.fill(a0 + c * CELL, h + 1, e, a0 + c * CELL, h + STOREY - 1, e, L);
      b.fill(a0 + 2, h + 1, 19, a1 - 2, h + 1, 21, id(['red_carpet', 'gray_carpet', 'purple_carpet'][n]));
      for (let c = 0; c < WIDE; c++) b.put(a0 + c * CELL + 4, h + STOREY - 1, 20, id('lantern_hanging'));
      for (let row = 0; row < 4; row++) for (let c = 0; c < WIDE; c++) {
        const e = [0, 8, 24, 32][row], a = a0 + c * CELL, inner = row === 1 || row === 2, door: Horizontal = row < 2 ? 'north' : 'south', wallAt = row < 2 ? e + 8 : e;
        if ((n === 0 && c === WIDE >> 1 && row < 2) || (row === 1 && c === plan.stairs) || (n && row === 1 && c === floors[n - 1].stairs)) continue;
        const secret = row === 0 && c === plan.secret, room = secret ? SECRET[n % 2] : plan.rooms[row * WIDE + c]!;
        const where = f.box(a, h, e, a + 8, h + STOREY, e + 8);
        if (where.x0 > page.x0 + 15 || where.x1 < page.x0 || where.z0 > page.z0 + 15 || where.z1 < page.z0) continue;
        if (!secret) b.door(a + 4, h + 1, wallAt, 'dark_oak', door === 'south' ? 'north' : 'south');
        if (secret) b.fill(a + 3, h + 2, 0, a + 5, h + 5, 0, P);
        b.put(a + 4, h + STOREY - 1, e + 4, inner ? id('lantern_hanging') : B.AIR);
        if (!inner && !secret) b.torch(a + 1, h + 3, e + 4, 'east').torch(a + 7, h + 3, e + 4, 'west');
        room.draw({ b, page, a, h, d: e, r: new Random(s.seed + n * 100 + row * 10 + c), door, floor: n });
      }
      // The stairs: two flights in their own room, open to the passage.
      if (n < 2) {
        const a = a0 + plan.stairs * CELL;
        b.fill(a + 1, h + 1, 16, a + 7, h + 4, 16, B.AIR).fill(a + 1, h + 1, 9, a + 7, h + STOREY + 4, 15, B.AIR);
        for (let i = 0; i < STOREY; i++) b.fill(a + 1, h + 1 + i, 15 - i, a + 3, h + 1 + i, 15 - i, DS('north')).fill(a + 1, h + 1, 15 - i, a + 3, h + i, 15 - i, P);
        b.fill(a + 1, h + STOREY, 9, a + 7, h + STOREY, 9, P).fill(a + 5, h + STOREY, 9, a + 7, h + STOREY, 15, P).fill(a + 4, h + STOREY + 1, 10, a + 4, h + STOREY + 1, 15, id('dark_oak_fence')).fill(a + 5, h + STOREY + 1, 16, a + 7, h + STOREY + 3, 16, B.AIR);
        b.fill(a + 1, h + STOREY + 1, 16, a + 4, h + STOREY + 4, 16, P);
      }
      b.mob('vindicator', -6, h + 1, 20).mob('vindicator', 7, h + 1, 20);
      if (n) b.mob('evoker', 0, h + 1, 21);
    }
    // The hall behind the gate, two cells deep.
    b.fill(-3, 1, 1, 3, 5, 15, B.AIR).fill(-1, 1, 16, 1, 4, 16, B.AIR).fill(-1, 1, 0, 1, 4, 0, B.AIR).put(-1, 4, 0, DS('west', 'top')).put(1, 4, 0, DS('east', 'top')).fill(-1, 1, 1, 1, 1, 18, id('red_carpet')).door(-1, 1, 0, 'dark_oak', 'north', 'left').door(1, 1, 0, 'dark_oak', 'north', 'right').put(0, 1, 0, B.AIR).fill(0, 1, 0, 0, 3, 0, B.AIR);
    for (const e of [4, 8, 12]) for (const a of [-3, 3]) b.fill(a, 1, e, a, 5, e, L);
    for (const e of [6, 11]) b.put(0, 5, e, id('lantern_hanging'));
    b.put(-3, 1, 2, id('decorated_pot')).put(3, 1, 2, id('decorated_pot')).put(-3, 1, 6, st2(b, 'west')).put(3, 1, 6, st2(b, 'east'));
    // The porch.
    b.fill(-4, 0, -4, 4, 0, -1, C).fill(-1, 0, -5, 1, 0, -5, b.stairs('cobblestone', 'north'));
    for (let a = -4; a <= 4; a++) for (let e = -5; e < 0; e++) if (e > -5 || Math.abs(a) < 2) b.pillar(a, -1, e, C, 12);
    for (const a of [-4, 4]) b.fill(a, 1, -4, a, 4, -4, L).put(a, 1, -2, id('dark_oak_fence'));
    b.fill(-5, 5, -5, 5, 5, -1, slab('dark_oak', 'top')).fill(-4, 6, -4, 4, 6, -1, slab('dark_oak')).put(0, 4, -3, id('lantern_hanging')).put(0, 5, -3, P);
    // The roof: steep, with a flat ridge.
    const mid = (d - 1) / 2;
    for (let i = 0; i <= 9; i++) {
      b.fill(a0 - 1 + i, top + 1 + i, i - 1, a1 + 1 - i, top + 1 + i, i - 1, DS('north')).fill(a0 - 1 + i, top + 1 + i, d - i, a1 + 1 - i, top + 1 + i, d - i, DS('south')).fill(a0 - 1 + i, top + 1 + i, i, a0 - 1 + i, top + 1 + i, d - 1 - i, DS('east')).fill(a1 + 1 - i, top + 1 + i, i, a1 + 1 - i, top + 1 + i, d - 1 - i, DS('west'));
      if (i) b.fill(a0 + i, top + i, i, a1 - i, top + i, d - 1 - i, (x, yy, z) => { const [a, , e] = f.into(x, yy, z); return a === a0 + i || a === a1 - i || e === i || e === d - 1 - i ? P : B.AIR; });
    }
    b.fill(a0 + 9, top + 10, 9, a1 - 9, top + 10, d - 10, P).fill(a0, top, 0, a1, top, d - 1, P).fill(a0 + 9, top + 11, 9, a1 - 9, top + 11, d - 10, slab('cobblestone'));
    b.fill(a0 + 10, top + 1, mid - 1, a0 + 12, top + 14, mid + 1, B.COBBLESTONE).put(a0 + 11, top + 15, mid, id('campfire')).put(a0 + 11, top + 14, mid, id('hay_block'));
  } }];
  return { parts, clear: [wide(whole, 4)], heart: [s.x, y + 1, s.z] };
}
const st2 = (b: Brush, w: Horizontal): number => b.stairs('dark_oak', w);

export const RAIDERS: Kind[] = [
  { name: 'mansion', spacing: 80, separation: 20, salt: 10387319, triangular: true, biomes: /^(dark_forest|pale_garden)$/, reach: 64, about: 32, lay: mansion },
  { name: 'pillager_outpost', spacing: 32, separation: 8, salt: 165745296, frequency: 0.2, shuns: ['village', 10], biomes: /^(desert|plains|savanna|snowy_plains|taiga|meadow|windswept_hills|snowy_slopes|jagged_peaks|stony_peaks)$/, now: /^(cherry_grove|desert|frozen_peaks|grove|jagged_peaks|meadow|plains|savanna|snowy_plains|snowy_slopes|stony_peaks|taiga)$/, reach: 40, about: 24, lay: outpost },
];
