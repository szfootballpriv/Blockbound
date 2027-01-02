import * as B from '../../blocks';
import type { Horizontal } from '../../blocks';
import { grow, partsOf, type Grown, type Mold, type Way } from './grow';
import { turnAt } from './ground';
import type { Plan, Start } from './index';
import { Random } from '../random';
import { block, type Brush, Frame, LOCAL, type Page, type Paint } from './page';

/**
 * The great trial chambers, as large as vanilla's: one long hall of three
 * storeys (an end, a crossing, a gallery of eight bays, an atrium, the way
 * in), and off it, up and down stairs, halls for the trials themselves with
 * trial spawners and vaults, small encounters, and ways that have fallen in.
 * In numbers (pieces, spawners, vaults, chests, pots) it goes by what
 * vanilla's come to; the halls are this game's own.
 */

interface Trial { melee: string; small: string; ranged: string }
type G = Grown<Trial>;
type M = Mold<Trial>;
const id = block, rs = B.rsBlock;
const BRICK = 'tuff_bricks', AGE = ['', 'exposed_', 'weathered_', 'oxidized_'];
/** Storeys of the long hall: what one walks on. */
const LOW = 0, MID = 6, TOP = 12;

class Room {
  readonly r: Random; readonly n: number;
  constructor(readonly b: Brush, readonly g: G, readonly page: Page) { this.r = new Random(g.seed); this.n = g.seed % 4; }
  /** Copper of this room's age, or so much older. */
  cu(what: 'block' | 'cut_copper' | 'copper_grate' | 'chiseled_copper', older = 0): number { const a = AGE[(this.n + older) % 4]; return id(what === 'block' ? (a ? `waxed_${a}copper` : 'waxed_copper_block') : `waxed_${a}${what}`); }
  get cut(): number { return this.cu('cut_copper'); }
  get grate(): number { return this.cu('copper_grate'); }
  bulb(lit = true): number { return id(`waxed_${AGE[this.n > 1 ? this.n - 2 : this.n]}copper_bulb${lit ? '_lit' : ''}`); }
  /** Copper, here and there of the next age. */
  readonly metal: Paint = (x, y, z) => this.cu('block', this.page.chance(x, y, z, 104) < 0.25 ? 1 : 0);
  /** Walls: a skirting, pilasters, and a band of another stone at every storey. */
  readonly wall: Paint = (x, y, z) => {
    const [a0, h0, d0, a1, h1] = this.g.mold.size, [a, h, d] = this.b.f.into(x, y, z), up = h - h0, e = a === a0 || a === a1 ? d - d0 : a - a0, r = this.page.chance(x, y, z, 103);
    if (h === h1) return id(a % 6 === 0 || d % 6 === 0 ? 'polished_tuff' : BRICK);
    if (up === 1 || h === h1 - 1) return id('chiseled_tuff_bricks');
    if (up % 6 === 0) return id('polished_tuff');
    if (e % 12 === 6 && (up === 4 || up === 10 || up === 16)) return this.bulb();
    if (e % 6 === 0) return up % 6 === 3 ? id('chiseled_tuff') : id('polished_tuff');
    return r < 0.78 ? id(BRICK) : r < 0.94 ? id('tuff') : id('polished_tuff');
  };
  readonly stone: Paint = (x, y, z) => id(this.page.chance(x, y, z, 105) < 0.8 ? BRICK : 'polished_tuff');
  /** Floors: tiles of six with a mark in the middle, copper along some. */
  readonly tile: Paint = (x, y, z) => { const [a, , d] = this.b.f.into(x, y, z), u = (a % 6 + 6) % 6, v = (d % 6 + 6) % 6; return u === 3 && v === 3 ? ((a - u) / 6 + (d - v) / 6) % 2 === 0 ? this.bulb() : id('chiseled_tuff') : u === 0 || v === 0 ? (u === v ? this.cut : id('polished_tuff')) : id(BRICK); };

  fill(a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, p: Paint): this { this.b.fill(a0, h0, d0, a1, h1, d1, p); return this; }
  put(a: number, h: number, d: number, p: Paint): this { this.b.put(a, h, d, p); return this; }
  clear(a0: number, h0: number, d0: number, a1: number, h1: number, d1: number): this { return this.fill(a0, h0, d0, a1, h1, d1, B.AIR); }

  /** The bare room with its ways in and out. `front`: 'door', 'arch' (the long hall goes on) or none. */
  shell(front: 'door' | 'arch' | 'none' = 'door'): this {
    const { g } = this, [a0, h0, d0, a1, h1, d1] = g.mold.size;
    this.fill(a0, h0, d0, a1, h1, d1, this.wall).clear(a0 + 1, h0 + 1, d0 + 1, a1 - 1, h1 - 1, d1 - 1).fill(a0 + 1, h0, d0 + 1, a1 - 1, h0, d1 - 1, this.tile);
    // Lights and vents in the ceiling.
    for (let a = a0 + 4; a <= a1 - 4; a += 6) for (let d = d0 + 4; d <= d1 - 4; d += 6) this.fill(a - 1, h1, d - 1, a + 1, h1, d + 1, this.grate).put(a, h1, d, this.bulb());
    if (front === 'door') this.door(0, 0, 0, 'south'); else if (front === 'arch') this.arch(0);
    g.mold.ways.forEach((w, i) => {
      if (!g.open[i]) return;
      const [sa, sd] = LOCAL[w.to];
      if (w.lead) this.arch(w.d - 1); else this.door(w.a - sa, w.h, w.d - sd, w.to);
    });
    return this;
  }
  /** Three wide and three high, with a frame of copper. */
  door(a: number, h: number, d: number, to: Horizontal): this {
    const [u, v] = to === 'north' || to === 'south' ? [1, 0] : [0, 1], c = this.cut;
    return this.fill(a - u * 2, h, d - v * 2, a + u * 2, h + 3, d + v * 2, c).clear(a - u, h, d - v, a + u, h + 2, d + v).put(a, h + 3, d, this.bulb());
  }
  /** The long hall goes on through this wall: its nave, and the walks on both sides of each storey. */
  arch(d: number): this {
    this.clear(-4, 0, d, 4, 14, d).fill(-4, 14, d, -3, 14, d, this.cut).fill(3, 14, d, 4, 14, d, this.cut);
    for (const m of [-1, 1]) { this.fill(m * 5, 0, d, m * 5, 15, d, this.metal); for (const h of [LOW, MID, TOP]) this.clear(m * 6, h, d, m * 8, h + 3, d).put(m * 7, h + 4, d, this.bulb()); }
    return this;
  }
  /** Walks along both sides of the long hall, on two storeys, with a rail. */
  walks(d0: number, d1: number, wide = 8): this {
    for (const m of [-1, 1]) for (const h of [MID, TOP]) this.fill(m * 5, h - 1, d0, m * wide, h - 1, d1, this.tile).fill(m * 5, h - 1, d0, m * 5, h - 1, d1, this.cut).fill(m * 5, h, d0, m * 5, h, d1, (x, y, z) => (this.page.chance(x, y, z, 106) < 0.9 ? id('tuff_brick_wall') : B.AIR));
    for (const m of [-1, 1]) for (const h of [MID, TOP]) for (let d = d0 + 2; d < d1; d += 6) this.put(m * 7, h - 1, d, this.bulb());
    return this;
  }
  /** A flight of stairs that rises towards `way`: from `s` on, `u0` to `u1` wide, `n` steps, the first of them lying at `h`. `solid`: built up from `h`. */
  rise(way: Horizontal, u0: number, u1: number, s: number, h: number, n: number, solid = true): this {
    const along = way === 'north' || way === 'south', m = way === 'north' || way === 'east' ? 1 : -1, st = this.b.stairs('tuff_brick', way);
    for (let i = 0; i < n; i++) {
      const at = s + m * i, box = (h0: number, h1: number, p: Paint) => (along ? this.fill(u0, h0, at, u1, h1, at, p) : this.fill(at, h0, u0, at, h1, u1, p));
      if (solid) { if (i) box(h, h + i - 1, this.stone); } else if (i) box(h + i - 1, h + i - 1, this.stone);
      box(h + i, h + i, st); box(h + i + 1, h + i + 3, B.AIR);
    }
    return this;
  }
  col(a: number, d: number, h0: number, h1: number, light = true): this {
    this.fill(a, h0, d, a, h1, d, this.metal).put(a, h0, d, id('chiseled_tuff_bricks')).put(a, h1, d, id('chiseled_tuff_bricks'));
    if (light && h1 - h0 > 3) this.put(a, h0 + 3, d, this.bulb());
    if (h1 - h0 > 9) this.put(a, h0 + 9, d, this.bulb());
    return this;
  }
  /** Three by three of copper in the floor, the trial spawner on it. */
  spawner(a: number, h: number, d: number, mob: string): this {
    this.fill(a - 1, h - 1, d - 1, a + 1, h - 1, d + 1, this.cut).put(a, h - 1, d, this.cu('chiseled_copper'));
    const [x, y, z] = this.b.f.at(a, h, d); this.page.trial(x, y, z, mob);
    return this;
  }
  /** A vault in a frame of copper, which looks towards `way`; `h` is the floor before it. */
  vault(a: number, h: number, d: number, way: Horizontal, ominous = false): this {
    const [u, v] = way === 'north' || way === 'south' ? [1, 0] : [0, 1], c = ominous ? id('waxed_oxidized_cut_copper') : this.cut, side = ominous ? id('waxed_oxidized_chiseled_copper') : this.cu('chiseled_copper');
    this.fill(a - u, h, d - v, a + u, h, d + v, c).fill(a - u, h + 1, d - v, a + u, h + 1, d + v, side).fill(a - u, h + 2, d - v, a + u, h + 2, d + v, ominous ? id('polished_deepslate') : c).put(a, h + 2, d, ominous ? id('waxed_oxidized_copper_bulb_lit') : this.bulb());
    const [x, y, z] = this.b.f.at(a, h + 1, d); this.page.vault(x, y, z, this.b.f.way(way), ominous);
    return this;
  }
  /** What stands about: half of the time nothing, mostly pots. */
  decor(a: number, h: number, d: number): this {
    const [x, y, z] = this.b.f.at(a, h, d), r = this.page.chance(x, y, z, 107);
    if (r < 0.48) return this;
    if (r < 0.9) { this.b.pot(a, h, d, 'trial_pot_corridor'); return this; }
    if (r < 0.95) { this.put(a, h, d, id('candle')); return this; }
    this.b.barrel(a, h, d, 'trial_corridor');
    return this;
  }
  /** A dispenser that throws something nasty at whoever stands before it, and the button for it. */
  turret(a: number, h: number, d: number, way: Horizontal): this {
    const [x, y, z] = this.b.f.at(a, h, d);
    this.page.chest(x, y, z, rs({ kind: 'dispenser', facing: this.b.f.way(way), triggered: false }), 'trial_dispenser_chamber', this.b.seedAt(x, y, z));
    return this.put(a, h + 1, d, id('stone_button_floor_north'));
  }
  /** Strings across a passage, and arrows from its wall for those who run into them. */
  snare(a0: number, a1: number, h: number, d: number, from: 'west' | 'east'): this {
    const f = this.b.f, [x, y, z] = f.at(from === 'west' ? a0 - 1 : a1 + 1, h + 1, d);
    this.put(a0, h, d, rs({ kind: 'hook', facing: f.way('east'), attached: true, powered: false })).put(a1, h, d, rs({ kind: 'hook', facing: f.way('west'), attached: true, powered: false })).fill(a0 + 1, h, d, a1 - 1, h, d, rs({ kind: 'string', attached: true, disarmed: false, powered: false }));
    this.page.chest(x, y, z, rs({ kind: 'dispenser', facing: f.way(from === 'west' ? 'east' : 'west'), triggered: false }), 'trial_dispenser_corridor', this.b.seedAt(x, y, z));
    return this;
  }
  /** Something to fight behind, three by three. */
  cover(a: number, d: number, h = 0): this {
    switch (this.r.nextInt(6)) {
      case 0: return this.fill(a - 1, h, d, a + 1, h + 1, d, this.stone).fill(a - 1, h + 2, d, a + 1, h + 2, d, B.shapeBlock({ kind: 'slab', base: 'tuff_brick', half: 'bottom' })).put(a - 1, h, d + 1, this.cut);
      case 1: return this.col(a, d, h, h + 4).put(a - 1, h, d, id('polished_tuff')).put(a + 1, h, d, id('polished_tuff')).put(a, h, d - 1, id('polished_tuff')).put(a, h, d + 1, id('polished_tuff'));
      case 2: return this.fill(a - 1, h, d - 1, a + 1, h, d + 1, this.stone).fill(a, h + 1, d, a, h + 2, d, this.metal).put(a, h + 3, d, this.bulb());
      case 3: return this.fill(a - 1, h, d - 1, a - 1, h + 2, d + 1, this.stone).fill(a, h, d + 1, a + 1, h + 1, d + 1, this.stone).decor(a, h, d);
      case 4: { this.fill(a - 1, h, d - 1, a + 1, h, d + 1, this.cut).fill(a - 1, h + 1, d + 1, a + 1, h + 1, d + 1, this.grate); return this.turret(a, h + 1, d, 'south'); }
      default: return this.fill(a - 1, h, d, a - 1, h + 3, d, id('tuff_brick_wall')).fill(a + 1, h, d, a + 1, h + 3, d, id('tuff_brick_wall')).fill(a - 1, h + 4, d, a + 1, h + 4, d, this.cut).put(a, h + 3, d, id('lantern_hanging'));
    }
  }
  /** A platform of grate that hangs from the ceiling on a chain. */
  hanging(a: number, h: number, d: number): this { const top = this.g.mold.size[4] - 1; return this.fill(a - 1, h, d - 1, a + 1, h, d + 1, this.grate).put(a, h, d, this.cut).fill(a, h + 1, d, a, top, d, id('iron_chain')); }
  ladder(a: number, h0: number, h1: number, d: number, way: Horizontal): this { return this.fill(a, h0, d, a, h1, d, this.b.facing('ladder', way)); }
}
const mold = (name: string, weight: number, size: M['size'], ways: Way[], draw: (r: Room) => void, more: Partial<M> = {}): M => ({ name, weight, size, ways, draw: (b, g, page) => draw(new Room(b, g, page)), ...more });
const way = (to: Horizontal, a: number, h: number, d: number, kind = 'side', lead = false): Way => ({ to, a, h, d, kind, ...(lead ? { lead } : {}) });

// --- The long hall ---

const END = mold('end', 0, [-9, -1, 0, 9, 18, 18], [way('north', 0, 0, 19, 'crossing', true), way('east', 10, LOW, 9), way('west', -10, MID, 13), way('west', -10, TOP, 5)], (r) => {
  r.shell('none').walks(1, 17);
  for (const h of [MID, TOP]) r.fill(-5, h - 1, 1, 5, h - 1, 3, r.tile).fill(-4, h, 3, 4, h, 3, id('tuff_brick_wall')).clear(-5, h, 1, -5, h, 2).clear(5, h, 1, 5, h, 2);
  r.rise('north', -8, -7, 4, LOW, 6, false).clear(-8, MID - 1, 4, -7, MID - 1, 8).rise('north', 7, 8, 7, MID, 6, false).clear(7, TOP - 1, 7, 8, TOP - 1, 11);
  // (The top steps lie in the floor above.)
  r.fill(-8, MID - 1, 9, -7, MID - 1, 9, r.b.stairs('tuff_brick', 'north')).fill(7, TOP - 1, 12, 8, TOP - 1, 12, r.b.stairs('tuff_brick', 'north'));
  for (const a of [-5, 5]) for (const d of [6, 12]) r.col(a, d, 0, 17);
  r.fill(-3, 0, 1, 3, 0, 3, r.stone).fill(-3, 0, 4, 3, 0, 4, r.b.stairs('tuff_brick', 'south')).vault(0, 1, 1, 'north', true).put(-3, 1, 1, r.bulb()).put(3, 1, 1, r.bulb());
  r.b.chest(6, 0, 1, 'north', 'trial_intersection'); r.b.barrel(-8, 0, 1, 'trial_supply');
  r.fill(-1, 0, 11, 1, 0, 13, r.cut).put(0, 1, 12, id('chiseled_tuff')).put(0, 2, 12, r.bulb());
  for (const [a, h, d] of [[8, 0, 4], [-8, 0, 14], [8, 0, 16], [-8, 6, 2], [8, 6, 5], [-8, 6, 17], [8, 12, 2], [-8, 12, 11], [8, 12, 16], [-8, 12, 16]]) r.decor(a, h, d);
});
const CROSSING = mold('crossing', 10, [-11, -1, 0, 11, 18, 22], [way('north', 0, 0, 23, 'gallery', true), way('west', -12, LOW, 15), way('east', 12, LOW, 6), way('west', -12, TOP, 7), way('east', 12, TOP, 7), way('east', 12, MID, 17)], (r) => {
  r.shell('arch').walks(1, 21, 10);
  // Bridges from side to side.
  for (const [h, d] of [[MID, 11], [TOP, 11]]) { r.fill(-4, h - 1, d - 1, 4, h - 1, d + 1, r.grate).clear(-5, h, d - 1, -5, h, d + 1).clear(5, h, d - 1, 5, h, d + 1); for (const m of [-2, 2]) r.fill(-4, h, d + m, 4, h, d + m, id('tuff_brick_wall')).fill(-4, h - 1, d + m, 4, h - 1, d + m, r.cut); }
  r.clear(-10, MID - 1, 3, -8, MID - 1, 7).rise('north', -10, -8, 3, LOW, 6, false).clear(8, TOP - 1, 14, 10, TOP - 1, 18).rise('south', 8, 10, 18, MID, 6, false);
  for (const a of [-5, 5]) for (const d of [3, 8, 14, 19]) r.col(a, d, 0, 17);
  r.fill(-2, 0, 9, 2, 0, 13, r.cut).fill(-1, 1, 10, 1, 1, 12, r.stone).col(0, 11, 1, 4, false).put(0, 3, 11, r.bulb());
  r.b.chest(0, 1, 9, 'south', 'trial_intersection'); r.b.barrel(10, 0, 20, 'trial_intersection_barrel'); r.b.barrel(-10, 0, 20, 'trial_intersection_barrel');
  r.vault(-10, TOP, 17, 'east', true).snare(-4, 4, 0, 17, r.g.seed % 2 ? 'west' : 'east');
  for (const [a, h, d] of [[-10, 0, 2], [10, 0, 2], [10, 0, 10], [10, 0, 13], [-7, 0, 20], [-10, 6, 11], [-10, 6, 20], [10, 6, 2], [10, 6, 11], [-10, 12, 2], [-10, 12, 12], [10, 12, 20], [10, 12, 11]]) r.decor(a, h, d);
}, { marks: ['crossing'] });
const GALLERY_WAYS = [way('west', -10, LOW, 7), way('east', 10, LOW, 33), way('east', 10, MID, 8), way('west', -10, MID, 32), way('west', -10, TOP, 21), way('east', 10, TOP, 35)];
const GALLERY = mold('gallery', 10, [-9, -1, 0, 9, 18, 40], [way('north', 0, 0, 41, 'atrium', true), ...GALLERY_WAYS], (r) => {
  r.shell('arch').walks(1, 39);
  for (const [h, d] of [[MID, 20], [TOP, 30], [TOP, 10]]) { r.fill(-4, h - 1, d - 1, 4, h - 1, d + 1, r.grate).clear(-5, h, d - 1, -5, h, d + 1).clear(5, h, d - 1, 5, h, d + 1); for (const m of [-1, 1]) r.fill(-4, h - 1, d + m, 4, h - 1, d + m, r.cut); r.put(0, h - 2, d, id('lantern_hanging')); }
  r.clear(-8, MID - 1, 12, -7, MID - 1, 16).rise('north', -8, -7, 12, LOW, 6, false).clear(7, TOP - 1, 23, 8, TOP - 1, 27).rise('south', 7, 8, 27, MID, 6, false);
  for (let i = 0; i < 8; i++) {
    const d = i * 5 + 3;
    for (const a of [-5, 5]) r.col(a, d, 0, 17);
    switch (r.r.nextInt(6)) { // what each bay has in its middle
      case 0: r.snare(-4, 4, 0, d, r.r.next() < 0.5 ? 'west' : 'east'); break;
      case 1: r.fill(-2, 0, d, 2, 0, d, r.stone).put(-2, 1, d, r.bulb()).put(2, 1, d, r.bulb()); break;
      case 2: r.fill(0, 10, d, 0, 17, d, id('iron_chain')).fill(-1, 9, d, 1, 9, d, r.cut).put(-1, 8, d, id('lantern_hanging')).put(1, 8, d, id('lantern_hanging')); break;
      case 3: r.fill(-1, -1, d - 1, 1, -1, d + 1, r.grate); break;
      case 4: r.fill(-3, 0, d, -3, 2, d, id('tuff_brick_wall')).fill(3, 0, d, 3, 2, d, id('tuff_brick_wall')).fill(-3, 3, d, 3, 3, d, r.cut).put(0, 3, d, r.bulb()); break;
      default: r.decor(-3, 0, d).decor(3, 0, d).decor(-2, 0, d);
    }
    for (const a of [-8, 8]) for (const h of [LOW, MID, TOP]) for (const e of [d - 1, d + 1]) {
      // Not before a way out, nor where stairs go.
      if (GALLERY_WAYS.some((w) => w.h === h && Math.sign(w.a) === Math.sign(a) && Math.abs(w.d - e) < 3) || (a < 0 && h < TOP && e > 9 && e < 21) || (a > 0 && h > LOW && e > 19 && e < 31)) continue;
      r.decor(a, h, e);
    }
  }
  r.vault(-8, TOP, 36, 'east').vault(8, TOP, 5, 'west');
  r.b.barrel(8, 0, 20, 'trial_intersection_barrel');
}, { marks: ['gallery'] });
const ATRIUM = mold('atrium', 10, [-14, -1, 0, 14, 18, 20], [way('north', 0, 0, 21, 'gate', true), way('west', -15, LOW, 10), way('east', 15, LOW, 10), way('west', -15, MID, 6), way('east', 15, TOP, 13)], (r) => {
  r.shell('arch');
  for (const m of [-1, 1]) for (const h of [MID, TOP]) {
    for (const [d0, d1] of [[1, 3], [17, 19]]) r.fill(m * 5, h - 1, d0, m * 8, h - 1, d1, r.tile).fill(m * 5, h, d0, m * 5, h, d1, id('tuff_brick_wall'));
    r.fill(m * 9, h - 1, 1, m * 13, h - 1, 19, r.tile).fill(m * 9, h, 4, m * 9, h, 16, id('tuff_brick_wall')).fill(m * 9, h - 1, 4, m * 9, h - 1, 16, r.cut);
  }
  // Two great flights up to the middle storey, ladders to the top one.
  for (const m of [-1, 1]) {
    r.rise('north', m < 0 ? -8 : 6, m < 0 ? -6 : 8, 7, LOW, 6).fill(m * 6, MID - 1, 13, m * 8, MID - 1, 16, r.tile).clear(m * 9, MID, 13, m * 9, MID, 16).fill(m * 5, 0, 7, m * 5, 0, 12, id('polished_tuff'));
    r.fill(m * 13, TOP - 1, 9, m * 13, TOP - 1, 9, B.AIR).ladder(m * 13, MID, TOP - 1, 9, m < 0 ? 'east' : 'west');
    for (const d of [4, 10, 16]) r.col(m * 9, d, 0, 17);
  }
  // A pillar of copper that winds up through all of it, the oldest at its foot.
  r.fill(-2, 0, 8, 2, 0, 12, r.cut).fill(-1, 1, 9, 1, 1, 11, r.stone).fill(0, 2, 10, 0, 17, 10, id('chiseled_tuff'));
  for (let h = 2; h < 17; h++) for (let k = 0; k < 2; k++) { const t = h * 0.75 + k * Math.PI; r.put(Math.round(Math.cos(t) * 1.6), h, 10 + Math.round(Math.sin(t) * 1.6), r.cu('block', Math.max(0, 3 - (h >> 2)))); }
  for (const h of [5, 11, 16]) r.put(0, h, 10, r.bulb());
  r.b.barrel(12, 0, 1, 'trial_supply');
  r.turret(-3, 1, 18, 'south').put(-3, 0, 18, r.cut).turret(3, 1, 18, 'south').put(3, 0, 18, r.cut);
  for (const [a, h, d] of [[-13, 0, 2], [13, 0, 4], [-13, 0, 17], [13, 0, 18], [-11, 0, 19], [-13, 6, 2], [-13, 6, 14], [13, 6, 4], [13, 6, 14], [13, 6, 18], [-13, 12, 3], [-13, 12, 16], [13, 12, 3], [13, 12, 18]]) r.decor(a, h, d);
}, { marks: ['atrium'] });
const GATE = mold('gate', 10, [-9, -1, 0, 9, 18, 18], [way('west', -10, LOW, 8), way('east', 10, MID, 8)], (r) => {
  r.shell('arch').walks(1, 17);
  r.fill(-4, MID - 1, 15, 4, MID - 1, 17, r.tile).clear(-5, MID, 15, 5, MID, 17).fill(-4, MID, 15, 4, MID, 15, id('tuff_brick_wall'));
  for (const a of [-5, 5]) for (const d of [5, 11]) r.col(a, d, 0, 17);
  // Somebody broke in here long ago, and camped.
  for (let i = 0; i < 5; i++) r.fill(-3 + i % 2, 0, 17 - i, 3 - i, 3 - i, 17 - i, (x, y, z) => (r.page.chance(x, y, z, 108) < 0.75 - i * 0.1 ? id(r.page.chance(x, y, z, 109) < 0.5 ? 'cobbled_deepslate' : 'tuff') : -1));
  r.b.chest(-6, 0, 16, 'south', 'trial_entrance'); r.b.chest(6, 0, 16, 'south', 'trial_entrance', 1);
  r.b.barrel(8, 0, 12, 'trial_corridor');
  r.put(-7, 0, 13, id('campfire')).put(4, 0, 12, id('tuff'));
  r.ladder(8, LOW, MID - 1, 14, 'west').put(8, TOP - 1, 4, B.AIR).ladder(8, MID, TOP - 1, 4, 'west');
  for (const [a, h, d] of [[-8, 0, 3], [8, 0, 3], [-8, 0, 16], [-8, 6, 3], [-8, 6, 12], [8, 6, 13], [-8, 12, 6], [8, 12, 9], [-8, 12, 14]]) r.decor(a, h, d);
}, { marks: ['gate'] });

// --- Ways off it ---

const HALL = (name: string, weight: number, size: M['size'], ways: Way[], draw: (r: Room) => void, most: number): M => mold(name, weight, size, ways, (r) => { r.shell(); draw(r); }, { marks: ['side'], most });
const lamps = (r: Room, d: number): void => { r.put(-2, 2, d, r.bulb()).put(2, 2, d, r.bulb()); };
const HALLS: M[] = [
  HALL('straight', 30, [-2, -1, 0, 2, 4, 6], [way('north', 0, 0, 7, 'room')], (r) => { lamps(r, 3); r.decor(1, 0, 5); }, 6),
  HALL('corner', 12, [-2, -1, 0, 2, 4, 6], [way('west', -3, 0, 4, 'room')], (r) => { lamps(r, 1); r.decor(1, 0, 5); }, 3),
  HALL('up', 14, [-2, -1, 0, 2, 11, 9], [way('north', 0, 6, 10, 'room')], (r) => { r.fill(-1, 0, 8, 1, 5, 8, r.stone).rise('north', -1, 1, 2, 0, 6).put(-2, 2, 1, r.bulb()).put(2, 8, 8, r.bulb()); }, 3),
  HALL('down', 14, [-2, -7, 0, 2, 5, 9], [way('north', 0, -6, 10, 'room')], (r) => { r.fill(-1, -6, 1, 1, -1, 1, r.stone).rise('south', -1, 1, 7, -6, 6).put(-2, 2, 1, r.bulb()).put(2, -4, 8, r.bulb()); }, 3),
  HALL('fork', 6, [-4, -1, 0, 4, 5, 8], [way('west', -5, 0, 4, 'room'), way('east', 5, 0, 4, 'room')], (r) => { r.fill(-1, 0, 6, 1, 0, 7, r.cut).fill(0, 1, 7, 0, 4, 7, r.metal).put(0, 2, 7, r.bulb()).decor(3, 0, 7).decor(-3, 0, 7).decor(3, 0, 1); }, 1),
];

// --- Halls of the trials ---

const chamber = (name: string, size: M['size'], ways: Way[], draw: (r: Room) => void): M => mold(name, 30, size, ways, (r) => { r.shell(); draw(r); }, { marks: ['room'], most: 1, after: 1 });
const CHAMBERS: M[] = [
  // A workshop: a walk round it on the upper storey, things that hang on chains, something great in its middle.
  chamber('works', [-14, -1, 0, 14, 16, 28], [way('north', 0, 0, 29)], (r) => {
    for (const m of [-1, 1]) {
      r.fill(m * 11, 6, 1, m * 13, 6, 27, r.tile).fill(m * 11, 6, 1, m * 11, 6, 24, r.cut).fill(m * 11, 7, 1, m * 11, 7, 9, id('tuff_brick_wall')).fill(m * 11, 7, 13, m * 11, 7, 24, id('tuff_brick_wall'));
      r.rise('north', m < 0 ? -10 : 8, m < 0 ? -8 : 10, 4, 0, 7).fill(m * 8, 6, 11, m * 10, 6, 12, r.tile);
      for (const d of [6, 14, 24]) r.col(m * 11, d, 0, 15);
    }
    r.fill(-10, 6, 25, 10, 6, 27, r.tile).fill(-10, 6, 25, 10, 6, 25, r.cut).fill(-10, 7, 25, -4, 7, 25, id('tuff_brick_wall')).fill(4, 7, 25, 10, 7, 25, id('tuff_brick_wall'));
    r.fill(-2, 0, 12, 2, 0, 16, r.cut).fill(-1, 1, 13, 1, 4, 15, r.metal).fill(-1, 2, 12, 1, 3, 12, r.grate).fill(-1, 2, 16, 1, 3, 16, r.grate).fill(0, 5, 14, 0, 15, 14, id('iron_chain')).put(-1, 5, 13, r.bulb()).put(1, 5, 15, r.bulb());
    r.cover(-5, 7).cover(5, 8).cover(-6, 15).cover(6, 14).cover(0, 21).hanging(-5, 9, 18).hanging(5, 10, 11).hanging(4, 8, 21);
    r.spawner(-6, 0, 20, r.g.with.melee).spawner(6, 0, 20, r.g.with.small).spawner(0, 7, 26, r.g.with.ranged);
    r.vault(-7, 0, 27, 'south').vault(7, 0, 27, 'south').vault(-13, 7, 20, 'east').vault(13, 7, 20, 'west', true);
    r.b.barrel(13, 0, 26, 'trial_supply'); r.turret(-13, 0, 14, 'east').turret(13, 0, 10, 'west');
    for (const [a, h, d] of [[-13, 0, 1], [13, 0, 1], [-13, 0, 24], [-12, 7, 26], [12, 7, 26], [-13, 7, 2], [13, 7, 2]]) r.decor(a, h, d);
  }),
  // A breeze on a mound that once burst open.
  chamber('eruption', [-14, -1, 0, 14, 13, 28], [way('north', 0, 0, 29)], (r) => {
    r.fill(-3, 0, 11, 3, 0, 17, r.stone).fill(-2, 1, 12, 2, 1, 16, r.metal).spawner(0, 3, 14, 'breeze'); for (const a of [-2, 2]) for (const d of [12, 16]) r.put(a, 1, d, r.bulb());
    r.fill(-4, -1, 10, 4, -1, 10, r.grate).fill(-4, -1, 18, 4, -1, 18, r.grate).fill(-4, 13, 11, 4, 13, 17, r.grate);
    const quads = [0, 1, 2, 3, 4]; for (let i = 4; i > 0; i--) { const j = r.r.nextInt(i + 1); [quads[i], quads[j]] = [quads[j], quads[i]]; }
    [[-8, 7], [8, 7], [-7, 22], [8, 21]].forEach(([a, d], i) => {
      switch (quads[i]) {
        case 0: for (const [u, v, h] of [[-2, -1, 2], [1, -2, 4], [2, 1, 6], [-1, 2, 5]]) r.col(a + u, d + v, 0, h); break;
        case 1: r.fill(a - 2, 0, d - 1, a + 2, 1, d + 2, r.stone).fill(a - 2, 2, d + 2, a + 2, 2, d + 2, id('tuff_brick_wall')).rise('north', a - 1, a + 1, d - 2, 0, 2).turret(a, 2, d + 1, 'south'); break;
        case 2: r.fill(a - 2, 0, d - 2, a - 2, 3, d + 2, r.stone).fill(a - 1, 0, d + 2, a + 2, 2, d + 2, r.stone).put(a - 2, 2, d, r.bulb()).decor(a - 1, 0, d + 1).decor(a + 1, 0, d + 1); break;
        case 3: for (const u of [-2, 2]) for (const v of [-2, 2]) r.fill(a + u, 0, d + v, a + u, 3, d + v, r.metal); r.fill(a - 2, 4, d - 2, a + 2, 4, d + 2, r.grate).ladder(a + 1, 0, 4, d - 2, 'south').fill(a + 1, 0, d - 1, a + 1, 3, d - 1, r.metal); break;
        default: r.cover(a - 1, d).cover(a + 2, d + 1);
      }
    });
    r.spawner(-10, 0, 14, r.g.with.small).spawner(10, 0, 14, r.g.with.melee);
    r.fill(-13, 0, 21, -11, 2, 27, r.stone).rise('north', -13, -11, 18, 0, 3).fill(-10, 0, 27, -10, 2, 27, r.stone);
    r.vault(-5, 0, 27, 'south').vault(6, 0, 27, 'south').vault(13, 0, 7, 'west').vault(-13, 3, 24, 'east', true);
    r.fill(-9, 12, 14, 9, 12, 14, r.cut).fill(0, 12, 5, 0, 12, 23, r.cut);
    for (const a of [-13, 13]) for (const d of [4, 11, 17]) r.col(a, d, 0, 12);
    for (const [a, h, d] of [[-12, 0, 1], [12, 0, 1], [12, 0, 26], [13, 0, 20], [-12, 3, 27]]) r.decor(a, h, d);
  }),
  // A pedestal in the middle of a moat, four bridges to it.
  chamber('pedestal', [-16, -5, 0, 16, 11, 32], [way('west', -17, 0, 16), way('east', 17, 0, 16)], (r) => {
    r.fill(-15, -4, 1, 15, -1, 31, r.stone).fill(-15, -1, 1, 15, -1, 31, r.tile).clear(-8, -4, 8, 8, -1, 24).fill(-8, -4, 8, 8, -3, 24, B.WATER);
    r.fill(-4, -4, 12, 4, 1, 20, r.stone).fill(-4, 1, 12, 4, 1, 20, r.tile);
    for (const [u, v, to] of [[0, -1, 'north'], [0, 1, 'south'], [-1, 0, 'east'], [1, 0, 'west']] as const) {
      const box = (from: number, till: number, h0: number, h1: number, p: Paint) => (u ? r.fill(u * from, h0, 15, u * till, h1, 17, p) : r.fill(-1, h0, 16 + v * from, 1, h1, 16 + v * till, p));
      box(5, 8, -1, -1, r.cut); box(5, 5, 0, 0, r.b.stairs('tuff_brick', to)); box(4, 4, 1, 1, r.b.stairs('tuff_brick', to));
    }
    r.ladder(8, -4, -1, 10, 'west').ladder(-8, -4, -1, 22, 'east');
    for (const a of [-4, 4]) for (const d of [12, 20]) r.col(a, d, 2, 10);
    r.spawner(0, 2, 16, r.g.with.melee).vault(-2, 2, 20, 'south').put(0, 2, 20, r.bulb()).vault(2, 2, 20, 'south');
    r.spawner(-12, 0, 27, r.g.with.ranged).spawner(12, 0, 5, r.g.with.small).spawner(12, 0, 27, r.g.with.ranged);
    r.cover(-12, 6).cover(-12, 21).cover(12, 11).cover(12, 21).cover(-6, 28).cover(6, 4);
    r.vault(-7, 0, 1, 'north').vault(0, 0, 31, 'south', true).put(-2, 0, 31, r.bulb()).put(2, 0, 31, r.bulb());
    r.turret(-15, 0, 10, 'east').turret(15, 0, 22, 'west');
    for (const a of [-15, 15]) for (const d of [5, 27]) r.col(a, d, 0, 10);
    r.b.barrel(15, 0, 31, 'trial_supply');
    for (const [a, h, d] of [[-15, 0, 1], [15, 0, 1], [-15, 0, 31], [-10, 0, 31], [10, 0, 31], [-14, 0, 13], [15, 0, 13]]) r.decor(a, h, d);
  }),
  // It winds up round the middle: every corner lies higher than the one before.
  chamber('slant', [-14, -1, 0, 14, 15, 28], [way('east', 15, 0, 5)], (r) => {
    r.fill(-13, 0, 13, -5, 2, 27, r.stone).fill(-13, 2, 13, -5, 2, 27, r.tile).rise('north', -11, -7, 10, 0, 3);
    r.fill(0, 0, 19, 13, 5, 27, r.stone).fill(0, 5, 19, 13, 5, 27, r.tile).fill(-4, 0, 19, -1, 2, 27, r.stone).rise('east', 21, 25, -3, 3, 3);
    r.fill(-4, 3, 19, -1, 3, 20, r.stone).fill(-4, 3, 26, -1, 3, 27, r.stone);
    r.fill(5, 8, 10, 13, 8, 15, r.tile).fill(5, 8, 10, 13, 8, 10, r.cut).fill(5, 8, 10, 5, 8, 15, r.cut).rise('south', 8, 12, 18, 6, 3, false).fill(5, 9, 10, 13, 9, 10, id('tuff_brick_wall')).fill(5, 9, 10, 5, 9, 15, id('tuff_brick_wall'));
    for (const [a, d] of [[5, 10], [13, 10], [9, 10]]) r.col(a, d, 0, 7);
    r.fill(-1, 0, 13, 1, 14, 15, r.stone); for (const [a, d] of [[-1, 13], [1, 13], [-1, 15], [1, 15]]) r.col(a, d, 0, 14);
    r.fill(-13, 3, 13, -12, 3, 13, id('tuff_brick_wall')).fill(-5, 3, 13, -5, 3, 18, id('tuff_brick_wall')).fill(0, 6, 19, 6, 6, 19, id('tuff_brick_wall'));
    r.spawner(-9, 3, 22, r.g.with.melee).spawner(7, 6, 23, r.g.with.ranged).spawner(9, 0, 14, r.g.with.small);
    r.vault(-13, 3, 17, 'east').vault(8, 6, 27, 'south').vault(9, 0, 18, 'south').vault(13, 9, 13, 'west', true);
    r.cover(-9, 5).cover(6, 5).turret(-13, 0, 6, 'east').put(-4, 0, 18, r.bulb()).put(4, 0, 18, r.bulb());
    r.b.chest(12, 0, 17, 'west', 'trial_supply');
    for (const [a, h, d] of [[-13, 0, 1], [13, 0, 1], [-13, 3, 27], [-6, 3, 27], [13, 6, 27], [13, 6, 21], [12, 0, 12], [3, 0, 18]]) r.decor(a, h, d);
  }),
  // Thick columns, and a way from top to top.
  chamber('columns', [-12, -1, 0, 12, 17, 28], [way('east', 13, 0, 9)], (r) => {
    for (const a of [-7, 7]) for (const d of [6, 14, 22]) r.fill(a - 1, 0, d - 1, a + 1, 6, d + 1, r.metal).fill(a - 1, 0, d - 1, a + 1, 0, d + 1, id('chiseled_tuff_bricks')).fill(a - 2, 7, d - 2, a + 2, 7, d + 2, r.tile).put(a - 1, 3, d - 1, r.bulb()).put(a + 1, 3, d + 1, r.bulb());
    r.fill(-1, 0, 13, 1, 16, 15, r.stone).fill(-4, 7, 13, 4, 7, 15, r.tile).clear(-1, 8, 13, 1, 10, 13).put(0, 9, 14, r.bulb());
    for (const a of [-7, 7]) for (const d of [10, 18]) r.fill(a - 1, 7, d - 1, a + 1, 7, d + 1, r.grate);
    r.fill(-4, 7, 21, 4, 7, 23, r.grate).ladder(-7, 0, 7, 4, 'south');
    r.spawner(0, 0, 8, r.g.with.melee).spawner(0, 0, 20, r.g.with.small).spawner(7, 8, 22, r.g.with.ranged);
    r.vault(-11, 0, 10, 'east').vault(11, 0, 18, 'west').vault(0, 0, 27, 'south').vault(-7, 8, 24, 'south', true).fill(-8, 8, 25, -6, 10, 25, r.stone);
    for (const a of [-11, 11]) for (const d of [5, 23]) r.col(a, d, 0, 16);
    r.turret(-11, 0, 18, 'east').turret(11, 0, 13, 'west'); r.b.barrel(-11, 0, 27, 'trial_supply');
    for (const [a, h, d] of [[-11, 0, 1], [11, 0, 1], [11, 0, 27], [-4, 0, 27], [4, 0, 27], [7, 8, 5], [-8, 8, 14]]) r.decor(a, h, d);
  }),
  // A pit with pools in its floor, bridges over it.
  chamber('basin', [-12, -9, 0, 12, 10, 28], [way('west', -13, 0, 26)], (r) => {
    r.fill(-11, -8, 1, 11, -1, 27, r.stone).fill(-11, -1, 1, 11, -1, 27, r.tile).clear(-9, -6, 5, 9, -1, 23).fill(-9, -7, 5, 9, -7, 23, r.tile);
    r.fill(3, -8, 7, 8, -7, 11, B.WATER).fill(-8, -8, 18, -3, -7, 21, B.WATER);
    r.fill(-1, -1, 5, 1, -1, 23, r.cut).fill(-9, -1, 13, 9, -1, 15, r.grate).fill(-1, -6, 13, 1, -2, 15, r.metal);
    for (const [a, d] of [[-5, 9], [5, 19]]) r.fill(a - 1, -6, d - 1, a + 1, -4, d + 1, r.stone).fill(a - 2, -6, d, a - 2, -6, d, id('polished_tuff')).put(a - 2, -5, d + 1, id('polished_tuff'));
    r.ladder(9, -6, -1, 10, 'west').ladder(-9, -6, -1, 17, 'east');
    r.spawner(-5, -3, 9, r.g.with.small).spawner(5, -3, 19, r.g.with.small).spawner(0, 0, 14, r.g.with.melee).spawner(7, 0, 26, r.g.with.ranged);
    r.vault(-5, -6, 23, 'south').vault(5, -6, 23, 'south').vault(11, 0, 14, 'west').vault(-9, -6, 10, 'east', true);
    for (const a of [-11, 11]) for (const d of [4, 20]) r.col(a, d, 0, 9);
    r.put(-9, -5, 14, r.bulb()).put(9, -5, 14, r.bulb()).turret(-11, 0, 10, 'east'); r.b.barrel(9, -6, 22, 'trial_supply');
    for (const [a, h, d] of [[-11, 0, 1], [11, 0, 1], [11, 0, 27], [-3, -6, 5], [9, -6, 6], [0, -6, 22], [11, 0, 9]]) r.decor(a, h, d);
  }),
  // High and narrow: a walk that climbs round its walls, a storey for every two sides.
  chamber('tower', [-9, -1, 0, 9, 23, 16], [], (r) => {
    r.fill(-1, 0, 7, 1, 22, 9, r.stone); for (let h = 3; h < 22; h += 5) for (const [a, d] of [[-1, 7], [1, 9], [-1, 9], [1, 7]]) r.put(a, h, d, r.bulb());
    const slab = (a0: number, h: number, d0: number, a1: number, d1: number) => r.fill(a0, h - 1, d0, a1, h - 1, d1, r.tile);
    // Left, back, right, front: three steps each, then level to the corner.
    for (let i = 0, h = 0; i < 6; i++, h += 3) {
      if (i % 4 === 0) { slab(-8, h + 3, 4, -6, 15); r.fill(-8, h, 4, -6, h + 2, 6, B.AIR).rise('north', -8, -6, 4, h, 3, h === 0); }
      else if (i % 4 === 1) { slab(-5, h + 3, 13, 8, 15); r.fill(-5, h, 13, -3, h + 2, 15, B.AIR).rise('east', 13, 15, -5, h, 3, false); }
      else if (i % 4 === 2) { slab(6, h + 3, 1, 8, 12); r.fill(6, h, 10, 8, h + 2, 12, B.AIR).rise('south', 6, 8, 12, h, 3, false); }
      else { slab(-8, h + 3, 1, 5, 3); r.fill(3, h, 1, 5, h + 2, 3, B.AIR).rise('west', 1, 3, 5, h, 3, false); }
    }
    r.spawner(-3, 0, 11, r.g.with.melee).spawner(4, 0, 5, r.g.with.small).spawner(7, 9, 2, r.g.with.ranged);
    r.vault(3, 0, 15, 'south').vault(-7, 3, 15, 'south').vault(-8, 12, 2, 'east').vault(7, 18, 15, 'south', true).vault(8, 6, 14, 'west');
    r.put(-3, 0, 1, r.bulb()).put(3, 0, 1, r.bulb()); r.b.chest(8, 0, 14, 'west', 'trial_supply');
    for (const [a, h, d] of [[8, 0, 1], [8, 0, 9], [-8, 15, 12], [-3, 12, 1], [8, 9, 6]]) r.decor(a, h, d);
  }),
  // The breeze's own: platforms at all heights about a middle one.
  chamber('winds', [-12, -1, 0, 12, 15, 24], [way('north', 6, 0, 25)], (r) => {
    r.fill(-4, 0, 8, 4, 1, 16, r.stone).fill(-3, 2, 9, 3, 2, 15, r.cut).rise('north', -3, 3, 7, 0, 2).rise('north', -2, 2, 9, 2, 1).spawner(0, 3, 12, 'breeze'); for (const a of [-4, 4]) for (const d of [8, 12, 16]) r.put(a, 1, d, r.bulb());
    for (const [a, h, d] of [[-9, 3, 5], [9, 4, 5], [-9, 5, 19], [9, 2, 19], [-9, 7, 12], [9, 8, 12], [0, 6, 20], [0, 8, 4]]) r.hanging(a, h, d).fill(a - 2, h, d, a + 2, h, d, r.cut);
    for (const a of [-11, 11]) for (const d of [1, 9, 15, 23]) r.col(a, d, 0, 14);
    r.spawner(-8, 0, 20, r.g.with.small).spawner(8, 0, 4, r.g.with.melee);
    r.vault(-5, 0, 23, 'south').vault(11, 0, 12, 'west').vault(-11, 0, 12, 'east', true).cover(-7, 6).cover(7, 19).turret(0, 0, 23, 'south');
    r.b.barrel(-10, 0, 23, 'trial_supply');
    for (const [a, h, d] of [[-10, 0, 1], [10, 0, 1], [10, 0, 23], [-2, 0, 23]]) r.decor(a, h, d);
  }),
];

// --- Small ones, and what has fallen in ---

const small = (name: string, weight: number, size: M['size'], ways: Way[], draw: (r: Room) => void, most = 1): M => mold(name, weight, size, ways, (r) => { r.shell(); draw(r); }, { marks: ['room'], most, after: 1 });
const SMALL: M[] = [
  small('strings', 12, [-3, -1, 0, 3, 5, 18], [], (r) => {
    r.snare(-2, 2, 0, 4, 'west').snare(-2, 2, 0, 8, 'east').snare(-2, 2, 0, 12, 'west');
    for (const d of [2, 6, 10, 14]) for (const m of [-1, 1]) r.col(m * 2, d, 0, 4).put(m * 2, 3, d, r.bulb());
    r.vault(0, 0, 17, 'south').decor(-2, 0, 16).decor(2, 0, 16);
  }),
  small('den', 14, [-7, -1, 0, 7, 8, 14], [way('west', -8, 0, 7)], (r) => {
    for (const a of [-4, 4]) for (const d of [3, 11]) r.col(a, d, 0, 7);
    r.spawner(0, 0, 7, r.g.seed % 2 ? r.g.with.small : r.g.with.melee).vault(0, 0, 13, 'south').fill(-6, 4, 6, 6, 4, 8, B.AIR).hanging(0, 5, 7);
    r.decor(-6, 0, 1).decor(6, 0, 1).decor(6, 0, 13).decor(-6, 0, 13).turret(6, 0, 7, 'west');
  }, 2),
  small('shaft', 10, [-5, -13, 0, 5, 6, 10], [], (r) => {
    // One way down is to jump from ledge to ledge, the other a ladder.
    r.fill(-4, -1, 1, 4, -1, 3, r.tile).fill(-4, 0, 3, -3, 0, 3, id('tuff_brick_wall')).fill(-4, -4, 4, -2, -4, 9, r.grate).fill(-1, -7, 6, 4, -7, 9, r.grate).fill(-4, -10, 7, -2, -10, 9, r.stone);
    r.put(4, -1, 3, B.AIR).ladder(4, -12, -1, 3, 'west').put(-4, -5, 4, r.bulb()).put(4, -9, 9, r.bulb());
    r.spawner(1, -12, 6, r.g.with.small).vault(-4, -12, 4, 'east').decor(4, -12, 9).decor(-4, -3, 9).decor(4, -6, 9);
  }),
  small('quarters', 10, [-7, -1, 0, 7, 5, 12], [], (r) => {
    for (const m of [-1, 1]) for (const d of [2, 6, 10]) { r.b.bed(m * 5, 0, d, m < 0 ? 'west' : 'east'); r.fill(m * 4, 0, d + 1 > 11 ? d - 1 : d + 1, m * 6, 2, d + 1 > 11 ? d - 1 : d + 1, id('tuff_brick_wall')); }
    r.fill(-1, 0, 5, 1, 0, 7, r.cut).put(0, 1, 6, id('candle')).fill(-3, 4, 6, 3, 4, 6, r.cut).put(0, 3, 6, id('lantern_hanging'));
    r.b.chest(0, 0, 11, 'south', 'trial_supply'); r.b.barrel(-2, 0, 11, 'trial_corridor'); r.b.barrel(2, 0, 11, 'trial_corridor'); r.decor(-2, 0, 1).decor(2, 0, 1);
  }),
  // What is to be seen is a vault; behind a door of copper there is one for ominous keys.
  small('secret', 12, [-4, -1, 0, 4, 5, 13], [], (r) => {
    r.fill(-3, 0, 7, 3, 4, 7, r.stone).put(-2, 1, 7, r.grate).put(2, 1, 7, r.grate).vault(-3, 0, 4, 'east').put(3, 0, 4, r.cut).put(3, 1, 4, r.bulb());
    r.vault(0, 0, 12, 'south', true).put(-3, 0, 12, r.bulb()).put(3, 0, 12, r.bulb()).put(0, 2, 7, r.cut).decor(-3, 0, 8).decor(3, 0, 8).decor(3, 0, 1);
    r.b.door(0, 0, 7, 'waxed_copper');
  }),
];
const LAST: M[] = [mold('rubble', 10, [-2, -1, 0, 2, 5, 4], [], (r) => {
  r.shell(); r.fill(-1, 0, 1, 1, 4, 3, (x, y, z) => { const [a, h, d] = r.b.f.into(x, y, z); return h < d * 1.6 - 1 + r.page.chance(a, h, d, 110) * 1.4 && !(a === 0 && h < 2 && d < 3) ? id(r.page.chance(x, y, z, 109) < 0.4 ? 'cobbled_deepslate' : r.page.chance(x, y, z, 111) < 0.5 ? 'tuff' : BRICK) : B.AIR; });
  if (r.g.seed % 5 < 2) r.b.chest(0, 0, 2, 'south', 'trial_reward'); else r.decor(0, 0, 2);
}, { marks: ['room'] })];

/** Where a breeze waits: one of them at least. */
const BREEZY = /^(eruption|winds)$/;
/** Halls for the trials there have to be at least. */
const ENOUGH = 4;
export function greatChambers(s: Start): Plan | null {
  const y = -40 + s.r.nextInt(20);
  if (s.land.surface(s.x, s.z) < 45) return null;
  let best: { all: G[]; halls: number; kinds: Trial } | null = null;
  for (let i = 0; i < 12; i++) {
    const r = new Random(s.seed + i * 104729), kinds: Trial = { melee: r.pick(['zombie', 'husk', 'spider']), small: r.pick(['slime', 'cave_spider', 'silverfish', 'baby_zombie']), ranged: r.pick(['skeleton', 'stray', 'bogged']) };
    const all = grow<Trial>(END, new Frame(s.x, y, s.z, turnAt(r.nextInt(4))), { molds: [CROSSING, GALLERY, ATRIUM, GATE, ...HALLS, ...CHAMBERS, ...SMALL], r, most: 46, steps: 12, reach: 114, gap: 1, last: LAST, fits: (b) => b.y0 > -60 && b.y1 < 24 && b.y1 < s.land.surface(b.x0 + b.x1 >> 1, b.z0 + b.z1 >> 1) - 8, with: kinds });
    if (!all.some((g) => g.mold === GALLERY)) continue;
    const halls = all.filter((g) => CHAMBERS.includes(g.mold)).length + (all.some((g) => g.mold === GATE) ? 0.5 : 0) - (all.some((g) => BREEZY.test(g.mold.name)) ? 0 : 3);
    if (!best || halls > best.halls) best = { all, halls, kinds };
    if (best.halls > ENOUGH) break;
  }
  if (!best || best.halls < 2) return null;
  const { all, kinds } = best;
  return { parts: partsOf(all), heart: [s.x, y + 1, s.z], variant: `${kinds.melee}_${kinds.small}_${kinds.ranged}` };
}
