import * as B from '../../../blocks';
import type { Random } from '../../random';
import { hashInts } from '../../random';
import { boxOf, from, Pen, type Box, type Door, type Paint, type Sheet, type Way } from './draw';
import type { Part } from './fortress';

/**
 * Bastion remnants. Vanilla puts them together from saved pieces; these are
 * built up here instead, in the same four kinds: a treasure hall over a pit of
 * lava, housing round a court, hoglin stables, and a bridge with its tower.
 * All stand a little above the sea of lava on foundations that go down into it,
 * and are drawn from the middle of their front: walking level 0, `d` going in.
 */
export const LAYOUTS = ['treasure', 'housing', 'stables', 'bridge'] as const;
export type Layout = (typeof LAYOUTS)[number];
const AIR = B.AIR, GOLD = B.GOLD_BLOCK, BASALT = B.POLISHED_BASALT, CHISEL = B.CHISELED_POLISHED_BLACKSTONE;
const RAIL = B.shapeBlock({ kind: 'wall', base: 'polished_blackstone_brick' }), CURB = B.shapeBlock({ kind: 'wall', base: 'blackstone' });
const BRICK = 'polished_blackstone_brick', STONE = 'blackstone';

/** Time has been at everything: bricks cracked, some gone back to plain stone, a little gold showing here and there. */
const worn = (seed: number) => {
  const h = (x: number, y: number, z: number) => hashInts(seed, x, y, z) & 1023;
  const brick: Paint = (x, y, z) => { const n = h(x, y, z); return n < 250 ? B.CRACKED_POLISHED_BLACKSTONE_BRICKS : n < 340 ? B.BLACKSTONE : n < 352 ? B.GILDED_BLACKSTONE : B.POLISHED_BLACKSTONE_BRICKS; };
  const rough: Paint = (x, y, z) => { const n = h(x, y, z); return n < 90 ? B.BASALT : n < 200 ? B.CRACKED_POLISHED_BLACKSTONE_BRICKS : n < 216 ? B.GILDED_BLACKSTONE : n < 232 ? B.MAGMA_BLOCK : B.BLACKSTONE; };
  const gold: Paint = (x, y, z) => (h(x, y, z) < 300 ? B.CRACKED_POLISHED_BLACKSTONE_BRICKS : GOLD);
  return { h, brick, rough, gold };
};

/** One bastion being drawn: its pen, its materials, and the parts they all share. */
class Site {
  readonly brick: Paint; readonly rough: Paint; readonly gold: Paint;
  constructor(readonly p: Pen, readonly seed: number) { const w = worn(seed); this.brick = w.brick; this.rough = w.rough; this.gold = w.gold; }
  /** The same number for the same question. */
  n(...k: number[]): number { return hashInts(this.seed, 0xba5, ...k); }

  /** Masonry whose top has fallen in: it ends somewhere between two heights. */
  ruin(lo: number, hi: number): Paint {
    return this.p.local((a, h, d) => {
      const top = lo + this.n(Math.floor((a + 64) / 3), Math.floor((d + 64) / 3)) % (hi - lo + 1) + (this.n(a, d, 7) & 1);
      if (h > top) return -1;
      const [x, y, z] = from(this.p.door, a, h, d);
      return (this.brick as (x: number, y: number, z: number) => number)(x, y, z);
    });
  }
  base(a0: number, d0: number, a1: number, d1: number): void {
    this.p.fill(a0, -4, d0, a1, -2, d1, this.rough);
    this.p.fill(a0, -1, d0, a1, -1, d1, this.brick);
    this.p.pillar(a0, d0, a1, d1, -5, this.rough);
  }
  /** Steps going up towards `way`: from (a, h, d) `n` of them, `wide` across to the right (or on). Clear above, solid below for `under`. */
  flight(a: number, h: number, d: number, n: number, wide: number, way: Way, under = 1, clear = 4): void {
    const [da, dd] = way === 'on' ? [0, 1] : way === 'back' ? [0, -1] : way === 'left' ? [-1, 0] : [1, 0], [wa, wd] = dd ? [wide - 1, 0] : [0, wide - 1];
    for (let i = 0; i < n; i++) {
      const x = a + da * i, z = d + dd * i, y = h + i;
      if (under) this.p.fill(x, y - Math.min(under, i + 1), z, x + wa, y - 1, z + wd, this.brick);
      this.p.stairs(x, y, z, x + wa, y, z + wd, BRICK, way);
      this.p.fill(x, y + 1, z, x + wa, y + clear, z + wd, AIR);
    }
  }
  post(a: number, d: number, h0: number, h1: number): void { this.p.fill(a, h0, d, a, h1, d, BASALT); this.p.put(a, h1, d, CHISEL); }
  /** A fire that never goes out, in a bowl of stone. */
  brazier(a: number, h: number, d: number): void { this.p.put(a, h, d, B.NETHERRACK); this.p.put(a, h + 1, d, B.FIRE); }
  /** The sign of the piglins: a snout in gold on a wall. */
  snout(h: number, d: number): void {
    this.p.fill(-2, h, d, 2, h + 1, d, GOLD);
    for (const s of [-1, 1]) { this.p.put(s, h, d, B.BLACKSTONE); this.p.fill(s * 4, h + 3, d, s * 3, h + 3, d, B.GILDED_BLACKSTONE); this.p.fill(s * 3, h - 1, d, s * 3, h, d, CHISEL); this.p.fill(s * 6, h + 1, d, s * 6, h + 3, d, B.GILDED_BLACKSTONE); }
  }
  /** Gold in a heap. */
  heap(a: number, h: number, d: number, r: number): void { for (let i = 0; i <= r; i++) this.p.fill(a - r + i, h + i, d - r + i, a + r - i, h + i, d + r - i, i === r ? GOLD : this.gold); }
  piglins(kind: 'piglin' | 'piglin_brute' | 'hoglin', at: [a: number, h: number, d: number][]): void { at.forEach(([a, h, d], i) => this.p.mob(kind, a, h, d, this.n(kind.length, i))); }
}

/** A square hall round a pit of lava, two galleries, and in the middle the gold. */
function treasure(s: Site): void {
  const { p, brick } = s;
  s.base(-17, 0, 17, 34);
  p.fill(-17, 0, 0, 17, 30, 34, brick);
  p.fill(-14, 0, 3, 14, 29, 31, AIR);
  // The roof has come down over the middle.
  p.fill(-9, 30, 8, 9, 30, 26, p.local((a, _, d) => (Math.hypot(a, d - 17) < 6 + (s.n(a, d) % 5) / 2 ? AIR : -1)));
  p.fill(-14, -1, 3, 14, -1, 31, B.LAVA);
  for (const e of [-18, 18]) for (let d = 3; d <= 31; d += 7) { p.fill(e, -4, d, e, 20 + s.n(e, d) % 6, d + 1, s.rough); p.pillar(e, d, e, d + 1, -5, s.rough); }
  // Galleries, the lower one on pillars that stand in the lava.
  for (const [h, w] of [[9, 4], [18, 3]]) {
    const i = 14 - w, d0 = 3 + w, d1 = 31 - w;
    p.fill(-14, h, 3, 14, h, 31, brick);
    p.fill(-i, h, d0, i, h, d1, AIR);
    for (const e of [-i, i]) p.fill(e, h, d0 - 1, e, h, d1 + 1, brick);
    p.fill(-i, h + 1, d0 - 1, i, h + 1, d1 + 1, RAIL);
    p.fill(1 - i, h + 1, d0, i - 1, h + 1, d1, AIR);
    for (const e of [-14, 14]) for (const d of [3, 31]) s.post(e, d, h + 1, h + 8);
  }
  for (const a of [-10, 0, 10]) for (const d of [6, 17, 28]) if (a || d !== 17) if (a || d === 6) s.post(a, d, -1, 8);
  // From one to the other along both walls.
  s.flight(-14, 10, 8, 9, 2, 'on', 1, 5); s.flight(13, 10, 26, 9, 2, 'back', 1, 5);
  // The island: gold in the middle, chests behind it, a nest of magma cubes under the steps down.
  p.fill(-6, -1, 11, 6, 2, 23, brick);
  for (const a of [-6, 6]) for (const d of [11, 23]) { s.post(a, d, 3, 4); s.brazier(a, 5, d); }
  s.heap(0, 3, 16, 2 + s.n(1) % 2);
  s.flight(-1, 3, 21, 7, 3, 'on');
  p.fill(-1, 10, 28, 1, 13, 28, AIR);
  p.spawner(0, 3, 23, 'magma_cube');
  p.chest(-4, 3, 20, 'back', 'bastion_treasure', s.n(20));
  if (s.n(3) % 2) p.chest(4, 3, 20, 'back', 'bastion_treasure', s.n(21));
  // In at the front, up from the ground.
  p.fill(-6, 9, -6, 6, 9, -1, brick); p.pillar(-6, -6, 6, -1, 8, s.rough);
  p.fill(-6, 10, -6, 6, 16, -1, AIR);
  p.fill(-6, 10, -6, 6, 10, -1, RAIL); p.fill(-5, 10, -5, 5, 10, -1, AIR);
  p.pillar(-2, -15, 2, -7, -1, s.rough);
  s.flight(-2, 0, -16, 10, 5, 'on', 10, 6); p.fill(-2, 10, -6, 2, 10, -6, AIR);
  p.fill(-2, 10, 0, 2, 14, 2, AIR);
  for (const a of [-3, 3]) s.post(a, -1, 10, 14);
  s.snout(18, 0);
  p.chest(-13, 19, 30, 'back', 'bastion_other', s.n(22)); p.chest(13, 19, 4, 'on', 'bastion_other', s.n(23));
  for (const [a, d] of [[-13, 5], [13, 29]]) p.fill(a, 10, d, a, 10 + s.n(a, 5) % 2, d, GOLD);
  s.piglins('piglin_brute', [[-4, 3, 13], [4, 3, 13], [0, 10, 29]]);
  s.piglins('piglin', [[-12, 10, 20], [12, 10, 14], [6, 10, 5], [-13, 19, 21], [13, 19, 12]]);
}

/** Four floors of rooms on both sides of a court, with a stairwell at the back. */
function housing(s: Site): void {
  const { p, brick } = s, chests = new Set<string>();
  for (let i = 0; chests.size < 3; i++) chests.add(`${s.n(i, 40) % 4},${s.n(i, 41) % 3},${s.n(i, 42) % 2 ? 1 : -1}`);
  s.base(-17, 0, 17, 34);
  p.fill(-17, 0, 0, 17, 30, 34, s.ruin(22, 29));
  p.fill(-5, 0, 0, 5, 34, 31, AIR);
  for (let k = 0; k < 4; k++) {
    const h = k * 7;
    for (const e of [-1, 1]) {
      if (k) { p.fill(e * 3, h - 1, 0, e * 5, h - 1, 31, brick); p.fill(e * 3, h, 1, e * 3, h, 25, RAIL); }
      for (let j = 0; j < 3; j++) {
        const d = 2 + j * 10, kind = s.n(k, j, e) % 5;
        p.fill(e * 8, h, d, e * 14, h + 4, d + 8, AIR);
        p.fill(e * 6, h, d + 4, e * 7, h + 2, d + 5, AIR);
        for (const w of [d + 2, d + 6]) p.fill(e * 15, h + 1, w, e * 17, h + 2, w, AIR);
        if (chests.has(`${k},${j},${e}`)) { p.chest(e * 13, h, d + 4, e > 0 ? 'left' : 'right', 'bastion_other', s.n(k, j, e, 9)); p.fill(e * 14, h, d + 3, e * 14, h, d + 3, GOLD); }
        else if (kind === 0) { p.fill(e * 14, h, d, e * 14, h + 1, d, GOLD); p.put(e * 13, h, d, s.gold); }
        else if (kind === 1) for (const x of [9, 13]) for (const z of [d + 1, d + 7]) s.post(e * x, z, h, h + 4);
        else if (kind === 2) { s.brazier(e * 11, h - 1, d + 4); p.stairs(e * 14, h, d + 1, e * 14, h, d + 7, STONE, e > 0 ? 'right' : 'left'); }
        else if (kind === 3 && k) p.fill(e * 9, h - 2, d + 1, e * 13, h - 1, d + 7, p.local((a, _, z) => (Math.hypot(Math.abs(a) - 11, z - d - 4) < 1.6 + s.n(a, z) % 2 ? AIR : -1)));
        else { p.fill(e * 14, h, d, e * 14, h, d + 8, B.shapeBlock({ kind: 'slab', base: STONE, half: 'top' })); }
      }
    }
    // Ways across, one floor here and the next there.
    if (k) { const d = k % 2 ? 9 : 19; p.fill(-2, h - 1, d, 2, h - 1, d + 2, brick); p.fill(-3, h, d, 3, h, d + 2, AIR); for (const e of [d, d + 2]) p.fill(-2, h, e, 2, h, e, RAIL); }
    // The stairwell: a floor at the back, open above the flight that comes up through it.
    if (k) { p.fill(-5, h - 1, 26, 5, h - 1, 31, brick); p.fill(-2, h, 25, 2, h, 25, RAIL); p.fill(-2, h - 1, 25, 2, h - 1, 25, brick); }
    if (k) { const lane = (k - 1) % 2 ? 30 : 27; p.fill(-3, h - 1, lane, 3, h - 1, lane + 1, AIR); }
    if (k < 3) { if (k % 2) s.flight(3, h, 30, 7, 2, 'left', 1, 6); else s.flight(-3, h, 27, 7, 2, 'right', 1, 6); }
  }
  // Warts in the court.
  p.fill(-2, 0, 3, 2, 0, 21, CURB); p.fill(-2, -1, 3, 2, -1, 21, brick);
  p.fill(-1, -1, 4, 1, -1, 20, B.SOUL_SAND);
  p.fill(-1, 0, 4, 1, 0, 20, (x, y, z) => B.NETHER_WART[hashInts(s.seed, x, y, z) % 4]);
  // The front: two towers and the snout between them.
  for (const e of [-1, 1]) { p.fill(e * 6, 0, -2, e * 11, 27, -1, s.ruin(18, 26)); p.pillar(e * 6, -2, e * 11, -1, -1, s.rough); s.post(e * 5, 0, 0, 5); s.brazier(e * 8, 29, 1); }
  p.fill(-5, 13, 0, 5, 13, 1, brick);
  p.pillar(-5, -4, 5, -1, -1, s.rough); p.fill(-5, 0, -4, 5, 6, -1, AIR);
  s.piglins('piglin_brute', [[0, 0, 23], [0, 14, 28]]);
  s.piglins('piglin', [[-4, 0, 12], [4, 7, 16], [-4, 14, 8], [4, 21, 21], [-4, 7, 24], [-11, 0, 7]]);
}

/** A long hall of pens for hoglins, with lofts over them. */
function stables(s: Site): void {
  const { p, brick } = s, pen = (x: number, y: number, z: number) => [B.CRIMSON.nylium, B.NETHERRACK, B.SOUL_SAND, B.SOUL_SOIL, B.GRAVEL, B.NETHERRACK][hashInts(s.seed, x >> 1, y, z >> 1) % 6];
  s.base(-17, 0, 17, 40);
  p.fill(-17, 0, 0, 17, 21, 40, s.ruin(13, 20));
  p.fill(-14, 0, 2, 14, 24, 38, AIR);
  for (const e of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const d = 3 + j * 9;
      p.fill(e * 5, -1, d, e * 14, -1, d + 7, pen);
      p.fill(e * 4, 0, d + 8, e * 14, 3, d + 8, s.rough);
      p.fill(e * 4, 0, d, e * 4, 0, d + 7, CURB);
      p.put(e * 4, 0, d + 3 + s.n(j, e) % 2, B.shapeBlock({ kind: 'gate', base: 'crimson', facing: p.door.facing === 'north' || p.door.facing === 'south' ? 'east' : 'south', open: false }));
      const many = s.n(j, e, 2) % 3;
      for (let i = 0; i < many; i++) p.mob('hoglin', e * (8 + i * 3), 0, d + 3 + i, s.n(j, e, i, 3));
      s.post(e * 9, d + 8, 0, 6);
    }
    p.fill(e * 4, 0, 2, e * 14, 3, 2, s.rough);
    // The loft, its rail, and the steps up to it at the back.
    p.fill(e * 9, 7, 2, e * 14, 7, 38, brick);
    p.fill(e * 9, 8, 2, e * 9, 8, 35, RAIL);
    s.flight(e, 0, 36, 8, 2, e > 0 ? 'right' : 'left', 8, 5);
    for (let d = 8; d <= 34; d += 9) { p.fill(e * 14, 8, d, e * 14, 12, d + 1, brick); p.fill(e * 15, 9, d + 4, e * 17, 11, d + 5, AIR); }
  }
  // Beams across, most of them still up.
  for (const d of [11, 20, 29]) p.fill(-14, 13, d, 14, 14, d, p.local((a, h) => (s.n(d) % 3 === 0 && Math.abs(a) < 4 + (h & 1) ? -1 : (Math.abs(a) + d) % 5 === 0 ? CHISEL : B.POLISHED_BLACKSTONE_BRICKS)));
  for (const d of [11, 20, 29]) { p.fill(-1, -1, d - 1, 1, -1, d + 1, B.MAGMA_BLOCK); }
  for (const a of [-3, 3]) s.brazier(a, 0, 33);
  p.fill(-3, 0, 0, 3, 6, 1, AIR);
  s.snout(9, 0);
  for (const e of [-1, 1]) { s.post(e * 4, -1, 0, 8); p.pillar(e * 4, -1, e * 4, -1, -1, s.rough); }
  p.pillar(-4, -4, 4, -1, -1, s.rough); p.fill(-3, 0, -4, 3, 6, -1, AIR);
  p.chest(13, 8, 4, 'left', 'bastion_hoglin_stable', s.n(50));
  if (s.n(4) % 2) p.chest(-13, 8, 31, 'right', 'bastion_hoglin_stable', s.n(51));
  s.heap(-12, 8, 5, 1); p.fill(12, 8, 20, 12, 9, 20, GOLD);
  s.piglins('piglin_brute', [[0, 0, 34], [-12, 8, 16]]);
  s.piglins('piglin', [[0, 0, 8], [1, 0, 24], [12, 8, 10], [-12, 8, 28]]);
}

/** A tower one walks through, onto a bridge that no longer gets where it went. */
function bridge(s: Site): void {
  const { p, brick } = s;
  s.base(-10, 0, 10, 14);
  p.fill(-10, 0, 0, 10, 32, 14, s.ruin(27, 31));
  for (const a of [-11, 11]) for (const d of [1, 7, 13]) { p.fill(a, -4, d - 1, a, 22 + s.n(a, d) % 7, d + 1, s.rough); p.pillar(a, d - 1, a, d + 1, -5, s.rough); }
  // At the bottom a store, by a door in its side.
  p.fill(-7, 0, 3, 7, 7, 11, AIR);
  p.fill(8, 0, 9, 11, 2, 10, AIR);
  // A ledge leads there from the foot of the ramp.
  p.pillar(12, -15, 14, 11, -1, s.rough); p.pillar(11, 9, 11, 10, -1, s.rough); p.fill(12, 0, -15, 14, 4, 11, AIR);
  p.pillar(-3, -15, 11, -13, -1, s.rough); p.fill(-3, 0, -15, 11, 4, -13, AIR);
  for (const a of [-4, 4]) for (const d of [5, 9]) s.post(a, d, 0, 7);
  p.fill(-7, -1, 3, -6, -1, 11, B.MAGMA_BLOCK);
  p.chest(0, 0, 11, 'back', 'bastion_bridge', s.n(60));
  p.fill(2, 0, 11, 3, s.n(5) % 2, 11, GOLD);
  // Up the ramp and through, and by a narrow flight to the room above.
  p.pillar(-3, -11, 3, -1, -1, s.rough);
  s.flight(-3, 0, -12, 12, 7, 'on', 12, 6);
  p.fill(-3, 12, 0, 3, 18, 14, AIR);
  for (const d of [0, 14]) for (const a of [-3, 3]) s.post(a, d, 12, 18);
  p.fill(-7, 22, 3, 7, 26, 11, AIR);
  p.fill(4, 12, 1, 6, 14, 1, AIR);
  s.flight(5, 12, 2, 10, 2, 'on', 1, 5); p.fill(5, 22, 11, 6, 26, 11, AIR);
  for (const d of [5, 9]) p.fill(-10, 23, d, -8, 24, d, AIR);
  p.fill(-1, 23, 0, 1, 25, 2, AIR); p.fill(-1, 23, 12, 1, 25, 14, AIR);
  p.chest(-6, 22, 10, 'back', 'bastion_bridge', s.n(61));
  p.fill(-7, 22, 3, -7, 23, 3, GOLD);
  s.snout(20, 0);
  // The bridge, on two legs, with a hole in it, broken off at the end.
  const end = p.local((a, h, d) => (d > 38 + s.n(a >> 1, h, 8) % 9 || Math.hypot(a - 2, d - 30) < 2 + s.n(a, d) % 2 ? -1 : s.n(a, h, d) % 4 ? B.POLISHED_BLACKSTONE_BRICKS : B.CRACKED_POLISHED_BLACKSTONE_BRICKS));
  p.fill(-5, 12, 15, 5, 18, 46, AIR);
  p.fill(-5, 10, 15, 5, 11, 46, end);
  p.fill(-4, 9, 15, 4, 9, 41, p.local((a, _, d) => (d < 20 || (d > 20 && d < 28) || (d > 34 && d < 42) ? (s.n(a, d, 3) % 5 ? B.BLACKSTONE : B.BASALT) : -1)));
  for (const d of [22, 36]) { p.fill(-4, 5, d, 4, 8, d + 3, brick); p.pillar(-4, d, 4, d + 3, 4, s.rough); }
  for (const a of [-5, 5]) {
    p.fill(a, 12, 15, a, 12, 38, RAIL);
    for (let d = 16; d <= 38; d += 4) p.fill(a, 12, d, a, 13, d, brick);
  }
  for (const a of [-4, 4]) s.brazier(a, 12, 20);
  s.heap(-1, 12, 36, 1);
  s.piglins('piglin_brute', [[0, 12, 7], [-3, 22, 6]]);
  s.piglins('piglin', [[-2, 12, 18], [2, 12, 25], [-2, 12, 33], [3, 0, 7]]);
}

/** Of each kind: what draws it, and its box: half its width, how far before the front and how far back it goes, how high. */
const PLANS: Record<Layout, { draw(s: Site): void; half: number; front: number; deep: number; high: number }> = {
  treasure: { draw: treasure, half: 18, front: 16, deep: 34, high: 31 },
  housing: { draw: housing, half: 17, front: 4, deep: 34, high: 34 },
  stables: { draw: stables, half: 17, front: 4, deep: 40, high: 24 },
  bridge: { draw: bridge, half: 14, front: 15, deep: 46, high: 33 },
};
const GROUND = 34;

/** One bastion about (x, z). */
export function layBastion(x: number, z: number, r: Random): Part[] {
  const kind = LAYOUTS[r.nextInt(LAYOUTS.length)], facing = (['north', 'east', 'south', 'west'] as const)[r.nextInt(4)], t = PLANS[kind], back = Math.round((t.deep - t.front) / 2);
  const [dx, , dz] = from({ x, y: GROUND, z, facing }, 0, 0, -back), door: Door = { x: dx, y: GROUND, z: dz, facing };
  const box: Box = boxOf(door, -t.half, -4, -t.front, t.half, t.high, t.deep);
  // (The foundations go down as far as they must.)
  return [{ kind, door, box: { ...box, y0: 5 }, seed: r.nextUint() }];
}
export function drawBastion(part: Part, sheet: Sheet): void { PLANS[part.kind as Layout].draw(new Site(new Pen(sheet, part.door), part.seed)); }
