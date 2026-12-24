import { Random } from '../world/gen/random';
import { TINT_A, clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';
import { cells, each, grain, pick, smooth, type Field } from './netherTiles';

/** Stage 9 textures: redstone, what it works, machines, rails and command blocks. */

const S = 16;
const rect = (t: Tile, r: Random, x0: number, y0: number, x1: number, y1: number, c: RGB, k = 0.03): void => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) t.set(x, y, scale(c, grain(r, k))); };
/** A plate that stands out: lit above and to the left, dark below and to the right (`sunk`: the other way about). */
const relief = (t: Tile, r: Random, x0: number, y0: number, x1: number, y1: number, c: RGB, k = 0.2, sunk = false): void => {
  rect(t, r, x0, y0, x1, y1, c);
  const s = sunk ? -1 : 1;
  for (let x = x0; x <= x1; x++) { t.set(x, y0, scale(c, 1 + s * k)); t.set(x, y1, scale(c, 1 - s * k)); }
  for (let y = y0 + 1; y < y1; y++) { t.set(x0, y, scale(c, 1 + s * k * 0.7)); t.set(x1, y, scale(c, 1 - s * k * 0.9)); }
};
const draw = (t: Tile, rows: string[], colours: Record<string, RGB>, y0 = 0, x0 = 0, r?: Random): void => rows.forEach((row, y) => [...row].forEach((k, x) => { const c = colours[k]; if (c) t.set(x0 + x, y0 + y, r ? scale(c, grain(r, 0.03)) : c); }));

const STONE: RGB[] = [[96, 96, 97], [110, 110, 110], [122, 122, 122], [133, 133, 133], [146, 146, 146]];
const IRON: RGB = [214, 214, 216], STEEL: RGB = [112, 112, 118], DARK: RGB = [58, 58, 62], SOOT: RGB = [26, 25, 27];
const OAK: RGB[] = [[96, 74, 42], [142, 112, 66], [160, 128, 78], [178, 146, 92], [194, 162, 106]];
const RED: RGB = [226, 28, 12], DIM: RGB = [92, 12, 8], HOT: RGB = [255, 120, 96];

/** Worked stone, as furnaces have it. */
function block(t: Tile, r: Random): void {
  const n = smooth(r, 5, 5), m = smooth(r, 9, 9);
  each(t, (x, y) => scale(pick(STONE, 0.5 + n(x, y) * 0.26 + m(x, y) * 0.24), grain(r, 0.03)));
  for (let i = 0; i < S; i++) { t.set(i, 0, scale(STONE[4], 1.06)); t.set(0, i, scale(STONE[4], 1.0)); t.set(i, 15, scale(STONE[0], 0.76)); t.set(15, i, scale(STONE[0], 0.82)); }
}
/** Rough stone, its lumps showing. */
function rubble(t: Tile, r: Random, dark = 1): void {
  const at = cells([[3, 2], [10, 1.5], [14.5, 6], [7, 6.5], [1, 8.5], [11, 10], [4.5, 12], [14.5, 13.5], [9, 14.5]]);
  each(t, (x, y) => { const c = at(x, y), up = at(x, (y + 15) & 15); return scale(c.edge < 0.9 ? STONE[0] : pick(STONE, (up.edge < 0.9 ? 0.85 : 0.55) - (c.who % 3) * 0.08), (c.edge < 0.9 ? 0.72 : 1) * dark * grain(r, 0.04)); });
}
/** Smooth stone: hardly a grain, with a rim. */
function polished(t: Tile, r: Random): void {
  const n = smooth(r, 4, 4);
  each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y);
    return scale(e === 0 ? [128, 128, 129] : e === 1 && (x === 1 || y === 1) ? [176, 176, 177] : [160 + n(x, y) * 4, 160 + n(x, y) * 4, 161 + n(x, y) * 4], grain(r, 0.012));
  });
}
/** Boards along the tile, four wide. */
function boards(t: Tile, r: Random, y0 = 0, y1 = 15, tones = OAK): void {
  for (let y = y0; y <= y1; y++) {
    const b = y >> 2, seam = (b * 7 + 3) & 15;
    for (let x = 0; x < S; x++) t.set(x, y, scale((y & 3) === 3 ? tones[0] : x === seam ? tones[1] : pick(tones.slice(1), 0.45 + Math.sin(x * 0.7 + b * 2.4) * 0.2 + ((y & 3) === 0 ? 0.25 : 0) + (r.next() - 0.5) * 0.3), grain(r, 0.02)));
  }
}

// --- Dust, torches, repeaters --------------------------------------------------------------------------

/** Painted grey: how strong the signal is colours it (mesher.ts). */
function dust(make: Make, r: Random): void {
  const speck = (t: Tile, x: number, y: number, v: number): void => { const g = 255 * v; t.set(x, y, [g, g, g], TINT_A); };
  make('redstone_dust_dot', (t) => {
    clear(t);
    draw(t, [], {});
    ['................', '................', '................', '................', '......d.b.......', '.....bccbd......', '....dcaabcb.....', '.....baaacd.....', '....bcaaabc.....', '....dbcaacbd....', '.....dbccb......', '......bd.b......', '................', '................', '................', '................']
      .forEach((row, y) => [...row].forEach((k, x) => { const v = { a: 1, b: 0.84, c: 0.92, d: 0.66 }[k]; if (v) speck(t, x, y, v * (0.95 + r.next() * 0.05)); }));
  });
  for (const i of [0, 1]) make(`redstone_dust_line${i}`, (t) => {
    clear(t);
    const rows = i ? 'cabd bacb.caad.dbac bcab.dacb cabd.bcac dabb .bacd cbab dcab.bacc .dabc bcad cabb.dcab.bacd'.split(' ') : 'bcab.dacb cabd bacb .caad.dbac bcab dacb.cabd bcac.dabb bacd cbab .dcab bacc.dabc bcad.cabb dcab'.split(' ');
    for (let y = 0; y < S; y++) for (let x = 0; x < 4; x++) {
      const k = (rows[y % rows.length].replace('.', '') + 'ab')[x], v = { a: 1, b: 0.86, c: 0.93, d: 0.7 }[k] ?? 0.86;
      if ((x === 0 || x === 3) && r.next() < 0.24) continue;
      speck(t, 6 + x, y, v * (0.94 + r.next() * 0.06));
    }
    // A few grains lie beside it.
    for (const [x, y] of i ? [[5, 2], [10, 6], [5, 11], [10, 14]] : [[10, 1], [5, 6], [10, 9], [5, 14]]) speck(t, x, y, 0.62);
  });
  const torch = (lit: boolean) => (t: Tile): void => {
    clear(t);
    const stick: [RGB, RGB][] = [[[138, 104, 58], [104, 78, 44]], [[126, 95, 53], [96, 72, 40]], [[138, 104, 58], [104, 78, 44]], [[120, 90, 50], [92, 69, 38]], [[132, 99, 55], [100, 75, 42]], [[124, 93, 52], [94, 71, 40]], [[116, 87, 48], [88, 66, 37]], [[104, 78, 43], [80, 60, 33]]];
    stick.forEach(([a, b], k) => { t.set(7, 8 + k, a); t.set(8, 8 + k, b); });
    if (lit) { t.set(7, 6, [255, 200, 176]); t.set(8, 6, [255, 116, 88]); t.set(7, 7, [255, 74, 44]); t.set(8, 7, [206, 22, 8]); }
    else { t.set(7, 6, [112, 34, 26]); t.set(8, 6, [88, 22, 16]); t.set(7, 7, [80, 16, 12]); t.set(8, 7, [58, 12, 9]); }
  };
  make('redstone_torch', torch(true));
  make('redstone_torch_off', torch(false));
  make('redstone_glow', (t) => each(t, (x, y) => ((x + y) % 2 ? [206, 24, 6] : [178, 14, 4])));
  make('lever', (t) => {
    clear(t);
    const c: [RGB, RGB][] = [[[150, 122, 80], [118, 92, 56]], [[138, 108, 66], [104, 80, 46]], [[126, 95, 53], [96, 72, 40]], [[138, 104, 58], [104, 78, 44]], [[120, 90, 50], [92, 69, 38]]];
    for (let k = 0; k < 10; k++) { const [a, b] = c[k < 2 ? k : 2 + (k % 3)]; t.set(7, 6 + k, a); t.set(8, 6 + k, b); }
  });
  make('smooth_stone', (t) => polished(t, r));
  const track = (t: Tile, pts: [number, number][], on: boolean): void => {
    // Laid into the stone: dark all round, and it glows when it is on.
    for (const [x, y] of pts) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!pts.some(([p, q]) => p === x + a && q === y + b)) t.set(x + a, y + b, on ? mixc([140, 128, 126], RED, 0.28) : [138, 136, 136]);
    pts.forEach(([x, y], i) => t.set(x, y, on ? (i % 3 === 0 ? HOT : [240, 40, 20]) : (i % 3 === 0 ? [118, 22, 16] : DIM)));
  };
  const down: [number, number][] = [];
  for (let y = 2; y < 15; y++) down.push([7, y], [8, y]);
  for (const on of [false, true]) {
    make(`repeater${on ? '_on' : ''}`, (t) => {
      polished(t, r);
      track(t, [...down, [6, 4], [9, 4], [5, 5], [10, 5]], on);
    });
    make(`comparator${on ? '_on' : ''}`, (t) => {
      polished(t, r);
      const p: [number, number][] = [];
      for (let y = 4; y < 12; y++) { const w = Math.round((y - 3) * 0.42); p.push([7 - w, y], [8 + w, y]); }
      for (let x = 5; x < 11; x++) p.push([x, 12]);
      track(t, p, on);
    });
  }
}

// --- Cubes ----------------------------------------------------------------------------------------------

function cubes(make: Make, r: Random): void {
  const RS: RGB[] = [[108, 10, 4], [142, 16, 7], [170, 22, 10], [196, 30, 15], [222, 50, 30]];
  make('redstone_block', (t) => {
    // Pressed dust: facets round a middle, in a rim.
    each(t, (x, y) => {
      const e = Math.min(x, y, 15 - x, 15 - y);
      if (e === 0) return scale(x === 0 || y === 0 ? RS[4] : RS[0], grain(r, 0.03));
      const u = (x - 1) % 7, v = (y - 1) % 7, edge = u === 0 || v === 0, d = Math.abs(u - 3.5) + Math.abs(v - 3.5);
      return scale(edge ? RS[1] : pick(RS, 0.78 - d * 0.075 + (u + v < 6 ? 0.14 : -0.06)), grain(r, 0.045));
    });
  });
  const OB: RGB[] = [[52, 52, 52], [70, 70, 70], [88, 88, 88], [106, 106, 106], [128, 128, 128]];
  const shell = (t: Tile, bands: boolean): void => {
    rubble(t, r, 0.62);
    if (bands) for (let x = 0; x < S; x++) { for (const [y, c] of [[0, OB[4]], [1, OB[3]], [2, OB[1]], [13, OB[4]], [14, OB[3]], [15, OB[1]]] as const) t.set(x, y, scale(c, grain(r, 0.04))); }
  };
  make('observer_side', (t) => {
    shell(t, false);
    // A lighter band at the end that watches, a strap at the other.
    for (let x = 0; x < S; x++) { t.set(x, 0, OB[4]); t.set(x, 1, scale(OB[3], grain(r, 0.04))); t.set(x, 2, scale(OB[3], grain(r, 0.04))); t.set(x, 3, OB[0]); t.set(x, 12, OB[0]); t.set(x, 13, scale(OB[2], grain(r, 0.04))); t.set(x, 14, scale(OB[2], grain(r, 0.04))); t.set(x, 15, OB[1]); }
  });
  make('observer_top', (t) => {
    shell(t, false);
    for (let i = 0; i < S; i++) { t.set(0, i, OB[3]); t.set(15, i, OB[1]); t.set(i, 0, OB[4]); t.set(i, 15, OB[1]); }
    // Which way the signal goes: from the eyes to the back.
    draw(t, ['...wwwwwwww...', '...wddddddw...', '....wddddw....', '.....wddw.....', '......ww......'], { w: [150, 150, 150], d: [44, 44, 44] }, 5, 1);
  });
  make('observer_front', (t) => {
    relief(t, r, 0, 0, 15, 15, OB[2], 0.3);
    relief(t, r, 2, 2, 13, 13, OB[1], 0.2, true);
    draw(t, ['.wkk....wkk.', '.kkk....kkk.', '.kkk....kkk.', '......w.....', '.....ddd....', '............', '..dddddddd..', '..kwkwkwkw..', '..kkkkkkkk..'], { w: [196, 196, 196], k: [22, 22, 22], d: OB[4] }, 3, 2);
  });
  for (const on of [false, true]) make(`observer_back${on ? '_on' : ''}`, (t) => {
    shell(t, true);
    relief(t, r, 4, 4, 11, 11, OB[2], 0.22);
    rect(t, r, 6, 6, 9, 9, on ? RED : DIM, 0.05);
    for (const [x, y] of [[6, 6], [7, 6], [6, 7]]) t.set(x, y, on ? [255, 176, 156] : [130, 30, 22]);
    if (on) for (let i = 5; i < 11; i++) for (const [x, y] of [[i, 5], [i, 10], [5, i], [10, i]]) t.set(x, y, mixc(OB[2], RED, 0.42));
  });

  // Straw, wound round and painted.
  const HAY: RGB[] = [[150, 122, 30], [178, 148, 42], [200, 172, 58], [220, 194, 84]];
  const rings = (x: number, y: number): RGB | null => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), k = Math.hypot(x - 7.5, y - 7.5) * 0.55 + d * 0.5; return k < 1.7 ? [214, 60, 52] : k < 3.7 ? [236, 224, 214] : k < 5.8 ? [206, 54, 48] : k < 7.3 ? [238, 228, 218] : null; };
  for (const top of [true, false]) make(top ? 'target_top' : 'target_side', (t) => {
    each(t, (x, y) => {
      const c = rings(x, y), straw = scale(pick(HAY, 0.5 + Math.sin(x * 2.3 + y * 0.6) * 0.3 + (r.next() - 0.5) * 0.3), grain(r, 0.04));
      if (!c || (!top && (y < 1 || y > 14))) return straw;
      return scale(r.next() < 0.1 ? mixc(c, straw, 0.4) : c, (x + y * 3) % 5 === 0 ? 0.92 : 1);
    });
  });

  // Daylight detector: a dark wooden box, glass over cells on top.
  const BOX: RGB[] = [[58, 40, 22], [78, 55, 31], [96, 69, 40], [116, 86, 52]];
  make('daylight_detector_side', (t) => {
    each(t, (x, y) => scale(y === 10 ? BOX[3] : y === 15 ? BOX[0] : pick(BOX, 0.5 + Math.sin(x * 0.9) * 0.2 + (r.next() - 0.5) * 0.35), grain(r, 0.03)));
    for (const x of [3, 8, 12]) for (let y = 11; y < 15; y++) t.set(x, y, BOX[0]);
  });
  for (const inverted of [false, true]) make(`daylight_detector_${inverted ? 'inverted_' : ''}top`, (t) => {
    const glass: RGB[] = inverted ? [[72, 84, 110], [92, 108, 138], [116, 134, 164], [156, 176, 202]] : [[150, 132, 104], [184, 168, 138], [206, 192, 164], [232, 222, 200]];
    each(t, (x, y) => {
      const e = Math.min(x, y, 15 - x, 15 - y);
      if (e === 0) return scale(x === 0 || y === 0 ? BOX[3] : BOX[1], grain(r, 0.04));
      const u = (x - 1) % 5, v = (y - 1) % 5;
      if (u === 4 || v === 4 || x === 14 || y === 14) return scale(BOX[inverted ? 0 : 2], grain(r, 0.03));
      return scale(glass[u === 0 && v === 0 ? 3 : u + v < 3 ? 2 : u + v < 5 ? 1 : 0], grain(r, 0.02));
    });
  });

  for (const on of [false, true]) make(`redstone_lamp${on ? '_on' : ''}`, (t) => {
    // Panes in a lattice over a lump of glowstone.
    const lead: RGB = on ? [150, 88, 38] : [46, 28, 18], n = smooth(r, 5, 5);
    each(t, (x, y) => {
      const e = Math.min(x, y, 15 - x, 15 - y);
      if (e === 0) return scale(on ? [122, 70, 32] : [62, 40, 26], (x === 0 || y === 0 ? 1.16 : 0.86) * grain(r, 0.03));
      const u = (x + y) % 5 === 0 || (x - y + 30) % 5 === 0;
      if (u) return scale(lead, grain(r, 0.05));
      const v = 0.5 + n(x, y) * 0.5, mid = 1 - Math.hypot(x - 7.5, y - 7.5) / 13;
      return on ? mixc(mixc([222, 142, 62], [255, 224, 150], v), [255, 250, 224], mid * 0.55) : mixc([92, 52, 28], [138, 86, 48], v * 0.8 + mid * 0.2);
    });
  });

  make('note_block', (t) => {
    const W: RGB[] = [[62, 40, 28], [84, 55, 38], [102, 68, 48], [122, 84, 60]];
    each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return scale(e === 0 ? (x === 0 || y === 0 ? W[3] : W[0]) : e === 1 ? W[1] : pick(W, 0.45 + Math.sin(y * 1.4 + Math.sin(x * 0.5)) * 0.24 + (r.next() - 0.5) * 0.25), grain(r, 0.03)); });
    // A note cut into the wood.
    draw(t, ['...kkkk.', '...khhk.', '...k..k.', '...k..k.', '...k..k.', '.kkk.kk.', '.kkkkkk.', '.hkk.hk.'], { k: [34, 20, 14], h: [140, 98, 70] }, 4, 4);
  });
}

function tnt(make: Make, r: Random): void {
  const CARD: RGB[] = [[130, 28, 18], [172, 42, 26], [204, 58, 36], [226, 82, 56]];
  make('tnt_side', (t) => {
    // Sticks side by side, a paper band round them.
    each(t, (x, y) => scale(CARD[[1, 3, 2, 0][x & 3]], (y === 0 ? 1.14 : y === 15 ? 0.78 : 1) * grain(r, 0.04)));
    for (let x = 0; x < S; x++) { t.set(x, 4, [150, 146, 142]); for (let y = 5; y < 11; y++) t.set(x, y, scale([224, 222, 218], ((x & 3) === 3 ? 0.88 : 1) * grain(r, 0.02))); t.set(x, 11, [122, 118, 114]); }
    draw(t, ['kkkk.k..k.kkkk', '.kk..kk.k..kk.', '.kk..kkkk..kk.', '.kk..k.kk..kk.', '.kk..k..k..kk.'], { k: [38, 34, 34] }, 5, 1);
  });
  const ends = (fuse: boolean) => (t: Tile): void => {
    each(t, (x, y) => {
      const u = x & 3, v = y & 3, corner = (u === 0 || u === 3) && (v === 0 || v === 3);
      return scale(corner ? [44, 14, 10] : fuse && (u === 1 || u === 2) && (v === 1 || v === 2) ? [196, 172, 140] : u === 0 || v === 0 ? CARD[3] : CARD[1], grain(r, 0.05));
    });
    if (fuse) for (let y = 1; y < 16; y += 4) for (let x = 1; x < 16; x += 4) { t.set(x, y, [70, 66, 62]); t.set(x + 1, y, scale([214, 196, 168], 0.96)); }
  };
  make('tnt_top', ends(true));
  make('tnt_bottom', ends(false));
}

// --- Pistons and what sticks ------------------------------------------------------------------------------

function pistons(make: Make, r: Random): void {
  make('piston_side', (t) => {
    rubble(t, r, 0.92);
    // The head: boards with an iron edge, and the seam to the body.
    for (let y = 0; y < 4; y++) for (let x = 0; x < S; x++) t.set(x, y, scale(y === 0 ? OAK[4] : y === 3 ? OAK[0] : (x + y * 5) % 8 === 0 ? OAK[1] : OAK[2], grain(r, 0.04)));
    for (let x = 0; x < S; x++) { t.set(x, 4, [66, 66, 68]); t.set(x, 15, [82, 82, 84]); }
    for (const x of [0, 15]) for (let y = 5; y < 15; y++) t.set(x, y, x ? [84, 84, 86] : [150, 150, 150]);
    for (const x of [3, 12]) for (let y = 5; y < 15; y++) { t.set(x, y, scale([150, 150, 154], grain(r, 0.04))); t.set(x + 1, y, [78, 78, 82]); }
    for (const [x, y] of [[3, 6], [12, 6], [3, 13], [12, 13]]) t.set(x, y, [196, 196, 200]);
  });
  make('piston_bottom', (t) => {
    rubble(t, r, 0.94);
    for (let i = 0; i < S; i++) { t.set(i, 0, [152, 152, 152]); t.set(0, i, [144, 144, 144]); t.set(i, 15, [72, 72, 74]); t.set(15, i, [80, 80, 82]); }
    for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) { t.set(x, y, [186, 186, 190]); t.set(x, y + 1, [70, 70, 74]); }
  });
  const head = (sticky: boolean) => (t: Tile): void => {
    boards(t, r);
    for (let i = 0; i < S; i++) { t.set(i, 0, OAK[4]); t.set(0, i, OAK[3]); t.set(i, 15, OAK[0]); t.set(15, i, OAK[0]); }
    for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) t.set(x, y, [150, 150, 154]);
    if (sticky) {
      const n = smooth(r, 6, 6);
      each(t, (x, y) => {
        const d = Math.hypot(x - 7.5, (y - 7.5) * 1.04) + n(x, y) * 1.3;
        return d > 6 ? null : d > 5.1 ? [70, 122, 60] : scale(d < 2 && x < 8 && y < 8 ? [176, 230, 150] : n(x, y) > 0.24 ? [146, 206, 124] : [116, 180, 98], grain(r, 0.03));
      });
      for (const [x, y] of [[5, 5], [6, 5], [5, 6], [10, 9]]) t.set(x, y, [206, 244, 186]);
    }
  };
  make('piston_top', head(false));
  make('piston_top_sticky', head(true));
  make('piston_inner', (t) => {
    rubble(t, r, 0.86);
    for (let i = 0; i < S; i++) { t.set(i, 0, [146, 146, 146]); t.set(0, i, [138, 138, 138]); t.set(i, 15, [70, 70, 72]); t.set(15, i, [76, 76, 78]); }
    relief(t, r, 4, 4, 11, 11, [96, 96, 98], 0.3);
    rect(t, r, 6, 6, 9, 9, SOOT, 0.1);
  });
  make('piston_arm', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 6; x < 10; x++) t.set(x, y, scale(OAK[[4, 3, 2, 1][x - 6]], ((y * 5 + x) % 7 === 0 ? 0.86 : 1) * grain(r, 0.03)));
  });

  const glob = (t: Tile, r: Random, tones: RGB[], rim: RGB, alpha: number): void => {
    const n = smooth(r, 4, 4), m = smooth(r, 8, 8);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const e = Math.min(x, y, 15 - x, 15 - y), c = e === 0 ? rim : pick(tones, 0.5 + n(x, y) * 0.32 + m(x, y) * 0.16);
      t.set(x, y, scale(c, grain(r, 0.02)), e === 0 ? Math.min(250, alpha + 36) : alpha);
    }
  };
  make('slime_block', (t) => {
    glob(t, r, [[98, 170, 84], [112, 186, 96], [126, 200, 110], [146, 214, 130]], [82, 148, 70], 178);
    for (const [x, y] of [[2, 2], [3, 2], [2, 3], [12, 12]]) t.set(x, y, [196, 240, 182], 210);
  });
  const HONEY: RGB[] = [[226, 128, 14], [240, 150, 28], [250, 172, 46], [255, 196, 78]];
  make('honey_block_top', (t) => { glob(t, r, HONEY, [214, 118, 12], 214); for (const [x, y] of [[3, 3], [4, 3], [3, 4], [11, 10], [12, 11]]) t.set(x, y, [255, 226, 140], 230); });
  make('honey_block_side', (t) => {
    // It runs down in drops.
    glob(t, r, HONEY, [214, 118, 12], 208);
    [6, 7, 5, 4, 6, 9, 10, 8, 5, 4, 7, 8, 6, 5, 6, 7].forEach((h, x) => { for (let y = 0; y <= h; y++) t.set(x, y, scale(y === h ? [206, 108, 8] : y === 0 ? [255, 214, 110] : [252, 184, 56], grain(r, 0.02)), 236); });
  });
  make('honey_block_bottom', (t) => glob(t, r, HONEY.map((c) => scale(c, 0.86)), [190, 100, 8], 230));
}

// --- Machines that hold things, iron doors ---------------------------------------------------------------------

function machines(make: Make, r: Random): void {
  const face = (t: Tile, mouth: string[], y0: number): void => {
    block(t, r);
    for (const x of [4, 10]) { rect(t, r, x, 4, x + 1, 5, SOOT, 0.1); t.set(x, 3, STONE[0]); t.set(x + 1, 3, STONE[0]); t.set(x, 6, STONE[4]); t.set(x + 1, 6, STONE[4]); }
    draw(t, mouth, { k: SOOT, g: [52, 52, 54], h: [164, 164, 164], d: [80, 80, 82] }, y0, 0);
  };
  // One pouts, the other grins.
  make('dispenser_front', (t) => face(t, ['.....dddddd.....', '....dkkkkkkd....', '....dkggggkd....', '....dkkkkkkd....', '....dkkkkkkd....', '.....hhhhhh.....'], 8));
  make('dropper_front', (t) => face(t, ['...dd......dd...', '...dkkddddkkd...', '....dkkkkkkd....', '.....dkkkkd.....', '......hhhh......'], 8));
  const port = (rows: string[]) => (t: Tile): void => { block(t, r); draw(t, rows, { k: SOOT, g: [52, 52, 54], h: [164, 164, 164], d: [80, 80, 82] }, 4, 0); };
  make('dispenser_front_vertical', port(['.....dddddd.....', '....dkkkkkkd....', '....dkkggkkd....', '....dkgkkgkh....', '....dkgkkgkh....', '....dkkggkkh....', '....dkkkkkkh....', '.....hhhhhh.....']));
  make('dropper_front_vertical', port(['................', '.....dddddd.....', '....dkkkkkkh....', '....dkkkkkkh....', '....dkkkkkkh....', '....dkkkkkkh....', '.....hhhhhh.....', '................']));

  const plate = (c: RGB): Field => { const n = smooth(r, 5, 5); return (x, y) => c[0] * (1 + n(x, y) * 0.06); };
  make('hopper_outside', (t) => { const f = plate([72, 72, 75]); each(t, (x, y) => { const v = f(x, y) * grain(r, 0.03); return scale([v, v, v * 1.04], (y === 0 || x === 0 ? 1.28 : y === 15 || x === 15 ? 0.72 : y === 6 ? 0.8 : 1)); }); });
  make('hopper_inside', (t) => { const f = plate([44, 44, 47]); each(t, (x, y) => { const v = f(x, y) * grain(r, 0.03), e = Math.min(x, y, 15 - x, 15 - y); return scale([v, v, v * 1.05], e < 3 ? 0.78 : (x + y) % 9 === 0 ? 1.12 : 1); }); });
  make('hopper_top', (t) => { const f = plate([84, 84, 88]); each(t, (x, y) => { const v = f(x, y) * grain(r, 0.03); return scale([v, v, v * 1.04], x === 0 || y === 0 ? 1.24 : x === 15 || y === 15 ? 0.78 : 1); }); });

  // Iron doors: two plates riveted together, barred windows above.
  const PLATE: RGB[] = [[128, 128, 132], [170, 170, 174], [196, 196, 200], [216, 216, 219], [236, 236, 239]];
  const door = (x: number, y: number): RGB | null => {
    const edge = x === 0 || x === 15 || y === 0 || y === 31;
    if (y >= 3 && y <= 12 && ((x >= 3 && x <= 6) || (x >= 9 && x <= 12))) {
      const u = (x - 3) % 6;
      if (y === 3 || y === 12 || u === 0) return PLATE[0];
      return y % 3 === 0 ? PLATE[1] : null;
    }
    if (edge) return x === 0 || y === 0 ? PLATE[4] : PLATE[0];
    if (y === 15 || y === 16) return y === 15 ? PLATE[0] : PLATE[4];
    if (y > 18 && y < 29 && x > 2 && x < 13) return x === 3 || y === 19 ? PLATE[1] : x === 12 || y === 28 ? PLATE[4] : PLATE[2];
    if ((x === 1 || x === 14) && (y === 2 || y === 13 || y === 18 || y === 29)) return PLATE[0];
    return PLATE[3];
  };
  const half = (y0: number) => (t: Tile): void => {
    clear(t);
    each(t, (x, y) => { const c = door(x, y + y0); return c && scale(c, grain(r, 0.015)); });
    if (y0) { t.set(12, 1, [70, 70, 74]); t.set(13, 1, [70, 70, 74]); t.set(12, 2, [110, 110, 114]); }
  };
  make('iron_door_top', half(0));
  make('iron_door_bottom', half(16));
  make('iron_door', (t) => { clear(t); for (let y = 0; y < S; y++) for (let x = 0; x < 8; x++) { const c = door(Math.min(15, x * 2 + (x > 3 ? 1 : 0)), y * 2); if (c) t.set(x + 4, y, c); } });
  make('iron_trapdoor', (t) => {
    clear(t);
    each(t, (x, y) => {
      const e = Math.min(x, y, 15 - x, 15 - y), u = Math.min(Math.abs(x - 7.5), 9), v = Math.abs(y - 7.5);
      if (e >= 3 && u > 1 && v > 1 && u < 4.6 && v < 4.6) return null; // four panes let light through
      if (e === 0) return scale(x === 0 || y === 0 ? PLATE[4] : PLATE[0], grain(r, 0.02));
      if ((x === 2 || x === 13) && (y === 2 || y === 13)) return PLATE[0];
      return scale(e === 2 ? PLATE[1] : PLATE[3], grain(r, 0.02));
    });
  });
  // The latch of a trapped chest sits in a red ring.
  make('chest_lock_trapped', (t) => {
    each(t, (x, y) => scale(y <= 5 ? [226, 226, 222] : y >= 8 ? [122, 122, 124] : [176, 176, 176], x === 7 ? 1.06 : 0.92));
    for (let y = 5; y < 10; y++) { t.set(6, y, [170, 34, 24]); t.set(9, y, [140, 24, 16]); }
    for (let x = 6; x < 10; x++) { t.set(x, 5, [206, 48, 34]); t.set(x, 9, [120, 20, 14]); }
    t.set(7, 7, [54, 54, 58]); t.set(8, 7, [54, 54, 58]);
  });
  make('tripwire_hook_metal', (t) => each(t, (x, y) => scale([156, 158, 166], ((x + y) % 4 === 0 ? 1.12 : 0.96) * grain(r, 0.04))));
  make('tripwire', (t) => each(t, (x) => scale([226, 226, 226], (x % 3 === 0 ? 0.82 : 1) * grain(r, 0.05))));
}

// --- Rails ------------------------------------------------------------------------------------------------------

function rails(make: Make, r: Random): void {
  const WOOD: RGB[] = [[70, 50, 28], [102, 76, 44], [124, 94, 56], [146, 114, 70]];
  const tie = (t: Tile, y: number, x0 = 0, x1 = 15): void => { for (let x = x0; x <= x1; x++) { t.set(x, y, scale(x === x0 ? WOOD[1] : WOOD[3], ((x * 3 + y) % 7 === 0 ? 0.88 : 1) * grain(r, 0.04))); t.set(x, y + 1, scale(x === x1 ? WOOD[0] : WOOD[1], grain(r, 0.04))); } };
  const bar = (t: Tile, x: number, tones: [RGB, RGB]): void => { for (let y = 0; y < S; y++) { t.set(x, y, scale(tones[0], grain(r, 0.03))); t.set(x + 1, y, scale(tones[1], grain(r, 0.03))); } };
  const IRONS: [RGB, RGB] = [[206, 206, 210], [128, 128, 134]], GOLDS: [RGB, RGB] = [[252, 214, 84], [186, 128, 28]];
  make('rail', (t) => { clear(t); for (const y of [1, 5, 9, 13]) tie(t, y); bar(t, 2, IRONS); bar(t, 12, IRONS); });
  make('rail_corner', (t) => {
    // From the south to the east: everything turns about the corner between them.
    clear(t);
    each(t, (x, y) => {
      const dx = 15.5 - x, dy = 15.5 - y, d = Math.hypot(dx, dy) + 0.5, a = Math.atan2(dy, dx) / (Math.PI / 2);
      const line = (at: number): RGB | null => (d >= at && d < at + 1 ? IRONS[0] : d >= at - 1 && d < at ? IRONS[1] : null);
      const metal = line(13) ?? line(3);
      if (metal) return scale(metal, grain(r, 0.03));
      const k = (a * 4) % 1, board = d < 16 && d > 0.8 && k > 0.28 && k < 0.28 + Math.min(0.62, 3.4 / d);
      return board ? scale(k < 0.28 + 1.3 / d ? WOOD[3] : WOOD[1], grain(r, 0.05)) : null;
    });
  });
  for (const on of [false, true]) {
    const end = on ? '_on' : '';
    make(`powered_rail${end}`, (t) => {
      clear(t);
      for (const y of [1, 5, 9, 13]) tie(t, y);
      bar(t, 2, GOLDS); bar(t, 12, GOLDS);
      for (let y = 0; y < S; y++) { t.set(7, y, scale(on ? (y % 4 === 1 ? [255, 150, 120] : [238, 34, 16]) : y % 4 === 1 ? [118, 26, 20] : DIM, grain(r, 0.04))); t.set(8, y, scale(on ? [190, 16, 6] : [66, 9, 6], grain(r, 0.04))); }
    });
    make(`detector_rail${end}`, (t) => {
      clear(t);
      for (const y of [1, 13]) tie(t, y);
      bar(t, 2, IRONS); bar(t, 12, IRONS);
      relief(t, r, 5, 4, 10, 11, [142, 142, 144], 0.24, on);
      rect(t, r, 7, 6, 8, 9, on ? RED : DIM, 0.05); t.set(7, 6, on ? [255, 170, 150] : [126, 30, 24]);
      for (const y of [6, 9]) { t.set(4, y, STEEL); t.set(11, y, STEEL); }
    });
    make(`activator_rail${end}`, (t) => {
      clear(t);
      for (const y of [1, 5, 9, 13]) { tie(t, y); for (const x of [5, 10]) t.set(x, y, STEEL); }
      bar(t, 2, IRONS); bar(t, 12, IRONS);
      const hot = on ? HOT : [126, 30, 24] as RGB, body = on ? RED : DIM;
      for (const y0 of [0, 8]) draw(t, ['.hb.', 'hbbd', '.bd.', '.wv.', '.wv.', '.wv.', '.wv.', '.wv.'], { h: hot, b: body, d: scale(body, 0.7), w: [138, 104, 58], v: [100, 76, 42] }, y0, 6);
    });
  }
}

// --- Command blocks -------------------------------------------------------------------------------------------------

function commands(make: Make, r: Random): void {
  const kinds: [string, RGB, RGB][] = [['command_block', [176, 128, 96], [222, 164, 110]], ['repeating_command_block', [126, 108, 176], [166, 142, 226]], ['chain_command_block', [116, 160, 146], [150, 204, 184]]];
  for (const [name, c, light] of kinds) for (const side of ['front', 'back', 'side', 'conditional'] as const) {
    const seed = r.nextInt(1 << 30);
    for (let f = 0; f < 4; f++) make(`${name}_${side}_${f}`, (t) => {
      const q = new Random(seed), n = smooth(q, 5, 5);
      each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return scale(e === 0 ? (x === 0 || y === 0 ? light : scale(c, 0.6)) : e === 1 ? scale(c, 0.82) : scale(c, 1 + n(x, y) * 0.07), grain(q, 0.02)); });
      if (side === 'front') {
        // A lens it speaks through.
        relief(t, q, 3, 3, 12, 12, scale(c, 0.66), 0.3, true);
        relief(t, q, 5, 5, 10, 10, [232, 232, 236], 0.16);
        const k = [1, 0.86, 0.7, 0.86][f];
        rect(t, q, 6, 6, 9, 9, scale([210, 224, 236], k), 0.02);
        t.set(6, 6, [255, 255, 255]);
      } else {
        // Rows of little lights that run on, whatever it is doing.
        relief(t, q, 3, 3, 12, 12, scale(c, 0.5), 0.25, true);
        const lamps: RGB[] = [[206, 206, 210], [236, 84, 60], [96, 214, 110], [92, 160, 240], [246, 206, 84]];
        for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const h = (u * 7 + v * 13 + seed) % 11; t.set(4 + u * 2 + (v & 1), 4 + v * 2 + (v > 1 ? 1 : 0), h < 4 ? scale(lamps[(h + f) % 5], 0.95) : (h + f) % 4 === 0 ? [226, 226, 230] : scale(c, 0.34)); }
        if (side !== 'back') {
          // Up is where it goes on to; one that waits for the block behind it has a broken arrow.
          const k: RGB = [40, 34, 34], up = side === 'side' ? ['.......kk.......', '......kwwk......', '.....kwwwwk.....', '....kkkkkkkk....'] : ['....kk....kk....', '...kwwk..kwwk...', '..kwwwwkkwwwwk..', '..kkkkk..kkkkk..'];
          draw(t, up, { k, w: light }, 0, 0);
          draw(t, side === 'side' ? ['......kwwk......', '......kkkk......'] : ['.....kwkkwk.....', '.....kkkkkk.....'], { k, w: light }, 14, 0);
        }
      }
    });
  }
}

// --- What is held in the hand --------------------------------------------------------------------------------------------

function items(make: Make, r: Random): void {
  const P: Record<string, RGB> = {
    s: [172, 172, 174], S: [136, 136, 138], d: [104, 104, 107], k: [60, 60, 63], K: [34, 34, 37], w: [138, 104, 58], W: [100, 76, 42], r: [236, 36, 18], R: [150, 20, 12], h: [255, 150, 124], H: [226, 226, 230],
    i: [198, 198, 203], I: [150, 150, 156], j: [108, 108, 115], J: [74, 74, 80], o: [178, 128, 60], O: [130, 88, 38], q: [88, 58, 26], g: [250, 208, 90], t: [214, 60, 40], T: [160, 36, 24], x: [232, 230, 226], c: [196, 140, 100], C: [132, 92, 64], f: [255, 172, 52], F: [255, 236, 150], n: [66, 66, 70], N: [46, 46, 50],
  };
  const icon = (name: string, rows: string[]): void => make(name, (t) => { clear(t); draw(t, rows, P, 0, 0, r); });
  icon('lever_item', ['................', '..........wW....', '.........wwW....', '.........wW.....', '........wwW.....', '........wW......', '.......wwW......', '.......wW.......', '......wwW.......', '......wW........', '...ssSswSSsS....', '..ssSssSsSSSd...', '..sSddSsSddSd...', '..SddSSdSSddk...', '...dkkdddkkk....', '................']);
  icon('repeater_item', ['................', '................', '................', '.......hr.......', '.......rR...hr..', '.......wW...rR..', '.......wW...wW..', '.....sswWsssswWs', '...ssssSrRrRsSss', '.ssssrRrRsssssss', 'HssssssssssssssS', 'dHssssssssssssSd', '.dHssssssssssSd.', '..kddddddddddk..', '................', '................']);
  icon('comparator_item', ['................', '................', '...hr.....hr....', '...rR.....rR....', '...wW.....wW....', '...wW..hr.wW....', '..swWssrRswWs...', '.ssssRsssRsssss.', 'sssssRrRrRssssss', 'HsssssssssssssSS', 'dHsssssssssssSSd', '.dHssssssssssSd.', '..kddddddddddk..', '................', '................', '................']);
  icon('hopper_item', ['................', '................', '.jIIIIIIIIIIIIj.', 'jNNNNNNNNNNNNNNj', 'jnNNNNNNNNNNNNnJ', 'jnnnnnnnnnnnnnnJ', 'JjnnnnnnnnnnnnJJ', '.JJnnnnnnnnnnJJ.', '...jnnnnnnnnJ...', '...jnnnnnnnnJ...', '...JnnnnnnnnJ...', '....JJnnnnJJ....', '......jnnJ......', '......jnnJ......', '......JJJJ......', '................']);
  // Minecarts: the same tub, with something in it.
  const tub = ['................', '................', '................', '................', '................', '.H..........HH..', 'iiI........IiiI.', 'jIiiIIIIIIiiIIj.', 'jIIIIIIIIIIIIIj.', 'JjIIIIIIIIIIIjJ.', '.JjIIIIIIIIIjJ..', '.JjjjjjjjjjjjJ..', '..JJJJJJJJJJJ...', '...KK.....KK....', '................', '................'];
  const load = (top: string[]): string[] => tub.map((row, y) => [...row].map((k, x) => { const c = top[y]?.[x]; return c && c !== '.' ? c : k; }).join(''));
  icon('minecart', load(['', '', '', '', '', '', '...NNNNNNNN.....', '....NNNNNN......']));
  icon('chest_minecart', load(['', '', '...qqqqqqqq.....', '..qooooooooq....', '..qooooooooq....', '..qqqqHHqqqq....', '...oooSSooo.....', '...OOOOOOOO.....']));
  icon('furnace_minecart', load(['', '', '...sssssssS.....', '..sSSSSSSSSd....', '..sSkkkkkkSd....', '..sSKfFFfKSd....', '...SffFFffd.....', '...ddddddd......']));
  icon('tnt_minecart', load(['', '.......kk.......', '...tTttTtTt.....', '..tTttTtTttT....', '..xxxxxxxxxx....', '..xKKxKxKKxx....', '...tTttTtTt.....', '...TTTTTTTT.....']));
  icon('hopper_minecart', load(['', '', '..jIIIIIIIIj....', '..jNNNNNNNNJ....', '..jnnnnnnnnJ....', '...JnnnnnnJ.....', '....JnnnnJ......', '.....JJJJ.......']));
  icon('command_block_minecart', load(['', '', '...cccccccC.....', '..cCCCCCCCCq....', '..cCxrCxgCCq....', '..cCgCxCrxCq....', '...CCCCCCCq.....', '...qqqqqqq......']));
}

export function paintRedstone(make: Make): void {
  const r = new Random(0x9ed57);
  dust(make, r); cubes(make, r); tnt(make, r); pistons(make, r); machines(make, r); rails(make, r); commands(make, r); items(make, r);
}
void IRON; void DARK;
