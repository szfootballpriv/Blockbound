import * as B from '../../blocks';
import type { Horizontal } from '../../blocks';
import { SEA_LEVEL } from '../../constants';
import { FRONTS, level, lieOf } from './ground';
import type { Kind, Part, Plan, Start } from './index';
import { block, Brush, Frame, LOCAL, meets, type Box, type Page } from './page';

/**
 * Villages (vanilla in kind: a meeting place with a bell, streets, houses with
 * beds, a house for every trade, farms, pens; the plans, houses and streets
 * are our own). Five peoples build in five ways, each with streets of its own
 * shape: crooked lanes on the plains, a walled market grid in the desert, a
 * wheel in the savanna, one long street in the snow, clearings in the taiga.
 */

const id = block;
type Roof = 'gable' | 'flat' | 'hip' | 'steep';
interface Style {
  name: 'plains' | 'desert' | 'savanna' | 'snowy' | 'taiga';
  /** The wood of doors, fences and furniture. */
  wood: string; log: string; walls: string[]; base: string; floor: string; roof: Roof; tiles: string; ridge: string;
  /** What the roof is closed with under its steps. */
  gable: string; path: string; lamp: string; plants: string[]; crops: string[]; ground: string; pens: string[];
  bed: string;
}
const STYLES: Record<Style['name'], Style> = {
  plains: { name: 'plains', wood: 'oak', log: 'oak_log', walls: ['oak_planks', 'white_terracotta', 'stripped_oak_wood'], base: 'cobblestone', floor: 'oak_planks', roof: 'gable', tiles: 'oak', ridge: 'oak', gable: 'oak_planks', path: 'dirt_path', lamp: 'lantern', plants: ['dandelion', 'poppy', 'cornflower', 'oxeye_daisy', 'azure_bluet'], crops: ['wheat', 'wheat', 'carrots', 'potatoes'], ground: 'grass_block', pens: ['cow', 'sheep', 'pig', 'chicken', 'horse'], bed: 'yellow' },
  desert: { name: 'desert', wood: 'jungle', log: 'cut_sandstone', walls: ['smooth_sandstone', 'sandstone', 'terracotta'], base: 'cut_sandstone', floor: 'smooth_sandstone', roof: 'flat', tiles: 'smooth_sandstone', ridge: 'cut_sandstone', gable: 'smooth_sandstone', path: 'smooth_sandstone', lamp: 'torch', plants: ['dead_bush', 'cactus'], crops: ['wheat', 'potatoes'], ground: 'sand', pens: ['camel', 'rabbit', 'goat'], bed: 'green' },
  savanna: { name: 'savanna', wood: 'acacia', log: 'acacia_log', walls: ['orange_terracotta', 'acacia_planks', 'yellow_terracotta', 'red_terracotta'], base: 'acacia_log', floor: 'acacia_planks', roof: 'hip', tiles: 'acacia', ridge: 'acacia', gable: 'acacia_planks', path: 'dirt_path', lamp: 'torch', plants: ['short_grass', 'orange_tulip', 'red_tulip'], crops: ['wheat', 'carrots', 'melon'], ground: 'grass_block', pens: ['cow', 'sheep', 'horse', 'llama'], bed: 'orange' },
  snowy: { name: 'snowy', wood: 'spruce', log: 'stripped_spruce_log', walls: ['spruce_planks', 'white_terracotta', 'light_blue_terracotta'], base: 'polished_diorite', floor: 'spruce_planks', roof: 'gable', tiles: 'spruce', ridge: 'spruce', gable: 'spruce_planks', path: 'dirt_path', lamp: 'lantern', plants: ['short_grass'], crops: ['potatoes', 'carrots'], ground: 'snow_block', pens: ['sheep', 'cow', 'rabbit'], bed: 'light_blue' },
  taiga: { name: 'taiga', wood: 'spruce', log: 'spruce_log', walls: ['spruce_planks', 'cobblestone', 'spruce_log'], base: 'mossy_cobblestone', floor: 'spruce_planks', roof: 'steep', tiles: 'spruce', ridge: 'cobblestone', gable: 'spruce_planks', path: 'dirt_path', lamp: 'lantern', plants: ['fern', 'short_grass', 'poppy', 'large_fern'], crops: ['pumpkin', 'potatoes', 'wheat'], ground: 'grass_block', pens: ['sheep', 'pig', 'chicken'], bed: 'purple' },
};

/** What a building needs to know: whose it is, whether anyone still lives here, a number of its own. */
interface House { style: Style; dead: boolean; seed: number }
interface Build { name: string; /** Half its width, and its depth from the front wall. */ w: number; d: number; h: number; weight: number; most: number; draw(b: Brush, v: House, page: Page): void }

const of = <T>(list: readonly T[], n: number): T => list[Math.abs(n) % list.length];
const slab = (base: string, half: 'bottom' | 'top' = 'bottom'): number => B.shapeBlock({ kind: 'slab', base, half });
const fence = (v: House): number => id(`${v.style.wood}_fence`);
const planks = (v: House): number => id(`${v.style.wood}_planks`);
const pane = (v: House, w = v.seed): number => (v.style.name === 'desert' ? (w % 3 ? B.AIR : fence(v)) : id('glass_pane'));

/** Someone who lives here; the dead of a lost village walk in its houses. */
function people(b: Brush, v: House, a: number, h: number, d: number, note = ''): void {
  // (vanilla villagers pools: one in twelve never learns anything.)
  if (!note && !v.dead && (Math.imul(v.seed + a * 31 + d * 7 + h, 0x9e3779b1) >>> 0) % 12 === 0) note = 'nitwit';
  b.mob(v.dead ? 'zombie_villager' : 'villager', a, h, d, note ? { note } : undefined);
}
const bed = (b: Brush, v: House, a: number, h: number, d: number, way: Horizontal): void => {
  b.bed(a, h, d, way);
  const [sa, sd] = LOCAL[way]; void sa; void sd; void v;
};
function lamp(b: Brush, v: House, a: number, h: number, d: number, wall: Horizontal | 'roof'): void {
  if (v.dead) return;
  if (wall === 'roof' && v.style.lamp === 'lantern') b.put(a, h, d, id('lantern_hanging'));
  else if (wall !== 'roof') b.torch(a, h, d, wall);
}

/**
 * A house: footing, corner posts, walls of the people's own stuff, windows,
 * the door at a = 0, a floor and the roof its people build. Its rooms are what
 * the builders below put in.
 */
function shell(b: Brush, v: House, page: Page, w: number, d: number, h: number, o: { door?: boolean; windows?: boolean; wall?: number; roof?: Roof; open?: boolean } = {}): void {
  const s = v.style, wall = id(o.wall !== undefined ? s.walls[o.wall % s.walls.length] : of(s.walls, v.seed)), post = id(s.log), e = d - 1;
  b.fill(-w, -1, 0, w, -1, e, id(s.base)).fill(-w + 1, -1, 1, w - 1, -1, e - 1, id(s.floor)).fill(-w, 0, 0, w, h - 1, e, B.AIR);
  b.walls(-w, 0, 0, w, h - 1, e, wall).walls(-w, 0, 0, w, 0, e, s.name === 'desert' || s.name === 'savanna' ? wall : id(s.base));
  for (const a of [-w, w]) for (const c of [0, e]) b.fill(a, 0, c, a, h - 1, c, post);
  if (s.name === 'desert') b.walls(-w, h - 1, 0, w, h - 1, e, id(of(['cut_sandstone', 'chiseled_sandstone', 'orange_terracotta', 'light_blue_terracotta'], v.seed >> 3)));
  if (s.name === 'savanna') b.walls(-w, h - 1, 0, w, h - 1, e, id('acacia_planks'));
  if (o.windows !== false) {
    const n = pane(v);
    for (const m of [-1, 1]) {
      if (w >= 3) b.put(m * (w - 1 - (w > 3 ? 1 : 0)), 1, 0, n);
      for (let c = 2; c < e - 1; c += 3) b.put(m * w, 1, c, n);
    }
    if (w >= 2) b.put(0, 1, e, n);
    if (s.name === 'plains' && w >= 3) for (const m of [-1, 1]) b.put(m * (w - 1 - (w > 3 ? 1 : 0)), 0, -1, slab('oak', 'top')).put(m * (w - 1 - (w > 3 ? 1 : 0)), 1, -1, (x, y, z) => (page.get(x, y, z) === B.AIR ? id(of(['potted_poppy', 'potted_dandelion', 'potted_cornflower', 'potted_oxeye_daisy'], v.seed)) : -1));
  }
  roof(b, v, w, d, h, o.roof ?? s.roof);
  if (o.door !== false) {
    if (v.dead || s.name === 'desert' && v.seed % 3 === 0) b.fill(0, 0, 0, 0, 1, 0, B.AIR); else b.door(0, 0, 0, s.wood, 'north', v.seed & 4 ? 'left' : 'right');
    lamp(b, v, w >= 2 ? 1 : 0, w >= 2 ? 2 : 3, -1, 'south'); lamp(b, v, 0, 2, 1, 'north');
  }
  if (v.dead) b.fill(-w, 0, 0, w, h - 1, e, (x, y, z) => { const at = page.get(x, y, z), r = page.chance(x, y, z, 121); return at === B.AIR ? (r < 0.04 ? B.COBWEB : -1) : r < 0.05 && y > b.f.y ? B.AIR : at === B.COBBLESTONE && r < 0.6 ? B.MOSSY_COBBLESTONE : -1; });
}
function roof(b: Brush, v: House, w: number, d: number, h: number, kind: Roof): void {
  const s = v.style, e = d - 1, st = (way: Horizontal) => b.stairs(s.tiles, way);
  if (kind === 'flat') {
    b.fill(-w, h, 0, w, h, e, id('smooth_sandstone')).walls(-w, h + 1, 0, w, h + 1, e, slab('cut_sandstone')).fill(-w + 1, h + 1, 1, w - 1, h + 1, e - 1, B.AIR);
    for (const a of [-w, w]) for (const c of [0, e]) b.put(a, h + 1, c, id('sandstone_wall'));
    // Beams that stick out of the front, as the walls of dry lands have them.
    for (let a = -w + 1; a < w; a += 2) if (a) b.put(a, h - 1, -1, B.shapeBlock({ kind: 'button', base: 'jungle', face: 'wall', facing: b.f.way('south'), pressed: false }));
  } else if (kind === 'hip') {
    for (let i = 0; i <= w + 1; i++) {
      const a = w + 1 - i, c0 = -1 + i, c1 = e + 1 - i, y = h + (i >> 1);
      if (c0 > c1 || a < 0) break;
      // A low hat of slabs, half a step to the row.
      b.walls(-a, y, c0, a, y, c1, slab(s.tiles, i & 1 ? 'top' : 'bottom'));
      if (a <= 1 || c1 - c0 <= 2) b.fill(-a, y, c0, a, y, c1, slab(s.tiles, i & 1 ? 'top' : 'bottom'));
    }
  } else {
    // Two slopes that meet over the middle; steep ones go up two for every step in.
    const up = kind === 'steep' ? 2 : 1;
    let y = h - 1;
    for (let a = w + 1; a > 0; a--) {
      for (let k = 0; k < (a === w + 1 ? 1 : up); k++) {
        const low = k < up - 1 && a !== w + 1;
        b.fill(-a, y, -1, -a, y, e + 1, low ? id(s.gable) : st('east')).fill(a, y, -1, a, y, e + 1, low ? id(s.gable) : st('west'));
        if (a <= w) b.fill(-a + 1, y, 0, a - 1, y, 0, id(s.gable)).fill(-a + 1, y, e, a - 1, y, e, id(s.gable)).fill(-a + 1, y, 1, a - 1, y, e - 1, B.AIR);
        y++;
      }
    }
    b.fill(0, y, -1, 0, y, e + 1, slab(s.ridge)).fill(0, y - 1, 0, 0, y - 1, 0, id(s.gable)).fill(0, y - 1, e, 0, y - 1, e, id(s.gable));
    if (w > 2) b.put(0, h + 1, 0, pane(v)).put(0, h + 1, e, pane(v));
    if (s.name === 'snowy') b.fill(-w - 1, h, -1, w + 1, y + 1, e + 1, (x, yy, z) => (b.page.get(x, yy, z) === B.AIR && b.page.get(x, yy - 1, z) === slab(s.ridge) ? B.AIR : -1));
  }
}
/** A chimney of brick or cobble up a wall, a hearth at its foot. */
function hearth(b: Brush, v: House, a: number, d: number, h: number, up: number, way: Horizontal): void {
  const c = v.style.name === 'desert' ? id('sandstone') : v.style.name === 'plains' ? id('bricks') : B.COBBLESTONE;
  b.fill(a, 0, d, a, h + up, d, c).put(a, 0, d, b.facing(v.dead ? 'campfire_south_out' : 'campfire', way)).put(a, 1, d, B.AIR);
  if (v.dead) b.put(a, 0, d, id('campfire_south_out'));
}
/** What people keep their things in. (No barrels: each would make a fisherman of somebody.) */
const store = (v: House, w = 0): number => id(of(['decorated_pot', 'hay_block', `${v.style.wood}_log`, 'decorated_pot'], (v.seed >>> 7) + w));
const table = (b: Brush, v: House, a: number, d: number): void => { b.put(a, 0, d, fence(v)).put(a, 1, d, id(`${v.style.bed}_carpet`)); };
const seat = (b: Brush, v: House, a: number, d: number, back: Horizontal): void => { b.put(a, 0, d, b.stairs(v.style.wood, back)); };
const rug = (b: Brush, v: House, a0: number, d0: number, a1: number, d1: number): void => { b.fill(a0, 0, d0, a1, 0, d1, (x, y, z) => (b.page.get(x, y, z) === B.AIR ? id(`${v.style.bed}_carpet`) : -1)); };
const pots = (v: House): number => id(of(v.style.name === 'desert' ? ['potted_cactus', 'potted_dead_bush'] : v.style.name === 'taiga' || v.style.name === 'snowy' ? ['potted_spruce_sapling', 'potted_fern', 'potted_brown_mushroom'] : v.style.name === 'savanna' ? ['potted_acacia_sapling', 'potted_orange_tulip'] : ['potted_oak_sapling', 'potted_poppy', 'potted_allium'], v.seed >> 5));
const loot = (v: House): string => `village_${v.style.name === 'desert' ? 'desert_house' : v.style.name === 'savanna' ? 'savanna_house' : v.style.name === 'snowy' ? 'snowy_house' : v.style.name === 'taiga' ? 'taiga_house' : 'plains_house'}`;

// --- Houses to live in -----------------------------------------------------------------------------

const HOMES: Build[] = [
  { name: 'cot', w: 2, d: 6, h: 3, weight: 8, most: 5, draw: (b, v, p) => { shell(b, v, p, 2, 6, 3); bed(b, v, 1, 0, 3, 'north'); b.put(-1, 0, 4, id('crafting_table')).put(-1, 0, 3, pots(v)); rug(b, v, 0, 2, 0, 3); people(b, v, 0, 0, 2); } },
  { name: 'home', w: 3, d: 7, h: 3, weight: 10, most: 6, draw: (b, v, p) => {
    shell(b, v, p, 3, 7, 3); bed(b, v, 2, 0, 4, 'north'); hearth(b, v, -3, 3, 3, 3, 'east'); table(b, v, -2, 5); seat(b, v, -1, 5, 'east'); b.chest(1, 0, 5, 'south', loot(v)).put(2, 0, 1, pots(v)); rug(b, v, -1, 2, 1, 4); people(b, v, 0, 0, 3); lamp(b, v, 2, 2, 3, 'west');
    if (v.seed & 8) { bed(b, v, 2, 0, 2, 'north'); people(b, v, 0, 0, 2, 'baby'); }
  } },
  { name: 'wide', w: 4, d: 6, h: 3, weight: 8, most: 4, draw: (b, v, p) => {
    shell(b, v, p, 4, 6, 3); bed(b, v, 3, 0, 3, 'north'); bed(b, v, -3, 0, 3, 'north'); b.fill(2, 0, 4, 2, 0, 4, id('bookshelf')).fill(-2, 0, 4, -2, 0, 4, planks(v)).put(-2, 1, 4, id('candle')).put(-3, 0, 1, store(v)); if (v.seed & 16) b.chest(3, 0, 1, 'west', loot(v)); else b.put(3, 0, 1, pots(v));
    rug(b, v, -1, 2, 1, 3); people(b, v, 1, 0, 2); people(b, v, -1, 0, 2); lamp(b, v, -1, 2, 4, 'south');
  } },
  { name: 'tall', w: 3, d: 7, h: 6, weight: 6, most: 2, draw: (b, v, p) => {
    shell(b, v, p, 3, 7, 6); b.fill(-2, 2, 1, 2, 2, 5, planks(v)).fill(-2, 0, 5, -2, 2, 5, b.facing('ladder', 'south')).put(-3, 4, 3, pane(v)).put(3, 4, 3, pane(v)).put(0, 4, 0, pane(v));
    b.put(2, 0, 5, id('furnace')).put(2, 0, 4, id('crafting_table')).put(-2, 0, 2, planks(v)).put(1, 0, 5, store(v)); table(b, v, 2, 2); lamp(b, v, 0, 4, 5, 'south');
    bed(b, v, 2, 3, 4, 'north'); bed(b, v, 2, 3, 1, 'north'); b.chest(0, 3, 5, 'south', loot(v)).put(-2, 3, 1, pots(v)); people(b, v, 0, 0, 3); people(b, v, 0, 3, 3);
  } },
  { name: 'manor', w: 5, d: 9, h: 4, weight: 5, most: 1, draw: (b, v, p) => {
    shell(b, v, p, 5, 9, 4); b.fill(-4, 0, 5, 4, 3, 5, id(v.style.gable)).fill(-3, 0, 5, -3, 1, 5, B.AIR).fill(3, 0, 5, 3, 1, 5, B.AIR).fill(0, 0, 6, 0, 3, 7, id(v.style.gable));
    hearth(b, v, 5, 3, 4, 4, 'west'); b.fill(-1, 0, 3, 1, 0, 3, slab(v.style.wood, 'top')).put(0, 1, 3, id('candle')); seat(b, v, -1, 2, 'south'); seat(b, v, 1, 2, 'south'); seat(b, v, 0, 4, 'north');
    bed(b, v, -4, 0, 6, 'north'); bed(b, v, -2, 0, 6, 'north'); bed(b, v, 2, 0, 6, 'north'); bed(b, v, 4, 0, 6, 'north'); b.chest(-1, 0, 6, 'west', loot(v)).chest(-4, 0, 1, 'east', loot(v), 1).put(4, 0, 1, id('bookshelf')).put(4, 1, 1, pots(v)).put(-4, 0, 4, id('crafting_table')).put(4, 0, 4, store(v));
    for (const a of [-3, 3]) lamp(b, v, a, 2, 4, 'south'); lamp(b, v, -1, 2, 7, 'west'); people(b, v, -2, 0, 3); people(b, v, 2, 0, 3); people(b, v, 3, 0, 2, 'baby');
  } },
];

// --- Houses of the trades --------------------------------------------------------------------------

const TRADES: Build[] = [
  { name: 'armorer', w: 4, d: 8, h: 4, weight: 6, most: 1, draw: (b, v, p) => { shell(b, v, p, 4, 8, 4, { wall: 1 }); b.fill(-3, -1, 1, 3, -1, 6, B.COBBLESTONE).put(3, 0, 5, b.facing('blast_furnace', 'west')).put(3, 0, 4, id('water_cauldron_3')).put(3, 0, 6, B.COBBLESTONE).put(3, 1, 6, id('iron_bars')).put(-3, 0, 6, planks(v)).put(-3, 1, 6, id('candle')).fill(3, 1, 5, 3, 3, 5, id('iron_bars')).chest(-3, 0, 4, 'east', 'village_armorer'); bed(b, v, -2, 0, 5, 'north'); table(b, v, 0, 5); people(b, v, 0, 0, 3); lamp(b, v, -3, 2, 3, 'east'); } },
  { name: 'butcher', w: 4, d: 8, h: 3, weight: 6, most: 1, draw: (b, v, p) => { shell(b, v, p, 4, 8, 3, { wall: 0 }); b.put(3, 0, 6, b.facing('smoker', 'south')).fill(1, 0, 4, 3, 0, 4, slab('smooth_stone', 'top')).put(1, 0, 4, id('smooth_stone')).put(2, 0, 6, store(v)).put(-1, 0, 6, id('cauldron')).chest(3, 0, 1, 'west', 'village_butcher').put(3, 2, 5, id('iron_chain')); bed(b, v, -3, 0, 5, 'north'); b.put(-3, 0, 1, pots(v)); people(b, v, 0, 0, 3); lamp(b, v, -3, 2, 3, 'east'); } },
  { name: 'cartographer', w: 3, d: 8, h: 3, weight: 6, most: 1, draw: (b, v, p) => { shell(b, v, p, 3, 8, 3); b.put(2, 0, 6, id('cartography_table')).put(2, 0, 5, planks(v)).put(2, 1, 5, id('candle')).fill(-2, 0, 1, -2, 1, 1, id('bookshelf')).put(2, 0, 1, id('bookshelf')).chest(2, 0, 3, 'west', 'village_cartographer'); bed(b, v, -2, 0, 5, 'north'); rug(b, v, -1, 2, 1, 5); people(b, v, 0, 0, 3); lamp(b, v, 0, 2, 6, 'south'); } },
  { name: 'fisher', w: 3, d: 9, h: 3, weight: 5, most: 1, draw: (b, v, p) => { shell(b, v, p, 3, 6, 3); b.put(2, 0, 4, id('barrel')).put(2, 1, 4, store(v)).put(2, 0, 3, store(v, 1)).chest(1, 0, 4, 'south', 'village_fisher'); bed(b, v, -2, 0, 3, 'north'); b.put(0, 0, 4, id('crafting_table')); people(b, v, 0, 0, 2); b.fill(-3, -1, 6, 3, -1, 8, planks(v)).fill(-2, -1, 7, 2, -1, 7, B.WATER).fill(-2, -2, 7, 2, -2, 7, B.CLAY).put(-3, 0, 8, fence(v)).put(3, 0, 8, fence(v)).put(-3, 1, 8, id('lantern')).put(3, 1, 8, id('lantern')); } },
  { name: 'fletcher', w: 3, d: 7, h: 3, weight: 6, most: 1, draw: (b, v, p) => { shell(b, v, p, 3, 7, 3); b.put(2, 0, 5, id('fletching_table')).put(2, 0, 4, planks(v)).put(1, 0, 5, id('target')).put(-1, 0, 5, id('hay_block')).chest(2, 0, 2, 'west', 'village_fletcher'); bed(b, v, -2, 0, 4, 'north'); people(b, v, 0, 0, 3); lamp(b, v, 2, 2, 3, 'west'); } },
  { name: 'library', w: 5, d: 8, h: 4, weight: 6, most: 2, draw: (b, v, p) => { shell(b, v, p, 5, 8, 4, { wall: 0 }); b.fill(-4, 0, 6, 4, 2, 6, id('bookshelf')).fill(-3, 0, 6, -3, 1, 6, B.AIR).fill(4, 0, 3, 4, 2, 5, id('bookshelf')).put(-3, 0, 6, B.AIR).put(1, 0, 4, b.facing('lectern', 'south')).put(3, 0, 1, planks(v)).put(3, 1, 1, id('candle')); bed(b, v, -4, 0, 4, 'south'); b.put(-3, 0, 6, pots(v)); seat(b, v, -1, 2, 'south'); seat(b, v, 2, 2, 'south'); table(b, v, 0, 5); rug(b, v, -2, 2, 2, 4); people(b, v, 0, 0, 3); lamp(b, v, -4, 2, 2, 'east'); lamp(b, v, 0, 3, 5, 'south'); } },
  { name: 'mason', w: 3, d: 8, h: 3, weight: 6, most: 1, draw: (b, v, p) => { shell(b, v, p, 3, 8, 3, { wall: 1 }); b.put(2, 0, 6, b.facing('stonecutter', 'west')).put(2, 0, 5, B.STONE).put(2, 1, 5, id('polished_andesite')).put(1, 0, 6, id('clay')).put(2, 0, 3, id('decorated_pot')).chest(2, 0, 1, 'west', 'village_mason'); bed(b, v, -2, 0, 5, 'north'); people(b, v, 0, 0, 3); lamp(b, v, -2, 2, 2, 'east'); } },
  { name: 'shepherd', w: 3, d: 8, h: 3, weight: 6, most: 2, draw: (b, v, p) => { shell(b, v, p, 3, 8, 3, { wall: 0 }); b.put(2, 0, 6, b.facing('loom', 'west')).put(2, 0, 5, id('white_wool')).put(1, 0, 6, id(`${v.style.bed}_wool`)).chest(2, 0, 2, 'west', 'village_shepherd'); bed(b, v, -2, 0, 5, 'north'); rug(b, v, -1, 2, 1, 5); people(b, v, 0, 0, 3); lamp(b, v, -2, 2, 2, 'east'); } },
  { name: 'tannery', w: 4, d: 7, h: 3, weight: 6, most: 1, draw: (b, v, p) => { shell(b, v, p, 4, 7, 3); b.put(3, 0, 5, id('water_cauldron_3')).put(2, 0, 5, id('water_cauldron_2')).put(3, 0, 3, id('cauldron')).fill(1, 2, 1, 1, 2, 5, fence(v)).put(1, 1, 3, id('brown_carpet')).put(1, 1, 3, B.AIR).chest(-1, 0, 5, 'south', 'village_tannery'); bed(b, v, -3, 0, 4, 'north'); people(b, v, 0, 0, 3); lamp(b, v, -3, 2, 3, 'east'); } },
  { name: 'temple', w: 4, d: 11, h: 5, weight: 6, most: 1, draw: (b, v, p) => {
    shell(b, v, p, 4, 11, 5, { wall: 1 });
    // A tower over the door, with a ladder up to its bell-less loft.
    const s = v.style, W = id(s.walls[0]), post = id(s.log);
    b.fill(-2, 0, 0, 2, 10, 4, (x, y, z) => (y - b.f.y > 4 ? B.AIR : (void x, void z, -1))); b.walls(-2, 5, 0, 2, 10, 4, W); for (const a of [-2, 2]) for (const d of [0, 4]) b.fill(a, 0, d, a, 11, d, post);
    b.fill(-1, 5, 1, 1, 5, 3, planks(v)).fill(-1, 0, 3, -1, 5, 3, b.facing('ladder', 'south')).fill(-1, 0, 4, -1, 5, 4, W).fill(-2, 11, 0, 2, 11, 4, planks(v)).walls(-2, 12, 0, 2, 12, 4, fence(v)); for (const [a, d] of [[0, 0], [0, 4], [-2, 2], [2, 2]]) b.fill(a, 7, d, a, 8, d, pane(v));
    b.fill(1, 0, 9, 1, 0, 9, planks(v)).put(0, 0, 9, id('brewing_stand')).put(1, 1, 9, id('candle')).put(-1, 0, 9, planks(v)).put(-1, 1, 9, id('candle')); for (const d of [6, 7]) for (const m of [-1, 1]) seat(b, v, m * 2, d, 'south');
    rug(b, v, 0, 5, 0, 8); b.chest(3, 0, 9, 'south', 'village_temple').put(0, 6, 2, store(v)); bed(b, v, -3, 0, 7, 'north'); people(b, v, 0, 0, 6); lamp(b, v, 3, 2, 7, 'west'); lamp(b, v, 1, 7, 1, 'north');
  } },
  { name: 'toolsmith', w: 4, d: 7, h: 3, weight: 6, most: 1, draw: (b, v, p) => { shell(b, v, p, 4, 7, 3, { wall: 1 }); b.put(3, 0, 5, id('smithing_table')).put(3, 0, 4, id('smooth_stone')).put(3, 1, 4, id('lantern')).put(1, 0, 5, id('furnace')).chest(3, 0, 1, 'west', 'village_toolsmith').put(2, 0, 5, store(v)); bed(b, v, -3, 0, 4, 'north'); people(b, v, 0, 0, 3); lamp(b, v, -3, 2, 3, 'east'); } },
  { name: 'weaponsmith', w: 5, d: 8, h: 4, weight: 6, most: 1, draw: (b, v, p) => {
    shell(b, v, p, 5, 8, 4, { wall: 0 });
    // An open forge on one side, with a pool of lava between bars.
    b.fill(1, -1, 0, 5, -1, 7, B.COBBLESTONE).fill(2, 0, 0, 4, 2, 0, B.AIR).fill(1, 0, 1, 1, 2, 6, id(v.style.gable)).fill(1, 0, 4, 1, 1, 4, B.AIR).fill(3, 0, 5, 4, 0, 6, B.COBBLESTONE).fill(4, 0, 6, 4, 0, 6, B.LAVA).put(4, 0, 5, id('iron_bars')).put(3, 0, 6, B.COBBLESTONE).put(3, 1, 6, id('iron_bars')).put(4, 0, 2, b.facing('grindstone', 'west')).put(4, 0, 3, store(v)).put(2, 0, 6, id('anvil')).chest(2, 0, 1, 'west', 'village_weaponsmith');
    b.chest(2, 0, 1, 'south', 'village_weaponsmith'); bed(b, v, -4, 0, 5, 'north'); table(b, v, -4, 2); seat(b, v, -3, 2, 'east'); b.put(-1, 0, 6, pots(v)); people(b, v, -2, 0, 3); people(b, v, 3, 0, 3); bed(b, v, -2, 0, 5, 'north'); lamp(b, v, -4, 2, 4, 'east');
  } },
];

// --- Outdoors --------------------------------------------------------------------------------------

/** Rows of what this people eat, a ditch of water down the middle. */
function farm(b: Brush, v: House, page: Page, w: number, d: number): void {
  const s = v.style, edge = s.name === 'desert' ? id('cut_sandstone') : id(`${s.wood}_log`), rows = Math.floor((w * 2 - 1) / 2);
  b.fill(-w, -1, 0, w, -1, d - 1, edge).fill(-w, -2, 0, w, -2, d - 1, id(s.name === 'desert' ? 'sandstone' : 'dirt')).fill(-w, 0, 0, w, 3, d - 1, B.AIR);
  for (let a = -w + 1; a < w; a++) {
    if ((a + w) % 4 === 3 % 4) { b.fill(a, -1, 1, a, -1, d - 2, v.dead ? id('coarse_dirt') : B.WATER); continue; }
    const crop = of(s.crops, v.seed + ((a + w) >> 2)), fruit = crop === 'melon' || crop === 'pumpkin';
    b.fill(a, -1, 1, a, -1, d - 2, fruit && a & 1 ? id(s.ground === 'sand' ? 'dirt' : 'grass_block') : id('farmland_7'));
    if (fruit) b.fill(a, 0, 1, a, 0, d - 2, (x, y, z) => (a & 1 ? (page.chance(x, y, z, 122) < 0.3 ? id(crop) : -1) : id(`${crop}_stem_7`)));
    else b.fill(a, 0, 1, a, 0, d - 2, (x, y, z) => (v.dead && page.chance(x, y, z, 123) < 0.6 ? -1 : id(`${crop}_${3 + Math.floor(page.chance(x, y, z, 122) * 5)}`)));
  }
  void rows;
  b.put(w, 0, 0, v.dead ? id('coarse_dirt') : id('composter')).put(-w, 0, d - 1, fence(v)).put(-w, 1, d - 1, v.dead ? B.AIR : B.TORCH);
}
const OUT: Build[] = [
  { name: 'field', w: 4, d: 9, h: 3, weight: 10, most: 5, draw: (b, v, p) => { farm(b, v, p, 4, 9); people(b, v, 0, 0, 0); } },
  { name: 'big_field', w: 6, d: 11, h: 3, weight: 6, most: 2, draw: (b, v, p) => { farm(b, v, p, 6, 11); people(b, v, 0, 0, 0); // A straw man watches it.
    b.put(2, -1, 5, planks(v)).put(2, 0, 5, fence(v)).put(2, 1, 5, id('hay_block')).put(2, 2, 5, id('carved_pumpkin')).put(1, 1, 5, fence(v)).put(3, 1, 5, fence(v)); } },
  { name: 'pen', w: 4, d: 8, h: 4, weight: 9, most: 3, draw: (b, v, p) => {
    b.fill(-4, 0, 0, 4, 3, 7, B.AIR).walls(-4, 0, 0, 4, 0, 7, fence(v)).put(0, 0, 0, B.shapeBlock({ kind: 'gate', base: v.style.wood, facing: b.f.way('north'), open: false })).put(3, 0, 6, id('hay_block')).put(2, 0, 6, id('hay_block')).put(-3, 0, 6, id('water_cauldron_3')); for (const a of [-4, 4]) b.put(a, 1, 0, v.dead ? B.AIR : B.TORCH);
    b.fill(1, 0, 5, 1, 2, 5, fence(v)).fill(1, 3, 4, 4, 3, 7, slab(v.style.wood)).put(4, 1, 7, fence(v)).put(4, 2, 7, fence(v)); if (!v.dead) { const t = of(v.style.pens, v.seed); for (let i = 0; i < 2 + v.seed % 3; i++) b.mob(t, -2 + i, 0, 2 + (i & 1) * 2); } void p; } },
  { name: 'stable', w: 5, d: 7, h: 4, weight: 4, most: 1, draw: (b, v, p) => {
    b.fill(-5, 0, 0, 5, 3, 6, B.AIR).fill(-5, -1, 0, 5, -1, 6, id(v.style.name === 'desert' ? 'smooth_sandstone' : 'coarse_dirt')).fill(-5, 0, 6, 5, 2, 6, planks(v)); for (const a of [-5, -2, 1, 5]) { b.fill(a, 0, 0, a, 2, 0, id(v.style.log)).fill(a, 0, 1, a, 0, 5, fence(v)); } b.fill(-5, 3, -1, 5, 3, 6, slab(v.style.tiles));
    for (const a of [-3, 0, 3]) b.put(a, 0, 5, id('hay_block')); if (!v.dead) { b.mob(v.style.name === 'desert' ? 'camel' : v.style.name === 'savanna' ? 'horse' : 'horse', -3, 0, 2); b.mob(v.style.name === 'desert' ? 'camel' : 'donkey', 3, 0, 2); } b.put(0, 0, 3, id('water_cauldron_3')); void p; } },
  { name: 'stall', w: 2, d: 4, h: 4, weight: 7, most: 4, draw: (b, v) => {
    b.fill(-2, 0, 0, 2, 3, 3, B.AIR); for (const a of [-2, 2]) for (const d of [0, 3]) b.fill(a, 0, d, a, 1, d, fence(v)); b.fill(-1, 0, 0, 1, 0, 0, slab(v.style.wood, 'top'));
    for (let a = -2; a <= 2; a++) b.fill(a, 2, 0, a, 2, 3, id(a & 1 ? 'white_wool' : `${v.style.bed}_wool`)); b.put(-1, 0, 3, store(v)).put(1, 0, 3, id(of(['melon', 'pumpkin', 'hay_block', 'decorated_pot'], v.seed))).put(1, 1, 0, pots(v)); } },
  { name: 'heap', w: 2, d: 4, h: 3, weight: 5, most: 3, draw: (b, v) => { b.fill(-2, 0, 0, 2, 2, 3, B.AIR); const m = of(v.style.name === 'snowy' ? ['snow_block', 'packed_ice'] : v.style.name === 'taiga' ? ['pumpkin', 'spruce_log'] : v.style.name === 'savanna' ? ['melon', 'hay_block'] : ['hay_block'], v.seed), M = id(m); b.fill(-1, 0, 1, 1, 0, 3, M).fill(0, 1, 2, 1, 1, 2, M).put(-2, 0, 2, M); } },
  { name: 'garden', w: 3, d: 5, h: 3, weight: 5, most: 3, draw: (b, v, p) => { b.fill(-3, 0, 0, 3, 2, 4, B.AIR).walls(-3, 0, 1, 3, 0, 4, fence(v)).fill(0, 0, 1, 0, 0, 1, B.AIR); if (v.style.ground !== 'sand') b.fill(-3, -1, 0, 3, -1, 4, B.GRASS_BLOCK).fill(-2, 0, 2, 2, 0, 3, (x, y, z) => { const n = p.chance(x, y, z, 124); return n < 0.7 ? id(of(['dandelion', 'poppy', 'cornflower', 'azure_bluet', 'allium', 'fern'], Math.floor(n * 100))) : -1; }); else b.fill(-3, -1, 0, 3, -1, 4, B.SAND).put(-2, 0, 3, B.CACTUS).put(0, 0, 3, id('dead_bush')).put(2, 0, 2, B.CACTUS); } },
  { name: 'well', w: 2, d: 5, h: 5, weight: 3, most: 1, draw: (b, v) => { const M = id(v.style.name === 'desert' ? 'cut_sandstone' : 'cobblestone'); b.fill(-2, 0, 0, 2, 4, 4, B.AIR).fill(-2, -1, 0, 2, -1, 4, M).fill(-1, -6, 1, 1, 0, 3, M).fill(0, -5, 2, 0, -1, 2, B.WATER).put(0, 0, 2, B.AIR); for (const a of [-1, 1]) for (const d of [1, 3]) b.fill(a, 1, d, a, 2, d, fence(v)); b.fill(-1, 3, 1, 1, 3, 3, slab(v.style.tiles)).put(0, 2, 2, id('iron_chain')); } },
];

// --- The meeting places ----------------------------------------------------------------------------

type Heart = (b: Brush, v: House, page: Page) => void;
const bell = (b: Brush, a: number, h: number, d: number, on: 'floor' | 'ceiling' = 'floor'): void => { b.put(a, h, d, B.stBlock({ kind: 'bell', on, facing: b.f.way('south') } as never)); };
const guard = (b: Brush, v: House): void => { if (!v.dead) b.mob('iron_golem', 4, 0, -4); b.mob('cat', -4, 0, 4); };
/** All about (0, 0), nine to each side at most. */
const HEARTS: Record<Style['name'], Heart[]> = {
  plains: [
    (b, v) => { const C = B.COBBLESTONE; b.fill(-3, -1, -3, 3, -1, 3, C).walls(-2, 0, -2, 2, 0, 2, C).fill(-1, 0, -1, 1, 0, 1, B.WATER).fill(0, 0, 0, 0, 2, 0, C).put(0, 3, 0, v.dead ? B.AIR : B.WATER); for (const a of [-2, 2]) for (const d of [-2, 2]) b.put(a, 1, d, B.TORCH); bell(b, 5, 0, 0); b.put(-5, 0, -1, b.stairs('oak', 'west')).put(-5, 0, 1, b.stairs('oak', 'west')); guard(b, v); },
    (b, v) => { // An old oak with benches round it.
      b.fill(-3, -1, -3, 3, -1, 3, B.GRASS_BLOCK).walls(-3, 0, -3, 3, 0, 3, slab('oak')).fill(0, 0, 0, 0, 6, 0, id('oak_log')); b.fill(-3, 4, -3, 3, 7, 3, (x, y, z) => { const [a, h, d] = b.f.into(x, y, z), r = Math.hypot(a, (h - 5.2) * 1.5, d); return r < 3.4 && (a || d || h > 6) ? id('oak_leaves') : -1; }); b.put(2, 3, 0, id('lantern_hanging')).put(-2, 3, 0, id('lantern_hanging')); bell(b, 0, 0, -5); guard(b, v); },
    (b, v) => { const C = B.COBBLESTONE; b.fill(-3, -1, -3, 3, -1, 3, C).fill(-1, -7, -1, 1, 0, 1, C).fill(0, -6, 0, 0, 0, 0, B.WATER).put(0, 0, 0, B.AIR); for (const a of [-1, 1]) for (const d of [-1, 1]) b.fill(a, 1, d, a, 3, d, id('oak_fence')); b.fill(-2, 4, -2, 2, 4, 2, slab('oak')).fill(-1, 4, -1, 1, 4, 1, id('oak_planks')).put(0, 5, 0, slab('oak')); bell(b, 0, 3, 0, 'ceiling'); guard(b, v); },
  ],
  desert: [
    (b, v) => { const S = id('smooth_sandstone'); b.fill(-8, -1, -8, 8, -1, 8, (x, y, z) => { const [a, , d] = b.f.into(x, y, z); return Math.max(Math.abs(a), Math.abs(d)) % 3 === 2 ? id('cut_sandstone') : (Math.abs(a) === Math.abs(d) ? id('orange_terracotta') : S); }).walls(-3, 0, -3, 3, 0, 3, S).fill(-2, -1, -2, 2, -1, 2, id('light_blue_terracotta')).fill(-2, 0, -2, 2, 0, 2, B.WATER).fill(0, 0, 0, 0, 2, 0, id('chiseled_sandstone')).put(0, 3, 0, id('lantern')); for (const a of [-3, 3]) for (const d of [-3, 3]) b.fill(a, 1, d, a, 3, d, id('sandstone_wall')).put(a, 4, d, B.TORCH); bell(b, 6, 0, 0); for (const m of [-1, 1]) { b.fill(m * 7, 0, -7, m * 7, 0, -5, id('decorated_pot')); } guard(b, v); },
    (b, v) => { // An awning over the market floor.
      b.fill(-8, -1, -8, 8, -1, 8, id('cut_sandstone')).fill(-6, -1, -6, 6, -1, 6, id('smooth_sandstone')); for (const a of [-6, 6]) for (const d of [-6, 0, 6]) b.fill(a, 0, d, a, 3, d, id('jungle_fence')); b.fill(-6, 4, -6, 6, 4, 6, (x, y, z) => { const [a] = b.f.into(x, y, z); return id(['white_wool', 'orange_wool', 'white_wool', 'yellow_wool'][(a + 6) % 4]); }).fill(-1, 4, -1, 1, 4, 1, B.AIR); for (const [a, d] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) b.put(a, 0, d, store(v)).put(a, 1, d, id(d < 0 ? 'potted_cactus' : 'candle')).put(a, 0, d + 1, id('hay_block')); bell(b, 0, 0, 0); guard(b, v); },
  ],
  savanna: [
    (b, v) => { b.fill(-5, -1, -5, 5, -1, 5, (x, y, z) => { const [a, , d] = b.f.into(x, y, z), r = Math.hypot(a, d); return r < 5.5 ? (r > 4.2 ? id('orange_terracotta') : id('coarse_dirt')) : -1; }); b.fill(-1, 0, -1, 1, 0, 1, id('acacia_log')).put(0, 0, 0, id('hay_block')).put(0, 1, 0, v.dead ? B.AIR : id('campfire')); for (const [a, d, w] of [[-3, 0, 'west'], [3, 0, 'east'], [0, 3, 'north'], [0, -3, 'south']] as [number, number, Horizontal][]) { const [p, q] = LOCAL[w]; b.fill(a - Math.abs(q), 0, d - Math.abs(p), a + Math.abs(q), 0, d + Math.abs(p), b.stairs('acacia', w)); } b.fill(5, 0, 0, 5, 2, 0, id('acacia_fence')); bell(b, 4, 0, 4); guard(b, v); },
    (b, v) => { // A shade tree of the plains there, cut from their own wood.
      b.fill(-4, -1, -4, 4, -1, 4, id('coarse_dirt')).fill(0, 0, 0, 0, 3, 0, id('acacia_log')).fill(1, 4, 0, 1, 5, 0, id('acacia_log')).fill(-1, 3, 0, -1, 4, 0, id('acacia_log')); b.fill(-3, 6, -3, 5, 6, 3, (x, y, z) => { const [a, , d] = b.f.into(x, y, z); return Math.hypot(a - 1, d) < 3.7 ? id('acacia_leaves') : -1; }).fill(-4, 5, -2, 1, 5, 2, (x, y, z) => { const [a, , d] = b.f.into(x, y, z); return a !== 1 && Math.hypot(a + 1, d) < 2.6 ? id('acacia_leaves') : -1; }); b.walls(-2, 0, -2, 2, 0, 2, slab('acacia')); bell(b, 0, 0, -4); guard(b, v); },
  ],
  snowy: [
    (b, v) => { b.fill(-3, -1, -3, 3, -1, 3, id('polished_diorite')).fill(-1, 0, -1, 1, 0, 1, id('packed_ice')).fill(0, 1, 0, 0, 4, 0, id('blue_ice')).put(-1, 1, 0, id('packed_ice')).put(1, 1, 0, id('packed_ice')).put(0, 1, 1, id('packed_ice')).put(0, 1, -1, id('packed_ice')); for (const a of [-3, 3]) for (const d of [-3, 3]) b.fill(a, 0, d, a, 1, d, id('spruce_fence')).put(a, 2, d, v.dead ? B.AIR : id('lantern')); bell(b, 0, 0, -4); guard(b, v); },
    (b, v) => { // A fire under a roof.
      b.fill(-3, -1, -3, 3, -1, 3, B.COBBLESTONE).put(0, 0, 0, v.dead ? id('campfire_south_out') : id('campfire')); for (const a of [-3, 3]) for (const d of [-3, 3]) b.fill(a, 0, d, a, 3, d, id('stripped_spruce_log')); for (let i = 0; i < 4; i++) b.fill(-4 + i, 4 + i, -4, -4 + i, 4 + i, 4, b.stairs('spruce', 'east')).fill(4 - i, 4 + i, -4, 4 - i, 4 + i, 4, b.stairs('spruce', 'west')); b.fill(0, 7, -4, 0, 7, 4, B.AIR).fill(0, 8, -4, 0, 8, 4, slab('spruce')); for (const d of [-2, 2]) b.fill(-1, 0, d, 1, 0, d, b.stairs('spruce', d < 0 ? 'south' : 'north')); b.fill(-2, 3, -3, 2, 3, -3, id('stripped_spruce_log')); bell(b, 0, 2, -3, 'ceiling'); guard(b, v); },
  ],
  taiga: [
    (b, v) => { b.fill(-4, -1, -4, 4, -1, 4, (x, y, z) => { const [a, , d] = b.f.into(x, y, z); return Math.hypot(a, d) < 4.6 ? id(b.page.chance(x, y, z, 125) < 0.5 ? 'coarse_dirt' : 'podzol') : -1; }).put(0, 0, 0, v.dead ? id('campfire_south_out') : id('campfire')); for (const a of [-3, 3]) b.fill(a, 0, -1, a, 0, 1, id('spruce_log_z')); b.fill(-1, 0, 3, 1, 0, 3, id('spruce_log_x')); bell(b, 0, 0, -4); b.put(4, 0, 3, B.MOSSY_COBBLESTONE).put(3, 0, 4, B.MOSSY_COBBLESTONE).put(4, 0, 4, B.MOSSY_COBBLESTONE).put(4, 1, 4, B.MOSSY_COBBLESTONE); guard(b, v); },
    (b, v) => { // A post carved with a face or two.
      b.fill(-2, -1, -2, 2, -1, 2, B.MOSSY_COBBLESTONE).fill(0, 0, 0, 0, 5, 0, id('stripped_spruce_log')).put(0, 2, 0, b.facing('carved_pumpkin', 'south')).put(0, 4, 0, b.facing(v.dead ? 'carved_pumpkin' : 'jack_o_lantern', 'south')).put(-1, 3, 0, id('spruce_fence')).put(1, 3, 0, id('spruce_fence')).put(0, 6, 0, slab('spruce')); for (const [a, d] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) b.put(a, 0, d, id('mossy_cobblestone_wall')).put(a, 1, d, v.dead ? B.AIR : id('lantern')); bell(b, 4, 0, 0); guard(b, v); },
  ],
};

// --- The plan --------------------------------------------------------------------------------------

/** A street: its middle line, one cell after the other, with the height of each. */
interface Street { x: number; z: number; way: Horizontal; long: number; half: number; y: number[] }
interface Lot { build: Build; f: Frame; box: Box; seed: number }

const AXIS: Record<Horizontal, [number, number]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
const REACH = 76;

function village(s: Start): Plan | null {
  const style = STYLES[/desert/.test(s.biome) ? 'desert' : /savanna/.test(s.biome) ? 'savanna' : /snowy/.test(s.biome) ? 'snowy' : /taiga/.test(s.biome) ? 'taiga' : 'plains'];
  const { r, land } = s, cx = s.x, cz = s.z, dead = r.next() < 0.03;
  const middle = lieOf(land, { x0: cx - 8, z0: cz - 8, x1: cx + 8, z1: cz + 8 }, 4);
  if (middle.wet || middle.lake || middle.hi - middle.lo > 7) return null;
  const y0 = middle.mid, streets: Street[] = [], lots: Lot[] = [], taken: Box[] = [];
  const flat = (b: Box, by = 0): Box => ({ x0: b.x0 - by, y0: 0, z0: b.z0 - by, x1: b.x1 + by, y1: 0, z1: b.z1 + by });
  const wide = style.name === 'desert' ? 8 : 6;
  taken.push(flat({ x0: cx - wide, y0: 0, z0: cz - wide, x1: cx + wide, y1: 0, z1: cz + wide }));
  const high = (x: number, z: number): number => (land.wet(x, z) ? Math.max(SEA_LEVEL, land.surface(x, z)) : land.surface(x, z));
  /** Lay a street from a place on, as long as the land lets it; true when it is worth having. */
  const street = (x: number, z: number, way: Horizontal, long: number, half: number, from: number): Street | null => {
    const [dx, dz] = AXIS[way], y = [from], [u, v] = [Math.abs(dz), Math.abs(dx)];
    let wet = 0;
    for (let i = 1; i < long; i++) {
      const px = x + dx * i, pz = z + dz * i;
      if (Math.max(Math.abs(px - cx), Math.abs(pz - cz)) > REACH - 14) break;
      // Look a little ahead, so that it climbs no faster than one block in two.
      const want = Math.round((high(px, pz) + high(px + dx * 3, pz + dz * 3) + high(px + u * 2, pz + v * 2) + high(px - u * 2, pz - v * 2)) / 4), was = y[i - 1];
      wet = land.wet(px, pz) ? wet + 1 : 0;
      if (wet > 9 || Math.abs(want - was) > 5) break;
      y.push(i > 1 && y[i - 2] !== was ? was : was + Math.sign(want - was));
    }
    y.length -= Math.min(y.length - 1, wet);
    if (y.length < 7) return null;
    const n = y.length - 1, box = flat({ x0: Math.min(x, x + dx * n) - u * half, y0: 0, z0: Math.min(z, z + dz * n) - v * half, x1: Math.max(x, x + dx * n) + u * half, y1: 0, z1: Math.max(z, z + dz * n) + v * half });
    if (lots.some((l) => meets(l.box, box))) return null;
    const st = { x, z, way, long: y.length, half, y };
    streets.push(st); taken.push(box);
    return st;
  };
  const LEFT = B.COUNTER_CLOCKWISE, RIGHT = B.CLOCKWISE, count = new Map<string, number>();
  const all = [...HOMES, ...TRADES, ...OUT];
  let beds = 0;
  /** One building beside a street, its door to it. */
  const settle = (st: Street, i: number, side: Horizontal, only?: Build[]): Lot | null => {
    const [dx, dz] = AXIS[st.way], [sx, sz] = AXIS[side], list = (only ?? all).filter((k) => (count.get(k.name) ?? 0) < k.most * (only ? 9 : 1));
    for (let tries = 0; tries < 4 && list.length; tries++) {
      let pick = r.next() * list.reduce((a, k) => a + k.weight, 0), k = list[0];
      for (const o of list) if ((pick -= o.weight) < 0) { k = o; break; }
      const at = i + k.w, y = st.y[at];
      if (y === undefined || Math.abs(st.y[Math.min(st.y.length - 1, at + k.w)] - st.y[i]) > 3) { list.splice(list.indexOf(k), 1); continue; }
      const off = st.half + 2 + (style.name === 'desert' ? 0 : r.nextInt(3));
      const f = new Frame(st.x + dx * at + sx * off, y + 1, st.z + dz * at + sz * off, RIGHT[RIGHT[side]]), box = f.box(-k.w, 0, 0, k.w, 0, k.d - 1), room = flat(box, style.name === 'desert' ? 1 : 2);
      list.splice(list.indexOf(k), 1);
      if (taken.some((t) => meets(t, room)) || Math.max(...[box.x0 - cx, cx - box.x0, box.x1 - cx, cx - box.x1, box.z0 - cz, cz - box.z0, box.z1 - cz, cz - box.z1]) > REACH - 2) continue;
      const lie = lieOf(land, box, 4);
      if (lie.wet || lie.lake || lie.hi - y > 6 || y - lie.lo > 5) continue;
      const lot: Lot = { build: k, f, box: { ...box, y0: y - 7, y1: y + k.h + 10 }, seed: r.nextUint() >>> 1 };
      lots.push(lot); taken.push(flat(box)); count.set(k.name, (count.get(k.name) ?? 0) + 1);
      if (!OUT.includes(k)) beds++;
      return lot;
    }
    return null;
  };
  const line = (st: Street, from: number, thick = 1): void => {
    for (const side of [LEFT[st.way], RIGHT[st.way]]) for (let i = from + r.nextInt(2); i < st.long - 3;) { const lot = r.next() < thick ? settle(st, i, side) : null; i += lot ? lot.build.w * 2 + (style.name === 'desert' ? 2 : 3) + r.nextInt(style.name === 'desert' ? 1 : 3) : 3; }
  };
  const turn = FRONTS[r.nextInt(4)], out = (w: Horizontal, long: number, half = 1): Street | null => { const [dx, dz] = AXIS[w]; return street(cx + dx * (wide - 1), cz + dz * (wide - 1), w, long, half, y0); };
  const branch = (st: Street, i: number, w: Horizontal, long: number, half = 1): Street | null => { const [dx, dz] = AXIS[st.way], [ax, az] = AXIS[w]; return i >= st.long ? null : street(st.x + dx * i + ax * (st.half + 1), st.z + dz * i + az * (st.half + 1), w, long, half, st.y[i]); };
  const lanes: [Street | null, number, number][] = [];
  switch (style.name) {
    case 'plains': // Lanes that turn aside, now left, now right.
      for (const w of [turn, RIGHT[turn], LEFT[turn], RIGHT[RIGHT[turn]]].slice(0, 3 + r.nextInt(2))) { const st = out(w, 26 + r.nextInt(22)); lanes.push([st, 3, 0.9]); if (st) for (const side of [LEFT[w], RIGHT[w]]) if (r.next() < 0.75) { const b = branch(st, 14 + r.nextInt(12), side, 18 + r.nextInt(16)); lanes.push([b, 3, 0.9]); if (b && r.next() < 0.5) lanes.push([branch(b, b.long - 3, r.next() < 0.5 ? w : LEFT[LEFT[w]], 14 + r.nextInt(8)), 3, 0.85]); } }
      break;
    case 'desert': // A main street through the square, side streets square to it.
      for (const w of [turn, RIGHT[RIGHT[turn]]]) { const st = out(w, 44, 2); lanes.push([st, 1, 1]); if (st) for (const i of [16, 34]) for (const side of [LEFT[w], RIGHT[w]]) lanes.push([branch(st, i, side, 34), 2, 1]); }
      for (const w of [LEFT[turn], RIGHT[turn]]) lanes.push([out(w, 22, 1), 1, 1]);
      break;
    case 'savanna': { // Four spokes, and between their ends a rim.
      for (const w of FRONTS) { const st = out(w, 40); lanes.push([st, 2, 0.75]); if (st) for (const side of [LEFT[w], RIGHT[w]]) lanes.push([branch(st, 24, side, 22), 3, 0.8]); }
      break;
    }
    case 'snowy': // One long street, everybody on it, and a few steps to the side at the middle.
      for (const w of [turn, RIGHT[RIGHT[turn]]]) { const st = out(w, 56, 1); lanes.push([st, 1, 1]); if (st && r.next() < 0.6) lanes.push([branch(st, 28 + r.nextInt(8), r.next() < 0.5 ? LEFT[w] : RIGHT[w], 20), 3, 0.9]); }
      lanes.push([out(LEFT[turn], 14), 1, 1], [out(RIGHT[turn], 14), 1, 1]);
      break;
    case 'taiga': // Short tracks with much wood between the houses.
      for (const w of FRONTS) { const st = out(w, 18 + r.nextInt(22)); lanes.push([st, 3, 0.65]); if (st && r.next() < 0.8) { const b = branch(st, st.long - 3, r.next() < 0.5 ? LEFT[w] : RIGHT[w], 20 + r.nextInt(10)); lanes.push([b, 4, 0.7]); } }
  }
  for (const [st, from, thick] of lanes) if (st) line(st, from, thick);
  // Enough to call it a village: people with beds, and something to eat.
  if (beds < 5 || streets.length < 2) return null;
  if (!lots.some((l) => /field/.test(l.build.name))) for (const st of streets) { if ([LEFT[st.way], RIGHT[st.way]].some((side) => { for (let i = 1; i < st.long - 6; i += 2) if (settle(st, i, side, OUT.slice(0, 1))) return true; return false; })) break; }

  // How high the ground lies: under houses and streets as they need it, between them no steeper than a block a step.
  const feet: { x0: number; z0: number; x1: number; z1: number; y: number }[] = [{ x0: cx - wide, z0: cz - wide, x1: cx + wide, z1: cz + wide, y: y0 }, ...lots.map((l) => ({ x0: l.box.x0, z0: l.box.z0, x1: l.box.x1, z1: l.box.z1, y: l.f.y - 1 }))];
  for (const st of streets) {
    const [dx, dz] = AXIS[st.way], u = Math.abs(dz) * st.half, v = Math.abs(dx) * st.half;
    for (let i = 0; i < st.long;) { let j = i; while (j + 1 < st.long && st.y[j + 1] === st.y[i]) j++; const xs = [st.x + dx * i, st.x + dx * j], zs = [st.z + dz * i, st.z + dz * j]; feet.push({ x0: Math.min(...xs) - u, z0: Math.min(...zs) - v, x1: Math.max(...xs) + u, z1: Math.max(...zs) + v, y: st.y[i] }); i = j + 1; }
  }
  const RIM = 5, whole: Box = { x0: cx - REACH - RIM, y0: y0 - 30, z0: cz - REACH - RIM, x1: cx + REACH + RIM, y1: y0 + 40, z1: cz + REACH + RIM };
  const parts: Part[] = [{ box: whole, ground: true, draw: (page) => level(page, whole, 6, (x, z, now) => {
    let lo = -Infinity, hi = Infinity, near = 99;
    for (const f of feet) {
      const d = Math.max(f.x0 - x, x - f.x1, f.z0 - z, z - f.z1, 0);
      if (d > RIM) continue;
      if (d === 0) return [f.y, 0];
      near = Math.min(near, d); lo = Math.max(lo, f.y - d); hi = Math.min(hi, f.y + d);
    }
    if (near > RIM || land.wet(x, z)) return null;
    return [lo > hi ? lo + hi >> 1 : Math.min(Math.max(now, lo), hi), near];
  }) }];
  // The streets, bridges where there is water under them.
  const PATH = id(style.path), PLANK = id(`${style.wood}_planks`);
  for (const st of streets) {
    const [dx, dz] = AXIS[st.way], n = st.long - 1, u = Math.abs(dz) * st.half, v = Math.abs(dx) * st.half, xs = [st.x, st.x + dx * n], zs = [st.z, st.z + dz * n];
    const box: Box = { x0: Math.min(...xs) - u, y0: Math.min(...st.y) - 1, z0: Math.min(...zs) - v, x1: Math.max(...xs) + u, y1: Math.max(...st.y) + 4, z1: Math.max(...zs) + v };
    parts.push({ box, draw: (page) => page.columns(box, (x, z) => {
      const i = (x - st.x) * dx + (z - st.z) * dz, off = Math.abs((x - st.x) * dz + (z - st.z) * dx), y = st.y[i];
      if (y === undefined) return;
      for (let k = 1; k <= 4; k++) page.set(x, y + k, z, B.AIR);
      const under = page.get(x, y - 1, z), bridge = land.wet(x, z) || under === B.AIR || !!B.FLUID_KIND[under];
      if (bridge) { page.set(x, y, z, off === st.half ? id(`${style.wood}_log`) : PLANK); return; }
      if (style.name === 'desert') page.set(x, y, z, page.chance(x, y, z, 126) < 0.12 ? B.SAND : page.chance(x, y, z, 127) < 0.2 ? id('cut_sandstone') : PATH);
      else if (off === 0 || page.chance(x, y, z, 126) < (style.name === 'taiga' ? 0.6 : 0.88)) page.set(x, y, z, style.name === 'snowy' && page.chance(x, y, z, 127) < 0.15 ? B.GRAVEL : PATH);
      // A step of slab where it climbs, so that nobody has to jump.
      const w = st.y[i + 1];
      if (w !== undefined && w === y + 1) page.set(x, y + 1, z, slab(style.name === 'desert' ? 'smooth_sandstone' : style.name === 'plains' ? 'cobblestone' : style.wood));
      else if (st.y[i - 1] === y + 1) page.set(x, y + 1, z, slab(style.name === 'desert' ? 'smooth_sandstone' : style.name === 'plains' ? 'cobblestone' : style.wood));
    }) });
    // Lamps along it.
    for (let i = 5 + r.nextInt(3), side = r.nextInt(2); i < n; i += 11 + r.nextInt(4), side ^= 1) {
      const k = st.half + 1, sx = dz * (side ? k : -k), sz = dx * (side ? k : -k), px = st.x + dx * i + sx, pz = st.z + dz * i + sz, y = st.y[i], b: Box = { x0: px, y0: y - 2, z0: pz, x1: px, y1: y + 4, z1: pz };
      if (land.wet(px, pz) || taken.some((t) => meets(t, flat(b)))) continue;
      taken.push(flat(b));
      const form = style.name;
      parts.push({ box: b, draw: (page) => {
        const P = (h: number, v2: number) => page.set(px, y + h, pz, v2);
        if (form === 'desert') { P(0, id('cut_sandstone')); P(1, id('sandstone_wall')); P(2, id('sandstone_wall')); P(3, dead ? B.AIR : B.TORCH); }
        else { const F = id(`${style.wood}_fence`); if (page.get(px, y, pz) === B.AIR) P(0, id(style.ground)); P(1, F); P(2, F); if (form === 'savanna') { P(3, id('hay_block')); P(4, dead ? B.AIR : B.TORCH); } else { P(3, id(form === 'taiga' ? 'stripped_spruce_log' : form === 'snowy' ? 'packed_ice' : 'oak_planks')); P(4, dead ? B.AIR : id('lantern')); } }
      } });
    }
  }
  // The meeting place, then the houses with a path to every door.
  const heart = new Frame(cx, y0 + 1, cz, turn), mind: House = { style, dead, seed: r.nextUint() >>> 1 }, what = r.pick(HEARTS[style.name]);
  parts.push({ box: heart.box(-8, -8, -8, 8, 9, 8), draw: (page) => { const b = new Brush(page, heart); if (style.name !== 'desert') b.fill(-6, -1, -6, 6, -1, 6, (x, y, z) => { const [a, , d] = heart.into(x, y, z); return Math.hypot(a, d) < 6.4 && page.chance(x, y, z, 128) < (style.name === 'taiga' ? 0.55 : 0.85) ? PATH : -1; }); what(b, mind, page); } });
  for (const l of lots) {
    const v: House = { style, dead, seed: l.seed };
    parts.push({ box: l.f.box(-l.build.w - 1, -7, -4, l.build.w + 1, l.build.h + 10, l.build.d), draw: (page) => {
      const b = new Brush(page, l.f);
      for (let d = -1; d >= -4; d--) { const [x, y, z] = l.f.at(0, -1, d); if (!page.has(x, z)) continue; const at = page.get(x, y, z); if (at === PATH || at === PLANK) break; if (B.IS_OPAQUE[at] && !streets.some((st) => { const [dx, dz] = AXIS[st.way], i = (x - st.x) * dx + (z - st.z) * dz; return i >= 0 && i < st.long && Math.abs((x - st.x) * dz + (z - st.z) * dx) <= st.half; })) page.set(x, y, z, PATH); }
      l.build.draw(b, v, page);
    } });
  }
  return { parts, heart: [cx, y0 + 1, cz], variant: dead ? `${style.name}_abandoned` : style.name, clear: [...feet.map((f) => ({ x0: f.x0 - 3, y0: 0, z0: f.z0 - 3, x1: f.x1 + 3, y1: 0, z1: f.z1 + 3 }))] };
}

export const VILLAGES: Kind[] = [{ name: 'village', spacing: 34, separation: 8, salt: 10387312, biomes: /^(desert|plains|sunflower_plains|meadow|savanna|snowy_plains|taiga)$/, now: /^(desert|plains|meadow|savanna|snowy_plains|taiga)$/, reach: 96, about: 40, lay: village }];
