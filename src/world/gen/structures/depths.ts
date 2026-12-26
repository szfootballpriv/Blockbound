import * as B from '../../blocks';
import type { Horizontal } from '../../blocks';
import { Random } from '../random';
import { grow, partsOf, type Grown, type Mold } from './grow';
import { mixed, turnAt } from './ground';
import type { Kind, Part, Plan, Start } from './index';
import { block, Brush, Frame, soft, type Box, type Page, type Paint } from './page';

/** Mines, lost rooms, dungeons, buried towns and old bones: what lies under the land. */

const id = block, rs = B.rsBlock;
/** What a wall is of at a height: stone above, deepslate below. */
const rock = (y: number): number => (y < 0 ? B.DEEPSLATE : B.STONE);
/** Water and lava stay outside: what of them would run in through the walls of a box is closed off. */
function seal(page: Page, b: Box, with_: (y: number) => number = rock): void {
  page.each({ x0: b.x0 - 1, y0: b.y0 - 1, z0: b.z0 - 1, x1: b.x1 + 1, y1: b.y1 + 1, z1: b.z1 + 1 }, (x, y, z) => { if (B.FLUID_KIND[page.get(x, y, z)]) page.set(x, y, z, with_(y)); });
}

// --- Mineshafts ------------------------------------------------------------------------------------

interface Mine { wood: string }
const planks = (g: Grown<Mine>): number => id(`${g.with.wood}_planks`), fence = (g: Grown<Mine>): number => id(`${g.with.wood}_fence`);
/** Open space, with a floor of planks where there is none. */
function dig(b: Brush, g: Grown<Mine>, page: Page, a0: number, h0: number, d0: number, a1: number, h1: number, d1: number): void {
  const box = b.f.box(a0, h0, d0, a1, h1, d1);
  seal(page, box);
  page.fill(box, B.AIR);
  b.fill(a0, h0 - 1, d0, a1, h0 - 1, d1, (x, y, z) => (soft(page.get(x, y, z)) ? planks(g) : -1));
}
const rail = (b: Brush, across = false): number => { const on = b.f.way('north'), ns = (on === 'north' || on === 'south') !== across; return rs({ kind: 'rail', rail: 'rail', shape: ns ? 'north_south' : 'east_west', powered: false }); };
function corridor(name: string, long: number, weight: number, webs = false): Mold<Mine> {
  return {
    name, weight, ...(webs ? { most: 3, after: 2 } : {}), size: [-1, 0, 0, 1, 2, long - 1], ways: [{ a: 0, h: 0, d: long, to: 'north' }, ...(long > 12 ? [{ a: -2, h: 0, d: 7, to: 'west' as const }, { a: 2, h: 0, d: 12, to: 'east' as const }] : [])],
    draw: (b, g, page) => {
      dig(b, g, page, -1, 0, 0, 1, 2, long - 1);
      const P = planks(g), F = fence(g), rails = !webs && g.seed % 3 === 0;
      for (let d = 2; d < long; d += 5) {
        // Props: a beam on two posts, or only the beam where the roof is gone.
        const [x, y, z] = b.f.at(0, 3, d);
        if (page.has(x, z) && soft(page.get(x, y, z)) && page.chance(x, y, z, 31) < 0.5) continue;
        b.fill(-1, 2, d, 1, 2, d, P).fill(-1, 0, d, -1, 1, d, F).fill(1, 0, d, 1, 1, d, F);
        b.put(0, 2, d - 1, (u, v, w) => (page.chance(u, v, w, 32) < 0.2 ? B.WALL_TORCHES[b.f.way('north')] : -1)).put(0, 2, d + 1, (u, v, w) => (page.chance(u, v, w, 32) < 0.2 ? B.WALL_TORCHES[b.f.way('south')] : -1));
        for (const a of [-1, 1]) for (const e of [d - 1, d + 1]) b.put(a, 2, e, (u, v, w) => (page.chance(u, v, w, 33) < (webs ? 0.7 : 0.12) ? B.COBWEB : -1));
      }
      if (rails) for (let d = 0; d < long; d++) b.put(0, 0, d, (x, y, z) => (page.chance(x, y, z, 34) < 0.75 && !soft(page.get(x, y - 1, z)) ? rail(b) : -1));
      if (webs) { b.spawner(0, 0, 5, 'cave_spider'); b.fill(-1, 0, 1, 1, 2, long - 2, (x, y, z) => (page.get(x, y, z) === B.AIR && page.chance(x, y, z, 35) < 0.45 ? B.COBWEB : -1)); }
      const at = 3 + g.seed % (long - 5);
      if ((g.seed >>> 6) % 100 < 30 || webs) { b.put(1, 0, at, B.AIR).put(1, 1, at, B.AIR); if ((g.seed >>> 14) % 2 && !webs) { b.put(1, 0, at, rail(b)); const [x, y, z] = b.f.at(1, 0, at); page.mob('chest_minecart', x + 0.5, y + 0.0625, z + 0.5, g.seed, { loot: 'abandoned_mineshaft' }); } else b.chest(1, 0, at, 'west', 'abandoned_mineshaft'); }
    },
  };
}
const steps = (name: string, up: boolean): Mold<Mine> => ({
  name, weight: 1, size: up ? [-1, 0, 0, 1, 8, 8] : [-1, -6, 0, 1, 3, 8], ways: [{ a: 0, h: up ? 6 : -6, d: 9, to: 'north' }],
  draw: (b, g, page) => {
    for (let d = 0; d < 9; d++) { const h = (up ? 1 : -1) * Math.max(0, Math.min(6, d - 1)); dig(b, g, page, -1, h, d, 1, h + 2 + (d > 0 && d < 8 ? (up ? 0 : 1) : 0), d); if (d > 1 && d < 8) b.fill(-1, h - (up ? 1 : 0), d, 1, h - (up ? 1 : 0), d, b.stairs(g.with.wood, up ? 'north' : 'south')); }
  },
});
const MINE: Mold<Mine>[] = [
  corridor('long', 20, 30), corridor('mid', 15, 24), corridor('short', 10, 12), corridor('webbed', 15, 7, true),
  { name: 'crossing', weight: 20, size: [-2, 0, 0, 2, 2, 4], ways: [{ a: 0, h: 0, d: 5, to: 'north' }, { a: -3, h: 0, d: 2, to: 'west' }, { a: 3, h: 0, d: 2, to: 'east' }],
    draw: (b, g, page) => { dig(b, g, page, -2, 0, 0, 2, 2, 4); for (const a of [-2, 2]) for (const d of [0, 4]) b.fill(a, 0, d, a, 2, d, planks(g)); } },
  // One over the other, joined by ladders.
  { name: 'gallery', weight: 8, most: 3, size: [-3, 0, 0, 3, 7, 6], ways: [{ a: 0, h: 0, d: 7, to: 'north' }, { a: -4, h: 5, d: 3, to: 'west' }, { a: 4, h: 5, d: 3, to: 'east' }],
    draw: (b, g, page) => {
      dig(b, g, page, -3, 0, 0, 3, 7, 6);
      b.fill(-3, 4, 0, 3, 4, 6, planks(g)).fill(-1, 4, 2, 1, 4, 4, B.AIR);
      for (const a of [-3, 3]) for (const d of [0, 6]) b.fill(a, 0, d, a, 7, d, id(`${g.with.wood}_log`));
      for (const [a, d] of [[-2, 1], [2, 1], [-2, 5], [2, 5]]) b.put(a, 5, d, fence(g));
      b.fill(3, 0, 5, 3, 3, 5, planks(g)).fill(2, 0, 5, 2, 4, 5, b.facing('ladder', 'west')).put(2, 5, 5, B.AIR).put(0, 7, 3, id('lantern_hanging')).put(-2, 5, 5, id('barrel'));
    } },
  steps('up', true), steps('down', false),
  // What the miners kept for themselves.
  { name: 'store', weight: 5, most: 2, after: 3, size: [-3, 0, 0, 3, 3, 6], ways: [],
    draw: (b, g, page) => {
      dig(b, g, page, -3, 0, 0, 3, 3, 6);
      b.fill(-3, 0, 0, 3, 3, 0, planks(g)).fill(-1, 0, 0, 1, 2, 0, B.AIR).door(0, 0, 0, g.with.wood === 'oak' ? 'oak' : 'dark_oak').fill(-1, 0, 0, -1, 2, 0, planks(g)).fill(1, 0, 0, 1, 2, 0, planks(g)).put(0, 2, 0, planks(g));
      b.chest(-2, 0, 6, 'south', 'abandoned_mineshaft').chest(2, 0, 6, 'south', 'simple_dungeon').fill(3, 0, 2, 3, 1, 4, id('barrel')).put(-3, 0, 3, id('raw_iron_block')).put(-3, 0, 4, id('coal_block')).put(-3, 1, 4, id('lantern')).put(0, 0, 6, B.CRAFTING_TABLE).put(1, 0, 6, b.facing('furnace', 'south')).put(-3, 0, 1, id('decorated_pot'));
      b.fill(-3, 3, 1, 3, 3, 1, planks(g)).fill(-3, 3, 5, 3, 3, 5, planks(g)).put(3, 3, 6, B.COBWEB).put(-3, 2, 6, B.COBWEB);
    } },
  // Where the roof came down: the end of a tunnel.
  { name: 'fallen', weight: 5, size: [-1, 0, 0, 1, 2, 4], ways: [], draw: (b, g, page) => { dig(b, g, page, -1, 0, 0, 1, 2, 4); b.fill(-1, 0, 1, 1, 2, 4, (x, y, z) => { const [, h, d] = b.f.into(x, y, z); return page.chance(x, y, z, 36) < (d - h) * 0.32 ? (page.chance(x, y, z, 37) < 0.6 ? B.GRAVEL : B.COBBLESTONE) : -1; }); b.put(0, 1, 2, fence(g)); } },
];
const SHAFT: Mold<Mine> = {
  name: 'hall', weight: 0, size: [-5, 0, 0, 5, 5, 10], ways: [{ a: 0, h: 0, d: 11, to: 'north' }, { a: -6, h: 0, d: 5, to: 'west' }, { a: 6, h: 0, d: 5, to: 'east' }, { a: 0, h: 0, d: -1, to: 'south' }],
  draw: (b, g, page) => {
    seal(page, g.box);
    // A round cavern, its floor of dirt.
    b.fill(-5, 0, 0, 5, 5, 10, (x, y, z) => { const [a, h, d] = b.f.into(x, y, z); return (a / 5.6) ** 2 + (h / 6) ** 2 + ((d - 5) / 5.6) ** 2 < 1.05 ? B.AIR : -1; });
    b.fill(-1, 0, 0, 1, 2, 10, B.AIR).fill(-5, 0, 4, 5, 2, 6, B.AIR).fill(-5, -1, 0, 5, -1, 10, (x, y, z) => (page.chance(x, y, z, 38) < 0.8 ? B.DIRT : id('coarse_dirt')));
    for (const [a, d] of [[-2, 2], [2, 8]]) b.fill(a, 0, d, a, 3, d, fence(g)).put(a, 0, d + 1, id('barrel'));
    b.put(0, 5, 5, id('iron_chain')).put(0, 4, 5, id('lantern_hanging')).put(-3, 0, 5, rail(b, true)).put(-4, 0, 5, rail(b, true)).put(3, 0, 5, rail(b, true));
  },
};
function mineshaft(s: Start): Plan | null {
  const mesa = /badlands/.test(s.biome), wood = mesa ? 'dark_oak' : 'oak', y = mesa ? Math.min(s.land.surface(s.x, s.z) - 8, 64) : -30 + s.r.nextInt(70);
  if (!mesa && y > s.land.surface(s.x, s.z) - 14) return null;
  const roof = (b: Box) => mesa || b.y1 < Math.min(50, s.land.surface(b.x0 + b.x1 >> 1, b.z0 + b.z1 >> 1) - 5);
  const all = grow<Mine>(SHAFT, new Frame(s.x, y, s.z, turnAt(s.r.nextInt(4))), { molds: MINE, r: s.r, most: 70, steps: 8, reach: 80, fits: (b) => b.y0 > -58 && roof(b), with: { wood } });
  return all.length < 8 ? null : { parts: partsOf(all, true), heart: [s.x, y, s.z], variant: mesa ? 'mesa' : 'plain' };
}

// --- Dungeons --------------------------------------------------------------------------------------

const KEEPERS = ['zombie', 'zombie', 'skeleton', 'spider'] as const;
function dungeon(s: Start): Plan | null {
  const land = s.land, r = s.r;
  for (let i = 0; i < 4; i++) {
    // Beside a cave, on the level of its floor: one way or more lead in from there.
    const cx = s.x - 8 + r.nextInt(16), cz = s.z - 8 + r.nextInt(16), w = 2 + r.nextInt(3), d = 2 + r.nextInt(3), h = 4, top = Math.min(land.surface(cx, cz) - 10, 100);
    if (land.wet(cx, cz) && !land.below) continue;
    const rockAt = land.column(cx, cz), floors: number[] = [];
    for (let v = -55, was = rockAt(-56); v < top; v++) { const now = rockAt(v); if (was && !now) floors.push(v); was = now; }
    if (!floors.length) continue;
    const y = r.pick(floors), side = r.nextInt(4), x = cx + (side === 0 ? w + 1 : side === 1 ? -w - 1 : 0), z = cz + (side === 2 ? d + 1 : side === 3 ? -d - 1 : 0);
    if (!land.column(x, z)(y - 1)) continue;
    let open = 0, floor = 0, roof = 0;
    for (const [a, c] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]]) { const at = land.column(x + a * (w + 1), z + c * (d + 1)); if (at(y - 1)) floor++; if (at(y + h)) roof++; if (!at(y) && !at(y + 1)) open++; }
    if (floor < 7 || roof < 7 || open < 1 || open > 5) continue;
    const form = r.nextInt(4), mob = r.pick(KEEPERS), box: Box = { x0: x - w - 1, y0: y - 1, z0: z - d - 1, x1: x + w + 1, y1: y + h, z1: z + d + 1 }, seed = s.seed;
    return { heart: [x, y, z], variant: `${mob}_${form}`, parts: [{ box, draw: (page) => {
      const M: Paint = mixed(page, 41, [B.MOSSY_COBBLESTONE, 0.6], B.COBBLESTONE), D: Paint = form === 3 ? mixed(page, 41, [id('cobbled_deepslate'), 0.6], [id('deepslate_bricks'), 0.25], id('cracked_deepslate_bricks')) : M, q = new Random(seed);
      seal(page, box);
      page.each(box, (u, v, t) => {
        const rim = u === box.x0 || u === box.x1 || t === box.z0 || t === box.z1, now = page.get(u, v, t);
        if (v === box.y0) { if (!soft(now) || !rim) page.set(u, v, t, typeof D === 'number' ? D : D(u, v, t)); }
        // The walls stand where there was rock: where a cave comes by, it is open.
        else if (rim || v === box.y1) { if (!soft(now)) page.set(u, v, t, typeof D === 'number' ? D : D(u, v, t)); }
        else page.set(u, v, t, B.AIR);
      });
      page.spawner(x, y, z, mob);
      if (form === 1) for (const a of [-w + 1, w - 1]) for (const c of [-d + 1, d - 1]) page.fill({ x0: x + a, y0: y, z0: z + c, x1: x + a, y1: y + 3, z1: z + c }, id(`${y < 0 ? 'deepslate_brick' : 'stone_brick'}_wall`));
      if (form === 2) page.each({ x0: x - w, y0: y, z0: z - d, x1: x + w, y1: y + 3, z1: z + d }, (u, v, t) => { if (page.get(u, v, t) === B.AIR && page.chance(u, v, t, 42) < 0.14) page.set(u, v, t, B.COBWEB); });
      if (form === 3) for (const [a, c] of [[-w, -d], [w, d]]) { page.set(x + a, y, z + c, id('bone_block')); page.set(x + a, y + 1, z + c, mob === 'skeleton' ? id('skeleton_skull') : id('candle')); }
      for (let n = 0; n < 2; n++) { const side = q.nextInt(4), a = side < 2 ? (side ? w : -w) : q.nextInt(w * 2 - 1) - w + 1, c = side < 2 ? q.nextInt(d * 2 - 1) - d + 1 : side === 2 ? d : -d, f: Horizontal = side === 0 ? 'east' : side === 1 ? 'west' : side === 2 ? 'north' : 'south'; if (a || c) page.chest(x + a, y, z + c, B.chestBlock(f, 'single'), 'simple_dungeon', (seed ^ n * 0x5bd1) & 0x7fffffff); }
    } }] };
  }
  return null;
}

// --- Fossils ---------------------------------------------------------------------------------------

function fossil(s: Start): Plan | null {
  const deep = s.r.next() < 0.5, top = s.land.surface(s.x, s.z), y = deep ? -56 + s.r.nextInt(48) : top - 15 - s.r.nextInt(9), along = s.r.next() < 0.5, long = 7 + s.r.nextInt(7), skull = s.r.next() < 0.45, ribs = 2 + s.r.nextInt(3);
  const f = new Frame(s.x, y, s.z, along ? 'north' : 'east'), box = skull ? f.box(-3, 0, 0, 3, 6, 6) : f.box(-ribs - 1, 0, 0, ribs + 1, ribs + 2, long);
  return { heart: [s.x, y, s.z], variant: `${skull ? 'skull' : 'spine'}${deep ? '_deep' : ''}`, parts: [{ box, draw: (page) => {
    const b = new Brush(page, f), on = b.f.way('north'), z = on === 'north' || on === 'south', V = id('bone_block'), D = id(z ? 'bone_block_z' : 'bone_block_x'), A = id(z ? 'bone_block_x' : 'bone_block_z'), ore = deep ? id('deepslate_diamond_ore') : B.COAL_ORE;
    const bone = (a: number, h: number, d: number, of: number) => b.put(a, h, d, (x, v, w) => { const now = page.get(x, v, w); if (now === B.BEDROCK || B.FLUID_KIND[now]) return -1; const c = page.chance(x, v, w, 51); return c < 0.1 ? -1 : c < 0.17 ? ore : of; });
    if (skull) for (let a = -3; a <= 3; a++) for (let h = 0; h <= 6; h++) for (let d = 0; d <= 6; d++) {
      const u = Math.abs(a), shell = u === 3 || h === 6 || d === 0 || d === 6 || h === 0, cut = (u === 3 ? 1 : 0) + (h === 6 || h === 0 ? 1 : 0) + (d === 0 || d === 6 ? 1 : 0);
      if (!shell || cut > 1 && (u === 3 && h === 6 || h === 0) || (d === 0 && u >= 1 && u <= 2 && h >= 3 && h <= 4) || (d === 0 && u === 0 && h === 2) || h === 0 && d > 3) continue;
      bone(a, h, d, u === 3 ? A : h === 6 ? D : V);
    } else for (let d = 0; d <= long; d++) {
      bone(0, ribs + 2, d, D);
      if (d % 2 === 0 && d < long) for (const m of [-1, 1]) { for (let a = 1; a <= ribs; a++) bone(m * a, ribs + 1, d, A); for (let h = 1; h <= ribs; h++) bone(m * (ribs + 1), h, d, V); bone(m * ribs, 0, d, A); }
    }
  } }] };
}

// --- Trail ruins -----------------------------------------------------------------------------------

const GLAZE = ['orange', 'yellow', 'light_blue', 'blue', 'red', 'white', 'purple', 'green'] as const;
function trailRuins(s: Start): Plan | null {
  const land = s.land, y = land.surface(s.x, s.z) - 13, r = s.r, way = turnAt(r.nextInt(4)), f = new Frame(s.x, y, s.z, way);
  if (land.wet(s.x, s.z)) return null;
  const parts: Part[] = [], fill = (page: Page): Paint => mixed(page, 61, [B.GRAVEL, 0.35], [B.DIRT, 0.3], [id('coarse_dirt'), 0.2], B.AIR);
  // The road, and houses along it that the ground has swallowed.
  const long = 26 + r.nextInt(12);
  parts.push({ box: f.box(-2, -1, 0, 2, 4, long), draw: (page) => {
    const b = new Brush(page, f), F = fill(page);
    b.fill(-2, 0, 0, 2, 3, long, F).fill(-2, -1, 0, 2, -1, long, mixed(page, 62, [id('packed_mud'), 0.3], [B.COBBLESTONE, 0.3], [id('mud_bricks'), 0.2], B.GRAVEL));
    for (let d = 1; d < long; d += 3) { const a = (d * 7) % 5 - 2; b.buried(a, 0, d, 'gravel', 'dig_trail_ruins_common'); }
    for (let d = 4; d < long; d += 9) for (const a of [-2, 2]) b.put(a, 0, d, id('mud_brick_wall')).put(a, 1, d, id('mud_brick_wall')).put(a, 2, d, id('lantern'));
  } });
  const tall = r.nextInt(4);
  for (let i = 0, d = 1; d < long - 6; i++, d += 9 + r.nextInt(3)) for (const m of [-1, 1]) {
    if (r.next() < 0.15) continue;
    const w = 5 + r.nextInt(3), e = 5 + r.nextInt(3), h = i === tall && m > 0 ? 15 : 3 + r.nextInt(3), a0 = m > 0 ? 4 : -3 - w, one = r.pick(GLAZE), two = r.pick(GLAZE), rare = 1 + r.nextInt(2), d0 = d, seed = r.nextUint();
    parts.push({ loose: true, box: f.box(a0, -1, d0, a0 + w - 1, h, d0 + e - 1), draw: (page) => {
      const b = new Brush(page, f), a1 = a0 + w - 1, d1 = d0 + e - 1, W = mixed(page, 63, [id('mud_bricks'), 0.42], [id('packed_mud'), 0.15], [id(`${one}_terracotta`), 0.2], [id(`${two}_terracotta`), 0.1], [id('terracotta'), 0.05], -1);
      b.fill(a0, 0, d0, a1, h, d1, h > 9 ? mixed(page, 61, [B.DIRT, 0.3], [B.GRAVEL, 0.2], -1) : fill(page)).fill(a0, -1, d0, a1, -1, d1, mixed(page, 64, [id('mud_bricks'), 0.5], [id(`${one}_terracotta`), 0.3], B.COBBLESTONE)).walls(a0, 0, d0, a1, h, d1, W);
      for (const a of [a0, a1]) for (const c of [d0, d1]) b.fill(a, 0, c, a, h, c, mixed(page, 65, [id('mud_bricks'), 0.75], id('packed_mud')));
      b.fill(m > 0 ? a0 : a1, 0, d0 + 2, m > 0 ? a0 : a1, 1, d0 + 3, B.GRAVEL);
      const q = new Random(seed);
      for (let n = 0; n < 3 + rare; n++) { const a = a0 + 1 + q.nextInt(w - 2), c = d0 + 1 + q.nextInt(e - 2); b.buried(a, 0, c, 'gravel', n < rare ? 'dig_trail_ruins_rare' : 'dig_trail_ruins_common'); }
      b.put(a0 + 1, 1, d0 + 1, id('decorated_pot')).put(a0 + 1, 0, d0 + 1, id('mud_bricks'));
    } });
  }
  return { parts, heart: [s.x, y, s.z] };
}

// --- Old vaults: small locked rooms ----------------------------------------------------------------

function vault(s: Start): Plan | null {
  const r = s.r, y = -48 + r.nextInt(80), top = s.land.surface(s.x, s.z);
  if (y > top - 20 || s.land.wet(s.x, s.z)) return null;
  const f = new Frame(s.x, y, s.z, turnAt(r.nextInt(4)), r.next() < 0.5), kind = r.pick(['darts', 'levers', 'drop'] as const), way = 6 + r.nextInt(8), box = f.box(-5, -7, -way, 5, 6, 12);
  return { heart: [s.x, y, s.z], variant: kind, parts: [{ box, draw: (page) => {
    const b = new Brush(page, f), deep = y < 0, M = deep ? mixed(page, 71, [id('deepslate_bricks'), 0.6], [id('cracked_deepslate_bricks'), 0.2], id('cobbled_deepslate')) : mixed(page, 71, [B.STONE_BRICKS, 0.5], [B.MOSSY_STONE_BRICKS, 0.25], B.CRACKED_STONE_BRICKS), CH = id(deep ? 'chiseled_deepslate' : 'chiseled_stone_bricks'), step = (w: Horizontal) => b.stairs(deep ? 'deepslate_brick' : 'stone_brick', w);
    seal(page, f.box(-4, -1, 0, 4, 5, 12)); seal(page, f.box(-1, 0, -way, 1, 2, -1));
    // A tunnel in, half fallen, then the outer room and what guards the inner one.
    b.fill(-1, 0, -way, 1, 2, -1, (x, yy, z) => (page.chance(x, yy, z, 72) < 0.12 ? B.GRAVEL : B.AIR)).fill(-1, -1, -way, 1, -1, -1, (x, yy, z) => (soft(page.get(x, yy, z)) || page.chance(x, yy, z, 73) < 0.4 ? (deep ? id('cobbled_deepslate') : B.COBBLESTONE) : -1));
    b.fill(-4, -1, 0, 4, 5, 12, M).fill(-3, 0, 1, 3, 3, 7, B.AIR).fill(-2, 0, 9, 2, 3, 11, B.AIR).fill(-1, 0, 0, 1, 2, 0, B.AIR).put(-1, 2, 0, step('west')).put(1, 2, 0, step('east'));
    for (const a of [-3, 3]) for (const d of [1, 7]) b.fill(a, 0, d, a, 3, d, id(deep ? 'polished_deepslate' : 'stone_brick_wall')).put(a, 3, d, CH);
    b.put(-2, 0, 11, CH).put(-2, 1, 11, id('soul_lantern')).put(2, 0, 11, id('decorated_pot'));
    b.chest(0, 0, 11, 'south', 'stronghold_corridor').chest(2, 0, 10, 'west', 'simple_dungeon').put(0, 4, 4, CH).put(0, 3, 4, id('iron_chain')).put(0, 2, 4, id('soul_lantern_hanging'));
    if (kind === 'darts') {
      // A door in plain sight, and strings before it that make the walls shoot.
      b.fill(0, 0, 8, 0, 1, 8, B.AIR);
      const e = b.f.way('east'), w = b.f.way('west');
      for (const [d, m] of [[3, -1], [5, 1]] as const) {
        b.put(-3, 0, d, rs({ kind: 'hook', facing: e, attached: true, powered: false })).fill(-2, 0, d, 2, 0, d, rs({ kind: 'string', attached: true, disarmed: false, powered: false })).put(3, 0, d, rs({ kind: 'hook', facing: w, attached: true, powered: false }));
        for (const a of [-4, 4]) b.put(a, 0, d, CH);
        const [x, yy, z] = b.f.at(4 * m, 1, d);
        page.chest(x, yy, z, rs({ kind: 'dispenser', facing: m < 0 ? e : w, triggered: false }), 'jungle_temple_dispenser', b.seedAt(x, yy, z));
      }
    } else if (kind === 'levers') {
      // An iron door, and three levers of which one opens it.
      b.fill(0, 0, 8, 0, 1, 8, B.AIR).door(0, 0, 8, 'iron').put(1, 1, 8, CH).put(1, 1, 7, rs({ kind: 'lever', face: 'wall', facing: b.f.way('south'), powered: false }));
      for (const [a, d, to] of [[-4, 3, 'east'], [4, 5, 'west']] as [number, number, Horizontal][]) {
        b.put(a, 1, d, CH).put(a + (a < 0 ? 1 : -1), 1, d, rs({ kind: 'lever', face: 'wall', facing: b.f.way(to), powered: false }));
        const [x, yy, z] = b.f.at(a, 2, d);
        page.chest(x, yy, z, rs({ kind: 'dispenser', facing: b.f.way(to), triggered: false }), 'jungle_temple_dispenser', b.seedAt(x, yy, z));
      }
      b.put(-1, 1, 8, CH).put(0, 0, 9, B.AIR).put(1, 1, 9, rs({ kind: 'lever', face: 'wall', facing: b.f.way('north'), powered: false }));
    } else {
      // The floor before the door is gravel over a pit with webs in it; a ladder leads out.
      b.fill(0, 0, 8, 0, 1, 8, B.AIR).fill(-3, -6, 3, 3, -1, 6, M).fill(-2, -5, 4, 2, -2, 5, B.AIR).fill(-2, -1, 4, 2, -1, 5, id('cobweb')).fill(-2, -5, 4, 2, -5, 5, (x, yy, z) => (page.chance(x, yy, z, 74) < 0.3 ? id('bone_block') : page.chance(x, yy, z, 75) < 0.4 ? B.COBWEB : B.AIR));
      b.fill(-2, -5, 4, -2, -1, 4, b.facing('ladder', 'east')).chest(2, -5, 5, 'west', 'simple_dungeon');
    }
  } }] };
}

export const DEPTHS: Kind[] = [
  { name: 'trail_ruins', spacing: 34, separation: 8, salt: 83469867, biomes: /^(taiga|snowy_taiga|birch_forest|jungle)$/, now: /^(jungle|old_growth_(birch_forest|pine_taiga|spruce_taiga)|(snowy_)?taiga)$/, reach: 56, lay: trailRuins },
  { name: 'old_vault', spacing: 14, separation: 5, salt: 5519337, reach: 24, lay: vault },
  { name: 'fossil', spacing: 8, separation: 1, salt: 14357921, biomes: /^(desert|swamp|mangrove_swamp)$/, reach: 20, lay: fossil },
  { name: 'mineshaft', spacing: 1, separation: 0, salt: 30084232, frequency: 0.004, reach: 112, lay: mineshaft },
  { name: 'dungeon', spacing: 1, separation: 0, salt: 20083231, frequency: 0.13, often: 0.2, reach: 16, lay: dungeon },
];
