import type { Face, ModelDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The hoglin (vanilla HoglinModel): a boar the size of a cow, its long head
 * hung low and flat between two upright tusks, a stiff mane along its back.
 * The zoglin is one that has died of the world above and got up again:
 * green, its ribs and half its skull showing.
 */
const HIDE: RGB = [196, 116, 82], HIDE_DARK: RGB = [150, 80, 58], MANE: RGB = [112, 84, 66], MANE_TIP: RGB = [186, 150, 108];
const ROT: RGB = [214, 126, 116], GREEN: RGB = [118, 142, 78], BONE: RGB = [220, 210, 182], TUSK: RGB = [236, 224, 186];

export function hoglinModel(dead: boolean): ModelDef {
  const skin = (p: [number, number, number], seed: number): RGB => {
    const n = noise3(p[0], p[1], p[2], 3.4, seed);
    if (!dead) return grain(mix(HIDE, HIDE_DARK, Math.max(0, Math.min(1, n * 1.1 + (17 - p[1]) * 0.03))), p, 0.12, seed + 1);
    return n > 0.5 ? grain(mix(GREEN, mul(GREEN, 0.66), n * 1.4 - 0.7), p, 0.16, seed + 2) : grain(mix(ROT, mul(ROT, 0.72), n * 1.4), p, 0.12, seed + 3);
  };
  return {
    parts: [
      { name: 'body', pivot: [0, 17, 0], cubes: [{ from: [-8, 10, -13], size: [16, 14, 26] }] },
      { name: 'mane', parent: 'body', pivot: [0, 24, -6], cubes: [{ from: [-0.01, 19, -16], size: [0.02, 10, 19] }] },
      { name: 'head', pivot: [0, 22, -12], rest: [-50, 0, 0], cubes: [{ from: [-7, 19, -31], size: [14, 6, 19] }] },
      { name: 'earR', parent: 'head', pivot: [6, 24, -14], rest: [0, 0, -40], cubes: [{ from: [6, 23, -16], size: [6, 1, 4] }] },
      { name: 'earL', parent: 'head', pivot: [-6, 24, -14], rest: [0, 0, 40], cubes: [{ from: [-12, 23, -16], size: [6, 1, 4] }] },
      { name: 'tusks', parent: 'head', pivot: [0, 20, -24], cubes: [{ from: [6, 20, -25], size: [2, 11, 2] }, { from: [-8, 20, -25], size: [2, 11, 2] }] },
      { name: 'legFR', pivot: [4, 14, -8.5], cubes: [{ from: [1, 0, -11.5], size: [6, 14, 6] }] },
      { name: 'legFL', pivot: [-4, 14, -8.5], cubes: [{ from: [-7, 0, -11.5], size: [6, 14, 6] }] },
      { name: 'legBR', pivot: [5, 11, 10], cubes: [{ from: [2.5, 0, 7.5], size: [5, 11, 5] }] },
      { name: 'legBL', pivot: [-5, 11, 10], cubes: [{ from: [-7.5, 0, 7.5], size: [5, 11, 5] }] },
    ],
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
      if (part === 'mane') {
        // Bristles of uneven length, longest over the shoulders.
        if (face !== 'left' && face !== 'right') return null;
        const strand = hash3(Math.round(p[2] * 2), 4, 0, 831), top = 25.4 + Math.sin(Math.max(0, (p[2] + 16) / 19) * Math.PI) * 2.4 + strand * 1.6;
        if (p[1] > top || (dead && strand > 0.72)) return null;
        const c = mix(MANE, MANE_TIP, Math.max(0, (p[1] - 24) / 5));
        return grain(dead ? mix(c, GREEN, 0.4) : c, p, 0.2, 832);
      }
      if (part === 'tusks') return shade(grain(mix(TUSK, [168, 140, 98], Math.max(0, (24 - p[1]) / 5)), p, 0.1, 833), face, u, v, w, h, 0);
      if (part.startsWith('ear')) return hash3(Math.round(p[0]), 2, Math.round(p[2]), 834) > (dead ? 0.7 : 0.93) ? null : shade(face === 'bottom' ? mix(skin(p, 835), [126, 62, 58], 0.5) : skin(p, 835), face, u, v, w, h, 0.1);
      if (part === 'head') return head(face, u, v, w, h, p);
      let c = skin(p, 836);
      if (part === 'body') {
        if (dead && (face === 'left' ? p[2] > -4 && p[2] < 8 : face === 'right' ? p[2] > 2 && p[2] < 9 : false) && p[1] > 13 && p[1] < 21) {
          const rib = Math.floor(p[2] + 40) % 3 !== 0;
          return rib ? shade(grain(BONE, p, 0.12, 837), face, u, v, w, h, 0.2) : [64, 28, 32];
        }
        // Coarse dark hair over the back, thinning down the sides.
        const strand = hash3(Math.round(p[0] * 2), 1, Math.round(p[2] * 2), 838);
        if (p[1] > 21.4 - strand * 3.4 && (face !== 'front')) c = grain(mix(MANE, c, dead ? 0.55 : 0.25), p, 0.18, 839);
        if (p[1] < 12) c = mix(c, [222, 164, 128], dead ? 0 : 0.3);
        void cube;
        return shade(c, face, u, v, w, h, 0.2);
      }
      if (p[1] < 2.2) c = grain([62, 48, 44], p, 0.14, 840);
      else if (p[1] < 4.5 + hash3(Math.round(p[0] * 2), 3, Math.round(p[2] * 2), 841) * 2) c = mul(c, 0.8);
      return shade(c, face, u, v, w, h, 0.18);
    },
  };

  function head(face: Face, u: number, v: number, w: number, h: number, p: [number, number, number]): RGB | RGBA {
    let c = skin(p, 842);
    const snout = p[2] < -27;
    // Half of a zoglin's skull is bare.
    if (dead && p[0] < -1 + noise3(p[2], 1, p[1], 3, 843) * 2 && face !== 'bottom' && p[2] > -28) c = grain(mix(BONE, mul(BONE, 0.76), noise3(p[0], p[1], p[2], 2, 844)), p, 0.1, 845);
    if (snout) c = mix(c, dead ? [150, 96, 92] : [226, 158, 130], 0.55);
    if (face === 'front') { if ((v === 2 || v === 3) && ((u >= 3 && u <= 4) || (u >= 9 && u <= 10))) return [64, 32, 32]; if (v === 5) c = mul(c, 0.7); }
    if (face === 'top') {
      // Seen from ahead, for it carries its head low: brows, eyes at the edges, bristles between the ears.
      const z = p[2], out = Math.abs(p[0]);
      if (z > -20.6 && z < -18.4 && out > 5) return dead && p[0] < 0 ? [30, 18, 20] : z < -19.5 ? [38, 24, 24] : [236, 230, 214];
      if (z > -18.4 && z < -17.2 && out > 4.4) c = mul(c, 0.62);
      if (z > -16.5 && out < 3.4 + hash3(Math.round(p[0] * 2), 6, 0, 846)) c = grain(MANE, p, 0.2, 847);
      if (Math.abs(z + 23.5) < 0.6 && out < 4) c = mul(c, 0.84);
    } else if (face === 'left' || face === 'right') {
      if (p[2] > -20.6 && p[2] < -18.4 && p[1] > 23) return dead && face === 'left' ? [30, 18, 20] : p[2] < -19.5 ? [38, 24, 24] : [236, 230, 214];
      if (p[1] < 21 && p[1] > 20 && p[2] < -18) c = mul(c, 0.58); // the line of the mouth
    }
    return shade(c, face, u, v, w, h, 0.14);
  }
}

/** vanilla HoglinModel.setupAnim: `butt` runs from 1 to 0 as the head is thrown up. */
export function poseHoglin(p: Pose, s: { age: number; pos: number; amt: number; butt: number; headYaw: number; id: number }): void {
  const w = s.pos * 0.6662, head = p.get('head');
  p.get('legFR').rx = Math.cos(w) * 1.2 * s.amt; p.get('legFL').rx = -Math.cos(w) * 1.2 * s.amt;
  p.get('legBR').rx = -Math.cos(w) * 1.2 * s.amt; p.get('legBL').rx = Math.cos(w) * 1.2 * s.amt;
  // From 50 degrees down to 20 up and back within half a second.
  const up = s.butt > 0 ? 1 - Math.abs(10 - 20 * s.butt) / 10 : 0;
  head.rx = up * (0.87266463 + 0.34906584); head.ry = s.headYaw;
  const twitch = (s.age + s.id * 31) % 130, t = twitch < 7 ? Math.sin(twitch / 7 * Math.PI * 2) * 0.25 : 0;
  p.get('earR').rz = s.amt * Math.sin(s.pos) + t; p.get('earL').rz = s.amt * Math.sin(s.pos) - t;
  p.get('mane').rz = Math.sin(s.pos * 0.6662) * 0.08 * s.amt;
}
