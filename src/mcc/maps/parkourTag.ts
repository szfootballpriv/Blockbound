import { Canvas, dice, mix, type Face, type Paint } from './Canvas';
import { sides } from './battleBox';
import { Twin } from './twin';

/** The floor of every arena of Parkour Tag. */
export const TAG_FLOOR = 64;
const Y = TAG_FLOOR;
/** The middle of an arena from the middle of the map, how far it goes each way, and how high its walls are. */
const AT = 22, HALF = 13, HIGH = 14;

interface Look { floor: Paint; under: string; wall: Paint; trim: string; room: Paint; roomFloor: Paint; roof: Paint; light: string; /** Where the runners are let in. */ runs?: [number, number][] }

/**
 * One arena, drawn round its own middle (x and z from -13 to 13, heights
 * from the floor): `Twin` makes a second one of it for the other hunt, so
 * both sides run over exactly the same.
 */
class Court {
  readonly t: Twin;
  constructor(readonly c: Canvas) { this.t = new Twin(c, sides); }
  private p(p: Paint): Paint { return typeof p === 'string' ? p : (x, y, z) => p(x, y - Y, z - AT); }
  box(x0: number, h0: number, z0: number, x1: number, h1: number, z1: number, p: Paint): void { this.t.box(x0, Y + h0, z0 + AT, x1, Y + h1, z1 + AT, this.p(p)); }
  set(x: number, h: number, z: number, p: Paint): void { this.t.set(x, Y + h, z + AT, this.p(p)); }
  walls(x0: number, h0: number, z0: number, x1: number, h1: number, z1: number, p: Paint): void { this.t.walls(x0, Y + h0, z0 + AT, x1, Y + h1, z1 + AT, this.p(p)); }
  disc(x: number, h: number, z: number, r: number, p: Paint, inner = -1): void { this.t.disc(x, Y + h, z + AT, r, this.p(p), inner); }
  ball(x: number, h: number, z: number, r: number, p: Paint, squash = 1): void { this.t.ball(x, Y + h, z + AT, r, this.p(p), squash); }
  stair(x: number, h: number, z: number, kind: string, face: Face, top = false): void { this.t.stair(x, Y + h, z + AT, kind, face, top); }
  slab(x: number, h: number, z: number, kind: string, top = false): void { this.t.slab(x, Y + h, z + AT, kind, top); }
  mark(name: string, x: number, h: number, z: number, yaw = 0): void { this.t.mark(name, x, Y + h, z + AT, { yaw }); }
  /** Rungs that look towards `face`, on whatever is behind them. */
  ladder(x: number, z: number, face: Face, h0: number, h1: number): void {
    const name = (f: Face) => (f === 'south' ? 'ladder' : `ladder_${f}`), back: Record<Face, Face> = { north: 'south', south: 'north', east: 'west', west: 'east' };
    for (let h = h0; h <= h1; h++) { this.c.set(x, Y + h, z + AT, name(face)); this.c.set(-x, Y + h, -z - AT, name(back[face])); }
  }
  /** Something to jump on to: a top on a stem, `h` high. */
  post(x: number, z: number, h: number, top: Paint, stem: Paint): void { if (h > 1) this.box(x, 1, z, x, h - 1, z, stem); this.set(x, h, z, top); }
  posts(all: readonly (readonly [number, number, number])[], top: Paint, stem: Paint): void { for (const [x, z, h] of all) this.post(x, z, h, top, stem); }

  /** Floor, walls, the hunter's box on one side and the room of the runners' team on the other. */
  frame(o: Look): void {
    const { c, t } = this;
    c.box(-HALF - 1, Y - 2, -AT - HALF - 1, HALF + 1, Y - 1, AT + HALF + 1, o.under);
    this.box(-HALF, 0, -HALF, HALF, 0, HALF, o.floor);
    this.walls(-HALF - 1, 0, -HALF - 1, HALF + 1, HIGH, HALF + 1, o.wall);
    this.walls(-HALF - 1, HIGH - 3, -HALF - 1, HALF + 1, HIGH - 3, HALF + 1, 'TEAM_terracotta');
    this.walls(-HALF - 1, HIGH + 1, -HALF - 1, HALF + 1, HIGH + 1, HALF + 1, o.trim);
    // The hunter's box: one looks down into the arena from it.
    this.box(-4, 3, HALF + 2, 4, 9, HALF + 6, o.wall);
    this.box(-3, 5, HALF + 1, 3, 8, HALF + 5, 'air');
    this.box(-3, 4, HALF + 1, 3, 4, HALF + 5, o.roomFloor);
    this.box(-3, 9, HALF + 2, 3, 9, HALF + 5, (x, _h, z) => (Math.abs(x) === 2 && z === HALF + 3 ? o.light : typeof o.roof === 'string' ? o.roof : o.roof(x, 9, z)));
    this.box(-3, 5, HALF + 1, 3, 7, HALF + 1, 'glass'); this.box(-3, 8, HALF + 1, 3, 8, HALF + 1, o.trim);
    t.zone('gate', -3, Y + 5, AT + HALF + 1, 3, Y + 7, AT + HALF + 1);
    this.box(-3, 4, HALF - 1, 3, 4, HALF, o.roomFloor);
    this.mark('den', 0, 5, HALF + 3, 0);
    // The room between the arenas, with a window to one's own, and the bell of the hunter.
    t.box(-9, Y - 1, 0, 9, Y + 6, 8, o.room); t.box(-8, Y + 1, 1, 8, Y + 4, 7, 'air');
    t.box(-8, Y, 1, 8, Y, 7, (x, y, z) => (Math.abs(x) === 8 || z === 1 || z === 7 ? 'TEAM_terracotta' : typeof o.roomFloor === 'string' ? o.roomFloor : o.roomFloor(x, y, z)));
    t.box(-6, Y + 2, 8, 6, Y + 3, 8, 'glass');
    for (const x of [-6, -2, 2, 6]) t.set(x, Y + 5, 4, o.light);
    t.box(-8, Y + 1, 1, -8, Y + 1, 7, o.trim); t.box(8, Y + 1, 1, 8, Y + 1, 7, o.trim);
    t.set(0, Y + 1, 4, 'gold_block'); c.set(0, Y + 2, 4, 'bell'); c.set(0, Y + 2, -4, 'bell');
    t.mark('bell', 0, Y + 2, 4);
    for (const x of [-5, -2, 2, 5]) t.mark('start', x, Y + 1, 2, { yaw: Math.PI });
    for (const [x, z] of o.runs ?? [[-9, -11], [9, -11], [0, -11], [-4, -12]]) this.mark('run', x, 1, z, Math.PI);
    this.mark('centre', 0, 4, 0);
    if (!c.marks.watch) c.mark('watch', 0, Y + HIGH + 6, 0);
  }
}

/** Brick houses of a small town: roofs, awnings, lamp posts, planks from one to the next. */
export function drawRooftops(c: Canvas): void {
  c.biome = () => 'plains';
  const o = new Court(c), street = mix('cobblestone', 5, 'stone_bricks', 3, 'andesite', 1), brick = mix('bricks', 9, 'mud_bricks', 1);
  o.frame({ floor: street, under: 'stone', wall: (x, h, z) => (h === 0 || h > 12 ? 'stone_bricks' : (x + z) % 7 === 0 ? 'stripped_spruce_log' : h % 6 === 3 && (x + z) % 7 !== 6 && (x + z) % 7 !== 1 && (x + z + 28) % 7 > 2 && (x + z + 28) % 7 < 5 ? 'light_blue_stained_glass' : 'white_terracotta'), trim: 'spruce_planks', room: brick, roomFloor: 'spruce_planks', roof: 'spruce_planks', light: 'ochre_froglight', runs: [[-9, -11], [9, -11], [0, -11], [1, -12]] });
  const house = (x0: number, z0: number, x1: number, z1: number, h: number, wall: Paint, roof: string, wood = 'spruce') => {
    o.box(x0, 1, z0, x1, h - 1, z1, (x, y, z) => { const e = (x === x0 || x === x1 ? 1 : 0) + (z === z0 || z === z1 ? 1 : 0); return e === 2 ? `stripped_${wood}_log` : e === 1 && y % 3 === 2 && (x + z) % 2 === 0 ? 'light_blue_stained_glass' : typeof wall === 'string' ? wall : wall(x, y, z); });
    o.box(x0, h, z0, x1, h, z1, roof);
  };
  house(-13, -7, -8, -1, 5, brick, 'spruce_planks'); o.box(-11, 1, -7, -10, 2, -1, 'air');
  house(-13, 4, -9, 10, 7, 'yellow_terracotta', 'dark_oak_planks', 'dark_oak'); o.ladder(-8, 7, 'east', 1, 7);
  house(6, -6, 13, 0, 4, 'light_gray_terracotta', 'spruce_planks'); o.box(6, 1, -4, 13, 2, -3, 'air'); o.ladder(5, -1, 'west', 1, 4);
  house(8, 5, 13, 11, 6, brick, 'dark_oak_planks', 'dark_oak'); o.ladder(7, 9, 'west', 1, 6);
  house(-2, -2, 2, 2, 8, 'white_terracotta', 'dark_oak_planks', 'dark_oak'); o.ladder(0, -3, 'north', 1, 8);
  o.box(-3, 4, -2, -3, 4, 2, 'dark_oak_planks'); o.box(3, 4, -2, 3, 4, 2, 'dark_oak_planks'); o.box(-1, 5, 2, 1, 6, 2, 'air'); o.box(-1, 5, -1, 1, 6, 1, 'air'); o.box(3, 5, -2, 3, 5, -2, 'dark_oak_fence');
  o.box(-2, 5, 0, 2, 6, 0, 'air'); // through the tower at the height of its balconies
  house(-5, 7, 0, 10, 3, 'orange_terracotta', 'spruce_planks'); o.box(-3, 1, 7, -2, 2, 10, 'air');
  // Stalls with awnings in two colours.
  for (const [x, z, a, b] of [[3, -12, 'red', 'white'], [-7, -12, 'blue', 'white']] as const) { for (const i of [0, 4]) for (const k of [0, 2]) o.box(x + i, 1, z + k, x + i, 2, z + k, 'oak_fence'); o.box(x, 3, z, x + 4, 3, z + 2, (q) => (((q - x) & 1) === 0 ? `${a}_wool` : `${b}_wool`)); o.box(x + 1, 1, z, x + 3, 1, z, 'barrel'); }
  o.posts([[-6, -4, 3], [-5, 1, 5], [-6, 4, 6], [4, 4, 3], [5, 7, 5], [4, 1, 6], [3, -6, 4], [0, -7, 2], [0, 5, 4], [5, 11, 4], [-4, -7, 2]], 'ochre_froglight', 'oak_fence');
  o.box(-8, 8, 5, -3, 8, 5, only('spruce_planks', (x) => x !== -6)); o.box(3, 7, 6, 7, 7, 6, only('spruce_planks', (x) => x !== 5));
  o.box(-7, 6, -5, -4, 6, -5, only('spruce_planks', (x) => x !== -6)); o.box(4, 5, -4, 5, 5, -4, 'spruce_planks');
  for (const [x, z, h] of [[-12, -6, 6], [12, -1, 5], [-10, 9, 8], [12, 10, 7]]) o.box(x, h, z, x, h + 1, z, 'bricks');
  o.set(-13, 6, -1, 'hay_block'); o.set(9, 5, -5, 'hay_block'); o.set(10, 1, 3, 'hay_block'); o.set(-6, 1, -9, 'barrel'); o.set(3, 1, 9, 'barrel'); o.set(3, 2, 9, 'barrel'); o.set(9, 1, -9, 'barrel');
}
/** Only where `where` says so. */
const only = (p: string, where: (x: number, y: number, z: number) => boolean): Paint => (x, y, z) => (where(x, y, z) ? p : null);

/** Giant trees: platforms round the trunks, branches, vines, and a fallen one across the ground. */
export function drawCanopy(c: Canvas): void {
  c.biome = () => 'jungle';
  const o = new Court(c), soil = mix('grass_block', 5, 'moss_block', 3, 'podzol', 2);
  o.frame({ floor: soil, under: 'dirt', wall: (x, h, z) => (h > 9 && dice(x, h, z, 7) < (h - 8) * 0.13 ? 'persistent_jungle_leaves' : (x + z) % 5 === 0 ? 'jungle_wood' : h < 2 ? 'mossy_cobblestone' : dice(x, h, z, 8) < 0.2 ? 'moss_block' : 'mossy_stone_bricks'), trim: 'persistent_jungle_leaves', room: 'jungle_planks', roomFloor: 'jungle_planks', roof: 'jungle_planks', light: 'verdant_froglight' });
  const trunk = (x: number, z: number, h: number) => o.box(x, 1, z, x + 1, h, z + 1, 'jungle_wood');
  const deck = (x: number, z: number, h: number, r: number) => o.disc(x, h, z, r, (q, _h, s) => (Math.hypot(q - x, s - z) > r - 0.8 ? 'stripped_jungle_log' : 'jungle_planks'));
  const crown = (x: number, z: number, h: number, r: number) => o.ball(x, h, z, r, (q, y, s) => (dice(q, y, s, 5) < 0.9 ? 'persistent_jungle_leaves' : null), 0.6);
  // The great tree in the middle, with two decks and a hollow foot one can run through.
  deck(0, 0, 4, 4.2); deck(0, 0, 8, 3.2); o.box(-1, 1, -1, 1, 11, 1, 'jungle_wood'); o.box(-1, 1, 0, 1, 2, 0, 'air'); o.box(-2, 4, 3, 2, 4, 4, 'air'); o.box(-1, 5, 0, 1, 6, 0, 'air');
  o.ladder(0, -2, 'north', 1, 8); o.ladder(2, 0, 'east', 5, 8); crown(0, 0, 12, 4);
  // Four smaller ones.
  trunk(-10, -7, 9); deck(-10, -6, 6, 2.8); o.ladder(-8, -7, 'east', 1, 6); crown(-10, -6, 10, 3);
  trunk(9, -5, 8); deck(9, -4, 3, 2.8); deck(10, -5, 6, 2.2); o.ladder(9, -6, 'north', 1, 6); crown(10, -5, 9, 2.8);
  trunk(-10, 8, 7); deck(-10, 8, 5, 2.8); o.ladder(-9, 7, 'north', 1, 5); crown(-10, 9, 9, 2.8);
  trunk(9, 7, 10); deck(9, 8, 7, 3); o.ladder(8, 8, 'west', 1, 7); crown(10, 8, 11, 3);
  // The fallen tree, hollow, and stumps.
  o.box(-6, 1, -9, 5, 3, -7, (_x, h, z) => (h === 2 && z === -8 || h === 1 && z === -8 ? 'air' : 'stripped_jungle_wood')); o.box(-1, 1, -9, 0, 2, -9, 'air'); o.set(2, 4, -8, 'moss_carpet');
  o.posts([[4, -4, 4], [-5, -4, 5], [-6, 0, 3], [-9, 1, 4], [6, 2, 4], [5, 5, 6], [-5, 5, 5], [-4, 9, 3], [2, 8, 4], [4, 10, 6], [12, 1, 5], [-12, -1, 5], [5, 0, 7], [-4, 1, 7]], 'jungle_wood', 'jungle_fence');
  // Bridges of planks, with a gap to jump in each.
  o.box(-8, 6, -4, -4, 6, -4, only('jungle_planks', (x) => x !== -6)); o.box(-7, 6, 7, -3, 6, 7, only('jungle_planks', (x) => x !== -5 && x !== -4)); o.box(3, 8, 3, 6, 8, 5, only('jungle_planks', (x, _h, z) => x - 2 === z - 1 && x !== 5)); o.box(9, 7, 0, 9, 7, 4, only('jungle_planks', (_x, _h, z) => z !== 2));
  o.box(-13, 3, 3, -13, 3, 5, 'jungle_planks'); o.box(12, 3, -11, 13, 3, -9, 'jungle_planks'); o.set(10, 1, -11, 'jungle_wood'); o.box(11, 1, -11, 11, 2, -11, 'jungle_wood');
  for (const [x, z] of [[-12, -12], [12, 4], [-3, 12], [6, 12], [-7, 3], [7, -10], [-12, 12]]) o.set(x, 1, z, 'flowering_azalea');
  for (let z = -12; z <= 12; z++) for (let x = -12; x <= 12; x++) { const r = dice(x, 1, z, 31); if (r < 0.16 && c.at(x, Y + 1, z + AT) === 0 && z > -10) o.set(x, 1, z, r < 0.1 ? 'short_grass' : r < 0.13 ? 'fern' : 'blue_orchid'); }
}

/** A frozen garden: a fountain of quartz, arches, and slides of ice to get away on. */
export function drawIceGarden(c: Canvas): void {
  c.biome = () => 'snowy_plains';
  const o = new Court(c), stone = mix('polished_diorite', 5, 'diorite', 2, 'snow_block', 2), ring = (x: number, z: number) => Math.hypot(x, z);
  o.frame({ floor: (x, h, z) => (ring(x, z) > 5.6 && ring(x, z) < 8.6 ? 'packed_ice' : Math.abs(x) + Math.abs(z) > 16 ? 'snow_block' : stone(x, h, z)), under: 'stone', wall: (x, h, z) => ((x + z) % 7 === 0 ? 'quartz_pillar' : h === 1 || h === 9 ? 'chiseled_quartz_block' : h > 3 && h < 8 && ((x + z + 28) % 7 === 3 || (x + z + 28) % 7 === 4) ? 'light_blue_stained_glass' : 'packed_ice_bricks'), trim: 'snow_bricks', room: 'quartz_bricks', roomFloor: 'polished_diorite', roof: 'smooth_quartz', light: 'pearlescent_froglight', runs: [[-9, -11], [6, -11], [0, -11], [-4, -12]] });
  // The fountain: three bowls, one above the other; the frozen water hangs over their rims.
  o.disc(0, 1, 0, 4.4, 'quartz_bricks'); o.disc(0, 2, 0, 3.4, 'blue_ice'); o.disc(0, 2, 0, 4.4, 'smooth_quartz', 3.4);
  o.box(0, 2, 0, 0, 9, 0, 'quartz_pillar'); o.disc(0, 5, 0, 2.4, 'smooth_quartz'); o.disc(0, 8, 0, 1.2, 'smooth_quartz'); o.set(0, 9, 0, 'blue_ice'); o.set(0, 10, 0, 'pearlescent_froglight');
  for (const [x, z] of [[2, 1], [-2, -1], [1, -2], [-1, 2]]) o.box(x, 3, z, x, 5, z, 'packed_ice');
  o.set(0, 6, 2, 'smooth_quartz'); o.box(-2, 6, 0, -2, 7, 0, 'smooth_quartz');
  // Two slides from high corners down to the ring of ice: one falls a little with every step.
  for (const s of [-1, 1]) {
    o.box(s * 9, 1, s * -13, s * 13, 7, s * -9, (x, h, z) => (h === 7 ? 'snow_bricks' : (x + z) % 4 === 0 ? 'quartz_pillar' : 'packed_ice_bricks'));
    o.box(s * 10, 1, s * -13, s * 11, 2, s * -9, 'air');
    o.ladder(s * 8, s * -11, s > 0 ? 'west' : 'east', 1, 7);
    for (let i = 0; i < 12; i++) { const z = -8 + i, h = 7 - Math.floor((i + 1) / 2); if (h < 1) break; o.box(s * 11, Math.max(1, h - 1), s * z, s * 12, h, s * z, (_x, y) => (y === h ? 'blue_ice' : 'packed_ice')); o.box(s * 13, 1, s * z, s * 13, h + 1, s * z, 'packed_ice_bricks'); }
  }
  // Arches over the walks, with rungs up their sides.
  const arch = (x0: number, x1: number, z: number, h: number) => { o.box(x0, 1, z, x0, h - 1, z, 'quartz_pillar'); o.box(x1, 1, z, x1, h - 1, z, 'quartz_pillar'); o.box(x0, h, z, x1, h, z, 'smooth_quartz'); };
  arch(-9, -4, -6, 5); arch(4, 9, 6, 5); arch(-10, -6, 3, 4); arch(6, 10, -3, 4); o.ladder(-10, -6, 'west', 1, 5); o.ladder(10, 6, 'east', 1, 5); o.ladder(-6, 4, 'south', 1, 4); o.ladder(6, -4, 'north', 1, 4);
  o.posts([[-3, -7, 6], [0, -6, 5], [3, -5, 6], [3, 7, 6], [0, 6, 5], [-3, 5, 6], [-6, 0, 6], [6, 0, 6], [-8, -2, 7], [8, 2, 7], [-4, 9, 4], [4, -9, 4], [-7, 8, 3], [7, -8, 6], [-7, 8, 6], [0, 10, 3], [0, -10, 2], [-12, -6, 5], [-12, -3, 6], [12, 5, 2]], 'snow_bricks', 'snow_brick_wall');
  o.box(-13, 6, -1, -11, 6, 1, 'packed_ice_bricks'); o.box(11, 5, 7, 13, 5, 9, 'packed_ice_bricks'); o.box(-13, 3, 5, -12, 3, 7, 'snow_bricks'); o.box(12, 3, 11, 13, 3, 12, 'snow_bricks');
  for (const [x, z] of [[-6, 11], [6, 11]]) { o.box(x, 1, z, x, 3, z, 'spruce_log'); o.ball(x, 4, z, 1.9, 'persistent_spruce_leaves', 1.3); }
  o.set(-5, 1, -11, 'snow_block'); o.set(5, 1, -11, 'snow_block'); o.set(-5, 2, -11, 'lantern'); o.set(5, 2, -11, 'lantern');
}

/** A dig in the desert: four obelisks, terraces along the walls, beams and chains between them. */
export function drawObelisks(c: Canvas): void {
  c.biome = () => 'desert';
  const o = new Court(c), sand = mix('smooth_red_sandstone', 5, 'red_sandstone', 2, 'orange_terracotta', 1), block = mix('cut_red_sandstone', 6, 'red_sandstone', 3);
  o.frame({ floor: sand, under: 'red_sandstone', wall: (x, h, z) => (h === 6 || h === 12 ? 'chiseled_red_sandstone' : (x + z) % 6 === 0 ? 'cut_red_sandstone' : h < 2 ? 'terracotta' : 'smooth_red_sandstone'), trim: 'red_sandstone', room: block, roomFloor: 'smooth_red_sandstone', roof: 'acacia_planks', light: 'ochre_froglight' });
  // The terraces: up along the western and northern walls, and along the others the other way round.
  for (let i = 0; i < 6; i++) { o.box(-13, 1, -9 + i * 3, -11, 1 + i, -7 + i * 3, block); o.box(13, 1, 10 - i * 3, 11, 1 + i, 8 - i * 3, block); }
  o.box(-13, 1, 9, -9, 7, 13, block); o.box(9, 1, -13, 13, 7, -9, block); o.box(-13, 1, 10, -9, 3, 11, 'air'); o.box(9, 1, -11, 13, 3, -10, 'air');
  o.box(-13, 7, 9, -9, 7, 13, 'acacia_planks'); o.box(9, 7, -13, 13, 7, -9, 'acacia_planks');
  // Obelisks: a broad foot, a slim body with rungs, gold on top.
  const obelisk = (x: number, z: number, h: number, up: Face) => {
    o.box(x - 1, 1, z - 1, x + 1, 2, z + 1, (q, y) => (y === 2 && q === x ? 'chiseled_red_sandstone' : 'cut_red_sandstone')); o.box(x, 3, z, x, h, z, 'cut_red_sandstone'); o.set(x, h, z, 'gold_block');
    const [dx, dz] = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[up]; o.ladder(x + dx, z + dz, up, 3, h);
  };
  obelisk(-5, -5, 8, 'east'); obelisk(5, -5, 7, 'south'); obelisk(5, 5, 8, 'west'); obelisk(-5, 5, 7, 'north');
  // A pit's frame in the middle: a square of beams on four legs, a crossing over it.
  for (const s of [-1, 1]) for (const q of [-1, 1]) o.box(s * 2, 1, q * 2, s * 2, 4, q * 2, 'acacia_log');
  o.box(-2, 5, -2, 2, 5, 2, (x, _h, z) => (Math.abs(x) === 2 || Math.abs(z) === 2 ? 'acacia_planks' : null)); o.ladder(3, 2, 'east', 1, 5); o.ladder(-3, -2, 'west', 1, 5); o.box(0, 1, 0, 0, 2, 0, 'chiseled_red_sandstone');
  o.box(-8, 6, 0, -4, 6, 0, only('acacia_planks', (x) => x !== -6)); o.box(4, 6, 0, 8, 6, 0, only('acacia_planks', (x) => x !== 6)); o.box(0, 7, 4, 0, 7, 8, only('acacia_planks', (_x, _h, z) => z !== 6)); o.box(0, 7, -8, 0, 7, -4, only('acacia_planks', (_x, _h, z) => z !== -6));
  o.posts([[-2, -7, 6], [2, -7, 5], [-2, 8, 6], [2, 8, 5], [-8, -2, 5], [-8, 3, 6], [8, 2, 5], [8, -3, 6], [-8, -8, 3], [8, 8, 3], [5, 10, 4], [-5, 9, 5], [5, -9, 5], [-5, -9, 4], [0, 11, 3], [0, -10, 2], [-6, 12, 6], [6, -12, 6], [3, 12, 5]], 'chiseled_red_sandstone', 'red_sandstone_wall');
  for (const [x, z] of [[-3, -11], [9, 4], [-9, 6]]) { o.box(x, 1, z, x, 1, z, 'barrel'); }
  for (const [x, z] of [[-7, -11], [7, 12], [10, 12]]) o.set(x, 1, z, 'dead_bush');
}

/** A quay: a ship along one side, boxes stacked high, a crane over all of it. */
export function drawHarbour(c: Canvas): void {
  c.biome = () => 'warm_ocean';
  const o = new Court(c), deck = mix('spruce_planks', 6, 'stripped_spruce_wood', 1), stone = mix('stone_bricks', 4, 'andesite', 2, 'polished_andesite', 2);
  o.frame({ floor: (x, h, z) => (x < -5 ? deck(x, h, z) : stone(x, h, z)), under: 'stone', wall: (x, h, z) => (h < 3 ? 'prismarine_bricks' : (x + z) % 6 === 0 ? 'dark_prismarine' : h > 5 && h < 9 && (x + z + 24) % 6 === 3 ? 'white_stained_glass' : 'light_blue_terracotta'), trim: 'dark_prismarine', room: 'prismarine_bricks', roomFloor: 'spruce_planks', roof: 'dark_prismarine', light: 'sea_lantern', runs: [[-9, -11], [3, -11], [0, -11], [-4, -12]] });
  // The ship: hull, deck, cabin, and a mast with a nest.
  o.box(-13, 1, -9, -8, 4, 10, (x, h, z) => (h === 4 ? (x === -8 || z === -9 || z === 10 ? 'dark_oak_planks' : 'spruce_planks') : x === -8 && h === 3 ? 'white_terracotta' : 'dark_oak_planks'));
  o.box(-12, 1, -3, -8, 2, -2, 'air'); o.box(-12, 1, -3, -11, 2, 6, 'air'); o.box(-12, 1, 5, -8, 2, 6, 'air');
  o.box(-13, 5, 5, -9, 6, 10, (x, _h, z) => (z === 5 && x > -12 && x < -9 ? 'air' : 'spruce_planks')); o.box(-12, 5, 6, -10, 6, 9, 'air'); o.box(-13, 5, 4, -13, 6, 4, 'barrel'); o.set(-12, 5, 4, 'barrel'); o.box(-13, 7, 5, -9, 7, 10, 'dark_oak_planks'); o.box(-9, 5, 7, -9, 6, 8, 'air');
  o.box(-11, 5, -1, -11, 11, -1, 'stripped_spruce_log'); o.box(-12, 9, -2, -10, 9, 1, 'spruce_planks'); o.box(-11, 5, -1, -11, 11, -1, 'stripped_spruce_log'); o.ladder(-11, -2, 'north', 5, 9); o.box(-13, 8, -1, -13, 8, -1, 'white_wool');
  o.box(-13, 10, 0, -9, 12, 0, 'white_wool'); o.ladder(-7, -6, 'east', 1, 4); o.ladder(-7, 8, 'east', 1, 4);
  for (const z of [-8, -5, 2]) o.set(-8, 5, z, 'dark_oak_fence');
  // Boxes: long ones of metal, painted, one upon the other.
  const crate = (x0: number, z0: number, x1: number, z1: number, h0: number, paint: string) => o.box(x0, h0, z0, x1, h0 + 2, z1, (x, h, z) => ((x === x0 || x === x1) && (z === z0 || z === z1) ? 'iron_block' : h === h0 + 1 && (x + z) % 2 === 0 ? 'white_terracotta' : paint));
  crate(3, -8, 5, -2, 1, 'red_terracotta'); crate(8, -12, 13, -10, 1, 'cyan_terracotta'); crate(9, -6, 11, 0, 1, 'yellow_terracotta'); crate(3, -5, 9, -3, 4, 'blue_terracotta'); crate(4, 4, 10, 6, 1, 'lime_terracotta'); crate(8, 4, 10, 10, 4, 'orange_terracotta'); crate(-3, 8, -1, 12, 1, 'magenta_terracotta'); crate(11, -12, 13, -7, 4, 'pink_terracotta');
  o.box(4, 1, -6, 4, 2, -4, 'air'); o.box(10, 1, -6, 10, 2, 0, 'air'); o.box(5, 1, 5, 9, 2, 5, 'air'); o.box(4, 1, 5, 4, 2, 5, 'air'); o.box(10, 1, 5, 10, 2, 5, 'air'); o.box(4, 1, -8, 4, 2, -7, 'air'); o.box(4, 1, -3, 4, 2, -2, 'air');
  o.ladder(2, -4, 'west', 1, 3); o.ladder(11, 9, 'east', 1, 6); o.ladder(8, 0, 'west', 1, 3); o.ladder(0, 10, 'east', 1, 3); o.ladder(10, -7, 'south', 4, 6);
  // The crane: a tower, an arm across the quay, chains, and a load that hangs from it.
  o.box(-1, 1, -1, 1, 9, 1, (x, _h, z) => (Math.abs(x) === 1 && Math.abs(z) === 1 ? 'waxed_cut_copper' : null)); o.box(-1, 5, -1, 1, 5, 1, 'waxed_copper_grate'); o.box(-1, 9, -1, 1, 9, 1, 'waxed_copper_grate'); o.ladder(1, 0, 'north', 1, 1);
  o.box(-1, 1, 0, -1, 9, 0, 'waxed_cut_copper'); o.ladder(-2, 0, 'west', 1, 9); o.box(-5, 9, 0, 7, 9, 0, only('waxed_cut_copper', (x) => x !== 3 && x !== 4 && x !== -2)); o.box(6, 7, 0, 6, 8, 0, 'iron_chain'); o.box(5, 6, 0, 7, 6, 1, 'barrel');
  o.posts([[-5, -8, 3], [-4, -5, 4], [-5, 3, 5], [-4, 6, 4], [1, 5, 4], [2, 9, 5], [5, 9, 5], [6, 1, 3], [1, -7, 4], [-1, -4, 5], [12, 3, 4], [0, -10, 2], [6, -11, 4], [-6, 12, 3], [-6, 0, 6], [2, 3, 6]], 'spruce_wood', 'spruce_fence');
  for (const [x, z] of [[-5, -10], [7, -8], [12, 7], [12, 8], [6, 11], [-4, 11]]) o.set(x, 1, z, 'barrel');
}

/** A narrow street at night: red gates, lanterns, wide eaves one above the other. */
export function drawLanternStreet(c: Canvas): void {
  c.biome = () => 'cherry_grove';
  const o = new Court(c), way = mix('polished_andesite', 4, 'stone_bricks', 2, 'andesite', 2);
  o.frame({ floor: (x, h, z) => (Math.abs(x) <= 2 ? way(x, h, z) : 'smooth_stone'), under: 'stone', wall: (x, h, z) => ((x + z) % 5 === 0 ? 'dark_oak_log' : h % 5 === 0 ? 'dark_oak_planks' : h % 5 === 3 && (x + z) % 5 !== 1 ? 'white_stained_glass' : 'white_terracotta'), trim: 'dark_oak_planks', room: 'white_terracotta', roomFloor: 'bamboo_mosaic', roof: 'dark_oak_planks', light: 'ochre_froglight', runs: [[-11, -11], [-7, -12], [0, -11], [-2, -12]] });
  // Houses: paper walls between dark posts, and round every floor a roof that stands out by a block.
  const house = (x0: number, z0: number, x1: number, z1: number, floors: number, tall: number) => {
    for (let f = 0; f < floors; f++) {
      const b = f * (tall + 1), i = f;
      o.box(x0 + i, b + 1, z0 + i, x1 - i, b + tall, z1 - i, (x, h, z) => { const e = (x === x0 + i || x === x1 - i ? 1 : 0) + (z === z0 + i || z === z1 - i ? 1 : 0); return e === 2 ? 'dark_oak_log' : e === 1 && h === b + 2 && (x + z) % 2 === 0 ? 'ochre_froglight' : 'white_terracotta'; });
      o.box(Math.max(-13, x0 + i - 1), b + tall + 1, Math.max(-13, z0 + i - 1), Math.min(13, x1 - i + 1), b + tall + 1, Math.min(13, z1 - i + 1), (x, _h, z) => (x < x0 + i || x > x1 - i || z < z0 + i || z > z1 - i ? 'red_nether_brick_slab_top' : 'red_nether_bricks'));
    }
  };
  house(-12, -8, -7, -2, 2, 3); house(-12, 3, -6, 9, 2, 3); house(6, -4, 12, 2, 2, 3); house(6, 7, 12, 12, 1, 4); house(7, -12, 12, -8, 1, 3);
  o.box(-10, 1, -8, -9, 2, -2, 'air'); o.box(6, 1, -1, 12, 2, -1, 'air'); o.box(-12, 1, 6, -6, 2, 6, 'air');
  o.ladder(-6, -5, 'east', 1, 3); o.ladder(5, 1, 'west', 1, 3); o.ladder(-5, 8, 'east', 1, 3); o.ladder(5, 9, 'west', 1, 4); o.ladder(6, -10, 'west', 1, 3); o.ladder(-7, -5, 'east', 5, 7); o.ladder(-6, 5, 'east', 5, 7); o.ladder(6, -2, 'west', 5, 7);
  // Gates over the street, one behind the other.
  for (const [z, h] of [[-9, 5], [-3, 6], [3, 5], [9, 6]]) { o.box(-3, 1, z, -3, h - 1, z, 'stripped_crimson_stem'); o.box(3, 1, z, 3, h - 1, z, 'stripped_crimson_stem'); o.box(-4, h, z, 4, h, z, 'crimson_planks'); o.box(-3, h - 2, z, 3, h - 2, z, 'crimson_fence'); o.set(-1, h - 3, z, 'lantern_hanging'); o.set(1, h - 3, z, 'lantern_hanging'); }
  o.ladder(-4, -9, 'west', 1, 5); o.ladder(4, -3, 'east', 1, 6); o.ladder(-4, 3, 'west', 1, 5); o.ladder(4, 9, 'east', 1, 6);
  // From roof to roof: rows of lights on poles, and lines with cloth.
  o.posts([[0, -6, 7], [0, 0, 7], [0, 6, 7], [5, -6, 5], [-5, 0, 6], [4, 4, 5], [-4, 11, 4], [1, 12, 5], [-5, -11, 4], [-9, -11, 3], [2, -12, 3], [9, 4, 6], [-9, 1, 6], [4, 0, 8], [-4, -1, 8]], 'ochre_froglight', 'dark_oak_fence');
  for (const [z, a, b] of [[-6, -5, 4], [6, -4, 5]]) for (let x = a; x <= b; x++) if (x % 3 === 0 && x !== 0) o.set(x, 8, z, ['pink_wool', 'light_blue_wool', 'yellow_wool'][Math.abs(x / 3) % 3]);
  for (const [x, z, h] of [[12, -6, 0], [-12, 11, 0]]) { o.set(x, h, z, 'dirt'); o.box(x, 1, z, x, 4, z, 'cherry_log'); o.ball(x, 6, z, 2.2, 'persistent_cherry_leaves', 0.8); }
  o.set(5, 1, -11, 'barrel'); o.set(-5, 1, 1, 'barrel'); o.set(3, 1, 12, 'barrel');
}
