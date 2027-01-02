import type { ModelDef, RGB } from '../mobs/model';

/** The water that spins about whoever Riptide carries: bands of foam on two open boxes, narrow at the head and wide at the feet. */
export const WHIRL: ModelDef = {
  parts: [
    { name: 'small', pivot: [0, 0, 0], cubes: [{ from: [-6, 7.2, -6], size: [12, 24, 12] }] },
    { name: 'large', pivot: [0, 0, 0], cubes: [{ from: [-12, -24, -12], size: [24, 48, 24] }] },
  ],
  paint(part, _cube, face, u, v, w, h) {
    // (Open above and below.)
    if (face === 'top' || face === 'bottom') return null;
    const k = part === 'small' ? 1 : 2, x = u / w, y = v / h * (part === 'small' ? 4 : 6), band = (((y + x) % 1) + 1) % 1, torn = Math.sin(x * 29 + Math.floor(y + x) * 2.1) * 0.5 + Math.sin(x * 61 + y * 9) * 0.3;
    if (band > 0.44 + torn * 0.2 || (Math.floor(u / k) * 7 + Math.floor(v / k) * 13) % 11 === 0) return null;
    const c: RGB = band < 0.12 ? [255, 255, 255] : band < 0.26 ? [206, 240, 246] : [134, 204, 224];
    return c;
  },
};
