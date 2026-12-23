import { GLOW, type ModelDef, type Pose, type RGB, type RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The enderman (vanilla EndermanModel): a tall black figure, all limbs, with
 * long violet eyes that shine in the dark. Angered, its head lifts off a
 * lower jaw that stays where it was, and it shakes.
 */
const BLACK: RGB = [24, 22, 28], SHEEN: RGB = [46, 40, 58];

export const ENDERMAN: ModelDef = {
  parts: [
    { name: 'head', pivot: [0, 42, 0], cubes: [{ from: [-4, 42, -4], size: [8, 8, 8] }] },
    { name: 'body', pivot: [0, 42, 0], cubes: [{ from: [-4, 30, -2], size: [8, 12, 4] }] },
    { name: 'armR', pivot: [5, 40, 0], cubes: [{ from: [4, 12, -1], size: [2, 30, 2] }] },
    { name: 'armL', pivot: [-5, 40, 0], cubes: [{ from: [-6, 12, -1], size: [2, 30, 2] }] },
    { name: 'legR', pivot: [2, 30, 0], cubes: [{ from: [1, 0, -1], size: [2, 30, 2] }] },
    { name: 'legL', pivot: [-2, 30, 0], cubes: [{ from: [-3, 0, -1], size: [2, 30, 2] }] },
    { name: 'jaw', pivot: [0, 42, 0], cubes: [{ from: [-4, 42, -4], size: [8, 8, 8], inflate: -0.5 }] },
  ],
  paint(part, _cube, face, u, v, w, h, p): RGB | RGBA | null {
    const sheen = noise3(p[0], p[1] * 0.35, p[2], 2.6, 701);
    let c = grain(mix(BLACK, SHEEN, Math.max(0, sheen - 0.45) * 1.5), p, 0.22, 702);
    if (part === 'jaw') {
      // Seen only when the mouth is open: dark violet, with teeth along the edge.
      if (face === 'top' || (face !== 'bottom' && v < 5)) return null;
      return face === 'bottom' ? c : v === 5 ? (u % 2 ? [58, 34, 74] : null) : mix(c, [40, 18, 54], 0.5);
    }
    if (part === 'head') {
      if (face === 'front' && v === 4) {
        const e = u < 3 ? u : u > 4 ? 7 - u : -1;
        if (e >= 0) return e === 1 ? [255, 214, 255, GLOW] : e === 0 ? [204, 88, 236, GLOW] : [178, 62, 218, GLOW];
      }
      if (face === 'front' && (v === 3 || v === 5) && (u < 3 || u > 4)) c = mul(c, 0.66);
      if (face === 'front' && v === 7) c = mix(c, [44, 22, 56], 0.5);
      if (face === 'bottom') c = mul([52, 22, 66], 0.7 + hash3(u, v, 1, 703) * 0.4);
    } else if (part !== 'body') {
      // Joints a touch lighter, and long clawed ends.
      const y = part.startsWith('arm') ? p[1] - 12 : p[1];
      if (Math.abs(y - 15) < 1.2) c = mix(c, SHEEN, 0.6);
      if (y < 2) c = mul(c, 0.7);
    }
    return shade(c, face, u, v, w, h, 0.1);
  },
};

export function poseEnderman(p: Pose, s: { age: number; pos: number; amt: number; swing: number; angry: boolean; carrying: boolean }): void {
  const w = s.pos * 0.6662, clamp = (v: number) => Math.max(-0.4, Math.min(0.4, v));
  const R = p.get('armR'), L = p.get('armL'), r = p.get('legR'), l = p.get('legL'), head = p.get('head'), jaw = p.get('jaw');
  r.rx = clamp(-Math.cos(w) * 0.7 * s.amt); l.rx = clamp(Math.cos(w) * 0.7 * s.amt);
  R.rx = clamp(Math.cos(w) * 0.5 * s.amt); L.rx = clamp(-Math.cos(w) * 0.5 * s.amt);
  if (s.swing > 0) R.rx += Math.sin(s.swing * Math.PI) * 1.5;
  R.rz = Math.cos(s.age * 0.09) * 0.03 + 0.03; L.rz = -R.rz;
  if (s.carrying) { R.rx = L.rx = 0.5; R.rz = -0.05; L.rz = 0.05; }
  jaw.rx = head.rx; jaw.ry = head.ry;
  if (s.angry) { head.oy = 5; head.rz = Math.sin(s.age * 2.7) * 0.02; }
}
