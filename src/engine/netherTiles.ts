import { Random } from '../world/gen/random';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Stage 8 textures: the ground, stone, forests, ores and lights of the Nether. */

const S = 16;
export type Field = (x: number, y: number) => number;
export const each = (t: Tile, f: (x: number, y: number) => RGB | null): void => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = f(x, y); if (c) t.set(x, y, c); }
};
/** Smooth noise that repeats every tile, `cx` by `cy` cells: -1 to 1. */
export function smooth(r: Random, cx: number, cy: number): Field {
  const g = Array.from({ length: cx * cy }, () => r.next() * 2 - 1);
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const u = ((x + 0.5) / S) * cx, v = ((y + 0.5) / S) * cy, i = Math.floor(u), j = Math.floor(v), a = ease(u - i), b = ease(v - j);
    const at = (p: number, q: number) => g[((q % cy + cy) % cy) * cx + ((p % cx + cx) % cx)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
/** Few clear tones out of a field, as pixel art has them. */
export const pick = (tones: RGB[], v: number): RGB => tones[Math.max(0, Math.min(tones.length - 1, Math.floor(v * tones.length)))];
export const grain = (r: Random, k = 0.05) => 1 - k + r.next() * k * 2;
export const wrap = (v: number) => ((v % S) + S) % S;
function art(t: Tile, r: Random, rows: string[], colours: Record<string, RGB>, k = 0.02): void {
  clear(t);
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (colours[c]) t.set(x, y, scale(colours[c], grain(r, k))); }));
}
/** The faces of stones round scattered middles, repeating: how near the next one is, and which one it is. */
export function cells(points: [number, number][]) {
  return (x: number, y: number) => {
    let a = 99, b = 99, who = 0;
    points.forEach(([px, py], i) => {
      let dx = Math.abs(x + 0.5 - px), dy = Math.abs(y + 0.5 - py);
      dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy);
      const d = Math.hypot(dx, dy);
      if (d < a) { b = a; a = d; who = i; } else if (d < b) b = d;
    });
    return { edge: b - a, near: a, who };
  };
}

const RACK: RGB[] = [[62, 20, 22], [80, 28, 29], [97, 37, 37], [111, 48, 47], [131, 65, 63]];
/** Netherrack: knotted red rock, its swellings lit from above. */
function netherrack(t: Tile): void {
  const q = new Random(0x4e71), a = smooth(q, 5, 7), b = smooth(q, 8, 10);
  const h: Field = (x, y) => a(x, y) * 0.62 + b(x, y) * 0.55;
  each(t, (x, y) => {
    const slope = h(x, y) - h(x, wrap(y - 1));
    return scale(pick(RACK, 0.5 + h(x, y) * 0.42 + slope * 0.75), grain(q, 0.035));
  });
}
/** Shards of ore in the netherrack: `l` light, `b` body, `d` shade, each with its dark rim below and to the right. */
function ore(t: Tile, r: Random, shards: [number, number, string[]][], tones: Record<string, RGB>): void {
  netherrack(t);
  for (const pass of [0, 1]) for (const [x0, y0, rows] of shards) rows.forEach((row, dy) => [...row].forEach((k, dx) => {
    if (k === '.') return;
    if (pass) t.set(wrap(x0 + dx), wrap(y0 + dy), scale(tones[k], grain(r, 0.03)));
    else for (const [a, b] of [[1, 0], [0, 1]]) t.set(wrap(x0 + dx + a), wrap(y0 + dy + b), RACK[0]);
  }));
}

/** Courses of bricks: height 4, length 8, every other course half a brick on. */
export function brickwork(t: Tile, r: Random, tones: RGB[], joint: RGB, second?: RGB[]): void {
  each(t, (x, y) => {
    const row = y >> 2, off = row & 1 ? 4 : 0, bx = (x + off) & 7, by = y & 3, n = ((x + off) >> 3) & 1;
    if (by === 3 || bx === 7) return scale(joint, grain(r, 0.08));
    const use = second && (row + n) & 1 ? second : tones;
    const lit = by === 0 ? 0.78 : by === 2 ? 0.2 : 0.5;
    return scale(pick(use, lit + (r.next() - 0.5) * 0.35 + (bx === 0 ? 0.08 : 0)), grain(r, 0.03));
  });
}
export const cracks = (t: Tile, dark: RGB, light: RGB, lines: [number, number][][]): void => {
  for (const line of lines) for (const [x, y] of line) { t.set(x, y, dark); if (y < 15 && !line.some(([a, b]) => a === x && b === y + 1)) t.set(x, y + 1, light); }
};
export const CRACKS: [number, number][][] = [
  [[1, 1], [2, 1], [3, 2], [3, 3], [4, 4], [5, 5], [5, 6]], [[10, 0], [10, 1], [11, 2], [12, 2], [13, 3], [13, 4]],
  [[9, 8], [8, 9], [8, 10], [7, 11], [6, 12], [6, 13]], [[14, 9], [13, 10], [12, 10], [12, 11], [11, 12], [11, 13], [12, 14]], [[1, 9], [2, 10], [2, 11]],
];

const BRICK: RGB[] = [[34, 16, 20], [44, 21, 26], [54, 28, 33], [70, 38, 43]], BRICK_GAP: RGB = [22, 10, 13];
const RED: RGB[] = [[56, 3, 6], [70, 7, 9], [86, 10, 12], [104, 18, 18]];
const BLACK: RGB[] = [[24, 19, 24], [32, 27, 33], [42, 36, 42], [54, 47, 54], [70, 62, 69]];
const POLISHED: RGB[] = [[38, 34, 42], [48, 43, 51], [57, 52, 60], [70, 65, 73]];

/** Blackstone: dark slabs broken off in layers, their upper edges catching light. */
function blackstone(t: Tile, r: Random, top: boolean): void {
  const at = cells(top ? [[3, 3], [10, 2], [14, 8], [6, 8], [2, 13], [10, 13]] : [[3, 2], [11, 3], [6, 7], [14, 8], [2, 11], [9, 12], [14, 14]]);
  const n = smooth(r, 4, top ? 4 : 8);
  each(t, (x, y) => {
    const stretch = top ? at(x, y) : at(x, y), up = at(x, wrap(y - 1));
    if (stretch.edge < 0.95) return scale(BLACK[0], grain(r, 0.08));
    const lit = up.edge < 0.95 || up.who !== stretch.who ? 0.86 : 0.42 + n(x, y) * 0.22 - (stretch.who % 3) * 0.05;
    return scale(pick(BLACK, lit), grain(r, 0.05));
  });
}
/** A smooth face with a lit rim above and to the left, a dark one below and to the right. */
export function dressed(t: Tile, r: Random, tones: RGB[], rim = true): void {
  const n = smooth(r, 4, 4);
  each(t, (x, y) => {
    if (rim && (y === 15 || x === 15)) return scale(tones[0], grain(r));
    if (rim && (y === 0 || x === 0)) return scale(tones[tones.length - 1], grain(r));
    return scale(pick(tones, 0.5 + n(x, y) * 0.2), grain(r, 0.03));
  });
}

function stones(make: Make, r: Random): void {
  make('netherrack', netherrack);
  make('nether_quartz_ore', (t) => ore(t, r, [[2, 1, ['.lb.', 'lbbd', '.bd.']], [9, 0, ['lb', 'bd']], [11, 4, ['.lb', 'lbd', 'bd.']], [5, 6, ['ll..', '.bbd', '..bd']], [0, 9, ['lb', 'bd', 'd.']], [9, 9, ['.ll.', 'lbbd', 'bbd.', '.d..']], [4, 12, ['lbb', '.dd']], [14, 13, ['lb', 'd.']]], { l: [252, 247, 242], b: [228, 214, 206], d: [184, 160, 150] }));
  make('nether_gold_ore', (t) => ore(t, r, [[2, 2, ['.ll', 'lbb', 'bbd']], [8, 1, ['lb', 'bd']], [11, 5, ['.lb.', 'lbbb', 'bbdd', '.d..']], [4, 7, ['lb', 'bd']], [1, 10, ['.lb', 'lbd', 'bd.']], [7, 11, ['llb.', 'bbbd', '.dd.']], [14, 13, ['l', 'd']], [14, 0, ['lb']]], { l: [255, 246, 160], b: [250, 200, 58], d: [200, 128, 26] }));

  make('nether_bricks', (t) => brickwork(t, r, BRICK, BRICK_GAP));
  make('red_nether_bricks', (t) => brickwork(t, r, RED, [34, 4, 6], BRICK));
  make('cracked_nether_bricks', (t) => { brickwork(t, r, BRICK, BRICK_GAP); cracks(t, [16, 7, 9], [74, 42, 47], CRACKS); });
  make('chiseled_nether_bricks', (t) => {
    // A smooth stone with the face of a wither cut into it.
    dressed(t, r, BRICK);
    const rows = ['................', '................', '..hhhhhhhhhhhh..', '..h..........d..', '..h.dd....dd.d..', '..h.dgd..dgd.d..', '..h.ddd..ddd.d..', '..h....dd....d..', '..h...d..d...d..', '..h.dddddddd.d..', '..h.dhdhdhdh.d..', '..h.dddddddd.d..', '..h..........d..', '..dddddddddddd..'];
    rows.forEach((row, y) => [...row].forEach((k, x) => { if (k === 'd') t.set(x, y, BRICK_GAP); else if (k === 'h') t.set(x, y, [82, 46, 51]); else if (k === 'g') t.set(x, y, [120, 40, 30]); }));
  });

  make('blackstone', (t) => blackstone(t, r, false));
  make('blackstone_top', (t) => blackstone(t, r, true));
  make('gilded_blackstone', (t) => {
    blackstone(t, r, false);
    for (const [x, y, n] of [[2, 1, 2], [9, 2, 3], [13, 5, 1], [4, 6, 3], [11, 9, 2], [1, 11, 1], [7, 12, 3], [14, 13, 2]]) for (let k = 0; k < n; k++) {
      const px = wrap(x + k), py = wrap(y + (k & 1));
      t.set(px, py, k === 0 ? [255, 226, 104] : [232, 160, 40]); t.set(px, wrap(py + 1), k === n - 1 ? [120, 66, 18] : [180, 106, 26]);
    }
  });
  make('polished_blackstone', (t) => dressed(t, r, POLISHED));
  make('polished_blackstone_bricks', (t) => brickwork(t, r, POLISHED, BLACK[0]));
  make('cracked_polished_blackstone_bricks', (t) => { brickwork(t, r, POLISHED, BLACK[0]); cracks(t, [18, 15, 19], [82, 76, 85], CRACKS); });
  make('chiseled_polished_blackstone', (t) => {
    // The snout of a piglin, tusks and all.
    dressed(t, r, POLISHED);
    ['................', '................', '..dddddddddddd..', '..d..........h..', '..d.dd....dd.h..', '..d.dd....dd.h..', '..d..........h..', '..d.dddddddd.h..', '..d.d.dhhd.d.h..', '..d.d.dhhd.d.h..', '..d.dddddddd.h..', '..d.hd....dh.h..', '..d.h......h.h..', '..hhhhhhhhhhhh..']
      .forEach((row, y) => [...row].forEach((k, x) => { if (k === 'd') t.set(x, y, [24, 21, 27]); else if (k === 'h') t.set(x, y, [88, 82, 92]); }));
  });

  // Basalt: columns that cooled side by side; their ends fit together.
  const column = (t: Tile, tones: RGB[], widths: number[], rough: number) => {
    const n = smooth(r, 8, 3), at: [number, number][] = [];
    for (const w of widths) for (let k = 0; k < w; k++) at.push([k, w]);
    each(t, (x, y) => {
      const [k, w] = at[x];
      if (k === w - 1) return scale(tones[0], grain(r, 0.08));
      return scale(pick(tones, (k === 0 ? 0.82 : 0.6 - (k / w) * 0.3) + n(x, y) * rough), grain(r, 0.04));
    });
  };
  const ASH: RGB[] = [[46, 45, 50], [64, 63, 69], [78, 77, 83], [94, 93, 99], [112, 111, 117]];
  make('basalt_side', (t) => {
    column(t, ASH, [3, 2, 4, 2, 3, 2], 0.42);
    for (const [x, y, w] of [[0, 5, 2], [7, 11, 3], [12, 2, 2]]) for (let k = 0; k < w; k++) { t.set(x + k, y, ASH[0]); t.set(x + k, wrap(y + 1), ASH[4]); }
  });
  make('basalt_top', (t) => {
    const at = cells([[4, 4], [12, 3], [8, 9.5], [1, 11], [14.5, 11.5], [5, 15]]), n = smooth(r, 5, 5);
    each(t, (x, y) => { const c = at(x, y); return scale(c.edge < 1 ? ASH[0] : pick(ASH, 0.74 - c.near * 0.07 + n(x, y) * 0.1), grain(r, 0.05)); });
  });
  make('polished_basalt_side', (t) => {
    column(t, ASH, [2, 4, 4, 4, 2], 0.08);
    for (let x = 0; x < S; x++) { t.set(x, 0, ASH[4]); t.set(x, 15, ASH[0]); }
  });
  make('polished_basalt_top', (t) => each(t, (x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    return scale(d > 7 ? ASH[1] : d > 6 ? ASH[4] : d > 5 ? ASH[0] : pick(ASH, 0.66 - ((Math.floor(d) & 1) ? 0.2 : 0)), grain(r, 0.04));
  }));
  make('smooth_basalt', (t) => { const n = smooth(r, 6, 6), m = smooth(r, 3, 4); each(t, (x, y) => scale(pick(ASH.slice(0, 4), 0.55 + n(x, y) * 0.3 + m(x, y) * 0.2), grain(r, 0.04))); });

  const BONE: RGB[] = [[150, 144, 116], [196, 190, 160], [222, 217, 194], [236, 232, 214]];
  make('bone_block_side', (t) => {
    each(t, (x, y) => scale(x === 0 || x === 15 ? BONE[1] : pick(BONE.slice(1), 0.75 - (x % 5 === 4 ? 0.55 : 0) + (y === 0 ? 0.2 : 0)), grain(r, 0.03)));
    for (const [x, y, h] of [[2, 3, 3], [7, 1, 2], [12, 4, 4], [6, 8, 4], [2, 11, 3], [11, 12, 2]]) for (let k = 0; k < h; k++) { t.set(x, y + k, BONE[0]); t.set(x + 1, y + k, BONE[3]); }
  });
  make('bone_block_top', (t) => each(t, (x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    return scale(d > 7 ? BONE[1] : d > 5 ? BONE[3] : d > 4 ? BONE[0] : pick([[176, 168, 134], BONE[1], BONE[2]], r.next()), grain(r, 0.03));
  }));

  const SOIL: RGB[] = [[52, 38, 30], [66, 49, 39], [77, 58, 47], [90, 69, 56]];
  make('soul_soil', (t) => {
    const n = smooth(r, 5, 5), m = smooth(r, 9, 9);
    each(t, (x, y) => scale(pick(SOIL, 0.52 + n(x, y) * 0.34 + m(x, y) * 0.24), grain(r, 0.04)));
    for (const [x, y] of [[3, 3], [11, 6], [5, 12], [13, 13]]) { t.set(x, y, SOIL[0]); t.set(x + 1, y, SOIL[0]); t.set(x, y + 1, [40, 28, 22]); t.set(x + 1, y + 1, SOIL[3]); }
  });

  // Magma: a dark crust that breathes, its cracks brightest and dimmest in turn.
  const crust = cells([[3, 3], [10, 2], [14, 7], [7, 8], [2, 10], [11, 12], [6, 14]]), heat = smooth(new Random(0x3a9), 4, 4), rock = smooth(new Random(0x3aa), 8, 8);
  for (let f = 0; f < 12; f++) make(`magma_block_${f}`, (t) => {
    const q = new Random(0x77), pulse = Math.sin((f / 12) * Math.PI * 2);
    each(t, (x, y) => {
      const c = crust(x, y), glow = Math.max(0, 1.35 - c.edge) * (0.8 + heat(x, y) * 0.35 + pulse * 0.13 * (heat(y, x) > 0 ? 1 : -1));
      const dark = scale(pick([[62, 22, 12], [84, 32, 16], [106, 42, 20]], 0.5 + rock(x, y) * 0.5), grain(q, 0.05));
      return glow > 0.95 ? [255, 206, 92] : glow > 0.62 ? [252, 146, 38] : glow > 0.34 ? [206, 86, 22] : glow > 0.12 ? mixc(dark, [160, 58, 18], 0.6) : dark;
    });
  });

  make('crying_obsidian', (t) => {
    const n = smooth(r, 6, 6);
    each(t, (x, y) => scale(pick([[10, 6, 20], [22, 12, 40], [36, 18, 66]], 0.5 + n(x, y) * 0.55), grain(r, 0.12)));
    const P: RGB = [130, 40, 226], L: RGB = [186, 98, 255], W: RGB = [226, 178, 255], D: RGB = [74, 20, 140];
    for (const [x, y, h] of [[2, 1, 4], [6, 5, 5], [10, 1, 3], [13, 6, 5], [3, 10, 4], [9, 11, 4]]) for (let k = 0; k < h; k++) {
      t.set(x, wrap(y + k), k === 0 ? W : k < h - 1 ? L : P); if (k < 2) t.set(x + 1, wrap(y + k), P); if (k === 0 && x > 0) t.set(x - 1, wrap(y + 1), D);
    }
  });

  // Ancient debris: old plates pressed together; cut across, they coil.
  const DEBRIS: RGB[] = [[52, 35, 32], [74, 51, 46], [97, 68, 61], [122, 90, 80], [146, 112, 98]];
  make('ancient_debris_side', (t) => {
    const n = smooth(r, 4, 16);
    each(t, (x, y) => {
      const band = [0, 1, 1, 2, 0, 1, 2, 2, 0, 1, 1, 2, 0, 1, 2, 2][y], shift = n(x, y);
      return scale(band === 0 && shift > -0.45 ? DEBRIS[0] : pick(DEBRIS, 0.42 + band * 0.14 + shift * 0.2), grain(r, 0.05));
    });
    for (const [x, y, w] of [[2, 2, 4], [9, 6, 5], [4, 10, 3], [11, 13, 4], [0, 14, 3]]) for (let k = 0; k < w; k++) t.set(wrap(x + k), y, k === 0 || k === w - 1 ? DEBRIS[2] : DEBRIS[4]);
  });
  make('ancient_debris_top', (t) => each(t, (x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), turn = Math.atan2(y - 7.5, x - 7.5) / (Math.PI * 2) + 0.5, coil = (d - turn * 2 + 8) % 2;
    return scale(d > 7 ? DEBRIS[1] : coil < 0.95 ? DEBRIS[1] : pick(DEBRIS.slice(2), 0.7 - d * 0.05), grain(r, 0.06));
  }));

  const metal = (name: string, tones: RGB[], shine: RGB) => make(name, (t) => {
    each(t, (x, y) => {
      const e = Math.min(x, y, 15 - x, 15 - y);
      if (e === 0) return x === 15 || y === 15 ? tones[0] : tones[3];
      if (e === 1) return x === 14 || y === 14 ? tones[1] : tones[2];
      const s = (x + y * 2) % 13;
      return scale(s < 2 ? tones[3] : s < 7 ? tones[2] : mixc(tones[1], tones[2], 0.5), grain(r, 0.025));
    });
    for (const [x, y] of [[2, 2], [3, 2], [2, 3], [11, 4], [10, 5], [5, 11]]) t.set(x, y, shine);
  });
  metal('gold_block', [[186, 112, 20], [222, 156, 34], [250, 206, 58], [255, 232, 110]], [255, 252, 206]);
  metal('netherite_block', [[38, 33, 36], [56, 50, 53], [70, 64, 67], [88, 80, 82]], [116, 104, 104]);
}

function quartz(make: Make, r: Random): void {
  const Q: RGB[] = [[196, 186, 178], [220, 212, 204], [236, 230, 223], [246, 242, 237]];
  const plain: (t: Tile) => void = (t) => { const n = smooth(r, 4, 5); each(t, (x, y) => scale(pick(Q.slice(1), 0.6 + n(x, y) * 0.3), grain(r, 0.012))); };
  const frame = (t: Tile, lo = 0, hi = 15) => { for (let k = lo; k <= hi; k++) { t.set(k, hi, Q[0]); t.set(hi, k, Q[0]); t.set(k, lo, Q[3]); t.set(lo, k, Q[3]); } };
  make('quartz_block_side', (t) => { plain(t); frame(t); });
  make('quartz_block_top', (t) => { plain(t); frame(t); for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) t.set(x, y, Q[0]); });
  make('quartz_block_bottom', plain);
  make('quartz_bricks', (t) => brickwork(t, r, [Q[1], Q[2], Q[2], Q[3]], [190, 178, 168]));
  make('chiseled_quartz_block', (t) => {
    plain(t); frame(t);
    ['', '', '..dddddddddddd..', '..d..........h..', '..d.dddddddd.h..', '..d.d......h.h..', '..d.d.dddd.h.h..', '..d.d.d..h.h.h..', '..d.d.dhhh.h.h..', '..d.d......h.h..', '..d.dhhhhhhh.h..', '..d..........h..', '..dhhhhhhhhhhh..']
      .forEach((row, y) => [...row].forEach((k, x) => { if (k === 'd') t.set(x, y + 1, [186, 174, 164]); else if (k === 'h') t.set(x, y + 1, [255, 253, 250]); }));
  });
  make('chiseled_quartz_block_top', (t) => { plain(t); frame(t); for (let k = 3; k <= 12; k++) { t.set(k, 3, Q[0]); t.set(3, k, Q[0]); t.set(k, 12, [255, 253, 250]); t.set(12, k, [255, 253, 250]); } });
  make('quartz_pillar', (t) => {
    each(t, (x) => scale([Q[0], Q[3], Q[2], Q[1], Q[3], Q[2], Q[1], Q[3], Q[2], Q[1], Q[3], Q[2], Q[1], Q[3], Q[2], Q[0]][x], grain(r, 0.012)));
    for (let x = 0; x < S; x++) { t.set(x, 0, Q[3]); t.set(x, 15, Q[0]); }
  });
  make('quartz_pillar_top', (t) => each(t, (x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    return scale(d > 7 ? Q[1] : d > 6 ? Q[3] : d > 5 ? Q[0] : d > 2 ? Q[2] : d > 1 ? Q[0] : Q[3], grain(r, 0.012));
  }));
}

/** What makes the two forests differ. */
interface Wood { bark: RGB[]; vein: RGB[]; plank: RGB[]; nylium: RGB[]; wart: RGB[] }
const WOOD: Record<'crimson' | 'warped', Wood> = {
  crimson: {
    bark: [[52, 16, 24], [70, 22, 31], [88, 28, 38], [106, 36, 46]], vein: [[124, 26, 32], [168, 40, 40], [206, 66, 52]],
    plank: [[66, 28, 44], [90, 41, 61], [104, 49, 72], [122, 60, 85]], nylium: [[92, 16, 20], [124, 26, 28], [150, 34, 34], [184, 52, 46]], wart: [[78, 2, 4], [104, 4, 6], [126, 8, 8], [152, 18, 16]],
  },
  warped: {
    bark: [[38, 34, 54], [50, 48, 70], [60, 60, 84], [74, 74, 98]], vein: [[16, 96, 94], [22, 134, 124], [44, 176, 156]],
    plank: [[24, 70, 70], [36, 92, 90], [44, 108, 104], [58, 130, 124]], nylium: [[20, 82, 76], [28, 106, 96], [36, 130, 114], [62, 160, 136]], wart: [[10, 82, 86], [16, 104, 106], [24, 126, 124], [44, 150, 144]],
  },
};

function forests(make: Make, r: Random): void {
  for (const wood of ['crimson', 'warped'] as const) {
    const w = WOOD[wood], red = wood === 'crimson';
    make(`${wood}_nylium`, (t) => {
      const n = smooth(r, 6, 6), m = smooth(r, 10, 10);
      each(t, (x, y) => scale(pick(w.nylium, 0.5 + n(x, y) * 0.34 + m(x, y) * 0.34), grain(r, 0.05)));
      for (let i = 0; i < 7; i++) t.set(r.nextInt(S), r.nextInt(S), red ? [216, 86, 66] : [104, 200, 172]);
      for (let i = 0; i < 5; i++) t.set(r.nextInt(S), r.nextInt(S), RACK[1]);
    });
    make(`${wood}_nylium_side`, (t) => {
      netherrack(t);
      const deep = [3, 4, 3, 2, 3, 5, 4, 3, 2, 3, 4, 3, 5, 4, 2, 3];
      for (let x = 0; x < S; x++) for (let y = 0; y < deep[x]; y++) t.set(x, y, scale(y === 0 ? w.nylium[3] : y === deep[x] - 1 ? w.nylium[0] : w.nylium[1 + r.nextInt(2)], grain(r, 0.05)));
    });
    // The bark, with something still running through it.
    const bark = smooth(r, 8, 3), veins = [[2, 0], [7, 5], [12, 10]] as const, seed = 0x91 + (red ? 0 : 1);
    for (let f = 0; f < 16; f++) make(`${wood}_stem_${f}`, (t) => {
      const q = new Random(seed);
      each(t, (x, y) => scale(pick(w.bark, 0.52 + bark(x, y) * 0.34 - (x % 5 === 0 ? 0.3 : x % 5 === 1 ? -0.16 : 0)), grain(q, 0.05)));
      for (const [x0, phase] of veins) for (let y = 0; y < S; y++) {
        const x = x0 + [0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 2, 2, 1, 1, 0, 0][(y + phase) & 15];
        // A brighter stretch climbs each vein as the frames go by.
        const run = (y + phase + f) & 15, glow = run < 3 ? 2 : run < 7 ? 1 : 0;
        if (((y + phase * 3) % 11) === 7 && glow === 0) continue;
        t.set(x, y, w.vein[glow]); t.set(x + 1, y, w.bark[0]);
      }
    });
    make(`${wood}_stem_top`, (t) => each(t, (x, y) => {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), k = Math.floor(d);
      if (k === 7) return scale(w.bark[1 + ((x + y) & 1)], grain(r, 0.06));
      return scale(k === 6 ? w.plank[0] : k & 1 ? w.plank[1] : w.plank[3], grain(r, 0.05));
    }));
    make(`${wood}_planks`, (t) => {
      const n = smooth(r, 3, 16);
      each(t, (x, y) => {
        const row = y >> 2, by = y & 3, end = [5, 13, 2, 10][row];
        if (by === 3) return scale(w.plank[0], grain(r, 0.05));
        if (x === end) return scale(w.plank[0], 1.12);
        return scale(pick(w.plank.slice(1), (by === 0 ? 0.75 : 0.42) + n(x, y) * 0.3), grain(r, 0.03));
      });
      for (const [x, y] of [[1, 1], [9, 5], [14, 9], [6, 13]]) { t.set(x, y, w.plank[0]); t.set(x + 1, y, w.plank[3]); }
    });
    make(red ? 'nether_wart_block' : 'warped_wart_block', (t) => {
      const at = cells([[2, 2], [7, 1], [12, 3], [4, 6], [9.5, 6], [15, 7], [1.5, 10], [6.5, 11], [12, 10.5], [3.5, 14.5], [9.5, 15], [14.5, 14]]);
      each(t, (x, y) => { const c = at(x, y); return scale(c.edge < 0.8 ? w.wart[0] : pick(w.wart, 0.95 - c.near * 0.22 - (y & 1) * 0.05), grain(r, 0.05)); });
    });

    // Doors and trapdoors: crimson ones braced and slotted, warped ones with rounded panes.
    const doorAt = (x: number, y: number, g: number): RGB | null => {
      const p = w.plank;
      if (x === 0 || x === 15 || y === 0 || y === 31) return scale(p[0], g);
      if (red) {
        if (y >= 3 && y <= 12 && (x === 4 || x === 5 || x === 10 || x === 11) && y !== 7 && y !== 8) return null;
        if (y === 15 || y === 16 || y === 28) return scale(p[0], g);
        return scale(x === 7 || x === 8 ? p[0] : x % 4 === 1 ? p[3] : p[2], g);
      }
      const dx = Math.abs(x - 7.5);
      if (y >= 3 && y <= 12 && dx < 5 && dx > 0.6 && Math.hypot(Math.max(0, dx - 2.4), Math.max(0, Math.abs(y - 7.5) - 2)) < 2.5) return null;
      if (y === 14 || y === 15 || (y > 17 && y < 29 && (x === 3 || x === 12)) || y === 18 || y === 28) return scale(p[0], g);
      return scale((x + (y >> 2)) % 5 === 1 ? p[3] : p[2], g);
    };
    const g: number[] = Array.from({ length: 512 }, () => grain(r, 0.04));
    const half = (t: Tile, y0: number) => {
      clear(t);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = doorAt(x, y + y0, g[(y + y0) * 16 + x]); if (c) t.set(x, y, c); }
      if (y0) { t.set(12, 1, [60, 60, 64]); t.set(12, 2, [96, 96, 100]); t.set(13, 2, [60, 60, 64]); }
    };
    make(`${wood}_door_top`, (t) => half(t, 0));
    make(`${wood}_door_bottom`, (t) => half(t, 16));
    make(`${wood}_door`, (t) => { clear(t); for (let y = 0; y < S; y++) for (let x = 0; x < 8; x++) { const c = doorAt(Math.min(15, x * 2), y * 2, g[y * 32 + x * 2]); if (c) t.set(x + 4, y, c); } });
    make(`${wood}_trapdoor`, (t) => {
      clear(t);
      const p = w.plank;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const e = Math.min(x, y, 15 - x, 15 - y);
        const hole = red ? (x > 3 && x < 7 || x > 8 && x < 12) && (y > 3 && y < 7 || y > 8 && y < 12) : e > 3 && Math.abs(x - 7.5) + Math.abs(y - 7.5) > 1.5 && Math.hypot(x - 7.5, y - 7.5) < 4.2;
        if (hole) continue;
        t.set(x, y, scale(e === 0 ? p[0] : e === 1 ? p[3] : (x + y) % 7 === 0 ? p[1] : p[2], grain(r, 0.04)));
      }
    });
  }

  make('crimson_fungus', (t) => art(t, r, ['', '', '', '', '', '', '.....RRRRR......', '...RRrrOrrRR....', '..RrrrrrrrOrR...', '..rOrrdrrrrrd...', '..ddd.dssd.dd...', '......dsS.......', '.......sS..o....', '...o...sS.oOo...', '...O...sS..s....', '...s..dsS..s....'],
    { R: [196, 40, 34], r: [156, 22, 24], d: [96, 10, 16], O: [255, 158, 60], o: [232, 104, 36], s: [226, 176, 140], S: [166, 110, 92] }));
  make('warped_fungus', (t) => art(t, r, ['', '', '', '', '......TTT.......', '.....TtttTT.....', '.....tttOttd....', '...TTtttttdd....', '..TtOtdssd......', '..ttdd.sS.......', '......dsS.TTo...', '.......sSTttd...', '.......sS.sd....', '..o....sSss.....', '..O....sS.......', '..s...dsS.......'],
    { T: [54, 196, 176], t: [24, 146, 136], d: [12, 86, 88], O: [255, 150, 56], o: [236, 110, 34], s: [120, 96, 106], S: [78, 58, 74] }));
  const strands = (t: Tile, blades: [number, number, number, number][], tones: RGB[]) => {
    clear(t);
    for (const [x0, h, lean, tone] of blades) for (let k = 0; k < h; k++) {
      const x = Math.round(x0 + lean * (k / h) ** 1.6 * 4), c = tones[Math.min(tones.length - 1, tone + (k > h - 3 ? 1 : 0))];
      t.set(x, 15 - k, scale(c, 0.78 + 0.24 * (k / h) + r.next() * 0.05));
    }
  };
  make('crimson_roots', (t) => { strands(t, [[2, 7, -0.4, 0], [3, 11, -0.3, 1], [5, 9, 0.3, 0], [6, 13, -0.4, 1], [8, 8, 0.2, 0], [8, 12, 0.5, 2], [10, 10, -0.2, 1], [11, 13, 0.4, 0], [13, 8, 0.4, 2], [14, 6, 0.3, 1]], [[110, 14, 18], [150, 26, 26], [190, 52, 38], [226, 92, 54]]); });
  make('warped_roots', (t) => { strands(t, [[1, 6, -0.2, 0], [3, 10, -0.4, 1], [4, 13, 0.2, 0], [6, 8, -0.3, 2], [7, 12, 0.3, 1], [9, 13, -0.3, 0], [10, 9, 0.5, 1], [12, 12, 0.2, 2], [13, 8, 0.5, 0], [14, 10, 0.2, 1]], [[14, 92, 92], [22, 122, 116], [38, 156, 142], [84, 200, 176]]); });
  make('nether_sprouts', (t) => { strands(t, [[1, 3, 0.1, 0], [3, 5, -0.2, 1], [4, 3, 0.2, 0], [6, 4, 0.1, 2], [8, 6, -0.1, 1], [9, 3, 0.3, 0], [11, 5, 0.2, 1], [12, 3, -0.2, 2], [14, 5, 0.1, 0]], [[18, 104, 100], [26, 138, 126], [54, 178, 158], [98, 214, 186]]); });

  // Vines: a tip with its last buds, and the stalk that goes on through every cell.
  const vine = (t: Tile, stalk: RGB[], bud: RGB[], from: number, to: number, tipAt: 'low' | 'high' | null) => {
    clear(t);
    for (let y = from; y < to; y++) {
      const x = [7, 7, 8, 8, 8, 7, 7, 6][(y + 1) & 7];
      t.set(x, y, stalk[1]); t.set(x + 1, y, stalk[0]);
      const side = (y >> 2) & 1 ? 1 : -1;
      if ((y & 3) === 1) { t.set(x + (side > 0 ? 2 : -1), y, bud[1]); t.set(x + (side > 0 ? 3 : -2), y, bud[2]); t.set(x + (side > 0 ? 3 : -2), y - 1, bud[1]); }
      if ((y & 3) === 2) { t.set(x + (side > 0 ? 2 : -1), y, bud[0]); t.set(x + (side > 0 ? 4 : -3), y - 1, bud[0]); }
    }
    if (tipAt) for (const [dx, dy, k] of [[0, 0, 2], [1, 0, 1], [0, 1, 1], [1, 1, 0], [-1, 0, 1], [2, 0, 0]]) t.set(7 + dx, tipAt === 'low' ? to - 1 + dy : from - dy, bud[k]);
  };
  const HANG: RGB[] = [[84, 8, 12], [122, 16, 16]], HANG_BUD: RGB[] = [[122, 10, 12], [176, 30, 24], [226, 92, 44]];
  const TWIST: RGB[] = [[10, 88, 84], [18, 122, 110]], TWIST_BUD: RGB[] = [[16, 112, 104], [30, 156, 138], [96, 212, 182]];
  make('weeping_vines', (t) => vine(t, HANG, HANG_BUD, 0, 13, 'low'));
  make('weeping_vines_plant', (t) => vine(t, HANG, HANG_BUD, 0, 16, null));
  make('twisting_vines', (t) => vine(t, TWIST, TWIST_BUD, 4, 16, 'high'));
  make('twisting_vines_plant', (t) => vine(t, TWIST, TWIST_BUD, 0, 16, null));

  make('shroomlight', (t) => {
    const at = cells([[3, 3], [9.5, 2], [14.5, 5.5], [6.5, 8], [1, 9.5], [12, 11], [5.5, 14]]), n = smooth(r, 7, 7);
    each(t, (x, y) => { const c = at(x, y); return scale(pick([[178, 78, 30], [226, 116, 48], [246, 156, 74], [255, 196, 112], [255, 232, 168]], Math.min(0.99, c.edge * 0.17 + 0.18 + n(x, y) * 0.16 - c.near * 0.02)), grain(r, 0.02)); });
  });
}

/** A run of frames that ends where it began. */
function loop(n: number, blend: number, warm: number, step: () => Float32Array): Float32Array[] {
  for (let i = 0; i < warm; i++) step();
  const run = Array.from({ length: n + blend }, () => step().slice());
  return run.slice(0, n).map((f, i) => (i >= blend ? f : f.map((v, k) => run[n + i][k] * (1 - i / blend) + v * (i / blend))));
}

function lights(make: Make, r: Random): void {
  // Soul fire burns like fire does, only blue.
  const H = 20;
  let cur = new Float32Array(S * H), next = new Float32Array(S * H);
  loop(32, 8, 120, () => {
    for (let x = 0; x < S; x++) for (let y = 0; y < H; y++) {
      let n = 18, f = cur[x + ((y + 1) % H) * S] * n;
      for (let i = x - 1; i <= x + 1; i++) for (let j = y; j <= y + 1; j++) { if (i >= 0 && j >= 0 && i < S && j < H) f += cur[i + j * S]; n++; }
      next[x + y * S] = y >= H - 1 ? r.next() ** 3 * 4 + r.next() * 0.1 + 0.2 : f / (n * 1.06);
    }
    [cur, next] = [next, cur];
    return cur;
  }).forEach((heat, k) => make(`soul_fire_${k}`, (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const f = Math.min(1, heat[x + y * S] * 1.8);
      if (f >= 0.5) t.set(x, y, [f ** 16 * 190, 40 + f ** 3 * 206, Math.min(255, 118 + f * 134)]);
    }
  }));
  make('soul_torch', (t) => {
    clear(t);
    for (let k = 0; k < 8; k++) { t.set(7, 8 + k, scale([134, 101, 56], k & 1 ? 0.92 : 1.02 - k * 0.015)); t.set(8, 8 + k, scale([101, 76, 42], k & 1 ? 0.92 : 1.02 - k * 0.015)); }
    t.set(7, 6, [222, 255, 255]); t.set(8, 6, [150, 246, 250]); t.set(7, 7, [92, 220, 236]); t.set(8, 7, [40, 164, 206]);
  });

  /** Two whirls that turn into each other (the portal of the game's early days was made this way too). */
  const swirl = (x: number, y: number, frame: number, frames: number, q: number): RGB => {
    let f = 0;
    for (let arm = 0; arm < 2; arm++) {
      let dx = ((x - arm * 8) / S) * 2, dy = ((y - arm * 8) / S) * 2;
      if (dx < -1) dx += 2; if (dx >= 1) dx -= 2; if (dy < -1) dy += 2; if (dy >= 1) dy -= 2;
      const m = dx * dx + dy * dy, a = Math.atan2(dy, dx) + ((frame / frames) * Math.PI * 2 - m * 10 + arm * 2) * (arm * 2 - 1);
      f += ((Math.sin(a) + 1) / 2 / (m + 1)) * 0.5;
    }
    f += q * 0.1;
    return [f * f * 200 + 55, f ** 4 * 255, f * 100 + 155];
  };
  for (let k = 0; k < 32; k++) make(`nether_portal_${k}`, (t) => {
    const q = new Random(0x90 + k);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = swirl(x, y, k, 32, q.next()); t.set(x, y, c, 128 + (c[2] - 155) * 1.05); }
  });

  // The respawn anchor: crying obsidian in a frame, a dial of four lights on each side, a small portal on top.
  const frame = (t: Tile) => {
    const n = smooth(new Random(0xa7c), 5, 5), q = new Random(0xa7d);
    each(t, (x, y) => scale(pick([[14, 8, 26], [30, 16, 52], [46, 24, 78]], 0.5 + n(x, y) * 0.5), grain(q, 0.08)));
    for (let k = 0; k < S; k++) for (const [x, y] of [[k, 0], [k, 15], [0, k], [15, k]]) t.set(x, y, scale(k % 5 === 2 ? [142, 60, 214] : [62, 36, 96], grain(q)));
  };
  for (let charge = 0; charge <= 4; charge++) make(`respawn_anchor_side${charge}`, (t) => {
    frame(t);
    for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 7.5, y - 7.5) < 5.1) t.set(x, y, Math.hypot(x - 7.5, y - 7.5) > 4 ? [84, 50, 120] : [18, 10, 30]);
    [[7, 4], [10, 7], [7, 10], [4, 7]].forEach(([x, y], k) => { for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) t.set(x + a, y + b, k < charge ? (a + b ? [255, 190, 84] : [255, 244, 190]) : [52, 34, 70]); });
    if (charge === 4) for (let a = 7; a < 9; a++) for (let b = 7; b < 9; b++) t.set(a, b, [240, 200, 255]);
  });
  const top = (t: Tile, inside: (x: number, y: number) => RGB) => { frame(t); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) t.set(x, y, x === 2 || y === 2 || x === 13 || y === 13 ? [96, 58, 138] : inside(x, y)); };
  for (let k = 0; k < 16; k++) make(`respawn_anchor_top_${k}`, (t) => { const q = new Random(k); top(t, (x, y) => swirl(x, y, k, 16, q.next())); });
  make('respawn_anchor_top_off', (t) => { const q = new Random(5); top(t, () => scale([22, 12, 36], grain(q, 0.2))); });
  make('respawn_anchor_bottom', frame);

  // The cage of a spawner.
  make('spawner', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const up = x % 5 === 0, across = y % 5 === 0;
      if (!up && !across) continue;
      const knot = up && across, rim = x === 0 || y === 0 || x === 15 || y === 15;
      t.set(x, y, scale(knot ? [74, 96, 118] : rim ? [38, 50, 64] : up ? [52, 68, 86] : [30, 41, 54], grain(r, 0.08)));
    }
  });

  // The skull of a wither skeleton: eight pixels a side, at columns 4 to 11 of the lower half.
  const skull = (t: Tile, rows: string[]) => {
    clear(t);
    const K: Record<string, RGB> = { a: [32, 32, 32], b: [44, 44, 44], c: [58, 58, 58], d: [74, 74, 74], o: [10, 10, 10], g: [22, 22, 22] };
    rows.forEach((row, y) => [...row].forEach((k, x) => t.set(x + 4, y + 8, scale(K[k], grain(r, 0.05)))));
    // Above it the crown again, for whatever looks at the upper half.
    rows.forEach((_, y) => { for (let x = 0; x < 8; x++) t.set(x + 4, y, scale(K[(x * 3 + y * 5) % 7 < 2 ? 'c' : 'b'], grain(r, 0.05))); });
  };
  make('wither_skeleton_skull_front', (t) => skull(t, ['bccdccbb', 'bcbbbccb', 'bbbbbbbb', 'boobboob', 'boogboob', 'bbbggbbb', 'aogogoga', 'abababab']));
  make('wither_skeleton_skull_side', (t) => skull(t, ['bccccbbb', 'bbbcccbb', 'bbbbbbba', 'abbcbbba', 'abbbbbaa', 'aabbbaaa', 'gabababa', 'gggabaag']));
  make('wither_skeleton_skull_top', (t) => skull(t, ['bccccccb', 'cdccccbb', 'ccccbcbb', 'cbcccccb', 'ccccdccb', 'bcbccccb', 'bccccbbb', 'bbbbbbbb']));
}

function items(make: Make, r: Random): void {
  make('quartz', (t) => art(t, r, ['', '', '.........oo.....', '........osso....', '...oo...oslbo...', '..osso..oslbo...', '..oslo.osslbo...', '..oslboosllbo...', '...olbosslbdo...', '...oslbslbbdo...', '....osslbbdo....', '....oslbbddo....', '.....olbddo.....', '......oooo......'], { o: [128, 108, 100], d: [188, 170, 160], b: [220, 208, 200], l: [240, 233, 228], s: [255, 254, 252] }));
  make('nether_brick', (t) => art(t, r, ['', '', '', '', '..........ooo...', '.......ooolllo..', '....ooossllllbo.', '..ooslllllllbddo', '.osllllllllbdddo', '.oblllllbbdddddo', '.obbbllbdddddoo.', '.odbbbbddddoo...', '..odbbbddoo.....', '...oooooo.......'], { o: [22, 10, 13], d: [36, 17, 21], b: [52, 26, 31], l: [70, 38, 43], s: [98, 60, 64] }));
  make('netherite_scrap', (t) => art(t, r, ['', '', '......oo........', '.....ollo..oo...', '....olbbdoolbo..', '...olbbddolbbdo.', '..olbbdoobbbddo.', '..obbdoolbbddo..', '...oddolbbddo...', '....oobbbddo....', '...olobbddo.....', '..olbbooddo.....', '..obbddo.oo.....', '...oodo.........', '.....o..........'], { o: [38, 24, 22], d: [72, 48, 42], b: [102, 72, 62], l: [146, 110, 94] }));
  make('netherite_ingot', (t) => art(t, r, ['', '', '', '', '..........ooo...', '.......ooolllo..', '....ooossllllbo.', '..ooslllllllbddo', '.osllllllllbdddo', '.oblllllbbdddddo', '.obbbllbdddddoo.', '.odbbbbddddoo...', '..odbbbddoo.....', '...oooooo.......'], { o: [24, 20, 22], d: [48, 41, 44], b: [68, 60, 62], l: [90, 80, 82], s: [136, 120, 116] }));
  make('netherite_upgrade_smithing_template', (t) => art(t, r, ['', '..oooooooooooo..', '..ollllllllldo..', '..olbbbbbbbbdo..', '..olbggggggbdo..', '..olbgmmmmgbdo..', '..olbgmGGmgbdo..', '..olbgmGGmgbdo..', '..olbgmmmmgbdo..', '..olbggggggbdo..', '..olbbbggbbbdo..', '..olbbbggbbddo..', '...olbbbbbbdo...', '....oddddddo....', '.....oooooo.....'],
    { o: [20, 14, 18], d: [40, 32, 38], b: [60, 50, 57], l: [86, 74, 82], g: [150, 38, 34], m: [84, 74, 78], G: [246, 200, 70] }));
  make('fire_charge', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 8.5);
      if (d > 5.6) continue;
      const v = Math.sin(x * 1.3 + y * 0.7) + Math.cos(y * 1.5 - x * 0.6);
      t.set(x, y, d > 4.8 ? [44, 26, 18] : v > 1.05 ? [255, 214, 92] : v > 0.35 ? [240, 124, 30] : scale([94, 52, 30], 1.15 - (x + y - 12) * 0.03 + r.next() * 0.1));
    }
    for (const [x, y] of [[6, 2], [9, 1], [11, 3], [4, 3]]) t.set(x, y, [255, 176, 56]);
  });
  make('ender_pearl', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d > 6.1) continue;
      const l = Math.hypot(x - 5.5, y - 5);
      t.set(x, y, d > 5.3 ? [6, 38, 34] : l < 1.3 ? [220, 255, 244] : l < 3 ? [92, 206, 178] : Math.hypot(x - 8.4, y - 8.6) < 2 ? [8, 48, 44] : l < 6 ? [38, 138, 120] : [18, 86, 78]);
    }
  });
  make('warped_fungus_on_a_stick', (t) => {
    clear(t);
    for (let k = 0; k < 11; k++) { t.set(1 + k, 14 - k, [150, 112, 62]); t.set(2 + k, 14 - k, [92, 66, 34]); }
    for (let k = 3; k < 9; k++) t.set(12, k, [206, 206, 214]);
    for (const [row, y] of [['.TTT.', 8], ['TtOtT', 9], ['ttttd', 10], ['.dsd.', 11], ['..s..', 12], ['..S..', 13]] as const) [...row].forEach((k, x) => {
      const c = ({ T: [54, 196, 176], t: [24, 146, 136], d: [12, 86, 88], O: [255, 150, 56], s: [130, 104, 112], S: [84, 62, 78] } as Record<string, RGB>)[k];
      if (c) t.set(x + 10, y, c);
    });
  });
}

export function paintNether(make: Make): void {
  const r = new Random(0x4e7e6);
  stones(make, r); quartz(make, r); forests(make, r); lights(make, r); items(make, r);
}
