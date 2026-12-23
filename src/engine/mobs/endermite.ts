import type { ModelDef, PartDef, Pose, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/** The endermite (vanilla EndermiteModel): four lumps of violet dusk that wriggle along, eyes in the first. */
const SIZES = [[4, 3, 2], [6, 4, 5], [3, 3, 1], [1, 2, 1]] as const;
const names = SIZES.map((_, i) => (i ? `seg${i}` : 'head'));
const DARK: RGB = [38, 28, 52], VIOLET: RGB = [92, 64, 120], DUST: RGB = [150, 118, 172];
let z = -4.5;
const parts: PartDef[] = SIZES.map(([w, h, d], i) => {
  const from: [number, number, number] = [-w / 2, 0, z], pivot: [number, number, number] = [0, 0, z + d / 2];
  z += d;
  return { name: names[i], pivot, cubes: [{ from, size: [w, h, d] }] };
});

export const ENDERMITE: ModelDef = {
  parts,
  paint(part, _cube, face, u, v, w, h, p) {
    if (part === 'head' && face === 'front') { if (v === 1 && (u === 0 || u === 3)) return [16, 10, 22]; if (v === 2 && (u === 1 || u === 2)) return mul(DARK, 0.7); }
    let c = mix(DARK, VIOLET, noise3(p[0] * 1.6, p[1] * 1.6, p[2] * 1.6, 2, 921));
    if (hash3(Math.floor(p[0] + 20), Math.floor(p[1]), Math.floor(p[2] + 20), 922) > 0.86) c = DUST;
    if (part === 'seg1' && face === 'top' && Math.abs(p[0]) < 1) c = mix(c, VIOLET, 0.6);
    return shade(grain(c, p, 0.1, 923), face, u, v, w, h, 0.14);
  },
};

export function poseEndermite(p: Pose, age: number): void {
  for (let i = 0; i < 4; i++) {
    const s = p.get(names[i]), k = Math.abs(i - 2), t = age * 0.9 + i * 0.15 * Math.PI;
    s.rx = 0;
    s.ry = Math.cos(t) * Math.PI * 0.01 * (1 + k);
    s.ox = Math.sin(t) * Math.PI * 0.1 * k;
  }
}
