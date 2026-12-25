import type { ModelDef, PartDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * Guardians: a scaled, spiked, one-eyed fish of the monuments; the elder
 * grey and old, with a sleepless violet eye. Twelve spikes stand out from
 * the middles of its edges; they draw in while it swims.
 */
const EDGES: [number, number, number][] = [
  [0, 8, 8], [0, 8, -8], [8, 8, 0], [-8, 8, 0], [-8, 0, -8], [8, 0, -8], [8, 0, 8], [-8, 0, 8], [0, -8, 8], [0, -8, -8], [8, -8, 0], [-8, -8, 0],
];
const MID = 8, DEG = 180 / Math.PI;
const spikes: PartDef[] = EDGES.map(([x, y, z], i) => ({
  name: `spike${i}`, parent: 'head', pivot: [x * 0.72, MID + y * 0.72, z * 0.72],
  rest: (x === 0 ? [Math.atan2(z, y) * DEG, 0, 0] : z === 0 ? [0, 0, Math.atan2(-x, y) * DEG] : [90, Math.atan2(x, z) * DEG, 0]) as [number, number, number],
  cubes: [{ from: [x * 0.72 - 1, MID + y * 0.72, z * 0.72 - 1], size: [2, 9, 2] }],
}));

export function guardianModel(elder: boolean): ModelDef {
  const A: RGB = elder ? [176, 172, 152] : [92, 146, 126], B: RGB = elder ? [128, 122, 108] : [56, 100, 92], SPIKE: RGB = elder ? [122, 98, 134] : [226, 112, 48], IRIS: RGB = elder ? [150, 84, 190] : [206, 60, 52];
  return {
    parts: [
      { name: 'head', pivot: [0, MID, 0], cubes: [
        { from: [-6, 2, -8], size: [12, 12, 16] }, { from: [-8, 2, -6], size: [2, 12, 12] }, { from: [6, 2, -6], size: [2, 12, 12] }, { from: [-6, 14, -6], size: [12, 2, 12] }, { from: [-6, 0, -6], size: [12, 2, 12] },
      ] },
      { name: 'eye', parent: 'head', pivot: [0, MID, -8.2], cubes: [{ from: [-1, 7, -8.35], size: [2, 2, 1] }] },
      ...spikes,
      { name: 'tail0', parent: 'head', pivot: [0, MID, 7], cubes: [{ from: [-2, 6, 7], size: [4, 4, 8] }] },
      { name: 'tail1', parent: 'tail0', pivot: [0, MID, 15], cubes: [{ from: [-1.5, 6.5, 15], size: [3, 3, 7] }] },
      { name: 'tail2', parent: 'tail1', pivot: [0, MID, 22], cubes: [{ from: [-1, 7, 22], size: [2, 2, 6] }, { from: [-0.5, 3.5, 24], size: [1, 9, 9] }] },
    ],
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
      if (part.startsWith('spike')) {
        const tip = (v + 0.5) / h;
        if (face === 'top') return mix(SPIKE, [255, 236, 206], 0.6);
        if (face === 'bottom') return mul(SPIKE, 0.5);
        return shade(grain(mix(mix(SPIKE, [255, 232, 200], 0.55), mul(SPIKE, 0.62), tip), p, 0.1, 921), face, u, v, w, h, 0.1);
      }
      if (part === 'eye') return u === 0 && v === 0 ? [255, 255, 255, 160] : [18, 12, 20, 160];
      // Scales in rows, each with a light upper rim.
      const row = Math.floor(p[1] / 2), across = Math.floor((Math.abs(p[0]) + Math.abs(p[2])) / 2 + (row & 1) * 0.5), n = hash3(across, row, face.length, 922);
      let c = grain(mix(A, B, n * 0.7 + noise3(p[0], p[1], p[2], 5, 923) * 0.4), p, 0.07, 924);
      if (((Math.floor(p[1]) & 1) === 0) && n > 0.35) c = mul(c, 1.1);
      if (part.startsWith('tail')) {
        if (part === 'tail2' && cube === 1) {
          const out = Math.abs(p[1] - MID) - (p[2] - 23.5) * 0.62;
          if (out > 0) return null;
          return mix(SPIKE, mul(SPIKE, 0.6), (Math.floor(p[1] * 1) & 1) * 0.6);
        }
        return shade(c, face, u, v, w, h, 0.12);
      }
      if (cube === 0 && face === 'front') {
        // One eye, that takes up most of its face.
        const x = p[0], y = p[1] - MID, d = Math.hypot(x * 0.82, y);
        if (d < 2.3) return [...IRIS, 160] as RGBA;
        if (d < 3.6) return elder ? [226, 214, 226, 160] : [240, 226, 206, 160];
        if (d < 4.5) return mul(c, 0.55);
      }
      return shade(c, face, u, v, w, h, 0.12);
    },
  };
}

/** `out`: how far the spikes stand out, 0 to 1; `look`: where the eye turns. */
export function poseGuardian(p: Pose, s: { age: number; tail: number; out: number; lookX: number; lookY: number; headYaw: number; pitch: number }): void {
  const head = p.get('head');
  head.ry = s.headYaw; head.rx = s.pitch;
  EDGES.forEach(([x, y, z], i) => {
    const q = p.get(`spike${i}`), k = Math.cos(s.age * 1.5 + i) * 0.01 * 8 - (1 - s.out) * 4.4, l = Math.SQRT1_2;
    q.ox = Math.sign(x) * k * l; q.oy = Math.sign(y) * k * l; q.oz = Math.sign(z) * k * l;
  });
  const eye = p.get('eye');
  eye.ox = Math.max(-1, Math.min(1, s.lookX)); eye.oy = Math.max(-0.8, Math.min(0.8, s.lookY));
  const t = Math.sin(s.tail) * Math.PI;
  p.get('tail0').ry = t * 0.05; p.get('tail1').ry = t * 0.1; p.get('tail2').ry = t * 0.15;
}
