import { GLOW, type Face, type ModelDef, type PartDef, type RGB, type RGBA } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * The monsters' models and skins: original designs on the vanilla
 * skeletons (humanoid zombie and skeleton, 0.6 x 1.95; an eight-legged
 * spider, 1.4 x 0.9). The zombie is a grey-green corpse in a torn tunic,
 * the skeleton is weathered bone with a carved bow, and the spider has
 * jointed two-part legs, a banded abdomen and a cluster of glowing eyes.
 */

// --- Humanoid skeleton (shared by zombie and skeleton) ---------------------------

export function humanoid(limb: number): PartDef[] {
  const h = limb / 2;
  return [
    { name: 'head', pivot: [0, 24, 0], cubes: [{ from: [-4, 24, -4], size: [8, 8, 8] }] },
    { name: 'body', pivot: [0, 24, 0], cubes: [{ from: [-4, 12, -2], size: [8, 12, 4] }] },
    { name: 'armR', pivot: [5, 22, 0], cubes: [{ from: [limb === 4 ? 4 : 4, 12, -h], size: [limb, 12, limb] }] },
    { name: 'armL', pivot: [-5, 22, 0], cubes: [{ from: [limb === 4 ? -8 : -6, 12, -h], size: [limb, 12, limb] }] },
    { name: 'legR', pivot: [limb === 4 ? 1.9 : 2, 12, 0], cubes: [{ from: [limb === 4 ? -0.1 : 1, 0, -h], size: [limb, 12, limb] }] },
    { name: 'legL', pivot: [limb === 4 ? -1.9 : -2, 12, 0], cubes: [{ from: [limb === 4 ? -3.9 : -3, 0, -h], size: [limb, 12, limb] }] },
  ];
}

// --- Zombie -------------------------------------------------------------------------

const ZOMBIE_SKIN: RGB = [112, 132, 98];
const ZOMBIE_ROT: RGB = [86, 98, 70];
const TUNIC: RGB = [124, 98, 66];
const TROUSERS: RGB = [58, 62, 70];

/** Mottled dead skin: blotches of rot and a few dark veins. */
function zombieSkin(p: [number, number, number]): RGB {
  const n = noise3(p[0], p[1], p[2], 2.5, 11);
  let c = mix(ZOMBIE_SKIN, ZOMBIE_ROT, Math.max(0, n - 0.45) * 1.8);
  if (noise3(p[0], p[1], p[2], 1.2, 12) > 0.82) c = mul(c, 0.8);
  return grain(c, p, 0.1, 13);
}

/** Where the tunic's hem and sleeves are torn away (true = skin shows). */
function torn(p: [number, number, number], edge: number, below: boolean): boolean {
  const ragged = edge + (hash3(Math.round(p[0] * 2), 0, Math.round(p[2] * 2), 14) - 0.5) * 2.2 + Math.sin(p[0] * 1.7 + p[2]) * 0.8;
  return below ? p[1] < ragged : p[1] > ragged;
}

export const ZOMBIE: ModelDef = {
  parts: humanoid(4),
  paint(part, _cube, face, u, v, w, h, p) {
    if (part === 'head') {
      let c = zombieSkin(p);
      if (face === 'front') {
        // Brow ridge, sunken sockets with dull pin-prick eyes, a slack dark mouth.
        if (v === 2 && u >= 1 && u <= 6) c = mul(c, 0.82);
        const eye = (v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6));
        if (eye) {
          c = [34, 40, 30];
          if (v === 4 && (u === 2 || u === 5)) c = [176, 162, 86];
        }
        if (v === 5 && (u === 3 || u === 4)) c = mul(c, 0.7); // nose
        if (v === 6 && u >= 2 && u <= 5) c = u === 3 ? [70, 40, 36] : [40, 28, 26];
        if (v === 7 && u >= 3 && u <= 4) c = mul(c, 0.75);
      }
      if (face === 'top' || (v === 0 && face !== 'bottom') || (face === 'back' && v < 4) || ((face === 'left' || face === 'right') && v < 2)) {
        // Lank, thinning dark hair.
        const hair = hash3(Math.round(p[0] * 2), Math.round(p[1]), Math.round(p[2] * 2), 15) > 0.22;
        if (hair) c = grain([46, 42, 36], p, 0.25, 16);
      }
      return shade(c, face, u, v, w, h, 0.1);
    }
    if (part === 'body') {
      let c = grain(mix(TUNIC, mul(TUNIC, 0.8), noise3(p[0], p[1], p[2], 3, 17)), p, 0.12, 18);
      // A rope belt, stains, and a torn hem that shows the belly skin.
      if (p[1] > 13.5 && p[1] < 14.5) c = [88, 70, 48];
      if (noise3(p[0], p[1], p[2], 2, 19) > 0.72) c = mul(c, 0.75);
      if (torn(p, 13, true) && p[1] < 13.5) c = zombieSkin(p);
      if (face === 'front' && p[1] > 20 && Math.abs(p[0]) < 1.5 + (p[1] - 20) * 0.5 && Math.abs(p[0]) > (p[1] - 20) * 0.5 - 0.5) c = zombieSkin(p); // open collar
      return shade(c, face, u, v, w, h, 0.12);
    }
    if (part.startsWith('arm')) {
      // Short ragged sleeves over grey-green arms, darker knuckles.
      let c = torn(p, 19, false) && p[1] > 18 ? grain(TUNIC, p, 0.12, 20) : zombieSkin(p);
      if (p[1] < 13) c = mul(c, 0.82);
      if (face === 'bottom') c = mul(zombieSkin(p), 0.85);
      return shade(c, face, u, v, w, h, 0.1);
    }
    // Legs: worn trousers torn at the shins, bare grimy feet.
    let c = grain(mix(TROUSERS, mul(TROUSERS, 0.75), noise3(p[0], p[1], p[2], 2.5, 21)), p, 0.12, 22);
    if (torn(p, 3.5, true)) c = mul(zombieSkin(p), 0.85);
    if (p[1] < 1.2) c = [62, 58, 48];
    if (face === 'bottom') c = [52, 48, 40];
    return shade(c, face, u, v, w, h, 0.12);
  },
};

// --- Skeleton ------------------------------------------------------------------------

const BONE: RGB = [214, 208, 190];
const BONE_DARK: RGB = [150, 144, 128];

/** Weathered bone: faint grain along the length, hairline cracks, darker hollows. */
function bone(p: [number, number, number], face: Face, u: number, v: number, w: number, h: number): RGB {
  let c = mix(BONE, BONE_DARK, noise3(p[0] * 2, p[1] * 0.5, p[2] * 2, 2, 31) * 0.35);
  if (noise3(p[0] * 3, p[1] * 3, p[2] * 3, 1, 32) > 0.83) c = mul(c, 0.78);
  return shade(grain(c, p, 0.08, 33), face, u, v, w, h, 0.15);
}

const BOW_WOOD: RGB = [122, 84, 48];

const SKELETON_PARTS = humanoid(2);
// The bow in the right hand: a stave curving back to its tips, held across the fist, and its string.
SKELETON_PARTS[2].cubes.push(
  { from: [4.5, 10.5, -1.5], size: [1, 1.5, 3], held: true },
  { from: [4.5, 11.25, -4.5], size: [1, 1, 3], held: true },
  { from: [4.5, 11.25, 1.5], size: [1, 1, 3], held: true },
  { from: [4.5, 12, -6.5], size: [1, 1, 2], held: true },
  { from: [4.5, 12, 4.5], size: [1, 1, 2], held: true },
  { from: [4.5, 13, -7.5], size: [1, 1, 1], held: true },
  { from: [4.5, 13, 6.5], size: [1, 1, 1], held: true },
  { from: [4.75, 13.5, -6.5], size: [0.5, 0.5, 13], held: true },
);

export const SKELETON: ModelDef = {
  parts: SKELETON_PARTS,
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part === 'armR' && cube > 0) {
      if (cube === 8) return [222, 218, 206]; // string
      let c = grain(mix(BOW_WOOD, mul(BOW_WOOD, 0.7), (Math.sin(p[2] * 2.3) + 1) * 0.25), p, 0.15, 34);
      if (cube === 1) c = [86, 60, 40]; // leather grip
      if (cube >= 6) c = [170, 166, 160]; // horn tips
      return shade(c, face, u, v, w, h, 0.2);
    }
    if (part === 'head') {
      let c = bone(p, face, u, v, w, h);
      if (face === 'front') {
        // Deep sockets, a nasal hole and two rows of teeth.
        if ((v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6))) return [22, 20, 18];
        if (v === 2 && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6))) c = mul(c, 0.8);
        if (v === 5 && (u === 3 || u === 4)) return [36, 32, 28];
        if (v === 6 && u >= 1 && u <= 6) return u % 2 ? [228, 224, 210] : [60, 54, 46];
        if (v === 7 && u >= 2 && u <= 5) c = mul(c, 0.82);
      }
      if ((face === 'left' || face === 'right') && v >= 5 && (face === 'right' ? u < 3 : u >= w - 3)) c = mul(c, 0.86); // jaw hinge
      return c;
    }
    if (part === 'body') {
      // A spine and ribs with gaps between, a broad pelvis at the bottom.
      const spine = Math.abs(p[0]) < 1.01;
      const rib = p[1] > 15 && p[1] < 23.5 && Math.floor(p[1]) % 2 === 1;
      const pelvis = p[1] < 14 && p[1] > 12.0 && (Math.abs(p[0]) > 1 ? p[1] > 12.5 : true);
      const shoulders = p[1] > 23;
      if (face === 'top' || face === 'bottom') return shoulders || face === 'bottom' && (spine || pelvis) ? bone(p, face, u, v, w, h) : null;
      if (face === 'back' && spine) return mul(bone(p, face, u, v, w, h), 0.9);
      if (spine || rib || pelvis || shoulders) return bone(p, face, u, v, w, h);
      return null;
    }
    // Limbs: thin bones, knobbly at the elbows and knees.
    let c = bone(p, face, u, v, w, h);
    if (Math.abs(p[1] - (part.startsWith('arm') ? 17 : 6)) < 0.6) c = mul(c, 0.82);
    if (part.startsWith('arm') && p[1] < 13) c = mul(c, 0.9);
    return c;
  },
};

// --- Spider -------------------------------------------------------------------------

const SPIDER_DARK: RGB = [48, 40, 36];
const SPIDER_MID: RGB = [70, 58, 50];
const SPIDER_MARK: RGB = [128, 52, 34];

/** Leg rest yaw per pair (front to back), degrees: front legs reach forward, hind legs back. */
const LEG_YAW = [44, 16, -16, -44];
const LEG_Z = [-1, 0, 1, 2];

function spiderLegs(): PartDef[] {
  const parts: PartDef[] = [];
  for (let i = 0; i < 4; i++) {
    const z = LEG_Z[i], yaw = LEG_YAW[i];
    for (const side of [1, -1]) {
      const s = side > 0 ? 'R' : 'L';
      parts.push({
        name: `leg${s}${i}`, pivot: [4 * side, 9, z], order: 'YZX', rest: [0, yaw * side, 25 * side],
        cubes: [{ from: [side > 0 ? 4 : -13, 8, z - 1], size: [9, 2, 2] }],
      });
      parts.push({
        name: `leg${s}${i}b`, parent: `leg${s}${i}`, pivot: [13 * side, 9, z], rest: [0, 0, -95 * side],
        cubes: [{ from: [side > 0 ? 13 : -26.5, 8.25, z - 0.75], size: [13.5, 1.5, 1.5] }],
      });
    }
  }
  return parts;
}

function hair(c: RGB, p: [number, number, number], seed: number): RGB {
  // Bristly: scattered pale and dark hairs over the hide.
  const r = hash3(p[0] * 2, p[1] * 2, p[2] * 2, seed);
  if (r > 0.9) return mix(c, [120, 104, 90], 0.5);
  if (r < 0.12) return mul(c, 0.7);
  return grain(c, p, 0.12, seed + 1);
}

export const SPIDER: ModelDef = {
  parts: [
    {
      name: 'head', pivot: [0, 9, -3], cubes: [
        { from: [-4, 5, -11], size: [8, 8, 8] },
        // Fangs under the face.
        { from: [1.5, 3.5, -11.5], size: [1, 2, 1] },
        { from: [-2.5, 3.5, -11.5], size: [1, 2, 1] },
      ],
    },
    { name: 'neck', pivot: [0, 9, 0], cubes: [{ from: [-3, 6, -3], size: [6, 6, 6] }] },
    { name: 'body', pivot: [0, 9, 9], cubes: [{ from: [-5, 5, 3], size: [10, 8, 12] }] },
    ...spiderLegs(),
  ],
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part === 'head') {
      if (cube > 0) return shade(v === h - 1 ? [40, 34, 30] : [176, 160, 138], face, u, v, w, h, 0.3);
      if (face === 'front') {
        // Eight eyes: a big glowing pair, two small above, and two more on each outer edge.
        const big = (v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6));
        const small = (v === 2 && (u === 3 || u === 4)) || (v === 5 && (u === 0 || u === 7)) || (v === 1 && (u === 1 || u === 6));
        if (big) return (v === 3 && (u === 1 || u === 5)) ? [255, 150, 120, GLOW] : [214, 28, 24, GLOW];
        if (small) return [190, 24, 20, GLOW];
        if (v === 7 && u >= 2 && u <= 5) return [30, 24, 22];
      }
      return shade(hair(mix(SPIDER_DARK, SPIDER_MID, 0.4), p, 41), face, u, v, w, h, 0.1);
    }
    if (part === 'neck') return shade(hair(SPIDER_DARK, p, 42), face, u, v, w, h, 0.1);
    if (part === 'body') {
      let c = mix(SPIDER_DARK, SPIDER_MID, noise3(p[0], p[1], p[2], 2.5, 43) * 0.8);
      if (face === 'top') {
        // A row of rust-red chevrons down the back, and a pale band across.
        const zz = p[2] - 3;
        const chev = Math.abs(Math.abs(p[0]) * 0.6 - ((zz % 3.2) - 0.8)) < 0.45 && zz > 1.5 && zz < 11 && Math.abs(p[0]) < 3.5;
        if (chev) c = mix(c, SPIDER_MARK, 0.85);
        if (zz < 1.2) c = mix(c, [110, 96, 82], 0.5);
      }
      if ((face === 'left' || face === 'right') && Math.abs(p[1] - 10) < 0.6) c = mix(c, SPIDER_MARK, 0.4);
      return shade(hair(c, p, 44), face, u, v, w, h, 0.15);
    }
    // Legs: dark and bristly, pale bands at the joints and dark claw tips.
    let c = hair(SPIDER_DARK, p, 45);
    const lower = part.endsWith('b');
    if (!lower && Math.abs(p[0]) > 11.6) c = mix(c, [140, 120, 100], 0.6);
    if (lower) {
      const along = Math.abs(p[0]) - 13;
      if (along < 1) c = mix(c, [140, 120, 100], 0.55);
      if (along > 12) c = [26, 22, 20];
    }
    return shade(c, face, u, v, w, h, 0.1);
  },
};

// --- Variants ---------------------------------------------------------------------
// Each variant keeps its family's shape and has its own skin. Original designs:
// the husk is a sun-cured desert corpse in sand-bleached wrappings, the drowned
// a waterlogged body in a sea-rotted shirt with weed in its hair and pale
// glowing eyes, the stray a frost-bleached skeleton in a tattered, rime-crusted
// mantle, and the cave spider a smaller, glossy blue-black hunter.

const HUSK_SKIN: RGB = [124, 104, 72];
const HUSK_DARK: RGB = [92, 74, 50];
const WRAP: RGB = [196, 178, 140];

/** Leathery, cracked desert skin. */
function huskSkin(p: [number, number, number]): RGB {
  let c = mix(HUSK_SKIN, HUSK_DARK, Math.max(0, noise3(p[0], p[1], p[2], 2.2, 61) - 0.4) * 1.6);
  if (noise3(p[0] * 2, p[1] * 2, p[2] * 2, 1, 62) > 0.86) c = mul(c, 0.78); // cracks
  return grain(c, p, 0.1, 63);
}

/** Sand-bleached wrappings in bands, frayed and stained. */
function wrapping(p: [number, number, number], slant: number): RGB {
  const band = Math.floor(p[1] * 1.3 + p[0] * slant) % 3 === 0;
  let c = mix(WRAP, mul(WRAP, 0.82), noise3(p[0], p[1], p[2], 2, 64));
  if (band) c = mul(c, 0.88);
  if (noise3(p[0], p[1], p[2], 1.4, 65) > 0.78) c = mix(c, [150, 120, 80], 0.5);
  return grain(c, p, 0.08, 66);
}

export const HUSK: ModelDef = {
  parts: humanoid(4),
  paint(part, _cube, face, u, v, w, h, p) {
    if (part === 'head') {
      let c = huskSkin(p);
      if (face === 'front') {
        // A heavy brow over deep, shadowed sockets with ember-dull eyes, a shrunken mouth.
        if (v === 2 && u >= 1 && u <= 6) c = mul(c, 0.72);
        const eye = (v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6));
        if (eye) c = v === 4 && (u === 2 || u === 5) ? [196, 150, 60] : [30, 24, 18];
        if (v === 5 && (u === 3 || u === 4)) c = mul(c, 0.66);
        if (v === 6 && u >= 2 && u <= 5) c = [46, 32, 24];
      }
      // A ragged head wrap over the crown.
      if (face === 'top' || (v <= 1 && face !== 'bottom') || (face === 'back' && v < 5)) c = wrapping(p, 0.4);
      return shade(c, face, u, v, w, h, 0.1);
    }
    if (part === 'body') {
      let c = wrapping(p, 0.6);
      // Gaps in the wrappings show dried skin; a cord sash.
      if (noise3(p[0], p[1], p[2], 2.2, 67) > 0.72) c = huskSkin(p);
      if (Math.abs(p[1] - 14 - p[0] * 0.3) < 0.5) c = [110, 82, 50];
      return shade(c, face, u, v, w, h, 0.12);
    }
    if (part.startsWith('arm')) {
      let c = p[1] > 19 ? wrapping(p, 0.3) : huskSkin(p);
      if (p[1] < 13) c = mul(c, 0.8);
      return shade(c, face, u, v, w, h, 0.1);
    }
    let c = wrapping(p, -0.4);
    if (p[1] < 3.5) c = huskSkin(p);
    if (p[1] < 1.2 || face === 'bottom') c = [92, 72, 50];
    return shade(c, face, u, v, w, h, 0.12);
  },
};

const DROWNED_SKIN: RGB = [92, 140, 132];
const DROWNED_DARK: RGB = [60, 98, 96];
const SHIRT: RGB = [62, 102, 128];
const WEED: RGB = [44, 96, 52];

/** Swollen, blue-green skin with dark mottling and pale barnacle flecks. */
function drownedSkin(p: [number, number, number]): RGB {
  let c = mix(DROWNED_SKIN, DROWNED_DARK, Math.max(0, noise3(p[0], p[1], p[2], 2.4, 71) - 0.35) * 1.5);
  if (hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 72) > 0.95) c = [196, 204, 186];
  return grain(c, p, 0.1, 73);
}

export const DROWNED: ModelDef = {
  parts: humanoid(4),
  paint(part, _cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part === 'head') {
      let c = drownedSkin(p);
      if (face === 'front') {
        // Pale, glowing sea-glass eyes in dark sockets; a gaping mouth.
        const eye = (v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6));
        if (eye) return v === 3 && (u === 1 || u === 5) ? [210, 255, 248, GLOW] : [96, 220, 210, GLOW];
        if (v === 2 && u >= 1 && u <= 6) c = mul(c, 0.8);
        if (v === 6 && u >= 2 && u <= 5) c = [26, 40, 40];
        if (v === 7 && u >= 3 && u <= 4) c = [26, 40, 40];
      }
      // Lank hair tangled with weed, hanging down the sides and back.
      const hairLine = face === 'top' || (face === 'back' && v < 6) || ((face === 'left' || face === 'right') && v < 3 + (u % 3)) || (face === 'front' && v === 0);
      if (hairLine) {
        const strand = hash3(Math.round(p[0] * 2), 0, Math.round(p[2] * 2), 74);
        c = strand > 0.6 ? grain(WEED, p, 0.25, 75) : grain([34, 46, 40], p, 0.2, 76);
      }
      return shade(c, face, u, v, w, h, 0.1);
    }
    if (part === 'body') {
      let c = grain(mix(SHIRT, mul(SHIRT, 0.72), noise3(p[0], p[1], p[2], 2.5, 77)), p, 0.14, 78);
      // Sea-rotted holes and weed caught on the shirt.
      if (noise3(p[0], p[1], p[2], 2, 79) > 0.7 || torn(p, 14, true) && p[1] < 14) c = drownedSkin(p);
      if (noise3(p[0] + 9, p[1], p[2], 1.5, 80) > 0.8) c = grain(WEED, p, 0.2, 81);
      return shade(c, face, u, v, w, h, 0.12);
    }
    if (part.startsWith('arm')) {
      let c = torn(p, 20, false) && p[1] > 19 ? grain(SHIRT, p, 0.14, 82) : drownedSkin(p);
      if (p[1] < 13) c = mul(c, 0.85);
      return shade(c, face, u, v, w, h, 0.1);
    }
    // Sodden trousers torn to the knee, bare feet.
    let c = grain(mix([66, 74, 70], [44, 52, 50], noise3(p[0], p[1], p[2], 2.5, 83)), p, 0.12, 84);
    if (torn(p, 6, true)) c = drownedSkin(p);
    if (p[1] < 1.2 || face === 'bottom') c = [48, 70, 66];
    return shade(c, face, u, v, w, h, 0.12);
  },
};

const STRAY_BONE: RGB = [196, 208, 210];
const MANTLE: RGB = [90, 104, 112];
const FROST: RGB = [214, 232, 240];

/** Frost-bleached bone with a blue tinge and rime in the hollows. */
function strayBone(p: [number, number, number], face: Face, u: number, v: number, w: number, h: number): RGB {
  let c = mix(STRAY_BONE, [140, 152, 158], noise3(p[0] * 2, p[1] * 0.5, p[2] * 2, 2, 91) * 0.35);
  if (noise3(p[0] * 3, p[1] * 3, p[2] * 3, 1, 92) > 0.8) c = mix(c, FROST, 0.6);
  return shade(grain(c, p, 0.08, 93), face, u, v, w, h, 0.15);
}

/** A tattered mantle, ragged at its edges, crusted with frost. */
function mantle(p: [number, number, number], face: Face, u: number, v: number, w: number, h: number): RGB {
  let c = grain(mix(MANTLE, mul(MANTLE, 0.7), noise3(p[0], p[1], p[2], 2.2, 94)), p, 0.14, 95);
  if (noise3(p[0], p[1] * 1.5, p[2], 1.6, 96) > 0.74) c = mix(c, FROST, 0.55);
  return shade(c, face, u, v, w, h, 0.14);
}

// --- Wither skeleton -------------------------------------------------------------------

const CHAR: RGB = [54, 52, 54], CHAR_DARK: RGB = [28, 26, 28], SOOT: RGB = [16, 14, 16];

/** Bone burned black, ashy along the edges. */
function charred(p: [number, number, number], face: Face, u: number, v: number, w: number, h: number): RGB {
  let c = mix(CHAR, CHAR_DARK, noise3(p[0] * 2, p[1] * 0.5, p[2] * 2, 2, 71));
  if (noise3(p[0] * 3, p[1] * 3, p[2] * 3, 1, 72) > 0.84) c = [92, 88, 88];
  return shade(grain(c, p, 0.16, 73), face, u, v, w, h, 0.15);
}

/** A head taller than the common skeleton (drawn at 1.2), and black. */
export const WITHER_SKELETON: ModelDef = {
  parts: humanoid(2),
  paint(part, _cube, face, u, v, w, h, p): RGB | RGBA | null {
    let c = charred(p, face, u, v, w, h);
    if (part === 'head') {
      if (face === 'front') {
        const socket = (u >= 1 && u <= 2) || (u >= 5 && u <= 6);
        if ((v === 3 || v === 4) && socket) return [8, 7, 9];
        if (v === 2 && socket) return mul(c, 1.5); // heavy brows
        if (v === 5 && (u === 3 || u === 4)) return SOOT;
        if (v === 6 && u >= 1 && u <= 6) return u % 2 ? [104, 100, 98] : SOOT;
        if (v === 5 && (u === 1 || u === 6)) c = mul(c, 1.25);
      }
      return c;
    }
    if (part === 'body') {
      const spine = Math.abs(p[0]) < 1.01, rib = p[1] > 15 && p[1] < 23.5 && Math.floor(p[1]) % 2 === 1;
      const pelvis = p[1] < 14 && (Math.abs(p[0]) <= 1 || p[1] > 12.5), collar = p[1] > 23;
      if (rib || pelvis || collar || (spine && face !== 'front')) return rib ? mul(c, 1.12) : c;
      if (spine && p[1] < 15) return c;
      return face === 'front' && p[1] > 16 ? [18, 15, 18] : null;
    }
    // Knuckled joints at the elbow and knee.
    const y = part.startsWith('arm') ? p[1] - 12 : p[1];
    if (Math.abs(y - 6) < 0.8) c = mul(c, 1.35);
    return y < 1 ? mul(c, 0.8) : c;
  },
};

// --- Bogged ---------------------------------------------------------------------------

const BOG_BONE: RGB = [142, 148, 110], MOSS: RGB = [78, 96, 48];

/** Bone stained by the bog, moss creeping over it from below. */
function bogBone(p: [number, number, number], face: Face, u: number, v: number, w: number, h: number): RGB {
  let c = mix(BOG_BONE, [104, 104, 76], noise3(p[0] * 2, p[1] * 0.5, p[2] * 2, 2, 291) * 0.55);
  if (noise3(p[0] * 1.2, p[1], p[2] * 1.2, 2.2, 292) > 0.62) c = mix(MOSS, [112, 128, 62], noise3(p[0], p[1], p[2], 1, 293));
  return shade(grain(c, p, 0.1, 294), face, u, v, w, h, 0.15);
}

/** Mushrooms growing on its skull: stem and cap, two red and one brown. Shears take them all off. */
const CAPS: [number, number, number, number, number][] = [[1.6, 32, -2, 3, 1], [-2.6, 32, 1.4, 4, 0], [3, 32, 2.6, 2, 0]]; // x, y, z, height, brown
const caps = CAPS.flatMap(([x, y, z, t]) => [
  { from: [x - 0.5, y, z - 0.5], size: [1, t - 1, 1], wool: true },
  { from: [x - 1.5, y + t - 2, z - 1.5], size: [3, 2, 3], wool: true },
] as PartDef['cubes']);

export const BOGGED: ModelDef = {
  parts: SKELETON_PARTS.map((q) => (q.name === 'head' ? { ...q, cubes: [...q.cubes, ...caps] } : q)),
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part === 'armR' && cube > 0) return SKELETON.paint(part, cube, face, u, v, w, h, p);
    if (part === 'head' && cube > 0) {
      const n = (cube - 1) >> 1, brown = CAPS[n][4] === 1;
      if ((cube - 1) % 2 === 0) return shade([222, 212, 188], face, u, v, w, h, 0.1);
      if (face === 'bottom') return [206, 190, 160];
      const c: RGB = brown ? [150, 110, 80] : [196, 40, 34];
      if (!brown && hash3(u, v, n * 3 + face.length, 295) > 0.72) return [240, 226, 214];
      return shade(grain(c, p, 0.08, 296), face, u, v, w, h, 0.16);
    }
    if (part === 'head') {
      let c = bogBone(p, face, u, v, w, h);
      if (face === 'front') {
        // Hollow eyes with a sickly spark, roots across the teeth.
        if ((v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6))) return v === 3 && (u === 2 || u === 5) ? [150, 186, 72, GLOW] : [20, 24, 14];
        if (v === 5 && (u === 3 || u === 4)) return [34, 36, 22];
        if (v === 6 && u >= 1 && u <= 6) return u === 3 ? MOSS : u % 2 ? [186, 186, 146] : [50, 52, 34];
      }
      if (face === 'top') c = mix(c, MOSS, 0.55);
      return c;
    }
    if (part === 'body') {
      const spine = Math.abs(p[0]) < 1.01, rib = p[1] > 15 && p[1] < 23.5 && Math.floor(p[1]) % 2 === 1;
      // Roots and weed hang through its ribs.
      const weed = hash3(Math.round(p[0] * 2), 3, Math.round(p[2] * 2), 297);
      if (face === 'top' || (weed > 0.55 && p[1] > 23 - weed * 9)) return shade(grain(mix(MOSS, [52, 66, 34], weed), p, 0.14, 298), face, u, v, w, h, 0.12);
      if (face === 'bottom' || spine || rib || p[1] < 14) return bogBone(p, face, u, v, w, h);
      return mul([34, 34, 24], 0.9 + noise3(p[0], p[1], p[2], 1, 299) * 0.3);
    }
    // Weed wound round its limbs.
    const wrap = Math.sin(p[1] * 1.4 + p[0] + (face === 'left' || face === 'right' ? p[2] * 2 : 0)) > 0.75;
    return wrap ? shade(grain(MOSS, p, 0.14, 298), face, u, v, w, h, 0.12) : bogBone(p, face, u, v, w, h);
  },
};

export const STRAY: ModelDef = {
  parts: SKELETON_PARTS,
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part === 'armR' && cube > 0) return SKELETON.paint(part, cube, face, u, v, w, h, p);
    if (part === 'head') {
      let c = strayBone(p, face, u, v, w, h);
      if (face === 'front') {
        // Sockets with a faint icy glint, a nasal hole and frost-split teeth.
        if ((v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6))) return v === 4 && (u === 2 || u === 5) ? [150, 200, 220, GLOW] : [18, 22, 26];
        if (v === 5 && (u === 3 || u === 4)) return [30, 34, 38];
        if (v === 6 && u >= 1 && u <= 6) return u % 2 ? [220, 230, 232] : [50, 56, 60];
      }
      // A ragged hood over the crown and back.
      if (face === 'top' || (face === 'back') || ((face === 'left' || face === 'right') && v < 3 + (u % 2)) || (face === 'front' && v === 0)) c = mantle(p, face, u, v, w, h);
      return c;
    }
    if (part === 'body') {
      // A ragged mantle: down the back and sides to a torn hem, over the shoulders in
      // front as a collar, with one torn flap hanging down the left of the chest.
      const rag = hash3(Math.round(p[0] * 2), 0, Math.round(p[2] * 2), 97);
      const hem = 13 + rag * 3;
      if ((face === 'back' || face === 'left' || face === 'right') && p[1] > hem) return mantle(p, face, u, v, w, h);
      if (face === 'top') return mantle(p, face, u, v, w, h);
      if (face === 'front' && (p[1] > 22 - rag * 1.5 || (p[0] > 1.5 && p[1] > hem + 2))) return mantle(p, face, u, v, w, h);
      const spine = Math.abs(p[0]) < 1.01;
      const rib = p[1] > 15 && p[1] < 23.5 && Math.floor(p[1]) % 2 === 1;
      if (face === 'bottom' || spine || rib || p[1] < 14) return strayBone(p, face, u, v, w, h);
      return null;
    }
    if (part.startsWith('arm') && p[1] > 19) return mantle(p, face, u, v, w, h);
    // Thin bones, strips of cloth wound round the shins.
    if (part.startsWith('leg') && p[1] > 2 && p[1] < 6 && Math.floor(p[1] * 2) % 2 === 0) return mantle(p, face, u, v, w, h);
    return strayBone(p, face, u, v, w, h);
  },
};

const CAVE_DARK: RGB = [20, 40, 48];
const CAVE_MID: RGB = [32, 64, 74];
const CAVE_MARK: RGB = [60, 120, 128];

export const CAVE_SPIDER: ModelDef = {
  parts: SPIDER.parts,
  paint(part, cube, face, u, v, w, h, p): RGB | RGBA | null {
    if (part === 'head') {
      if (cube > 0) return shade(v === h - 1 ? [20, 26, 30] : [150, 170, 160], face, u, v, w, h, 0.3);
      if (face === 'front') {
        const big = (v === 3 || v === 4) && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6));
        const small = (v === 2 && (u === 3 || u === 4)) || (v === 5 && (u === 0 || u === 7)) || (v === 1 && (u === 1 || u === 6));
        if (big) return (v === 3 && (u === 1 || u === 5)) ? [255, 140, 140, GLOW] : [200, 20, 40, GLOW];
        if (small) return [170, 20, 36, GLOW];
        if (v === 7 && u >= 2 && u <= 5) return [12, 18, 20];
      }
      return shade(hair(mix(CAVE_DARK, CAVE_MID, 0.4), p, 101), face, u, v, w, h, 0.1);
    }
    if (part === 'neck') return shade(hair(CAVE_DARK, p, 102), face, u, v, w, h, 0.1);
    if (part === 'body') {
      // Glossy: a sheen along the top, and a pale teal hourglass mark.
      let c = mix(CAVE_DARK, CAVE_MID, noise3(p[0], p[1], p[2], 2.5, 103) * 0.8);
      if (face === 'top') {
        const zz = p[2] - 9;
        if (Math.abs(p[0]) < 1.6 - Math.abs(zz) * 0.12 + Math.abs(zz) * 0.05 && Math.abs(zz) < 4.5 && Math.abs(Math.abs(p[0]) - Math.abs(zz) * 0.3) < 0.9) c = mix(c, CAVE_MARK, 0.85);
        c = mix(c, [90, 140, 150], 0.12);
      }
      return shade(hair(c, p, 104), face, u, v, w, h, 0.15);
    }
    let c = hair(CAVE_DARK, p, 105);
    const lower = part.endsWith('b');
    if (!lower && Math.abs(p[0]) > 11.6) c = mix(c, CAVE_MARK, 0.5);
    if (lower && Math.abs(p[0]) - 13 > 12) c = [10, 14, 16];
    return shade(c, face, u, v, w, h, 0.1);
  },
};
