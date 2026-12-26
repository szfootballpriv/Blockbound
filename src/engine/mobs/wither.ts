import { GLOW, type ModelDef, type Pose, type RGB, type RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The Wither, on vanilla's measures: a yoke of shoulders, a spine with three
 * ribs, a tail that swings after it, and three heads. Its bones are burnt
 * black, cracked, with the pale of the old bone in the cracks; while it
 * gathers strength they shine blue.
 */
const CHAR: RGB = [38, 36, 38], SOOT: RGB = [20, 19, 22], ASH: RGB = [84, 80, 80], OLD: RGB = [150, 142, 130];
const ICE: RGB = [120, 178, 236], WHITE: RGB = [226, 244, 255], DEEP: RGB = [52, 92, 168];

function bone(p: [number, number, number], blue: boolean): RGB {
  const n = noise3(p[0], p[1], p[2], 2.6, 1301), crack = Math.abs(Math.sin(p[0] * 1.1 + p[1] * 0.9 + noise3(p[0], p[1], p[2], 1.9, 1302) * 6) + Math.cos(p[2] * 1.2 - p[1] * 0.5));
  if (blue) return grain(crack < 0.16 ? WHITE : mix(ICE, DEEP, n * 0.8), p, 0.06, 1303);
  let c = mix(CHAR, SOOT, Math.max(0, n - 0.4) * 1.6);
  if (n < 0.3) c = mix(c, ASH, 0.5);
  if (crack < 0.13) c = mix(c, OLD, 0.55);
  return grain(c, p, 0.1, 1304);
}

/** Its faces: the great one eight pixels wide, the small ones six. */
const GREAT = ['........', '.######.', '##....##', '#ee..ee#', '#ke..ek#', '...nn...', '.t.tt.t.', '#t#tt#t#'];
const SMALL = ['......', '#....#', 'ee..ee', 'ke..ek', '..nn..', 't#tt#t'];

export function witherModel(blue: boolean): ModelDef {
  return {
    parts: [
      { name: 'shoulders', pivot: [0, 18.6, 1], cubes: [{ from: [-10, 17.1, -0.5], size: [20, 3, 3] }] },
      { name: 'ribs', pivot: [0, 17.1, -0.5], cubes: [
        { from: [-1.5, 7.1, -0.5], size: [3, 10, 3] },
        { from: [-5.5, 13.6, 0], size: [11, 2, 2] }, { from: [-5.5, 11.1, 0], size: [11, 2, 2] }, { from: [-5.5, 8.6, 0], size: [11, 2, 2] },
      ] },
      { name: 'tail', parent: 'ribs', pivot: [0, 7.1, -0.5], cubes: [{ from: [-1.5, 1.1, -0.5], size: [3, 6, 3] }] },
      { name: 'head', pivot: [0, 24, 0], cubes: [{ from: [-4, 20, -4], size: [8, 8, 8] }] },
      { name: 'headR', pivot: [9, 21, -1], cubes: [{ from: [6, 18, -4], size: [6, 6, 6] }] },
      { name: 'headL', pivot: [-9, 21, -1], cubes: [{ from: [-12, 18, -4], size: [6, 6, 6] }] },
    ],
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA {
      const c = bone(p, blue);
      if (part.startsWith('head') && face === 'front') {
        const k = (part === 'head' ? GREAT : SMALL)[v]?.[u];
        if (k === 'e') return blue ? [...WHITE, GLOW] : [10, 9, 12];
        if (k === 'k') return [...(blue ? WHITE : [236, 240, 246] as RGB), GLOW]; // a spark deep in the socket
        if (k === 'n') return blue ? DEEP : [8, 8, 10];
        if (k === 't') return blue ? WHITE : v === h - 1 ? [196, 188, 172] : mix(c, OLD, 0.35); // teeth
        if (k === '#') return mul(c, blue ? 0.9 : 1.5);
      }
      if (part === 'ribs' && cube > 0 && (face === 'left' || face === 'right')) return mul(c, 0.6);
      if ((part === 'ribs' && cube === 0) || part === 'tail') { if (Math.floor(p[1]) % 3 === 0) return shade(mul(c, 0.55), face, u, v, w, h, 0.1); } // vertebrae
      if (!blue && hash3(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]), 1306) > 0.985) return mix(c, OLD, 0.7);
      return shade(c, face, u, v, w, h, 0.16);
    },
  };
}
export const WITHER = witherModel(false);
/** What turns arrows away once it is at half its health: a cold blue light that runs over it. */
export const WITHER_ARMOUR: ModelDef = {
  parts: WITHER.parts.map((q) => ({ ...q, cubes: q.cubes.map((c) => ({ ...c, inflate: 0.5 })) })),
  paint(_part, _cube, face, u, v, _w, _h, p): RGBA {
    const n = Math.abs(Math.sin(p[0] * 0.8 + p[1] * 0.6 + noise3(p[0], p[1], p[2], 2, 1307) * 7) + Math.cos(p[2] * 0.8 - p[1] * 0.4));
    if (n < 0.24) return [226, 246, 255, 225];
    if (n < 0.55) return [136, 190, 255, 130];
    return hash3(u, v, face.length, 1308) > 0.88 ? [180, 220, 255, 110] : [74, 118, 230, 46];
  },
};

const step = (from: number, to: number, most: number): number => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, d));
};
/** How its two smaller heads turn after whom they look at, and how far it has got with gathering strength. */
export class WitherLook {
  private readonly yaw = [0, 0];
  private readonly pitch = [0, 0];
  private readonly was = [0, 0, 0, 0];
  charge = 0;
  private told: number | undefined = undefined;
  /** One tick. `at`: where each looks (null: straight on). */
  tick(x: number, y: number, z: number, body: number, at: readonly (readonly [number, number, number] | null)[], told: number | undefined): void {
    for (const i of [0, 1]) {
      this.was[i] = this.yaw[i]; this.was[i + 2] = this.pitch[i];
      const s = i ? -1.3 : 1.3, t = at[i];
      let yaw = body, pitch = 0;
      if (t) {
        const dx = t[0] - (x + Math.cos(body) * s), dy = t[1] - (y + 2.2), dz = t[2] - (z - Math.sin(body) * s);
        yaw = Math.atan2(-dx, -dz); pitch = Math.atan2(dy, Math.hypot(dx, dz));
      }
      // vanilla: ten degrees a tick to the side, forty up and down.
      this.yaw[i] = step(this.yaw[i], yaw, 0.1745);
      this.pitch[i] += Math.max(-0.698, Math.min(0.698, pitch - this.pitch[i]));
    }
    if (told !== this.told) { this.told = told; this.charge = told ?? 0; } else if (this.charge > 0) this.charge--;
  }
  head(i: 0 | 1, a: number): [number, number] {
    const d = this.yaw[i] - this.was[i];
    return [this.was[i] + Math.atan2(Math.sin(d), Math.cos(d)) * a, this.was[i + 2] + (this.pitch[i] - this.was[i + 2]) * a];
  }
}

export interface WitherMood { age: number; headYaw: number; pitch: number; body: number; look: WitherLook; a: number }
/** vanilla WitherBossModel.setupAnim. */
export function poseWither(p: Pose, m: WitherMood): void {
  const f = Math.cos(m.age * 0.1), ribs = (0.065 + 0.05 * f) * Math.PI, tail = (0.265 + 0.1 * f) * Math.PI;
  p.get('ribs').rx = -ribs;
  p.get('tail').rx = -(tail - ribs);
  p.get('head').ry = m.headYaw; p.get('head').rx = -m.pitch;
  for (const i of [0, 1] as const) {
    const [yaw, up] = m.look.head(i, m.a), h = p.get(i ? 'headL' : 'headR');
    h.ry = Math.max(-2.2, Math.min(2.2, Math.atan2(Math.sin(yaw - m.body), Math.cos(yaw - m.body))));
    h.rx = up;
  }
}
