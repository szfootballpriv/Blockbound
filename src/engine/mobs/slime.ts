import type { ModelDef, RGB, RGBA } from './model';
import { hash3, mix, mul, noise3 } from './animals';

/**
 * The slime: a dark, bubbly heart with a face, afloat in a clear block of
 * jelly. The jelly is a model of its own, drawn over the rest and seen
 * through; both are half a block at size 1 and grow with it.
 */
const CORE: RGB = [92, 158, 74];
const DEEP: RGB = [58, 116, 52];
const JELLY: RGB = [146, 236, 112];

export const SLIME: ModelDef = {
  parts: [
    { name: 'head', pivot: [0, 0, 0], cubes: [
      { from: [-3, 1, -3], size: [6, 6, 6] },
      { from: [1.25, 4, -3.5], size: [2, 2, 2] },
      { from: [-3.25, 4, -3.5], size: [2, 2, 2] },
      { from: [-1, 2, -3.4], size: [1, 1, 1] },
    ] },
  ],
  paint(_part, cube, face, u, v, w, h, p): RGB {
    if (cube === 3) return [12, 26, 12];
    if (cube > 0) {
      // Wet black eyes that catch the light.
      if (face === 'front') return u === 1 && v === 0 ? [74, 118, 66] : [10, 22, 10];
      return [18, 34, 18];
    }
    let c = mix(CORE, DEEP, noise3(p[0], p[1], p[2], 2, 301));
    if (hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 302) > 0.9) c = mix(c, [160, 220, 128], 0.6);
    const edge = u === 0 || v === 0 || u === w - 1 || v === h - 1;
    return mul(c, (edge ? 0.9 : 1) * (0.86 + p[1] * 0.03));
  },
};

/** Alpha of the jelly's middle and rim. */
const CLEAR = 92, RIM = 176;

export const SLIME_JELLY: ModelDef = {
  parts: [{ name: 'head', pivot: [0, 0, 0], cubes: [{ from: [-4, 0, -4], size: [8, 8, 8] }] }],
  paint(_part, _cube, face, u, v, w, h, p): RGBA {
    const d = Math.min(u, v, w - 1 - u, h - 1 - v);
    let c = mix(JELLY, mul(JELLY, 0.8), noise3(p[0], p[1], p[2], 2.6, 303)), a = d === 0 ? RIM : d === 1 ? 116 : CLEAR;
    if (d === 0) c = mix(c, [176, 236, 144], 0.35);
    // Light caught in one corner, and a few bubbles where they do not hide its face.
    if (face !== 'bottom' && (u === 0 || v === 0) && u + v < 3) { c = [224, 255, 204]; a = 200; }
    if (d > 0 && face !== 'front' && hash3(u, v, face.length * 7 + w, 304) > 0.93) { c = [188, 246, 160]; a = 160; }
    if (face === 'bottom') c = mul(c, 0.82);
    return [c[0], c[1], c[2], a];
  },
};
