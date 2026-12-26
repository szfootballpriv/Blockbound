import { COPPER_TONES } from '../copperTiles';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import { GLOW, type ModelDef, type Pose, type RGB, type RGBA } from './model';

/** Those that fetch and carry: the copper golem, a kettle on legs, and the allay, a scrap of blue light with wings. */

const EYE_DARK: RGB = [44, 30, 26];
export function copperGolemModel(age: number): ModelDef {
  const { metal, spots, much } = COPPER_TONES[age], light = mul(metal, 1.24), dark = mul(metal, 0.62);
  const plate = (p: [number, number, number]): RGB => {
    const n = noise3(p[0], p[1], p[2], 3.2, 1301 + age);
    let c = mix(metal, mul(metal, 0.86), noise3(p[0], p[1], p[2], 2, 1302));
    if (n > 0.52) c = mix(c, spots, much * 1.4);
    return grain(c, p, 0.05, 1303);
  };
  return {
    parts: [
      { name: 'body', pivot: [0, 5, 0], cubes: [{ from: [-4, 5, -3], size: [8, 6, 6] }] },
      { name: 'head', pivot: [0, 11, 0], cubes: [{ from: [-4, 11, -5], size: [8, 5, 10], inflate: 0.015 }, { from: [-1, 11, -6], size: [2, 3, 2] }, { from: [-1, 16, -1], size: [2, 4, 2], inflate: -0.015 }, { from: [-2, 20, -2], size: [4, 4, 4], inflate: -0.015 }] },
      { name: 'flower', parent: 'head', pivot: [0, 22, 0], cubes: [{ from: [-3, 22, 0], size: [6, 7, 0] }, { from: [0, 22, -3], size: [0, 7, 6] }] },
      { name: 'armR', pivot: [5.5, 10, 0], cubes: [{ from: [4, 1, -2], size: [3, 10, 4] }] },
      { name: 'armL', pivot: [-5.5, 10, 0], cubes: [{ from: [-7, 1, -2], size: [3, 10, 4] }] },
      { name: 'legR', pivot: [2, 5, 0], cubes: [{ from: [0, 0, -2], size: [4, 5, 4] }] },
      { name: 'legL', pivot: [-2, 5, 0], cubes: [{ from: [-4, 0, -2], size: [4, 5, 4] }] },
    ],
    paint(part, cube, face, u, v, w, h, p): RGB | null {
      if (part === 'flower') {
        const row = ['..rr..', '.rrrr.', '.rddr.', '..rr..', '..g...', '..g...', '...g..'][v] ?? '', c = row[u];
        return c === 'r' ? mul([214, 40, 34], 0.86 + hash3(u, v, 1, 1304) * 0.24) : c === 'd' ? [44, 26, 28] : c === 'g' ? [72, 122, 48] : null;
      }
      if (part === 'head' && cube === 0 && face === 'front') {
        // Two round dark eyes with a spark in them.
        if (v >= 1 && v <= 2 && (u === 1 || u === 2 || u === 5 || u === 6)) return v === 1 && (u === 1 || u === 6) ? mul(light, 1.05) : EYE_DARK;
      }
      if (part === 'head' && cube === 1) return shade(mix(plate(p), light, 0.3), face, u, v, w, h, 0.16);
      if (part === 'head' && cube === 2) return v % 2 ? dark : mul(metal, 0.9);
      if (part === 'head' && cube === 3) return shade(mix(plate(p), light, 0.35), face, u, v, w, h, 0.26);
      if (part === 'body' && face === 'front' && v >= 2 && v <= 4 && u >= 2 && u <= 5) return v === 2 || u === 2 ? dark : v === 4 || u === 5 ? light : mul(plate(p), 0.9); // a hatch
      // Rivets where plates meet, seams at wrists and ankles.
      if (part.startsWith('arm') && Math.floor(p[1]) === 4) return dark;
      if (part.startsWith('leg') && Math.floor(p[1]) === 1) return dark;
      if (part === 'body' && (u === 0 || u === w - 1) && v === 1 && face !== 'top' && face !== 'bottom') return light;
      return shade(plate(p), face, u, v, w, h, 0.18);
    },
  };
}

export interface GolemMood { age: number; pos: number; amt: number; headYaw: number; pitch: number; /** What it is at (see server/mobs/copperGolem.ts), and for how many ticks. */ doing: number; t: number; held: boolean; flower: boolean }
/** vanilla CopperGolemModel: short quick steps, arms held out before it when it carries something, and a head that spins right round. */
export function poseCopperGolem(p: Pose, m: GolemMood): void {
  const R = p.get('armR'), L = p.get('armL'), head = p.get('head'), body = p.get('body');
  const step = Math.cos(m.pos * 1.1) * m.amt;
  p.get('legR').rx = step * 0.9; p.get('legL').rx = -step * 0.9;
  body.rz = head.rz = Math.sin(m.pos * 1.1) * m.amt * 0.06;
  head.ry = m.headYaw; head.rx = m.pitch;
  if (m.held) { R.rx = L.rx = 1.05 + step * 0.06; R.ry = 0.12; L.ry = -0.12; }
  else { R.rx = -step * 0.9; L.rx = step * 0.9; R.rz = 0.06 + Math.sin(m.age * 0.07) * 0.02; L.rz = -R.rz; }
  p.get('flower').scale = m.flower ? 1 : 0;
  if (m.doing === 5) { const k = Math.min(1, m.t / 16); head.ry += (k * k * (3 - 2 * k)) * Math.PI * 2; }
  else if (m.doing > 0) {
    // At a chest: it bends over the edge and rummages; with nothing for it there it shakes its head.
    const into = Math.min(1, m.t / 8) * Math.min(1, Math.max(0, (60 - m.t) / 8)), dig = m.t < 44 ? Math.sin(m.t * 0.55) * 0.3 : 0;
    R.rx = 1.05 + (0.75 + dig) * into; L.rx = 1.05 + (0.75 - dig) * into;
    body.rx = -0.16 * into; head.rx = m.pitch - 0.3 * into;
    if (m.doing >= 3 && m.t > 22 && m.t < 50) head.ry += Math.sin((m.t - 22) * 0.75) * 0.45;
  }
}

const SKY: RGB = [54, 172, 236], PALE: RGB = [146, 226, 255], DEEP: RGB = [24, 112, 206];
export const ALLAY: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 4.5, 0], cubes: [{ from: [-1.5, 0.5, -1], size: [3, 4, 2] }, { from: [-1.5, -0.5, -1], size: [3, 5, 2], inflate: 0.2 }] },
    { name: 'head', pivot: [0, 4.5, 0], cubes: [{ from: [-2.5, 4.5, -2.5], size: [5, 5, 5] }] },
    { name: 'armR', parent: 'body', pivot: [1.75, 4, 0], cubes: [{ from: [1.5, 0.5, -1], size: [1, 4, 2], inflate: -0.05 }] },
    { name: 'armL', parent: 'body', pivot: [-1.75, 4, 0], cubes: [{ from: [-2.5, 0.5, -1], size: [1, 4, 2], inflate: -0.05 }] },
    { name: 'wingR', parent: 'body', pivot: [0.5, 4, 0.8], cubes: [{ from: [0.5, -1.5, 0.8], size: [0, 5, 8] }] },
    { name: 'wingL', parent: 'body', pivot: [-0.5, 4, 0.8], cubes: [{ from: [-0.5, -1.5, 0.8], size: [0, 5, 8] }] },
  ],
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    const c = grain(mix(SKY, PALE, noise3(p[0], p[1], p[2], 1.8, 1311) * 0.7), p, 0.05, 1312), lit = (q: RGB): RGBA => [q[0], q[1], q[2], GLOW];
    if (part.startsWith('wing')) {
      const z = p[2] - 0.8, y = p[1] + 1.5;
      // Two leaves of light, the lower one shorter, with a clear edge.
      const upper = y > 2 && z < 7.6 - (y > 4 ? 1.4 : 0), lower = y <= 2 && z < 3 + y * 1.6;
      if (!upper && !lower) return null;
      return lit(mix(PALE, [232, 250, 255], z / 8));
    }
    if (part === 'body' && cube === 1) {
      if (face === 'bottom' || (p[1] < 1.6 && hash3(Math.round(p[0] * 2), 1, Math.round(p[2] * 2), 1313) * 2.4 > p[1] + 0.6)) return null;
      return lit(shade(mix(c, DEEP, Math.max(0, 0.5 - p[1] * 0.14)), face, u, v, w, h, 0.08));
    }
    if (part === 'head' && face === 'front') {
      // Two dark eyes, wide apart, with light under them.
      if ((v === 2 || v === 3) && (u === 0 || u === 4)) return v === 2 ? [18, 52, 110] : [30, 78, 150];
      if (v === 3 && (u === 1 || u === 3)) return lit([214, 246, 255]);
    }
    return lit(shade(part.startsWith('arm') && p[1] < 1.6 ? mix(c, PALE, 0.6) : c, face, u, v, w, h, 0.12));
  },
};

/** vanilla AllayModel: it bobs on quick wings, leans into its flight, holds out what it has, and sways round when there is music. */
export function poseAllay(p: Pose, m: { age: number; speed: number; headYaw: number; pitch: number; held: boolean; dancing: boolean }): void {
  const body = p.get('body'), head = p.get('head'), R = p.get('armR'), L = p.get('armL'), wr = p.get('wingR'), wl = p.get('wingL');
  const bob = Math.sin(m.age * 9 * Math.PI / 180) * 0.6, flap = Math.cos(m.age * 20 * Math.PI / 180 * (1 + m.speed * 2)) * Math.PI * 0.15 + m.speed * 0.2;
  body.oy = head.oy = bob + 1;
  body.rx = -m.speed * 0.7;
  wr.ry = 0.785 - flap; wl.ry = -wr.ry; wr.rx = wl.rx = 0.12;
  head.ry = m.headYaw; head.rx = m.pitch;
  const hang = 0.14 + Math.sin(m.age * 0.12) * 0.05;
  if (m.held) { R.rx = L.rx = 1.05 + m.speed * 0.5; R.ry = 0.28; L.ry = -0.28; } else { R.rx = L.rx = -0.15 - m.speed * 0.4; R.rz = hang; L.rz = -hang; }
  if (m.dancing) {
    // Round and round for a while, then rocking from side to side.
    const t = m.age % 90, turn = t < 15 ? 0 : Math.min(1, (t - 15) / 30), beat = Math.sin(m.age * 0.42);
    head.rz = beat * 0.28; body.rz = -beat * 0.2;
    body.ry = turn * Math.PI * 4; head.ry += turn * Math.PI * 4;
    if (!m.held) { R.rz = 0.9 + beat * 0.5; L.rz = -0.9 + beat * 0.5; }
  }
}
