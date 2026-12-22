import type { LlamaColour } from '../../mobs/defs';
import type { DyeColour } from '../../world/blocks';
import type { CubeDef, ModelDef, PartDef, Pose, RGB } from './model';
import { grain, hash3, mix, mul, noise3, shade } from './animals';

/**
 * Llamas and trader llamas (after the vanilla proportions): a barrel of
 * wool on four stout legs, a long neck and banana ears, with saddlebag
 * chests when it carries one. What it wears - a carpet, or the trader's
 * blanket - is a second layer over the same bones (llamaDecorModel).
 */
const EYE: RGB = [20, 16, 14], EYE_WHITE: RGB = [214, 208, 200];

interface Coat { wool: RGB; dark: RGB; face: RGB; leg: RGB; muzzle: RGB; ear: RGB }
const COATS: Record<LlamaColour, Coat> = {
  creamy: { wool: [220, 196, 152], dark: [190, 160, 112], face: [232, 214, 178], leg: [212, 188, 146], muzzle: [150, 118, 92], ear: [196, 150, 124] },
  white: { wool: [236, 232, 222], dark: [206, 200, 188], face: [242, 240, 234], leg: [226, 220, 210], muzzle: [150, 134, 126], ear: [212, 172, 160] },
  brown: { wool: [124, 82, 50], dark: [92, 58, 34], face: [138, 96, 62], leg: [110, 72, 44], muzzle: [66, 44, 32], ear: [150, 106, 84] },
  gray: { wool: [142, 138, 134], dark: [108, 104, 102], face: [160, 156, 152], leg: [122, 118, 116], muzzle: [70, 66, 66], ear: [164, 134, 128] },
};

const LEG = (x: number, z: number): CubeDef[] => [{ from: [x, 0, z], size: [4, 14, 4] }];

function parts(): PartDef[] {
  return [
    { name: 'body', pivot: [0, 14, 2], cubes: [{ from: [-6, 12, -8], size: [12, 10, 18] }] },
    { name: 'tail', parent: 'body', pivot: [0, 21, 9.5], rest: [-18, 0, 0], cubes: [{ from: [-2, 15, 9.5], size: [4, 6, 2] }] },
    { name: 'head', pivot: [0, 17, -6], cubes: [
      { from: [-4, 15, -12], size: [8, 18, 6] }, // neck and head
      { from: [-2, 27, -16], size: [4, 4, 9] }, // snout
      { from: [-3, 32.4, -11.5], size: [6, 1.6, 4.5], skip: ['bottom'] }, // topknot
    ] },
    { name: 'earR', parent: 'head', pivot: [2.5, 33, -9], rest: [0, 0, -6], cubes: [{ from: [1, 33, -10], size: [3, 4, 2] }] },
    { name: 'earL', parent: 'head', pivot: [-2.5, 33, -9], rest: [0, 0, 6], cubes: [{ from: [-4, 33, -10], size: [3, 4, 2] }] },
    { name: 'legFR', pivot: [3.5, 14, -5], cubes: LEG(1.5, -7) },
    { name: 'legFL', pivot: [-3.5, 14, -5], cubes: LEG(-5.5, -7) },
    { name: 'legBR', pivot: [3.5, 14, 6], cubes: LEG(1.5, 4) },
    { name: 'legBL', pivot: [-3.5, 14, 6], cubes: LEG(-5.5, 4) },
    { name: 'chestR', parent: 'body', pivot: [6, 20, 2], cubes: [{ from: [6, 13, -2], size: [3, 8, 8] }] },
    { name: 'chestL', parent: 'body', pivot: [-6, 20, 2], cubes: [{ from: [-9, 13, -2], size: [3, 8, 8] }] },
  ];
}

export function llamaModel(colour: LlamaColour = 'creamy'): ModelDef {
  const k = COATS[colour];
  return {
    parts: parts(),
    paint(part, cube, face, u, v, w, h, p) {
      const side = face === 'left' || face === 'right';
      if (part.startsWith('chest')) {
        const edge = u === 0 || v === 0 || u === w - 1 || v === h - 1;
        let c: RGB = edge ? [92, 58, 26] : [164, 112, 52];
        if (!edge && v % 3 === 1) c = mul(c, 0.86);
        if (side && v === 3) c = [70, 44, 22];
        if (side && (u === 3 || u === 4) && v >= 2 && v <= 4) c = [206, 206, 204];
        return grain(c, p, 0.08);
      }
      // Fleece: clumps with lit tops and dark hollows, falling in locks.
      const lock = noise3(p[0], p[1] * 0.6, p[2], 1.7, 13), clump = noise3(p[0], p[1], p[2], 3.6, 29);
      let c: RGB = mix(k.wool, k.dark, Math.max(0, clump - 0.35) * 0.9);
      if (lock > 0.66) c = mul(c, 1.09); else if (lock < 0.3) c = mul(c, 0.88);
      if (part === 'body') {
        if (face === 'bottom') c = mul(k.dark, 0.84);
        else if (v === h - 1 && side) c = hash3(Math.floor(p[2] + 40), 1, face === 'left' ? 1 : 2, 7) > 0.45 ? mul(c, 0.82) : k.dark; // a ragged hem of locks
        if (colour === 'brown' && clump > 0.62 && side) c = mix(c, [226, 210, 184], 0.5); // piebald flanks
        return grain(shade(c, face, u, v, w, h, 0.1), p, 0.06);
      }
      if (part === 'tail') return grain(shade(c, face, u, v, w, h, 0.1), p, 0.08);
      if (part.startsWith('ear')) {
        if (face === 'front') return grain(u === 1 && v > 0 ? k.ear : k.face, p, 0.05);
        return grain(v === 0 ? mul(k.dark, 0.8) : k.face, p, 0.06);
      }
      if (part === 'head') {
        const fore = face === 'right' ? w - 1 - u : u; // 0 at the front
        if (cube === 2) return grain(mul(c, lock > 0.5 ? 1.05 : 0.9), p, 0.08);
        if (cube === 1) { // snout: pale, with a soft dark nose and a split lip
          let s: RGB = mix(k.face, k.muzzle, face === 'front' ? 0.45 : side ? Math.max(0, 0.7 - fore * 0.2) : face === 'top' ? Math.max(0, (v - 5) * 0.2) : 0.3);
          if (face === 'front') {
            if (v === 0 && (u === 1 || u === 2)) return k.muzzle;
            if (v === 1 && (u === 0 || u === 3)) return mul(k.muzzle, 0.5);
            if (v === 2 && (u === 1 || u === 2)) return mul(k.muzzle, 0.68);
            if (v === 3) s = mul(s, 0.8);
          } else if (side && v === 2 && fore < 3) s = mul(k.muzzle, 0.7);
          return grain(s, p, 0.05);
        }
        // Head end of the neck: short-haired face, then fleece below the jaw.
        if (v < 7) {
          c = mix(k.face, c, face === 'front' || side && fore < 4 ? 0.15 : 0.8);
          if (side && v === 3 && fore === 1) return EYE;
          if (side && v === 3 && fore === 0) return EYE_WHITE;
          if (face === 'front' && v === 3 && (u === 0 || u === 7)) return EYE;
          if (side && v === 2 && fore < 3) c = mul(c, 0.8); // brow and lashes
          if (side && v === 4 && fore < 2) c = mul(c, 0.9);
          if (face === 'front' && v === 6) c = mul(c, 0.82); // under the jaw
        } else if (v === 7) c = mul(c, 0.86);
        return grain(shade(c, face, u, v, w, h, 0.06), p, 0.06);
      }
      // Legs: woolly breeches above the knee, bare below, two dark toes.
      if (p[1] < 1.6) return grain(face === 'front' && (u === 1 || u === 2) && u % 2 ? [40, 34, 30] : [66, 54, 46], p, 0.07);
      c = p[1] > 8.5 ? c : mix(k.leg, k.face, 0.2);
      if (Math.floor(p[1]) === 8) c = mul(c, 0.78);
      if (Math.floor(p[1]) === 6 && face === 'front') c = mul(c, 1.08);
      return grain(shade(c, face, u, v, w, h, 0.08), p, 0.055);
    },
  };
}

/** Each blanket's ground colour and the two colours woven into it. */
const WEAVE: Record<DyeColour, [RGB, RGB, RGB]> = {
  white: [[232, 234, 234], [156, 164, 168], [196, 60, 50]], orange: [[236, 122, 26], [250, 206, 86], [140, 52, 22]],
  magenta: [[186, 70, 176], [244, 168, 226], [96, 28, 104]], light_blue: [[72, 172, 214], [220, 242, 248], [34, 88, 156]],
  yellow: [[244, 194, 44], [255, 240, 160], [190, 92, 26]], lime: [[116, 186, 32], [220, 244, 140], [48, 112, 32]],
  pink: [[236, 142, 174], [255, 222, 230], [176, 62, 108]], gray: [[70, 78, 82], [160, 168, 170], [30, 34, 38]],
  light_gray: [[150, 150, 144], [226, 226, 220], [92, 92, 90]], cyan: [[24, 142, 146], [140, 226, 214], [14, 70, 88]],
  purple: [[122, 46, 174], [214, 160, 240], [250, 204, 84]], blue: [[56, 62, 160], [128, 172, 240], [240, 220, 120]],
  brown: [[118, 76, 44], [220, 184, 130], [66, 38, 22]], green: [[86, 112, 28], [196, 212, 110], [44, 62, 16]],
  red: [[166, 42, 36], [246, 196, 90], [240, 232, 214]], black: [[34, 34, 40], [120, 116, 128], [190, 50, 44]],
};
/** The wandering trader's livery: blue with gold and a red border. */
const TRADER: [RGB, RGB, RGB] = [[52, 84, 160], [242, 196, 76], [172, 48, 44]];

/** A woven blanket with tassels, and a halter to match. */
export function llamaDecorModel(colour: DyeColour | 'trader'): ModelDef {
  const [ground, light, line] = colour === 'trader' ? TRADER : WEAVE[colour];
  const worn: Record<string, CubeDef[]> = {
    body: [{ from: [-6, 12, -8], size: [12, 10, 18], inflate: 0.5 }],
    head: [{ from: [-4, 15, -12], size: [8, 18, 6], inflate: 0.3 }, { from: [-2, 27, -16], size: [4, 4, 9], inflate: 0.3 }],
  };
  return {
    parts: parts().map((p) => ({ ...p, cubes: worn[p.name] ?? [] })),
    paint(part, cube, face, u, v, w, h, p) {
      const side = face === 'left' || face === 'right';
      const knit = (c: RGB): RGB => grain((u + v) % 2 ? mul(c, 0.93) : c, p, 0.05);
      if (part === 'head') {
        const fore = face === 'right' ? w - 1 - u : u;
        if (cube === 1) { // noseband with a tassel under it
          if (side && fore === 4) return knit(line);
          if ((face === 'top' && v === 4) || (face === 'bottom' && (v === 4 || v === h - 5))) return knit(line);
          return null;
        }
        if (face === 'top' || face === 'bottom') return null;
        if (v === 6 && (side || face === 'back')) return knit(line); // throat strap
        if (side && fore === 3 && v < 6 && v > 1) return knit(line);
        // A collar at the foot of the neck, hung with bobbles.
        if (v === h - 5) return knit(light);
        if (v === h - 4) return knit(ground);
        if (v === h - 3) return knit(line);
        if (v === h - 2 && u % 2 === 0) return knit(light);
        return null;
      }
      if (face === 'bottom' || face === 'front' || face === 'back') return null;
      // z runs along the back: the blanket covers the middle, front hem behind the neck.
      const along = Math.floor(p[2] + 8.5), last = 15; // 0 at the shoulder
      if (along < 1 || along > last) return null;
      const rim = along === 1 || along === last;
      if (side) {
        if (v > 7) return null;
        if (v === 7) return along % 2 ? knit(light) : null; // tassels
        if (v === 6) return knit(line);
        if (rim) return knit(line);
        if (v === 5) return knit(light);
        // A row of stepped diamonds.
        const d = Math.abs(((along - 2) % 6) - 3) + Math.abs(v - 2);
        return knit(d === 0 ? line : d === 1 ? light : d === 2 && v !== 2 ? mul(ground, 0.82) : ground);
      }
      if (rim) return knit(line);
      if (along === 2 || along === last - 1) return knit(light);
      const mid = Math.abs(u - (w - 1) / 2);
      if (mid < 1) return knit(along % 3 === 0 ? line : light);
      if (Math.floor(mid) === 3) return knit(along % 2 ? line : ground);
      return knit(ground);
    },
  };
}

export interface LlamaPose { pos: number; amt: number; headYaw: number; pitch: number; time: number; chest: boolean; baby?: boolean; /** Ticks since it spat, or -1. */ spat: number }

/** vanilla LlamaModel.setupAnim, with a sway of the neck, flicking ears and a toss of the head as it spits. */
export function poseLlama(p: Pose, s: LlamaPose): void {
  const head = p.get('head'), stride = Math.cos(s.pos * 0.6662), k = 1.4 * s.amt;
  head.rx = -s.pitch - Math.sin(s.pos * 0.6662 * 2) * 0.05 * s.amt;
  head.ry = s.headYaw;
  if (s.spat >= 0 && s.spat < 10) head.rx += s.spat < 3 ? s.spat / 3 * 0.35 : 0.35 - Math.sin((s.spat - 3) / 7 * Math.PI) * 0.6 - (s.spat - 3) / 7 * 0.35;
  p.get('legBR').rx = -stride * k; p.get('legBL').rx = stride * k;
  p.get('legFR').rx = stride * k; p.get('legFL').rx = -stride * k;
  p.get('body').rz = Math.sin(s.pos * 0.6662) * 0.03 * s.amt;
  const tail = p.get('tail');
  tail.rx = -s.amt * 0.4; tail.rz = Math.sin(s.time * 0.07) * 0.08 + Math.sin(s.pos * 0.6662) * 0.15 * s.amt;
  const t = s.time % 150;
  p.get('earR').rx = t < 8 ? -Math.sin(t / 8 * Math.PI) * 0.6 : 0;
  p.get('earL').rx = t > 70 && t < 78 ? -Math.sin((t - 70) / 8 * Math.PI) * 0.6 : 0;
  p.get('chestR').scale = p.get('chestL').scale = s.chest ? 1 : 0;
}
