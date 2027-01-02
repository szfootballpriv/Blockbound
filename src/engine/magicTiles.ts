import { Random } from '../world/gen/random';
import { RUNES } from './runes';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Stage 7 textures: what enchanting, mending and brewing need, block by block and thing by thing. */

const S = 16;
const each = (t: Tile, f: (x: number, y: number) => RGB | null): void => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = f(x, y); if (c) t.set(x, y, c); }
};

/** Draw a 16-row character picture; every letter is a colour, and a little grain keeps it from looking flat. */
function art(t: Tile, r: Random, rows: string[], colours: Record<string, RGB>, grain = 0.025): void {
  clear(t);
  rows.forEach((row, y) => [...row].forEach((k, x) => { const c = colours[k]; if (c) t.set(x, y, scale(c, 1 - grain + r.next() * grain * 2)); }));
}

const OBSIDIAN: RGB = [22, 16, 34], CLOTH: RGB = [166, 28, 30], GEM: RGB = [98, 226, 218], IRON: RGB = [74, 74, 76];

function obsidian(t: Tile, r: Random): void {
  each(t, () => scale(OBSIDIAN, 0.75 + r.next() * 0.5));
  for (let i = 0; i < 9; i++) {
    const x = r.nextInt(S), y = r.nextInt(S), c: RGB = r.next() < 0.4 ? [66, 48, 98] : [42, 30, 64];
    for (let k = 0; k < 2 + r.nextInt(3); k++) t.set((x + k) % S, (y + (k >> 1)) % S, c);
  }
}

function blocks(make: Make, r: Random): void {
  // Frosted ice: the ice of a cold footstep, with cracks that run on as it thaws.
  const runs: [number, number][][] = [
    [[3, 0], [4, 1], [4, 2], [5, 3], [6, 4], [6, 5]],
    [[15, 6], [14, 6], [13, 7], [12, 7], [11, 8], [10, 8], [7, 6], [8, 7], [9, 8]],
    [[9, 9], [9, 10], [8, 11], [8, 12], [7, 13], [7, 14], [6, 15], [0, 11], [1, 11], [2, 10], [3, 10], [4, 11], [5, 11], [6, 12]],
    [[12, 6], [12, 5], [11, 4], [11, 3], [12, 2], [12, 1], [13, 0], [10, 9], [11, 10], [12, 11], [12, 12], [13, 13], [14, 14], [14, 15], [5, 5], [4, 6], [3, 6], [2, 7], [1, 7], [0, 8]],
  ];
  for (let age = 0; age < 4; age++) make(`frosted_ice_${age}`, (t) => {
    const q = new Random(0xf205); // the same ice under every stage
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale([150, 190, 252], 0.93 + q.next() * 0.1), 178);
    for (let i = 0; i < 6; i++) { const x = q.nextInt(S), y = q.nextInt(S); for (let k = 0; k < 4; k++) t.set((x + k) % S, (y - k + S) % S, [222, 238, 255], 200); }
    for (let k = 0; k <= age; k++) for (const [x, y] of runs[k]) {
      t.set(x, y, [240, 248, 255], 232);
      if (age === 3) t.set(x, (y + 1) % S, [96, 140, 214], 178);
    }
  });

  // Two shelves of books between planks.
  make('bookshelf', (t) => {
    const wood: RGB = [168, 134, 82];
    each(t, (_x, y) => (y === 0 || y === 8 ? scale(wood, 1.1 + r.next() * 0.08) : y === 7 || y === 15 ? scale(wood, 0.66 + r.next() * 0.08) : [40, 28, 18]));
    const covers: RGB[] = [[150, 40, 34], [52, 84, 142], [62, 112, 54], [142, 98, 42], [104, 62, 122], [178, 160, 118], [40, 108, 112], [120, 60, 32]];
    for (const [y0, seq] of [[1, [0, 5, 2, 1, 3, 0, 4, 6]], [9, [1, 7, 3, 4, 2, 5, 0, 1]]] as [number, number[]][]) {
      let x = 0, i = 0;
      while (x < S) {
        const w = i % 3 === 1 ? 1 : 2, c = covers[seq[i % seq.length]], short = r.next() < 0.35 ? 1 : 0;
        for (let k = 0; k < w && x < S; k++, x++) for (let y = y0 + short; y < y0 + 6; y++) {
          const band = y === y0 + 2 || y === y0 + 4;
          t.set(x, y, scale(band ? mixc(c, [232, 204, 120], 0.4) : c, (k ? 0.74 : 1.12) * (0.95 + r.next() * 0.1)));
        }
        if (i % 5 === 3 && x < S) x++;
        i++;
      }
    }
  });

  // The enchanting table: obsidian, a red cloth with a gold hem, and a diamond in each corner.
  const gem = (t: Tile, x: number, y: number) => { for (const [dx, dy, k] of [[0, 0, 1.25], [1, 0, 1], [0, 1, 0.92], [1, 1, 0.66]]) t.set(x + dx, y + dy, scale(GEM, k)); };
  make('enchanting_table_top', (t) => {
    obsidian(t, r);
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
      const edge = Math.min(x - 1, y - 1, 14 - x, 14 - y), corner = (x < 4 || x > 11) && (y < 4 || y > 11);
      if (corner) continue;
      t.set(x, y, edge === 0 ? scale([204, 158, 60], 0.9 + r.next() * 0.2) : scale(CLOTH, (edge === 1 ? 0.78 : 0.94) + r.next() * 0.12));
    }
    // A woven star where the book hovers.
    for (const [x, y] of [[7, 4], [8, 4], [7, 11], [8, 11], [4, 7], [4, 8], [11, 7], [11, 8], [6, 6], [9, 6], [6, 9], [9, 9], [7, 7], [8, 7], [7, 8], [8, 8]]) t.set(x, y, scale([218, 92, 70], 0.94 + r.next() * 0.12));
    for (const [x, y] of [[1, 1], [13, 1], [1, 13], [13, 13]]) gem(t, x, y);
  });
  make('enchanting_table_side', (t) => {
    obsidian(t, r);
    // (The side shows the lower twelve rows.)
    for (let x = 0; x < S; x++) for (let y = 4; y < 8; y++) {
      const drop = x > 3 && x < 12 ? 7 : 5;
      if (x < 2 || x > 13 || y > drop) continue;
      t.set(x, y, y === drop ? scale([204, 158, 60], 0.86 + r.next() * 0.2) : scale(CLOTH, (y === 4 ? 1.12 : 0.88) + r.next() * 0.1));
    }
    gem(t, 0, 4); gem(t, 14, 4);
    for (let x = 0; x < S; x++) { t.set(x, 15, scale(OBSIDIAN, 0.5)); if (x < 2 || x > 13) t.set(x, 14, [52, 38, 78]); }
  });
  make('enchanting_book', (t) => {
    // The floating book: its cover on the left, a page with writing on the right.
    each(t, (x, y) => {
      if (x < 8) return x === 0 || x === 7 || y === 0 || y === 15 ? scale([92, 46, 22], 0.9 + r.next() * 0.2) : (x === 1 || x === 6) && (y === 1 || y === 14) ? [214, 172, 72] : scale([138, 72, 34], 0.92 + r.next() * 0.14);
      const line = y > 1 && y < 14 && y % 2 === 0 && x > 8 && x < 15 - ((y * 5) % 3);
      return line && r.next() < 0.82 ? [120, 104, 86] : scale([236, 226, 202], 0.96 + r.next() * 0.06);
    });
  });

  // Anvils: cast iron with a worn, brighter face that chips and cracks with use.
  const iron = (t: Tile, k = 1) => {
    each(t, () => scale(IRON, (0.86 + r.next() * 0.2) * k));
    for (let i = 0; i < 7; i++) { const x = r.nextInt(S), y = r.nextInt(S), c = scale(IRON, (r.next() < 0.5 ? 0.68 : 1.3) * k); for (let j = 0; j < 2 + r.nextInt(3); j++) t.set((x + j) % S, y, c); }
  };
  make('anvil', (t) => { iron(t, 0.94); for (let x = 0; x < S; x++) { t.set(x, 0, scale(IRON, 1.35)); t.set(x, 15, scale(IRON, 0.55)); } });
  const tops = new Map<string, Tile>();
  const nicks: [number, number][] = [[4, 3], [5, 3], [5, 4], [11, 10], [11, 11], [10, 11], [7, 13], [4, 9]];
  const cracks: [number, number][] = [[6, 1], [6, 2], [7, 3], [7, 4], [8, 5], [7, 6], [7, 7], [8, 8], [9, 9], [9, 10], [8, 11], [8, 12], [9, 13], [9, 14], [5, 7], [4, 8], [10, 5], [11, 5], [11, 4], [6, 12], [5, 13]];
  for (const [name, worn] of [['anvil_top', 0], ['chipped_anvil_top', 1], ['damaged_anvil_top', 2]] as const) make(name, (t) => {
    tops.set(name, t);
    iron(t);
    const q = new Random(0xa7f1);
    for (let y = 0; y < S; y++) for (let x = 3; x < 13; x++) {
      const edge = x === 3 || x === 12 || y === 0 || y === 15;
      t.set(x, y, scale([122, 122, 126], (edge ? 0.7 : y < 2 || y > 13 ? 0.88 : 1) * (0.92 + q.next() * 0.14)));
    }
    for (const [x, y] of [[6, 6], [7, 6], [8, 9], [9, 9], [5, 11], [10, 4]]) t.set(x, y, [158, 158, 164]);
    if (worn) for (const [x, y] of nicks) { t.set(x, y, [44, 44, 47]); t.set(x + 1, y + 1, [150, 150, 156]); }
    if (worn > 1) for (const [x, y] of cracks) { t.set(x, y, [30, 30, 33]); if ((x + y) % 3 === 0) t.set(x + 1, y, [146, 146, 152]); }
  });

  for (const name of ['anvil_top', 'chipped_anvil_top', 'damaged_anvil_top']) make(`${name}_x`, (t) => {
    // The same face, for an anvil that lies the other way.
    const from = tops.get(name)!;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, from.get(y, x));
  });
  make('iron_block', (t) => {
    each(t, (_x, y) => scale([218, 218, 220], (y % 4 === 3 ? 0.86 : y % 4 === 0 ? 1.06 : 0.98) * (0.98 + r.next() * 0.04)));
    for (let i = 0; i < S; i++) { t.set(i, 0, [244, 244, 246]); t.set(0, i, [236, 236, 238]); t.set(i, 15, [150, 150, 154]); t.set(15, i, [168, 168, 172]); }
  });

  // Melons, striped from the top down.
  const stripe = (x: number, wob: number) => { const k = (((x + wob) % 5) + 5) % 5; return k < 1.2 ? 0 : k < 2 ? 0.5 : 1; };
  make('melon_side', (t) => each(t, (x, y) => scale(mixc([64, 88, 18], [134, 156, 42], stripe(x, Math.sin(y * 0.8) * 0.8) * (0.7 + r.next() * 0.3)), y === 15 ? 0.8 : 0.94 + r.next() * 0.12)));
  make('melon_top', (t) => {
    each(t, (x, y) => {
      const dx = x - 7.5, dy = y - 7.5, a = Math.atan2(dy, dx) / Math.PI * 7;
      return scale(mixc([66, 90, 20], [138, 160, 46], stripe(a * 1.4, Math.hypot(dx, dy) * 0.12) * (0.7 + r.next() * 0.3)), 0.94 + r.next() * 0.12);
    });
    for (const [x, y] of [[7, 7], [8, 7], [7, 8], [8, 8]]) t.set(x, y, scale([116, 104, 50], x === 7 ? 1.15 : 0.8));
  });

  // Soul sand, with the hollow faces one half sees in it.
  make('soul_sand', (t) => {
    each(t, () => scale([82, 63, 51], 0.84 + r.next() * 0.3));
    for (const [fx, fy] of [[1, 1], [9, 3], [3, 9], [11, 10]]) {
      for (const [x, y] of [[0, 0], [1, 0], [3, 0], [4, 0], [0, 1], [4, 1], [1, 3], [2, 3], [3, 3], [2, 4]]) t.set((fx + x) % S, (fy + y) % S, scale([44, 33, 27], 0.9 + r.next() * 0.25));
      for (const [x, y] of [[2, 1], [0, 2], [4, 2], [1, 4], [3, 4]]) t.set((fx + x) % S, (fy + y) % S, [112, 88, 72]);
    }
  });

  // Nether wart as it grows: buds, then caps, then a thick red head.
  const wart = (stems: [number, number, number][]) => (t: Tile) => {
    clear(t);
    for (const [cx, h, w] of stems) {
      const top = S - h;
      for (let y = top + 1; y < S; y++) t.set(cx, y, scale([92, 14, 18], 0.86 + r.next() * 0.3));
      for (let y = top; y < top + w + 1; y++) for (let x = cx - w; x <= cx + w; x++) {
        if (Math.abs(x - cx) + Math.max(0, top + 1 - y) > w + (y === top ? 0 : 0.5)) continue;
        t.set(x, y, scale(y === top ? [204, 52, 44] : x < cx ? [172, 34, 34] : [126, 20, 26], 0.9 + r.next() * 0.2));
      }
    }
  };
  make('nether_wart_stage0', wart([[3, 4, 1], [8, 5, 1], [12, 4, 1]]));
  make('nether_wart_stage1', wart([[3, 7, 1], [7, 8, 2], [12, 7, 1], [10, 5, 1]]));
  make('nether_wart_stage2', wart([[3, 10, 2], [8, 13, 3], [13, 10, 2], [5, 6, 2], [11, 6, 2]]));

  // A lectern's boards, and its slope with a ledge along the low edge.
  const boards = (t: Tile, x: number, y: number): RGB => { void t; const line = y % 5 === 0; return scale([176, 140, 88], (line ? 0.72 : 1) * (0.94 + ((x * 7 + y * 13) % 5) * 0.02 + r.next() * 0.05)); };
  make('lectern_wood', (t) => each(t, (x, y) => boards(t, x, y)));
  make('lectern_top', (t) => each(t, (x, y) => (x < 1 || x > 14 ? scale([142, 106, 62], 0.95) : y > 13 ? scale([120, 88, 50], y === 14 ? 1.2 : 0.9) : boards(t, x, y))));

  // The bottles in a brewing stand: every four pixels the same glass, its cork, neck and belly one above the other.
  make('brewing_stand_bottle', (t) => each(t, (x, y) => {
    const k = (x + 2) % 4, light = [1.22, 1.05, 0.96, 0.78][k];
    if (y < 8) return scale([172, 126, 76], light);
    if (y < 10) return scale([176, 200, 214], light);
    return k === 0 && y === 11 ? [246, 250, 255] : scale(y === 10 ? [168, 196, 226] : y === 13 ? [62, 88, 168] : [84, 122, 214], light);
  }));
}

/** Loose powder in a heap, bright on the side the light comes from. */
function heap(t: Tile, r: Random, lo: RGB, hi: RGB, spark: RGB): void {
  clear(t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const top = 4.6 + (x - 7.2) ** 2 * 0.17 + (r.next() - 0.5) * 1.3, floor = 12.6 - (x - 7.5) ** 2 * 0.035;
    if (y < top || y > floor || x < 1 || x > 14) continue;
    const k = Math.max(0, Math.min(1, (1 - (y - top) / 9 - (x - 7) * 0.05) * 0.8 + (r.next() - 0.5) * 0.5));
    t.set(x, y, r.next() > 0.9 ? spark : mixc(lo, hi, k));
  }
  for (const [x, y] of [[2, 11], [13, 12], [12, 9], [3, 8], [10, 13], [5, 14]]) t.set(x, y, mixc(lo, hi, 0.5));
}

export const BOOK = [
  '................',
  '................',
  '........oooo....',
  '......oolbbboo..',
  '....oolbbbbbbbo.',
  '..oolbbbbbbbbdo.',
  '.olbbbbbbbbbddo.',
  '.obbbbbbbbbddpo.',
  '.odbbbbbbddppwo.',
  '.opdbbbddppwwpo.',
  '.owpdddppwwppo..',
  '.oowwppwwppoo...',
  '...oowwwpoo.....',
  '.....oooo.......',
  '................',
  '................',
];
const SLICE = [
  '................',
  '................',
  '............oo..',
  '...........omgo.',
  '..........omwgo.',
  '.........ommwgo.',
  '........omsmwgo.',
  '.......omhmmwgo.',
  '......omhmsmwgo.',
  '.....omhmmmwgo..',
  '....omsmmmwwgo..',
  '...ommmsmwwgo...',
  '..omwwwwwggo....',
  '..oggggggoo.....',
  '...oooooo.......',
  '................',
];
const TEAR = [
  '................',
  '.......o........',
  '......oho.......',
  '......oho.......',
  '.....ohhlo......',
  '.....ohlbo......',
  '....ohhlbbo.....',
  '....ohllbbo.....',
  '...ohhlbbbdo....',
  '...ohllbbbdo....',
  '...olwlbbddo....',
  '...olllbbddo....',
  '....obbbddo.....',
  '.....oodoo......',
  '................',
  '................',
];
const ROD = [
  '................',
  '.............oo.',
  '............olho',
  '...........olhbo',
  '..........olhbo.',
  '.........olhdo..',
  '........olbbo...',
  '.......olhbo....',
  '......olhdo.....',
  '.....olbbo......',
  '....olhbo.......',
  '...olhdo........',
  '..olbbo.........',
  '.olhbo..........',
  '.obdo...........',
  '..oo............',
];
const EYE = [
  '................',
  '................',
  '.....ooooo......',
  '...oolblbdoo....',
  '..olbbbbbbbdo...',
  '..obbrrrrbbdo...',
  '.olbrhrrrrbddo..',
  '.obbrrkkrrbbdo..',
  '.obbrrkkrrbddo..',
  '.odbrrrrrdbddo..',
  '..obbrrrdbbdo...',
  '..odbbbbbddoov..',
  '...ooddddoo.ovv.',
  '..v..oooo.v..ov.',
  '.vv......vv.....',
  '................',
];
const MEMBRANE = [
  '................',
  '..oo............',
  '..olooo.........',
  '..ollbloo.......',
  '...olbbblooo....',
  '...olbvbbbblo...',
  '...olbbvbbbbloo.',
  '....olbbvbbvbblo',
  '....olbbbvbbvbdo',
  '....olbbbbvbbddo',
  '.....olbvbbvbdo.',
  '.....olbbvbbdo..',
  '......olbbbddo..',
  '.......oobddo...',
  '.........ooo....',
  '................',
];
// The round, stoppered bottle that experience and a dragon's breath are kept in.
const PHIAL = [
  '................',
  '......cccc......',
  '......bbcd......',
  '.....gwggsg.....',
  '......gs.g......',
  '.....ggs.gg.....',
  '....gwttttsg....',
  '...gwthhmmmsg...',
  '..gwthhmmmmmsg..',
  '..gthhmmHmmmng..',
  '..gthmmmmmHmng..',
  '..gtmmHmmmmnng..',
  '..ggmmmmmmnngg..',
  '...ggmmmnnngg...',
  '....gggggggg....',
  '................',
];
const WART = [
  '................',
  '................',
  '......ooo.......',
  '.....orhro......',
  '....orhrrdo.oo..',
  '....orrrrdoorho.',
  '..ooorrrdooorrdo',
  '.orhrorddo.ordo.',
  'orhrrdoddooodo..',
  'orrrrdorhro.....',
  '.orrddorhrrdo...',
  '..oodoorrrrdo...',
  '....ooorrrddo...',
  '.....odorddo....',
  '......o.ooo.....',
  '................',
];

function items(make: Make, r: Random): void {
  const page: Record<string, RGB> = { p: [198, 184, 152], w: [240, 234, 214] };
  make('book', (t) => art(t, r, BOOK, { o: [58, 30, 14], l: [176, 110, 58], b: [138, 78, 38], d: [98, 52, 24], ...page }));
  make('enchanted_book', (t) => {
    art(t, r, BOOK, { o: [48, 18, 40], l: [198, 98, 132], b: [146, 52, 96], d: [98, 30, 70], ...page });
    // A gold clasp, and a ribbon between the pages.
    for (const [x, y] of [[7, 6], [8, 6], [7, 7], [6, 7]]) t.set(x, y, [244, 206, 92]);
    for (const [x, y] of [[4, 11], [4, 12], [4, 13], [5, 14]]) t.set(x, y, [208, 38, 40]);
  });
  make('melon_slice', (t) => art(t, r, SLICE, { o: [42, 78, 16], g: [104, 148, 38], w: [218, 226, 158], m: [204, 52, 40], h: [238, 98, 76], s: [48, 22, 16] }));
  make('glistering_melon_slice', (t) => {
    art(t, r, SLICE, { o: [138, 84, 14], g: [246, 206, 76], w: [255, 238, 156], m: [214, 62, 44], h: [250, 132, 92], s: [255, 226, 110] });
    for (const [x, y] of [[13, 5], [8, 12], [4, 13]]) t.set(x, y, [255, 252, 226]);
  });
  make('ghast_tear', (t) => art(t, r, TEAR, { o: [104, 122, 128], h: [250, 255, 255], w: [255, 255, 255], l: [226, 240, 242], b: [190, 212, 218], d: [146, 172, 182] }));
  make('blaze_rod', (t) => art(t, r, ROD, { o: [142, 66, 6], l: [255, 226, 96], h: [255, 246, 176], b: [246, 166, 30], d: [204, 110, 14] }));
  make('blaze_powder', (t) => heap(t, r, [206, 88, 8], [255, 206, 62], [255, 250, 190]));
  make('fermented_spider_eye', (t) => art(t, r, EYE, { o: [48, 26, 26], l: [198, 130, 104], b: [156, 84, 72], d: [110, 52, 50], r: [128, 24, 46], h: [232, 132, 142], k: [30, 6, 16], v: [116, 128, 62] }));
  make('phantom_membrane', (t) => art(t, r, MEMBRANE, { o: [92, 86, 78], l: [234, 228, 208], b: [206, 196, 172], v: [170, 156, 134], d: [160, 148, 126] }));
  make('nether_wart', (t) => art(t, r, WART, { o: [66, 8, 14], r: [164, 30, 34], h: [226, 82, 66], d: [116, 16, 24] }));
  make('experience_bottle', (t) => art(t, r, PHIAL, { c: [196, 148, 92], b: [160, 112, 64], d: [128, 86, 46], g: [138, 164, 170], w: [246, 252, 255], s: [204, 224, 226], t: [216, 250, 138], h: [190, 244, 92], m: [132, 214, 46], n: [76, 158, 28], H: [252, 255, 176] }));
  make('dragon_breath', (t) => art(t, r, PHIAL, { c: [196, 148, 92], b: [160, 112, 64], d: [128, 86, 46], g: [148, 146, 170], w: [250, 246, 255], s: [222, 208, 232], t: [250, 214, 246], h: [240, 158, 226], m: [204, 92, 190], n: [138, 48, 142], H: [255, 236, 252] }));
  // Four signs to a tile, white: the particles colour them.
  for (let n = 0; n < 4; n++) make(`rune_${n}`, (t) => {
    clear(t);
    for (let k = 0; k < 4; k++) RUNES[n * 4 + k].forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') t.set((k % 2) * 8 + 1 + x, (k >> 1) * 8 + y, [255, 255, 255]); }));
  });
  make('magma_cream', (t) => {
    // A ball of slime with embers in it.
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 8);
      if (d > 5.9) continue;
      const vein = Math.sin(x * 1.3 + y * 0.6) + Math.sin(y * 1.5 - x * 0.7) > 0.55;
      const c: RGB = d > 5.1 ? [96, 44, 12] : vein ? mixc([252, 186, 58], [255, 232, 120], r.next()) : mixc([196, 92, 20], [150, 122, 34], (Math.sin(x * 0.9 - y) + 1) / 2);
      t.set(x, y, scale(c, d > 5.1 ? 0.9 + r.next() * 0.2 : 1.18 - (x + y) * 0.022));
    }
    for (const [x, y] of [[5, 5], [6, 4], [5, 6]]) t.set(x, y, [255, 246, 196]);
  });
}

export function paintMagic(make: Make): void {
  const r = new Random(0x7e57a);
  blocks(make, r);
  items(make, r);
}
