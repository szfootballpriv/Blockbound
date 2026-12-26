import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { ModelDef, PartDef, Pose, RGB } from './model';

/** A sniffer: a hill of red fur and moss on six short legs, with a wide yellow snout and ears that drag. */
const FUR: RGB = [152, 44, 34], FUR_DARK: RGB = [104, 28, 28], MOSS: RGB = [46, 108, 70], MOSS_LIGHT: RGB = [88, 150, 84], BELLY: RGB = [196, 160, 116], SNOUT: RGB = [232, 186, 92], SNOUT_DARK: RGB = [184, 128, 62], HOOF: RGB = [92, 66, 58];
const leg = (name: string, x: number, z: number): PartDef => ({ name, pivot: [x, 10, z], cubes: [{ from: [x - 3.5, 0, z - 4], size: [7, 10, 8] }] });
const PARTS: PartDef[] = [
  { name: 'body', pivot: [0, 10, 0], cubes: [{ from: [-12.5, 5, -20], size: [25, 24, 40] }, { from: [-12.5, 0, -20], size: [25, 29, 40], inflate: 0.5 }] },
  { name: 'head', parent: 'body', pivot: [0, 14, -19.5], cubes: [{ from: [-6.5, 4, -31], size: [13, 18, 11] }] },
  { name: 'earR', parent: 'head', pivot: [6.6, 21, -24], cubes: [{ from: [6.6, 2, -27], size: [1, 19, 7] }] },
  { name: 'earL', parent: 'head', pivot: [-6.6, 21, -24], cubes: [{ from: [-7.6, 2, -27], size: [1, 19, 7] }] },
  { name: 'nose', parent: 'head', pivot: [0, 18, -31], cubes: [{ from: [-6.5, 17, -40], size: [13, 2, 9], inflate: 0.12 }] },
  { name: 'beak', parent: 'head', pivot: [0, 17, -31], cubes: [{ from: [-6.5, 5, -40], size: [13, 12, 9] }] },
  leg('legR1', 7.5, -15), leg('legR2', 7.5, 0), leg('legR3', 7.5, 15), leg('legL1', -7.5, -15), leg('legL2', -7.5, 0), leg('legL3', -7.5, 15),
];

export const SNIFFER: ModelDef = {
  parts: PARTS,
  paint(part, cube, face, u, v, w, h, p): RGB | null {
    const n = noise3(p[0], p[1], p[2], 4, 1401), fine = hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 1402);
    if (part === 'body') {
      // The outer coat ends in a ragged fringe over the legs; there is moss on its back, thick along the ridge, with threads down the flanks.
      const fringe = cube === 1;
      if (fringe && (face === 'top' || face === 'bottom')) return null;
      if (fringe && p[1] < 5.6) { const edge = hash3(Math.floor(p[0] / 2), Math.floor(p[2] / 2), 7, 1403) * 6; if (p[1] < edge) return null; return grain(mul(FUR_DARK, 0.92 + (p[1] - edge) * 0.06), p, 0.08, 1404); }
      if (fringe && face !== 'left' && face !== 'right') return null;
      const high = (p[1] - 6) / 23, line = Math.abs(p[0]) / 12.5;
      let c = mix(FUR_DARK, FUR, Math.min(1, high * 0.9 + n * 0.35));
      const moss = face === 'top' ? 0.95 - line * 0.75 + n * 0.4 : (high - 0.72) * 2.6 + n * 0.7 - (hash3(Math.floor(p[2] / 2), 3, 0, 1405) < 0.4 ? 0 : 0.3);
      if (moss > 0.55) c = mix(MOSS, MOSS_LIGHT, Math.min(1, fine * 0.7 + (moss - 0.55) * 0.5));
      if (face === 'bottom') c = mix(BELLY, FUR, 0.35);
      if (fringe) return moss > 0.72 || fine > 0.93 ? grain(c, p, 0.07, 1406) : null;
      return shade(grain(c, p, 0.07, 1406), face, u, v, w, h, 0.1);
    }
    if (part === 'head') {
      let c = mix(FUR, FUR_DARK, n * 0.6);
      if (p[1] > 19.5 && n + fine * 0.3 > 0.5) c = mix(MOSS, MOSS_LIGHT, fine);
      // Small sleepy eyes at the sides, under a heavy lid.
      if ((face === 'left' || face === 'right') && Math.abs(p[2] + 28) < 1.1 && p[1] > 13 && p[1] < 16) return p[1] > 15 ? mul(FUR_DARK, 0.7) : Math.abs(p[2] + 28.4) < 0.7 ? [24, 18, 22] : [238, 226, 204];
      return shade(grain(c, p, 0.07, 1407), face, u, v, w, h, 0.12);
    }
    if (part.startsWith('ear')) return shade(grain(mix(FUR_DARK, face === (part === 'earR' ? 'left' : 'right') ? BELLY : FUR, 0.4 + (p[1] - 2) * 0.02), p, 0.07, 1408), face, u, v, w, h, 0.14);
    if (part === 'nose') {
      const c = mix(SNOUT, [250, 214, 130], n);
      if (face === 'top' && Math.abs(Math.abs(p[0]) - 3) < 1.1 && p[2] < -36 && p[2] > -38.6) return mul(SNOUT_DARK, 0.42); // nostrils on top
      return shade(grain(c, p, 0.05, 1409), face, u, v, w, h, 0.16);
    }
    if (part === 'beak') {
      const down = (17 - p[1]) / 12, c = mix(SNOUT, SNOUT_DARK, Math.min(1, down * 0.8 + n * 0.25));
      if (Math.floor(p[1]) === 13 && face !== 'top' && face !== 'bottom') return mul(SNOUT_DARK, 0.6); // the mouth
      return shade(grain(c, p, 0.05, 1410), face, u, v, w, h, 0.12);
    }
    if (p[1] < 2.2) return shade(grain(HOOF, p, 0.08, 1411), face, u, v, w, h, 0.14);
    return shade(grain(mix(FUR_DARK, FUR, p[1] / 12), p, 0.08, 1412), face, u, v, w, h, 0.12);
  },
};

/** Three pairs of legs, one pair after the other; and what its nose has it do (see server/mobs/sniffer.ts), `t` ticks into it. */
export function poseSniffer(p: Pose, m: { pos: number; amt: number; age: number; headYaw: number; pitch: number; does: number; t: number; baby: boolean }): void {
  const body = p.get('body'), head = p.get('head'), nose = p.get('nose'), earR = p.get('earR'), earL = p.get('earL');
  const breath = Math.sin(m.age * 0.06), a = m.pos * 0.75;
  [1, 2, 3].forEach((n, i) => {
    const s = Math.cos(a + i * 2.1) * m.amt * 0.75, lift = Math.max(0, Math.sin(a + i * 2.1)) * m.amt;
    p.get(`legR${n}`).rx = s; p.get(`legL${n}`).rx = -s; p.get(`legR${n}`).oy = lift; p.get(`legL${n}`).oy = Math.max(0, -Math.sin(a + i * 2.1)) * m.amt;
  });
  body.rz = Math.sin(a) * m.amt * 0.05;
  body.oy = Math.abs(Math.sin(a)) * m.amt * 0.7;
  head.ry = m.headYaw * 0.8; head.rx = m.pitch * 0.7 + breath * 0.015;
  earR.rz = 0.08 + breath * 0.02 + m.amt * 0.12; earL.rz = -earR.rz;
  const ease = (n: number) => Math.min(1, m.t / n), k = (v: number) => v * v * (3 - 2 * v);
  switch (m.does) {
    case 1: { const f = k(ease(10)); head.rx += 0.32 * f; nose.rx = Math.abs(Math.sin(m.t * 0.42)) * 0.3 * f; head.rz = Math.sin(m.t * 0.11) * 0.12 * f; break; } // the nose up into the air
    case 2: { const f = k(ease(8)); head.rx += -0.22 * f; head.ry += Math.sin(m.t * 0.2) * 0.4 * f; nose.rx = Math.abs(Math.sin(m.t * 0.7)) * 0.34 * f; break; }
    case 3: { const f = k(ease(12)); head.rx += -0.42 * f; head.ry += Math.sin(m.t * 0.16) * 0.34 * f; nose.rx = Math.abs(Math.sin(m.t * 0.5)) * 0.3 * f; break; } // nose along the ground
    case 4: case 5: {
      // Down on its belly with its legs out to the sides; the head shovels.
      const down = m.does === 4 ? k(ease(22)) : 1 - k(ease(30));
      body.oy += -8.5 * down;
      for (const n of [1, 2, 3]) { p.get(`legR${n}`).rz = 1.15 * down; p.get(`legL${n}`).rz = -1.15 * down; p.get(`legR${n}`).oy = p.get(`legL${n}`).oy = -5.5 * down; }
      const dig = m.does === 4 ? Math.sin(m.t * 0.45) : 0;
      head.rx = (-0.2 + dig * 0.2) * down; head.oz = dig * 1.6 * down; head.oy = (1.5 + dig) * down; head.ry = Math.sin(m.t * 0.12) * 0.22 * down;
      nose.rx = Math.abs(dig) * 0.2 * down; earR.rz += 0.35 * down; earL.rz -= 0.35 * down;
      break;
    }
    case 6: { const f = k(ease(8)), s = Math.sin(m.t * 0.38); head.rx += 0.22 * f; head.rz = s * 0.26 * f; body.rz = s * 0.05 * f; body.oy += Math.abs(s) * 1.2 * f; earR.rz += (0.45 + s * 0.35) * f; earL.rz -= (0.45 - s * 0.35) * f; break; }
    default: break;
  }
  if (m.baby) { head.scale = 1.25; }
}
