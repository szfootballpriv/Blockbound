import type { ModelDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The ghast (vanilla GhastModel, drawn at 4.5): a pale floating cube with a
 * face that weeps in its sleep, and nine tentacles trailing under it, each
 * in two joints. When it shoots its eyes and mouth fly open, red as coals.
 */
const PALE: RGB = [240, 240, 240], GREY: RGB = [204, 202, 206], TEAR: RGB = [150, 148, 156];

/** Lengths of the nine tentacles in pixels (vanilla: 8 to 14 at random, always the same). */
const LENGTHS = [9, 13, 11, 12, 8, 14, 10, 13, 9];

export function ghastModel(shooting: boolean): ModelDef {
  return {
    parts: [
      { name: 'head', pivot: [0, 6.4, 0], cubes: [{ from: [-8, -1.6, -8], size: [16, 16, 16] }] },
      ...LENGTHS.flatMap((len, i) => {
        // vanilla: three rows of three, every other row set off a little.
        const x = (((i % 3) - (Math.floor(i / 3) % 2) * 0.5 + 0.25) / 2 * 2 - 1) * 5, z = (Math.floor(i / 3) / 2 * 2 - 1) * 5, a = Math.floor(len / 2);
        return [
          { name: `t${i}`, parent: 'head', pivot: [x, -0.6, z] as [number, number, number], cubes: [{ from: [x - 1, -0.6 - a, z - 1] as [number, number, number], size: [2, a, 2] as [number, number, number], skip: ['top' as const] }] },
          { name: `u${i}`, parent: `t${i}`, pivot: [x, -0.6 - a, z] as [number, number, number], cubes: [{ from: [x - 1, -0.6 - len, z - 1] as [number, number, number], size: [2, len - a, 2] as [number, number, number], inflate: -0.08, skip: ['top' as const] }] },
        ];
      }),
    ],
    paint(part, _cube, face, u, v, w, h, p): RGB | RGBA | null {
      let c = grain(mix(PALE, GREY, Math.max(0, noise3(p[0], p[1] * 0.6, p[2], 3.4, 801) - 0.3) * 1.1), p, 0.05, 802);
      if (part !== 'head') return shade(mul(mix(c, GREY, 0.3), part[0] === 'u' ? 0.86 : 0.95), face, u, v, w, h, 0.14);
      // Grey seams and folds low on its sides.
      if (face !== 'top' && hash3(Math.floor(p[0] * 0.5 + 40), 2, Math.floor(p[2] * 0.5 + 40), 803) > 0.72 && p[1] < 3 + hash3(Math.floor(p[0]), 1, Math.floor(p[2]), 804) * 4) c = mul(c, 0.93);
      if (face === 'front') {
        // Eyes at rows 6-8, tears down from them, the mouth at 11-13.
        const e = u >= 2 && u <= 5 ? u - 2 : u >= 10 && u <= 13 ? 13 - u : -1;
        if (shooting) {
          if (e >= 0 && v >= 5 && v <= 8) return v === 5 || v === 8 || e === 0 || e === 3 ? [96, 28, 28] : e === 2 && v === 7 ? [40, 6, 8] : [206, 38, 30, 160];
          if (u >= 5 && u <= 10 && v >= 10 && v <= 14) return v === 10 || v === 14 || u === 5 || u === 10 ? [104, 34, 34] : v === 13 ? [226, 78, 34, 160] : [62, 8, 12];
        } else {
          if (e >= 0 && v === 7) return e === 0 || e === 3 ? [112, 108, 118] : [54, 50, 58];
          if (e >= 0 && v === 6) c = mul(c, 0.84);
          if (u >= 6 && u <= 9 && v === 12) return [92, 86, 96];
          if ((u === 5 || u === 10) && v === 12) c = mul(c, 0.8);
        }
        const tear = u === 3 || u === 12 ? (u === 3 ? 13 : 12) : 0;
        if (v > 8 && v < tear) c = mix(c, TEAR, 0.75);
      }
      return shade(c, face, u, v, w, h, 0.1);
    },
  };
}

export function poseGhast(p: Pose, s: { age: number; charge: number }): void {
  const head = p.get('head');
  head.rx = head.ry = 0;
  head.scale = 1 + s.charge * 0.05;
  for (let i = 0; i < 9; i++) {
    // vanilla: 0.2 sin(0.3 age + i) + 0.4; the ends lag behind.
    p.get(`t${i}`).rx = -(0.2 * Math.sin(s.age * 0.3 + i) + 0.4) * 0.8;
    p.get(`u${i}`).rx = -(0.32 * Math.sin(s.age * 0.3 + i - 0.9) + 0.18);
    p.get(`t${i}`).rz = Math.sin(s.age * 0.11 + i * 2.1) * 0.07;
  }
}
