import type { ModelDef, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { FoxVariant } from '../../mobs/defs';

/**
 * The fox: an original blocky design sized to the vanilla hitbox (0.6 x
 * 0.7): a wide low head with a thin snout, tall dark-backed ears, black
 * stockings and a thick white-tipped tail. Red or snow, awake or asleep.
 */

interface Coat {
  /** Flanks and head, the line along the back, throat, chest and tail tip, stockings and ear backs. */
  main: RGB; back: RGB; pale: RGB; dark: RGB; eye: RGB;
}
const COATS: Record<FoxVariant, Coat> = {
  red: { main: [222, 122, 48], back: [186, 88, 34], pale: [244, 238, 226], dark: [52, 40, 40], eye: [36, 28, 26] },
  snow: { main: [232, 236, 240], back: [204, 212, 222], pale: [252, 253, 254], dark: [118, 122, 134], eye: [34, 32, 40] },
};

export function foxModel(variant: FoxVariant, asleep: boolean): ModelDef {
  const c0 = COATS[variant];
  return {
    parts: [
      { name: 'body', pivot: [0, 8, 1], cubes: [{ from: [-3, 5, -4], size: [6, 6, 11] }] },
      { name: 'head', pivot: [0, 8, -4], cubes: [
        { from: [-4, 5, -9.5], size: [8, 6, 6] },
        { from: [-2, 5, -12.5], size: [4, 2, 3], skip: ['back'] },
      ] },
      { name: 'earR', parent: 'head', pivot: [3, 11, -7], cubes: [{ from: [2, 11, -7.5], size: [2, 3, 1] }] },
      { name: 'earL', parent: 'head', pivot: [-3, 11, -7], cubes: [{ from: [-4, 11, -7.5], size: [2, 3, 1] }] },
      { name: 'tail', pivot: [0, 9.5, 6.5], cubes: [{ from: [-2, 6.5, 6.5], size: [4, 5, 9] }] },
      { name: 'legFR', pivot: [2, 6, -2.5], cubes: [{ from: [0.99, 0, -3.5], size: [2, 6, 2] }] },
      { name: 'legFL', pivot: [-2, 6, -2.5], cubes: [{ from: [-2.99, 0, -3.5], size: [2, 6, 2] }] },
      { name: 'legBR', pivot: [2, 6, 5.5], cubes: [{ from: [0.99, 0, 4.5], size: [2, 6, 2] }] },
      { name: 'legBL', pivot: [-2, 6, 5.5], cubes: [{ from: [-2.99, 0, 4.5], size: [2, 6, 2] }] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const n = noise3(p[0], p[1], p[2], 2.4, 57);
      let c = c0.main;
      if (part === 'body') {
        const up = (p[1] - 5) / 6;
        c = up > 0.7 ? mix(c0.main, c0.back, Math.min(1, (up - 0.7) / 0.3 + (n - 0.5) * 0.7)) : c0.main;
        if (up < 0.3) c = mix(c0.pale, c0.main, Math.max(0, Math.min(1, up / 0.3 + (n - 0.5))));
        if (face === 'bottom' || (face === 'front' && v > 1)) c = c0.pale;
        if (hash3(p[0] * 3, Math.floor(p[1] / 2), p[2] * 3, 9) < 0.18) c = mul(c, 0.92); // tufts
      }
      if (part.startsWith('leg')) {
        c = v < 1 ? mix(c0.main, c0.dark, 0.3) : v < 2 ? mix(c0.main, c0.dark, 0.7) : c0.dark;
        if (face === 'bottom') c = mul(c0.dark, 0.7);
        else if (v >= h - 1 && face === 'front') c = u % 2 ? mul(c0.dark, 1.35) : c0.dark; // toes
      }
      if (part === 'tail') {
        const along = (p[2] - 6.5) / 9;
        c = p[1] > 9.5 ? mix(c0.main, c0.back, 0.6) : c0.main;
        // The white tip starts on a ragged edge.
        if (along + (hash3(p[0], p[1], 3, 21) - 0.5) * 0.2 > 0.68 || face === 'back') c = c0.pale;
        else if (hash3(p[0] * 2, p[1] * 2, Math.floor(p[2] / 2), 11) < 0.25) c = mul(c, 0.9);
      }
      if (part.startsWith('ear')) {
        c = face === 'front' ? (v === 0 ? c0.dark : mix(c0.pale, [214, 160, 150], 0.35)) : v < 2 ? c0.dark : c0.back;
      }
      if (part === 'head' && cube === 0) {
        c = face === 'top' ? mix(c0.back, c0.main, 0.35 + n * 0.5) : c0.main;
        if (face === 'bottom') c = c0.pale;
        if (face === 'left' || face === 'right') { if (v >= 4 || (v === 3 && n > 0.45)) c = c0.pale; } // cheek ruff
        if (face === 'front') {
          const side = u < 4 ? u : 7 - u; // 0 at the cheek, 3 at the nose
          if (v >= 4 || (v === 3 && side === 0)) c = c0.pale;
          if (asleep) { if (v === 3 && (side === 1 || side === 0)) return mul(c0.eye, 1.1); } // closed lids
          else {
            if (v === 2 && side === 0) return c0.eye;
            if (v === 2 && side === 1) return [250, 248, 242];
            if (v === 1 && side <= 1) c = mix(c, c0.back, 0.45); // brow
          }
          if (side === 3 && v < 4) c = mix(c, c0.back, 0.3); // bridge of the nose
        }
      }
      if (part === 'head' && cube === 1) {
        c = face === 'top' ? c0.main : c0.pale;
        if (face === 'top' && v === h - 1 && (u === 1 || u === 2)) return [32, 26, 28];
        if (face === 'front' && v === 0 && (u === 1 || u === 2)) return [28, 23, 26]; // nose
        if ((face === 'left' || face === 'right') && v === 0) c = mix(c0.main, c0.pale, 0.4);
        if (v === h - 1 && face !== 'top' && face !== 'bottom') c = mul(c0.pale, 0.86); // lip line
      }
      return grain(shade(c, face, u, v, w, h, 0.08), p, 0.07, 3);
    },
  };
}
