import { Random } from '../world/gen/random';
import { scale, type Make, type RGB, type Tile } from './TexturePainter';
import { brickwork, cells, cracks, CRACKS, dressed, each, grain, pick, smooth, wrap, type Field } from './netherTiles';

/** Stage 8.6 textures: deepslate, tuff, calcite and the ores in the deep. */

const SLATE: RGB[] = [[45, 45, 49], [58, 58, 62], [71, 71, 75], [84, 84, 88], [99, 99, 104]];
const HEWN: RGB[] = [[52, 52, 55], [66, 66, 70], [76, 76, 80], [90, 90, 95]];
const GAP: RGB = [32, 32, 35];
const TUFF: RGB[] = [[74, 77, 71], [91, 94, 87], [106, 109, 101], [120, 123, 113], [139, 142, 131]];

/** Deepslate: thin sheets lying on each other, broken off in steps, their upper edges catching light. */
function deepslate(t: Tile): void {
  const q = new Random(0xdee9), a = smooth(q, 3, 8), b = smooth(q, 5, 16);
  const h: Field = (x, y) => a(x, y) * 0.55 + b(x, y) * 0.6;
  each(t, (x, y) => {
    const step = h(x, y) - h(x, wrap(y - 1));
    return scale(pick(SLATE, 0.46 + h(x, y) * 0.34 + step * 0.42), grain(q, 0.035));
  });
}
/** Its broken end: the sheets seen from above, in flakes. */
function deepslateTop(t: Tile): void {
  const q = new Random(0xdeea), a = smooth(q, 4, 4), b = smooth(q, 7, 7);
  each(t, (x, y) => {
    const v = a(x, y) * 0.6 + b(x, y) * 0.6, edge = v - (a(wrap(x - 1), wrap(y - 1)) * 0.6 + b(wrap(x - 1), wrap(y - 1)) * 0.6);
    return scale(pick(SLATE, 0.5 + v * 0.26 + edge * 0.5), grain(q, 0.035));
  });
}
function tuff(t: Tile): void {
  const q = new Random(0x70ff), a = smooth(q, 4, 5), b = smooth(q, 9, 9);
  each(t, (x, y) => scale(pick(TUFF, 0.5 + a(x, y) * 0.24 + b(x, y) * 0.36), grain(q, 0.04)));
  for (const [x, y] of [[2, 3], [9, 1], [13, 6], [5, 8], [11, 11], [3, 13], [14, 14], [7, 5]]) { t.set(x, y, TUFF[4]); t.set(wrap(x + 1), y, TUFF[4]); t.set(x, wrap(y + 1), TUFF[0]); t.set(wrap(x + 1), wrap(y + 1), TUFF[0]); }
}
/** Round stones pressed together. */
function cobbled(t: Tile, r: Random): void {
  const at = cells([[3, 2], [10, 1.5], [14.5, 6], [7, 6.5], [1, 8.5], [11, 10], [4.5, 12], [14.5, 13.5], [9, 14.5]]), n = smooth(r, 6, 6);
  each(t, (x, y) => {
    const c = at(x, y), up = at(x, wrap(y - 1));
    if (c.edge < 0.9) return scale(GAP, grain(r, 0.08));
    return scale(pick(SLATE, (up.edge < 0.9 ? 0.86 : 0.56 - c.near * 0.03) + n(x, y) * 0.2 - (c.who % 3) * 0.05), grain(r, 0.04));
  });
}
/** Little square plates, four by four. */
function tiles(t: Tile, r: Random): void {
  each(t, (x, y) => {
    const row = y >> 2, off = row & 1 ? 4 : 0, k = (x + off) & 7, by = y & 3;
    if (by === 3 || k === 7) return scale(GAP, grain(r, 0.06));
    return scale(pick(HEWN.slice(0, 3), (by === 0 ? 0.85 : 0.4) + ((((x + off) >> 3) + row) & 1 ? 0.12 : -0.1) + (r.next() - 0.5) * 0.3), grain(r, 0.03));
  });
}

type Tones = { l: RGB; b: RGB; d: RGB };
/** What the ore looks like: where its shards lie, and its colours. */
const ORES: Record<string, [[number, number, string[]][], Tones]> = {
  coal: [[[2, 2, ['.bb', 'bbd', 'bd.']], [9, 1, ['bb.', 'bbd']], [12, 6, ['.b', 'bb', 'bd']], [5, 7, ['bbb', '.bd']], [1, 11, ['bb', 'bd']], [8, 11, ['.bb.', 'bbbd', '.dd.']]], { l: [58, 58, 62], b: [26, 26, 28], d: [12, 12, 13] }],
  iron: [[[2, 1, ['lb.', 'bbd']], [9, 2, ['.lb', 'lbd', '.d.']], [13, 7, ['lb', 'bd']], [4, 6, ['lbb.', '.bbd']], [1, 11, ['.lb', 'bbd']], [9, 11, ['lb..', 'bbbd', '.dd.']]], { l: [240, 206, 180], b: [214, 172, 144], d: [158, 116, 92] }],
  copper: [[[2, 2, ['.lb', 'lbg', 'gd.']], [9, 1, ['lb', 'bg']], [12, 5, ['.lb', 'bgd', '.d.']], [5, 7, ['lb.', 'bbg', '.gd']], [1, 12, ['lb', 'gd']], [9, 11, ['.lbb', 'lbgd', '.gd.']]], { l: [246, 160, 112], b: [216, 116, 72], d: [130, 66, 40] }],
  gold: [[[3, 1, ['.lb', 'lbb', 'bd.']], [10, 2, ['lb.', 'bbd']], [13, 7, ['lb', 'bd']], [5, 7, ['.lb', 'lbd']], [1, 10, ['lb.', 'bbd', '.d.']], [9, 11, ['lbb.', '.bbd']]], { l: [255, 246, 150], b: [248, 204, 62], d: [190, 130, 26] }],
  redstone: [[[2, 2, ['lb', 'bd']], [8, 1, ['.lb', 'lbd']], [12, 5, ['lb.', 'bbd', '.d.']], [5, 6, ['.lb', 'bbd']], [1, 9, ['lb', 'bd', 'd.']], [8, 11, ['lbb', '.bd']], [13, 12, ['lb', 'bd']], [4, 13, ['lb']]], { l: [255, 110, 100], b: [226, 22, 18], d: [120, 4, 4] }],
  lapis: [[[3, 2, ['.lb.', 'lbbd', '.bd.']], [10, 1, ['lb', 'bd']], [12, 6, ['.lb', 'lbd', '.d.']], [4, 8, ['lb.', 'bbd']], [9, 11, ['.lb', 'lbbd', '.bd']], [1, 13, ['lb', 'd.']]], { l: [98, 142, 232], b: [36, 82, 196], d: [18, 40, 118] }],
  diamond: [[[2, 2, ['.lb', 'lbd', 'bd.']], [9, 1, ['lb.', 'bbd']], [12, 6, ['.l', 'lb', 'bd']], [5, 7, ['lbb', '.bd']], [1, 11, ['lb', 'bd']], [8, 11, ['.lb.', 'lbbd', '.bd.']]], { l: [206, 255, 250], b: [94, 232, 222], d: [28, 150, 152] }],
  emerald: [[[3, 1, ['.l.', 'lbd', 'lbd', '.d.']], [11, 3, ['.l.', 'lbd', '.d.']], [6, 7, ['.l.', 'lbd', 'bbd', '.d.']], [12, 10, ['.l.', 'lbd', 'lbd', '.d.']], [2, 11, ['.l.', 'lbd', '.d.']]], { l: [150, 255, 178], b: [32, 204, 88], d: [10, 112, 44] }],
};
function ore(t: Tile, r: Random, [shards, tones]: [[number, number, string[]][], Tones]): void {
  deepslate(t);
  const colour: Record<string, RGB> = { ...tones, g: [106, 176, 142] };
  for (const pass of [0, 1]) for (const [x0, y0, rows] of shards) rows.forEach((row, dy) => [...row].forEach((k, dx) => {
    if (k === '.') return;
    if (pass) t.set(wrap(x0 + dx), wrap(y0 + dy), scale(colour[k], grain(r, 0.03)));
    else for (const [a, b] of [[1, 0], [0, 1], [-1, 0]]) t.set(wrap(x0 + dx + a), wrap(y0 + dy + b), a < 0 ? SLATE[1] : [34, 34, 38]);
  }));
}
/** A block of raw ore: lumps heaped up. */
function raw(t: Tile, r: Random, tones: RGB[]): void {
  const at = cells([[3, 3], [9, 2], [14, 5], [6, 8], [12, 10], [2, 12], [8, 14]]), n = smooth(r, 7, 7);
  each(t, (x, y) => { const c = at(x, y); return scale(c.edge < 0.8 ? tones[0] : pick(tones, 0.86 - c.near * 0.11 + n(x, y) * 0.22), grain(r, 0.03)); });
}
const draw = (t: Tile, rows: string[], colours: Record<string, RGB>): void => rows.forEach((row, y) => [...row].forEach((k, x) => { if (colours[k]) t.set(x, y, colours[k]); }));

export function paintDeep(make: Make): void {
  const r = new Random(0xdee95);
  make('deepslate', deepslate);
  make('deepslate_top', deepslateTop);
  make('cobbled_deepslate', (t) => cobbled(t, r));
  make('polished_deepslate', (t) => dressed(t, r, HEWN));
  make('deepslate_bricks', (t) => brickwork(t, r, HEWN, GAP));
  make('cracked_deepslate_bricks', (t) => { brickwork(t, r, HEWN, GAP); cracks(t, [22, 22, 25], [96, 96, 102], CRACKS); });
  make('deepslate_tiles', (t) => tiles(t, r));
  make('cracked_deepslate_tiles', (t) => { tiles(t, r); cracks(t, [18, 18, 20], [88, 88, 94], CRACKS); });
  make('chiseled_deepslate', (t) => {
    // A face with great ears looks out of it.
    dressed(t, r, HEWN);
    draw(t, ['................', '................', '..dddddddddddd..', '..d..........h..', '..d.dd....dd.h..', '..d.dgd..dgd.h..', '..d..dd..dd..h..', '..d....dd....h..', '..d.dd.hh.dd.h..', '..d.d......d.h..', '..d.dddddddd.h..', '..d.dhdhdhdh.h..', '..d..........h..', '..hhhhhhhhhhhh..'], { d: [30, 30, 33], h: [104, 104, 110], g: [62, 116, 124] });
  });
  make('tuff', tuff);
  make('polished_tuff', (t) => dressed(t, r, TUFF));
  make('tuff_bricks', (t) => {
    // Great blocks beside small ones.
    const n = smooth(r, 6, 6);
    each(t, (x, y) => {
      const low = y >= 8, X = low ? (x + 5) & 15 : x, Y = y & 7, gap = Y === 7 || X === 15 || X === 9;
      if (gap) return scale(TUFF[0], 0.8 * grain(r, 0.05));
      return scale(pick(TUFF, (Y === 0 || X === 0 || X === 10 ? 0.86 : 0.5) + n(x, y) * 0.16), grain(r, 0.03));
    });
  });
  make('chiseled_tuff', (t) => {
    dressed(t, r, TUFF);
    draw(t, ['................', '.dddddddddddddh.', '.dhhhhhhhhhhhdh.', '.dh.........d.h.', '.dh.ddddddd.d.h.', '.dh.d.....h.d.h.', '.dh.d.ddd.h.d.h.', '.dh.d.dhd.h.d.h.', '.dh.d.ddd.h.d.h.', '.dh.d.....h.d.h.', '.dh.hhhhhhh.d.h.', '.dh.........d.h.', '.dddddddddddd.h.', '.hhhhhhhhhhhhhh.'], { d: [62, 65, 59], h: [150, 153, 142] });
  });
  make('chiseled_tuff_bricks', (t) => {
    dressed(t, r, TUFF);
    draw(t, ['................', '................', '................', 'dddddddddddddddd', 'hhhhhhhhhhhhhhhh', '.dd..dd..dd..dd.', '.dh..dh..dh..dh.', '.dh..dh..dh..dh.', '.dh..dh..dh..dh.', '.hh..hh..hh..hh.', 'dddddddddddddddd', 'hhhhhhhhhhhhhhhh'], { d: [62, 65, 59], h: [146, 149, 138] });
  });
  const CALCITE: RGB[] = [[196, 198, 192], [212, 213, 208], [224, 225, 220], [236, 237, 233]];
  make('calcite', (t) => { const a = smooth(r, 5, 5), b = smooth(r, 9, 9); each(t, (x, y) => scale(pick(CALCITE, 0.55 + a(x, y) * 0.3 + b(x, y) * 0.3), grain(r, 0.012))); });
  make('raw_iron_block', (t) => raw(t, r, [[112, 84, 66], [146, 114, 92], [178, 144, 120], [208, 172, 146], [232, 202, 178]]));
  make('raw_copper_block', (t) => {
    raw(t, r, [[104, 50, 32], [140, 72, 46], [172, 92, 60], [202, 116, 78], [228, 146, 104]]);
    for (const [x, y] of [[4, 5], [5, 5], [12, 7], [13, 8], [2, 10], [9, 11], [10, 12], [7, 1]]) t.set(x, y, [92, 158, 128]);
  });
  for (const [name, o] of Object.entries(ORES)) make(`deepslate_${name}_ore`, (t) => ore(t, r, o));
}
