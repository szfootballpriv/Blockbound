import type { ModelDef, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import { wolfModel } from './wolf';

/**
 * The armadillo: a banded, rust-coloured shell over pink skin, long ears and
 * a narrow snout; when it curls up only the ball part shows. Boxes follow
 * the vanilla proportions; the paint is original. The armor made of its
 * scutes, worn by wolves, is painted here too.
 */
const SHELL: RGB = [172, 98, 82], DEEP: RGB = [116, 62, 58], EDGE: RGB = [214, 146, 120], SKIN: RGB = [206, 148, 130], PALE: RGB = [228, 184, 162];

/** Shell plates in bands: a lit front edge, a dark seam and small scutes along each band. */
function plates(along: number, across: number, p: [number, number, number], band = 3): RGB {
  const k = ((Math.floor(along) % band) + band) % band, row = Math.floor(along / band);
  if (k === band - 1) return mul(mix(SHELL, DEEP, 0.62), 0.95 + noise3(p[0], p[1], p[2], 1.7, 63) * 0.1);
  let c: RGB = k === 0 ? mix(SHELL, EDGE, 0.5) : SHELL;
  if ((Math.floor(across) + (row & 1) * 2 + 64) % 4 === 0) c = mix(c, DEEP, 0.2);
  return mul(c, 0.94 + noise3(p[0], p[1], p[2], 1.7, 63) * 0.12);
}

export const ARMADILLO: ModelDef = {
  parts: [
    { name: 'body', pivot: [0, 3, 4], cubes: [
      { from: [-4, 2, -6], size: [8, 8, 12], inflate: 0.3 },
      { from: [-3.5, 1.6, -5.5], size: [7, 1, 11] },
    ] },
    { name: 'tail', parent: 'body', pivot: [0, 6, 5.8], rest: [-29, 0, 0], cubes: [{ from: [-0.5, 0, 5.8], size: [1, 6, 1] }] },
    { name: 'head', pivot: [0, 5, -6.5], rest: [22, 0, 0], cubes: [{ from: [-1.5, 1, -8], size: [3, 5, 2] }] },
    { name: 'earR', parent: 'head', pivot: [1, 6, -7], rest: [0, -18, -14], cubes: [{ from: [0.5, 5.5, -7], size: [2, 5, 0] }] },
    { name: 'earL', parent: 'head', pivot: [-1, 6, -7], rest: [0, 18, 14], cubes: [{ from: [-2.5, 5.5, -7], size: [2, 5, 0] }] },
    { name: 'legFR', pivot: [2, 3, -4], cubes: [{ from: [1, 0, -5], size: [2, 3, 2] }] },
    { name: 'legFL', pivot: [-2, 3, -4], cubes: [{ from: [-3, 0, -5], size: [2, 3, 2] }] },
    { name: 'legBR', pivot: [2, 3, 4], cubes: [{ from: [1, 0, 3], size: [2, 3, 2] }] },
    { name: 'legBL', pivot: [-2, 3, 4], cubes: [{ from: [-3, 0, 3], size: [2, 3, 2] }] },
    { name: 'ball', pivot: [0, 0, 0], cubes: [{ from: [-5, 0, -5], size: [10, 10, 10] }] },
  ],
  paint(part, cube, face, u, v, w, h, p) {
    if (part === 'body') {
      if (cube === 1) return face === 'top' ? null : grain(mix(SKIN, PALE, 0.4), p, 0.06);
      if (face === 'bottom') return grain(PALE, p, 0.06);
      // The shell's lower edge is a scalloped rim over bare skin.
      if (face !== 'top' && v >= h - 1) return hash3(Math.floor(p[0]), 0, Math.floor(p[2]), 3) < 0.5 ? DEEP : mul(SKIN, 0.8);
      if (face !== 'top' && v === h - 2) return grain(EDGE, p, 0.06);
      if (face === 'front') return grain(mix(plates(v, u, p), SKIN, v > 3 && u > 1 && u < w - 2 ? 0.75 : 0), p, 0.05);
      if (face === 'back') return grain(plates(v + 1, u, p), p, 0.05);
      return grain(shade(plates(p[2] + 32, face === 'top' ? p[0] + 32 : p[1], p), face, u, v, w, h, 0.1), p, 0.05);
    }
    if (part === 'ball') {
      // Shut tight: bands wrap from front to back, and head and tail plates meet low on the front.
      if (face === 'bottom') return grain(DEEP, p, 0.08);
      if (face === 'left' || face === 'right') {
        const r = Math.hypot(p[1] - 4, p[2]);
        if (r < 1.4) return grain(DEEP, p, 0.05);
        const c = Math.floor(r) % 2 === 0 ? SHELL : mix(SHELL, EDGE, 0.45);
        const spoke = Math.abs(Math.sin(Math.atan2(p[1] - 4, p[2]) * 5)) < 0.2;
        return grain(shade(spoke ? mix(c, DEEP, 0.6) : c, face, u, v, w, h, 0.12), p, 0.05);
      }
      const along = face === 'top' ? p[2] + 32 : face === 'front' ? v + 1 : h - v + 1;
      if (face === 'front' && v >= 6 && u >= 3 && u <= 6) return grain(v === 6 || u === 3 || u === 6 ? mix(SHELL, DEEP, 0.7) : mix(SHELL, EDGE, 0.55), p, 0.05); // the snout plate
      return grain(shade(plates(along, u, p), face, u, v, w, h, 0.12), p, 0.05);
    }
    if (part === 'tail') return grain(v % 2 === 0 ? SHELL : mix(DEEP, SHELL, 0.4), p, 0.06);
    if (part.startsWith('ear')) {
      if (v === h - 1 && u === (part === 'earR' ? 0 : 1)) return null;
      return grain(face === 'front' ? (v < 4 ? [224, 150, 142] : SKIN) : mix(SKIN, SHELL, 0.5), p, 0.05);
    }
    if (part === 'head') {
      if ((face === 'left' || face === 'right') && v === 1) return (face === 'right') === (u === 1) ? [30, 20, 22] : grain(SKIN, p, 0.05);
      if (face === 'front') {
        if (v === h - 1) return u === 1 ? [92, 52, 54] : [150, 94, 88]; // nose
        if (v < 2 && u === 1) return grain(mix(SHELL, EDGE, 0.3), p, 0.05); // plate on the brow
      }
      return grain(shade(v > 2 ? PALE : SKIN, face, u, v, w, h, 0.08), p, 0.05);
    }
    if (face === 'front' && v === h - 1) return u === 0 ? [240, 220, 200] : [196, 160, 144]; // claws
    return grain(mul(SKIN, 0.86), p, 0.06);
  },
};

/** Wolf armor over the wolf's own bones; `crack` 0-3 as it wears out (vanilla Crackiness.WOLF_ARMOR). */
export function wolfArmorModel(crack: number, dye?: number): ModelDef {
  // (vanilla: what is between and round the plates takes the dye.)
  const own: RGB | null = dye === undefined ? null : [dye >> 16, dye >> 8 & 255, dye & 255], rim = own ?? EDGE, dark = own ? mul(own, 0.72) : DEEP;
  const shell = (along: number, across: number, p: [number, number, number], band = 3): RGB => { const c = plates(along, across, p, band); return own ? mix(c, own, 0.42) : c; };
  const base = wolfModel('pale', false);
  const grow: Record<string, number> = { body: 0.45, mane: 0.55, head: 0.35 };
  return {
    parts: base.parts.map((p) => ({ ...p, cubes: p.name in grow ? [{ ...p.cubes[0], inflate: grow[p.name] }] : [] })),
    paint(part, _cube, face, u, v, w, h, p) {
      if (face === 'bottom') return null;
      // Cracks run through it, and at the last plates are missing.
      if (crack > 0) {
        const n = Math.abs(noise3(p[0], p[1], p[2], 2.3, 91) - 0.5);
        if (crack === 3 && hash3(Math.floor(p[0] / 2), Math.floor(p[1] / 2), Math.floor(p[2] / 2), 17) < 0.14) return null;
        if (n < 0.02 + crack * 0.022) return [58, 30, 32];
      }
      if (part === 'head') {
        // A cap with a rim, open at the face, with ear holes.
        if (face === 'front') return v === 0 ? grain(rim, p, 0.05) : null;
        if (face === 'back') return null;
        if (face === 'top') return grain(shell(v, u, p, 2), p, 0.05);
        return v > 2 ? null : v === 2 ? grain(dark, p, 0.05) : grain(mix(own ? mix(SHELL, own, 0.42) : SHELL, rim, v === 0 ? 0.4 : 0), p, 0.05);
      }
      const side = face === 'left' || face === 'right';
      const drop = part === 'mane' ? 5 : 4;
      if (face !== 'top' && v > drop) {
        // Below the plates only the strap round the chest.
        return part === 'mane' && side && Math.abs(p[2] + 4) < 1 ? grain(own ? mul(own, 0.6) : [84, 56, 46], p, 0.06) : null;
      }
      if (part === 'mane' && face === 'front' && v > 2) return null;
      if (part === 'body' && face === 'front') return null;
      if (face !== 'top' && v === drop) return grain(rim, p, 0.05);
      return grain(shade(shell(p[2] + 32, side ? p[1] : p[0] + 32, p), face, u, v, w, h, 0.1), p, 0.05);
    },
  };
}
