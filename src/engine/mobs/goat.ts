import type { ModelDef, RGB } from './model';
import { grain, mix, mul, noise3, shade } from './animals';

/**
 * The goat: a shaggy white mountain goat with a hanging fringe over its
 * chest, a long muzzle, a beard and two ridged horns, either of which may be
 * gone. Boxes follow the vanilla proportions; the paint is original.
 */
const COAT: RGB = [236, 228, 214], SHADE: RGB = [204, 190, 170], GREY: RGB = [150, 138, 126], HORN: RGB = [112, 100, 90];

/** `horns`: 1 the left one, 2 the right one. */
export function goatModel(horns: number): ModelDef {
  return {
    parts: [
      { name: 'body', pivot: [0, 11, 0], cubes: [
        { from: [-4.5, 6, -7], size: [9, 11, 16] },
        { from: [-5.5, 4, -8], size: [11, 14, 11] },
      ] },
      { name: 'head', pivot: [0, 13, -7], cubes: [] },
      { name: 'nose', parent: 'head', pivot: [0, 18, -8], rest: [-55, 0, 0], cubes: [{ from: [-2.5, 15, -16], size: [5, 7, 10] }] },
      { name: 'beard', parent: 'head', pivot: [0, 13, -11], cubes: [{ from: [0, 6, -14], size: [0, 7, 5] }] },
      { name: 'earR', parent: 'head', pivot: [2.5, 20, -9.5], cubes: [{ from: [2.5, 19, -10], size: [3, 2, 1] }] },
      { name: 'earL', parent: 'head', pivot: [-2.5, 20, -9.5], cubes: [{ from: [-5.5, 19, -10], size: [3, 2, 1] }] },
      { name: 'hornR', parent: 'head', pivot: [1.5, 19, -9], cubes: [{ from: [0.5, 19, -10], size: [2, 7, 2] }] },
      { name: 'hornL', parent: 'head', pivot: [-1.5, 19, -9], cubes: [{ from: [-2.5, 19, -10], size: [2, 7, 2] }] },
      { name: 'legFR', pivot: [2, 10, -4.5], cubes: [{ from: [0.5, 0, -6], size: [3, 10, 3] }] },
      { name: 'legFL', pivot: [-2, 10, -4.5], cubes: [{ from: [-3.5, 0, -6], size: [3, 10, 3] }] },
      { name: 'legBR', pivot: [2, 10, 5.5], cubes: [{ from: [0.5, 0, 4], size: [3, 6, 3] }] },
      { name: 'legBL', pivot: [-2, 10, 5.5], cubes: [{ from: [-3.5, 0, 4], size: [3, 6, 3] }] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const side = face === 'left' || face === 'right';
      if (part.startsWith('horn')) {
        if (!(horns & (part === 'hornR' ? 2 : 1))) return null;
        // Growth rings, paler at the root and dark at the tip.
        const c = mix(HORN, v < 2 ? [66, 58, 54] : [168, 154, 138], v < 2 ? 0.7 : (v / h) * 0.6);
        return grain(shade(v % 2 === 0 ? c : mul(c, 0.82), face, u, v, w, h, 0.08), p, 0.05);
      }
      if (part === 'beard') {
        const back = face === 'right' ? w - 1 - u : u;
        const len = [4, 7, 6, 4, 2][back];
        if (v >= len) return null;
        return grain(v === len - 1 ? SHADE : COAT, p, 0.08);
      }
      const n = noise3(p[0], p[1] * 0.6, p[2], 1.8, 41);
      let c: RGB = mix(COAT, SHADE, Math.max(0, n - 0.35));
      if (part === 'body' && cube === 1) {
        // The fringe: ragged locks hanging to different lengths.
        if (face !== 'top' && face !== 'bottom') {
          const lock = noise3((side ? p[2] : p[0]) * 1.3, 3, side ? p[0] : p[2], 1.1, 7);
          if (v >= h - 1 - Math.floor(lock * 3)) return null;
          if (Math.floor((side ? p[2] : p[0]) + 40) % 3 === 0 && v > 3) c = mix(c, SHADE, 0.7);
          if (v < 2) c = mix(c, [250, 246, 238], 0.6);
        }
        if (face === 'bottom') return null;
      }
      if (part === 'body' && face === 'top') c = mix(c, GREY, u >= Math.floor(w / 2) - 1 && u <= Math.floor(w / 2) ? 0.45 : 0.08);
      if (part === 'body' && face === 'bottom') c = SHADE;
      if (part.startsWith('ear')) c = face === 'front' && v === 1 ? [204, 150, 138] : mix(COAT, GREY, 0.35);
      if (part.startsWith('leg')) {
        if (p[1] < 1.6) return face === 'bottom' ? [40, 36, 34] : grain([72, 64, 60], p, 0.08);
        c = mix(c, GREY, p[1] < 4 ? 0.45 : 0.15);
      }
      if (part === 'nose') {
        // The long face: `along` runs from the brow (0) to the lips (9).
        const along = side ? (face === 'right' ? u : w - 1 - u) : 0;
        const fore = side ? (face === 'right' ? w - 1 - u : u) : 9 - v;
        void along;
        if (side && fore === 6 && v === 2) return [22, 18, 18];
        if (side && fore === 7 && v === 2) return [226, 184, 78];
        if (side && (fore === 6 || fore === 7) && v === 1) c = mix(COAT, GREY, 0.5);
        if (face === 'front') {
          if (v === 1 && (u === 1 || u === 3)) return [92, 66, 64];
          c = v <= 2 ? [206, 172, 162] : mix(COAT, GREY, 0.3);
          if (v === 4) c = mul(c, 0.72);
        } else if (side && fore <= 1) c = mix(COAT, [206, 172, 162], 0.5);
        if (face === 'top' && u === 2) c = mix(c, GREY, 0.4);
      }
      return grain(shade(c, face, u, v, w, h, 0.12), p, 0.05);
    },
  };
}
