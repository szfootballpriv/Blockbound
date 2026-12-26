import * as B from '../../blocks';
import type { Horizontal } from '../../blocks';
import { SimplexNoise2 } from './patches';
import { mixed, turnAt } from './ground';
import type { Kind, Part, Plan, Start } from './index';
import { block, Brush, Frame, soft, type Page, type Paint } from './page';

/**
 * Ancient cities: a cavern at the bottom of the world with a dead city in it,
 * streets of wool that swallow footsteps, a great frame of a stone nothing
 * breaks, and sculk over all of it. What listens there is in the blocks:
 * sensors, shriekers, and what those call (server/sculk.ts).
 */

const id = block, REACH = 74, FLOOR = -51;
const slab = (base: string, half: 'bottom' | 'top' = 'bottom'): number => B.shapeBlock({ kind: 'slab', base, half });
const stones = (page: Page): Paint => mixed(page, 91, [id('deepslate_bricks'), 0.42], [id('cracked_deepslate_bricks'), 0.13], [id('deepslate_tiles'), 0.25], [id('cracked_deepslate_tiles'), 0.08], -2);
/** Walls the years have eaten into: whole below, gone in places above. */
function ruined(b: Brush, page: Page, a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, M: Paint, decay = 0.05): void {
  b.fill(a0, h0, d0, a1, h1, d1, (x, y, z) => { const h = y - b.f.y; if (page.chance(x >> 1, h >> 1, z >> 1, 92) < decay * h || page.chance(x, y, z, 93) < 0.03) return -1; const m = typeof M === 'number' ? M : M(x, y, z); return m === -2 ? id('polished_deepslate') : m; });
}
const lamp = (b: Brush, a: number, h: number, d: number): void => { b.fill(a, h, d, a, h + 2, d, id('deepslate_tile_wall')).put(a, h + 3, d, id('polished_deepslate')).put(a, h + 4, d, id('soul_lantern')); };

/** Lots are 13 wide and 13 deep, their front on the street. */
interface Lot { name: string; draw(b: Brush, page: Page): void }
const LOTS: Lot[] = [
  { name: 'house', draw: (b, page) => {
    const M = stones(page);
    ruined(b, page, -5, 0, 1, 5, 6, 11, M); b.fill(-4, 0, 2, 4, 5, 10, B.AIR).fill(-4, 0, 6, 4, 0, 6, B.AIR); ruined(b, page, -4, 6, 2, 4, 6, 10, slab('deepslate_tile', 'top'), 0.06);
    b.fill(-1, 0, 1, 1, 2, 1, B.AIR).put(-1, 3, 1, b.stairs('deepslate_brick', 'west', 'top')).put(1, 3, 1, b.stairs('deepslate_brick', 'east', 'top')).fill(-5, 2, 5, -5, 3, 7, id('dark_oak_fence')).fill(5, 2, 5, 5, 3, 7, id('dark_oak_fence'));
    b.fill(-3, -1, 3, 3, -1, 9, id('gray_wool')).chest(0, 0, 10, 'south', 'ancient_city').put(-4, 0, 10, id('dark_oak_log')).put(-4, 1, 10, id('candle')).put(4, 0, 9, id('decorated_pot')).put(3, 0, 10, id('bookshelf')).put(4, 0, 10, id('bookshelf')).put(-4, 0, 3, id('dark_oak_planks')).put(-4, 1, 3, id('skeleton_skull'));
  } },
  { name: 'barracks', draw: (b, page) => {
    const M = stones(page), P = B.DARK_OAK_PLANKS;
    ruined(b, page, -6, 0, 0, 6, 9, 12, M, 0.03); b.fill(-5, 0, 1, 5, 8, 11, B.AIR); ruined(b, page, -5, 4, 1, 5, 4, 11, P, 0.05); ruined(b, page, -6, 9, 0, 6, 9, 12, id('deepslate_tiles'), 0.03);
    b.fill(-1, 0, 0, 1, 2, 0, B.AIR);
    for (const a of [-5, 5]) for (const d of [1, 6, 11]) b.fill(a, 0, d, a, 8, d, id('dark_oak_log'));
    for (const d of [3, 5, 8, 10]) for (const a of [-4, 4]) b.fill(a, 0, d, a + (a < 0 ? 1 : -1), 0, d, id('gray_wool')).put(a, 5, d, id('dark_oak_fence'));
    for (let i = 0; i < 5; i++) b.put(2 - i + 2, i, 11, b.stairs('dark_oak', 'west')).fill(4 - i, i + 1, 11, 4 - i, i + 3, 11, B.AIR);
    b.chest(-4, 0, 11, 'south', 'ancient_city').chest(4, 5, 2, 'west', 'ancient_city', 1).put(-4, 5, 2, id('target')).put(0, 0, 6, id('dark_oak_planks')).put(0, 1, 6, id('soul_lantern')).fill(-6, 6, 4, -6, 7, 5, id('iron_bars')).fill(6, 6, 7, 6, 7, 8, id('iron_bars'));
  } },
  { name: 'tower', draw: (b, page) => {
    const M = stones(page);
    b.fill(-3, 0, 3, 3, 0, 9, id('polished_deepslate')); ruined(b, page, -3, 1, 3, 3, 16, 9, M, 0.02); b.fill(-2, 1, 4, 2, 15, 8, B.AIR).fill(0, 1, 3, 0, 2, 3, B.AIR).put(0, 0, 2, b.stairs('deepslate_brick', 'north'));
    for (const h of [5, 10]) { b.fill(-2, h, 4, 2, h, 8, id('dark_oak_planks')); b.put(2, h + 1, 4, id('candle')); }
    b.fill(-2, 1, 8, -2, 15, 8, b.facing('ladder', 'south')).fill(-3, 1, 9, -2, 15, 9, id('deepslate_bricks')).chest(1, 11, 8, 'south', 'ancient_city').put(1, 6, 8, id('barrel')).fill(-1, 7, 3, 1, 8, 3, id('iron_bars')).fill(-1, 12, 3, 1, 13, 3, B.AIR).put(0, 11, 4, id('gray_wool'));
    for (const a of [-3, 3]) for (const d of [3, 9]) b.put(a, 17, d, id('soul_lantern'));
  } },
  { name: 'icebox', draw: (b, page) => {
    const M = stones(page);
    ruined(b, page, -5, 0, 1, 5, 5, 11, M, 0.01); b.fill(-4, 0, 2, 4, 4, 10, B.AIR).fill(-1, 0, 1, 1, 2, 1, B.AIR).fill(-4, -3, 5, 4, -1, 10, id('packed_ice')).fill(-2, -2, 6, 2, -1, 9, B.AIR).fill(-3, 0, 9, 3, 0, 10, id('blue_ice')).put(0, -2, 5, B.AIR);
    b.fill(0, -1, 4, 0, -1, 5, b.stairs('deepslate_brick', 'south')).fill(0, 0, 4, 0, 1, 5, B.AIR).chest(-2, -2, 9, 'south', 'ancient_city_ice_box').put(2, -2, 9, id('blue_ice')).chest(3, 0, 3, 'west', 'ancient_city').put(-4, 0, 3, id('cauldron')).put(-3, 1, 10, id('candle')).put(3, 1, 10, id('candle'));
  } },
  { name: 'hall', draw: (b, page) => {
    const M = stones(page);
    b.fill(-6, 0, 0, 6, 0, 12, id('polished_deepslate')).fill(-6, 0, 0, 6, 0, 0, b.stairs('polished_deepslate', 'north'));
    for (const a of [-5, 0, 5]) for (const d of [2, 7, 11]) if (a || d === 11) { ruined(b, page, a, 1, d, a, 7, d, id('polished_deepslate'), 0.02); b.put(a, 1, d, id('chiseled_deepslate')).put(a, 7, d, id('chiseled_deepslate')); }
    ruined(b, page, -6, 8, 1, 6, 8, 12, M, 0.045); b.fill(-3, 0, 4, 3, 0, 10, id('gray_wool')).fill(-2, 1, 9, 2, 1, 11, id('polished_deepslate')).put(0, 2, 10, B.stBlock({ kind: 'catalyst', bloom: false })).put(-2, 2, 11, id('candle')).put(2, 2, 11, id('candle')).chest(-2, 2, 9, 'south', 'ancient_city').put(2, 2, 9, id('decorated_pot'));
  } },
  { name: 'camp', draw: (b, page) => {
    b.put(0, 0, 6, id('soul_campfire_south_out') || id('soul_campfire')).fill(-3, 0, 9, 3, 0, 9, id('dark_oak_log'));
    ruined(b, page, -4, 0, 2, -4, 3, 10, id('gray_wool'), 0.05); b.fill(-4, 0, 2, -4, 3, 2, id('dark_oak_fence')).fill(-4, 0, 10, -4, 3, 10, id('dark_oak_fence')).fill(4, 0, 2, 4, 3, 2, id('dark_oak_fence')).fill(4, 0, 10, 4, 3, 10, id('dark_oak_fence')); ruined(b, page, -4, 4, 2, 4, 4, 10, id('gray_wool'), 0.04);
    b.chest(3, 0, 8, 'west', 'ancient_city').put(3, 0, 4, id('barrel')).put(3, 1, 4, id('soul_lantern')).put(-2, 0, 4, id('skeleton_skull')).put(-3, 0, 7, id('hay_block'));
  } },
  { name: 'statue', draw: (b, page) => {
    // Something with horns, sitting, its hands on its knees.
    const M = id('polished_deepslate'), T = id('deepslate_tiles'); b.fill(-4, 0, 2, 4, 0, 10, T).fill(-3, 1, 3, 3, 1, 9, M);
    b.fill(-2, 2, 5, 2, 6, 8, T).fill(-3, 2, 3, -2, 3, 6, M).fill(2, 2, 3, 3, 3, 6, M).fill(-3, 4, 4, -3, 6, 6, M).fill(3, 4, 4, 3, 6, 6, M).fill(-1, 7, 5, 1, 9, 7, id('chiseled_deepslate')).fill(-3, 8, 6, -2, 8, 6, M).fill(2, 8, 6, 3, 8, 6, M).fill(-3, 9, 6, -3, 11, 6, M).fill(3, 9, 6, 3, 11, 6, M).put(0, 4, 5, id('sculk_catalyst'));
    for (const a of [-4, 4]) b.put(a, 1, 2, id('soul_lantern')); void page;
  } },
  { name: 'ruin', draw: (b, page) => {
    const M = stones(page);
    ruined(b, page, -6, 0, 1, -6, 5, 11, M, 0.12); ruined(b, page, 6, 0, 1, 6, 4, 11, M, 0.16); ruined(b, page, -5, 0, 11, 5, 6, 11, M, 0.12); ruined(b, page, -5, 0, 1, -2, 4, 1, M, 0.12); ruined(b, page, 0, 0, 5, 0, 3, 10, M, 0.12);
    b.put(4, 0, 10, id('dark_oak_log')).put(4, 1, 10, id('candle')).put(-4, 0, 9, id('cobbled_deepslate')).put(-3, 0, 10, id('cobbled_deepslate')).put(-4, 0, 10, id('decorated_pot')).put(3, 0, 3, id('cobbled_deepslate'));
  } },
];

function city(s: Start): Plan | null {
  // High land above, and none of it water: the cavern is thirty blocks high.
  for (const [a, b] of [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]]) if (s.land.wet(s.x + a, s.z + b) || s.land.surface(s.x + a, s.z + b) < 62) return null;
  const f = new Frame(s.x, FLOOR, s.z, turnAt(s.r.nextInt(4))), rough = new SimplexNoise2(s.seed), whole = { x0: s.x - REACH - 1, y0: FLOOR - 9, z0: s.z - REACH - 1, x1: s.x + REACH + 1, y1: FLOOR + 34, z1: s.z + REACH + 1 };
  /** How high the cavern is over a column, or 0 outside it. */
  const roof = (x: number, z: number): number => { const n = rough.at(x / 34, z / 34), q = Math.hypot((x - s.x) / REACH, (z - s.z) / REACH) + n * 0.13; return q >= 0.97 ? 0 : Math.max(0, Math.min(32, Math.round(8 + 23 * Math.sqrt(1 - q * q) + rough.at(x / 11 + 90, z / 11) * 3))); };
  const cavern: Part = { box: whole, draw: (page) => {
    page.columns(whole, (x, z) => {
      const h = roof(x, z);
      const low = FLOOR, high = h ? FLOOR + h - 1 : FLOOR + 33;
      if (!h) {
        // Beside it: no water or lava may run in.
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => roof(x + a, z + b) > 0)) for (let y = low - 1; y <= high; y++) if (B.FLUID_KIND[page.get(x, y, z)]) page.set(x, y, z, B.DEEPSLATE);
        return;
      }
      for (let y = low; y <= high; y++) page.set(x, y, z, B.AIR);
      for (let y = high + 1; y <= high + 2; y++) { const now = page.get(x, y, z); if (B.FLUID_KIND[now] || now === B.GRAVEL) page.set(x, y, z, B.DEEPSLATE); }
      for (let y = low - 1; y >= low - 3; y--) if (soft(page.get(x, y, z)) || B.FLUID_KIND[page.get(x, y, z)]) page.set(x, y, z, B.DEEPSLATE);
      // Stones that hang and stand near the rim.
      const v = page.chance(x, 1, z, 94);
      if (h > 6 && v < 0.02) { const n = 1 + Math.floor(page.chance(x, 2, z, 94) * 5); for (let i = 0; i < n; i++) page.set(x, high - i, z, i > n - 2 ? id('cobbled_deepslate_wall') : id('cobbled_deepslate')); }
    });
  } };
  const parts: Part[] = [cavern], put = (box: [number, number, number, number, number, number], draw: (b: Brush, page: Page) => void, g = f) => parts.push({ box: g.box(...box), draw: (page) => draw(new Brush(page, g), page) });
  // The streets.
  const road = (b: Brush, page: Page, a0: number, d0: number, a1: number, d1: number) => { const M = stones(page), along = d1 - d0 > a1 - a0; b.fill(a0, -1, d0, a1, -1, d1, (x, y, z) => { const [a, , d] = b.f.into(x, y, z), m = Math.abs(along ? a - (a0 + a1) / 2 : d - (d0 + d1) / 2); if (m > 2.5 && page.chance(x, y, z, 95) < 0.3) return -1; if (m <= 1) return page.chance(x, y, z, 96) < 0.88 ? id('gray_wool') : id('polished_deepslate'); const v = typeof M === 'number' ? M : M(x, y, z); return v === -2 ? id('polished_deepslate') : v; }); };
  put([-3, -1, -62, 3, -1, 62], (b, page) => road(b, page, -3, -62, 3, 62));
  for (const d of [-36, 36]) put([-52, -1, d - 3, 52, -1, d + 3], (b, page) => road(b, page, -52, d - 3, 52, d + 3));
  put([-62, -1, -3, 62, -1, 3], (b, page) => road(b, page, -62, -3, 62, 3));
  // Both sides of every street: what is left of the houses.
  const order: Lot[] = []; const next = () => { if (!order.length) { order.push(...LOTS); for (let i = order.length - 1; i > 0; i--) { const j = s.r.nextInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; } } return order.pop()!; };
  const spots: [a: number, d: number, face: Horizontal][] = [];
  for (const d of [-36, 36]) for (const a of [-45, -29, -13, 13, 29, 45]) spots.push([a, d - 4, 'north'], [a, d + 4, 'south']);
  for (const a of [-54, -38, 38, 54]) spots.push([a, -4, 'north'], [a, 4, 'south']);
  for (const [a, d, face] of spots) {
    const [x, , z] = f.at(a, 0, d), on = face === 'south' ? f.on : f.front, g = new Frame(x, FLOOR, z, ({ north: 'south', south: 'north', east: 'west', west: 'east' } as const)[on]);
    const b = g.box(-6, -3, 0, 6, 18, 12);
    // Only where the cavern is high enough over all of it.
    if ([[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].some(([u, v]) => roof(u, v) < 9) || s.r.next() < 0.08) continue;
    const lot = next();
    if (lot.name === 'tower' && roof(x, z) < 20) continue;
    put([-6, -3, 0, 6, 18, 12], lot.draw, g);
  }
  // The heart: a dais, and on it the frame that leads nowhere.
  put([-17, -9, -14, 17, 22, 14], (b, page) => {
    const M = stones(page), R = id('reinforced_deepslate'), T = id('deepslate_tiles'), st = (w: Horizontal) => b.stairs('deepslate_tile', w);
    b.fill(-14, 0, -9, 14, 0, 9, (x, y, z) => { const v = typeof M === 'number' ? M : M(x, y, z); return v === -2 ? T : v; }).fill(-12, 1, -5, 12, 1, 5, T).fill(-14, 0, -10, 14, 0, -10, st('north')).fill(-14, 0, 10, 14, 0, 10, st('south')).fill(-12, 1, -6, 12, 1, -6, st('north')).fill(-12, 1, 6, 12, 1, 6, st('south'));
    b.fill(-1, 0, -9, 1, 0, 9, id('gray_wool')).fill(-1, 1, -5, 1, 1, 5, id('gray_wool'));
    b.fill(-10, 2, 0, 10, 2, 0, R).fill(-10, 10, 0, 10, 10, 0, R).fill(-10, 3, 0, -10, 9, 0, R).fill(10, 3, 0, 10, 9, 0, R).fill(-8, 3, 0, 8, 9, 0, B.AIR);
    for (const m of [-1, 1]) {
      ruined(b, page, m * 13, 1, -3, m * 11, 18, 3, M, 0.012); b.fill(m * 12, 19, -1, m * 12, 21, 1, id('polished_deepslate'));
      for (const d of [-7, 7]) lamp(b, m * 8, 1, d);
      for (const d of [-12, 12]) { b.fill(m * 15, 0, d, m * 15, 5, d, id('polished_deepslate')).put(m * 15, 6, d, id('soul_lantern')); }
    }
    ruined(b, page, -13, 15, -2, 13, 18, 2, M, 0.02);
    // Beneath: a room of old machines, by a stair behind the frame.
    b.fill(-7, -8, 1, 7, -2, 13, T).fill(-6, -7, 2, 6, -3, 12, B.AIR);
    for (let i = 0; i < 7; i++) b.fill(13 - i, -1 - i, 10, 13 - i, 3 - i, 13, T).fill(13 - i, -1 - i, 11, 13 - i, 2 - i, 12, B.AIR).fill(13 - i, -1 - i, 11, 13 - i, -1 - i, 12, st('east'));
    b.fill(14, 0, 10, 14, 3, 13, B.AIR).fill(8, 0, 11, 13, 3, 12, B.AIR).fill(7, -7, 11, 7, -5, 12, B.AIR);
    b.chest(-6, -7, 7, 'east', 'ancient_city').chest(0, -7, 12, 'south', 'ancient_city', 2).put(-3, -7, 4, id('redstone_lamp')).put(3, -7, 4, id('redstone_lamp')).put(-3, -7, 5, B.rsBlock({ kind: 'lever', face: 'floor', facing: 'north', powered: false })).put(-4, -7, 12, id('note_block')).put(-5, -7, 12, B.rsBlock({ kind: 'target', power: 0 })).put(4, -7, 12, id('sculk_sensor')).put(5, -7, 12, id('redstone_lamp')).put(6, -7, 7, id('bookshelf')).put(6, -6, 7, id('candle')).put(0, -3, 7, id('soul_lantern_hanging'));
  });
  for (const d of [-54, -24, -18, 18, 24, 54]) for (const m of [-1, 1]) put([m * 5, 0, d, m * 5, 5, d], (b) => lamp(b, m * 5, 0, d));
  // Sculk over all of it, thick in places, with what grows from it.
  parts.push({ box: whole, draw: (page) => page.columns(whole, (x, z) => {
    const n = rough.at(x / 17 + 300, z / 17), r = Math.hypot(x - s.x, z - s.z), thick = n + page.chance(x, 3, z, 97) * 0.3 - 0.1;
    if (thick < 0.16 || r > REACH) return;
    const h = roof(x, z);
    if (!h) return;
    // On whatever is on top of the floor here, as long as it is not too high.
    for (let y = FLOOR + 7; y >= FLOOR - 1; y--) {
      const at = page.get(x, y, z);
      if (at === B.AIR) continue;
      if (!B.IS_OPAQUE[at] || B.CHEST_STATE[at] || /wool|reinforced|chiseled|_log|planks/.test(B.BLOCKS[at].name) || page.get(x, y + 1, z) !== B.AIR) break;
      page.set(x, y, z, B.SCULK);
      const v = page.chance(x, 4, z, 97);
      if (thick > 0.32) page.set(x, y + 1, z, v < 0.022 ? B.stBlock({ kind: 'sensor', power: 0 }) : v < 0.031 ? B.stBlock({ kind: 'shrieker', shrieking: false, summons: true }) : -1);
      if (thick > 0.42 && v > 0.992) page.set(x, y, z, B.stBlock({ kind: 'catalyst', bloom: false }));
      break;
    }
  }) });
  return { parts, heart: [s.x, FLOOR + 1, s.z] };
}

export const CITIES: Kind[] = [{ name: 'ancient_city', spacing: 24, separation: 8, salt: 20083232, biomes: /peaks|slopes|meadow|windswept|plateau|forest|taiga|plains/, now: /^deep_dark$/, deep: -27, reach: 80, lay: city }];
