import type { ArmorMaterial, ArmorSlot } from '../../inventory/items';
import type { Face, ModelDef, PartDef, RGB } from '../mobs/model';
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

const SKIN: RGB = [214, 162, 124];
const BELT: RGB = [86, 56, 34];

/** Who is drawn: the player, or the rival of the PvP mode, so nobody takes one for the other. */
export type PlayerSkin = 'player' | 'rival';
interface Clothes { hair: RGB; strand: RGB; shirt: RGB; trousers: RGB; boots: RGB; iris: RGB }
const CLOTHES: Record<PlayerSkin, Clothes> = {
  player: { hair: [62, 42, 30], strand: [96, 66, 44], shirt: [52, 96, 120], trousers: [92, 70, 52], boots: [58, 42, 32], iris: [44, 82, 58] },
  rival: { hair: [30, 28, 34], strand: [66, 62, 74], shirt: [138, 44, 40], trousers: [58, 58, 68], boots: [36, 32, 34], iris: [122, 62, 24] },
};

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

export function playerModel(skinId: PlayerSkin = 'player'): ModelDef {
  const k = CLOTHES[skinId], HAIR = k.hair, SHIRT = k.shirt, TROUSERS = k.trousers, BOOTS = k.boots;
  return { parts: PARTS, paint(part, _cube, face, u, v, w, h, p) {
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

type Pal = { O: RGB; L: RGB; B: RGB; D: RGB };
const PAL: Record<ArmorMaterial, Pal> = {
  leather: { O: [64, 36, 18], L: [184, 124, 80], B: [150, 94, 58], D: [104, 62, 34] },
  chainmail: { O: [40, 40, 46], L: [206, 206, 214], B: [150, 150, 158], D: [92, 92, 100] },
  iron: { O: [70, 70, 76], L: [250, 250, 250], B: [206, 206, 210], D: [140, 140, 148] },
  golden: { O: [110, 70, 10], L: [255, 246, 166], B: [246, 206, 66], D: [194, 136, 26] },
  diamond: { O: [18, 84, 84], L: [200, 255, 250], B: [86, 224, 214], D: [32, 156, 156] },
  turtle: { O: [24, 64, 26], L: [150, 220, 112], B: [72, 160, 64], D: [40, 108, 42] },
};

/** Which parts each piece covers, and how far it stands off the body (vanilla armor layers). */
const PIECE_PARTS: Record<ArmorSlot, { parts: string[]; inflate: number }> = {
  head: { parts: ['head'], inflate: 1 },
  chest: { parts: ['body', 'armR', 'armL'], inflate: 1 },
  legs: { parts: ['body', 'legR', 'legL'], inflate: 0.5 },
  feet: { parts: ['legR', 'legL'], inflate: 1 },
};

/**
 * The material's surface at a texel. `e` is the distance to where the piece
 * ends (hems, the face opening): 0 is its rim. `lit` marks texels on upper
 * edges that catch the light.
 */
function surface(m: ArmorMaterial, pal: Pal, p: [number, number, number], e: number, lit: boolean): RGB | null {
  let c: RGB;
  switch (m) {
    case 'leather': {
      // Supple hide: mottling and scuffs, a stitched seam one texel in from the hem.
      c = grain(mix(pal.B, pal.L, Math.max(0, noise3(p[0], p[1], p[2], 2, 72) - 0.55) * 1.2), p, 0.1, 73);
      if (noise3(p[0], p[1], p[2], 1.3, 77) > 0.78) c = mul(c, 0.88);
      if (e === 1 && (Math.round(p[0] + p[1] * 2 + p[2]) & 1)) c = [226, 200, 156];
      break;
    }
    case 'chainmail': {
      // Rows of interlocking rings; the gaps between them show what is underneath.
      const a = Math.round(p[0] * 2 + p[2] * 2), b = Math.round(p[1] * 2);
      const ring = (a + (b & 1)) & 1;
      if (e > 0 && !ring && (b & 1)) return null;
      c = ring ? pal.L : pal.B;
      if (!(b & 1)) c = mix(c, pal.D, 0.45);
      c = grain(c, p, 0.06, 78);
      break;
    }
    case 'iron': {
      // Brushed steel: fine horizontal brushing and a broad soft sheen.
      c = mix(pal.D, pal.L, 0.45 + Math.sin(p[1] * 0.55 + p[0] * 0.25 + p[2] * 0.25) * 0.18);
      c = grain(c, [p[0] * 0.2, p[1], p[2] * 0.2], 0.06, 74);
      break;
    }
    case 'golden': {
      // Polished gold: a bright sheen that sweeps across the plates.
      c = mix(pal.D, pal.L, 0.42 + Math.sin(p[0] * 0.7 - p[1] * 0.6 + p[2] * 0.7) * 0.3);
      c = grain(c, p, 0.04, 79);
      break;
    }
    case 'turtle': {
      // Scutes: green plates with pale growth rings, dark seams between them.
      const cell = 3.4, row = Math.round(p[1] / cell), q = p[0] + p[2] + (row & 1) * cell / 2;
      const dx = Math.abs(q / cell - Math.round(q / cell)) * 2, dy = Math.abs(p[1] / cell - row) * 2, d = Math.max(dx, dy);
      c = d > 0.8 ? pal.D : d > 0.45 ? pal.B : mix(pal.B, pal.L, 0.55);
      c = grain(c, p, 0.08, 81);
      break;
    }
    case 'diamond': {
      // Faceted gem plates: diagonal facets in three tones and a few sparkles.
      const facet = ((Math.floor((p[0] + p[1] * 0.8 + p[2]) / 2) % 3) + 3) % 3;
      c = facet === 0 ? mix(pal.B, pal.L, 0.55) : facet === 1 ? pal.B : mix(pal.B, pal.D, 0.45);
      if (hash3(Math.round(p[0] * 2), Math.round(p[1] * 2), Math.round(p[2] * 2), 76) > 0.96) c = [236, 255, 252];
      break;
    }
  }
  // The rim of the piece: a darker edge (rolled for metal, a seam for leather).
  if (e === 0) c = mix(c, pal.O, m === 'chainmail' ? 0.4 : 0.55);
  else if (lit) c = mix(c, pal.L, m === 'chainmail' ? 0.15 : 0.3);
  return c;
}

/** Does a piece cover this point of a part? */
function covers(slot: ArmorSlot, part: string, face: Face, p: [number, number, number]): boolean {
  switch (slot) {
    case 'head': return face !== 'bottom' && !(face === 'front' && p[1] < 29.5 && Math.abs(p[0]) < 3.5) && !((face === 'left' || face === 'right') && p[1] < 26 && p[2] < 0);
    case 'chest':
      if (part === 'body') return p[1] > 14.6 || face === 'top';
      return p[1] > 16.6 && face !== 'bottom';
    case 'legs':
      if (part === 'body') return p[1] < 14.6 && face !== 'top';
      return p[1] > 3.6 && face !== 'bottom';
    case 'feet': return p[1] < 4.6 && face !== 'top';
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
 * Plate seams and ornaments of each piece, as a brightness factor (1 = none):
 * the helmet's crest and brow band, the chestplate's centre ridge, pectoral
 * seam, segmented skirt and shoulder lames, knee plates on the leggings and
 * toe caps and soles on the boots.
 */
function detail(slot: ArmorSlot, part: string, face: Face, p: [number, number, number]): number {
  const [x, y, z] = p;
  switch (slot) {
    case 'head':
      if (face === 'top' && Math.abs(x) < 0.6) return 1.22; // crest
      if ((face === 'left' || face === 'right' || face === 'back') && y > 25.6 && y < 26.6) return 0.78; // brow band
      if (face === 'front' && y > 29.5 && y < 30.5) return 0.8;
      return 1;
    case 'chest':
      if (part === 'body') {
        if ((face === 'front' || face === 'back') && Math.abs(x) < 0.55 && y > 17) return 1.2; // ridge
        if (y > 19.5 && y < 20.5 && face !== 'top') return 0.8; // pectoral seam
        if (y < 17.6 && Math.round(y * 2) % 4 === 0) return 0.82; // skirt lames
        return 1;
      }
      // Pauldrons: overlapping lames, each lit along its top.
      if (face !== 'top' && (Math.round(y) === 20 || Math.round(y) === 18)) return 0.8;
      if (face !== 'top' && (Math.round(y) === 21 || Math.round(y) === 19)) return 1.12;
      return 1;
    case 'legs':
      if (part === 'body') return Math.round(y) === 13 ? 0.8 : 1; // belt line
      if (face === 'front' && y > 5.5 && y < 8.5) return Math.abs(y - 7) < 0.6 ? 1.2 : 1.08; // knee plate
      if (face !== 'top' && Math.round(y) === 9) return 0.84;
      return 1;
    case 'feet':
      if (y < 0.8) return 0.55; // sole
      if (face === 'front' && y < 2.6) return 1.15; // toe cap
      if (Math.round(y) === 3) return 0.82; // cuff seam
      return 1;
  }
  void z;
}

/** One armor piece of one material, as a model with the player's skeleton (so the same pose fits it). */
export function armorModel(slot: ArmorSlot, material: ArmorMaterial): ModelDef {
  const piece = PIECE_PARTS[slot];
  const parts: PartDef[] = PARTS.map((pt) => ({
    ...pt,
    cubes: piece.parts.includes(pt.name) ? pt.cubes.map((c) => ({ ...c, inflate: piece.inflate })) : [],
  }));
  const pal = PAL[material];
  return {
    parts,
    paint(part, _cube, face, u, v, w, h, p) {
      if (!covers(slot, part, face, p)) return null;
      const e = rimDistance(slot, part, face, p);
      const c = surface(material, pal, p, e, face === 'top' || v === 0);
      if (!c) return null;
      return shade(mul(c, detail(slot, part, face, p)), face, u, v, w, h, 0.16);
    },
  };
}
