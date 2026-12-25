import * as B from '../../blocks';
import { SEA_LEVEL } from '../../constants';
import type { Kind, Part, Plan, Start } from './index';
import { lieOf, mixed, turnAt } from './ground';
import { block, Brush, Frame, soft, type Box, type Page, type Paint } from './page';

/** What lies in the sea and on its shores: wrecks, sunken houses, buried chests. */

const id = block;
const wetAt = (g: number): boolean => B.FLUID_KIND[g] === 1 || g === id('seagrass') || g === id('tall_seagrass') || g === id('tall_seagrass_upper');

// --- Shipwrecks ------------------------------------------------------------------------------------

const LONG = 25, DECK = 4;
/** Half the width of the hull, from stern (0) to bow. */
const beam = (d: number): number => Math.max(0, Math.min(4, 3 + (d >> 1), Math.floor((LONG - 1 - d) * 0.6 + 0.6)));
type Piece = 'plank' | 'log' | 'beam' | 'spar' | 'rail' | 'air' | null;
/** What of the ship is at a place: `a` across from the keel, `h` up from it, `d` on from the stern. */
function ship(a: number, h: number, d: number): Piece {
  const u = Math.abs(a);
  if (u === 0 && h >= 0 && h <= 5 && d >= LONG && d < LONG + 4 && h === 4 + (d - LONG >> 1)) return 'log';
  if (d === 13 && u === 0 && h > 0 && h <= 17) return 'beam';
  if (d === 13 && ((h === 14 && u <= 3) || (h === 10 && u <= 4))) return 'spar';
  if (d < 0 || d >= LONG) return null;
  const w = beam(d), at = w - Math.max(0, 2 - h);
  if (h < 0) return null;
  if (h === 0) return u === 0 ? 'log' : u <= at ? 'plank' : null;
  if (h <= DECK) {
    if (u > at) return null;
    if (u === at || d === 0 || d === LONG - 1 || u > beam(d + 1) - Math.max(0, 2 - h) || (h < 2 && u > w - (3 - h))) return 'plank';
    // The deck, with two hatches in it, and a wall between the holds.
    if (h === DECK) return (u <= 1 && d >= 15 && d <= 17) || (u <= 1 && d >= 8 && d <= 10) ? 'air' : 'plank';
    return d === 7 && !(u === 0 && h < 3) ? 'plank' : 'air';
  }
  // The cabin at the stern.
  if (d <= 6) {
    if (h <= 7) return u > w ? null : u === w || d === 0 ? (h === 6 && (d === 3 || (d === 0 && u === 1)) ? 'air' : 'plank') : d === 6 && !(u === 0 && h < 7) ? 'plank' : 'air';
    if (h === 8) return u <= w ? 'plank' : null;
    if (h === 9) return u === w || d === 0 || d === 6 ? 'rail' : null;
    return null;
  }
  if (h === 5) return u === w || u > beam(d + 1) ? (d > 19 ? 'plank' : 'rail') : u < w ? 'air' : null;
  if (h === 6 && d > 19) return u === w || u > beam(d + 1) ? 'rail' : null;
  return null;
}
const WOODS = ['oak', 'spruce', 'dark_oak', 'jungle', 'acacia'] as const;
function shipwreck(s: Start): Plan | null {
  const beached = /beach/.test(s.biome), way = turnAt(s.r.nextInt(4)), lying = beached ? 'upright' : s.r.pick(['upright', 'upright', 'side', 'over'] as const), what = s.r.pick(['whole', 'whole', 'bow', 'stern'] as const);
  const wood = s.r.pick(WOODS), dark = s.r.pick(WOODS), sunk = 1 + s.r.nextInt(3), lo = what === 'bow' ? 11 : 0, hi = what === 'stern' ? 14 : LONG + 3;
  const flat = new Frame(s.x, 0, s.z, way), lie = lieOf(s.land, flat.box(-4, 0, lo - 12, 4, 0, hi - 12));
  if (lie.hi - lie.lo > 9 || (beached ? lie.mid > SEA_LEVEL + 4 : lie.hi > SEA_LEVEL - 4)) return null;
  const y = lie.mid - sunk + (lying === 'over' ? 9 : lying === 'side' ? 5 : 0), f = new Frame(s.x, y, s.z, way);
  // How the ship's own axes lie in the frame.
  const to = (a: number, h: number, d: number): [number, number, number] => (lying === 'side' ? [h - 5, -a, d - 12] : lying === 'over' ? [a, -h, d - 12] : [a, h, d - 12]);
  const from = (a: number, h: number, d: number): [number, number, number] => (lying === 'side' ? [-h, a + 5, d + 12] : lying === 'over' ? [a, -h, d + 12] : [a, h, d + 12]);
  const [a0, h0, d0] = to(-5, lying === 'over' ? 17 : 0, lo), [a1, h1, d1] = to(5, lying === 'over' ? 0 : 17, hi), box = f.box(Math.min(a0, a1), Math.min(h0, h1), d0, Math.max(a0, a1), Math.max(h0, h1), d1);
  const chests: [a: number, h: number, d: number, loot: string][] = [];
  if (hi > 20) chests.push([-1, 1, 19, 'shipwreck_supply']);
  if (lo < 5) chests.push([1, 1, 4, 'shipwreck_treasure'], [-1, 5, 1, 'shipwreck_map']);
  const draw = (page: Page) => {
    const b = new Brush(page, f), P = id(`${wood}_planks`), LOG = id(`${dark}_log`), along = f.on === 'north' || f.on === 'south' ? 'z' : 'x', across = along === 'z' ? 'x' : 'z', up = lying === 'side' ? id(`${dark}_log_${across}`) : LOG, F = id(`${dark}_fence`), held = new Set(chests.map(([a, h, d]) => `${a},${h - 1},${d}`));
    page.each(box, (x, y, z) => {
      const [a, h, d] = from(...f.into(x, y, z)), p = d >= lo && d <= hi ? ship(a, h, d) : null;
      if (!p) return;
      const now = page.get(x, y, z), wet = wetAt(now) || (y <= SEA_LEVEL && !beached), empty = wet ? B.WATER : B.AIR;
      // The break where the other half was, and what time has eaten.
      const edge = Math.min(what === 'bow' ? d - lo : 9, what === 'stern' ? hi - d : 9), rot = held.has(`${a},${h},${d}`) ? 0 : p === 'log' ? 0.02 : 0.05 + (edge < 3 ? 0.55 - edge * 0.15 : 0) + (h > 9 ? 0.12 : 0) + (p === 'rail' ? 0.3 : 0);
      if (p === 'air') { page.set(x, y, z, soft(now) && !wetAt(now) && now !== B.AIR ? empty : h <= 1 && page.chance(x, y, z, 4) < 0.3 ? B.SAND : empty); return; }
      if (page.chance(x, y, z, 3) < rot) { if (!soft(now)) return; page.set(x, y, z, empty); return; }
      page.set(x, y, z, p === 'plank' ? (page.chance(x, y, z, 6) < 0.12 ? id(`stripped_${wood}_log_${along}`) : P) : p === 'log' ? id(`${dark}_log_${along}`) : p === 'beam' ? up : p === 'spar' ? (lying === 'side' ? LOG : id(`${dark}_log_${across}`)) : F);
    });
    for (const [a, h, d, loot] of chests) { const [p, q, r] = to(a, h, d); b.chest(p, lying === 'over' ? q : q, r, 'north', loot); if (lying !== 'upright') b.put(p, q - 1, r, P); if (page.get(...f.at(p, q + 1, r)) >= 0) b.put(p, q + 1, r, beached ? B.AIR : B.WATER); }
  };
  return { parts: [{ box, draw }], clear: [box], heart: [s.x, y + 2, s.z], variant: `${beached ? 'beached' : lying}_${what}` };
}

// --- Ocean ruins -----------------------------------------------------------------------------------

function ruinPart(s: Start, x: number, z: number, great: boolean, warm: boolean, n: number): Part | null {
  const front = turnAt(s.r.nextInt(4)), w = great ? 13 + s.r.nextInt(3) : 5 + s.r.nextInt(4), d = great ? 13 + s.r.nextInt(4) : 5 + s.r.nextInt(4), tall = great ? 6 : 3 + s.r.nextInt(2), form = s.r.nextInt(great ? 2 : 4);
  const flat = new Frame(x, 0, z, front), h2 = w >> 1, foot = flat.box(-h2, 0, 0, w - 1 - h2, 0, d - 1), lie = lieOf(s.land, foot);
  if (lie.hi - lie.lo > (great ? 6 : 4) || lie.hi > SEA_LEVEL - (great ? 5 : 3)) return null;
  const f = new Frame(x, lie.mid, z, front), box = f.box(-h2, -3, 0, w - 1 - h2, tall + 2, d - 1), base = warm ? 'sand' : 'gravel', a0 = -h2, a1 = w - 1 - h2, digs = 2 + s.r.nextInt(great ? 6 : 3), rolls = s.r.nextUint();
  return { box, draw: (page: Page) => {
    const b = new Brush(page, f);
    const M: Paint = warm ? mixed(page, 11, [B.SANDSTONE, 0.4], [id('cut_sandstone'), 0.35], [id('chiseled_sandstone'), 0.08], id('smooth_sandstone')) : mixed(page, 11, [B.STONE_BRICKS, 0.3], [B.MOSSY_STONE_BRICKS, 0.3], [B.CRACKED_STONE_BRICKS, 0.25], [id('chiseled_stone_bricks'), 0.05], id('polished_diorite'));
    // Walls broken down to a line that goes up and down along them.
    const wall = (a: number, d: number, top: number) => { const [x, , z] = f.at(a, 0, d); if (!page.has(x, z)) return; const t = Math.round(top * (0.4 + 0.75 * page.chance(x >> 1, 7, z >> 1, 12))); for (let h = 1; h <= t; h++) if (page.chance(x, h, z, 13) < 0.9) b.put(a, h, d, M); };
    for (let a = a0; a <= a1; a++) for (let e = 0; e < d; e++) b.pillar(a, -1, e, M, 6);
    b.fill(a0, 0, 0, a1, 0, d - 1, (x, y, z) => (page.chance(x, y, z, 14) < 0.25 ? id(base) : typeof M === 'number' ? M : M(x, y, z)));
    if (form === 0 || great) {
      for (let a = a0; a <= a1; a++) { if (Math.abs(a) > 1) wall(a, 0, tall); wall(a, d - 1, tall); }
      for (let e = 1; e < d - 1; e++) { wall(a0, e, tall); wall(a1, e, tall); }
    } else if (form === 1) for (const a of [a0, a1]) for (const e of [0, d - 1]) { wall(a, e, tall * 1.4); b.put(a, 1, e, M); }
    else if (form === 2) { b.fill(a0, 1, 1, a0, tall, 1, M).fill(a1, 1, 1, a1, tall, 1, M).fill(a0, tall + 1, 1, a1, tall + 1, 1, M).fill(a0 + 1, tall, 1, a0 + 1, tall, 1, M).fill(a1 - 1, tall, 1, a1 - 1, tall, 1, M); wall(a0, d - 1, 2); wall(a1, 3, 2); }
    else { b.fill(a0 + 1, 1, 1, a1 - 1, 1, d - 2, M); if (w > 6 && d > 6) b.fill(a0 + 2, 2, 2, a1 - 2, 2, d - 3, M).fill(0, 3, d >> 1, 0, 5, d >> 1, M); }
    if (great) {
      for (const a of [a0 + 3, a1 - 3]) for (const e of [3, d >> 1, d - 4]) { wall(a, e, tall + 2); b.put(a, 1, e, M).put(a, 2, e, id(warm ? 'chiseled_sandstone' : 'chiseled_stone_bricks')); }
      b.fill(-1, 1, d - 5, 1, 1, d - 3, M).put(0, 2, d - 4, id('sea_lantern'));
      if (form) for (let a = a0 + 1; a < a1; a++) { if (Math.abs(a) > 1) wall(a, d >> 1, 3); }
    }
    for (let i = 0; i < digs; i++) { const a = a0 + 1 + (rolls >>> i * 3) % (w - 2), e = 1 + (rolls >>> i * 2 + 5) % (d - 2); if (!great || a || e < d - 6) b.put(a, -1, e, M).buried(a, 0, e, base, warm ? 'dig_ocean_ruin_warm' : 'dig_ocean_ruin_cold'); }
    const ca = great ? a0 + 2 : 0, ce = great ? d - 3 : d - 2;
    b.put(ca, 0, ce, M).chest(ca, form === 3 && !great ? 2 : 1, ce, 'south', great ? 'underwater_ruin_big' : 'underwater_ruin_small');
    if (form === 3 && !great) b.put(ca, 1, ce, M);
    b.put(ca, form === 3 && !great ? 3 : 2, ce, B.WATER);
    if (n < 4) b.mob('drowned', great ? 1 : -1, 1, 2);
  } };
}
function oceanRuin(s: Start): Plan | null {
  const warm = /warm/.test(s.biome), great = s.r.next() < 0.3, first = ruinPart(s, s.x, s.z, great, warm, 0);
  if (!first) return null;
  const parts = [first];
  // A sunken village: small ones about a great one, nine times out of ten.
  if (great && s.r.next() < 0.9) for (let i = 0, n = 4 + s.r.nextInt(5); i < n; i++) {
    const t = (i + s.r.next() * 0.5) / n * Math.PI * 2, far = 17 + s.r.nextInt(12), p = ruinPart(s, s.x + Math.round(Math.cos(t) * far), s.z + Math.round(Math.sin(t) * far), false, warm, i + 1);
    if (p && !parts.some((q) => overlaps(q.box, p.box))) parts.push(p);
  }
  return { parts: parts.map((p, i) => ({ ...p, loose: i > 0 })), heart: [s.x, first.box.y0 + 4, s.z], variant: `${warm ? 'warm' : 'cold'}_${great ? 'big' : 'small'}` };
}
const overlaps = (a: Box, b: Box): boolean => a.x0 <= b.x1 + 1 && a.x1 >= b.x0 - 1 && a.z0 <= b.z1 + 1 && a.z1 >= b.z0 - 1;

// --- Buried treasure -------------------------------------------------------------------------------

function treasure(s: Start): Plan | null {
  const x = s.x + 1, z = s.z + 1, top = s.land.surface(x, z), y = top - 3 - s.r.nextInt(3);
  if (top < SEA_LEVEL - 6) return null;
  const box: Box = { x0: x, y0: y - 1, z0: z, x1: x, y1: y + 1, z1: z };
  return { parts: [{ box, draw: (page) => {
    if (!page.has(x, z)) return;
    if (soft(page.get(x, y - 1, z))) page.set(x, y - 1, z, B.SANDSTONE);
    page.chest(x, y, z, B.chestBlock('north', 'single'), 'buried_treasure', s.seed & 0x7fffffff);
    if (soft(page.get(x, y + 1, z)) || B.FLUID_KIND[page.get(x, y + 1, z)]) page.set(x, y + 1, z, B.SAND);
  } }], heart: [x, y, z] };
}

export const SEAS: Kind[] = [
  { name: 'ocean_ruin', spacing: 20, separation: 8, salt: 14357621, biomes: /ocean$/, reach: 48, lay: oceanRuin },
  { name: 'shipwreck', spacing: 24, separation: 4, salt: 165745295, biomes: /ocean$|^(snowy_)?beach$/, reach: 32, lay: shipwreck },
  { name: 'buried_treasure', spacing: 1, separation: 0, salt: 10387320, frequency: 0.01, biomes: /^(snowy_)?beach$/, reach: 4, lay: treasure },
];
