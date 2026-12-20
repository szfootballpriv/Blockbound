import type { Face, ModelDef, RGB } from './model';
import { DYE_RGB } from '../TexturePainter';
import { SHEEP_WOOL_COLOURS } from '../../world/blocks';

/**
 * The farm animals' models and skins: original blocky designs sized to the
 * vanilla hitboxes (pig 0.9 x 0.9, cow 0.9 x 1.4, sheep 0.9 x 1.3, chicken
 * 0.4 x 0.7). Skins are painted from code: soft value noise for hide and
 * fur, shading that darkens towards the belly and the ground, and the
 * features (eyes, snouts, hooves) drawn on the faces they belong to.
 */

// --- Paint helpers --------------------------------------------------------

/** Deterministic hash of integer coordinates to [0, 1). */
export function hash3(x: number, y: number, z: number, seed = 0): number {
  let h = Math.imul(Math.floor(x) | 0, 374761393) ^ Math.imul(Math.floor(y) | 0, 668265263) ^ Math.imul(Math.floor(z) | 0, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth 3D value noise in [0, 1) at frequency 1/scale. */
export function noise3(x: number, y: number, z: number, scale: number, seed = 0): number {
  x /= scale; y /= scale; z /= scale;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz, seed);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), sx), l(c(0, 1, 0), c(1, 1, 0), sx), sy),
    l(l(c(0, 0, 1), c(1, 0, 1), sx), l(c(0, 1, 1), c(1, 1, 1), sx), sy),
    sz,
  );
}

export const mul = (c: RGB, f: number): RGB => [c[0] * f, c[1] * f, c[2] * f];
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Per-texel grain: a small random brightness change. */
export function grain(c: RGB, p: [number, number, number], amount: number, seed = 1): RGB {
  return mul(c, 1 + (hash3(p[0] * 2, p[1] * 2, p[2] * 2, seed) - 0.5) * amount);
}

/**
 * Baked shading: tops a touch brighter, undersides and the lower parts of
 * sides darker (light from above), plus a darker rim on each face's edges.
 */
export function shade(c: RGB, face: Face, u: number, v: number, w: number, h: number, depth = 0.12): RGB {
  let f = face === 'top' ? 1.06 : face === 'bottom' ? 0.72 : 1 - (v / Math.max(1, h - 1)) * depth;
  const edge = Math.min(u, v, w - 1 - u, h - 1 - v);
  if (edge === 0 && w > 2 && h > 2) f *= 0.93;
  return mul(c, f);
}

/** Two eyes on a face of width w: row `row`, `inset` texels from the sides, `gap` between them. */
function eyeAt(u: number, v: number, w: number, row: number, inset: number): 'white' | 'pupil' | null {
  if (v !== row) return null;
  // Right eye (seen on the left of the face image) and left eye; pupils face forward-inwards.
  if (u === inset) return 'white';
  if (u === inset + 1) return 'pupil';
  if (u === w - 1 - inset) return 'white';
  if (u === w - 2 - inset) return 'pupil';
  return null;
}

// --- Pig --------------------------------------------------------------------

const PIG_SKIN: RGB = [238, 160, 162];
const PIG_DARK: RGB = [206, 118, 126];

export const PIG: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 10, 0], cubes: [{ from: [-5, 6, -8], size: [10, 8, 16] }] },
    { name: 'head', pivot: [0, 11, -8], cubes: [{ from: [-4, 7, -15], size: [8, 8, 7], skip: ['back'] }] },
    { name: 'snout', parent: 'head', pivot: [0, 10, -15], cubes: [{ from: [-2, 8, -16], size: [4, 3, 1], skip: ['back'] }] },
    { name: 'earR', parent: 'head', pivot: [3.5, 15, -10], rest: [0, 0, -40], cubes: [{ from: [3, 14.5, -11.5], size: [3, 1, 3] }] },
    { name: 'earL', parent: 'head', pivot: [-3.5, 15, -10], rest: [0, 0, 40], cubes: [{ from: [-6, 14.5, -11.5], size: [3, 1, 3] }] },
    { name: 'tail', parent: 'body', pivot: [0, 12.5, 8], rest: [30, 0, 0], cubes: [{ from: [-0.5, 12, 8], size: [1, 1, 2] }] },
    { name: 'legFR', pivot: [3, 6, -5], cubes: [{ from: [1, 0, -7], size: [4, 6, 4] }] },
    { name: 'legFL', pivot: [-3, 6, -5], cubes: [{ from: [-5, 0, -7], size: [4, 6, 4] }] },
    { name: 'legBR', pivot: [3, 6, 5], cubes: [{ from: [1, 0, 3], size: [4, 6, 4] }] },
    { name: 'legBL', pivot: [-3, 6, 5], cubes: [{ from: [-5, 0, 3], size: [4, 6, 4] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    // Mottled pink hide, a touch darker and rosier underneath.
    let c = mix(PIG_SKIN, PIG_DARK, noise3(p[0], p[1], p[2], 3.5, 11) * 0.45);
    if (p[1] < 9 && part === 'body') c = mix(c, PIG_DARK, 0.25);
    if (part === 'snout') {
      c = [226, 128, 138];
      if (face === 'front' && v === 1 && (u === 0 || u === 3)) return [118, 52, 64]; // nostrils
    }
    if (part === 'head' && face === 'front') {
      const e = eyeAt(u, v, w, 3, 1);
      if (e === 'white') return [246, 240, 236];
      if (e === 'pupil') return [36, 22, 26];
      if (v === 2 && (u === 1 || u === 2 || u === w - 2 || u === w - 3)) c = mul(c, 0.86); // brows
    }
    if (part.startsWith('ear')) c = mul(c, face === 'bottom' ? 0.85 : 1.02);
    if (part.startsWith('leg') && v >= h - 1 && face !== 'top') return [96, 66, 64]; // trotters
    if (part.startsWith('leg') && face === 'bottom') return [86, 60, 58];
    return grain(shade(c, face, u, v, w, h), p, 0.06);
  },
};

// --- Cow --------------------------------------------------------------------

const COW_WHITE: RGB = [238, 234, 226];
const COW_DARK: RGB = [70, 50, 40];

function cowPatch(p: [number, number, number]): boolean {
  // Large irregular patches: two octaves of noise, sampled in model space so they wrap over edges.
  const n = noise3(p[0], p[1], p[2], 5.5, 7) * 0.7 + noise3(p[0], p[1], p[2], 2.2, 8) * 0.3;
  return n > 0.53;
}

export const COW: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 17, 0], cubes: [{ from: [-6, 12, -9], size: [12, 10, 18] }, { from: [-2, 11, 3], size: [4, 1, 4], skip: ['top'] }] },
    { name: 'head', pivot: [0, 19, -9], cubes: [{ from: [-4, 15, -15], size: [8, 8, 6], skip: ['back'] }] },
    { name: 'muzzle', parent: 'head', pivot: [0, 17, -15], cubes: [{ from: [-3, 15, -16], size: [6, 4, 1], skip: ['back'] }] },
    { name: 'hornR', parent: 'head', pivot: [4, 22, -12.5], cubes: [{ from: [4, 21, -13], size: [2, 1, 1] }, { from: [5, 22, -13], size: [1, 2, 1] }] },
    { name: 'hornL', parent: 'head', pivot: [-4, 22, -12.5], cubes: [{ from: [-6, 21, -13], size: [2, 1, 1] }, { from: [-6, 22, -13], size: [1, 2, 1] }] },
    { name: 'earR', parent: 'head', pivot: [4, 20.5, -11], rest: [0, 0, -20], cubes: [{ from: [4, 20, -11.5], size: [2, 1, 1] }] },
    { name: 'earL', parent: 'head', pivot: [-4, 20.5, -11], rest: [0, 0, 20], cubes: [{ from: [-6, 20, -11.5], size: [2, 1, 1] }] },
    { name: 'tail', parent: 'body', pivot: [0, 21.5, 9], rest: [8, 0, 0], cubes: [{ from: [-0.5, 13, 9], size: [1, 9, 1] }, { from: [-1, 11, 8.75], size: [2, 2, 1.5] }] },
    { name: 'legFR', pivot: [4, 12, -6], cubes: [{ from: [2, 0, -8], size: [4, 12, 4] }] },
    { name: 'legFL', pivot: [-4, 12, -6], cubes: [{ from: [-6, 0, -8], size: [4, 12, 4] }] },
    { name: 'legBR', pivot: [4, 12, 6], cubes: [{ from: [2, 0, 4], size: [4, 12, 4] }] },
    { name: 'legBL', pivot: [-4, 12, 6], cubes: [{ from: [-6, 0, 4], size: [4, 12, 4] }] },
  ],
  paint(part, cube, face, u, v, w, h, p) {
    let c: RGB = cowPatch(p) ? COW_DARK : COW_WHITE;
    if (part === 'body' && cube === 1) return grain(shade([232, 170, 168], face, u, v, w, h), p, 0.05); // udder
    if (part === 'head') {
      // A dark head with a white blaze down the face.
      c = COW_DARK;
      if (face === 'front' && u >= 3 && u <= 4 && v <= 5) c = COW_WHITE;
      if (face === 'top' && u >= 3 && u <= 4) c = COW_WHITE;
      if (face === 'front') {
        const e = eyeAt(u, v, w, 3, 1);
        if (e === 'white') return [236, 228, 220];
        if (e === 'pupil') return [16, 10, 8];
      }
    }
    if (part === 'muzzle') {
      c = [214, 168, 156];
      if (face === 'front' && v === 1 && (u === 1 || u === 4)) return [80, 50, 48];
      if (face === 'front' && v === 3) c = mul(c, 0.86);
    }
    if (part.startsWith('horn')) {
      const tip = (part === 'hornR' ? cube === 1 && p[1] > 23 : cube === 1 && p[1] > 23);
      return grain(shade(tip ? [120, 108, 90] : [228, 220, 196], face, u, v, w, h, 0.05), p, 0.05);
    }
    if (part.startsWith('ear')) c = COW_DARK;
    if (part === 'tail') c = cube === 1 ? [46, 34, 28] : COW_DARK;
    if (part.startsWith('leg') && p[1] < 2) return face === 'bottom' ? [36, 32, 30] : mul([58, 52, 48], 1 - (1 - p[1] / 2) * 0.2); // hooves
    const fur = noise3(p[0] * 3, p[1] * 3, p[2] * 3, 1, 3);
    return shade(mul(c, 0.94 + fur * 0.1), face, u, v, w, h);
  },
};

// --- Sheep --------------------------------------------------------------------

/**
 * Wool colours in the order of SHEEP_WOOL_COLOURS (all 16 dye colours; the
 * shader multiplies the white wool texture by these). Taken from the wool
 * blocks' own colours, brightened so white wool stays white, so a dyed sheep
 * matches the wool it drops.
 */
export const WOOL_TINTS: RGB[] = SHEEP_WOOL_COLOURS.map((c) => DYE_RGB[c].map((v) => Math.min(255, Math.round(v * 255 / 236))) as RGB);

const SHEEP_FACE: RGB = [84, 70, 64];
const SHEEP_SKIN: RGB = [214, 188, 172];

export const SHEEP: ModelDef = {
  parts: [
    {
      name: 'body', pivot: [0, 14, 0], cubes: [
        { from: [-4, 10, -7], size: [8, 7, 14] },
        { from: [-4, 10, -7], size: [8, 7, 14], inflate: 1.75, wool: true },
      ],
    },
    {
      name: 'head', pivot: [0, 16, -7], cubes: [
        { from: [-3, 13, -13], size: [6, 6, 7], skip: ['back'] },
        { from: [-3, 16, -11], size: [6, 3, 5], inflate: 0.6, wool: true, skip: ['front'] },
      ],
    },
    { name: 'earR', parent: 'head', pivot: [3, 17.5, -9.5], rest: [0, 0, -25], cubes: [{ from: [3, 17, -10], size: [2, 1, 1] }] },
    { name: 'earL', parent: 'head', pivot: [-3, 17.5, -9.5], rest: [0, 0, 25], cubes: [{ from: [-5, 17, -10], size: [2, 1, 1] }] },
    ...([['FR', 2.5, -4], ['FL', -2.5, -4], ['BR', 2.5, 5], ['BL', -2.5, 5]] as const).map(([n, x, z]) => ({
      name: `leg${n}`, pivot: [x, 10, z] as [number, number, number], cubes: [
        { from: [x - 2, 0, z - 2] as [number, number, number], size: [4, 10, 4] as [number, number, number] },
        { from: [x - 2, 6, z - 2] as [number, number, number], size: [4, 4, 4] as [number, number, number], inflate: 0.5, wool: true },
      ],
    })),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const woolly = (part === 'body' && cube === 1) || (part === 'head' && cube === 1) || (part.startsWith('leg') && cube === 1);
    if (woolly) {
      // White curly fleece: tight noise curls, shaded deeper in the crevices.
      const curl = noise3(p[0] * 2.2, p[1] * 2.2, p[2] * 2.2, 1, 21) * 0.6 + noise3(p[0], p[1], p[2], 1.6, 22) * 0.4;
      const base: RGB = [246, 244, 240];
      return shade(mul(base, 0.8 + curl * 0.25), face, u, v, w, h, 0.18);
    }
    let c = part === 'head' || part.startsWith('ear') || part.startsWith('leg') ? SHEEP_FACE : SHEEP_SKIN;
    if (part === 'head' && face === 'front') {
      const e = eyeAt(u, v, w, 2, 0);
      if (e === 'white') return [228, 216, 190];
      if (e === 'pupil') return [24, 18, 16];
      if (v >= 4 && u >= 2 && u <= 3) c = mul(c, 0.7); // nose
    }
    if (part.startsWith('leg') && p[1] < 1.5) return face === 'bottom' ? [30, 26, 24] : [44, 38, 36];
    return grain(shade(c, face, u, v, w, h), p, 0.08, 5);
  },
};

// --- Chicken --------------------------------------------------------------------

export const CHICKEN: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 7, 0], cubes: [{ from: [-3, 4, -4], size: [6, 6, 8] }] },
    { name: 'tail', parent: 'body', pivot: [0, 9, 4], rest: [-25, 0, 0], cubes: [{ from: [-2, 8, 4], size: [4, 4, 1] }] },
    { name: 'head', pivot: [0, 9, -4], cubes: [{ from: [-2, 9, -6], size: [4, 6, 3] }] },
    { name: 'beak', parent: 'head', pivot: [0, 12, -6], cubes: [{ from: [-2, 11, -8], size: [4, 2, 2], skip: ['back'] }] },
    { name: 'wattle', parent: 'head', pivot: [0, 10, -6], cubes: [{ from: [-1, 9, -7], size: [2, 2, 1], skip: ['back'] }] },
    { name: 'comb', parent: 'head', pivot: [0, 15, -4.5], cubes: [{ from: [-0.5, 15, -6], size: [1, 1, 3] }] },
    { name: 'wingR', pivot: [3, 9, 0], cubes: [{ from: [3, 5, -3], size: [1, 4, 6] }] },
    { name: 'wingL', pivot: [-3, 9, 0], cubes: [{ from: [-4, 5, -3], size: [1, 4, 6] }] },
    { name: 'legR', pivot: [1.5, 5, 0.5], cubes: [{ from: [1, 0, 0], size: [1, 5, 1] }, { from: [0, 0, -1.5], size: [3, 0, 3] }] },
    { name: 'legL', pivot: [-1.5, 5, 0.5], cubes: [{ from: [-2, 0, 0], size: [1, 5, 1] }, { from: [-3, 0, -1.5], size: [3, 0, 3] }] },
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const feather: RGB = [250, 248, 242];
    if (part === 'beak') return shade([236, 172, 60], face, u, v, w, h, 0.25);
    if (part === 'wattle' || part === 'comb') return grain(shade([214, 40, 40], face, u, v, w, h), p, 0.1);
    if (part.startsWith('leg')) {
      if (cube === 1 && face === 'top') {
        // Three toes on the flat foot.
        const toe = u === 1 || (v === 0 && (u === 0 || u === 2)) || v === 1;
        return toe ? [232, 168, 64] : null;
      }
      return cube === 1 ? null : [222, 156, 56];
    }
    let c = feather;
    if (part === 'head' && face === 'front') {
      const e = eyeAt(u, v, w, 1, 0);
      if (e === 'white') return [30, 26, 22];
      if (e === 'pupil') return [250, 248, 242];
    }
    if ((part === 'head') && (face === 'left' || face === 'right') && v === 1 && (face === 'right' ? u === w - 1 : u === 0)) return [30, 26, 22];
    if (part.startsWith('wing')) {
      // Layered flight feathers: faint rows, darker tips at the back.
      c = mul(feather, v % 2 === 0 ? 0.97 : 1);
      if ((face === 'left' || face === 'right') && (face === 'right' ? u <= 1 : u >= w - 2)) c = mul(c, 0.86);
    }
    if (part === 'tail') c = mul(feather, 0.95);
    // Soft feather texture: fine noise, slightly warm underneath.
    const f = noise3(p[0] * 3, p[1] * 3, p[2] * 3, 1, 31);
    c = mul(c, 0.94 + f * 0.08);
    if (p[1] < 6) c = mix(c, [236, 228, 210], 0.4);
    return shade(c, face, u, v, w, h, 0.1);
  },
};
