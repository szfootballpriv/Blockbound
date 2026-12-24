import type { CubeDef, ModelDef, RGB } from '../model';
import { grain, hash3, mix, mul, noise3, shade } from '../animals';
import { around, clamp01, hipHeight, legs, rgb, side, spots, type Rig } from './rig';

/** The elephant, the giraffe and the hippo. */
const BLACK: RGB = rgb(0x14100e), IVORY = rgb(0xefe4c8);

// --- Elephant ---------------------------------------------------------------------------

export const ELEPHANT_RIG: Rig = {
  front: { x: 8, z: -9, upper: [12, 10, 10], lower: [10, 9, 9], foot: [3, 10, 10], over: 6, toe: 0.5, bend: 1 },
  back: { x: 7.5, z: 14, upper: [12, 10, 11], lower: [10, 9, 9], foot: [3, 10, 10], over: 6, toe: 0.5, bend: -1 },
};
/** Wrinkled grey hide, sail ears, four joints to the trunk, and tusks: long on a bull. */
export const elephantModel = (variant: string): ModelDef => {
  const bull = variant === 'bull', calf = variant === 'calf', reach = bull ? 9 : 5;
  const tusk = (x: number): CubeDef[] => [
    { from: [x - 1, 27, -33], size: [2, 7, 2] },
    { from: [x - 1, 26, -33 - reach], size: [2, 2, reach + 2] },
    { from: [x - 0.5, 27, -36 - reach], size: [1, 2, 4] },
  ];
  return {
    parts: [
      { name: 'body', pivot: [0, hipHeight(ELEPHANT_RIG.back), 14], cubes: [
        { from: [-13, 20, -16], size: [26, 27, 20] },
        { from: [-12, 20, 3], size: [24, 26, 18], skip: ['front'] },
        { from: [-9, 46.5, -10], size: [18, 3, 24], skip: ['bottom'] },
      ] },
      { name: 'neck', parent: 'body', pivot: [0, 38, -14], cubes: [{ from: [-8, 27, -21], size: [16, 18, 6] }] },
      { name: 'head', parent: 'neck', pivot: [0, 40, -20], cubes: [
        { from: [-8, 32, -33], size: [16, 17, 14] },
        { from: [-6, 48.5, -30], size: [12, 3, 10], skip: ['bottom'] },
        ...(calf ? [] : [...tusk(5), ...tusk(-5)]),
      ] },
      { name: 'jaw', parent: 'head', pivot: [0, 32, -24], cubes: [{ from: [-3, 27, -31], size: [6, 6, 8] }] },
      { name: 'earR', parent: 'head', pivot: [8, 44, -25], rest: [0, 40, 0], cubes: [{ from: [7.5, 28, -25], size: [1, 20, 17] }] },
      { name: 'earL', parent: 'head', pivot: [-8, 44, -25], rest: [0, -40, 0], cubes: [{ from: [-8.5, 28, -25], size: [1, 20, 17] }] },
      { name: 'trunk1', parent: 'head', pivot: [0, 40, -32], cubes: [{ from: [-3.5, 30, -38], size: [7, 12, 6] }] },
      { name: 'trunk2', parent: 'trunk1', pivot: [0, 31, -35], cubes: [{ from: [-3, 21, -37.5], size: [6, 10, 5] }] },
      { name: 'trunk3', parent: 'trunk2', pivot: [0, 22, -35], cubes: [{ from: [-2.5, 12, -37], size: [5, 10, 4] }] },
      { name: 'trunk4', parent: 'trunk3', pivot: [0, 13, -35], cubes: [{ from: [-2, 5, -36.5], size: [4, 8, 3] }] },
      { name: 'tail1', parent: 'body', pivot: [0, 41, 21], cubes: [{ from: [-0.5, 40.5, 20.5], size: [1, 1, 14] }, { from: [-1, 40, 33], size: [2, 2, 4] }] },
      ...legs(ELEPHANT_RIG),
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const n = noise3(p[0], p[1], p[2], 5, 1001);
      let c = mix(rgb(0x8b8580), rgb(0x736d69), n);
      // Dust from below, and a fine net of creases.
      c = mix(c, rgb(0x8f7a62), clamp01((16 - p[1]) / 16) * 0.35);
      const crease = noise3(p[0] * 0.6, p[1] * 1.7, p[2] * 0.6, 1.5, 1002);
      if (crease > 0.68) c = mul(c, 0.86);
      if (part === 'head') {
        if (cube >= 2) return shade(grain(mix(IVORY, rgb(0xc7b48a), clamp01((p[1] - 27) / 8)), p, 0.07, 1003), face, u, v, w, h, 0.05);
        if (cube === 0 && (face === 'left' || face === 'right')) {
          const f = face === 'left' ? u : w - 1 - u;
          if (v === 6 && f === 3) return BLACK;
          if (v === 6 && f === 4) return rgb(0x5a3d22);
          if ((v === 5 || v === 7) && f >= 2 && f <= 5) c = mul(c, 0.72);
        }
        if (cube === 0 && face === 'front' && v > 1 && v < 9 && Math.abs(u - (w - 1) / 2) < 4) c = mul(c, 1.06);
        if (cube === 1) c = mix(c, rgb(0x665f5b), hash3(u, v, 0, 1004) * 0.6);
      }
      if (part.startsWith('ear')) {
        // A ragged lower edge, veins, and pink at the rim inside.
        const f = p[2] + 25;
        if (face === 'left' || face === 'right') {
          const cut = 28 + Math.max(0, f - 9) * 0.9 + Math.max(0, 4 - f) * 1.6 + noise3(p[2], 1, 0, 2, 1005) * 1.4;
          if (p[1] < cut || (p[1] > 47 && f > 13) || (p[1] > 46 && f > 15)) return null;
          const inside = (face === 'left') === (part === 'earR');
          c = inside ? mix(c, rgb(0xb08d84), 0.45) : mix(c, rgb(0x9d8a82), 0.3);
          if (p[1] < cut + 1.1 || p[1] > (f > 13 ? 45.8 : 47) || f > 16) c = mul(c, 0.68); // the rim
          if (Math.abs(((p[1] - 44) * 0.9 + f * 0.8) % 5) < 0.7) c = mul(c, 0.9);
        } else return null;
      }
      if (part.startsWith('trunk')) { if (Math.floor(p[1]) % 2 === 0 && face !== 'back') c = mul(c, 0.84); if (part === 'trunk4' && face === 'bottom') return rgb(0x7d5a55); }
      if (part === 'tail1' && cube === 1) return grain(rgb(0x2a2624), p, 0.3, 1006);
      if (part.endsWith('3') && part.startsWith('leg')) {
        if (face !== 'top' && face !== 'bottom' && v >= h - 2 && u % 3 !== 0 && face === 'front') return shade(rgb(0xc3b49c), face, u, v, w, h, 0); // toenails
        c = mul(c, 0.85);
      }
      if (part === 'jaw' && face === 'top') return rgb(0x9a5a58);
      if (part === 'body' && face === 'bottom') c = mul(c, 0.9);
      return shade(grain(c, p, 0.1, 1007), face, u, v, w, h, 0.16);
    },
  };
};

// --- Giraffe ------------------------------------------------------------------------------

export const GIRAFFE_RIG: Rig = {
  front: { x: 3.6, z: -8, upper: [15, 5, 6], lower: [14, 3, 3], foot: [2, 4, 4], over: 6, toe: 0.3, bend: 1 },
  back: { x: 3.4, z: 9, upper: [13, 5, 7], lower: [14, 3, 3], foot: [2, 4, 4], over: 5, toe: 0.3, bend: -1 },
};
/** Net-marked with chestnut patches, a neck of two joints with a brush mane, and horns with black knobs. */
export const GIRAFFE: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, hipHeight(GIRAFFE_RIG.back), 9], cubes: [
      { from: [-6, 29, -12], size: [12, 17, 13] },
      { from: [-5.5, 28.5, 0], size: [11, 14, 13], skip: ['front'] },
    ] },
    { name: 'neck', parent: 'body', pivot: [0, 41, -9], rest: [-24, 0, 0], cubes: [
      { from: [-3.5, 38, -13], size: [7, 18, 8] },
      { from: [-0.5, 44, -5.5], size: [1, 12, 2] },
    ] },
    { name: 'neck2', parent: 'neck', pivot: [0, 55, -9], rest: [6, 0, 0], cubes: [
      { from: [-2.5, 54, -12], size: [5, 18, 6] },
      { from: [-0.5, 55, -6.5], size: [1, 17, 2] },
    ] },
    { name: 'head', parent: 'neck2', pivot: [0, 71, -9.5], rest: [8, 0, 0], cubes: [
      { from: [-3, 69, -16], size: [6, 6, 9] },
      { from: [-2, 69, -23], size: [4, 4, 7], skip: ['back'] },
      { from: [1, 75, -10], size: [1, 4, 1] }, { from: [-2, 75, -10], size: [1, 4, 1] },
      { from: [0.5, 78, -10.5], size: [2, 2, 2] }, { from: [-2.5, 78, -10.5], size: [2, 2, 2] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 69.5, -15], cubes: [{ from: [-1.5, 67.5, -22.5], size: [3, 2, 8] }] },
    { name: 'earR', parent: 'head', pivot: [3, 73, -9], rest: [0, 20, 15], cubes: [{ from: [3, 72, -10], size: [5, 2, 1] }] },
    { name: 'earL', parent: 'head', pivot: [-3, 73, -9], rest: [0, -20, -15], cubes: [{ from: [-8, 72, -10], size: [5, 2, 1] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 40, 13], cubes: [{ from: [-0.5, 39.5, 12.5], size: [1, 1, 11] }, { from: [-1, 39, 22], size: [2, 2, 6] }] },
    ...legs(GIRAFFE_RIG),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1], p[2], 4, 1011), cream = mix(rgb(0xeed9ad), rgb(0xe0c48e), n);
    const patch = mix(rgb(0x9c5a26), rgb(0x7a4019), n);
    let c = cream;
    const [a, b] = around(face, p, 46, 6);
    if ((part.startsWith('neck') && cube === 1)) return shade(grain(rgb(0x6e3a18), p, 0.3, 1012), face, u, v, w, h, 0);
    const marked = part === 'body' ? face !== 'bottom' && p[1] > 30.2 : part.startsWith('neck') ? true : part.startsWith('leg') ? part.length === 5 && p[1] > 17 : false;
    if (marked) {
      // Patches fit together with pale seams between: the seams are where two spots are as near.
      const size = part === 'body' ? 7 : part.startsWith('neck') ? 5.6 : 5, s = cells(a + side(p) * 7.3, b, size, 1013);
      if (s > 1.25) c = patch;
    }
    if (part.startsWith('leg') && part.length > 5) c = part.endsWith('3') ? rgb(0x4a3524) : mix(cream, rgb(0xf4e8cc), 0.5);
    if (part === 'tail1' && cube === 1) return grain(rgb(0x1f1712), p, 0.3, 1014);
    if (part === 'head') {
      if (cube === 0) {
        if (face === 'left' || face === 'right') {
          const f = face === 'left' ? u : w - 1 - u;
          if (v === 2 && f === 2) return BLACK;
          if (v === 2 && f === 3) return rgb(0x5a3719);
          if (v === 1 && f >= 1 && f <= 4) c = rgb(0x6e3f1b);
          if (f > 5 && spots(p[2], p[1], 2.4, 1015).d < 0.9) c = patch;
        }
        if (face === 'top') c = mix(c, patch, 0.6);
      }
      if (cube === 1) {
        c = mix(c, rgb(0xc99a62), 0.35);
        if (face === 'front') { if (v === 1 && (u === 0 || u === 3)) return rgb(0x3b261a); c = mix(c, rgb(0x8b6a4c), 0.55); }
      }
      if (cube === 2 || cube === 3) c = patch;
      if (cube >= 4) return shade(grain(BLACK, p, 0.3, 1016), face, u, v, w, h, 0);
    }
    if (part === 'jaw') c = face === 'top' ? rgb(0x7b4a55) : mix(cream, rgb(0x8b6a4c), 0.35);
    if (part.startsWith('ear')) c = face === 'front' ? rgb(0xf1dfc0) : mix(cream, patch, 0.3);
    if (part === 'body' && face === 'bottom') c = rgb(0xf2e4c4);
    return shade(grain(c, p, 0.08, 1017), face, u, v, w, h, 0.13);
  },
};
/** How much nearer the nearest spot of a grid is than the next one: small along the seams between. */
function cells(a: number, b: number, size: number, seed: number): number {
  const ca = Math.floor(a / size), cb = Math.floor(b / size);
  let first = Infinity, second = Infinity;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const x = (ca + i + 0.5 + (hash3(ca + i, cb + j, 1, seed) - 0.5) * 0.8) * size, y = (cb + j + 0.5 + (hash3(ca + i, cb + j, 2, seed) - 0.5) * 0.8) * size;
    const d = Math.hypot(a - x, b - y);
    if (d < first) { second = first; first = d; } else if (d < second) second = d;
  }
  return second - first;
}

// --- Hippo -----------------------------------------------------------------------------------

export const HIPPO_RIG: Rig = {
  front: { x: 7, z: -7, upper: [5, 7, 7], lower: [3, 6, 6], foot: [2, 7, 7], over: 3, toe: 0.5, bend: 1 },
  back: { x: 7, z: 14, upper: [5, 7, 8], lower: [3, 6, 6], foot: [2, 7, 7], over: 3, toe: 0.5, bend: -1 },
};
/** A barrel on four posts; the head is mostly mouth, and the mouth mostly tusks. */
export const HIPPO: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, hipHeight(HIPPO_RIG.back), 14], cubes: [
      { from: [-11, 6, -12], size: [22, 18, 16] },
      { from: [-11.5, 5.5, 2], size: [23, 18, 17] },
    ] },
    { name: 'neck', parent: 'body', pivot: [0, 16, -10], cubes: [{ from: [-8, 9, -16], size: [16, 14, 6] }] },
    { name: 'head', parent: 'neck', pivot: [0, 15, -15], cubes: [
      { from: [-6, 12, -26], size: [12, 10, 12] },
      { from: [-7, 12, -36], size: [14, 7, 11] },
      { from: [3.5, 21, -24], size: [3, 2, 3], skip: ['bottom'] }, { from: [-6.5, 21, -24], size: [3, 2, 3], skip: ['bottom'] },
      { from: [2.5, 18.5, -35.5], size: [3, 1, 3], skip: ['bottom'] }, { from: [-5.5, 18.5, -35.5], size: [3, 1, 3], skip: ['bottom'] },
      { from: [4, 10.5, -34], size: [1, 2, 1] }, { from: [-5, 10.5, -34], size: [1, 2, 1] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 12, -21], cubes: [
      { from: [-6.5, 7.5, -35], size: [13, 4, 16] },
      { from: [4, 11, -34], size: [2, 4, 2] }, { from: [-6, 11, -34], size: [2, 4, 2] },
      { from: [1, 11, -34.5], size: [1, 2, 1] }, { from: [-2, 11, -34.5], size: [1, 2, 1] },
    ] },
    { name: 'earR', parent: 'head', pivot: [5, 21.5, -17], rest: [0, 0, -25], cubes: [{ from: [4.5, 21, -17.5], size: [2, 3, 1] }] },
    { name: 'earL', parent: 'head', pivot: [-5, 21.5, -17], rest: [0, 0, 25], cubes: [{ from: [-6.5, 21, -17.5], size: [2, 3, 1] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 18, 19], cubes: [{ from: [-1, 17.5, 18.5], size: [2, 1, 6] }] },
    ...legs(HIPPO_RIG),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1], p[2], 5, 1021), g = noise3(p[0], p[1], p[2], 1.6, 1022);
    const under = part === 'body' ? (face === 'bottom' ? 1 : clamp01((11.5 - p[1]) / 5)) : part.startsWith('leg') ? 0.25 : part === 'neck' ? clamp01((14 - p[1]) / 5) : 0;
    let c = mix(mix(rgb(0x7d6a70), rgb(0x65545b), n), rgb(0xc99a93), under * 0.8);
    if (g > 0.74) c = mul(c, 0.88);
    if (part === 'head') {
      if (cube === 0) c = mix(c, rgb(0xbd8d88), clamp01((15 - p[1]) / 3) * 0.6);
      if (cube === 1) {
        c = mix(c, rgb(0xb98a86), clamp01((16 - p[1]) / 4) * 0.7);
        if (face === 'front' && v >= 1 && v <= 4 && hash3(u, v, 1, 1023) > 0.82) c = rgb(0x4a3a3e); // bristles
        if (face === 'bottom') return shade(rgb(0xc4706e), face, u, v, w, h, 0);
      }
      if (cube === 2 || cube === 3) {
        if ((face === 'left' && u < 2 && cube === 3 || face === 'right' && u > 0 && cube === 2 || face === 'front') && v === 0) return face === 'front' && u !== 1 ? c : BLACK;
        c = mix(c, rgb(0xc99a93), 0.5);
      }
      if (cube === 4 || cube === 5) return (face === 'top' || face === 'front') && u === 1 ? rgb(0x33262a) : shade(c, face, u, v, w, h, 0);
      if (cube >= 6) return shade(IVORY, face, u, v, w, h, 0);
    }
    if (part === 'jaw') {
      if (cube > 0) return shade(grain(IVORY, p, 0.08, 1024), face, u, v, w, h, 0);
      if (face === 'top') return shade(Math.abs(p[0]) < 3 ? rgb(0xd98684) : rgb(0xb65f60), face, u, v, w, h, 0);
      c = mix(c, rgb(0xc99a93), 0.6);
    }
    if (part.startsWith('ear')) c = face === 'front' ? rgb(0xb98a86) : c;
    if (part.endsWith('3')) { if (face === 'front' && v === h - 1 && u % 2 === 0) return rgb(0x4b3c3f); c = mul(c, 0.85); }
    return shade(grain(c, p, 0.07, 1025), face, u, v, w, h, 0.16);
  },
};
