import type { DyeColour } from '../../world/blocks';
import { CLOTH } from '../craftTiles';
import type { ModelDef, PartDef, Pose, RGB } from './model';
import { grain, mix, mul, noise3, shade } from './animals';

/**
 * The happy ghast (vanilla HappyGhastModel, drawn at 4): a cream-coloured
 * cube, content with the world, on nine short legs; its harness of cloth
 * and leather, with a seat for each side, and goggles that come down over
 * its eyes when there is someone to carry.
 */
const CREAM: RGB = [250, 247, 240], SHADE: RGB = [222, 214, 206], BLUSH: RGB = [240, 178, 170], INK: RGB = [74, 66, 76];
const LEGS = [5, 7, 4, 5, 5, 7, 8, 8, 5];
const PARTS: PartDef[] = [
  { name: 'head', pivot: [0, 8, 0], cubes: [{ from: [-8, 0, -8], size: [16, 16, 16] }] },
  ...LEGS.map((len, i): PartDef => {
    const x = (((i % 3) - (Math.floor(i / 3) % 2) * 0.5 + 0.25) / 2 * 2 - 1) * 5, z = (Math.floor(i / 3) / 2 * 2 - 1) * 5;
    return { name: `t${i}`, parent: 'head', pivot: [x, 0.5, z], cubes: [{ from: [x - 1, 0.5 - len, z - 1], size: [2, len, 2] }] };
  }),
  { name: 'goggles', parent: 'head', pivot: [0, 10, -8], cubes: [] },
];
export const HAPPY_GHAST: ModelDef = {
  parts: PARTS,
  paint(part, _cube, face, u, v, w, h, p) {
    let c = grain(mix(CREAM, SHADE, Math.max(0, noise3(p[0], p[1] * 0.6, p[2], 3.6, 911) - 0.35) * 1.1), p, 0.035, 912);
    if (part !== 'head') return shade(mul(mix(c, SHADE, 0.35), 0.96), face, u, v, w, h, 0.12);
    if (face === 'front') {
      // Eyes shut in two arcs, a small smile between them, colour in its cheeks.
      const e = u >= 2 && u <= 5 ? u - 2 : u >= 10 && u <= 13 ? 13 - u : -1;
      if (e >= 0 && ((v === 6 && (e === 1 || e === 2)) || (v === 7 && (e === 0 || e === 3)))) return INK;
      if (v === 10 && (u === 6 || u === 9)) return mix(INK, c, 0.15);
      if (v === 11 && (u === 7 || u === 8)) return mix(INK, c, 0.05);
      if ((v === 9 || v === 10) && (u === 2 || u === 3 || u === 12 || u === 13)) c = mix(c, BLUSH, v === 9 ? 0.55 : 0.35);
    }
    if (face === 'bottom') c = mul(c, 0.9);
    return shade(c, face, u, v, w, h, 0.08);
  },
};

const LEATHER: RGB = [122, 76, 44], BRASS: RGB = [214, 168, 72], GLASS: RGB = [150, 214, 236];
export function harnessModel(colour: DyeColour): ModelDef {
  const cloth = CLOTH[colour] as RGB;
  return {
    parts: PARTS.map((pt) => (pt.name === 'head' ? { ...pt, cubes: [{ from: [-8, 0, -8], size: [16, 16, 16], inflate: 0.35 }, ...([[-3, -7.4], [-3, 1.4], [-7.4, -3], [1.4, -3]] as const).map(([x, z]) => ({ from: [x, 16.3, z] as [number, number, number], size: [6, 1.5, 6] as [number, number, number] }))] }
      : pt.name === 'goggles' ? { ...pt, cubes: [{ from: [-7.5, 7, -10.4], size: [15, 5, 2.4] }, { from: [-8.6, 8.4, -9], size: [17.2, 2, 17.4] }] } : { ...pt, cubes: [] })),
    paint(part, cube, face, u, v, w, h, p) {
      const weave = (c: RGB, k = 1): RGB => grain(mul(c, k * ((Math.round(p[0] * 2 + p[1] * 2 + p[2] * 2) & 1) ? 1 : 0.94)), p, 0.05, 921);
      if (part === 'goggles') {
        if (cube === 1) return face === 'top' || face === 'bottom' ? null : grain(LEATHER, p, 0.08, 922);
        // Two round panes in brass on a leather mask.
        const a = Math.hypot(Math.abs(p[0]) - 3.9, (p[1] - 9.5) * 1.05);
        if (face === 'front') return a < 1.7 ? (p[0] < (p[0] < 0 ? -3.9 : 3.9) && p[1] > 9.6 ? [226, 246, 252] : GLASS) : a < 2.5 ? shade(BRASS, face, u, v, w, h, 0.1) : a > 3.6 && Math.abs(p[0]) > 1 ? null : grain(LEATHER, p, 0.08, 923);
        return grain(mul(LEATHER, 0.86), p, 0.08, 924);
      }
      if (cube > 0) return shade(face === 'top' ? weave(cloth, u === 0 || v === 0 || u === w - 1 || v === h - 1 ? 0.8 : 1.08) : grain(LEATHER, p, 0.08, 925), face, u, v, w, h, 0.08);
      const x = Math.abs(p[0]), z = Math.abs(p[2]);
      if (face === 'top') return shade(x > 7.2 || z > 7.2 ? weave(BRASS, 0.9) : weave(cloth), face, u, v, w, h, 0.1);
      if (face === 'bottom') return x < 1.2 || z < 1.2 ? grain(LEATHER, p, 0.08, 926) : null;
      // A blanket hanging down each side to a hemmed edge, and straps under its belly; the face stays free.
      const across = face === 'front' || face === 'back' ? x : z;
      if (face === 'front') return v < 2 ? (v === 1 ? weave(BRASS, 0.92) : weave(cloth)) : across > 6.4 && v < 8 ? weave(cloth, 0.95) : null;
      const drop = 7 - (Math.floor(across) % 4 === 0 ? 1 : 0);
      if (v < drop) return shade(v === drop - 1 ? weave(BRASS, 0.92) : v === 2 || v === 3 ? weave(mix(cloth, [255, 255, 255], 0.35)) : weave(cloth), face, u, v, w, h, 0.05);
      return across < 1.2 ? (v === 9 ? BRASS : grain(LEATHER, p, 0.08, 927)) : null;
    },
  };
}

export function poseHappyGhast(p: Pose, s: { age: number; ridden: boolean }): void {
  const head = p.get('head');
  head.rx = head.ry = 0;
  for (let i = 0; i < 9; i++) { const t = p.get(`t${i}`); t.rx = -(0.2 * Math.sin(s.age * 0.3 + i) + 0.15); t.rz = Math.sin(s.age * 0.11 + i * 2.1) * 0.05; }
  // Up on its forehead, or down over its eyes.
  const g = p.get('goggles');
  g.oy = s.ridden ? 0 : 5; g.rx = 0;
}
