import type { ModelDef, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { RabbitVariant } from '../../mobs/defs';

/**
 * The rabbit: an original small blocky design around the vanilla hitbox (0.4
 * x 0.5, ears above it), with the six coats painted from code.
 */

interface Coat { main: RGB; back: RGB; belly: RGB; ear: RGB; eye: RGB; patch?: RGB }

const COATS: Record<RabbitVariant, Coat> = {
  brown: { main: [146, 112, 78], back: [116, 86, 60], belly: [206, 184, 156], ear: [186, 138, 120], eye: [34, 24, 20] },
  white: { main: [238, 236, 232], back: [226, 223, 218], belly: [250, 249, 247], ear: [236, 178, 176], eye: [196, 48, 56] },
  black: { main: [48, 45, 48], back: [34, 32, 36], belly: [84, 78, 78], ear: [104, 78, 80], eye: [14, 12, 14] },
  white_splotched: { main: [236, 233, 228], back: [226, 222, 216], belly: [248, 247, 244], ear: [226, 172, 168], eye: [40, 34, 36], patch: [50, 46, 50] },
  gold: { main: [226, 190, 122], back: [206, 164, 96], belly: [246, 230, 192], ear: [230, 172, 140], eye: [52, 36, 24] },
  salt: { main: [150, 142, 134], back: [112, 106, 102], belly: [216, 210, 202], ear: [184, 146, 138], eye: [28, 24, 24], patch: [70, 64, 62] },
};

export function rabbitModel(coat: RabbitVariant): ModelDef {
  const c0 = COATS[coat];
  const fur = (p: [number, number, number]): RGB => {
    const n = noise3(p[0], p[1], p[2], 2.2, 41);
    const up = Math.max(0, Math.min(1, (p[1] - 1.5) / 5));
    let c = up > 0.6 ? mix(c0.main, c0.back, Math.min(1, (up - 0.6) * 2.5 + (n - 0.5) * 0.6)) : mix(c0.belly, c0.main, Math.min(1, Math.max(0, up * 2.4 + (n - 0.5) * 0.5)));
    // Large patches on the splotched coat, fine ticking on the salt-and-pepper one.
    if (coat === 'white_splotched' && noise3(p[0], p[1], p[2], 3.1, 19) > 0.55) c = c0.patch!;
    if (coat === 'salt' && hash3(p[0] * 2, p[1] * 2, p[2] * 2, 23) < 0.28) c = mix(c, c0.patch!, 0.6);
    return c;
  };
  return {
    parts: [
      { name: 'body', pivot: [0, 3.5, 3], cubes: [{ from: [-2.5, 2, -1], size: [5, 5, 5] }, { from: [-2, 2, -3.8], size: [4, 4, 3], inflate: -0.1, skip: ['back'] }] },
      { name: 'tail', parent: 'body', pivot: [0, 5, 4], rest: [-20, 0, 0], cubes: [{ from: [-1, 4, 3.5], size: [2, 2, 2] }] },
      { name: 'head', pivot: [0, 5, -3.5], cubes: [{ from: [-2, 4, -7], size: [4, 4, 4] }, { from: [-0.5, 5, -7.5], size: [1, 1, 1], skip: ['back'] }] },
      { name: 'earR', parent: 'head', pivot: [1, 8, -4.5], rest: [8, 0, -9], cubes: [{ from: [0, 7.5, -5], size: [2, 5, 1] }] },
      { name: 'earL', parent: 'head', pivot: [-1, 8, -4.5], rest: [8, 0, 9], cubes: [{ from: [-2, 7.5, -5], size: [2, 5, 1] }] },
      { name: 'legFR', pivot: [1.25, 3, -3], cubes: [{ from: [0.75, 0, -3.5], size: [1, 3, 1] }] },
      { name: 'legFL', pivot: [-1.25, 3, -3], cubes: [{ from: [-1.75, 0, -3.5], size: [1, 3, 1] }] },
      { name: 'haunchR', pivot: [2.5, 3.5, 3], cubes: [{ from: [1.25, 1, 0], size: [2, 4, 4] }] },
      { name: 'haunchL', pivot: [-2.5, 3.5, 3], cubes: [{ from: [-3.25, 1, 0], size: [2, 4, 4] }] },
      { name: 'footR', parent: 'haunchR', pivot: [2.25, 1, 3.5], cubes: [{ from: [1.25, 0, -1], size: [2, 1, 5] }] },
      { name: 'footL', parent: 'haunchL', pivot: [-2.25, 1, 3.5], cubes: [{ from: [-3.25, 0, -1], size: [2, 1, 5] }] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      let c = fur(p);
      if (part === 'tail') c = mix(c0.belly, [255, 255, 255], 0.4);
      if (part.startsWith('foot') || part.startsWith('leg')) c = mix(c0.main, c0.belly, face === 'top' || face === 'front' ? 0.45 : 0.2);
      if (part.startsWith('ear')) {
        c = v === 0 && face !== 'top' ? c0.back : c;
        if (face === 'front' && v > 0) c = c0.ear;
      }
      if (part === 'head') {
        if (cube === 1) return face === 'bottom' ? mul(c0.ear, 0.6) : mix(c0.ear, [214, 120, 124], 0.5); // nose
        if (face === 'left' || face === 'right') {
          // Eyes on the sides of the head, set forward, with a lit corner.
          const fwd = face === 'right' ? w - 1 - u : u;
          if (fwd === 1 && v === 1) return c0.eye;
          if (fwd === 0 && v >= 2) c = c0.belly;
          if (v === 3) c = mix(c, c0.belly, 0.6);
        }
        if (face === 'front') {
          if (v === 1 && (u === 0 || u === 3)) return mix(c0.eye, [255, 255, 255], 0.12);
          if (v >= 2) c = mix(c, c0.belly, 0.7);
          if (v === 3 && (u === 1 || u === 2)) c = mul(c, 0.82); // mouth
        }
      }
      return grain(shade(c, face, u, v, w, h, 0.08), p, 0.08, 5);
    },
  };
}
