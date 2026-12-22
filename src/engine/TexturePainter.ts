import { Random } from '../world/gen/random';
import { TILE_NAMES, TILE_SIZE } from './tiles';
import { armorPixel } from './armorShapes';
import { paintMounts } from './mountTiles';
import { paintWater } from './waterTiles';
import { paintBees } from './beeTiles';
import { paintMonsterItems } from './monsterTiles';
import { paintWork } from './workTiles';
import { MOBS, MOB_TYPES } from '../mobs/defs';

/**
 * Procedurally paints every texture tile as 16x16 RGBA pixel art.
 *
 * Alpha convention (read by the chunk shader):
 *   255      opaque, untinted
 *   TINT_A   opaque, multiplied by the vertex biome tint (grass, leaves)
 *   0        transparent (cut out)
 * Pure code (no DOM) so it can run in tests and workers.
 */
export const TINT_A = 191;
const S = TILE_SIZE;

export type RGB = [number, number, number];

export class Tile {
  readonly data = new Uint8ClampedArray(S * S * 4);
  set(x: number, y: number, c: RGB, a = 255): void {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    this.data[i] = c[0]; this.data[i + 1] = c[1]; this.data[i + 2] = c[2]; this.data[i + 3] = a;
  }
  get(x: number, y: number): RGB {
    const i = (y * S + x) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2]];
  }
  alpha(x: number, y: number): number {
    return this.data[(y * S + x) * 4 + 3];
  }
}

export const scale = (c: RGB, f: number): RGB => [c[0] * f, c[1] * f, c[2] * f];
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function noiseFill(t: Tile, r: Random, base: RGB, lo: number, hi: number, a = 255): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale(base, lo + r.next() * (hi - lo)), a);
}

function speckle(t: Tile, r: Random, c: RGB, count: number, size = 1): void {
  for (let i = 0; i < count; i++) {
    const x = r.nextInt(S), y = r.nextInt(S);
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) t.set((x + dx) % S, (y + dy) % S, scale(c, 0.9 + r.next() * 0.2));
  }
}

function stone(t: Tile, r: Random, base: RGB = [127, 127, 127]): void {
  noiseFill(t, r, base, 0.88, 1.08);
  for (let i = 0; i < 9; i++) {
    const x = r.nextInt(S), y = r.nextInt(S), len = 2 + r.nextInt(4);
    const c = scale(base, r.next() < 0.5 ? 0.78 : 1.14);
    for (let k = 0; k < len; k++) t.set((x + k) % S, y, c);
  }
}

function dirt(t: Tile, r: Random): void {
  const base: RGB = [134, 96, 67];
  noiseFill(t, r, base, 0.85, 1.1);
  speckle(t, r, [94, 67, 47], 26);
  speckle(t, r, [160, 120, 88], 12);
  speckle(t, r, [120, 120, 120], 4);
}

function grayTinted(t: Tile, r: Random, lo: number, hi: number): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = lo + r.next() * (hi - lo);
    t.set(x, y, [v, v, v], TINT_A);
  }
}

function cobble(t: Tile, r: Random, base: RGB = [122, 122, 122]): void {
  const pts: [number, number, number][] = [];
  for (let i = 0; i < 11; i++) pts.push([r.next() * S, r.next() * S, 0.75 + r.next() * 0.45]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let d1 = 1e9, d2 = 1e9, best = 0;
    for (let i = 0; i < pts.length; i++) {
      for (let oy = -S; oy <= S; oy += S) for (let ox = -S; ox <= S; ox += S) {
        const dx = x + 0.5 - (pts[i][0] + ox), dy = y + 0.5 - (pts[i][1] + oy);
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < d1) { d2 = d1; d1 = d; best = i; } else if (d < d2) d2 = d;
      }
    }
    const edge = d2 - d1 < 1.1;
    const f = edge ? 0.5 : pts[best][2] * (0.92 + r.next() * 0.12) * (d1 < 1.5 ? 1.1 : 1);
    t.set(x, y, scale(base, f));
  }
}

function logSide(t: Tile, r: Random, base: RGB, dark: RGB): void {
  for (let x = 0; x < S; x++) {
    const colF = 0.85 + r.next() * 0.25;
    for (let y = 0; y < S; y++) t.set(x, y, scale(base, colF * (0.94 + r.next() * 0.1)));
  }
  for (let i = 0; i < 6; i++) {
    const x = r.nextInt(S), y = r.nextInt(S), len = 3 + r.nextInt(6);
    for (let k = 0; k < len; k++) t.set(x, (y + k) % S, dark);
  }
}

function logTop(t: Tile, r: Random, wood: RGB, ring: RGB, bark: RGB): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x - 7.5, dy = y - 7.5;
    const d = Math.max(Math.abs(dx), Math.abs(dy));
    if (d > 6.6) { t.set(x, y, scale(bark, 0.9 + r.next() * 0.2)); continue; }
    const rd = Math.sqrt(dx * dx + dy * dy);
    const isRing = Math.floor(rd) % 2 === 0;
    t.set(x, y, scale(isRing ? ring : wood, 0.95 + r.next() * 0.1));
  }
}

function planks(t: Tile, r: Random, base: RGB): void {
  for (let board = 0; board < 4; board++) {
    const seam = r.nextInt(S);
    const bf = 0.92 + r.next() * 0.14;
    for (let yy = 0; yy < 4; yy++) {
      const y = board * 4 + yy;
      for (let x = 0; x < S; x++) {
        let f = bf * (0.95 + r.next() * 0.08);
        if (yy === 3) f *= 0.68;
        else if (x === seam) f *= 0.72;
        else if (r.next() < 0.12) f *= 0.86;
        t.set(x, y, scale(base, f));
      }
    }
  }
}

function leaves(t: Tile, r: Random, holes: number): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (r.next() < holes) { t.set(x, y, [0, 0, 0], 0); continue; }
    const v = 70 + r.next() * 120;
    t.set(x, y, [v, v, v], TINT_A);
  }
}

export function clear(t: Tile): void {
  for (let i = 0; i < t.data.length; i++) t.data[i] = 0;
}

function shortGrass(t: Tile, r: Random, fern: boolean): void {
  clear(t);
  const blades = fern ? 5 : 11;
  for (let i = 0; i < blades; i++) {
    let x = 1 + r.nextInt(14);
    const h = 5 + r.nextInt(fern ? 10 : 9);
    const lean = r.next() < 0.5 ? -1 : 1;
    for (let k = 0; k < h; k++) {
      const v = 110 + r.next() * 110;
      t.set(x, S - 1 - k, [v, v, v], TINT_A);
      if (fern && k > 2 && k % 2 === 0) {
        t.set(x - 1, S - 1 - k, [v * 0.8, v * 0.8, v * 0.8], TINT_A);
        t.set(x + 1, S - 1 - k, [v * 0.8, v * 0.8, v * 0.8], TINT_A);
      }
      if (k > h / 2 && r.next() < 0.3) x += lean;
    }
  }
}

function flower(t: Tile, r: Random, petal: RGB, center: RGB, tall: number): void {
  clear(t);
  const stem: RGB = [60, 120, 30];
  for (let y = S - 1; y > S - tall; y--) t.set(8, y, scale(stem, 0.85 + r.next() * 0.3));
  t.set(7, S - 4, stem); t.set(6, S - 5, stem); t.set(9, S - 6, stem); t.set(10, S - 7, stem);
  const top = S - tall;
  for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.abs(dx) + Math.abs(dy) > 2) continue;
    t.set(8 + dx, top + dy, scale(petal, 0.85 + r.next() * 0.25));
  }
  t.set(8, top, center);
}

function deadBush(t: Tile, r: Random): void {
  clear(t);
  const c: RGB = [148, 99, 40];
  const branch = (x: number, y: number, dx: number, len: number, depth: number) => {
    for (let k = 0; k < len; k++) {
      t.set(Math.round(x), Math.round(y), scale(c, 0.8 + r.next() * 0.3));
      y -= 1; x += dx * (r.next() < 0.6 ? 1 : 0);
      if (depth < 3 && r.next() < 0.25) branch(x, y, r.next() < 0.5 ? -1 : 1, 2 + r.nextInt(4), depth + 1);
    }
  };
  branch(8, 15, 0, 4, 0);
  branch(8, 12, -1, 5, 1);
  branch(8, 12, 1, 5, 1);
  branch(8, 11, 0, 5, 1);
}

function sandstone(t: Tile, r: Random, kind: 'side' | 'top' | 'bottom'): void {
  const base: RGB = [216, 203, 155];
  noiseFill(t, r, base, 0.93, 1.04);
  if (kind === 'side') {
    for (let x = 0; x < S; x++) {
      t.set(x, 0, scale(base, 1.04)); t.set(x, 1, scale(base, 1.02)); t.set(x, 3, scale(base, 0.86));
      t.set(x, 12, scale(base, 0.88)); t.set(x, 15, scale(base, 0.84));
      if (r.next() < 0.4) t.set(x, 7, scale(base, 0.9));
    }
  } else if (kind === 'bottom') {
    speckle(t, r, scale(base, 0.85), 18);
  } else {
    speckle(t, r, scale(base, 1.05), 14);
  }
}

function glass(t: Tile, r: Random): void {
  clear(t);
  const frame: RGB = [210, 235, 240];
  for (let i = 0; i < S; i++) {
    t.set(i, 0, frame); t.set(i, S - 1, scale(frame, 0.8)); t.set(0, i, frame); t.set(S - 1, i, scale(frame, 0.8));
  }
  for (let k = 0; k < 4; k++) t.set(3 + k, 5 - k, [245, 250, 252]);
  for (let k = 0; k < 3; k++) t.set(10 + k, 12 - k, [245, 250, 252]);
  void r;
}

function bricks(t: Tile, r: Random): void {
  const mortar: RGB = [178, 170, 160];
  const brick: RGB = [150, 74, 56];
  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / 4);
    const off = row % 2 === 0 ? 0 : 4;
    for (let x = 0; x < S; x++) {
      if (y % 4 === 3 || (x + off) % 8 === 7) t.set(x, y, scale(mortar, 0.9 + r.next() * 0.15));
      else t.set(x, y, scale(brick, 0.86 + r.next() * 0.22));
    }
  }
}

function stoneBricks(t: Tile, r: Random): void {
  const base: RGB = [122, 121, 122];
  noiseFill(t, r, base, 0.92, 1.06);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const row = Math.floor(y / 8);
    const off = row === 0 ? 0 : 8;
    if (y % 8 === 7 || (x + off) % 16 === 15) t.set(x, y, scale(base, 0.55));
    else if (y % 8 === 0 || (x + off) % 16 === 0) t.set(x, y, scale(base, 1.12));
  }
}

function water(t: Tile, r: Random): void {
  // Neutral blue-grey: the biome water colour is multiplied in by the shader.
  const base: RGB = [176, 186, 214];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const w = Math.sin((x + y * 0.5) * 0.8) * 0.5 + 0.5;
    t.set(x, y, scale(base, 0.9 + w * 0.15 + r.next() * 0.05), 175);
  }
}

/**
 * The ten stages of a breaking block: thin fractures that start near the
 * middle, run outwards with bends and forks, and reach the edges at the end.
 * Dark pixels are the crack itself, half-dark ones its worn edge.
 */
function crackStages(tiles: Map<string, Tile>): void {
  const r = new Random(0xc4ac);
  const at = new Map<number, number>(); // pixel -> when it cracks
  const run = (x: number, y: number, dir: number, from: number, len: number, forks: number) => {
    let turn = 0;
    for (let i = 0; i < len; i++) {
      const px = Math.round(x), py = Math.round(y);
      if (px < 0 || py < 0 || px >= S || py >= S) return;
      const k = py * S + px, when = from + i;
      at.set(k, Math.min(at.get(k) ?? Infinity, when));
      if (forks > 0 && i > 1 && r.next() < 0.3) { run(x, y, dir + (r.next() < 0.5 ? -1 : 1) * (0.7 + r.next() * 0.6), when + 1, 3 + r.nextInt(4), forks - 1); forks--; }
      // Straight for a few pixels, then a kink.
      if (r.next() < 0.45) turn = (r.next() - 0.5) * 1.7;
      x += Math.cos(dir + turn); y += Math.sin(dir + turn);
    }
  };
  const arms = 6, first = r.next() * Math.PI * 2;
  for (let i = 0; i < arms; i++) run(7.5, 7.5, first + (i + (r.next() - 0.5) * 0.5) / arms * Math.PI * 2, i % 2 ? 0 : 2, 11, 2);
  const last = Math.max(...at.values());
  for (let stage = 0; stage < 10; stage++) {
    const t = new Tile(), reach = last * (stage + 1) / 10;
    clear(t);
    for (const [k, when] of at) {
      if (when > reach) continue;
      const x = k % S, y = Math.floor(k / S);
      // The newest tips are hairline; older parts have opened up.
      const v = reach - when < 1.5 && stage < 9 ? 110 : 20;
      t.set(x, y, [v, v, v], 200);
    }
    tiles.set(`destroy_stage_${stage}`, t);
  }
}

/** Paint every tile. Deterministic: the same textures every run. */
export function paintTiles(): Map<string, Uint8ClampedArray> {
  const r = new Random(0xb10c);
  const tiles = new Map<string, Tile>();
  const make = (name: string, fn: (t: Tile, r: Random) => void) => {
    const t = new Tile();
    fn(t, r);
    tiles.set(name, t);
  };
  make('stone', (t) => stone(t, r));
  make('dirt', (t) => dirt(t, r));
  make('grass_top', (t) => grayTinted(t, r, 135, 205));
  make('grass_side', (t) => {
    dirt(t, r);
    for (let x = 0; x < S; x++) {
      const depth = 3 + (r.next() < 0.5 ? 1 : 0) + (r.next() < 0.25 ? 1 : 0);
      for (let y = 0; y < depth; y++) {
        const v = 135 + r.next() * 70;
        t.set(x, y, [v, v, v], TINT_A);
      }
    }
  });
  make('cobblestone', (t) => cobble(t, r));
  make('bedrock', (t) => {
    const cols: RGB[] = [[30, 30, 30], [80, 80, 80], [120, 120, 120], [55, 55, 55]];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, cols[r.nextInt(4)]);
    for (let i = 0; i < 10; i++) {
      const x = r.nextInt(S), y = r.nextInt(S), c = cols[r.nextInt(4)];
      t.set(x, y, c); t.set(x + 1, y, c); t.set(x, y + 1, c);
    }
  });
  make('sand', (t) => { noiseFill(t, r, [219, 207, 163], 0.93, 1.04); speckle(t, r, [190, 175, 130], 14); });
  make('gravel', (t) => {
    const cols: RGB[] = [[132, 126, 124], [100, 96, 95], [162, 154, 150], [118, 104, 96], [80, 78, 78]];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, cols[r.nextInt(5)]);
    for (let i = 0; i < 26; i++) {
      const x = r.nextInt(S), y = r.nextInt(S), c = cols[r.nextInt(5)];
      t.set(x, y, c); t.set(x + 1, y, c); t.set(x, y + 1, c); t.set(x + 1, y + 1, scale(c, 0.8));
    }
  });
  make('water', (t) => water(t, r));
  make('oak_log', (t) => logSide(t, r, [104, 82, 50], [72, 56, 34]));
  make('oak_log_top', (t) => logTop(t, r, [176, 143, 88], [150, 118, 70], [104, 82, 50]));
  make('oak_leaves', (t) => leaves(t, r, 0.22));
  make('oak_planks', (t) => planks(t, r, [164, 132, 80]));
  make('birch_log', (t) => {
    noiseFill(t, r, [216, 214, 208], 0.93, 1.04);
    for (let i = 0; i < 9; i++) {
      const x = r.nextInt(S), y = r.nextInt(S), len = 2 + r.nextInt(4);
      for (let k = 0; k < len; k++) t.set((x + k) % S, y, [42, 40, 38]);
    }
  });
  make('birch_log_top', (t) => logTop(t, r, [196, 180, 134], [170, 154, 110], [216, 214, 208]));
  make('birch_planks', (t) => planks(t, r, [196, 178, 124]));
  make('spruce_log', (t) => logSide(t, r, [60, 40, 20], [40, 26, 12]));
  make('spruce_log_top', (t) => logTop(t, r, [118, 88, 52], [96, 70, 40], [60, 40, 20]));
  make('spruce_leaves', (t) => leaves(t, r, 0.15));
  make('spruce_planks', (t) => planks(t, r, [116, 86, 50]));
  make('short_grass', (t) => shortGrass(t, r, false));
  make('fern', (t) => shortGrass(t, r, true));
  make('dandelion', (t) => flower(t, r, [242, 214, 30], [230, 160, 20], 9));
  make('poppy', (t) => flower(t, r, [212, 32, 30], [40, 30, 20], 10));
  make('dead_bush', (t) => deadBush(t, r));
  make('sandstone', (t) => sandstone(t, r, 'side'));
  make('sandstone_top', (t) => sandstone(t, r, 'top'));
  make('sandstone_bottom', (t) => sandstone(t, r, 'bottom'));
  make('snow', (t) => noiseFill(t, r, [244, 252, 252], 0.95, 1.02));
  make('clay', (t) => { noiseFill(t, r, [160, 166, 178], 0.94, 1.04); speckle(t, r, [140, 146, 160], 12); });
  make('glass', (t) => glass(t, r));
  make('bricks', (t) => bricks(t, r));
  make('stone_bricks', (t) => stoneBricks(t, r));
  make('mossy_cobblestone', (t) => {
    cobble(t, r);
    for (let i = 0; i < 7; i++) {
      const cx = r.nextInt(S), cy = r.nextInt(S), rad = 1 + r.nextInt(3);
      for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
        if (x * x + y * y > rad * rad || r.next() < 0.25) continue;
        const px = (cx + x + S) % S, py = (cy + y + S) % S;
        t.set(px, py, mixc(t.get(px, py), [78, 112, 48], 0.75));
      }
    }
  });
  // Wool: soft noise with short diagonal fibres, in each natural sheep colour.
  const woolTile = (base: RGB) => (t: Tile) => {
    noiseFill(t, r, base, 0.92, 1.03);
    for (let i = 0; i < 20; i++) {
      const x = r.nextInt(S), y = r.nextInt(S);
      t.set(x, y, scale(base, 0.9)); t.set(x + 1, y + 1, scale(base, 0.9));
    }
  };
  make('white_wool', woolTile([232, 235, 235]));
  make('black_wool', woolTile([30, 30, 36]));
  make('gray_wool', woolTile([66, 72, 76]));
  make('light_gray_wool', woolTile([146, 146, 138]));
  make('brown_wool', woolTile([118, 76, 44]));
  make('pink_wool', woolTile([238, 144, 174]));
  for (let i = 0; i < 334; i++) r.nextInt(16); // what an earlier crack painter drew: the textures below stay as they are
  crackStages(tiles);
  paintStage2(make, r);
  paintStage3(make, r);
  paintFx(make, r);
  paintBedsAndTorches(make, r);
  paintSaplings(make, r);
  paintFarming(make, r);
  paintMobDrops(make, r);
  paintCombatParticles(make, r);
  paintStage5(make, r);
  paintStage5H(make, r);
  paintMounts(make, r);
  paintWater(make, r);
  paintBees(make, r);
  paintMonsterItems(make, r);
  paintWork(make, r);

  const out = new Map<string, Uint8ClampedArray>();
  for (const name of TILE_NAMES) {
    const t = tiles.get(name);
    if (!t) throw new Error(`Tile ${name} was not painted`);
    out.set(name, t.data);
  }
  return out;
}

export type Make = (name: string, fn: (t: Tile, r: Random) => void) => void;

function oreTile(t: Tile, r: Random, ore: RGB, accent?: RGB): void {
  stone(t, r);
  const blobs = 5 + r.nextInt(2);
  for (let i = 0; i < blobs; i++) {
    const cx = 2 + r.nextInt(12), cy = 2 + r.nextInt(12);
    const pts = [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]];
    for (const [dx, dy] of pts) {
      if (r.next() < 0.25) continue;
      const c = accent && r.next() < 0.3 ? accent : ore;
      t.set(cx + dx, cy + dy, scale(c, 0.85 + r.next() * 0.3));
    }
    t.set(cx + 1, cy + 2, scale(ore, 0.6));
  }
}

function blades(t: Tile, r: Random, count: number, minH: number, maxH: number, fromTop = false): void {
  for (let i = 0; i < count; i++) {
    let x = r.nextInt(S);
    const h = minH + r.nextInt(maxH - minH + 1);
    const lean = r.next() < 0.5 ? -1 : 1;
    for (let k = 0; k < h; k++) {
      const v = 100 + r.next() * 120;
      const y = fromTop ? k : S - 1 - k;
      t.set(x, fromTop ? S - 1 - (h - 1 - k) : y, [v, v, v], TINT_A);
      if (k > h * 0.6 && r.next() < 0.3) x = Math.max(0, Math.min(S - 1, x + lean));
    }
  }
}

function stemLeaves(t: Tile, r: Random, leaf: RGB): void {
  for (let i = 0; i < 4; i++) {
    const x = 3 + r.nextInt(10);
    for (let y = S - 1; y >= 0; y--) {
      t.set(x + (y % 5 === 0 ? 1 : 0), y, scale(leaf, 0.8 + r.next() * 0.3));
      if (r.next() < 0.25) t.set(x - 1, y, scale(leaf, 0.7 + r.next() * 0.3));
    }
  }
}

function blossoms(t: Tile, r: Random, petal: RGB, leaf: RGB, count: number, fromY: number): void {
  for (let i = 0; i < count; i++) {
    const cx = 2 + r.nextInt(12), cy = fromY + r.nextInt(S - fromY - 2);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (r.next() < 0.3) continue;
      t.set(cx + dx, cy + dy, scale(petal, 0.8 + r.next() * 0.35));
    }
  }
  for (let i = 0; i < 10; i++) t.set(r.nextInt(S), fromY + r.nextInt(S - fromY), scale(leaf, 0.8 + r.next() * 0.3));
}

function smallFlower(t: Tile, r: Random, petal: RGB, center: RGB | null, shape: 'cup' | 'ball' | 'daisy' | 'bells' | 'orchid' | 'bluet'): void {
  clear(t);
  const stem: RGB = [62, 122, 34];
  const top = shape === 'ball' ? 4 : 6;
  for (let y = S - 1; y > top; y--) t.set(8, y, scale(stem, 0.85 + r.next() * 0.3));
  t.set(7, S - 4, stem); t.set(6, S - 5, stem); t.set(9, S - 6, stem);
  const p = (x: number, y: number, c: RGB = petal) => t.set(x, y, scale(c, 0.85 + r.next() * 0.25));
  switch (shape) {
    case 'cup':
      for (let y = top - 3; y <= top; y++) for (let x = 6; x <= 10; x++) if (!(y === top - 3 && (x === 7 || x === 9))) p(x, y);
      break;
    case 'ball':
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) p(8 + dx, top + dy);
      break;
    case 'daisy':
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dy) <= 2 + (dx && dy ? 0 : 1)) p(8 + dx, top - 1 + dy);
      if (center) { t.set(8, top - 1, center); t.set(9, top - 1, center); }
      break;
    case 'bells':
      for (const [x, y] of [[6, top], [10, top + 2], [7, top + 4], [9, top - 1]]) { p(x, y); p(x, y + 1); p(x + 1, y + 1); }
      for (let y = top - 1; y < S; y++) t.set(8 + (y % 3 === 0 ? 1 : 0), y, stem);
      break;
    case 'orchid':
      for (let dy = -2; dy <= 1; dy++) for (let dx = -3; dx <= 3; dx++) if (Math.abs(dx) + Math.abs(dy) <= 3 && r.next() < 0.85) p(8 + dx, top + dy);
      if (center) t.set(8, top, center);
      break;
    case 'bluet':
      for (const [x, y] of [[6, top], [10, top + 1], [8, top - 2], [5, top + 3], [11, top + 3]]) {
        p(x, y); p(x + 1, y); p(x, y + 1); p(x + 1, y + 1);
        if (center) t.set(x, y, center);
      }
      break;
  }
}

function mushroom(t: Tile, r: Random, cap: RGB, spots: boolean): void {
  clear(t);
  const stem: RGB = [216, 206, 186];
  for (let y = 10; y < S; y++) for (let x = 7; x <= 8; x++) t.set(x, y, scale(stem, 0.9 + r.next() * 0.15));
  for (let y = 6; y <= 10; y++) {
    const w = y === 6 ? 2 : y === 7 ? 3 : 4;
    for (let x = 8 - w; x < 8 + w; x++) t.set(x, y, scale(cap, (y === 10 ? 0.75 : 0.9) + r.next() * 0.15));
  }
  if (spots) for (const [x, y] of [[6, 7], [9, 8], [5, 9], [8, 6]]) t.set(x, y, [235, 235, 230]);
}

function lump(t: Tile, r: Random, base: RGB, dark: RGB, gem = false): void {
  clear(t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x - 7.5, dy = y - 7.5;
    const d = gem ? Math.abs(dx) + Math.abs(dy) : Math.sqrt(dx * dx + dy * dy * 1.3);
    if (d > (gem ? 7 : 5.6) + (gem ? 0 : r.next() * 0.8)) continue;
    const edge = d > (gem ? 5.5 : 4.4);
    const hi = !edge && dx + dy < -2;
    t.set(x, y, edge ? dark : scale(base, hi ? 1.18 : 0.88 + r.next() * 0.2));
  }
}

function paintStage2(make: Make, r: Random): void {
  make('jungle_log', (t) => logSide(t, r, [87, 67, 27], [62, 50, 18]));
  make('jungle_log_top', (t) => logTop(t, r, [170, 121, 84], [146, 102, 68], [87, 67, 27]));
  make('jungle_leaves', (t) => { leaves(t, r, 0.1); for (let i = 0; i < 18; i++) t.set(r.nextInt(S), r.nextInt(S), [210, 210, 210], TINT_A); });
  make('jungle_planks', (t) => planks(t, r, [160, 115, 80]));
  make('acacia_log', (t) => logSide(t, r, [103, 96, 86], [80, 74, 66]));
  make('acacia_log_top', (t) => logTop(t, r, [170, 92, 50], [150, 78, 42], [103, 96, 86]));
  make('acacia_leaves', (t) => leaves(t, r, 0.28));
  make('acacia_planks', (t) => planks(t, r, [168, 90, 50]));
  make('dark_oak_log', (t) => logSide(t, r, [60, 46, 26], [42, 32, 18]));
  make('dark_oak_log_top', (t) => logTop(t, r, [80, 58, 32], [66, 47, 26], [60, 46, 26]));
  make('dark_oak_leaves', (t) => leaves(t, r, 0.16));
  make('dark_oak_planks', (t) => planks(t, r, [66, 43, 20]));
  make('red_sand', (t) => { noiseFill(t, r, [190, 102, 33], 0.92, 1.05); speckle(t, r, [160, 84, 26], 14); });
  const redSandstone = (t: Tile, kind: 'side' | 'top' | 'bottom') => {
    const base: RGB = [186, 99, 29];
    noiseFill(t, r, base, 0.92, 1.04);
    if (kind === 'side') for (let x = 0; x < S; x++) { t.set(x, 3, scale(base, 0.84)); t.set(x, 12, scale(base, 0.86)); t.set(x, 0, scale(base, 1.05)); }
    else speckle(t, r, scale(base, kind === 'top' ? 1.06 : 0.85), 16);
  };
  make('red_sandstone', (t) => redSandstone(t, 'side'));
  make('red_sandstone_top', (t) => redSandstone(t, 'top'));
  make('red_sandstone_bottom', (t) => redSandstone(t, 'bottom'));
  const terracotta: [string, RGB][] = [
    ['terracotta', [152, 94, 67]], ['white_terracotta', [209, 178, 161]], ['orange_terracotta', [161, 83, 37]],
    ['yellow_terracotta', [186, 133, 35]], ['light_gray_terracotta', [135, 106, 97]], ['brown_terracotta', [77, 51, 35]],
    ['red_terracotta', [143, 61, 46]],
  ];
  for (const [name, c] of terracotta) make(name, (t) => { noiseFill(t, r, c, 0.95, 1.04); speckle(t, r, scale(c, 0.9), 10); });
  make('coarse_dirt', (t) => { dirt(t, r); speckle(t, r, [110, 106, 100], 18); speckle(t, r, [80, 58, 40], 14); });
  make('podzol_top', (t) => { noiseFill(t, r, [122, 86, 40], 0.85, 1.1); speckle(t, r, [92, 60, 26], 30); speckle(t, r, [150, 108, 54], 12); });
  make('podzol_side', (t) => {
    dirt(t, r);
    for (let x = 0; x < S; x++) {
      const depth = 3 + (r.next() < 0.5 ? 1 : 0);
      for (let y = 0; y < depth; y++) t.set(x, y, scale([122, 86, 40], 0.85 + r.next() * 0.25));
    }
  });
  make('granite', (t) => { noiseFill(t, r, [149, 103, 85], 0.9, 1.08); speckle(t, r, [180, 130, 110], 26); speckle(t, r, [110, 72, 60], 20); });
  make('diorite', (t) => { noiseFill(t, r, [190, 190, 192], 0.9, 1.06); speckle(t, r, [120, 120, 122], 26); speckle(t, r, [235, 235, 235], 18, 2); });
  make('andesite', (t) => { noiseFill(t, r, [136, 136, 137], 0.9, 1.08); speckle(t, r, [110, 110, 112], 30, 2); speckle(t, r, [165, 165, 165], 18); });
  make('obsidian', (t) => { noiseFill(t, r, [20, 18, 30], 0.8, 1.2); speckle(t, r, [62, 40, 92], 16); speckle(t, r, [40, 30, 60], 20, 2); });
  make('ice', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale([145, 183, 253], 0.94 + r.next() * 0.08), 165);
    for (let i = 0; i < 5; i++) { const x = r.nextInt(S), y = r.nextInt(S); for (let k = 0; k < 4; k++) t.set(x + k, y - k, [220, 236, 255], 185); }
  });
  // Lava is animated now (paintFx); keep the random stream the old static tile used so later tiles stay the same.
  for (let i = 0; i < S * S; i++) r.next();
  make('coal_ore', (t) => oreTile(t, r, [36, 36, 36]));
  make('iron_ore', (t) => oreTile(t, r, [216, 175, 147], [175, 135, 110]));
  make('copper_ore', (t) => oreTile(t, r, [224, 128, 80], [96, 178, 140]));
  make('gold_ore', (t) => oreTile(t, r, [252, 230, 70], [210, 160, 30]));
  make('redstone_ore', (t) => oreTile(t, r, [230, 20, 20], [140, 0, 0]));
  make('lapis_ore', (t) => oreTile(t, r, [30, 72, 190], [20, 40, 120]));
  make('diamond_ore', (t) => oreTile(t, r, [100, 232, 224], [30, 160, 160]));
  make('emerald_ore', (t) => oreTile(t, r, [40, 205, 96], [20, 120, 50]));
  make('tall_grass_bottom', (t) => { clear(t); blades(t, r, 14, 12, 16); });
  make('tall_grass_top', (t) => { clear(t); blades(t, r, 10, 5, 13); });
  make('large_fern_bottom', (t) => { clear(t); shortGrass(t, r, true); blades(t, r, 4, 12, 16); });
  make('large_fern_top', (t) => { clear(t); shortGrass(t, r, true); });
  make('lilac_bottom', (t) => { clear(t); stemLeaves(t, r, [70, 120, 50]); blossoms(t, r, [190, 130, 200], [70, 120, 50], 3, 1); });
  make('lilac_top', (t) => { clear(t); blossoms(t, r, [196, 132, 206], [70, 120, 50], 9, 2); stemLeaves(t, r, [70, 120, 50]); blossoms(t, r, [210, 150, 220], [70, 120, 50], 5, 1); });
  make('rose_bush_bottom', (t) => { clear(t); stemLeaves(t, r, [56, 110, 40]); blossoms(t, r, [62, 120, 44], [56, 110, 40], 8, 0); });
  make('rose_bush_top', (t) => { clear(t); blossoms(t, r, [62, 120, 44], [56, 110, 40], 8, 5); blossoms(t, r, [200, 30, 30], [56, 110, 40], 5, 4); });
  make('peony_bottom', (t) => { clear(t); stemLeaves(t, r, [80, 130, 60]); blossoms(t, r, [86, 136, 64], [80, 130, 60], 7, 0); });
  make('peony_top', (t) => { clear(t); blossoms(t, r, [86, 136, 64], [80, 130, 60], 6, 6); blossoms(t, r, [236, 172, 210], [80, 130, 60], 6, 2); });
  make('blue_orchid', (t) => smallFlower(t, r, [42, 164, 226], [200, 230, 255], 'orchid'));
  make('allium', (t) => smallFlower(t, r, [178, 104, 226], null, 'ball'));
  make('azure_bluet', (t) => smallFlower(t, r, [236, 240, 244], [232, 210, 80], 'bluet'));
  make('red_tulip', (t) => smallFlower(t, r, [214, 40, 30], null, 'cup'));
  make('orange_tulip', (t) => smallFlower(t, r, [238, 122, 30], null, 'cup'));
  make('white_tulip', (t) => smallFlower(t, r, [234, 234, 234], null, 'cup'));
  make('pink_tulip', (t) => smallFlower(t, r, [238, 166, 196], null, 'cup'));
  make('oxeye_daisy', (t) => smallFlower(t, r, [240, 240, 236], [230, 196, 40], 'daisy'));
  make('cornflower', (t) => smallFlower(t, r, [72, 104, 226], null, 'daisy'));
  make('lily_of_the_valley', (t) => smallFlower(t, r, [244, 244, 244], null, 'bells'));
  make('brown_mushroom', (t) => mushroom(t, r, [150, 112, 82], false));
  make('red_mushroom', (t) => mushroom(t, r, [214, 42, 38], true));
  make('sugar_cane', (t) => {
    clear(t);
    for (const x0 of [3, 8, 12]) for (let y = 0; y < S; y++) {
      const joint = (y + x0) % 6 === 0;
      for (let dx = 0; dx < 2; dx++) { const v = joint ? 230 : 150 + r.next() * 50; t.set(x0 + dx, y, [v, v, v], TINT_A); }
      if (joint && r.next() < 0.5) t.set(x0 + 2, y + 1, [170, 170, 170], TINT_A);
    }
  });
  const cactusGreen: RGB = [84, 140, 52];
  make('cactus_side', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 1; x < 15; x++) {
      const stripe = x % 4 === 1;
      t.set(x, y, scale(cactusGreen, (stripe ? 0.72 : 1) * (0.92 + r.next() * 0.14)));
    }
    for (let i = 0; i < 10; i++) { const x = 1 + 4 * r.nextInt(4), y = r.nextInt(S); t.set(x, y, [40, 50, 30]); }
  });
  make('cactus_top', (t) => {
    clear(t);
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      t.set(x, y, scale(cactusGreen, (Math.floor(d) % 3 === 0 ? 0.8 : 1.05) * (0.94 + r.next() * 0.1)));
    }
  });
  make('cactus_bottom', (t) => { clear(t); for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) t.set(x, y, scale([150, 180, 100], 0.9 + r.next() * 0.15)); });
  make('lily_pad', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - 7.5, dy = y - 7.5;
      if (dx * dx + dy * dy > 52) continue;
      if (dx > 0 && Math.abs(dy) < dx * 0.35) continue; // notch
      const v = 120 + r.next() * 90;
      t.set(x, y, [v, v, v], TINT_A);
    }
  });
  make('vine', (t) => {
    clear(t);
    for (let i = 0; i < 7; i++) {
      let x = r.nextInt(S);
      for (let y = 0; y < S; y++) {
        if (r.next() < 0.85) { const v = 110 + r.next() * 110; t.set(x, y, [v, v, v], TINT_A); }
        if (r.next() < 0.3) t.set(x + 1, y, [150, 150, 150], TINT_A);
        if (r.next() < 0.25) x = (x + (r.next() < 0.5 ? 1 : S - 1)) % S;
      }
    }
  });
  make('mushroom_stem', (t) => { noiseFill(t, r, [206, 200, 186], 0.92, 1.05); for (let i = 0; i < 8; i++) { const x = r.nextInt(S), y = r.nextInt(S); for (let k = 0; k < 4; k++) t.set(x, y + k, [180, 172, 150]); } });
  make('mushroom_block_inside', (t) => { noiseFill(t, r, [206, 172, 122], 0.9, 1.06); speckle(t, r, [170, 136, 90], 20); });
  make('red_mushroom_block', (t) => {
    noiseFill(t, r, [200, 46, 44], 0.88, 1.06);
    for (let i = 0; i < 5; i++) { const x = r.nextInt(S), y = r.nextInt(S); for (let k = 0; k < 4; k++) t.set(x + (k & 1), y + (k >> 1), [230, 230, 224]); }
  });
  make('brown_mushroom_block', (t) => { noiseFill(t, r, [150, 111, 81], 0.9, 1.06); speckle(t, r, [128, 92, 66], 20); });
  make('coal', (t) => lump(t, r, [52, 52, 52], [22, 22, 22]));
  make('raw_iron', (t) => lump(t, r, [214, 176, 146], [120, 92, 74]));
  make('raw_copper', (t) => lump(t, r, [222, 124, 74], [120, 60, 36]));
  make('raw_gold', (t) => lump(t, r, [250, 214, 66], [150, 110, 20]));
  make('redstone', (t) => { clear(t); for (let i = 0; i < 70; i++) { const a = r.next() * Math.PI * 2, d = Math.sqrt(r.next()) * 6; t.set(Math.round(8 + Math.cos(a) * d), Math.round(9 + Math.sin(a) * d * 0.7), scale([220, 20, 16], 0.6 + r.next() * 0.5)); } });
  make('lapis_lazuli', (t) => lump(t, r, [36, 80, 200], [16, 34, 100], true));
  make('diamond', (t) => lump(t, r, [110, 236, 230], [24, 120, 120], true));
  make('emerald', (t) => lump(t, r, [56, 214, 104], [16, 110, 50], true));
}

type ToolMaterial = 'wooden' | 'stone' | 'iron' | 'golden' | 'diamond';
const MATERIAL: Record<ToolMaterial, [RGB, RGB, RGB]> = {
  // base, dark (outline/shadow), light (edge highlight)
  wooden: [[150, 116, 65], [92, 68, 36], [190, 152, 96]],
  stone: [[146, 146, 146], [96, 96, 96], [196, 196, 196]],
  iron: [[214, 214, 214], [112, 112, 112], [252, 252, 252]],
  golden: [[246, 210, 60], [160, 110, 18], [255, 250, 170]],
  diamond: [[72, 220, 206], [20, 112, 104], [200, 255, 248]],
};
const STICK: [RGB, RGB] = [[140, 104, 58], [72, 52, 26]];

/** A diagonal stick from (x0, y0) up and to the right, `len` pixels, shaded on its right. */
function handle(t: Tile, x0: number, y0: number, len: number): void {
  for (let i = 0; i < len; i++) {
    t.set(x0 + i + 1, y0 - i, STICK[1]);
    t.set(x0 + i, y0 - i, STICK[0]);
  }
}

/**
 * Tool sprites drawn like vanilla's: a diagonal handle with a material head.
 * Shapes are tested per pixel in coordinates rotated 45 degrees: `a` runs
 * along the handle (bottom-left to top-right) and `b` across it (positive
 * towards the top-left), so diagonal shapes come out solid, without gaps.
 */
function toolSprite(t: Tile, kind: 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword', mat: ToolMaterial): void {
  clear(t);
  const [base, dark, light] = MATERIAL[mat];
  const handleEnd = { pickaxe: 12.6, axe: 13, shovel: 11, hoe: 12.4, sword: 4.4 }[kind];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = x + 0.5 - 1.5, py = y + 0.5 - 14.5;
    const a = (px - py) / Math.SQRT2; // along the handle
    const across = -(px + py) / Math.SQRT2; // positive towards the top-left
    let c: RGB | null = null;
    switch (kind) {
      case 'pickaxe': {
        const ac = 12.6 - (across * across) / 11;
        if (Math.abs(a - ac) < 1.35 && Math.abs(across) <= 6.6) c = a > ac + 0.55 ? light : a < ac - 0.6 || Math.abs(across) > 5.6 ? dark : base;
        break;
      }
      case 'axe': {
        const A = 11;
        if (across >= 0.5 && across <= 4.7 && Math.abs(a - A) <= 1.3 + 0.4 * across) c = across > 3.8 ? light : across < 1.4 ? dark : base;
        else if (across <= -0.5 && across >= -1.9 && Math.abs(a - A) <= 0.9) c = dark;
        break;
      }
      case 'shovel': {
        const e = ((a - 13.4) / 3.3) ** 2 + (across / 2.3) ** 2;
        if (e <= 1) c = e > 0.62 ? dark : across > 0.6 ? light : base;
        break;
      }
      case 'hoe': {
        const A = 12.4;
        if (across >= -0.7 && across <= 4.4 && a >= A - 1.1 && a <= A + 0.6) c = across > 3.5 ? light : a < A - 0.5 ? dark : base;
        else if (across > 3.4 && across <= 4.4 && a >= A - 2.6 && a < A - 1.1) c = dark;
        break;
      }
      case 'sword': {
        const taper = Math.min(1, (18.6 - a) / 1.6);
        if (a >= 5.4 && a <= 18.6 && Math.abs(across) <= 1.1 * taper + 0.05) c = across > 0.35 ? light : across < -0.35 ? dark : base;
        else if (a >= 4.3 && a < 5.4 && Math.abs(across) <= 2.9) c = Math.abs(across) > 2 ? dark : base;
        else if (a >= 0 && a < 1.1 && Math.abs(across) <= 0.9) c = dark;
        break;
      }
    }
    if (!c && a >= 0.3 && a <= handleEnd && Math.abs(across) < 0.78) c = across < 0 ? STICK[1] : STICK[0];
    if (c) t.set(x, y, c);
  }
}

function ingot(t: Tile, base: RGB, dark: RGB, light: RGB): void {
  clear(t);
  for (let y = 5; y <= 11; y++) {
    const shift = Math.max(0, 7 - y);
    for (let x = 2 + shift; x <= 13 - (y > 9 ? 0 : 0); x++) {
      const top = y <= 7;
      t.set(x, y, top ? light : x >= 12 ? dark : base);
    }
  }
  for (let x = 3; x <= 13; x++) t.set(x, 11, dark);
  for (let y = 6; y <= 11; y++) t.set(13, y, dark);
}

function bowl(t: Tile, rim: RGB, fill: RGB | null): void {
  for (let y = 7; y <= 13; y++) {
    const half = y === 7 ? 6 : Math.round(6 * Math.sqrt(1 - ((y - 7) / 7.2) ** 2));
    for (let x = 8 - half; x < 8 + half; x++) {
      const edge = x === 8 - half || x === 7 + half || y === 13;
      t.set(x, y, y === 7 ? scale(rim, 1.15) : edge ? scale(rim, 0.65) : scale(rim, 0.9 + (x < 8 ? 0.1 : 0)));
    }
  }
  if (fill) for (let x = 3; x <= 12; x++) { t.set(x, 7, scale(fill, 0.9 + ((x * 7) % 5) * 0.05)); if (x > 4 && x < 11) t.set(x, 6, scale(fill, 1.05)); }
}

function paintStage3(make: Make, r: Random): void {
  const plank: RGB = [164, 132, 80];
  make('crafting_table_top', (t) => {
    planks(t, r, plank);
    for (let i = 0; i < S; i++) { t.set(i, 0, scale(plank, 0.55)); t.set(i, S - 1, scale(plank, 0.55)); t.set(0, i, scale(plank, 0.55)); t.set(S - 1, i, scale(plank, 0.55)); }
    for (const g of [5, 10]) for (let i = 2; i < 14; i++) { t.set(g, i, scale(plank, 0.6)); t.set(i, g, scale(plank, 0.6)); }
  });
  const tableSide = (t: Tile, front: boolean) => {
    planks(t, r, scale(plank, 0.92));
    for (let x = 0; x < S; x++) for (let y = 0; y < 3; y++) t.set(x, y, scale(plank, y === 2 ? 0.55 : 1.05 + r.next() * 0.06));
    for (let y = 3; y < S; y++) { t.set(0, y, scale(plank, 0.6)); t.set(S - 1, y, scale(plank, 0.6)); }
    if (front) {
      // A saw and a hammer hanging on the side, like vanilla's front.
      for (let x = 3; x <= 7; x++) for (let y = 5; y <= 7; y++) t.set(x, y, [150, 150, 150]);
      for (let x = 3; x <= 7; x++) t.set(x, 8, x % 2 ? [90, 90, 90] : [150, 150, 150]);
      t.set(8, 6, [96, 70, 40]); t.set(9, 6, [96, 70, 40]);
      for (let y = 5; y <= 12; y++) t.set(12, y, [96, 70, 40]);
      for (let x = 10; x <= 14; x++) { t.set(x, 5, [110, 110, 110]); t.set(x, 6, [140, 140, 140]); }
    } else {
      for (let y = 5; y <= 12; y++) { t.set(5, y, [110, 110, 110]); t.set(10, y, [96, 70, 40]); }
      for (let x = 3; x <= 7; x++) t.set(x, 5, [150, 150, 150]);
    }
  };
  make('crafting_table_front', (t) => tableSide(t, true));
  make('crafting_table_side', (t) => tableSide(t, false));
  const furnaceStone = (t: Tile) => {
    noiseFill(t, r, [118, 118, 118], 0.86, 1.08);
    for (let i = 0; i < S; i++) { t.set(i, 0, [150, 150, 150]); t.set(0, i, [150, 150, 150]); t.set(i, S - 1, [70, 70, 70]); t.set(S - 1, i, [70, 70, 70]); }
  };
  make('furnace_side', furnaceStone);
  make('furnace_top', (t) => { furnaceStone(t); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) t.set(x, y, scale([104, 104, 104], 0.92 + r.next() * 0.12)); });
  const front = (t: Tile, lit: boolean) => {
    furnaceStone(t);
    for (let x = 3; x <= 12; x++) { t.set(x, 3, [70, 70, 70]); t.set(x, 5, [70, 70, 70]); }
    for (let y = 8; y <= 13; y++) for (let x = 3; x <= 12; x++) {
      const edge = y === 8 || x === 3 || x === 12;
      if (edge) { t.set(x, y, [56, 56, 56]); continue; }
      if (!lit) { t.set(x, y, [24, 22, 22]); continue; }
      const heat = (y - 8) / 5 + (r.next() - 0.5) * 0.4;
      t.set(x, y, heat > 0.75 ? [255, 236, 140] : heat > 0.45 ? [255, 168, 40] : heat > 0.2 ? [214, 84, 16] : [60, 24, 12]);
    }
    for (let x = 4; x <= 11; x += 2) t.set(x, 9, [40, 40, 40]);
  };
  make('furnace_front', (t) => front(t, false));
  make('furnace_front_on', (t) => front(t, true));

  make('charcoal', (t) => lump(t, r, [66, 52, 44], [28, 22, 18]));
  make('iron_ingot', (t) => ingot(t, [212, 212, 212], [120, 120, 120], [246, 246, 246]));
  make('copper_ingot', (t) => ingot(t, [226, 126, 82], [140, 70, 40], [250, 176, 132]));
  make('gold_ingot', (t) => ingot(t, [246, 208, 60], [170, 120, 20], [255, 246, 160]));
  make('stick', (t) => { clear(t); handle(t, 3, 12, 10); });
  make('bowl', (t) => { clear(t); bowl(t, [134, 98, 54], null); });
  make('mushroom_stew', (t) => { clear(t); bowl(t, [134, 98, 54], [150, 104, 62]); t.set(6, 6, [214, 44, 40]); t.set(9, 7, [214, 44, 40]); t.set(5, 7, [200, 170, 120]); });
  make('clay_ball', (t) => lump(t, r, [164, 170, 186], [110, 114, 128]));
  make('brick', (t) => {
    clear(t);
    for (let y = 6; y <= 11; y++) for (let x = 2 + Math.max(0, 8 - y); x <= 13; x++) t.set(x, y, y <= 7 ? [190, 104, 80] : x >= 12 ? [110, 52, 38] : scale([156, 78, 58], 0.9 + r.next() * 0.15));
  });
  make('apple', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - 7.5, dy = y - 9;
      const d = Math.sqrt(dx * dx * 1.05 + dy * dy);
      if (d > 5.6 || (y === 4 && Math.abs(dx) < 1)) continue;
      const shade = d > 4.8 ? 0.55 : dx + dy < -3 ? 1.25 : 0.9 + r.next() * 0.1;
      t.set(x, y, scale([206, 28, 28], shade));
    }
    t.set(7, 3, [100, 70, 30]); t.set(7, 4, [100, 70, 30]); t.set(8, 2, [70, 150, 40]); t.set(9, 2, [70, 150, 40]); t.set(9, 1, [90, 170, 50]);
    t.set(5, 7, [255, 200, 200]);
  });
  make('shears', (t) => {
    clear(t);
    for (let i = 0; i < 7; i++) { t.set(7 + i, 8 - i, [220, 220, 220]); t.set(8 + i, 8 - i, [140, 140, 140]); t.set(8 + i, 9 - i, [200, 200, 200]); }
    const ring = (cx: number, cy: number) => {
      for (let a = 0; a < 12; a++) t.set(Math.round(cx + Math.cos(a * Math.PI / 6) * 2), Math.round(cy + Math.sin(a * Math.PI / 6) * 2), [60, 60, 60]);
    };
    ring(4, 10); ring(6, 12);
    t.set(7, 9, [90, 90, 90]);
  });
  for (const mat of ['wooden', 'stone', 'iron', 'golden', 'diamond'] as const) {
    for (const kind of ['pickaxe', 'axe', 'shovel', 'hoe', 'sword'] as const) make(`${mat}_${kind}`, (t) => toolSprite(t, kind, mat));
  }
  // First-person arm: a cloth sleeve over the upper rows, then skin with soft shading.
  make('player_arm', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const edge = x === 0 || x === S - 1 ? 0.9 : 1;
      if (y < 5) {
        const weave = (x + y) % 2 ? 1 : 0.94;
        t.set(x, y, scale([52, 96, 120], (y === 4 ? 0.72 : 1) * weave * edge * (0.96 + r.next() * 0.06)));
      } else {
        const g = 1 - (y - 5) * 0.012;
        t.set(x, y, scale([214, 162, 124], g * edge * (0.97 + r.next() * 0.04)));
      }
    }
  });
}

/** Pack all tiles into one RGBA buffer laid out as texture-array layers. */
export function buildTileArray(): Uint8Array {
  const tiles = paintTiles();
  const layer = S * S * 4;
  const data = new Uint8Array(layer * TILE_NAMES.length);
  TILE_NAMES.forEach((name, i) => {
    // WebGL's texture origin is bottom-left; flip rows so tiles appear upright.
    const src = tiles.get(name)!;
    for (let y = 0; y < S; y++) {
      data.set(src.subarray(y * S * 4, (y + 1) * S * 4), i * layer + (S - 1 - y) * S * 4);
    }
  });
  return data;
}

/**
 * Run a heat simulation for `n` frames and make it loop: the last `blend`
 * frames of the run are cross-faded into the first ones, so frame n-1 flows
 * into frame 0 without a jump.
 */
function loopingFrames(n: number, blend: number, warmup: number, step: () => Float32Array): Float32Array[] {
  for (let i = 0; i < warmup; i++) step();
  const run: Float32Array[] = [];
  for (let i = 0; i < n + blend; i++) run.push(step().slice());
  const out: Float32Array[] = [];
  for (let i = 0; i < n; i++) {
    if (i >= blend) { out.push(run[i]); continue; }
    const t = i / blend, a = run[n + i], b = run[i], f = new Float32Array(a.length);
    for (let k = 0; k < f.length; k++) f[k] = a[k] * (1 - t) + b[k] * t;
    out.push(f);
  }
  return out;
}

/**
 * Fire, lava, flint and particle sprites.
 *
 * Fire and lava are animated with the heat simulations Minecraft used before
 * textures became image files (FireTexture and LavaTexture): fire diffuses
 * heat upwards from a randomly flickering bottom row; lava churns a warped,
 * blurred heat field with drifting hot spots.
 */
function paintFx(make: Make, r: Random): void {
  // --- Fire: 16 wide, 20 tall (the bottom rows are the hidden heat source).
  const FH = 20;
  let cur = new Float32Array(S * FH), next = new Float32Array(S * FH);
  const fireStep = () => {
    for (let x = 0; x < S; x++) for (let y = 0; y < FH; y++) {
      let n = 18;
      let f = cur[x + ((y + 1) % FH) * S] * n;
      for (let i = x - 1; i <= x + 1; i++) for (let j = y; j <= y + 1; j++) {
        if (i >= 0 && j >= 0 && i < S && j < FH) f += cur[i + j * S];
        n++;
      }
      next[x + y * S] = f / (n * 1.06);
      if (y >= FH - 1) next[x + y * S] = r.next() * r.next() * r.next() * 4 + r.next() * 0.1 + 0.2;
    }
    const t = cur; cur = next; next = t;
    return cur;
  };
  const fire = loopingFrames(32, 8, 120, fireStep);
  fire.forEach((heat, k) => make(`fire_${k}`, (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const f = Math.min(1, heat[x + y * S] * 1.8);
      if (f < 0.5) continue;
      // Hot white-yellow at the core, orange, then deep red at the tips.
      const g = f * f * 255, b = f ** 10 * 255;
      t.set(x, y, [Math.min(255, f * 155 + 100), Math.min(255, g * 1.02), b]);
    }
  }));

  // --- Lava: a warped, blurred heat field fed by drifting hot spots.
  let soup = new Float32Array(S * S), pot = new Float32Array(S * S);
  const flame = new Float32Array(S * S), flameV = new Float32Array(S * S);
  const lavaStep = () => {
    for (let x = 0; x < S; x++) for (let y = 0; y < S; y++) {
      let f = 0;
      const ox = Math.trunc(Math.sin((y * Math.PI * 2) / S) * 1.2), oy = Math.trunc(Math.sin((x * Math.PI * 2) / S) * 1.2);
      for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) f += soup[((i + ox) & 15) + ((j + oy) & 15) * S];
      const k = x + y * S;
      pot[k] = f / 10 + (flame[(x & 15) + (y & 15) * S] + flame[((x + 1) & 15) + (y & 15) * S] + flame[((x + 1) & 15) + ((y + 1) & 15) * S] + flame[(x & 15) + ((y + 1) & 15) * S]) / 4 * 0.8;
      flame[k] += flameV[k] * 0.01;
      if (flame[k] < 0) flame[k] = 0;
      flameV[k] -= 0.06;
      if (r.next() < 0.005) flameV[k] = 1.5;
    }
    const t = soup; soup = pot; pot = t;
    return soup;
  };
  const lava = loopingFrames(32, 10, 200, lavaStep);
  lava.forEach((heat, k) => make(`lava_${k}`, (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const f = Math.max(0, Math.min(1, heat[x + y * S] * 2));
      t.set(x, y, [f * 100 + 155, f * f * 255, f ** 4 * 128]);
    }
  }));

  // --- Flint: a dark knapped shard; flint and steel: a C-shaped striker with the flint.
  const flintShard = (t: Tile, ox: number, oy: number, sc: number) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5 - ox) / sc, v = (y + 0.5 - oy) / sc;
      // A rounded, slightly lopsided wedge.
      const inside = v > -5.5 && v < 5 && Math.abs(u + v * 0.18) < 4.2 - Math.max(0, -v - 1) * 0.9 - Math.max(0, v - 2.5) * 0.8;
      if (!inside) continue;
      const facet = Math.sin(u * 1.7 + v * 0.9) > 0.3 ? 1.25 : Math.sin(u * 0.8 - v * 1.6) > 0.5 ? 0.82 : 1;
      const edge = u + v * 0.18 < -3 || v > 4 ? 0.6 : 1;
      t.set(x, y, scale([58, 58, 62], facet * edge));
    }
  };
  make('flint', (t) => { clear(t); flintShard(t, 8, 8.5, 1.15); t.set(7, 4, [130, 130, 136]); t.set(6, 6, [110, 110, 116]); });
  make('flint_and_steel', (t) => {
    clear(t);
    // The steel striker: a thick C opening to the lower right.
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - 6.5, dy = y + 0.5 - 6.5, d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      if (d > 2.4 && d < 5.4 && !(ang > -0.2 && ang < 1.9)) {
        const shade = dy < -1 ? [196, 196, 204] : dx < -1 ? [150, 150, 160] : [104, 104, 112];
        t.set(x, y, d > 4.6 ? scale(shade as RGB, 0.75) : (shade as RGB));
      }
    }
    flintShard(t, 11.5, 11.5, 0.62);
  });

  // Buckets: a steel pail seen a little from above, its opening an ellipse
  // showing the dark inside, water or glowing lava.
  const bucket = (t: Tile, fill: 'empty' | 'water' | 'lava' | 'milk') => {
    clear(t);
    const top = 4.5, bottom = 14, cx = 8;
    const halfAt = (y: number) => 6.2 - (y - top) * 0.22; // tapers towards the base
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const px = x + 0.5, py = y + 0.5;
      const rimRy = 2.1;
      const rimD = ((px - cx) / 6.2) ** 2 + ((py - top) / rimRy) ** 2;
      const inBody = py >= top && py <= bottom && Math.abs(px - cx) <= halfAt(py);
      const baseD = ((px - cx) / halfAt(bottom)) ** 2 + ((py - bottom) / 1.4) ** 2;
      if (rimD <= 1) {
        if (rimD > 0.62) {
          // The rolled rim: bright at the front, darker at the back.
          t.set(x, y, py > top ? [232, 232, 238] : [186, 186, 194]);
        } else if (fill === 'empty') {
          // Inside: shadowed at the back wall, lit lower front.
          t.set(x, y, scale([88, 88, 96], py < top - 0.3 ? 0.62 : 0.9));
        } else if (fill === 'water') {
          const hi = Math.sin(px * 1.3 + py * 2.1) > 0.75;
          t.set(x, y, hi ? [120, 168, 255] : scale([48, 92, 214], 0.9 + 0.12 * Math.sin(px * 0.9)));
        } else if (fill === 'milk') {
          // Creamy white with a soft sheen towards the front.
          const sheen = Math.sin(px * 0.9 + py * 1.6) > 0.7;
          t.set(x, y, sheen ? [255, 255, 255] : scale([236, 234, 226], py < top ? 0.9 : 1));
        } else {
          const hot = Math.sin(px * 1.1 - py * 1.7) > 0.4;
          t.set(x, y, hot ? [255, 208, 84] : scale([232, 104, 18], 0.92 + 0.1 * Math.sin(px * 1.4 + py)));
        }
        continue;
      }
      if (inBody || (py > bottom - 0.2 && baseD <= 1)) {
        // Cylinder lighting: highlight on the left third, shadow to the right.
        const u = (px - cx) / halfAt(Math.min(py, bottom));
        let k = 0.95 - u * 0.28 + (u > -0.75 && u < -0.45 ? 0.22 : 0);
        if (Math.abs(u) > 0.86) k *= 0.62; // silhouette edge
        if (py > bottom - 1) k *= 0.7; // the base turns away
        // Two pressed rings around the pail.
        if (Math.abs(py - 7.5) < 0.5 || Math.abs(py - 11.5) < 0.5) k *= 0.84;
        t.set(x, y, scale([172, 172, 180], k));
      }
    }
  };
  make('bucket', (t) => bucket(t, 'empty'));
  make('water_bucket', (t) => bucket(t, 'water'));
  make('lava_bucket', (t) => bucket(t, 'lava'));
  make('milk_bucket', (t) => bucket(t, 'milk'));
  make('tadpole_bucket', (t) => {
    // The water bucket with a tadpole looking over the rim.
    bucket(t, 'water');
    for (const [x, y] of [[6, 3], [7, 3], [8, 3], [9, 3], [5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [6, 5], [7, 5], [8, 5]] as const) t.set(x, y, scale([108, 82, 60], y === 3 ? 1.2 : 1));
    t.set(6, 4, [18, 14, 14]); t.set(8, 4, [18, 14, 14]);
    for (const [x, y] of [[10, 4], [11, 3], [12, 3], [12, 2]] as const) t.set(x, y, [136, 108, 82]);
  });

  // A fish head and back over the rim: [colour above, below, eye row].
  const inBucket = (t: Tile, back: RGB, side: RGB, belly: RGB, stripe: RGB | null): void => {
    bucket(t, 'water');
    const shape: [number, number, RGB][] = [[6, 1, back], [7, 1, back], [8, 1, back], [5, 2, back], [6, 2, back], [7, 2, side], [8, 2, back], [9, 2, back], [5, 3, side], [6, 3, side], [7, 3, side], [8, 3, side], [9, 3, back], [10, 3, back], [5, 4, belly], [6, 4, belly], [7, 4, side], [8, 4, side], [9, 4, side], [10, 4, back], [6, 5, belly], [7, 5, belly], [8, 5, side], [9, 5, side]];
    for (const [x, y, c] of shape) t.set(x, y, scale(stripe && (x === 7 || x === 10) ? stripe : c, 0.94 + r.next() * 0.1));
    t.set(6, 3, [14, 14, 18]);
    t.set(11, 2, scale(back, 0.8)); t.set(11, 3, scale(back, 0.7));
  };
  make('cod_bucket', (t) => inBucket(t, [142, 116, 76], [186, 160, 112], [226, 214, 184], null));
  make('salmon_bucket', (t) => inBucket(t, [96, 96, 66], [184, 62, 52], [214, 158, 136], null));
  make('tropical_fish_bucket', (t) => inBucket(t, [238, 112, 24], [248, 132, 36], [250, 160, 70], [246, 246, 246]));
  make('pufferfish_bucket', (t) => inBucket(t, [214, 146, 38], [242, 196, 66], [246, 240, 220], null));
  make('axolotl_bucket', (t) => {
    // A pink face with feathery gills looking over the rim.
    bucket(t, 'water');
    const skin: RGB = [250, 188, 214], gill: RGB = [214, 74, 122];
    for (let y = 1; y <= 4; y++) for (let x = 5; x <= 10; x++) if (!(y === 1 && (x === 5 || x === 10))) t.set(x, y, scale(skin, y === 1 ? 1.04 : y === 4 ? 0.9 : 1));
    for (const [x, y] of [[3, 1], [4, 2], [3, 3], [4, 4], [12, 1], [11, 2], [12, 3], [11, 4], [6, 0], [9, 0]] as const) t.set(x, y, scale(gill, 0.92 + r.next() * 0.16));
    t.set(6, 3, [22, 16, 24]); t.set(9, 3, [22, 16, 24]); t.set(7, 4, [206, 124, 158]); t.set(8, 4, [206, 124, 158]);
  });

  // --- Particles: smoke puffs (large to small), a flame lick and a lava ember.
  // Ragged, pixelly puffs with a lighter top-left (vanilla generic_0..7).
  for (let k = 0; k < 8; k++) make(`smoke_${k}`, (t) => {
    clear(t);
    const rad = 1 + k * 0.95;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - 8, dy = y + 0.5 - 8, d = Math.hypot(dx, dy);
      const edge = rad * (0.78 + 0.32 * r.next());
      if (d > edge) continue;
      // A few holes towards the rim break up the silhouette.
      if (k > 2 && d > rad * 0.55 && r.next() < 0.22) continue;
      const shade = 0.72 + 0.2 * Math.max(0, -(dx + dy) / (2 * rad + 1)) + (r.next() - 0.5) * 0.14;
      t.set(x, y, scale([255, 255, 255], Math.min(1, shade)));
    }
  });
  make('flame', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = (y + 0.5) / S; // 0 top .. 1 bottom
      const w = 5.2 * Math.sin(Math.PI * Math.min(1, v * 1.05)) * (0.35 + 0.65 * v);
      const d = Math.abs(x + 0.5 - 8);
      if (v < 0.08 || d > w) continue;
      const core = 1 - d / (w + 0.01);
      const heat = core * 0.7 + v * 0.45;
      t.set(x, y, heat > 0.85 ? [255, 250, 214] : heat > 0.6 ? [255, 214, 86] : heat > 0.4 ? [250, 150, 36] : [214, 84, 20]);
    }
  });
  make('lava_spark', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
      if (d > 6.5) continue;
      t.set(x, y, d < 2.5 ? [255, 236, 140] : d < 4.5 ? [255, 160, 40] : [210, 70, 16]);
    }
  });
}

/**
 * Torch and white bed. Bed tiles share one layout: the mattress occupies
 * rows 7..12 of side and end tiles (6 pixels, 3 to 9 above the floor),
 * wood below the bedding; top tiles have the head end at row 0.
 */
function paintBedsAndTorches(make: Make, r: Random): void {
  // --- Torch: a 2-texel stick (rows 8..15) under a glowing head (rows 6..7).
  make('torch', (t) => {
    clear(t);
    const stick: RGB[][] = [
      [[138, 104, 58], [104, 78, 44]], [[126, 95, 53], [96, 72, 40]], [[138, 104, 58], [104, 78, 44]], [[120, 90, 50], [92, 69, 38]],
      [[132, 99, 55], [100, 75, 42]], [[124, 93, 52], [94, 71, 40]], [[116, 87, 48], [88, 66, 37]], [[104, 78, 43], [80, 60, 33]],
    ];
    for (let k = 0; k < 8; k++) { t.set(7, 8 + k, stick[k][0]); t.set(8, 8 + k, stick[k][1]); }
    // The burning head: a hot core fading to orange where it meets the stick.
    t.set(7, 6, [255, 255, 214]); t.set(8, 6, [255, 236, 150]);
    t.set(7, 7, [255, 216, 96]); t.set(8, 7, [250, 172, 52]);
  });

  const wool: RGB = [236, 238, 238];
  const sheet: RGB = [224, 219, 204];
  const wood: RGB = [150, 116, 68];
  const n = (c: RGB, k: number) => scale(c, k * (0.97 + r.next() * 0.05));
  /** Blanket: woolly noise with faint quilting seams every 8 texels. */
  const blanket = (x: number, y: number): RGB => {
    const stitch = (x + 4) % 8 === 0 || (y + 4) % 8 === 0 ? 0.955 : 1;
    return n(wool, stitch);
  };
  // Top of the foot half: blanket, edges shaded where it drapes, a hem at the foot (rows 14..15).
  make('bed_foot_top', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let c = blanket(x, y);
      if (x === 0 || x === 15) c = scale(c, 0.86);
      if (y >= 14) c = scale(wool, y === 15 ? 0.84 : 0.92);
      t.set(x, y, c);
    }
  });
  // Top of the head half: a plump pillow on the cream sheet, then the turned-down blanket fold.
  make('bed_head_top', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let c: RGB;
      if (y < 7) {
        c = n(sheet, 1);
        const inPillow = x >= 2 && x <= 13 && y >= 1 && y <= 5;
        const corner = (x === 2 || x === 13) && (y === 1 || y === 5);
        if (inPillow && !corner) {
          // Rounded: a soft grey rim, bright in the middle, a dimple along the centre.
          const ex = Math.min(x - 2, 13 - x), ey = Math.min(y - 1, 5 - y);
          const rim = ex === 0 || ey === 0;
          c = n([253, 253, 251], rim ? 0.8 : ex === 1 || ey === 1 ? 0.95 : 1);
          if (y === 3 && x > 4 && x < 11) c = scale(c, 0.93);
        } else if ((y === 6 && x >= 2 && x <= 13) || (x === 14 && y >= 2 && y <= 5)) c = scale(c, 0.86); // pillow shadow
        else if (y === 6) c = scale(c, 0.93); // shade cast by the fold
      } else if (y <= 8) {
        // The fold: a bright band with a shaded lower lip.
        c = n(wool, y === 7 ? 1.04 : 0.9);
      } else {
        c = blanket(x, y);
      }
      if (x === 0 || x === 15) c = scale(c, 0.86);
      t.set(x, y, c);
    }
  });
  // Sides: the blanket drapes over rows 7..10 (towards the head the sheet shows), wooden frame on rows 11..12.
  const sideTile = (head: boolean) => (t: Tile) => {
    clear(t);
    for (let y = 7; y <= 12; y++) for (let x = 0; x < S; x++) {
      let c: RGB;
      if (y >= 11) c = n(wood, y === 12 ? 0.78 : (x % 5 === 0 ? 0.88 : 1));
      else if (head && x >= 10) c = n(sheet, y === 7 ? 1 : 0.94);
      else c = n(wool, y === 7 ? 1.02 : y === 10 ? 0.84 : 0.95);
      if (head && x === 9 && y < 11) c = scale(c, 0.85); // the blanket's edge
      t.set(x, y, c);
    }
  };
  make('bed_head_side', sideTile(true));
  make('bed_foot_side', sideTile(false));
  const endTile = (head: boolean) => (t: Tile) => {
    clear(t);
    for (let y = 7; y <= 12; y++) for (let x = 0; x < S; x++) {
      let c: RGB;
      if (y >= 11) c = n(wood, y === 12 ? 0.78 : 1);
      else if (head) c = n(sheet, y === 7 ? 1 : 0.93);
      else c = n(wool, y === 7 ? 1.02 : y === 10 ? 0.84 : 0.95);
      if (x === 0 || x === 15) c = scale(c, 0.88);
      t.set(x, y, c);
    }
  };
  make('bed_head_end', endTile(true));
  make('bed_foot_end', endTile(false));
  make('bed_bottom', (t) => planks(t, r, [134, 104, 62]));

  // Item icon: a three-quarter view of the bed, pillow to the left.
  make('white_bed', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      // Top surface: a parallelogram (rows 5..8), front face (rows 9..11), legs (rows 12..13).
      const sx = x - (8 - y) * 0.5; // shear for the receding top
      let c: RGB | null = null;
      if (y >= 5 && y <= 8 && sx >= 0.5 && sx <= 13.5) {
        const pillow = sx < 4.5;
        c = pillow ? [250, 250, 248] : blanket(x, y);
        if (pillow && (y === 5 || sx < 1.5)) c = scale(c, 0.9);
        if (!pillow && sx < 5.5) c = scale(wool, 1.03); // the fold
      } else if (y >= 9 && y <= 10 && x >= 1 && x <= 14) {
        c = x < 5 ? n(sheet, 0.88) : n(wool, y === 9 ? 0.9 : 0.8);
      } else if (y === 11 && x >= 1 && x <= 14) {
        c = n(wood, 0.92);
      } else if ((y === 12 || y === 13) && (x === 1 || x === 2 || x === 13 || x === 14)) {
        c = n(wood, y === 13 ? 0.7 : 0.82);
      }
      if (c) t.set(x, y, c);
    }
  });
}

/**
 * Saplings: a short trunk and a crown in each tree's own shape and colours
 * (not biome-tinted, like vanilla's sapling textures).
 */
function paintSaplings(make: Make, r: Random): void {
  const leafPx = (t: Tile, x: number, y: number, c: RGB, light: number) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    t.set(x, y, scale(c, light * (0.86 + r.next() * 0.22)));
  };
  /** A lumpy crown: overlapping discs, lit from the top left, darker at the rim. */
  const crown = (t: Tile, c: RGB, blobs: [number, number, number][], holes = 0.08) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let best = Infinity;
      for (const [bx, by, br] of blobs) best = Math.min(best, Math.hypot(x + 0.5 - bx, y + 0.5 - by) / br);
      if (best > 1) continue;
      if (best > 0.55 && r.next() < holes) continue;
      const lit = 1.12 - best * 0.3 - (y / S) * 0.25;
      leafPx(t, x, y, c, lit);
    }
  };
  const trunk = (t: Tile, c: RGB, from: number, x0 = 7, w = 2) => {
    for (let y = from; y < S; y++) for (let x = x0; x < x0 + w; x++) t.set(x, y, scale(c, (x === x0 ? 1.08 : 0.85) * (0.92 + r.next() * 0.12)));
  };
  make('oak_sapling', (t) => {
    clear(t);
    trunk(t, [110, 84, 50], 9);
    t.set(9, 11, [110, 84, 50]); t.set(10, 10, [110, 84, 50]); // a side twig
    crown(t, [70, 130, 38], [[8, 5.5, 4.2], [4.8, 8, 2.8], [11.2, 7.5, 3], [8, 9.4, 2.6]]);
  });
  make('birch_sapling', (t) => {
    clear(t);
    for (let y = 8; y < S; y++) for (let x = 7; x < 9; x++) t.set(x, y, y % 3 === 0 && x === 7 ? [44, 40, 36] : scale([222, 220, 208], 0.9 + r.next() * 0.12));
    crown(t, [112, 156, 62], [[8, 5, 3.6], [5.5, 7.5, 2.4], [10.6, 7, 2.6]]);
  });
  make('spruce_sapling', (t) => {
    clear(t);
    trunk(t, [78, 56, 34], 12);
    // Three tiers of drooping needles, narrowing to a point.
    const c: RGB = [46, 88, 52];
    for (let y = 1; y < 13; y++) {
      const tier = y < 5 ? (y - 1) / 4 : y < 9 ? (y - 5) / 4 : (y - 9) / 4;
      const base = y < 5 ? 2 : y < 9 ? 4 : 6;
      const half = 0.6 + tier * base;
      for (let x = 0; x < S; x++) {
        const d = Math.abs(x + 0.5 - 8);
        if (d > half) continue;
        leafPx(t, x, y, c, 1.1 - (d / (half + 0.5)) * 0.35 - tier * 0.15);
      }
    }
  });
  make('jungle_sapling', (t) => {
    clear(t);
    trunk(t, [92, 72, 34], 10);
    // Broad leaves fanning out and drooping at the tips.
    const c: RGB = [52, 138, 30];
    for (const [ang, len] of [[-2.6, 6.5], [-2.0, 6], [-1.57, 5.5], [-1.1, 6], [-0.5, 6.5]] as [number, number][]) {
      for (let k = 0; k <= len * 2; k++) {
        const s2 = k / 2;
        const x = 8 + Math.cos(ang) * s2, y = 9 + Math.sin(ang) * s2 + (s2 / len) ** 2 * 3;
        const w = s2 < 1 ? 0.6 : Math.sin((s2 / len) * Math.PI) * 1.6;
        for (let dx = -w; dx <= w; dx += 0.5) {
          const px = Math.floor(x - Math.sin(ang) * dx), py = Math.floor(y + Math.cos(ang) * dx);
          leafPx(t, px, py, c, dx > 0 ? 0.85 : 1.1);
        }
      }
    }
  });
  make('acacia_sapling', (t) => {
    clear(t);
    // A leaning trunk under a flat umbrella crown.
    const bark: RGB = [116, 104, 90];
    for (let y = 7; y < S; y++) { const x = 8 - Math.floor((S - y) / 4); t.set(x, y, bark); t.set(x + 1, y, scale(bark, 0.82)); }
    const c: RGB = [124, 140, 34];
    for (let y = 2; y < 8; y++) for (let x = 0; x < S; x++) {
      const dx = (x + 0.5 - 7.5) / 7, dy = (y + 0.5 - 4.5) / 2.8;
      if (dx * dx + dy * dy > 1 || (y === 2 && r.next() < 0.5)) continue;
      leafPx(t, x, y, c, 1.12 - (y - 2) * 0.07);
    }
  });
  make('dark_oak_sapling', (t) => {
    clear(t);
    trunk(t, [66, 46, 24], 10);
    crown(t, [40, 92, 26], [[8, 6, 4.6], [4.5, 8.5, 3], [11.5, 8.5, 3]], 0.03);
  });
}

/**
 * Farming: tilled soil with furrows (dry, and dark when watered), wheat in
 * eight stages from green shoots to golden ears, seeds, wheat and bread.
 */
function paintFarming(make: Make, r: Random): void {
  const soil = (t: Tile, wet: boolean) => {
    const base: RGB = wet ? [82, 54, 34] : [140, 101, 70];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      // Four furrows across the tile: a dark groove, then a lit ridge above it.
      const row = y % 4;
      let k = row === 3 ? 0.66 : row === 0 ? 1.12 : 1;
      k *= 0.9 + r.next() * 0.18;
      if (r.next() < 0.06) k *= 0.82; // clods
      // A slightly raised rim around the plot.
      if (x === 0 || y === 0) k *= 1.08;
      if (x === S - 1 || y === S - 1) k *= 0.86;
      t.set(x, y, scale(base, k));
    }
  };
  make('farmland', (t) => soil(t, false));
  make('farmland_moist', (t) => soil(t, true));

  // Stalk columns, each with its own lean and length factor (shared by every stage so growth looks continuous).
  const stalks = [[1, 0.8, 0.2], [3, 1, -0.15], [5, 0.9, 0.1], [7, 1.05, -0.05], [9, 0.95, 0.15], [11, 1, -0.2], [13, 0.85, 0.05], [15, 0.9, -0.1]];
  for (let stage = 0; stage <= 7; stage++) make(`wheat_stage${stage}`, (t) => {
    clear(t);
    const ripe = stage / 7;
    // Green shoots turn yellow-green and then gold as they ripen.
    const green: RGB = [64, 150, 34], gold: RGB = [205, 176, 66];
    const mix = Math.max(0, (stage - 3) / 4);
    const stem: RGB = [green[0] + (gold[0] - green[0]) * mix, green[1] + (gold[1] - green[1]) * mix, green[2] + (gold[2] - green[2]) * mix].map(Math.round) as RGB;
    const tall = 2 + stage * 1.85;
    for (const [sx, len, lean] of stalks) {
      const h = Math.max(1, Math.round(tall * len));
      for (let k = 0; k < h; k++) {
        const y = S - 1 - k;
        const x = Math.round(sx + lean * k * 0.35);
        if (x < 0 || x >= S || y < 0) continue;
        t.set(x, y, scale(stem, 0.78 + (k / h) * 0.32 + r.next() * 0.08));
        // Young plants have small leaves sticking out.
        if (stage < 5 && k % 3 === 1 && x + 1 < S) t.set(x + (k % 2 ? 1 : -1 + (x === 0 ? 2 : 0)), y, scale(stem, 0.9));
      }
      // Ears on top from stage 5: a plump head with grain shading.
      if (stage >= 5) {
        const ear = stage === 7 ? 4 : 3;
        const topX = Math.round(sx + lean * h * 0.35), topY = S - 1 - h;
        for (let k = 0; k < ear; k++) {
          const y = topY - k + 1;
          if (y < 0) continue;
          const c = scale(stage === 7 ? [222, 190, 82] : stem, k % 2 ? 0.86 : 1.08);
          if (topX >= 0 && topX < S) t.set(topX, y, c);
          if (stage === 7 && topX + 1 < S && k > 0 && k < ear - 1) t.set(topX + 1, y, scale(c, 0.8));
        }
        if (stage === 7 && topY - ear >= 0 && topX >= 0 && topX < S) t.set(topX, topY - ear + 1, [236, 214, 120]); // the awn tip
      }
    }
    void ripe;
  });

  make('wheat_seeds', (t) => {
    clear(t);
    for (const [cx, cy] of [[5, 6], [10, 4], [8, 9], [4, 11], [11, 11], [7, 13]]) {
      // A small oval seed, lit at its top left.
      for (const [dx, dy, k] of [[0, 0, 1.1], [1, 0, 0.95], [0, 1, 0.9], [1, 1, 0.72]] as [number, number, number][]) {
        t.set(cx + dx, cy + dy, scale([96, 152, 48], k * (0.92 + r.next() * 0.1)));
      }
      t.set(cx, cy - 1, [70, 112, 32]);
    }
  });

  make('wheat', (t) => {
    clear(t);
    // A sheaf of three stalks leaning to the upper right, with golden ears.
    for (const off of [-2, 0, 2]) {
      for (let k = 0; k < 13; k++) {
        const x = 3 + Math.floor(k * 0.62) + off, y = 15 - k;
        if (x < 0 || x >= S) continue;
        if (k < 7) t.set(x, y, scale([186, 156, 70], 0.85 + r.next() * 0.12));
        else {
          t.set(x, y, scale([224, 192, 84], k % 2 ? 0.84 : 1.06));
          if (x + 1 < S) t.set(x + 1, y, scale([206, 172, 72], 0.8));
        }
      }
    }
    // The twine around the middle.
    for (let x = 3; x <= 9; x++) t.set(x, 10, [132, 92, 44]);
  });

  make('bread', (t) => {
    clear(t);
    // A loaf seen from the side and slightly above, lying diagonally.
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5 - 8) * 0.71 + (y + 0.5 - 8) * 0.71, v = -(x + 0.5 - 8) * 0.71 + (y + 0.5 - 8) * 0.71;
      const d = (u / 7.4) ** 2 + (v / 3.6) ** 2;
      if (d > 1) continue;
      let c: RGB = [190, 120, 52];
      if (v < -0.8) c = scale([214, 152, 74], 1.05); // the risen top catches the light
      if (v > 2.2) c = scale([150, 88, 36], 0.9); // underside
      // Three diagonal score marks across the crust, pale inside.
      const score = Math.abs(((u + 9) % 4.2) - 2.1) < 0.45 && v < 0.6;
      if (score) c = [236, 206, 150];
      if (d > 0.8) c = scale(c, 0.8);
      t.set(x, y, scale(c, 0.94 + r.next() * 0.1));
    }
  });
}

/**
 * Mob drops: raw and cooked meats, leather, feathers, eggs, string, bones,
 * rotten flesh and spider eyes. Shapes come from signed-distance style tests
 * so the outlines are clean, then shading gives each a lit top-left edge and
 * a dark rim, like the other item sprites.
 */
function paintCombatParticles(make: Make, r: Random): void {
  // Crit: a four-pointed spark, bright at the centre (white, tinted per particle).
  make('crit', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = Math.abs(x + 0.5 - 8), dy = Math.abs(y + 0.5 - 8);
      const star = Math.min(dx, dy) < 1.2 && Math.max(dx, dy) < 6.5 - Math.min(dx, dy) * 2;
      const core = dx + dy < 3.2;
      if (!star && !core) continue;
      const v = core ? 255 : 255 - Math.max(dx, dy) * 14;
      t.set(x, y, [v, v, v * 0.92]);
    }
  });
  // Sweep: a crescent slash that thins and fades out over 4 frames.
  for (let k = 0; k < 4; k++) make(`sweep_${k}`, (t) => {
    clear(t);
    const outer = 7.6, inner = 5.2 + k * 0.55;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - 8, dy = y + 0.5 - 11;
      const d = Math.hypot(dx, dy);
      if (dy > 0.5 || d > outer || d < inner) continue;
      // Taper towards the tips; the leading edge is brightest.
      const tip = Math.abs(dx) / outer;
      if (tip > 0.97 - k * 0.12) continue;
      const lead = (d - inner) / (outer - inner);
      const v = 160 + 95 * lead * (1 - k * 0.18);
      if (r.next() < k * 0.12) continue;
      t.set(x, y, [v, v, v]);
    }
  });
  // Effect swirl (potion effects, tipped arrows): a little vortex of two curling arms around a
  // bright glint, drawn white and tinted per particle. effect_7 is the full swirl; the frames
  // shrink and lose their arms down to a single spark at effect_0.
  for (let k = 0; k < 8; k++) make(`effect_${k}`, (t) => {
    clear(t);
    const R = 1.6 + k * 0.72;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - 8, dy = y + 0.5 - 8, d = Math.hypot(dx, dy);
      if (d > R + 0.5) continue;
      const a = Math.atan2(dy, dx);
      // Two arms on a spiral: angle advances with radius.
      const phase = (((a - d * 0.85) % Math.PI) + Math.PI) % Math.PI;
      const arm = k >= 2 && d > 1.2 && Math.min(phase, Math.PI - phase) < 0.55 - d * 0.03;
      const core = d < 1.25 + k * 0.08;
      if (!arm && !core) continue;
      const v = core ? 255 : Math.round(250 - (d / (R + 0.5)) * 70);
      t.set(x, y, [v, v, v]);
    }
  });
  // Damage indicator: a small dark-red heart.
  make('damage', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5 - 8) / 5, v = (8 - (y + 0.5)) / 5 + 0.2;
      const heart = (u * u + v * v - 1) ** 3 - u * u * v * v * v;
      if (heart > 0) continue;
      const shine = u < -0.2 && v > 0.3;
      t.set(x, y, shine ? [210, 70, 70] : heart > -0.08 ? [70, 10, 10] : [140, 20, 24]);
    }
  });
  // Growth sparkle (bone meal): a small four-pointed star, white tinted green per particle.
  make('happy', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = Math.abs(x + 0.5 - 8), dy = Math.abs(y + 0.5 - 8);
      const arm = Math.min(dx, dy) < 1 && Math.max(dx, dy) < 5.5;
      const core = Math.max(dx, dy) < 2;
      if (!arm && !core) continue;
      const v = core ? 255 : 230 - Math.max(dx, dy) * 18;
      t.set(x, y, [v, v, v]);
    }
  });
}

function paintMobDrops(make: Make, r: Random): void {
  /** Fill a shape: `inside(x, y)` gives a distance-like value (< 0 inside, around -1 at the rim). */
  const shape = (t: Tile, inside: (x: number, y: number) => number, colour: (x: number, y: number, edge: number) => RGB, outline: RGB | null = null) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = inside(x + 0.5, y + 0.5);
      if (d >= 0) continue;
      t.set(x, y, colour(x, y, d));
    }
    if (outline) {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        if (t.alpha(x, y)) continue;
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < S && y + dy < S && t.alpha(x + dx, y + dy) && inside(x + dx + 0.5, y + dy + 0.5) < 0);
        if (near) t.set(x, y, outline);
      }
    }
  };
  /** Light from the top left: brighter there, darker at the bottom right and the rim. */
  const lit = (x: number, y: number, edge: number, k = 0.22) => {
    const dir = ((S - x) + (S - y)) / (2 * S) - 0.5;
    return (1 + dir * k * 2) * (edge > -1.1 ? 0.78 : 1) * (0.95 + r.next() * 0.1);
  };
  const ellipse = (cx: number, cy: number, rx: number, ry: number, rot = 0) => (x: number, y: number) => {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const dx = x - cx, dy = y - cy;
    const u = (dx * c + dy * sn) / rx, v = (-dx * sn + dy * c) / ry;
    return (Math.sqrt(u * u + v * v) - 1) * Math.min(rx, ry);
  };

  // A chop: a rounded slab of meat with a fat rim and a bone end.
  const chop = (t: Tile, meat: RGB, fat: RGB, cooked: boolean) => {
    const body = ellipse(7.5, 8.5, 6.2, 4.6, -0.55);
    shape(t, body, (x, y, e) => {
      const rim = e > -1.6;
      const base = rim ? fat : meat;
      let c = scale(base, lit(x, y, e));
      // Marbling of fat through the meat (raw) or grill lines (cooked).
      if (!rim && !cooked && r.next() < 0.12) c = mixc(c, fat, 0.55);
      if (!rim && cooked && (x + y) % 5 === 0) c = scale(c, 0.68);
      return c;
    }, scale(meat, 0.42));
    // The bone poking out of the narrow end.
    for (let i = 0; i < 3; i++) { t.set(12 + i, 3 - i, [236, 228, 208]); t.set(13 + i, 3 - i, [196, 186, 162]); }
    t.set(15, 0, [236, 228, 208]); t.set(14, 0, [236, 228, 208]);
  };
  make('porkchop', (t) => chop(t, [232, 128, 124], [250, 214, 206], false));
  make('cooked_porkchop', (t) => chop(t, [176, 104, 62], [222, 174, 120], true));
  // Beef: a thick steak cut with an off-centre fat streak.
  const steak = (t: Tile, meat: RGB, fat: RGB, cooked: boolean) => {
    const body = (x: number, y: number) => Math.min(ellipse(8, 8.5, 6.6, 5, 0.35)(x, y), ellipse(5.5, 10.5, 3.5, 3, 0)(x, y));
    shape(t, body, (x, y, e) => {
      let c = scale(meat, lit(x, y, e));
      const streak = Math.abs((x - 4) * 0.6 - (y - 6)) < 0.8 && x > 3 && x < 11;
      if (streak) c = scale(fat, lit(x, y, e));
      else if (!cooked && r.next() < 0.1) c = mixc(c, fat, 0.4);
      if (cooked && (x * 2 + y) % 6 === 0) c = scale(c, 0.65);
      return c;
    }, scale(meat, 0.4));
  };
  make('beef', (t) => steak(t, [200, 52, 52], [244, 206, 196], false));
  make('cooked_beef', (t) => steak(t, [120, 66, 36], [196, 150, 100], true));
  // Mutton: a curved cut with a thick fat cap along the top.
  const mutton = (t: Tile, meat: RGB, fat: RGB, cooked: boolean) => {
    shape(t, ellipse(8, 9, 6.4, 4.4, -0.2), (x, y, e) => {
      const cap = y < 7 - x * 0.12 + 1;
      let c = scale(cap ? fat : meat, lit(x, y, e));
      if (!cap && !cooked && r.next() < 0.14) c = mixc(c, fat, 0.5);
      if (cooked && (x + 2 * y) % 5 === 0) c = scale(c, 0.7);
      return c;
    }, scale(meat, 0.42));
  };
  make('mutton', (t) => mutton(t, [214, 70, 70], [238, 228, 214], false));
  make('cooked_mutton', (t) => mutton(t, [140, 74, 40], [210, 170, 120], true));
  // Chicken: a drumstick-shaped body and a knobbly leg.
  const chicken = (t: Tile, skin: RGB, cooked: boolean) => {
    const body = (x: number, y: number) => Math.min(ellipse(7, 7.5, 5.6, 4.6, 0.25)(x, y), ellipse(11.5, 12, 1.4, 2.6, -0.7)(x, y));
    shape(t, body, (x, y, e) => {
      let c = scale(skin, lit(x, y, e, 0.3));
      if (!cooked && r.next() < 0.18) c = scale(c, 0.9); // goose bumps
      if (cooked && r.next() < 0.2) c = scale(c, 1.1);
      return c;
    }, scale(skin, 0.45));
    t.set(13, 14, [236, 226, 204]); t.set(14, 14, [236, 226, 204]); t.set(13, 15, [200, 188, 166]); t.set(14, 13, [236, 226, 204]);
  };
  make('chicken', (t) => chicken(t, [246, 206, 182], false));
  make('cooked_chicken', (t) => chicken(t, [208, 142, 70], true));
  // Rotten flesh: a ragged grey-green strip with dark rot spots.
  make('rotten_flesh', (t) => {
    const strip = (x: number, y: number) => {
      const wob = Math.sin(x * 1.7) * 0.9 + Math.sin(x * 0.6 + 1) * 0.7;
      return Math.max(Math.abs(y - 8 - (x - 8) * 0.35 - wob) - 3.2, Math.abs(x - 8) - 6.4);
    };
    shape(t, strip, (x, y, e) => {
      const c = r.next() < 0.18 ? [92, 64, 48] as RGB : r.next() < 0.3 ? [168, 102, 84] as RGB : [124, 126, 82] as RGB;
      return scale(c, lit(x, y, e));
    }, [52, 44, 30]);
  });
  // Spider eye: a glossy red bead with dark pupils.
  make('spider_eye', (t) => {
    shape(t, ellipse(8, 8.5, 5, 5.2), (x, y, e) => {
      const spec = (x - 6) ** 2 + (y - 6) ** 2 < 2.2;
      if (spec) return [255, 190, 190];
      return scale([170, 24, 44], lit(x, y, e, 0.35));
    }, [70, 10, 20]);
    for (const [x, y] of [[8, 9], [10, 8], [7, 11]]) t.set(x, y, [40, 4, 12]);
  });
  // Leather: a stretched hide with notched edges.
  make('leather', (t) => {
    const hide = (x: number, y: number) => {
      const notch = Math.sin(x * 1.9) * 0.6 + Math.cos(y * 2.1) * 0.6;
      return Math.max(Math.abs(x - 8) - 5.6 - notch * 0.5, Math.abs(y - 8) - 5.2 - notch * 0.5) + (Math.abs(x - 8) + Math.abs(y - 8) > 9.5 ? 2 : 0);
    };
    shape(t, hide, (x, y, e) => scale([156, 92, 50], lit(x, y, e) * (r.next() < 0.15 ? 0.86 : 1)), [84, 46, 22]);
  });
  // Feather: a white vane along a curved quill.
  make('feather', (t) => {
    clear(t);
    for (let i = 0; i < 13; i++) {
      const x = 3 + i * 0.78, y = 13 - i * 0.95;
      const qx = Math.round(x), qy = Math.round(y);
      const half = i < 2 ? 0 : Math.min(2.4, (13 - i) * 0.32 + 0.6);
      for (let k = -Math.ceil(half); k <= Math.ceil(half); k++) {
        if (Math.abs(k) > half) continue;
        const px = qx + k, py = qy + k; // the vane spreads across the quill
        t.set(px, py - k * 2, k < 0 ? [250, 250, 250] : [214, 214, 222]);
      }
      t.set(qx, qy, [150, 150, 158]);
    }
    t.set(2, 14, [120, 120, 126]);
  });
  // Egg: a speckled cream oval.
  make('egg', (t) => {
    shape(t, (x, y) => ellipse(8, y < 9 ? 8.6 : 9, 4.4, y < 9 ? 5.6 : 5)(x, y), (x, y, e) => {
      let c = scale([232, 218, 176], lit(x, y, e, 0.3));
      if (r.next() < 0.08) c = scale(c, 0.86);
      if ((x - 6.5) ** 2 + (y - 6) ** 2 < 1.6) c = [255, 250, 232];
      return c;
    }, [140, 124, 92]);
  });
  // String: a loose loop of thread.
  make('string', (t) => {
    clear(t);
    for (let a = 0; a < 80; a++) {
      const u = a / 80 * Math.PI * 2.6;
      const x = 8 + Math.cos(u) * (4.5 - u * 0.4) + u * 0.6 - 2;
      const y = 8 + Math.sin(u) * (4 - u * 0.3);
      t.set(Math.round(x), Math.round(y), a % 7 === 0 ? [180, 180, 186] : [236, 236, 240]);
    }
  });
  // Arrow: flint head at the top right, a pale shaft, white fletching at the bottom left.
  const arrowAt = (t: Tile, ox: number, oy: number, len: number) => {
    for (let i = 0; i < len; i++) {
      const x = ox + i, y = oy - i;
      if (i < 3) {
        // Fletching: feather vanes either side of the shaft.
        t.set(x, y, [120, 92, 60]);
        t.set(x - 1, y, [236, 236, 232]); t.set(x, y + 1, [206, 206, 212]);
        if (i < 2) { t.set(x - 1, y - 1 + 0, [250, 250, 248]); t.set(x + 1, y + 1, [190, 190, 198]); }
      } else if (i >= len - 3) {
        // Knapped flint head.
        t.set(x, y, i === len - 1 ? [150, 150, 158] : [82, 82, 92]);
        if (i === len - 3) { t.set(x - 1, y - 1, [104, 104, 114]); t.set(x + 1, y + 1, [58, 58, 66]); }
      } else {
        t.set(x, y, [178, 140, 92]);
        t.set(x + 1, y + 1 > oy ? y : y + 1, [134, 102, 64]);
      }
    }
  };
  make('arrow', (t) => { clear(t); arrowAt(t, 2, 13, 12); });
  // Bow: a curved stave from top left to bottom right, bulging up and right, with its string.
  // The pulling stages draw the string back towards the bottom left with an arrow nocked.
  const flip = (t: Tile) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S / 2; x++) for (let k = 0; k < 4; k++) {
      const i = (y * S + x) * 4 + k, j = (y * S + S - 1 - x) * 4 + k, v = t.data[i];
      t.data[i] = t.data[j]; t.data[j] = v;
    }
  };
  const bow = (t: Tile, pull: number) => {
    clear(t);
    for (let i = 0; i <= 40; i++) {
      const s = i / 40;
      const bx = 1.5 + s * 12, by = 1.5 + s * 12;
      const bulge = Math.sin(s * Math.PI) * (4.2 - pull * 0.5);
      const x = Math.round(bx + bulge * 0.7071), y = Math.round(by - bulge * 0.7071);
      const grip = Math.abs(s - 0.5) < 0.1;
      t.set(x, y, grip ? [92, 64, 44] : s < 0.08 || s > 0.92 ? [176, 168, 156] : [150, 104, 60]);
      if (!grip && s > 0.08 && s < 0.92) t.set(x - 1, y, [112, 78, 46]);
    }
    // String: straight at rest, pulled to a point when drawn.
    const nx = 7.5 - pull * 1.6, ny = 7.5 + pull * 1.6;
    for (let i = 0; i <= 24; i++) {
      const s = i / 24;
      const [ax, ay] = s < 0.5 ? [1.5, 1.5] : [13.5, 13.5];
      const k = s < 0.5 ? s * 2 : (1 - s) * 2;
      t.set(Math.round(ax + (nx - ax) * k), Math.round(ay + (ny - ay) * k), [226, 224, 216]);
    }
    if (pull > 0) arrowAt(t, Math.round(nx) - 1, Math.round(ny) + 1, 9 + pull);
    // Turned to face the top left, as vanilla's does: its display transforms point that corner away from whoever holds it.
    flip(t);
  };
  make('bow', (t) => bow(t, 0));
  // Armor pieces in every material (shapes and colours in armorShapes.ts).
  for (const material of ['leather', 'chainmail', 'iron', 'golden', 'diamond'] as const) {
    for (const [slot, piece] of [['head', 'helmet'], ['chest', 'chestplate'], ['legs', 'leggings'], ['feet', 'boots']] as const) {
      make(`${material}_${piece}`, (t) => {
        clear(t);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const c = armorPixel(slot, material, x, y);
          if (c) t.set(x, y, c);
        }
      });
    }
  }
  /**
   * Crossbow, lying across the picture with its front at the top left: a dark
   * walnut stock, a lighter prod (the bow part) bent back over it, an iron
   * stirrup in front and a string that travels down the stock as it is drawn.
   */
  const crossbow = (t: Tile, nock: number, loaded = false) => {
    clear(t);
    const px = (x: number, y: number, c: RGB) => { if (x >= 0 && y >= 0 && x < S && y < S) t.set(x, y, c); };
    // Stirrup.
    for (const [x, y, k] of [[1, 2, 1.1], [2, 1, 1.25], [3, 1, 1.05], [1, 3, 0.9], [2, 4, 0.72], [4, 2, 0.75]] as const) px(x, y, scale([158, 160, 170], k));
    // Stock: three pixels thick, lit along its upper edge, wider at the butt.
    for (let i = 4; i <= 14; i++) {
      px(i, i, i % 3 === 0 ? [92, 56, 30] : [104, 65, 36]);
      px(i + 1, i, [134, 88, 50]);
      px(i, i + 1, [66, 39, 21]);
      if (i >= 6) { px(i + 2, i, i % 2 ? [122, 78, 44] : [112, 70, 38]); px(i, i + 2, [48, 27, 15]); }
    }
    // The groove the arrow lies in, and an iron band behind the prod.
    for (let i = 6; i <= 11; i++) px(i, i, [58, 34, 19]);
    for (const [x, y, k] of [[6, 4, 1.15], [5, 5, 1], [4, 6, 0.78]] as const) px(x, y, scale([150, 152, 162], k));
    // Prod: from the top right round the front of the stock to the bottom left.
    const upper: [number, number][] = [[13, 1], [12, 1], [11, 2], [10, 2], [9, 2], [8, 3], [7, 3], [6, 3], [5, 4], [4, 4]];
    for (const [x, y] of upper) {
      px(x, y, [178, 118, 62]); px(x, y + 1, [120, 74, 38]);
      px(y, x, [156, 100, 52]); px(y + 1, x, [104, 63, 32]);
    }
    px(14, 1, [214, 196, 160]); px(13, 0, [214, 196, 160]); px(1, 14, [186, 168, 134]); px(0, 13, [186, 168, 134]);
    // String: from tip to tip through the nock.
    const line = (x0: number, y0: number, x1: number, y1: number, c: RGB) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= n; i++) px(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c);
    };
    line(13, 2, nock + 1, nock, [226, 224, 216]);
    line(2, 13, nock, nock + 1, [198, 196, 190]);
    px(nock, nock, [240, 238, 232]);
    if (loaded) {
      // The arrow in its groove: flint in front, white vanes against the string.
      for (let i = 3; i < nock; i++) { px(i, i, [196, 156, 104]); if (i > 3) px(i + 1, i, [160, 122, 78]); }
      px(1, 1, [210, 212, 220]); px(2, 2, [150, 152, 162]); px(2, 1, [178, 180, 190]); px(1, 2, [116, 118, 128]);
      px(nock - 1, nock - 2, [246, 246, 242]); px(nock - 2, nock - 1, [212, 212, 216]); px(nock - 1, nock - 1, [230, 230, 228]);
    }
  };
  make('crossbow', (t) => crossbow(t, 7));
  make('crossbow_pulling_0', (t) => crossbow(t, 8));
  make('crossbow_pulling_1', (t) => crossbow(t, 10));
  make('crossbow_pulling_2', (t) => crossbow(t, 11));
  make('crossbow_arrow', (t) => crossbow(t, 11, true));
  // Tripwire hook: an iron ring on a wooden peg.
  make('tripwire_hook', (t) => {
    clear(t);
    for (let y = 2; y <= 7; y++) for (let x = 5; x <= 10; x++) {
      const rim = x === 5 || x === 10 || y === 2 || y === 7, corner = (x === 5 || x === 10) && (y === 2 || y === 7);
      if (!corner && (rim || x === 6 || x === 9 || y === 3 || y === 6) && !((x === 7 || x === 8) && (y === 4 || y === 5))) t.set(x, y, scale([152, 154, 164], y === 2 || x === 5 ? 1.28 : y === 7 || x === 10 ? 0.66 : 1));
    }
    for (let y = 8; y <= 14; y++) { t.set(7, y, scale([176, 132, 80], y === 8 ? 0.7 : 1.05)); t.set(8, y, scale([134, 96, 54], y === 14 ? 0.8 : 1)); }
    t.set(6, 14, [104, 72, 40]); t.set(9, 14, [84, 56, 30]);
  });
  // Snowball: packed snow with soft blue shade and a few crumbs of light.
  make('snowball', (t) => {
    shape(t, ellipse(8, 8, 5.8, 5.6), (x, y, e) => {
      const k = lit(x, y, e, 0.2), v = Math.min(1, Math.max(0, (k - 0.86) / 0.22));
      let c: RGB = [186 + v * 66, 212 + v * 42, 230 + v * 24];
      if (r.next() < 0.16) c = scale(c, 0.93);
      if ((x - 5.8) ** 2 + (y - 5.4) ** 2 < 2.4) c = [255, 255, 255];
      return c;
    }, [142, 176, 200]);
  });
  make('bow_pulling_0', (t) => bow(t, 1));
  make('bow_pulling_1', (t) => bow(t, 2));
  make('bow_pulling_2', (t) => bow(t, 3));
  // Bone: a shaft with knobbed ends, on the diagonal.
  // Bone meal: a little heap of white powder with a few loose grains.
  make('bone_meal', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const px = x + 0.5 - 8, py = y + 0.5;
      const top = 7 + Math.abs(px) * 0.55 + Math.sin(px * 1.7) * 0.5;
      if (Math.abs(px) > 6.5 || py < top || py > 13.5) continue;
      const k = 1.02 - (px + 6) * 0.025 - (py - top) * 0.02 + (r.next() - 0.5) * 0.12;
      const edge = py > 12.8 || Math.abs(px) > 5.8 || py < top + 0.8;
      t.set(x, y, scale(edge ? [196, 194, 184] : [242, 240, 232], k));
    }
    for (const [x, y] of [[2, 12], [13, 13], [12, 5], [4, 6], [9, 4]]) t.set(x, y, [228, 226, 216]);
  });
  make('bone', (t) => {
    clear(t);
    for (let i = 3; i <= 12; i++) { t.set(i, 15 - i, [236, 230, 212]); t.set(i + 1, 15 - i, [196, 188, 166]); }
    for (const [cx, cy] of [[3, 12], [12, 3]]) {
      for (const [dx, dy] of [[-1, 0], [0, -1], [1, 1], [-1, -1], [0, 1], [1, 0]]) t.set(cx + dx, cy + dy, [244, 238, 222]);
      t.set(cx + 1, cy + 1, [190, 182, 160]);
    }
  });
}

/** Vanilla-like dye swatches: the colour each dye, wool and dyed sheep uses (original values). */
export const DYE_RGB: Record<string, RGB> = {
  white: [236, 238, 238], orange: [240, 118, 20], magenta: [190, 68, 180], light_blue: [58, 176, 218],
  yellow: [248, 198, 40], lime: [112, 186, 26], pink: [238, 144, 174], gray: [66, 72, 76],
  light_gray: [146, 146, 138], cyan: [22, 138, 146], purple: [122, 42, 172], blue: [52, 58, 160],
  brown: [118, 76, 44], green: [86, 110, 28], red: [162, 38, 34], black: [30, 30, 36],
};

/**
 * Stage 5 tiles: carrot and potato crops and items, the sixteen dyes and
 * wools, wooden doors and spawn eggs. Painted in the same style as the rest:
 * a lit top-left, a darker rim and a little noise.
 */
function paintStage5(make: Make, r: Random): void {
  // Bad temper: a dark little thundercloud with a bolt under it.
  make('angry', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const puff = [[5, 7, 3.4], [10.6, 7.2, 3.2], [8, 5, 3.4], [8, 8, 3]].some(([a, b, c]) => (x + 0.5 - a) ** 2 + (y + 0.5 - b) ** 2 < c * c);
      if (puff) { const k = y < 4 ? 1.3 : y > 8 ? 0.6 : 1 - (y - 5) * 0.06; t.set(x, y, [78 * k, 74 * k, 86 * k]); }
    }
    for (const [x, y] of [[9, 10], [8, 11], [9, 11], [7, 12], [8, 12], [9, 12], [8, 13], [7, 14]]) t.set(x, y, [252, 214, 84]);
  });
  // Love heart particle: a plump red heart with a dark rim and a bright shine, top left.
  make('heart', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5 - 8) / 6.2, v = (8.6 - (y + 0.5)) / 6.2;
      const h = (u * u + v * v - 1) ** 3 - u * u * v * v * v;
      if (h > 0) continue;
      const rim = h > -0.05;
      const shine = (u + 0.45) ** 2 + (v - 0.45) ** 2 < 0.05;
      const k = 1.08 - (v + 1) * 0.06 - u * 0.05;
      t.set(x, y, rim ? [96, 8, 20] : shine ? [255, 196, 206] : [Math.min(255, 232 * k), 36 * k, 58 * k]);
    }
  });
  const lit = (x: number, y: number, k = 0.22) => 1 + (((S - x) + (S - y)) / (2 * S) - 0.5) * k * 2;
  /** Fill where `inside` < 0, outline the rim in `outline`. */
  const blob = (t: Tile, inside: (x: number, y: number) => number, colour: (x: number, y: number, d: number) => RGB, outline: RGB | null) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = inside(x + 0.5, y + 0.5);
      if (d < 0) t.set(x, y, colour(x, y, d));
    }
    if (!outline) return;
    const fill = new Set<number>();
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (t.alpha(x, y)) fill.add(y * S + x);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (fill.has(y * S + x)) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => fill.has((y + dy) * S + x + dx) && x + dx >= 0 && x + dx < S)) t.set(x, y, outline);
    }
  };
  const ellipse = (cx: number, cy: number, rx: number, ry: number, rot = 0) => (x: number, y: number) => {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const dx = x - cx, dy = y - cy;
    const u = (dx * c + dy * sn) / rx, v = (-dx * sn + dy * c) / ry;
    return (Math.sqrt(u * u + v * v) - 1) * Math.min(rx, ry);
  };

  // --- Crops: four growth stages each -----------------------------------------
  const leafGreen: RGB = [58, 142, 38];
  for (let stage = 0; stage < 4; stage++) {
    make(`carrots_stage${stage}`, (t) => {
      clear(t);
      // Feathery tops in tufts that grow taller with each stage.
      const tufts = [3, 6, 10, 13];
      const h = 3 + stage * 3;
      for (const tx of tufts) {
        for (let k = 0; k < h; k++) {
          const y = S - 1 - k;
          const sway = Math.round(Math.sin((k + tx) * 0.9) * (k / h) * 1.5);
          const c = scale(leafGreen, 0.75 + (k / h) * 0.4 + r.next() * 0.1);
          t.set(tx + sway, y, c);
          if (k > 1 && k % 2 === 0) { t.set(tx + sway - 1, y, scale(c, 0.85)); t.set(tx + sway + 1, y - 1, scale(c, 0.9)); }
        }
      }
      // Ripe: the orange shoulders of the roots peek out of the soil.
      if (stage === 3) for (const tx of tufts) { t.set(tx - 1, 15, [236, 128, 30]); t.set(tx, 15, [250, 150, 40]); t.set(tx + 1, 15, [206, 104, 22]); }
    });
    make(`potatoes_stage${stage}`, (t) => {
      clear(t);
      // Bushy leaves: rounded leaflets on short stems.
      const plants = [[3, 0], [8, 1], [12, 0]];
      const h = 3 + stage * 2.5;
      for (const [px, off] of plants) {
        for (let k = 0; k < h; k++) t.set(px + (k % 3 === 2 ? 1 : 0), S - 1 - k - off, scale([52, 118, 34], 0.8 + r.next() * 0.15));
        const top = S - 1 - Math.round(h) - off;
        for (let dy = -1; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dy * dy > 5 || r.next() < 0.15) continue;
          t.set(px + dx, top + dy, scale([74, 150, 46], lit(px + dx, top + dy, 0.4) * (0.85 + r.next() * 0.15)));
        }
        // Small white flowers on the grown plant.
        if (stage === 3) t.set(px, top - 2, [236, 232, 214]);
      }
      if (stage === 3) for (const [x, c] of [[2, [196, 158, 92]], [9, [210, 170, 100]], [13, [186, 148, 84]]] as [number, RGB][]) { t.set(x, 15, c); t.set(x + 1, 15, scale(c, 0.85)); }
    });
  }
  make('carrot', (t) => {
    blob(t, (x, y) => {
      // A tapering root on the diagonal: wide at the top right, pointed at the bottom left.
      const u = (x - 3) * 0.71 + (13 - y) * 0.71, v = -(x - 3) * 0.71 + (13 - y) * 0.71;
      if (u < 0 || u > 11) return 1;
      return Math.abs(v) - (0.4 + u * 0.22);
    }, (x, y) => {
      const ring = ((x + y) % 4 === 0) ? 0.84 : 1;
      return scale([238, 128, 30], lit(x, y, 0.3) * ring * (0.95 + r.next() * 0.08));
    }, [120, 56, 10]);
    // The green top.
    for (const [x, y, k] of [[11, 4, 1], [12, 3, 1.1], [13, 2, 1.2], [12, 1, 1], [14, 3, 0.9], [13, 4, 0.85], [11, 2, 1.05], [10, 3, 0.95]] as [number, number, number][]) {
      t.set(x, y, scale([70, 160, 44], k));
    }
  });
  make('potato', (t) => blob(t, ellipse(8, 9, 5.6, 4.2, -0.4), (x, y) => {
    let c = scale([206, 166, 98], lit(x, y, 0.3) * (0.94 + r.next() * 0.08));
    if (r.next() < 0.07) c = [140, 108, 60]; // eyes
    return c;
  }, [104, 78, 40]));
  make('baked_potato', (t) => blob(t, ellipse(8, 9, 5.8, 4.4, -0.4), (x, y) => {
    let c = scale([214, 160, 72], lit(x, y, 0.35) * (0.94 + r.next() * 0.08));
    // A split top with soft yellow inside.
    if (Math.abs((x - 8) * 0.4 + (y - 8)) < 0.9 && Math.abs(x - 8) < 3.5) c = [250, 226, 140];
    return c;
  }, [112, 72, 28]));
  make('poisonous_potato', (t) => blob(t, ellipse(8, 9, 5.4, 4, -0.4), (x, y) => {
    let c = scale([176, 180, 86], lit(x, y, 0.3) * (0.94 + r.next() * 0.08));
    if (r.next() < 0.1) c = [116, 138, 50];
    return c;
  }, [78, 86, 30]));

  // --- Dyes: a heap of pigment powder in its colour ----------------------------
  for (const [name, rgb] of Object.entries(DYE_RGB)) {
    make(`${name}_dye`, (t) => {
      clear(t);
      const dark = scale(rgb, 0.55);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const px = x + 0.5 - 8, py = y + 0.5;
        const top = 5.5 + Math.abs(px) * 0.75 + Math.sin(px * 1.9) * 0.4;
        if (Math.abs(px) > 6.2 || py < top || py > 13.5) continue;
        const edge = py > 12.8 || Math.abs(px) > 5.6 || py < top + 0.8;
        const k = (1.08 - (px + 6) * 0.03 - (py - top) * 0.025) * (0.94 + r.next() * 0.1);
        t.set(x, y, edge ? dark : scale(rgb, k));
      }
      // A highlight on the heap and loose grains around it.
      t.set(6, 7, mixc(rgb, [255, 255, 255], 0.45)); t.set(7, 6, mixc(rgb, [255, 255, 255], 0.3));
      for (const [x, y] of [[2, 14], [13, 14], [14, 11], [1, 11]]) t.set(x, y, scale(rgb, 0.9));
    });
  }

  // --- Wool in the remaining dye colours ----------------------------------------
  for (const [name, rgb] of Object.entries(DYE_RGB)) {
    if (['white', 'black', 'gray', 'light_gray', 'brown', 'pink'].includes(name)) continue;
    make(`${name}_wool`, (t) => {
      noiseFill(t, r, rgb, 0.92, 1.03);
      for (let i = 0; i < 20; i++) {
        const x = r.nextInt(S), y = r.nextInt(S);
        t.set(x, y, scale(rgb, 0.9)); t.set(x + 1, y + 1, scale(rgb, 0.9));
      }
    });
  }

  // --- Doors: two halves per wood, with their own panel and window designs -------
  const WOODS: Record<string, { base: RGB; frame: RGB; style: 'twin' | 'grid' | 'bands' | 'arch' | 'slats' | 'heavy' }> = {
    oak: { base: [164, 132, 80], frame: [118, 92, 52], style: 'twin' },
    birch: { base: [210, 194, 140], frame: [168, 150, 100], style: 'grid' },
    spruce: { base: [116, 86, 50], frame: [78, 56, 30], style: 'bands' },
    jungle: { base: [170, 122, 84], frame: [122, 84, 54], style: 'arch' },
    acacia: { base: [172, 94, 54], frame: [124, 64, 34], style: 'slats' },
    dark_oak: { base: [74, 50, 24], frame: [46, 30, 12], style: 'heavy' },
  };
  /** One pixel of a whole door (16 wide, 32 tall, y down from the top). Null = see-through. */
  const doorPixel = (w: (typeof WOODS)[string], x: number, y: number, n: number): RGB | null => {
    const edge = x === 0 || x === 15 || y === 0 || y === 31;
    const grain = 0.92 + ((x * 7 + Math.floor(y / 3) * 13) % 5) * 0.025 + n * 0.06;
    if (edge) return scale(w.frame, 0.92 + n * 0.08);
    const plank = x % 4 === 3 ? 0.84 : 1;
    switch (w.style) {
      case 'twin': {
        // Two square windows at the top, panels below.
        if (y >= 3 && y <= 10 && ((x >= 2 && x <= 6) || (x >= 9 && x <= 13))) return null;
        if (y === 2 || y === 11 || ((x === 1 || x === 7 || x === 8 || x === 14) && y < 12)) return scale(w.frame, 1);
        if (y === 20 || y === 21) return scale(w.frame, 1.05);
        return scale(w.base, grain * plank);
      }
      case 'grid': {
        // A grid of small panes over the upper two thirds.
        if (y >= 2 && y <= 19 && x >= 2 && x <= 13) {
          if ((x - 2) % 4 === 3 || (y - 2) % 6 === 5) return scale(w.frame, 1.05);
          return null;
        }
        return scale(w.base, grain * (y % 4 === 0 ? 0.88 : 1));
      }
      case 'bands': {
        // Solid planks with iron-dark cross bands and studs.
        if (y === 6 || y === 25 || y === 15) return x % 5 === 2 ? [86, 86, 90] : scale(w.frame, 0.9);
        return scale(w.base, grain * plank);
      }
      case 'arch': {
        // A round-topped window.
        const dx = x - 7.5, dy = y - 8;
        if ((y >= 8 && y <= 13 && x >= 4 && x <= 11) || (y < 8 && dx * dx + dy * dy < 13)) return (x === 7 || x === 8) ? scale(w.frame, 1) : null;
        if (y > 15 && (x === 3 || x === 12)) return scale(w.frame, 1);
        return scale(w.base, grain * plank);
      }
      case 'slats': {
        // Two narrow vertical windows between slats.
        if (y >= 3 && y <= 13 && (x === 4 || x === 5 || x === 10 || x === 11)) return null;
        if (y === 18 || y === 19) return scale(w.frame, 1);
        return scale(w.base, grain * (x % 3 === 0 ? 0.86 : 1));
      }
      default: {
        // Heavy dark planks with a small barred window.
        if (y >= 4 && y <= 8 && x >= 5 && x <= 10) return (x === 7 || x === 8) ? [70, 70, 74] : null;
        if (y === 14 || y === 26) return scale(w.frame, 1);
        return scale(w.base, grain * plank);
      }
    }
  };
  for (const [kind, w] of Object.entries(WOODS)) {
    const noise: number[] = [];
    for (let i = 0; i < 16 * 32; i++) noise.push(r.next());
    const paintHalf = (t: Tile, y0: number) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const c = doorPixel(w, x, y + y0, noise[(y + y0) * 16 + x]);
        if (c) t.set(x, y, c); else t.set(x, y, [0, 0, 0], 0);
      }
      // A handle on the side away from the hinge (the left edge is the hinge in texture space).
      if (y0 === 16) { t.set(12, 1, [60, 60, 64]); t.set(12, 2, [96, 96, 100]); t.set(13, 2, [60, 60, 64]); }
    };
    make(`${kind}_door_top`, (t) => paintHalf(t, 0));
    make(`${kind}_door_bottom`, (t) => paintHalf(t, 16));
    // The item: the whole door squeezed to 8 wide, centred.
    make(`${kind}_door`, (t) => {
      clear(t);
      for (let y = 0; y < S; y++) for (let x = 0; x < 8; x++) {
        const c = doorPixel(w, Math.min(15, x * 2), y * 2, noise[y * 2 * 16 + x * 2]);
        if (c) t.set(x + 4, y, c);
      }
    });
  }

  // --- Spawn eggs: an egg in the mob's colours with its spots --------------------
  for (const type of MOB_TYPES) {
    const [base, spot] = MOBS[type].eggColours.map((c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as RGB);
    make(`${type}_spawn_egg`, (t) => {
      // Spots: a few round patches, placed the same way every run.
      const er = new Random(type.length * 977 + type.charCodeAt(0) * 31 + type.charCodeAt(type.length - 1));
      const spots: [number, number, number][] = [];
      for (let i = 0; i < 6; i++) spots.push([4.5 + er.next() * 7, 4 + er.next() * 9, 0.8 + er.next() * 1.2]);
      blob(t, (x, y) => ellipse(8, y < 9 ? 8.6 : 9, 4.6, y < 9 ? 6 : 5.2)(x, y), (x, y) => {
        let c = base;
        for (const [sx, sy, rad] of spots) if ((x + 0.5 - sx) ** 2 + (y + 0.5 - sy) ** 2 < rad * rad) c = spot;
        const k = lit(x, y, 0.35);
        if ((x - 6) ** 2 + (y - 5.5) ** 2 < 1.5) return mixc(c, [255, 255, 255], 0.4);
        return scale(c, k);
      }, scale(base, 0.45));
    });
  }
}

/**
 * Stage 5 H tiles: sweet berry bushes and berries, rabbit and fish food,
 * rabbit hide and foot. Same style as the rest: lit from the top left, a
 * darker rim, a little noise.
 */
function paintStage5H(make: Make, r: Random): void {
  const lit = (x: number, y: number, k = 0.22) => 1 + (((S - x) + (S - y)) / (2 * S) - 0.5) * k * 2;
  /** Fill where `inside` < 0 with `colour`, and outline the rim. */
  const blob = (t: Tile, inside: (x: number, y: number) => number, colour: (x: number, y: number, d: number) => RGB, outline: RGB | null, keep = false) => {
    if (!keep) clear(t);
    const mask = new Uint8Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = inside(x + 0.5, y + 0.5);
      if (d < 0) { t.set(x, y, colour(x, y, d)); mask[y * S + x] = 1; }
    }
    if (!outline) return;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (mask[y * S + x] || t.alpha(x, y)) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => x + dx >= 0 && x + dx < S && y + dy >= 0 && y + dy < S && mask[(y + dy) * S + x + dx])) t.set(x, y, outline);
    }
  };
  const ellipse = (cx: number, cy: number, rx: number, ry: number, rot = 0) => (x: number, y: number) => {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const dx = x - cx, dy = y - cy;
    const u = (dx * c + dy * sn) / rx, v = (-dx * sn + dy * c) / ry;
    return (Math.sqrt(u * u + v * v) - 1) * Math.min(rx, ry);
  };

  // --- Sweet berry bush: a dense, dark bush of small pointed leaves -------------
  const leaf: RGB = [44, 98, 52];
  /** A berry: a round red bead with a bright highlight and a dark underside. */
  const berry = (t: Tile, x: number, y: number, ripe: boolean) => {
    const c: RGB = ripe ? [196, 26, 44] : [128, 152, 62];
    t.set(x, y, c); t.set(x + 1, y, scale(c, 0.86)); t.set(x, y + 1, scale(c, 0.8)); t.set(x + 1, y + 1, scale(c, 0.62));
    t.set(x, y, ripe ? [250, 126, 136] : [190, 210, 120]);
  };
  for (let stage = 0; stage < 4; stage++) {
    make(`sweet_berry_bush_stage${stage}`, (t) => {
      clear(t);
      const top = stage === 0 ? 9 : 1;
      // Twigs from the base, then leaf clusters along them.
      const twigs = stage === 0 ? [[5, 0.2], [8, 0], [11, -0.2]] : [[2, 0.45], [5, 0.2], [8, 0], [11, -0.25], [14, -0.45]];
      for (const [bx, lean] of twigs) {
        for (let y = S - 1; y >= top + 1; y--) {
          const k = (S - 1 - y);
          const x = Math.round(bx + lean * k * (stage === 0 ? 0.6 : 0.35) - (bx - 8) * 0.04 * k);
          t.set(x, y, scale([82, 58, 40], 0.85 + r.next() * 0.2));
        }
      }
      for (let y = top; y < S - 1; y++) for (let x = 0; x < S; x++) {
        const cx = x - 7.5, cy = (y - (top + (S - top) * 0.45)) / ((S - top) * 0.55);
        const outline = Math.abs(cx) / 7.6 + Math.max(0, cy) * 0.35 + Math.max(0, -cy) * 0.5;
        if (outline > 1.05 || r.next() < 0.17 + outline * 0.22) continue;
        // Leaf texture: lighter tips, darker inner shadows.
        const shade = (lit(x, y, 0.35) * (0.78 + r.next() * 0.34)) * (y > S - 4 ? 0.8 : 1);
        t.set(x, y, scale((x + y * 3) % 7 === 0 ? [70, 136, 70] : leaf, shade));
      }
      if (stage === 0) return;
      const spots: [number, number][] = [[3, 4], [10, 3], [6, 7], [12, 8], [2, 10], [8, 11], [13, 12], [5, 13], [10, 6]];
      if (stage === 2) for (const [x, y] of spots.slice(0, 4)) berry(t, x, y, false);
      if (stage === 3) for (const [x, y] of spots) berry(t, x, y, true);
    });
  }
  make('sweet_berries', (t) => {
    clear(t);
    // A short twig with a cluster of four ripe berries.
    for (const [x, y] of [[10, 2], [10, 3], [9, 4], [11, 1]]) t.set(x, y, [70, 112, 44]);
    t.set(12, 2, [86, 140, 56]); t.set(8, 3, [86, 140, 56]);
    for (const [cx, cy, rr] of [[6.5, 8.5, 3.2], [11, 9, 2.8], [8.5, 12, 2.9], [4.5, 12.5, 2.4]] as [number, number, number][]) {
      blob(t, ellipse(cx, cy, rr, rr), (x, y, d) => {
        const hl = (x + 0.5 - (cx - rr * 0.35)) ** 2 + (y + 0.5 - (cy - rr * 0.35)) ** 2 < 1;
        return hl ? [255, 150, 156] : scale([206, 30, 50], lit(x, y, 0.4) * (d > -0.8 ? 0.7 : 1));
      }, [92, 10, 24], true);
    }
  });

  // --- Cobweb: threads from the middle to the edges, rings sagging between them ---
  make('cobweb', (t) => {
    clear(t);
    const c = 7.5, spokes = 8;
    const put = (x: number, y: number, v: number) => {
      const px = Math.round(x), py = Math.round(y);
      if (px >= 0 && py >= 0 && px < S && py < S) t.set(px, py, [v, v, Math.min(255, v + 6)]);
    };
    for (let k = 0; k < spokes; k++) {
      const a = k / spokes * Math.PI * 2, reach = k % 2 ? 11 : 8;
      for (let d = 0; d <= reach; d += 0.5) put(c + Math.cos(a) * d, c + Math.sin(a) * d, 224 + Math.round(r.next() * 26));
    }
    for (const [ring, tone] of [[2.6, 236], [5, 222], [7.4, 208]] as const) for (let k = 0; k < spokes; k++) {
      // Each thread hangs from one spoke to the next, pulled in towards the middle.
      if (ring > 7 && k % 3 === 1) continue; // torn in places
      const a0 = k / spokes * Math.PI * 2, a1 = (k + 1) / spokes * Math.PI * 2;
      const r0 = ring * (k % 2 ? 1.22 : 1), r1 = ring * (k % 2 ? 1 : 1.22);
      for (let i = 0; i <= 10; i++) {
        const u = i / 10, sag = 1 - 0.55 * u * (1 - u);
        put(c + (Math.cos(a0) * r0 * (1 - u) + Math.cos(a1) * r1 * u) * sag, c + (Math.sin(a0) * r0 * (1 - u) + Math.sin(a1) * r1 * u) * sag, tone + Math.round(r.next() * 14));
      }
    }
  });

  // --- Shield: planks in an iron frame --------------------------------------------
  /** A texel of the plate, 12 wide and 22 tall (vanilla ShieldModel), as seen from its front or its back. */
  const shieldTexel = (x: number, y: number, back: boolean): RGB => {
    const rim = x === 0 || x === 11 || y === 0 || y === 21, n = r.next();
    if (rim) {
      // Iron strip: lit along the top and left, with a rivet every few texels.
      const rivet = (x === 0 || x === 11 ? y % 5 === 3 : x % 5 === 3) && !((x === 0 || x === 11) && (y === 0 || y === 21));
      return scale(rivet ? [204, 206, 212] : [132, 134, 142], (x === 0 || y === 0 ? 1.1 : 0.84) * (0.95 + n * 0.09));
    }
    const plank = Math.floor((x - 1) / 2.5), seam = (x - 1) % 5 === 4 || (x - 1) % 5 === 2;
    const tone = [1, 0.92, 1.05, 0.96][plank % 4] * (0.9 + ((y * 7 + plank * 11) % 6) * 0.025 + n * 0.06);
    const wood: RGB = back ? [98, 70, 40] : [126, 90, 50];
    // The frame throws a thin shadow on the boards.
    const shadow = x === 1 || y === 1 ? 0.78 : 1;
    if (!back && y >= 9 && y <= 12 && x >= 4 && x <= 7) {
      // The boss in the middle: a low iron dome.
      const d = Math.hypot(x - 5.5, y - 10.5);
      if (d < 2.2) return scale([150, 152, 160], (x < 5.5 ? 1.16 : 0.9) * (y < 10.5 ? 1.08 : 0.88) * (0.97 + n * 0.05));
    }
    if (back && (y === 6 || y === 15)) return scale([92, 94, 100], 0.95 + n * 0.1); // battens the grip is fixed to
    return scale(wood, tone * shadow * (seam ? 0.72 : 1));
  };
  for (const back of [false, true]) for (const half of [0, 1]) make(`shield_${back ? 'back' : 'front'}_${half ? 'bottom' : 'top'}`, (t) => {
    clear(t);
    for (let y = 0; y < 11; y++) for (let x = 0; x < 12; x++) t.set(x, y, shieldTexel(x, y + half * 11, back));
    // The grip's leather, beside the plate.
    for (let y = 0; y < S; y++) for (let x = 12; x < S; x++) t.set(x, y, scale([104, 66, 38], (y % 3 === 0 ? 0.78 : 1) * (0.92 + r.next() * 0.14)));
  });
  // In a slot: the shield turned a little to the side, its edge showing.
  make('shield', (t) => {
    clear(t);
    for (let x = 0; x < 10; x++) for (let y = 0; y < 14; y++) {
      const drop = Math.round(x * 0.16);
      t.set(x + 3, y + drop, shieldTexel(Math.round(x * 11 / 9), Math.round(y * 21 / 13), false));
    }
    for (let y = 0; y < 14; y++) t.set(2, y, scale([92, 94, 102], 0.9 + r.next() * 0.1));
  });

  // --- Rabbit: a small dressed carcass, raw pink or roasted brown ----------------
  const rabbitMeat = (t: Tile, meat: RGB, dark: RGB, cooked: boolean) => {
    const body = (x: number, y: number) => Math.min(
      ellipse(8.5, 8, 5.4, 3.6, -0.45)(x, y),
      ellipse(3.6, 12, 2.2, 1.3, 0.5)(x, y), // hind leg
      ellipse(13.2, 4.6, 1.8, 1.1, -1.1)(x, y), // fore leg
      ellipse(4.2, 6.2, 1.9, 1.2, -0.3)(x, y), // hind leg, other side
    );
    blob(t, body, (x, y, d) => {
      let c = scale(meat, lit(x, y, 0.35));
      if (d > -0.9) c = scale(c, 0.82);
      // Ribs (raw) or crisped skin (cooked).
      if (!cooked && (x - y) % 3 === 0 && ellipse(8.5, 8, 3.6, 2, -0.45)(x + 0.5, y + 0.5) < 0) c = mixc(c, [250, 222, 214], 0.45);
      if (cooked && r.next() < 0.18) c = scale(c, 0.78);
      return c;
    }, dark);
  };
  make('rabbit', (t) => rabbitMeat(t, [232, 150, 150], [120, 54, 58], false));
  make('cooked_rabbit', (t) => rabbitMeat(t, [196, 128, 64], [88, 48, 20], true));
  make('rabbit_stew', (t) => {
    clear(t);
    bowl(t, [134, 98, 54], [132, 80, 40]);
    // Chunks of carrot, potato and rabbit in a brown broth.
    for (const [x, y, c] of [[5, 6, [236, 128, 30]], [9, 6, [214, 178, 110]], [7, 7, [176, 104, 56]], [11, 7, [236, 128, 30]], [4, 7, [214, 178, 110]]] as [number, number, RGB][]) t.set(x, y, c);
  });
  make('rabbit_hide', (t) => {
    // A soft, ragged pelt: tan fur with darker tips, irregular edge.
    blob(t, (x, y) => ellipse(8, 8.5, 6.2, 5.2, 0.3)(x, y) + Math.sin(x * 1.7 + y * 0.6) * 0.7 + Math.cos(y * 1.9) * 0.5, (x, y, d) => {
      let c = scale([196, 156, 108], lit(x, y, 0.3) * (0.88 + r.next() * 0.18));
      if ((x * 3 + y * 5) % 7 === 0) c = scale(c, 0.82);
      if (d > -1) c = scale(c, 0.8);
      return c;
    }, [96, 70, 44]);
  });
  // Bamboo: a green cane with a pale ring at each joint. Only the middle columns show on the thin stalk.
  make('bamboo_stalk', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const joint = y % 8;
      let c: RGB = [[92, 142, 32], [122, 176, 48], [104, 156, 38]][((x % 3) + 3) % 3] as RGB;
      if (joint === 0) c = [168, 196, 92]; else if (joint === 1) c = [66, 106, 24]; else if (joint === 7) c = scale(c, 1.12);
      t.set(x, y, scale(c, 0.95 + r.next() * 0.09));
    }
  });
  make('bamboo_stalk_top', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale((x === 7 || x === 8) && (y === 7 || y === 8) ? [206, 200, 130] : [146, 178, 74], 0.95 + r.next() * 0.08));
  });
  const bladeLeaf = (t: Tile, x0: number, y0: number, dx: number, dy: number, len: number) => {
    // One narrow leaf: a lit edge above, a shaded one below, coming to a point.
    for (let i = 0; i < len; i++) {
      const x = Math.round(x0 + dx * i), y = Math.round(y0 + dy * i + (i * i) / (len * 7));
      const k = 0.92 + r.next() * 0.14;
      if (x < 0 || y < 0 || x >= S || y >= S) continue;
      t.set(x, y, scale(i === len - 1 ? [96, 142, 34] : [124, 176, 46], k));
      if (i > 0 && i < len - 1 && y + 1 < S) t.set(x, y + 1, scale([80, 126, 28], k));
    }
  };
  make('bamboo_small_leaves', (t) => {
    clear(t);
    for (const [x, y, dx, dy, n] of [[8, 11, -1, -0.25, 6], [8, 12, 1, -0.2, 6], [7, 5, -1, 0.1, 5], [8, 6, 1, -0.35, 6], [8, 14, 1, 0.1, 4]]) bladeLeaf(t, x, y, dx, dy, n);
  });
  make('bamboo_large_leaves', (t) => {
    clear(t);
    for (const [x, y, dx, dy, n] of [[8, 3, -1, -0.3, 7], [8, 2, 1, -0.1, 7], [8, 6, -1, 0.05, 8], [8, 7, 1, -0.3, 8], [8, 11, -1, -0.25, 8], [8, 11, 1, 0.05, 8], [7, 14, -1, -0.1, 6], [8, 14, 1, -0.25, 7]]) bladeLeaf(t, x, y, dx, dy, n);
  });
  make('bamboo_sapling', (t) => {
    clear(t);
    for (let y = 5; y < S; y++) { t.set(7, y, y % 5 === 0 ? [168, 196, 92] : [122, 176, 48]); t.set(8, y, y % 5 === 0 ? [140, 168, 72] : [88, 136, 30]); }
    for (const [x, y, dx, dy, n] of [[7, 9, -1, -0.5, 5], [8, 8, 1, -0.6, 5], [7, 5, -0.6, -1, 4], [8, 5, 0.6, -1, 4], [8, 12, 1, -0.3, 4]]) bladeLeaf(t, x, y, dx, dy, n);
  });
  make('bamboo', (t) => {
    // The item: a cut cane on the slant with a leaf at the top.
    clear(t);
    for (let i = 0; i < 13; i++) {
      const x = 2 + i, y = 14 - i, joint = i % 5 === 3;
      t.set(x, y, joint ? [178, 204, 100] : [122, 176, 48]);
      if (y - 1 >= 0) t.set(x, y - 1, joint ? [196, 216, 122] : [146, 198, 66]);
      if (x + 1 < S) t.set(x + 1, y, joint ? [120, 150, 58] : [76, 118, 26]);
    }
    bladeLeaf(t, 10, 5, -1, -0.45, 6); bladeLeaf(t, 12, 6, 0.5, 1, 5);
  });
  make('frogspawn', (t) => {
    // Clear beads of jelly packed in a raft, a dark speck in each.
    clear(t);
    for (const [cx, cy] of [[3, 3], [7, 2], [11, 3], [5, 6], [9, 6], [13, 7], [2, 8], [6, 10], [10, 10], [13, 11], [4, 13], [8, 13], [12, 14]] as const) {
      for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 1; dx++) {
        if ((dx === -2 || dx === 1) && (dy === -2 || dy === 1)) continue;
        const speck = dx >= -1 && dx <= 0 && dy >= -1 && dy <= 0;
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= S || y >= S) continue;
        const c: RGB = speck ? (dx === -1 && dy === -1 ? [104, 98, 92] : dx === 0 && dy === 0 ? [48, 42, 42] : [68, 62, 58]) : dx + dy < -2 ? [178, 196, 186] : dx + dy > 0 ? [104, 126, 122] : [134, 156, 148];
        t.set(x, y, scale(c, 0.95 + r.next() * 0.1));
      }
    }
  });
  make('slime_ball', (t) => {
    // A soft, see-through green ball with a wet highlight.
    blob(t, ellipse(8, 8.6, 5.2, 4.9), (x, y, d) => {
      let c: RGB = [118, 198, 102];
      if (d < -2.4) c = [142, 216, 124];
      if (x + y > 19) c = scale(c, 0.84);
      if ((x === 5 && (y === 6 || y === 7)) || (x === 6 && y === 5)) c = [222, 250, 212];
      return scale(c, 0.97 + r.next() * 0.06);
    }, [62, 124, 58]);
  });
  make('armadillo_scute', (t) => {
    // One curved plate: a rounded shield with ridges and a lit upper rim.
    blob(t, ellipse(8, 8.2, 5.6, 5.2, -0.5), (x, y, d) => {
      const k = (x + y) / 2;
      let c: RGB = Math.floor(k * 1.1) % 3 === 0 ? [138, 76, 68] : [184, 108, 90];
      if (d > -1.6 && x + y < 15) c = [226, 160, 134];
      return scale(c, lit(x, y, 0.25) * (0.94 + r.next() * 0.1));
    }, [84, 42, 42]);
  });
  make('brush', (t) => {
    // Feather bristles at the top right, a copper band, a wooden handle down to the left.
    clear(t);
    for (let i = 0; i < 7; i++) { const x = 2 + i, y = 13 - i; t.set(x, y, [150, 110, 62]); t.set(x + 1, y, [104, 74, 40]); t.set(x, y - 1, i === 0 || i === 6 ? [104, 74, 40] : [178, 134, 80]); }
    for (let i = -1; i <= 2; i++) { t.set(8 + i, 5 + i, [232, 138, 92]); t.set(9 + i, 4 + i, [188, 98, 62]); }
    for (let y = 0; y < 8; y++) for (let x = 8; x < S; x++) {
      const b = x + y, along = x - y - 5; // across and along the head
      if (b < 11 || b > 16 || along < 1 || along > 8 - Math.abs(b - 13.5) * 0.9) continue;
      t.set(x, y, scale(along > 5 ? [196, 196, 204] : [238, 236, 232], (b % 2 === 0 ? 0.9 : 1) * (0.95 + r.next() * 0.06)));
    }
  });
  make('wolf_armor', (t) => {
    // Seen from the side: a head cap, a plated back and a strap.
    const art = [
      '................',
      '................',
      '.ooo............',
      'oLLLo...........',
      'oBBBoooooooooo..',
      'oBdBLLdLLdLLdLo.',
      '.ooBBBdBBdBBdBBo',
      '...oBBdBBdBBdBBo',
      '...oBBdBBdBBdBBo',
      '...oBBdBBdBBdBBo',
      '...oEEoEEoEEoEEo',
      '....oo.ss.oo.oo.',
      '.......ss.......',
      '.......ss.......',
      '................',
      '................',
    ];
    clear(t);
    const c: Record<string, RGB> = { o: [78, 40, 42], L: [224, 156, 130], B: [180, 104, 88], d: [128, 70, 64], E: [204, 132, 110], s: [96, 66, 52] };
    art.forEach((row, y) => [...row].forEach((k, x) => { if (c[k]) t.set(x, y, scale(c[k], 0.95 + r.next() * 0.08)); }));
  });
  make('goat_horn', (t) => {
    // A curved horn: wide ringed mouth at the bottom left, sweeping up to a dark tip at the top right.
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - 3.2, dy = y + 0.5 - 1.6, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) / (Math.PI / 2); // 0 at the tip, 1 at the mouth
      if (a < 0.02 || a > 1) continue;
      const half = 0.8 + a * 2.3, off = d - 9.6;
      if (Math.abs(off) > half) continue;
      const ring = Math.floor(a * 9) % 2 === 0;
      let c: RGB = a < 0.3 ? [84, 74, 68] : a < 0.62 ? [142, 126, 110] : [190, 174, 150];
      c = scale(c, (ring ? 1 : 0.86) * (1 - off / half * 0.16) * (0.96 + r.next() * 0.08));
      if (Math.abs(off) > half - 0.8) c = scale(c, 0.62);
      if (a > 0.93) c = [96, 84, 72];
      t.set(x, y, c);
    }
  });
  make('rabbit_foot', (t) => {
    // A furry foot on the diagonal: a pale pad and toes at the bottom left, the leg at the top right.
    blob(t, (x, y) => Math.min(ellipse(7, 9.5, 3.4, 5.4, -0.75)(x, y), ellipse(11.5, 4, 1.8, 3, -0.75)(x, y)), (x, y, d) => {
      let c = scale([178, 140, 98], lit(x, y, 0.3) * (0.86 + r.next() * 0.2));
      if (x + y > 21) c = scale([150, 112, 76], 0.9 + r.next() * 0.15); // the leg end
      if (d > -0.8) c = scale(c, 0.82);
      return c;
    }, [86, 60, 36]);
    for (const [x, y] of [[3, 12], [4, 13], [5, 14]]) t.set(x, y, [240, 216, 196]); // toes
  });

  // --- Fish: a body with a tail fin, back darker than the belly ---------------
  const fish = (t: Tile, back: RGB, belly: RGB, fin: RGB, cooked: boolean, salmon: boolean) => {
    clear(t);
    const body = ellipse(7, 8.6, 6, salmon ? 2.9 : 3.3, -0.3);
    const tail = (x: number, y: number) => {
      // A forked tail at the right, angled with the body.
      const u = x - 13.2, v = y - 6.6;
      return Math.abs(v + u * 0.3) - (0.6 + u * 0.9) + (u < 0 ? 10 : 0) + (u > 2.6 ? 10 : 0);
    };
    blob(t, (x, y) => Math.min(body(x, y), tail(x, y)), (x, y, d) => {
      const inTail = body(x + 0.5, y + 0.5) >= 0;
      if (inTail) return scale(fin, lit(x, y) * (0.85 + r.next() * 0.15));
      // Back above the lateral line, belly below; flaky stripes when cooked.
      const line = 8.6 - (x - 7) * 0.3;
      let c = y + 0.5 < line ? mixc(back, belly, (y + 0.5 - (line - 3)) / 3 * 0.4) : mixc(belly, back, 0.1);
      c = scale(c, lit(x, y, 0.3) * (0.92 + r.next() * 0.12));
      if (cooked && (x + y * 2) % 4 === 0) c = scale(c, 0.84);
      if (!cooked && !salmon && r.next() < 0.1 && y + 0.5 < line) c = scale(c, 0.72); // cod's mottled back
      if (d > -0.8) c = scale(c, 0.8);
      return c;
    }, scale(back, 0.45));
    if (!cooked) { t.set(3, 8, [16, 16, 20]); t.set(3, 7, [230, 230, 230]); } // eye
    // Dorsal fin.
    for (const [x, y] of [[6, 4], [7, 4], [8, 4], [7, 3]]) t.set(x, y, scale(fin, 0.9));
  };
  make('cod', (t) => fish(t, [148, 128, 92], [214, 204, 176], [176, 150, 104], false, false));
  make('cooked_cod', (t) => fish(t, [212, 168, 104], [244, 226, 190], [196, 150, 90], true, false));
  make('salmon', (t) => fish(t, [120, 62, 58], [224, 122, 98], [150, 72, 64], false, true));
  make('tropical_fish', (t) => {
    // Orange with two white bands edged in black.
    fish(t, [240, 116, 26], [250, 150, 50], [236, 108, 24], false, false);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (!t.alpha(x, y) || t.get(x, y)[0] < 120) continue;
      const u = x + (y - 8) * 0.3;
      if (u > 4.6 && u < 6.4) t.set(x, y, [244, 244, 240]);
      else if (u > 9 && u < 10.6) t.set(x, y, [236, 236, 232]);
      else if ((u >= 6.4 && u < 7.2) || (u >= 10.6 && u < 11.2)) t.set(x, y, [60, 32, 24]);
    }
    t.set(3, 8, [16, 16, 20]);
  });
  make('pufferfish', (t) => {
    // A round body bristling with spines, a pale belly and a small mouth.
    clear(t);
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; t.set(Math.round(7.5 + Math.cos(a) * 6.6), Math.round(8 + Math.sin(a) * 6.2), [250, 232, 170]); }
    blob(t, ellipse(7.5, 8.5, 5.2, 4.8, 0), (x, y, d) => {
      let c: RGB = y < 7 ? [222, 150, 36] : y < 10 ? [244, 194, 62] : [246, 238, 216];
      if (y < 8 && (x * 3 + y * 5) % 7 === 0) c = [166, 100, 26];
      if (d > -0.8) c = scale(c, 0.84);
      return scale(c, lit(x, y, 0.3) * (0.94 + r.next() * 0.1));
    }, [104, 66, 18]);
    t.set(4, 7, [14, 14, 18]); t.set(5, 7, [250, 250, 246]); t.set(10, 7, [14, 14, 18]); t.set(9, 7, [250, 250, 246]);
    t.set(7, 10, [150, 70, 60]); t.set(8, 10, [150, 70, 60]);
    t.set(1, 9, [54, 92, 128]); t.set(14, 9, [54, 92, 128]);
  });
  const sac = (t: Tile, dark: RGB, body: RGB, light: RGB) => {
    // A soft bag tied off at the top, with a drop running from it.
    clear(t);
    blob(t, (x, y) => Math.min(ellipse(7.5, 9.8, 4.6, 4.2, 0.25)(x, y), ellipse(9.4, 4.6, 1.5, 2.4, 0.5)(x, y)), (x, y, d) => {
      const c = x + y < 14 && d < -1 ? light : d > -1.2 || x + y > 21 ? dark : body;
      return scale(c, lit(x, y, 0.35) * (0.92 + r.next() * 0.12));
    }, scale(dark, 0.55));
    t.set(6, 8, scale(light, 1.25)); t.set(5, 9, scale(light, 1.15)); t.set(10, 2, body); t.set(11, 2, dark);
  };
  make('ink_sac', (t) => sac(t, [24, 22, 34], [44, 40, 58], [84, 80, 104]));
  make('glow_ink_sac', (t) => sac(t, [18, 98, 96], [44, 176, 160], [150, 250, 214]));
  make('cooked_salmon', (t) => fish(t, [176, 86, 54], [236, 150, 98], [164, 82, 52], true, true));
}
