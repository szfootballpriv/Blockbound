import * as THREE from 'three';
import { Trail } from '../../mobs/dragon';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import { GLOW, type CubeDef, type ModelDef, type PartDef, type Painter, type Pose, type RGB, type RGBA } from './model';

/**
 * Who lives in the End, and what is not alive there: the Ender Dragon, the
 * crystals that heal it, shulkers and what they shoot (vanilla
 * EnderDragonModel, EndCrystalModel, ShulkerModel, ShulkerBulletModel).
 */
const DEG = Math.PI / 180;

// ---------------------------------------------------------------- the dragon

const HIDE: RGB = [27, 25, 33], PIT: RGB = [11, 10, 15], EDGE: RGB = [58, 54, 70], PLATE: RGB = [98, 96, 106], HORN: RGB = [148, 146, 150], SKIN: RGB = [42, 36, 52], VEIN: RGB = [78, 56, 96];
const EYE: RGBA = [226, 92, 255, GLOW], LID: RGBA = [142, 34, 190, GLOW];

function dragonParts(): PartDef[] {
  const parts: PartDef[] = [{ name: 'root', pivot: [0, 24, 0], cubes: [] }];
  const link = (name: string, z: number): PartDef => ({ name, parent: 'root', pivot: [0, 4, z], cubes: [{ from: [-5, -1, z - 5], size: [10, 10, 10] }, { from: [-1, 9, z - 3], size: [2, 4, 6] }] });
  parts.push({ name: 'body', parent: 'root', pivot: [0, 4, 8], cubes: [
    { from: [-12, -21, -8], size: [24, 24, 64] }, { from: [-1, 3, -2], size: [2, 6, 12] }, { from: [-1, 3, 18], size: [2, 6, 12] }, { from: [-1, 3, 38], size: [2, 6, 12] },
  ] });
  for (let i = 0; i < 5; i++) parts.push(link(`neck${i}`, -12 - 10 * i));
  for (let i = 0; i < 12; i++) parts.push(link(`tail${i}`, 60 + 10 * i));
  parts.push({ name: 'head', parent: 'root', pivot: [0, 4, -62], cubes: [
    { from: [-6, 0, -86], size: [12, 5, 16] }, { from: [-8, -4, -72], size: [16, 16, 16] },
    { from: [-5, 12, -66], size: [2, 4, 6] }, { from: [3, 12, -66], size: [2, 4, 6] }, { from: [-5, 5, -84], size: [2, 2, 4] }, { from: [3, 5, -84], size: [2, 2, 4] },
  ] });
  parts.push({ name: 'jaw', parent: 'head', pivot: [0, 0, -70], cubes: [{ from: [-6, -4, -86], size: [12, 4, 16] }] });
  for (const [s, k] of [['L', -1], ['R', 1]] as const) {
    // One side is the other seen in a mirror.
    const box = (x: number, y: number, z: number, w: number, h: number, d: number): CubeDef => ({ from: [k > 0 ? x : -x - w, y, z], size: [w, h, d] });
    parts.push({ name: `wing${s}`, parent: 'body', pivot: [12 * k, 2, 2], cubes: [box(12, -2, -2, 56, 8, 8), box(12, 2, 4, 56, 0, 56)] });
    parts.push({ name: `tip${s}`, parent: `wing${s}`, pivot: [68 * k, 2, 2], cubes: [box(68, 0, 0, 56, 4, 4), box(68, 2, 4, 56, 0, 56)] });
    parts.push({ name: `arm${s}`, parent: 'body', pivot: [12 * k, -13, 2], cubes: [box(8, -33, -2, 8, 24, 8)] });
    parts.push({ name: `wrist${s}`, parent: `arm${s}`, pivot: [12 * k, -33, 1], cubes: [box(9, -56, -2, 6, 24, 6)] });
    parts.push({ name: `hand${s}`, parent: `wrist${s}`, pivot: [12 * k, -56, 1], cubes: [box(8, -60, -11, 8, 4, 16)] });
    parts.push({ name: `leg${s}`, parent: 'body', pivot: [16 * k, -9, 42], cubes: [box(8, -37, 34, 16, 32, 16)] });
    parts.push({ name: `shin${s}`, parent: `leg${s}`, pivot: [16 * k, -41, 38], cubes: [box(10, -71, 38, 12, 32, 12)] });
    parts.push({ name: `foot${s}`, parent: `shin${s}`, pivot: [16 * k, -72, 42], cubes: [box(7, -78, 22, 18, 6, 24)] });
  }
  return parts;
}

/** Overlapping scales, each lit along its upper edge; `size` texels wide. */
function scales(u: number, v: number, size: number, seed: number): number {
  const row = Math.floor(v / size), x = u + (row & 1 ? size / 2 : 0), i = Math.floor(x / size), fx = x / size - i - 0.5, fy = v / size - row;
  const round = 1 - fx * fx * 2.2, k = fy > round ? -0.9 : fy < 0.3 ? 0.55 : 0;
  return k + (hash3(i, row, seed) - 0.5) * 0.5;
}
const lit = (k: number, base: RGB = HIDE): RGB => (k > 0 ? mix(base, EDGE, Math.min(1, k)) : mix(base, PIT, Math.min(1, -k)));

const paintDragon: Painter = (part, cube, face, u, v, w, h, p) => {
  const seed = 700 + part.charCodeAt(0) + (part.charCodeAt(part.length - 1) & 7) * 13;
  // Wings: a sheet of skin between long fingers, worn at its hem.
  if (part.startsWith('wing') || part.startsWith('tip')) {
    const out = Math.abs(p[0]) - (part.startsWith('tip') ? 68 : 12), back = p[2] - 4, end = part.startsWith('tip');
    if (cube === 0) {
      const ring = Math.floor(out) % 9 === 0 ? -0.5 : 0, top = face === 'top' ? 0.35 : face === 'bottom' ? -0.35 : 0;
      return grain(lit(scales(u, v, 4, seed) * 0.7 + ring + top, mix(HIDE, PLATE, 0.18)), p, 0.1, seed);
    }
    // Fingers run back from the arm, fanned out; the hem hangs in arcs between them.
    const many = end ? 4 : 3, lean = out + back * (end ? 0.28 : 0.1), step = 56 / many, f = (lean + 200 * step) / step, d = Math.abs(f - Math.round(f)) * step;
    const sag = Math.sin(Math.PI * (f - Math.floor(f))), hem = 55.5 - sag * (end ? 13 : 7) - (end ? Math.max(0, out - 22) * 1.12 : 0) - noise3(out, 0, 0, 3, seed) * 4;
    if (back > hem) return null;
    // A few holes worn through, near the edge.
    if (back > 26 && noise3(out, back, seed, 4.2, 731) > 0.86) return null;
    if (d < 1.1) return grain(mix(PLATE, HIDE, 0.35 + back / 110), p, 0.12, 733);
    const vein = Math.abs(noise3(out, back * 0.6, 0, 7, 735) - 0.5) < 0.035;
    let c = mix(SKIN, PIT, 0.15 + noise3(out, back, 1, 9, 736) * 0.55);
    if (vein) c = mix(c, VEIN, 0.45);
    if (back > hem - 2) c = mul(c, 0.62);
    if (d < 2.4) c = mul(c, 0.78);
    return grain(c, p, 0.1, 737);
  }
  if (part === 'head' || part === 'jaw') {
    const side = face === 'left' || face === 'right';
    if (part === 'head' && cube === 1) {
      const z = p[2] + 72, y = p[1];
      // Eyes: a slanted slit that burns, under a heavy brow.
      if (side && z > 1 && z < 7 && y > 4 && y < 7.6) {
        if (y > 6.4 - (z - 1) * 0.28 + 0.6) return mix(HIDE, PLATE, 0.55);
        return y > 4.7 && z > 1.8 && z < 5.6 ? EYE : LID;
      }
      if (face === 'front') {
        const ax = Math.abs(p[0]);
        if (ax > 3.4 && ax < 7 && y > 6 && y < 8.6) return y > 7.8 ? mix(HIDE, PLATE, 0.6) : ax > 4.2 && ax < 6.4 ? EYE : LID;
        if (y < 0) return mix(PIT, [70, 24, 60], 0.5); // the throat
      }
      if (face === 'top') return grain(lit(scales(u, v, 4, seed) + 0.2, mix(HIDE, PLATE, Math.abs(p[0]) < 2 ? 0.4 : 0.12)), p, 0.1, seed);
      return shade(grain(lit(scales(u, v, 4, seed)), p, 0.1, seed), face, u, v, w, h, 0.14);
    }
    if (part === 'head' && cube > 1 && cube < 4) return shade(grain(mix(HORN, PLATE, v / Math.max(1, h)), p, 0.14, seed), face, u, v, w, h, 0.2);
    if (part === 'head' && cube >= 4) return face === 'front' ? PIT : grain(mix(HIDE, PLATE, 0.3), p, 0.12, seed);
    // The snout and the jaw: teeth where they meet.
    const lip = part === 'head' ? h - 1 - v : v;
    if (side || face === 'front') {
      const tooth = Math.floor((side ? p[2] + 100 : p[0] + 100)) % 3;
      if (lip === 0) return tooth === 0 ? [58, 28, 58] : [214, 208, 196];
      if (lip === 1 && tooth === 1) return [176, 168, 158];
    }
    if (face === (part === 'head' ? 'bottom' : 'top')) return Math.abs(p[0]) < 3 && part === 'jaw' && p[2] > -84 ? grain([112, 34, 72], p, 0.12, seed) : grain([62, 26, 52], p, 0.12, seed);
    return shade(grain(lit(scales(u, v, 3, seed), mix(HIDE, PLATE, 0.12)), p, 0.1, seed), face, u, v, w, h, 0.14);
  }
  // The plates along the spine.
  if ((part === 'body' || part.startsWith('neck') || part.startsWith('tail')) && cube > 0) return shade(grain(mix(PLATE, HORN, 1 - v / Math.max(1, h)), p, 0.16, seed), face, u, v, w, h, 0.25);
  if (part.startsWith('hand') || part.startsWith('foot')) {
    // Three toes with claws.
    const wide = part.startsWith('foot') ? 18 : 8, front = part.startsWith('foot') ? 22 : -11, x = ((Math.abs(p[0]) - (wide === 18 ? 7 : 8)) / wide) * 3, gap = Math.abs(x - Math.round(x)) < 0.1 && x > 0.3 && x < 2.7;
    if (p[2] < front + 3.2 && !gap) return grain(mix(HORN, PLATE, (p[2] - front) / 4), p, 0.12, seed);
    if (gap && p[2] < front + (wide === 18 ? 12 : 8)) return PIT;
  }
  if (face === 'bottom' && part === 'body') {
    // Broad plates across the belly.
    const z = Math.floor(p[2] + 60) % 7;
    return grain(z === 0 ? PIT : mix(HIDE, PLATE, Math.abs(p[0]) < 8 ? 0.36 - z * 0.03 : 0.06), p, 0.1, seed);
  }
  const big = part === 'body' ? 6 : part.startsWith('leg') || part.startsWith('shin') ? 5 : 4;
  return shade(grain(lit(scales(u, v, big, seed) + (face === 'top' ? 0.12 : 0)), p, 0.1, seed), face, u, v, w, h, 0.12);
};
export const ENDER_DRAGON: ModelDef = { parts: dragonParts(), paint: paintDragon };

const wrap = (a: number): number => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

/** What a client keeps of a dragon it sees: where it was, and how its wings beat. */
export class DragonLook {
  readonly trail = new Trail();
  flap = 0; oFlap = 0;
  growl = 100;
  /** vanilla EnderDragon.aiStep on the client. True: the wings come down just now. */
  tick(m: { x: number; y: number; z: number; yaw: number }, dx: number, dy: number, dz: number, sits: boolean, dying: boolean): boolean {
    this.trail.push(m.y, m.yaw);
    this.oFlap = this.flap;
    if (dying) { this.flap += 0.02; return false; }
    this.flap += sits ? 0.1 : 0.2 / (Math.hypot(dx, dz) * 10 + 1) * 2 ** Math.max(-3, Math.min(2, dy));
    const beat = (t: number) => Math.cos(t * Math.PI * 2) >= -0.3;
    return !beat(this.oFlap) && beat(this.flap);
  }
  /** How the whole of it lies: turned as it was a third of a second ago, its nose up as it climbs. */
  lie(a: number): { yaw: number; tilt: number } {
    const t = this.trail;
    return { yaw: t.at(7, a).yaw, tilt: (t.at(5, a).y - t.at(10, a).y) * 10 * DEG };
  }
}

/** vanilla EnderDragonModel.setupAnim; `near`: how far it is from the fountain. */
export function poseDragon(p: Pose, d: DragonLook, a: number, phase: string, near: number): void {
  const f = (d.oFlap + (d.flap - d.oFlap) * a) * Math.PI * 2, at = (n: number) => d.trail.at(n, a);
  const hop = Math.sin(f - 1) + 1, bounce = (hop * hop + hop * 2) * 0.05, sits = phase === 'flaming' || phase === 'scanning' || phase === 'roaring', lands = phase === 'landing' || phase === 'takeoff';
  p.get('jaw').rx = -(Math.sin(f) + 1) * 0.2 - (phase === 'roaring' || phase === 'flaming' ? 0.25 : 0);
  const root = p.get('root');
  root.oy = -(bounce - 2) * 16; root.oz = -48; root.rx = -bounce * 2 * DEG;
  const six = at(6), five = at(5), ten = at(10), turn = wrap(five.yaw - ten.yaw), mid = five.yaw + turn / 2;
  /** How far the `i`th link of the neck hangs. */
  const hang = (i: number, y: number) => (lands ? i / Math.max(near / 4, 1) : sits ? i : i === 6 ? 0 : y - six.y);
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < 5; i++) {
    const s = at(5 - i), e = p.get(`neck${i}`);
    e.ry = wrap(s.yaw - six.yaw) * 1.5;
    e.rx = -(Math.cos(i * 0.45 + f) * 0.15 + hang(i, s.y) * DEG * 7.5);
    e.rz = wrap(s.yaw - mid) * 1.5;
    e.ox = x; e.oy = y; e.oz = z + 10 * i;
    x -= Math.sin(e.ry) * Math.cos(e.rx) * 10; y += Math.sin(e.rx) * 10; z -= Math.cos(e.ry) * Math.cos(e.rx) * 10;
  }
  const now = at(0), head = p.get('head');
  head.ox = x; head.oy = y; head.oz = z + 50;
  head.ry = wrap(now.yaw - six.yaw); head.rx = -hang(6, now.y) * DEG * 7.5; head.rz = wrap(now.yaw - mid);
  p.get('body').rz = turn * 1.5;
  for (const [s, k] of [['L', 1], ['R', -1]] as const) {
    const wing = p.get(`wing${s}`);
    wing.rx = -(0.125 - Math.cos(f) * 0.2); wing.ry = 0.25 * k; wing.rz = -(Math.sin(f) + 0.125) * 0.8 * k;
    p.get(`tip${s}`).rz = (Math.sin(f + 2) + 0.5) * 0.75 * k;
    const b = bounce * 0.1;
    p.get(`leg${s}`).rx = -(1 + b); p.get(`shin${s}`).rx = -(0.5 + b); p.get(`foot${s}`).rx = -(0.75 + b);
    p.get(`arm${s}`).rx = -(1.3 + b); p.get(`wrist${s}`).rx = 0.5 + b; p.get(`hand${s}`).rx = -(0.75 + b);
  }
  const from = at(11);
  x = y = z = 0;
  for (let i = 0, wag = 0; i < 12; i++) {
    const s = at(12 + i), e = p.get(`tail${i}`);
    wag += Math.sin(i * 0.45 + f) * 0.05;
    e.ry = wrap(s.yaw - from.yaw) * 1.5; e.rx = wag + (s.y - from.y) * DEG * 7.5; e.rz = -wrap(s.yaw - mid) * 1.5;
    e.ox = x; e.oy = y; e.oz = z - 10 * i;
    x += Math.sin(e.ry) * Math.cos(e.rx) * 10; y -= Math.sin(e.rx) * 10; z += Math.cos(e.ry) * Math.cos(e.rx) * 10;
  }
}

// ---------------------------------------------------------------- the crystals

const cage = (name: string, parent?: string): PartDef => ({ name, parent, pivot: [0, 0, 0], cubes: [{ from: [-4, -4, -4], size: [8, 8, 8], texels: [16, 16, 16] }] });
export const END_CRYSTAL: ModelDef = {
  parts: [
    { name: 'foot', pivot: [0, 0, 0], cubes: [{ from: [-6, 0, -6], size: [12, 4, 12] }] },
    cage('outer'), cage('inner', 'outer'), { ...cage('core', 'inner') },
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    if (part === 'foot') {
      const n = noise3(p[0], p[1], p[2], 2.2, 801), edge = u === 0 || v === 0 || u === w - 1 || v === h - 1;
      return grain(mix([38, 36, 40], [92, 88, 94], edge ? 0.55 : n * 0.5), p, 0.14, 802);
    }
    const e = Math.min(u, v, w - 1 - u, h - 1 - v), c = Math.hypot(u - 7.5, v - 7.5);
    if (part === 'core') {
      // A heart of rose and violet, with a sign cut in each side.
      const a = Math.abs(u - 7.5), b = Math.abs(v - 7.5), sign = (a < 1 && b < 5) || (b < 1 && a < 5) || Math.abs(a + b - 5) < 0.8;
      if (sign) return [255, 214, 252, GLOW];
      const k = Math.min(1, c / 10), q = noise3(p[0], p[1], p[2], 1.4, 805);
      return [...mix([232, 96, 214], [116, 38, 158], k * 0.75 + q * 0.3), GLOW] as RGBA;
    }
    // Glass: a bright frame, with a glint in a corner; the rest is clear.
    if (e === 0) return [214, 240, 246];
    if (e === 1 && (u + v) % 3 === 0) return [168, 214, 230];
    if (part === 'outer' && ((u - v === 4 && u > 4 && u < 9) || (u - v === 6 && u > 7 && u < 10))) return [236, 250, 255];
    if (part === 'outer' && face !== 'bottom' && (v - u === 6 && u > 3 && u < 6)) return [200, 232, 242];
    return null;
  },
};
/** How high it floats, in blocks (vanilla EndCrystalRenderer.getY, less the 1.4 it stands on). */
export const crystalBob = (t: number): number => { const g = Math.sin(t * 0.2) / 2 + 0.5; return (g * g + g) * 0.4; };
const AXIS = new THREE.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2), UP = new THREE.Vector3(0, 1, 0);
const _tip = new THREE.Quaternion().setFromAxisAngle(AXIS, Math.PI / 3), _spin = new THREE.Quaternion(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'ZYX');
/** `t`: its age in ticks. (Drawn at twice this size.) */
export function poseCrystal(p: Pose, t: number, based: boolean): void {
  p.get('foot').scale = based ? 1 : 0;
  _spin.setFromAxisAngle(UP, t * 3 * DEG);
  const turn = (name: string, scale: number, q: THREE.Quaternion) => { const e = p.get(name); _e.setFromQuaternion(q, 'ZYX'); e.rx = _e.x; e.ry = _e.y; e.rz = _e.z; e.scale = scale; };
  // Each turns within the one about it.
  turn('outer', 1, _q.copy(_spin).multiply(_tip));
  turn('inner', 0.875, _q.copy(_tip).multiply(_spin));
  turn('core', 0.765625, _q.copy(_tip).multiply(_spin));
  p.get('outer').oy = 8 + crystalBob(t) * 8;
}

// ---------------------------------------------------------------- shulkers

const SHELL: RGB = [151, 103, 151], SHADE: RGB = [112, 72, 114], RIM: RGB = [184, 138, 180], FLESH: RGB = [224, 214, 158];
export const SHULKER: ModelDef = {
  parts: [
    { name: 'base', pivot: [0, 0, 0], cubes: [{ from: [-8, 0, -8], size: [16, 8, 16], inflate: -0.03 }] },
    { name: 'head', pivot: [0, 12, 0], cubes: [{ from: [-3, 6, -3], size: [6, 6, 6] }] },
    { name: 'lid', pivot: [0, 0, 0], cubes: [{ from: [-8, 4, -8], size: [16, 12, 16] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    if (part === 'head') {
      const n = noise3(p[0], p[1], p[2], 1.8, 821);
      if (face === 'front') {
        if (v === 2 && (u === 1 || u === 4)) return [38, 22, 34];
        if (v === 2 && (u === 0 || u === 5)) return [250, 246, 226];
        if (v === 4 && u > 1 && u < 4) return mul(FLESH, 0.7);
      }
      return shade(grain(mix(FLESH, [196, 176, 118], n * 0.7), p, 0.08, 822), face, u, v, w, h, 0.16);
    }
    const side = face !== 'top' && face !== 'bottom', a = Math.abs((face === 'front' || face === 'back' ? p[0] : p[2]));
    const n = noise3(p[0], p[1], p[2], 3.4, 823);
    if (part === 'lid') {
      if (side) {
        // Four teeth reach down past the seam, one at each corner of a side.
        if (v >= 8) { const deep = v - 8; if (a < 2 + deep * 0.9 || (a < 4.4 && deep > 1)) return null; }
        if (v === 7 && a < 4.4) return mul(SHADE, 0.8);
        const rib = Math.floor(v) % 4 === 3;
        return shade(grain(rib ? SHADE : mix(SHELL, RIM, (v < 2 ? 0.5 : 0) + n * 0.3), p, 0.08, 824), face, u, v, w, h, 0.12);
      }
      if (face === 'bottom') return Math.max(Math.abs(p[0]), Math.abs(p[2])) > 6 ? SHADE : null;
      const ring = Math.max(Math.abs(p[0]), Math.abs(p[2]));
      return grain(ring > 7 ? RIM : ring > 5 && ring < 6 ? SHADE : ring < 2 ? mix(SHELL, RIM, 0.6) : mix(SHELL, SHADE, n * 0.5), p, 0.08, 825);
    }
    if (side) return shade(grain(v === 4 || v === 7 ? SHADE : mix(SHELL, SHADE, 0.25 + n * 0.4), p, 0.08, 826), face, u, v, w, h, 0.12);
    if (face === 'top') return Math.max(Math.abs(p[0]), Math.abs(p[2])) > 6.5 ? RIM : grain([54, 34, 56], p, 0.12, 827);
    return grain(SHADE, p, 0.1, 828);
  },
};
/** vanilla ShulkerModel.setupAnim; `peek`: how far the lid is open, 0 to 1. */
export function poseShulker(p: Pose, peek: number, t: number, headYaw: number, pitch: number): void {
  const f = (0.5 + peek) * Math.PI, g = Math.sin(f) - 1, lid = p.get('lid');
  lid.oy = 8 - Math.sin(f) * 8 - (f > Math.PI ? Math.sin(t * 0.1) * 0.7 : 0);
  lid.ry = peek > 0.3 ? -(g ** 4) * Math.PI * 0.125 : 0;
  const head = p.get('head');
  head.rx = -pitch; head.ry = headYaw;
}
/** How it holds on: its foot against the block on the side `face` (0 down, 1 up, 2 -z, 3 +z, 4 -x, 5 +x). */
export const SHULKER_TURNS: readonly (readonly [number, number])[] = [[0, 0], [180, 0], [90, 180], [90, 0], [90, -90], [90, 90]];

const plates: CubeDef[] = [{ from: [-4, -4, -1], size: [8, 8, 2] }, { from: [-1, -4, -4], size: [2, 8, 8] }, { from: [-4, -1, -4], size: [8, 2, 8] }];
export const SHULKER_BULLET: ModelDef = {
  parts: [{ name: 'main', pivot: [0, 0, 0], cubes: plates }],
  paint(_part, _cube, _face, _u, _v, _w, _h, p) {
    const k = Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])) / 4, n = hash3(p[0], p[1], p[2], 841);
    const c = k > 0.8 ? mix([198, 176, 214], [255, 250, 255], n) : mix([246, 240, 250], [176, 140, 196], n * 0.6);
    return [c[0], c[1], c[2], GLOW] as RGBA;
  },
};
/** vanilla ShulkerBulletRenderer: it tumbles over all three axes. */
export function poseBullet(p: Pose, t: number): void {
  const m = p.get('main');
  m.ry = -Math.sin(t * 0.1) * Math.PI; m.rx = -Math.cos(t * 0.1) * Math.PI; m.rz = Math.sin(t * 0.15) * Math.PI * 2;
}

// ---------------------------------------------------------------- light

/** Rows of light from the crystals to the dragon (vanilla EnderDragonRenderer.renderCrystalBeams). */
export class CrystalBeams {
  readonly mesh: THREE.Mesh;
  private at: THREE.BufferAttribute; private uv: THREE.BufferAttribute;
  private n = 0;
  private static readonly SIDES = 8;
  constructor(private max = 14) {
    const g = new THREE.BufferGeometry(), S = CrystalBeams.SIDES, verts = max * (S + 1) * 2, idx: number[] = [];
    this.at = new THREE.BufferAttribute(new Float32Array(verts * 3), 3); this.uv = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
    this.at.setUsage(THREE.DynamicDrawUsage); this.uv.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.at); g.setAttribute('strip', this.uv);
    for (let b = 0; b < max; b++) for (let i = 0; i < S; i++) { const o = (b * (S + 1) + i) * 2; idx.push(o, o + 1, o + 3, o, o + 3, o + 2); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 strip; varying vec3 vS; void main() { vS = strip; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec3 vS;
        float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        void main() {
          // Streaks of light that run along it, a texel wide.
          vec2 t = vec2(floor(vS.x * 16.0), floor(vS.y * 16.0));
          float grainy = h(vec2(mod(t.x, 16.0), floor(t.y / 7.0))), fine = h(mod(t, vec2(16.0, 256.0)));
          float k = smoothstep(0.35, 1.0, grainy) * 0.75 + fine * 0.35;
          vec3 c = mix(vec3(0.55, 0.22, 0.85), vec3(1.0, 0.82, 1.0), k);
          gl_FragColor = vec4(c * (0.25 + 0.75 * k) * vS.z * 0.8, 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 4;
  }
  begin(): void { this.n = 0; }
  /** From whom it is for (thin and dim) to the crystal (wide and bright). */
  add(x: number, y: number, z: number, cx: number, cy: number, cz: number, time: number): void {
    const dx = cx - x, dy = cy - y, dz = cz - z, d = Math.hypot(dx, dy, dz);
    if (this.n >= this.max || d < 0.01) return;
    const h = Math.hypot(dx, dz) || 1e-6, R = [dz / h, 0, -dx / h], U = [dy / d * R[2], dz / d * R[0] - dx / d * R[2], -dy / d * R[0]], S = CrystalBeams.SIDES, run = -time * 0.01;
    for (let i = 0; i <= S; i++) {
      const a = i / S * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), o = (this.n * (S + 1) + i) * 2, put = (v: number, X: number, Y: number, Z: number, r: number, w: number, k: number) => {
        this.at.setXYZ(v, X + (R[0] * s + U[0] * c) * r, Y + (R[1] * s + U[1] * c) * r, Z + (R[2] * s + U[2] * c) * r); this.uv.setXYZ(v, i / S, w, k);
      };
      put(o, x, y, z, 0.2, run, 0.05); put(o + 1, cx, cy, cz, 0.75, run + d / 32, 1);
    }
    this.n++;
  }
  end(): void {
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.geometry.setDrawRange(0, this.n * CrystalBeams.SIDES * 6);
    this.at.needsUpdate = this.uv.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** Shafts of light that break out of a dragon as it dies (vanilla EnderDragonRenderer.renderRays). */
export class DeathRays {
  readonly mesh: THREE.Mesh;
  private static readonly MOST = 60;
  constructor() {
    const g = new THREE.BufferGeometry(), n = DeathRays.MOST, pos = new Float32Array(n * 12), idx: number[] = [], r = (i: number, k: number) => hash3(i, k, 0, 432);
    // Four corners each: the source, and a triangle at the far end; `far` tells the shader how long and wide it may grow.
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), far = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      q.setFromEuler(e.set(r(i, 0) * Math.PI * 2, r(i, 1) * Math.PI * 2, r(i, 2) * Math.PI * 2));
      const long = r(i, 3) * 20 + 5, wide = r(i, 4) * 2 + 1;
      [[0, 0, 0], [-0.866 * wide, long, -0.5 * wide], [0.866 * wide, long, -0.5 * wide], [0, long, wide]].forEach(([x, y, z], j) => { v.set(x, y, z).applyQuaternion(q); v.toArray(pos, (i * 4 + j) * 3); far[i * 4 + j] = j ? 1 : 0; });
      const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 3, o + 1);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('far', new THREE.BufferAttribute(far, 1)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uFade: { value: 1 }, uGrow: { value: 0 } },
      vertexShader: 'attribute float far; uniform float uGrow; varying float vF; void main() { vF = far; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position * (1.0 + uGrow * 0.6), 1.0); }',
      fragmentShader: 'uniform float uFade; varying float vF; void main() { float k = 1.0 - vF; gl_FragColor = vec4(mix(vec3(1.0, 0.1, 1.0), vec3(1.0), k) * k * uFade, 1.0); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5;
  }
  /** `t`: ticks since it began to die, of 200. */
  show(x: number, y: number, z: number, t: number): void {
    const f = Math.min(1, t / 200), g = f > 0.8 ? (f - 0.8) / 0.2 : 0, u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    this.mesh.visible = f > 0;
    this.mesh.position.set(x, y, z); this.mesh.rotation.set(f * 1.6, f * 2.4, 0);
    this.mesh.geometry.setDrawRange(0, Math.floor((f + f * f) / 2 * DeathRays.MOST) * 9);
    u.uFade.value = 1 - g; u.uGrow.value = g;
  }
  hide(): void { this.mesh.visible = false; }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
