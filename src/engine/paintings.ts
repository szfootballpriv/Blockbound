import { PAINTINGS, type PaintingId } from '../mobs/props';

/**
 * The pictures of the paintings, sixteen dots to the block. Every one is this
 * game's own: only names and sizes are those of Java Edition. Each is painted
 * once, when somebody first sees it.
 */
type C = number;
type Pt = readonly [number, number];
const mix = (a: C, b: C, t: number): C => {
  const k = Math.max(0, Math.min(1, t)), m = (s: number) => Math.round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * k);
  return m(16) << 16 | m(8) << 8 | m(0);
};
const dim = (c: C, f: number): C => (f <= 1 ? mix(0, c, f) : mix(c, 0xffffff, f - 1));
const hash = (x: number, y: number, s: number): number => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const soft = (x: number, y: number, s: number): number => {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v;
};
const hills = (x: number, s: number, f: number): number => soft(x / f, 0, s) * 0.65 + soft(x / f * 2.3, 7, s) * 0.35;

class Easel {
  readonly px: Int32Array;
  constructor(readonly w: number, readonly h: number) { this.px = new Int32Array(w * h); }
  at(x: number, y: number): C { return this.px[Math.max(0, Math.min(this.h - 1, y)) * this.w + Math.max(0, Math.min(this.w - 1, x))]; }
  dot(x: number, y: number, c: C, k = 1): void {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    this.px[i] = k >= 1 ? c : mix(this.px[i], c, k);
  }
  each(f: (x: number, y: number, was: C) => C | null): void { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const c = f(x, y, this.px[y * this.w + x]); if (c !== null) this.px[y * this.w + x] = c; } }
  box(x0: number, y0: number, x1: number, y1: number, c: C, k = 1): void { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.dot(x, y, c, k); }
  /** From one colour to the next down the picture, with the dots between two shades scattered. */
  wash(stops: readonly (readonly [number, C])[], y0 = 0, y1 = this.h - 1, seed = 1): void {
    for (let y = y0; y <= y1; y++) for (let x = 0; x < this.w; x++) {
      const t = (y - y0) / Math.max(1, y1 - y0) + (hash(x, y, seed) - 0.5) * 0.07;
      let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
      this.dot(x, y, mix(stops[i][1], stops[i + 1][1], (t - stops[i][0]) / (stops[i + 1][0] - stops[i][0])));
    }
  }
  /** A round thing, lit from the upper left. */
  ball(cx: number, cy: number, r: number, c: C, ry = r, light = 0.35): void {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const u = (x - cx) / (r + 0.25), v = (y - cy) / (ry + 0.25), d = u * u + v * v;
      if (d <= 1) this.dot(x, y, light ? dim(c, 1 + light * (-(u + v) * 0.75 - d * 0.35 + 0.12)) : c);
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: C, thick = 1): void {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 1.5) + 1, r = (thick - 1) / 2;
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) this.dot(x + a, y + b, c); }
  }
  shape(pts: readonly Pt[], c: C | ((x: number, y: number) => C)): void {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, ay] = pts[i], [bx, by] = pts[j]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside; }
      if (inside) this.dot(x, y, typeof c === 'number' ? c : c(x, y));
    }
  }
  /** Everything below a line of hills. */
  land(y: (x: number) => number, c: C | ((x: number, y: number, top: number) => C)): void {
    for (let x = 0; x < this.w; x++) { const top = Math.round(y(x)); for (let j = Math.max(0, top); j < this.h; j++) this.dot(x, j, typeof c === 'number' ? c : c(x, j, top)); }
  }
  art(x0: number, y0: number, rows: readonly string[], ink: Record<string, C>, k = 1): void {
    rows.forEach((r, j) => [...r].forEach((d, i) => { if (ink[d] !== undefined) this.box(x0 + i * k, y0 + j * k, x0 + i * k + k - 1, y0 + j * k + k - 1, ink[d]); }));
  }
  /** Paint on cloth: strokes of the brush, and the picture a little darker to the rim. */
  varnish(seed: number, k = 0.11): void {
    const { w, h } = this;
    this.each((x, y, c) => {
      const stroke = soft(x / 2.6, y / 1.1, seed) - 0.5, thread = (hash(x, y, seed + 3) - 0.5) * 0.35, e = Math.min(x, y, w - 1 - x, h - 1 - y);
      return dim(c, (1 + (stroke + thread) * k * 2) * (e === 0 ? 0.72 : e === 1 ? 0.92 : 1));
    });
  }
}
const leafy = (e: Easel, cx: number, cy: number, r: number, c: C, seed: number, ry = r): void => {
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
    const d = ((x - cx) / r) ** 2 + ((y - cy) / ry) ** 2 + (hash(x, y, seed) - 0.5) * 0.6;
    if (d < 1) e.dot(x, y, dim(c, 0.72 + hash(x, y, seed + 1) * 0.35 + (cy - y) / ry * 0.18));
  }
};
const bloom = (e: Easel, x: number, y: number, r: number, petal: C, heart: C, n = 6): void => {
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + 0.3; e.ball(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.46, petal, r * 0.46, 0.4); }
  e.ball(x, y, Math.max(0.6, r * 0.34), heart);
};
const stars = (e: Easel, seed: number, share: number, below = e.h): void => e.each((x, y) => (y < below && hash(x, y, seed) < share ? mix(0x9fb2d8, 0xffffff, hash(x, y, seed + 1)) : null));
const sea = (e: Easel, y0: number, top: C, deep: C, seed: number, crest: C): void => {
  for (let y = y0; y < e.h; y++) for (let x = 0; x < e.w; x++) {
    const t = (y - y0) / (e.h - y0), wave = soft(x / (3 + t * 5), y / (0.8 + t * 1.6), seed);
    e.dot(x, y, wave > 0.76 ? mix(crest, top, t * 0.4) : mix(top, deep, t * 0.8 + (wave - 0.5) * 0.35));
  }
};
const skullAt = (e: Easel, cx: number, cy: number, r: number, bone: C, hole: C): void => {
  e.ball(cx, cy, r, bone, r * 0.9);
  e.box(Math.round(cx - r * 0.55), Math.round(cy + r * 0.55), Math.round(cx + r * 0.55), Math.round(cy + r * 1.25), dim(bone, 0.9));
  for (const s of [-1, 1]) e.ball(cx + s * r * 0.42, cy + r * 0.12, r * 0.27, hole, r * 0.3, 0);
  e.shape([[cx, cy + r * 0.38], [cx - r * 0.16, cy + r * 0.72], [cx + r * 0.16, cy + r * 0.72]], hole);
  for (let i = -2; i <= 2; i++) e.line(cx + i * r * 0.22, cy + r * 0.92, cx + i * r * 0.22, cy + r * 1.25, dim(bone, 0.45));
};

type Scene = (e: Easel) => void;
const face = (skinTone: C, paint: C, eye: C): Scene => (e) => {
  e.wash([[0, 0x6f5a38], [1, 0x43351f]]);
  e.each((x, y) => ((x < 2 || x > 13 || y < 2 || y > 13) && (x + y) % 3 === 0 ? 0xb98d3f : null));
  e.box(3, 3, 12, 13, skinTone); e.box(4, 2, 11, 2, paint); e.box(3, 3, 12, 4, dim(paint, 0.85));
  for (const x of [4, 9]) { e.box(x, 6, x + 2, 7, 0x241a10); e.dot(x + 1, 6, eye); }
  e.box(7, 7, 8, 9, dim(skinTone, 0.72)); e.box(5, 11, 10, 12, 0x2a1b12);
  for (let i = 5; i < 11; i += 2) e.dot(i, 11, 0xe9ddc0);
  e.box(2, 6, 2, 9, 0xd8a63c); e.box(13, 6, 13, 9, 0xd8a63c);
};

const SCENES: Record<PaintingId, Scene> = {
  kebab(e) {
    e.wash([[0, 0xd9b45a], [0.55, 0xc4833a], [0.56, 0x6d3b22], [1, 0x4a2717]]);
    for (const [x, tilt] of [[3, 1], [7, 0], [11, -1]] as const) {
      e.line(x, 14, x + tilt * 2, 1, 0xe8d5a4);
      for (let i = 0; i < 4; i++) e.ball(x + tilt * (0.5 + i * 0.4), 11 - i * 2.6, 1.5, [0x8a3b20, 0x5f8f2c, 0xc0392b, 0x8a3b20][i], 1.2, 0.5);
    }
  },
  aztec: face(0x9b7748, 0x2f8f7f, 0x7fe0c8),
  aztec2: face(0x7f8a86, 0xa8432f, 0xf0c04a),
  alban(e) {
    e.wash([[0, 0x86b7dc], [0.6, 0xdfe7d8], [1, 0xdfe7d8]]);
    e.land((x) => 9 - Math.sin(x / 4) * 1.5, (x, y) => dim(0x6f9a46, 0.85 + hash(x, y, 4) * 0.2));
    for (const [x, y, c] of [[2, 7, 0xe6d3ae], [6, 5, 0xf0e2c2], [10, 7, 0xdcc49a], [12, 9, 0xe9d7b3]] as const) { e.box(x, y, x + 3, y + 4, c); e.box(x - 1, y - 1, x + 3, y - 1, 0xb5502f); e.box(x, y - 2, x + 2, y - 2, 0xa04427); e.dot(x + 1, y + 1, 0x3b3a3a); e.dot(x + 1, y + 4, 0x6b4526); }
    e.line(0, 15, 9, 11, 0xd8c49a, 1);
  },
  bomb(e) {
    e.wash([[0, 0x3b2f49], [0.7, 0x7a4b4a], [1, 0x2f2430]]);
    e.land(() => 13, 0x2a2026);
    e.ball(7, 9.5, 4.4, 0x2d3038, 4.4, 0.7); e.box(6, 4, 8, 5, 0x565b66);
    e.line(8, 4, 11, 2, 0xc9a26a); for (const [x, y] of [[12, 1], [13, 2], [11, 0], [13, 0], [10, 2]]) e.dot(x, y, 0xffc53d); e.dot(12, 1, 0xfff6d0);
  },
  plant(e) {
    e.wash([[0, 0xe7dfc8], [0.68, 0xcdbf9d], [0.69, 0x8c6239], [1, 0x6d4827]]);
    for (const [x, c, s] of [[4, 0xb7532f, 1], [11, 0x3f6f8f, 2]] as const) { e.shape([[x - 2.4, 9.5], [x + 2.9, 9.5], [x + 1.9, 14], [x - 1.4, 14]], c); leafy(e, x + 0.3, 5.5, 3.2, 0x4f8f3a, s, 4); }
    e.dot(4, 3, 0xe8485f); e.dot(6, 5, 0xe8485f); e.dot(11, 2, 0xf4d03f); e.dot(13, 5, 0xf4d03f);
  },
  wasteland(e) {
    e.wash([[0, 0x6fa3bf], [0.5, 0xf0d2a0], [1, 0xf0d2a0]]);
    e.land((x) => 7 + (x > 9 ? 0 : 3 - hills(x, 3, 4) * 3), (_, y, t) => mix(0xb5673a, 0x8f4a2b, (y - t) / 3 % 1));
    e.land((x) => 11 + hills(x, 9, 5), 0xd99a58);
    e.box(3, 8, 3, 13, 0x4d7a3c); e.line(1, 10, 3, 11, 0x4d7a3c); e.line(5, 9, 3, 10, 0x4d7a3c); e.ball(12, 3, 1.5, 0xfff3c4, 1.5, 0);
  },
  meditative(e) {
    e.wash([[0, 0xe6e1d3], [1, 0xcfc6b0]]);
    for (let r = 4; r < 16; r += 2) e.each((x, y) => (Math.abs(Math.hypot(x - 8, (y - 9) * 1.25) - r) < 0.55 ? 0xb3a88e : null));
    e.ball(8, 8, 3, 0x6c716f, 2.3, 0.6); e.dot(12, 3, 0xc0402f); e.dot(13, 4, 0xc0402f);
  },
  pool(e) {
    e.wash([[0, 0x9ed3e6], [0.34, 0xe7efe6], [0.35, 0xd8cdb6], [0.5, 0xcabd9f]]);
    e.shape([[2, 8], [30, 8], [32, 16], [0, 16]], (x, y) => mix(0x49b9d4, 0x1b7fae, (y - 8) / 8 + (soft(x / 2.5, y / 1.2, 4) > 0.68 ? -0.7 : 0)));
    for (let x = 1; x < 32; x += 4) e.dot(x, 7, 0xf4f1e6);
    e.line(5, 2, 5, 8, 0xc7ccd0); e.line(8, 2, 8, 8, 0xc7ccd0); for (const y of [3, 5, 7]) e.line(5, y, 8, y, 0xc7ccd0);
    e.box(21, 4, 28, 4, 0xe8eef0); e.box(27, 5, 28, 7, 0x9aa6ac); leafy(e, 15, 4, 2.6, 0x4c8a47, 7);
  },
  courbet(e) {
    e.wash([[0, 0x6ea2cf], [0.6, 0xd7e3dd], [1, 0xd7e3dd]]);
    e.land((x) => 8 - hills(x, 5, 9) * 3, 0x7d9a80); e.land((x) => 11 - Math.sin(x / 9) * 1.2, (x, y) => dim(0x97a64f, 0.85 + hash(x, y, 2) * 0.25));
    e.shape([[10, 16], [22, 16], [18, 10], [16, 10]], 0xdcc592);
    for (const [x, c, hat] of [[13, 0x8a3b2a, 0x3a2b20], [18, 0x33566e, 0xd8c17e]] as const) { e.box(x, 7, x + 1, 10, c); e.box(x, 11, x, 13, 0x3b3029); e.box(x + 1, 11, x + 1, 13, 0x4c3c31); e.box(x, 5, x + 1, 6, 0xd9a47c); e.box(x - 1, 4, x + 2, 4, hat); }
    e.line(12, 6, 12, 13, 0x7c5a34); leafy(e, 27, 7, 4.2, 0x4e7a3a, 8, 5);
  },
  sea(e) {
    e.wash([[0, 0x7fb4de], [0.5, 0xf1ead2]], 0, 8); sea(e, 8, 0x4f9fbe, 0x1b4f7a, 3, 0xe9f5f2);
    e.shape([[12, 10], [22, 10], [20, 12], [14, 12]], 0x6b4026); e.line(17, 1, 17, 10, 0x4d331f);
    e.shape([[18, 1], [18, 9], [24, 9]], 0xfbf6e6); e.shape([[16, 3], [16, 9], [11, 9]], 0xe6dcc2); e.ball(5, 3, 1.6, 0xfff2b8, 1.6, 0);
  },
  sunset(e) {
    e.wash([[0, 0x4b3670], [0.35, 0xc4546a], [0.7, 0xf6a04a], [1, 0xfbd57a]], 0, 9); e.ball(16, 9, 3.6, 0xfff0a8, 3.6, 0);
    sea(e, 10, 0xd8704c, 0x3b2a58, 6, 0xffd27a); e.box(14, 11, 18, 11, 0xffe9a0); e.box(15, 13, 17, 13, 0xffcf78);
    e.shape([[0, 10], [0, 6], [4, 7], [8, 10]], 0x3a2846); e.shape([[32, 10], [32, 7], [27, 8], [24, 10]], 0x3a2846);
  },
  creebet(e) {
    e.wash([[0, 0x88b9da], [1, 0xe9ecda]], 0, 8); e.land((x) => (x < 20 ? 8 : 7), 0x3f86a8); sea(e, 8, 0x5aa5bd, 0x2b6486, 9, 0xdff1ee);
    for (const [x, h, c] of [[1, 5, 0xe3cfa4], [5, 3, 0xcf8d62], [9, 6, 0xdcd9c8]] as const) { e.box(x, 10 - h, x + 3, 10, c); e.box(x, 9 - h, x + 3, 9 - h, 0x8f4634); e.dot(x + 1, 12 - h, 0x394451); }
    e.box(0, 11, 13, 11, 0x7b5c3c); e.shape([[24, 16], [24, 4], [32, 4], [32, 16]], 0x4d9a3f);
    e.each((x, y, c) => (x >= 24 && y >= 4 ? dim(c, 0.8 + hash(x, y, 5) * 0.35) : null));
    e.box(25, 6, 26, 7, 0x12200f); e.box(29, 6, 30, 7, 0x12200f); e.box(27, 8, 28, 10, 0x12200f); e.box(26, 9, 26, 12, 0x12200f); e.box(29, 9, 29, 12, 0x12200f);
  },
  wanderer(e) {
    e.wash([[0, 0x7fa4c6], [0.5, 0xe6e7e2], [1, 0xc7cfd4]]);
    e.land((x) => 14 - hills(x, 3, 5) * 6, 0x8fa3b4); e.each((x, y, c) => (y > 13 && soft(x / 3, y / 1.6, 7) > 0.45 ? mix(c, 0xf3f3ef, 0.75) : null));
    e.shape([[0, 32], [2, 25], [6, 22], [11, 23], [16, 32]], (x, y) => dim(0x4a4038, 0.75 + hash(x, y, 2) * 0.5));
    e.box(7, 14, 10, 19, 0x23313a); e.box(6, 15, 6, 18, 0x1c272e); e.box(7, 20, 8, 22, 0x2b2622); e.box(10, 20, 10, 23, 0x2b2622); e.box(8, 11, 9, 13, 0xb0703c); e.line(12, 13, 13, 23, 0x5d3f26);
  },
  graham(e) {
    e.wash([[0, 0x3c4b3d], [1, 0x232b26]]);
    e.shape([[1, 32], [2, 20], [6, 17], [10, 17], [14, 20], [15, 32]], (x, y) => (x % 3 === 0 ? 0xc8a44e : dim(0x6a2f35, 0.9 + y / 120)));
    e.box(6, 15, 9, 18, 0xe9e4d6); e.ball(7.5, 9.5, 4, 0xd6a07a, 5, 0.4); e.box(4, 4, 11, 6, 0x3a2519); e.box(3, 6, 4, 10, 0x3a2519); e.box(11, 6, 12, 10, 0x3a2519);
    e.dot(6, 9, 0x20201f); e.dot(9, 9, 0x20201f); e.box(7, 10, 8, 11, 0xba805d); e.box(5, 12, 10, 12, 0x52301f); e.dot(4, 13, 0x52301f); e.dot(11, 13, 0x52301f);
  },
  prairie_ride(e) {
    e.wash([[0, 0x6fb0e0], [0.55, 0xf7e2b0], [1, 0xf7e2b0]]); e.ball(11, 6, 2.2, 0xfff6cc, 2.2, 0);
    e.land((x) => 17 - hills(x, 6, 6) * 4, 0xb3795a); e.land((x) => 20 + Math.sin(x / 3), (x, y) => dim(0xc8a44a, 0.8 + hash(x, y >> 1, 3) * 0.35));
    e.shape([[4, 20], [12, 20], [12, 24], [4, 24]], 0x6b3f24); e.box(12, 16, 13, 21, 0x6b3f24); e.box(13, 16, 15, 17, 0x6b3f24); for (const x of [4, 6, 10, 12]) e.box(x, 24, x, 28, 0x4f2d19);
    e.line(3, 20, 2, 25, 0x3a2013); e.box(7, 14, 9, 19, 0x355a86); e.box(7, 11, 9, 13, 0xd0996c); e.box(5, 10, 11, 10, 0x4a3120); e.box(7, 9, 9, 9, 0x4a3120); e.box(7, 20, 8, 23, 0x3b4b63);
  },
  match(e) {
    e.each((x, y) => mix(0x1a1422, 0x6b2f1d, 1 - Math.hypot(x - 16, y - 9) / 20));
    e.line(16, 13, 13, 30, 0xd9b37a, 2); e.box(15, 10, 18, 14, 0x3a1c14);
    for (const [r, ry, c] of [[5.5, 8, 0xd8481e], [4, 6.2, 0xf58a25], [2.6, 4.4, 0xffd153], [1.3, 2.4, 0xfff8d8]] as const) e.each((x, y) => { const d = ((x - 16.5) / (r * (0.55 + Math.min(1, (y + 1) / 13) * 0.5))) ** 2 + ((y - 8.5) / ry) ** 2; return d < 1 ? c : null; });
    for (const [x, y] of [[9, 4], [23, 7], [7, 11], [25, 2], [21, 1]]) e.dot(x, y, 0xffb347);
  },
  bust(e) {
    e.wash([[0, 0x2a2230], [1, 0x120d14]]);
    e.land((x) => 24 - soft(x / 2.4, 0, 3) * 13 - (x < 8 || x > 23 ? 7 : 0), (x, y, t) => mix(0xffd257, 0xc2371a, (y - t) / 9 + hash(x, y, 2) * 0.3));
    const m = 0xd9d6cf; e.shape([[7, 32], [8, 26], [13, 23], [19, 23], [24, 26], [25, 32]], (x, y) => dim(m, 0.72 + (24 - x) / 50 + hash(x, y, 1) * 0.05)); e.box(13, 19, 18, 25, dim(m, 0.78));
    e.ball(16, 12, 6, m, 7.5, 0.5); for (let i = 0; i < 12; i++) { const a = Math.PI + i / 11 * Math.PI; e.ball(16 + Math.cos(a) * 5.8, 9 + Math.sin(a) * 5, 1.9, dim(m, 0.86), 1.9, 0.6); }
    e.box(12, 12, 14, 12, 0x77736d); e.box(18, 12, 20, 12, 0x77736d); e.box(16, 12, 16, 15, dim(m, 0.7)); e.box(14, 17, 18, 17, 0x8d8983);
  },
  stage(e) {
    e.each((x, y) => mix(0x2b1a2c, 0xf2d48a, Math.max(0, 1 - Math.hypot((x - 16) / 9, (y - 18) / 13)) * 0.9)); e.land(() => 25, (x, y) => (x % 5 === 0 ? 0x6a4125 : dim(0x8f5b33, 1 - (y - 25) / 20)));
    for (const s of [0, 1]) for (let y = 0; y < 27; y++) { const w = y < 14 ? 11 - y * 0.35 : 6 + (y - 14) * 0.15; for (let i = 0; i < w; i++) e.dot(s ? 31 - i : i, y, dim(0xa3202c, 0.6 + Math.abs(Math.sin(i * 1.1)) * 0.55)); }
    for (let x = 0; x < 32; x++) e.line(x, 0, x, 3 + Math.abs(Math.sin(x / 32 * Math.PI * 4)) * 2, dim(0xb92733, 0.75 + (x % 3) * 0.12)); e.each((x, y, c) => (c !== null && y > 2 && y < 7 && Math.round(4 + Math.abs(Math.sin(x / 32 * Math.PI * 4)) * 2) === y ? 0xe0b54a : null));
    e.box(15, 15, 17, 22, 0x24405c); e.box(15, 12, 17, 14, 0xd9a47c); e.box(14, 11, 18, 11, 0x21191a); e.box(15, 9, 17, 10, 0x21191a); e.line(18, 17, 22, 13, 0x24405c); e.box(15, 23, 15, 26, 0x1a1a22); e.box(17, 23, 17, 26, 0x1a1a22);
  },
  void(e) {
    e.each((x, y) => dim(0x6b7077, 0.6 + soft(x / 3, y / 3, 2) * 0.5)); e.each((x, y) => ((y % 8 === 0) || ((x + (y >> 3) * 5) % 10 === 0) ? 0x3e4248 : null));
    e.shape([[8, 30], [8, 10], [12, 5], [20, 5], [24, 10], [24, 30]], 0x07060c); e.each((x, y) => (x > 8 && x < 24 && y > 7 && y < 30 ? (hash(x, y, 8) < 0.05 ? 0xd9dcff : mix(0x07060c, 0x3a1c66, soft(x / 4, y / 4, 9) * 0.9)) : null));
    e.shape([[10, 30], [22, 30], [26, 32], [6, 32]], 0x8b9096);
  },
  skull_and_roses(e) {
    e.wash([[0, 0x40523c], [1, 0x1e261d]]); skullAt(e, 16, 13, 8.5, 0xe8dec2, 0x241a17);
    for (const [x, y, s] of [[6, 25, 1], [14, 27, 2], [22, 26, 3], [28, 23, 4], [3, 19, 5]] as const) { leafy(e, x + 2, y + 2, 3.4, 0x3d6b33, s); e.ball(x, y, 3.2, 0xb52238, 3.2, 0.5); e.each((a, b, c) => { const d = Math.hypot(a - x, b - y); return d < 3.2 && Math.abs(Math.sin(d * 2.4 + Math.atan2(b - y, a - x))) < 0.28 ? dim(c, 0.62) : null; }); }
  },
  wither(e) {
    e.each((x, y) => mix(0x5b2b22, 0x1c0f12, Math.hypot(x - 16, y - 14) / 20 + soft(x / 4, y / 4, 3) * 0.3)); e.land((x) => 27 + hills(x, 3, 4) * 2, 0x3a251d);
    const b = 0x24252a; e.box(8, 14, 23, 16, b); e.box(15, 16, 17, 27, b); for (const y of [19, 22, 25]) e.box(11, y, 21, y, 0x303138);
    for (const [x, y, s] of [[11, 2, 10], [3, 8, 7], [22, 8, 7]] as const) { e.box(x, y, x + s - 1, y + s - 1, dim(b, 1.1)); const q = s > 8 ? 2 : 1; e.box(x + 1, y + 3, x + 1 + q, y + 4, 0xdfe6ea); e.box(x + s - 2 - q, y + 3, x + s - 2, y + 4, 0xdfe6ea); e.box(x + 2, y + s - 3, x + s - 3, y + s - 2, 0xaeb6bb); }
  },
  fighters(e) {
    e.wash([[0, 0x2b1d52], [0.5, 0xe0694a], [0.62, 0xf3b55c], [1, 0xf3b55c]]); e.land((x) => 20 - hills(x, 4, 12) * 6, 0x6d3550); e.land(() => 25, (x, y) => dim(0x7b4a36, 1 - (y - 25) / 14 + hash(x >> 1, y, 3) * 0.1));
    e.box(3, 2, 28, 4, 0x2a0f16); e.box(4, 3, 24, 3, 0xf2cf3d); e.box(36, 2, 60, 4, 0x2a0f16); e.box(45, 3, 59, 3, 0xf2cf3d); e.ball(32, 3, 1.6, 0xf7f2e2, 1.6, 0);
    const man = (x: number, d: number, suit: C, belt: C) => { e.ball(x, 11, 2.3, 0xd79b70, 2.6); e.box(x - 2, 8, x + 2, 9, belt); e.shape([[x - 3, 14], [x + 4, 14], [x + 3, 21], [x - 2, 21]], suit); e.box(x - 2, 20, x + 2, 20, belt); e.line(x + d * 2, 15, x + d * 9, 14, 0xd79b70, 2); e.ball(x + d * 10, 14, 1.6, 0xc63b32, 1.6); e.line(x - d, 21, x - d * 5, 28, suit, 3); e.line(x + d, 21, x + d * 4, 28, dim(suit, 0.85), 3); };
    man(19, 1, 0xe8e4d8, 0x222228); man(46, -1, 0x2f5fa8, 0xd8a63c); for (const [x, y] of [[32, 11], [34, 15], [31, 17], [35, 10], [33, 13]]) e.dot(x, y, 0xfff3b0);
  },
  pointer(e) {
    e.wash([[0, 0x0f2540], [0.6, 0x3e7594], [1, 0xd6b678]]); stars(e, 5, 0.02, 30);
    for (let r = 6; r < 46; r += 5) e.each((x, y, c) => (Math.abs(Math.hypot(x - 12, y - 14) - r) < 0.6 ? mix(c, 0xf8e6a0, 0.5 - r / 120) : null)); e.ball(12, 14, 4, 0xfff3c0, 4, 0);
    const s = 0xd59c72; e.shape([[64, 40], [64, 62], [44, 54], [36, 46], [38, 36]], (_x, y) => dim(s, 1.08 - (y - 36) / 60)); e.line(37, 38, 18, 21, s, 5); e.ball(17, 20, 2.2, dim(s, 1.15), 2.2);
    for (const [x0, y0, x1, y1] of [[38, 47, 28, 46], [40, 51, 31, 52], [44, 55, 36, 57]] as const) { e.line(x0, y0, x1, y1, dim(s, 0.9), 4); e.line(x0, y0 + 2, x1, y1 + 2, dim(s, 0.65)); } e.line(42, 38, 30, 35, dim(s, 1.05), 3);
    e.shape([[58, 36], [64, 35], [64, 64], [56, 61]], 0x8a2f3a); e.line(57, 37, 55, 60, 0xe0b54a, 2);
  },
  pigscene(e) {
    e.wash([[0, 0x8cc3e4], [0.45, 0xf0eed8], [1, 0xf0eed8]]); e.land((x) => 26 - hills(x, 2, 14) * 9, 0x7fa089); e.land((x) => 31 + Math.sin(x / 10), (x, y) => dim(0x7fae49, 0.75 + soft(x / 2, y, 4) * 0.4));
    for (let x = 2; x < 64; x += 12) { e.box(x, 23, x + 1, 35, 0x8a6238); } e.box(0, 26, 63, 27, 0x9c7145); e.box(0, 31, 63, 32, 0x8f673d); leafy(e, 54, 15, 10, 0x578a3b, 3, 11); e.box(53, 24, 55, 36, 0x5c3f27);
    const p = 0xeb9a95; e.ball(31, 46, 14, p, 8.5, 0.3); e.ball(14, 43, 7, p, 6.5, 0.35); e.ball(9.5, 45, 3.3, 0xd97f7c, 2.8); e.dot(8, 45, 0x6b2f2f); e.dot(11, 45, 0x6b2f2f); e.box(13, 40, 14, 41, 0x2b2020); e.shape([[15, 38], [21, 34], [22, 41]], 0xd4807c);
    for (const x of [20, 27, 37, 42]) e.box(x, 52, x + 3, 56, 0xd7837f); e.line(45, 43, 48, 40, p, 1); e.line(48, 40, 46, 38, p, 1); for (const [x, y] of [[5, 58], [25, 60], [50, 57], [58, 61], [38, 59]]) bloom(e, x, y, 2, 0xf6f2e6, 0xf0c23e, 5);
  },
  burning_skull(e) {
    e.each((x, y) => mix(0x3a0d10, 0x0c0509, Math.hypot(x - 32, y - 36) / 40)); const fl = (k: number, c: C, s: number) => e.each((x, y) => { const d = Math.abs(x - 32) / k, top = 6 + d * d * 30 + soft(x / 4, s, s) * 14 - 3; return y > top + (k < 20 ? 6 : 0) && y < 56 && d < 1 ? mix(c, 0x6b1410, Math.max(0, (y - 36) / 30)) : null; });
    fl(28, 0xb5301a, 2); fl(23, 0xec7420, 3); fl(17, 0xffc743, 5); skullAt(e, 32, 32, 16, 0xe7dcc0, 0x1a0808); for (const s of [-1, 1]) { e.ball(32 + s * 7, 34, 2, 0xff6a1f, 2, 0); e.dot(32 + s * 7, 34, 0xfff0a0); }
    e.each((x, y, c) => (hash(x, y, 11) < 0.008 && y < 30 ? 0xffb340 : y > 38 ? mix(c, 0xc4541f, 0.18) : null));
  },
  skeleton(e) {
    e.wash([[0, 0x0e1630], [0.7, 0x2f4a6b], [1, 0x2f4a6b]]); stars(e, 3, 0.02, 24); e.ball(47, 11, 7, 0xf0ecd2, 7, 0.15); e.ball(45, 9, 1.4, 0xd6d0b2, 1.4, 0); e.ball(50, 13, 1, 0xd6d0b2, 1, 0);
    e.land((x) => 34 - hills(x, 8, 12) * 8, 0x1c2c40); e.land((x) => 41 + Math.sin(x / 7), (x, y) => dim(0x2a3b2c, 0.8 + hash(x, y, 4) * 0.4)); for (const x of [3, 9, 58]) { e.box(x, 16, x + 1, 42, 0x141a20); leafy(e, x, 16, 6, 0x1b2c24, x, 7); }
    const b = 0xdedfd6; e.box(24, 10, 31, 17, b); e.box(25, 13, 26, 14, 0x1b1c20); e.box(29, 13, 30, 14, 0x1b1c20); e.box(26, 16, 29, 16, 0x5d5e5b); e.box(27, 18, 28, 32, dim(b, 0.85)); for (const y of [20, 23, 26]) e.box(24, y, 31, y, b); e.box(24, 32, 31, 33, b);
    e.line(25, 34, 23, 44, b, 1); e.line(30, 34, 32, 44, b, 1); e.line(31, 20, 42, 21, b, 1); e.line(24, 20, 34, 23, dim(b, 0.8), 1); for (let i = -9; i <= 9; i++) e.dot(44 - i * i / 14, 21 + i, 0x8a5a30); e.line(38, 12, 34, 22, 0xe8e8e0); e.line(34, 22, 38, 30, 0xe8e8e0); e.line(34, 22, 47, 21, 0xb9a27a);
  },
  donkey_kong(e) {
    e.wash([[0, 0x1d2b3a], [1, 0x3a4a4f]]); e.each((x, y, c) => (x % 16 === 0 || y % 11 === 0 ? dim(c, 0.72) : null));
    const plank = (x0: number, y0: number, x1: number, y1: number) => { for (let x = x0; x <= x1; x++) { const y = Math.round(y0 + (y1 - y0) * (x - x0) / (x1 - x0)); e.box(x, y, x, y + 2, x % 9 === 0 ? 0x5f4023 : 0xa9793f); e.dot(x, y, 0xd0a262); e.dot(x, y + 3, 0x2a2016); } };
    plank(0, 42, 63, 42); plank(0, 32, 54, 29); plank(9, 18, 63, 21); plank(0, 9, 28, 8);
    for (const [x, a, b] of [[48, 30, 41], [13, 19, 30], [22, 9, 18]] as const) { for (let y = a; y <= b; y++) { e.dot(x, y, 0xe4c88a); e.dot(x + 4, y, 0xe4c88a); if (y % 3 === 0) e.box(x, y, x + 4, y, 0xc7a566); } }
    for (const [x, y] of [[40, 39], [20, 28], [34, 16], [57, 18]]) { e.ball(x, y - 0.5, 2.6, 0x8a4f26, 2.6, 0.6); e.box(x - 2, y - 2, x + 2, y - 2, 0x4c4f55); e.box(x - 2, y + 1, x + 2, y + 1, 0x4c4f55); }
    e.box(4, 1, 11, 7, 0x5f8a4a); e.box(5, 0, 10, 3, 0x76a65c); e.dot(6, 1, 0xffe14a); e.dot(9, 1, 0xffe14a); e.box(6, 3, 9, 3, 0x23301c); e.box(2, 4, 3, 8, 0x5f8a4a); e.box(12, 4, 13, 8, 0x5f8a4a);
    e.box(54, 36, 57, 41, 0xb8452f); e.box(54, 33, 57, 35, 0xe0aa80); e.box(53, 31, 58, 32, 0xd8c17e); e.line(58, 37, 61, 34, 0xe0aa80);
  },
  baroque(e) {
    e.each((x, y) => mix(0x5a3c22, 0x150d0a, Math.hypot(x - 12, y - 8) / 26)); e.land((x) => 21 + Math.sin(x / 3) * 0.6, (x, y) => dim(0x7d2a2a, 0.9 - (y - 21) / 22 + (soft(x / 2, y / 3, 2) - 0.5) * 0.4));
    e.shape([[3, 20], [7, 20], [6, 9], [4, 9]], 0x35513b); e.box(4, 4, 6, 9, 0x2a4230); e.dot(4, 12, 0x9fc7a2); e.ball(16, 18, 6, 0xb47a3a, 3.6, 0.5); e.ball(16, 16, 3.4, 0xd59a55, 2, 0.5); for (const [x, y] of [[23, 19], [25, 20], [24, 17], [26, 18], [27, 20], [25, 15]]) e.ball(x, y, 1.5, 0x5b2f68, 1.5, 0.9);
    e.ball(11, 22, 2, 0xc8402e, 2, 0.6); e.box(28, 6, 30, 13, 0xe9dfc6); e.box(28, 14, 30, 20, 0xb08a3c); e.box(29, 3, 29, 5, 0xffc64a); e.dot(29, 4, 0xfff6cf);
  },
  humble(e) {
    e.wash([[0, 0xa59a86], [0.62, 0x8d8270], [0.63, 0x7a5837], [1, 0x5c3f26]]); e.ball(10, 15, 5, 0x9c6b4a, 7, 0.5); e.box(8, 6, 12, 9, 0x8a5d40); e.box(7, 5, 13, 6, 0xa8764f); e.each((x, y) => (Math.abs(Math.hypot(x - 16, y - 12) - 3.2) < 0.7 && x > 15 ? 0x85583b : null));
    e.ball(22, 20, 7, 0xc88c48, 3.8, 0.45); for (const x of [18, 22, 26]) e.line(x, 18, x + 1, 21, 0xe9bd7a); e.line(5, 25, 16, 27, 0xc9ced2); e.box(3, 24, 5, 25, 0x4b3020); e.box(0, 29, 31, 29, 0x4b321e);
  },
  unpacked(e) {
    e.wash([[0, 0xd8cfb8], [1, 0xc3b798]]); e.land(() => 46, (x, y) => ((x + (y >> 2) * 9) % 16 === 0 || y % 4 === 0 ? 0x7a5733 : 0x9c7144)); e.box(38, 6, 57, 30, 0xf4f0e2); e.box(40, 8, 47, 28, 0x9fd0ea); e.box(49, 8, 55, 28, 0x9fd0ea); e.land((x) => (x >= 40 && x <= 55 && x !== 48 ? 23 : 99), 0x7fb05a); e.box(38, 29, 57, 64, 0xd0c5a8); e.land(() => 46, (x, y) => ((x + (y >> 2) * 9) % 16 === 0 || y % 4 === 0 ? 0x7a5733 : 0x9c7144));
    const crate = (x: number, y: number, s: number, c: C) => { e.box(x, y, x + s, y + s, c); e.box(x, y, x + s, y, dim(c, 1.2)); e.box(x, y + s, x + s, y + s, dim(c, 0.6)); e.box(x, y, x, y + s, dim(c, 1.1)); e.box(x + s, y, x + s, y + s, dim(c, 0.65)); };
    crate(4, 30, 18, 0xb48a54); e.box(11, 30, 14, 48, 0xd9c9a2); crate(8, 15, 14, 0xa47b49); e.box(13, 15, 16, 29, 0xd9c9a2); crate(26, 40, 13, 0xbb9159); e.shape([[26, 40], [20, 35], [33, 33], [39, 40]], 0x8b6537); leafy(e, 32, 30, 5, 0x4f8f3a, 3, 6); e.ball(47, 50, 5, 0xc0392b, 5, 0.5); e.line(42, 50, 52, 50, 0xf1ece0); e.box(53, 42, 59, 56, 0x3f6f8f); e.box(54, 44, 58, 45, 0xe8c14d); e.box(45, 57, 61, 59, 0x8a3b3b);
  },
  backyard(e) {
    e.wash([[0, 0x7fbbe6], [1, 0xe6f0dd]], 0, 26); e.land((x) => 22 - hills(x, 2, 9) * 5, 0x6d9c5c); e.box(0, 24, 47, 40, 0xb9a98a); e.each((x, y) => (y >= 24 && y <= 40 && ((y % 4 === 0) || ((x + (y >> 2) * 4) % 8 === 0)) ? 0x94866a : null)); e.land(() => 41, (x, y) => dim(0x7cae4a, 0.78 + soft(x / 2, y / 1.5, 4) * 0.4));
    e.shape([[18, 64], [34, 64], [29, 41], [20, 41]], (x, y) => dim(0xd2bf96, 0.85 + hash(x >> 1, y >> 1, 3) * 0.25)); e.box(18, 20, 31, 41, 0x4a86a8); for (let x = 20; x < 31; x += 3) e.box(x, 21, x, 41, 0x3a6c8a); e.shape([[17, 21], [24.5, 13], [32, 21]], 0x4a86a8); e.ball(28, 31, 0.8, 0xe8c14d);
    for (const [x, y, c, s] of [[6, 38, 0xe05a7a, 1], [40, 36, 0xf2c33c, 2], [8, 54, 0xf4f0e6, 3], [41, 55, 0xb45ac8, 4]] as const) { leafy(e, x, y, 6.5, 0x4c8438, s, 5.5); for (let i = 0; i < 7; i++) e.ball(x - 5 + hash(i, s, 1) * 10, y - 4 + hash(i, s, 2) * 8, 1, c, 1); } leafy(e, 42, 10, 9, 0x5a9a42, 9, 8); leafy(e, 3, 12, 8, 0x4f8d3b, 8, 9);
  },
  bouquet(e) {
    e.wash([[0, 0x35485f], [0.7, 0x22303f], [0.71, 0x6d4a30], [1, 0x4b3120]]); e.shape([[17, 31], [31, 31], [29, 44], [19, 44]], (x) => dim(0x8fb7c9, 1.15 - (x - 17) / 24)); e.box(17, 29, 31, 30, 0xb7d5df);
    for (let i = 0; i < 9; i++) e.line(24, 30, 10 + i * 3.5, 12 + Math.abs(i - 4) * 2, 0x4f7f3c); leafy(e, 24, 21, 13, 0x4a7a3a, 2, 9);
    for (const [x, y, r, p, h] of [[12, 14, 4, 0xe4567a, 0xf5d76a], [24, 9, 5, 0xf6efe0, 0xeeb23a], [36, 14, 4, 0xe8a13a, 0x6b3a1c], [18, 20, 4, 0x7f6bd0, 0xf5e08a], [31, 21, 4.4, 0xd83a3a, 0x2b1414], [9, 23, 3, 0xf2d24a, 0x8a5a1c], [39, 24, 3, 0x6fa8e0, 0xfbf3c0], [24, 26, 3, 0xf4a8c0, 0xf5e08a]] as const) bloom(e, x, y, r, p, h); for (const [x, y] of [[12, 42], [36, 43], [40, 41]]) e.ball(x, y, 1.1, 0xe4567a);
  },
  cavebird(e) {
    e.each((x, y) => dim(0x5a5f66, 0.35 + soft(x / 5, y / 5, 3) * 0.45)); e.each((x, y, c) => mix(c, 0x1a1c24, Math.max(0, 1 - Math.hypot(x - 24, y - 24) / 20))); for (const [x, l] of [[6, 12], [13, 7], [34, 9], [42, 14]] as const) e.shape([[x - 3, 0], [x + 3, 0], [x, l]], 0x6e737b); for (const [x, l] of [[9, 8], [39, 10]] as const) e.shape([[x - 4, 48], [x + 4, 48], [x, 48 - l]], 0x63686f);
    e.line(10, 36, 40, 33, 0x6b4a2e, 2); e.ball(25, 25, 7.5, 0x2f9fb5, 7, 0.45); e.ball(30, 16, 5, 0x37b3c8, 5, 0.45); e.shape([[34, 15], [40, 17], [34, 19]], 0xf0b23a); e.box(31, 15, 32, 16, 0x10131a); e.dot(32, 15, 0xffffff); e.shape([[18, 24], [6, 33], [12, 35], [22, 30]], 0x1f7288); e.ball(23, 25, 4.5, 0x1f7c93, 3.4, 0.3); e.ball(28, 28, 3.4, 0xf3e2b8, 3.4, 0.3); e.line(23, 31, 23, 34, 0xd88a2a); e.line(27, 31, 27, 34, 0xd88a2a);
    for (const [x, y] of [[8, 20], [41, 22], [15, 42], [32, 43], [44, 30]]) { e.ball(x, y, 1, 0x8fe3c0, 1, 0); }
  },
  changing(e) {
    const sky = [0x9fd6ef, 0x6bb5ea, 0xe5c79a, 0xbfcbd8], ground = [0x86bf5a, 0x5f9a3c, 0xb98a3e, 0xf0f3f6], crown = [0xf2a7c3, 0x3f8a35, 0xd9702a, -1];
    for (let s = 0; s < 4; s++) { const x0 = s * 16; e.box(x0, 0, x0 + 15, 31, sky[s]); for (let x = x0; x < x0 + 16; x++) for (let y = Math.round(23 + Math.sin(x / 5)); y < 32; y++) e.dot(x, y, dim(ground[s], 0.85 + hash(x, y, 2) * 0.2)); e.box(x0 + 7, 12, x0 + 8, 24, 0x5a3d27); e.line(x0 + 7, 16, x0 + 3, 11, 0x5a3d27); e.line(x0 + 8, 15, x0 + 12, 9, 0x5a3d27); if (crown[s] >= 0) leafy(e, x0 + 7.5, 9, 6.4, crown[s], s + 3); else { e.line(x0 + 7, 12, x0 + 6, 5, 0x5a3d27); e.line(x0 + 12, 9, x0 + 13, 6, 0x5a3d27); for (let i = 0; i < 16; i++) e.dot(x0 + hash(i, 1, 5) * 15, hash(i, 2, 5) * 22, 0xffffff); } }
    for (let i = 0; i < 6; i++) { e.dot(1 + i * 2.4, 26 + i % 3, 0xf7c0d4); e.dot(33 + i * 2.4, 25 + i % 4, 0xe08a35); e.dot(18 + i * 2.3, 27 + i % 3, [0xe8485f, 0xf4d03f][i % 2]); }
  },
  cotan(e) {
    e.wash([[0, 0xc9793a], [0.5, 0xe3a654], [1, 0x8a4a2a]]); e.each((x, y, c) => (y < 12 ? (Math.floor(x / 6) % 2 ? 0xf1e8d2 : 0xb53a34) : y === 12 ? dim(c, 0.6) : null)); for (let r = 0; r < 2; r++) { const y = 26 + r * 11; e.shape([[1, y + 2], [47, y + 2], [45, y + 10], [3, y + 10]], 0x8a6238); e.box(1, y + 2, 47, y + 2, 0xb5854d); for (let i = 0; i < 9; i++) { const k = Math.floor(i / 3) + r * 3; e.ball(5 + i * 4.8, y - (i % 3 === 1 ? 2 : 0), 2.8, [0xd03a2e, 0xf2b632, 0x6fa53a, 0xe8802c, 0x7a3f8a, 0xc9cf4a][k], 2.8, 0.6); } }
  },
  endboss(e) {
    e.each((x, y) => mix(0x2a1540, 0x08050f, Math.hypot(x - 24, y - 16) / 30 + soft(x / 5, y / 5, 2) * 0.2)); stars(e, 4, 0.02, 26); e.land((x) => 36 - Math.sin(x / 48 * Math.PI) * 4, (x, y) => dim(0xd9dba0, 0.72 + hash(x >> 1, y >> 1, 3) * 0.25));
    for (const x of [4, 40]) { e.box(x, 16, x + 4, 38, 0x17121f); e.ball(x + 2, 13, 1.8, 0xf0a0e8, 1.8, 0); } const d = 0x3a3346; e.ball(25, 32, 12, d, 5, 0.6); e.shape([[24, 29], [12, 14], [30, 17], [34, 28]], 0x5a4f6e); for (const [x, y, u, v] of [[24, 29, 12, 14], [26, 28, 20, 15], [29, 28, 30, 17]]) e.line(x, y, u, v, 0x8a7ba4); e.line(36, 33, 44, 36, d, 3); e.box(6, 32, 15, 37, d); e.box(4, 34, 6, 37, d); e.box(9, 34, 11, 34, 0xb45ae0); e.box(8, 30, 9, 31, 0x8a7ba4); e.box(13, 30, 14, 31, 0x8a7ba4); for (let x = 16; x < 36; x += 4) e.dot(x, 27 - Math.sin((x - 14) / 22 * 3) * 1, 0x9a8cb4);
  },
  fern(e) {
    e.wash([[0, 0xece6d0], [1, 0xd9d0b2]]); const frond = (x0: number, y0: number, a: number, n: number, c: C) => { let x = x0, y = y0; for (let i = 0; i < n; i++) { const l = Math.sin((i + 2) / (n + 2) * Math.PI) * 8 + 1; for (const s of [-1, 1]) e.line(x, y, x + Math.cos(a + s * 1.15) * l, y + Math.sin(a + s * 1.15) * l, dim(c, 0.85 + (i % 2) * 0.2)); e.dot(x, y, dim(c, 0.6)); x += Math.cos(a) * 2; y += Math.sin(a) * 2; a += (a > -Math.PI / 2 ? 1 : -1) * 0.028; } };
    frond(24, 44, -Math.PI / 2 - 0.5, 15, 0x3f7a3a); frond(24, 44, -Math.PI / 2 + 0.55, 15, 0x4d8c3e); frond(24, 45, -Math.PI / 2, 20, 0x5b9a45); e.box(16, 45, 32, 45, 0x8a7a58);
  },
  finding(e) {
    e.wash([[0, 0x44525e], [0.6, 0x77858c], [1, 0x59646a]]); for (const [x, c, w] of [[5, 0x56646d, 2], [14, 0x4a5760, 3], [52, 0x4c5962, 3], [60, 0x3b464e, 4], [44, 0x5f6d76, 2]] as const) { e.box(x - w, 0, x + w - 1, 31, c); e.line(x, 8, x + 8, 2, c, 1); e.line(x, 12, x - 7, 5, c, 1); }
    e.each((x, y, c) => { const d = Math.hypot(x - 33, y - 17); return d < 15 ? mix(c, 0xffdf94, (1 - d / 15) ** 1.4) : null; }); e.land((x) => 27 + hills(x, 4, 8) * 2, 0x39424a); e.box(25, 14, 29, 22, 0x2e3338); e.box(26, 10, 28, 13, 0x6f4e38); e.shape([[24, 12], [27, 7], [30, 12]], 0x2e3338); e.box(25, 23, 26, 28, 0x24282c); e.box(28, 23, 29, 28, 0x24282c); e.line(29, 16, 33, 13, 0x2e3338); e.box(32, 15, 34, 19, 0xffe9a8); e.box(32, 14, 34, 14, 0x4a3b28); e.box(32, 20, 34, 20, 0x4a3b28);
  },
  lowmist(e) {
    e.wash([[0, 0x5d7fa8], [0.4, 0xf1c6a0], [1, 0xf6e0c0]]); e.ball(44, 11, 3, 0xfff1c6, 3, 0); for (const [y, s, c, k, f] of [[14, 2, 0x8e92ab, 8, 11], [19, 5, 0x6d7d8f, 8, 9], [25, 8, 0x46604f, 7, 7]] as const) { e.land((x) => y - hills(x, s, f) * k, (x, j, t) => mix(c, 0xf4e6d4, Math.min(0.8, (j - t) / 9 + (soft(x / 6, j, s) - 0.5) * 0.3))); }
    for (let x = 1; x < 64; x += 3) { const h = 3 + hash(x, 1, 3) * 5; e.shape([[x - 2, 32], [x + 2, 32], [x, 31 - h]], mix(0x22382c, 0x2f4a36, hash(x, 2, 3))); }
  },
  orb(e) {
    e.wash([[0, 0x1a1238], [1, 0x432a5e]]); stars(e, 7, 0.018); e.each((x, y, c) => { const d = Math.hypot(x - 32, y - 31); return d < 30 ? mix(c, 0x8fc7f0, (1 - d / 30) * 0.8) : null; }); e.each((x, y) => { const u = (x - 32) / 21, v = (y - 30) / 21, d = u * u + v * v; if (d > 1) return null; const z = Math.sqrt(1 - d), n = soft((u + z * 0.4) * 3.2 + 9, v * 3.2 + 9, 6) * 0.65 + soft(u * 8 + 20, v * 8 + 20, 7) * 0.35; const c = Math.abs(v) > 0.84 ? 0xf2f6f8 : n > 0.56 ? (n > 0.7 ? 0x9a8a5a : 0x5f9f45) : mix(0x2f7fc4, 0x1d4f9a, 0.5 - n); return dim(c, 0.35 + z * 0.55 - (u + v) * 0.32); });
    e.each((x, y, c) => { const u = (x - 32) / 21, v = (y - 30) / 21; return u * u + v * v < 0.96 && soft(x / 5, y / 2.2, 12) > 0.68 ? mix(c, 0xffffff, 0.7) : null; }); for (const s of [-1, 1]) { e.shape([[32 + s * 2, 62], [32 + s * 26, 60], [32 + s * 24, 50], [32 + s * 16, 49], [32 + s * 8, 54]], 0xc98e66); for (let i = 0; i < 3; i++) e.line(32 + s * (22 - i * 4), 52, 32 + s * (17 - i * 4), 46 + i, 0xc98e66, 3); }
  },
  owlemons(e) {
    e.wash([[0, 0x2f5f5a], [0.7, 0x1f4240], [0.71, 0x8a5f36], [1, 0x68431f]]); const b = 0x8b6a48; e.ball(21, 23, 10, b, 13, 0.3); e.ball(21, 13, 9, dim(b, 1.1), 7.5, 0.3); e.shape([[12, 10], [13, 2], [18, 7]], b); e.shape([[30, 10], [29, 2], [24, 7]], b); for (let y = 20; y < 34; y += 3) for (let x = 15 + (y % 2) * 2; x < 28; x += 4) { e.dot(x, y, 0xd9bf94); e.dot(x + 1, y + 1, 0xd9bf94); } for (const x of [16.5, 25.5]) { e.ball(x, 13, 3.6, 0xf2e3b8, 3.6, 0); e.ball(x, 13, 2.2, 0xf3a81e, 2.2, 0); e.box(Math.round(x - 0.5), 12, Math.round(x + 0.5), 14, 0x17110c); } e.shape([[19.5, 15], [22.5, 15], [21, 19]], 0xd08a2a);
    e.box(16, 35, 18, 36, 0xd08a2a); e.box(24, 35, 26, 36, 0xd08a2a); for (const [x, y] of [[36, 35], [42, 37], [38, 31], [7, 38]]) { e.ball(x, y, 3.6, 0xf3d33a, 2.9, 0.5); e.dot(x + 4, y, 0xc9a51f); } leafy(e, 41, 29, 2.4, 0x4d8a3a, 3, 1.8);
  },
  passage(e) {
    e.each((x, y) => dim(0x8d7a66, 0.55 + soft(x / 4, y / 3, 5) * 0.4)); e.each((x, y) => (y % 6 === 0 || (x + Math.floor(y / 6) * 5) % 11 === 0 ? 0x5c4e40 : null)); const inside = (x: number, y: number) => Math.abs(x - 32) < 17 && (y > 14 || Math.hypot((x - 32) / 17, (y - 14) / 12) < 1); e.each((x, y) => (inside(x, y) ? (y < 20 ? mix(0x8fc8ea, 0xf5efd0, y / 20) : dim(0x8fb356, 0.85 + hash(x, y, 2) * 0.2)) : null)); e.each((x, y) => (inside(x, y) && y > 20 - hills(x, 3, 6) * 6 && y < 21 ? 0x6b8f86 : null));
    e.shape([[22, 32], [42, 32], [34, 20], [31, 20]], 0xdcc99e); e.each((x, y) => (!inside(x, y) && (inside(x + 2, y) || inside(x - 2, y) || inside(x, y + 2)) ? 0xb7a48a : null)); e.each((x, y) => (!inside(x, y) && inside(x, y + 1) ? 0x6b5b4a : null)); leafy(e, 25, 17, 3, 0x4f8a3c, 2, 4); leafy(e, 41, 18, 2.6, 0x4f8a3c, 3, 3.4); leafy(e, 6, 5, 7, 0x3f6f35, 4, 5); leafy(e, 59, 9, 6, 0x3f6f35, 5, 8);
  },
  pond(e) {
    e.each((x, y) => { const w = soft(x / 6, y / 2, 3), g = y / 64; return mix(mix(0x2e5f6e, 0x6f9fb0, w), 0x24463f, g * 0.6 + (soft(x / 2, y / 7, 5) > 0.62 ? 0.3 : 0)); }); e.each((x, y, c) => (y < 14 && soft(x / 3, y / 3, 8) + (14 - y) / 20 > 0.72 ? dim(0x4d7f44, 0.7 + hash(x, y, 2) * 0.4) : mix(c, 0xe7c9a0, Math.max(0, 1 - Math.hypot(x - 34, (y - 26) * 1.5) / 14) * 0.5)));
    for (const [x, y, r] of [[10, 24, 6], [22, 34, 7], [38, 30, 5], [8, 44, 7], [30, 50, 8], [42, 44, 5], [18, 58, 6], [40, 58, 6]] as const) { e.ball(x, y, r, 0x5f9a52, r * 0.45, 0.35); e.shape([[x, y], [x + r, y - r * 0.3], [x + r, y + r * 0.1]], 0x35626a); } for (const [x, y, c] of [[11, 22, 0xf2b6cc], [31, 47, 0xf7efe6], [41, 42, 0xf2b6cc], [20, 32, 0xf7efe6]] as const) for (const [a, l] of [[-2.4, 3.6], [-1.9, 4.2], [-1.57, 4.6], [-1.2, 4.2], [-0.7, 3.6]]) e.line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l * 0.8, c, 1);
  },
  sunflowers(e) {
    e.wash([[0, 0xa9d3d2], [0.66, 0x8fc0c0], [0.67, 0xd9a441], [1, 0xb97f2c]]); e.ball(24, 37, 7.5, 0xe2b65a, 7, 0.4); e.box(20, 28, 28, 31, 0xcf9d42); e.box(17, 36, 31, 36, 0x3f6f8f); for (const [x, y] of [[10, 13], [23, 8], [37, 13], [15, 24], [32, 24], [41, 25]]) e.line(24, 29, x, y, 0x55803a, 1);
    for (const [x, y, r] of [[10, 13, 6], [37, 13, 6], [23, 8, 6.5], [15, 23, 5.5], [32, 22, 6], [42, 27, 4]] as const) { for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; e.line(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, i % 2 ? 0xf2b41f : 0xe0931a, 1); } e.ball(x, y, r * 0.5, 0x5e3517, r * 0.5, 0.5); e.each((a, b, c) => (Math.hypot(a - x, b - y) < r * 0.45 && (a + b) % 2 ? dim(c, 1.25) : null)); }
  },
  tides(e) {
    e.wash([[0, 0x33527a], [0.4, 0xa9bccb], [1, 0xa9bccb]]); e.each((x, y, c) => (y < 20 && soft(x / 8, y / 3, 4) > 0.58 ? mix(c, 0xeef0ee, 0.6) : null)); sea(e, 17, 0x3f7f93, 0x123a55, 7, 0xbfe0dd); const curl = (x: number) => 21 - Math.exp(-(((x - 16) / 11) ** 2)) * 15 + x * 0.16; e.land(curl, (x, y, t) => (y - t < 2 ? 0xf3faf6 : mix(0x2f8c9a, 0x0f3550, (y - t) / 20 + (soft(x / 2, y / 5, 9) - 0.5) * 0.5)));
    e.each((x, y) => { const d = Math.hypot(x - 26, y - 17); return d < 8 && d > 5.6 && y < 22 && hash(x, y, 3) > 0.25 ? 0xf3faf6 : d <= 5.6 && y < 20 ? 0x1b5a6e : null; }); e.each((x, y) => (soft(x / 3, y / 2, 15) > 0.76 && y > 30 ? 0xd8efec : null)); e.shape([[37, 27], [46, 25], [45, 29], [39, 31]], 0x6b3f26); e.line(41, 27, 40, 17, 0x4b2c1a); e.shape([[41, 18], [46, 23], [42, 25]], 0xe9dfc8);
  },
  dennis(e) {
    e.wash([[0, 0x6fb7e6], [0.55, 0xdff0ee], [1, 0xdff0ee]]); e.land((x) => 32 + Math.sin(x / 8), (x, y) => dim(0x74ab48, 0.78 + soft(x / 2, y / 2, 3) * 0.4)); const f = 0xd6cfc6; e.ball(23, 38, 11, f, 10, 0.25); e.ball(24, 20, 11, f, 10, 0.3); e.shape([[12, 16], [12, 4], [20, 11]], f); e.shape([[36, 16], [36, 4], [28, 11]], f); e.shape([[14, 13], [14, 7], [18, 11]], 0xb88d86); e.shape([[34, 13], [34, 7], [30, 11]], 0xb88d86);
    e.ball(24, 25, 5.4, 0xf1ece4, 4.4, 0.2); e.box(22, 21, 26, 23, 0x2a2422); for (const x of [18, 29]) { e.box(x, 17, x + 1, 19, 0x241d1a); e.dot(x, 17, 0xffffff); } e.box(21, 27, 27, 27, 0x4a3b36); e.box(23, 28, 25, 31, 0xe4778a); e.box(15, 32, 33, 34, 0xc0392b); e.ball(24, 35.5, 1.6, 0xf0c23e); e.box(16, 42, 20, 47, 0xe7e1d8); e.box(27, 42, 31, 47, 0xe7e1d8);
  },
  earth(e) { e.each((x, y) => dim(0x6b4a2e, 0.6 + soft(x / 4, y / 3, 2) * 0.6)); e.each((x, y, c) => (Math.abs(x - 16) + Math.abs(y - 16) * 0.9 < 12 ? dim(mix(0x8fa05a, 0x4f7a34, soft(x / 3, y / 3, 4)), 1.1 - (y - 8) / 40) : Math.abs(x - 16) + Math.abs(y - 16) * 0.9 < 13.5 ? 0xe0c07a : c)); e.land((x) => 21 - hills(x, 4, 5) * 7, (x, y, t) => (Math.abs(x - 16) + Math.abs(y - 16) * 0.9 < 12 ? (y - t < 1 ? 0xf2ead2 : dim(0x8a7050, 1 - (y - t) / 22)) : e.at(x, y))); },
  fire(e) { e.each((x, y) => mix(0x5a1712, 0x1c0809, Math.hypot(x - 16, y - 18) / 20)); for (const [r, c] of [[12, 0xc23a18], [9, 0xef7a22], [6, 0xffc53c], [3.2, 0xfff3c0]] as const) e.each((x, y) => { const k = r * (0.25 + 0.75 * Math.min(1, Math.max(0, (y - (16 - r * 1.3)) / r))); return Math.abs(x - 16 + Math.sin(y / 3) * 1.6) < k * 0.8 && y > 16 - r * 1.3 && y < 19 + r * 0.8 ? c : null; }); e.each((x, y) => (Math.abs(Math.max(Math.abs(x - 15.5), Math.abs(y - 15.5)) - 14) < 0.6 ? 0xe0a63c : null)); },
  water(e) { e.each((x, y) => mix(0x2c6fa8, 0x0f2f5a, y / 32 + (soft(x / 5, y / 2, 3) - 0.5) * 0.5)); for (let i = 0; i < 4; i++) e.each((x, y) => (Math.abs(y - (7 + i * 6 + Math.sin(x / 32 * Math.PI * 4 + i) * 2.2)) < 0.8 ? mix(0xc7ecf2, 0x5fb0d0, i / 4) : null)); e.each((x, y) => { const k = (y - 7) / 11; return y > 6 && y < 22 && Math.hypot((x - 16) / (k < 0.7 ? 1 + k * 7 : 7), k > 0.7 ? (y - 15) / 7 : 0) < 1 ? dim(0x8fdcf0, 1.1 - (x + y - 20) / 60) : null; }); e.ball(13.5, 16, 1, 0xffffff, 1.6, 0); },
  wind(e) { e.wash([[0, 0x9fc9d8], [1, 0xe6efe6]]); for (const [cx, cy, r] of [[18, 10, 5], [12, 20, 4], [22, 24, 3]] as const) { e.line(0, cy + r, cx, cy + r, 0xffffff, 1); for (let a = Math.PI / 2; a > -Math.PI * 1.05; a -= 0.08) { const k = r * (1 - (Math.PI / 2 - a) / 9); e.dot(cx + Math.cos(a) * k, cy + Math.sin(a) * k, 0xffffff); e.dot(cx + Math.cos(a) * k + 1, cy + Math.sin(a) * k, 0xb9d6de); } } for (const [x, y] of [[26, 6], [28, 15], [6, 7], [8, 27], [27, 29]]) { e.dot(x, y, 0x7fae5a); e.dot(x + 1, y - 1, 0x5f8f42); } },
};

const done = new Map<PaintingId, Easel>();
/** Dots of a painting, 0xrrggbb, row by row from the top, and how many to a row and a column. */
export function paintingDots(id: PaintingId): { w: number; h: number; px: Int32Array } {
  let e = done.get(id);
  if (!e) {
    const [w, h] = PAINTINGS[id];
    e = new Easel(w * 16, h * 16);
    SCENES[id](e);
    e.varnish([...id].reduce((n, c) => Math.imul(n, 31) + c.charCodeAt(0) | 0, 7) & 0xffff);
    done.set(id, e);
  }
  return e;
}
