import type { ModelDef, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';
import type { FrogVariant } from '../../mobs/defs';

/**
 * Frogs: a flat, broad body, eyes on top of the head, splayed webbed feet
 * and a throat that swells when it croaks. Three kinds by climate, as in
 * vanilla (orange temperate, pale warm, green cold); the paint is original.
 */
interface Skin { back: RGB; dark: RGB; belly: RGB; spot: RGB; toe: RGB; eye: RGB; throat: RGB }
const SKINS: Record<FrogVariant, Skin> = {
  temperate: { back: [201, 112, 52], dark: [160, 80, 36], belly: [236, 196, 140], spot: [126, 60, 32], toe: [236, 160, 84], eye: [236, 196, 74], throat: [246, 214, 168] },
  warm: { back: [186, 176, 158], dark: [148, 134, 116], belly: [240, 236, 224], spot: [112, 98, 84], toe: [214, 204, 186], eye: [226, 146, 60], throat: [250, 246, 236] },
  cold: { back: [92, 130, 66], dark: [62, 98, 50], belly: [206, 206, 142], spot: [40, 70, 40], toe: [142, 172, 84], eye: [232, 208, 88], throat: [226, 224, 166] },
};

/** Webbed toes on a flat 8 x 8 plate: `f` pixels ahead of the wrist, `s` to the side. */
function toes(f: number, s: number): 'toe' | 'web' | null {
  const a = Math.abs(s);
  if (a < 1.5 && f > -1.5 && f < 0.6) return 'web';
  if (f < 0) return null;
  if (a < 1 && f < 3.6) return 'toe';
  if (Math.abs(a - f - 0.4) < 0.95 && f < 3.6) return 'toe';
  return f < 2 && a < f + 0.5 ? 'web' : null;
}

export function frogModel(kind: FrogVariant): ModelDef {
  const c = SKINS[kind];
  return {
    parts: [
      { name: 'body', pivot: [0, 2, 4], cubes: [{ from: [-3.5, 1, -4], size: [7, 3, 9] }] },
      { name: 'head', parent: 'body', pivot: [0, 4, 3], cubes: [{ from: [-3.5, 3, -4], size: [7, 3, 9], inflate: 0.02 }] },
      { name: 'eyeR', parent: 'head', pivot: [2, 7, -1.5], cubes: [{ from: [0.5, 6, -3], size: [3, 2, 3] }] },
      { name: 'eyeL', parent: 'head', pivot: [-2, 7, -1.5], cubes: [{ from: [-3.5, 6, -3], size: [3, 2, 3] }] },
      // Three links that slide out of its mouth one after the other.
      ...[0, 1, 2].map((i) => ({ name: `tongue${i}`, parent: 'body', pivot: [0, 3.4, -3] as [number, number, number], cubes: [{ from: [-1.5, 3.1, -3.9] as [number, number, number], size: [3, 0.6, 7] as [number, number, number] }, ...(i === 2 ? [{ from: [-2, 2.9, -4.4] as [number, number, number], size: [4, 1, 2] as [number, number, number] }] : [])] })),
      { name: 'throat', parent: 'body', pivot: [0, 2.2, -2], cubes: [{ from: [-3.5, 1, -4], size: [7, 2, 3], inflate: 0.1 }] },
      { name: 'armR', parent: 'body', pivot: [4, 3, -2.5], cubes: [{ from: [3, 0, -3.5], size: [2, 3, 3] }, { from: [0, 0.12, -7.5], size: [8, 0, 8] }] },
      { name: 'armL', parent: 'body', pivot: [-4, 3, -2.5], cubes: [{ from: [-5, 0, -3.5], size: [2, 3, 3] }, { from: [-8, 0.12, -7.5], size: [8, 0, 8] }] },
      { name: 'legR', pivot: [3.5, 3, 4], cubes: [{ from: [2.5, 0, 2], size: [3, 3, 4] }, { from: [1.5, 0.08, 0], size: [8, 0, 8] }] },
      { name: 'legL', pivot: [-3.5, 3, 4], cubes: [{ from: [-5.5, 0, 2], size: [3, 3, 4] }, { from: [-9.5, 0.08, 0], size: [8, 0, 8] }] },
    ],
    paint(part, cube, face, u, v, w, h, p) {
      if (part.startsWith('tongue')) return shade(grain([222, 104, 112], p, 0.08, 305), face, u, v, w, h, 0.14);
      const limb = part.startsWith('arm') || part.startsWith('leg');
      if (limb && cube === 1) {
        const side = part.endsWith('R') ? 1 : -1, arm = part.startsWith('arm');
        // Front feet point ahead, hind feet out to the side.
        const px = p[0] * side, t = arm ? toes(-3.5 - p[2] + 0.5, px - 4) : toes((px - 5.5) * 0.7 - (p[2] - 4) * 0.7 + 0.4, (px - 5.5) * 0.7 + (p[2] - 4) * 0.7);
        if (!t) return null;
        return grain(t === 'toe' ? c.toe : mul(mix(c.toe, c.dark, 0.35), 0.92), p, 0.05);
      }
      if (part === 'throat') return grain(shade(c.throat, face, u, v, w, h, 0.1), p, 0.03);
      if (part.startsWith('eye')) {
        const out = part === 'eyeR' ? face === 'right' : face === 'left';
        // A wide dark slit in a bright iris, looking out and ahead.
        if (out) return v === 0 && u === 1 ? [18, 16, 16] : v === 1 && u === 1 ? [30, 26, 20] : c.eye;
        if (face === 'front') { const o = part === 'eyeR' ? u : w - 1 - u; return v === 0 && o === 1 ? [18, 16, 16] : o < 2 ? (v === 0 || o === 0 ? c.eye : c.dark) : c.dark; }
        return grain(shade(mix(c.back, c.dark, 0.25), face, u, v, w, h, 0.1), p, 0.05);
      }
      // Skin: mottled above, spots down the back, a pale belly and lip.
      const n = noise3(p[0], p[1], p[2], 1.8, 31);
      let col = mix(c.back, c.dark, Math.max(0, n - 0.35) * 1.2);
      const spot = noise3(p[0] + 9, 0, p[2], 1.5, 77);
      if ((face === 'top' || limb) && spot > 0.7) col = c.spot;
      if (part === 'head') {
        if (face === 'bottom') col = c.belly;
        else if (face !== 'top' && v === h - 1) col = c.belly;
        else if (face === 'front' && v === 1) col = mul(c.dark, 0.72); // the wide mouth
        else if ((face === 'left' || face === 'right') && v === 1 && p[2] < 0.5) col = mul(c.dark, 0.72);
        if (face === 'front' && v === 0 && (u === 2 || u === 4)) col = c.spot; // nostrils
      } else if (part === 'body') {
        if (face === 'bottom' || (face !== 'top' && v >= 1)) col = v === 1 && hash3(p[0], p[1], p[2], 3) > 0.6 ? mix(c.belly, c.back, 0.4) : c.belly;
      }
      return grain(shade(col, face, u, v, w, h, 0.08), p, 0.05);
    },
  };
}

/** The tadpole: a round head with beady eyes and a thin tail with a clear fin. */
export const TADPOLE: ModelDef = {
  parts: [
    { name: 'head', pivot: [0, 2, 0], cubes: [{ from: [-1.5, 1, -3], size: [3, 2, 3] }] },
    { name: 'tail', pivot: [0, 2, 0], cubes: [{ from: [0, 1, 0], size: [0, 2, 7] }] },
  ],
  paint(part, _cube, face, u, v, w, h, p) {
    const back: RGB = [96, 74, 56], belly: RGB = [140, 114, 88];
    if (part === 'tail') {
      const along = p[2]; // 0.5 at the root to 6.5 at the tip
      if (along > 6 && v === 0) return null;
      return grain(v === 1 && along < 5 ? [82, 62, 48] : along > 4.5 ? [150, 124, 100] : [120, 94, 74], p, 0.08);
    }
    if ((face === 'left' || face === 'right') && v === 0 && p[2] < -1.5 && p[2] > -2.8) return [16, 14, 16];
    if (face === 'front' && v === 0 && (u === 0 || u === w - 1)) return [16, 14, 16];
    return grain(shade(face === 'bottom' || (face !== 'top' && v === h - 1) ? belly : back, face, u, v, w, h, 0.12), p, 0.07);
  },
};
