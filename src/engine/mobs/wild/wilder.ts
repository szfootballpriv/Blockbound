import type { CubeDef, Face, ModelDef, PartDef, Pose } from '../model';
import { grain, hash3, mix, mul, noise3, shade } from '../animals';
import { around, clamp01, hipHeight, legs, rgb, side, spots, type P3, type Rig } from './rig';

/** The rhino, the anaconda, the orca, the blue whale and the eagle (the jaguar is with the cats). */
const DARK = rgb(0x14110f), TAU = Math.PI * 2;
const ease = (x: number): number => x * x * (3 - 2 * x);

// --- Rhino -------------------------------------------------------------------------------

export const RHINO_RIG: Rig = {
  front: { x: 6, z: -8, upper: [6, 6, 7], lower: [4, 5, 5], foot: [2, 6, 6], over: 4, toe: 0.5, bend: 1 },
  back: { x: 6, z: 12, upper: [6, 6, 8], lower: [4, 5, 5], foot: [2, 6, 6], over: 5, toe: 0.5, bend: -1 },
};
/** An armoured car: a hump over the shoulders, folds in the hide, the head carried low behind two horns. */
export const RHINO: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, hipHeight(RHINO_RIG.back), 12], cubes: [
      { from: [-9, 9, -13], size: [18, 16, 14] },
      { from: [-9.5, 9.5, 1], size: [19, 14.5, 15], texels: [19, 15, 15] },
      { from: [-5, 25, -11], size: [10, 2, 9], skip: ['bottom'] },
    ] },
    { name: 'neck', parent: 'body', pivot: [0, 18, -12], cubes: [{ from: [-6.5, 10.5, -18], size: [13, 13, 7] }] },
    { name: 'head', parent: 'neck', pivot: [0, 17, -17], cubes: [
      { from: [-5, 10.5, -27], size: [10, 10, 10] },
      { from: [-4, 9.5, -34], size: [8, 8, 8] },
    ] },
    // The great horn, curving back as it narrows, and the small one behind it.
    { name: 'horn', parent: 'head', pivot: [0, 17.5, -32], rest: [-14, 0, 0], cubes: [{ from: [-1.5, 16.5, -34], size: [3, 4, 4] }] },
    { name: 'horn2', parent: 'horn', pivot: [0, 20.5, -32], rest: [20, 0, 0], cubes: [{ from: [-1, 19.5, -33.5], size: [2, 4, 3] }] },
    { name: 'horn3', parent: 'horn2', pivot: [0, 23.5, -32], rest: [22, 0, 0], cubes: [{ from: [-0.5, 22.8, -33], size: [1, 4, 2] }] },
    { name: 'hornlet', parent: 'head', pivot: [0, 20, -26], rest: [6, 0, 0], cubes: [{ from: [-1, 19.5, -27], size: [2, 3, 3] }, { from: [-0.5, 22.5, -26.5], size: [1, 1.5, 2], texels: [1, 2, 2], skip: ['bottom'] }] },
    { name: 'jaw', parent: 'head', pivot: [0, 10.5, -22], cubes: [{ from: [-3.5, 7.5, -33], size: [7, 3, 12] }] },
    { name: 'earR', parent: 'head', pivot: [3.5, 20, -19], rest: [0, 0, -18], cubes: [{ from: [2, 19.5, -19.5], size: [3, 5, 1] }] },
    { name: 'earL', parent: 'head', pivot: [-3.5, 20, -19], rest: [0, 0, 18], cubes: [{ from: [-5, 19.5, -19.5], size: [3, 5, 1] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 21, 15.5], cubes: [{ from: [-0.5, 20.5, 15.5], size: [1, 1, 8] }, { from: [-1, 20, 22], size: [2, 2, 3] }] },
    ...legs(RHINO_RIG),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1], p[2], 5, 1301), g = noise3(p[0], p[1], p[2], 1.5, 1302);
    if (part.startsWith('horn')) {
      const tip = clamp01((p[1] - 17) / 12);
      return shade(grain(mix(rgb(0x5d5348), rgb(0x2e2822), tip), p, 0.16, 1303), face, u, v, w, h, 0.05);
    }
    const under = part === 'body' ? (face === 'bottom' ? 1 : clamp01((13 - p[1]) / 5)) : 0;
    let c = mix(mix(rgb(0x918c86), rgb(0x77716b), n), rgb(0x9f8f84), under * 0.6);
    if (g > 0.7) c = mul(c, 0.9);
    if (part === 'body') {
      // Folds: behind the shoulder, before the haunch, and one over the back of the neck.
      for (const z of [-0.5, 7.5, -12.5]) if (Math.abs(p[2] - z - Math.sin(p[1] * 0.35) * 0.9) < 0.62 && face !== 'front') c = mul(c, 0.66);
      if (face !== 'top' && face !== 'bottom' && Math.abs(p[1] - 14 - Math.sin(p[2] * 0.4)) < 0.6 && p[2] > 8) c = mul(c, 0.72);
      // Mud it has been lying in.
      if (p[1] < 12.5 && hash3(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]), 1304) > 0.55) c = mix(c, rgb(0x6d5238), 0.6);
    }
    if (part.startsWith('leg')) {
      if (!part.endsWith('3') && (p[1] < 6.6 && p[1] > 5.6)) c = mul(c, 0.72);
      if (part.endsWith('3')) { if (face === 'front' && v === h - 1) return u % 2 === 0 ? rgb(0x3a332c) : rgb(0xa89c8a); c = mix(c, rgb(0x6d5238), 0.35); }
    }
    if (part === 'head') {
      if (cube === 0 && (face === 'left' || face === 'right')) {
        // (Counted from the back of the head to the front.)
        const at = face === 'right' ? u : w - 1 - u;
        if (v === 3 && at === w - 3) return rgb(0x0d0b0a);
        if ((v === 2 || v === 4) && at === w - 3 || v === 3 && at === w - 2) c = mul(c, 0.68);
      }
      if (cube === 1) {
        if ((face === 'left' || face === 'right') && v === 3 && (face === 'right' ? u : w - 1 - u) === w - 2) return rgb(0x2c2622); // nostril
        if (v >= h - 2 && face !== 'top' && face !== 'bottom') c = mix(c, rgb(0xa8938a), 0.5);
        if (face === 'bottom') return shade(rgb(0xb77c76), face, u, v, w, h, 0);
      }
    }
    if (part === 'jaw') { if (face === 'top') return shade(rgb(0xb0706c), face, u, v, w, h, 0); c = mix(c, rgb(0xa8938a), 0.55); }
    if (part.startsWith('ear')) { if (v === 0 && u !== 1) return null; c = face === 'front' && u === 1 ? rgb(0xa88880) : c; }
    if (part === 'tail1' && cube === 1) return shade(grain(DARK, p, 0.3, 1305), face, u, v, w, h, 0);
    return shade(grain(c, p, 0.09, 1306), face, u, v, w, h, 0.16);
  },
};

// --- Anaconda ------------------------------------------------------------------------------

/** Its joints from the head back: how far along each begins and ends, how wide and how high it is there. */
const COILS: readonly [name: string, z0: number, z1: number, wide: number, high: number][] = [
  ['f3', -32, -24, 6, 6], ['f2', -24, -15, 8, 7], ['f1', -15, -5, 9, 8], ['body', -5, 5, 10, 8.5],
  ['b1', 5, 15, 10, 8.5], ['b2', 15, 24, 9, 8], ['b3', 24, 32, 7, 7], ['b4', 32, 39, 5, 5], ['b5', 39, 46, 3, 3],
];
export const ANACONDA: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 4, 0], cubes: [{ from: [-5, 0, -5], size: [10, 8.5, 10], texels: [10, 9, 10] }] },
    ...(['f1', 'f2', 'f3'] as const).map((name, i): PartDef => {
      const [, z0, z1, wide, high] = COILS.find((c) => c[0] === name)!;
      return { name, parent: i ? `f${i}` : 'body', pivot: [0, 4, z1], cubes: [{ from: [-wide / 2, 0, z0 - 1], size: [wide, high, z1 - z0 + 1] }] };
    }),
    { name: 'head', parent: 'f3', pivot: [0, 3.5, -32], cubes: [
      { from: [-3.5, 2, -38], size: [7, 4, 7] }, { from: [-2.5, 2, -42], size: [5, 3, 4] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 2.2, -33], cubes: [{ from: [-3, 0.5, -38], size: [6, 1.5, 6], texels: [6, 2, 6] }, { from: [-2, 0.5, -41.5], size: [4, 1.5, 4], texels: [4, 2, 4] }] },
    { name: 'tongue', parent: 'head', pivot: [0, 2, -41], cubes: [{ from: [-1, 2, -46], size: [2, 0.1, 5], texels: [3, 1, 5], skip: ['front', 'back', 'left', 'right'] }] },
    ...(['b1', 'b2', 'b3', 'b4', 'b5'] as const).map((name, i): PartDef => {
      const [, z0, z1, wide, high] = COILS.find((c) => c[0] === name)!;
      return { name, parent: i ? `b${i}` : 'body', pivot: [0, 4, z0], cubes: [{ from: [-wide / 2, 0, z0 - 1], size: [wide, high, z1 - z0 + 1] }] };
    }),
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    if (part === 'tongue') return v < 2 ? (u === 1 ? null : rgb(0x241418)) : u === 1 ? rgb(0x4a2028) : null;
    const n = noise3(p[0], p[1], p[2], 3, 1311), [a, b] = around(face, p, 8, 5), low = face === 'bottom' ? 1 : clamp01((3 - p[1]) / 2.2);
    let c = mix(mix(rgb(0x6a7138), rgb(0x545a2a), n), rgb(0xb9ac62), low * 0.85);
    if (part === 'head' || part === 'jaw') {
      if (part === 'jaw' && face === 'top') return shade(rgb(0xd69a92), face, u, v, w, h, 0);
      if (part === 'head' && face === 'bottom') return shade(rgb(0xd69a92), face, u, v, w, h, 0);
      if (part === 'head' && (face === 'left' || face === 'right')) {
        // A dark stripe through the eye, orange above it.
        if (p[2] < -36.6 && p[2] > -37.8 && p[1] > 4 && p[1] < 5) return rgb(0x0b0b08);
        if (p[1] > 3 && p[1] < 4.2 && p[2] > -38) return rgb(0x23220f);
        if (p[1] >= 5 && p[2] > -37) c = rgb(0xa06a2c);
      }
      if (part === 'head' && face === 'top' && Math.abs(p[0]) < 1.2) c = mul(c, 0.7);
      if (part === 'head' && face === 'front' && v === 1 && (u === 1 || u === w - 2) && p[2] < -41) return DARK;
      return shade(grain(c, p, 0.1, 1312), face, u, v, w, h, 0.1);
    }
    // Black ovals in pairs down the back, and yellow-eyed ones along the sides.
    if (face === 'top' || p[1] > 6) {
      const row = Math.floor(p[2] / 5.4 + 100), z = (((p[2] / 5.4) % 1) + 1) % 1 - 0.5, x = Math.abs(Math.abs(p[0]) - 2.2 - (hash3(row, side(p), 1, 1313) - 0.5)) / 1.9;
      if (Math.hypot(z * 2.5, x) < 0.92 || (face !== 'top' && Math.abs(z) < 0.3)) return shade(grain(rgb(0x1d1d10), p, 0.2, 1314), face, u, v, w, h, 0.05);
    } else if (face === 'left' || face === 'right') {
      const s = spots(a + side(p) * 3, 3.4, 5, 1315), d = Math.hypot(s.d, (b - 3.6) * 0.8);
      if (d < 0.9) return rgb(0xc3ab4a);
      if (d < 1.9) return rgb(0x1d1d10);
    }
    // Scales.
    if ((Math.floor(p[2] + 100) + Math.floor(p[0] + p[1] + 100)) % 2 === 0) c = mul(c, 0.93);
    return shade(grain(c, p, 0.08, 1316), face, u, v, w, h, 0.12);
  },
};

export interface SnakeLook { t: number; /** How far the wave has run, how strongly it goes. */ wave: number; go: number; /** Rolled up at rest. */ coil: number; float: number; feed: number; warn: number; head: number; pitch: number; strike: number; rise: number; fall: number; side: number; hurt: number; dying: boolean }
const FORE = ['f1', 'f2', 'f3', 'head'] as const, HIND = ['b1', 'b2', 'b3', 'b4', 'b5'] as const;
/** A wave runs down it from the head; at rest it lies in a ring; what it catches it winds itself round. */
export function poseAnaconda(p: Pose, s: SnakeLook): void {
  const phase = s.wave * TAU, breath = Math.sin(s.t * 0.06), body = p.get('body'), head = p.get('head'), jaw = p.get('jaw'), tongue = p.get('tongue');
  const hit = s.strike < 0 ? 0 : Math.sin(Math.min(1, s.strike) * Math.PI), calm = 1 - Math.max(s.coil, s.fall);
  // Which way each joint heads, from the head (0) back to the tail's end (9): a joint's own angle is what it turns against the one before.
  const heading = (i: number): number => {
    const swing = Math.sin(phase - i * 0.95) * (0.14 + s.go * 0.5) * (i < 2 ? 0.35 + i * 0.2 : 1) * calm + Math.sin(s.t * 0.035 - i * 0.7) * 0.06 * calm;
    return swing + (4 - i) * (s.coil * 0.78 + s.fall * 0.98 * s.side * (1 - s.coil));
  };
  let was = heading(4);
  body.ry = was;
  FORE.forEach((name, i) => { const h = heading(3 - i); p.get(name).ry = h - was; was = h; });
  was = heading(4);
  HIND.forEach((name, i) => { const h = heading(5 + i); p.get(name).ry = h - was; was = h; });
  // In a ring the forepart lies on top of the tail, and the head on that.
  const f1 = p.get('f1'), f2 = p.get('f2'), f3 = p.get('f3');
  f1.rx = s.coil * 0.16 + s.warn * 0.28 + s.rise * 0.3 + hit * 0.12; f2.rx = s.coil * 0.2 + s.warn * 0.42 + s.rise * 0.45 + hit * 0.1; f3.rx = -s.coil * 0.12 - s.warn * 0.25 - s.rise * 0.35 - hit * 0.12;
  head.rx = -s.coil * 0.24 - s.warn * 0.45 - s.rise * 0.35 + breath * 0.02 - s.pitch * 0.5 * calm;
  head.ry += s.head * 0.5 * (1 - s.coil * 0.6);
  body.oy = breath * 0.1 + s.float * Math.sin(s.t * 0.05) * 0.5;
  body.oz = -hit * 7 + s.rise * 5 - s.fall * 9;
  body.ox = -s.fall * 10 * s.side;
  // It tightens in pulses.
  if (s.fall > 0) { const squeeze = 1 + Math.sin(s.t * 0.55) * 0.035 * s.fall; f1.scale = squeeze; p.get('b1').scale = squeeze; }
  jaw.rx = -s.warn * 0.7 - Math.max(hit, s.rise) * 1.05 - s.fall * 0.25 - (s.feed > 0.1 ? (Math.sin(s.t * 0.5) * 0.5 + 0.5) * 0.5 * s.feed : 0);
  // The tongue: out, a flutter, and in again.
  const lick = s.t % 70, out = lick < 14 && s.feed < 0.1 ? Math.sin((lick / 14) * Math.PI) : 0;
  tongue.oz = 5.5 - out * 5.5; tongue.rx = Math.sin(s.t * 1.9) * 0.3 * out;
  if (s.hurt > 0 && !s.dying) { head.ry += Math.sin(s.hurt * 1.4) * 0.2; jaw.rx -= s.hurt * 0.05; }
  if (s.dying) { jaw.rx = -0.4; tongue.oz = 1; }
}

// --- Orca ----------------------------------------------------------------------------------------

export const ORCA: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 9, -2], cubes: [
      { from: [-7.5, 1.5, -14], size: [15, 15, 13] },
      { from: [-7, 2, -1], size: [14, 14, 11], skip: ['front'] },
      { from: [-0.5, 16, -5], size: [1, 14, 11], skip: ['bottom', 'front', 'back', 'top'] },
    ] },
    { name: 'head', parent: 'body', pivot: [0, 9, -13], cubes: [
      { from: [-6.5, 5, -23], size: [13, 11, 10] },
      { from: [-5, 5, -29], size: [10, 9, 7] },
      { from: [-3.5, 5, -32], size: [7, 6, 4] },
      { from: [-4, 4.5, -30.5], size: [8, 1, 12], skip: ['top', 'bottom', 'back'] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 5, -18], cubes: [
      { from: [-6, 2, -23], size: [12, 3, 10] }, { from: [-4, 2.5, -30.5], size: [8, 2.5, 8], texels: [8, 3, 8] },
      { from: [-3.5, 5, -30], size: [7, 1, 11], skip: ['top', 'bottom', 'back'] },
    ] },
    { name: 'finR', parent: 'body', pivot: [7, 4, -9], rest: [0, 0, -28], cubes: [{ from: [6, 3.5, -12], size: [12, 1, 8] }] },
    { name: 'finL', parent: 'body', pivot: [-7, 4, -9], rest: [0, 0, 28], cubes: [{ from: [-18, 3.5, -12], size: [12, 1, 8] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 9, 9], cubes: [{ from: [-5.5, 3.5, 9], size: [11, 11, 11], skip: ['front'] }] },
    { name: 'tail2', parent: 'tail1', pivot: [0, 9, 19], cubes: [{ from: [-3, 5.5, 19], size: [6, 7, 11], skip: ['front'] }] },
    { name: 'fluke', parent: 'tail2', pivot: [0, 9, 29], cubes: [{ from: [-11, 8.5, 27], size: [22, 1, 10], skip: ['front', 'back', 'left', 'right'] }] },
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const black = mix(rgb(0x15181d), rgb(0x1f242b), noise3(p[0], p[1], p[2], 5, 1321)), white = rgb(0xf0f3f4), flat = face === 'left' || face === 'right';
    if (part === 'fluke') {
      const x = Math.abs(p[0]), z = p[2] - 27;
      if (z < x * 0.62 - 1.2 || z > 7.4 + x * 0.24 - (x < 1.2 ? 2.4 : 0) || (x > 10 && z < 6.4)) return null;
      return grain(face === 'bottom' && x > 1 && z < 7.5 ? white : black, p, 0.05, 1322);
    }
    if (part === 'body' && cube === 2) {
      // The tall fin, straight up and a little back.
      const y = p[1] - 16, z = p[2] + 5;
      if (z < y * 0.42 - 0.2 || z > 9.4 - y * 0.18 + Math.max(0, 3 - y) * 0.4) return null;
      return grain(z < y * 0.42 + 1 ? mul(black, 1.5) : black, p, 0.05, 1323);
    }
    if (part.startsWith('fin')) {
      const x = Math.abs(p[0]) - 6, z = p[2] + 12;
      if (face !== 'top' && face !== 'bottom') return null;
      if (z < Math.max(0, x - 8) * 0.9 - 0.2 || z > 7.8 - Math.max(0, x - 7) * 0.5) return null;
      return grain(black, p, 0.06, 1324);
    }
    if (part === 'head' && cube === 3 || part === 'jaw' && cube === 2) return u % 2 === 0 ? rgb(0xf3efdf) : null;
    if (part === 'jaw' && face === 'top' || part === 'head' && face === 'bottom') return shade(rgb(0xc9837f), face, u, v, w, h, 0);
    let c = black;
    if (face === 'bottom') c = part === 'tail2' ? black : white;
    // White chin, breast and belly; a tongue of white that runs up each flank behind; the patch behind the eye; the grey saddle.
    else if (part === 'jaw') c = white;
    else if (part === 'body' && p[1] < 3.2 + (cube === 1 ? 1 : 0)) c = white;
    if (flat && (part === 'body' || part === 'tail1')) {
      const z = p[2] - 1, y = p[1];
      if (z > 0 && z < 17 && y < 4 + z * 0.34 && y > (z - 7) * 0.62 + 2.4) c = white;
    }
    if (part === 'head' && cube === 0 && flat && ((p[2] + 18.4) / 3.6) ** 2 + ((p[1] - 12.2 - (p[2] + 18) * -0.12) / 1.7) ** 2 < 1) c = white;
    if (part === 'head' && cube === 0 && flat && p[2] < -21.4 && p[2] > -22.7 && p[1] > 9 && p[1] < 10.2) return rgb(0x06070a);
    if (part === 'body' && cube === 1 && p[2] > 2.5 && p[2] < 9 && p[1] > 13 - Math.abs(p[2] - 6) * 0.3 && (face === 'top' || flat)) c = mix(black, rgb(0x8b949c), face === 'top' && Math.abs(p[0]) < 1.4 ? 0.25 : 0.7);
    if (part === 'head' && cube === 0 && face === 'top' && Math.abs(p[0]) < 1 && p[2] > -17 && p[2] < -15) return rgb(0x07080a); // blowhole
    return shade(grain(c, p, 0.05, 1325), face, u, v, w, h, 0.1);
  },
};

// --- Blue whale -------------------------------------------------------------------------------------

/** Painted twice as finely as it is built: it is drawn more than three times as large as other animals. */
const fine = (from: P3, size: P3, skip?: Face[]): CubeDef => ({ from, size, texels: [Math.ceil(size[0] * 2), Math.ceil(size[1] * 2), Math.ceil(size[2] * 2)], ...(skip ? { skip } : {}) });
/** The greatest animal there has ever been: a head a quarter of its length, a pleated throat, long flippers, a tiny fin far back and a fluke five blocks across. */
export const BLUE_WHALE: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 10, 0], cubes: [
      fine([-9.5, 1.5, -24], [19, 17, 26]),
      fine([-9, 2, 2], [18, 16, 22], ['front']),
      fine([-7, 18.5, -22], [14, 1.5, 40], ['bottom']),
    ] },
    { name: 'head', parent: 'body', pivot: [0, 9, -23], cubes: [
      fine([-9, 8, -44], [18, 10, 21], ['back']),
      fine([-7.5, 8, -54], [15, 7.5, 10], ['back']),
      fine([-5, 8, -60], [10, 5, 6], ['back']),
      fine([-1.5, 17.5, -34], [3, 1.5, 8], ['bottom']),
      // The baleen, a dark curtain under the upper jaw.
      fine([-7.5, 4.5, -52], [15, 4, 26], ['top', 'back']),
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 7, -25], cubes: [
      fine([-9.8, 0.5, -44], [19.6, 8, 21], ['back']),
      fine([-8.5, 1.5, -54], [17, 7, 10], ['back']),
      fine([-6, 3, -59], [12, 5, 5], ['back']),
    ] },
    { name: 'finR', parent: 'body', pivot: [9, 6, -15], rest: [0, -28, -13], cubes: [fine([8, 5.5, -19], [20, 1, 8])] },
    { name: 'finL', parent: 'body', pivot: [-9, 6, -15], rest: [0, 28, 13], cubes: [fine([-28, 5.5, -19], [20, 1, 8])] },
    { name: 'tail1', parent: 'body', pivot: [0, 10.5, 23], cubes: [
      fine([-7, 3.5, 23], [14, 13.5, 21], ['front']),
      fine([-0.5, 17, 36], [1, 3.5, 6], ['bottom', 'front', 'back', 'top']),
    ] },
    { name: 'tail2', parent: 'tail1', pivot: [0, 10.5, 43], cubes: [fine([-4.5, 5.5, 43], [9, 10, 14], ['front'])] },
    { name: 'tail3', parent: 'tail2', pivot: [0, 10.5, 56], cubes: [fine([-2, 7.5, 56], [4, 6, 11], ['front'])] },
    { name: 'fluke', parent: 'tail3', pivot: [0, 10.5, 66], cubes: [fine([-17, 10, 64], [34, 1, 15], ['front', 'back', 'left', 'right'])] },
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const n = noise3(p[0], p[1], p[2], 6, 1331), m = noise3(p[0] * 1.3, p[1] * 1.3, p[2] * 0.8, 1.7, 1332), flat = face === 'left' || face === 'right';
    // Blue-grey, mottled with paler blotches.
    let c = mix(rgb(0x7299b6), rgb(0x557d9b), n);
    if (m > 0.62) c = mix(c, rgb(0xa9c3d2), clamp01((m - 0.62) * 5) * 0.6); else if (m < 0.3) c = mul(c, 0.86);
    if (part === 'fluke') {
      const x = Math.abs(p[0]), z = p[2] - 64;
      if (z < x * 0.58 - 1.5 || z > 9.6 + x * 0.26 - Math.max(0, 2.4 - x) * 1.6 || (x > 16 && z < 9.5)) return null;
      if (z > 8.4 + x * 0.26) c = mul(c, 0.7);
      return grain(face === 'bottom' ? mix(c, rgb(0x9fb6c3), 0.35) : c, p, 0.06, 1333);
    }
    if (part.startsWith('fin')) {
      const x = Math.abs(p[0]) - 8, z = p[2] + 19;
      if (face !== 'top' && face !== 'bottom') return x < 15 && (face === 'front' || face === 'back') ? grain(mul(c, 0.85), p, 0.06, 1334) : null;
      if (z < Math.max(0, x - 9) * 0.45 - 0.2 || z > 7.8 - x * 0.12) return null;
      return grain(face === 'bottom' ? rgb(0xb9cad2) : c, p, 0.06, 1334);
    }
    if (part === 'tail1' && cube === 1) {
      const y = p[1] - 17, z = p[2] - 36;
      return !flat || z < y * 1.1 || z > 5.8 ? null : grain(mul(c, 0.9), p, 0.06, 1335);
    }
    if (part === 'head' && cube === 4) {
      // Plates, one beside the other, frayed below.
      if (face === 'bottom') return shade(rgb(0x7d4b4a), face, u, v, w, h, 0);
      if (v >= h - 2 && hash3(u, v, 1, 1336) > 0.55) return null;
      return u % 2 === 0 ? rgb(0x1a1d22) : rgb(0x343b44);
    }
    if (part === 'jaw' && face === 'top') return shade(mix(rgb(0xa86a68), rgb(0x8d5552), n), face, u, v, w, h, 0);
    if (part === 'head' && face === 'bottom') return shade(rgb(0x8d5552), face, u, v, w, h, 0);
    // The throat and the breast are pleated, all the way to the navel.
    const pleats = part === 'jaw' || (part === 'body' && cube === 0 && p[1] < 8);
    if (pleats) {
      const pale = clamp01((7 - p[1]) / 6);
      c = mix(c, rgb(0xc3d6df), pale * 0.6);
      const line = face === 'bottom' || face === 'front' ? Math.floor((p[0] + 40) * 2) % 3 === 0 : p[1] < 6.5 && Math.floor((p[1] + 40) * 2) % 3 === 0;
      if (line) c = mul(c, 0.62);
    } else if (face === 'bottom') c = mix(c, rgb(0x9fb6c3), 0.5);
    if (part === 'head' && cube <= 2 && flat && p[1] < 8.7) c = mul(c, 0.7); // the lip
    // A small eye, low and far back, at the corner of the mouth.
    if (part === 'head' && cube === 0 && flat) {
      const d = Math.hypot(p[2] + 27, p[1] - 9.8);
      if (d < 0.8) return d < 0.45 ? rgb(0x050608) : rgb(0x1d2a35);
      if (d < 1.3) c = mul(c, 0.72);
    }
    if (part === 'head' && cube === 3) { c = mul(c, 0.86); if (face === 'top' && p[2] > -31 && p[2] < -28 && Math.abs(Math.abs(p[0]) - 0.6) < 0.4) return rgb(0x0b0f14); }
    // Barnacles and old scars, few and far between.
    if (hash3(Math.floor(p[0] * 2), Math.floor(p[1] * 2), Math.floor(p[2] * 2), 1337) > 0.993) c = mix(c, rgb(0xd6dcda), 0.75);
    return shade(grain(c, p, 0.07, 1338), face, u, v, w, h, 0.08);
  },
};

export interface WhaleLook { t: number; /** How far it has swum, in strokes, and how hard it swims (0 to 1). */ stroke: number; effort: number; gulp: number; head: number; strike: number; rise: number; fall: number; warn: number; side: number; hurt: number; dying: boolean; great: boolean }
/** Whales beat their tails up and down: the wave is small at the head and widest at the fluke. */
export function poseWhale(p: Pose, s: WhaleLook): void {
  const wave = s.stroke * TAU, k = s.dying ? 0 : 0.45 + 0.55 * s.effort, body = p.get('body'), head = p.get('head'), jaw = p.get('jaw'), much = s.great ? 0.7 : 1;
  const beat = (lag: number, a: number): number => Math.sin(wave - lag) * a * k * much;
  body.rx = beat(0.2, 0.05); head.rx = -beat(0, 0.07); head.ry = s.head * 0.25;
  body.oy = Math.sin(wave - 1.6) * 0.5 * k;
  const back = s.great ? ['tail1', 'tail2', 'tail3', 'fluke'] : ['tail1', 'tail2', 'fluke'], hit = s.strike < 0 ? 0 : Math.sin(Math.min(1, s.strike) * Math.PI);
  back.forEach((name, i) => { p.get(name).rx = beat(1 + i * 0.75, 0.13 + i * (s.great ? 0.06 : 0.11)); });
  const paddle = Math.sin(s.t * (s.great ? 0.03 : 0.055)) * 0.12 + s.effort * 0.1;
  p.get('finR').rz = -paddle; p.get('finL').rz = paddle; p.get('finR').ry = -s.effort * 0.2; p.get('finL').ry = s.effort * 0.2;
  jaw.rx = -Math.max(0, Math.sin(s.t * 0.04)) * 0.02 - s.gulp * (s.great ? 0.62 : 0.4) - s.warn * 0.4;
  head.rx += s.gulp * (s.great ? 0.16 : 0.1);
  if (s.great) {
    // It strikes with the tail: all of it swings up, or round, and comes down flat.
    const up = hit * 0.24 + s.rise * 0.42 - s.fall * 0.3;
    body.rx -= up * 0.3; back.forEach((name, i) => { const e = p.get(name); e.rx -= up * (0.6 + i * 0.28); e.ry += hit * 0.16 * s.side; });
    body.ry = hit * 0.1 * s.side;
  } else {
    // Mouth open and a shake of the head; or up from below with the back arched and over.
    head.rx += hit * 0.22 + s.rise * 0.35 - s.fall * 0.2; jaw.rx -= hit * 0.7 + s.rise * 0.85 + s.fall * 0.15;
    head.ry += Math.sin(s.t * 2) * 0.16 * s.fall;
    body.oz = -hit * 3 - s.fall * 6; body.oy += s.fall * 4 - s.rise * 2; body.rx += s.rise * -0.3 + s.fall * 0.5;
    p.get('tail1').rx -= s.fall * 0.35 - s.rise * 0.3; p.get('fluke').rx += s.rise * 0.4;
  }
  if (s.hurt > 0 && !s.dying) { head.ry += Math.sin(s.hurt * 1.2) * 0.07; body.rz = Math.sin(s.hurt * 1.2) * 0.04; }
  if (s.dying) jaw.rx = -0.3;
}

// --- Eagle -----------------------------------------------------------------------------------------

/** A bald eagle, or a young one still brown all over. */
export const eagleModel = (skin: string): ModelDef => ({
  parts: [
    { name: 'body', pivot: [0, 8, 1], cubes: [{ from: [-3, 5.5, -5], size: [6, 6, 11] }] },
    { name: 'neck', parent: 'body', pivot: [0, 9.5, -4], cubes: [{ from: [-2, 7.5, -8], size: [4, 5, 5] }] },
    { name: 'head', parent: 'neck', pivot: [0, 10.5, -7.5], cubes: [
      { from: [-2, 9, -12], size: [4, 4, 5] },
      { from: [-1, 9.5, -14], size: [2, 2, 2] }, { from: [-0.5, 8.5, -14.5], size: [1, 2, 1] },
    ] },
    { name: 'jaw', parent: 'head', pivot: [0, 9.3, -11.5], cubes: [{ from: [-0.5, 8.7, -13.3], size: [1, 0.8, 2], texels: [1, 1, 2] }] },
    { name: 'tail1', parent: 'body', pivot: [0, 9.5, 5], cubes: [{ from: [-4, 9, 4], size: [8, 1, 9], skip: ['front', 'back', 'left', 'right'] }] },
    // Spread wings, each of an arm and a hand with its fingers; and the same folded, against the sides.
    ...([['R', 1], ['L', -1]] as const).flatMap(([n, s]): PartDef[] => [
      { name: `wing${n}`, parent: 'body', pivot: [2.5 * s, 10.5, -3], cubes: [{ from: [s > 0 ? 2.5 : -13.5, 10, -5], size: [11, 1, 10] }] },
      { name: `hand${n}`, parent: `wing${n}`, pivot: [13.5 * s, 10.5, -3], cubes: [{ from: [s > 0 ? 13.5 : -26.5, 10, -5], size: [13, 1, 10], skip: ['front', 'back', 'left', 'right'] }] },
      { name: `fold${n}`, parent: 'body', pivot: [3 * s, 10.5, -4], cubes: [{ from: [s > 0 ? 2.6 : -3.6, 5.5, -5], size: [1, 6, 15] }] },
      { name: `leg${n}`, pivot: [1.6 * s, 6.5, 1.5], cubes: [{ from: [1.6 * s - 1.5, 2.5, 0], size: [3, 4.5, 3], texels: [3, 5, 3] }, { from: [1.6 * s - 0.5, 0.5, 1], size: [1, 2.5, 1], texels: [1, 3, 1] }] },
      { name: `claw${n}`, parent: `leg${n}`, pivot: [1.6 * s, 0.8, 1.5], cubes: [{ from: [1.6 * s - 1.5, 0, -1.5], size: [3, 1, 5] }] },
    ]),
  ],
  paint(part, cube, face, u, v, w, h, p) {
    const young = skin === 'young', n = noise3(p[0], p[1], p[2], 2.6, 1341);
    const brown = mix(rgb(0x4a3323), rgb(0x33231a), n), white = young ? mix(rgb(0x5f4632), rgb(0x3f2d20), n) : rgb(0xf5f3ec), gold = young ? rgb(0x4a4038) : rgb(0xf2b52a);
    if (part.startsWith('claw')) return face === 'top' || face === 'bottom' ? ((u !== 1 || p[2] > 2.5) && p[2] > 0.6 && u !== 1 ? null : p[2] < -0.6 || p[2] > 2.5 ? rgb(0x1a1512) : rgb(0xe0a527)) : face === 'front' ? rgb(0x1a1512) : rgb(0xe0a527);
    if (part.startsWith('leg')) return cube ? rgb(0xe0a527) : shade(grain(mul(brown, 1.1), p, 0.2, 1342), face, u, v, w, h, 0.1);
    if (part === 'jaw' || (part === 'head' && cube > 0)) return shade(cube === 2 && v > 0 ? mul(gold, 0.86) : gold, face, u, v, w, h, 0.05);
    if (part === 'head') {
      if ((face === 'left' || face === 'right') && v === 1 && (face === 'right' ? u : w - 1 - u) === w - 2) return rgb(0x1a1408);
      if ((face === 'left' || face === 'right') && v === 1 && (face === 'right' ? u : w - 1 - u) === w - 1) return rgb(0xe9c23a);
      if ((face === 'left' || face === 'right') && v === 0 && (face === 'right' ? u : w - 1 - u) >= w - 3) return mul(white, 0.76); // the brow
      return shade(grain(white, p, 0.05, 1343), face, u, v, w, h, 0.08);
    }
    if (part === 'neck') return shade(grain(p[2] > -4.4 && hash3(Math.floor(p[0]), Math.floor(p[1]), 1, 1344) > 0.4 ? brown : white, p, 0.05, 1344), face, u, v, w, h, 0.08);
    if (part === 'tail1') {
      const z = p[2] - 4, x = Math.abs(p[0]);
      if (x > 1.6 + z * 0.3 || z > 8.6 - x * 0.35) return null;
      return grain(Math.floor(p[0] + 20) % 2 === 0 ? white : mul(white, 0.88), p, 0.05, 1345);
    }
    if (part.startsWith('wing') || part.startsWith('hand')) {
      const x = Math.abs(p[0]) - 2.5, z = p[2] + 5;
      if (face !== 'top' && face !== 'bottom') return z < 2 || face !== 'front' ? (part.startsWith('wing') && face === 'front' ? brown : null) : null;
      // Broad to the wrist, then six fingers with air between them.
      const front = part.startsWith('hand') ? Math.max(0, x - 13) * 0.16 : 0.4 - Math.min(0.4, x * 0.1), end = part.startsWith('hand') ? 9.6 - Math.max(0, x - 12) * 0.34 : 9.7 - (x < 1 ? 1 : 0);
      if (z < front || z > end) return null;
      if (part.startsWith('hand') && x > 17 && (Math.floor(z) % 2 === 1)) return null;
      const quill = z > 4.4, bar = Math.floor(x) % 2 === 0;
      return grain(quill ? mix(rgb(0x231812), rgb(0x3a281c), bar ? 0.75 : 0.1) : face === 'bottom' ? mul(brown, 0.85) : mix(brown, rgb(0x6a4c33), Math.floor(z) % 2 === 0 && hash3(Math.floor(x), Math.floor(z), 2, 1346) > 0.45 ? 0.7 : 0), p, 0.12, 1347);
    }
    if (part.startsWith('fold')) {
      const y = p[1] - 5.5, z = p[2] + 5;
      if (face === 'left' || face === 'right') { if (y < z * 0.24 - 0.4 || y < 1.2 - z * 0.6 || (z > 11.5 && y > 5.4 - (z - 11.5) * 0.3)) return null; } else if (z > 11) return null;
      return grain(z > 6 || y < 2 ? mix(rgb(0x231812), rgb(0x3a281c), Math.floor(y + z * 0.24) % 2 ? 0.7 : 0.1) : mix(brown, rgb(0x6a4c33), hash3(Math.floor(y), Math.floor(z), 3, 1348) > 0.55 ? 0.7 : 0), p, 0.12, 1349);
    }
    return shade(grain(young && n > 0.6 ? mix(brown, rgb(0x8a7258), 0.5) : hash3(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]), 1350) > 0.7 ? mix(brown, rgb(0x6a4c33), 0.7) : brown, p, 0.14, 1351), face, u, v, w, h, 0.14);
  },
});

export interface EagleLook { t: number; /** On the wing, stooping (0 to 1). */ air: number; stoop: number; /** The beat of its wings and how hard they beat. */ beat: number; flap: number; bank: number; pitch: number; head: number; gait: number; go: number; lie: number; feed: number; big: number; strike: number; rise: number; fall: number; hurt: number; dying: boolean }
export function poseEagle(p: Pose, s: EagleLook): void {
  const body = p.get('body'), neck = p.get('neck'), head = p.get('head'), tail = p.get('tail1'), jaw = p.get('jaw');
  const air = s.dying ? 0 : ease(s.air), show = Math.max(air, s.big), down = 1 - air, hit = s.strike < 0 ? 0 : Math.sin(Math.min(1, s.strike) * Math.PI), grab = Math.max(hit, s.rise, s.fall);
  // Upright on its perch, level in the air, head down in a stoop.
  const stand = (52 - s.feed * 34 - s.lie * 14) * Math.PI / 180;
  body.rx = stand * down * (s.dying ? 0.3 : 1) - s.pitch * air + grab * 0.75 * air;
  body.rz = s.bank * air + Math.sin(s.gait * TAU) * 0.09 * s.go * down;
  body.oy = (1.4 - s.lie * 3.4) * down + Math.sin(s.t * 0.08) * 0.12 * down - Math.sin(s.beat * TAU) * 0.7 * s.flap * air;
  const level = -body.rx;
  neck.rx = level * 0.35 * down - s.feed * 0.75 + s.lie * -0.1; head.rx = level * 0.65 * down - s.pitch * 0.5 * down - s.feed * 0.5 - s.stoop * 0.12 + air * 0.08;
  neck.ry = s.head * 0.4 * down; head.ry = s.head * 0.6 * down + (s.t % 120 < 40 ? Math.sin((s.t % 120) / 40 * TAU) * 0.35 : 0) * down * (1 - s.feed);
  jaw.rx = -s.big * 0.6 - hit * 0.6 - (s.feed > 0.1 ? Math.max(0, Math.sin(s.t * 0.7)) * 0.5 * s.feed : 0);
  tail.rx = 0.1 * air - 0.35 * down + grab * 0.4 * air; tail.rz = -s.bank * 0.5 * air; tail.scale = 1 - s.stoop * 0.25;
  for (const [n, d] of [['R', 1], ['L', -1]] as const) {
    const wing = p.get(`wing${n}`), hand = p.get(`hand${n}`), fold = p.get(`fold${n}`), leg = p.get(`leg${n}`), claw = p.get(`claw${n}`);
    // Spread wide with the tips up as it soars; the hand follows the arm a little later; swept back and half shut in a stoop.
    const w = s.beat * TAU, up = Math.sin(w) * 0.62 * s.flap, late = Math.sin(w - 0.9) * 0.55 * s.flap;
    wing.rz = d * (up + 0.1 + s.stoop * 0.35 + s.big * 0.5); hand.rz = d * (late + 0.12 - s.stoop * 0.25 + s.big * 0.15);
    wing.ry = -d * (s.stoop * 0.75 + (1 - s.stoop) * 0.04 + grab * -0.2); hand.ry = -d * (s.stoop * 1.05 + 0.05 + s.flap * (0.5 + Math.cos(w) * 0.5) * 0.14);
    wing.rx = Math.cos(w) * 0.16 * s.flap - grab * 0.3;
    // Folded or spread, never both.
    const open = show > 0.3 ? 0.55 + 0.45 * Math.min(1, (show - 0.3) / 0.5) : 0.0001;
    wing.scale = open; fold.scale = show > 0.3 ? 0.0001 : 1;
    fold.rz = -d * 0.04;
    // Walking feet; drawn up under the tail in the air; thrust out ahead for the catch.
    const step = Math.sin(s.gait * TAU + (d > 0 ? 0 : Math.PI)) * 0.6 * s.go;
    leg.rx = step * down + air * (-1.35 + grab * 2.75); leg.oy = body.oy * air + (s.lie * -2.6) * down + air * 1.4; leg.oz = air * (1.5 - grab * 4);
    claw.rx = -step * 0.6 * down + air * (-0.5 + grab * 0.9);
    leg.rz = d * grab * 0.12;
  }
  if (s.hurt > 0 && !s.dying) { head.rz = Math.sin(s.hurt * 1.4) * 0.2; jaw.rx -= s.hurt * 0.05; }
}
