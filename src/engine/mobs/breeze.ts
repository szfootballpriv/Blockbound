import type { CubeDef, ModelDef, PartDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The breeze: a mask of pale violet stone over a whirl of wind, with three
 * rods turning in it. It has no feet: it stands on its own gale.
 */
const STONE: RGB = [116, 104, 158], LIGHT: RGB = [172, 164, 214], DARK: RGB = [62, 54, 96], WIND: RGB = [206, 218, 250];
const ring = (name: string, y: number, w: number, h: number): PartDef => ({ name, pivot: [0, 0, 0], cubes: [{ from: [-w / 2, y, -w / 2], size: [w, h, w], skip: ['top', 'bottom'] }] });
const rod: CubeDef = { from: [-1, 11, -1], size: [2, 8, 2] };

export const BREEZE: ModelDef = {
  parts: [
    { name: 'head', pivot: [0, 20, 0], cubes: [{ from: [-4, 20, -4], size: [8, 8, 8] }, { from: [-5, 22, -4.6], size: [10, 3, 4], inflate: 0.1 }] },
    ...[0, 1, 2].map((i): PartDef => ({ name: `rod${i}`, pivot: [0, 15, 0], rest: [24, 0, 0], cubes: [rod] })),
    ring('wind0', 0, 6, 7), ring('wind1', 6, 12, 7), ring('wind2', 13, 18, 8),
  ],
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part.startsWith('wind')) {
      // Streaks that climb as they go round.
      const i = Number(part[4]), along = (face === 'front' ? 0 : face === 'left' ? 1 : face === 'back' ? 2 : 3) * w + u, s = (along * 0.32 + v * (1.1 + i * 0.2)) % (4.6 - i * 0.5);
      if (s > 1.5 || hash3(along, v, i, 961) > 0.92) return null;
      return [...mix(WIND, [150, 168, 226], hash3(along >> 1, v, i, 962) * 0.7), 160] as RGBA;
    }
    if (part.startsWith('rod')) {
      const end = Math.min(v, h - 1 - v);
      return shade(grain(end === 0 ? DARK : mix(LIGHT, STONE, u * 0.6), p, 0.1, 963), face, u, v, w, h, 0.1);
    }
    let c = grain(mix(STONE, DARK, noise3(p[0], p[1], p[2], 2.2, 964) * 0.8), p, 0.08, 965);
    if (cube === 1) {
      // The brow, with two eyes burning under it.
      if (face === 'front') { if (v === 1 && ((u >= 2 && u <= 3) || (u >= 6 && u <= 7))) return [238, 250, 255, 160]; if (v === 0) return mul(DARK, 0.8); }
      return shade(mix(c, DARK, 0.35), face, u, v, w, h, 0.1);
    }
    if (face === 'top') c = mix(c, LIGHT, 0.45);
    if (face === 'front' && v === 6 && u >= 2 && u <= 5) return DARK;
    if (face !== 'top' && face !== 'bottom' && (v === 0 || (v === 1 && (u & 1)))) c = mix(c, LIGHT, 0.55);
    return shade(c, face, u, v, w, h, 0.1);
  },
};

export type BreezeAct = 'inhale' | 'slide' | 'shoot' | 'jump' | null;
export function poseBreeze(p: Pose, s: { age: number; act: BreezeAct; t: number; headYaw: number; pitch: number }): void {
  const head = p.get('head'), t = s.age, low = s.act === 'inhale' ? Math.min(1, s.t / 8) : 0, fast = s.act === 'jump' ? 2.4 : s.act === 'slide' ? 1.8 : 1;
  head.ry = s.headYaw; head.rx = s.pitch;
  head.oy = Math.sin(t * 0.12) * 0.7 - low * 6 + (s.act === 'jump' ? 2 : 0);
  if (s.act === 'shoot') { const f = Math.max(0, 1 - Math.abs(s.t - 14) / 8); head.oz = 3 * f; head.rx += 0.25 * f; }
  for (let i = 0; i < 3; i++) {
    const q = p.get(`rod${i}`), a = t * 0.14 * fast + i * Math.PI * 2 / 3, r = 6 - low * 2;
    q.ox = Math.sin(a) * r; q.oz = Math.cos(a) * r; q.ry = a; q.oy = Math.sin(t * 0.1 + i * 2) * 0.6 - low * 3;
  }
  for (let i = 0; i < 3; i++) {
    const q = p.get(`wind${i}`);
    q.ry = t * (0.34 - i * 0.07) * fast * (i === 1 ? -1 : 1);
    q.ox = Math.sin(t * 0.09 * fast + i) * (0.4 + i * 0.35); q.oz = Math.cos(t * 0.08 * fast + i * 1.4) * (0.4 + i * 0.35);
    q.oy = -low * i * 3; q.scale = 1 + low * 0.25 * (2 - i) / 2;
  }
}
