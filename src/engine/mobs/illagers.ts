import type { ModelDef, PartDef, Pose, RGB, RGBA } from './model';
import { clothPixels, CLOTH_H, CLOTH_W, OUTLAW_BANNER } from '../../inventory/bannerPatterns';
import { CLOTH } from '../craftTiles';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The outlaws: ashen folk with one long brow and a hooked nose. A pillager
 * in boiled leather and a steel-buckled belt; a vindicator in a black coat
 * with a high collar; an evoker in a robe of ink with gold braid. All three
 * keep their arms folded until there is something to do.
 */
export type Outlaw = 'pillager' | 'vindicator' | 'evoker' | 'illusioner';
const SKIN: RGB = [148, 158, 156], HAIR: RGB = [44, 46, 50], GOLD: RGB = [222, 176, 62], STEEL: RGB = [174, 180, 186];
const COAT: Record<Outlaw, [RGB, RGB]> = { pillager: [[98, 74, 54], [62, 46, 36]], vindicator: [[58, 62, 70], [32, 34, 42]], evoker: [[44, 44, 58], [24, 24, 36]], illusioner: [[44, 74, 142], [26, 42, 92]] };
const LEGS: Record<Outlaw, RGB> = { pillager: [74, 82, 86], vindicator: [40, 44, 62], evoker: [36, 34, 42], illusioner: [40, 46, 70] };

/** The banner on a captain's back, on the bones of its bearer: it stands up behind the head. */
export function captainBanner(kind: Outlaw): ModelDef {
  const dye = (c: string): RGB => CLOTH[c] as RGB;
  const cloth = clothPixels(dye(OUTLAW_BANNER.base), OUTLAW_BANNER.patterns.map(([id, c]) => [id, dye(c)] as const));
  return {
    parts: illagerModel(kind).parts.map((p) => ({ ...p, cubes: p.name === 'head' ? [
      { from: [-0.75, 18, 6.2], size: [1.5, 28, 1.5], texels: [2, 28, 2] }, { from: [-7, 45.5, 6.2], size: [14, 1.5, 1.5], texels: [14, 2, 2] }, { from: [-6.5, 20.5, 5.6], size: [13, 25.5, 0.6], texels: [CLOTH_W, CLOTH_H, 1] },
    ] : [] })),
    paint(_part, cube, face, u, v, w, h, p) {
      if (cube < 2) return shade(grain([104, 80, 50], p, 0.16, 71), face, u, v, w, h, 0);
      const x = face === 'back' || face === 'front' ? u : face === 'left' ? CLOTH_W - 1 : 0, i = ((face === 'bottom' ? CLOTH_H - 1 : face === 'top' ? 0 : v) * CLOTH_W + x) * 4;
      return [cloth[i], cloth[i + 1], cloth[i + 2]];
    },
  };
}

const robed = (kind: Outlaw) => kind === 'evoker' || kind === 'illusioner';
export function illagerModel(kind: Outlaw): ModelDef {
  const long = kind === 'pillager' ? 13 : kind === 'vindicator' ? 17 : 21, [A, B] = COAT[kind];
  const parts: PartDef[] = [
    { name: 'body', pivot: [0, 24, 0], cubes: [{ from: [-4, 12, -3], size: [8, 12, 6] }] },
    { name: 'coat', parent: 'body', pivot: [0, 24, 0], cubes: [{ from: [-4, 24 - long, -3], size: [8, long, 6], inflate: 0.5 }] },
    { name: 'head', pivot: [0, 24, 0], cubes: [{ from: [-4, 24, -4], size: [8, 10, 8] }, { from: [-1, 23, -6], size: [2, 4, 2] }, ...(robed(kind) ? [{ from: [-4, 24, -4] as [number, number, number], size: [8, 10, 8] as [number, number, number], inflate: 0.45 }] : [])] },
    { name: 'folded', pivot: [0, 21, 0], rest: [43, 0, 0], cubes: [
      { from: [4, 15, -2], size: [4, 8, 4] }, { from: [-8, 15, -2], size: [4, 8, 4] }, { from: [-4, 15, -2], size: [8, 4, 4] },
    ] },
    { name: 'armR', pivot: [5, 22, 0], cubes: [{ from: [4, 12, -2], size: [4, 12, 4] }] },
    { name: 'armL', pivot: [-5, 22, 0], cubes: [{ from: [-8, 12, -2], size: [4, 12, 4] }] },
    { name: 'legR', pivot: [2, 12, 0], cubes: [{ from: [0, 0, -2], size: [4, 12, 4] }] },
    { name: 'legL', pivot: [-2, 12, 0], cubes: [{ from: [-4, 0, -2], size: [4, 12, 4] }] },
  ];
  const cloth = (p: [number, number, number], seed: number): RGB => {
    const fold = Math.sin(p[0] * 1.7 + p[2] * 1.4 + noise3(p[0], p[1] * 0.3, p[2], 3, seed) * 3) * 0.5 + 0.5;
    return grain(mix(A, B, 0.2 + fold * 0.6), p, 0.1, seed + 1);
  };
  return {
    parts,
    paint(part, cube, face, u, v, w, h, p): RGB | null {
      if (part === 'head') {
        if (cube === 2) {
          // A hood of the robe, open at the face, edged with gold.
          if (face === 'bottom' || (face === 'front' && u > 0 && u < 7 && v > 1)) return null;
          return shade(face === 'front' ? mul(GOLD, 0.9) : cloth(p, 860), face, u, v, w, h, 0.12);
        }
        let c = grain(mix(SKIN, [118, 130, 134], noise3(p[0], p[1], p[2], 2.6, 851) * 0.7), p, 0.06, 852);
        if (cube === 1) return shade(face === 'bottom' ? mul(c, 0.7) : mix(c, [150, 130, 128], 0.22), face, u, v, w, h, 0.12);
        if (face === 'front') {
          const eye = u === 1 || u === 2 || u === 5 || u === 6;
          if (v === 0 && kind !== 'evoker') return mul(HAIR, 1.1);
          if (v === 3 && u > 0 && u < 7) return mul(HAIR, 0.8); // one brow from side to side
          if (v === 4 && eye) return u === 1 || u === 6 ? [222, 226, 222] : kind === 'evoker' ? [38, 104, 92] : [32, 78, 88];
          if (v === 5 && eye) c = mul(c, 0.78);
          if (v === 8 && u >= 2 && u <= 5) return mul(c, 0.55);
          if ((v === 6 || v === 7) && (u === 0 || u === 7)) c = mul(c, 0.86);
          return shade(c, face, u, v, w, h, 0.08);
        }
        const top = face === 'top' || (face !== 'bottom' && v < (face === 'back' ? 6 : 3 + (hash3(u, 0, 7, 853) > 0.5 ? 1 : 0)));
        if (top) return shade(grain(HAIR, p, 0.2, 854), face, u, v, w, h, 0.12);
        if ((face === 'left' || face === 'right') && v >= 4 && v <= 6 && u >= 3 && u <= 4) return mul(c, v === 5 ? 0.72 : 0.88); // ears
        return shade(c, face, u, v, w, h, 0.1);
      }
      if (part.startsWith('leg')) {
        const boot = p[1] < 4;
        return shade(grain(boot ? [48, 38, 34] : LEGS[kind], p, 0.13, 855), face, u, v, w, h, 0.14);
      }
      if (part === 'folded' || part.startsWith('arm')) {
        const hand = part === 'folded' ? cube === 2 && face !== 'top' && Math.abs(p[0]) > 1.2 && Math.abs(p[0]) < 3.6 && face === 'bottom' : p[1] < 14;
        if (hand) return shade(grain(SKIN, p, 0.08, 852), face, u, v, w, h, 0.12);
        const cuff = part !== 'folded' && p[1] < 16;
        if (cuff) return shade(grain(robed(kind) ? GOLD : mul(B, 0.85), p, 0.1, 856), face, u, v, w, h, 0.1);
        if (kind === 'pillager' && part !== 'folded' && p[1] > 21) return shade(grain([124, 98, 70], p, 0.14, 857), face, u, v, w, h, 0.14); // shoulder pads
        return shade(cloth(p, 858), face, u, v, w, h, 0.12);
      }
      // Body and coat: open down the front, with what each fastens it with.
      const low = 24 - long;
      if (part === 'coat') {
        if (face === 'top' || face === 'bottom') return null;
        if (kind === 'pillager' && p[1] < low + 1 + hash3(Math.round(p[0] * 2), 1, Math.round(p[2] * 2), 859) * 1.5) return null;
        const mid = face === 'front' && Math.abs(p[0]) < 1;
        if (kind === 'pillager' && p[1] > 12 && p[1] < 14) return face === 'front' && Math.abs(p[0]) < 1.6 ? grain(STEEL, p, 0.1, 861) : grain([46, 34, 28], p, 0.12, 861);
        if (robed(kind)) {
          // An illusioner's robe is sewn with stars and moons.
          if (kind === 'illusioner' && p[1] > low + 3 && hash3(Math.round(p[0] * 1.5), Math.round(p[1]), Math.round(p[2] * 1.5), 869) > 0.93) return [236, 226, 168];
          if (mid) return grain(mix(GOLD, B, (Math.floor(p[1]) & 1) * 0.35), p, 0.08, 862);
          if (p[1] < low + 1.6) return grain(GOLD, p, 0.12, 862);
        }
        if (kind === 'vindicator') {
          if (mid) return p[1] < 13 ? null : grain([24, 26, 32], p, 0.1, 863);
          if (face === 'front' && Math.abs(p[0]) > 1 && Math.abs(p[0]) < 2 && Math.floor(p[1]) % 3 === 0 && p[1] > 12) return STEEL;
          if (p[1] > 22) return grain(mul(A, 1.25), p, 0.1, 864);
        }
        if (kind === 'pillager' && mid) return p[1] < 12 ? null : grain(mul(B, 0.7), p, 0.1, 865);
        return shade(cloth(p, 866), face, u, v, w, h, 0.12);
      }
      return shade(grain(kind === 'pillager' ? [112, 106, 96] : mul(B, 0.9), p, 0.1, 867), face, u, v, w, h, 0.12);
    },
  };
}

export interface IllagerPose {
  age: number; pos: number; amt: number; id: number; headYaw: number; pitch: number; riding: boolean;
  /** Ready for a fight: the arms unfolded. */
  roused: boolean;
  draw: number; aim: boolean; swing: number;
  /** An evoker at its spell. */
  casting: boolean; party: boolean;
}
export function poseIllager(p: Pose, kind: Outlaw, s: IllagerPose): void {
  const R = p.get('armR'), L = p.get('armL'), w = s.pos * 0.6662;
  p.get('legR').rx = -Math.cos(w) * 1.4 * s.amt * 0.5; p.get('legL').rx = Math.cos(w) * 1.4 * s.amt * 0.5;
  p.get('coat').rx = -Math.abs(Math.sin(w)) * 0.05 * s.amt;
  if (s.riding) { p.get('legR').rx = p.get('legL').rx = 1.41; p.get('legR').ry = -Math.PI / 10; p.get('legL').ry = Math.PI / 10; }
  const free = kind === 'pillager' || kind === 'illusioner' && (s.draw >= 0 || s.aim) || s.roused || s.casting || s.party;
  p.get('folded').scale = free ? 0 : 1;
  R.scale = L.scale = free ? 1 : 0;
  if (!free) { p.get('folded').rx = Math.sin(s.age * 0.067 + s.id) * 0.03; return; }
  R.rx = Math.cos(w) * s.amt; L.rx = -Math.cos(w) * s.amt;
  if (s.casting || s.party) {
    // vanilla IllagerModel, SPELLCASTING: both arms up, the hands weaving.
    const k = Math.cos(s.age * 0.6662) * 0.25;
    R.rx = L.rx = k; R.rz = 2.3561945; L.rz = -2.3561945;
    if (s.party) { R.rz = Math.PI - 0.6 + k; L.rz = -R.rz; }
  } else if (s.draw >= 0) {
    R.ry = 0.8; R.rx = 0.97; L.ry = -(0.4 + 0.45 * s.draw); L.rx = 0.97 + 0.6 * s.draw;
  } else if (s.aim) {
    R.ry = 0.3 + s.headYaw; L.ry = -0.6 + s.headYaw;
    R.rx = Math.PI / 2 - s.pitch - 0.1; L.rx = 1.5 - s.pitch;
  } else if (kind === 'vindicator') {
    // The axe held high, and down it comes.
    const f1 = Math.sin(s.swing * Math.PI), f2 = Math.sin((1 - (1 - s.swing) ** 2) * Math.PI);
    R.ry = 0.157; L.ry = -0.157;
    R.rx = 1.885 - Math.cos(s.age * 0.09) * 0.15 - f1 * 2.2 + f2 * 0.4;
    L.rx = Math.cos(s.age * 0.19) * 0.1 - f1 * 1.2 + f2 * 0.4;
  }
  R.rz += Math.cos(s.age * 0.09) * 0.05 + 0.05; L.rz -= Math.cos(s.age * 0.09) * 0.05 + 0.05;
}

/**
 * A vex: a small cold spirit with moth's wings and a ragged gown that ends
 * in nothing. Charging, it lights up red about the eyes and mouth.
 */
const PALE: RGB = [134, 158, 184], DUSK: RGB = [84, 104, 134];
export function vexModel(charging: boolean): ModelDef {
  return {
    parts: [
      { name: 'body', pivot: [0, 9, 0], cubes: [{ from: [-1.5, 5, -1], size: [3, 4, 2] }, { from: [-1.5, 0.5, -1], size: [3, 5, 2], inflate: 0.2 }] },
      { name: 'head', pivot: [0, 9, 0], cubes: [{ from: [-2.5, 9, -2.5], size: [5, 5, 5] }] },
      { name: 'armR', pivot: [1.75, 8.75, 0], cubes: [{ from: [1.5, 5, -1], size: [2, 4, 2], inflate: -0.1 }] },
      { name: 'armL', pivot: [-1.75, 8.75, 0], cubes: [{ from: [-3.5, 5, -1], size: [2, 4, 2], inflate: -0.1 }] },
      { name: 'wingR', parent: 'body', pivot: [0.5, 8, 1], cubes: [{ from: [0.5, 3.5, 1], size: [8, 6, 0] }] },
      { name: 'wingL', parent: 'body', pivot: [-0.5, 8, 1], cubes: [{ from: [-8.5, 3.5, 1], size: [8, 6, 0] }] },
    ],
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
      const c = grain(mix(PALE, DUSK, noise3(p[0], p[1], p[2], 1.8, 871) * 0.8), p, 0.08, 872);
      if (part.startsWith('wing')) {
        const x = Math.abs(p[0]) - 0.5, edge = 5.6 - x * 0.3 - (x > 6 ? (x - 6) * 1.2 : 0);
        if (p[1] - 3.5 > edge || p[1] < 4 + x * 0.12 + (hash3(Math.floor(x), 3, 1, 873) > 0.6 ? 1 : 0)) return null;
        const vein = Math.floor(x) % 3 === 0 || Math.abs(p[1] - 8 + x * 0.25) < 0.6;
        return vein ? mul(DUSK, 0.85) : mix([198, 214, 228], c, 0.35);
      }
      if (part === 'head' && face === 'front') {
        const eye = v === 2 && (u === 1 || u === 3);
        if (eye) return charging ? [255, 70, 60, 160] : [226, 240, 250, 160];
        if (v === 3 && u >= 1 && u <= 3 && (charging || u === 2)) return charging ? [214, 40, 40, 160] : [48, 58, 78];
        if (v === 1 && (u === 1 || u === 3)) return mul(c, 0.66);
      }
      if (part === 'body' && cube === 1) {
        if (face === 'bottom' || p[1] < 0.8 + hash3(Math.round(p[0] * 2), 1, Math.round(p[2] * 2), 874) * 2.6) return null;
        return shade(mul(c, 0.82), face, u, v, w, h, 0.1);
      }
      if (part.startsWith('arm') && p[1] < 6) return mix(c, charging ? [210, 70, 70] : [220, 232, 240], 0.45);
      return shade(c, face, u, v, w, h, 0.1);
    },
  };
}
export function poseVex(p: Pose, s: { age: number; charging: boolean; tilt: number }): void {
  const f = Math.cos(s.age * 5.5 * Math.PI / 180), wr = p.get('wingR'), wl = p.get('wingL'), R = p.get('armR'), L = p.get('armL'), body = p.get('body');
  wr.ry = 0.47 - Math.cos(s.age * 45.836624 * Math.PI / 180) * 0.28; wl.ry = -wr.ry;
  wr.rz = 0.2; wl.rz = -0.2;
  body.oy = p.get('head').oy = f * 0.4; R.oy = L.oy = f * 0.4;
  if (s.charging) { body.rx = 0; R.rx = 1.35; R.ry = 0.2; L.rx = 0.3; } else {
    body.rx = -0.16 - s.tilt * 0.4;
    R.rx = 0.45 + f * 0.1; L.rx = 0.45 - f * 0.1;
  }
  R.rz = 0.2 + f * 0.06; L.rz = -0.2 - f * 0.06;
}

/** An evoker's fangs: two rows of teeth on a jaw of old bone, that rise, snap and sink again. */
export const FANGS: ModelDef = {
  parts: [
    { name: 'base', pivot: [0, 0, 0], cubes: [{ from: [-5, 0, -5], size: [10, 12, 10] }] },
    { name: 'jawR', pivot: [5, 1, 0], cubes: [{ from: [1, 1, -4], size: [4, 14, 8] }] },
    { name: 'jawL', pivot: [-5, 1, 0], cubes: [{ from: [-5, 1, -4], size: [4, 14, 8] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p): RGB | null {
    const bone: RGB = [208, 200, 178], gum: RGB = [98, 84, 82];
    if (part === 'base') {
      if (face === 'top' || face === 'bottom' || v < 5 + hash3(u, 1, face.length, 881) * 4) return null;
      return shade(grain(gum, p, 0.16, 882), face, u, v, w, h, 0.14);
    }
    // Teeth along the upper edge, long and short by turns.
    if (face === 'top') return null;
    const along = face === 'left' || face === 'right' ? u : u + 2, tooth = along % 2 === 0 ? 0 : 3;
    if (v < tooth) return null;
    return shade(grain(v < 7 ? mix(bone, [240, 236, 220], 0.4) : mix(bone, gum, Math.min(1, (v - 6) / 6)), p, 0.1, 883), face, u, v, w, h, 0.12);
  },
};
/** `k`: 0 as they come up to 1 when they are gone (vanilla EvokerFangsModel). */
export function poseFangs(p: Pose, k: number): void {
  const open = k < 0.36 ? 1 - (k / 0.36) ** 3 : 0, up = Math.min(1, k * 6), sink = k > 0.75 ? (k - 0.75) * 4 : 0, y = -14 * (1 - up) - 15 * sink;
  p.get('base').oy = p.get('jawR').oy = p.get('jawL').oy = y;
  p.get('jawR').rz = -open * 1.1; p.get('jawL').rz = open * 1.1;
}
