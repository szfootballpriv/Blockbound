import type { Random } from '../world/gen/random';
import type { HorseArmorMaterial } from '../mobs/defs';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

const S = 16;

/** Draw a 16-row character picture; each letter's colour gets a little grain. */
function art(t: Tile, r: Random, rows: string[], colours: Record<string, RGB>, grain = 0.05): void {
  clear(t);
  rows.forEach((row, y) => [...row].forEach((k, x) => { const c = colours[k]; if (c) t.set(x, y, scale(c, 1 - grain + r.next() * grain * 2)); }));
}

/** Horse armor seen from the side, front to the left: head plate, neck plates, body, and the skirt over the legs. */
const HORSE_ARMOR = [
  '................',
  '..oo............',
  '.oLLo...........',
  'oLLBBo..........',
  'oLBBBBo.....ooo.',
  'oBBBLBBoooooLLBo',
  'oBDoLBBLLLLLLBBo',
  '.oo.oBBBBBBBBBBo',
  '....oLBBGGBBBBBo',
  '....oLBBGGBBBBDo',
  '....oBBBBBBBBBDo',
  '....oBBDooooBBDo',
  '....oBDo...oBBDo',
  '....oBDo....oBDo',
  '....oDDo....oDDo',
  '.....oo......oo.',
];
const NAUTILUS_ARMOR = [
  '................',
  '......ooooo.....',
  '....ooLLLLLoo...',
  '...oLLLBBBBBBo..',
  '..oLLBBBooBBBBo.',
  '..oLBBooLLoBBBo.',
  '.oLBBoLGGBoBBBo.',
  '.oLBBoLGGBoBBDo.',
  '.oLBBoBBBDoBBDo.',
  '.oBBBBooooBBDDo.',
  'oLLoBBBBBBBBDo..',
  'oLBLooBBBBDDo...',
  'oBBBDo.ooooo....',
  '.oBBDo..........',
  '..ooo...........',
  '................',
];
const ARMOR_COLOURS: Record<HorseArmorMaterial, { o: RGB; L: RGB; B: RGB; D: RGB; G: RGB }> = {
  leather: { o: [58, 32, 16], L: [186, 118, 72], B: [150, 88, 50], D: [108, 60, 32], G: [206, 160, 96] },
  copper: { o: [92, 38, 22], L: [250, 170, 128], B: [212, 116, 78], D: [158, 74, 48], G: [120, 196, 164] },
  iron: { o: [70, 70, 74], L: [244, 244, 244], B: [204, 204, 206], D: [148, 148, 152], G: [150, 52, 44] },
  golden: { o: [112, 70, 10], L: [255, 246, 150], B: [244, 200, 52], D: [196, 138, 22], G: [168, 60, 40] },
  diamond: { o: [14, 82, 82], L: [196, 255, 246], B: [84, 222, 208], D: [34, 150, 144], G: [44, 92, 168] },
  netherite: { o: [22, 17, 20], L: [126, 112, 114], B: [74, 65, 69], D: [48, 41, 45], G: [110, 72, 52] },
};

/** Stage 5 I textures: hay, chests, nuggets, golden food and riding gear. */
export function paintMounts(make: Make, r: Random): void {
  // --- Hay bales: packed straw, bound with two red-brown cords ------------------
  const straw = (k: number): RGB => scale([196, 162, 30], k);
  make('hay_block_side', (t) => {
    // Upright stalks of uneven brightness, some broken; the cords run across.
    for (let x = 0; x < S; x++) {
      let k = 0.8 + r.next() * 0.34;
      for (let y = 0; y < S; y++) {
        if (r.next() < 0.2) k = 0.72 + r.next() * 0.46;
        t.set(x, y, straw(k * (0.97 + r.next() * 0.06)));
      }
    }
    for (const y of [3, 11]) for (let x = 0; x < S; x++) {
      t.set(x, y, scale([152, 62, 30], x % 4 === 1 ? 1.2 : 0.95 + r.next() * 0.1));
      t.set(x, y + 1, scale([104, 38, 20], 0.95 + r.next() * 0.1));
    }
  });
  make('hay_block_top', (t) => {
    // Cut ends: a mat of short bright and dark strokes, with a darker rim.
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, straw(0.84 + r.next() * 0.14));
    for (let i = 0; i < 46; i++) {
      const x = r.nextInt(S), y = r.nextInt(S), k = r.next() < 0.5 ? 0.62 + r.next() * 0.1 : 1.14 + r.next() * 0.14, down = r.next() < 0.5;
      for (let n = 0; n < 2 + r.nextInt(2); n++) t.set((x + (down ? 0 : n)) % S, (y + (down ? n : 0)) % S, straw(k));
    }
    for (let i = 0; i < S; i++) for (const [x, y] of [[i, 0], [i, S - 1], [0, i], [S - 1, i]]) t.set(x, y, scale(t.get(x, y), 0.76));
  });

  // --- Chests: warm planks in a dark frame, the lid's seam a third of the way down ---
  const wood: RGB = [164, 112, 42], frame: RGB = [78, 50, 20];
  /** The box is 14 pixels wide and high: columns 1-14, rows 2-15. `open`: no frame at the right end. */
  const chestSide = (t: Tile, open: boolean) => {
    const last = open ? 15 : 14;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const row = y - 2;
      let c = scale(wood, 0.9 + r.next() * 0.13);
      if (row === 8 || row === 11) c = scale(c, 0.82); // plank seams of the body
      if (row === 2) c = scale(c, 0.88);
      const edge = x <= 1 || (!open && x >= 14) || row <= 0 || row === 13;
      if (edge) c = scale(frame, 0.95 + r.next() * 0.16);
      if (row === 1 || row === 6) c = x > 1 && x < last + (open ? 1 : 0) ? scale(wood, 1.16 + r.next() * 0.08) : c; // lit top edges
      if (row === 4) c = scale(frame, 1.05 + r.next() * 0.1);
      if (row === 5) c = scale(frame, 0.55); // the gap under the lid
      t.set(x, y, c);
    }
  };
  make('chest_side', (t) => chestSide(t, false));
  make('chest_side_half', (t) => chestSide(t, true));
  const chestTop = (t: Tile, open: boolean) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const edge = x <= 1 || (!open && x >= 14) || y <= 1 || y >= 14;
      let c = edge ? scale(frame, 0.98 + r.next() * 0.16) : scale(wood, 0.95 + r.next() * 0.12);
      if (!edge && (y === 6 || y === 10)) c = scale(c, 0.82);
      if (!edge && y === 2) c = scale(wood, 1.16);
      t.set(x, y, c);
    }
  };
  make('chest_top', (t) => chestTop(t, false));
  make('chest_top_half', (t) => chestTop(t, true));
  make('chest_lock', (t) => {
    // Only columns 6-10 and rows 5-9 show (the lock box is 2x4x1).
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale(y <= 5 ? [226, 226, 222] : y >= 8 ? [122, 122, 124] : [176, 176, 176], x === 7 ? 1.06 : 0.92));
    t.set(7, 7, [54, 54, 58]); t.set(8, 7, [54, 54, 58]);
  });

  // --- Small materials -------------------------------------------------------------
  make('sugar', (t) => {
    // A loose heap of bright grains.
    clear(t);
    for (let y = 4; y < 14; y++) for (let x = 1; x < 15; x++) {
      const half = 1 + (y - 4) * 0.62, d = Math.abs(x + 0.5 - 8 - (y < 8 ? 0.6 : 0));
      if (d > half || (d > half - 1 && r.next() < 0.3)) continue;
      const side = (x - 8) / 8;
      t.set(x, y, scale([240, 242, 250], (y > 11 ? 0.8 : 0.96) - Math.max(0, side) * 0.22 + (r.next() < 0.25 ? -0.14 : 0.03)));
    }
    for (const [x, y] of [[2, 12], [13, 12], [3, 14], [12, 14]]) t.set(x, y, [214, 218, 232]);
  });
  make('paper', (t) => {
    // A sheet lying at an angle, one corner curled.
    art(t, r, [
      '................',
      '................',
      '......ooooooo...',
      '.....oWWWWWWWo..',
      '....oWWWWWWWWo..',
      '....oWWWWWWWgo..',
      '...oWWWWWWWWo...',
      '...oWWWWWWWgo...',
      '..oWWWWWWWWo....',
      '..oWWWWWWWgo....',
      '.oWWWWWWWWo.....',
      '.oWWWWWWWgo.....',
      '.oggWWWWgo......',
      '..oooooooo......',
      '................',
      '................',
    ], { o: [146, 146, 138], W: [244, 244, 236], g: [206, 206, 198] }, 0.02);
  });
  const nugget = (base: RGB, dark: RGB, light: RGB) => (t: Tile) => art(t, r, [
    '................',
    '................',
    '................',
    '................',
    '......oooo......',
    '.....oLLLBo.....',
    '....oLLWBBBo....',
    '....oLBBBBDo....',
    '...oLBBBBBDo....',
    '...oBBBBBDDo....',
    '...oBBBDDDo.....',
    '....oDDDoo......',
    '.....ooo........',
    '................',
    '................',
    '................',
  ], { o: scale(dark, 0.7), L: light, W: mixc(light, [255, 255, 255], 0.6), B: base, D: dark }, 0.03);
  make('iron_nugget', nugget([200, 200, 200], [140, 140, 140], [240, 240, 240]));
  make('gold_nugget', nugget([246, 204, 50], [190, 124, 24], [255, 246, 140]));
  make('copper_nugget', nugget([214, 118, 82], [150, 74, 50], [250, 172, 132]));

  // --- Golden food: the plain pictures' shapes in gold ------------------------------
  make('golden_carrot', (t) => {
    clear(t);
    const lit = (x: number, y: number) => 1.1 - (x + y - 15) * 0.02;
    const inside = (x: number, y: number) => {
      const u = (x - 3) * 0.71 + (13 - y) * 0.71, v = -(x - 3) * 0.71 + (13 - y) * 0.71;
      return u >= 0 && u <= 11 && Math.abs(v) < 0.4 + u * 0.22;
    };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (inside(x + 0.5, y + 0.5)) {
        const v = -(x - 3) * 0.71 + (13 - y) * 0.71;
        t.set(x, y, scale(v > 0.6 ? [255, 244, 140] : v < -0.9 ? [206, 142, 24] : [248, 204, 52], lit(x, y) * ((x + y) % 4 === 0 ? 0.88 : 1)));
      } else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside(x + dx + 0.5, y + dy + 0.5))) t.set(x, y, [122, 76, 10]);
    }
    for (const [x, y, k] of [[11, 4, 1], [12, 3, 1.1], [13, 2, 1.2], [12, 1, 1], [14, 3, 0.9], [13, 4, 0.85], [11, 2, 1.05], [10, 3, 0.95]] as [number, number, number][]) t.set(x, y, scale([88, 172, 52], k));
  });
  make('golden_apple', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - 7.5, dy = y - 9, d = Math.sqrt(dx * dx * 1.05 + dy * dy);
      if (d > 5.6 || (y === 4 && Math.abs(dx) < 1)) continue;
      t.set(x, y, d > 4.8 ? [146, 92, 14] : dx + dy < -4 ? [255, 250, 168] : dx + dy > 4 ? [212, 150, 28] : scale([246, 206, 56], 0.96 + r.next() * 0.07));
    }
    t.set(7, 3, [100, 70, 30]); t.set(7, 4, [100, 70, 30]); t.set(8, 2, [70, 150, 40]); t.set(9, 2, [70, 150, 40]); t.set(9, 1, [90, 170, 50]);
    t.set(5, 7, [255, 255, 236]); t.set(5, 6, [255, 255, 236]); t.set(4, 7, [255, 253, 210]);
  });

  // --- Riding gear ----------------------------------------------------------------
  make('saddle', (t) => art(t, r, [
    '................',
    '................',
    '...oo......oo...',
    '..oLLo....oLLo..',
    '..oLBBooooBBBo..',
    '..oLLLLLLLLBBo..',
    '.oLBBBBBBBBBBDo.',
    '.oLBBBBBBBBBBDo.',
    '.oBBsBBBBBBsBDo.',
    '..oDDsBBBBsDDo..',
    '...oooBBBDooo...',
    '....s.oBDo.s....',
    '....s..oo..s....',
    '...iii....iii...',
    '...i.i....i.i...',
    '...iii....iii...',
  ], { o: [62, 30, 12], L: [214, 122, 60], B: [172, 86, 36], D: [122, 58, 24], s: [92, 48, 22], i: [178, 178, 184] }));
  make('llama_spit', (t) => {
    // A foaming gob, smaller than its tile.
    clear(t);
    for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) {
      const d = Math.hypot(x - 7.5, (y - 7.5) * 1.1) + (r.next() - 0.5) * 1.1;
      if (d < 3.6) t.set(x, y, d < 1.4 ? [255, 255, 255] : y > 8 ? [196, 214, 210] : [232, 242, 240]);
    }
  });
  make('lead', (t) => art(t, r, [
    '................',
    '..........ooo...',
    '.........oLLLo..',
    '........oLo.oLo.',
    '........oBo.oBo.',
    '........oLo.oLo.',
    '.........oBoBo..',
    '........oLBLo...',
    '.......oBLooo...',
    '..ooo.oLBo.oLo..',
    '.oLBLoBLo...oBo.',
    'oBo.oLBo....oLo.',
    'oLo..oo....oBo..',
    '.oBo.....ooLo...',
    '..oLoooooBLo....',
    '...oBLBLBoo.....',
  ], { o: [74, 54, 36], L: [208, 178, 130], B: [158, 124, 82] }, 0.03));
  make('name_tag', (t) => art(t, r, [
    '................',
    '................',
    '.......ss.......',
    '......s..s......',
    '......s...s.....',
    '.......s...s....',
    '........ssoso...',
    '...oooooooLsLo..',
    '..oLLLLLLLohoLo.',
    '.oLWWWWWWWLoLBo.',
    '.oLWddWdWdWLBBo.',
    '.oLWWWWWWWWLBDo.',
    '.oLWdWddWdWLDo..',
    '.oBDDDDDDDDDo...',
    '..ooooooooooo...',
    '................',
  ], { o: [82, 60, 38], L: [226, 196, 146], W: [246, 228, 190], B: [186, 150, 100], D: [150, 114, 72], d: [120, 92, 66], h: [40, 30, 24], s: [206, 206, 210] }, 0.02));
  for (const [m, c] of Object.entries(ARMOR_COLOURS)) make(`${m}_horse_armor`, (t) => art(t, r, HORSE_ARMOR, c, 0.03));
  for (const [m, c] of Object.entries(ARMOR_COLOURS)) if (m !== 'leather') make(`${m}_nautilus_armor` as 'iron_nautilus_armor', (t) => art(t, r, NAUTILUS_ARMOR, c, 0.03));
}
