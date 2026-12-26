import * as B from '../../blocks';
import type { Kind, Part, Plan, Start } from './index';
import { BIO_NAME, lieOf, mixed, settleGround, turnAt } from './ground';
import { block, Brush, Frame, type Box, type Page } from './page';

/** Desert pyramids, jungle temples, witch huts and igloos: the lone buildings of the land. */

const rs = B.rsBlock, id = block;
const grow = (b: Box, n: number): Box => ({ ...b, x0: b.x0 - n, z0: b.z0 - n, x1: b.x1 + n, z1: b.z1 + n });
/** A building that stands by itself: the ground is made even for it, then it is drawn. */
export function lone(s: Start, w: number, d: number, down: number, up: number, o: { range: number; /** All four corners lie in the same land. */ whole?: boolean; rim?: number; clear?: number; sink?: number; wet?: boolean }, draw: (b: Brush, page: Page) => void, variant?: string): Plan | null {
  const front = turnAt(s.r.nextInt(4)), half = w >> 1, probe = new Frame(s.x, 0, s.z, front), foot = probe.box(-half, 0, 0, w - 1 - half, 0, d - 1), lie = lieOf(s.land, foot);
  if (lie.hi - lie.lo > o.range || (!o.wet && (lie.wet || lie.lake)) || lie.lo < 60) return null;
  if (o.whole && ([[foot.x0, foot.z0], [foot.x1, foot.z0], [foot.x0, foot.z1], [foot.x1, foot.z1]] as const).some(([x, z]) => BIO_NAME(s.land.biome(x, z)) !== s.biome)) return null;
  const y = lie.mid - (o.sink ?? 0), f = new Frame(s.x, y, s.z, front, s.r.next() < 0.5), box = { ...f.box(-half, -down, 0, w - 1 - half, up, d - 1) }, rim = o.rim ?? 4;
  const part: Part = { box: grow(box, rim), draw: (page) => { if (o.rim !== 0) settleGround(page, foot, y, rim, o.clear ?? 0); draw(new Brush(page, f), page); } };
  return { parts: [part], clear: [grow(box, 5)], heart: [s.x, y + 1, s.z], variant };
}

// --- Desert pyramid --------------------------------------------------------------------------------

function pyramid(s: Start): Plan | null {
  return lone(s, 23, 23, 20, 14, { range: 12, whole: true, rim: 5, clear: 3 }, (b, page) => {
    const S = B.SANDSTONE, CUT = id('cut_sandstone'), CHI = id('chiseled_sandstone'), O = id('orange_terracotta'), BLUE = id('blue_terracotta'), st = (w: B.Horizontal, half: 'bottom' | 'top' = 'bottom') => b.stairs('sandstone', w, half);
    // The hill of steps, hollow, on a deep foundation.
    b.fill(-11, -4, 0, 11, 0, 22, S);
    for (let a = -11; a <= 11; a++) for (let d = 0; d <= 22; d++) b.pillar(a, -5, d, S, 12);
    for (let i = 1; i <= 9; i++) b.walls(-11 + i, i, 1 + i, 11 - i, i, 21 - i, S).fill(-10 + i, i, 2 + i, 10 - i, i, 20 - i, B.AIR);
    b.fill(-1, 9, 10, 1, 9, 12, S).put(0, 10, 11, CHI);
    // The hall's floor: a sun around the place under which it all lies.
    b.fill(-8, 0, 3, 8, 0, 19, (x, y, z) => { const [a, , d] = b.f.into(x, y, z), u = Math.abs(a), v = Math.abs(d - 11), n = u + v; return n === 0 ? BLUE : n === 3 || (u === v && u > 2 && u < 6) || (n === 7 && (u < 2 || v < 2)) ? O : n < 3 ? CUT : S; });
    for (const [a, d] of [[-5, 6], [5, 6], [-5, 16], [5, 16]]) b.fill(a, 1, d, a, 3, d, CUT).put(a, 2, d, CHI).put(a, 4, d, O);
    // Two towers at the front, with a stair in each, and the gate between them.
    for (const m of [-1, 1]) {
      const A = (a: number) => m * a, box = (a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, p: number) => b.fill(A(a0), h0, d0, A(a1), h1, d1, p);
      box(6, 0, 0, 11, 10, 5, S); box(7, 1, 1, 10, 4, 4, B.AIR); box(7, 6, 1, 10, 9, 4, B.AIR); box(6, 10, 0, 11, 10, 5, CUT); box(7, 11, 1, 10, 11, 4, CUT); box(8, 12, 2, 9, 12, 3, CHI);
      for (let a = 6; a <= 11; a++) { b.put(A(a), 11, 0, st('north')); b.put(A(a), 11, 5, st('south')); }
      for (let d = 1; d <= 4; d++) { b.put(A(6), 11, d, st(m > 0 ? 'east' : 'west')); b.put(A(11), 11, d, st(m > 0 ? 'west' : 'east')); }
      // The face of each tower: a sign in orange with an eye in it.
      for (const [a, h] of [[7, 3], [10, 3], [8, 2], [9, 2], [8, 4], [9, 4], [7, 7], [10, 7], [8, 8], [9, 8], [8, 6], [9, 6]]) b.put(A(a), h, 0, O);
      b.put(A(8), 3, 0, CHI); b.put(A(9), 3, 0, CHI); b.put(A(8), 7, 0, B.AIR); b.put(A(9), 7, 0, B.AIR);
      // In from the hall, and up along the walls.
      box(6, 1, 3, 6, 2, 3, B.AIR); box(6, 6, 3, 6, 7, 3, B.AIR); box(3, 5, 1, 6, 5, 5, S);
      for (const [i, [a, d, w]] of ([[7, 1, 'east'], [8, 1, 'east'], [9, 1, 'east'], [10, 2, 'north'], [10, 3, 'north']] as [number, number, B.Horizontal][]).entries()) {
        b.put(A(a), 1 + i, d, st(m < 0 && w !== 'north' ? 'west' : w)); if (i) box(a, 1, d, a, i, d, S);
      }
      box(8, 5, 1, 10, 5, 3, B.AIR); b.put(A(10), 5, 3, st('north')); b.put(A(9), 1, 4, m > 0 ? id('decorated_pot') : B.AIR);
      b.torch(A(9), 8, 4, 'south');
    }
    // The gate and the gallery over it.
    b.fill(-5, 1, 0, 5, 5, 5, S).fill(-1, 1, 0, 1, 3, 5, B.AIR).fill(-5, 1, 3, 5, 2, 3, B.AIR).fill(-2, 1, 2, 2, 3, 5, B.AIR).fill(-5, 5, 1, 5, 5, 5, CUT).fill(-5, 6, 1, 5, 7, 5, B.AIR).fill(-5, 6, 0, 5, 6, 0, S);
    for (let a = -5; a <= 5; a += 2) b.put(a, 7, 0, CUT).put(a, 8, 0, B.shapeBlock({ kind: 'slab', base: 'sandstone', half: 'bottom' }));
    b.put(-2, 1, 0, CUT).put(2, 1, 0, CUT).put(-2, 2, 0, CHI).put(2, 2, 0, CHI).put(0, 4, 0, BLUE).put(-1, 4, 0, O).put(1, 4, 0, O).put(-2, 3, 0, O).put(2, 3, 0, O).put(-1, 3, 0, st('west', 'top')).put(1, 3, 0, st('east', 'top')).put(0, 5, 0, O);
    b.torch(-3, 2, 5, 'north').torch(3, 2, 5, 'north');
    // The shaft, and the chamber at its foot: four chests, and what guards them.
    b.fill(-3, -16, 8, 3, -5, 14, S).fill(-2, -15, 9, 2, -11, 13, B.AIR).fill(-1, -10, 10, 1, -1, 12, B.AIR).fill(-3, -10, 8, 3, -10, 14, CUT).fill(-1, -10, 10, 1, -10, 12, B.AIR);
    b.put(0, 0, 11, BLUE);
    for (const [a, d, w] of [[0, 8, 'north'], [0, 14, 'south'], [-3, 11, 'east'], [3, 11, 'west']] as [number, number, B.Horizontal][]) {
      const [u, v] = a ? [0, 1] : [1, 0];
      b.fill(a - u, -15, d - v, a + u, -12, d + v, CUT); b.fill(a, -15, d, a, -14, d, B.AIR).put(a, -13, d, CHI).put(a - u, -14, d - v, O).put(a + u, -14, d + v, O).put(a, -12, d, O);
      const [ba, bd] = a ? [a + Math.sign(a), d] : [a, d + Math.sign(d - 11)];
      b.fill(ba - u, -15, bd - v, ba + u, -12, bd + v, S);
      b.chest(a, -15, d, w, 'desert_pyramid');
    }
    b.fill(-2, -16, 9, 2, -16, 13, S).fill(-1, -18, 10, 1, -17, 12, S).fill(-1, -17, 10, 1, -17, 12, rs({ kind: 'tnt' })).put(0, -16, 11, CUT).put(0, -15, 11, B.shapeBlock({ kind: 'plate', base: 'stone', pressed: false }));
    // A cellar the desert has come into, behind the right tower: a stair down, and finds in the sand.
    b.fill(4, -9, 12, 10, -3, 20, S).fill(5, -8, 13, 9, -4, 19, B.AIR);
    for (let i = 0; i < 6; i++) { b.fill(9, -i, 7 + i, 9, 3 - i, 7 + i, B.AIR).fill(8, -1 - i, 7 + i, 10, -1 - i, 7 + i, S).put(9, -1 - i, 7 + i, st('south')); if (i > 0) b.fill(8, -i, 7 + i, 8, Math.min(-1, 2 - i), 7 + i, S).fill(10, -i, 7 + i, 10, Math.min(-1, 2 - i), 7 + i, S); }
    b.fill(9, -7, 12, 9, -4, 13, B.AIR);
    b.fill(5, -8, 14, 9, -4, 19, (x, y, z) => { const [a, h, d] = b.f.into(x, y, z), deep = Math.floor(1.5 + (d - 14) * 0.55 + (9 - a) * 0.35 + page.chance(x, 0, z, 5) * 1.2); return h + 8 < Math.min(4, deep) ? B.SAND : -1; });
    b.fill(5, -8, 14, 9, -8, 19, (x, y, z) => { const [a, , d] = b.f.into(x, y, z); return (a + d) % 4 === 0 ? BLUE : CUT; });
    const left = [...Array(5 * 6).keys()].map((i) => ({ i, k: b.seedAt(...b.f.at(0, i, 0), 9) })).sort((p, q) => p.k - q.k).slice(0, 8);
    for (const { i } of left) { const a = 5 + i % 5, d = 14 + Math.floor(i / 5); b.buried(a, -7, d, 'sand', 'dig_desert_pyramid').put(a, -8, d, CUT); }
    for (const [a, d] of [[4, 16], [10, 16]]) b.put(a, -5, d, CHI).put(a, -6, d, O).put(a, -4, d, O);
    b.fill(9, 0, 7, 9, 0, 7, B.AIR);
  });
}

// --- Jungle temple ---------------------------------------------------------------------------------

function jungleTemple(s: Start): Plan | null {
  return lone(s, 15, 17, 9, 13, { range: 14, whole: true, rim: 3, clear: 2 }, (b, page) => {
    const M = mixed(page, 1, [B.MOSSY_COBBLESTONE, 0.6], B.COBBLESTONE), st = (w: B.Horizontal, half: 'bottom' | 'top' = 'bottom') => b.stairs('cobblestone', w, half), CH = id('chiseled_stone_bricks');
    b.fill(-7, -8, 0, 7, 0, 16, M);
    for (let a = -7; a <= 7; a++) for (let d = 0; d <= 16; d++) b.pillar(a, -9, d, M, 10);
    // Three storeys, each smaller than the one below, stairs up the front.
    b.walls(-7, 1, 2, 7, 4, 16, M).fill(-6, 1, 3, 6, 4, 15, B.AIR).fill(-7, 5, 2, 7, 5, 16, M);
    b.walls(-5, 6, 4, 5, 8, 14, M).fill(-4, 6, 5, 4, 8, 13, B.AIR).fill(-5, 9, 4, 5, 9, 14, M);
    b.walls(-3, 10, 6, 3, 11, 12, M).fill(-2, 10, 7, 2, 11, 11, B.AIR).fill(-3, 12, 6, 3, 12, 12, M).fill(-1, 13, 8, 1, 13, 10, M);
    for (const [y, r, d0, d1] of [[6, 7, 2, 16], [10, 5, 4, 14], [13, 3, 6, 12]]) for (const a of [-r, r]) for (const d of [d0, d1]) b.put(a, y, d, CH);
    for (let a = -6; a <= 6; a += 3) b.put(a, 6, 2, M).put(a, 6, 16, M);
    b.fill(-1, 1, 2, 1, 3, 2, B.AIR).fill(-1, 1, 0, 1, 1, 1, B.AIR).fill(-1, 0, 0, 1, 0, 0, st('north')).put(-2, 1, 1, M).put(2, 1, 1, M).put(-2, 2, 1, id('stone_brick_wall')).put(2, 2, 1, id('stone_brick_wall')).fill(-1, 4, 2, 1, 4, 2, st('north', 'top'));
    for (const a of [-7, 7]) for (const d of [6, 9, 12]) b.fill(a, 2, d, a, 3, d, B.AIR).put(a, 4, d, CH);
    for (const a of [-5, 5]) for (const d of [7, 11]) b.fill(a, 7, d, a, 7, d, B.AIR);
    b.fill(-1, 7, 4, 1, 7, 4, B.AIR).fill(-1, 10, 6, 1, 11, 6, B.AIR).fill(-1, 6, 4, 1, 6, 4, M);
    for (const [a, d] of [[-4, 6], [4, 6], [-4, 12], [4, 12]]) b.fill(a, 1, d, a, 4, d, M).put(a, 3, d, CH);
    // Up on the left, storey by storey.
    for (let i = 0; i < 5; i++) b.put(-6, 1 + i, 8 + i, st('north')).fill(-6, 0, 8 + i, -6, i, 8 + i, M).fill(-6, 2 + i, 8 + i, -6, 5, 8 + i, B.AIR);
    b.fill(-6, 5, 9, -6, 5, 12, B.AIR).put(-6, 5, 12, st('north')).fill(-5, 6, 12, -5, 7, 13, B.AIR).fill(-6, 6, 13, -6, 7, 13, B.AIR);
    for (let i = 0; i < 4; i++) b.put(4, 6 + i, 11 - i, st('south')).fill(4, 6, 11 - i, 4, 5 + i, 11 - i, M);
    b.fill(4, 9, 9, 4, 9, 11, B.AIR).fill(4, 9, 8, 4, 9, 8, st('south')).fill(3, 10, 8, 4, 11, 8, B.AIR);
    b.put(0, 10, 10, CH).put(0, 11, 10, id('potted_fern'));
    // Down at the back: a landing, the snare on one side, the riddle on the other.
    for (let i = 0; i < 5; i++) b.fill(-1, -1 - i, 14 - i, 1, 3 - i, 14 - i, B.AIR).fill(-1, -i, 14 - i, 1, -i, 14 - i, st('north'));
    b.fill(-1, 1, 10, 1, 1, 13, B.AIR).fill(-1, -5, 8, 1, -2, 9, B.AIR).fill(-1, -4, 10, 1, -2, 10, B.AIR);
    b.fill(-2, 1, 10, -2, 1, 14, id('cobblestone_wall')).fill(2, 1, 10, 2, 1, 14, id('cobblestone_wall'));
    // The snare: a passage with string across it, and arrows from the wall.
    b.fill(-6, -5, 6, -2, -3, 8, B.AIR).fill(-6, -5, 2, -4, -3, 6, B.AIR);
    for (const [d, side] of [[6, -1], [4, 1]] as const) {
      const wall = side < 0 ? -7 : -3, out: B.Horizontal = side < 0 ? 'east' : 'west', e = b.f.way('east'), w = b.f.way('west');
      b.put(-6, -5, d, rs({ kind: 'hook', facing: e, attached: true, powered: false })).put(-5, -5, d, rs({ kind: 'string', attached: true, disarmed: false, powered: false })).put(-4, -5, d, rs({ kind: 'hook', facing: w, attached: true, powered: false }));
      b.fill(-3, -5, d, -3, -4, d, M);
      const [x, y, z] = b.f.at(wall, -4, d);
      page.chest(x, y, z, rs({ kind: 'dispenser', facing: b.f.way(out), triggered: false }), 'jungle_temple_dispenser', b.seedAt(x, y, z));
    }
    b.chest(-5, -5, 2, 'north', 'jungle_temple').put(-5, -3, 1, CH).fill(-6, -5, 2, -6, -5, 2, M).fill(-4, -5, 2, -4, -5, 2, M);
    // The riddle: three levers, a wall that opens for one of them, and arrows for the others.
    b.fill(2, -5, 3, 6, -2, 9, B.AIR).put(1, -5, 8, B.AIR).fill(2, -5, 9, 6, -2, 9, M);
    const D = 3, wrong = b.seedAt(...b.f.at(3, -4, D), 3) % 3, at = [3, 4, 5].filter((_, i) => i !== wrong);
    b.fill(-1, -6, -0, 7, -1, 2, M).fill(2, -5, D, 7, -2, D, M).fill(2, -5, D + 1, 6, -2, 9, B.AIR).fill(6, -5, 9, 6, -2, 9, M);
    // Seen from the room the levers hang on the wall at D; what they move is behind it.
    const lever = (a: number) => { b.put(a, -4, D, CH).put(a, -4, D + 1, rs({ kind: 'lever', face: 'wall', facing: b.f.way('north'), powered: false })); };
    for (const a of at) { lever(a); const [x, y, z] = b.f.at(a, -3, D); page.chest(x, y, z, rs({ kind: 'dispenser', facing: b.f.way('north'), triggered: false }), 'jungle_temple_dispenser', b.seedAt(x, y, z)); }
    lever(2);
    b.put(2, -4, D - 1, rs({ kind: 'torch', attach: b.f.way('north'), lit: true })).put(2, -3, D - 1, B.COBBLESTONE);
    const way = b.f.way('west');
    for (const h of [-4, -3]) b.put(1, h, D - 1, rs({ kind: 'piston', sticky: true, facing: way, extended: true })).put(0, h, D - 1, rs({ kind: 'head', sticky: true, facing: way })).put(-1, h, D - 1, B.MOSSY_COBBLESTONE);
    // The niche in the landing's wall whose back is the plug, and the closet behind it.
    b.fill(-1, -5, 4, 1, -2, 7, B.AIR).fill(-1, -4, D, -1, -3, D, B.AIR).fill(-1, -4, 0, -1, -3, 1, B.AIR).fill(-3, -4, 0, -2, -3, 1, B.AIR);
    b.chest(-3, -4, 1, 'east', 'jungle_temple').put(-3, -4, 0, id('gold_block')).torch(-1, -3, 0, 'north');
    b.fill(2, -5, 4, 2, -5, 9, B.AIR);
    // Cobwebs and vines.
    for (const [a, h, d] of [[-6, -3, 8], [6, -2, 8], [1, -2, 4], [-6, 4, 15], [6, 4, 3]]) b.put(a, h, d, B.COBWEB);
  });
}

// --- Witch hut ------------------------------------------------------------------------------------

function witchHut(s: Start): Plan | null {
  const plan = lone(s, 9, 11, 0, 12, { range: 6, whole: true, rim: 0, wet: true }, (b) => {
    const P = B.SPRUCE_PLANKS, L = id('spruce_log'), F = id('spruce_fence'), SL = (half: 'bottom' | 'top') => B.shapeBlock({ kind: 'slab', base: 'spruce', half }), st = (w: B.Horizontal) => b.stairs('spruce', w);
    for (const a of [-3, 3]) for (const d of [2, 9]) { b.fill(a, 4, d, a, 7, d, L).pillar(a, 3, d, L, 40); }
    b.fill(-3, 3, 1, 3, 3, 9, P).fill(-3, 3, 0, 3, 3, 0, SL('top')).fill(-2, 4, 1, 2, 7, 8, B.AIR);
    b.fill(-3, 4, 3, -3, 6, 8, P).fill(3, 4, 3, 3, 6, 8, P).fill(-2, 4, 9, 2, 6, 9, P).fill(-2, 4, 2, 2, 6, 2, P).fill(-2, 4, 3, 2, 6, 8, B.AIR);
    b.door(0, 4, 2, 'spruce').fill(-3, 4, 0, 3, 4, 0, F).fill(-3, 4, 1, -3, 4, 1, F).fill(3, 4, 1, 3, 4, 1, F).put(2, 4, 0, B.AIR);
    for (let i = 0; i < 4; i++) b.put(2, 3 - i, -1 - i + 1, i ? id('ladder') : B.AIR);
    b.put(2, 3, 0, P); for (let h = 3; h >= -6; h--) { const g = b.get(2, h, -1); if (h < 0 && g >= 0 && B.IS_SOLID[g]) break; b.put(2, h, -1, B.FLUID_KIND[g] ? -1 : b.facing('ladder', 'south')); }
    // A roof with a crooked ridge.
    for (let d = 1; d <= 10; d++) { for (let i = 0; i <= 3; i++) b.put(-4 + i, 6 + i, d, st('east')).put(4 - i, 6 + i, d, st('west')); b.put(0, 10, d, SL('bottom')); }
    b.fill(-2, 7, 2, 2, 7, 2, P).fill(-1, 8, 2, 1, 8, 2, P).put(0, 9, 2, P).fill(-2, 7, 9, 2, 7, 9, P).fill(-1, 8, 9, 1, 8, 9, P).put(0, 9, 9, P);
    b.fill(-1, 8, 3, 1, 8, 8, B.AIR).fill(0, 9, 3, 0, 9, 8, B.AIR).put(1, 10, 6, B.COBBLESTONE).put(1, 11, 6, id('campfire'));
    b.put(-3, 5, 5, id('glass_pane')).put(3, 5, 6, B.AIR).put(-1, 5, 9, id('glass_pane')).put(3, 4, 6, P);
    b.put(-2, 4, 8, B.CRAFTING_TABLE).put(-1, 4, 8, id('cauldron')).put(2, 4, 8, id('brewing_stand')).put(2, 4, 7, id('barrel')).put(-2, 4, 5, P).put(-2, 5, 5, id('potted_red_mushroom')).put(2, 4, 3, id('bookshelf')).put(-2, 6, 3, B.COBWEB).put(1, 7, 8, id('lantern_hanging')).put(1, 8, 8, P).put(-2, 4, 3, id('potted_dead_bush'));
    b.mob('witch', 0, 4, 5).mob('cat', 1, 4, 6);
  });
  return plan;
}

// --- Igloo ------------------------------------------------------------------------------------------

const DOME = [
  ['..###..', '.#   #.', '#     #', '#     #', '#     #', '.#   #.', '..# #..'],
  ['..#I#..', '.#   #.', 'I     I', '#     #', '#     #', '.#   #.', '..# #..'],
  ['.......', '..###..', '.#   #.', '.#   #.', '.#   #.', '..###..', '...#...'],
  ['.......', '.......', '..###..', '..###..', '..###..', '.......', '.......'],
];
function igloo(s: Start): Plan | null {
  const deep = s.r.next() < 0.5, down = deep ? 20 + s.r.nextInt(8) : 1;
  return lone(s, 9, 11, down + 6, 6, { range: 5, whole: true, rim: 2, clear: 1 }, (b, page) => {
    const W = B.SNOW_BLOCK;
    b.fill(-3, 0, 3, 3, 0, 9, W);
    DOME.forEach((rows, h) => rows.forEach((row, i) => [...row].forEach((c, j) => { if (c !== '.') b.put(j - 3, h + 1, 9 - i, c === '#' ? W : c === 'I' ? B.ICE : B.AIR); })));
    // The way in: low, and out of the wind.
    b.fill(-1, 0, 0, 1, 0, 2, W).fill(-1, 1, 0, 1, 2, 3, W).fill(0, 1, 0, 0, 2, 3, B.AIR).fill(-1, 3, 0, 1, 3, 2, W);
    b.fill(-1, 1, 5, 1, 1, 7, id('white_carpet')).put(0, 1, 6, id('light_gray_carpet'));
    b.bed(-2, 1, 6, 'north').put(2, 1, 8, B.CRAFTING_TABLE).put(2, 1, 5, b.facing('furnace', 'west')).put(1, 1, 8, id('barrel')).put(2, 1, 6, W).put(2, 2, 6, id('redstone_torch'));
    if (!deep) return;
    // Under a trapdoor beneath the carpet: a ladder a long way down.
    b.put(0, 0, 7, b.trapdoor('spruce', 'north', false, 'top')).put(0, 1, 7, id('white_carpet'));
    const S = mixed(page, 2, [B.STONE_BRICKS, 0.55], [B.MOSSY_STONE_BRICKS, 0.2], [B.CRACKED_STONE_BRICKS, 0.15], id('infested_stone_bricks'));
    b.fill(-1, -down, 6, 1, -1, 8, S).fill(0, -down, 7, 0, -1, 7, b.facing('ladder', 'south'));
    // The cellar at its foot: a bench of potions and two behind bars.
    const y = -down - 4;
    b.fill(-4, y - 1, 0, 4, y + 4, 8, S).fill(-3, y, 1, 3, y + 3, 7, B.AIR).fill(0, y, 7, 0, y + 3, 7, b.facing('ladder', 'south'));
    b.fill(-3, y, 3, -1, y + 2, 3, id('iron_bars')).fill(1, y, 3, 3, y + 2, 3, id('iron_bars')).fill(-1, y, 1, -1, y + 3, 3, S).fill(1, y, 1, 1, y + 3, 3, S).fill(-3, y + 3, 3, 3, y + 3, 3, S).fill(0, y, 1, 0, y + 2, 2, B.AIR);
    b.put(-2, y, 1, id('hay_block')).put(3, y, 1, id('hay_block')).put(0, y, 1, id('potted_red_mushroom'));
    b.put(-3, y, 7, B.CRAFTING_TABLE).put(-3, y, 6, id('water_cauldron_3')).put(-3, y, 5, id('spruce_planks')).put(-3, y + 1, 5, id('brewing_stand')).chest(3, y, 6, 'west', 'igloo_chest').put(3, y, 7, id('bookshelf')).put(3, y + 1, 7, id('candle'));
    b.fill(-3, y, 4, 3, y, 4, id('red_carpet')).torch(-2, y + 2, 4, 'north').torch(2, y + 2, 4, 'north').torch(-3, y + 2, 6, 'east').put(3, y + 3, 7, B.COBWEB);
    b.mob('villager', -2, y, 2).mob('zombie_villager', 2, y, 2);
  }, deep ? 'cellar' : 'plain');
}

export const TEMPLES: Kind[] = [
  { name: 'desert_pyramid', spacing: 32, separation: 8, salt: 14357617, biomes: /^desert$/, reach: 40, about: 24, lay: pyramid },
  { name: 'jungle_temple', spacing: 32, separation: 8, salt: 14357619, biomes: /^(bamboo_)?jungle$/, reach: 32, about: 24, lay: jungleTemple },
  { name: 'witch_hut', spacing: 32, separation: 8, salt: 14357620, biomes: /^swamp$/, reach: 24, about: 20, lay: witchHut },
  { name: 'igloo', spacing: 32, separation: 8, salt: 14357618, biomes: /^snowy_(taiga|plains|slopes)$/, reach: 24, about: 20, lay: igloo },
];
