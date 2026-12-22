import type { ModelDef, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { WolfVariant } from '../../mobs/defs';

/**
 * The wolf: an original blocky design sized to the vanilla hitbox (0.6 x
 * 0.85), nine coats painted from code (one per vanilla variant) and an angry
 * face. The collar is tinted like a sheep's wool and hidden on wild wolves.
 */

interface Coat {
  /** Flanks, the saddle along the back, the belly and muzzle, the legs, and the ear tips and tail end. */
  main: RGB; back: RGB; pale: RGB; legs: RGB; tips: RGB;
  eye: RGB;
  mark?: 'spots' | 'stripes';
}

const COATS: Record<WolfVariant, Coat> = {
  pale: { main: [206, 200, 192], back: [168, 160, 152], pale: [240, 236, 228], legs: [220, 208, 190], tips: [120, 112, 106], eye: [96, 66, 38] },
  woods: { main: [140, 104, 74], back: [92, 66, 48], pale: [208, 180, 146], legs: [158, 122, 88], tips: [58, 42, 34], eye: [214, 160, 60] },
  ashen: { main: [138, 142, 150], back: [94, 98, 108], pale: [206, 208, 212], legs: [160, 164, 170], tips: [58, 62, 70], eye: [120, 164, 190] },
  black: { main: [52, 48, 50], back: [32, 30, 34], pale: [88, 80, 78], legs: [44, 41, 43], tips: [20, 19, 22], eye: [220, 172, 64] },
  chestnut: { main: [150, 98, 72], back: [112, 82, 74], pale: [216, 192, 172], legs: [172, 120, 90], tips: [74, 50, 44], eye: [150, 104, 50] },
  rusty: { main: [188, 104, 52], back: [142, 70, 36], pale: [236, 206, 168], legs: [172, 90, 46], tips: [70, 38, 26], eye: [96, 58, 28] },
  spotted: { main: [196, 158, 104], back: [146, 108, 68], pale: [234, 214, 176], legs: [206, 172, 120], tips: [52, 40, 32], eye: [110, 70, 34], mark: 'spots' },
  striped: { main: [172, 134, 98], back: [118, 88, 64], pale: [226, 204, 172], legs: [184, 148, 112], tips: [60, 44, 36], eye: [150, 104, 48], mark: 'stripes' },
  snowy: { main: [232, 230, 226], back: [206, 196, 184], pale: [250, 249, 246], legs: [238, 234, 228], tips: [166, 150, 136], eye: [84, 78, 74] },
};

export function wolfModel(coat: WolfVariant, angry: boolean): ModelDef {
  const c0 = COATS[coat];
  return {
    parts: [
      { name: 'body', pivot: [0, 11, 0], cubes: [{ from: [-3, 8, -2], size: [6, 6, 9] }] },
      // The ruff over the shoulders, fuller than the body.
      { name: 'mane', pivot: [0, 11, -4], cubes: [{ from: [-4, 7, -7], size: [8, 8, 6] }] },
      { name: 'collar', parent: 'mane', pivot: [0, 11, -7], cubes: [{ from: [-3.5, 8, -7.75], size: [7, 7, 1], wool: true }] },
      { name: 'head', pivot: [0, 11.5, -7], cubes: [{ from: [-3, 8.5, -11], size: [6, 6, 4] }, { from: [-1.5, 8.5, -15], size: [3, 3, 4], skip: ['back'] }] },
      { name: 'earR', parent: 'head', pivot: [2, 14.5, -9], rest: [0, 0, -6], cubes: [{ from: [1, 14, -9.5], size: [2, 3, 1] }] },
      { name: 'earL', parent: 'head', pivot: [-2, 14.5, -9], rest: [0, 0, 6], cubes: [{ from: [-3, 14, -9.5], size: [2, 3, 1] }] },
      { name: 'tail', pivot: [0, 13, 6.5], cubes: [{ from: [-1, 10.5, 5.5], size: [2, 3, 2] }, { from: [-1.5, 5, 5], size: [3, 6, 3] }] },
      { name: 'legFR', pivot: [1.75, 8, -4], cubes: [{ from: [0.75, 0, -5], size: [2, 8, 2] }] },
      { name: 'legFL', pivot: [-1.75, 8, -4], cubes: [{ from: [-2.75, 0, -5], size: [2, 8, 2] }] },
      { name: 'legBR', pivot: [1.75, 8, 5], cubes: [{ from: [0.75, 0, 4], size: [2, 8, 2] }] },
      { name: 'legBL', pivot: [-1.75, 8, 5], cubes: [{ from: [-2.75, 0, 4], size: [2, 8, 2] }] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const n = noise3(p[0], p[1], p[2], 2.6, 31);
      if (part === 'collar') {
        // White, tinted by the collar's colour; open front and back, with a pale tag under the chin.
        if (face === 'front' || face === 'back') {
          if (u > 0 && u < w - 1 && v > 0 && v < h - 1) return null;
        }
        return mul([236, 236, 236], face === 'bottom' ? 0.75 : 0.92 + hash3(p[0], p[1], p[2], 5) * 0.1);
      }
      // Fur: the dark saddle fades down the flanks into a pale belly.
      const up = Math.max(0, Math.min(1, (p[1] - 7.5) / 7));
      let c = up > 0.6 ? mix(c0.main, c0.back, Math.min(1, (up - 0.6) / 0.3 + (n - 0.5) * 0.7)) : mix(c0.pale, c0.main, Math.min(1, Math.max(0, up / 0.35 + (n - 0.5) * 0.8)));
      if (part === 'body' || part === 'mane') {
        if (c0.mark === 'spots' && noise3(p[0], p[1], p[2], 1.9, 77) > 0.62) c = mix(c, c0.tips, 0.75);
        if (c0.mark === 'stripes' && up > 0.25 && Math.sin(p[2] * 1.9 + n * 2.2) > 0.55) c = mix(c, c0.tips, 0.6);
        // Tufts: short vertical strokes, longer on the ruff.
        if (hash3(p[0] * 3, Math.floor(p[1] / 2), p[2] * 3, 9) < (part === 'mane' ? 0.3 : 0.18)) c = mul(c, 0.9);
        if (part === 'mane' && face === 'front') c = mix(c, c0.pale, 0.55);
      }
      if (part.startsWith('leg')) {
        c = mix(c0.legs, c0.main, Math.max(0, (p[1] - 4) / 5));
        if (v >= h - 1 && face === 'front') c = mul(c, u % 2 ? 0.7 : 0.86); // toes
        if (face === 'bottom') c = [66, 54, 52];
      }
      if (part === 'tail') c = p[1] < 6.5 ? c0.tips : mix(c0.main, c0.back, 0.35 + n * 0.4);
      if (part.startsWith('ear')) {
        c = v === 0 ? c0.tips : c0.back;
        if (face === 'front' && v > 0) c = mix(c0.pale, [206, 146, 138], 0.45);
      }
      if (part === 'head' && cube === 0) {
        c = v < 2 ? mix(c0.back, c0.main, v / 2 + n * 0.3) : c0.main;
        if (face === 'top') c = mix(c0.back, c0.main, n * 0.7);
        if ((face === 'left' || face === 'right') && v > 2) c = mix(c0.main, c0.pale, 0.35 + (v - 2) * 0.15);
        if (face === 'front') {
          if (v >= 3) c = mix(c0.main, c0.pale, 0.75);
          const side = u < 3 ? u : 5 - u; // 0 at the cheek, 2 at the nose
          if (angry) {
            // Brows drawn down to the nose over narrowed, red-rimmed eyes.
            if ((v === 1 && side <= 1) || (v === 2 && side === 2)) return mul(c0.tips, 0.75);
            if (v === 2 && side === 1) return [214, 38, 30];
            if (v === 2 && side === 0) return [246, 232, 224];
          } else {
            if (v === 2 && side === 0) return [246, 242, 234];
            if (v === 2 && side === 1) return mix(c0.eye, [18, 14, 14], 0.35);
            if (v === 1 && side <= 1) c = mix(c, c0.pale, 0.3); // light brow dots
          }
        }
      }
      if (part === 'head' && cube === 1) {
        c = mix(c0.main, c0.pale, 0.7);
        if (face === 'top') c = u === 1 ? c0.back : c0.main;
        if (face === 'front') {
          if (v === 0) return u === 1 ? [30, 25, 27] : [48, 40, 42]; // nose
          if (v === 2) return angry ? [240, 236, 226] : [74, 52, 50];
        }
        if ((face === 'left' || face === 'right') && v === 2) return angry && u % 2 === 0 ? [240, 236, 226] : mul(c0.tips, 0.9); // lips, bared teeth
        if (face === 'top' && v === h - 1 && u === 1) return [40, 34, 36];
      }
      return grain(shade(c, face, u, v, w, h, 0.08), p, 0.09, 3);
    },
  };
}
