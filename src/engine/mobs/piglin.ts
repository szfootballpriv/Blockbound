import type { Face, ModelDef, PartDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import { humanoid } from './monsters';

/**
 * The piglins (vanilla PiglinModel): broad-headed boar folk with a snout,
 * little tusks and long flapping ears. The common piglin wears a stitched
 * leather jerkin with a gold buckle, the brute a black coat with gold
 * plates on it, and the zombified one rags, its flesh half gone green and
 * the skull showing on one side.
 */
export type PiglinKind = 'piglin' | 'piglin_brute' | 'zombified_piglin';

const SKIN: RGB = [218, 146, 98], SKIN_DARK: RGB = [186, 112, 72], SNOUT: RGB = [232, 164, 122], TUSK: RGB = [238, 226, 190];
const HAIR: RGB = [72, 44, 30], LEATHER: RGB = [104, 64, 40], LEATHER_DARK: RGB = [70, 42, 28], GOLD: RGB = [244, 196, 62], GOLD_DARK: RGB = [178, 118, 30];
const COAT: RGB = [50, 44, 48], COAT_DARK: RGB = [30, 26, 32], ROT: RGB = [104, 134, 74], ROT_DARK: RGB = [70, 98, 54], FLESH: RGB = [224, 146, 138], BONE: RGB = [220, 210, 184];

function parts(): PartDef[] {
  const h = humanoid(4);
  h[0].cubes = [
    { from: [-5, 24, -4], size: [10, 8, 8] }, { from: [-2, 24, -5], size: [4, 4, 1] },
    { from: [2, 24, -5], size: [1, 2, 1] }, { from: [-3, 24, -5], size: [1, 2, 1] },
  ];
  h[1].cubes.push({ from: [-4, 12, -2], size: [8, 12, 4], inflate: 0.25 });
  h[2].cubes.push({ from: [4, 12, -2], size: [4, 12, 4], inflate: 0.25 });
  h[3].cubes.push({ from: [-8, 12, -2], size: [4, 12, 4], inflate: 0.25 });
  h[4].cubes.push({ from: [-0.1, 0, -2], size: [4, 12, 4], inflate: 0.24 });
  h[5].cubes.push({ from: [-3.9, 0, -2], size: [4, 12, 4], inflate: 0.24 });
  h.push(
    { name: 'earR', parent: 'head', pivot: [4.6, 30, 0], rest: [0, 0, 30], cubes: [{ from: [4.6, 25, -2], size: [1, 5, 4] }] },
    { name: 'earL', parent: 'head', pivot: [-4.6, 30, 0], rest: [0, 0, -30], cubes: [{ from: [-5.6, 25, -2], size: [1, 5, 4] }] },
  );
  return h;
}

const gold = (p: [number, number, number], u: number, v: number): RGB => (u + v < 1 ? [255, 238, 150] : grain(mix(GOLD, GOLD_DARK, noise3(p[0], p[1], p[2], 1.4, 611) * 0.7), p, 0.12, 612));

export function piglinModel(kind: PiglinKind): ModelDef {
  const dead = kind === 'zombified_piglin', brute = kind === 'piglin_brute';
  /** How far the flesh here has gone: 0 sound, 1 green, 2 worn to the bone. */
  const rot = (p: [number, number, number]): number => {
    if (!dead) return 0;
    const n = noise3(p[0] + 40, p[1], p[2], 3.2, 613);
    return p[1] > 24 && p[0] < -0.9 && p[1] > 27.1 + n ? 2 : n > 0.46 ? 1 : 0;
  };
  const flesh = (p: [number, number, number], seed: number): RGB => {
    const n = noise3(p[0], p[1], p[2], 2.4, seed);
    if (!dead) return grain(mix(brute ? mul(SKIN, 0.92) : SKIN, SKIN_DARK, Math.max(0, n - 0.35) * 0.9), p, 0.07, seed + 1);
    const r = rot(p);
    if (r === 2) return grain(mix(BONE, mul(BONE, 0.74), n), p, 0.08, seed + 2);
    return r ? grain(mix(ROT, ROT_DARK, n), p, 0.12, seed + 3) : grain(mix(FLESH, mul(FLESH, 0.78), n), p, 0.09, seed + 4);
  };
  const cloth = brute ? COAT : LEATHER, clothDark = brute ? COAT_DARK : LEATHER_DARK;
  const hide = (p: [number, number, number], seed: number): RGB => grain(mix(cloth, clothDark, noise3(p[0], p[1] * 0.5, p[2], 2.6, seed)), p, 0.14, seed + 1);
  /** Uneven lower edges. */
  const ragged = (p: [number, number, number], amount: number, seed: number) => (hash3(Math.round(p[0] * 2), 7, Math.round(p[2] * 2), seed) - 0.5) * amount;

  return {
    parts: parts(),
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
      if (part === 'head') return head(cube, face, u, v, w, h, p);
      if (part.startsWith('ear')) {
        // Tattered at the tips; a gold ring in the piglin's left one.
        const torn = hash3(Math.round(p[2] * 2), Math.round(p[1]), 3, dead ? 621 : 622);
        if (face !== 'top' && p[1] < 26 && torn > (dead ? 0.45 : 0.8)) return null;
        if (!dead && part === 'earL' && v >= 3 && face !== 'top' && face !== 'bottom' && Math.abs(p[2] + 0.5) < 0.6) return gold(p, 1, 1);
        const inner = face === 'left' ? part === 'earR' : face === 'right' ? part === 'earL' : false;
        const c = flesh([p[0] * 0.4, p[1], p[2]], 623);
        return shade(inner ? mix(c, [150, 74, 70], 0.4) : c, face, u, v, w, h, 0.16);
      }
      if (part === 'body') return body(cube, face, u, v, w, h, p);
      if (part.startsWith('arm')) {
        if (cube === 1) {
          // Bracers, and on a brute a gold plate over the right shoulder.
          if (dead) return null;
          if (brute && part === 'armR' && p[1] > 20 + ragged(p, 0.6, 631)) return shade(gold(p, u, v), face, u, v, w, h, 0.2);
          if (p[1] > (brute ? 17.6 : 16.4) || p[1] < 13 || face === 'top' || face === 'bottom') return null;
          if (Math.abs(p[1] - 13.5) < 0.5 || (brute && Math.abs(p[1] - 16.5) < 0.5)) return shade(gold(p, 1, 1), face, u, v, w, h, 0.1);
          return shade(hide(p, 632), face, u, v, w, h, 0.12);
        }
        let c = flesh(p, 633);
        if (dead && part === 'armL' && p[1] > 15 && p[1] < 18.4 && noise3(p[0], p[1], p[2], 1.8, 634) > 0.42) c = grain(BONE, p, 0.1, 635);
        if (p[1] < 13.4) c = mul(c, 0.72); // hooves for fingers
        return shade(c, face, u, v, w, h, 0.14);
      }
      // Legs: breeches to the knee, wrapped shins, hooves.
      if (cube === 1) {
        if (face === 'top' || face === 'bottom' || p[1] < (dead ? 6.5 : 4.4) + ragged(p, dead ? 4.5 : 1.4, 636)) return null;
        let c = hide([p[0] + 9, p[1], p[2]], 637);
        if (dead) c = mix(c, [82, 66, 48], 0.5);
        if (brute && p[1] < 6.4) c = gold(p, 1, 1);
        return shade(c, face, u, v, w, h, 0.16);
      }
      let c = flesh(p, 638);
      if (p[1] < 2) c = grain([66, 48, 42], p, 0.14, 639);
      else if (!dead && p[1] < 4.6 && Math.floor(p[1] * 1.0 + p[0] * 0.5) % 2 === 0) c = mix(c, LEATHER, 0.55);
      return shade(c, face, u, v, w, h, 0.14);
    },
  };

  function head(cube: number, face: Face, u: number, v: number, w: number, h: number, p: [number, number, number]): RGB | RGBA | null {
    if (cube >= 2) return dead && cube === 3 && v === 0 ? null : shade(grain(TUSK, p, 0.08, 641), face, u, v, w, h, 0.18);
    if (cube === 1) {
      let c = dead ? flesh(p, 642) : grain(mix(SNOUT, SKIN, 0.25), p, 0.06, 643);
      if (face === 'front') {
        if (v === 1 && (u === 0 || u === 3)) return mul(c, 0.42); // nostrils
        if (v === 0) c = mul(c, 1.05);
        if (v === 3) c = mul(c, 0.72);
      }
      return shade(c, face, u, v, w, h, 0.12);
    }
    let c = flesh(p, 644);
    const bare = rot(p) === 2;
    if (face === 'front') {
      const right = u >= 1 && u <= 2, left = u >= 7 && u <= 8;
      if (v === 2 && (right || left) && !bare) c = mul(brute ? HAIR : c, brute ? 1 : 0.7); // brows
      if (v === 3 && right) return u === 1 ? [240, 236, 222] : brute ? [150, 34, 24] : dead ? [186, 178, 150] : [42, 28, 26];
      if (v === 3 && left) return dead ? [26, 18, 16] : u === 8 ? [240, 236, 222] : brute ? [150, 34, 24] : [42, 28, 26];
      if (dead && v === 4 && left) return [42, 30, 26];
      if (v === 4 && right) c = mul(c, 0.84);
      if (v === 6 && (u === 2 || u === 7 || u === 1 || u === 8)) c = mul(c, 0.62); // the mouth's corners
      if (dead && v === 6 && u > 6) return u % 2 ? BONE : [70, 56, 46]; // teeth where the cheek is gone
      if (brute && (u === 7 || u === 8) && v === 5 + (u - 7)) c = mix(c, [120, 52, 44], 0.7); // a scar
    }
    // A bristly crest over the crown and down the neck.
    const strand = hash3(Math.round(p[0] * 2), 2, Math.round(p[2] * 2), 645);
    const crest = Math.abs(p[0]) < (brute ? 3.4 : 2.4) + strand * 1.2;
    if (!bare && ((face === 'top' && crest) || (face === 'back' && crest && v < 4 + strand * 4) || (face === 'front' && v === 0 && crest && strand > 0.35)))
      c = grain(mix(brute ? mul(HAIR, 0.55) : HAIR, dead ? ROT_DARK : LEATHER, strand * 0.4), p, 0.24, 646);
    return shade(c, face, u, v, w, h, 0.12);
  }

  function body(cube: number, face: Face, u: number, v: number, w: number, h: number, p: [number, number, number]): RGB | RGBA | null {
    if (cube === 0) {
      let c = flesh(p, 651);
      // Ribs bare on one side.
      if (dead && p[0] < 0.6 && p[1] > 15.5 && p[1] < 22 && (face === 'front' || face === 'left')) c = Math.floor(p[1]) % 2 ? grain(BONE, p, 0.1, 652) : [70, 38, 36];
      return shade(c, face, u, v, w, h, 0.12);
    }
    if (face === 'top' || face === 'bottom') return dead ? null : shade(hide(p, 653), face, u, v, w, h);
    const belt = p[1] > 13 && p[1] < 15;
    if (belt) return face === 'front' && Math.abs(p[0]) < 1.6 ? shade(gold(p, u - 2, v - 9), face, u, v, w, h, 0) : shade(grain(dead ? mix(LEATHER_DARK, ROT_DARK, 0.3) : brute ? [92, 60, 34] : LEATHER_DARK, p, 0.14, 654), face, u, v, w, h, 0);
    if (dead) return p[1] < 13 ? shade(mix(hide(p, 655), [82, 66, 48], 0.5), face, u, v, w, h) : p[1] > 15 && Math.abs(p[1] - 15 - (p[0] + 4) * 1.1) < 0.9 && face === 'front' ? shade(grain(LEATHER, p, 0.16, 656), face, u, v, w, h) : null;
    let c = hide(p, 657);
    if (face === 'front') {
      const open = Math.abs(p[0]) < Math.max(0, (p[1] - 18.5) * 0.45);
      if (open) return null; // laced at the chest
      if (Math.abs(Math.abs(p[0]) - Math.max(0, (p[1] - 18.5) * 0.45) - 0.4) < 0.55 && p[1] > 18) c = brute ? gold(p, 1, 1) : mix(c, [196, 150, 96], 0.55);
      else if (Math.abs(p[0]) < 0.6 && Math.floor(p[1]) % 2 === 0) c = [190, 150, 100]; // stitches
      if (brute && p[1] > 16 && p[1] < 18.4 && Math.abs(p[0]) > 1) c = gold(p, u % 3, v % 3);
    } else if (face === 'back' && Math.abs(p[0]) < 0.6 && Math.floor(p[1]) % 2 === 0) c = brute ? gold(p, 1, 1) : [190, 150, 100];
    if (p[1] < 13) c = mul(c, 0.86);
    return shade(c, face, u, v, w, h, 0.14);
  }
}

export interface PiglinPose {
  age: number; pos: number; amt: number; id: number; headYaw: number; pitch: number;
  /** Swing of the arm, 0 to 1. */
  swing: number;
  riding: boolean; baby: boolean; dead: boolean; aggressive: boolean; admiring: boolean; dancing?: boolean;
  /** How far a crossbow is drawn, 0 to 1 (-1: none in hand); `aim`: it is loaded and held to the shoulder. */
  draw: number; aim: boolean; armed: boolean;
}

/** vanilla PiglinModel and ZombifiedPiglinModel.setupAnim. */
export function posePiglin(p: Pose, s: PiglinPose): void {
  const head = p.get('head'), R = p.get('armR'), L = p.get('armL'), r = p.get('legR'), l = p.get('legL');
  const w = s.pos * 0.6662, still = 1 - Math.min(1, s.amt * 3);
  r.rx = -Math.cos(w) * 1.4 * s.amt; l.rx = Math.cos(w) * 1.4 * s.amt;
  R.rx = Math.cos(w) * s.amt; L.rx = -Math.cos(w) * s.amt;
  if (s.riding) {
    R.rx += Math.PI / 5; L.rx += Math.PI / 5;
    r.rx = l.rx = 1.4137167; r.ry = -Math.PI / 10; l.ry = Math.PI / 10; r.rz = 0.07853982; l.rz = -0.07853982;
  }
  // The ears flap with the stride and stir while it stands.
  const f = s.age * 0.1 + s.pos * 0.5 + s.id, sway = 0.08 + s.amt * 0.4;
  p.get('earR').rz = Math.cos(f) * sway; p.get('earL').rz = -Math.cos(f * 1.2) * sway;
  const f1 = Math.sin(s.swing * Math.PI), f2 = Math.sin((1 - (1 - s.swing) ** 2) * Math.PI);
  if (s.dancing) {
    // vanilla PiglinModel: elbows out, bouncing from one foot to the other, ears flapping.
    const f = s.age / 60, bob = Math.sin(f * 40), deg = Math.PI / 180;
    p.get('earR').rz = deg * Math.sin(f * 30) * 10; p.get('earL').rz = -deg * Math.cos(f * 30) * 10;
    head.ox += Math.sin(f * 10); head.oy -= bob + 0.4;
    R.rz = deg * (70 + Math.cos(f * 40) * 10); L.rz = -R.rz;
    R.oy -= bob * 0.5 - 0.5; L.oy -= bob * 0.5 + 0.5;
    p.get('body').oy -= bob * 0.35;
    return;
  }
  if (s.dead) {
    const reach = Math.PI / (s.aggressive ? 1.5 : 2.25);
    R.ry = 0.1 - f1 * 0.6; L.ry = -R.ry;
    R.rx = L.rx = reach - f1 * 1.2 + f2 * 0.4;
  } else if (s.admiring) {
    // Holds the gold up to its eyes and turns it about.
    head.rx = -0.5 + Math.sin(s.age * 0.16) * 0.05; head.ry = -0.12; head.rz = Math.sin(s.age * 0.09) * 0.09;
    L.ry = -0.5; L.rx = 0.9 + Math.sin(s.age * 0.16) * 0.07;
  } else if (s.draw >= 0) {
    R.ry = 0.8; R.rx = 0.97079635;
    L.ry = -(0.4 + 0.45 * s.draw); L.rx = R.rx + (Math.PI / 2 - R.rx) * s.draw;
  } else if (s.aim) {
    R.ry = 0.3 + s.headYaw; L.ry = -0.6 + s.headYaw;
    R.rx = Math.PI / 2 - s.pitch - 0.1; L.rx = 1.5 - s.pitch;
  } else if (s.armed && s.aggressive && s.swing === 0) {
    R.rx = 1.8; // the weapon held high
  } else if (s.swing > 0) {
    R.ry = 0.15707964; L.ry = -0.15707964;
    R.rx = 1.8849558 - Math.cos(s.age * 0.09) * 0.15 - f1 * 2.2 + f2 * 0.4;
    L.rx = -f1 * 1.2 + f2 * 0.4;
  } else p.get('body').ry = Math.sin(s.age * 0.05 + s.id) * 0.02 * still;
  R.rz += Math.cos(s.age * 0.09) * 0.05 + 0.05; L.rz -= Math.cos(s.age * 0.09) * 0.05 + 0.05;
  R.rx += Math.sin(s.age * 0.067) * 0.05; L.rx -= Math.sin(s.age * 0.067) * 0.05;
  if (s.baby) head.scale = 1.5;
}
