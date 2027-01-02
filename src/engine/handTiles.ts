import { BUNDLE_COLOURS, bundleName } from '../inventory/handItems';
import { Random } from '../world/gen/random';
import { art } from './craftTiles';
import { disc, sheet } from './findTiles';
import { BOOK } from './magicTiles';
import { DYE_RGB, mixc, scale, type Make, type RGB } from './TexturePainter';

/** Pictures of what one holds and keeps things in (inventory/handItems.ts). */

const BUNDLE = [
  '................', '.....oo..oo.....', '....orloorlo....', '....orrrrrro....', '.....okrrko.....', '.....obllbo.....', '....oblhlbbo....', '...oblhllbbbo...',
  '..oblhllbbbbso..', '..oblhlbbbbbso..', '..obllbbbbbsso..', '..obblbbbbbsso..', '..osbbbbbbssso..', '...osbbbbssso...', '....oooooooo....', '................',
];
/** With its mouth open: what is behind a thing that looks out of it, and what is before. */
const OPEN_BACK = ['', '', '', '', '', '....oooooooo....', '...olbbbbbbso...', '..olddddddddso..', '..oddkkkkkkddo..', '..odkkkkkkkkdo..'];
const OPEN_FRONT = [
  '', '', '', '', '', '', '', '', '..oo........oo..', '..orrllrrllrro..', '..obkkrrkkrkso..', '..oblhlbbbbsso..', '..obllbbbbbsso..', '..osbbbbbbssso..', '...osbbbbssso...', '....oooooooo....',
];
const QUILL = ['', '..........ooo', '.........owwo', '........owfwo', '.......owfwwo', '......owfwwo', '......owfwo', '.....owfwo', '.....ofwo', '....onoo', '....on', '...on', '...o'];
const SPYGLASS = [
  '............ooo.', '...........oahao', '..........obaaao', '.........oblbaao', '........oblcdoo.', '.......oblcddo..', '......oblcddo...', '.....ogggddo....',
  '....olcgggo.....', '...olccdoo......', '..olccddo.......', '.olccddo........', '.occddo.........', '.ooddo..........', '..ooo...........', '................',
];
const ROD_CARROT: [string, number][] = [['.g.g.', 7], ['.gGg.', 8], ['.oCo.', 9], ['oCcco', 10], ['oCcdo', 11], ['.ocd.', 12], ['.ooo.', 13]];

export function paintHandItems(make: Make): void {
  const r = new Random(0x8a2d1);
  for (const c of BUNDLE_COLOURS) {
    const base: RGB = c ? mixc(DYE_RGB[c], [128, 84, 56], 0.12) : [156, 98, 58], dark = c === 'black' || c === 'gray';
    const t = {
      o: scale(base, dark ? 0.45 : 0.36), b: base, l: mixc(base, [255, 255, 255], dark ? 0.16 : 0.2), h: mixc(base, [255, 255, 255], dark ? 0.3 : 0.42), s: scale(base, 0.74), d: scale(base, 0.5), k: scale(base, 0.24),
      r: [204, 176, 122] as RGB,
    };
    const rope = { ...t, l: [240, 220, 172] as RGB, k: [128, 100, 60] as RGB };
    make(bundleName(c), (p) => { art(p, r, BUNDLE, t); for (const [x, y] of [[6, 2], [10, 2], [5, 2]]) p.set(x, y, [240, 220, 172]); for (const x of [6, 9]) p.set(x, 4, [128, 100, 60]); });
    make(`${bundleName(c)}_open_back`, (p) => art(p, r, OPEN_BACK, t));
    make(`${bundleName(c)}_open_front`, (p) => { art(p, r, OPEN_FRONT, t); [9, 10].forEach((y) => [...OPEN_FRONT[y]].forEach((k, x) => { if (k === 'l' || k === 'r' || k === 'k') p.set(x, y, rope[k as 'l']); })); });
  }
  const page = { p: [198, 184, 152] as RGB, w: [240, 234, 214] as RGB };
  make('writable_book', (t) => {
    art(t, r, BOOK, { o: [58, 30, 14], l: [176, 110, 58], b: [138, 78, 38], d: [98, 52, 24], ...page });
    QUILL.forEach((row, y) => [...row].forEach((k, x) => { const c = ({ o: [44, 40, 48], w: [244, 246, 250], f: [196, 204, 218], n: [28, 24, 36] } as Record<string, RGB>)[k]; if (c) t.set(x + 3, y, c); }));
  });
  make('written_book', (t) => {
    art(t, r, BOOK, { o: [44, 18, 16], l: [172, 62, 50], b: [134, 38, 34], d: [90, 22, 22], ...page });
    for (const [x, y] of [[7, 5], [8, 5], [9, 6], [6, 7], [7, 7]]) t.set(x, y, [240, 204, 104]);
  });
  make('knowledge_book', (t) => {
    art(t, r, BOOK, { o: [14, 44, 22], l: [84, 176, 88], b: [44, 126, 56], d: [24, 84, 38], ...page });
    for (const [x, y] of [[7, 5], [6, 6], [7, 6], [8, 6], [7, 7]]) t.set(x, y, [250, 226, 120]);
  });
  make('spyglass', (t) => art(t, r, SPYGLASS, { o: [62, 30, 22], l: [244, 168, 120], c: [214, 122, 82], d: [150, 74, 52], b: [184, 98, 68], g: [246, 206, 96], a: [150, 104, 208], h: [226, 200, 255] }));
  // What the tube in the hand is made of: copper from light to dark, a gold ring, and the crystal at its end.
  make('spyglass_held', (t) => {
    const copper: RGB[] = [[240, 160, 112], [214, 124, 84], [184, 98, 66], [150, 74, 50]];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const at = x & 3, row = y >> 2;
      t.set(x, y, row === 0 ? scale(copper[at], 0.97 + r.next() * 0.06) : row === 1 ? scale(mixc(copper[at], [120, 60, 44], 0.3), 0.97 + r.next() * 0.06) : row === 2 ? scale([246, 204, 92], 1.05 - at * 0.13) : mixc([232, 210, 255], [124, 78, 190], at / 3));
    }
  });
  make('carrot_on_a_stick', (t) => {
    for (let i = 0; i < t.data.length; i++) t.data[i] = 0;
    for (let k = 0; k < 11; k++) { t.set(1 + k, 14 - k, [150, 112, 62]); t.set(2 + k, 14 - k, [92, 66, 34]); }
    for (let k = 3; k < 7; k++) t.set(12, k, [206, 206, 214]);
    for (const [row, y] of ROD_CARROT) [...row].forEach((k, x) => { const c = ({ g: [70, 142, 42], G: [122, 190, 68], o: [150, 66, 12], C: [255, 176, 74], c: [240, 128, 30], d: [200, 92, 18] } as Record<string, RGB>)[k]; if (c) t.set(x + 10, y, c); });
  });
  const looks: Record<string, [RGB, RGB]> = {
    11: [[44, 44, 50], [92, 92, 100]], blocks: [[214, 92, 58], [250, 190, 120]], chirp: [[176, 42, 38], [250, 120, 96]], far: [[126, 196, 66], [214, 246, 150]], mall: [[118, 88, 190], [200, 176, 250]],
    mellohi: [[206, 92, 190], [250, 236, 250]], stal: [[32, 30, 38], [236, 236, 240]], strad: [[240, 240, 236], [176, 176, 184]], wait: [[74, 148, 214], [196, 232, 255]], ward: [[28, 104, 66], [150, 232, 172]],
  };
  for (const [id, look] of Object.entries(looks)) make(`music_disc_${id}`, (t) => disc(t, look));
  make('creeper_banner_pattern', (t) => sheet(t, r, ['##....##', '##....##', '...##...', '..####..', '..####..', '..#..#..', '........', '........'], [64, 128, 52]));
  make('globe_banner_pattern', (t) => sheet(t, r, ['..####..', '.#++..#.', '#+++...#', '#.++.++#', '#..+.++#', '#...+++#', '.#..++#.', '..####..'], [44, 104, 148]));
  make('mojang_banner_pattern', (t) => sheet(t, r, ['######..', '##..###.', '##...##.', '######..', '##..###.', '##...##.', '##..###.', '######..'], [168, 120, 34]));
}
