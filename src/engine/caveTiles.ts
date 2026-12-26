import { Random } from '../world/gen/random';
import { SPIKE_PARTS, type SpikePart } from '../world/caveBlocks';
import { brickwork, cells, dressed, each, grain, pick, smooth, wrap, type Field } from './netherTiles';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Stage 12 textures: sulfur and cinnabar, ice halls, dripstone, amethyst, and all that grows in lush caves. */

const S = 16;
const SULFUR: RGB[] = [[150, 138, 48], [178, 166, 58], [202, 191, 74], [220, 211, 98], [237, 231, 142]];
const CINNABAR: RGB[] = [[92, 24, 30], [118, 32, 36], [142, 42, 43], [166, 56, 52], [192, 80, 68]];
const CALCITE: RGB[] = [[176, 178, 172], [204, 205, 199], [220, 221, 216], [232, 233, 229], [245, 245, 242]];
const ICE: RGB[] = [[108, 144, 214], [126, 162, 230], [140, 176, 242], [158, 192, 250], [196, 218, 255]];
const SNOW: RGB[] = [[204, 218, 228], [226, 236, 242], [238, 246, 249], [246, 252, 253], [255, 255, 255]];
const DRIP: RGB[] = [[88, 68, 58], [110, 85, 74], [130, 104, 90], [148, 121, 105], [170, 144, 126]];
const GEM: RGB[] = [[74, 50, 128], [100, 70, 163], [130, 94, 190], [162, 118, 216], [200, 158, 242], [250, 214, 246]];
const MOSS: RGB[] = [[58, 75, 30], [74, 93, 37], [88, 109, 44], [103, 125, 51], [124, 146, 64]];
const LEAF: RGB[] = [[52, 82, 34], [72, 106, 42], [94, 130, 50], [118, 154, 62], [148, 182, 84]];
const BARK: RGB[] = [[74, 55, 34], [98, 74, 46], [122, 94, 60]];
const BLOOM: RGB[] = [[146, 52, 122], [186, 80, 158], [214, 114, 188], [240, 168, 218]];
const GOLD: RGB[] = [[176, 92, 26], [226, 138, 36], [250, 190, 70], [255, 232, 150]];
const ROOT: RGB[] = [[96, 66, 52], [126, 90, 70], [152, 114, 90], [178, 140, 112]];
const NIGHT: RGB[] = [[6, 18, 26], [9, 30, 39], [13, 43, 53], [22, 62, 72]], SPECK: RGB[] = [[20, 118, 126], [41, 186, 194], [130, 236, 232]];

type Key = Record<string, RGB>;
/** Pixels written out as rows of letters. */
function draw(t: Tile, rows: readonly string[], key: Key, x0 = 0, y0 = 0): void { rows.forEach((row, y) => [...row].forEach((c, x) => { if (key[c]) t.set(x0 + x, y0 + y, key[c]); })); }
/** Rough stone in a few tones: big swellings and small ones, lit from above. */
function rock(t: Tile, r: Random, tones: RGB[], big = 4, small = 8, k = 0.42, slope = 0.55): void {
  const a = smooth(r, big, big + 1), b = smooth(r, small, small), h: Field = (x, y) => a(x, y) * 0.6 + b(x, y) * 0.5;
  each(t, (x, y) => scale(pick(tones, 0.5 + h(x, y) * k + (h(x, y) - h(x, wrap(y - 1))) * slope), grain(r, 0.025)));
}
/** A carved face: a rim, and a sign in the middle by rows of h (high) and d (deep). */
function carved(t: Tile, r: Random, tones: RGB[], rows: readonly string[]): void {
  dressed(t, r, tones);
  const n = tones.length;
  draw(t, rows, { h: tones[n - 1], d: tones[0], m: tones[1] });
}
/** Turn grain that runs up and down. */
const column = (t: Tile, r: Random, tones: RGB[]): void => {
  const n = smooth(r, 8, 2);
  each(t, (x, y) => (y === 0 ? tones[tones.length - 1] : y === 15 ? tones[0] : scale(pick(tones, (x % 5 === 0 ? 0.12 : x % 5 === 1 ? 0.86 : 0.55) + n(x, y) * 0.14), grain(r, 0.02))));
};

const SIGN_EYE = ['', '', '...dddddddddd...', '..dhhhhhhhhhhd..', '..dh........hd..', '..dh..dddd..hd..', '..dh.dhhhhd.hd..', '..dh.dh..hd.hd..', '..dh.dh..hd.hd..', '..dh.dhhhhd.hd..', '..dh..dddd..hd..', '..dh........hd..', '..dhhhhhhhhhhd..', '...dddddddddd...'];
const SIGN_FLAME = ['', '', '.......dd.......', '......dhhd......', '......dhhd......', '.....dhhhhd.....', '....dhh..hhd....', '....dh.dd.hd....', '...dhh.dd.hhd...', '...dh.dhhd.hd...', '...dh.dhhd.hd...', '...dhh.dd.hhd...', '....dhhhhhhd....', '.....dddddd.....'];
const SIGN_FLAKE = ['', '.......dd.......', '....d..hh..d....', '...dhd.hh.dhd...', '....dhdhhdhd....', '.....dhhhhd.....', '..dddddhhddddd..', '..hhhhhhhhhhhh..', '..hhhhhhhhhhhh..', '..dddddhhddddd..', '.....dhhhhd.....', '....dhdhhdhd....', '...dhd.hh.dhd...', '....d..hh..d....', '.......dd.......'];

function stones(make: Make): void {
  const r = new Random(0x5a1f);
  for (const [name, tones, sign] of [['sulfur', SULFUR, SIGN_EYE], ['cinnabar', CINNABAR, SIGN_FLAME]] as const) {
    make(name, (t) => {
      rock(t, r, tones, 4, 7);
      // Little crystals that catch the light.
      for (let i = 0; i < 9; i++) { const x = r.nextInt(S), y = r.nextInt(S); t.set(x, y, tones[4]); t.set(wrap(x + 1), wrap(y + 1), tones[0]); }
    });
    make(`polished_${name}`, (t) => dressed(t, r, tones));
    make(`${name}_bricks`, (t) => brickwork(t, r, tones, scale(tones[0], 0.72)));
    make(`chiseled_${name}`, (t) => carved(t, r, tones, sign));
  }
  // Sulfur that has something in it: vents, dark when it is dry, wet when there is water on it, wide open when it blows.
  const vents: [number, number, number][] = [[4, 4, 2], [11, 6, 2], [6, 11, 2.4], [13, 13, 1.5], [1, 12, 1.3]];
  for (const [end, deep, rim, wide] of [['', [104, 92, 30], [196, 184, 66], 0], ['_wet', [66, 118, 66], [214, 220, 110], 0.1], ['_open', [40, 74, 44], [246, 244, 168], 0.7]] as [string, RGB, RGB, number][]) make(`potent_sulfur${end}`, (t) => {
    const q = new Random(0x90fe);
    rock(t, q, SULFUR.map((c) => mixc(c, [120, 150, 60], end ? 0.22 : 0.1)), 4, 7);
    each(t, (x, y) => {
      for (const [vx, vy, vr] of vents) {
        const dx = Math.min(Math.abs(x - vx), S - Math.abs(x - vx)), dy = Math.min(Math.abs(y - vy), S - Math.abs(y - vy)), d = Math.hypot(dx, dy);
        if (d < vr - 0.4 + wide) return scale(deep, grain(q, 0.06));
        if (d < vr + 0.7 + wide) return scale(y < vy ? SULFUR[1] : rim, grain(q, 0.03));
      }
      return null;
    });
  });
  make('polished_calcite', (t) => dressed(t, r, CALCITE));
  make('polished_calcite_bricks', (t) => brickwork(t, r, CALCITE, [160, 162, 156]));
  make('calcite_pillar_side', (t) => column(t, r, CALCITE));
  make('calcite_pillar_top', (t) => { dressed(t, r, CALCITE); for (let i = 3; i < 13; i++) for (const [x, y] of [[i, 3], [i, 12], [3, i], [12, i]]) t.set(x, y, CALCITE[y === 3 || x === 3 ? 0 : 4]); });
  make('packed_ice_bricks', (t) => brickwork(t, r, ICE, [84, 118, 192]));
  make('chiseled_packed_ice', (t) => carved(t, r, ICE, SIGN_FLAKE));
  make('snow_bricks', (t) => brickwork(t, r, SNOW, [176, 196, 212]));
  // Thin ice: clear, with cracks that run on from one stage to the next.
  const runs: [number, number][][] = [[[3, 2], [4, 3], [4, 4], [5, 5]], [[6, 6], [7, 6], [8, 7], [9, 8], [6, 7], [5, 8]], [[4, 9], [4, 10], [3, 11], [10, 8], [11, 9], [12, 9], [9, 6], [10, 5], [10, 4]], [[13, 10], [14, 11], [2, 12], [2, 13], [1, 14], [11, 3], [12, 2], [13, 1], [8, 10], [8, 11], [9, 12], [9, 13], [10, 14]]];
  for (let age = 0; age < 4; age++) make(`brittle_ice_${age}`, (t) => {
    const q = new Random(0xb1ce);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale([176, 210, 252], 0.95 + q.next() * 0.08), 138);
    for (let i = 0; i < 5; i++) { const x = q.nextInt(S), y = q.nextInt(S); for (let k = 0; k < 4; k++) t.set(wrap(x + k), wrap(y - k), [232, 244, 255], 178); }
    for (let k = 0; k <= age; k++) for (const [x, y] of runs[k]) { t.set(x, y, [250, 253, 255], 236); if (age > 1) t.set(x, wrap(y + 1), [104, 146, 214], 178); }
  });
  make('rooted_dirt', (t) => {
    rock(t, r, [[104, 74, 52], [122, 88, 62], [138, 101, 72], [152, 114, 83]], 5, 9, 0.5);
    for (const [x, y, dx, n] of [[2, 1, 1, 6], [11, 3, -1, 7], [6, 9, 1, 6], [14, 10, -1, 5], [1, 12, 1, 3]]) { let cx = x; for (let i = 0; i < n; i++) { t.set(wrap(cx), wrap(y + i), ROOT[3 - (i & 1)]); t.set(wrap(cx + 1), wrap(y + i), [92, 64, 45]); if (i % 2) cx += dx; } }
  });
  make('dripstone_block', (t) => {
    // Layers that were laid down drop by drop.
    const n = smooth(r, 4, 3);
    each(t, (x, y) => { const v = (y + n(x, y) * 2.4 + 32) % 5; return scale(DRIP[v < 1 ? 0 : v < 2 ? 1 : v < 3.4 ? 2 : v < 4.4 ? 3 : 4], grain(r, 0.03)); });
  });
}

function gems(make: Make): void {
  const r = new Random(0xa3e7);
  const facets = cells([[3, 3], [10, 2], [14, 8], [7, 8], [2, 11], [11, 13], [6, 14]]);
  const block = (t: Tile, dim: number) => each(t, (x, y) => {
    const c = facets(x, y), lean = ((x * 3 + y * 5 + c.who * 7) % 9) / 9;
    if (c.edge < 1.1) return scale(GEM[c.who % 2 ? 4 : 1], grain(r, 0.03) * dim);
    return scale(GEM[Math.min(4, 1 + (c.who * 3 + (lean > 0.55 ? 1 : 0)) % 4)], grain(r, 0.03) * dim);
  });
  make('amethyst_block', (t) => block(t, 1));
  make('budding_amethyst', (t) => {
    block(t, 0.92);
    // Four rays out of a dark middle: where buds come from.
    for (const [x, y] of [[7, 7], [8, 7], [7, 8], [8, 8]]) t.set(x, y, GEM[0]);
    for (let i = 1; i < 5; i++) for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = (dx < 0 ? 7 : 8) + dx * i, y = (dy < 0 ? 7 : 8) + dy * i; t.set(x, y, i < 3 ? GEM[5] : GEM[4]); t.set(x, y + 1, GEM[1]); }
  });
  const key: Key = { 0: GEM[0], 1: GEM[1], 2: GEM[2], 3: GEM[3], 4: GEM[4], 5: GEM[5] };
  const tip = (rows: string[]) => (t: Tile) => { clear(t); draw(t, rows, key, 0, S - rows.length); };
  make('small_amethyst_bud', tip(['.......5........', '...4..34..4.....', '..34..33.34..4..', '..23.422.23.34..', '.1221.31121.21..']));
  make('medium_amethyst_bud', tip(['.......4........', '......45........', '..4...34...5....', '..43..33..45....', '..23.4323.34..4.', '.4123.223.23.43.', '.31223121223123.', '.21121211211212.']));
  make('large_amethyst_bud', tip(['........5.......', '.......45.......', '.......44...5...', '...5...34..45...', '..45..433..43...', '..43..332.433...', '..333.322.3325..', '4.2233222432234.', '432123212322123.', '3211221122112122', '2110211121101211']));
  make('amethyst_cluster', tip(['.......5........', '......455.......', '......445....5..', '..5...434...45..', '..45..433...44..', '..445.4332.443..', '..434.3332.433..', '..3334332243325.', '5.23333222433244', '4432233222332243', '4332223211322243', '3322122211221233', '2321121211221122', '1211021110211011']));
  const cold: Key = { 0: ICE[0], 1: ICE[1], 2: ICE[2], 3: ICE[3], 4: ICE[4], 5: [240, 248, 255] };
  make('ice_crystal', (t) => { clear(t); draw(t, ['........5.......', '........4.......', '.......454......', '..5....343...5..', '..45...343..45..', '..343..333..43..', '..343.4332.433..', '...3334332.332..', '5..23323323325..', '45.223322332244.', '4342123222123343', '.33221221221232.', '.12211211221121.'], cold, 0, 3); });
  make('amethyst_shard', (t) => { clear(t); draw(t, ['...........55...', '..........5445..', '.........54435..', '........544334..', '.......5443324..', '......5443322...', '.....544332 2...', '....5443322.....', '...54433221.....', '..5443322 1.....', '..443322 1......', '..33222 1.......', '..2211..........', '...00...........'].map((s) => s.replace(/ /g, '1')), key, 0, 1); });
  make('tinted_glass', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const e = x === 0 || y === 0 || x === 15 || y === 15;
      t.set(x, y, e ? scale([58, 46, 66], grain(r, 0.05)) : [30, 24, 36], e ? 255 : 176);
    }
    for (const [x, y, n] of [[3, 5, 3], [9, 12, 4], [10, 5, 2]]) for (let i = 0; i < n; i++) t.set(x + i, y - i, [92, 78, 104], 206);
  });
}

/** Half widths of a spike's part from its thick end to its thin one, row by row. */
const HALF: Record<SpikePart, (k: number) => number> = {
  base: (k) => 7.4 - k * 1.6, middle: (k) => 5.4 - k * 0.9, frustum: (k) => 4.4 - k * 1.6, tip: (k) => (k > 0.7 ? -1 : 2.9 * (1 - k / 0.72) + 0.5), tip_merge: (k) => 2.9 - k * 1.3,
};
function spikes(make: Make): void {
  for (const [name, tones, seed] of [['pointed_dripstone', DRIP, 0xd21b], ['sulfur_spike', SULFUR, 0x5f1e], ['icicle', [[104, 142, 214], [130, 168, 236], [156, 192, 250], [190, 216, 255], [232, 244, 255]] as RGB[], 0x1c1c]] as const) {
    for (const way of ['up', 'down'] as const) for (const part of SPIKE_PARTS) make(`${name}_${way}_${part}`, (t) => {
      clear(t);
      const r = new Random(seed + SPIKE_PARTS.indexOf(part)), rough = smooth(r, 2, 5), n = smooth(r, 7, 4);
      for (let row = 0; row < S; row++) {
        // `k`: 0 at the root, 1 at the thin end.
        const k = (row + 0.5) / S, half = HALF[part](k) + rough(1, row) * (part === 'tip' ? 0.35 : 0.8), y = way === 'down' ? row : 15 - row;
        for (let x = 0; x < S; x++) {
          const d = x - 7.5;
          if (Math.abs(d) > half) continue;
          const u = d / Math.max(0.8, half), band = name === 'pointed_dripstone' ? ((row + Math.round(rough(9, row) * 2)) % 4 === 0 ? -0.2 : 0) : 0;
          t.set(x, y, scale(pick([...tones], 0.62 - u * 0.36 + n(x, row) * 0.2 + band), grain(r, 0.02)));
        }
      }
    });
  }
}

function lush(make: Make): void {
  const r = new Random(0x10a5);
  make('moss_block', (t) => { rock(t, r, MOSS, 6, 10, 0.55, 0.4); for (let i = 0; i < 16; i++) { const x = r.nextInt(S), y = r.nextInt(S); t.set(x, y, MOSS[4]); t.set(x, wrap(y + 1), MOSS[0]); } });
  const bush = (flowers: boolean, holes: number) => (t: Tile): void => {
    clear(t);
    const n = smooth(r, 6, 6);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale(pick(LEAF, 0.5 + n(x, y) * 0.35 + (r.next() - 0.5) * 0.3), grain(r, 0.03)), r.next() < holes ? 0 : 255);
    if (flowers) for (const [x, y] of [[2, 3], [9, 1], [13, 6], [5, 8], [10, 11], [2, 13], [14, 14]]) draw(t, ['.b.', 'bab', 'cb.'], { a: BLOOM[3], b: BLOOM[2], c: BLOOM[1] }, x - 1, y - 1);
  };
  make('azalea_leaves', bush(false, 0.18));
  make('flowering_azalea_leaves', bush(true, 0.18));
  for (const flowers of [false, true]) {
    const p = flowers ? 'flowering_azalea' : 'azalea';
    make(`${p}_top`, bush(flowers, 0.04));
    make(`${p}_side`, (t) => {
      bush(flowers, 0.05)(t);
      // Leaves hang down unevenly about the stems.
      for (let x = 0; x < S; x++) { const low = 6 + ((x * 7 + 3) % 5); for (let y = low; y < S; y++) t.set(x, y, [0, 0, 0], 0); }
    });
    make(`${p}_item`, (t) => {
      clear(t);
      const n = new Random(0x17e);
      for (let y = 1; y < 9; y++) for (let x = 1; x < 15; x++) if (Math.hypot((x - 7.5) / 7.2, (y - 4.5) / 4.3) < 1.02 && n.next() > 0.06) t.set(x, y, scale(pick(LEAF, 0.95 - y * 0.09 + (n.next() - 0.5) * 0.35), 1));
      draw(t, ['...a......a.....', '...ba....ab.....', '....ba..ab......', '.....bbab.......', '......bb........', '......ab........', '......ab........'], { a: BARK[2], b: BARK[1] }, 0, 9);
      if (flowers) for (const [x, y] of [[3, 3], [8, 2], [12, 5], [6, 6]]) draw(t, ['.b.', 'bab', '.c.'], { a: BLOOM[3], b: BLOOM[2], c: BLOOM[1] }, x - 1, y - 1);
    });
  }
  make('azalea_plant', (t) => { clear(t); draw(t, ['.a...........a..', '.ba.........ab..', '..ba..a....ab...', '...ba.ab..ab....', '....baab.ab.....', '.....bababb.....', '......babb......', '.......bb.......', '.......ab.......', '.......ab.......', '.......ab.......', '......aab.......', '......abb.......'], { a: BARK[2], b: BARK[0] }, 0, 3); });
  // Vines that hang, with berries that shine or without; the plant runs on, the tip ends in a curl.
  const vine = (tip: boolean, lit: boolean) => (t: Tile): void => {
    clear(t);
    const last = tip ? 11 : 15;
    for (let y = 0; y <= last; y++) { const x = 7 + Math.round(Math.sin(y * 0.8)); t.set(x, y, LEAF[1]); t.set(x + 1, y, LEAF[0]); }
    for (const [x, y, m] of [[5, 1, 0], [9, 3, 1], [4, 6, 0], [10, 8, 1], [6, 11, 0], ...(tip ? [] : [[9, 13, 1]])]) draw(t, m ? ['.ab.', 'babc', '.bc.'] : ['.ba.', 'cbab', '.cb.'], { a: LEAF[4], b: LEAF[2], c: LEAF[1] }, x - 1, y - 1);
    if (lit) for (const [x, y] of [[3, 3], [11, 5], [5, 9], ...(tip ? [[8, 12]] : [[10, 11]])]) draw(t, ['.g..', 'bcb.', 'bab.', 'dbd.'], { g: LEAF[2], a: GOLD[3], b: GOLD[2], c: GOLD[2], d: GOLD[1] }, x - 1, y - 1);
  };
  make('cave_vines', vine(true, false)); make('cave_vines_lit', vine(true, true)); make('cave_vines_plant', vine(false, false)); make('cave_vines_plant_lit', vine(false, true));
  make('glow_berries', (t) => { clear(t); draw(t, ['......gg........', '.....gGGg.......', '....gGgGGg......', '......g..gg.....', '..oo..g...g.....', '.oyyo.g...oo....', '.oywyo...oyyo...', 'dyyyyo...oywyo..', 'doyyo....dyyyyo.', '.dood...ddoyyoo.', '..dd..ooo.dood..', '.....oyywo.dd...', '.....oyyyo......', '.....doyoo......', '......ddd.......'], { g: LEAF[1], G: LEAF[3], o: GOLD[1], y: GOLD[2], w: GOLD[3], d: GOLD[0] }); });
  make('spore_blossom', (t) => {
    clear(t);
    // One petal: wide at its end, its veins running back to the flower's middle (the top of the tile is the outside).
    for (let y = 0; y < S; y++) { const w = y < 2 ? 4 + y * 1.4 : 7.4 - Math.max(0, y - 8) * 0.55; for (let x = 0; x < S; x++) { const d = Math.abs(x - 7.5); if (d < w) t.set(x, y, scale(d > w - 1.1 ? BLOOM[3] : (Math.round(d * 2 + y * 0.3) % 5 === 0) ? BLOOM[1] : BLOOM[2], grain(r, 0.03))); } }
  });
  make('spore_blossom_base', (t) => { clear(t); each(t, (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); return d < 2.2 ? scale(GOLD[2], grain(r)) : d < 3.4 ? BLOOM[0] : d < 7.6 - (Math.atan2(y - 7.5, x - 7.5) * 4 % 1) ? scale(pick(LEAF, 0.75 - d * 0.07), grain(r)) : null; }); });
  make('hanging_roots', (t) => { clear(t); for (const [x, n, sway] of [[2, 6, 0.4], [4, 11, -0.3], [6, 8, 0.5], [8, 14, 0.25], [10, 9, -0.4], [12, 12, 0.35], [14, 5, -0.4]]) for (let y = 0; y < n; y++) { const cx = Math.round(x + Math.sin(y * 0.55) * 1.2 * sway * 2); t.set(cx, y, ROOT[3 - Math.min(3, Math.floor(y / 4))]); if (y < n - 3) t.set(cx + 1, y, ROOT[0]); } });
  // The big leaf from above: a round pad with ribs, its tip at the bottom of the tile.
  const pad = (t: Tile, cut: number): void => {
    clear(t);
    each(t, (x, y) => {
      const dx = x - 7.5, dy = y - 7.5;
      if ((x < 1 || x > 14) && (y < 2 || y > 13)) return null;
      if (y === 15 && Math.abs(dx) > cut) return null;
      const rib = Math.abs(dx) < 1 ? 0.9 : Math.abs(Math.abs(dx) - (y - 1) * 0.62) < 0.6 || Math.abs(Math.abs(dx) - (y - 7) * 0.8) < 0.5 ? 0.78 : 0;
      const edge = x === 0 || x === 15 || y === 0 || y === 15 ? 0.16 : 0;
      return scale(pick(LEAF, rib || (0.52 - edge + (Math.abs(dy) + Math.abs(dx)) * -0.008 + (r.next() - 0.5) * 0.1)), grain(r, 0.02));
    });
  };
  make('big_dripleaf_top', (t) => pad(t, 6));
  const drop = (t: Tile, tip: boolean): void => { clear(t); for (let x = 0; x < S; x++) { const far = tip ? 3.6 - Math.abs(x - 7.5) * 0.42 : 1 + ((x * 5) % 3 === 0 ? 1 : 0); for (let y = 0; y < Math.max(1, far); y++) t.set(x, y, LEAF[y === 0 ? 3 : tip && Math.abs(x - 7.5) < 1 ? 4 : 1]); } };
  make('big_dripleaf_tip', (t) => drop(t, true));
  make('big_dripleaf_side', (t) => drop(t, false));
  make('big_dripleaf_stem', (t) => { clear(t); for (let y = 0; y < S; y++) { for (let x = 6; x < 10; x++) t.set(x, y, LEAF[x === 6 ? 3 : x === 9 ? 0 : (y + x) % 5 === 0 ? 1 : 2]); if (y % 5 === 2) { t.set(5, y, LEAF[2]); t.set(10, y, LEAF[1]); } } });
  make('small_dripleaf_top', (t) => { clear(t); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { if ((x === 0 || x === 7) && (y === 0 || y === 7)) continue; t.set(x, y, Math.abs(x - 3.5) < 1 ? LEAF[4] : x + y === 5 || y - x === -2 + 4 ? LEAF[3] : LEAF[x === 0 || y === 7 || x === 7 ? 1 : 2]); } });
  make('small_dripleaf_side', (t) => { clear(t); for (let x = 0; x < 8; x++) t.set(x, 15, LEAF[x % 3 ? 1 : 2]); });
  make('small_dripleaf_stem_bottom', (t) => { clear(t); for (let y = 0; y < S; y++) { t.set(7, y, LEAF[2]); t.set(8, y, LEAF[0]); } draw(t, ['a.....', 'ba....', '.ba...', '..ba..'], { a: LEAF[3], b: LEAF[1] }, 3, 7); draw(t, ['...a', '..ab', '.ab.', 'ab..'], { a: LEAF[3], b: LEAF[1] }, 9, 2); });
  make('small_dripleaf_stem_top', (t) => { clear(t); for (let y = 4; y < S; y++) { t.set(7, y, LEAF[2]); t.set(8, y, LEAF[0]); } draw(t, ['a.....', 'ba....', '.ba...', '..ba..', '...ba.'], { a: LEAF[3], b: LEAF[1] }, 2, 7); draw(t, ['...a', '..ab', '.ab.', 'ab..'], { a: LEAF[3], b: LEAF[1] }, 9, 10); });
  make('big_dripleaf_item', (t) => { clear(t); draw(t, ['....abbba.......', '..abbcbbbba.....', '.abbbcbbbbbba...', '.bbcbcbcbbbbba..', 'abbbccbbcbbbbb..', 'abbbbcbbbccbbba.', '.dbbbcbbbbbbbbb.', '.ddbbccbbbbbbd..', '..dddcbbbbbdd...', '....dsddddd.....', '....s..d........', '....s...........', '...ss...........', '...sS...........', '...sS...........', '...sS...........'], { a: LEAF[1], b: LEAF[2], c: LEAF[4], d: LEAF[0], s: LEAF[3], S: LEAF[1] }); });
  make('small_dripleaf_item', (t) => { clear(t); draw(t, ['.....abba.......', '....abcbbd......', '....dbcbbd......', '.....ddsd..aba..', '.......s.abcbbd.', '.aba...s.dbcbd..', 'abcbd..s..dsd...', 'dbcbd..s.ss.....', '.ddsss.sss......', '.....sssS.......', '.......sS.......', '.......sS.......', '.......sS.......', '......ssS.......'], { a: LEAF[1], b: LEAF[2], c: LEAF[4], d: LEAF[0], s: LEAF[3], S: LEAF[1] }, 0, 1); });
  const LICHEN: RGB[] = [[86, 112, 100], [112, 142, 126], [140, 172, 150], [178, 206, 178]];
  make('glow_lichen', (t) => { clear(t); const n = smooth(r, 4, 4), m = smooth(r, 8, 8); each(t, (x, y) => { const v = n(x, y) * 0.8 + m(x, y) * 0.7; return v < -0.08 ? null : scale(pick(LICHEN, v < 0.08 ? 0.1 : 0.3 + v * 0.8), grain(r, 0.03)); }); });
}

function sensor(make: Make): void {
  const r = new Random(0xca11);
  const skin = (t: Tile): void => { const n = smooth(r, 5, 5); each(t, (x, y) => scale(pick(NIGHT, 0.45 + n(x, y) * 0.5), grain(r, 0.05))); };
  make('calibrated_sculk_sensor_side', (t) => { skin(t); for (let x = 0; x < S; x++) { t.set(x, 8, NIGHT[3]); t.set(x, 15, NIGHT[0]); } for (const x of [2, 7, 12]) draw(t, ['.4.', '343', '232'], { 2: GEM[1], 3: GEM[3], 4: GEM[5] }, x - 1, 11); });
  make('calibrated_sculk_sensor_input_side', (t) => { skin(t); for (let x = 0; x < S; x++) { t.set(x, 8, NIGHT[3]); t.set(x, 15, NIGHT[0]); } draw(t, ['..3443..', '.344443.', '.34..43.', '.23..32.', '..2222..'], { 2: GEM[1], 3: GEM[3], 4: GEM[5] }, 4, 10); });
  make('calibrated_sculk_sensor_top', (t) => { skin(t); each(t, (x, y) => { const e = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return e > 4 && e < 5 ? SPECK[0] : e < 3 ? scale(GEM[2 + ((x + y) & 1)], grain(r, 0.05)) : e < 4 ? GEM[0] : null; }); });
  make('calibrated_sculk_sensor_amethyst', (t) => { clear(t); draw(t, ['.......5........', '......455.......', '......445...5...', '...5..434..45...', '..45..433..44...', '..444.4332443...', '..434.3332433...', '..33343322433...', '...3333222332...', '...2332221322...', '....22122122....', '.....111111.....'], { 1: GEM[1], 2: GEM[2], 3: GEM[3], 4: GEM[4], 5: GEM[5] }, 0, 4); });
  make('calibrated_sculk_sensor_item', (t) => {
    clear(t);
    draw(t, ['.......5........', '.t....455...t...', 'ttt...445..ttt..', '.t.5..434.5.t...', '.t.45.43345.t...', '.t.4443332443t..', '.tt3343322433t..', 'nnnnn3222332nnn.', 'nmmmmm1221mmmmm.', 'nmsmmmmmmmmsmmm.', 'nmmmm3443mmmmmm.', 'nmsmm4..4mmsmmm.', 'nmmmm3443mmmmmm.', '.nnnnnnnnnnnnn..'], { 1: GEM[1], 2: GEM[2], 3: GEM[3], 4: GEM[4], 5: GEM[5], t: SPECK[1], n: NIGHT[3], m: NIGHT[2], s: SPECK[0] }, 0, 1);
  });
}

export function paintCaves(make: Make): void { stones(make); gems(make); spikes(make); lush(make); sensor(make); }
