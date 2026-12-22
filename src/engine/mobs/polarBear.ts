import type { ModelDef, RGB } from './model';
import { grain, mix, mul, noise3, shade } from './animals';

/** The polar bear: heavy, high in the rump, cream-white with a dark nose; drawn 1.2 times this size. */
const FUR: RGB = [240, 238, 230], CREAM: RGB = [222, 212, 186], DARK: RGB = [38, 36, 40];

export const POLAR_BEAR: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 15, 12], cubes: [
      { from: [-7, 8, -1], size: [14, 11, 14] },
      { from: [-6, 8, -13], size: [12, 10, 12] },
    ] },
    { name: 'head', pivot: [0, 14, -16], cubes: [
      { from: [-3.5, 10, -19], size: [7, 7, 7] },
      { from: [-2.5, 10, -22], size: [5, 3, 3], skip: ['back'] },
      { from: [2.5, 16, -17], size: [2, 2, 1] },
      { from: [-4.5, 16, -17], size: [2, 2, 1] },
    ] },
    { name: 'legBR', pivot: [4.5, 10, 6], cubes: [{ from: [2.5, 0, 4], size: [4, 10, 8] }] },
    { name: 'legBL', pivot: [-4.5, 10, 6], cubes: [{ from: [-6.5, 0, 4], size: [4, 10, 8] }] },
    { name: 'legFR', pivot: [3.5, 10, -8], cubes: [{ from: [1.5, 0, -10], size: [4, 10, 6] }] },
    { name: 'legFL', pivot: [-3.5, 10, -8], cubes: [{ from: [-5.5, 0, -10], size: [4, 10, 6] }] },
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1] * 0.7, p[2], 2, 57);
    let c: RGB = mix(FUR, CREAM, Math.max(0, n * 1.3 - 0.35));
    if (part === 'head') {
      if (cube >= 2) c = face === 'front' ? (v === 0 ? FUR : [176, 160, 148]) : FUR;
      if (cube === 0 && face === 'front') {
        if (v === 2 && (u === 1 || u === 5)) return DARK;
        if (v === 1 && (u === 1 || u === 5)) c = mul(FUR, 0.86);
      }
      if (cube === 0 && (face === 'left' || face === 'right') && v === 2 && (face === 'right' ? u === w - 1 : u === 0)) return DARK;
      if (cube === 1) {
        if ((face === 'front' && v === 0 && u >= 1 && u <= 3) || (face === 'top' && v === h - 1 && u >= 1 && u <= 3)) return grain(DARK, p, 0.1);
        if (face === 'front' && v === 1 && u === 2) return mul(DARK, 1.6);
        c = face === 'bottom' ? CREAM : mix(FUR, CREAM, 0.35);
        if (face === 'front' && v === 2) c = mul(c, 0.8);
      }
    }
    if (part.startsWith('leg')) {
      if (face === 'bottom') return grain([92, 84, 82], p, 0.12); // pads
      if (face === 'front' && v === h - 1) return u % 2 === 0 ? [70, 64, 64] : mix(FUR, CREAM, 0.6); // claws
      if (p[1] < 3) c = mix(c, CREAM, 0.5);
    }
    if (part === 'body' && face === 'bottom') c = CREAM;
    return grain(shade(c, face, u, v, w, h, 0.12), p, 0.035);
  },
};
