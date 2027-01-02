import type { HorseArmorMaterial, HorseColour, HorseMarking } from '../../mobs/defs';
import type { CubeDef, ModelDef, PartDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * Horses, donkeys, mules and skeleton horses: one build (after the vanilla
 * proportions) with its own paint for every coat and marking, plus what a
 * mount wears - saddle with stirrups, bridle, reins, saddlebag chests - as
 * parts that are hidden until it has them.
 */
export type HorseKind = 'horse' | 'donkey' | 'mule' | 'skeleton_horse' | 'zombie_horse';

const EYE: RGB = [18, 14, 12];
const LEATHER: RGB = [124, 70, 34], LEATHER_DARK: RGB = [74, 38, 20], LEATHER_LIGHT: RGB = [164, 102, 54], METAL: RGB = [188, 190, 196];

interface Coat { body: RGB; belly: RGB; mane: RGB; leg: RGB; muzzle: RGB }
const COATS: Record<HorseColour, Coat> = {
  white: { body: [226, 222, 214], belly: [204, 198, 188], mane: [240, 238, 232], leg: [196, 190, 182], muzzle: [158, 140, 134] },
  creamy: { body: [199, 152, 92], belly: [214, 176, 124], mane: [240, 224, 190], leg: [186, 138, 82], muzzle: [150, 110, 84] },
  chestnut: { body: [142, 74, 38], belly: [158, 92, 52], mane: [112, 54, 26], leg: [124, 62, 32], muzzle: [94, 56, 42] },
  brown: { body: [108, 66, 38], belly: [126, 82, 52], mane: [36, 26, 22], leg: [44, 32, 26], muzzle: [62, 44, 36] },
  black: { body: [44, 40, 42], belly: [54, 50, 52], mane: [22, 20, 22], leg: [32, 29, 31], muzzle: [62, 56, 56] },
  gray: { body: [128, 128, 134], belly: [150, 150, 154], mane: [76, 76, 84], leg: [92, 92, 100], muzzle: [74, 72, 76] },
  dark_brown: { body: [66, 43, 29], belly: [80, 55, 38], mane: [30, 21, 17], leg: [42, 28, 21], muzzle: [48, 35, 29] },
};
const DONKEY: Coat = { body: [126, 112, 98], belly: [190, 180, 164], mane: [58, 48, 42], leg: [142, 128, 112], muzzle: [214, 206, 192] };
const MULE: Coat = { body: [84, 54, 34], belly: [122, 90, 62], mane: [32, 23, 18], leg: [48, 33, 24], muzzle: [168, 144, 118] };
const WHITE: RGB = [236, 232, 224];

const LEG = (x: number, z: number): CubeDef[] => [{ from: [x, 0, z], size: [4, 11, 4] }];

/** The bones and boxes, the same for every kind so armor fits them all by bone number. */
function parts(kind: HorseKind): PartDef[] {
  const long = kind === 'donkey' || kind === 'mule';
  const ear = (s: number): PartDef => (long
    ? { name: s > 0 ? 'earR' : 'earL', parent: 'head', pivot: [1.5 * s, 30.5, -8], rest: [-10, 0, -14 * s], cubes: [{ from: [s > 0 ? 0.5 : -2.5, 30, -8.5], size: [2, 7, 1] }] }
    : { name: s > 0 ? 'earR' : 'earL', parent: 'head', pivot: [1.6 * s, 30.5, -8], rest: [0, 0, -5 * s], cubes: [{ from: [s > 0 ? 0.6 : -2.6, 30, -8.5], size: [2, 3, 1] }] });
  return [
    { name: 'body', pivot: [0, 13, 5], cubes: [{ from: [-5, 11, -12], size: [10, 10, 22] }] },
    { name: 'tail', parent: 'body', pivot: [0, 19.5, 9.5], rest: [-26, 0, 0], cubes: [{ from: [-1.5, 5.5, 8.5], size: [3, 14, 3] }] },
    { name: 'head', pivot: [0, 20, -12], rest: [-30, 0, 0], cubes: [
      { from: [-2, 14, -14], size: [4, 12, 7] }, // neck
      { from: [-3, 26, -14], size: [6, 5, 7] }, // skull
      { from: [-2, 26, -19], size: [4, 5, 5], skip: ['back'] }, // muzzle
      { from: [-1, 15, -7], size: [2, long ? 16 : 17, 2] }, // mane
      { from: [-1, 30.6, -13.5], size: [2, 1, 5], skip: ['bottom'] }, // forelock
    ] },
    ear(1), ear(-1),
    { name: 'legFR', pivot: [3, 10, -9.9], cubes: LEG(1, -11.9) },
    { name: 'legFL', pivot: [-3, 10, -9.9], cubes: LEG(-5, -11.9) },
    { name: 'legBR', pivot: [3, 10, 8], cubes: LEG(1, 6) },
    { name: 'legBL', pivot: [-3, 10, 8], cubes: LEG(-5, 6) },
    { name: 'saddle', parent: 'body', pivot: [0, 16, 0], cubes: [
      { from: [-5, 12, -4], size: [10, 9, 9], inflate: 0.5, skip: ['bottom'] },
      { from: [-3, 21.4, -4], size: [6, 2, 2], skip: ['bottom'] }, // pommel
      { from: [-4, 21.4, 3.4], size: [8, 2, 2], skip: ['bottom'] }, // cantle
      { from: [5.55, 7, -1.5], size: [1, 6, 3] }, // stirrups
      { from: [-6.55, 7, -1.5], size: [1, 6, 3] },
    ] },
    { name: 'bridle', parent: 'head', pivot: [0, 28, -12], cubes: [
      { from: [-3, 26, -14], size: [6, 5, 7], inflate: 0.25 },
      { from: [-2, 26, -19], size: [4, 5, 5], inflate: 0.25 },
      { from: [2.1, 27, -18], size: [1, 2, 2] },
      { from: [-3.1, 27, -18], size: [1, 2, 2] },
    ] },
    { name: 'reins', parent: 'head', pivot: [0, 28, -17], rest: [30, 0, 0], cubes: [
      { from: [3.15, 25, -17], size: [0, 3, 18] },
      { from: [-3.15, 25, -17], size: [0, 3, 18] },
    ] },
    { name: 'chestR', parent: 'body', pivot: [5, 17, 5], cubes: [{ from: [5, 12, 1], size: [3, 8, 8] }] },
    { name: 'chestL', parent: 'body', pivot: [-5, 17, 5], cubes: [{ from: [-8, 12, 1], size: [3, 8, 8] }] },
  ];
}

/** Saddle, bridle, reins and chests: the same tack on every kind. */
function tack(part: string, cube: number, face: string, u: number, v: number, w: number, h: number, p: [number, number, number]): RGB | null {
  if (part === 'saddle') {
    if (cube === 0) {
      if (face === 'top') {
        const edge = u === 0 || u === w - 1;
        return grain(edge ? LEATHER_DARK : (u === 4 || u === 5) ? mul(LEATHER, 0.86) : mix(LEATHER, LEATHER_LIGHT, 0.25), p, 0.08);
      }
      if (face === 'front' || face === 'back') return v < 2 ? grain(LEATHER_DARK, p, 0.08) : null;
      // The flap: a rounded skirt over a woollen blanket, and the girth below.
      const back = face === 'right' ? w - 1 - u : u;
      if (v >= 6) return back >= 3 && back <= 5 && v < 9 ? grain(v % 3 === 0 ? mul(LEATHER_DARK, 0.8) : LEATHER_DARK, p, 0.1) : null;
      if (v === 5 && (back < 2 || back > 6)) return null;
      if (v >= 4 || back === 0 || back === w - 1) return grain(back % 2 ? [168, 48, 40] : [226, 214, 190], p, 0.08);
      if (v === 3 || back === 1 || back === w - 2) return grain(LEATHER_DARK, p, 0.08);
      return grain(v === 0 ? LEATHER_LIGHT : LEATHER, p, 0.08);
    }
    if (cube <= 2) return grain(face === 'top' ? LEATHER_LIGHT : v === h - 1 ? LEATHER_DARK : LEATHER, p, 0.08);
    // Stirrups: a strap, and an iron ring with a tread.
    if (face === 'front' || face === 'back') return v < 3 ? LEATHER_DARK : METAL;
    if (face === 'left' || face === 'right') {
      if (v < 3) return u === 1 ? grain(LEATHER, p, 0.1) : null;
      if (v === 4 && u === 1) return null;
      return grain(v === 5 ? mul(METAL, 0.8) : METAL, p, 0.05);
    }
    return mul(METAL, 0.75);
  }
  if (part === 'bridle') {
    if (cube >= 2) return grain(METAL, p, 0.05);
    if (face === 'bottom') return null;
    const side = face === 'left' || face === 'right';
    if (cube === 0) {
      // Browband and cheek strap.
      if (face === 'top') return v === 2 ? LEATHER_DARK : null;
      if (face === 'back') return null;
      if (face === 'front') return v === 0 ? LEATHER_DARK : null;
      const fore = face === 'right' ? w - 1 - u : u;
      return side && (fore === 4 || (v === 0 && fore <= 4) || (v === 4 && fore < 4)) ? grain(LEATHER_DARK, p, 0.08) : null;
    }
    if (face === 'front') return null;
    if (face === 'top') return v === 2 ? LEATHER_DARK : null;
    const fore = face === 'right' ? w - 1 - u : u;
    return side && (fore === 2 || (v === 3 && fore >= 2)) ? grain(LEATHER_DARK, p, 0.08) : null;
  }
  if (part === 'reins') {
    // A slack line dipping from the bit back to the rider's hands.
    const run = face === 'right' ? w - 1 - u : u; // 0 at the bit
    const at = run < 3 ? 0 : run < 11 ? 1 : run < 15 ? 1 : 0;
    return v === at ? grain(LEATHER_DARK, p, 0.1) : null;
  }
  if (part.startsWith('chest')) {
    const side = face === 'left' || face === 'right';
    const edge = u === 0 || v === 0 || u === w - 1 || v === h - 1;
    let c: RGB = edge ? [92, 58, 26] : [164, 112, 52];
    if (!edge && v % 3 === 1) c = mul(c, 0.86);
    if (side && v === 3) c = [70, 44, 22];
    if (side && (u === 3 || u === 4) && v >= 2 && v <= 4) c = [206, 206, 204];
    return grain(c, p, 0.08);
  }
  return null;
}

/** Where a pinto's patches lie. */
const patch = (p: [number, number, number], seed: number, scale = 5.5) => noise3(p[0] * 1.1 + 20, p[1] + 9, p[2] + 40, scale, seed);

export function horseModel(kind: HorseKind, colour: HorseColour = 'chestnut', marking: HorseMarking = 'none'): ModelDef {
  if (kind === 'skeleton_horse') return { parts: parts(kind), paint: (part, cube, face, u, v, w, h, p) => tack(part, cube, face, u, v, w, h, p) ?? (isTack(part) ? null : bones(part, cube, face, u, v, w, h, p)) };
  if (kind === 'zombie_horse') return deadHorse(horseModel('horse', 'gray', 'none'));
  const coat = kind === 'donkey' ? DONKEY : kind === 'mule' ? MULE : COATS[colour];
  const wild = kind !== 'horse';
  return {
    parts: parts(kind),
    paint(part, cube, face, u, v, w, h, p) {
      if (isTack(part)) return tack(part, cube, face, u, v, w, h, p);
      const side = face === 'left' || face === 'right';
      const n = noise3(p[0], p[1], p[2], 3.2, 17);
      let c: RGB = mix(coat.body, mul(coat.body, 0.86), n);
      if (part === 'tail' || (part === 'head' && cube >= 3)) {
        // Hair: strands of light and dark, ragged at the ends.
        const strand = hash3(Math.floor(p[0] * 2), 1, Math.floor(p[2] * 2), 5);
        c = mix(coat.mane, strand > 0.5 ? mul(coat.mane, 1.22) : mul(coat.mane, 0.78), 0.55);
        if (part === 'tail') {
          if (v >= h - 1 - Math.floor(strand * 3) && side) return null;
          if (v < 2 && !wild) c = mix(coat.body, coat.mane, 0.5);
          if (kind === 'donkey' && v < 8 && face !== 'top') return Math.abs(p[0]) < 1.1 || side ? grain(mix(coat.body, coat.mane, 0.25), p, 0.06) : null; // a thin tail with a tuft
        }
        if (marking === 'white_field' && noise3(1, p[1], 4, 4, 3) > 0.5) c = mix(c, WHITE, 0.85);
        return grain(c, p, 0.07);
      }
      if (part.startsWith('ear')) {
        if (face === 'front') c = v === 0 ? mul(coat.body, 0.7) : mix(coat.body, [196, 150, 138], u === (part === 'earR' ? 1 : 0) || wild ? 0.45 : 0.2);
        else if (wild && v < 2) c = mix(coat.mane, coat.body, 0.2);
        return grain(shade(c, face, u, v, w, h, 0.08), p, 0.05);
      }
      if (part === 'body') {
        if (face === 'bottom') c = coat.belly;
        else if (side) c = mix(c, coat.belly, v >= h - 3 ? (v - (h - 4)) * 0.22 : 0);
        // Muscle: a soft hollow behind the shoulder and before the haunch.
        if (side && v > 1 && v < 8 && (Math.abs(p[2] + 6) < 0.6 || Math.abs(p[2] - 4) < 0.6)) c = mul(c, 0.9);
        if (face === 'top' && Math.abs(p[0]) < 1.1) c = mix(c, coat.mane, wild ? 0.75 : 0.18);
        // The donkey's cross: a stripe down each shoulder.
        if (kind === 'donkey' && side && Math.abs(p[2] + 8) < 1.1 && v < 6) c = mix(c, coat.mane, 0.7);
        if (kind === 'donkey' && face === 'top' && Math.abs(p[2] + 8) < 1.1) c = mix(c, coat.mane, 0.75);
      }
      if (part.startsWith('leg')) {
        if (p[1] < 2) { // the hoof
          const hoof: RGB = marking === 'white' || marking === 'white_field' ? [150, 130, 108] : [58, 48, 42];
          return grain(face === 'bottom' ? mul(hoof, 0.6) : p[1] > 1.4 ? mul(hoof, 1.18) : hoof, p, 0.07);
        }
        c = mix(c, coat.leg, Math.max(0, Math.min(1, (9.5 - p[1]) / 4)));
        if (kind === 'donkey' && Math.floor(p[1]) % 3 === 0 && p[1] > 5) c = mix(c, coat.mane, 0.3); // faint garters
        // Fetlock and knee.
        if (p[1] < 3) c = mul(c, 0.88);
        if (face === 'front' && Math.floor(p[1]) === 6) c = mul(c, 1.1);
      }
      if (part === 'head') {
        const fore = face === 'right' ? w - 1 - u : u; // 0 at the front
        if (cube === 0) c = mix(c, coat.belly, p[2] < -13 ? 0.25 : 0);
        if (cube === 1) {
          if (side && v === 2 && fore === 1) return EYE;
          if (side && v === 2 && fore === 2) return [92, 74, 62];
          if (side && v === 1 && (fore === 1 || fore === 2)) c = mul(c, 0.76);
          if (side && v === 3 && fore === 1) c = mix(c, WHITE, wild ? 0.4 : 0.08);
          if (side && v >= 3 && fore >= 4) c = mul(c, 0.93); // the jaw
        }
        if (cube === 2) {
          const tip = face === 'front' ? 1 : side ? Math.max(0, 1 - fore / 2.6) : face === 'top' ? Math.max(0, (v - 1.5) / 3) : 0.6;
          c = mix(c, coat.muzzle, tip);
          if (face === 'front') {
            if (v === 1 && (u === 0 || u === 3)) return mul(coat.muzzle, 0.42);
            if (v === 3) c = mul(c, 0.72);
          } else if (side && v === 3 && fore < 2) c = mul(c, 0.7);
        }
      }
      if (kind === 'horse') c = mark(marking, part, cube, face, u, v, w, h, p, c);
      return grain(shade(c, face, u, v, w, h, 0.1), p, 0.045);
    },
  };
}

const DEAD: RGB = [92, 128, 78], GONE: RGB = [62, 86, 54], RAW: RGB = [122, 62, 58], BONE: RGB = [206, 200, 178], WEED: RGB = [46, 62, 40];
/** A horse long dead and still on its feet: green hide, raw where it tore, a mane like pondweed. */
function deadHorse(live: ModelDef): ModelDef {
  return {
    parts: live.parts,
    paint(part, cube, face, u, v, w, h, p) {
      const c = live.paint(part, cube, face, u, v, w, h, p) as RGB | null;
      if (!c || isTack(part)) return c;
      const light = Math.min(1.35, 0.5 + (c[0] * 0.4 + c[1] * 0.4 + c[2] * 0.2) / 190), side = face === 'left' || face === 'right';
      if (part === 'head' && cube === 1 && side && v === 2) { const fore = face === 'right' ? w - 1 - u : u; if (fore === 1) return [186, 60, 44]; if (fore === 2) return [30, 24, 20]; }
      if (part === 'tail' || (part === 'head' && cube >= 3)) return hash3(Math.floor(p[0] * 2), Math.floor(p[1]), Math.floor(p[2] * 2), 411) > 0.86 ? null : grain(mul(WEED, light), p, 0.16, 412);
      const n = noise3(p[0], p[1], p[2], 2.7, 413), tear = noise3(p[0] + 9, p[1], p[2], 2.2, 414);
      if (tear > 0.72 && face !== 'bottom') {
        if (part === 'body' && side && tear > 0.78) return Math.floor(p[2] + 40) % 2 === 0 ? grain(BONE, p, 0.08, 415) : [44, 24, 24];
        return grain(mul(RAW, light), p, 0.14, 416);
      }
      if (part.startsWith('leg') && p[1] < 2) return c;
      return grain(mul(mix(DEAD, GONE, Math.max(0, n - 0.35) * 1.7), light), p, 0.1, 417);
    },
  };
}

const isTack = (part: string) => part === 'saddle' || part === 'bridle' || part === 'reins' || part.startsWith('chest');

/** White on a horse's coat (vanilla Markings), painted over its colour. */
function mark(m: HorseMarking, part: string, cube: number, face: string, u: number, v: number, w: number, h: number, p: [number, number, number], c: RGB): RGB {
  if (m === 'none') return c;
  const leg = part.startsWith('leg'), front = part === 'head' && face !== 'back' && face !== 'bottom';
  // A blaze down the face, for the two white ones.
  if ((m === 'white' || m === 'white_field') && part === 'head' && cube > 0) {
    if (cube === 1 && face === 'front' && (u === 2 || u === 3)) return WHITE;
    if (cube === 2 && face === 'top' && (u === 1 || u === 2)) return WHITE;
    if (cube === 2 && face === 'front' && v === 0 && (u === 1 || u === 2)) return mix(WHITE, c, 0.3);
  }
  switch (m) {
    case 'white': // stockings
      if (leg && p[1] < 5.6 + noise3(p[0], 2, p[2], 1.4, 9) * 1.6) return mix(WHITE, c, 0.08);
      return c;
    case 'white_field': // a pinto
      if (leg) return p[1] < 8 + noise3(p[0], 2, p[2], 1.8, 9) * 3 ? mix(WHITE, c, 0.08) : c;
      if (part === 'body') return patch(p, 23) > 0.54 ? mix(WHITE, c, 0.07) : c;
      if (part === 'head' && cube === 0) return patch(p, 29, 4) > 0.52 ? mix(WHITE, c, 0.07) : c;
      return c;
    case 'white_dots': // an appaloosa: a blanket of white over the rump, spotted with the coat
      if (part === 'body') {
        const blanket = Math.max(0, Math.min(1, (p[2] + 2 + noise3(p[0], p[1], p[2], 2.5, 11) * 6) / 5));
        const spot = noise3(p[0], p[1], p[2], 1.25, 47) > 0.66;
        if (blanket > 0) return spot ? c : mix(c, WHITE, blanket * 0.9);
        return noise3(p[0], p[1], p[2], 1.1, 51) > 0.78 ? mix(c, WHITE, 0.75) : c;
      }
      if (part.startsWith('legB') && p[1] > 7) return noise3(p[0], p[1], p[2], 1.2, 47) > 0.62 ? c : mix(c, WHITE, 0.7);
      return front && noise3(p[0], p[1], p[2], 1.1, 53) > 0.8 ? mix(c, WHITE, 0.6) : c;
    case 'black_dots': { // dappled with dark, with dark legs
      const dark: RGB = [34, 28, 28];
      if (leg) return mix(c, dark, Math.max(0, Math.min(0.85, (8 - p[1]) / 4)));
      return noise3(p[0], p[1], p[2], 1.3, 61) > 0.68 ? mix(c, dark, 0.68) : c;
    }
  }
  void h; void w;
  return c;
}

/** The skeleton horse: bone all over, dark between the ribs. */
function bones(part: string, cube: number, face: string, u: number, v: number, w: number, h: number, p: [number, number, number]): RGB {
  const BONE: RGB = [208, 206, 190], OLD: RGB = [156, 152, 132], GAP: RGB = [38, 36, 34], MOSS: RGB = [104, 116, 92];
  const side = face === 'left' || face === 'right';
  let c: RGB = mix(BONE, OLD, noise3(p[0], p[1], p[2], 2.2, 5) * 0.8);
  if (part === 'body') {
    const z = Math.floor(p[2] + 40);
    if (side) {
      if (v >= 2 && v < 8 && p[2] < 3) c = z % 3 === 0 ? mul(c, 0.96) : z % 3 === 1 ? mix(GAP, OLD, 0.12) : GAP;
      else if (p[2] >= 3 && v > 3 && v < 8 && (p[2] < 6 || v > 5)) c = GAP; // under the pelvis
      if (v >= 8) c = p[2] < -4 ? mul(OLD, 0.85) : GAP;
    } else if (face === 'top') {
      c = Math.abs(p[0]) < 1.1 ? (z % 2 ? BONE : mul(OLD, 0.8)) : p[2] < 3 ? (z % 3 === 0 ? c : GAP) : mul(c, 0.94);
    } else if (face === 'bottom') c = GAP;
  } else if (part === 'head') {
    if (cube === 0) c = side ? (v % 3 === 2 ? GAP : u > 1 && u < 5 ? c : mix(GAP, OLD, 0.4)) : v % 3 === 2 ? mul(OLD, 0.6) : c;
    if (cube === 1) {
      const fore = face === 'right' ? w - 1 - u : u;
      if (side && v >= 1 && v <= 2 && fore >= 1 && fore <= 2) return GAP;
      if (side && v === 4 && fore > 2) c = mul(OLD, 0.7);
    }
    if (cube === 2) {
      if (face === 'front' && v <= 1 && (u === 0 || u === 3)) return GAP;
      if (v === 3 && face !== 'top' && face !== 'bottom') return u % 2 ? [232, 230, 216] : GAP;
    }
    if (cube >= 3) c = mix(MOSS, GAP, hash3(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]), 3) * 0.6);
  } else if (part === 'tail') c = v < 6 ? (v % 2 ? c : mul(OLD, 0.7)) : mix(MOSS, GAP, hash3(u, v, 2, 3) * 0.7);
  else if (part.startsWith('leg')) {
    if (p[1] < 2) return grain([72, 68, 60], p, 0.1);
    if (Math.floor(p[1]) === 6) c = mul(c, 1.08); // the knee
    else if (side ? u === 0 || u === w - 1 : u === 0 || u === w - 1) c = mix(GAP, OLD, 0.35);
  } else if (part.startsWith('ear')) c = OLD;
  void h;
  return grain(c, p, 0.07);
}

const ARMOR: Record<HorseArmorMaterial, { plate: RGB; dark: RGB; light: RGB; cloth: RGB }> = {
  leather: { plate: [146, 88, 48], dark: [96, 54, 28], light: [182, 120, 72], cloth: [116, 66, 36] },
  copper: { plate: [204, 112, 76], dark: [142, 70, 46], light: [240, 160, 118], cloth: [70, 128, 112] },
  iron: { plate: [204, 206, 210], dark: [134, 138, 146], light: [240, 242, 246], cloth: [92, 96, 108] },
  golden: { plate: [240, 200, 72], dark: [178, 126, 36], light: [255, 238, 144], cloth: [150, 40, 40] },
  diamond: { plate: [92, 214, 206], dark: [40, 144, 146], light: [184, 250, 244], cloth: [40, 74, 126] },
  netherite: { plate: [74, 65, 69], dark: [42, 35, 39], light: [126, 112, 114], cloth: [92, 58, 44] },
};

/** Horse armor over the same bones: a crinet and chamfron, a breastplate and a skirted barding. */
export function horseArmorModel(material: HorseArmorMaterial, dye?: number): ModelDef {
  const own: RGB = dye === undefined ? [0, 0, 0] : [dye >> 16, dye >> 8 & 255, dye & 255];
  const c = dye === undefined ? ARMOR[material] : { ...ARMOR[material], plate: own, dark: mul(own, 0.62), light: mix(own, [255, 255, 255], 0.22), cloth: mul(own, 0.8) };
  const worn: Record<string, CubeDef[]> = {
    body: [{ from: [-5, 11, -12], size: [10, 10, 22], inflate: 0.3 }],
    head: [
      { from: [-2, 14, -14], size: [4, 12, 7], inflate: 0.35 },
      { from: [-3, 26, -14], size: [6, 5, 7], inflate: 0.38 },
      { from: [-2, 26, -19], size: [4, 5, 5], inflate: 0.38, skip: ['back'] },
    ],
  };
  return {
    parts: parts('horse').map((p) => ({ ...p, cubes: worn[p.name] ?? [] })),
    paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
      const side = face === 'left' || face === 'right';
      const fore = face === 'right' ? w - 1 - u : u;
      const plate = (edge: boolean, lit: boolean, seam = false): RGB => grain(edge ? c.dark : seam ? mul(c.plate, 0.84) : lit ? c.light : c.plate, p, 0.05);
      if (part === 'head') {
        if (face === 'bottom') return null;
        if (cube === 0) { // the crinet: overlapping bands down the neck
          if (face === 'front') return null;
          if (side && fore < 2) return null;
          return plate(v % 3 === 2, v % 3 === 0);
        }
        if (cube === 1) { // the chamfron, leaving the eyes free
          if (face === 'back') return null;
          if (side) return v === 0 ? plate(false, true) : v === 1 && fore > 3 ? plate(true, false) : null;
          if (face === 'front') return u === 2 || u === 3 ? plate(false, true) : plate(v === h - 1, false);
          return plate(u === 0 || u === w - 1, u === 2 || u === 3);
        }
        if (face === 'top') return plate(u === 0 || u === w - 1, v < 2);
        if (side) return v === 0 ? plate(false, false) : v === 1 && fore > 1 ? plate(true, false) : null;
        return face === 'front' && v === 0 ? plate(true, false) : null;
      }
      // The barding: plates along the back and flanks over a cloth skirt with a scalloped hem.
      if (face === 'bottom') return null;
      if (face === 'back') return v < 4 ? plate(v === 3, v === 0) : v < 7 && Math.abs(p[0]) > 1.6 ? grain(c.cloth, p, 0.06) : null;
      if (face === 'front') { // the peytral with its boss
        if ((u === 4 || u === 5) && (v === 4 || v === 5)) return grain(c.light, p, 0.04);
        return v > 8 ? null : plate(v === 8 || v === 0, v === 3 || v === 6);
      }
      if (face === 'top') return plate(u === 0 || u === w - 1, u === 4 || u === 5, Math.floor(p[2] + 40) % 4 === 0);
      const z = Math.floor(p[2] + 40);
      if (v < 5) return plate(v === 4 || z % 4 === 0, v === 0, v === 2);
      const hem = 8 + (z % 4 === 1 || z % 4 === 2 ? 1 : 0);
      if (v >= hem) return null;
      return grain(v === hem - 1 ? c.plate : mix(c.cloth, mul(c.cloth, 0.8), z % 4 === 0 ? 1 : 0), p, 0.06);
    },
  };
}

/** What moves a horse's body this frame. */
export interface HorsePose {
  /** The walk cycle's position and swing (vanilla walkAnimationPos and Speed). */
  pos: number;
  amt: number;
  headYaw: number;
  /** Radians, positive looking down. */
  pitch: number;
  /** Reared up, and head down in the grass (0-1). */
  rear: number;
  graze: number;
  /** Animation clock in ticks. */
  time: number;
  swimming: boolean;
  /** Ticks into a flick of the tail, or -1. */
  flick: number;
  saddle: boolean;
  ridden: boolean;
  chest: boolean;
  baby?: boolean;
}

/** Pose a mount (vanilla AbstractEquineModel.setupAnim). */
export function poseHorse(p: Pose, s: HorsePose): void {
  const k = s.rear, j = s.graze * (1 - k), l = 1 - k, stillness = 1 - Math.max(k, j);
  const head = p.get('head'), body = p.get('body'), tail = p.get('tail');
  const yaw = Math.max(-0.7, Math.min(0.7, s.headYaw));
  // The head nods with the stride.
  const nod = s.pitch + (s.amt > 0.2 ? Math.cos(s.pos * 0.8) * 0.15 * s.amt : 0);
  // `rest` already leans the neck 30 degrees forward; these are turns from there (positive lifts the nose).
  head.rx = -(k * (Math.PI / 12 - Math.PI / 6 + nod) + j * (2.0 - Math.PI / 6 + Math.sin(s.time * 0.25) * 0.05) + stillness * nod);
  head.ry = (1 - j) * yaw;
  head.oy = k * 8 - j * 6.5;
  head.oz = k * 8 + j * 0.5;
  body.rx = k * Math.PI / 4;
  const q = s.swimming ? 0.2 : 1, stride = Math.cos(q * s.pos * 0.6662 + Math.PI), front = stride * 0.8 * s.amt, paw = Math.cos(s.time * 0.6 + Math.PI);
  const fr = p.get('legFR'), fl = p.get('legFL'), br = p.get('legBR'), bl = p.get('legBL');
  // Hind legs bear the weight, forelegs lift and paw the air when it rears.
  bl.rx = -(Math.PI / 12 * k - stride * 0.5 * s.amt * l);
  br.rx = -(Math.PI / 12 * k + stride * 0.5 * s.amt * l);
  fl.rx = -((-Math.PI / 3 + paw * 0.6) * k + front * l);
  fr.rx = -((-Math.PI / 3 - paw * 0.6) * k - front * l);
  for (const f of [fr, fl]) { f.oy = 12 * k; f.oz = 4 * k; }
  for (const b of [br, bl]) b.oz = -1.5 * k;
  // The tail streams out behind at speed, sways at rest and flicks at flies.
  tail.rx = -(s.amt * 0.75);
  tail.ry = s.flick >= 0 ? Math.sin(s.flick * 0.7) * 0.6 * Math.max(0, 1 - s.flick / 12) : Math.sin(s.time * 0.06) * 0.06;
  tail.rz = Math.sin(s.pos * 0.3331) * 0.12 * s.amt;
  const twitch = s.time % 130;
  p.get('earR').rx = twitch < 7 ? -Math.sin(twitch / 7 * Math.PI) * 0.5 : 0;
  p.get('earL').rx = twitch > 60 && twitch < 67 ? -Math.sin((twitch - 60) / 7 * Math.PI) * 0.5 : 0;
  if (s.baby) {
    // A foal is all legs: longer than its half-sized body would give it.
    for (const leg of [fr, fl, br, bl]) { leg.scale = 1.28; leg.oy += 2.8; }
    head.oy += 2.8; body.oy += 2.8;
  }
  const show = (n: string, on: boolean) => { p.get(n).scale = on ? 1 : 0; };
  show('saddle', s.saddle); show('bridle', s.saddle); show('reins', s.saddle && s.ridden);
  show('chestR', s.chest); show('chestL', s.chest);
}
