import type { CubeDef, ModelDef, PartDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, shade } from './animals';

/**
 * The bee. The boxes and movements follow the vanilla model; the paint is
 * original: a furry coat in broad bands, big shiny eyes, veined wings, and
 * dabs of pollen all over one that has been at a flower.
 */
type V3 = [number, number, number];
/** A part given as in vanilla's model code: pivot, then boxes by offset and size, y down and the right side at -x. */
const part = (name: string, [px, py, pz]: V3, cubes: [V3, V3][], o: Partial<PartDef> = {}): PartDef => ({
  name, pivot: [-px, 24 - py, pz],
  cubes: cubes.map(([[bx, by, bz], [w, h, d]]): CubeDef => ({ from: [-(px + bx) - w, 24 - (py + by + h), pz + bz], size: [w, h, d] })), ...o,
});

const GOLD: RGB = [240, 186, 62], PALE: RGB = [252, 216, 112], BROWN: RGB = [70, 42, 26], DARK: RGB = [38, 24, 20];

const cache = new Map<string, ModelDef>();
/** `angry`: red eyes under a frown. `nectar`: dusted with pollen. `stung`: the sting is gone. */
export function beeModel(angry: boolean, nectar: boolean, stung: boolean): ModelDef {
  const key = `${angry}${nectar}${stung}`;
  let m = cache.get(key);
  if (m) return m;
  const child = { parent: 'body' };
  m = {
    parts: [
      { name: 'head', pivot: [0, 0, 0], cubes: [] },
      part('body', [0, 19, 0], [[[-3.5, -4, -5], [7, 7, 10]]]),
      part('sting', [0, 19, 0], [[[0, -1, 5], [0, 1, 2]]], child),
      part('antennaL', [0, 17, -5], [[[1.5, -2, -3], [1, 2, 3]]], child),
      part('antennaR', [0, 17, -5], [[[-2.5, -2, -3], [1, 2, 3]]], child),
      part('wingR', [-1.5, 15, -3], [[[-9, 0, 0], [9, 0, 6]]], child),
      part('wingL', [1.5, 15, -3], [[[0, 0, 0], [9, 0, 6]]], child),
      part('legsF', [1.5, 22, -2], [[[-5, 0, 0], [7, 2, 0]]], child),
      part('legsM', [1.5, 22, 0], [[[-5, 0, 0], [7, 2, 0]]], child),
      part('legsB', [1.5, 22, 2], [[[-5, 0, 0], [7, 2, 0]]], child),
    ],
    paint(name, _cube, face, u, v, w, h, p): RGB | RGBA | null {
      if (name === 'sting') return stung ? null : v === 0 && Math.floor(p[2]) >= 6 ? null : [48, 34, 30];
      if (name.startsWith('antenna')) {
        // A bent feeler: up from the forehead and out, with a paler tip.
        const along = p[2] + 8; // 3 at its root
        const row = p[1] - 7; // 0 to 2
        if (row < 1 ? along < 2 : along > 2.2) return null;
        return along < 1 ? [84, 58, 44] : [42, 28, 24];
      }
      if (name.startsWith('wing')) return wing(Math.abs(p[0]) - 1.5, p[2] + 3, p);
      if (name.startsWith('legs')) {
        // One leg to each side, tucked under.
        const x = Math.abs(p[0]);
        if (x < 1 || x > 3) return null;
        return grain(v === 1 ? [30, 20, 18] : [44, 30, 26], p, 0.08);
      }
      const z = Math.floor(p[2] + 5); // 0 at its face to 9 at its tail
      if (face === 'front') return beeFace(u, v, w, angry, nectar, p);
      const side = face === 'left' || face === 'right';
      // The eyes reach round the corner.
      if (side && z === 0 && v >= 2 && v <= 4) return v === 2 ? (angry ? [120, 22, 20] : [66, 60, 88]) : angry ? [150, 26, 22] : [26, 22, 34];
      if (nectar && z > 1 && hash3(p[0], p[1], p[2], 71) > (face === 'top' ? 0.8 : 0.7)) return grain([255, 244, 150], p, 0.03);
      const band = z >= 4 && z <= 5 ? BROWN : z >= 7 && z <= 8 ? BROWN : z === 3 ? mix(PALE, GOLD, 0.4) : GOLD;
      if (face === 'back') {
        const d = Math.max(Math.abs(u - 3), Math.abs(v - 3));
        return grain(d < 1 ? DARK : d < 2 ? BROWN : d < 3 ? mul(GOLD, 0.95) : mul(BROWN, 1.1), p, 0.09);
      }
      // Fur: the edge of each band is ragged, the belly paler, the back lit.
      const ragged = hash3(p[0], p[1], Math.floor(p[2]), 73) > 0.8;
      const c: RGB = ragged && (z === 4 || z === 7) ? mul(GOLD, 0.84) : ragged && (z === 3 || z === 6) ? mix(BROWN, GOLD, 0.45) : band;
      if (face === 'bottom') return grain(mix(c, z < 3 ? PALE : c, 0.4), p, 0.07);
      return grain(shade(mix(c, PALE, face === 'top' && c === GOLD ? 0.35 : 0), face, u, v, w, h, 0.07), p, 0.09);
    },
  };
  cache.set(key, m);
  return m;
}

/** Two big eyes with a glint, a soft muzzle between them; angry ones narrow under a frown. */
function beeFace(u: number, v: number, w: number, angry: boolean, nectar: boolean, p: V3): RGB {
  const x = Math.min(u, w - 1 - u); // 0 at either side to 3 in the middle
  if (x < 2 && v >= 2 && v <= 4) {
    if (angry) return v === 2 ? (x === 1 ? [40, 16, 14] : [92, 20, 18]) : x === 1 && v === 3 ? [255, 74, 52] : [168, 30, 26];
    if (v === 2 && x === 0) return [122, 118, 160];
    if (v === 2 || (v === 3 && x === 0)) return [58, 50, 78];
    return [22, 18, 28];
  }
  if (angry && v === 1 && x === 1) return [120, 72, 30];
  if (nectar && v === 5 && x > 0) return [255, 244, 150];
  if (v === 5 && x === 3) return [96, 60, 34];
  return grain(v >= 4 ? mix(PALE, [255, 240, 190], 0.4) : v === 0 ? mix(GOLD, PALE, 0.5) : GOLD, p, 0.07);
}

/** Clear, rounded wings with veins fanning from the shoulder: a long one and a short one behind it. */
function wing(x: number, z: number, p: V3): RGB | null {
  const fore = ((x - 4.6) / 4.7) ** 2 + ((z - 2) / 2.1) ** 2 <= 1.02, hind = ((x - 3.1) / 3.2) ** 2 + ((z - 4.2) / 1.7) ** 2 <= 1;
  if (!fore && !hind && !(x < 1.5 && z > 1 && z < 4)) return null;
  const a = Math.atan2(z - 2, x + 0.5), vein = Math.abs(((a * 3.4) % 1 + 1) % 1 - 0.5) < 0.13;
  const c: RGB = vein || (x > 4 && x < 5 && fore) ? [150, 176, 198] : fore ? [222, 238, 248] : [196, 218, 234];
  return grain(c, p, 0.03);
}

/** vanilla BeeModel.setupAnim: wings a blur in the air, a gentle bob, legs dangling; `flip` turns it over to sting. */
export function poseBee(p: Pose, s: { age: number; flying: boolean; angry: boolean; flip: number }): void {
  const body = p.get('body'), wr = p.get('wingR'), wl = p.get('wingL');
  if (s.flying) {
    const beat = Math.cos(s.age * 2.1) * Math.PI * 0.15;
    wr.rz = -beat - 0.12; wl.rz = beat + 0.12;
    for (const l of ['legsF', 'legsM', 'legsB']) p.get(l).rx = -Math.PI / 4;
    if (!s.angry) {
      const f = Math.cos(s.age * 0.18);
      body.rx = -(0.1 + f * Math.PI * 0.025);
      p.get('antennaL').rx = p.get('antennaR').rx = -f * Math.PI * 0.03;
      p.get('legsF').rx = f * Math.PI * 0.1 - Math.PI / 8;
      p.get('legsB').rx = f * Math.PI * 0.05 - Math.PI / 4;
      body.oy = f * 0.9;
    }
  } else { wr.ry = 0.2618; wl.ry = -0.2618; }
  if (s.flip > 0) body.rx += (-3.0916 - body.rx) * s.flip;
}
