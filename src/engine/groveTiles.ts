import { Random } from '../world/gen/random';
import { brickwork, cells, dressed, each, grain, pick, smooth, wrap } from './netherTiles';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Stage 12 textures above the ground: five woods, their leaves and saplings, swamp, pale garden, resin, corals, kelp, froglights and small plants. */

const S = 16;
type Key = Record<string, RGB>;
/** Pixels written out as rows of letters. */
function draw(t: Tile, rows: readonly string[], key: Key, x0 = 0, y0 = 0): void { rows.forEach((row, y) => [...row].forEach((c, x) => { if (key[c]) t.set(x0 + x, y0 + y, key[c]); })); }
const line = (t: Tile, r: Random, x0: number, y0: number, x1: number, y1: number, c: RGB): void => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let k = 0; k <= n; k++) { const x = Math.round(x0 + (x1 - x0) * k / n), y = Math.round(y0 + (y1 - y0) * k / n); if (x >= 0 && y >= 0 && x < S && y < S) t.set(x, y, scale(c, grain(r, 0.07))); }
};
const dot = (t: Tile, x: number, y: number, c: RGB): void => { if (x >= 0 && y >= 0 && x < S && y < S) t.set(x, y, c); };

const STEM: RGB = [70, 122, 46];
const WOODS: Record<string, { bark: RGB[]; ring: RGB[]; plank: RGB[] }> = {
  cherry: { bark: [[36, 20, 29], [48, 29, 38], [58, 36, 47], [76, 49, 60]], ring: [[196, 126, 128], [214, 148, 146], [230, 172, 166]], plank: [[178, 124, 118], [216, 164, 156], [227, 180, 171], [238, 200, 190]] },
  pale_oak: { bark: [[66, 57, 55], [82, 72, 69], [96, 86, 82], [114, 104, 100]], ring: [[208, 196, 192], [226, 216, 212], [242, 234, 230]], plank: [[178, 164, 162], [214, 202, 199], [227, 217, 214], [240, 232, 229]] },
  mangrove: { bark: [[58, 43, 27], [74, 56, 36], [90, 69, 44], [108, 84, 56]], ring: [[96, 38, 34], [122, 52, 46], [146, 68, 58]], plank: [[82, 34, 32], [108, 46, 42], [122, 56, 50], [140, 70, 62]] },
  poplar: { bark: [[92, 90, 76], [126, 124, 106], [150, 148, 128], [172, 170, 150]], ring: [[176, 160, 112], [198, 184, 138], [216, 204, 162]], plank: [[150, 132, 84], [190, 172, 118], [204, 188, 136], [220, 206, 158]] },
};

function woods(make: Make): void {
  const r = new Random(0x6c0b);
  for (const [w, c] of Object.entries(WOODS)) {
    make(`${w}_log`, (t) => {
      const n = smooth(r, 8, 3), m = smooth(r, 4, 8);
      each(t, (x, y) => scale(pick(c.bark, 0.5 + n(x, y) * 0.42 + m(x, y) * 0.16), grain(r, 0.045)));
      // Each has a bark of its own: bands across a cherry, dark diamonds on a poplar, long furrows on the others.
      if (w === 'cherry') for (let i = 0; i < 8; i++) { const x = r.nextInt(S), y = (i * 2 + r.nextInt(2)) % S, len = 2 + r.nextInt(4); for (let k = 0; k < len; k++) t.set(wrap(x + k), y, k === 0 ? c.bark[0] : [98, 66, 76]); }
      else if (w === 'poplar') for (const [x, y] of [[2, 2], [9, 5], [5, 10], [13, 12], [12, 0]]) for (const [dx, dy] of [[0, -1], [-1, 0], [0, 0], [1, 0], [0, 1]]) t.set(wrap(x + dx), wrap(y + dy), scale(dx === 0 && dy === 0 ? [48, 46, 38] : c.bark[0], grain(r, 0.05)));
      else for (let i = 0; i < 7; i++) { const x = (i * 5 + r.nextInt(3)) % S, y = r.nextInt(S), len = 5 + r.nextInt(8); for (let k = 0; k < len; k++) { t.set(wrap(x + ((k >> 2) & 1)), wrap(y + k), c.bark[0]); t.set(wrap(x + 1 + ((k >> 2) & 1)), wrap(y + k), c.bark[3]); } }
    });
    make(`${w}_log_top`, (t) => each(t, (x, y) => {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), k = Math.floor(d + 0.5);
      if (k >= 8) return scale(c.bark[1 + ((x * 3 + y) & 1)], grain(r, 0.06));
      return scale(k === 7 ? c.ring[0] : k & 1 ? c.ring[2] : k === 0 ? c.ring[0] : c.ring[1], grain(r, 0.035));
    }));
    make(`${w}_planks`, (t) => boards(t, r, c.plank, w === 'cherry' ? 2 : w === 'pale_oak' ? 1 : 0));
  }
  const B: RGB[] = [[132, 116, 44], [172, 152, 64], [194, 174, 82], [214, 196, 108]], G: RGB[] = [[74, 88, 28], [106, 124, 42], [130, 148, 56], [156, 172, 78]];
  // Canes side by side, their joints at different heights.
  const canes = (t: Tile, tones: RGB[]) => each(t, (x, y) => {
    const c = x >> 2, joint = [3, 11, 7, 14][c];
    if (y === joint) return scale(tones[0], grain(r, 0.04));
    if (y === wrap(joint + 1)) return scale(tones[3], grain(r, 0.03));
    return scale([tones[1], tones[3], tones[2], tones[0]][x & 3], grain(r, 0.035));
  });
  const ends = (t: Tile, tones: RGB[]) => each(t, (x, y) => {
    const dx = (x & 3) - 1.5, dy = (y & 3) - 1.5, d = Math.hypot(dx, dy);
    return scale(d > 2 ? tones[0] : d > 1 ? tones[2] : [98, 82, 40], grain(r, 0.05));
  });
  make('bamboo_block', (t) => canes(t, G)); make('bamboo_block_top', (t) => ends(t, G));
  make('bamboo_planks', (t) => each(t, (x, y) => {
    const row = y >> 2, by = y & 3;
    return scale(by === 3 ? B[0] : x === [2, 10, 6, 13][row] ? B[1] : x === [3, 11, 7, 14][row] ? B[3] : by === 0 ? B[3] : B[2], grain(r, 0.03));
  }));
  make('bamboo_mosaic', (t) => each(t, (x, y) => {
    // Squares of short strips, lying across and along by turns.
    const across = ((x >> 3) + (y >> 3)) & 1, a = across ? y & 7 : x & 7, b = across ? x & 7 : y & 7;
    return scale(b === 7 || (a & 3) === 3 ? B[0] : (a & 3) === 0 ? B[3] : a < 4 ? B[2] : B[1], grain(r, 0.03));
  }));
}
/** Boards four pixels high, with a joint each. `fine`: how much of their grain shows. */
function boards(t: Tile, r: Random, p: RGB[], fine: number): void {
  const n = smooth(r, 3, 16);
  each(t, (x, y) => {
    const row = y >> 2, by = y & 3, end = [11, 4, 14, 7][row];
    if (by === 3) return scale(p[0], grain(r, 0.04));
    if (x === end) return scale(p[0], 1.1);
    return scale(pick(p.slice(1), (by === 0 ? 0.8 : 0.46) + n(x, y) * (0.3 - fine * 0.06)), grain(r, 0.025));
  });
  for (let i = 0; i < 6; i++) { const row = i & 3, x = r.nextInt(12), y = row * 4 + 1 + r.nextInt(2), len = 2 + r.nextInt(3); for (let k = 0; k < len; k++) t.set(x + k, y, scale(p[1], 0.94)); }
}

function foliage(make: Make): void {
  const r = new Random(0x1eaf);
  /** Clumps of leaves lit from above, with gaps between them. */
  const crown = (t: Tile, tones: RGB[], gap: number, tint = false): void => {
    const n = smooth(r, 5, 5), m = smooth(r, 9, 9), h = (x: number, y: number) => n(x, y) * 0.55 + m(x, y) * 0.75;
    each(t, (x, y) => {
      const v = h(x, y), lit = (v - h(x, wrap(y - 1))) * 0.6;
      if (v < -gap) { t.set(x, y, scale(tones[0], 0.55), 0); return null; }
      const c = scale(pick(tones, 0.5 + v * 0.62 + lit), grain(r, 0.06));
      if (tint) { t.set(x, y, [c[0], c[0], c[0]], 128); return null; }
      return c;
    });
  };
  make('cherry_leaves', (t) => { crown(t, [[186, 108, 146], [218, 146, 178], [236, 176, 202], [248, 204, 222], [255, 228, 238]], 0.3); for (let i = 0; i < 7; i++) t.set(r.nextInt(S), r.nextInt(S), [168, 78, 118]); });
  make('pale_oak_leaves', (t) => crown(t, [[84, 92, 82], [104, 113, 100], [122, 131, 117], [142, 150, 136], [164, 171, 158]], 0.3));
  make('mangrove_leaves', (t) => crown(t, [[86, 86, 86], [118, 118, 118], [146, 146, 146], [174, 174, 174], [206, 206, 206]], 0.32, true));
  make('orange_poplar_leaves', (t) => crown(t, [[158, 72, 20], [200, 98, 28], [226, 126, 38], [244, 158, 58], [252, 192, 96]], 0.3));
  make('red_poplar_leaves', (t) => crown(t, [[104, 24, 22], [142, 34, 28], [174, 48, 36], [202, 72, 48], [226, 108, 72]], 0.3));
  make('yellow_poplar_leaves', (t) => crown(t, [[164, 118, 20], [204, 154, 30], [230, 184, 46], [246, 210, 76], [254, 232, 128]], 0.3));
  const young = (name: string, bark: RGB, tones: RGB[], blobs: [number, number, number][], from: number) => make(name, (t) => {
    clear(t);
    for (let y = from; y < S; y++) { t.set(7, y, scale(bark, 1.12 * grain(r, 0.06))); t.set(8, y, scale(bark, 0.82 * grain(r, 0.06))); }
    line(t, r, 9, from + 3, 11, from + 1, bark); line(t, r, 6, from + 4, 4, from + 2, bark);
    each(t, (x, y) => {
      let k = 9; for (const [bx, by, br] of blobs) k = Math.min(k, Math.hypot(x + 0.5 - bx, y + 0.5 - by) / br);
      if (k > 1 || (k > 0.72 && r.next() < 0.3)) return null;
      return scale(pick(tones, 0.86 - k * 0.36 - y * 0.02 + (r.next() - 0.5) * 0.34), grain(r, 0.04));
    });
  });
  young('cherry_sapling', [70, 42, 52], [[198, 116, 152], [228, 154, 184], [246, 188, 210], [255, 220, 234]], [[8, 5, 4.4], [4.4, 7.4, 2.7], [11.8, 7, 2.9]], 9);
  young('pale_oak_sapling', [100, 88, 84], [[92, 102, 90], [118, 128, 114], [142, 151, 137], [170, 177, 164]], [[8, 4.6, 4], [4.6, 7.4, 3], [11.4, 7.6, 3]], 9);
  young('poplar_sapling', [146, 142, 120], [[184, 86, 24], [222, 122, 36], [242, 160, 60], [252, 206, 104]], [[8, 3.4, 2.6], [8, 6.2, 3.1], [8, 8.8, 2.7]], 11);
  // A mangrove's young: a long green pod under two leaves; on the tree it hangs from its cap.
  make('mangrove_propagule', (t) => {
    clear(t);
    const g: RGB[] = [[46, 90, 32], [66, 120, 42], [92, 150, 56], [128, 182, 76]];
    for (let y = 6; y < S; y++) { t.set(7, y, scale(g[y > 12 ? 1 : 3], grain(r, 0.04))); t.set(8, y, scale(g[y > 12 ? 0 : 1], grain(r, 0.04))); }
    draw(t, ['.dc........cd..', 'dccb......bccd.', '.bccb....bccb..', '..abcb..bcba...', '....abccba.....', '......aa.......'], { a: g[0], b: g[1], c: g[2], d: g[3] }, 0, 1);
  });
  make('mangrove_propagule_hanging', (t) => {
    clear(t);
    const g: RGB[] = [[52, 98, 36], [76, 132, 48], [108, 164, 64], [146, 196, 88]];
    draw(t, ['......abba......', '.....abccba.....', '......dccb......'], { a: [96, 72, 40], b: [126, 98, 56], c: [152, 122, 74], d: [170, 140, 88] });
    for (let y = 3; y < 15; y++) { t.set(7, y, scale(g[y > 11 ? 1 : 3], grain(r, 0.04))); t.set(8, y, scale(g[y > 11 ? 0 : 1], grain(r, 0.04))); if (y > 5 && y < 12) t.set(9, y, g[0]); }
    t.set(7, 15, g[0]);
  });
}

const MUD: RGB[] = [[44, 42, 46], [54, 51, 55], [62, 59, 63], [74, 70, 74]];
const PALE: RGB[] = [[92, 98, 88], [108, 115, 102], [124, 131, 117], [142, 149, 134], [164, 170, 156]];
function ground(make: Make): void {
  const r = new Random(0x30dd);
  const mud = (t: Tile) => { const a = smooth(r, 4, 5), b = smooth(r, 8, 8); each(t, (x, y) => scale(pick(MUD, 0.5 + a(x, y) * 0.3 + b(x, y) * 0.26 + (a(x, y) - a(x, wrap(y - 1))) * 0.5), grain(r, 0.03))); for (let i = 0; i < 6; i++) t.set(r.nextInt(S), r.nextInt(S), [104, 100, 106]); };
  make('mud', mud);
  const RT: RGB[] = [[56, 42, 28], [76, 58, 38], [96, 74, 48], [118, 94, 64]];
  const roots = (t: Tile, seed: number) => {
    // Roots that cross each other, thicker below, light on the side of the light.
    const q = new Random(seed);
    for (const [x0, x1] of [[1, 6], [5, 2], [8, 13], [12, 9], [15, 12], [10, 15]]) for (let y = 0; y < S; y++) {
      const x = Math.round(x0 + (x1 - x0) * y / 15 + Math.sin(y * 0.8 + x0) * 0.8);
      t.set(wrap(x), y, scale(RT[3], grain(q, 0.06))); t.set(wrap(x + 1), y, scale(RT[1], grain(q, 0.06)));
      if (y % 7 === x0 % 7) t.set(wrap(x), y, RT[0]);
    }
  };
  const ring = (t: Tile) => { for (const [x, y] of [[3, 3], [11, 2], [7, 7], [2, 11], [12, 10], [7, 14]]) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const d = Math.hypot(dx, dy); if (d < 2.3) t.set(wrap(x + dx), wrap(y + dy), scale(RT[d > 1.6 ? 1 : d > 0.8 ? 3 : 2], grain(r, 0.06))); } for (const [a, b, c, d] of [[3, 3, 7, 7], [11, 2, 7, 7], [12, 10, 7, 14], [2, 11, 7, 7]]) line(t, r, a, b, c, d, RT[1]); };
  make('mangrove_roots_side', (t) => { clear(t); roots(t, 5); }); make('mangrove_roots_top', (t) => { clear(t); ring(t); });
  make('muddy_mangrove_roots_side', (t) => { mud(t); roots(t, 5); }); make('muddy_mangrove_roots_top', (t) => { mud(t); ring(t); });
  const MY: RGB[] = [[92, 80, 86], [108, 94, 102], [124, 110, 118], [146, 132, 140]];
  make('mycelium_top', (t) => { const a = smooth(r, 7, 7); each(t, (x, y) => scale(pick(MY, 0.5 + a(x, y) * 0.5), grain(r, 0.07))); for (let i = 0; i < 12; i++) t.set(r.nextInt(S), r.nextInt(S), [168, 156, 164]); });
  make('mycelium_side', (t) => {
    each(t, () => scale([134, 96, 67], grain(r, 0.14)));
    for (let i = 0; i < 26; i++) t.set(r.nextInt(S), r.nextInt(S), scale([98, 70, 49], grain(r, 0.08)));
    for (let x = 0; x < S; x++) { const d = [3, 2, 3, 4, 3, 2, 4, 3, 3, 2, 3, 5, 3, 2, 3, 4][x]; for (let y = 0; y < d; y++) t.set(x, y, scale(MY[y === d - 1 ? 0 : y === 0 ? 3 : 2], grain(r, 0.05))); }
  });
  make('pale_moss_block', (t) => { const a = smooth(r, 5, 5), b = smooth(r, 9, 9); each(t, (x, y) => scale(pick(PALE, 0.5 + a(x, y) * 0.3 + b(x, y) * 0.42 + (b(x, y) - b(x, wrap(y - 1))) * 0.35), grain(r, 0.04))); });
  const hang = (t: Tile, reach: (x: number) => number, up: boolean) => { clear(t); for (let x = 0; x < S; x++) { const n = reach(x); for (let k = 0; k < n; k++) { const y = up ? 15 - k : k; if (k > 1 && k < n - 1 && (x * 5 + k * 3) % 7 === 0) continue; t.set(x, y, scale(PALE[k === n - 1 ? 4 : 1 + ((x + (k >> 1)) % 3)], grain(r, 0.06))); } } };
  make('pale_moss_carpet_side_small', (t) => hang(t, (x) => [4, 6, 3, 5, 7, 4, 3, 6, 5, 8, 4, 3, 5, 6, 4, 3][x], true));
  make('pale_moss_carpet_side_tall', (t) => hang(t, (x) => [14, 16, 12, 16, 15, 11, 16, 13, 16, 16, 12, 15, 10, 16, 14, 12][x], true));
  const strands = (t: Tile, ends: number[]) => { clear(t); [2, 4, 5, 7, 8, 10, 12, 13].forEach((x, i) => { for (let y = 0; y < ends[i]; y++) t.set(x + (((y + i * 3) >> 2) & 1), y, scale(PALE[1 + ((y + i) % 4)], grain(r, 0.06))); }); };
  make('pale_hanging_moss', (t) => strands(t, [16, 16, 16, 16, 16, 16, 16, 16])); make('pale_hanging_moss_tip', (t) => strands(t, [7, 12, 5, 14, 10, 13, 6, 9]));
  make('powder_snow', (t) => { const a = smooth(r, 5, 5); each(t, (x, y) => scale(pick([[222, 236, 244], [238, 247, 250], [248, 253, 253], [255, 255, 255]], 0.62 + a(x, y) * 0.5), grain(r, 0.012))); for (let i = 0; i < 8; i++) t.set(r.nextInt(S), r.nextInt(S), [206, 224, 238]); });

  // Petals and leaves: four quarters, each with its own small group.
  const spray = (name: string, one: (t: Tile, x: number, y: number, k: number) => void) => make(name, (t) => { clear(t); [[2, 2], [5, 5], [3, 9], [6, 12], [10, 9], [13, 12], [11, 2], [13, 5]].forEach(([x, y], k) => one(t, x, y, k)); });
  const PINK: RGB[] = [[222, 130, 172], [246, 176, 206], [255, 214, 230], [250, 224, 120]];
  const four = (t: Tile, x: number, y: number, c: RGB[]) => { for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) dot(t, x + dx, y + dy, scale(dy < 0 ? c[2] : dy > 0 ? c[0] : c[1], grain(r, 0.03))); dot(t, x, y, c[3]); };
  spray('pink_petals', (t, x, y) => { four(t, x, y, PINK); dot(t, x + 1, y + 1, PINK[0]); });
  spray('wildflowers', (t, x, y, k) => four(t, x, y, k & 1 ? [[222, 214, 200], [246, 242, 230], [255, 255, 250], [244, 196, 60]] : [[214, 152, 30], [244, 196, 48], [255, 226, 96], [200, 116, 24]]));
  spray('leaf_litter', (t, x, y, k) => { const c: RGB[] = k & 1 ? [[104, 66, 36], [142, 92, 48], [176, 120, 66]] : [[118, 78, 34], [160, 108, 46], [194, 142, 74]]; for (const [dx, dy, i] of [[0, 0, 1], [1, 0, 2], [-1, 0, 0], [0, -1, 2], [0, 1, 0], [1, -1, 2], [-1, 1, 0], [k & 2 ? -2 : 2, 0, 1]]) dot(t, x + dx, y + dy, scale(c[i], grain(r, 0.06))); });
  make('petal_stem', (t) => { clear(t); each(t, (x, y) => scale(x & 1 ? STEM : [94, 150, 60], grain(r, 0.08) * (y > 12 ? 0.85 : 1))); });
}

const RESIN: RGB[] = [[176, 62, 10], [212, 86, 14], [238, 114, 24], [250, 146, 46], [255, 188, 96]];
function resin(make: Make): void {
  const r = new Random(0x4e51);
  make('resin_block', (t) => { const at = cells([[2, 3], [7, 1], [12, 3], [4, 8], [10, 7], [15, 9], [1, 13], [7, 13], [12, 13]]); each(t, (x, y) => { const c = at(x, y); return scale(c.edge < 0.7 ? RESIN[1] : pick(RESIN, 0.86 - c.near * 0.12 - (y & 1) * 0.04), grain(r, 0.025)); }); });
  make('resin_bricks', (t) => brickwork(t, r, [RESIN[1], RESIN[2], RESIN[2], RESIN[3]], RESIN[0]));
  make('chiseled_resin_bricks', (t) => { dressed(t, r, RESIN); draw(t, ['', '', '', '...dddddddddd...', '..dhhhhhhhhhhd..', '..dh.dd..dd.hd..', '..dh.dd..dd.hd..', '..dh........hd..', '..dh..dddd..hd..', '..dh.dddddd.hd..', '..dhhhhhhhhhhd..', '...dddddddddd...'], { d: RESIN[0], h: RESIN[4] }); });
  make('resin_clump', (t) => { clear(t); const n = smooth(r, 4, 4), m = smooth(r, 7, 7); each(t, (x, y) => { const v = n(x, y) * 0.9 + m(x, y) * 0.55, e = Math.min(x, y, 15 - x, 15 - y); return v < (e < 1 ? 0.3 : -0.06) ? null : scale(pick(RESIN, v < 0.05 ? 0.08 : 0.4 + v * 0.6), grain(r, 0.03)); }); });
  make('resin_brick', (t) => { clear(t); draw(t, ['.........aaa....', '.......aabbba...', '.....aabbbbbca..', '...aabbbbbcccd..', '..abbbbbcccccd..', '..acbbcccccdd...', '..acccccccdd....', '...dcccddd......', '....ddd.........'], { a: RESIN[4], b: RESIN[3], c: RESIN[2], d: RESIN[0] }, 0, 3); });
  // The heart: a hollow in the wood with resin in it, dark, dull, or burning.
  const P = WOODS.pale_oak, CORE: Record<string, RGB[]> = { '': [[38, 32, 32], [54, 46, 46], [70, 60, 59]], _dormant: [[92, 44, 18], [134, 62, 20], [170, 84, 30]], _awake: [[214, 88, 12], [250, 142, 32], [255, 214, 120]] };
  for (const [end, core] of Object.entries(CORE)) {
    make(`creaking_heart${end}`, (t) => {
      const q = new Random(0x77), n = smooth(q, 8, 3);
      each(t, (x, y) => scale(pick(P.bark, 0.5 + n(x, y) * 0.5), grain(q, 0.05)));
      each(t, (x, y) => { const d = Math.hypot((x - 7.5) * 1.15, y - 7.5) + Math.sin(Math.atan2(y - 7.5, x - 7.5) * 5) * 0.7; return d > 5.6 ? null : d > 4.7 ? P.bark[0] : scale(core[d > 3.2 ? 0 : d > 1.6 ? 1 : 2], grain(q, 0.06)); });
      if (end) for (const [a, b, c, d] of [[2, 2, 4, 4], [13, 2, 11, 4], [2, 13, 4, 11], [13, 13, 11, 11], [7, 0, 7, 2], [8, 13, 8, 15]]) line(t, q, a, b, c, d, core[1]);
    });
    make(`creaking_heart_top${end}`, (t) => { const q = new Random(0x78); each(t, (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), k = Math.floor(d + 0.5); return scale(k >= 8 ? P.bark[1 + ((x + y) & 1)] : k > 4 ? P.ring[k & 1 ? 2 : 0] : k > 3 ? P.bark[0] : core[k > 2 ? 0 : k > 1 ? 1 : 2], grain(q, 0.04)); }); });
  }
}

const REEF: Record<string, RGB[]> = {
  tube: [[32, 56, 142], [46, 82, 190], [66, 112, 222], [112, 158, 246]], brain: [[148, 58, 108], [190, 82, 146], [216, 114, 174], [242, 162, 206]], bubble: [[118, 20, 118], [158, 28, 156], [188, 46, 184], [226, 98, 220]],
  fire: [[126, 22, 30], [166, 34, 42], [198, 54, 56], [232, 98, 88]], horn: [[166, 142, 28], [206, 180, 44], [230, 208, 74], [250, 236, 130]],
};
const DEAD: RGB[] = [[96, 90, 86], [118, 112, 108], [134, 128, 124], [158, 152, 148]];
function sea(make: Make): void {
  const r = new Random(0x5ea0);
  let salt = 0;
  for (const [kind, live] of Object.entries(REEF)) {
    salt++;
    for (const dead of [false, true]) {
      const c = dead ? DEAD : live, p = dead ? 'dead_' : '', q = () => new Random(0x9c0 + salt);
      make(`${p}${kind}_coral_block`, (t) => {
        const k = q(), a = smooth(k, 5, 5), b = smooth(k, 9, 9), at = cells([[2, 2], [7, 1], [12, 3], [4, 6], [9, 6], [14, 8], [1, 10], [6, 11], [11, 11], [3, 15], [15, 14], [9, 15]]);
        each(t, (x, y) => {
          const v = a(x, y) * 0.5 + b(x, y) * 0.4;
          if (kind === 'brain') return scale(Math.abs(Math.sin(x * 0.75 + a(x, y) * 5) + Math.sin(y * 0.75 + b(x, y) * 4)) < 0.42 ? c[0] : pick(c.slice(1), 0.5 + v), grain(k, 0.03));
          if (kind === 'bubble') { const e = at(x, y); return scale(e.near < 1.1 ? c[3] : e.edge < 0.8 ? c[0] : c[1 + (e.near < 2 ? 1 : 0)], grain(k, 0.03)); }
          if (kind === 'tube') { const e = at(x, y); return scale(e.near < 0.9 ? scale(c[0], 0.6) : e.near < 2 ? c[3] : pick(c, 0.4 + v), grain(k, 0.03)); }
          if (kind === 'horn') return scale(pick(c, 0.5 + v + ((x + y * 2) % 7 === 0 ? 0.3 : 0)), grain(k, 0.03));
          return scale(pick(c, 0.45 + v * 1.1 + (k.next() < 0.08 ? 0.4 : 0)), grain(k, 0.04));
        });
      });
      const branch = (t: Tile, k: Random, x0: number, y0: number, x1: number, y1: number, w = 1) => { line(t, k, x0, y0, x1, y1, c[1]); if (w > 1) line(t, k, x0 + 1, y0, x1 + 1, y1, c[2]); dot(t, x1, y1, c[3]); };
      make(`${p}${kind}_coral`, (t) => {
        clear(t); const k = q();
        if (kind === 'tube') for (const [x, y] of [[3, 7], [6, 2], [9, 5], [12, 8]]) { branch(t, k, 7, 15, x, y + 4, 2); for (let i = 0; i < 5; i++) { dot(t, x, y + i, c[1]); dot(t, x + 1, y + i, c[3]); dot(t, x + 2, y + i, c[2]); } dot(t, x + 1, y, scale(c[0], 0.6)); }
        else if (kind === 'brain') each(t, (x, y) => { const d = Math.hypot((x - 7.5) / 1.15, y - 9); if (d > 6 || y > 14) return null; return scale(Math.abs(Math.sin(x * 1.1) + Math.sin(y * 1.2)) < 0.5 ? c[0] : c[y < 7 ? 3 : 2], grain(k, 0.04)); });
        else if (kind === 'bubble') for (const [x, y, s] of [[4, 11, 2.4], [10, 12, 2.6], [7, 7, 2.6], [12, 7, 1.9], [3, 5, 1.7], [9, 3, 1.8]]) each(t, (px, py) => { const d = Math.hypot(px - x, py - y); return d > s ? null : scale(d < 0.8 ? c[3] : d > s - 0.8 ? c[0] : c[2], grain(k, 0.03)); });
        else if (kind === 'fire') { for (const [a, b, d, e] of [[7, 15, 7, 1], [7, 11, 3, 5], [7, 10, 12, 4], [4, 7, 1, 3], [11, 6, 14, 2], [7, 6, 5, 2], [7, 7, 10, 2], [5, 9, 2, 8], [10, 8, 14, 8]]) branch(t, k, a, b, d, e, 2); }
        else for (const [a, b, d, e] of [[7, 15, 7, 6], [7, 12, 2, 7], [7, 11, 13, 6], [2, 7, 1, 2], [13, 6, 14, 1], [7, 6, 4, 1], [7, 6, 10, 1], [4, 9, 4, 5], [11, 8, 11, 4]]) branch(t, k, a, b, d, e, 2);
      });
      make(`${p}${kind}_coral_fan`, (t) => {
        clear(t); const k = q();
        // Ribs spread from the middle of the foot, with webbing between them that each kind fills in its own way.
        for (let i = 0; i <= 8; i++) { const a = Math.PI * (0.06 + i * 0.11), len = 13 + (i % 3); line(t, k, 7.5, 15, 7.5 + Math.cos(a) * len * 0.62, 15 - Math.sin(a) * len, c[1 + (i % 3)]); }
        each(t, (x, y) => {
          const dx = (x - 7.5) / 0.62, dy = 15 - y, d = Math.hypot(dx, dy), step = kind === 'tube' ? 3 : kind === 'brain' ? 2 : kind === 'bubble' ? 4 : kind === 'fire' ? 3.4 : 2.6;
          if (d > 14.6 || dy < 1 || d % step > 1 || k.next() < 0.12) return null;
          return scale(d > 12 ? c[3] : kind === 'horn' ? c[2] : c[(x + y) & 1], grain(k, 0.05));
        });
      });
    }
  }
  const K: RGB[] = [[58, 74, 22], [82, 102, 30], [108, 130, 40], [142, 160, 62]];
  // Kelp sways as one, so that a whole stalk of it hangs together from cell to cell.
  for (let f = 0; f < 4; f++) for (const plant of [true, false]) make(`kelp_${plant ? 'plant_' : ''}${f}`, (t) => {
    clear(t); const k = new Random(0x6e1), at = (y: number) => 7 + Math.round(Math.sin((y / 16 + f / 4) * Math.PI * 2) * 1.1), from = plant ? 0 : 5;
    for (let y = from; y < S; y++) { t.set(at(y), y, scale(K[1], grain(k, 0.05))); t.set(at(y) + 1, y, scale(K[0], grain(k, 0.05))); }
    for (const [y, dir, len] of [[14, 1, 5], [11, -1, 5], [8, 1, 4], [5, -1, 4], [2, 1, 5], [-1, -1, 5]] as const) for (let i = 1; i <= len; i++) { const yy = y - (i >> 1); if (yy < (plant ? 0 : 6 - i)) continue; dot(t, at(y & 15) + (dir > 0 ? 1 : 0) + dir * i, yy, scale(K[i === len ? 3 : 2], grain(k, 0.05))); dot(t, at(y & 15) + (dir > 0 ? 1 : 0) + dir * i, yy + 1, scale(K[1], grain(k, 0.05))); }
    if (!plant) { dot(t, at(4), 4, K[3]); dot(t, at(4) + 1, 3, K[3]); dot(t, at(4), 5, K[2]); }
  });
  make('kelp_item', (t) => { clear(t); for (let y = 1; y < S; y++) { const x = 7 + Math.round(Math.sin(y * 0.45) * 1.4); t.set(x, y, K[1]); t.set(x + 1, y, K[0]); if (y % 3 === 1) for (const d of [-1, 1]) for (let i = 1; i < 5; i++) dot(t, x + (d > 0 ? 1 : 0) + d * i, y - (i >> 1), scale(K[i > 3 ? 3 : 2], grain(r, 0.05))); } });
  const dry: RGB[] = [[34, 38, 24], [50, 54, 32], [66, 72, 42], [86, 92, 56]];
  make('dried_kelp', (t) => { clear(t); each(t, (x, y) => (x < 3 || x > 12 || y < 2 || y > 13 || (x + y) % 9 === 0 && (x < 4 || x > 11) ? null : scale(pick(dry, 0.4 + Math.sin(x * 1.7 + y * 0.6) * 0.3), grain(r, 0.07)))); });
  make('dried_kelp_top', (t) => { const a = smooth(r, 6, 6); each(t, (x, y) => scale(pick(dry, 0.45 + a(x, y) * 0.6), grain(r, 0.07))); });
  make('dried_kelp_side', (t) => { const a = smooth(r, 3, 8); each(t, (x, y) => scale(y % 5 === 4 ? dry[0] : x === 3 || x === 12 ? [128, 104, 62] : pick(dry, 0.5 + a(x, y) * 0.5), grain(r, 0.06))); });
  // Pickle skin in the middle, its top beside it, and the glowing tuft at the foot of the tile.
  const PK: RGB[] = [[62, 74, 30], [82, 96, 40], [104, 120, 54], [136, 150, 78]];
  make('sea_pickle', (t) => { each(t, (x, y) => scale(pick(PK, 0.5 + ((x * 5 + y * 7) % 11 - 5) * 0.08), grain(r, 0.05))); for (let y = 7; y < 11; y++) for (let x = 8; x < 12; x++) t.set(x, y, x > 8 && x < 11 && y > 7 && y < 10 ? [232, 240, 168] : PK[3]); for (let y = 12; y < 16; y++) for (let x = 1; x < 4; x++) t.set(x, y, (x + y) & 1 ? [236, 246, 176] : [196, 220, 130], (x === 2 || y > 13) ? 255 : 0); });
  make('sea_pickle_item', (t) => { clear(t); for (const [x, y, h] of [[3, 7, 7], [8, 4, 10]]) { for (let j = 0; j < h; j++) for (let i = 0; i < 5; i++) t.set(x + i, y + j, scale(PK[i === 0 ? 3 : i === 4 ? 0 : 2 - ((i + j) % 4 === 0 ? 1 : 0)], grain(r, 0.04))); for (let i = 1; i < 4; i++) { t.set(x + i, y - 1, [220, 234, 156]); t.set(x + i, y - 2 - (i & 1), [244, 250, 200]); } } });
  for (const [f, c] of [['ochre', [[228, 184, 108], [246, 214, 148], [252, 234, 182], [255, 250, 222]]], ['verdant', [[176, 214, 172], [204, 234, 196], [224, 246, 214], [244, 255, 236]]], ['pearlescent', [[212, 180, 206], [232, 206, 226], [244, 226, 238], [255, 246, 250]]]] as [string, RGB[]][]) {
    make(`${f}_froglight_side`, (t) => { const a = smooth(r, 4, 6); each(t, (x, y) => scale(y === 0 || y === 15 ? c[0] : (y === 5 || y === 10) ? c[1] : pick(c, 0.68 + a(x, y) * 0.42), grain(r, 0.02))); });
    make(`${f}_froglight_top`, (t) => { const a = smooth(r, 4, 4); each(t, (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return scale(d > 7 ? c[0] : d > 6 ? c[1] : d > 3.6 && d < 4.6 ? c[1] : pick(c, 0.76 + a(x, y) * 0.4), grain(r, 0.02)); }); });
  }
}

function plants(make: Make): void {
  const r = new Random(0x91a7);
  const stalk = (t: Tile, top: number, c: RGB = STEM) => { for (let y = top; y < S; y++) t.set(7, y, scale(c, grain(r, 0.08))); };
  const petals = (t: Tile, rows: string[], key: Key, y0: number, x0 = 0) => draw(t, rows, key, x0, y0);
  make('bush', (t) => { clear(t); for (let i = 0; i < 16; i++) { let x = 6 + r.nextInt(5), y = 15; const dir = i & 1 ? 1 : -1, h = 6 + r.nextInt(8); for (let k = 0; k < h; k++) { const v = 96 + r.next() * 110; if (x >= 0 && x < S) { t.set(x, y, [v, v, v], 128); if (k > 2) t.set(Math.max(0, Math.min(15, x + dir)), y, [v * 0.85, v * 0.85, v * 0.85], 128); } y--; if (r.next() < 0.6) x += dir; } } });
  make('firefly_bush', (t) => { clear(t); const g: RGB[] = [[34, 62, 30], [48, 86, 38], [70, 112, 50]]; for (let i = 0; i < 15; i++) { let x = 5 + r.nextInt(7), y = 15; const dir = i & 1 ? 1 : -1, h = 5 + r.nextInt(9); for (let k = 0; k < h; k++) { dot(t, x, y, scale(g[k * 3 / h | 0], grain(r, 0.08))); if (k & 1) dot(t, x + dir, y, scale(g[1], grain(r, 0.08))); y--; if (r.next() < 0.6) x += dir; } } for (const [x, y] of [[3, 6], [11, 4], [7, 9], [13, 9], [5, 12]]) t.set(x, y, [240, 252, 138]); });
  const dry = (name: string, n: number, lo: number, hi: number) => make(name, (t) => { clear(t); const c: RGB[] = [[146, 112, 62], [180, 144, 84], [208, 176, 112]]; for (let i = 0; i < n; i++) { let x = 3 + r.nextInt(10); const h = lo + r.nextInt(hi - lo + 1), lean = r.next() < 0.5 ? -1 : 1; for (let k = 0; k < h; k++) { dot(t, x, 15 - k, scale(c[Math.min(2, k * 3 / h | 0)], grain(r, 0.07))); if (k > h * 0.55 && r.next() < 0.5) x += lean; } } });
  dry('short_dry_grass', 9, 4, 9); dry('tall_dry_grass', 11, 8, 15);
  make('cactus_flower', (t) => { clear(t); petals(t, ['....d......d....', '...dcc.dd.ccd...', '...ccbccccbcc...', '....cbbccbbc....', '.d.cccbeebccc.d.', 'dccccbeffebccccd', '.cbbbbeffebbbbc.', '..cccbbeebbccc..', '....abbaabba....', '.....aaaaaa.....'], { a: [150, 44, 88], b: [196, 66, 116], c: [230, 104, 148], d: [250, 166, 194], e: [238, 188, 80], f: [255, 232, 140] }, 6); });
  make('red_shrub', (t) => { clear(t); const c: RGB[] = [[108, 26, 24], [148, 38, 30], [184, 58, 40], [214, 92, 60]]; for (const [x, y] of [[3, 5], [12, 4], [7, 2], [5, 8], [10, 7]]) line(t, r, 7, 15, x, y, [96, 62, 40]); each(t, (x, y) => { const d = Math.min(Math.hypot(x - 4, y - 6), Math.hypot(x - 11.5, y - 5.5), Math.hypot(x - 7.5, y - 3.5), Math.hypot(x - 7.5, y - 8.5)); return d > 3.4 || r.next() < 0.28 ? null : scale(pick(c, 0.9 - y * 0.05 + (r.next() - 0.5) * 0.4), grain(r, 0.05)); }); });
  make('closed_eyeblossom', (t) => { clear(t); stalk(t, 7, [84, 92, 80]); petals(t, ['......aa........', '.....abba.......', '....abccba......', '....abccba......', '.....abba.......'], { a: [92, 88, 92], b: [124, 118, 124], c: [152, 146, 150] }, 3); dot(t, 6, 11, [104, 112, 98]); dot(t, 8, 12, [104, 112, 98]); });
  make('open_eyeblossom', (t) => { clear(t); stalk(t, 7, [84, 92, 80]); petals(t, ['....a.....a.....', '...aba...aba....', '....abb.bba.....', '.....bfffb......', '..aabbfgfbbaa...', '.....bfffb......', '....abb.bba.....', '....a.....a.....'], { a: [110, 106, 112], b: [168, 160, 164], f: [244, 118, 26], g: [255, 206, 92] }, 1); dot(t, 6, 12, [104, 112, 98]); dot(t, 8, 13, [104, 112, 98]); });
  const simple = (name: string, rows: string[], key: Key, y0: number, stem: RGB = STEM) => make(name, (t) => { clear(t); stalk(t, y0 + rows.length - 1, stem); dot(t, 6, 13, stem); dot(t, 5, 12, stem); dot(t, 8, 14, stem); dot(t, 9, 13, stem); draw(t, rows, key, 4, y0); });
  simple('golden_dandelion', ['..ada..', '.adbda.', 'adbcbda', '.dbcbd.', '.adbda.', '..aaa..'], { a: [214, 138, 20], b: [255, 226, 92], c: [255, 252, 210], d: [250, 190, 40] }, 4, [186, 142, 40]);
  simple('wither_rose', ['..bcb..', '.bcdcb.', '.cbabc.', '.abcba.', '..aba..'], { a: [16, 14, 16], b: [34, 30, 34], c: [54, 48, 52], d: [78, 70, 74] }, 4, [50, 60, 36]);
  simple('torchflower', ['..d....', '..dc.d.', '.dcbcc.', '.cbabcd', '.cbabc.', '..bab..', '..eae..'], { a: [176, 58, 24], b: [226, 104, 30], c: [248, 162, 46], d: [255, 224, 110], e: [58, 110, 70] }, 2, [44, 96, 72]);
  const S1: RGB = [58, 118, 34];
  make('sunflower_bottom', (t) => { clear(t); for (let y = 0; y < S; y++) { t.set(7, y, scale(S1, 1.15)); t.set(8, y, scale(S1, 0.86)); } for (const [x, y, d] of [[6, 11, -1], [9, 8, 1], [6, 4, -1]] as const) for (let k = 0; k < 5; k++) { dot(t, x + d * k, y - (k >> 1), scale(S1, 1.3 * grain(r, 0.06))); dot(t, x + d * k, y + 1 - (k >> 1), scale(S1, 0.95 * grain(r, 0.06))); } });
  make('sunflower_top', (t) => { clear(t); for (let y = 6; y < S; y++) { t.set(7, y, scale(S1, 1.15)); t.set(8, y, scale(S1, 0.86)); } for (const [x, y, d] of [[6, 13, -1], [9, 11, 1]] as const) for (let k = 0; k < 4; k++) dot(t, x + d * k, y - (k >> 1), scale(S1, 1.25 * grain(r, 0.06))); });
  const Y: RGB[] = [[214, 148, 16], [244, 188, 28], [255, 220, 72]], N: RGB[] = [[62, 36, 16], [92, 56, 24], [126, 80, 36]];
  make('sunflower_front', (t) => { clear(t); each(t, (x, y) => { const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); if (d < 3.7) return scale(N[(x + y) & 1 ? 1 : d < 1.6 ? 2 : 0], grain(r, 0.06)); return d < 5.6 + Math.cos(a * 10) * 1.5 ? scale(Y[d < 4.6 ? 0 : Math.cos(a * 10) > 0.3 ? 2 : 1], grain(r, 0.04)) : null; }); });
  make('sunflower_back', (t) => { clear(t); each(t, (x, y) => { const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); if (d < 3.7) return scale(S1, (d < 2 ? 0.8 : 1.1) * grain(r, 0.05)); return d < 5.6 + Math.cos(a * 10) * 1.5 ? scale(Y[d < 4.6 ? 0 : 1], 0.9 * grain(r, 0.04)) : null; }); });
  const M: RGB[] = [[126, 60, 28], [172, 90, 40], [210, 126, 60], [236, 172, 104]], U: RGB[] = [[196, 176, 142], [222, 206, 174], [240, 228, 202]];
  make('shelf_mushroom_top', (t) => each(t, (x, y) => { const d = y + Math.sin(x * 0.5) * 0.9; return scale(d > 13 ? U[2] : d % 4 < 1.2 ? M[0] : d % 4 < 2.6 ? M[1] : M[2], grain(r, 0.05)); }));
  make('shelf_mushroom_bottom', (t) => each(t, (x) => scale(U[x % 3], grain(r, 0.03)))); make('shelf_mushroom_side', (t) => each(t, (_x, y) => scale((y & 3) === 0 ? M[3] : (y & 3) === 1 ? M[2] : U[1], grain(r, 0.04))));
  make('shelf_mushroom_item', (t) => { clear(t); for (const [cx, cy, w] of [[7, 6, 6], [8, 12, 5]]) for (let y = -3; y < 3; y++) for (let x = -w; x <= w; x++) { if (y < 0 && (x / w) ** 2 + (y / 3.4) ** 2 > 1) continue; if (y > 0 && Math.abs(x) > w - y) continue; dot(t, cx + x, cy + y, scale(y < -1 ? M[2] : y < 0 ? M[1] : y === 0 ? M[3] : U[y === 1 ? 1 : 0], grain(r, 0.05))); } });
  make('pale_moss_carpet_item', (t) => { clear(t); each(t, (x, y) => { const k = (y - 6) - Math.abs(x - 7.5) * 0.5; return k < -4 || k > 3 || y > 13 - Math.abs(x - 7.5) * 0.5 + 0.2 ? null : scale(pick(PALE, k > 2 ? 0.1 : 0.5 + (r.next() - 0.5) * 0.6), grain(r, 0.04)); }); });
  make('leaf_litter_item', (t) => { clear(t); for (const [x, y, a] of [[4, 5, 0], [10, 4, 1], [7, 9, 2], [12, 10, 0], [4, 12, 1]]) for (const [dx, dy, i] of [[0, 0, 1], [1, 0, 2], [-1, 0, 0], [2, -1, 2], [-2, 1, 0], [0, -1, 2], [0, 1, 0], [1, -1, 2], [-1, 1, 0], [1, 1, 1]]) dot(t, x + dx, y + dy, scale(([[104, 66, 36], [146, 96, 48], [186, 132, 70]] as RGB[])[i], grain(r, 0.06) * (1 + a * 0.08))); });
  const bunch = (name: string, sets: RGB[][]) => make(name, (t) => { clear(t); for (const [i, [x, y]] of [[5, 4], [11, 3], [4, 9], [10, 8]].entries()) { line(t, r, 8, 15, x, y, STEM); const c = sets[i % sets.length]; for (const [dx, dy, k] of [[0, -1, 2], [-1, 0, 1], [1, 0, 1], [0, 1, 0], [-1, -1, 2], [1, 1, 0], [1, -1, 1], [-1, 1, 0]]) dot(t, x + dx, y + dy, c[k]); dot(t, x, y, c[3]); } });
  bunch('pink_petals_item', [[[222, 130, 172], [246, 176, 206], [255, 214, 230], [250, 224, 120]]]);
  bunch('wildflowers_item', [[[214, 152, 30], [244, 196, 48], [255, 226, 96], [200, 116, 24]], [[222, 214, 200], [246, 242, 230], [255, 255, 250], [244, 196, 60]]]);
  void mixc;
}

export function paintGroves(make: Make): void { woods(make); foliage(make); ground(make); resin(make); sea(make); plants(make); }
