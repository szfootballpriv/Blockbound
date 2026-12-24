import type { ModelDef, RGB } from '../model';
import { grain, hash3, mix, mul, noise3, shade } from '../animals';
import { around, clamp01, hipHeight, legs, rgb, side, spots, type Rig } from './rig';

/** The bear, the hyena, the gorilla and the bison. */
const BLACK: RGB = rgb(0x15110f), PINK = rgb(0x9c4a48), IVORY = rgb(0xf0e6cc);

// --- Bear -------------------------------------------------------------------------------

export const BEAR_RIG: Rig = {
  front: { x: 4.4, z: -8, upper: [5, 5, 6], lower: [4, 5, 5], foot: [2, 5, 7], over: 4, toe: 1, bend: 1 },
  back: { x: 4.2, z: 9, upper: [5, 5, 7], lower: [4, 5, 5], foot: [2, 5, 7], over: 4, toe: 1, bend: -1 },
};
/** Humped shoulders, a round head set low, a pale muzzle and grizzled fur. */
export const BEAR: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, hipHeight(BEAR_RIG.back), 9], cubes: [
      { from: [-7, 8, -13], size: [14, 13, 14] },
      { from: [-6.5, 8.5, 0], size: [13, 11, 13], skip: ['front'] },
      { from: [-4, 21, -11], size: [8, 2, 8], skip: ['bottom'] },
    ] },
    { name: 'neck', parent: 'body', pivot: [0, 16, -11], cubes: [{ from: [-4.5, 11.5, -17], size: [9, 9, 6] }] },
    { name: 'head', parent: 'neck', pivot: [0, 17, -15], cubes: [
      { from: [-4.5, 13, -23], size: [9, 8, 8] },
      { from: [-2.5, 13, -27], size: [5, 4, 4], skip: ['back'] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 13.5, -21], cubes: [{ from: [-2, 11.5, -26.5], size: [4, 2, 6] }] },
    { name: 'earR', parent: 'head', pivot: [3.5, 20.5, -18], rest: [0, 0, -18], cubes: [{ from: [2.5, 20, -18.5], size: [3, 3, 1] }] },
    { name: 'earL', parent: 'head', pivot: [-3.5, 20.5, -18], rest: [0, 0, 18], cubes: [{ from: [-5.5, 20, -18.5], size: [3, 3, 1] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 17, 13], rest: [35, 0, 0], cubes: [{ from: [-1.5, 15.5, 12.5], size: [3, 3, 3] }] },
    ...legs(BEAR_RIG),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1] * 0.6, p[2], 2.4, 961);
    let c = mix(rgb(0x5d3a20), rgb(0x3d2413), n);
    if (part === 'body' && cube === 2) c = mix(rgb(0x7d5835), c, n);
    if (part === 'body' && p[1] > 18) c = mix(c, rgb(0x7a5330), 0.35);
    if (part === 'body' && p[1] < 10.5) c = mul(c, 0.8);
    if (part.startsWith('leg')) c = mul(c, part.endsWith('3') ? 0.6 : part.endsWith('2') ? 0.72 : 0.92);
    if (part.startsWith('ear')) {
      if (v === 0 && (u === 0 || u === w - 1) && w > 2) return null;
      if (face === 'front' && u === 1 && v > 0) c = rgb(0x2a1a11);
    }
    if (part === 'head') {
      if (cube === 0) {
        if (face === 'front') {
          if (v === 3 && (u === 1 || u === 7)) return BLACK;
          if (v === 3 && (u === 2 || u === 6)) c = mix(c, rgb(0x8a6440), 0.7);
          if (v === 2 && (u === 1 || u === 2 || u === 6 || u === 7)) c = mul(c, 0.7);
          if (v < 2) c = mix(c, rgb(0x7d5835), 0.4);
        }
        if ((face === 'left' && u === 0 || face === 'right' && u === w - 1) && v === 3) return BLACK;
      } else {
        c = mix(rgb(0xa8825a), rgb(0x8d6841), n);
        if ((face === 'front' && v === 0 && u > 0 && u < 4) || (face === 'top' && v === h - 1 && u > 0 && u < 4)) return shade(grain(BLACK, p, 0.2, 962), face, u, v, w, h, 0);
        if (face === 'front' && v === 1 && u === 2) return mul(BLACK, 1.6);
        if (face === 'front' && v === h - 1) c = mul(c, 0.72);
      }
    }
    if (part === 'jaw') { if (face === 'top') return shade(PINK, face, u, v, w, h, 0); if (face === 'front' && v === 0 && (u === 0 || u === w - 1)) return IVORY; c = rgb(0x8d6841); }
    if (part.endsWith('3')) {
      if (face === 'bottom') return grain(rgb(0x3a2a24), p, 0.15, 963);
      if (face === 'front' && v === h - 1) return u % 2 === 0 ? rgb(0xc9b48e) : c; // long pale claws
      if (face === 'top' && v === h - 1 && u % 2 === 0) return rgb(0xa8946f);
    }
    return shade(grain(c, p, 0.2, 964), face, u, v, w, h, 0.16);
  },
};

// --- Hyena --------------------------------------------------------------------------------

export const HYENA_RIG: Rig = {
  front: { x: 2.4, z: -6, upper: [6, 3, 4], lower: [5, 2, 3], foot: [1, 3, 4], over: 2, toe: 0.5, bend: 1 },
  back: { x: 2, z: 6.5, upper: [5, 3, 4], lower: [4, 2, 3], foot: [1, 3, 4], over: 2, toe: 0.5, bend: -1 },
};
/** High in the shoulder and low behind, a thick neck with a stiff mane, round ears and a dark muzzle. */
export const HYENA: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, hipHeight(HYENA_RIG.back), 6.5], cubes: [
      { from: [-3.5, 9, -9], size: [7, 9, 9] },
      { from: [-3, 8, -1], size: [6, 8, 10], skip: ['front'] },
    ] },
    { name: 'ridge', parent: 'body', pivot: [0, 17, -4], cubes: [{ from: [-0.01, 17, -11], size: [0.02, 3, 16], texels: [0.02, 6, 32] }] },
    { name: 'neck', parent: 'body', pivot: [0, 15, -7], cubes: [{ from: [-2.5, 12.5, -13], size: [5, 6, 6] }] },
    { name: 'head', parent: 'neck', pivot: [0, 17, -12], cubes: [
      { from: [-3, 14, -18], size: [6, 6, 6] },
      { from: [-2, 14, -21], size: [4, 3, 3], skip: ['back'] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 14.5, -16.5], cubes: [{ from: [-1.5, 12.7, -20.6], size: [3, 2, 4] }] },
    { name: 'earR', parent: 'head', pivot: [2, 19.5, -13], rest: [0, 0, -16], cubes: [{ from: [1.2, 19, -13.5], size: [3, 3, 1] }] },
    { name: 'earL', parent: 'head', pivot: [-2, 19.5, -13], rest: [0, 0, 16], cubes: [{ from: [-4.2, 19, -13.5], size: [3, 3, 1] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 14.5, 9], cubes: [{ from: [-1, 13.5, 8.5], size: [2, 2, 7] }] },
    ...legs(HYENA_RIG),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1], p[2], 2.6, 971);
    let c = mix(rgb(0xb59a6c), rgb(0x97794d), n);
    if (part === 'ridge') {
      if (face !== 'left' && face !== 'right') return null;
      const strand = hash3(0, Math.round(p[2] * 2), 1, 972);
      if (p[1] > 18.6 + strand * 1.6 - Math.max(0, p[2] + 1) * 0.35) return null;
      return shade(grain(mix(rgb(0x4a3826), rgb(0x8d7147), strand), p, 0.2, 973), face, u, v, w, h, 0);
    }
    if (part === 'tail1') return shade(grain(mix(c, rgb(0x2b2019), clamp01((p[2] - 9) / 5)), p, 0.25, 974), face, u, v, w, h, 0.05);
    if (part.startsWith('ear')) {
      if (v === 0 && (u === 0 || u === w - 1)) return null;
      return shade(face === 'front' && u === 1 ? rgb(0x4b372b) : mul(c, 0.85), face, u, v, w, h, 0);
    }
    if (part === 'head') {
      if (cube === 0) {
        if (face === 'front') { if (v === 2 && (u === 1 || u === 4)) return BLACK; if (v === 2 && (u === 0 || u === 5)) return rgb(0x8a5a26); if (v === 1 && u !== 2 && u !== 3) c = mul(c, 0.72); }
        c = mix(c, rgb(0x5d4731), clamp01((-15 - p[2]) / 4) * 0.7);
      } else {
        c = mix(rgb(0x4b392b), rgb(0x65503c), n);
        if (face === 'front' && v === 0 && (u === 1 || u === 2)) return BLACK;
      }
    }
    if (part === 'jaw') { if (face === 'top') return PINK; if (v === 0 && (face === 'front' ? u !== 1 : u % 2 === 0) && face !== 'bottom' && face !== 'back') return IVORY; c = rgb(0x44342a); }
    if (part === 'body' || part === 'neck' || (part.startsWith('leg') && part.length === 5)) {
      const [a, b] = around(face, p, 17, 3.5), s = spots(a + side(p) * 4.1, b, 2.9, 975);
      if (face !== 'bottom' && s.d < 0.95 && s.n > 0.18) c = mix(c, rgb(0x33261c), 0.88);
      else if (face === 'bottom' || p[1] < 9.4) c = mix(c, rgb(0xc4ad84), 0.5);
    }
    if (part.endsWith('2') || part.endsWith('3')) c = mix(c, rgb(0x3a2b20), part.endsWith('3') ? 0.85 : 0.45);
    return shade(grain(c, p, 0.16, 976), face, u, v, w, h, 0.14);
  },
};

// --- Gorilla ------------------------------------------------------------------------------

export const GORILLA_RIG: Rig = {
  front: { x: 8.5, z: -6.5, upper: [8, 6, 6], lower: [8, 5, 5], foot: [4, 5, 5], over: 3, toe: 0, bend: -1 },
  back: { x: 4, z: 6, upper: [5, 6, 7], lower: [4, 5, 5], foot: [2, 5, 8], over: 2, toe: 1.5, bend: 1 },
};
/** Walks on its knuckles, chest high and hips low; a crest on the skull, a bare black face. The silverback's saddle is grey; a blackback, a younger male, has his crest already. */
export const gorillaModel = (variant: string): ModelDef => {
  const silver = variant === 'silverback';
  return {
    parts: [
      { name: 'body', pivot: [0, hipHeight(GORILLA_RIG.back), 6], cubes: [
        { from: [-7.5, 12, -11], size: [15, 12, 9] },
        { from: [-6.5, 8.5, -3], size: [13, 13, 12], skip: ['front'] },
        { from: [-6, 23, -9.5], size: [12, 2, 7], skip: ['bottom'] },
      ] },
      { name: 'neck', parent: 'body', pivot: [0, 21, -9], cubes: [{ from: [-4, 18, -14], size: [8, 7, 5] }] },
      { name: 'head', parent: 'neck', pivot: [0, 22, -13], cubes: [
        { from: [-4, 18.5, -19], size: [8, 8, 7] },
        { from: [-2.5, 26, -17], size: [5, variant === 'black' ? 1 : 2, 6], skip: ['bottom'] },
        { from: [-3.5, 22.7, -20], size: [7, 1, 1], skip: ['back'] },
        { from: [-2.5, 18.5, -21], size: [5, 3, 2], skip: ['back'] },
      ] },
      { name: 'jaw', parent: 'head', pivot: [0, 19, -17], cubes: [{ from: [-2.5, 17, -20.7], size: [5, 2, 5] }] },
      ...legs(GORILLA_RIG),
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const n = noise3(p[0], p[1] * 0.5, p[2], 1.8, 981), SKIN = mix(rgb(0x2b2829), rgb(0x3d383a), n);
      let c = mix(rgb(0x232226), rgb(0x34333a), n), fur = 0.26;
      if (part === 'body') {
        if (silver && cube === 1 && face !== 'bottom') c = mix(c, mix(rgb(0x8f9298), rgb(0xb0b3b8), n), clamp01((p[1] - 11) / 6) * 0.95);
        if (silver && cube === 0 && face === 'top' && p[2] > -5) c = mix(c, rgb(0x85888e), 0.6);
        if (cube === 0 && face === 'front' && Math.abs(p[0]) < 5 && p[1] < 20) { c = mix(SKIN, rgb(0x454043), 0.5); fur = 0.1; if (Math.abs(p[0]) < 0.6) c = mul(c, 0.7); }
      }
      if (part === 'head') {
        if (cube === 0 && face === 'front') {
          c = SKIN; fur = 0.1;
          if (u === 0 || u === w - 1 || v === 0) { c = rgb(0x1e1d21); fur = 0.26; }
          if (v === 4 && (u === 2 || u === 5)) return rgb(0x8a4f1f);
          if (v === 4 && (u === 1 || u === 6)) return BLACK;
          if (v === 3) c = mul(c, 0.6);
        }
        if (cube === 1) c = mix(rgb(0x28211f), rgb(0x33282a), n);
        if (cube === 2) { c = SKIN; fur = 0.1; }
        if (cube === 3) {
          c = mix(SKIN, rgb(0x4a4446), 0.4); fur = 0.1;
          if (face === 'front' && v === 0 && (u === 1 || u === 3)) return rgb(0x0c0a0a);
          if (face === 'front' && v === 1) c = mul(c, 1.25);
          if (face === 'front' && v === 2) c = mul(c, 0.75);
        }
      }
      if (part === 'jaw') { if (face === 'top') return rgb(0x7a3a3a); if (face === 'front' && v === 0 && (u === 0 || u === w - 1)) return IVORY; c = SKIN; fur = 0.1; }
      if (part.endsWith('3')) { c = SKIN; fur = 0.1; if (face === 'front' && u % 2 === 1 && v > 0) c = mul(c, 0.6); }
      return shade(grain(c, p, fur, 982), face, u, v, w, h, 0.16);
    },
  };
};

// --- Bison -----------------------------------------------------------------------------------

export const BISON_RIG: Rig = {
  front: { x: 5, z: -8, upper: [7, 6, 7], lower: [5, 4, 4], foot: [2, 4, 5], over: 4, toe: 0.5, bend: 1 },
  back: { x: 4, z: 12, upper: [8, 5, 7], lower: [6, 3, 4], foot: [2, 4, 4], over: 4, toe: 0.3, bend: -1 },
};
/** A hump over the shoulders, the head hung low under a woolly cap, a beard, and lean smooth hindquarters. */
export const BISON: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, hipHeight(BISON_RIG.back), 12], cubes: [
      { from: [-9, 11, -14], size: [18, 19, 16] },
      { from: [-6.5, 13, 1], size: [13, 14, 16], skip: ['front'] },
      { from: [-6, 30, -12], size: [12, 4, 12], skip: ['bottom'] },
    ] },
    { name: 'neck', parent: 'body', pivot: [0, 22, -12], cubes: [{ from: [-6.5, 13, -18], size: [13, 14, 6] }] },
    { name: 'head', parent: 'neck', pivot: [0, 20, -17], cubes: [
      { from: [-5, 10, -26], size: [10, 12, 10] },
      { from: [-3.5, 8.5, -30], size: [7, 7, 5], skip: ['back'] },
      { from: [-5.5, 17, -25.5], size: [11, 7, 9] },
      { from: [-2.5, 3.5, -24], size: [5, 7, 4], skip: ['top'] },
      { from: [5, 19.5, -21], size: [4, 2, 2], skip: ['left'] }, { from: [7.5, 20.5, -21], size: [2, 5, 2] },
      { from: [-9, 19.5, -21], size: [4, 2, 2], skip: ['right'] }, { from: [-9.5, 20.5, -21], size: [2, 5, 2] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 9.5, -25], cubes: [{ from: [-3, 7, -29.5], size: [6, 2, 5] }] },
    { name: 'earR', parent: 'head', pivot: [5, 18, -18], rest: [0, 0, 25], cubes: [{ from: [5, 17, -19], size: [4, 1, 2] }] },
    { name: 'earL', parent: 'head', pivot: [-5, 18, -18], rest: [0, 0, -25], cubes: [{ from: [-9, 17, -19], size: [4, 1, 2] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 25, 17], cubes: [{ from: [-0.5, 24.5, 16.5], size: [1, 1, 8] }, { from: [-1, 24, 24], size: [2, 2, 4] }] },
    ...legs(BISON_RIG),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1] * 0.5, p[2], 2, 991), wool = mix(rgb(0x4a2f1a), rgb(0x2c1b10), n), hide = mix(rgb(0x6b4526), rgb(0x54341b), n);
    let c = hide, k = 0.14;
    if (part === 'body' && cube !== 1) {
      c = mix(wool, rgb(0x7a5128), clamp01((p[1] - 24) / 8) * 0.75); k = 0.3;
      // Shaggy: the fleece of its shoulders hangs in darker locks.
      if (noise3(p[0] * 1.4, p[1] * 0.45, p[2] * 1.4, 1.3, 992) > 0.62) c = mul(c, 0.72);
    }
    if (part === 'body' && cube === 1) c = mix(mix(wool, hide, clamp01((p[2] - 1) / 5)), rgb(0x3a2412), clamp01((16 - p[1]) / 4) * 0.6);
    if (part === 'neck') { c = wool; k = 0.3; }
    if (part === 'head') {
      c = mix(rgb(0x432a15), rgb(0x2e1d10), n); k = 0.22;
      if (cube === 0) {
        if (face === 'front' && v === 5 && (u === 1 || u === 8)) return rgb(0x8a5a2a);
        if (face === 'front' && v === 5 && (u === 0 || u === 9)) return BLACK;
        if ((face === 'left' && u === 2 || face === 'right' && u === w - 3) && v === 5) return BLACK;
        if ((face === 'left' && u === 3 || face === 'right' && u === w - 4) && v === 5) return rgb(0x7a4a22);
      }
      if (cube === 1) {
        c = mix(rgb(0x2a1d16), rgb(0x3a2920), n);
        if (face === 'front') { if ((v === 1 || v === 2) && (u === 1 || u === 5)) return rgb(0x0d0908); if (v < 4) c = rgb(0x1b1310); if (v === 5) c = mul(c, 0.6); }
      }
      if (cube === 2) { c = mix(rgb(0x55351b), rgb(0x382111), n); k = 0.34; if (face === 'bottom') c = mul(c, 0.6); }
      if (cube === 3) { if (p[1] < 5 + hash3(Math.round(p[0] * 2), Math.round(p[2] * 2), 0, 993) * 2.5) return null; c = rgb(0x24160d); k = 0.3; }
      if (cube >= 4) return shade(grain(mix(rgb(0x2a231d), rgb(0x9a8a6c), cube % 2 ? clamp01((25 - p[1]) / 5) : 0.9), p, 0.1, 994), face, u, v, w, h, 0);
    }
    if (part === 'jaw') c = face === 'top' ? PINK : rgb(0x2a1d16);
    if (part.startsWith('tail') && cube === 1) { c = rgb(0x1f140c); k = 0.3; }
    if (part.startsWith('legF') && part.length === 5) { c = wool; k = 0.3; }
    if (part.endsWith('2')) c = mix(rgb(0x35220f), rgb(0x2a1a0e), n);
    if (part.endsWith('3')) return shade(grain(rgb(0x1d1713), p, 0.12, 995), face, u, v, w, h, 0.05);
    return shade(grain(c, p, k, 996), face, u, v, w, h, 0.18);
  },
};
