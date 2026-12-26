import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Pictures of what the later creatures of Stage 12 carry, drop and throw. */

const S = 16;
function draw(t: Tile, rows: readonly string[], key: Record<string, RGB>, x0 = 0, y0 = 0): void {
  clear(t);
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (key[c]) t.set(x0 + x, y0 + y, key[c]); }));
}

/** A star of eight points, white at its heart and cold at its rim. */
function star(t: Tile): void {
  clear(t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = Math.abs(x - 7.5), dy = Math.abs(y - 7.5), long = Math.min(dx, dy) * 3.4 + Math.max(dx, dy), short = Math.abs(dx - dy) * 1.5 + (dx + dy) * 0.78, d = Math.min(long / 7.6, short / 6.2);
    if (d > 1.02) continue;
    const c: RGB = d > 0.86 ? [70, 92, 104] : d > 0.62 ? [150, 178, 188] : d > 0.36 ? [214, 232, 226] : [255, 255, 240];
    t.set(x, y, scale(c, 1.06 - (x + y) * 0.006));
  }
  for (const [x, y] of [[6, 6], [9, 9], [6, 9], [9, 6]]) t.set(x, y, [250, 240, 190]);
}

const SKULL = [
  '....oooooooo....',
  '...odddddddddo..',
  '..odddlldddddso.',
  '.oddlldddddddsso',
  '.odddddddddddsso',
  '.odddddddddddsso',
  '.odkkkddddkkksso',
  '.odkwkddddkwksso',
  '.odkkkddddkkksso',
  '.oddddkkkkddssso',
  '..odddkkkkddsso.',
  '..oddddddddddso.',
  '..odtdtdtdtdtso.',
  '...otktktktkto..',
  '....oooooooooo..',
];

export function paintCreatures(make: Make): void {
  make('nether_star', star);
  const skull = (blue: boolean) => (t: Tile) => draw(t, SKULL, blue
    ? { o: [38, 62, 128], d: [112, 158, 236], l: [198, 226, 255], s: [72, 110, 196], k: [20, 30, 74], w: [240, 250, 255], t: [226, 240, 255] }
    : { o: [12, 11, 13], d: [48, 46, 50], l: [88, 84, 86], s: [30, 28, 32], k: [8, 7, 9], w: [226, 234, 244], t: mixc([196, 188, 172], [120, 114, 104], 0.3) });
  make('wither_skull', skull(false));
  make('blue_wither_skull', skull(true));
}
