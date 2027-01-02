import * as B from '../../blocks';
import type { Horizontal } from '../../blocks';
import { grow, partsOf, type Grown, type Mold } from './grow';
import { mixed, turnAt } from './ground';
import { greatChambers } from './chambers';
import { TRIAL_FIELDS, type Kind, type Plan, type Start } from './index';
import { Random } from '../random';
import { block, Brush, Frame, type Page, type Paint } from './page';

/**
 * Trial chambers: halls of tuff and copper between y -40 and -20, a court in
 * their middle, arenas with trial spawners round it, and behind each arena a
 * vault that opens to a key. Which creatures wait is settled for the whole of
 * one: a kind that comes close, a small one, one that shoots; and breezes.
 * These are the small ones of worlds from before generator version 7, which
 * stay where somebody has been; for the others see chambers.ts.
 */

interface Trial { melee: string; small: string; ranged: string }
type G = Grown<Trial>;
const id = block, rs = B.rsBlock;
const tuff = (page: Page): Paint => mixed(page, 101, [id('tuff_bricks'), 0.62], [id('polished_tuff'), 0.28], id('chiseled_tuff_bricks'));
const COPPER = ['waxed_copper_block', 'waxed_exposed_copper', 'waxed_weathered_copper', 'waxed_oxidized_copper'];
/** Copper of one age for a whole piece, now and then of the next. */
const metal = (g: G, page: Page): Paint => { const n = g.seed % 4; return mixed(page, 102, [id(COPPER[n]), 0.75], id(COPPER[(n + 1) % 4])); };
const cut = (g: G): number => id(['waxed_cut_copper', 'waxed_exposed_cut_copper', 'waxed_weathered_cut_copper', 'waxed_oxidized_cut_copper'][g.seed % 4]);
const grate = (g: G): number => id(['waxed_copper_grate', 'waxed_exposed_copper_grate', 'waxed_weathered_copper_grate', 'waxed_oxidized_copper_grate'][g.seed % 4]);
const bulb = (g: G, lit = true): number => id(`${['waxed_copper_bulb', 'waxed_exposed_copper_bulb', 'waxed_weathered_copper_bulb', 'waxed_oxidized_copper_bulb'][g.seed % 4]}${lit ? '_lit' : ''}`);

function shell(b: Brush, g: G, page: Page): void {
  const [a0, h0, d0, a1, h1, d1] = g.mold.size;
  b.fill(a0, h0, d0, a1, h1, d1, tuff(page)).fill(a0 + 1, h0 + 1, d0 + 1, a1 - 1, h1 - 1, d1 - 1, B.AIR).fill(a0 + 1, h0, d0 + 1, a1 - 1, h0, d1 - 1, (x, y, z) => { const [a, , d] = b.f.into(x, y, z); return (a + d) % 4 === 0 ? id('chiseled_tuff') : (a % 4 === 0 || d % 4 === 0) ? id('polished_tuff') : id('tuff_bricks'); });
  door(b, g, 0, 0, 0, 'south');
  g.mold.ways.forEach((w, i) => { if (g.open[i]) { const [sa, sd] = w.to === 'north' ? [0, -1] : w.to === 'south' ? [0, 1] : w.to === 'east' ? [-1, 0] : [1, 0]; door(b, g, w.a + sa, w.h, w.d + sd, w.to); } });
}
/** Three wide and three high, with a lintel of copper. */
function door(b: Brush, g: G, a: number, h: number, d: number, to: Horizontal): void {
  const [u, v] = to === 'north' || to === 'south' ? [1, 0] : [0, 1];
  b.fill(a - u, h, d - v, a + u, h + 2, d + v, B.AIR).fill(a - u * 2, h, d - v * 2, a - u * 2, h + 3, d - v * 2, cut(g)).fill(a + u * 2, h, d + v * 2, a + u * 2, h + 3, d + v * 2, cut(g)).fill(a - u, h + 3, d - v, a + u, h + 3, d + v, cut(g)).put(a, h + 3, d, bulb(g));
}
const spawner = (b: Brush, page: Page, a: number, h: number, d: number, mob: string): void => { const [x, y, z] = b.f.at(a, h, d); page.trial(x, y, z, mob); };
const vault = (b: Brush, page: Page, a: number, h: number, d: number, w: Horizontal, ominous = false): void => { const [x, y, z] = b.f.at(a, h, d); page.vault(x, y, z, b.f.way(w), ominous); };
const slab = (base: string, half: 'bottom' | 'top' = 'bottom'): number => B.shapeBlock({ kind: 'slab', base, half });
const dispenser = (b: Brush, page: Page, a: number, h: number, d: number, w: Horizontal, loot: string): void => { const [x, y, z] = b.f.at(a, h, d); page.chest(x, y, z, rs({ kind: 'dispenser', facing: b.f.way(w), triggered: false }), loot, b.seedAt(x, y, z)); };

// --- Passages ---

const PASSAGES: Mold<Trial>[] = [
  { name: 'passage', weight: 30, size: [-3, -1, 0, 3, 5, 10], ways: [{ a: 0, h: 0, d: 11, to: 'north' }, { a: -4, h: 0, d: 5, to: 'west' }, { a: 4, h: 0, d: 5, to: 'east' }],
    draw: (b, g, page) => {
      shell(b, g, page);
      for (const d of [2, 8]) for (const m of [-1, 1]) b.fill(m * 2, 0, d, m * 2, 4, d, metal(g, page)).put(m * 2, 3, d, bulb(g));
      b.fill(-1, 5, 1, 1, 5, 9, grate(g)).put(0, 5, 5, bulb(g, false));
      if (!g.open[1]) b.pot(-2, 0, 4, 'trial_pot_corridor').pot(-2, 0, 6, 'trial_pot_corridor'); else b.pot(2, 0, 1, 'trial_pot_corridor');
      if (!g.open[2]) { if (g.seed % 3 === 0) b.chest(2, 0, 5, 'west', 'trial_corridor'); else b.put(2, 0, 5, id('polished_tuff')).put(2, 1, 5, id('candle')); }
    } },
  { name: 'snare', weight: 12, most: 3, after: 1, size: [-3, -1, 0, 3, 5, 12], ways: [{ a: 0, h: 0, d: 13, to: 'north' }],
    draw: (b, g, page) => {
      shell(b, g, page);
      // Plates along the way, and arrows from both sides for those who run.
      for (const [d, m] of [[4, -1], [8, 1]] as const) {
        const e = b.f.way('east'), w = b.f.way('west');
        b.fill(-3, 0, d, -3, 0, d, id('chiseled_tuff_bricks')).fill(3, 0, d, 3, 0, d, id('chiseled_tuff_bricks')).put(-2, 0, d, rs({ kind: 'hook', facing: e, attached: true, powered: false })).fill(-1, 0, d, 1, 0, d, rs({ kind: 'string', attached: true, disarmed: false, powered: false })).put(2, 0, d, rs({ kind: 'hook', facing: w, attached: true, powered: false }));
        dispenser(b, page, 3 * m, 1, d, m < 0 ? 'east' : 'west', 'trial_dispenser_corridor');
      }
      for (const d of [2, 6, 10]) for (const m of [-1, 1]) b.fill(m * 2, 0, d, m * 2, 4, d, cut(g)).put(m * 2, 3, d, bulb(g));
      b.barrel(2, 0, 11, 'trial_supply').pot(-2, 0, 11, 'trial_pot_corridor');
    } },
  { name: 'turn', weight: 16, size: [-3, -1, 0, 3, 5, 6], ways: [{ a: -4, h: 0, d: 3, to: 'west' }], draw: (b, g, page) => { shell(b, g, page); b.pot(2, 0, 5, 'trial_pot_corridor').pot(2, 0, 4, 'trial_pot_corridor').put(2, 0, 1, id('polished_tuff')).put(2, 1, 1, bulb(g)).fill(-1, 5, 2, 1, 5, 4, grate(g)); } },
  { name: 'flight', weight: 12, most: 3, size: [-3, -7, 0, 3, 5, 12], ways: [{ a: 0, h: -6, d: 13, to: 'north' }],
    draw: (b, g, page) => {
      b.fill(-3, -7, 0, 3, 5, 12, tuff(page)); door(b, g, 0, 0, 0, 'south');
      b.fill(-2, 0, 1, 2, 4, 2, B.AIR);
      for (let i = 0; i < 6; i++) b.fill(-2, -1 - i, 3 + i, 2, 4 - i, 3 + i, B.AIR).fill(-1, -1 - i, 3 + i, 1, -1 - i, 3 + i, b.stairs('tuff_brick', 'south')).fill(-2, -1 - i, 3 + i, -2, -1 - i, 3 + i, cut(g)).fill(2, -1 - i, 3 + i, 2, -1 - i, 3 + i, cut(g));
      b.fill(-2, -6, 9, 2, -2, 11, B.AIR); if (g.open[0]) door(b, g, 0, -6, 12, 'north');
      b.put(-2, 2, 1, bulb(g)).put(2, 2, 1, bulb(g)).put(-2, -3, 11, bulb(g)).put(2, -3, 11, bulb(g)).pot(2, -6, 10, 'trial_pot_corridor');
    } },
  { name: 'junction', weight: 14, most: 3, size: [-6, -1, 0, 6, 7, 12], ways: [{ a: 0, h: 0, d: 13, to: 'north' }, { a: -7, h: 0, d: 6, to: 'west' }, { a: 7, h: 0, d: 6, to: 'east' }],
    draw: (b, g, page) => {
      shell(b, g, page);
      for (const a of [-4, 4]) for (const d of [2, 10]) b.fill(a, 0, d, a, 6, d, metal(g, page)).put(a, 3, d, bulb(g));
      b.fill(-1, 0, 5, 1, 0, 7, cut(g)).put(0, 0, 6, id('chiseled_tuff')).put(0, 6, 6, id('iron_chain')).put(0, 5, 6, id('lantern_hanging')).chest(0, 1, 6, 'south', 'trial_intersection').barrel(5, 0, 1, 'trial_intersection_barrel').barrel(-5, 0, 11, 'trial_supply').pot(5, 0, 11, 'trial_pot_corridor').fill(-3, 7, 3, 3, 7, 9, grate(g));
    } },
];

// --- Arenas: every one has a way on to a room with a vault ---

const arena = (name: string, size: Mold<Trial>['size'], ways: Mold<Trial>['ways'], draw: Mold<Trial>['draw'], weight = 16, most = 2): Mold<Trial> => ({ name, weight, most, after: 1, size, ways: ways.map((w) => ({ ...w, kind: 'reward' })), draw });
const ARENAS: Mold<Trial>[] = [
  arena('columns', [-9, -1, 0, 9, 9, 18], [{ a: 0, h: 0, d: 19, to: 'north' }], (b, g, page) => {
    shell(b, g, page);
    for (const a of [-5, 0, 5]) for (const d of [4, 9, 14]) if (a || d !== 9) b.fill(a, 0, d, a, 8, d, metal(g, page)).put(a, 0, d, id('chiseled_tuff_bricks')).put(a, 4, d, bulb(g)).put(a, 8, d, id('chiseled_tuff_bricks'));
    b.fill(-1, 0, 8, 1, 0, 10, cut(g)); spawner(b, page, 0, 1, 9, g.with.melee); spawner(b, page, -7, 0, 14, g.with.melee); spawner(b, page, 7, 0, 5, g.with.ranged);
    b.fill(-3, 9, 5, 3, 9, 13, grate(g)).pot(-8, 0, 1, 'trial_pot_corridor').pot(8, 0, 17, 'trial_pot_corridor');
  }),
  arena('steps', [-9, -1, 0, 9, 11, 18], [{ a: 0, h: 0, d: 19, to: 'north' }], (b, g, page) => {
    shell(b, g, page);
    // Ledges on both sides for those who shoot, stairs up to them.
    for (const m of [-1, 1]) { b.fill(m * 8, 0, 1, m * 6, 3, 17, tuff(page)).fill(m * 6, 4, 1, m * 6, 4, 17, slab('tuff_brick')).fill(m * 5, 0, 1, m * 5, 0, 17, slab('polished_tuff')); for (let i = 0; i < 4; i++) b.fill(m * 6, i, 2 + i, m * 7, i, 2 + i, b.stairs('tuff_brick', 'north')).fill(m * 6, i + 1, 2 + i, m * 7, 4, 2 + i, B.AIR).fill(m * 6, 4, 2 + i, m * 6, 4, 2 + i, B.AIR); b.fill(m * 6, 0, 1, m * 7, 4, 1, B.AIR); spawner(b, page, m * 7, 4, 11, g.with.ranged); for (const d of [8, 14]) b.fill(m * 8, 4, d, m * 8, 9, d, metal(g, page)).put(m * 8, 7, d, bulb(g)); }
    b.fill(-2, 0, 7, 2, 0, 11, slab('waxed_cut_copper')); b.put(0, 0, 9, cut(g)); spawner(b, page, 0, 1, 9, g.with.small); spawner(b, page, 0, 0, 15, g.with.melee); b.fill(-2, 11, 3, 2, 11, 15, grate(g));
    b.put(-3, 0, 16, bulb(g)).put(3, 0, 16, bulb(g));
  }),
  arena('winds', [-10, -1, 0, 10, 13, 20], [{ a: 0, h: 0, d: 21, to: 'north' }], (b, g, page) => {
    shell(b, g, page);
    // The breeze's own: platforms at all heights about a middle one.
    b.fill(-3, 0, 7, 3, 1, 13, tuff(page)).fill(-2, 2, 8, 2, 2, 12, cut(g)); spawner(b, page, 0, 3, 10, 'breeze');
    for (const [a, h, d] of [[-7, 3, 4], [7, 4, 4], [-7, 5, 16], [7, 2, 16], [-7, 7, 10], [7, 8, 10], [0, 6, 17], [0, 7, 3]]) b.fill(a - 1, h, d - 1, a + 1, h, d + 1, grate(g)).put(a, h, d, id('chiseled_tuff_bricks')).fill(a, h + 1, d, a, 12, d, id('iron_chain'));
    for (const a of [-9, 9]) for (const d of [1, 10, 19]) b.fill(a, 0, d, a, 12, d, metal(g, page)).put(a, 3, d, bulb(g)).put(a, 8, d, bulb(g));
    b.fill(-3, 0, 6, 3, 0, 6, b.stairs('tuff_brick', 'north')).fill(-3, 1, 7, 3, 1, 7, b.stairs('tuff_brick', 'north')).pot(-8, 0, 2, 'trial_pot_corridor').barrel(8, 0, 18, 'trial_supply');
  }, 20, 2),
  arena('basin', [-9, -5, 0, 9, 7, 18], [{ a: 0, h: 0, d: 19, to: 'north' }], (b, g, page) => {
    shell(b, g, page);
    // A pit one drops into, bridges over it, ladders out.
    b.fill(-8, -4, 1, 8, -1, 17, tuff(page)).fill(-6, -4, 3, 6, -1, 15, B.AIR).fill(-1, -1, 3, 1, -1, 15, cut(g)).fill(-6, -1, 8, 6, -1, 10, grate(g)).fill(-6, -4, 3, -4, -4, 5, B.WATER);
    for (const d of [3, 15]) b.fill(4, -4, d, 4, -1, d, b.facing('ladder', d === 3 ? 'north' : 'south'));
    spawner(b, page, -4, -4, 12, g.with.small); spawner(b, page, 4, -4, 7, g.with.small); spawner(b, page, 0, 0, 9, g.with.melee); spawner(b, page, 7, 0, 16, g.with.ranged);
    for (const a of [-8, 8]) for (const d of [4, 14]) b.fill(a, 0, d, a, 6, d, metal(g, page)).put(a, 4, d, bulb(g));
    for (const [a, d] of [[-5, 9], [5, 9]]) b.put(a, -4, d, bulb(g)); b.fill(-3, 7, 5, 3, 7, 13, grate(g)); b.pot(6, -4, 15, 'trial_pot_corridor');
  }),
  arena('stage', [-8, -1, 0, 8, 8, 16], [{ a: 0, h: 2, d: 17, to: 'north' }], (b, g, page) => {
    shell(b, g, page);
    b.fill(-7, 0, 9, 7, 1, 15, tuff(page)).fill(-2, 0, 7, 2, 0, 7, b.stairs('tuff_brick', 'north')).fill(-2, 1, 8, 2, 1, 8, b.stairs('tuff_brick', 'north')).fill(-2, 0, 8, 2, 0, 8, id('tuff_bricks'));
    for (const a of [-7, 7]) b.fill(a, 2, 9, a, 7, 9, metal(g, page)).put(a, 5, 9, bulb(g)); for (const a of [-5, 5]) b.fill(a, 0, 3, a, 7, 3, metal(g, page)).put(a, 3, 3, bulb(g));
    spawner(b, page, -4, 2, 12, g.with.ranged); spawner(b, page, 4, 2, 12, g.with.ranged); spawner(b, page, 0, 0, 4, g.with.melee); b.pot(-7, 0, 1, 'trial_pot_corridor').pot(7, 0, 8, 'trial_pot_corridor').fill(-3, 8, 4, 3, 8, 12, grate(g));
  }),
];
const REWARDS: Mold<Trial>[] = [
  { name: 'treasury', weight: 10, marks: ['reward'], size: [-4, -1, 0, 4, 5, 8], ways: [{ a: -5, h: 0, d: 4, to: 'west' }],
    draw: (b, g, page) => { shell(b, g, page); b.fill(-2, 0, 7, 2, 0, 7, cut(g)).fill(-1, 1, 7, 1, 4, 7, metal(g, page)); vault(b, page, 0, 1, 7, 'south'); b.put(-2, 1, 7, bulb(g)).put(2, 1, 7, bulb(g)).put(3, 0, 1, bulb(g)).chest(3, 0, 4, 'west', 'trial_corridor').fill(-1, 5, 3, 1, 5, 5, grate(g)); if (g.seed % 5 === 0) { b.fill(4, 1, 2, 4, 1, 2, id('waxed_copper_grate')); } } },
  // The same from the front; the wall behind the banner of copper hides one for ominous keys.
  { name: 'secret', weight: 6, marks: ['reward'], size: [-4, -1, 0, 4, 5, 12], ways: [],
    draw: (b, g, page) => { shell(b, g, page); b.fill(-3, 0, 7, 3, 4, 7, tuff(page)).fill(-1, 0, 7, 1, 2, 7, grate(g)).put(-2, 1, 7, metal(g, page)).put(2, 1, 7, metal(g, page)); vault(b, page, -3, 1, 4, 'east'); b.put(-3, 0, 4, cut(g)).put(3, 0, 4, cut(g)).put(3, 1, 4, bulb(g)).fill(-1, 0, 10, 1, 0, 10, cut(g)); vault(b, page, 0, 1, 10, 'south', true); b.put(-3, 0, 10, bulb(g)).put(3, 0, 10, bulb(g)).door(0, 0, 7, 'waxed_copper').put(0, 2, 7, cut(g)).pot(-2, 0, 11, 'trial_pot_corridor').pot(2, 0, 11, 'trial_pot_corridor'); } },
];
const COURT: Mold<Trial> = {
  name: 'court', weight: 0, size: [-10, -1, 0, 10, 14, 20], ways: [{ a: 0, h: 0, d: 21, to: 'north' }, { a: -11, h: 0, d: 10, to: 'west' }, { a: 11, h: 0, d: 10, to: 'east' }, { a: 0, h: 0, d: -1, to: 'south' }, { a: 0, h: 7, d: 21, to: 'north' }, { a: 0, h: 7, d: -1, to: 'south' }],
  draw: (b, g, page) => {
    shell(b, g, page);
    // Two storeys of galleries round an open middle, a tree of copper and light in it.
    b.fill(-9, 6, 1, 9, 6, 19, id('polished_tuff')).fill(-5, 6, 5, 5, 6, 15, B.AIR);
    for (const a of [-5, 5]) for (const d of [5, 10, 15]) if (d !== 10) b.fill(a, 0, d, a, 13, d, metal(g, page)).put(a, 3, d, bulb(g)).put(a, 10, d, bulb(g));
    for (let i = -4; i <= 4; i++) b.put(i, 7, 4, id('tuff_brick_wall')).put(i, 7, 16, id('tuff_brick_wall')).put(-6, 7, 10 + i, id('tuff_brick_wall')).put(6, 7, 10 + i, id('tuff_brick_wall'));
    b.fill(-2, -1, 8, 2, -1, 12, cut(g)).fill(0, 0, 10, 0, 9, 10, id('waxed_oxidized_copper')).fill(-1, 0, 9, 1, 0, 11, id('chiseled_tuff_bricks')).fill(-2, 9, 10, 2, 9, 10, id('waxed_oxidized_copper')).fill(0, 9, 8, 0, 9, 12, id('waxed_oxidized_copper')); for (const [a, d] of [[-2, 10], [2, 10], [0, 8], [0, 12]]) b.put(a, 8, d, id('lantern_hanging'));
    for (let i = 0; i < 7; i++) b.fill(8, i, 13 - i, 9, i, 13 - i, b.stairs('tuff_brick', 'south')).fill(8, i + 1, 13 - i, 9, Math.min(13, i + 4), 13 - i, B.AIR);
    b.fill(8, 6, 8, 9, 6, 12, B.AIR).put(7, 7, 8, id('tuff_brick_wall')).fill(7, 7, 8, 7, 7, 13, id('tuff_brick_wall')).put(8, 5, 8, b.stairs('tuff_brick', 'south')).put(9, 5, 8, b.stairs('tuff_brick', 'south'));
    b.chest(-9, 0, 2, 'east', 'trial_entrance').barrel(-9, 0, 18, 'trial_intersection_barrel').barrel(-9, 7, 2, 'trial_supply').pot(9, 0, 18, 'trial_pot_corridor').pot(9, 0, 2, 'trial_pot_corridor').pot(-9, 7, 18, 'trial_pot_corridor').fill(-4, 14, 6, 4, 14, 14, grate(g)).put(0, 14, 10, bulb(g));
  },
};

function chambers(s: Start): Plan | null {
  const y = -40 + s.r.nextInt(20);
  if (s.land.surface(s.x, s.z) < 45) return null;
  for (let i = 0; i < 8; i++) {
    const r = new Random(s.seed + i * 104729), kinds: Trial = { melee: r.pick(['zombie', 'husk', 'spider']), small: r.pick(['slime', 'cave_spider', 'silverfish', 'baby_zombie']), ranged: r.pick(['skeleton', 'stray', 'bogged']) };
    const all = grow<Trial>(COURT, new Frame(s.x, y, s.z, turnAt(r.nextInt(4))), { molds: [...PASSAGES, ...ARENAS, ...REWARDS], r, most: 40, steps: 9, reach: 72, gap: 1, fits: (b) => b.y0 > -60 && b.y1 < 20 && b.y1 < s.land.surface(b.x0 + b.x1 >> 1, b.z0 + b.z1 >> 1) - 8, with: kinds });
    const has = (n: string) => all.some((g) => g.mold.name === n);
    if (all.filter((g) => g.mold.ways.some((w) => w.kind === 'reward')).length < 3 || !has('winds') || !(has('secret') || i > 4) || !(has('treasury') || i > 4)) continue;
    return { parts: partsOf(all), heart: [s.x, y + 1, s.z], variant: `${kinds.melee}_${kinds.small}_${kinds.ranged}` };
  }
  return null;
}

export const TRIALS: Kind[] = [{ name: 'trial_chambers', ...TRIAL_FIELDS, now: /^(?!deep_dark$)/, deep: -30, lay: (s) => (s.older ? chambers(s) : greatChambers(s)) }];
