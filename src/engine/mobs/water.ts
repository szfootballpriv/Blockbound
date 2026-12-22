import type { CubeDef, Face, ModelDef, PartDef, RGB, RGBA } from './model';
import { GLOW } from './model';
import type { Pose } from './model';
import { DYE_RGB } from '../TexturePainter';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { DyeColour } from '../../world/blocks';
import { tropicalFish, type TropicalPattern } from '../../mobs/defs';

/**
 * Fish, squid and dolphins. The boxes follow the vanilla models' sizes (so
 * they swim, turn and fit through gaps alike); the paint is original.
 */

type V3 = [number, number, number];
/** A box given as in vanilla's model code: pivot, offset and size, y down and the right side at -x. */
const at = ([px, py, pz]: V3, [bx, by, bz]: V3, [w, h, d]: V3, o: Partial<CubeDef> = {}): CubeDef => ({ from: [-(px + bx) - w, 24 - (py + by + h), pz + bz], size: [w, h, d], ...o });
const pivot = ([x, y, z]: V3): V3 => [-x, 24 - y, z];
const part = (name: string, p: V3, cubes: [V3, V3, Partial<CubeDef>?][], o: Partial<PartDef> = {}): PartDef => ({ name, pivot: pivot(p), cubes: cubes.map(([b, s, c]) => at(p, b, s, c)), ...o });

/** Fins are thin rays with a ragged edge. */
const ray = (c: RGB, dark: RGB, along: number, across: number, p: V3): RGB => grain(across % 2 === 0 ? c : mix(c, dark, 0.35 + along * 0.08), p, 0.05);
const EYE: RGB = [14, 14, 18];

// --- Cod ------------------------------------------------------------------------------

export const COD: ModelDef = {
  parts: [
    part('body', [0, 22, 0], [[[-1, -2, 0], [2, 4, 7]]]),
    part('head', [0, 22, 0], [[[-1, -2, -3], [2, 4, 3]], [[-1, -2, -4], [2, 3, 1]]], { parent: 'body' }),
    part('finR', [-1, 23, 0], [[[-2, 0, -1], [2, 0, 2]]], { parent: 'body', rest: [0, 0, 45] }),
    part('finL', [1, 23, 0], [[[0, 0, -1], [2, 0, 2]]], { parent: 'body', rest: [0, 0, -45] }),
    part('tail', [0, 22, 7], [[[0, -2, 0], [0, 4, 4]]], { parent: 'body' }),
    part('top', [0, 20, 0], [[[0, -1, -1], [0, 1, 6]]], { parent: 'body' }),
  ],
  paint(name, _c, face, u, v, w, h, p) {
    const back: RGB = [142, 116, 76], side: RGB = [186, 160, 112], belly: RGB = [226, 214, 184], fin: RGB = [160, 130, 84], dark: RGB = [98, 78, 50];
    if (name === 'tail') { if (p[2] > 10 && v > 0 && v < 3) return null; return ray(fin, dark, p[2] - 7, v, p); }
    if (name === 'top') return p[2] > 4 && u % 2 ? null : ray(fin, dark, 0, Math.floor(p[2]), p);
    if (name.startsWith('fin')) return ray(fin, dark, 1, u, p);
    if (name === 'head') {
      if ((face === 'left' || face === 'right') && v === 1 && Math.abs(p[2] + 1.5) < 0.6) return EYE;
      if ((face === 'left' || face === 'right') && v === 0 && Math.abs(p[2] + 1.5) < 0.6) return [228, 214, 170];
      if (face === 'front') return v === 1 ? [70, 48, 40] : grain(shade(mix(back, side, 0.5), face, u, v, w, h, 0.1), p, 0.05);
    }
    // A pale lateral line between a mottled back and a white belly.
    const row = face === 'top' ? 0 : face === 'bottom' ? 3 : v;
    let c = row === 0 ? back : row === 1 ? side : row === 2 ? mix(side, belly, 0.55) : belly;
    if (row <= 1 && hash3(p[0], p[1], p[2], 11) > 0.62) c = mix(c, dark, 0.45);
    if (row === 1 && face !== 'front' && face !== 'back' && p[2] > 0 && Math.floor(p[2]) % 2 === 0) c = mix(c, belly, 0.4);
    return grain(shade(c, face, u, v, w, h, 0.08), p, 0.05);
  },
};

// --- Salmon ---------------------------------------------------------------------------

export const SALMON: ModelDef = {
  parts: [
    part('body', [0, 20, 0], [[[-1.5, -2.5, 0], [3, 5, 8]]]),
    part('back', [0, 20, 8], [[[-1.5, -2.5, 0], [3, 5, 8]]]),
    part('head', [0, 20, 0], [[[-1, -2, -3], [2, 4, 3]]]),
    part('tail', [0, 20, 16], [[[0, -2.5, 0], [0, 5, 6]]], { parent: 'back' }),
    part('top', [0, 15.5, 5], [[[0, 0, 0], [0, 2, 3]]], { parent: 'body' }),
    part('topBack', [0, 15.5, 7], [[[0, 0, 1], [0, 2, 4]]], { parent: 'back' }),
    part('finR', [-1.5, 21.5, 0], [[[-2, 0, 0], [2, 0, 2]]], { parent: 'body', rest: [0, 0, 45] }),
    part('finL', [1.5, 21.5, 0], [[[0, 0, 0], [2, 0, 2]]], { parent: 'body', rest: [0, 0, -45] }),
  ],
  paint(name, _c, face, u, v, w, h, p) {
    const red: RGB = [178, 58, 50], deep: RGB = [128, 40, 40], green: RGB = [86, 96, 66], pale: RGB = [206, 150, 128], fin: RGB = [112, 84, 60], dark: RGB = [70, 56, 42];
    if (name === 'tail') { if (p[2] > 20 && v === 2) return null; return ray(fin, dark, (p[2] - 16) * 0.5, v, p); }
    if (name.startsWith('top') || name.startsWith('fin')) return ray(name.startsWith('top') ? [130, 60, 50] : fin, dark, 1, u + v, p);
    if (name === 'head') {
      if ((face === 'left' || face === 'right') && v === 1 && Math.abs(p[2] + 1.5) < 0.6) return EYE;
      if (face === 'front') return v === 2 ? [60, 40, 34] : grain(mix(green, dark, v === 0 ? 0.2 : 0), p, 0.06);
      const c = face === 'bottom' || (face !== 'top' && v === 3) ? pale : v === 2 ? mix(green, pale, 0.35) : green;
      return grain(shade(c, face, u, v, w, h, 0.1), p, 0.06);
    }
    const row = face === 'top' ? 0 : face === 'bottom' ? 4 : v;
    let c = row === 0 ? mix(deep, green, 0.35) : row <= 2 ? red : row === 3 ? mix(red, pale, 0.4) : pale;
    if (row <= 1 && hash3(p[0], p[1], p[2], 5) > 0.7) c = mix(c, [60, 34, 34], 0.5);
    if (p[2] < 1 && row > 0) c = mix(c, green, 0.45); // the green of the head runs into the red
    if (p[2] > 13) c = mix(c, fin, (p[2] - 13) * 0.14);
    return grain(shade(c, face, u, v, w, h, 0.08), p, 0.05);
  },
};

// --- Tropical fish ----------------------------------------------------------------------

const SMALL: PartDef[] = [
  part('head', [0, 22, 0], [[[-1, -1.5, -3], [2, 3, 6]]]),
  part('tail', [0, 22, 3], [[[0, -1.5, 0], [0, 3, 4]]], { parent: 'head' }),
  part('finR', [-1, 22.5, 0], [[[-2, -1, 0], [2, 2, 0]]], { parent: 'head', rest: [0, -45, 0] }),
  part('finL', [1, 22.5, 0], [[[0, -1, 0], [2, 2, 0]]], { parent: 'head', rest: [0, 45, 0] }),
  part('top', [0, 20.5, -3], [[[0, -3, 0], [0, 3, 6]]], { parent: 'head' }),
];
const LARGE: PartDef[] = [
  part('head', [0, 19, 0], [[[-1, -3, -3], [2, 6, 6]]]),
  part('tail', [0, 19, 3], [[[0, -3, 0], [0, 6, 5]]], { parent: 'head' }),
  part('finR', [-1, 20, 0], [[[-2, -1, 0], [2, 2, 0]]], { parent: 'head', rest: [0, -45, 0] }),
  part('finL', [1, 20, 0], [[[0, -1, 0], [2, 2, 0]]], { parent: 'head', rest: [0, 45, 0] }),
  part('top', [0, 16, -3], [[[0, -4, 0], [0, 4, 6]]], { parent: 'head' }),
  part('bottom', [0, 22, -3], [[[0, 0, 0], [0, 4, 6]]], { parent: 'head' }),
];

/**
 * Is the pattern's colour here? `t` runs from the nose (0) to the end of the
 * body (6) and on along the tail; `y` from the top of the body (0) to its
 * bottom (3 or 6); fins above and below reach outside that.
 */
const PATTERNS: Record<TropicalPattern, (t: number, y: number, fin: string) => boolean> = {
  kob: (t, y, f) => f === 'tail' ? t > 8 : f === 'top' ? t > 1.5 && y < -1 : (t > 1 && t < 2) || (t > 3 && t < 4) || (t >= 5 && t < 6),
  sunstreak: (t, y, f) => f === 'tail' ? y > 0.8 && y < 2.2 : f === 'top' ? y > -2 : y < 1 || (y < 2 && t < 2),
  snooper: (t, y, f) => f === 'tail' ? t < 8 : f === 'top' ? t > 3 : t < 2 || y > 2,
  dasher: (t, y, f) => f === 'tail' ? true : f === 'top' ? t > 4 : t > 3 || (y > 1 && y < 2),
  brinely: (t, y, f) => f === 'tail' ? (Math.floor(t) + Math.floor(y)) % 2 === 0 : f === 'top' ? Math.floor(t) % 2 === 1 : (Math.floor(t) + Math.floor(y)) % 2 === 0,
  spotty: (t, y, f) => f === 'tail' ? hash3(t, y, 1, 9) > 0.55 : f === 'top' ? hash3(t, y, 2, 9) > 0.6 : (Math.floor(t) % 3 === 1 && y < 1) || (Math.floor(t) % 3 === 2 && y >= 2),
  flopper: (t, y, f) => f === 'tail' ? t > 9 : f === 'top' ? y < -2 : f === 'bottom' ? y > 8 : t > 1 && t < 5 && y > 1 && y < 5,
  stripey: (t, _y, f) => f === 'tail' ? t < 7 : f === 'body' || f === 'top' || f === 'bottom' ? Math.floor(t) % 3 === 1 : false,
  glitter: (t, y, f) => f === 'tail' || f === 'body' ? hash3(t, y, 3, 21) > 0.62 : hash3(t, y, 4, 21) > 0.7,
  blockfish: (t, _y, f) => f === 'tail' ? false : t < 3,
  betty: (t, y, f) => f === 'tail' ? t > 8 : f === 'top' || f === 'bottom' ? t > 3 : (t > 2 && t < 4) || y < 1 || y > 5,
  clayfish: (t, y, f) => f === 'tail' ? y > 1 && y < 5 : f === 'top' ? t < 3 : f === 'bottom' ? t < 3 : (t >= 1 && t < 2) || (t >= 4 && t < 5 && y > 0.9 && y < 5.1),
};

export function tropicalFishModel(variant: string): ModelDef {
  const { pattern, base, colour, large } = tropicalFish(variant);
  const c0 = DYE_RGB[base as DyeColour], c1 = DYE_RGB[colour as DyeColour];
  const top = large ? 8 : 3.5; // the top of the body, in pixels up
  return {
    parts: large ? LARGE : SMALL,
    paint(name, _c, face, u, v, w, h, p) {
      const kind = name === 'head' ? 'body' : name, t = p[2] + 3, y = top - p[1];
      if (kind.startsWith('fin')) return ray(mix(c0, [255, 255, 255], 0.12), mul(c0, 0.6), 0, v, p);
      if (kind === 'body') {
        const eye = large ? 1.5 : 0.5;
        if ((face === 'left' || face === 'right') && Math.abs(y - eye) < 0.5 && t > 1 && t < 2) return EYE;
        if ((face === 'left' || face === 'right') && Math.abs(y - eye) < 0.5 && t > 0 && t < 1) return [240, 240, 236];
      }
      // Fins taper away from the body: a swept-back top and bottom, and a forked tail.
      if (kind === 'top' && y < -1 - t * (large ? 0.7 : 0.55)) return null;
      if (kind === 'bottom' && y - 6 > 1 + t * 0.7) return null;
      if (kind === 'tail') { const mid = large ? 3 : 1.5; if (t > (large ? 9 : 8.4) && Math.abs(y - mid) < (large ? 1.6 : 0.8)) return null; }
      const on = PATTERNS[pattern](t, y, kind);
      const c = on ? c1 : c0;
      if (kind !== 'body') return ray(c, mul(c, 0.62), 0, kind === 'tail' ? v : u, p);
      return grain(shade(mix(c, mul(c, 1.18), face === 'top' ? 0 : 0.3 * Math.max(0, y / (large ? 6 : 3))), face, u, v, w, h, 0.1), p, 0.05);
    },
  };
}

// --- Pufferfish --------------------------------------------------------------------------

/** All three sizes in one model; `posePuffer` shows the one it has. */
export const PUFFERFISH: ModelDef = {
  parts: [
    { name: 'head', pivot: [0, 0, 0], cubes: [] },
    // Small: a boxy little fish with eyes standing out.
    part('s', [0, 23, 0], [[[-1.5, -2, -1.5], [3, 2, 3]], [[-2.5, -3, -1.5], [1, 1, 1]], [[1.5, -3, -1.5], [1, 1, 1]], [[-1.5, -1, 1.5], [3, 0, 3]]]),
    part('sR', [-1.5, 22, -1.5], [[[-1, 0, 0], [1, 0, 2]]], { parent: 's' }),
    part('sL', [1.5, 22, -1.5], [[[0, 0, 0], [1, 0, 2]]], { parent: 's' }),
    // Half blown up.
    part('m', [0, 22, 0], [[[-2.5, -5, -2.5], [5, 5, 5]]]),
    part('mR', [-2.5, 17, -1.5], [[[-2, 1, 0], [2, 2, 0]]], { parent: 'm' }),
    part('mL', [2.5, 17, -1.5], [[[0, 1, 0], [2, 2, 0]]], { parent: 'm' }),
    part('mTop', [0, 17, 0], [[[-2.5, -1, -2.5], [5, 1, 0]], [[-2.5, -1, 2.5], [5, 1, 0]]], { parent: 'm' }),
    part('mSide', [0, 22, 0], [[[-3.5, -5, -2.5], [1, 5, 0]], [[2.5, -5, -2.5], [1, 5, 0]], [[-3.5, -5, 2.5], [1, 5, 0]], [[2.5, -5, 2.5], [1, 5, 0]]], { parent: 'm' }),
    part('mLow', [0, 22, 0], [[[-2.5, 0, -2.5], [5, 1, 0]], [[-2.5, 0, 2.5], [5, 1, 0]]], { parent: 'm' }),
    // A ball of spines.
    part('b', [0, 22, 0], [[[-4, -8, -4], [8, 8, 8]]]),
    part('bR', [-4, 15, -2], [[[-2, 0, -1], [2, 1, 2]]], { parent: 'b' }),
    part('bL', [4, 15, -2], [[[0, 0, -1], [2, 1, 2]]], { parent: 'b' }),
    part('bTop', [0, 14, 0], [[[-4, -1, -4], [8, 1, 0]], [[-4, -1, 0], [8, 1, 0]], [[-4, -1, 4], [8, 1, 0]]], { parent: 'b' }),
    part('bSide', [0, 22, 0], [[[-5, -8, -4], [1, 8, 0]], [[4, -8, -4], [1, 8, 0]], [[-5, -8, 0], [1, 8, 0]], [[4, -8, 0], [1, 8, 0]], [[-5, -8, 4], [1, 8, 0]], [[4, -8, 4], [1, 8, 0]]], { parent: 'b' }),
    part('bLow', [0, 22, 0], [[[-4, 0, -4], [8, 1, 0]], [[-4, 0, 0], [8, 1, 0]], [[-4, 0, 4], [8, 1, 0]]], { parent: 'b' }),
  ],
  paint(name, cube, face, u, v, w, h, p) {
    const back: RGB = [214, 146, 38], side: RGB = [240, 190, 60], belly: RGB = [244, 236, 214], blue: RGB = [54, 92, 128], fin: RGB = [250, 206, 90];
    if (/^[mb](Top|Side|Low)$/.test(name)) {
      // Spines: every other pixel, white at the tip.
      const along = name.endsWith('Side') ? v : u;
      return along % 2 === 0 ? null : name.endsWith('Low') ? [232, 226, 206] : [250, 238, 190];
    }
    if (/^[smb][RL]$/.test(name) || (name === 's' && cube === 3)) return ray(fin, [196, 140, 40], 0, u, p);
    if (name === 's' && cube > 0) return face === 'left' || face === 'right' || face === 'front' ? (face === 'front' ? EYE : [246, 246, 240]) : back;
    const row = face === 'top' ? 0 : face === 'bottom' ? 1 : (v + 0.5) / h;
    let c = row < 0.3 ? back : row < 0.55 ? side : belly;
    if (face === 'bottom') c = belly;
    if (row < 0.42 && noise3(p[0], p[1], p[2], 1.7, 41) > 0.62) c = mix(c, [150, 88, 24], 0.6);
    if (name !== 's' && face === 'front') {
      const x = Math.abs(p[0]), big = name === 'b', ey = big ? 2 : 1;
      if (v === ey && x > (big ? 2 : 1) && x < (big ? 3 : 2)) return EYE;
      if (v === ey && x > (big ? 3 : 2)) return [246, 246, 240];
      if (v === ey - 1 && x > (big ? 2 : 1)) return blue;
      if (v === ey + 2 && x < 1) return [150, 70, 60]; // the small round mouth
    }
    if (name === 's' && face === 'front' && v === 1 && u === 1) return [150, 70, 60];
    return grain(shade(c, face, u, v, w, h, 0.1), p, 0.05);
  },
};

export function posePufferfish(p: Pose, s: { puff: number; time: number }): void {
  ['s', 'm', 'b'].forEach((n, i) => {
    p.get(n).scale = i === s.puff ? 1 : 0;
    const f = 0.2 * Math.sin(s.time * 0.3);
    p.get(`${n}R`).rz = 0.4 * (n === 's' ? 1 : 0) + f; p.get(`${n}L`).rz = -0.4 * (n === 's' ? 1 : 0) - f;
  });
}

// --- Squid --------------------------------------------------------------------------------

export function squidModel(glow: boolean, dimmed = false): ModelDef {
  const arms: PartDef[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI * 2 / 8;
    arms.push({ name: `arm${i}`, pivot: pivot([Math.cos(a) * 5, 15, Math.sin(a) * 5]), rest: [0, 0, 0], order: 'YZX', cubes: [at([Math.cos(a) * 5, 15, Math.sin(a) * 5], [-1, 0, -1], [2, 18, 2])] });
  }
  const c = glow
    ? { base: [38, 128, 132] as RGB, light: [116, 226, 206] as RGB, dark: [22, 82, 96] as RGB, belly: [150, 244, 214] as RGB, eye: [226, 255, 244] as RGB }
    : { base: [62, 84, 108] as RGB, light: [92, 118, 142] as RGB, dark: [38, 54, 74] as RGB, belly: [124, 146, 166] as RGB, eye: [226, 230, 236] as RGB };
  return {
    parts: [{ name: 'head', pivot: [0, 16, 0], cubes: [at([0, 8, 0], [-6, -8, -6], [12, 16, 12], { inflate: 0.02 })] }, ...arms],
    paint(name, _cube, face, u, v, w, h, p): RGB | RGBA {
      const lit = (col: RGB): RGB | RGBA => (glow && !dimmed ? [col[0], col[1], col[2], GLOW] : dimmed ? mul(col, 0.55) : col);
      if (name !== 'head') {
        // Paler inside, with suckers in pairs, and lighter towards the tip.
        const along = v / h, inner = face === 'front' || face === 'left';
        let col = mix(c.base, c.light, along * 0.6);
        if (face === 'top' || face === 'bottom') col = c.dark;
        else if (inner && v % 3 === 1) col = c.belly;
        return lit(grain(shade(col, face, u, v, w, h, 0.05), p, 0.06));
      }
      const n = noise3(p[0], p[1], p[2], 2.6, 7);
      let col = mix(c.base, c.light, Math.max(0, n - 0.45) * 1.4);
      if (hash3(Math.floor(p[0] / 2), Math.floor(p[1] / 2), Math.floor(p[2] / 2), 13) > 0.84) col = mix(col, glow ? c.belly : c.dark, 0.6);
      if (face === 'bottom') {
        // The beak in a ring of arms.
        const d = Math.hypot(p[0], p[2]);
        return lit(grain(d < 1.5 ? [40, 30, 34] : d < 3 ? c.dark : mix(c.belly, c.base, 0.3), p, 0.05));
      }
      if (face === 'front' && v >= 10 && v <= 12) {
        // Wide, sleepy eyes low on the mantle.
        const x = Math.abs(p[0]);
        if (x > 2 && x < 5) return v === 10 ? lit(c.dark) : x < 4 && v === 11 ? EYE : lit(c.eye);
      }
      if (face === 'front' && v === 14 && Math.abs(p[0]) < 1.1) return lit(c.dark);
      col = mix(col, c.dark, face === 'top' ? 0.1 : 0.25 * (v / h));
      return lit(grain(shade(col, face, u, v, w, h, 0.1), p, 0.06));
    },
  };
}

/** Arms open and close together (vanilla SquidModel): each turns outwards about its own place on the ring. */
export function poseSquid(p: Pose, angle: number): void {
  for (let i = 0; i < 8; i++) {
    const e = p.get(`arm${i}`);
    e.ry = -(Math.PI / 2 - i * Math.PI / 4);
    e.rx = angle;
  }
}

// --- Dolphin --------------------------------------------------------------------------------

export const DOLPHIN: ModelDef = {
  parts: [
    part('body', [0, 22, -5], [[[-4, -7, 0], [8, 7, 13]]]),
    part('head', [0, 18, -8], [[[-4, -3, -3], [8, 7, 6]], [[-1, 2, -7], [2, 2, 4]]], { parent: 'body' }),
    part('top', [0, 22, -5], [[[-0.5, -10, 6], [1, 4, 5]]], { parent: 'body' }),
    part('finR', [-4, 20, -3], [[[-7, -0.5, 0], [7, 1, 4]]], { parent: 'body', rest: [0, 25, 30] }),
    part('finL', [4, 20, -3], [[[0, -0.5, 0], [7, 1, 4]]], { parent: 'body', rest: [0, -25, -30] }),
    part('tail', [0, 19.5, 6], [[[-2, -2.5, 0], [4, 5, 11]]], { parent: 'body', rest: [6, 0, 0] }),
    part('fluke', [0, 19.5, 15], [[[-5, -0.5, 0], [10, 1, 6]]], { parent: 'tail' }),
  ],
  paint(name, cube, face, u, v, w, h, p) {
    const back: RGB = [104, 120, 142], dark: RGB = [76, 90, 112], side: RGB = [146, 162, 180], belly: RGB = [226, 232, 238];
    if (name === 'fluke') {
      const x = Math.abs(p[0]), z = p[2] - 15;
      if ((face === 'top' || face === 'bottom') && (z < x * 0.45 - 0.6 || (x < 1.2 && z > 4.4))) return null;
      return grain(shade(mix(dark, back, 0.35), face, u, v, w, h, 0.05), p, 0.04);
    }
    if (name === 'top') {
      // A swept-back sickle.
      if ((face === 'left' || face === 'right') && p[2] - 1 < (p[1] - 8) * 0.55 - 0.6) return null;
      return grain(dark, p, 0.05);
    }
    if (name.startsWith('fin')) return (face === 'top' || face === 'bottom') && Math.abs(p[0]) > 9 && p[2] < -1.5 ? null : grain(mix(dark, back, 0.3), p, 0.05);
    if (name === 'head' && cube === 1) {
      // The beak: the smile runs along it.
      if (face !== 'top' && face !== 'bottom' && v === 1) return grain(face === 'front' ? belly : mix(belly, side, 0.2), p, 0.03);
      return grain(face === 'bottom' ? belly : v === 0 ? back : side, p, 0.04);
    }
    const y = p[1]; // 2 at the belly to 9 on the back
    let c: RGB = face === 'top' ? dark : face === 'bottom' ? belly : y > 7 ? back : y > 5 ? mix(back, side, 0.55) : y > 3.6 ? side : belly;
    // A soft wave along the flank where the grey meets the white.
    if ((face === 'left' || face === 'right') && y > 3 && y < 6 && Math.sin(p[2] * 0.55 + 0.6) * 1.1 + 4.4 > y) c = belly;
    if (name === 'tail') c = face === 'top' ? dark : face === 'bottom' ? mix(belly, side, 0.4) : v < 2 ? back : v < 4 ? side : belly;
    if (name === 'head' && (face === 'left' || face === 'right')) {
      if (v === 3 && Math.abs(p[2] + 8.5) < 0.6) return EYE;
      if (v === 3 && p[2] > -8.2 && p[2] < -6) c = dark;
      if (v === 5 && p[2] < -8) c = mul(side, 0.8); // the corner of the mouth
    }
    if (name === 'head' && face === 'top' && Math.abs(p[0]) < 1.1 && p[2] > -7 && p[2] < -6) return [40, 48, 62]; // blowhole
    return grain(shade(c, face as Face, u, v, w, h, 0.06), p, 0.035);
  },
};

export function poseDolphin(p: Pose, s: { time: number; moving: boolean; headYaw: number }): void {
  const b = p.get('body');
  p.get('head').ry = Math.max(-0.35, Math.min(0.35, s.headYaw));
  const c = Math.cos(s.time * 0.3);
  if (s.moving) {
    b.rx = 0.05 + 0.05 * c;
    p.get('tail').rx = 0.1 * c;
    p.get('fluke').rx = 0.2 * c;
  } else p.get('fluke').rx = 0.06 * Math.cos(s.time * 0.1);
}
