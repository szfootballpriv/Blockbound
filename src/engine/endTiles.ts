import { BOX_COLOURS, boxName } from '../world/endBlocks';
import { Random } from '../world/gen/random';
import { mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';
import { crossbow } from './weaponTiles';
import { cells, each, grain, pick, smooth, wrap } from './netherTiles';

/** Stage 11 textures: the End, its cities, the dragon's head, shulker boxes, and what is found there. */

const S = 16;
const clear = (t: Tile): void => { t.data.fill(0); };
const art = (t: Tile, rows: string[], c: Record<string, RGB>, x0 = 0, y0 = 0): void => { clear(t); rows.forEach((row, y) => [...row].forEach((k, x) => { if (c[k]) t.set(x0 + x, y0 + y, c[k]); })); };
/** Four tones of a colour, d dark to h light. */
const tones = (c: RGB): Record<string, RGB> => ({ d: scale(c, 0.42), s: scale(c, 0.72), b: c, l: mixc(c, [255, 255, 255], 0.3), h: mixc(c, [255, 255, 255], 0.65) });

const END: RGB[] = [[196, 198, 138], [214, 216, 156], [224, 226, 168], [236, 238, 184]];
const PURPUR: RGB[] = [[128, 88, 128], [152, 108, 152], [170, 126, 170], [186, 144, 186], [204, 166, 204]];
const CHORUS: RGB[] = [[62, 36, 66], [82, 50, 86], [100, 64, 104], [122, 82, 126]];
const PETAL: RGB[] = [[112, 86, 118], [150, 122, 156], [186, 162, 190], [214, 196, 216], [236, 224, 236]];
const HIDE: RGB[] = [[10, 9, 12], [18, 17, 21], [27, 26, 31], [40, 38, 45], [58, 56, 64]];
const HORN: RGB[] = [[96, 94, 100], [128, 126, 132], [160, 158, 162], [186, 184, 188]];
const EYE: RGB = [204, 92, 236], EYE_LIT: RGB = [242, 178, 255];
/** Shulker boxes by their colour; the first is the plain one. */
const BOX: Record<string, RGB> = {
  '': [150, 106, 150], white: [216, 220, 222], orange: [236, 112, 14], magenta: [176, 58, 166], light_blue: [50, 164, 212], yellow: [246, 184, 28], lime: [102, 174, 22], pink: [230, 124, 158], gray: [58, 62, 66],
  light_gray: [128, 128, 118], cyan: [22, 124, 138], purple: [106, 34, 158], blue: [46, 48, 142], brown: [108, 68, 38], green: [80, 102, 32], red: [142, 32, 30], black: [28, 28, 32],
};

function shell(t: Tile, r: Random, c: RGB): RGB[] {
  const l: RGB[] = [scale(c, 0.55), scale(c, 0.75), scale(c, 0.9), c, mixc(c, [255, 255, 255], 0.18), mixc(c, [255, 255, 255], 0.36)], n = smooth(r, 5, 5);
  each(t, (x, y) => scale(pick(l.slice(1, 5), 0.5 + n(x, y) * 0.32), grain(r, 0.02)));
  return l;
}
/** A side: the lid with its lip, the crack all the way round, and the foot with its feet. */
function boxSide(t: Tile, r: Random, c: RGB): void {
  const l = shell(t, r, c);
  for (let x = 0; x < S; x++) {
    const corner = x < 4 || x > 11, y0 = corner ? 11 : 8; // the lid reaches down at its corners
    t.set(x, 0, l[5]);
    for (let y = 0; y < S; y++) {
      if (y === y0 - 1) t.set(x, y, l[1]); else if (y === y0) t.set(x, y, scale(c, 0.3)); else if (y === y0 + 1) t.set(x, y, l[4]);
      else if (y > y0 + 1) t.set(x, y, scale(l[2], grain(r, 0.02)));
    }
    t.set(x, 15, l[0]);
  }
  for (const x of [3, 12]) for (let y = 9; y < 11; y++) t.set(x, y, scale(c, 0.3));
  for (let y = 1; y < 11; y++) { t.set(0, y, l[4]); t.set(15, y, l[1]); }
  for (let x = 5; x < 11; x++) { t.set(x, 3, l[1]); t.set(x, 4, l[5]); }
}
function boxTop(t: Tile, r: Random, c: RGB): void {
  const l = shell(t, r, c);
  each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y), lit = x + y < 15;
    if (e === 0) return lit ? l[5] : l[1];
    if (e === 3) return lit ? l[1] : l[4];
    if (e === 4) return lit ? l[0] : l[2];
    return e > 4 ? scale(l[e === 5 ? 2 : 3], grain(r, 0.02)) : null;
  });
  // Lines from the corners to the raised middle.
  for (let i = 1; i < 3; i++) for (const [x, y] of [[i, i], [15 - i, i], [i, 15 - i], [15 - i, 15 - i]]) t.set(x, y, l[1]);
}
function boxBottom(t: Tile, r: Random, c: RGB): void {
  const l = shell(t, r, scale(c, 0.86));
  each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return e === 0 ? l[1] : (x < 4 || x > 11) && (y < 4 || y > 11) ? scale(l[4], grain(r, 0.02)) : e === 1 ? l[0] : null; });
}

export function paintEnd(make: Make): void {
  const r = new Random(0xe2d11);
  // (What is seen in a portal is drawn by the shader; this is for maps, breaking and the like.)
  make('end_portal', (t) => each(t, (x, y) => { const h = (x * 73 + y * 151 + x * y * 7) % 41; return h === 0 ? [120, 200, 190] : h === 1 ? [70, 110, 190] : h < 5 ? [16, 52, 58] : [6, 14, 22]; }));
  make('end_stone_bricks', (t) => {
    const n = smooth(r, 6, 6);
    each(t, (x, y) => {
      const row = y >> 2, off = row & 1 ? 4 : 0, bx = (x + off) & 7, by = y & 3;
      if (by === 3 || bx === 7) return scale([168, 170, 112], grain(r, 0.03));
      return scale(pick(END, (by === 0 ? 0.85 : by === 2 ? 0.25 : 0.55) + n(x, y) * 0.3), grain(r, 0.02));
    });
  });
  make('purpur_block', (t) => {
    // Four tiles, each bevelled, one a little lighter than the next.
    const n = smooth(r, 7, 7);
    each(t, (x, y) => {
      const u = x & 7, v = y & 7, q = (x >> 3) ^ (y >> 3);
      if (u === 7 || v === 7) return scale(PURPUR[0], grain(r, 0.03));
      if (u === 0 || v === 0) return scale(PURPUR[4], grain(r, 0.02));
      return scale(pick(PURPUR.slice(1), 0.42 + (q ? 0.1 : 0) + n(x, y) * 0.32), grain(r, 0.02));
    });
  });
  make('purpur_pillar', (t) => each(t, (x, y) => {
    if (y === 0 || y === 15) return scale(PURPUR[y ? 0 : 4], grain(r, 0.02));
    if (y === 1 || y === 14) return scale(PURPUR[2], grain(r, 0.02));
    const u = (x + 1) & 3;
    return scale(x === 0 ? PURPUR[1] : u === 0 ? PURPUR[0] : u === 1 ? PURPUR[4] : u === 2 ? PURPUR[3] : PURPUR[2], grain(r, 0.02));
  }));
  make('purpur_pillar_top', (t) => each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return scale(PURPUR[[4, 2, 0, 3, 3, 1, 2, 3][e]], grain(r, 0.02)); }));

  // --- Chorus ---
  make('chorus_plant', (t) => {
    const at = cells([[2, 3], [7, 1], [12, 4], [5, 7], [10, 9], [14, 11], [2, 11], [7, 14], [12, 15]]), n = smooth(r, 6, 6);
    each(t, (x, y) => { const c = at(x, y); return scale(c.edge < 1 ? CHORUS[0] : pick(CHORUS.slice(1), 0.75 - c.near * 0.14 + n(x, y) * 0.2), grain(r, 0.03)); });
  });
  for (const dead of [false, true]) make(dead ? 'chorus_flower_dead' : 'chorus_flower', (t) => {
    const c = dead ? CHORUS : PETAL, n = smooth(r, 5, 5);
    each(t, (x, y) => {
      const d = Math.hypot(x - 7.5, y - 7.5), a = Math.atan2(y - 7.5, x - 7.5), leaf = Math.cos(a * 4) * 0.12;
      if (d < 1.6) return dead ? CHORUS[0] : [122, 72, 132];
      return scale(pick(c, 0.86 - Math.abs(d - 5) * 0.09 + leaf + n(x, y) * 0.24 - (Math.abs(Math.sin(a * 2)) < 0.12 && d > 3 ? 0.3 : 0)), grain(r, 0.03));
    });
  });

  // --- Rods, egg, head ---
  make('end_rod', (t) => each(t, (x, y) => scale([[236, 226, 214], [255, 252, 242], [250, 244, 232], [228, 214, 206]][(x + y) & 3] as RGB, grain(r, 0.01))));
  make('end_rod_base', (t) => each(t, (x, y) => scale(((x ^ y) & 1 ? [98, 72, 98] : [124, 96, 122]) as RGB, grain(r, 0.03))));
  make('dragon_egg', (t) => {
    const n = smooth(r, 6, 6);
    each(t, (x, y) => scale(pick(HIDE.slice(0, 4), 0.42 + n(x, y) * 0.4), grain(r, 0.05)));
    for (const [x, y] of [[2, 3], [6, 1], [11, 4], [14, 8], [4, 8], [9, 9], [1, 13], [7, 13], [12, 12], [13, 2], [5, 5]]) { t.set(x, y, [72, 26, 92]); if ((x + y) & 1) t.set(wrap(x + 1), y, [46, 18, 60]); }
  });
  const scaly = (t: Tile): void => {
    const n = smooth(r, 5, 5);
    each(t, (x, y) => { const u = (x + ((y >> 1) & 1) * 2) & 3, v = y & 1; return scale(v && !u ? HIDE[0] : pick(HIDE.slice(1, 4), 0.45 + (v ? -0.12 : 0.18) + n(x, y) * 0.35), grain(r, 0.04)); });
  };
  make('dragon_head_side', (t) => { scaly(t); for (let y = 3; y < 13; y += 3) { t.set(3, y, HIDE[4]); t.set(12, y + 1, HIDE[4]); } });
  make('dragon_head_top', (t) => { scaly(t); for (let y = 1; y < 15; y++) { t.set(7, y, HIDE[4]); t.set(8, y, HIDE[4]); if (y % 3 === 0) { t.set(6, y, HIDE[4]); t.set(9, y, HIDE[4]); } } });
  make('dragon_head_front', (t) => {
    scaly(t);
    // Two slanted eyes under heavy brows.
    for (const s of [0, 1]) { const X = (x: number) => (s ? 15 - x : x); for (const [x, y, c] of [[3, 6, EYE], [4, 6, EYE_LIT], [5, 7, EYE], [4, 7, EYE], [3, 5, HIDE[4]], [4, 5, HIDE[4]], [5, 6, HIDE[4]], [6, 7, HIDE[4]], [2, 5, HIDE[4]], [3, 7, HIDE[0]], [4, 8, HIDE[0]], [5, 8, HIDE[0]]] as [number, number, RGB][]) t.set(X(x), y, c); }
  });
  make('dragon_snout_side', (t) => { scaly(t); for (let x = 0; x < S; x++) { t.set(x, 15, x % 3 === 1 ? [214, 208, 196] : HIDE[0]); t.set(x, 12, HIDE[4]); } });
  make('dragon_snout_top', (t) => { scaly(t); for (let y = 0; y < S; y++) { t.set(5, y, HIDE[4]); t.set(10, y, HIDE[4]); } });
  make('dragon_snout_front', (t) => { scaly(t); for (const x of [5, 10]) { t.set(x, 13, [120, 44, 142]); t.set(x, 12, HIDE[4]); } for (let x = 0; x < S; x++) t.set(x, 15, x % 3 === 1 ? [214, 208, 196] : HIDE[0]); });
  make('dragon_jaw', (t) => { scaly(t); for (let x = 0; x < S; x++) t.set(x, 14, x % 3 === 2 ? [214, 208, 196] : HIDE[2]); });
  make('dragon_mouth', (t) => { const n = smooth(r, 5, 5); each(t, (x, y) => scale(pick([[58, 14, 34], [84, 22, 48], [108, 34, 62]], 0.5 + n(x, y) * 0.4), grain(r, 0.03))); });
  make('dragon_horn', (t) => { const n = smooth(r, 8, 3); each(t, (x, y) => scale(pick(HORN, 0.5 + n(x, y) * 0.4 + ((y & 3) === 0 ? -0.2 : 0)), grain(r, 0.03))); });
  make('dragon_head_item', (t) => art(t, ['..h....h', '..hh...hh', '.kkkkkkkk', '.kmmkkkmmk', 'kmlmkkkmlmk', 'kmmmmkmmmmk', 'kveVkkkVevk', 'kmvvkkkvvmk', '.kmmmmmmmk', '..kmmmmmk', '..knmmmnk', '..kwkwkwk', '..kddddd', '...kwkwk', '....kkk'],
    { k: HIDE[0], m: HIDE[2], l: HIDE[4], h: HORN[2], v: EYE, e: EYE_LIT, V: EYE, n: [120, 44, 142], w: [214, 208, 196], d: [84, 22, 48] }, 2, 0));

  // --- Dyed glass: a frame of its colour, a thin pane, and light that runs across it ---
  for (const c of BOX_COLOURS) if (c) make(`${c}_stained_glass`, (t) => {
    const k = mixc(BOX[c], [255, 255, 255], 0.12);
    each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y), g = !e ? 0 : x + y === 9 || x + y === 10 && x > 3 || x + y === 21 ? 0.4 : 0; return mixc(scale(k, e ? 1 : 0.8), [255, 255, 255], g); });
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.data[(y * S + x) * 4 + 3] = Math.min(x, y, 15 - x, 15 - y) ? (x + y === 9 || x + y === 21 ? 165 : 112) : 205;
  });

  // --- Shulker boxes ---
  for (const c of BOX_COLOURS) { const n = boxName(c), k = BOX[c]; make(`${n}_side`, (t) => boxSide(t, r, k)); make(`${n}_top`, (t) => boxTop(t, r, k)); make(`${n}_bottom`, (t) => boxBottom(t, r, k)); }

  // --- What is found there ---
  make('chorus_fruit', (t) => art(t, ['......dd', '....ddhld.dd', '...dhllbddhld', '..dhlbbbsdlbsd', '..dlbbsbbsdbsd', '.ddlbsdsbbsdd', 'dhldbbsbbbbsd', 'dlbsdbbbbbssd', 'dbbbsdbbssdd', '.dbbssdddd', '..ddssd', '....dd'], { ...tones([146, 104, 148]), d: [58, 36, 62] }, 1, 2));
  make('popped_chorus_fruit', (t) => art(t, ['....dd..dd', '...dhhddhld', '..dhlllhlbbd', '.dhlbblllbsd', '.dlbssbblbsd', 'dhlbsdsbbbsd', 'dllbbsbblbbsd', '.dbbbbblbssd', '.dsbbssbbsd', '..ddsdbbsd', '....d.dsd', '.......d'], { ...tones([190, 152, 186]), d: [92, 62, 92] }, 1, 2));
  make('shulker_shell', (t) => art(t, ['....dddddd', '..ddhhllbbdd', '.dhhllllbbbsd', 'dhllbbbbbbbssd', 'dhlbbbbbbbbssd', 'dllbbssssbbssd', 'dlbbsddddsbbsd', 'dlbsdd..ddsbsd', 'dlbsd....dsbsd', 'dbbsd....dsbsd', 'dbssd....dsssd', '.ddd......ddd'], { ...tones([150, 108, 150]), d: [70, 46, 72] }, 1, 2));
  make('end_crystal', (t) => {
    art(t, ['.....pp', '....pwwp', '...pwggwp', '..pwggggwp', '.pwggvvggwp', 'pwggvhlvggwp', 'pwggvlbvggwp', '.pwggvvggwp', '..pwggggwp', '...pwggwp', '..kkpwwpkk', '.kbbbppbbbk', '.kbsbbbbsbk', '.kkkkkkkkkk'],
      { p: [150, 178, 184], w: [218, 240, 240], g: [134, 186, 200], v: [150, 54, 168], h: [255, 220, 255], l: [234, 132, 246], b: [96, 96, 102], k: [30, 30, 34], s: [62, 62, 68] }, 2, 1);
  });
  const WING: Record<string, RGB> = { d: [54, 54, 74], s: [98, 98, 126], b: [140, 140, 168], l: [174, 174, 200], h: [206, 206, 226] };
  make('elytra', (t) => art(t, ['....dd....dd', '...dhhd..dhhd', '..dhllbddbllhd', '.dhllbbddbbllhd', '.dhlbbsddsbblhd', '.dllbbsddsbblld', 'dhlbbbsddsbbblhd', 'dllbbssddssbblld', 'dlbbbsd..dsbbbld', 'dlbbssd..dssbbld', 'dbbbsd....dsbbbd', 'dbbssd....dssbbd', 'dbbsd......dsbbd', '.dbsd......dsbd', '.ddd........ddd'], WING));
  make('elytra_broken', (t) => art(t, ['....dd....dd', '...dhhd..dhhd', '..dhllbddbllhd', '.dhllbbddbbllhd', '.dhl.bsddsb.lhd', '.dllbbsdds.blld', 'dhlb.bsddsbb.lhd', 'dl.bbssddssb.l.d', 'dlbb.sd..dsb.bld', 'd.bbssd..d.sbb.d', 'dbb..d....ds.bbd', 'd.bs.d....d.sb.d', '.bbsd......dsb', '.d.s........bd', '..d........d'], WING));
  make('firework_rocket', (t) => art(t, ['.......dd', '......drrd', '.....drRRrd', '....drRRRrrd', '....ddddddd', '....dwwrrwd', '....dwrrwwd', '....drrwwrd', '....drwwrrd', '....dwwrrwd', '....dwrrwwd', '....ddddddd', '......kgk', '......g', '.....g', '.....k'], { d: [52, 40, 42], r: [178, 42, 38], R: [226, 88, 72], w: [232, 226, 216], g: [142, 120, 94], k: [92, 78, 62] }, 1, 0));
  make('crossbow_rocket', (t) => crossbow(t, 11, 'rocket'));
  make('firework_star', (t) => art(t, ['....dddd', '..ddlhbbdd', '.dlhhbbbbsd', '.dhhbbsbbsd', 'dlhbbbbbbssd', 'dhbbsbbbsbsd', 'dbbbbbbbbbsd', 'dbbsbbsbbssd', '.dbbbbbbssd', '.dssbbsssdd', '..ddssssd', '....dddd'], { d: [44, 44, 46], s: [86, 86, 88], b: [128, 128, 130], l: [164, 164, 166], h: [196, 196, 198] }, 2, 2));
  // The coloured heart of a star, tinted by what it was made with.
  make('firework_star_mark', (t) => art(t, ['..bb', '.bhhb', 'bhhhbb', 'bhhbbs', '.bbbs', '..bs'], { b: [214, 214, 214], h: [255, 255, 255], s: [166, 166, 166] }, 5, 5));
}
