import { scale, type RGB, type Tile } from './TexturePainter';

/**
 * Tools, bows and crossbows. Each is a filled shape with a dark rim, darkest
 * towards the bottom right, which is what gives them weight in the hand and
 * keeps them readable in a slot on any background.
 */
const S = 16;
export type ToolMaterial = 'wooden' | 'stone' | 'copper' | 'iron' | 'golden' | 'diamond' | 'netherite';
export type ToolKind = 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword';

/** Rim, shade, base, light, shine. */
type Tones = [RGB, RGB, RGB, RGB, RGB];
export const TONES: Record<ToolMaterial, Tones> = {
  wooden: [[66, 47, 22], [106, 79, 41], [141, 108, 60], [171, 134, 80], [196, 160, 104]],
  stone: [[62, 62, 64], [100, 100, 102], [138, 138, 139], [168, 168, 168], [194, 194, 194]],
  copper: [[98, 46, 28], [180, 90, 60], [228, 130, 92], [248, 172, 132], [255, 216, 186]],
  iron: [[74, 74, 78], [142, 142, 148], [198, 198, 202], [232, 232, 234], [255, 255, 255]],
  golden: [[112, 70, 14], [196, 140, 30], [240, 196, 52], [255, 230, 104], [255, 252, 196]],
  diamond: [[12, 74, 72], [28, 146, 136], [58, 208, 194], [126, 240, 226], [224, 255, 250]],
  netherite: [[26, 20, 23], [52, 44, 48], [74, 65, 69], [102, 90, 93], [146, 128, 126]],
};
export const WOOD: [RGB, RGB, RGB, RGB] = [[56, 38, 18], [98, 70, 36], [134, 98, 54], [160, 122, 72]];

/** The wooden handle along the rising diagonal, from column `from` to `to`. */
export function handle(t: Tile, from: number, to: number): void {
  for (let x = from; x <= to; x++) {
    t.set(x, 14 - x, WOOD[1]);
    t.set(x, 16 - x, WOOD[0]);
  }
  for (let x = from; x <= to; x++) t.set(x, 15 - x, x % 3 === 1 ? WOOD[3] : WOOD[2]);
  t.set(from - 1, 16 - from, WOOD[0]); // the end of the grip
}

/** Heads, drawn out: o rim, d shade, b base, l light, s shine. */
const HEADS: Record<Exclude<ToolKind, 'sword'>, { handle: [number, number]; rows: string[] }> = {
  pickaxe: {
    handle: [2, 10],
    rows: [
      '................',
      '.....ooooooo....',
      '....osslllllo...',
      '....odbbbbblso..',
      '.....oooodbblbo.',
      '.........odbblo.',
      '...........obbo.',
      '...........obbo.',
      '...........obbo.',
      '...........obdo.',
      '...........oddo.',
      '............oo..',
    ],
  },
  // A small head: the blade to the upper left, a hook behind, and the handle showing between them.
  axe: {
    handle: [2, 12],
    rows: [
      '................',
      '........ooo.....',
      '.......oslbo....',
      '......oslbbo....',
      '.....oslbbd.....',
      '.....osllbd.oo..',
      '......ooo..lbdo.',
      '..........obdo..',
      '...........oo...',
    ],
  },
  shovel: {
    handle: [2, 9],
    rows: [
      '................',
      '..........oooo..',
      '.........osllbo.',
      '........oslbbbo.',
      '........olbbbdo.',
      '........olbbddo.',
      '.........obddo..',
      '..........ooo...',
    ],
  },
  hoe: {
    handle: [2, 11],
    rows: [
      '................',
      '......oooooo....',
      '.....osslllbo...',
      '.....obbbbblbo..',
      '......oooodbdo..',
      '...........odo..',
      '............o...',
    ],
  },
};

export function toolSprite(t: Tile, kind: ToolKind, mat: ToolMaterial): void {
  const tones = TONES[mat];
  if (kind === 'sword') return sword(t, tones);
  const h = HEADS[kind];
  handle(t, ...h.handle);
  h.rows.forEach((row, y) => { for (let x = 0; x < S; x++) if (row[x] !== '.') t.set(x, y, tones['odbls'.indexOf(row[x])]); });
}

/** In steps along the blade (`m`, -15 at the pommel to 15 at the tip) and across it (`k`, negative on the upper left). */
function sword(t: Tile, [rim, shade, base, light, shine]: Tones): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const m = x - y, k = x + y - 15, w = Math.abs(k);
    let c: RGB | null = null;
    if (m >= -3 && w <= 2) {
      // A broad blade with its bright edge up, a groove down the middle and a rim that closes over the tip.
      if (w === 2 || x === 15 || y === 0) c = k > 0 || x === 15 ? scale(rim, 0.86) : rim;
      else c = k < 0 ? (m % 8 === 2 ? shine : light) : k === 0 ? base : shade;
    } else if (m <= -4 && m >= -7 && w <= 6) {
      // The guard, right across, with knobs at its ends.
      if (m === -4 || m === -7) c = w <= 5 ? (k > 0 ? scale(rim, 0.86) : rim) : null;
      else c = w >= 5 ? (k < 0 ? rim : scale(rim, 0.86)) : m === -5 ? (k < 0 ? light : base) : shade;
      if (m === -7 && w <= 1) c = shade;
    } else if (m < -7 && m >= -12 && w <= 1) {
      c = k < 0 ? WOOD[1] : k > 0 ? WOOD[0] : m % 4 === 0 ? WOOD[3] : WOOD[2];
    } else if (m < -12 && w <= 2) {
      c = k === 0 ? (m === -13 ? light : shade) : k === -1 ? base : k === -2 ? rim : scale(rim, 0.86);
    }
    if (c) t.set(x, y, c);
  }
}

/** Distance from a pixel to a line of points. */
function off(points: readonly (readonly [number, number])[], x: number, y: number): number {
  let d = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], dx = points[i][0] - ax, dy = points[i][1] - ay;
    const s = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    d = Math.min(d, Math.hypot(x - ax - s * dx, y - ay - s * dy));
  }
  return d;
}

/** Fill where `inside`, rimmed with the first tone wherever the shape ends. */
function rimmed(t: Tile, inside: (x: number, y: number) => boolean, colour: (x: number, y: number) => RGB, rim: RGB): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (!inside(x, y)) continue;
    const up = !inside(x - 1, y) || !inside(x, y - 1), low = !inside(x + 1, y) || !inside(x, y + 1);
    t.set(x, y, low ? scale(rim, 0.8) : up ? rim : colour(x, y));
  }
}

function line(t: Tile, x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) t.set(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c);
}

const PROD: RGB[] = [[74, 44, 20], [132, 84, 42], [172, 116, 62], [204, 148, 88]];
const STOCK: RGB[] = [[42, 25, 13], [74, 45, 24], [102, 64, 35], [132, 88, 50]];

/**
 * Crossbow, lying across the picture with its front at the top left: a walnut
 * stock, a lighter prod (the bow part) bent back over it, an iron stirrup in
 * front and a string that travels down the stock as it is drawn.
 */
export function crossbow(t: Tile, nock: number, loaded: boolean | 'rocket' = false): void {
  const inStock = (x: number, y: number) => { const w = Math.abs(x - y), m = x + y; return m >= 9 && m <= 30 && w <= (m >= 23 ? 3 : 2) && x < S && y < S; };
  rimmed(t, inStock, (x, y) => (x === y ? STOCK[1] : x > y ? STOCK[3] : STOCK[2]), STOCK[0]);
  // Stirrup.
  for (const [x, y, k] of [[0, 1, 0.9], [1, 0, 1.2], [2, 0, 1.3], [3, 1, 1], [0, 2, 0.8], [1, 3, 0.62], [1, 1, 0.5]] as const) t.set(x, y, scale([158, 160, 170], k));
  // Prod: from the top right round the front of the stock to the bottom left.
  const limb = [[14.2, 3], [12, 1.7], [8, 1.8], [4.1, 4.1], [1.8, 8], [1.7, 12], [3, 14.2]] as const;
  rimmed(t, (x, y) => off(limb, x, y) <= 1.55, (x, y) => (x > y ? PROD[3] : PROD[2]), PROD[0]);
  for (const [x, y] of [[4, 4], [5, 4], [4, 5], [5, 5]] as const) t.set(x, y, scale([150, 152, 162], x + y === 8 ? 1.2 : x > y ? 1 : 0.72));
  // String: from tip to tip through the nock.
  line(t, 14, 4, nock + 1, nock, [236, 234, 226]);
  line(t, 4, 14, nock, nock + 1, [200, 198, 192]);
  t.set(nock, nock, [248, 246, 240]);
  if (!loaded) return;
  if (loaded === 'rocket') {
    // A rocket in it: a red and white paper tube with a blunt nose, and its stick behind.
    for (let i = 8; i < nock; i++) { t.set(i, i, [176, 134, 84]); t.set(i, i + 1, [112, 80, 48]); }
    for (let i = 1; i < 8; i++) for (const [dx, dy, k] of [[0, 0, 1], [1, 0, 1.18], [0, 1, 0.72]] as const) t.set(i + dx, i + dy, scale(i < 2 ? [150, 30, 30] : i % 3 === 0 ? [232, 228, 220] : [204, 52, 46], k));
    t.set(0, 0, [96, 18, 20]);
    return;
  }
  // The arrow in its groove: flint in front, white vanes against the string.
  for (let i = 3; i < nock; i++) { t.set(i, i, [206, 166, 112]); t.set(i, i + 1, [128, 94, 56]); }
  for (const [x, y, k] of [[1, 1, 1.35], [2, 2, 1], [2, 1, 1.15], [1, 2, 0.75], [3, 2, 0.85], [2, 3, 0.6]] as const) t.set(x, y, scale([150, 152, 164], k));
  for (const i of [nock - 1, nock - 2]) { t.set(i, i - 1, [250, 250, 246]); t.set(i - 1, i, [206, 206, 212]); }
}

/** Arrow: flint head at the top right, a pale shaft, white fletching at the bottom left; `len` long from (ox, oy). Mirrored, it points to the top left. */
export function arrowAt(tile: Tile, ox: number, oy: number, len: number, mirrored = false): void {
  const t = { set: (x: number, y: number, c: RGB) => tile.set(mirrored ? S - 1 - x : x, y, c) };
  for (let i = 0; i < len; i++) {
    const x = ox + i, y = oy - i;
    if (i < 3) {
      t.set(x - 1, y, i === 2 ? [226, 226, 224] : [250, 250, 248]); t.set(x, y + 1, i === 0 ? [180, 180, 188] : [206, 206, 212]);
      if (i < 2) { t.set(x - 1, y - 1, [255, 255, 255]); t.set(x + 1, y + 1, [186, 186, 194]); }
      t.set(x, y, [120, 92, 60]);
    } else {
      t.set(x, y, [178, 140, 92]);
      t.set(x + 1, y, [112, 82, 48]);
    }
  }
  const x = ox + len - 1, y = oy - len + 1;
  for (const [dx, dy, k] of [[-3, 0, 1], [-2, 0, 1.5], [-1, 0, 1.8], [0, 0, 1.9], [0, 1, 1], [0, 2, 0.8], [0, 3, 0.6], [-1, 1, 1.2]] as const) t.set(x + dx, y + dy, scale([90, 90, 100], k));
}

/**
 * Bow: a curved stave with its belly to the top left and its string behind,
 * drawn back in stages with an arrow on it. Facing the top left as vanilla's
 * does: its display transforms point that corner away from whoever holds it.
 */
export function bow(t: Tile, pull: number): void {
  const b = 1.4 + pull * 0.35;
  const stave = [[14, 1.4], [10, b], [6.2, b + 1.4], [4.2, 4.2], [b + 1.4, 6.2], [b, 10], [1.4, 14]] as const;
  rimmed(t, (x, y) => off(stave, x, y) <= 1.4, (x, y) => (x > y ? PROD[2] : PROD[1]), [66, 42, 22]);
  const n = Math.round(7.7 + pull * 1.9);
  line(t, 14, 2, n, n, [236, 234, 226]);
  line(t, 2, 14, n, n, [206, 204, 198]);
  if (pull > 0) arrowAt(t, S - 1 - n, n, 10 + pull, true);
}
