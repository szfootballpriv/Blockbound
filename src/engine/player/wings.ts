import { grain, mix, mul, noise3, shade } from '../mobs/animals';
import type { ModelDef, Pose, RGB } from '../mobs/model';

/**
 * Elytra on somebody's back: two long wings that hang from the shoulders and
 * open to the sides (vanilla ElytraModel and ElytraAnimationState).
 */
const BONE: RGB = [94, 94, 122], SKIN: RGB = [146, 146, 174], LIGHT: RGB = [196, 196, 220], DARK: RGB = [66, 64, 90];

/** How far in from its outer edge a wing goes at so many pixels from the top, of 10 across: cut to a point at the bottom, and hollowed on the inside. */
const inner = (v: number): number => (v < 3 ? 9 : v < 12 ? 10 : 10 - (v - 12) * 0.8);
const outer = (v: number): number => (v < 2 ? 2 - v : v > 15 ? (v - 15) * 0.7 : 0);

export const WINGS: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 24, 0], cubes: [] },
    { name: 'wingR', parent: 'body', pivot: [5, 24, 2], cubes: [{ from: [-5, 4, 2], size: [10, 20, 2], inflate: 0.5 }] },
    { name: 'wingL', parent: 'body', pivot: [-5, 24, 2], cubes: [{ from: [-5, 4, 2], size: [10, 20, 2], inflate: 0.5 }] },
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    const out = part === 'wingR' ? 5 - p[0] : 5 + p[0], y = 24 - p[1]; // from the outer edge in, and from the top down
    if (out < outer(y) || out > inner(y)) return null;
    if (face === 'top' || face === 'bottom') return shade(BONE, face, u, v, w, h, 0);
    if (face === 'left' || face === 'right') return mul(BONE, 0.85);
    // Struts fan out from the shoulder, with skin stretched between them, lighter towards the tips.
    const angle = Math.atan2(out + 0.5, y + 2), strut = [0.03, 0.2, 0.4, 0.66].some((a) => Math.abs(angle - a) * (y + 3) < 0.55), rim = out < outer(y) + 1 || out > inner(y) - 1 || y > 18.4;
    let c = mix(SKIN, LIGHT, Math.min(1, y / 22) * 0.7 * noise3(p[0], p[1], p[2], 5, 211));
    if (strut) c = mix(BONE, LIGHT, 0.18);
    if (rim) c = y > 14 ? DARK : BONE;
    if (y < 2.5) c = mix(BONE, LIGHT, 0.3);
    return shade(grain(c, p, 0.07, 212), face, u, v, w, h, 0.05);
  },
};

export interface WingAngles { x: number; y: number; z: number }
export const FOLDED: WingAngles = { x: Math.PI / 12, y: 0, z: Math.PI / 12 };

/** Where the wings go: folded, half open with a bent back, or out, the closer in the steeper they fall. `v`: the way they fly, or null. */
export function wingsFor(v: { x: number; y: number; z: number } | null, crouching: boolean): WingAngles {
  if (v) {
    const d = Math.hypot(v.x, v.y, v.z), open = v.y < 0 && d > 1e-6 ? 1 - (-v.y / d) ** 1.5 : 1;
    return { x: Math.PI / 12 + open * (Math.PI / 9 - Math.PI / 12), y: 0, z: Math.PI / 12 + open * (Math.PI / 2 - Math.PI / 12) };
  }
  return crouching ? { x: Math.PI * 2 / 9, y: Math.PI / 36, z: Math.PI / 4 } : FOLDED;
}
/** Each tick three tenths of the way there. */
export function fold(at: WingAngles, to: WingAngles): WingAngles { return { x: at.x + (to.x - at.x) * 0.3, y: at.y + (to.y - at.y) * 0.3, z: at.z + (to.z - at.z) * 0.3 }; }

/** Put them on a body in its pose. */
export function poseWings(pose: Pose, body: Pose, a: WingAngles, crouching: boolean): void {
  pose.reset();
  Object.assign(pose.get('body'), body.get('body'));
  for (const [name, side] of [['wingR', 1], ['wingL', -1]] as const) {
    const e = pose.get(name);
    e.rx = -a.x; e.ry = -a.y * side; e.rz = a.z * side; e.oy = crouching ? -1 : 0;
  }
}
