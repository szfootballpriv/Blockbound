import type { ModelDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The strider (vanilla StriderModel): a round maroon body with a wide
 * worried mouth on two long legs, and wisps of hair down its sides. Out of
 * the lava it turns a cold violet grey and shivers. The saddle is a part of
 * its own.
 */
const WARM: RGB = [156, 48, 50], WARM_DARK: RGB = [112, 30, 38], COLD: RGB = [118, 82, 96], COLD_DARK: RGB = [84, 58, 74], LEATHER: RGB = [142, 84, 42];

const bristle = (side: 1 | -1, i: number, y: number, deg: number) => ({
  name: `${side > 0 ? 'r' : 'l'}${i}`, parent: 'head', pivot: [side * 8, y, 0] as [number, number, number], rest: [0, 0, side * -deg] as [number, number, number],
  cubes: [{ from: [side > 0 ? 8 : -20, y, -8] as [number, number, number], size: [12, 0, 16] as [number, number, number] }],
});

export function striderModel(cold: boolean): ModelDef {
  const A = cold ? COLD : WARM, B = cold ? COLD_DARK : WARM_DARK;
  return {
    parts: [
      { name: 'head', pivot: [0, 23, 0], cubes: [{ from: [-8, 15, -8], size: [16, 14, 16] }] },
      bristle(1, 0, 28, 46), bristle(1, 1, 24, 60), bristle(1, 2, 19, 68),
      bristle(-1, 0, 28, 46), bristle(-1, 1, 24, 60), bristle(-1, 2, 19, 68),
      { name: 'legR', pivot: [4, 16, 0], cubes: [{ from: [2, 0, -2], size: [4, 17, 4] }] },
      { name: 'legL', pivot: [-4, 16, 0], cubes: [{ from: [-6, 0, -2], size: [4, 17, 4] }] },
      { name: 'saddle', parent: 'head', pivot: [0, 29, 0], cubes: [
        { from: [-8, 15, -8], size: [16, 14, 16], inflate: 0.4 },
        { from: [-5, 29.4, -5], size: [10, 1.4, 11] }, { from: [-5, 30.6, 4], size: [10, 1.6, 2] }, { from: [-1, 30.8, -5], size: [2, 1.8, 2] },
      ] },
    ],
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
      if (part === 'saddle') {
        const seam = (u + v) % 4 === 0;
        if (cube > 0) return shade(grain(cube === 1 && face === 'top' && seam ? mul(LEATHER, 1.25) : cube === 2 ? mul(LEATHER, 0.8) : LEATHER, p, 0.12, 851), face, u, v, w, h, 0.16);
        // The girth round its middle and a bridle over the face.
        if (face === 'left' || face === 'right') return Math.abs(p[2]) < 2 ? (p[1] > 21 && p[1] < 23 && Math.abs(p[2]) < 1 ? [212, 206, 196] : shade(grain(mul(LEATHER, 0.86), p, 0.12, 852), face, u, v, w, h, 0.1)) : p[1] > 24 && p[1] < 25.1 ? mul(LEATHER, 0.7) : null;
        if (face === 'top' || face === 'bottom') return Math.abs(p[2]) < 2 ? grain(mul(LEATHER, 0.86), p, 0.12, 852) : null;
        return face === 'front' && p[1] > 24 && p[1] < 25.1 ? mul(LEATHER, 0.7) : null;
      }
      let c = grain(mix(A, B, Math.max(0, Math.min(1, noise3(p[0], p[1], p[2], 3.2, 853) * 1.2 + (22 - p[1]) * 0.02))), p, 0.12, 854);
      if (/^[rl]\d$/.test(part)) {
        // Hair: strands of their own lengths, paler at the ends.
        const strand = hash3(v, Number(part[1]), part[0] === 'r' ? 1 : 2, 855), out = (Math.abs(p[0]) - 8) / 12;
        if (strand < 0.34 || out > 0.45 + strand * 0.6) return null;
        const hair = mix(cold ? [104, 86, 100] : [92, 40, 44], cold ? [190, 172, 184] : [196, 126, 112], out * 0.9);
        return grain(face === 'bottom' ? mul(hair, 0.8) : hair, p, 0.16, 856);
      }
      if (part.startsWith('leg')) {
        c = mix(c, mul(B, 0.7), Math.max(0, (12 - p[1]) / 16));
        if (p[1] < 1.5) c = cold ? [66, 48, 60] : [74, 24, 28];
        if (Math.floor(p[1]) % 5 === 0) c = mul(c, 0.86); // wrinkles
        return shade(c, face, u, v, w, h, 0.1);
      }
      if (face === 'front') {
        // Small eyes set far apart, and a broad mouth turned down at the ends.
        const e = u <= 3 ? u : u >= 12 ? 15 - u : -1;
        if ((v === 6 || v === 7) && (e === 1 || e === 2)) return e === 2 ? [24, 18, 22] : [236, 232, 226];
        if (v === 5 && (e === 1 || e === 2 || e === 3)) c = mul(c, 0.72);
        const lip = 10 + (u < 3 || u > 12 ? 1 : 0);
        if (u > 1 && u < 14 && v === lip) return cold ? [54, 34, 48] : [66, 14, 22];
        if (u > 2 && u < 13 && v === lip + 1) c = mul(c, 1.16);
      }
      if (face === 'bottom') c = mix(c, cold ? [150, 120, 134] : [202, 98, 88], 0.35);
      if (face === 'top' && hash3(Math.round(p[0] * 2), 9, Math.round(p[2] * 2), 857) > 0.8) c = mul(c, 1.18);
      return shade(c, face, u, v, w, h, 0.18);
    },
  };
}

/** vanilla StriderModel.setupAnim: it waddles, dipping from leg to leg, its hair streaming. */
export function poseStrider(p: Pose, s: { age: number; pos: number; amt: number; headYaw: number; pitch: number; ridden: boolean; saddle: boolean; cold: boolean; id: number }): void {
  const f = Math.min(0.25, s.amt), body = p.get('head'), w = s.pos * 1.5, R = p.get('legR'), L = p.get('legL');
  body.rx = s.ridden ? 0 : -s.pitch; body.ry = s.ridden ? 0 : s.headYaw;
  body.rz = 0.1 * Math.sin(w) * 4 * f;
  body.oy = 2 * Math.cos(w) * 2 * f + (s.cold ? Math.sin(s.age * 1.9 + s.id) * 0.18 : Math.sin(s.age * 0.08 + s.id) * 0.25) - 0.4;
  L.rx = -Math.sin(w * 0.5) * 2 * f; R.rx = Math.sin(w * 0.5) * 2 * f;
  L.rz = 0.17453292 * Math.cos(w * 0.5) * f * 2; R.rz = -L.rz;
  L.oy = -Math.sin(w * 0.5 + Math.PI) * 4 * f; R.oy = -Math.sin(w * 0.5) * 4 * f;
  const flow = Math.cos(w + Math.PI) * f, t = s.age;
  for (const [i, k, a, b, c, d] of [[2, 0.6, 0.05, 0.1, 0.4, 0], [1, 1.2, 0.02, 0.2, 0.2, 1], [0, 1.3, 0.05, 0.1, 0.4, 2]] as const) {
    const q = flow * k + a * Math.sin(t * c * 0.6 + d) + b * 0.2 * Math.sin(t * 0.2 + d);
    p.get(`r${i}`).rz = q; p.get(`l${i}`).rz = q;
  }
  p.get('saddle').scale = s.saddle ? 1 : 0;
}
