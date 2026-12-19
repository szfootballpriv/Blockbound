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

function humanoid(limb: number): PartDef[] {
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
  { from: [4.5, 10.5, -1.5], size: [1, 1.5, 3] },
  { from: [4.5, 11.25, -4.5], size: [1, 1, 3] },
  { from: [4.5, 11.25, 1.5], size: [1, 1, 3] },
  { from: [4.5, 12, -6.5], size: [1, 1, 2] },
  { from: [4.5, 12, 4.5], size: [1, 1, 2] },
  { from: [4.5, 13, -7.5], size: [1, 1, 1] },
  { from: [4.5, 13, 6.5], size: [1, 1, 1] },
  { from: [4.75, 13.5, -6.5], size: [0.5, 0.5, 13] },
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
