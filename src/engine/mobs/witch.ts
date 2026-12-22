import type { ModelDef, Pose, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The witch: an old woman of the marsh in a patched violet robe down to the
 * ground, grey hair hanging out from under a tall crooked hat, a hooked nose
 * with a wart. She keeps her hands together in her sleeves until she throws
 * or drinks.
 */
const SKIN: RGB = [186, 166, 140], ROBE: RGB = [74, 52, 92], ROBE_DARK: RGB = [46, 32, 62], HAT: RGB = [48, 40, 58], HAIR: RGB = [150, 148, 146];
const SASH: RGB = [96, 118, 62], BUCKLE: RGB = [214, 176, 74];

export const WITCH: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 24, 0], cubes: [{ from: [-4, 12, -3], size: [8, 12, 6] }, { from: [-4.5, 11, -3.5], size: [9, 2, 7] }] },
    { name: 'skirt', parent: 'body', pivot: [0, 12, 0], cubes: [{ from: [-4.5, 1, -3.5], size: [9, 11, 7], inflate: 0.25 }] },
    { name: 'head', pivot: [0, 24, 0], cubes: [
      { from: [-4, 24, -4], size: [8, 8, 8] },
      { from: [-1, 25, -6], size: [2, 3, 2] }, { from: [-1, 24, -7], size: [2, 2, 2] }, { from: [0.4, 26.6, -6.6], size: [1, 1, 1] },
      { from: [-4.5, 20, 1], size: [9, 10, 4], inflate: 0.05 },
    ] },
    { name: 'brim', parent: 'head', pivot: [0, 31, 0], rest: [-4, 0, 3], cubes: [{ from: [-7, 30.5, -7], size: [14, 1, 14] }] },
    { name: 'hat1', parent: 'brim', pivot: [0, 31.5, 0], rest: [-3, 0, 2], cubes: [{ from: [-4, 31.5, -4], size: [8, 4, 8] }] },
    { name: 'hat2', parent: 'hat1', pivot: [0, 35.5, 0], rest: [-9, 0, 5], cubes: [{ from: [-2.5, 35.25, -2.5], size: [5, 4, 5] }] },
    { name: 'hat3', parent: 'hat2', pivot: [0, 39, 0], rest: [-22, 0, 12], cubes: [{ from: [-1.25, 39, -1.25], size: [2.5, 4, 2.5] }] },
    { name: 'armR', pivot: [5, 22, 0], cubes: [{ from: [4, 13, -2], size: [4, 11, 4] }, { from: [4.75, 12, -1.25], size: [2.5, 1.5, 2.5] }] },
    { name: 'armL', pivot: [-5, 22, 0], cubes: [{ from: [-8, 13, -2], size: [4, 11, 4] }, { from: [-7.25, 12, -1.25], size: [2.5, 1.5, 2.5] }] },
    { name: 'legR', pivot: [2, 12, 0], cubes: [{ from: [0.25, 0, -2.5], size: [3.5, 3, 4.5] }] },
    { name: 'legL', pivot: [-2, 12, 0], cubes: [{ from: [-3.75, 0, -2.5], size: [3.5, 3, 4.5] }] },
  ],
  paint(part, cube, face, u, v, w, h, p): RGB | null {
    const cloth = (a: RGB, b: RGB, seed: number) => {
      // Folds run down the cloth; it is dusty and worn at the bottom.
      const fold = Math.sin(p[0] * 1.9 + p[2] * 1.3 + noise3(p[0], p[1] * 0.3, p[2], 3, seed) * 3) * 0.5 + 0.5;
      return grain(mix(a, b, 0.15 + fold * 0.55), p, 0.1, seed + 1);
    };
    if (part === 'head') {
      if (cube === 4) {
        // Hair in strands of uneven length, open at the front.
        const strand = hash3(Math.round(p[0] * 2), 1, Math.round(p[2] * 2), 321);
        if (face === 'front' || face === 'bottom' || (face !== 'top' && p[1] < 20 + strand * 4)) return null;
        return shade(grain(mul(HAIR, 0.72 + strand * 0.36), p, 0.08, 322), face, u, v, w, h, 0.14);
      }
      if (cube === 3) return [116, 84, 74]; // the wart
      let c = grain(mix(SKIN, [154, 142, 108], noise3(p[0], p[1], p[2], 2.4, 323) * 0.7), p, 0.07, 324);
      if (cube > 0) return shade(face === 'bottom' ? mul(c, 0.7) : mix(c, [190, 132, 112], cube === 2 ? 0.35 : 0.12), face, u, v, w, h, 0.12);
      if (face === 'front') {
        const eye = (u >= 1 && u <= 2) || (u >= 5 && u <= 6);
        if (v === 2 && eye) return mul(HAIR, 0.72); // brows, low over the eyes
        if (v === 3 && eye) return u === 1 || u === 6 ? [226, 222, 196] : [94, 48, 128];
        if (v === 4 && eye) c = mul(c, 0.76);
        if (v === 6 && u >= 2 && u <= 5) return [94, 62, 58];
        if (v === 7 && (u === 2 || u === 5)) c = mul(c, 0.84);
        if (u === 0 || u === 7) return shade(grain(mul(HAIR, 0.85), p, 0.1, 325), face, u, v, w, h, 0.12);
      } else if (face !== 'bottom') return shade(grain(mul(HAIR, 0.85), p, 0.1, 325), face, u, v, w, h, 0.12);
      return shade(c, face, u, v, w, h, 0.1);
    }
    if (part === 'brim' || part.startsWith('hat')) {
      if (part === 'hat1' && face !== 'top' && face !== 'bottom' && v === h - 1) return face === 'front' && u >= 3 && u <= 4 ? BUCKLE : grain(SASH, p, 0.1, 326);
      if (part === 'hat1' && face === 'front' && v === h - 2 && u >= 3 && u <= 4) return mul(BUCKLE, 0.85);
      let c = cloth(HAT, mul(HAT, 0.68), 327);
      if (part === 'brim' && (u === 0 || v === 0 || u === w - 1 || v === h - 1) && face !== 'bottom') { if (hash3(u, v, 5, 328) > 0.9) return null; c = mix(c, [92, 80, 104], 0.4); }
      return shade(c, face, u, v, w, h, 0.1);
    }
    if (part.startsWith('arm') && cube === 1) return shade(grain(SKIN, p, 0.1, 324), face, u, v, w, h, 0.12);
    if (part.startsWith('leg')) return shade(grain([54, 42, 36], p, 0.14, 329), face, u, v, w, h, 0.15);
    if (part === 'body' && cube === 1) return face === 'front' && u >= 3 && u <= 5 ? BUCKLE : grain(SASH, p, 0.12, 326);
    let c = cloth(ROBE, ROBE_DARK, 330);
    if (part === 'skirt') {
      // A ragged hem, muddy, and a patch sewn on.
      const hem = 1 + hash3(Math.round(p[0] * 2), 2, Math.round(p[2] * 2), 331) * 1.6;
      if (face !== 'top' && face !== 'bottom' && p[1] < hem) return null;
      c = mix(c, [84, 74, 48], Math.max(0, (4.5 - p[1]) / 6));
      if (face === 'front' && p[0] > 0.5 && p[0] < 3.6 && p[1] > 5 && p[1] < 8.2) c = (u + v) % 3 === 0 ? [142, 118, 84] : grain([112, 88, 118], p, 0.12, 332);
    }
    if (part.startsWith('arm') && p[1] < 14) c = mix(c, SASH, 0.5);
    if (part === 'body' && face === 'front' && v < 5 && Math.abs(p[0]) < 1.4 - v * 0.25) return shade(grain(SKIN, p, 0.08, 324), face, u, v, w, h, 0.1);
    return shade(c, face, u, v, w, h, 0.12);
  },
};

/** Hands folded, or a bottle to her mouth, or a throw; the hat sways a beat behind. */
export function poseWitch(p: Pose, s: { age: number; pos: number; amt: number; swing: number; drinking: boolean; id: number }): void {
  const ar = p.get('armR'), al = p.get('armL'), skirt = p.get('skirt'), nod = Math.sin(s.age * 0.067) * 0.03;
  p.get('legR').rx = -Math.cos(s.pos * 0.6662) * 1.1 * s.amt;
  p.get('legL').rx = Math.cos(s.pos * 0.6662) * 1.1 * s.amt;
  skirt.rx = Math.cos(s.pos * 0.6662) * 0.12 * s.amt;
  skirt.rz = Math.sin(s.pos * 0.6662) * 0.05 * s.amt;
  ar.rx = al.rx = 0.8 + nod;
  ar.ry = 0.62; al.ry = -0.62;
  p.get('hat2').rx = Math.sin(s.age * 0.05 + s.id) * 0.05 - s.amt * 0.12;
  p.get('hat3').rx = Math.sin(s.age * 0.05 + s.id - 0.7) * 0.12 - s.amt * 0.25;
  p.get('hat3').rz = Math.sin(s.age * 0.036 + s.id) * 0.08;
  if (s.drinking) {
    // The bottle goes up and she tips her head back, swallowing.
    ar.rx = 1.95 + Math.sin(s.age * 0.8) * 0.06; ar.ry = 0.5;
    const head = p.get('head');
    head.rx += 0.3 + Math.sin(s.age * 0.8) * 0.05;
  } else if (s.swing > 0) {
    const f = Math.sin(s.swing * Math.PI);
    ar.rx = 0.8 + f * 1.9; ar.ry = 0.62 * (1 - f); ar.rz = f * 0.15;
  }
}
