import type { ModelDef, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { CatVariant } from '../../mobs/defs';

/**
 * Cats and the ocelot: one slim original design (the ocelot fills the
 * vanilla 0.6 x 0.7 hitbox, cats are drawn at 0.8 of it), eleven cat coats
 * and the ocelot's, all painted from code. The collar is tinted like wool
 * and hidden until the cat is tamed.
 */

export type FelineCoat = CatVariant | 'ocelot';

interface Coat {
  main: RGB; back: RGB; pale: RGB;
  /** Stripes, spots, patches or points. */
  mark: RGB;
  style: 'plain' | 'stripes' | 'rosettes' | 'points' | 'tuxedo' | 'patches' | 'calico';
  eye: RGB; eye2?: RGB;
  nose: RGB;
}
const PINK: RGB = [214, 138, 134], DARK: RGB = [46, 36, 38];
const COATS: Record<FelineCoat, Coat> = {
  tabby: { main: [142, 118, 88], back: [112, 90, 66], pale: [206, 190, 164], mark: [66, 50, 38], style: 'stripes', eye: [122, 178, 74], nose: PINK },
  black: { main: [44, 42, 48], back: [32, 30, 36], pale: [238, 238, 240], mark: [238, 238, 240], style: 'tuxedo', eye: [214, 196, 72], nose: DARK },
  red: { main: [224, 146, 68], back: [204, 118, 46], pale: [248, 222, 184], mark: [176, 88, 30], style: 'stripes', eye: [120, 170, 72], nose: PINK },
  siamese: { main: [232, 220, 198], back: [212, 194, 166], pale: [244, 236, 220], mark: [74, 58, 52], style: 'points', eye: [78, 160, 222], nose: DARK },
  british_shorthair: { main: [148, 154, 166], back: [128, 134, 148], pale: [168, 174, 186], mark: [120, 126, 140], style: 'plain', eye: [232, 148, 44], nose: [92, 92, 104] },
  calico: { main: [242, 238, 230], back: [242, 238, 230], pale: [250, 248, 244], mark: [218, 132, 56], style: 'calico', eye: [134, 176, 72], nose: PINK },
  persian: { main: [238, 212, 172], back: [226, 192, 146], pale: [250, 236, 210], mark: [214, 176, 128], style: 'plain', eye: [92, 162, 206], nose: PINK },
  ragdoll: { main: [240, 234, 226], back: [224, 214, 202], pale: [252, 250, 246], mark: [150, 124, 104], style: 'points', eye: [88, 158, 222], nose: PINK },
  white: { main: [244, 244, 244], back: [234, 234, 236], pale: [252, 252, 252], mark: [226, 226, 230], style: 'plain', eye: [92, 168, 226], eye2: [226, 190, 66], nose: PINK },
  jellie: { main: [244, 243, 240], back: [244, 243, 240], pale: [250, 250, 248], mark: [134, 134, 140], style: 'patches', eye: [126, 180, 104], nose: PINK },
  all_black: { main: [34, 32, 38], back: [24, 23, 28], pale: [46, 43, 50], mark: [24, 23, 28], style: 'plain', eye: [236, 166, 44], nose: [20, 18, 22] },
  ocelot: { main: [226, 178, 92], back: [206, 152, 70], pale: [246, 230, 194], mark: [84, 54, 34], style: 'rosettes', eye: [110, 172, 84], nose: [176, 104, 92] },
};

export function catModel(coat: FelineCoat, asleep: boolean): ModelDef {
  const c0 = COATS[coat];
  return {
    parts: [
      { name: 'body', pivot: [0, 8.5, 0.5], cubes: [{ from: [-2.5, 6, -6], size: [5, 5, 13] }] },
      { name: 'collar', parent: 'body', pivot: [0, 8.5, -6], cubes: [{ from: [-2.5, 6, -6.4], size: [5, 5, 1], inflate: 0.2, wool: true }] },
      { name: 'head', pivot: [0, 9.5, -6], cubes: [
        { from: [-3, 7.5, -11], size: [6, 5, 5] },
        { from: [-1.5, 7.5, -13], size: [3, 2, 2], skip: ['back'] },
      ] },
      { name: 'earR', parent: 'head', pivot: [2, 12.5, -8.5], cubes: [{ from: [1, 12.5, -9], size: [2, 2, 1], skip: ['bottom'] }] },
      { name: 'earL', parent: 'head', pivot: [-2, 12.5, -8.5], cubes: [{ from: [-3, 12.5, -9], size: [2, 2, 1], skip: ['bottom'] }] },
      { name: 'tail', pivot: [0, 10, 6.5], cubes: [{ from: [-0.5, 9.5, 6.5], size: [1, 1, 7] }] },
      { name: 'tail2', parent: 'tail', pivot: [0, 10, 13.5], cubes: [{ from: [-0.5, 9.5, 13.4], size: [1, 1, 6], inflate: -0.02 }] },
      { name: 'legFR', pivot: [1.4, 7, -4], cubes: [{ from: [0.4, 0, -5], size: [2, 8, 2] }] },
      { name: 'legFL', pivot: [-1.4, 7, -4], cubes: [{ from: [-2.4, 0, -5], size: [2, 8, 2] }] },
      { name: 'legBR', pivot: [1.4, 7, 5], cubes: [{ from: [0.4, 0, 4], size: [2, 8, 2] }] },
      { name: 'legBL', pivot: [-1.4, 7, 5], cubes: [{ from: [-2.4, 0, 4], size: [2, 8, 2] }] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const n = noise3(p[0], p[1], p[2], 2.3, 71);
      if (part === 'collar') {
        // A band open to the front and back, with a bright tag under the chin.
        if ((face === 'front' || face === 'back') && u > 0 && u < w - 1 && v > 0 && v < h - 1) return null;
        if (face === 'front' && v === h - 1 && u === 2) return [255, 250, 220];
        return mul([236, 236, 236], face === 'bottom' ? 0.78 : 0.95);
      }
      const head = part === 'head', leg = part.startsWith('leg'), tail = part.startsWith('tail'), ear = part.startsWith('ear');
      const up = Math.max(0, Math.min(1, (p[1] - 6) / 5));
      let c = part === 'body' ? (up > 0.65 ? mix(c0.main, c0.back, 0.5 + n * 0.5) : up < 0.25 ? mix(c0.pale, c0.main, 0.3 + n * 0.5) : c0.main) : c0.main;
      if (part === 'body' && face === 'bottom') c = c0.pale;
      if (head && face === 'top') c = mix(c0.main, c0.back, 0.6);
      if (tail) c = c0.back;
      switch (c0.style) {
        case 'stripes':
          if (part === 'body' && face !== 'bottom' && up > 0.2 && Math.sin(p[2] * 1.55 + n * 1.4) > 0.45) c = mix(c, c0.mark, 0.7);
          if (part === 'body' && face === 'top' && u === 2) c = mix(c, c0.mark, 0.75);
          if (tail && Math.floor(p[2]) % 3 === 0) c = c0.mark;
          if (part === 'tail2' && p[2] > 17.5) c = c0.mark;
          if (leg && v < h - 1 && v % 2 === 1) c = mix(c, c0.mark, 0.5);
          if (head && face === 'top' && (u === 1 || u === 4)) c = mix(c, c0.mark, 0.65); // the M on its brow
          if (head && cube === 0 && (face === 'left' || face === 'right') && v === 3 && n > 0.35) c = mix(c, c0.mark, 0.55);
          break;
        case 'rosettes': {
          if ((part === 'body' && face !== 'bottom') || (leg && v < h - 1)) {
            const k = noise3(p[0] * 1.7, p[1] * 1.7, p[2] * 1.3, 1.6, 13);
            if (k > 0.6) c = mix(c, c0.mark, 0.85); else if (k > 0.52) c = mix(c, c0.back, 0.8);
          }
          if (tail && Math.floor(p[2]) % 2 === 0) c = c0.mark;
          if (head && face === 'top' && (u === 1 || u === 4)) c = mix(c, c0.mark, 0.8);
          if (head && cube === 0 && (face === 'left' || face === 'right') && v === 3) c = mix(c, c0.mark, 0.7);
          break;
        }
        case 'points':
          if (tail || ear) c = c0.mark;
          if (leg) c = mix(c0.main, c0.mark, Math.max(0, Math.min(1, (6 - p[1]) / 3.5)));
          if (head && cube === 0 && face === 'front') c = mix(c0.main, c0.mark, v >= 1 && u >= 1 && u <= 4 ? 0.9 : 0.35);
          if (head && cube === 1) c = c0.mark;
          break;
        case 'tuxedo':
          if (part === 'body' && (face === 'bottom' || (face === 'front' && u > 0 && u < 4) || (p[2] < -3 && up < 0.35))) c = c0.mark;
          if (part === 'body' && face !== 'bottom' && !(face === 'front') && !(p[2] < -3 && up < 0.35)) c = mix(c0.main, c0.back, n);
          if (leg && v >= h - 2) c = c0.mark;
          break;
        case 'patches':
        case 'calico': {
          const k = noise3(p[0], p[1], p[2], 3.6, 29), k2 = noise3(p[0], p[1], p[2], 3.4, 83);
          if (!(leg && v >= h - 3) && face !== 'bottom') {
            if (k > 0.54) c = c0.mark;
            else if (c0.style === 'calico' && k2 > 0.6) c = DARK;
          }
          if (tail) c = c0.style === 'calico' ? DARK : c0.mark;
          if (head && cube === 0 && v >= 3 && face !== 'top') c = c0.pale;
          break;
        }
        default: break;
      }
      if (leg && face === 'bottom') c = c0.nose;
      else if (leg && v >= h - 1 && face === 'front') c = mul(c, u % 2 ? 0.82 : 1); // toes
      if (ear) {
        if (c0.style === 'patches') c = c0.mark;
        if (c0.style === 'calico') c = part === 'earR' ? c0.mark : DARK;
        if (face === 'front' && v === 1) c = mix(c, PINK, 0.55);
      }
      if (head && cube === 0 && face === 'front') {
        const side = u < 3 ? u : 5 - u; // 0 at the cheek, 2 at the nose
        const eye = u >= 3 && c0.eye2 ? c0.eye2 : c0.eye;
        if (asleep) { if (v === 2 && side <= 1) return mul(mix(c, DARK, 0.8), 0.9); }
        else if (v === 2 && side === 0) return eye;
        else if (v === 2 && side === 1) return [26, 24, 26]; // the slit pupil
        if (v >= 3 && c0.style !== 'points') c = mix(c, c0.pale, 0.75);
      }
      if (head && cube === 1) {
        if (c0.style !== 'points') c = c0.pale;
        if (c0.style === 'plain' || face === 'top') c = mix(c, c0.main, 0.5);
        if (v === 0 && u === 1 && face === 'front') return c0.nose;
        if (face === 'front' && v === 1) c = mul(c, 0.86); // mouth
      }
      if (hash3(p[0] * 3, p[1] * 2, p[2] * 3, 9) < 0.12) c = mul(c, 0.95);
      return grain(shade(c, face, u, v, w, h, 0.07), p, 0.06, 3);
    },
  };
}
