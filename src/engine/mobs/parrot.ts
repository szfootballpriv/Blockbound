import type { ModelDef, RGB } from './model';
import { grain, mix, mul, shade } from './animals';
import type { ParrotVariant } from '../../mobs/defs';

/**
 * The parrot: a small upright bird with a hooked beak, a crest and a long
 * tail, in five painted plumages (vanilla's kinds, original paint). The
 * body leans back and the wings lie along it until it flies.
 */
interface Plumage {
  main: RGB; dark: RGB; belly: RGB;
  /** Wing bands from the shoulder down. */
  wing: [RGB, RGB, RGB];
  tail: RGB; tip: RGB; crest: RGB;
  face: RGB; beak: RGB; hook: RGB;
}
const BLACK: RGB = [38, 36, 40], CREAM: RGB = [236, 226, 204], WHITE: RGB = [246, 244, 240];
const PLUMAGE: Record<ParrotVariant, Plumage> = {
  red_blue: { main: [218, 34, 28], dark: [172, 20, 22], belly: [232, 62, 44], wing: [[206, 30, 26], [246, 200, 44], [34, 92, 204]], tail: [196, 26, 26], tip: [38, 84, 196], crest: [226, 40, 32], face: WHITE, beak: CREAM, hook: BLACK },
  blue: { main: [34, 74, 204], dark: [22, 48, 160], belly: [54, 104, 226], wing: [[30, 66, 192], [26, 54, 174], [18, 36, 132]], tail: [24, 50, 168], tip: [16, 32, 118], crest: [48, 92, 220], face: [246, 208, 58], beak: [58, 56, 64], hook: BLACK },
  green: { main: [112, 192, 40], dark: [74, 146, 26], belly: [156, 214, 66], wing: [[96, 176, 34], [70, 142, 28], [196, 46, 36]], tail: [74, 146, 26], tip: [44, 100, 24], crest: [132, 208, 52], face: [206, 232, 120], beak: [110, 104, 98], hook: BLACK },
  yellow_blue: { main: [44, 142, 222], dark: [28, 106, 190], belly: [248, 198, 40], wing: [[40, 134, 214], [28, 104, 190], [20, 66, 156]], tail: [30, 108, 196], tip: [22, 70, 158], crest: [94, 178, 84], face: WHITE, beak: [50, 48, 54], hook: BLACK },
  gray: { main: [158, 162, 168], dark: [126, 130, 138], belly: [188, 192, 196], wing: [[144, 148, 154], [120, 124, 132], [94, 98, 106]], tail: [128, 132, 140], tip: [200, 48, 44], crest: [246, 216, 72], face: [250, 226, 108], beak: [96, 94, 98], hook: [60, 58, 62] },
};

export function parrotModel(kind: ParrotVariant): ModelDef {
  const c0 = PLUMAGE[kind];
  return {
    parts: [
      { name: 'body', pivot: [0, 7.5, -3], rest: [-28.3, 0, 0], cubes: [{ from: [-1.5, 1.5, -4.5], size: [3, 6, 3] }] },
      { name: 'tail', pivot: [0, 2.93, 1.16], rest: [-58.2, 0, 0], cubes: [{ from: [-1.5, -0.07, 0.16], size: [3, 4, 1] }] },
      { name: 'wingR', pivot: [1.5, 7.06, -2.76], rest: [-40, 0, 0], cubes: [{ from: [1, 2.06, -4.26], size: [1, 5, 3] }] },
      { name: 'wingL', pivot: [-1.5, 7.06, -2.76], rest: [-40, 0, 0], cubes: [{ from: [-2, 2.06, -4.26], size: [1, 5, 3] }] },
      { name: 'head', pivot: [0, 8.31, -2.76], cubes: [{ from: [-1, 6.81, -3.76], size: [2, 3, 2] }] },
      { name: 'crown', parent: 'head', pivot: [0, 10.31, -3.76], cubes: [{ from: [-1, 9.81, -5.76], size: [2, 1, 4] }] },
      { name: 'beak', parent: 'head', pivot: [0, 8.81, -4.26], cubes: [{ from: [-0.5, 7.81, -4.76], size: [1, 2, 1] }] },
      { name: 'hook', parent: 'head', pivot: [0, 10.06, -5.21], cubes: [{ from: [-0.5, 7.86, -5.71], size: [1, 2, 1], inflate: -0.02 }] },
      { name: 'crest', parent: 'head', pivot: [0, 10.46, -2.61], rest: [12.7, 0, 0], cubes: [{ from: [0, 9.46, -4.61], size: [0, 5, 4] }] },
      { name: 'legR', pivot: [1, 2, -1.05], rest: [1.7, 0, 0], cubes: [{ from: [0.5, 0, -1.55], size: [1, 2, 1] }] },
      { name: 'legL', pivot: [-1, 2, -1.05], rest: [1.7, 0, 0], cubes: [{ from: [-1.5, 0, -1.55], size: [1, 2, 1] }] },
    ],
    paint(part, _cube, face, u, v, w, h, p) {
      if (part.startsWith('leg')) return shade([104, 96, 92], face, u, v, w, h, 0.2);
      if (part === 'beak') return shade(c0.beak, face, u, v, w, h, 0.15);
      if (part === 'hook') return shade(v === 0 ? mix(c0.beak, c0.hook, 0.45) : c0.hook, face, u, v, w, h, 0.1);
      if (part === 'crest') {
        // Three swept-back plumes; `back` counts texels from the brow.
        const back = face === 'right' ? w - 1 - u : u;
        const top = [3, 1, 0, 1][back];
        if (v < top || (back === 3 && v > 3)) return null;
        return grain(v === top ? mix(c0.crest, [255, 255, 255], 0.25) : back % 2 ? mul(c0.crest, 0.82) : c0.crest, p, 0.06);
      }
      let c = c0.main;
      if (part === 'body') {
        if (face === 'front') c = v === 0 ? c0.main : c0.belly;
        else if (face === 'back' || face === 'top') c = c0.dark;
        else c = v % 2 === 1 ? mix(c0.main, c0.dark, 0.45) : c0.main;
        if (face === 'front' && v > 0 && (u + v) % 2 === 0) c = mul(c, 0.94);
      } else if (part === 'tail') {
        // Long feathers side by side, the tips in the second colour.
        c = v >= 2 ? c0.tip : c0.tail;
        if (u === 1) c = mix(c, c0.main, 0.35);
        if (face === 'bottom') c = c0.tip;
      } else if (part.startsWith('wing')) {
        c = c0.wing[v <= 1 ? 0 : v === 2 ? 1 : 2];
        if (face === 'top') c = c0.wing[0];
        if (face === 'bottom') c = mul(c0.wing[2], 0.8);
        // Flight feathers: alternate darker, with a pale edge along the front.
        if ((face === 'left' || face === 'right') && v >= 2 && u % 2 === 1) c = mul(c, 0.84);
      } else if (part === 'crown') {
        c = face === 'top' ? (v >= 2 ? c0.dark : c0.main) : c0.main;
      } else if (part === 'head') {
        const side = face === 'left' || face === 'right';
        const fore = face === 'right' ? u === w - 1 : u === 0;
        if (side && v <= 1) c = v === 0 && fore ? [24, 20, 22] : c0.face;
        else if (face === 'front') c = v <= 1 ? c0.face : c0.main;
        else if (face === 'back') c = c0.dark;
      }
      return grain(shade(c, face, u, v, w, h, 0.08), p, 0.07);
    },
  };
}
