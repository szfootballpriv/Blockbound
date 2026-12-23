import { GLOW, type ModelDef, type Pose, type RGB } from './model';
import { grain, mix, mul, noise3, shade } from './animals';

/**
 * The phantom (vanilla PhantomModel): a flat blue-grey body, a broad head
 * with burning green eyes, wide wings in two parts and a tail that thins to
 * a point; its bones show through a skin as thin as paper.
 */
const SKIN: RGB = [70, 84, 134], DEEP: RGB = [44, 52, 92], PALE: RGB = [112, 128, 170], BONE: RGB = [186, 190, 176], RAW: RGB = [94, 70, 104];

export const PHANTOM: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 3, 3], cubes: [{ from: [-3, 2, -5], size: [5, 3, 9] }] },
    { name: 'tail', parent: 'body', pivot: [0, 5, 4], cubes: [{ from: [-2, 3, 4], size: [3, 2, 6] }] },
    { name: 'tip', parent: 'tail', pivot: [0, 4.5, 10], cubes: [{ from: [-1, 3.5, 10], size: [1, 1, 6] }] },
    { name: 'wingL', parent: 'body', pivot: [2, 5, -5], cubes: [{ from: [2, 3, -5], size: [6, 2, 9] }] },
    { name: 'endL', parent: 'wingL', pivot: [8, 5, -5], cubes: [{ from: [8, 4, -5], size: [13, 1, 9] }] },
    { name: 'wingR', parent: 'body', pivot: [-3, 5, -5], cubes: [{ from: [-9, 3, -5], size: [6, 2, 9] }] },
    { name: 'endR', parent: 'wingR', pivot: [-9, 5, -5], cubes: [{ from: [-22, 4, -5], size: [13, 1, 9] }] },
    { name: 'head', parent: 'body', pivot: [0, 2, -4], cubes: [{ from: [-4, 1, -9], size: [7, 3, 5] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1], p[2], 2.6, 911), cx = Math.abs(p[0] + 0.5), z = p[2] + 5;
    let c = mix(SKIN, DEEP, n * 0.7);
    if (part === 'head') {
      if (face === 'front') {
        if (v === 1 && (u <= 1 || u >= w - 2)) return [150, 255, 60, GLOW];
        if (v === 0 && (u <= 1 || u >= w - 2)) return mul(DEEP, 0.7);
        if (v === 2) return u % 2 ? BONE : [30, 24, 40];
      }
      if (face === 'top') c = Math.abs(u - 3) < 1 ? mix(PALE, BONE, 0.4) : mix(c, PALE, 0.25);
      if ((face === 'left' || face === 'right') && v === 2) c = mix(c, BONE, 0.45);
      return shade(grain(c, p, 0.08, 912), face, u, v, w, h, 0.12);
    }
    if (part.startsWith('wing') || part.startsWith('end')) {
      // The long bone along the front, fingers back from it, skin worn ragged at the hem.
      const out = Math.max(0, cx - 2.5), hem = part.startsWith('end') ? 8.6 - ((out * 0.62) % 2.4) - Math.max(0, out - 13) * 0.55 : 9;
      if (z > hem && part.startsWith('end')) return null;
      const finger = Math.abs(((out - z * 0.32 + 40) % 4.6) - 2.3) < 0.5;
      c = z < 1.2 ? mix(BONE, PALE, 0.25) : finger ? mix(PALE, BONE, 0.35) : face === 'bottom' ? mix(RAW, DEEP, 0.3 + n * 0.4) : mix(SKIN, DEEP, 0.25 + n * 0.6);
      if (!finger && z > hem - 1.4) c = mul(c, 0.82);
      return grain(c, p, 0.08, 913);
    }
    // Back and tail: a ridge of vertebrae; ribs along the sides and under it.
    if (face === 'top' && cx < 1) c = Math.floor(z) % 2 ? BONE : mix(PALE, SKIN, 0.4);
    else if (part === 'body' && Math.floor(z) % 2 === 0 && face !== 'front' && face !== 'back') c = mix(c, BONE, face === 'bottom' ? 0.62 : 0.4);
    else if (part === 'body' && face === 'bottom') c = RAW;
    return shade(grain(c, p, 0.08, 914), face, u, v, w, h, 0.12);
  },
};

/** vanilla PhantomModel.setupAnim: the wings beat every two and a half seconds, the tail follows. */
export function posePhantom(p: Pose, age: number, id: number): void {
  const f = (id * 3 + age) * 7.448451 * Math.PI / 180, wing = Math.cos(f) * 16 * Math.PI / 180, tail = (5 + Math.cos(f * 2) * 5) * Math.PI / 180;
  p.get('body').rx = 0.1;
  const head = p.get('head'); head.rx = -0.2; head.ry = 0;
  p.get('wingL').rz = p.get('endL').rz = -wing;
  p.get('wingR').rz = p.get('endR').rz = wing;
  p.get('tail').rx = p.get('tip').rx = tail;
}
