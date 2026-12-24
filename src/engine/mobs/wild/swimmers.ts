import type { ModelDef, Pose, RGB } from '../model';
import { grain, hash3, mix, mul, noise3, shade } from '../animals';
import { clamp01, legs, rgb, type Rig } from './rig';

/** The crocodile and the shark. */
const TOOTH: RGB = rgb(0xf0ead6), DARK = rgb(0x12120e);

// --- Crocodile --------------------------------------------------------------------------

export const CROCODILE_RIG: Rig = {
  front: { x: 8.5, z: -8, upper: [3, 4, 5], lower: [3, 3, 4], foot: [1, 5, 6], over: 2, toe: 1, bend: -1 },
  back: { x: 8.5, z: 10, upper: [3, 5, 6], lower: [3, 4, 4], foot: [1, 5, 7], over: 3, toe: 1, bend: 1 },
};
/** Low and long: a flat armoured back, a snout full of teeth that show with the mouth shut, and a tail as long as the rest. */
export const CROCODILE: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 7, 10], cubes: [
      { from: [-7, 3, -13], size: [14, 8, 15] },
      { from: [-6, 3, 2], size: [12, 8, 13], skip: ['front'] },
      { from: [-5, 11, -12], size: [2, 1, 26], skip: ['bottom'] }, { from: [3, 11, -12], size: [2, 1, 26], skip: ['bottom'] }, { from: [-1, 11, -13], size: [2, 1, 27], skip: ['bottom'] },
    ] },
    { name: 'neck', parent: 'body', pivot: [0, 7, -12], cubes: [{ from: [-6, 4, -17], size: [12, 6, 5] }] },
    { name: 'head', parent: 'neck', pivot: [0, 7, -16], cubes: [
      { from: [-5, 6, -25], size: [10, 4, 9] },
      { from: [-3, 6, -41], size: [6, 2, 16] },
      { from: [2, 10, -23], size: [3, 2, 3], skip: ['bottom'] }, { from: [-5, 10, -23], size: [3, 2, 3], skip: ['bottom'] },
      { from: [-2, 8, -41], size: [4, 1, 3], skip: ['bottom'] },
      { from: [-3, 5, -41], size: [6, 1, 15], skip: ['top', 'bottom', 'back'] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 6, -18], cubes: [
      { from: [-2.5, 4, -40], size: [5, 2, 16] }, { from: [-4.5, 3, -25], size: [9, 3, 8] },
    ] },
    { name: 'tail1', parent: 'body', pivot: [0, 7, 14], cubes: [
      { from: [-5, 4, 14], size: [10, 6, 13], skip: ['front'] },
      { from: [-4, 10, 14], size: [1, 2, 13], skip: ['bottom'] }, { from: [3, 10, 14], size: [1, 2, 13], skip: ['bottom'] },
    ] },
    { name: 'tail2', parent: 'tail1', pivot: [0, 7, 26], cubes: [{ from: [-3, 4, 26], size: [6, 5, 13] }, { from: [-0.5, 9, 26], size: [1, 3, 13], skip: ['bottom'] }] },
    { name: 'tail3', parent: 'tail2', pivot: [0, 7, 38], cubes: [{ from: [-1.5, 5, 38], size: [3, 3, 14] }, { from: [-0.5, 8, 38], size: [1, 3, 13], skip: ['bottom'] }] },
    ...legs(CROCODILE_RIG),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const ridge = (part === 'body' && cube >= 2) || (part.startsWith('tail') && cube >= 1);
    if (ridge) {
      // Saw teeth: up steeply in front, down behind.
      const z = Math.floor(p[2] + 100), saw = part === 'body' ? z % 3 !== 2 : v >= h - 1 - ((z + 1) % 3);
      if (!saw) return null;
      return shade(grain(mix(rgb(0x3b4024), rgb(0x565c36), z % 3 / 2), p, 0.1, 1201), face, u, v, w, h, 0);
    }
    if (part === 'head' && cube === 5) return (face === 'front' ? u % 2 === 0 : u % 2 === 1) ? TOOTH : null;
    if (part === 'head' && (cube === 2 || cube === 3)) {
      const out = cube === 2 ? 'right' : 'left';
      if (face === 'left' || face === 'right' || face === 'front') if (v === 0 && (face === 'front' || u === 1)) return (face === out || face === 'front') && (face === 'front' ? u === 1 : true) ? DARK : rgb(0xd0b43c);
      if (v === 0 && face !== 'top' && face !== 'back') return rgb(0xd0b43c);
    }
    const n = noise3(p[0], p[1], p[2], 4, 1202), top = face === 'top' ? 1 : face === 'bottom' ? 0 : clamp01((p[1] - 4) / 5);
    let c = mix(rgb(0xb9ae7c), mix(rgb(0x626a3c), rgb(0x4a5130), n), clamp01(top * 1.5));
    // Broken bands over back and tail, and square plates between them.
    const band = Math.sin(p[2] * 0.55 + n * 2.2);
    if (band > 0.45 && top > 0.35) c = mul(c, 0.72);
    if (face === 'top' && (Math.floor(p[0] + 100) % 3 === 0 || Math.floor(p[2] + 100) % 3 === 0)) c = mul(c, 0.86);
    if (part === 'jaw') {
      if (face === 'top') return shade(Math.abs(p[0]) > (p[2] < -25 ? 1.6 : 3.4) && hash3(Math.floor(p[2]), 1, 2, 3) > 0.4 ? TOOTH : rgb(0xd59a86), face, u, v, w, h, 0);
      c = mix(c, rgb(0xc4ba8a), 0.6);
    }
    if (part === 'head' && face === 'bottom') return shade(rgb(0xd59a86), face, u, v, w, h, 0);
    if (part === 'head' && cube === 4) c = face === 'top' && u % 3 === 0 && v === 1 ? DARK : mul(c, 0.92);
    if (part === 'head' && cube === 1 && (face === 'left' || face === 'right') && v === 1) c = mix(c, rgb(0xb9ae7c), 0.55);
    if (part.endsWith('3') && part.startsWith('leg') && face === 'front' && u % 2 === 0) return rgb(0x2a2a1c);
    return shade(grain(c, p, 0.09, 1203), face, u, v, w, h, 0.12);
  },
};

// --- Shark -------------------------------------------------------------------------------

/** A great white: thick before the back fin, a pointed nose, pale from below. */
export const SHARK: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 9, -2], cubes: [
      { from: [-7, 2, -14], size: [14, 14, 13] },
      { from: [-6, 3, -1], size: [12, 13, 9], skip: ['front'] },
      { from: [-1, 16, -5], size: [2, 11, 11], skip: ['bottom'] },
    ] },
    { name: 'head', parent: 'body', pivot: [0, 9, -13], cubes: [
      { from: [-6, 6, -24], size: [12, 9, 11] },
      { from: [-5, 7, -32], size: [10, 7, 8] },
      { from: [-3, 8, -37], size: [6, 4, 5] },
      { from: [-4, 5, -31], size: [8, 2, 9], skip: ['top', 'back', 'bottom'] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 6, -20], cubes: [
      { from: [-5, 3, -22], size: [10, 3, 9] }, { from: [-4, 3, -29], size: [8, 2, 8] },
      { from: [-4, 5, -29], size: [8, 1, 7], skip: ['bottom', 'back'] },
    ] },
    { name: 'finR', parent: 'body', pivot: [6, 5, -9], rest: [0, 0, 22], cubes: [{ from: [6, 4, -11], size: [14, 1, 9] }] },
    { name: 'finL', parent: 'body', pivot: [-6, 5, -9], rest: [0, 0, -22], cubes: [{ from: [-20, 4, -11], size: [14, 1, 9] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 9, 7], cubes: [
      { from: [-5, 4, 7], size: [10, 11, 12], skip: ['front'] },
      { from: [-0.5, 15, 13], size: [1, 3, 4], skip: ['bottom'] }, { from: [-0.5, 1, 14], size: [1, 3, 4], skip: ['top'] },
      { from: [4, 3, 8], size: [4, 1, 4] }, { from: [-8, 3, 8], size: [4, 1, 4] },
    ] },
    { name: 'tail2', parent: 'tail1', pivot: [0, 10, 18], cubes: [{ from: [-3, 7, 18], size: [6, 6, 12], skip: ['front'] }] },
    { name: 'fluke', parent: 'tail2', pivot: [0, 10, 28], cubes: [{ from: [-1, 0, 27], size: [2, 23, 13] }] },
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1], p[2], 5, 1211), flat = face === 'left' || face === 'right';
    const back = mix(rgb(0x55636f), rgb(0x46525d), n), belly = rgb(0xe6eaeb);
    if (part === 'fluke') {
      // A half moon: both tips swept back, the upper one longer.
      const y = p[1] - 10, z = p[2] - 27, edge = Math.abs(y) * (y > 0 ? 0.62 : 0.7);
      if (flat && (z < edge - 1.5 || z > edge + 3.4 + (Math.abs(y) < 3 ? 1.5 : 0) || z > 12.9)) return null;
      if (!flat) return null;
      return grain(z > edge + 2.4 ? mul(back, 0.72) : back, p, 0.05, 1212);
    }
    if (part === 'body' && cube === 2) {
      const y = p[1] - 16, z = p[2] + 5;
      if (flat ? z < y * 0.55 - 0.3 || z > 8.5 + y * 0.12 - Math.max(0, 4 - y) * -0.3 : face !== 'front' && face !== 'back' && face !== 'top') return null;
      if (!flat) return null;
      return grain(z < y * 0.55 + 1 ? mul(back, 1.12) : back, p, 0.05, 1213);
    }
    if (part.startsWith('fin')) {
      const x = Math.abs(p[0]) - 6, z = p[2] + 11;
      if ((face === 'top' || face === 'bottom') && (z < x * 0.42 - 0.5 || z > 8.6 - x * 0.12)) return null;
      if (face !== 'top' && face !== 'bottom') return null;
      return grain(face === 'top' ? back : x > 11 ? mul(back, 0.5) : belly, p, 0.05, 1214);
    }
    if (part === 'tail1' && cube > 0) return flat || cube > 2 ? grain(back, p, 0.05, 1215) : null;
    if (part === 'head' && cube === 3 || part === 'jaw' && cube === 2) {
      // Rows of triangles: down from above, up from below.
      const tip = part === 'jaw' ? v === 0 : v === 1;
      if (part === 'jaw' && face === 'top') return u > 0 && u < w - 1 && v > 0 ? rgb(0xb0504e) : u % 2 ? null : TOOTH;
      return tip && u % 2 ? null : v === 0 && part === 'head' ? rgb(0xc86f6c) : TOOTH;
    }
    if (part === 'jaw') {
      if (face === 'top') return shade(rgb(0xa84846), face, u, v, w, h, 0);
      return shade(grain(belly, p, 0.04, 1216), face, u, v, w, h, 0.1);
    }
    if (part === 'head' && face === 'bottom' && p[2] > -31) return shade(cube === 2 ? belly : rgb(0xa84846), face, u, v, w, h, 0);
    // Dark above and pale below, met in a ragged line.
    const line = 8 + (hash3(Math.floor(p[2]), Math.floor(p[0] / 30), 7, 1217) - 0.5) * 2 + Math.sin(p[2] * 0.4) * 0.7 + (part === 'tail2' ? 1 : 0);
    let c = face === 'top' ? back : face === 'bottom' ? belly : p[1] > line ? mix(back, rgb(0x6d7b87), clamp01((11 - p[1]) / 4)) : belly;
    if (part === 'head' && flat && cube === 0 && p[2] < -21.9 && p[2] > -23.9 && Math.abs(p[1] - 11.5) < 1) return p[1] > 11 ? rgb(0x08090b) : rgb(0x1a1f24);
    // Five gills.
    if (part === 'body' && cube === 0 && flat && p[2] < -8 && p[1] > 5 && p[1] < 12 && Math.floor(p[2] + 14) % 2 === 1) c = mul(c, 0.62);
    if (part === 'head' && cube === 0 && flat && p[2] > -17 && p[1] > 7 && p[1] < 12 && Math.floor(p[2] + 24) % 2 === 1) c = mul(c, 0.62);
    if (part === 'head' && cube === 2 && face === 'front' && v === 2 && (u === 1 || u === w - 2)) c = mul(c, 0.55);
    return shade(grain(c, p, 0.05, 1218), face, u, v, w, h, 0.1);
  },
};

export interface SharkLook { t: number; /** How far it has swum, in strokes, and how hard it swims (0 to 1). */ stroke: number; effort: number; head: number; strike: number; rise: number; fall: number; warn: number; side: number; hurt: number; dying: boolean }
/** It swims with its whole body: a wave that starts at the head and is widest at the tail. */
export function poseShark(p: Pose, s: SharkLook): void {
  const wave = s.stroke * Math.PI * 2, k = s.dying ? 0 : 0.4 + 0.6 * s.effort, body = p.get('body'), head = p.get('head'), jaw = p.get('jaw');
  const swing = (lag: number, much: number): number => Math.sin(wave - lag) * much * k;
  body.ry = swing(0.4, 0.07); head.ry = -swing(0.1, 0.08) + s.head * 0.35;
  p.get('tail1').ry = swing(1.1, 0.2); p.get('tail2').ry = swing(1.9, 0.32); p.get('fluke').ry = swing(2.7, 0.42);
  body.rz = swing(0.9, 0.05);
  const bank = Math.sin(s.t * 0.05) * 0.06;
  p.get('finR').rz = -bank + s.effort * 0.12; p.get('finL').rz = -bank - s.effort * 0.12;
  jaw.rx = -0.06 - Math.sin(s.t * 0.06) * 0.03 - s.warn * 0.45;
  const hit = s.strike < 0 ? 0 : Math.sin(Math.min(1, s.strike) * Math.PI);
  head.rx = hit * 0.3; jaw.rx -= hit * 0.85; body.oz = -hit * 3;
  if (s.rise > 0 || s.fall > 0) {
    // Up from below with its jaws wide, and a shake of the head once it has them.
    const open = s.rise + s.fall * 0.35, shake = Math.sin(s.t * 2.2) * s.fall;
    body.rx = s.rise * -0.25 + s.fall * 0.6; body.oz -= s.fall * 7; body.oy = s.fall * 3 - s.rise * 2;
    head.rx += open * 0.5; jaw.rx -= open * 0.95; head.ry += shake * 0.3; body.rz += s.fall * 0.35 * s.side;
    p.get('tail1').rx = -s.fall * 0.3; p.get('tail2').rx = -s.fall * 0.2;
  }
  if (s.hurt > 0 && !s.dying) { head.ry += Math.sin(s.hurt * 1.4) * 0.12; jaw.rx -= s.hurt * 0.03; }
  if (s.dying) jaw.rx = -0.35;
}
