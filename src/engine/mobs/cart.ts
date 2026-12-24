import { hash3, mix, mul, noise3, shade } from './animals';
import type { ModelDef, RGB } from './model';

/**
 * A minecart (vanilla MinecartModel): a floor two pixels thick and four
 * walls, twenty long and sixteen wide, open at the top. Pixels of 1/16
 * block above the rail, its nose towards -Z.
 */
const STEEL: RGB = [104, 108, 116], DARK: RGB = [58, 61, 68], EDGE: RGB = [158, 163, 171], FLOOR: RGB = [74, 76, 84];
export const CART_MODEL: ModelDef = {
  parts: [{ name: 'body', pivot: [0, 6, 0], cubes: [
    { from: [-8, 1, -10], size: [16, 2, 20] },
    { from: [-8, 3, -10], size: [16, 8, 2] }, { from: [-8, 3, 8], size: [16, 8, 2] },
    { from: [-8, 3, -8], size: [2, 8, 16], skip: ['front', 'back'] }, { from: [6, 3, -8], size: [2, 8, 16], skip: ['front', 'back'] },
  ] }],
  paint: (_part, cube, face, u, v, w, h, p) => {
    const fine = hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 41), worn = noise3(p[0], p[1], p[2], 3.4, 42);
    const grain = (c: RGB, k = 0.1): RGB => mul(c, 1 - k / 2 + fine * k);
    // The rim, polished by many hands.
    if (cube > 0 && face === 'top') return grain(mix(EDGE, [214, 218, 222], worn * 0.5), 0.12);
    if (cube === 0) return face === 'top' ? grain(mix(FLOOR, DARK, (Math.round(p[2] + 40) % 5 === 0 ? 0.6 : 0) + worn * 0.25), 0.16) : grain(face === 'bottom' ? DARK : mul(DARK, 0.9), 0.14);
    const inner = (cube === 1 && face === 'back') || (cube === 2 && face === 'front') || (cube === 3 && face === 'right') || (cube === 4 && face === 'left');
    if (inner) return grain(mul(DARK, 0.62 + 0.3 * (1 - v / h)), 0.12);
    // Outside: a sheet of steel in a frame, with rivets in it.
    const e = Math.min(u, w - 1 - u), frame = v === 0 || v === h - 1 || e === 0;
    if (frame) return grain(shade(v === 0 ? EDGE : mix(STEEL, DARK, 0.35), face, u, v, w, h, 0.1), 0.08);
    if (e === 1 && (v === 2 || v === h - 3)) return [176, 180, 187];
    let c = mix(STEEL, DARK, 0.22 + 0.5 * worn);
    if (v === 1) c = mul(c, 0.72);
    if (worn > 0.72 && v > 3) c = mix(c, [120, 78, 48], 0.4);
    return grain(shade(c, face, u, v, w, h, 0.14), 0.12);
  },
};
