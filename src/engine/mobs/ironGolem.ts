import type { ModelDef, Pose, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The iron golem (vanilla IronGolemModel's shape): a slab of a chest over a
 * narrow waist, arms to the ground, a brow that never moves. Riveted iron
 * gone grey, with ivy that has taken hold of it. The more it is hurt the
 * more it is cracked.
 */
const IRON: RGB = [206, 202, 194], RUST: RGB = [164, 146, 124], IVY: RGB = [84, 126, 52];

export function ironGolemModel(cracks: number): ModelDef {
  return {
    parts: [
      { name: 'body', pivot: [0, 31, 0], cubes: [{ from: [-9, 21, -6], size: [18, 12, 11] }, { from: [-4.5, 16, -3], size: [9, 5, 6], inflate: 0.5 }] },
      { name: 'head', pivot: [0, 31, -2], cubes: [{ from: [-4, 33, -7.5], size: [8, 10, 8] }, { from: [-1, 32, -9.5], size: [2, 4, 2] }] },
      { name: 'armR', pivot: [11, 31, 0], cubes: [{ from: [9, 3.5, -3], size: [4, 30, 6] }] },
      { name: 'armL', pivot: [-11, 31, 0], cubes: [{ from: [-13, 3.5, -3], size: [4, 30, 6] }] },
      { name: 'legR', pivot: [4.5, 13, 0], cubes: [{ from: [1.5, 0, -3], size: [6, 16, 5] }] },
      { name: 'legL', pivot: [-4.5, 13, 0], cubes: [{ from: [-7.5, 0, -3], size: [6, 16, 5] }] },
    ],
    paint(part, cube, face, u, v, w, h, p): RGB {
      let c = grain(mix(IRON, RUST, Math.max(0, noise3(p[0], p[1], p[2], 5, 901) * 1.4 - 0.55)), p, 0.07, 902);
      // Plates: seams with a light edge under each, and rivets at their corners.
      const seam = part.startsWith('arm') ? [10, 20] : part.startsWith('leg') ? [8] : part === 'body' && cube === 0 ? [6] : [];
      if (face !== 'top' && face !== 'bottom') {
        for (const s of seam) { if (v === s) c = mul(c, 0.72); else if (v === s + 1) c = mul(c, 1.07); if (v === s + 2 && (u === 1 || u === w - 2)) c = mul(c, 0.62); }
        if (part === 'body' && cube === 0 && face === 'front' && u === 9 && v < 6) c = mul(c, 0.8);
      }
      if (part === 'head') {
        if (cube === 1) return shade(mix(c, [176, 148, 124], 0.45), face, u, v, w, h, 0.14);
        if (face === 'front') {
          if (v === 3 && u >= 1 && u <= 6) return mul(c, 0.52); // the brow
          if (v === 4 && (u === 1 || u === 2 || u === 5 || u === 6)) return u === 2 || u === 5 ? [150, 34, 26] : [78, 48, 40];
          if (v === 5 && (u === 1 || u === 2 || u === 5 || u === 6)) c = mul(c, 0.8);
          if (v === 8 && u >= 2 && u <= 5) c = mul(c, 0.72);
        }
      }
      // Ivy: up one side of the chest, over a shoulder and round a leg.
      const vine = Math.sin(p[1] * 0.7 + (p[2] + 2) * 0.5) * 2.4;
      const on = (part === 'body' && cube === 0 && Math.abs(p[0] - 4.5 - vine) < 1.3 && face !== 'bottom') || (part === 'armL' && p[1] > 14 && Math.abs(p[2] - vine * 0.7) < 1) || (part === 'legR' && Math.abs(p[1] - 6 - p[0] * 0.8 + p[2]) < 0.9);
      if (on) { const n = hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 903); if (n > 0.22) c = n > 0.9 && part === 'body' ? [206, 176, 62] : mul(IVY, 0.72 + n * 0.45); }
      if (cracks > 0) {
        const n = Math.abs(noise3(p[0] + 7, p[1], p[2], 3.1, 904) - 0.5), m = Math.abs(noise3(p[0], p[1] + 9, p[2], 4.6, 905) - 0.5);
        if (Math.min(n, m * 1.2) < [0, 0.008, 0.015, 0.024][cracks]) c = [70, 64, 60];
      }
      return shade(c, face, u, v, w, h, 0.12);
    },
  };
}

const tri = (x: number, of: number): number => (Math.abs(x % of - of * 0.5) - of * 0.25) / (of * 0.25);
/** `blow`: ticks left of a blow (10: it begins); `flower`: it holds one out. */
export function poseIronGolem(p: Pose, s: { age: number; pos: number; amt: number; blow: number; flower: boolean; headYaw: number; pitch: number }): void {
  const R = p.get('armR'), L = p.get('armL');
  p.get('legR').rx = 1.5 * tri(s.pos, 13) * s.amt; p.get('legL').rx = -p.get('legR').rx;
  p.get('head').ry = s.headYaw; p.get('head').rx = s.pitch;
  p.get('body').rz = Math.sin(s.pos * Math.PI * 2 / 13) * 0.04 * s.amt;
  if (s.blow > 0) { R.rx = L.rx = 2 - 1.5 * tri(s.blow, 10); return; }
  if (s.flower) { R.rx = 0.8 - 0.025 * tri(s.age, 70); L.rx = 0; return; }
  R.rx = (0.2 - 1.5 * tri(s.pos, 13)) * s.amt; L.rx = (0.2 + 1.5 * tri(s.pos, 13)) * s.amt;
}
