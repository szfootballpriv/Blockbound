import * as B from '../../blocks';
import type { Horizontal } from '../../blocks';
import { grow, partsOf, type Grown, type Mold } from './grow';
import { mixed, turnAt } from './ground';
import type { Kind, Plan, Start } from './index';
import { Random } from '../random';
import { block, Brush, Frame, type Page, type Paint } from './page';

/**
 * Strongholds (vanilla StrongholdPieces in kind; the rooms are our own): halls
 * of old brick that lead, by way of cells, stores and libraries, to the room
 * with the dead portal. Every one has exactly one of those.
 */

const id = block;
type Hold = undefined;
const bricks = (page: Page): Paint => mixed(page, 81, [B.STONE_BRICKS, 0.5], [B.MOSSY_STONE_BRICKS, 0.25], [B.CRACKED_STONE_BRICKS, 0.2], id('infested_stone_bricks'));
/** A room: walls of brick, water and lava kept out, air inside. */
function room(b: Brush, page: Page, a0: number, h0: number, d0: number, a1: number, h1: number, d1: number): Paint {
  const M = bricks(page);
  b.fill(a0, h0, d0, a1, h1, d1, M).fill(a0 + 1, h0 + 1, d0 + 1, a1 - 1, h1 - 1, d1 - 1, B.AIR);
  return M;
}
/** The way in through the front wall: plain, a wooden door, bars, or an iron door with buttons. */
function entry(b: Brush, g: Grown<Hold>): void {
  b.fill(-1, 0, 0, 1, 2, 0, B.STONE_BRICKS);
  const kind = g.step ? g.seed % 10 : 0;
  if (kind < 4) b.fill(-1, 0, 0, 1, 2, 0, B.AIR);
  else if (kind < 6) b.put(0, 2, 0, B.STONE_BRICKS).door(0, 0, 0, 'oak');
  else if (kind < 8) b.fill(-1, 0, 0, 1, 2, 0, id('iron_bars')).fill(0, 0, 0, 0, 1, 0, B.AIR);
  else b.door(0, 0, 0, 'iron').put(1, 1, 1, rs2(b, 'north')).put(1, 1, -1, rs2(b, 'south'));
}
const rs2 = (b: Brush, w: Horizontal): number => B.shapeBlock({ kind: 'button', base: 'stone', face: 'wall', facing: b.f.way(w), pressed: false });
/** The ways out that lead on. */
function exits(b: Brush, g: Grown<Hold>): void {
  g.mold.ways.forEach((w, i) => {
    if (!g.open[i]) return;
    const [u, v] = w.to === 'north' || w.to === 'south' ? [1, 0] : [0, 1], [sa, sd] = w.to === 'north' ? [0, -1] : w.to === 'south' ? [0, 1] : w.to === 'east' ? [-1, 0] : [1, 0];
    b.fill(w.a + sa - u, w.h, w.d + sd - v, w.a + sa + u, w.h + 2, w.d + sd + v, B.AIR);
  });
}
const light = (b: Brush, a: number, h: number, d: number, w: Horizontal): void => { b.torch(a, h, d, w); };

const ROOMS: Mold<Hold>[] = [
  { name: 'hall', weight: 40, size: [-2, -1, 0, 2, 3, 6], ways: [{ a: 0, h: 0, d: 7, to: 'north' }, { a: -3, h: 0, d: 3, to: 'west' }, { a: 3, h: 0, d: 3, to: 'east' }],
    draw: (b, g, page) => { room(b, page, -2, -1, 0, 2, 3, 6); entry(b, g); exits(b, g); for (const a of [-1, 1]) for (const d of [1, 5]) b.put(a, 2, d, (x, y, z) => (page.chance(x, y, z, 82) < 0.15 ? B.COBWEB : -1)); if (!g.open[1]) light(b, -1, 1, 3, 'east'); } },
  { name: 'bend', weight: 20, size: [-2, -1, 0, 2, 3, 4], ways: [{ a: -3, h: 0, d: 2, to: 'west' }], draw: (b, g, page) => { room(b, page, -2, -1, 0, 2, 3, 4); entry(b, g); exits(b, g); } },
  { name: 'cells', weight: 6, most: 5, size: [-2, -1, 0, 6, 3, 10], ways: [{ a: 0, h: 0, d: 11, to: 'north' }],
    draw: (b, g, page) => {
      room(b, page, -2, -1, 0, 6, 3, 10); entry(b, g); exits(b, g);
      b.fill(2, 0, 1, 2, 2, 9, id('iron_bars')).fill(3, 0, 5, 5, 2, 5, B.STONE_BRICKS);
      for (const d of [2, 8]) b.door(2, 0, d, 'iron', 'east').put(2, 2, d, B.STONE_BRICKS);
      b.put(5, 0, 3, id('hay_block')).put(5, 0, 4, id('cauldron')).put(5, 0, 7, id('hay_block')).put(4, 0, 9, id('skeleton_skull')).put(1, 1, 1, rs2(b, 'north')); light(b, -1, 1, 5, 'east');
    } },
  { name: 'way_down', weight: 10, most: 5, size: [-2, -8, 0, 2, 3, 9], ways: [{ a: 0, h: -7, d: 10, to: 'north' }],
    draw: (b, g, page) => {
      const M = bricks(page);
      b.fill(-2, -8, 0, 2, 3, 9, M); entry(b, g);
      b.fill(-1, 0, 1, 1, 2, 1, B.AIR);
      for (let i = 0; i < 7; i++) b.fill(-1, -1 - i, 2 + i, 1, 2 - i, 2 + i, B.AIR).fill(-1, -1 - i, 2 + i, 1, -1 - i, 2 + i, b.stairs('stone_brick', 'south'));
      exits(b, g);
    } },
  { name: 'well', weight: 6, most: 3, size: [-2, -8, 0, 2, 3, 4], ways: [{ a: 0, h: -7, d: 5, to: 'north' }],
    draw: (b, g, page) => {
      room(b, page, -2, -8, 0, 2, 3, 4); entry(b, g); exits(b, g);
      // Round and round a post, half a step at a time.
      b.fill(0, -7, 2, 0, 2, 2, B.STONE_BRICKS);
      const ring = [[0, 1], [1, 1], [1, 2], [1, 3], [0, 3], [-1, 3], [-1, 2], [-1, 1]], S = (half: 'bottom' | 'top') => B.shapeBlock({ kind: 'slab', base: 'stone_brick', half });
      for (let i = 0; i < 14; i++) { const [a, d] = ring[i % 8]; b.put(a, -1 - (i >> 1), d, S(i & 1 ? 'bottom' : 'top')); }
    } },
  { name: 'crossing', weight: 20, most: 6, size: [-5, -1, 0, 5, 5, 10], ways: [{ a: 0, h: 0, d: 11, to: 'north' }, { a: -6, h: 0, d: 5, to: 'west' }, { a: 6, h: 0, d: 5, to: 'east' }],
    draw: (b, g, page) => {
      room(b, page, -5, -1, 0, 5, 5, 10); entry(b, g); exits(b, g);
      switch (g.seed % 4) {
        case 0: b.fill(0, 0, 5, 0, 4, 5, B.STONE_BRICKS); for (const [a, d, w] of [[-1, 5, 'west'], [1, 5, 'east'], [0, 4, 'south'], [0, 6, 'north']] as [number, number, Horizontal][]) light(b, a, 2, d, w); break;
        case 1: b.fill(-2, 0, 3, 2, 0, 7, B.STONE_BRICKS).fill(-1, 0, 4, 1, 0, 6, B.WATER).fill(0, 0, 5, 0, 1, 5, id('chiseled_stone_bricks')).put(0, 2, 5, id('stone_brick_wall')).put(0, 3, 5, id('lantern')); break;
        case 2: // A store on two floors.
          b.fill(-4, 2, 1, 4, 2, 9, id('oak_planks')).fill(-2, 2, 3, 2, 2, 7, B.AIR).fill(4, 0, 9, 4, 2, 9, b.facing('ladder', 'west'));
          for (const [a, d] of [[-3, 2], [3, 2], [-3, 8], [3, 8]]) b.fill(a, 0, d, a, 1, d, id('oak_fence')).put(a, 3, d, id('barrel'));
          b.chest(-4, 3, 5, 'east', 'stronghold_crossing').put(-4, 0, 9, id('barrel')).put(-4, 1, 9, id('barrel')).put(-3, 0, 9, id('barrel')).put(0, 4, 5, id('lantern_hanging')); light(b, 4, 1, 3, 'west'); break;
        default: for (const [a, d] of [[-3, 2], [3, 2], [-3, 8], [3, 8]]) b.fill(a, 0, d, a, 4, d, B.STONE_BRICKS).put(a, 2, d, id('chiseled_stone_bricks')); b.put(0, 4, 5, id('iron_chain')).put(0, 3, 5, id('lantern_hanging')).put(-4, 0, 1, id('decorated_pot')).put(4, 0, 9, id('decorated_pot'));
      }
    } },
  { name: 'store', weight: 6, most: 4, size: [-2, -1, 0, 2, 3, 6], ways: [{ a: 0, h: 0, d: 7, to: 'north' }],
    draw: (b, g, page) => { room(b, page, -2, -1, 0, 2, 3, 6); entry(b, g); exits(b, g); b.fill(1, 0, 2, 1, 0, 4, B.STONE_BRICKS).put(1, 0, 1, B.shapeBlock({ kind: 'slab', base: 'stone_brick', half: 'bottom' })).put(1, 0, 5, B.shapeBlock({ kind: 'slab', base: 'stone_brick', half: 'bottom' })).chest(1, 1, 3, 'west', 'stronghold_corridor').put(1, 1, 2, id('candle')); light(b, -1, 1, 3, 'east'); } },
  { name: 'library', weight: 12, most: 2, after: 4, size: [-6, -1, 0, 6, 9, 14], ways: [],
    draw: (b, g, page) => {
      room(b, page, -6, -1, 0, 6, 9, 14); entry(b, g);
      const P = id('oak_planks'), S = id('bookshelf'), F = id('oak_fence');
      // Shelves along the walls and in rows, a gallery round it, a lamp over the reading desk.
      for (const d of [1, 5, 9, 13]) for (const a of [-5, 5]) b.fill(a, 0, d, a, 8, d, P);
      for (const a of [-5, 5]) for (const [p, q] of [[2, 4], [6, 8], [10, 12]]) b.fill(a, 0, p, a, 2, q, S).fill(a, 5, p, a, 7, q, S);
      for (const d of [4, 7, 10]) for (const m of [-1, 1]) b.fill(m * 2, 0, d, m * 3, 2, d, S).put(m * 2, 3, d, id('candle'));
      b.fill(-5, 4, 1, 5, 4, 13, P).fill(-3, 4, 3, 3, 4, 11, B.AIR).fill(-3, 5, 2, 3, 5, 2, F).fill(-3, 5, 12, 3, 5, 12, F).fill(-4, 5, 3, -4, 5, 11, B.AIR).fill(-3, 5, 3, -3, 5, 11, B.AIR);
      for (let d = 3; d <= 11; d++) b.put(-3, 4, d, P).put(3, 4, d, P).put(-3, 5, d, F).put(3, 5, d, F);
      b.fill(-4, 0, 13, -4, 5, 13, b.facing('ladder', 'south')).put(-3, 5, 12, B.AIR);
      b.fill(0, 6, 7, 0, 8, 7, F).fill(-1, 6, 7, 1, 6, 7, F).put(0, 6, 6, F).put(0, 6, 8, F); for (const [a, d] of [[-1, 7], [1, 7], [0, 6], [0, 8]]) b.put(a, 7, d, B.TORCH);
      b.put(0, 0, 12, id('lectern')).chest(4, 0, 13, 'south', 'stronghold_library').chest(4, 5, 13, 'south', 'stronghold_library', 1);
      b.fill(-5, 0, 1, 5, 8, 13, (x, y, z) => (page.get(x, y, z) === B.AIR && page.chance(x, y, z, 83) < 0.035 ? B.COBWEB : -1));
    } },
  { name: 'smithy', weight: 5, most: 1, after: 3, size: [-4, -1, 0, 4, 4, 8], ways: [{ a: -5, h: 0, d: 4, to: 'west' }],
    draw: (b, g, page) => { room(b, page, -4, -1, 0, 4, 4, 8); entry(b, g); exits(b, g); b.fill(1, 0, 7, 3, 0, 7, B.STONE_BRICKS).fill(2, 0, 7, 2, 1, 7, B.LAVA).put(2, 1, 7, B.AIR).put(1, 1, 7, id('iron_bars')).put(3, 1, 7, id('iron_bars')).put(2, 0, 6, b.stairs('stone_brick', 'north')).put(-1, 0, 7, id('anvil')).put(-3, 0, 7, id('smithing_table')).put(-3, 0, 1, id('cauldron')).put(3, 0, 4, id('grindstone')).chest(3, 0, 2, 'west', 'stronghold_corridor').put(3, 0, 1, id('barrel')).put(0, 3, 4, id('lantern_hanging')); } },
];
const GATE: Mold<Hold> = {
  name: 'portal', weight: 10, most: 1, after: 3, marks: ['portal'], size: [-6, -2, 0, 6, 6, 16], ways: [],
  draw: (b, g, page) => {
    const M = bricks(page), r = new Random(g.seed);
    b.fill(-6, -2, 0, 6, 6, 16, M).fill(-5, 0, 1, 5, 5, 15, B.AIR); entry(b, g);
    // Pools of lava along the walls and under the frame, behind bars.
    for (const m of [-1, 1]) b.fill(m * 5, -1, 2, m * 5, -1, 6, B.LAVA).fill(m * 4, 0, 2, m * 4, 0, 6, id('iron_bars'));
    b.fill(-3, 0, 7, 3, 1, 14, M).fill(-1, 0, 9, 1, 0, 11, B.LAVA).fill(-1, 1, 9, 1, 1, 11, B.AIR).fill(-2, 2, 8, 2, 2, 12, B.AIR);
    for (let i = 0; i < 2; i++) b.fill(-1, i, 5 + i, 1, i, 5 + i, b.stairs('stone_brick', 'north'));
    b.put(0, 1, 7, B.STONE_BRICKS);
    const F = (w: Horizontal) => B.stBlock({ kind: 'frame', facing: b.f.way(w), eye: r.next() < 0.1 });
    for (let i = -1; i <= 1; i++) b.put(i, 1, 8, F('north')).put(i, 1, 12, F('south')).put(-2, 1, 10 + i, F('east')).put(2, 1, 10 + i, F('west'));
    b.spawner(0, 1, 7, 'silverfish');
    for (const a of [-5, 5]) for (const d of [1, 8, 15]) b.fill(a, 0, d, a, 5, d, B.STONE_BRICKS).put(a, 3, d, id('chiseled_stone_bricks'));
    for (const d of [3, 8, 13]) b.put(0, 5, d, d === 8 ? B.AIR : id('lantern_hanging'));
    for (const a of [-3, 3]) b.fill(a, 2, 16, a, 4, 16, id('iron_bars'));
    b.put(-4, 0, 15, id('decorated_pot')).put(4, 0, 15, id('decorated_pot'));
  },
};
const HEAD: Mold<Hold> = { ...ROOMS.find((m) => m.name === 'crossing')!, name: 'heart', weight: 0, ways: [...ROOMS.find((m) => m.name === 'crossing')!.ways, { a: 0, h: 0, d: -1, to: 'south' }] };

function stronghold(s: Start): Plan | null {
  const top = s.land.surface(s.x, s.z), y = Math.min(top - 16, -8 + s.r.nextInt(38));
  for (let i = 0; i < 24; i++) {
    const r = new Random(s.seed + i * 7919), at = new Frame(s.x, y, s.z, turnAt(r.nextInt(4)));
    const all = grow<Hold>(HEAD, at, { molds: ROOMS, r, most: 60, steps: 14, reach: 90, fits: (b) => b.y0 > -58 && b.y1 < Math.min(56, s.land.surface(b.x0 + b.x1 >> 1, b.z0 + b.z1 >> 1) - 6), with: undefined });
    // The room with the portal takes the place of the farthest hall it fits behind.
    const ends = all.flatMap((g) => g.mold.ways.map((w, j) => ({ g, w, j }))).filter(({ g, j }) => !g.open[j] && g.step >= 4).sort((p, q) => q.g.step - p.g.step);
    for (const { g, w, j } of ends) {
      const f = new Frame(...g.f.at(w.a, w.h, w.d), ({ north: 'south', south: 'north', east: 'west', west: 'east' } as const)[g.f.way(w.to)]), box = f.box(...GATE.size);
      if (box.y0 <= -58 || box.y1 > 50 || box.y1 > s.land.surface(box.x0 + box.x1 >> 1, box.z0 + box.z1 >> 1) - 5 || all.some((o) => o.box.x0 <= box.x1 && o.box.x1 >= box.x0 && o.box.y0 <= box.y1 && o.box.y1 >= box.y0 && o.box.z0 <= box.z1 && o.box.z1 >= box.z0)) continue;
      g.open[j] = true;
      const gate: Grown<Hold> = { mold: GATE, f, box, open: [], step: g.step + 1, seed: r.nextUint() >>> 1, with: undefined };
      if (!all.some((o) => o.mold.name === 'library') || all.length < 25) { g.open[j] = false; break; }
      return { parts: partsOf([...all, gate]), heart: f.at(0, 2, 7), variant: `${all.length + 1}` };
    }
  }
  return null;
}

export const STRONGHOLDS: Kind[] = [{ name: 'stronghold', spacing: 1, separation: 0, salt: 0, rings: { count: 128, distance: 32, spread: 3 }, reach: 112, lay: stronghold }];
