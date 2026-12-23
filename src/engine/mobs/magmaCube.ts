import type { ModelDef, Pose, RGB, RGBA } from './model';
import { grain, hash3, mix, mul, noise3 } from './animals';

/**
 * The magma cube (vanilla LavaSlimeModel): eight slabs of dark crust stacked
 * round a glowing heart. They spring apart as it leaps, and the fire shows
 * between them. Half a block at size 1, like the slime.
 */
const CRUST: RGB = [70, 22, 14], DARK: RGB = [40, 12, 10], EMBER: RGB = [240, 110, 24], FIRE: RGB = [255, 214, 84];

export const MAGMA_CUBE: ModelDef = {
  parts: [
    { name: 'head', pivot: [0, 0, 0], cubes: [{ from: [-2, 2, -2], size: [4, 4, 4] }] },
    ...Array.from({ length: 8 }, (_, i) => ({ name: `s${i}`, pivot: [0, i, 0] as [number, number, number], cubes: [{ from: [-4, i, -4] as [number, number, number], size: [8, 1, 8] as [number, number, number] }] })),
  ],
  paint(part, _cube, face, u, v, w, h, p): RGB | RGBA {
    if (part === 'head') {
      const c = mix(FIRE, EMBER, noise3(p[0], p[1], p[2], 1.3, 821));
      return [c[0], c[1], c[2], 160];
    }
    const row = Number(part[1]);
    // Between the slabs it glows, hotter towards the middle.
    if ((face === 'top' && row < 7) || (face === 'bottom' && row > 0)) {
      const d = Math.max(Math.abs(p[0]), Math.abs(p[2])) / 4, c = mix(FIRE, d > 0.8 ? CRUST : EMBER, Math.min(1, d * 1.05));
      return d > 0.86 ? c : [c[0], c[1], c[2], 160];
    }
    if (face === 'front') {
      // Slit eyes, two slabs high at the outer corners, burning.
      const e = u >= 1 && u <= 2 ? u - 1 : u >= 5 && u <= 6 ? 6 - u : -1;
      if (row === 5 && e >= 0) return e === 0 ? [255, 226, 110, 160] : [250, 150, 40, 160];
      if (row === 4 && e === 1) return [214, 84, 20, 160];
      if (row === 6 && e >= 0) return mul(DARK, 0.7);
    }
    let c = grain(mix(CRUST, DARK, noise3(p[0], p[1], p[2], 1.9, 822)), p, 0.26, 823);
    // Cracks with embers in them.
    const crack = Math.abs(noise3(p[0], p[1] * 1.6, p[2], 2.1, 824) - 0.5);
    if (crack < 0.026) return [EMBER[0], EMBER[1], EMBER[2], 160];
    if (crack < 0.085) c = mix(c, [150, 48, 16], 0.7);
    if (hash3(Math.round(p[0] * 2), row, Math.round(p[2] * 2), 825) > 0.94) c = [104, 40, 26];
    void v; void w; void h;
    return face === 'top' ? mul(c, 1.12) : c;
  },
};

/** The slabs part as it stretches (vanilla LavaSlimeModel.prepareMobModel). */
export function poseMagmaCube(p: Pose, squish: number): void {
  const s = Math.max(0, squish);
  p.get('head').rx = p.get('head').ry = 0;
  for (let i = 0; i < 8; i++) p.get(`s${i}`).oy = -(4 - i) * s * 1.7;
}
