import type { CubeDef, ModelDef, PartDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { AxolotlVariant } from '../../mobs/defs';

/**
 * The turtle and the axolotl. The boxes and movements follow the vanilla
 * models; the paint is original.
 */

type V3 = [number, number, number];
/** A part given as in vanilla's model code: pivot, then boxes by offset and size, y down and the right side at -x. */
const part = (name: string, [px, py, pz]: V3, cubes: [V3, V3][], o: Partial<PartDef> = {}): PartDef => ({
  name, pivot: [-px, 24 - py, pz],
  cubes: cubes.map(([[bx, by, bz], [w, h, d]]): CubeDef => ({ from: [-(px + bx) - w, 24 - (py + by + h), pz + bz], size: [w, h, d] })), ...o,
});
/** Turn a part by vanilla angles (its y axis points down). */
function turn(p: Pose, name: string, x: number, y: number, z: number): void { const e = p.get(name); e.rx = -x; e.ry = -y; e.rz = z; }

// --- Turtle ---------------------------------------------------------------------------

export const TURTLE: ModelDef = {
  parts: [
    part('body', [0, 11, -10], [[[-9.5, 4, 3], [19, 6, 20]], [[-5.5, 10, 3], [11, 3, 18]]]),
    part('head', [0, 19, -10], [[[-3, -1, -3], [6, 5, 6]]]),
    part('eggs', [0, 11, -10], [[[-4.5, 13, 3], [9, 1, 18]]]),
    part('backR', [-3.5, 22, 11], [[[-2, 0, 0], [4, 1, 10]]]),
    part('backL', [3.5, 22, 11], [[[-2, 0, 0], [4, 1, 10]]]),
    part('frontR', [-5, 21, -4], [[[-13, 0, -2], [13, 1, 5]]]),
    part('frontL', [5, 21, -4], [[[0, 0, -2], [13, 1, 5]]]),
  ],
  paint(name, cube, face, u, v, w, h, p) {
    const skin: RGB = [98, 158, 76], deep: RGB = [58, 108, 54], pale: RGB = [196, 214, 142], belly: RGB = [226, 212, 150];
    if (name === 'body' && cube === 0) return shell(face, p, u, v, w, h);
    if (name === 'body' || name === 'eggs') {
      // The plastron: broad pale plates either side of a middle seam.
      const seam = Math.abs(p[0]) < 0.6 || Math.abs(((p[2] + 7) % 4.5) - 2.2) < 0.45;
      return grain(shade(seam && face === 'bottom' ? [182, 160, 100] : name === 'eggs' ? [238, 226, 176] : belly, face, u, v, w, h, 0.06), p, 0.05);
    }
    if (name === 'head') {
      const side = face === 'left' || face === 'right';
      if (side && v === 1 && p[2] < -10.4 && p[2] > -12) return [14, 16, 14];
      if (side && v === 0 && p[2] < -10.4 && p[2] > -12) return [44, 78, 40];
      if (face === 'front') {
        if (v >= 3) return grain(v === 3 ? [150, 148, 96] : [120, 122, 78], p, 0.05); // the beak
        return grain(mix(skin, deep, u === 0 || u === w - 1 ? 0.4 : 0.1), p, 0.06);
      }
      if (face === 'bottom' || (side && v === 4)) return grain(pale, p, 0.05);
      // Dark plates on top of the head, fine pale lines between them.
      const plate = hash3(p[0] * 0.5, 0, p[2] * 0.5, 41) > 0.35;
      return grain(shade(face === 'top' || v === 0 ? (plate ? deep : mix(skin, pale, 0.3)) : v === 3 ? mix(skin, pale, 0.45) : skin, face, u, v, w, h, 0.08), p, 0.07);
    }
    // Flippers: rounded at the end, scaly, with a pale trailing edge.
    const front = name.startsWith('front'), x = Math.abs(p[0]) - (front ? 5 : 0), z = p[2];
    if (face === 'top' || face === 'bottom') {
      if (front && ((x > 11.6 && z < -5) || (x > 9.5 && z > 0) || (x > 12.2 && z > -2))) return null;
      if (!front && z > 20 && Math.abs(Math.abs(p[0]) - 3.5) > 1) return null;
    } else if (front && x > 12) return null;
    if (face === 'bottom') return grain(mix(pale, skin, 0.35), p, 0.05);
    const spot = noise3(p[0], p[1], p[2], 1.5, 43) > 0.56;
    return grain(front ? (z > 0 ? mix(skin, pale, 0.45) : spot ? deep : mix(skin, deep, z < -5 ? 0.35 : 0)) : spot ? deep : skin, p, 0.08);
  },
};

/** The shell: three plates along the spine, more down each side, and a ring of small ones around the rim. */
function shell(face: string, p: V3, u: number, v: number, w: number, h: number): RGB {
  const seam: RGB = [30, 50, 28], base: RGB = [72, 106, 48], lit: RGB = [124, 152, 72], brown: RGB = [104, 96, 50];
  const x = Math.abs(p[0]), z = p[2] + 7; // 0 to 20 from front to back
  if (face !== 'top') {
    if (face === 'bottom') return grain([186, 172, 112], p, 0.05);
    const a = face === 'front' || face === 'back' ? p[0] + 9.5 : z;
    if (v === 0) return grain(mix(base, lit, 0.35), p, 0.06);
    if (v === h - 1) return grain(mul(seam, 1.1), p, 0.06);
    return grain(a % 3.2 < 0.8 ? seam : mix(base, brown, v / h * 0.7), p, 0.08);
  }
  void u; void w;
  if (x > 7.6 || z < 1.6 || z > 18.4) {
    const a = x > 7.6 ? z : p[0] + 9.5;
    return grain(a % 3.2 < 0.8 ? seam : mix(base, lit, 0.55), p, 0.07);
  }
  // Distance from the seams of the plate this spot is on, 0 on a seam to 1 in its middle.
  const cell = 5.6, along = x < 3 ? (z - 1.6) / cell : (z - 1.6) / cell + 0.5, f = along - Math.floor(along);
  const edge = 2.7 + Math.abs(f - 0.5) * (x < 3 ? -1.2 : 1.2) + 0.3;
  const d = Math.min(Math.min(f, 1 - f) * cell, Math.abs(x - edge), x > 3 ? 7.6 - x : 9);
  if (d < 0.55) return grain(seam, p, 0.06);
  const ring = d < 1.1 ? mix(base, brown, 0.5) : lit;
  return grain(mix(ring, base, noise3(p[0], p[1], p[2], 1.2, 47) * 0.7), p, 0.09);
}

/** vanilla TurtleModel.setupAnim: flippers row in the water and drag it over land, faster while it digs. */
export function poseTurtle(p: Pose, s: { pos: number; amt: number; swimming: boolean; stage: number; age: number }): void {
  const k = Math.min(1, s.amt);
  if (s.swimming) {
    // A slow stroke even when it hardly moves, so it never hangs stiff in the water.
    const t = s.pos * 0.4 + s.age * 0.06, a = 0.12 + 0.5 * k, row = Math.cos(t);
    p.get('frontR').rz = row * a; p.get('frontL').rz = -row * a;
    p.get('frontR').ry = -0.25 * Math.sin(t) * (0.3 + k); p.get('frontL').ry = -p.get('frontR').ry;
    p.get('backR').rx = Math.cos(t) * a; p.get('backL').rx = -Math.cos(t) * a;
    p.get('body').rx = 0.02 * Math.sin(t);
  } else {
    const dig = s.stage === 2, t = dig ? s.age * 0.5 : s.pos * 2.4, a = dig ? 0.55 : Math.min(0.6, 4 * k);
    p.get('frontR').ry = Math.cos(t) * a; p.get('frontL').ry = Math.cos(t) * a;
    p.get('backR').ry = -Math.cos(dig ? t * 1.6 : t) * a * 0.7; p.get('backL').ry = -Math.cos(dig ? t * 1.6 : t) * a * 0.7;
    p.get('frontR').rz = -0.06; p.get('frontL').rz = 0.06;
  }
  // Heavy with eggs, it rides a little higher on its belly.
  p.get('eggs').scale = s.stage ? 1 : 0;
  if (s.stage) for (const e of p.entries) e.oy += 1;
}

// --- Axolotl --------------------------------------------------------------------------

interface AxolotlSkin { skin: RGB; light: RGB; dark: RGB; gill: RGB; tip: RGB; spots: number; eye: RGB }
const AXOLOTLS: Record<AxolotlVariant, AxolotlSkin> = {
  lucy: { skin: [251, 193, 221], light: [255, 222, 236], dark: [236, 158, 196], gill: [206, 62, 112], tip: [240, 128, 164], spots: 0, eye: [18, 14, 20] },
  wild: { skin: [112, 86, 62], light: [156, 128, 96], dark: [70, 52, 40], gill: [92, 48, 56], tip: [146, 86, 88], spots: 0.36, eye: [14, 12, 12] },
  gold: { skin: [250, 208, 66], light: [255, 234, 138], dark: [226, 168, 34], gill: [222, 124, 32], tip: [250, 178, 80], spots: 0.16, eye: [24, 18, 12] },
  cyan: { skin: [214, 232, 244], light: [242, 249, 253], dark: [160, 196, 222], gill: [224, 108, 138], tip: [250, 172, 188], spots: 0.14, eye: [20, 26, 36] },
  blue: { skin: [84, 104, 200], light: [130, 152, 232], dark: [52, 64, 146], gill: [220, 116, 38], tip: [250, 172, 74], spots: 0.24, eye: [12, 12, 24] },
};

export function axolotlModel(kind: AxolotlVariant): ModelDef {
  const c = AXOLOTLS[kind];
  return {
    parts: [
      part('body', [0, 20, 5], [[[-4, -2, -9], [8, 4, 10]], [[0, -3, -8], [0, 5, 9]]]),
      part('head', [0, 20, -4], [[[-4, -3, -5], [8, 5, 5]]], { parent: 'body' }),
      part('gillT', [0, 17, -5], [[[-4, -3, 0], [8, 3, 0]]], { parent: 'head' }),
      part('gillR', [-4, 20, -5], [[[-3, -5, 0], [3, 7, 0]]], { parent: 'head' }),
      part('gillL', [4, 20, -5], [[[0, -5, 0], [3, 7, 0]]], { parent: 'head' }),
      part('backR', [-3.5, 21, 4], [[[-2, 0, 0], [3, 5, 0]]], { parent: 'body' }),
      part('backL', [3.5, 21, 4], [[[-1, 0, 0], [3, 5, 0]]], { parent: 'body' }),
      part('frontR', [-3.5, 21, -3], [[[-2, 0, 0], [3, 5, 0]]], { parent: 'body' }),
      part('frontL', [3.5, 21, -3], [[[-1, 0, 0], [3, 5, 0]]], { parent: 'body' }),
      part('tail', [0, 20, 6], [[[0, -3, 0], [0, 5, 12]]], { parent: 'body' }),
    ],
    paint(name, cube, face, u, v, w, h, p): RGB | RGBA | null {
      if (name === 'gillT') {
        // Three plumes standing up behind the head.
        const x = Math.floor(Math.abs(p[0]));
        return x === 1 || x === 3 ? (v === 2 ? grain(c.gill, p, 0.08) : null) : v === 0 && x === 0 ? null : grain(v <= 1 ? c.tip : c.gill, p, 0.1);
      }
      if (name.startsWith('gill')) {
        // Three on each side, feathered along the edge.
        const out = Math.abs(p[0]) - 4;
        if (v % 3 === 2 && v < 6) return out < 1 ? grain(c.gill, p, 0.08) : null;
        return out > 2 && v % 3 === 1 ? null : grain(out > 1.5 ? c.tip : c.gill, p, 0.1);
      }
      if (name === 'tail' || (name === 'body' && cube === 1)) {
        // The fin: a clear skin around the muscle of the tail.
        if (name === 'tail') {
          const z = p[2] - 6; // 0 to 12
          if ((z > 11 && (v === 0 || v === 4)) || (z > 10 && v === 0)) return null;
          if (v >= 2 && v <= 3 && z < 9 - (v === 3 ? 2 : 0)) return grain(mix(c.skin, c.dark, z / 16), p, 0.05);
          return [...grain(mix(c.light, c.tip, 0.15 + (v === 0 ? 0.15 : 0)), p, 0.05), 235] as RGBA;
        }
        return v < 1 ? (p[2] < -2 ? null : grain(mix(c.light, c.tip, 0.2), p, 0.05)) : null;
      }
      if (name.startsWith('back') || name.startsWith('front')) {
        // Thin legs with spread toes.
        if (v === 4) return u === 1 ? null : grain(c.light, p, 0.05);
        return u === 1 || v === 3 ? grain(mix(c.skin, c.dark, 0.3), p, 0.05) : null;
      }
      const side = face === 'left' || face === 'right';
      if (name === 'head') {
        if (face === 'front') {
          if (v === 2 && (u === 0 || u === w - 1)) return c.eye;
          if (v === 3 && u > 1 && u < w - 2) return grain(mix(c.dark, c.gill, 0.35), p, 0.03); // the smile
          if (v === 2 && (u === 1 || u === w - 2)) return grain(c.light, p, 0.03);
        }
        if (side && v === 2 && p[2] < -8) return c.eye;
        if (side && v === 3 && p[2] < -8) return grain(mix(c.skin, c.gill, 0.3), p, 0.04);
      }
      let col = face === 'bottom' || (side && v === h - 1) || (face === 'front' && v === h - 1) ? c.light : c.skin;
      if (face === 'top' && Math.abs(p[0]) > 2.4) col = mix(col, c.light, 0.25);
      if (name === 'body' && side && v < 3 && Math.floor(p[2]) % 3 === 0) col = mix(col, c.dark, 0.3); // folds along the flank
      if (c.spots && face !== 'bottom' && hash3(p[0], p[1], p[2], 53) < c.spots) col = kind === 'cyan' || kind === 'gold' ? mix(col, c.light, 0.8) : c.dark;
      return grain(shade(col, face, u, v, w, h, 0.05), p, 0.035);
    },
  };
}

/** vanilla AxolotlModel.setupAnim: swimming, hanging in the water, creeping, lying still, and playing dead. */
export function poseAxolotl(p: Pose, s: { age: number; mode: 'swim' | 'hover' | 'crawl' | 'lie' | 'dead'; pitch: number; headYaw: number }): void {
  const body = p.get('body');
  /** Both legs of a pair, the right mirroring the left. */
  const legs = (pair: string, x: number, y: number, z: number): void => { turn(p, `${pair}L`, x, y, z); turn(p, `${pair}R`, x, -y, -z); };
  const gills = (top: number, side: number): void => { turn(p, 'gillT', top, 0, 0); turn(p, 'gillL', 0, side, 0); turn(p, 'gillR', 0, -side, 0); };
  const head = (x: number, y: number): void => turn(p, 'head', x, y, 0);
  switch (s.mode) {
    case 'dead':
      legs('back', 1.4137, 1.0996, 0.7854);
      legs('front', 0.7854, 2.042, 0);
      body.rx = 0.15; body.rz = 0.35; body.oy = -0.6;
      gills(0.5, -0.4);
      head(0, 0);
      return;
    case 'swim': {
      const f = s.age * 0.33, g = Math.sin(f), h = Math.cos(f), i = 0.13 * g;
      body.rx = s.pitch - i; body.oy = 0.45 * h;
      head(-i * 1.8, 0);
      gills(-0.5 * g + 0.8, 0.3 * g + 0.9);
      turn(p, 'tail', 0, 0.35 * Math.cos(f * 0.9), 0);
      legs('back', 1.885, -0.4 * g, 1.5708);
      legs('front', 1.885, -0.2 * g - 0.1, 1.5708);
      return;
    }
    case 'hover': {
      const f = s.age * 0.075, g = Math.cos(f), h = Math.sin(f) * 0.15;
      body.rx = 0.15 - 0.075 * g; body.oy = h * 4;
      head(body.rx, -s.headYaw * 0.5);
      gills(0.2 * g + 0.4, -0.3 * h - 0.19);
      turn(p, 'tail', 0, 0.3 * Math.sin(f * 1.3), 0);
      legs('back', 2.356 - 0.11 * g, 0.4712, 1.7279);
      legs('front', 0.7854 - 0.2 * g, 2.042, 0);
      return;
    }
    case 'crawl': {
      const f = s.age * 0.33, g = Math.cos(f), h = (g * g - 2 * g) / 5, i = 0.7 * g;
      head(0, 0.09 * g);
      turn(p, 'tail', 0, 0.2 * g, 0);
      const t = 0.6 - 0.08 * (g * g + 2 * Math.sin(f));
      gills(t, -t);
      turn(p, 'backL', 0.9425, 1.5 - i, -0.1); turn(p, 'backR', 0.9425, -1 - i, 0);
      turn(p, 'frontL', 1.0996, Math.PI / 2 - h, 0); turn(p, 'frontR', 1.0996, -Math.PI / 2 - h, 0);
      return;
    }
    default: {
      const f = s.age * 0.09, g = Math.sin(f), h = Math.cos(f), i = g * g - 2 * g, j = h * h - 3 * g;
      head(-0.09 * i, -s.headYaw * 0.5);
      turn(p, 'tail', 0, -0.1 + 0.1 * i, 0);
      gills(0.6 + 0.05 * j, -(0.6 + 0.05 * j));
      legs('back', 1.1, 1, 0);
      legs('front', 0.8, 2.3, -0.5);
    }
  }
}
