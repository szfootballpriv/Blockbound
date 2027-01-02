import { CHICKEN, COW, PIG, grain, hash3, mix, mul, noise3, shade } from './animals';
import type { Face, ModelDef, RGB } from './model';
import type { FarmVariant } from '../../mobs/defs';

/**
 * Pigs, cows and chickens of warm and of cold lands (vanilla's farm animal
 * variants), on the bodies of the ones everybody knows: russet pigs and
 * woolly ones, red cattle with wide horns and shaggy golden ones, chickens
 * in amber and in slate with a tuft on the head. And a pig's saddle.
 */

type At = [number, number, number];
const LEATHER: RGB = [128, 70, 38], BUCKLE: RGB = [206, 200, 190];

/** A saddle strapped round a pig: the seat on its back, a girth and stirrups, a bridle about the snout. */
function pigTack(part: string, cube: number, face: Face, u: number, v: number, w: number, h: number, p: At): RGB | null {
  const hide = (c: RGB): RGB => shade(grain(c, p, 0.14, 871), face, u, v, w, h, 0.14);
  if (part === 'bridle') return p[1] > 10.6 && p[1] < 11.7 && face !== 'top' && face !== 'bottom' ? hide(mul(LEATHER, 0.72)) : null;
  if (cube === 1) return hide(mul(LEATHER, 0.82));
  if (face === 'bottom') return Math.abs(p[2] + 0.5) < 1 ? hide(mul(LEATHER, 0.7)) : null;
  if (face === 'front' || face === 'back') return null;
  if (face === 'top') return p[2] > -4 && p[2] < 4.2 ? hide((u + v) % 5 === 0 ? mul(LEATHER, 1.2) : LEATHER) : null;
  if (p[1] > 11.2 && p[2] > -4 && p[2] < 4.2) return hide(mul(LEATHER, 0.95)); // the flap
  if (Math.abs(p[2] + 0.5) < 1) return p[1] > 7.4 && p[1] < 8.6 ? BUCKLE : hide(mul(LEATHER, 0.74));
  return null;
}

/** The skin of the plain animal with its colours carried over to others, by how light it is there. */
const tinted = (c: RGB, dark: RGB, light: RGB, lo: number, hi: number): RGB => mix(dark, light, Math.max(0, Math.min(1, ((c[0] + c[1] + c[2]) / 3 - lo) / (hi - lo))));
/** Long hair: strands that hang down, each of its own shade, ragged at the lower edge. */
const strands = (c: RGB, p: At, u: number, v: number, seed: number): RGB => mul(c, 0.8 + 0.28 * hash3(u, Math.floor(v / 3), Math.round(p[0] + p[2]), seed) + 0.1 * noise3(p[0], p[1], p[2], 2.4, seed + 1));
const ragged = (u: number, v: number, h: number, most: number, seed: number): boolean => v >= h - Math.floor(hash3(u, 7, h, seed) * (most + 1));

export function pigModel(kind: FarmVariant): ModelDef {
  const cold = kind === 'cold', grow = cold ? 0.95 : 0.35;
  const parts = PIG.parts.map((p) => (cold && p.name === 'body' ? { ...p, cubes: [...p.cubes, { from: [-5, 6, -8] as At, size: [10, 8, 16] as At, inflate: 0.55 }] }
    : cold && p.name === 'head' ? { ...p, cubes: [...p.cubes, { from: [-4, 11, -14] as At, size: [8, 4, 6] as At, inflate: 0.4, skip: ['front' as Face] }] } : p));
  return {
    parts: [...parts,
      { name: 'saddle', parent: 'body', pivot: [0, 14, 0], cubes: [{ from: [-5, 6, -8], size: [10, 8, 16], inflate: grow }, { from: [-4, 14 + grow, 3], size: [8, 1, 2] }] },
      { name: 'bridle', parent: 'head', pivot: [0, 11, -8], cubes: [{ from: [-4, 7, -15], size: [8, 8, 7], inflate: cold ? 0.5 : 0.25 }] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      if (part === 'saddle' || part === 'bridle') return pigTack(part, cube, face, u, v, w, h, p);
      if (cold && cube === 1) {
        if (part === 'body' && (face === 'bottom' || (face !== 'top' && ragged(u, v, h, 3, 881)))) return null;
        if (part === 'head' && face !== 'top' && ragged(u, v, h, 2, 882)) return null;
        return shade(strands([226, 184, 128], p, u, v, 883), face, u, v, w, h, 0.2);
      }
      const c = PIG.paint(part, cube, face, u, v, w, h, p) as RGB | null;
      if (!c || kind === 'temperate') return c;
      if (part === 'head' && face === 'front' && v === 3 && (u === 1 || u === 2 || u === w - 2 || u === w - 3)) return c; // eyes
      if (part === 'snout') return face === 'front' && c[0] < 130 ? [62, 30, 26] : mix(c, kind === 'warm' ? [150, 84, 62] : [220, 150, 128], 0.55);
      if (part.startsWith('leg') && p[1] < 1) return mul(c, 0.72);
      if (kind === 'cold') return tinted(c, [156, 108, 66], [232, 192, 142], 90, 200);
      // Russet, with darker bristles along the back and a pale belly.
      const ridge = part === 'body' && p[1] > 13 && Math.abs(p[0]) < 2 + 1.5 * noise3(p[0], 0, p[2], 3, 884);
      const r = tinted(c, [112, 54, 34], [206, 122, 78], 90, 200);
      return ridge ? mul(r, 0.62) : p[1] < 8 && part === 'body' ? mix(r, [222, 160, 120], 0.45) : r;
    },
  };
}

export function cowModel(kind: FarmVariant): ModelDef {
  if (kind === 'temperate') return COW;
  const cold = kind === 'cold';
  const horn = (s: 1 | -1): ModelDef['parts'][number]['cubes'] => {
    const box = (x0: number, x1: number, y0: number, y1: number, z: number, d: number) => ({ from: [s > 0 ? x0 : -x1, y0, z] as At, size: [x1 - x0, y1 - y0, d] as At });
    // (Warm: wide and turned up at the ends. Cold: long, level, and bent forward and up.)
    return cold ? [box(4, 8, 20.5, 22.5, -13, 2), box(7, 9, 21, 25, -14, 2)] : [box(4, 8, 20, 22, -13.5, 2), box(7, 9, 22, 25, -13.5, 2)];
  };
  return {
    parts: COW.parts.map((p) => (p.name === 'hornR' ? { ...p, cubes: horn(1) } : p.name === 'hornL' ? { ...p, cubes: horn(-1) }
      : cold && p.name === 'body' ? { ...p, cubes: [...p.cubes, { from: [-6, 10, -9] as At, size: [12, 12, 18] as At, inflate: 0.55 }] }
        : cold && p.name === 'head' ? { ...p, cubes: [...p.cubes, { from: [-4, 19, -15] as At, size: [8, 4, 6] as At, inflate: 0.45 }] } : p)),
    paint(part, cube, face, u, v, w, h, p) {
      if (part.startsWith('horn')) return grain(shade(p[1] > 23.6 ? [92, 80, 66] : cold ? [214, 200, 168] : [232, 222, 196], face, u, v, w, h, 0.05), p, 0.06);
      if (cold && ((part === 'body' && cube === 2) || (part === 'head' && cube === 1))) {
        if (face === 'bottom') return null;
        // The fringe hangs over the brow, parted over the eyes now and then.
        if (face !== 'top' && ragged(u, v, h, part === 'body' ? 5 : face === 'front' ? 1 : 2, 891)) return null;
        return shade(strands([204, 138, 72], p, u, v, 892), face, u, v, w, h, 0.22);
      }
      const c = COW.paint(part, cube, face, u, v, w, h, p) as RGB | null;
      if (!c || (part === 'body' && cube === 1)) return c; // udder
      if (part === 'muzzle') return face === 'front' && v === 1 && (u === 1 || u === 4) ? [48, 30, 28] : cold ? mix(c, [226, 190, 160], 0.5) : mix(c, [110, 72, 62], 0.5);
      if (part === 'head' && face === 'front' && v === 3 && (u === 1 || u === 2 || u === w - 2 || u === w - 3)) return c; // eyes
      if (part.startsWith('leg') && p[1] < 2) return c; // hooves
      if (part === 'tail' && cube === 1) return cold ? shade(strands([176, 112, 56], p, u, v, 893), face, u, v, w, h) : c;
      const fur = 0.92 + 0.12 * noise3(p[0] * 3, p[1] * 3, p[2] * 3, 1, 894);
      if (cold) return shade(mul(mix([186, 120, 62], [214, 154, 92], noise3(p[0], p[1], p[2], 4, 895)), fur), face, u, v, w, h);
      // Red, with a pale underside, pale stockings and a blaze down the face.
      const pale = (part === 'body' && p[1] < 13.5 + 2 * noise3(p[0], 0, p[2], 3, 896)) || (part.startsWith('leg') && p[1] < 5 + 2 * noise3(p[0], 1, p[2], 2, 897)) || (part === 'head' && face === 'front' && u >= 3 && u <= 4);
      return shade(mul(pale ? [232, 204, 172] : mix([128, 50, 28], [166, 76, 40], noise3(p[0], p[1], p[2], 5, 898)), fur), face, u, v, w, h);
    },
  };
}

export function chickenModel(kind: FarmVariant): ModelDef {
  if (kind === 'temperate') return CHICKEN;
  const cold = kind === 'cold';
  return {
    parts: CHICKEN.parts.map((p) => (!cold ? p : p.name === 'head' ? { ...p, cubes: [...p.cubes, { from: [-2, 13, -6] as At, size: [4, 3, 4] as At, inflate: 0.6 }] }
      : p.name === 'comb' ? { ...p, cubes: [{ from: [-0.5, 16.4, -5.5] as At, size: [1, 1, 2] as At }] }
        : p.name === 'tail' ? { ...p, cubes: [{ from: [-3, 7, 4] as At, size: [6, 6, 2] as At }] } : p)),
    paint(part, cube, face, u, v, w, h, p) {
      const plain = part === 'beak' || part === 'wattle' || part.startsWith('leg') || (part === 'comb');
      if (cold && part === 'head' && cube === 1) return face !== 'top' && ragged(u, v, h, 1, 901) ? null : shade(strands([176, 196, 214], p, u, v, 902), face, u, v, w, h, 0.15);
      const c = CHICKEN.paint(part, cube, face, u, v, w, h, p) as RGB | null;
      if (!c || plain) return c;
      if (part === 'head' && c[0] < 60) return c; // eyes
      const n = noise3(p[0], p[1], p[2], 2, 903), dark = part === 'tail' || (part.startsWith('wing') && p[2] > 0.5);
      // Each feather has a darker edge.
      const edge = (u + Math.floor(v / 2)) % 3 === 0 && v % 2 === 1 ? 0.86 : 1;
      const base: RGB = cold ? mix([86, 108, 132], [136, 160, 182], n) : mix([206, 124, 46], [238, 176, 84], n);
      return shade(mul(dark ? (cold ? [56, 70, 92] : [112, 56, 28]) : p[1] < 6 ? mix(base, cold ? [196, 210, 220] : [248, 220, 158], 0.5) : base, edge), face, u, v, w, h, 0.12);
    },
  };
}
