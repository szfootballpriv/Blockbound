import type { ModelDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The warden: a blind giant of the deep dark, grown out of sculk. Souls
 * glow behind its open ribs and beat like a heart; two tendrils on its head
 * tremble at every sound.
 */
const HIDE: RGB = [16, 52, 62], DEEP: RGB = [8, 26, 36], GLINT: RGB = [38, 214, 224], BONE: RGB = [196, 194, 162];

export const WARDEN: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 13, 0], cubes: [{ from: [-9, 13, -4], size: [18, 21, 11] }] },
    { name: 'ribR', parent: 'body', pivot: [7, 24, -4], cubes: [{ from: [0, 14, -4.1], size: [9, 19, 0] }] },
    { name: 'ribL', parent: 'body', pivot: [-7, 24, -4], cubes: [{ from: [-9, 14, -4.1], size: [9, 19, 0] }] },
    { name: 'head', parent: 'body', pivot: [0, 34, 0], cubes: [{ from: [-8, 34, -5], size: [16, 16, 10] }] },
    { name: 'tendR', parent: 'head', pivot: [8, 46, 0], cubes: [{ from: [8, 40, 0], size: [16, 16, 0] }] },
    { name: 'tendL', parent: 'head', pivot: [-8, 46, 0], cubes: [{ from: [-24, 40, 0], size: [16, 16, 0] }] },
    { name: 'armR', parent: 'body', pivot: [13, 34, 1], cubes: [{ from: [9, 6, -3], size: [8, 28, 8] }] },
    { name: 'armL', parent: 'body', pivot: [-13, 34, 1], cubes: [{ from: [-17, 6, -3], size: [8, 28, 8] }] },
    { name: 'legR', pivot: [5.9, 13, 0], cubes: [{ from: [2.9, 0, -3], size: [6, 13, 6] }] },
    { name: 'legL', pivot: [-5.9, 13, 0], cubes: [{ from: [-8.9, 0, -3], size: [6, 13, 6] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p): RGB | RGBA | null {
    let c = grain(mix(HIDE, DEEP, noise3(p[0], p[1], p[2], 4.5, 941) * 1.1), p, 0.1, 942);
    const spot = hash3(Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), 943), lit = noise3(p[0], p[1], p[2], 3, 944);
    if (part.startsWith('tend')) {
      // Forked like a feeler: a stem that divides, and divides again.
      const x = Math.abs(p[0]) - 8, y = p[1] - 46, stem = Math.abs(y - x * 0.35) < 1.3 - x * 0.03, up = x > 4 && Math.abs(y - (x - 4) * 0.95 - 1.4) < 1, down = x > 6 && Math.abs(y + (x - 6) * 0.55 - 1.4) < 0.9, more = x > 9 && Math.abs(y - (x - 9) * 1.6 - 4.4) < 1;
      if (!(stem || up || down || more) || x > 14.6) return null;
      return x > 11 ? [...mul(GLINT, 0.8), 160] as RGBA : mix(c, GLINT, 0.15 + x * 0.02);
    }
    if (part.startsWith('rib')) {
      const x = Math.abs(p[0]), y = p[1] - 14;
      // Ribs of bone that leave gaps to see the souls through.
      const rib = Math.floor(y / 1) % 4 < 2 && x > 1.5 + Math.abs(y - 9) * 0.18;
      if (!rib) return null;
      return shade(grain(mix(BONE, [128, 134, 118], x / 14), p, 0.12, 945), face, u, v, w, h, 0.08);
    }
    if (part === 'body') {
      if (face === 'front') {
        const x = Math.abs(p[0]), y = p[1] - 23.5;
        if (x < 7.2 && Math.abs(y) < 8.6 - x * 0.35) {
          // Behind the ribs: souls, like faces in smoke.
          const soul = noise3(p[0] * 1.2, p[1], 3, 2.4, 946);
          return soul > 0.56 ? [...mix(GLINT, [214, 255, 250], (soul - 0.56) * 3), 160] as RGBA : [...mix([4, 20, 30], [10, 86, 98], soul), 160] as RGBA;
        }
      }
      if (face === 'top') c = mul(c, 1.15);
    }
    if (part === 'head') {
      if (face === 'front') {
        // No eyes: only a mouth across, with teeth like splinters.
        if (v >= 9 && v <= 13 && u >= 2 && u <= 13) {
          const tooth = (v === 9 || v === 13) && (u + (v === 9 ? 0 : 1)) % 3 !== 0;
          return tooth ? BONE : [12, 60, 70];
        }
        if (v === 8 || v === 14) c = mul(c, 0.7);
        if (v < 7 && lit > 0.66) c = mix(c, [26, 104, 112], 0.7);
      }
      if (face === 'top' && lit > 0.6) c = mix(c, GLINT, 0.3);
    }
    if ((part.startsWith('arm') || part.startsWith('leg')) && spot > 0.965) return [...mul(GLINT, 0.75), 160] as RGBA;
    if (part.startsWith('arm') && p[1] < 11) c = mix(c, BONE, p[1] < 8 && (u & 1) === 0 ? 0.6 : 0.12); // claws
    if (spot > 0.985) c = mix(c, GLINT, 0.6);
    return shade(c, face, u, v, w, h, 0.12);
  },
};

export type WardenAct = 'emerge' | 'dig' | 'roar' | 'sniff' | 'boom' | null;
const ease = (k: number): number => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t); };
export function poseWarden(p: Pose, s: { age: number; pos: number; amt: number; headYaw: number; pitch: number; blow: number; act: WardenAct; t: number; tremble: number }): void {
  const body = p.get('body'), head = p.get('head'), R = p.get('armR'), L = p.get('armL'), r = p.get('legR'), l = p.get('legL');
  const k = Math.min(0.5, 3 * s.amt), a = s.pos * 0.8662, cos = Math.cos(a), sin = Math.sin(a), idle = s.age * 0.1;
  head.ry = s.headYaw; head.rx = s.pitch;
  head.rz = 0.3 * sin * k + 0.06 * Math.cos(idle);
  head.rx -= 1.2 * Math.cos(a + Math.PI / 2) * Math.min(0.35, k) + 0.06 * Math.sin(idle);
  body.rz = 0.1 * sin * k + 0.025 * Math.sin(idle); body.rx = -(cos * Math.min(0.35, k) + 0.025 * Math.cos(idle));
  l.rx = -cos * k; r.rx = cos * k;
  L.rx = 0.8 * cos * k; R.rx = -0.8 * cos * k;
  p.get('tendR').ry = -Math.cos(s.age * 2.25) * Math.PI * 0.1 * s.tremble; p.get('tendL').ry = -p.get('tendR').ry;
  const beat = Math.sin(s.age * 0.16) * 0.05;
  p.get('ribR').ry = 0.06 + beat; p.get('ribL').ry = -0.06 - beat;
  if (s.act === 'emerge' || s.act === 'dig') {
    // Out of the ground hand over hand, or back into it.
    const t = s.act === 'emerge' ? s.t / 134 : 1 - s.t / 100, up = ease(t * 1.15), y = -52 * (1 - up);
    for (const q of [body, r, l]) q.oy = y;
    const climb = Math.sin(t * Math.PI * 5) * (1 - up);
    R.rx = 2.6 * (1 - up) + climb * 0.7; L.rx = 2.6 * (1 - up) - climb * 0.7;
    body.rx = -0.5 * (1 - up) + climb * 0.1; head.rx = -0.4 * (1 - up);
    return;
  }
  if (s.act === 'roar') {
    const f = ease(s.t / 20) * (1 - ease((s.t - 70) / 14)), shake = Math.sin(s.t * 1.9) * 0.05 * f;
    body.rx = -0.55 * f + 0.25 * ease(s.t / 9) * (1 - ease((s.t - 9) / 12)); head.rx = 0.7 * f + shake; head.rz = shake * 2;
    R.rx = -0.9 * f; L.rx = -0.9 * f; R.rz = 0.75 * f; L.rz = -0.75 * f;
    p.get('ribR').ry = 0.7 * f; p.get('ribL').ry = -0.7 * f;
    return;
  }
  if (s.act === 'sniff') {
    const f = ease(s.t / 12) * (1 - ease((s.t - 70) / 13));
    head.ry = Math.sin(s.t * 0.13) * 0.9 * f; head.rx = 0.25 * f + Math.sin(s.t * 0.9) * 0.07 * f; body.rx = -0.12 * f;
    return;
  }
  if (s.act === 'boom') {
    // It draws itself up, its ribs open, and it all goes out at once (vanilla: at tick 34).
    const f = ease(s.t / 30) * (1 - ease((s.t - 42) / 16)), out = ease((s.t - 32) / 3) * (1 - ease((s.t - 40) / 12));
    body.rx = 0.35 * f - 0.8 * out; head.rx = 0.3 * f - 0.5 * out;
    R.rx = -0.7 * f + 0.4 * out; L.rx = R.rx; R.rz = 0.5 * f; L.rz = -0.5 * f;
    p.get('ribR').ry = 1.5 * f; p.get('ribL').ry = -1.5 * f;
    return;
  }
  if (s.blow > 0) {
    const t = 1 - s.blow / 10, f = Math.sin(Math.min(1, t * 1.25) * Math.PI);
    body.rx += 0.25 * (1 - t) - 0.5 * f; R.rx = L.rx = 2.7 * (1 - ease(t * 1.4)) + 0.3; body.ry = f * 0.12;
  }
}
