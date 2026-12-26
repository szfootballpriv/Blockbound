import { Random } from '../world/gen/random';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';
import { grain, pick, smooth } from './netherTiles';

/** Copper chests, and the little golem as a statue: beaten plates and rivets, in the four ages of copper. */

/** Bare copper at each age, and what has begun to show on it (the same metal as structureTiles.ts, golem.ts of the mobs). */
export const COPPER_TONES: readonly { name: string; metal: RGB; spots: RGB; much: number }[] = [
  { name: '', metal: [192, 107, 80], spots: [214, 134, 100], much: 0 },
  { name: 'exposed_', metal: [161, 125, 103], spots: [118, 146, 118], much: 0.45 },
  { name: 'weathered_', metal: [108, 153, 110], spots: [150, 126, 92], much: 0.4 },
  { name: 'oxidized_', metal: [82, 162, 132], spots: [116, 190, 158], much: 0.25 },
];
const S = 16;
/** The golem from the front, for its statue in the hand: d dark, m metal, l light, e eyes, n nose, r red rod's tip. */
const FIGURE = [
  '......llm.......',
  '......mmd.......',
  '.......m........',
  '...llllllllld...',
  '...lmmmmmmmmd...',
  '...meemnnmeed...',
  '...mmmmnnmmmd...',
  '...dddddddddd...',
  '....lmmmmmmd....',
  '..ldlmmmmmmdld..',
  '..mdlmmmmmmdmd..',
  '..mdmmmmmmmdmd..',
  '..md.ddddddm.d..'.slice(0, 16),
  '.....lmd.lmd....',
  '.....mmd.mmd....',
  '....dddd.dddd...',
];

export function paintCopper(make: Make): void {
  COPPER_TONES.forEach(({ name, metal, spots, much }, age) => {
    const tones: RGB[] = [0.56, 0.74, 0.88, 1, 1.12, 1.27].map((k) => scale(metal, k));
    /** A field of beaten metal with its age on it. */
    const sheet = (seed: number) => {
      const q = new Random(seed + age * 7), n = smooth(q, 4, 4), m = smooth(q, 7, 7);
      return (x: number, y: number, k = 1): RGB => { const v = n(x, y) * 0.5 + m(x, y) * 0.5; return scale(mixc(pick(tones.slice(1, 5), 0.52 + v * 0.35), spots, v > 0.22 ? much : 0), k * grain(q, 0.03)); };
    };
    const side = (t: Tile, open: boolean) => {
      const at = sheet(0xc0b1), last = open ? 15 : 13;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const row = y - 2, edge = x <= 1 || x > last;
        let c = at(x, y);
        if (row <= 0) c = tones[5];
        else if (row === 13) c = tones[0];
        else if (edge) c = scale(at(x, y, 0.98), x === 0 || (!open && x === 15) ? 1.16 : 0.9);
        // The lid's rim, and the dark between it and the box.
        if (row === 4) c = edge ? tones[5] : tones[4];
        if (row === 5) c = tones[0];
        if (row === 6) c = tones[4];
        t.set(x, y, c);
      }
      // Rivets down the straps.
      for (const x of open ? [1] : [1, 14]) for (const y of [4, 10, 13]) { t.set(x, y, tones[5]); t.set(x, y + 1, tones[0]); }
    };
    make(`${name}copper_chest_side`, (t) => side(t, false));
    make(`${name}copper_chest_side_half`, (t) => side(t, true));
    const top = (t: Tile, open: boolean) => {
      const at = sheet(0xc0b2);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const edge = x <= 1 || (!open && x >= 14) || y <= 1 || y >= 14;
        let c = at(x, y, edge ? 1.12 : 0.97);
        if (!edge && (x === 2 || y === 2)) c = tones[1];
        if (!edge && ((!open && x === 13) || y === 13)) c = tones[4];
        t.set(x, y, c);
      }
      for (const [x, y] of open ? [[1, 1], [1, 14], [8, 1], [8, 14]] : [[1, 1], [14, 1], [1, 14], [14, 14]]) { t.set(x, y, tones[5]); t.set(Math.min(15, x + 1), y, tones[0]); }
    };
    make(`${name}copper_chest_top`, (t) => top(t, false));
    make(`${name}copper_chest_top_half`, (t) => top(t, true));
    make(`${name}copper_chest_lock`, (t) => {
      // Only columns 6-10 and rows 5-9 show (the lock box is 2x4x1).
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale(y <= 5 ? tones[5] : y >= 8 ? tones[1] : tones[3], x === 7 ? 1.1 : 0.95));
      t.set(7, 7, tones[0]); t.set(8, 7, tones[0]);
    });
    make(`${name}copper_golem`, (t) => {
      const at = sheet(0xc0b3);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, at(x, y, y === 0 ? 1.16 : x === 0 ? 1.08 : 1));
    });
    make(`${name}copper_golem_face`, (t) => {
      const at = sheet(0xc0b4), dark = scale(metal, 0.3);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, at(x, y, y === 0 ? 1.18 : y === 4 ? 0.82 : 1));
      for (const x of [1, 2, 5, 6]) for (const y of [1, 2]) t.set(x, y, dark);
      t.set(1, 1, tones[5]); t.set(6, 1, tones[5]);
    });
    make(`${name}copper_golem_statue`, (t) => {
      clear(t);
      const key: Record<string, RGB> = { d: tones[1], m: tones[3], l: tones[5], e: scale(metal, 0.3), n: tones[4] };
      FIGURE.forEach((row, y) => [...row].forEach((c, x) => { if (key[c]) t.set(x, y, key[c]); }));
    });
  });
}
