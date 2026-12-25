import { Random } from '../world/gen/random';
import { NEW_TERRACOTTA } from '../world/structureBlocks';
import { mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';
import { brickwork, cells, dressed, each, grain, pick, smooth, wrap, type Field } from './netherTiles';

/** Stage 10 textures: what villages, temples, monuments, ancient cities and trial chambers are built of. */

const S = 16;
const clear = (t: Tile): void => { t.data.fill(0); };
/** A picture in letters, over what is there already. */
const over = (t: Tile, rows: string[], colours: Record<string, RGB>, x0 = 0, y0 = 0): void => rows.forEach((row, y) => [...row].forEach((k, x) => { if (colours[k]) t.set(x0 + x, y0 + y, colours[k]); }));
const hole = (t: Tile, x: number, y: number): void => t.set(x, y, [0, 0, 0], 0);
/** A field of tones with a little light on its bumps. */
function rough(t: Tile, r: Random, tones: RGB[], a: number, b: number, relief = 0.4): void {
  const p = smooth(r, a, a), q = smooth(r, b, b), h: Field = (x, y) => p(x, y) * 0.5 + q(x, y) * 0.5;
  each(t, (x, y) => scale(pick(tones, 0.5 + h(x, y) * 0.4 + (h(x, y) - h(wrap(x - 1), wrap(y - 1))) * relief), grain(r, 0.025)));
}

// --- Sandstone, terracotta and mud -----------------------------------------------------------
const SANDS: Record<string, RGB[]> = {
  sandstone: [[176, 158, 112], [198, 180, 132], [216, 202, 154], [226, 214, 170], [236, 227, 190]],
  red_sandstone: [[142, 72, 22], [162, 84, 28], [182, 97, 32], [194, 108, 42], [208, 124, 56]],
};
function cutStone(t: Tile, r: Random, tones: RGB[], chiseled: boolean): void {
  const n = smooth(r, 8, 3);
  each(t, (x, y) => {
    if (y === 0 || x === 0) return scale(tones[4], grain(r, 0.02));
    if (y === 15 || x === 15) return scale(tones[0], grain(r, 0.02));
    return scale(pick(tones.slice(1, 4), 0.5 + n(x, y) * 0.3), grain(r, 0.02));
  });
  if (!chiseled) return;
  const rows = ['................', '................', '.dddddddddddddd.', '.hhhhhhhhhhhhhh.', '................', '..dd..dddd..dd..', '.d..d.d..d.d..d.', '.d.dd.d..d.dd.d.', '.d....dddd....d.', '..d...h..h...d..', '...ddddhhdddd...', '................', '.dddddddddddddd.', '.hhhhhhhhhhhhhh.'];
  over(t, rows, { d: tones[0], h: tones[4] });
}
const CLAYS: Record<(typeof NEW_TERRACOTTA)[number], RGB> = { magenta: [149, 88, 108], light_blue: [113, 108, 137], lime: [103, 117, 52], pink: [161, 78, 78], gray: [57, 42, 35], cyan: [86, 91, 91], purple: [118, 70, 86], blue: [74, 59, 91], green: [76, 83, 42], black: [37, 22, 16] };
const MUD: RGB[] = [[108, 78, 58], [124, 92, 68], [138, 104, 78], [152, 116, 88], [166, 130, 100]];

// --- The sea ------------------------------------------------------------------------------------
const PRISM: RGB[] = [[62, 116, 108], [82, 142, 130], [102, 164, 148], [126, 184, 166], [152, 204, 186]];
function prismarine(t: Tile, frame: number): void {
  // Its colour drifts between green, blue and violet.
  const q = new Random(0x9715), at = cells([[3, 2], [9, 3], [14, 5], [5, 8], [11, 9], [2, 13], [8, 14], [14, 13]]), n = smooth(q, 6, 6), tint: RGB = ([[1, 1, 1], [0.95, 1, 1.12], [1.08, 0.94, 1.18], [0.97, 1.02, 1.06]] as RGB[])[frame];
  each(t, (x, y) => { const c = at(x, y), v = c.edge < 0.9 ? 0 : 0.8 - c.near * 0.07 + n(x, y) * 0.15 - (c.who % 3) * 0.12, p = scale(pick(PRISM, v), grain(q, 0.03)); return [p[0] * tint[0], p[1] * tint[1], p[2] * tint[2]]; });
}
function seaLantern(t: Tile, frame: number): void {
  const q = new Random(0x5ea1), n = smooth(q, 5, 5);
  each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y), wave = Math.sin((x + y) * 0.7 + frame * 1.26) * 0.08;
    if (e === 0) return (x + y) & 3 ? [146, 184, 176] : [112, 158, 152];
    if (e === 1 && (x === y || x === 15 - y)) return [120, 166, 160];
    const v = 0.72 + n(x, y) * 0.14 + wave + (e > 4 ? 0.12 : 0);
    return pick([[150, 194, 188], [172, 206, 198], [196, 220, 210], [216, 233, 224], [236, 246, 240]], v);
  });
}
function sponge(t: Tile, r: Random, wet: boolean): void {
  const tones: RGB[] = wet ? [[118, 116, 44], [142, 142, 58], [160, 160, 66], [178, 178, 78]] : [[158, 146, 44], [186, 178, 62], [204, 198, 76], [220, 216, 98]];
  rough(t, r, tones, 6, 9, 0.5);
  for (const [x, y, w] of [[2, 2, 2], [8, 1, 1], [12, 3, 2], [5, 6, 2], [10, 7, 1], [14, 8, 1], [1, 9, 1], [7, 11, 2], [12, 12, 2], [3, 13, 1], [10, 14, 1]])
    for (let a = 0; a < w; a++) for (let b = 0; b < w; b++) t.set(wrap(x + a), wrap(y + b), scale(tones[0], a + b ? 0.62 : 0.5));
}
function iceBlock(t: Tile, r: Random, tones: RGB[]): void {
  rough(t, r, tones, 3, 6, 0.3);
  for (const [x, y, dx, dy, n] of [[2, 4, 1, 1, 5], [11, 2, -1, 1, 4], [13, 9, -1, 1, 5], [4, 12, 1, -1, 3]]) for (let i = 0; i < n; i++) t.set(wrap(x + dx * i), wrap(y + dy * i), tones[tones.length - 1]);
}
/** A block of stones cut to shine: facets round a bright middle. */
function gem(t: Tile, r: Random, c: RGB): void {
  const tones = [scale(c, 0.55), scale(c, 0.78), c, mixc(c, [255, 255, 255], 0.3), mixc(c, [255, 255, 255], 0.62)];
  each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y);
    if (e === 0) return x === 0 || y === 0 ? tones[3] : tones[0];
    const u = x & 7, v = y & 7, q = (x >> 3) + (y >> 3);
    return scale(tones[u + v < 5 ? 4 : u > v ? 2 : u + v < 9 + q ? 3 : 1], grain(r, 0.03));
  });
}

// --- Copper --------------------------------------------------------------------------------------
const COPPERS: Record<string, RGB> = { '': [192, 107, 80], exposed_: [161, 125, 103], weathered_: [108, 153, 110], oxidized_: [82, 162, 132] };
function copper(make: Make, r: Random, stage: string, c: RGB): void {
  const old = stage === '' ? 0 : stage === 'exposed_' ? 1 : stage === 'weathered_' ? 2 : 3, tones = [scale(c, 0.62), scale(c, 0.8), scale(c, 0.93), c, scale(c, 1.12), scale(c, 1.26)], blot: RGB = old === 1 ? [118, 146, 118] : old === 2 ? [150, 126, 92] : c;
  const sheet = (t: Tile, seed: number) => {
    const q = new Random(seed), n = smooth(q, 4, 4), m = smooth(q, 7, 7);
    each(t, (x, y) => { const v = n(x, y) * 0.5 + m(x, y) * 0.5; return scale(mixc(pick(tones.slice(1, 5), 0.55 + v * 0.35), blot, (old === 1 || old === 2) && v > 0.24 ? 0.5 : 0), grain(q, 0.025)); });
  };
  const rim = (t: Tile, x0: number, y0: number, x1: number, y1: number, up = 5, down = 0) => { for (let x = x0; x <= x1; x++) { t.set(x, y0, tones[up]); t.set(x, y1, tones[down]); } for (let y = y0; y <= y1; y++) { t.set(x0, y, tones[up]); t.set(x1, y, tones[down]); } };
  make(stage ? `${stage}copper` : 'copper_block', (t) => { sheet(t, 0xc099); rim(t, 0, 0, 15, 15); });
  make(`${stage}cut_copper`, (t) => { sheet(t, 0xc09a); for (const [x, y] of [[0, 0], [8, 0], [0, 8], [8, 8]]) rim(t, x, y, x + 7, y + 7); });
  make(`${stage}chiseled_copper`, (t) => { sheet(t, 0xc09b); rim(t, 0, 0, 15, 15); rim(t, 2, 2, 13, 13, 0, 5); rim(t, 4, 4, 11, 11); rim(t, 6, 6, 9, 9, 0, 5); });
  make(`${stage}copper_grate`, (t) => {
    sheet(t, 0xc09c);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x & 3, v = y & 3; if ((u === 1 || u === 2) && (v === 1 || v === 2)) hole(t, x, y); else if (u === 0 || v === 0) t.set(x, y, scale(t.get(x, y), 1.12)); else t.set(x, y, scale(t.get(x, y), 0.8)); }
  });
  for (const lit of [false, true]) for (const powered of [false, true]) make(`${stage}copper_bulb${lit ? '_lit' : ''}${powered ? '_powered' : ''}`, (t) => {
    sheet(t, 0xc09d); rim(t, 0, 0, 15, 15);
    const glow = [1, 0.86, 0.7, 0.55][old];
    for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), bar = x === 5 || x === 10 || y === 5 || y === 10;
      if (d > 4) t.set(x, y, tones[0]); else t.set(x, y, bar ? scale(tones[1], lit ? 1.25 : 0.8) : lit ? mixc([255, 190, 90], [255, 246, 200], (d < 2 ? 1 : 0.4) * glow) : scale([110, 66, 44], 0.7 + (4 - d) * 0.08));
    }
    if (powered) for (const [x, y] of [[7, 1], [8, 1], [7, 14], [8, 14]]) t.set(x, y, [255, 60, 40]);
  });
  const doorHalf = (upper: boolean) => (t: Tile) => {
    sheet(t, upper ? 0xc09e : 0xc09f); rim(t, 0, upper ? 0 : -1, 15, upper ? 16 : 15);
    if (upper) for (const x0 of [3, 9]) { rim(t, x0 - 1, 2, x0 + 4, 9, 0, 5); for (let y = 3; y < 9; y++) for (let x = x0; x < x0 + 4; x++) if ((y - 3) % 3 !== 2) hole(t, x, y); else t.set(x, y, tones[1]); }
    rim(t, 2, upper ? 12 : 1, 13, upper ? 17 : 5, 0, 5); if (!upper) { rim(t, 2, 7, 13, 13, 0, 5); t.set(13, 0, [70, 52, 44]); t.set(13, 1, [70, 52, 44]); } else t.set(13, 15, [70, 52, 44]);
  };
  make(`${stage}copper_door_top`, doorHalf(true));
  make(`${stage}copper_door_bottom`, doorHalf(false));
  make(`${stage}copper_door`, (t) => { clear(t); for (let y = 0; y < 16; y++) for (let x = 4; x < 12; x++) { const e = x === 4 || y === 0, d = x === 11 || y === 15, win = y > 1 && y < 6 && (x === 6 || x === 9); t.set(x, y, win ? [58, 42, 36] : e ? tones[5] : d ? tones[0] : y === 8 || y === 12 ? tones[1] : scale(tones[3], grain(r, 0.05))); } });
  make(`${stage}copper_trapdoor`, (t) => { sheet(t, 0xc0a0); rim(t, 0, 0, 15, 15); for (const [x, y] of [[3, 3], [9, 3], [3, 9], [9, 9]]) { rim(t, x - 1, y - 1, x + 4, y + 4, 0, 5); for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if ((a + b) & 1 || a === b) hole(t, x + a, y + b); else t.set(x + a, y + b, tones[2]); } });
}

// --- The deep dark --------------------------------------------------------------------------------
const NIGHT: RGB[] = [[7, 16, 22], [10, 24, 32], [13, 32, 42], [16, 44, 56]], SPECK: RGB[] = [[18, 84, 94], [32, 142, 148], [92, 216, 210]];
function sculk(t: Tile, frame: number): void {
  const q = new Random(0x5c01), n = smooth(q, 5, 5), m = smooth(q, 8, 8);
  each(t, (x, y) => scale(pick(NIGHT, 0.45 + n(x, y) * 0.35 + m(x, y) * 0.35), grain(q, 0.06)));
  [[2, 3], [7, 1], [12, 4], [5, 7], [10, 9], [14, 12], [3, 12], [8, 14], [13, 1], [1, 8]].forEach(([x, y], i) => { const v = (i * 5 + frame) % 6; t.set(x, y, SPECK[v < 3 ? v : 5 - v]); if (v === 2) t.set(wrap(x + 1), y, SPECK[0]); });
}
const BONE: RGB[] = [[150, 146, 122], [186, 182, 156], [212, 208, 184], [230, 228, 208]];
const SLATE: RGB[] = [[45, 45, 49], [58, 58, 62], [71, 71, 75], [84, 84, 88], [99, 99, 104]];

// --- Trial chambers ----------------------------------------------------------------------------------
const CAGE: RGB[] = [[28, 40, 50], [42, 58, 70], [60, 80, 92], [86, 108, 118], [120, 142, 150]];
function trials(make: Make, r: Random): void {
  for (const o of [false, true]) {
    const e = o ? '_ominous' : '', hot: RGB = o ? [58, 226, 236] : [255, 168, 64], core: RGB = o ? [206, 255, 255] : [255, 236, 160];
    const cage = (t: Tile, on: boolean, y0 = 5) => {
      dressed(t, r, CAGE);
      for (let y = y0; y < 15; y++) for (let x = 1; x < 15; x++) {
        const bar = (x - 1) % 4 === 3 || (y - y0) % 4 === 3;
        if (bar) t.set(x, y, on ? mixc(CAGE[2], hot, 0.35) : CAGE[2]); else hole(t, x, y);
      }
    };
    for (const on of [false, true]) {
      make(`trial_spawner_side_${on ? 'active' : 'inactive'}${e}`, (t) => { cage(t, on); over(t, ['.gg..gggg..gg.', '.gc..gccg..cg.'], { g: on ? hot : CAGE[0], c: on ? core : CAGE[1] }, 1, 2); });
      make(`trial_spawner_top_${on ? 'active' : 'inactive'}${e}`, (t) => { cage(t, on, 1); });
      make(`vault_side_${on ? 'on' : 'off'}${e}`, (t) => { cage(t, on, 6); for (let x = 2; x < 14; x += 3) { t.set(x, 2, CAGE[4]); t.set(x + 1, 2, CAGE[0]); } over(t, ['ghhg'], { g: on ? hot : CAGE[0], h: on ? core : CAGE[1] }, 6, 4); });
    }
    make(`trial_spawner_top_ejecting${e}`, (t) => { cage(t, true, 1); for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); if (d > 3) t.set(x, y, hot); else hole(t, x, y); } });
    for (const mode of ['on', 'off', 'ejecting'] as const) make(`vault_front_${mode}${e}`, (t) => {
      const on = mode !== 'off'; cage(t, on, 6);
      // A door with a keyhole in it.
      for (let y = 5; y < 15; y++) for (let x = 4; x < 12; x++) { const rim = x === 4 || x === 11 || y === 5 || y === 14; if (mode === 'ejecting' && !rim) { hole(t, x, y); continue; } t.set(x, y, rim ? CAGE[4] : scale(CAGE[3], grain(r, 0.05))); }
      if (mode !== 'ejecting') over(t, ['.kk.', 'kkkk', '.kk.', '.kk.', 'kkkk'], { k: on ? hot : [16, 22, 28] }, 6, 7);
      over(t, ['ghhg'], { g: on ? hot : CAGE[0], h: on ? core : CAGE[1] }, 6, 2);
    });
    make(`vault_top${e}`, (t) => { dressed(t, r, CAGE); over(t, ['gggggggg', 'g......g', 'g.hhhh.g', 'g.h..h.g', 'g.h..h.g', 'g.hhhh.g', 'g......g', 'gggggggg'], { g: scale(hot, 0.7), h: CAGE[4] }, 4, 4); });
    make(`vault_top_ejecting${e}`, (t) => { dressed(t, r, CAGE); for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) if (x === 4 || x === 11 || y === 4 || y === 11) t.set(x, y, hot); else hole(t, x, y); });
    make(`vault_bottom${e}`, (t) => { dressed(t, r, CAGE); for (let i = 3; i < 13; i++) { t.set(i, 3, CAGE[0]); t.set(i, 12, CAGE[4]); t.set(3, i, CAGE[0]); t.set(12, i, CAGE[4]); } });
  }
  make('trial_spawner_bottom', (t) => dressed(t, r, CAGE));
  make('heavy_core', (t) => { each(t, (x, y) => { const u = x & 7, v = y & 7; return scale(u === 0 || v === 0 ? [104, 112, 122] : u === 7 || v === 7 ? [34, 38, 46] : u > 1 && u < 6 && v > 1 && v < 6 ? ((u + v) & 1 ? [70, 78, 90] : [52, 58, 70]) : [82, 90, 102], grain(r, 0.03)); }); });
}

export function paintStructures(make: Make): void {
  const r = new Random(0x57a9e);
  for (const [s, tones] of Object.entries(SANDS)) { make(`cut_${s}`, (t) => cutStone(t, r, tones, false)); make(`chiseled_${s}`, (t) => cutStone(t, r, tones, true)); }
  make('smooth_stone_slab_side', (t) => { each(t, (x, y) => { const h = y & 7; return scale(h === 0 || x === 0 ? [176, 176, 176] : h === 7 || x === 15 ? [122, 122, 122] : [160, 160, 160], grain(r, 0.025)); }); });
  for (const c of NEW_TERRACOTTA) make(`${c}_terracotta`, (t) => { const n = smooth(r, 5, 5); each(t, (x, y) => scale(CLAYS[c], 0.97 + n(x, y) * 0.05 + (r.next() - 0.5) * 0.05)); });
  make('packed_mud', (t) => { rough(t, r, MUD, 4, 7); for (const [x, y] of [[3, 2], [11, 5], [6, 9], [13, 12], [2, 13]]) for (let k = 0; k < 3; k++) t.set(wrap(x + k), y, scale([184, 154, 108], 1 - k * 0.1)); });
  make('mud_bricks', (t) => brickwork(t, r, MUD, [84, 60, 46]));
  for (let f = 0; f < 4; f++) make(`prismarine_${f}`, (t) => prismarine(t, f));
  make('prismarine_bricks', (t) => brickwork(t, r, PRISM.slice(1), [66, 122, 112]));
  make('dark_prismarine', (t) => { const q: RGB[] = [[34, 66, 56], [44, 82, 68], [54, 96, 80], [66, 112, 92]]; each(t, (x, y) => { const u = x & 7, v = y & 7; return scale(u === 7 || v === 7 ? q[0] : u === 0 || v === 0 ? q[3] : (u + v) % 5 < 2 ? q[1] : q[2], grain(r, 0.05)); }); });
  for (let f = 0; f < 5; f++) make(`sea_lantern_${f}`, (t) => seaLantern(t, f));
  make('sponge', (t) => sponge(t, r, false)); make('wet_sponge', (t) => sponge(t, r, true));
  make('packed_ice', (t) => iceBlock(t, r, [[122, 158, 226], [134, 170, 236], [146, 182, 246], [172, 202, 252]]));
  make('blue_ice', (t) => iceBlock(t, r, [[96, 146, 238], [108, 160, 246], [118, 172, 252], [152, 198, 254]]));
  make('coal_block', (t) => { rough(t, r, [[10, 10, 11], [18, 18, 20], [26, 26, 28], [38, 38, 41]], 5, 8, 0.7); });
  make('lapis_block', (t) => { rough(t, r, [[22, 52, 128], [30, 66, 148], [38, 82, 168], [58, 106, 196], [92, 142, 224]], 5, 7, 0.6); for (let i = 0; i < 16; i++) { t.set(i, 0, [70, 118, 206]); t.set(0, i, [70, 118, 206]); t.set(i, 15, [18, 42, 108]); t.set(15, i, [18, 42, 108]); } });
  make('diamond_block', (t) => gem(t, r, [98, 224, 216])); make('emerald_block', (t) => gem(t, r, [42, 200, 88]));
  for (const [stage, c] of Object.entries(COPPERS)) copper(make, r, stage, c);

  const IRON: RGB[] = [[54, 55, 56], [92, 94, 95], [128, 131, 131], [164, 167, 167]];
  make('glass_pane_top', (t) => { each(t, (x) => (x === 7 ? [226, 242, 246] : [188, 216, 222])); });
  make('iron_bars', (t) => {
    clear(t);
    for (let y = 0; y < 16; y++) for (const x of [1, 6, 9, 14]) { t.set(x, y, scale(IRON[2], grain(r, 0.06))); t.set(x + (x === 14 ? 1 : 1), y, scale(IRON[0], grain(r, 0.06))); }
    for (const y of [2, 13]) for (let x = 0; x < 16; x++) { t.set(x, y, scale(IRON[3], grain(r, 0.04))); t.set(x, y + 1, IRON[0]); }
  });
  make('iron_bars_top', (t) => each(t, () => scale(IRON[2], grain(r, 0.05))));
  make('ladder', (t) => {
    clear(t); const W: RGB[] = [[84, 62, 34], [120, 92, 54], [148, 116, 70], [174, 140, 88]];
    for (let y = 0; y < 16; y++) for (const x of [2, 12]) { t.set(x, y, scale(W[3], grain(r))); t.set(x + 1, y, scale(W[1], grain(r))); }
    for (const y of [1, 5, 9, 13]) for (let x = 1; x < 15; x++) { t.set(x, y, scale(W[2], grain(r))); t.set(x, y + 1, scale(W[0], grain(r))); }
  });
  const PATH: RGB[] = [[126, 102, 56], [142, 116, 66], [156, 130, 76], [170, 144, 88]];
  make('dirt_path_top', (t) => rough(t, r, PATH, 5, 9, 0.5));
  make('dirt_path_side', (t) => { rough(t, r, [[104, 74, 50], [120, 86, 60], [134, 96, 67], [150, 110, 78]], 6, 9); for (let x = 0; x < 16; x++) { const d = 2 + ((x * 7) % 3 === 0 ? 1 : 0); for (let y = 0; y < d + 1; y++) t.set(x, y, y ? scale(PATH[1 + ((x + y) & 1)], grain(r)) : PATH[3]); } });
  const GOLD: RGB[] = [[134, 92, 24], [186, 136, 38], [222, 172, 56], [246, 208, 88], [255, 238, 150]];
  make('bell_side', (t) => each(t, (x, y) => scale(pick(GOLD, 0.85 - Math.abs((x & 7) - 2) * 0.1 - (y > 11 ? 0.25 : 0) - (y === 9 ? 0.3 : 0)), grain(r, 0.03))));
  make('bell_top', (t) => each(t, (x, y) => scale(pick(GOLD, 0.95 - Math.hypot(x - 7, y - 7) * 0.09), grain(r, 0.03))));
  make('bell_bottom', (t) => each(t, (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return scale(d < 3 ? [70, 48, 18] : pick(GOLD, d < 4 ? 0.3 : 0.6), grain(r, 0.03)); }));
  make('bell', (t) => { clear(t); over(t, ['', '......dd........', '.....dyyd.......', '.....dbbd', '....dyhbbd', '...dyhybbod', '...dyhybbod', '...dyhybbod', '..dyyhybbbod', '..dyhyybbbod', '..dyhyybbbod', '.dyyhyybbbbod', '.dyyyybbbbood', '..ddddkkdddd', '......kk'], { d: [96, 64, 16], y: GOLD[3], h: GOLD[4], b: GOLD[2], o: GOLD[1], k: [120, 82, 24] }, 1); });

  // The cartographer's table: a map spread out on it, and drawers.
  const DARK: RGB[] = [[44, 30, 16], [58, 40, 22], [70, 49, 28], [84, 60, 36]], PAPER: RGB[] = [[168, 148, 108], [198, 178, 134], [220, 202, 160], [236, 222, 186]];
  const boards = (t: Tile) => each(t, (x, y) => scale((y & 3) === 3 ? DARK[0] : pick(DARK.slice(1), 0.5 + Math.sin(x * 0.9 + (y >> 2) * 2.1) * 0.35), grain(r, 0.04)));
  make('cartography_table_top', (t) => {
    boards(t);
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) t.set(x, y, scale(x === 1 || y === 1 ? PAPER[3] : x === 14 || y === 14 ? PAPER[0] : PAPER[2], grain(r, 0.02)));
    over(t, ['..gggg......', '.gggggg.bb..', '.ggggbbbbb..', '..ggbbbbbgg.', '...bbbbgggg.', '..bbbbggggg.', '.bbb..gggg..', '.bb...r.r...', '.......r....', '......r.r...'], { g: [122, 150, 86], b: [92, 134, 176], r: [186, 40, 34] }, 2, 3);
  });
  make('cartography_table_side1', (t) => { boards(t); over(t, ['pppppppppppp', 'pqqqqqqqqqqp', 'pqkkqkkkqkqp', 'pqqqqqqqqqqp', 'pqkkkqkkqqqp', 'pppppppppppp'], { p: PAPER[1], q: PAPER[3], k: [96, 80, 58] }, 2, 4); });
  make('cartography_table_side2', (t) => { boards(t); for (const y of [2, 9]) { over(t, ['dddddddddddd', 'dbbbbbbbbbbd', 'dbbbbggbbbbd', 'dbbbbbbbbbbd', 'dddddddddddd'], { d: DARK[0], b: [104, 76, 46], g: [206, 178, 90] }, 2, y); } });
  make('cartography_table_side3', (t) => { boards(t); for (let x = 3; x < 13; x += 3) for (let y = 4; y < 12; y++) { t.set(x, y, PAPER[3]); t.set(x + 1, y, PAPER[1]); if (y === 7) { t.set(x, y, [170, 50, 40]); t.set(x + 1, y, [130, 34, 28]); } } });

  const CLAY: RGB[] = [[88, 46, 32], [118, 62, 44], [138, 74, 52], [160, 92, 66]];
  make('flower_pot', (t) => each(t, (x, y) => scale(y < 12 ? CLAY[3] : pick(CLAY, 0.55 + Math.sin(x * 1.1) * 0.2), grain(r, 0.04))));
  make('flower_pot_item', (t) => { clear(t); over(t, ['llllllllll', 'lbbbbbbbbd', '.lbbbbbbd.', '.lbbbbbbd.', '.lbbbbbbd.', '..lbbbbd..', '..dddddd..'], { l: CLAY[3], b: CLAY[2], d: CLAY[0] }, 3, 7); });
  const POT: RGB[] = [[112, 54, 38], [138, 70, 50], [156, 84, 60], [176, 102, 74]];
  make('decorated_pot_side', (t) => { rough(t, r, POT, 4, 7, 0.3); for (let i = 1; i < 15; i++) { t.set(i, 1, POT[3]); t.set(i, 14, POT[0]); } for (let x = 1; x < 15; x += 2) { t.set(x, 3, POT[0]); t.set(x + 1, 12, POT[0]); } });
  make('decorated_pot_base', (t) => { rough(t, r, POT, 3, 6, 0.3); for (let i = 0; i < 16; i++) { t.set(i, 0, POT[3]); t.set(i, 15, POT[0]); } });
  make('decorated_pot_top', (t) => { rough(t, r, POT, 4, 6, 0.3); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) t.set(x, y, [36, 18, 14]); });
  const LOOSE: Record<string, RGB[]> = { sand: [[196, 184, 136], [212, 200, 152], [222, 212, 166], [232, 224, 182]], gravel: [[100, 96, 94], [122, 118, 116], [140, 136, 134], [158, 154, 152]] };
  for (const [base, tones] of Object.entries(LOOSE)) for (let d = 0; d < 4; d++) make(`suspicious_${base}_${d}`, (t) => {
    const q = new Random(base === 'sand' ? 0x5a4d : 0x64a7); rough(t, q, tones, 6, 9, 0.6);
    // Something shows through, the more the longer one brushes.
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const e = Math.hypot(x - 7.5, y - 7.5) + (q.next() - 0.5) * 2; if (e < 3.4 + d * 1.1) t.set(x, y, scale(tones[0], e < 2 + d ? 0.6 - d * 0.05 : 0.8)); }
    for (const [x, y] of [[6, 6], [9, 8], [7, 10]].slice(0, d + 1)) { t.set(x, y, tones[3]); t.set(x + 1, y, tones[2]); }
  });
  const END: RGB[] = [[196, 198, 138], [214, 216, 156], [224, 226, 168], [236, 238, 184]];
  make('end_stone', (t) => { rough(t, r, END, 5, 8, 0.7); });
  make('end_portal_frame_side', (t) => { rough(t, r, END, 5, 8, 0.6); for (let y = 0; y < 5; y++) for (let x = 0; x < 16; x++) t.set(x, y + 3, scale(y === 0 ? [104, 160, 132] : y === 4 ? [44, 84, 72] : (x + y) % 4 ? [66, 118, 98] : [84, 140, 116], grain(r, 0.03))); });
  make('end_portal_frame_top', (t) => { each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return scale(e < 1 ? [104, 160, 132] : e < 4 ? ((x ^ y) & 1 ? [66, 118, 98] : [78, 134, 110]) : e < 5 ? [36, 70, 60] : [22, 40, 38], grain(r, 0.03)); }); });
  make('end_portal_frame_eye', (t) => each(t, (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); return scale(d < 1.6 ? [18, 40, 34] : d < 2.6 ? [232, 236, 130] : d < 4 ? [44, 132, 104] : [30, 92, 78], grain(r, 0.03)); }));

  for (let f = 0; f < 6; f++) make(`sculk_${f}`, (t) => sculk(t, f));
  make('sculk_vein', (t) => { clear(t); const n = smooth(new Random(0x5c02), 6, 6); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (Math.abs(n(x, y)) < 0.13 || n(x, y) > 0.5) t.set(x, y, Math.abs(n(x, y)) < 0.04 ? SPECK[1] : NIGHT[(x + y) & 3]); });
  for (const bloom of [false, true]) {
    const e = bloom ? '_bloom' : '';
    make(`sculk_catalyst_top${e}`, (t) => { sculk(t, 0); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const a = Math.min(x, 15 - x), b = Math.min(y, 15 - y); if ((a < 6 && b < 2) || (b < 6 && a < 2) || (a === 4 && b === 4)) t.set(x, y, scale(BONE[a === 0 || b === 0 ? 3 : 1], grain(r, 0.04))); if (Math.hypot(x - 7.5, y - 7.5) < 3) t.set(x, y, bloom ? SPECK[2] : SPECK[0]); } });
    make(`sculk_catalyst_side${e}`, (t) => { sculk(t, 0); for (let x = 0; x < 16; x++) { const h = 4 + ((x * 5) % 4); for (let y = 0; y < h; y++) t.set(x, y, scale(BONE[y === 0 ? 3 : y === h - 1 ? 0 : 2], grain(r, 0.04))); } if (bloom) for (const [x, y] of [[3, 11], [8, 10], [12, 12], [6, 13]]) { t.set(x, y, SPECK[2]); t.set(x + 1, y, SPECK[1]); } });
  }
  make('sculk_sensor_side', (t) => { sculk(t, 0); for (let x = 0; x < 16; x++) { t.set(x, 8, NIGHT[3]); t.set(x, 15, NIGHT[0]); } for (let x = 1; x < 15; x += 3) { t.set(x, 11, SPECK[0]); t.set(x, 12, SPECK[1]); } });
  make('sculk_sensor_top', (t) => { sculk(t, 0); for (let i = 2; i < 14; i++) for (const [x, y] of [[i, 2], [i, 13], [2, i], [13, i]]) t.set(x, y, SPECK[0]); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) t.set(x, y, (x + y) & 1 ? SPECK[1] : SPECK[0]); });
  make('sculk_sensor_bottom', (t) => { sculk(t, 3); });
  for (const on of [false, true]) make(`sculk_sensor_tendril${on ? '_active' : ''}`, (t) => { clear(t); over(t, ['...tt...', '..tttt..', '..t..t..', '.tt..tt.', '..tttt..', '...tt...', '...dd...', '...dd...'], { t: on ? SPECK[2] : SPECK[1], d: SPECK[0] }, 4, 8); });
  make('sculk_shrieker_side', (t) => { each(t, (x, y) => (y >= 8 ? null : scale(BONE[y === 0 ? 3 : (x + y) % 5 === 0 ? 0 : 2], grain(r, 0.04)))); for (let y = 8; y < 16; y++) for (let x = 0; x < 16; x++) t.set(x, y, scale(y === 8 ? BONE[1] : NIGHT[(x * 3 + y) & 3], grain(r, 0.05))); });
  make('sculk_shrieker_top', (t) => each(t, () => scale(BONE[2], grain(r, 0.05))));
  for (const can of [false, true]) make(can ? 'sculk_shrieker_can_summon_inner_top' : 'sculk_shrieker_inner_top', (t) => each(t, (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5), a = Math.atan2(y - 7.5, x - 7.5); return Math.min(x, y, 15 - x, 15 - y) === 0 ? BONE[2] : scale(Math.sin(a * 3 + d * 0.9) > 0.55 ? (can ? SPECK[2] : SPECK[0]) : NIGHT[d < 3 ? 0 : 2], grain(r, 0.05)); }));
  make('reinforced_deepslate_side', (t) => { dressed(t, r, SLATE); for (const [x, y] of [[1, 1], [12, 1], [1, 12], [12, 12]]) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) t.set(x + a, y + b, a === 1 && b === 1 ? SPECK[0] : BONE[a + b > 2 ? 0 : 1]); for (let i = 5; i < 11; i++) { t.set(i, 7, SLATE[0]); t.set(i, 8, SLATE[4]); } });
  make('reinforced_deepslate_top', (t) => { dressed(t, r, SLATE); for (let i = 3; i < 13; i++) for (const [x, y] of [[i, 3], [i, 12], [3, i], [12, i]]) t.set(x, y, BONE[1]); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) t.set(x, y, NIGHT[1]); });
  make('reinforced_deepslate_bottom', (t) => { dressed(t, r, SLATE); });
  const WAX: RGB[] = [[196, 172, 124], [226, 204, 156], [240, 222, 180]];
  make('candle', (t) => each(t, (x, y) => scale(WAX[x & 1 ? 0 : y === 0 ? 2 : 1], grain(r, 0.03))));
  make('candle_item', (t) => { clear(t); over(t, ['..k..', '..k..', '.www.', 'lwwwd', 'lwwwd', 'lwwwd', 'lwwwd', 'lwwwd', 'lwwwd', 'lwwwd', '.ddd.'], { k: [54, 48, 44], w: WAX[1], l: WAX[2], d: WAX[0] }, 5, 2); });
  make('candle_wick', (t) => { clear(t); t.set(7, 15, [44, 38, 34]); t.set(8, 15, [60, 52, 46]); });
  make('candle_wick_lit', (t) => { clear(t); over(t, ['.o.', 'oyo', 'oyo', 'owo', '.k.'], { o: [255, 150, 40], y: [255, 220, 100], w: [255, 250, 220], k: [44, 38, 34] }, 7, 11); });
  const SKULL: RGB[] = [[122, 122, 122], [150, 150, 150], [174, 174, 174], [196, 196, 196]];
  for (const face of ['side', 'top'] as const) make(`skeleton_skull_${face}`, (t) => rough(t, r, SKULL, 5, 8));
  make('skeleton_skull_front', (t) => { rough(t, r, SKULL, 5, 8); over(t, ['.kk..kk.', '.kk..kk.', '...dd...', '........', 'kdkdkdkd'], { k: [40, 40, 42], d: [96, 96, 96] }, 4, 10); over(t, ['.kk..kk.', '.kk..kk.', '...dd...', '.kdkdkd.'], { k: [40, 40, 42], d: [96, 96, 96] }, 4, 11); });
  trials(make, r);
  make('conduit', (t) => { each(t, (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return scale(d < 1 ? [250, 208, 150] : d < 2 ? [112, 72, 44] : d < 3 ? [206, 178, 132] : [160, 126, 88], grain(r, 0.04)); }); });
}
