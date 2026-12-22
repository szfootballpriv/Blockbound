import type { ModelDef, PartDef, RGB } from './model';
import type { Pose } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * Silverfish: seven armoured segments, widest behind the head and thinning
 * to a tail, with bristling plates along the back. It wriggles from end to
 * end, the more the further from its middle.
 */
const SIZES = [[3, 2, 2], [4, 3, 2], [6, 4, 3], [3, 3, 3], [2, 2, 3], [2, 1, 2], [1, 1, 2]] as const;
const names = SIZES.map((_, i) => (i === 0 ? 'head' : `seg${i}`));
const starts: number[] = [];
{ let z = -7; for (const [, , d] of SIZES) { starts.push(z); z += d; } }

const parts: PartDef[] = SIZES.map(([w, h, d], i) => ({
  name: names[i], pivot: [0, 0, starts[i] + d / 2], cubes: [{ from: [-w / 2, 0, starts[i]], size: [w, h, d] }],
}));
parts[1].cubes.push({ from: [-3, 0, starts[1] + 0.5], size: [6, 5, 0] });
parts[2].cubes.push({ from: [-5, 0, starts[2] + 1.5], size: [10, 8, 0] });
parts[4].cubes.push({ from: [-3, 0, starts[4] + 1.5], size: [6, 4, 0] });
parts[6].cubes.push({ from: [-2.5, 0.4, starts[6] + 2], size: [5, 0, 4] }); // tail bristles

const SHELL: RGB = [150, 154, 158], SEAM: RGB = [84, 88, 94], PALE: RGB = [196, 200, 202];

export const SILVERFISH: ModelDef = {
  parts,
  paint(part, cube, face, u, v, w, h, p): RGB | null {
    if (cube > 0) {
      if (part === 'seg6') return (u + v) % 2 === 0 || u === 2 ? mix(SHELL, SEAM, v / 5) : null;
      // Bristles: a fan of spines, longest in the middle.
      const mid = (w - 1) / 2, reach = h * (1 - (Math.abs(u - mid) / (mid + 0.6)) ** 2 * 0.75);
      if (h - v > reach || ((u + (v >> 1)) % 2 === 1 && v < h * 0.55)) return null;
      return mix(SHELL, mix(SEAM, PALE, hash3(u, v, w, 311)), 0.65);
    }
    let c = mix(SHELL, PALE, noise3(p[0] * 2, p[1] * 2, p[2], 2, 312) * 0.6);
    // Each segment overlaps the next: a bright front edge and a dark seam behind.
    const alongZ = face === 'top' || face === 'bottom' ? v / h : face === 'left' || face === 'right' ? u / w : 0.5;
    const back = face === 'left' ? alongZ : face === 'right' ? 1 - alongZ : face === 'top' ? 1 - alongZ : alongZ;
    if (back > 0.62 && face !== 'front' && face !== 'back') c = mul(c, 0.72);
    if (face === 'top' && Math.abs(p[0]) < 0.6) c = mul(c, 0.86);
    if (face === 'bottom') c = mul(c, 0.7);
    if (part === 'head' && face === 'front') { if (v === 0 && u !== 1) return [20, 20, 24]; if (v === 1 && u === 1) return SEAM; }
    return shade(grain(c, p, 0.1, 313), face, u, v, w, h, 0.12);
  },
};

/** vanilla SilverfishModel.setupAnim: a wave runs down the body all the time. */
export function poseSilverfish(p: Pose, age: number): void {
  for (let i = 0; i < 7; i++) {
    const s = p.get(names[i]), k = Math.abs(i - 2);
    s.rx = 0;
    s.ry = Math.cos(age * 0.9 + i * 0.15 * Math.PI) * Math.PI * 0.05 * (1 + k);
    s.ox = Math.sin(age * 0.9 + i * 0.15 * Math.PI) * Math.PI * 0.2 * k;
  }
}
