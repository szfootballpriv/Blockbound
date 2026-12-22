import type { ModelDef, RGB } from './model';
import { grain, mix, mul, noise3, shade } from './animals';

/**
 * The bat: a small furry body, big ears, and wings of thin skin stretched
 * between long finger bones, each in two parts that fold. Boxes follow the
 * current vanilla proportions; the paint is original.
 */
const FUR: RGB = [92, 66, 48], DARK: RGB = [60, 42, 32], BELLY: RGB = [134, 100, 74], SKIN: RGB = [74, 48, 42], BONE: RGB = [44, 30, 26], EAR: RGB = [150, 104, 92];

export const BAT: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 7, 0], cubes: [{ from: [-1.5, 2, -1], size: [3, 5, 2] }] },
    { name: 'head', pivot: [0, 7, 0], cubes: [{ from: [-2, 7, -1], size: [4, 3, 2] }] },
    { name: 'earR', parent: 'head', pivot: [1.5, 9, 0], cubes: [{ from: [1, 8, 0], size: [3, 5, 0] }] },
    { name: 'earL', parent: 'head', pivot: [-1.5, 9, 0], cubes: [{ from: [-4, 8, 0], size: [3, 5, 0] }] },
    { name: 'wingR', parent: 'body', pivot: [1.5, 7, 0], cubes: [{ from: [1.5, 2, 0], size: [2, 7, 0] }] },
    { name: 'tipR', parent: 'wingR', pivot: [3.5, 7, 0], cubes: [{ from: [3.5, 1, 0], size: [6, 8, 0] }] },
    { name: 'wingL', parent: 'body', pivot: [-1.5, 7, 0], cubes: [{ from: [-3.5, 2, 0], size: [2, 7, 0] }] },
    { name: 'tipL', parent: 'wingL', pivot: [-3.5, 7, 0], cubes: [{ from: [-9.5, 1, 0], size: [6, 8, 0] }] },
    { name: 'feet', parent: 'body', pivot: [0, 2, 0], cubes: [{ from: [-1.5, 0, 0], size: [3, 2, 0] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    const x = Math.abs(p[0]);
    if (part === 'feet') return u !== 1 ? (v === 1 ? [30, 22, 20] : SKIN) : null;
    if (part.startsWith('ear')) {
      // Tall and pointed, pink inside. `o` counts from the inner edge.
      const o = x - 1.5;
      if ((v === 0 && o !== 1) || (v === 1 && o === 0) || (v === 4 && o === 2)) return null;
      return grain(face === 'front' && o === 1 && v > 1 ? EAR : FUR, p, 0.08);
    }
    if (part.startsWith('wing')) {
      if (v === 0) return x > 2.5 ? BONE : null;
      return grain(v === 1 ? BONE : mix(SKIN, DARK, v / 14), p, 0.08);
    }
    if (part.startsWith('tip')) {
      const o = x - 3.5 - 0.5, t = 8.5 - p[1]; // 0-5 outwards, 0-7 downwards
      // The arm along the top, three fingers fanning down, a scalloped hem between them.
      const hem = [7, 6, 7, 5, 6, 4][Math.round(o)];
      if (t > hem || (t === 0 && o === 5)) return null;
      const finger = t === Math.round(o * 0.25) || Math.abs(o - 1 - t * 0.15) < 0.5 || Math.abs(o - 2.6 - t * 0.35) < 0.5;
      return grain(finger ? BONE : mul(mix(SKIN, [110, 70, 60], 0.35), t > hem - 1 ? 0.84 : 1), p, 0.07);
    }
    if (part === 'head') {
      if (face === 'front') {
        if (v === 1 && (u === 0 || u === w - 1)) return [14, 12, 14];
        if (v === 2 && (u === 1 || u === 2)) return [186, 132, 118]; // snout
        if (v === 1 && (u === 1 || u === 2)) return mix(BELLY, FUR, 0.3);
      }
      return grain(shade(face === 'top' || face === 'back' ? mix(FUR, DARK, 0.4) : FUR, face, u, v, w, h, 0.1), p, 0.1);
    }
    const n = noise3(p[0], p[1], p[2], 1.4, 12);
    const c = face === 'front' ? (u === 1 && v > 0 ? BELLY : mix(FUR, BELLY, 0.4)) : mix(FUR, DARK, face === 'back' ? 0.5 : n * 0.5);
    return grain(shade(c, face, u, v, w, h, 0.12), p, 0.12);
  },
};
