import { Random } from '../world/gen/random';
import { TILE_NAMES, TILE_SIZE } from './tiles';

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

type RGB = [number, number, number];

class Tile {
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

const scale = (c: RGB, f: number): RGB => [c[0] * f, c[1] * f, c[2] * f];
const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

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

function clear(t: Tile): void {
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
  const base: RGB = [52, 98, 210];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const w = Math.sin((x + y * 0.5) * 0.8) * 0.5 + 0.5;
    t.set(x, y, scale(base, 0.9 + w * 0.15 + r.next() * 0.05), 175);
  }
}

function crackStages(tiles: Map<string, Tile>, r: Random): void {
  // Grow a random crack network; each stage reveals more of it.
  const order: [number, number][] = [];
  const seen = new Set<number>();
  const walk = (x: number, y: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      if (x < 0 || y < 0 || x >= S || y >= S) return;
      const k = y * S + x;
      if (!seen.has(k)) { seen.add(k); order.push([x, y]); }
      const d = r.nextInt(4);
      x += d === 0 ? 1 : d === 1 ? -1 : 0;
      y += d === 2 ? 1 : d === 3 ? -1 : 0;
    }
  };
  for (let i = 0; i < 12; i++) walk(7 + r.nextInt(3), 7 + r.nextInt(3), 14 + r.nextInt(10));
  for (let i = 0; i < 8; i++) walk(r.nextInt(S), r.nextInt(S), 10);
  for (let stage = 0; stage < 10; stage++) {
    const t = new Tile();
    clear(t);
    const n = Math.floor(order.length * (stage + 1) / 10);
    for (let i = 0; i < n; i++) t.set(order[i][0], order[i][1], [20, 20, 20], 200);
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
  make('white_wool', (t) => {
    noiseFill(t, r, [232, 235, 235], 0.92, 1.03);
    for (let i = 0; i < 20; i++) {
      const x = r.nextInt(S), y = r.nextInt(S);
      t.set(x, y, [210, 212, 214]); t.set(x + 1, y + 1, [210, 212, 214]);
    }
  });
  crackStages(tiles, r);

  const out = new Map<string, Uint8ClampedArray>();
  for (const name of TILE_NAMES) {
    const t = tiles.get(name);
    if (!t) throw new Error(`Tile ${name} was not painted`);
    out.set(name, t.data);
  }
  return out;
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
