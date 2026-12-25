import * as B from '../blocks';
import type { Horizontal } from '../blocks';
import { hashFloat, hashInts, Random } from './random';
import { meets, type Box, type StructureChest } from './nether/structures/draw';

/**
 * Ruined portals (vanilla RuinedPortalStructure and RuinedPortalPiece; the
 * designs are our own). One in every 40 by 40 chunks of the overworld and of
 * the Nether, at least 15 from the next: a broken obsidian frame, what is left
 * of the stones around it, gold, a chest, and netherrack that has come through
 * and crept over the land. All of it follows from the seed, so any chunk can
 * draw its own part.
 */

// --- The designs --------------------------------------------------------------------------------

/**
 * What a cell of a design holds. O obsidian, N netherrack, L lava, S stone,
 * B stone bricks, C chiseled ones, _ a slab, W a wall, I a chain, G gold,
 * X the chest; ^ v < > stairs whose high side is behind, before, left, right.
 */
type Cell = 'O' | 'N' | 'L' | 'S' | 'B' | 'C' | '_' | 'W' | 'I' | 'G' | 'X' | '^' | 'v' | '<' | '>';
interface Design { w: number; d: number; h: number; cells: Map<number, Cell> }
const at = (a: number, h: number, d: number): number => a << 10 | h << 5 | d;

class Draft {
  readonly cells = new Map<number, Cell>();
  put(c: Cell | ' ', ...places: [a: number, h: number, d: number][]): this { for (const [a, h, d] of places) if (c === ' ') this.cells.delete(at(a, h, d)); else this.cells.set(at(a, h, d), c); return this; }
  box(c: Cell | ' ', a0: number, h0: number, d0: number, a1: number, h1: number, d1: number): this {
    for (let a = a0; a <= a1; a++) for (let h = h0; h <= h1; h++) for (let d = d0; d <= d1; d++) this.put(c, [a, h, d]);
    return this;
  }
  /** One level, from the front row to the back one; a dot leaves what is there. */
  level(h: number, ...rows: string[]): this { rows.forEach((row, d) => [...row].forEach((c, a) => { if (c !== '.') this.put(c as Cell, [a, h, d]); })); return this; }
  /** A standing frame, but for the pieces that are gone (counted from the lower left, as [across, up]). */
  frame(a: number, h: number, d: number, w: number, tall: number, ...gone: [number, number][]): this {
    for (let i = 0; i < w; i++) for (let j = 0; j < tall; j++) if (i === 0 || j === 0 || i === w - 1 || j === tall - 1) this.put('O', [a + i, h + j, d]);
    return this.put(' ', ...gone.map(([i, j]): [number, number, number] => [a + i, h + j, d]));
  }
}
const design = (w: number, d: number, h: number, draw: (p: Draft) => void): Design => { const p = new Draft(); draw(p); return { w, d, h, cells: p.cells }; };

/** The lowest level lies in the ground, in place of its top layer. */
const SMALL: Design[] = [
  // A doorway on a low step, its left shoulder gone.
  design(8, 7, 6, (p) => p
    .level(0, '..BBBB..', '.BNNNNB.', 'BNNNNNNB', 'BBNNNNBB', 'BNNLNNNB', '.BNNNNB.', '..BBB...')
    .level(1, '...^^...', '........', '........', 'W......W', '........', '.X...._.', '........')
    .frame(2, 0, 3, 4, 5, [0, 3], [0, 4], [1, 4]).put('C', [0, 1, 3], [7, 1, 3]).put('W', [0, 2, 3]).put('_', [7, 2, 3]).put('G', [6, 0, 4], [1, 0, 2])),
  // Two pillars with an arch that has mostly come down.
  design(9, 6, 7, (p) => p
    .level(0, '.BBBBBB..', 'BNNNNNNBB', 'BBNNNNNBB', 'BNLLNNNNB', '.BNNNNNB.', '...NBB...')
    .box('B', 0, 1, 2, 0, 4, 2).box('B', 8, 1, 2, 8, 2, 2).put('C', [0, 3, 2], [8, 3, 2]).put('_', [0, 5, 2]).put('>', [7, 1, 2]).put('<', [1, 1, 2])
    .put('B', [0, 5, 2], [1, 5, 2]).put('_', [1, 6, 2], [0, 6, 2]).put('I', [1, 4, 2])
    .frame(2, 0, 2, 5, 5, [3, 4], [4, 4], [4, 3], [2, 4]).put('X', [6, 1, 4]).put('G', [0, 1, 3]).level(1, '..._.....', '........B')),
  // Broken off at the waist, the upper half lying behind it.
  design(8, 9, 4, (p) => p
    .level(0, '..BBB...', '.BNNNB..', 'BNNNNNB.', '.NNLLNB.', 'BNNNNNNB', '.NNNNNN.', 'BNNNNNB.', '.BBNNB..', '...BB...')
    .frame(1, 0, 3, 4, 5, [0, 4], [1, 4], [2, 4], [3, 4], [0, 3], [3, 3], [3, 2]).put('O', [1, 1, 6], [2, 1, 6], [4, 1, 6], [4, 1, 5], [1, 1, 5]).put('G', [6, 1, 2])
    .level(1, '...^....', '......B.', '........', '......C.').put('_', [6, 2, 3], [6, 2, 2]).put('X', [6, 1, 6]).put('W', [0, 1, 2])),
  // Tall and narrow between walls.
  design(6, 6, 8, (p) => p
    .level(0, '.BBBB.', 'BNNNNB', 'BNNNNB', 'BNNLNB', 'BBNNBB', '..BB..')
    .frame(1, 0, 2, 4, 7, [2, 6], [3, 6], [3, 5], [0, 2]).box('B', 0, 1, 2, 0, 3, 2).box('W', 5, 1, 2, 5, 2, 2).put('^', [0, 4, 2]).put('C', [0, 2, 2], [5, 1, 2])
    .put('S', [1, 1, 3], [1, 2, 3]).put('_', [1, 3, 3]).put('X', [4, 1, 4]).put('G', [0, 5, 2]).put('^', [2, 1, 0], [3, 1, 0]).put('v', [3, 1, 4])),
  // Sunk to its shoulders in a court of stone.
  design(9, 9, 5, (p) => p
    .level(0, 'BBB.BBBB.', 'BNNNNNNBB', 'BNSSSNNNB', '.NSNNNSNB', 'BNNNNNNN.', 'BNSLLNSNB', 'BNSSNSSNB', 'BBNNNNNBB', '.BBBB.BBB')
    .frame(2, 0, 4, 5, 4, [1, 3], [2, 3], [4, 1]).put('W', [0, 1, 0], [8, 1, 8], [0, 1, 8]).put('C', [8, 1, 0]).put('W', [8, 2, 0]).put('_', [0, 2, 0], [8, 3, 0], [8, 2, 8])
    .put('^', [3, 1, 0], [4, 1, 0]).put('<', [0, 1, 4], [0, 1, 3]).put('>', [8, 1, 5]).put('G', [7, 1, 7], [1, 0, 6]).put('X', [1, 1, 7])),
  // Two legs and a lintel on the ground.
  design(8, 7, 5, (p) => p
    .level(0, '.BB.BB..', 'BNNNNNB.', 'BNNNNNNB', '.NNNNNNB', 'BNNLLNNB', 'BNNLNNB.', '.BBNBB..')
    .frame(1, 0, 3, 5, 5, [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [0, 1]).put('O', [2, 1, 1], [3, 1, 1], [5, 1, 2]).put('B', [0, 1, 2], [0, 1, 3], [0, 2, 3]).put('W', [0, 3, 3])
    .put('_', [6, 1, 3], [0, 2, 2]).put('C', [7, 1, 2]).put('G', [7, 2, 2]).put('X', [5, 1, 5]).put('I', [0, 4, 3])),
];
const GREAT: Design[] = [
  // A gate as high as a house, on stairs, its crown broken open.
  design(14, 12, 12, (p) => p
    .box('N', 1, 0, 1, 12, 0, 10).level(0, '...BBBBBBBB...', '.BBNNNNNNNNBB.', 'BBNNNNNNNNNNBB', 'BNNNNNNNNNNNNB', 'BNNLLNNNNNNNNB', 'BNNLNNNNNNNNNB', 'BNNNNNNNLLNNNB', 'BNNNNNNNLLLNNB', 'BBNNNNNNNNNNBB', '.BBNNNNNNNNBB.', '..BBBBBBBBBB..', '....BBB.BB....')
    .box('B', 2, 1, 5, 11, 1, 6).box('S', 4, 1, 5, 9, 1, 6).box('^', 3, 1, 4, 10, 1, 4).box('v', 3, 1, 7, 8, 1, 7).put('C', [2, 1, 4], [11, 1, 4], [2, 1, 7], [11, 1, 7])
    .put('W', [2, 2, 4], [11, 2, 4], [2, 2, 7]).put('_', [2, 3, 4], [11, 2, 7], [2, 2, 6]).frame(3, 1, 5, 8, 10, [4, 9], [5, 9], [6, 9], [7, 9], [7, 8], [7, 7], [0, 5], [3, 0], [0, 9])
    .box('B', 2, 2, 5, 2, 5, 5).put('C', [2, 4, 5]).put('^', [2, 6, 5]).box('B', 11, 2, 5, 11, 3, 5).put('_', [11, 4, 5]).put('B', [3, 11, 5], [4, 11, 5]).put('_', [5, 11, 5], [3, 10, 5]).put('I', [2, 7, 5])
    .put('G', [2, 1, 8], [11, 1, 8], [3, 10, 5], [12, 1, 3]).put('O', [9, 1, 9], [8, 1, 9], [8, 1, 10], [5, 1, 2]).put('X', [4, 1, 8]).put('W', [0, 1, 2], [13, 1, 9], [13, 1, 2], [0, 1, 8]).put('_', [0, 2, 2], [6, 1, 10], [9, 1, 1])),
  // A wide one, thrown over: one side stands, the rest is strewn about.
  design(13, 13, 10, (p) => p
    .level(0, '...BBBBBBB...', '..BNNNNNNNB..', '.BNNNNNNNNNB.', 'BNNNLLNNNNNNB', 'BNNLLLNNNNNNB', 'BNNNNNNNNNNNB', 'BNNNNNNNNNNNB', 'BNNNNNNNLNNNB', 'BNNNNNNNLLNNB', '.BNNNNNNNNNB.', '.BBNNNNNNNBB.', '..BBBNNNBBB..', '....BBBBB....')
    .frame(2, 0, 6, 9, 9, [3, 8], [4, 8], [5, 8], [6, 8], [7, 8], [8, 8], [8, 7], [8, 6], [8, 5], [8, 4], [0, 3], [2, 0])
    .box('B', 1, 1, 6, 1, 6, 6).put('C', [1, 3, 6], [1, 6, 6]).put('S', [1, 1, 5], [1, 1, 7]).put('^', [1, 2, 5]).put('v', [1, 2, 7]).put('_', [1, 7, 6]).put('B', [1, 7, 6], [2, 9, 6]).put('_', [3, 9, 6])
    .box('B', 11, 1, 6, 11, 3, 6).put('C', [11, 2, 6]).put('W', [11, 4, 6]).put('<', [12, 1, 6]).put('v', [11, 1, 7]).put('O', [7, 1, 9], [8, 1, 9], [9, 1, 10], [9, 2, 10], [5, 1, 3], [10, 1, 4])
    .put('W', [2, 1, 2], [10, 1, 2], [2, 1, 10]).put('_', [2, 2, 2], [10, 2, 2], [6, 1, 11], [10, 1, 10]).box('^', 5, 1, 0, 7, 1, 0).put('G', [1, 4, 6], [11, 1, 5], [3, 1, 9], [10, 1, 3]).put('X', [3, 1, 8]).put('I', [3, 7, 6], [3, 6, 6])),
];

// --- Where, and how it looks there --------------------------------------------------------------

type Place = 'surface' | 'sunk' | 'seabed' | 'mountain' | 'deep' | 'nether';
interface Setup { place: Place; air: number; moss: number; w: number; overgrown?: boolean; vines?: boolean; cold?: boolean; blackstone?: boolean }
export type RuinLand = 'desert' | 'jungle' | 'swamp' | 'mountain' | 'ocean' | 'plain' | 'nether';
/** Vanilla Structures.RUINED_PORTAL_*: how it lies, how likely the space in it is open, how mossy its stones. */
const SETUPS: Record<RuinLand, Setup[]> = {
  desert: [{ place: 'sunk', air: 0, moss: 0, w: 1 }],
  jungle: [{ place: 'surface', air: 0.5, moss: 0.8, w: 1, overgrown: true, vines: true }],
  swamp: [{ place: 'seabed', air: 0, moss: 0.5, w: 1, vines: true }],
  mountain: [{ place: 'mountain', air: 1, moss: 0.2, w: 1, cold: true }, { place: 'surface', air: 0.5, moss: 0.2, w: 1, cold: true }],
  ocean: [{ place: 'seabed', air: 0, moss: 0.8, w: 1, cold: true }],
  plain: [{ place: 'deep', air: 1, moss: 0.2, w: 1, cold: true }, { place: 'surface', air: 0.5, moss: 0.2, w: 1, cold: true }],
  nether: [{ place: 'nether', air: 0.5, moss: 0, w: 1, blackstone: true }],
};

/** What a ruin has to know of the bare land, all of it from the seed. */
export interface RuinSite {
  /** Which kind of land this is, or null where there are none. */
  land(x: number, z: number): RuinLand | null;
  /** The highest ground of a column. */
  surface(x: number, z: number): number;
  /** The bare ground of a column: is there rock at y? */
  column(x: number, z: number): (y: number) => boolean;
  cold(x: number, y: number, z: number): boolean;
}
/** The chunk being made. */
export interface RuinSheet { cx: number; cz: number; get(x: number, y: number, z: number): number; set(x: number, y: number, z: number, id: number): void; chest(c: StructureChest): void }

export interface Ruin { x: number; y: number; z: number; design: Design; turn: number; mirror: boolean; setup: Setup; air: boolean; cold: boolean; great: boolean; x1: number; z1: number; seed: number }
const SPACING = 40, ROOM = SPACING - 15, SALT = 34222645;
/** How far from the middle of a ruin the netherrack may reach. */
const REACH = 24;
/** The chance that it does, by distance (vanilla RuinedPortalPiece.spreadNetherrack). */
const SPREAD = [1, 1, 1, 1, 1, 1, 1, 0.9, 0.9, 0.8, 0.7, 0.6, 0.4, 0.2];

/** Does it lie in the ground, or under a roof, rather than on open land? */
const deep = (p: Ruin): boolean => p.setup.place !== 'surface' && p.setup.place !== 'seabed';
const FACING: Record<'^' | 'v' | '<' | '>', Horizontal> = { '^': 'south', v: 'north', '<': 'west', '>': 'east' };
const stairs = (base: string, facing: Horizontal, half: 'bottom' | 'top' = 'bottom') => B.shapeBlock({ kind: 'stairs', base, facing, half });
const slab = (base: string) => B.shapeBlock({ kind: 'slab', base, half: 'bottom' }), wall = (base: string) => B.shapeBlock({ kind: 'wall', base });
const CHISELED = B.blockByName('blockbound:chiseled_stone_bricks')!.id;
const SIDES = ['north', 'east', 'south', 'west'] as const;
const VINES = [['east', 1, 0, B.VINE_WEST], ['west', -1, 0, B.VINE_EAST], ['south', 0, 1, B.VINE_NORTH], ['north', 0, -1, B.VINE_SOUTH]] as const;

export class Ruins {
  private readonly made = new Map<string, Ruin | null>();
  constructor(readonly seed: number, private readonly site: RuinSite) {}

  /** The one of a region of 40 by 40 chunks. */
  region(rx: number, rz: number): Ruin | null {
    const key = `${rx},${rz}`, had = this.made.get(key);
    if (had !== undefined) return had;
    const v = this.lay(rx, rz);
    if (this.made.size > 64) this.made.delete(this.made.keys().next().value!);
    this.made.set(key, v);
    return v;
  }

  private lay(rx: number, rz: number): Ruin | null {
    const seed = hashInts(this.seed, rx, rz, SALT), r = new Random(seed), mx = (rx * SPACING + r.nextInt(ROOM)) * 16 + 8, mz = (rz * SPACING + r.nextInt(ROOM)) * 16 + 8;
    const land = this.site.land(mx, mz);
    if (!land) return null;
    const setups = SETUPS[land], setup = setups[r.nextInt(setups.length)], great = r.next() < 0.05, list = great ? GREAT : SMALL, plan = list[r.nextInt(list.length)];
    const turn = r.nextInt(4), mirror = r.next() < 0.5, air = r.next() < setup.air;
    const [w, d] = turn & 1 ? [plan.d, plan.w] : [plan.w, plan.d], x = mx - (w >> 1), z = mz - (d >> 1), x1 = x + w - 1, z1 = z + d - 1;
    const y = this.height(setup, air, x, z, x1, z1, mx, mz, plan.h, r);
    return y === null ? null : { x, y, z, x1, z1, design: plan, turn, mirror, setup, air, great, seed, cold: !!setup.cold && this.site.cold(mx, y, mz) };
  }

  /** The level its floor lies on (vanilla findSuitableY): down from where it would like to be until three corners rest on something. */
  private height(s: Setup, air: boolean, x: number, z: number, x1: number, z1: number, mx: number, mz: number, h: number, r: Random): number | null {
    const top = this.site.surface(mx, mz), between = (a: number, b: number) => (a < b ? a + r.nextInt(b - a + 1) : b);
    const lowest = 15;
    let y: number;
    switch (s.place) {
      case 'nether': y = air ? between(32, 100) : r.next() < 0.5 ? between(27, 29) : between(29, 100); break;
      case 'mountain': y = between(70, top - h); break;
      case 'deep': y = between(lowest, top - h); break;
      case 'sunk': y = top - h + between(2, 8); break;
      default: y = top;
    }
    const corners = [[x, z], [x1, z], [x, z1], [x1, z1]].map(([a, b]) => this.site.column(a, b));
    for (; y > lowest; y--) { let n = 0; for (const solid of corners) if (solid(y)) n++; if (n >= 3) return y; }
    return s.place === 'nether' || s.place === 'deep' ? null : y;
  }

  /** What stands in the way of others there. */
  boxes(b: Box): Box[] {
    const out: Box[] = [], f = (v: number) => Math.floor(v / 16 / SPACING);
    for (let rz = f(b.z0 - 64); rz <= f(b.z1 + 64); rz++) for (let rx = f(b.x0 - 64); rx <= f(b.x1 + 64); rx++) {
      const p = this.region(rx, rz), box = p && { x0: p.x, y0: p.y - 2, z0: p.z, x1: p.x1, y1: p.y + p.design.h, z1: p.z1 };
      if (box && meets(box, b)) out.push(box);
    }
    return out;
  }

  /** All that may have something in a chunk. */
  near(cx: number, cz: number): Ruin[] {
    const out: Ruin[] = [], lo = (c: number) => Math.floor((c - 2) / SPACING), hi = (c: number) => Math.floor((c + 2) / SPACING), bx = cx * 16, bz = cz * 16;
    for (let rz = lo(cz); rz <= hi(cz); rz++) for (let rx = lo(cx); rx <= hi(cx); rx++) {
      const p = this.region(rx, rz);
      if (p && Math.abs((p.x + p.x1 >> 1) - bx - 8) <= REACH + 8 && Math.abs((p.z + p.z1 >> 1) - bz - 8) <= REACH + 8) out.push(p);
    }
    return out;
  }
  /** Has a ruin taken the ground at (x, z) from a tree, or stands where one would? */
  covers(x: number, z: number): boolean {
    return this.near(x >> 4, z >> 4).some((p) => (p.y + p.design.h > this.site.surface(x, z) && x >= p.x - 1 && x <= p.x1 + 1 && z >= p.z - 1 && z <= p.z1 + 1) || (!deep(p) && this.reached(p, x, z)));
  }

  /** Draw what belongs into a chunk; false when there is nothing. */
  draw(s: RuinSheet): boolean {
    const all = this.near(s.cx, s.cz);
    for (const p of all) { this.stones(p, s); this.spread(p, s); if (p.setup.vines) this.vines(p, s); }
    return all.length > 0;
  }

  /** Is there a piece of it at a place? */
  private standsAt(p: Ruin, x: number, y: number, z: number): boolean { return x >= p.x && x <= p.x1 && z >= p.z && z <= p.z1 && y >= p.y && y < p.y + p.design.h && this.cellAt(p, x, y, z) !== undefined; }
  /** The cell of the design at a place, and the way its stairs face there. */
  private cellAt(p: Ruin, x: number, y: number, z: number): Cell | undefined {
    let i = x - p.x, k = z - p.z;
    const { w, d } = p.design;
    // Turned a quarter at a time, clockwise from above.
    if (p.turn === 1) [i, k] = [k, d - 1 - i]; else if (p.turn === 2) [i, k] = [w - 1 - i, d - 1 - k]; else if (p.turn === 3) [i, k] = [w - 1 - k, i];
    return p.design.cells.get(at(p.mirror ? w - 1 - i : i, y - p.y, k));
  }
  private way(p: Ruin, f: Horizontal): Horizontal {
    if (p.mirror && (f === 'east' || f === 'west')) f = f === 'east' ? 'west' : 'east';
    for (let i = 0; i < p.turn; i++) f = B.CLOCKWISE[f];
    return f;
  }

  /** A stone as time has left it (vanilla BlockAgeProcessor, and BlackstoneReplaceProcessor in the Nether). */
  private aged(p: Ruin, c: Cell, x: number, y: number, z: number, wet: boolean): number {
    const f = (k: number) => hashFloat(this.seed, x, y, z, k), black = !!p.setup.blackstone, mossy = f(1) < p.setup.moss, worn = f(2) < 0.5;
    const brick = black ? 'polished_blackstone_brick' : 'stone_brick', old = black ? brick : 'mossy_stone_brick', any = () => SIDES[Math.floor(f(3) * 4)], half = f(4) < 0.5 ? 'top' : 'bottom';
    const full = mossy ? (black ? B.POLISHED_BLACKSTONE_BRICKS : B.MOSSY_STONE_BRICKS) : black ? B.CRACKED_POLISHED_BLACKSTONE_BRICKS : B.CRACKED_STONE_BRICKS;
    switch (c) {
      case 'O': return f(1) < 0.15 ? B.CRYING_OBSIDIAN : B.OBSIDIAN;
      case 'N': return !p.cold && f(1) < 0.07 ? B.MAGMA_BLOCK : B.NETHERRACK;
      case 'L': return p.setup.place === 'seabed' ? B.MAGMA_BLOCK : p.cold ? B.NETHERRACK : f(1) < 0.2 ? B.MAGMA_BLOCK : B.LAVA;
      case 'G': return f(1) < 0.3 ? -1 : B.GOLD_BLOCK;
      case 'I': return wet ? -1 : B.IRON_CHAIN[0];
      case 'S': case 'B': case 'C':
        if (worn) return f(5) < 0.5 || wet ? full : stairs(mossy ? old : brick, any(), half);
        return black ? (c === 'S' ? B.POLISHED_BLACKSTONE : c === 'B' ? B.POLISHED_BLACKSTONE_BRICKS : B.CHISELED_POLISHED_BLACKSTONE) : c === 'S' ? B.STONE : c === 'B' ? B.STONE_BRICKS : CHISELED;
      case '_': return wet ? -1 : slab(mossy ? old : brick);
      case 'W': return wet ? full : wall(mossy ? old : brick);
      default: return wet ? full : worn ? (mossy ? (f(5) < 0.5 ? stairs(old, this.way(p, FACING[c as '^'])) : slab(old)) : slab(brick)) : stairs(brick, this.way(p, FACING[c as '^']));
    }
  }

  private stones(p: Ruin, s: RuinSheet): void {
    const x0 = Math.max(p.x, s.cx * 16), x1 = Math.min(p.x1, s.cx * 16 + 15), z0 = Math.max(p.z, s.cz * 16), z1 = Math.min(p.z1, s.cz * 16 + 15);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let h = 0; h < p.design.h; h++) {
      const y = p.y + h, c = this.cellAt(p, x, y, z), now = s.get(x, y, z);
      if (now === B.BEDROCK) continue;
      const wet = B.FLUID_KIND[now] !== 0;
      if (!c) { if (p.air && h > 0 && !wet) s.set(x, y, z, B.AIR); continue; }
      if (c === 'X') {
        s.set(x, y, z, B.chestBlock(this.way(p, 'north'), 'single'));
        s.chest({ type: 'chest', x, y, z, loot: 'ruined_portal', seed: hashInts(p.seed, 0xc4e5) });
        continue;
      }
      const id = this.aged(p, c, x, y, z, wet);
      if (id >= 0) s.set(x, y, z, id); else if (p.air && !wet) s.set(x, y, z, B.AIR);
    }
  }

  /** Has the netherrack come as far as this column? */
  private reached(p: Ruin, x: number, z: number): boolean {
    const mean = (p.x1 - p.x + p.z1 - p.z + 2) >> 1, off = hashInts(p.seed, 7) % Math.max(1, 8 - (mean >> 1)), far = Math.abs(x - (p.x + p.x1 >> 1)) + Math.abs(z - (p.z + p.z1 >> 1)) + off;
    return far < 14 && hashFloat(this.seed, x, z, 0x5b0) < SPREAD[far];
  }

  /** Netherrack all about, thinner further out, and dripping down into the ground (vanilla spreadNetherrack). */
  private spread(p: Ruin, s: RuinSheet): void {
    const mx = p.x + p.x1 >> 1, mz = p.z + p.z1 >> 1, above = !deep(p), open = (id: number) => id === B.AIR || (B.FLUID_KIND[id] !== 0 && !(p.setup.place === 'nether' && B.FLUID_KIND[id] !== B.FLUID_KIND[B.WATER]));
    for (let x = Math.max(mx - 14, s.cx * 16); x <= Math.min(mx + 14, s.cx * 16 + 15); x++) for (let z = Math.max(mz - 14, s.cz * 16); z <= Math.min(mz + 14, s.cz * 16 + 15); z++) {
      if (!this.reached(p, x, z)) continue;
      const top = p.setup.place === 'nether' ? 127 : this.site.surface(x, z), y = above ? top : Math.min(p.y, top);
      if (Math.abs(y - p.y) > 3) continue;
      const now = s.get(x, y, z), built = (h: number) => h > p.y && this.standsAt(p, x, h, z);
      if (built(y) || open(now) || now === B.OBSIDIAN || now === B.CRYING_OBSIDIAN || now === B.BEDROCK || now === B.LAVA && p.setup.place !== 'nether' || B.CHEST_STATE[now]) continue;
      const rot = (h: number) => (!p.cold && hashFloat(this.seed, x, h, z, 0x3a6) < 0.07 ? B.MAGMA_BLOCK : B.NETHERRACK);
      s.set(x, y, z, rot(y));
      if (p.setup.overgrown && hashFloat(this.seed, x, z, 0x1ea) < 0.5 && s.get(x, y + 1, z) === B.AIR) s.set(x, y + 1, z, B.PERSISTENT_LEAVES.jungle);
      for (let n = 1; n <= 8 && y - n > 4 && hashFloat(this.seed, x, z, n, 0xd31) < 0.5; n++) { if (built(y - n)) continue; const at = s.get(x, y - n, z); if (at !== B.OBSIDIAN && at !== B.CRYING_OBSIDIAN && at !== B.BEDROCK) s.set(x, y - n, z, rot(y - n)); }
    }
  }

  /** Vines on the stones of the jungle and the swamp. */
  private vines(p: Ruin, s: RuinSheet): void {
    for (let x = Math.max(p.x, s.cx * 16); x <= Math.min(p.x1, s.cx * 16 + 15); x++) for (let z = Math.max(p.z, s.cz * 16); z <= Math.min(p.z1, s.cz * 16 + 15); z++) for (let h = 1; h < p.design.h; h++) {
      const y = p.y + h, k = Math.floor(hashFloat(this.seed, x, y, z, 0x71e) * 4), [, dx, dz, id] = VINES[k];
      // Where this block's wall is has to be in the same chunk, or its neighbour would have to be made to know.
      if (x - dx >> 4 !== s.cx || z - dz >> 4 !== s.cz || s.get(x, y, z) !== B.AIR) continue;
      if (this.standsAt(p, x - dx, y, z - dz) && B.IS_OPAQUE[s.get(x - dx, y, z - dz)]) s.set(x, y, z, id);
    }
  }
}
