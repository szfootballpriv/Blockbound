import type { ModelDef, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { PandaGene } from '../../mobs/defs';

/**
 * The panda: a great barrel of a body with a dark band over the shoulders,
 * dark legs and ears and a patch round each eye. The personalities show in
 * the face; brown ones have brown where the others are black. Boxes follow
 * the vanilla proportions; the paint is original.
 */
const WHITE: RGB = [238, 236, 230], CREAM: RGB = [214, 206, 192];

export function pandaModel(kind: PandaGene): ModelDef {
  const brown = kind === 'brown';
  const dark: RGB = brown ? [134, 94, 62] : [44, 42, 48], deep: RGB = brown ? [102, 68, 44] : [26, 25, 30];
  const white: RGB = brown ? [230, 216, 194] : WHITE, cream: RGB = brown ? [206, 184, 154] : CREAM;
  return {
    parts: [
      { name: 'body', pivot: [0, 14, 0], cubes: [{ from: [-9.5, 7.5, -13], size: [19, 13, 26] }] },
      { name: 'head', pivot: [0, 12.5, -17], cubes: [
        { from: [-6.5, 7.5, -21], size: [13, 10, 9] },
        { from: [-3.5, 7.5, -23], size: [7, 5, 2], skip: ['back'] },
        { from: [3.5, 16.5, -18], size: [5, 4, 1] },
        { from: [-8.5, 16.5, -18], size: [5, 4, 1] },
      ] },
      { name: 'legFR', pivot: [5.5, 9, -9], cubes: [{ from: [2.5, 0, -12], size: [6, 9, 6] }] },
      { name: 'legFL', pivot: [-5.5, 9, -9], cubes: [{ from: [-8.5, 0, -12], size: [6, 9, 6] }] },
      { name: 'legBR', pivot: [5.5, 9, 9], cubes: [{ from: [2.5, 0, 6], size: [6, 9, 6] }] },
      { name: 'legBL', pivot: [-5.5, 9, 9], cubes: [{ from: [-8.5, 0, 6], size: [6, 9, 6] }] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const n = noise3(p[0], p[1], p[2], 2.4, 83);
      const pelt = (c: RGB): RGB => mul(c, hash3(p[0] * 2, Math.floor(p[1] / 2), p[2] * 2, 5) < 0.16 ? 0.91 : 1);
      if (part.startsWith('leg')) {
        if (face === 'bottom') return Math.hypot(u - 2.5, v - 2.5) < 1.6 ? [112, 88, 84] : grain(deep, p, 0.1);
        if (face === 'front' && v === h - 1) return u % 2 === 0 ? [150, 144, 140] : deep;
        return grain(shade(pelt(mix(dark, deep, n * 0.8)), face, u, v, w, h, 0.1), p, 0.06);
      }
      if (part === 'body') {
        // The band runs right round at the shoulders, its edge ragged.
        const edge = -5.5 + (n - 0.5) * 2.4;
        let c = p[2] < edge ? mix(dark, deep, n * 0.7) : mix(white, cream, Math.max(0, n - 0.35) + (face === 'bottom' ? 0.5 : 0));
        if (p[2] >= edge && p[2] < edge + 1) c = mix(c, dark, 0.35);
        if (face === 'back' && Math.abs(p[0]) < 1.6 && p[1] > 13 && p[1] < 16.5) c = mix(cream, dark, 0.25); // stub of a tail
        return grain(shade(pelt(c), face, u, v, w, h, 0.12), p, 0.045);
      }
      if (cube >= 2) return grain(face === 'front' && v > 0 && v < h - 1 && u > 0 && u < w - 1 ? deep : dark, p, 0.08);
      if (cube === 1) {
        if (face === 'front') {
          if (v === 0 && u >= 2 && u <= 4) return grain(deep, p, 0.1);
          if (v === 1 && u === 3) return deep;
          const grin = kind === 'lazy' || kind === 'playful';
          if (v === 3 && u >= 2 && u <= 4) return kind === 'playful' && u === 3 ? [206, 112, 116] : mix(cream, deep, 0.75);
          if (v === (grin ? 2 : 4) && (u === 1 || u === 5)) return mix(cream, deep, 0.6);
          if (kind === 'weak' && v >= 1 && v <= 2 && u === 4) return [150, 190, 128]; // a runny nose
        }
        if (face === 'top' && v === h - 1 && u >= 2 && u <= 4) return deep;
        return grain(mix(white, cream, 0.35), p, 0.04);
      }
      if (face === 'front') {
        const s = u < w / 2 ? u : w - 1 - u; // 0 at the cheek, 6 in the middle
        // Eye patches, drooping outwards; each temper has its own set of the eyes.
        const patch = (s === 2 && v >= 4 && v <= 6) || (s === 3 && v >= 3 && v <= 6) || (s === 4 && v >= 3 && v <= 5);
        if (kind === 'aggressive' && ((s === 5 && v === 4) || (s === 4 && v === 3) || (s === 3 && v === 2) || (s === 2 && v === 2))) return deep;
        if (kind === 'worried' && ((s === 2 && v === 2) || (s === 3 && v === 1) || (s === 4 && v === 1))) return mix(dark, white, 0.25);
        if (v === 4 && s === 3) return kind === 'lazy' ? deep : [250, 250, 248];
        if (v === 4 && s === 4 && patch) return kind === 'lazy' ? deep : [12, 12, 16];
        if (kind === 'lazy' && v === 5 && (s === 3 || s === 4)) return mul(dark, 1.7);
        if (patch) return grain(dark, p, 0.08);
      }
      if (face === 'back') return grain(shade(pelt(mix(white, cream, 0.3)), face, u, v, w, h, 0.1), p, 0.05);
      return grain(shade(pelt(mix(white, cream, Math.max(0, n - 0.4))), face, u, v, w, h, 0.1), p, 0.045);
    },
  };
}
