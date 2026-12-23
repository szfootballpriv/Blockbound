import type { ModelDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The blaze (vanilla BlazeModel): a head of fire-gold metal with no body
 * under it, only twelve rods wheeling about in three rings that rise and
 * sink as they turn. It shines by its own light.
 */
const HOT: RGB = [255, 222, 92], AMBER: RGB = [232, 142, 26], DEEP: RGB = [146, 66, 14];

export const BLAZE: ModelDef = {
  parts: [
    { name: 'head', pivot: [0, 24, 0], cubes: [{ from: [-4, 20, -4], size: [8, 8, 8] }] },
    ...Array.from({ length: 12 }, (_, i) => ({ name: `rod${i}`, pivot: [0, 0, 0] as [number, number, number], cubes: [{ from: [-1, -8, -1] as [number, number, number], size: [2, 8, 2] as [number, number, number] }] })),
  ],
  paint(part, _cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part !== 'head') {
      // Rods: white-hot in the middle, dark at the ends.
      const n = hash3(u + 1, v, face.length * 3 + Number(part.slice(3)), 811), end = Math.min(v, h - 1 - v);
      if (face === 'top' || face === 'bottom') return mul(AMBER, 0.9);
      const c = mix(end === 0 ? DEEP : end === 1 ? AMBER : HOT, AMBER, n * 0.55);
      return u === 0 ? c : mul(c, 0.86);
    }
    const n = noise3(p[0], p[1], p[2], 1.7, 812);
    let c = grain(mix(HOT, AMBER, Math.min(1, Math.max(0, n * 1.5 - 0.1) + (28 - p[1]) * 0.03)), p, 0.12, 813);
    if (hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 814) > 0.9) c = DEEP;
    if (face === 'front') {
      const e = u === 1 || u === 2 || u === 5 || u === 6;
      if (v === 2 && e) c = mul(DEEP, 0.8); // brows
      if (v === 3 && e) return u === 2 || u === 5 ? [34, 14, 8] : [255, 250, 226, 160];
      if (v === 4 && e) c = mix(c, DEEP, 0.55);
      if (v === 6 && u > 1 && u < 6) c = DEEP;
      if (v === 5 && (u === 3 || u === 4)) c = mix(c, DEEP, 0.4);
    }
    return shade(c, face, u, v, w, h, 0.1);
  },
};

/** vanilla BlazeModel.setupAnim: rings of four at radius 9, 7 and 5, turning against each other. */
export function poseBlaze(p: Pose, s: { age: number; blazing: number }): void {
  for (let i = 0; i < 12; i++) {
    const ring = Math.floor(i / 4), q = p.get(`rod${i}`);
    const a = ring === 0 ? s.age * -0.1 * Math.PI : ring === 1 ? Math.PI / 4 + s.age * 0.03 * Math.PI : 0.47123894 + s.age * -0.05 * Math.PI;
    const angle = a + (i % 4) * Math.PI / 2, reach = [9, 7, 5][ring] + s.blazing * [2, 1.5, 1][ring];
    q.ox = Math.cos(angle) * reach; q.oz = Math.sin(angle) * reach;
    q.oy = ring === 0 ? 26 - Math.cos((i * 2 + s.age) * 0.25) : ring === 1 ? 22 - Math.cos((i * 2 + s.age) * 0.25) : 13 - Math.cos((i * 1.5 + s.age) * 0.5);
    q.ry = -angle;
  }
}
