import type { Stand, Turns } from '../../mobs/props';
import { STAND_POSE } from '../../mobs/props';
import type { ModelDef, Pose, RGB } from './model';

/**
 * An armor stand (vanilla ArmorStandModel): sticks with a plate under them.
 * Its first six parts come in the order of a person's, so that armor made
 * for one sits on it. Its head hangs a pixel lower than a person's, and what
 * it wears on the legs a pixel higher.
 */
export const armorStandModel = (arms: boolean, plate: boolean): ModelDef => ({
  parts: [
    { name: 'head', pivot: [0, 24, 0], cubes: [{ from: [-1, 24, -1], size: [2, 7, 2] }] },
    { name: 'body', pivot: [0, 24, 0], cubes: [{ from: [-6, 21, -1.5], size: [12, 3, 3] }, { from: [1, 14, -1], size: [2, 7, 2] }, { from: [-3, 14, -1], size: [2, 7, 2] }, { from: [-4, 12, -1], size: [8, 2, 2] }] },
    { name: 'armR', pivot: [5, 22, 0], cubes: arms ? [{ from: [5, 12, -1], size: [2, 12, 2] }] : [] },
    { name: 'armL', pivot: [-5, 22, 0], cubes: arms ? [{ from: [-7, 12, -1], size: [2, 12, 2] }] : [] },
    { name: 'legR', pivot: [1.9, 12, 0], cubes: [{ from: [0.9, 0, -1], size: [2, 11, 2] }] },
    { name: 'legL', pivot: [-1.9, 12, 0], cubes: [{ from: [-2.9, 0, -1], size: [2, 11, 2] }] },
    { name: 'plate', pivot: [0, 0, 0], cubes: plate ? [{ from: [-6, 0, -6], size: [12, 1, 12] }] : [] },
  ],
  paint: (part, cube, face, u, v, w, h, p): RGB => {
    const noise = (a: number, b: number) => { const n = Math.sin(a * 127.1 + b * 311.7 + cube * 74.7 + part.length * 13.1) * 43758.5453; return n - Math.floor(n); };
    if (part === 'plate') {
      const rim = u < 1 || v < 1 || u > w - 1 || v > h - 1, k = (rim ? 0.86 : 1) * (0.96 + noise(Math.floor(p[0]), Math.floor(p[2])) * 0.06) * (face === 'top' ? 1 : 0.9);
      return [166 * k, 166 * k, 167 * k];
    }
    // Along the grain: long streaks, a knot here and there, darker where the saw went through.
    const along = part === 'body' && (cube === 0 || cube === 3) ? p[0] : p[1], over = face === 'front' || face === 'back' ? (along === p[0] ? p[1] : p[0]) : p[2];
    const streak = noise(Math.floor(over * 1.01) + (face === 'left' || face === 'right' ? 9 : 0), Math.floor(along / 4)), end = part !== 'body' && (face === 'top' || face === 'bottom');
    const k = (end ? 0.72 : 0.84 + streak * 0.2) * (noise(Math.floor(along) + 3, Math.floor(over)) > 0.93 ? 0.78 : 1);
    return [176 * k, 142 * k, 90 * k];
  },
});

const DEG = Math.PI / 180;
/** Turn its parts as it was told to (vanilla turns in a room that stands on its head: about x and y the other way). */
export function poseStand(p: Pose, stand: Stand | undefined, yaw: number): void {
  const turn = (name: string, t: Turns) => { const e = p.get(name); e.rx = -t[0] * DEG; e.ry = -t[1] * DEG; e.rz = t[2] * DEG; return e; };
  const of = (k: keyof typeof STAND_POSE): Turns => stand?.pose?.[k] ?? STAND_POSE[k], small = !!stand?.small, head = turn('head', of('Head'));
  // (vanilla BabyModelTransform: on a small one the head is three quarters as big, not half.)
  head.oy = small ? -1.5 : -1; head.scale = small ? 1.5 : 1;
  turn('body', of('Body')); turn('armR', of('RightArm')); turn('armL', of('LeftArm'));
  turn('legR', of('RightLeg')).oy = 1; turn('legL', of('LeftLeg')).oy = 1;
  // The plate lies as the blocks do, however the rest of it is turned.
  p.get('plate').ry = -yaw;
}
