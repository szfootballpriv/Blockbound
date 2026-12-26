import type { ModelDef, Pose, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The camel (after the vanilla proportions): a great body high on four
 * long legs, one hump, and a neck that dips and climbs to the head. The
 * saddle sits around the hump with a bridle and reins to match.
 */
const SAND: RGB = [214, 160, 92], LIGHT: RGB = [232, 188, 126], DARK: RGB = [160, 108, 56], TUFT: RGB = [122, 78, 40], MUZZLE: RGB = [184, 142, 104], EYE: RGB = [26, 18, 14];
const CLOTH: RGB = [172, 50, 42], GOLD: RGB = [236, 188, 70], BLUE: RGB = [46, 92, 140], LEATHER: RGB = [112, 64, 34], IRON: RGB = [190, 190, 194];

/** A camel, or what the desert made of one that died there. */
export function camelModel(dead = false): ModelDef {
  if (dead) return huskOf(camelModel());
  const leg = (x: number, z: number) => [{ from: [x - 2.5, 0, z - 2.5] as [number, number, number], size: [5, 21, 5] as [number, number, number] }];
  return {
    parts: [
      { name: 'body', pivot: [0, 20, 0], cubes: [{ from: [-7.5, 20, -14], size: [15, 12, 27] }] },
      { name: 'hump', parent: 'body', pivot: [0, 32, -0.5], cubes: [{ from: [-4.5, 32, -6], size: [9, 5, 11], skip: ['bottom'] }] },
      { name: 'tail', parent: 'body', pivot: [0, 29, 13], rest: [-6, 0, 0], cubes: [{ from: [-1.5, 15, 13], size: [3, 14, 0] }] },
      { name: 'head', parent: 'body', pivot: [0, 23, -10], cubes: [
        { from: [-3.5, 22, -25], size: [7, 8, 19] }, // the low sweep of the neck
        { from: [-3.5, 30, -25], size: [7, 14, 7] }, // up to the head
        { from: [-2.5, 39, -31], size: [5, 5, 6], skip: ['back'] }, // muzzle
      ] },
      { name: 'earR', parent: 'head', pivot: [3, 43, -19.5], rest: [0, 0, 20], cubes: [{ from: [3, 42.5, -20.5], size: [3, 1, 2] }] },
      { name: 'earL', parent: 'head', pivot: [-3, 43, -19.5], rest: [0, 0, -20], cubes: [{ from: [-6, 42.5, -20.5], size: [3, 1, 2] }] },
      { name: 'legFR', pivot: [4.9, 23, -10.5], cubes: leg(4.9, -10.5) },
      { name: 'legFL', pivot: [-4.9, 23, -10.5], cubes: leg(-4.9, -10.5) },
      { name: 'legBR', pivot: [4.9, 23, 9.5], cubes: leg(4.9, 9.5) },
      { name: 'legBL', pivot: [-4.9, 23, 9.5], cubes: leg(-4.9, 9.5) },
      { name: 'saddle', parent: 'body', pivot: [0, 32, 0], cubes: [
        { from: [-7.5, 20, -14], size: [15, 12, 27], inflate: 0.25 },
        { from: [-4.5, 32, -6], size: [9, 5, 11], inflate: 0.25, skip: ['bottom'] },
        { from: [-3.5, 37.2, -6], size: [7, 3, 11], skip: ['bottom'] },
      ] },
      { name: 'bridle', parent: 'head', pivot: [0, 40, -22], cubes: [
        { from: [-3.5, 30, -25], size: [7, 14, 7], inflate: 0.2 },
        { from: [-2.5, 39, -31], size: [5, 5, 6], inflate: 0.2, skip: ['back'] },
        { from: [2.6, 40, -29], size: [1, 2, 2] },
        { from: [-3.6, 40, -29], size: [1, 2, 2] },
      ] },
      { name: 'reins', parent: 'head', pivot: [0, 41, -28], cubes: [
        { from: [3.6, 38, -28], size: [0, 4, 22] },
        { from: [-3.6, 38, -28], size: [0, 4, 22] },
      ] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      const side = face === 'left' || face === 'right';
      const fore = face === 'right' ? w - 1 - u : u; // 0 at the front, on the sides
      if (part === 'saddle') return saddle(cube, face, u, v, w, h, p, fore);
      if (part === 'bridle') {
        const strap = (c: RGB): RGB => grain(c, p, 0.07);
        if (cube >= 2) return strap(IRON);
        if (face === 'top' || face === 'bottom') return cube === 1 && v === 2 ? strap(CLOTH) : null;
        if (cube === 0) {
          if (face === 'front') return v === 1 ? strap(u % 2 ? GOLD : CLOTH) : null;
          if (face === 'back') return v === 1 ? strap(CLOTH) : null;
          if (v === 1 || (fore === 3 && v > 1 && v < 6) || (v === 6 && fore <= 3)) return strap(CLOTH);
          return fore === 3 && v === 7 ? strap(GOLD) : null; // a tassel at the throat
        }
        return side && (fore === 3 || (v === 3 && fore > 3)) ? strap(CLOTH) : null;
      }
      if (part === 'reins') { const at = fore < 3 ? 1 : fore < 7 ? 2 : fore < 15 ? 3 : 2; return v === at ? grain(mul(CLOTH, 0.8), p, 0.1) : null; }

      const n = noise3(p[0], p[1], p[2], 3.4, 31);
      let c: RGB = mix(SAND, mul(SAND, 0.87), n);
      if (part === 'tail') {
        if (v > 9) return (u === 1 || v < 12) ? grain(mul(TUFT, hash3(u, v, 1, 3) > 0.5 ? 1.1 : 0.85), p, 0.08) : null;
        return u === 1 ? grain(mul(SAND, 0.88), p, 0.06) : null;
      }
      if (part === 'hump') {
        const tuft = noise3(p[0], p[1], p[2], 1.5, 71);
        c = mix(c, tuft > 0.5 ? TUFT : DARK, face === 'top' ? 0.6 : Math.max(0, 0.62 - v * 0.14));
        return grain(shade(c, face, u, v, w, h, 0.08), p, 0.07);
      }
      if (part.startsWith('ear')) return grain(face === 'front' && u === 1 ? [196, 138, 112] : mul(SAND, 0.92), p, 0.05);
      if (part === 'body') {
        if (face === 'bottom') c = mul(LIGHT, 0.86);
        else if (side) {
          c = mix(c, LIGHT, Math.max(0, (v - 7) * 0.13));
          if (v < 2) c = mix(c, DARK, (0.36 - v * 0.14));
          if ((Math.abs(p[2] + 7) < 0.6 || Math.abs(p[2] - 6) < 0.6) && v > 2 && v < 10) c = mul(c, 0.91); // shoulder and haunch
        } else if (face === 'top') c = mix(c, DARK, 0.25 + (Math.abs(p[0]) < 2 ? 0.18 : 0));
        return grain(shade(c, face, u, v, w, h, 0.08), p, 0.05);
      }
      if (part === 'head') {
        if (cube === 0) {
          // A shaggy beard along the throat.
          const hair = hash3(Math.floor(p[2] + 60), 2, face === 'left' ? 1 : 2, 9);
          if (face === 'bottom' || (side && v >= 6 - (hair > 0.6 ? 1 : 0))) c = mix(c, TUFT, 0.62 + hair * 0.25);
          if (face === 'front' && v > 3) c = mix(c, TUFT, 0.55);
          if (face === 'top') c = mix(c, DARK, 0.2);
        } else if (cube === 1) {
          if (face === 'front' && v > 6) c = mix(c, TUFT, Math.min(0.6, (v - 6) * 0.09 + (u % 2) * 0.12));
          if (face === 'top') c = mix(c, TUFT, noise3(p[0], 3, p[2], 1.3, 8) * 0.8); // a woolly crown
          if (side) {
            if (v === 2 && fore === 1) return EYE;
            if (v === 2 && fore === 2) return mul(EYE, 1.8);
            if (v === 1 && fore >= 0 && fore <= 3) c = mul(c, 0.7); // heavy lashes
            if (v === 3 && (fore === 1 || fore === 2)) c = mix(c, LIGHT, 0.6);
          }
        } else {
          c = mix(c, MUZZLE, face === 'front' ? 0.75 : side ? Math.max(0, 0.8 - fore * 0.2) : 0.2);
          if (face === 'front') {
            if (v === 1 && (u === 1 || u === 3)) return mul(MUZZLE, 0.4);
            if (v === 3) return mul(MUZZLE, 0.58);
            if (u === 2 && v === 2) return mul(MUZZLE, 0.7);
          } else if (side && v === 3 && fore < 4) return mul(MUZZLE, 0.6);
        }
        return grain(shade(c, face, u, v, w, h, 0.06), p, 0.05);
      }
      // Legs: knobbly dark knees, pale shins, broad soft feet.
      const y = Math.floor(p[1]);
      c = mix(c, LIGHT, y < 9 ? 0.35 : 0);
      if (y === 10 || y === 11) c = mix(c, DARK, 0.5);
      if (y < 2) c = y === 0 && face === 'front' && u === 2 ? mul(TUFT, 0.6) : mix(DARK, TUFT, 0.4);
      if (face === 'bottom') c = mul(TUFT, 0.8);
      return grain(shade(c, face, u, v, w, h, 0.08), p, 0.05);
    },
  };
}

/** A striped rug over the back with a frame seat before and behind the hump. */
function saddle(cube: number, face: string, u: number, v: number, w: number, h: number, p: [number, number, number], fore: number): RGB | null {
  const side = face === 'left' || face === 'right';
  const weave = (c: RGB): RGB => grain((u + v) % 2 ? mul(c, 0.93) : c, p, 0.05);
  if (cube === 0) {
    if (face === 'front' || face === 'back') return null;
    const along = Math.floor(p[2] + 14); // 0 at the chest, 26 at the rump
    if (face === 'bottom') return along === 9 || along === 18 ? grain(LEATHER, p, 0.1) : null;
    if (along < 5 || along > 22) return side && v < 1 && along > 1 && along < 5 ? null : null;
    const rim = along === 5 || along === 22;
    if (side) {
      if (v > 7) return along === 9 || along === 18 ? grain(LEATHER, p, 0.1) : v === 8 && along % 2 ? weave(GOLD) : null;
      if (rim || v === 7) return weave(GOLD);
      if (v === 5) return weave(BLUE);
      if (v === 6) return weave(along % 2 ? BLUE : GOLD);
      const d = Math.abs((along - 6) % 8 - 4) + Math.abs(v - 2);
      return weave(d === 0 ? BLUE : d <= 1 ? GOLD : CLOTH);
    }
    return weave(rim ? GOLD : along % 4 === 1 ? mul(CLOTH, 0.8) : CLOTH);
  }
  if (cube === 1) {
    // The rug climbs the front and back of the hump; the wood frame grips its sides.
    if (side) return v === 0 || fore === 0 || fore === w - 1 || v === h - 1 ? grain(LEATHER, p, 0.09) : (fore === 5 ? grain(mul(LEATHER, 1.25), p, 0.09) : null);
    return weave(v === h - 1 ? GOLD : CLOTH);
  }
  // Padded seat with a raised rim.
  if (face === 'top') return u === 0 || u === w - 1 || v === 0 || v === h - 1 ? grain(LEATHER, p, 0.08) : weave(mul(CLOTH, 1.08));
  if (side && v > 0 && fore > 1 && fore < w - 2) return v === 1 ? weave(CLOTH) : grain(mul(LEATHER, 0.8), p, 0.08);
  return grain(v === 0 ? mul(LEATHER, 1.3) : LEATHER, p, 0.08);
}

export interface CamelPose {
  pos: number; amt: number; headYaw: number; pitch: number; time: number;
  /** Knelt down, 0-1. */
  kneel: number;
  /** In the air of a dash. */
  dash: number;
  saddle: boolean; ridden: boolean; baby?: boolean;
}

const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** A pacing walk (both legs of a side together), kneeling front first, and the dash. */
export function poseCamel(p: Pose, s: CamelPose): void {
  const DEG = Math.PI / 180, clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const body = p.get('body'), head = p.get('head'), tail = p.get('tail');
  const f = smooth(s.kneel * 1.6), b = smooth((s.kneel - 0.32) / 0.68);
  const up = 1 - Math.max(f, b), amt = Math.min(1, s.amt * 1.6) * up, w = s.pos * 0.42;
  head.ry = clamp(s.headYaw, -30 * DEG, 30 * DEG);
  head.rx = -clamp(s.pitch, -25 * DEG, 45 * DEG) + Math.sin(w * 2) * 0.055 * amt + Math.sin(s.time * 0.05) * 0.015;
  // The body rolls to the side whose legs are planted, and lifts twice a stride.
  body.rz = Math.sin(w) * 0.045 * amt;
  body.oy = Math.abs(Math.sin(w)) * 0.9 * amt;
  const swing = Math.cos(w) * 0.48 * amt, lift = (phase: number) => Math.max(0, Math.sin(w + phase)) * 1.6 * amt;
  const [fr, fl, br, bl] = ['legFR', 'legFL', 'legBR', 'legBL'].map((n) => p.get(n));
  fr.rx = swing; br.rx = Math.cos(w - 0.35) * 0.48 * amt;
  fl.rx = -swing; bl.rx = -br.rx;
  fr.oy = lift(Math.PI); br.oy = lift(Math.PI - 0.35); fl.oy = lift(0); bl.oy = lift(-0.35);
  if (s.dash > 0) {
    const d = s.dash;
    for (const l of [fr, fl]) l.rx = l.rx * (1 - d) + d * 0.95;
    for (const l of [br, bl]) l.rx = l.rx * (1 - d) - d * 0.8;
    body.rx += d * 0.12; head.rx -= d * 0.3; tail.rx -= d * 0.7;
  }
  if (s.kneel > 0) {
    // Each leg folds forward just far enough to keep its foot on the ground as the body sinks.
    const drop = 20.5;
    for (const [legs, k] of [[[fr, fl], f], [[br, bl], b]] as const) for (const l of legs) { l.rx = Math.acos(1 - k); l.oy = -drop * k; }
    fr.ry = -0.06 * f; fl.ry = 0.06 * f; br.oz = bl.oz = 1.5 * b;
    body.oy = -19.6 * (f + b) / 2;
    body.rx = -Math.atan2(20 * (f - b), 20) * 0.55;
    head.rx += (f - b) * 0.35;
  }
  tail.rx -= s.amt * 0.3;
  tail.rz = Math.sin(s.time * 0.08) * 0.1 + Math.sin(w) * 0.2 * amt;
  const t = s.time % 140;
  p.get('earR').rz = t < 9 ? Math.sin(t / 9 * Math.PI * 2) * 0.35 : 0;
  p.get('earL').rz = t > 60 && t < 69 ? Math.sin((t - 60) / 9 * Math.PI * 2) * 0.35 : 0;
  const show = (n: string, on: boolean) => { p.get(n).scale = on ? 1 : 0; };
  show('saddle', s.saddle); show('bridle', s.saddle); show('reins', s.saddle && s.ridden);
}

const DRIED: RGB = [128, 104, 70], ROT: RGB = [92, 100, 66], RIB: RGB = [196, 186, 154], RAG: RGB = [84, 72, 58];
/** The same beast dried out: hide the colour of old leather with green in its folds, ribs showing where it wore through, eyes gone dark. */
function huskOf(live: ModelDef): ModelDef {
  return {
    parts: live.parts,
    paint(part, cube, face, u, v, w, h, p) {
      const c = live.paint(part, cube, face, u, v, w, h, p) as RGB | null;
      if (!c || part === 'bridle' || part === 'reins') return c;
      if (part === 'saddle') return mix(c, RAG, 0.45);
      const side = face === 'left' || face === 'right', light = (c[0] * 0.5 + c[1] * 0.35 + c[2] * 0.15) / 190;
      if (part === 'head' && cube === 1 && light < 0.36) return [26, 22, 18];
      if (part === 'body' && side) {
        // Through the holes in its flank the ribs show.
        const hole = noise3(p[0] > 0 ? 1 : 5, p[1] * 0.8, p[2] * 0.9, 2.6, 401);
        if (hole > 0.62 && p[1] > 22 && p[1] < 30) return Math.floor(p[2] + 40) % 3 === 0 ? grain(RIB, p, 0.1, 402) : [40, 30, 24];
      }
      if (part === 'hump' && noise3(p[0], p[1], p[2], 1.6, 403) > 0.66) return grain(mul(RIB, 0.8), p, 0.12, 404);
      const n = noise3(p[0], p[1], p[2], 3, 405);
      return grain(mul(mix(DRIED, ROT, Math.max(0, n - 0.38) * 1.9), Math.min(1.35, 0.45 + light * 0.75)), p, 0.12, 406);
    },
  };
}
