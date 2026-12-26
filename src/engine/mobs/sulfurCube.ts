import type { ModelDef, RGB, RGBA } from './model';
import { hash3, mix, mul, noise3 } from './animals';

/**
 * The sulfur cube: a clear block of yellow jelly, nearly a block wide, with
 * crystals on its crown and a sleepy face on its front; within it a lump of
 * sulfur, or the block it swallowed. The jelly is a model of its own that is
 * drawn over the rest and seen through.
 */
const LUMP: RGB = [206, 188, 58], LUMP_DARK: RGB = [142, 120, 32], JELLY: RGB = [238, 226, 104], PALE: RGB = [255, 250, 186];

export const SULFUR_CUBE: ModelDef = {
  // (The first part carries the jelly, which stays when the lump makes room for a block.)
  parts: [{ name: 'body', pivot: [0, 0, 0], cubes: [] }, { name: 'head', pivot: [0, 0, 0], cubes: [
    { from: [-3, 4, -3], size: [6, 6, 6] }, { from: [-1.5, 9, -1], size: [3, 3, 3] }, { from: [2, 6, -1.5], size: [3, 2.5, 3] }, { from: [-4.6, 5, 0], size: [2.6, 3, 2.6] },
  ] }],
  paint(_part, _cube, _face, u, v, w, h, p): RGB {
    const c = mix(LUMP, LUMP_DARK, noise3(p[0], p[1], p[2], 2.2, 1601)), k = hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 1602);
    return mul(k > 0.9 ? mix(c, PALE, 0.6) : c, (u === 0 || v === 0 || u === w - 1 || v === h - 1 ? 0.88 : 1) * (0.84 + p[1] * 0.016));
  },
};

const EYE: RGBA = [38, 34, 14, 255], LID: RGBA = [176, 158, 44, 235];
export const SULFUR_JELLY: ModelDef = {
  parts: [{ name: 'body', pivot: [0, 0, 0], cubes: [
    { from: [-7.84, 0, -7.84], size: [15.68, 15.68, 15.68] },
    { from: [-5, 15.68, -1], size: [2, 2, 2] }, { from: [-3, 15.68, 1], size: [1.5, 3, 1.5] }, { from: [3, 15.68, -3], size: [2, 1.6, 2] },
  ] }, { name: 'head', pivot: [0, 0, 0], cubes: [] }],
  paint(_part, cube, face, u, v, w, h, p): RGBA {
    if (cube > 0) { const c = mix(PALE, LUMP, v / Math.max(1, h) * 0.6 + hash3(u, v, cube, 1603) * 0.2); return [c[0], c[1], c[2], 226]; }
    if (face === 'front') {
      // Two long eyes under heavy lids, and a small mouth between them.
      const x = Math.abs(p[0]), y = p[1];
      if (x > 3 && x < 6 && y > 6 && y < 8) return EYE;
      if (x > 3 && x < 6 && y >= 8 && y < 9) return LID;
      if (x < 1.1 && y > 4 && y < 5) return EYE;
    }
    const d = Math.min(u, v, w - 1 - u, h - 1 - v);
    let c = mix(JELLY, mul(JELLY, 0.84), noise3(p[0], p[1], p[2], 3.4, 1604)), a = d === 0 ? 196 : d === 1 ? 122 : 84;
    if (d === 0) c = mix(c, PALE, 0.4);
    if (face !== 'bottom' && (u === 1 || v === 1) && u + v < 5 && d > 0) { c = PALE; a = 210; }
    if (d > 0 && hash3(u, v, face.length * 7 + w, 1605) > 0.95) { c = PALE; a = 158; }
    if (face === 'bottom') c = mul(c, 0.82);
    return [c[0], c[1], c[2], a];
  },
};
