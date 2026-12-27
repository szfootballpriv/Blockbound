import { getItem, type ArmorMaterial, type ArmorSlot } from '../../inventory/items';
import { tilePixels } from '../TexturePainter';
import type { Face, ModelDef, PartDef, RGB } from '../mobs/model';
import { trimColour } from '../../inventory/trims';
import { markAt } from './trimMarks';
import type { Hair, Outfit, Shirt, SkinTone } from '../../net/wire';
import { grain, hash3, mix, mul, noise3, shade } from '../mobs/animals';

/**
 * The player's model (the vanilla humanoid with 4-pixel arms, 0.6 x 1.8)
 * and its armor layers. The character is this game's own: dark tousled
 * hair, a slate-teal shirt (the same sleeve as the first-person arm), a
 * leather belt, brown trousers and boots. Armor is drawn on inflated copies
 * of the body parts like vanilla's two armor layers: helmet, chestplate and
 * boots 1 pixel out, leggings half a pixel out, so it sits over the clothes.
 */

const PARTS: PartDef[] = [
  { name: 'head', pivot: [0, 24, 0], cubes: [{ from: [-4, 24, -4], size: [8, 8, 8] }] },
  { name: 'body', pivot: [0, 24, 0], cubes: [{ from: [-4, 12, -2], size: [8, 12, 4] }] },
  { name: 'armR', pivot: [5, 22, 0], cubes: [{ from: [4, 12, -2], size: [4, 12, 4] }] },
  { name: 'armL', pivot: [-5, 22, 0], cubes: [{ from: [-8, 12, -2], size: [4, 12, 4] }] },
  { name: 'legR', pivot: [1.9, 12, 0], cubes: [{ from: [-0.1, 0, -2], size: [4, 12, 4] }] },
  { name: 'legL', pivot: [-1.9, 12, 0], cubes: [{ from: [-3.9, 0, -2], size: [4, 12, 4] }] },
];

const BELT: RGB = [86, 56, 34];

/** Who is drawn: the player, or the rival of the PvP mode, so nobody takes one for the other. */
export type PlayerSkin = 'player' | 'rival';
interface Clothes { skin: RGB; hair: RGB; strand: RGB; shirt: RGB; trousers: RGB; boots: RGB; iris: RGB }
const CLOTHES: Record<PlayerSkin, Clothes> = {
  player: { skin: [214, 162, 124], hair: [62, 42, 30], strand: [96, 66, 44], shirt: [52, 96, 120], trousers: [92, 70, 52], boots: [58, 42, 32], iris: [44, 82, 58] },
  rival: { skin: [214, 162, 124], hair: [30, 28, 34], strand: [66, 62, 74], shirt: [138, 44, 40], trousers: [58, 58, 68], boots: [36, 32, 34], iris: [122, 62, 24] },
};

const SHIRT_COLOURS: Record<Shirt, RGB> = {
  teal: CLOTHES.player.shirt, red: [156, 48, 42], orange: [200, 108, 38], yellow: [204, 170, 54], green: [70, 122, 52], blue: [54, 78, 160], purple: [112, 62, 146], pink: [204, 118, 150],
  white: [206, 206, 200], grey: [116, 118, 124], black: [44, 44, 52], brown: [112, 76, 48],
};
const HAIR_COLOURS: Record<Hair, [RGB, RGB]> = {
  brown: [CLOTHES.player.hair, CLOTHES.player.strand], black: [[30, 28, 34], [66, 62, 74]], blond: [[178, 138, 72], [222, 186, 112]], red: [[138, 62, 30], [184, 92, 46]], grey: [[112, 110, 112], [152, 150, 152]], white: [[196, 194, 190], [232, 230, 226]],
};
const SKIN_COLOURS: Record<SkinTone, RGB> = { light: [240, 198, 168], fair: [228, 180, 146], tan: CLOTHES.player.skin, brown: [160, 110, 78], dark: [106, 72, 52] };
export const shirtColour = (s: Shirt): RGB => SHIRT_COLOURS[s];
export const hairColour = (h: Hair): RGB => HAIR_COLOURS[h][0];
export const skinColour = (s: SkinTone): RGB => SKIN_COLOURS[s];

let SKIN: RGB = CLOTHES.player.skin;
function skin(p: [number, number, number]): RGB {
  return grain(mix(SKIN, mul(SKIN, 0.94), noise3(p[0], p[1], p[2], 3, 51)), p, 0.05, 52);
}

/** Woven cloth: a fine twill and soft folds. */
function cloth(c: RGB, p: [number, number, number], seed: number): RGB {
  const twill = (Math.round(p[0] * 2 + p[1] * 2 + p[2] * 2) & 1) ? 1 : 0.95;
  return grain(mix(c, mul(c, 0.82), noise3(p[0], p[1], p[2], 3.5, seed) * 0.8), p, 0.07, seed + 1).map((x) => x * twill) as RGB;
}

/** Hair: strands of two shades, longer at the back. */
function hairAt({ hair, strand: light }: Clothes, p: [number, number, number]): RGB {
  const strand = hash3(Math.round(p[0] * 2), Math.round(p[1] * 0.7), Math.round(p[2] * 2), 53);
  return grain(mix(hair, light, strand > 0.7 ? 0.6 : strand * 0.3), p, 0.08, 54);
}

/** `outfit`: what an account wears, in place of the usual clothes. */
export function playerModel(skinId: PlayerSkin = 'player', outfit?: Outfit): ModelDef {
  const k: Clothes = outfit ? { ...CLOTHES[skinId], skin: SKIN_COLOURS[outfit.skin], shirt: SHIRT_COLOURS[outfit.shirt], hair: HAIR_COLOURS[outfit.hair][0], strand: HAIR_COLOURS[outfit.hair][1] } : CLOTHES[skinId];
  const HAIR = k.hair, SHIRT = k.shirt, TROUSERS = k.trousers, BOOTS = k.boots;
  return { parts: PARTS, paint(part, _cube, face, u, v, w, h, p) {
    SKIN = k.skin;
    if (part === 'head') {
      let c = skin(p);
      const hairline = face === 'top' || (face === 'back' && v < 6) || ((face === 'left' || face === 'right') && (v < 3 || (v < 5 && u > 4)))
        || (face === 'front' && (v < 2 || (v === 2 && (u < 2 || u > 5 || u === 3))));
      if (hairline) c = hairAt(k, p);
      if (face === 'front') {
        // Eyes: white, then a dark green iris looking slightly inwards; brows; a nose shadow; a small mouth.
        if (v === 4 && (u === 1 || u === 6)) c = [238, 238, 234];
        if (v === 4 && (u === 2 || u === 5)) c = k.iris;
        if (v === 3 && u >= 1 && u <= 2) c = mul(HAIR, 1.1);
        if (v === 3 && u >= 5 && u <= 6) c = mul(HAIR, 1.1);
        if (v === 5 && (u === 3 || u === 4)) c = mul(skin(p), 0.88);
        if (v === 6 && u >= 3 && u <= 4) c = [150, 92, 76];
        if (v === 7 && u >= 2 && u <= 5) c = mul(skin(p), 0.95);
      }
      if (face === 'bottom') c = mul(skin(p), 0.85);
      return shade(c, face, u, v, w, h, 0.08);
    }
    if (part === 'body') {
      let c = cloth(SHIRT, p, 55);
      // An open collar, a placket of buttons, and the belt with a brass buckle.
      if (face === 'front' && p[1] > 22 && Math.abs(p[0]) < 1.6) c = skin(p);
      if (face === 'front' && Math.abs(p[0]) < 0.6 && p[1] > 15 && p[1] < 22 && Math.round(p[1]) % 3 === 0) c = [214, 206, 180];
      if (p[1] > 12.9 && p[1] < 14.6) {
        c = grain(BELT, p, 0.12, 56);
        if (face === 'front' && Math.abs(p[0]) < 1.2) c = Math.abs(p[0]) < 0.5 ? [120, 92, 40] : [204, 170, 86];
      }
      if (p[1] < 12.9) c = cloth(TROUSERS, p, 57);
      return shade(c, face, u, v, w, h, 0.1);
    }
    if (part === 'armR' || part === 'armL') {
      // Rolled sleeves to the elbow, then forearms and hands.
      let c = p[1] > 17 ? cloth(SHIRT, p, 58) : skin(p);
      if (p[1] > 17 && p[1] < 18.2) c = mul(cloth(SHIRT, p, 58), 0.8); // rolled cuff
      if (face === 'bottom') c = mul(skin(p), 0.9);
      return shade(c, face, u, v, w, h, 0.1);
    }
    // Legs: trousers tucked into boots.
    let c = cloth(TROUSERS, p, 59);
    if (p[1] < 4) {
      c = grain(mix(BOOTS, mul(BOOTS, 1.25), noise3(p[0], p[1], p[2], 2, 60) * 0.5), p, 0.1, 61);
      if (p[1] > 3.2) c = mul(BOOTS, 1.35); // cuff
      if (p[1] < 0.8) c = [40, 30, 24]; // sole
    }
    if (face === 'bottom') c = [38, 28, 22];
    return shade(c, face, u, v, w, h, 0.1);
  } };
}
export const PLAYER: ModelDef = playerModel();

// --- Armor ------------------------------------------------------------------------------

/** Light, base and the darker border of every plate. */
type Pal = { L: RGB; B: RGB; D: RGB };
const PAL: Record<ArmorMaterial, Pal> = {
  leather: { L: [182, 120, 80], B: [160, 101, 64], D: [126, 77, 47] },
  copper: { L: [240, 160, 122], B: [210, 120, 86], D: [160, 86, 60] },
  chainmail: { L: [178, 178, 184], B: [150, 150, 156], D: [104, 104, 112] },
  iron: { L: [234, 234, 236], B: [212, 212, 215], D: [176, 176, 182] },
  golden: { L: [255, 238, 116], B: [250, 208, 56], D: [216, 156, 38] },
  diamond: { L: [142, 246, 230], B: [78, 228, 210], D: [38, 184, 172] },
  netherite: { L: [104, 94, 96], B: [72, 63, 66], D: [48, 41, 44] },
  turtle: { L: [150, 220, 112], B: [72, 160, 64], D: [40, 108, 42] },
};

/** Which parts each piece covers, and how far it stands off the body (vanilla armor layers). */
const PIECE_PARTS: Record<ArmorSlot, { parts: string[]; inflate: number }> = {
  head: { parts: ['head'], inflate: 1 },
  chest: { parts: ['body', 'armR', 'armL'], inflate: 1 },
  legs: { parts: ['body', 'legR', 'legL'], inflate: 0.5 },
  feet: { parts: ['legR', 'legL'], inflate: 1 },
};

/**
 * The material's surface at a texel, `e` texels in from the nearest edge of
 * the piece or of its face. Every plate has a darker border round a bright
 * middle that is lit from its top left (`t`, 0 to 1 across the diagonal).
 */
function surface(m: ArmorMaterial, pal: Pal, p: [number, number, number], u: number, v: number, e: number, t: number): RGB | null {
  if (m === 'chainmail') {
    // Rings in a chequer, with what is worn underneath between them, hanging from a solid hem.
    if (v > 0 && (u + v) % 2 === 1) return null;
    return mix(pal.L, pal.D, Math.min(1, v * 0.12));
  }
  if (m === 'turtle') {
    // Scutes: green plates with pale growth rings, dark seams between them.
    const cell = 3.4, row = Math.round(p[1] / cell), q = p[0] + p[2] + (row & 1) * cell / 2;
    const dx = Math.abs(q / cell - Math.round(q / cell)) * 2, dy = Math.abs(p[1] / cell - row) * 2, d = Math.max(dx, dy);
    return grain(e === 0 || d > 0.8 ? pal.D : d > 0.45 ? pal.B : mix(pal.B, pal.L, 0.55), p, 0.05, 81);
  }
  let c: RGB;
  if (e === 0) c = mix(pal.B, pal.D, 0.6 + t * 0.4);
  else if (u === 1 && v === 1) c = mix(pal.L, [255, 255, 255], m === 'leather' ? 0.1 : 0.7);
  else c = u === 1 || v === 1 ? pal.L : t < 0.62 ? mix(pal.B, pal.L, 0.4) : pal.B;
  if (m === 'leather') {
    // Hide: mottled, with a stitched seam along the edges.
    c = grain(c, p, 0.08, 73);
    if (e === 0 && (u + v) % 2 === 0) c = mix(c, pal.L, 0.35);
  }
  return c;
}

/**
 * Does a piece cover this point of a part? Vanilla's cuts: a helmet open at
 * the face with a nose guard, an open collar and a rounded hem on the
 * chestplate with sleeves to above the elbow, a waistband on the leggings and
 * boots half-way up the shin.
 */
function covers(slot: ArmorSlot, part: string, face: Face, p: [number, number, number]): boolean {
  const [x, y, z] = p, ax = Math.abs(x);
  switch (slot) {
    case 'head':
      if (face === 'top') return true;
      if (face === 'bottom') return false;
      if (face === 'front') return y > 30 || (ax < 1 && y > 28);
      if (face === 'back') return y > (ax < 3 ? 25 : 26);
      return y > (z < -2 ? 28 : z < 2 ? 27 : 26);
    case 'chest':
      if (part !== 'body') return y > 19 && face !== 'bottom';
      if (face === 'top') return ax > 2;
      if (face === 'bottom') return false;
      if (face === 'front') return y > (ax < 3 ? 13 : 14) && !(y > 23 && ax < 2) && !(y > 22 && ax < 1);
      if (face === 'back') return y > (ax < 3 ? 13 : 14);
      return y > 15;
    case 'legs':
      if (part === 'body') return y < 17 && face !== 'top';
      return y > 3 && face !== 'bottom';
    case 'feet': return y < 6 && face !== 'top';
  }
}

/** Distance (texels, up to 3) from a texel to where the piece ends on this face. */
function rimDistance(slot: ArmorSlot, part: string, face: Face, p: [number, number, number]): number {
  const side = face === 'left' || face === 'right';
  const horizontal = face === 'top' || face === 'bottom';
  let d = 3;
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    for (let k = 1; k <= 3; k++) {
      const q: [number, number, number] = horizontal
        ? [p[0] + dx * k, p[1], p[2] + dy * k]
        : [p[0] + (side ? 0 : dx * k), p[1] + dy * k, p[2] + (side ? dx * k : 0)];
      if (!covers(slot, part, face, q)) { d = Math.min(d, k - 1); break; }
    }
  }
  return d;
}

/**
 * How bright a trim is at this texel, 0 where there is none. Rib: hoops
 * round the body, open down the middle, like a cage of ribs. Snout: a
 * broad muzzle with its nostrils between two tusks, and studded bands.
 */
function trimAt(pattern: string, slot: ArmorSlot, part: string, face: Face, u: number, v: number, w: number, p: [number, number, number]): number {
  const mark = markAt(pattern, slot, part, face, u, v, w, Math.floor(p[1]) === 13);
  if (mark !== null) return mark;
  const mid = Math.abs(u - (w - 1) / 2), flat = face === 'top' || face === 'bottom', front = face === 'front', side = face === 'left' || face === 'right';
  if (pattern === 'rib') {
    if (slot === 'head') return face === 'top' ? (mid < 1 ? 1 : mid > 2 && v % 3 === 1 ? 0.8 : 0) : front ? (v === 0 || (v === 1 && mid > 2) ? 1 : 0) : v === 1 || (v === 3 && !(face === 'back' && mid < 1)) ? 1 : v === 4 && side && u % 3 === 0 ? 0.75 : 0;
    if (slot === 'chest') {
      if (flat) return 0;
      if (part !== 'body') return v === 0 || v === 2 ? 1 : 0;
      if (front || face === 'back') return mid < 1 ? (v > 1 && v % 2 === 0 ? 0.7 : 0) : v === 2 || v === 5 || v === 8 ? 1 : (v === 3 || v === 6) && mid > 3 ? 0.75 : 0;
      return v === 3 || v === 6 ? 1 : 0;
    }
    if (slot === 'legs') return flat ? 0 : part === 'body' ? (Math.floor(p[1]) === 13 ? 1 : 0) : v === 3 || v === 6 ? 1 : front && v === 4 && mid > 1 ? 0.75 : 0;
    return flat ? 0 : v === 7 || (v === 9 && !front) ? 1 : front && v === 9 && mid < 1 ? 0.8 : 0;
  }
  if (slot === 'head') return face === 'top' ? (v === 7 || v === 0 ? 0.8 : 0) : front ? (v === 0 ? 1 : v === 1 ? (mid < 2 ? 0.75 : mid > 3 ? 1 : 0) : v >= 2 && mid < 1 ? 0.9 : 0) : v === 2 ? (u % 2 ? 1 : 0.75) : v === 5 && face === 'back' ? 1 : 0;
  if (slot === 'chest') {
    if (flat) return 0;
    if (part !== 'body') return v === 0 ? 1 : v === 1 ? (u % 2 ? 0.75 : 0) : 0;
    if (!front) return v === 4 ? (u % 2 ? 1 : 0.75) : 0;
    if (v >= 4 && v <= 6 && mid < 2) return v === 5 && mid > 1 ? 0.45 : 1; // the muzzle and its nostrils
    if (mid > 2 && mid < 3 && v >= 5 && v <= 7) return 0.8; // tusks
    return v === 3 && mid > 2 ? 1 : v === 9 && mid > 1 ? 0.75 : 0;
  }
  if (slot === 'legs') return flat ? 0 : part === 'body' ? (Math.floor(p[1]) === 13 && u % 2 ? 1 : 0) : front ? (v === 3 && mid < 1 ? 0.75 : v === 4 ? 1 : v === 5 && mid > 1 ? 1 : 0) : v === 4 ? 0.8 : 0;
  return flat ? 0 : front ? (v === 9 ? 1 : v === 10 && mid > 1 ? 0.8 : 0) : v === 7 ? 0.8 : 0;
}

/** A block worn on the head (vanilla CustomHeadLayer): a pumpkin ten pixels across, or a skull a little larger than life. */
function hatModel(item: string): ModelDef {
  const skull = item.endsWith('_skull'), n = skull ? 8 : 16, half = skull ? 4.75 : 5;
  const tile = (f: Face) => tilePixels().get(skull ? `${item.slice(item.indexOf(':') + 1)}_${f === 'front' ? 'front' : f === 'top' || f === 'bottom' ? 'top' : 'side'}` : f === 'top' || f === 'bottom' ? 'pumpkin_top' : f === 'front' ? 'carved_pumpkin' : 'pumpkin_side')!;
  return {
    parts: PARTS.map((pt) => ({ ...pt, cubes: pt.name === 'head' ? [{ from: [-half, 28 - half, -half], size: [half * 2, half * 2, half * 2], texels: [n, n, n] }] : [] })),
    paint(_part, _cube, face, u, v, w, h) { const t = tile(face), i = (v * 16 + u) * 4; return shade([t[i], t[i + 1], t[i + 2]], face, u, v, w, h, 0); },
  };
}

/** Leather in any colour: lit edges, body and shade of it. */
function dyed(dye: number): Pal { const c: RGB = [dye >> 16 & 255, dye >> 8 & 255, dye & 255]; return { L: mix(c, [255, 255, 255], 0.28), B: c, D: mix(c, [0, 0, 0], 0.34) }; }

/** What a worn item looks like, and a name for that look; null for what does not show. */
export function wornModel(slot: ArmorSlot, item: string | null | undefined, trim?: string, dye = -1): { key: string; make: () => ModelDef } | null {
  const d = item ? getItem(item) : undefined, m = d?.armor?.material;
  if (m === 'elytra') return null;
  if (m !== 'leather') dye = -1;
  if (m) return { key: `${slot}:${m}${trim ? `:${trim}` : ''}${dye >= 0 ? `#${dye}` : ''}`, make: () => armorModel(slot, m, trim, dye) };
  return d?.hat && slot === 'head' ? { key: `hat:${item}`, make: () => hatModel(item!) } : null;
}

/** One armor piece of one material, as a model with the player's skeleton (so the same pose fits it); `trim`: its pattern and what of, "rib:gold". */
export function armorModel(slot: ArmorSlot, material: ArmorMaterial, trim?: string, dye = -1): ModelDef {
  const [pattern, stuff] = trim ? trim.split(':') : [], colour = stuff ? trimColour(stuff, material) : 0, tint: RGB = [colour >> 16, colour >> 8 & 255, colour & 255];
  const piece = PIECE_PARTS[slot];
  const parts: PartDef[] = PARTS.map((pt) => ({
    ...pt,
    // Sleeves a hair wider than the chestplate: in one plane they would flicker through each other.
    cubes: piece.parts.includes(pt.name) ? pt.cubes.map((c) => ({ ...c, inflate: piece.inflate + (pt.name.startsWith('arm') ? 0.04 : 0) })) : [],
  }));
  const pal = dye >= 0 ? dyed(dye) : PAL[material];
  return {
    parts,
    paint(part, _cube, face, u, v, w, h, p) {
      if (!covers(slot, part, face, p)) return null;
      const e = Math.min(rimDistance(slot, part, face, p), u, v, w - 1 - u, h - 1 - v);
      const t = pattern ? trimAt(pattern, slot, part, face, u, v, w, p) : 0;
      if (t) return shade(mul(mix(tint, [255, 255, 255], t === 1 ? 0.12 : 0), 0.6 + 0.4 * t), face, u, v, w, h, 0.05);
      const c = surface(material, pal, p, u, v, e, (u / w + v / h) / 2);
      return c && shade(c, face, u, v, w, h, 0.05);
    },
  };
}
