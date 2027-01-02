import { PAINTS, type Paint16 } from '../world/colourBlocks';
import { Random } from '../world/gen/random';
import { COPPER_TONES } from './copperTiles';
import { art } from './craftTiles';
import { each, grain, smooth } from './netherTiles';
import { clear, DYE_RGB, mixc, paintBed, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Painters of what restBlocks.ts adds: everything in sixteen colours, things of copper, and the blocks that do something. */

const S = 16;
const WHITE: RGB = [255, 255, 255];
const tone = (c: RGB, k: number): RGB => (k > 1 ? mixc(c, WHITE, (k - 1) * 0.9) : scale(c, k));
/** Glaze is a shade deeper and shinier than dye. */
const GLAZE: Record<Paint16, RGB> = {
  white: [240, 244, 242], orange: [226, 110, 24], magenta: [202, 84, 190], light_blue: [86, 176, 218], yellow: [238, 190, 54], lime: [142, 200, 40], pink: [236, 156, 182], gray: [84, 92, 98],
  light_gray: [158, 164, 164], cyan: [38, 136, 148], purple: [116, 46, 168], blue: [54, 70, 168], brown: [128, 84, 54], green: [98, 124, 42], red: [180, 50, 42], black: [36, 34, 42],
};

// --- Glazed terracotta: each colour has a pattern of its own, drawn so that four of them turned about a point close to one figure. ---
type Motif = (x: number, y: number) => number;
const nw = (x: number, y: number) => Math.hypot(x + 0.5, y + 0.5), se = (x: number, y: number) => Math.hypot(15.5 - x, 15.5 - y), ne = (x: number, y: number) => Math.hypot(15.5 - x, y + 0.5), sw = (x: number, y: number) => Math.hypot(x + 0.5, 15.5 - y);
const PATTERNS: Record<Paint16, { with: [RGB, RGB, RGB]; at: Motif }> = {
  // Petals round a golden heart.
  white: { with: [GLAZE.light_blue, GLAZE.yellow, GLAZE.blue], at: (x, y) => { const d = nw(x, y), a = Math.abs(Math.sin(Math.atan2(y + 0.5, x + 0.5) * 4)); return d < 3.2 ? 2 : d < 4.3 ? 3 : d < 6 + a * 6 ? (d > 4.8 + a * 6 ? 3 : a > 0.5 && d < 8 ? 1 : 0) : se(x, y) < 3.4 ? (se(x, y) < 2 ? 2 : 1) : 0; } },
  // Waves with a bright crest.
  orange: { with: [GLAZE.cyan, [252, 200, 120], [150, 62, 14]], at: (x, y) => { const w = (y + Math.round(Math.sin((x + 0.5) / 16 * Math.PI * 2) * 2.4) + 16) & 7; return w === 0 ? 2 : w < 3 ? 1 : w === 3 ? 3 : 0; } },
  // An arrow, as everyone knows it: it shows the way one looked when putting it down.
  magenta: { with: [[250, 196, 240], WHITE, [134, 40, 130]], at: (x, y) => { const c = Math.abs(x - 7.5), head = y >= 2 && y <= 8 && c <= y - 1.4, shaft = y > 8 && y < 14 && c < 2.6; const near = (y >= 1 && y <= 9 && c <= y + 0.2) || (y > 8 && y < 15 && c < 3.6); return head || shaft ? (c < 1 ? 2 : 1) : near ? 3 : (x + y) % 8 === 0 || (x - y + 16) % 8 === 0 ? 1 : 0; } },
  // Ripples going out from two corners.
  light_blue: { with: [WHITE, GLAZE.blue, [44, 122, 176]], at: (x, y) => { const d = Math.min(nw(x, y), se(x, y)), b = Math.floor(d) % 5; return d > 10.5 ? 2 : b === 0 ? 1 : b === 3 ? 3 : 0; } },
  // A sun in the corner and its rays.
  yellow: { with: [[255, 236, 150], [176, 112, 26], GLAZE.orange], at: (x, y) => { const d = sw(x, y), a = Math.atan2(15.5 - y, x + 0.5) * 180 / Math.PI; return d < 4.6 ? 3 : d < 5.7 ? 2 : Math.floor(a / 15) % 2 === 0 && d < 15 ? 1 : d > 18 ? 2 : 0; } },
  // Leaves on a winding stem.
  lime: { with: [[72, 128, 30], [222, 246, 140], GLAZE.yellow], at: (x, y) => { const s = Math.abs(x - 7.5 - Math.sin((y + 0.5) / 16 * Math.PI * 2) * 3); const leaf = (a: number, b: number) => Math.abs(x - a) + Math.abs(y - b) * 1.6; return s < 1 ? 1 : leaf(3, 4) < 3 || leaf(12, 12) < 3 ? (leaf(3, 4) < 1.4 || leaf(12, 12) < 1.4 ? 2 : 1) : (x + y * 3) % 16 === 2 ? 3 : 0; } },
  // Scales.
  pink: { with: [[255, 222, 232], [206, 96, 132], WHITE], at: (x, y) => { const row = y >> 2, cx = ((x + (row & 1) * 4) & 7) - 3.5, cy = (y & 3) + 0.5, d = Math.hypot(cx, cy); return d > 4.1 ? 2 : d > 3.1 ? 1 : d < 1.1 ? 3 : 0; } },
  // Woven bands.
  gray: { with: [[136, 146, 152], [52, 58, 64], GLAZE.light_blue], at: (x, y) => { const u = x & 7, v = y & 7, over = ((x >> 3) + (y >> 3)) & 1, a = over ? u : v, b = over ? v : u; return a === 0 || a === 7 ? 2 : a === 1 ? 1 : a === 4 && b > 1 && b < 6 ? 3 : 0; } },
  light_gray: { with: [WHITE, [108, 114, 116], GLAZE.cyan], at: (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), e = Math.abs(x - 7.5) + Math.abs(y - 7.5); return d > 7 ? 2 : e < 2.5 ? 3 : e < 4.5 ? 1 : e > 8.5 && e < 10.5 ? 2 : e > 12 ? 1 : 0; } },
  // A small face with round eyes and zigzag teeth.
  cyan: { with: [[120, 206, 204], [18, 74, 88], [236, 172, 92]], at: (x, y) => { const e = Math.min(Math.hypot(x - 4, y - 5), Math.hypot(x - 11, y - 5)); if (e < 1.2) return 3; if (e < 2.6) return 2; if (e < 3.5) return 1; if (y > 9 && y < 14) { const z = Math.abs((x % 4) - 1.5); return y - 10 < z * 1.6 ? 1 : 2; } return y === 0 || y === 15 ? 2 : 0; } },
  // Corners folded over each other.
  purple: { with: [[176, 110, 222], [70, 22, 110], GLAZE.magenta], at: (x, y) => { const m = Math.max(x, y); return m % 5 === 4 ? 2 : m % 5 === 0 ? 1 : x === y ? 3 : m > 11 && (x + y) % 3 === 0 ? 3 : 0; } },
  // Squares within squares, off the middle.
  blue: { with: [[120, 146, 226], [28, 38, 108], GLAZE.light_blue], at: (x, y) => { const d = Math.max(Math.abs(x - 5), Math.abs(y - 10)), e = Math.max(Math.abs(x - 13), Math.abs(y - 2)); return e < 3 ? (e < 1 ? 3 : e === 1 ? 2 : 1) : d === 2 || d === 6 ? 1 : d === 4 || d === 9 ? 2 : d < 1 ? 3 : 0; } },
  // A tree's rings cut by a path.
  brown: { with: [[190, 140, 96], [78, 48, 30], GLAZE.cyan], at: (x, y) => { if (Math.abs(x - y) < 2) return Math.abs(x - y) < 1 ? 3 : 2; const d = Math.floor(x > y ? ne(x, y) : sw(x, y)); return d % 4 === 0 ? 2 : d % 4 === 1 ? 1 : 0; } },
  // Bricks with a stud in each.
  green: { with: [[168, 196, 92], [54, 70, 22], GLAZE.lime], at: (x, y) => { const row = y >> 2, u = (x + (row & 1) * 4) & 7, v = y & 3; return v === 3 || u === 7 ? 2 : v === 0 ? 1 : u > 2 && u < 5 && v === 1 ? 3 : 0; } },
  // Horns curling to the middle.
  red: { with: [[236, 120, 90], [110, 22, 22], GLAZE.orange], at: (x, y) => { const d = nw(x, y), e = Math.hypot(x - 9, y - 9); return d > 13 && d < 15 ? 2 : d > 10.4 && d < 13 ? 1 : e < 1.6 ? 3 : e < 3 ? 2 : d < 3 ? 3 : d < 4.2 ? 2 : 0; } },
  // Night: a frame of embers about a dark eye.
  black: { with: [[92, 88, 104], GLAZE.red, [14, 12, 18]], at: (x, y) => { const d = Math.abs(x - 7.5) + Math.abs(y - 7.5), e = Math.min(x, y, 15 - x, 15 - y); return d < 2 ? 2 : d < 4.5 ? 3 : d < 6 ? 1 : e === 1 ? 2 : e === 0 ? 3 : d > 9.5 && d < 10.8 ? 1 : 0; } },
};
function glazed(make: Make): void {
  for (const c of PAINTS) {
    const r = new Random(0x61a2e + PAINTS.indexOf(c)), { with: more, at } = PATTERNS[c], tones: RGB[] = [GLAZE[c], ...more];
    make(`${c}_glazed_terracotta`, (t) => each(t, (x, y) => {
      // The glaze lies thick on the lines and catches the light from above left.
      const k = at(x, y), up = at(x, Math.max(0, y - 1)) !== k || at(Math.max(0, x - 1), y) !== k, low = at(x, Math.min(15, y + 1)) !== k || at(Math.min(15, x + 1), y) !== k;
      return scale(tone(tones[k], up && !low ? 1.1 : low && !up ? 0.9 : 1), grain(r, 0.02));
    }));
  }
}

function colours(make: Make): void {
  for (const c of PAINTS) {
    const r = new Random(0xbed0 + PAINTS.indexOf(c)), dye = DYE_RGB[c];
    if (c !== 'white') paintBed(make, r, dye, c);
    make(`${c}_stained_glass_pane_top`, (t) => { each(t, (x) => scale(mixc(dye, WHITE, x === 7 ? 0.4 : 0.14), 1)); for (let i = 3; i < t.data.length; i += 4) t.data[i] = 215; });
    const wax: RGB[] = [tone(dye, c === 'black' ? 0.8 : 0.76), tone(dye, c === 'black' ? 1.12 : 1), tone(dye, 1.26)];
    make(`${c}_candle`, (t) => each(t, (x, y) => scale(wax[x & 1 ? 0 : y === 0 ? 2 : 1], grain(r, 0.03))));
    make(`${c}_candle_item`, (t) => art(t, r, ['', '', '.......k........', '.......k........', '......www.......', '.....lwwwd......', '.....lwwwd......', '.....lwwwd......', '.....lwwwd......', '.....lwwwd......', '.....lwwwd......', '.....lwwwd......', '......ddd.......'], { k: [54, 48, 44], w: wax[1], l: wax[2], d: wax[0] }));
  }
}

/** Loose stalks, side by side: `along` the way they lie. */
function straw(t: Tile, r: Random, along: 'x' | 'y', rows: [number, number] = [0, 16]): void {
  const tones: RGB[] = [[140, 106, 26], [176, 138, 38], [206, 168, 54], [228, 194, 80]], lane = Array.from({ length: S }, () => r.nextInt(3)), off = Array.from({ length: S }, () => r.nextInt(S));
  for (let y = rows[0]; y < rows[1]; y++) for (let x = 0; x < S; x++) {
    const a = along === 'x' ? y : x, b = along === 'x' ? x : y, end = (b + off[a]) % 11 === 0;
    t.set(x, y, scale(tones[end ? 0 : Math.min(3, lane[a] + ((b + off[a]) % 7 === 0 ? 1 : 0))], grain(r, 0.05)));
  }
}
function strawBed(make: Make): void {
  const r = new Random(0x57a3), cord: RGB = [150, 46, 34];
  make('straw_bed_foot', (t) => { straw(t, r, 'y'); for (let x = 0; x < S; x++) { t.set(x, 5, cord); t.set(x, 6, scale(cord, 0.66)); } for (let y = 0; y < S; y++) { t.set(0, y, scale(t.get(0, y), 0.84)); t.set(15, y, scale(t.get(15, y), 0.84)); } });
  make('straw_bed_head', (t) => {
    straw(t, r, 'y'); straw(t, r, 'x', [0, 8]);
    for (let x = 0; x < S; x++) { t.set(x, 7, scale(t.get(x, 7), 0.7)); t.set(x, 8, scale(t.get(x, 8), 0.62)); t.set(x, 0, scale(t.get(x, 0), 0.86)); }
    for (const x of [3, 12]) for (let y = 0; y < 8; y++) { t.set(x, y, cord); t.set(x + 1, y, scale(cord, 0.66)); }
  });
  make('straw_bed_side', (t) => { straw(t, r, 'x'); for (let x = 0; x < S; x++) { t.set(x, 15, scale(t.get(x, 15), 0.72)); t.set(x, 11, scale(t.get(x, 11), 0.8)); } });
  make('straw_bed_frill', (t) => { clear(t); for (let x = 0; x < S; x++) { const n = r.nextInt(3) + (x % 3 === 1 ? 1 : 0); for (let y = 2; y >= 3 - n && y >= 0; y--) t.set(x, y, scale([204, 166, 56], grain(r, 0.12))); } });
  make('straw_bed', (t) => art(t, r, ['', '', '', '', '..hhhh..........', '.hsshhsyysys....', '.hhsshhysyysyys.', 'dhhhhhdcysyysyyy', 'dddddddcyysysyys', '.ddddddcdyyyysyy', '...ddddcddddddyd', '......dcddddddd.', '..........dddd..'], { h: [236, 204, 92], s: [214, 176, 60], y: [206, 168, 54], d: [146, 110, 30], c: cord }, 0.05));
}

function cake(make: Make): void {
  const r = new Random(0xca4e), sponge: RGB = [178, 106, 52], ice: RGB = [246, 240, 238], jam: RGB = [196, 40, 44];
  const drip = [2, 3, 3, 2, 4, 3, 2, 2, 3, 4, 3, 2, 3, 2, 3, 2];
  const body = (x: number, y: number): RGB => scale(y === 15 ? scale(sponge, 0.78) : (x * 7 + y * 5) % 13 === 0 ? scale(sponge, 0.86) : sponge, grain(r, 0.05));
  make('cake_side', (t) => { clear(t); for (let y = 8; y < S; y++) for (let x = 0; x < S; x++) { const low = 7 + drip[x]; t.set(x, y, y <= low ? scale(ice, y === low ? 0.86 : grain(r, 0.015)) : y === low + 1 ? scale(body(x, y), 0.8) : body(x, y)); } });
  make('cake_inner', (t) => { clear(t); for (let y = 8; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, y === 8 ? ice : y === 11 || y === 12 ? scale(y === 11 ? mixc(jam, WHITE, 0.12) : jam, grain(r, 0.05)) : scale((x * 5 + y * 3) % 11 === 0 ? [206, 158, 96] : [226, 184, 122], grain(r, 0.04))); });
  make('cake_top', (t) => {
    each(t, (x, y) => scale(ice, (Math.min(x, y, 15 - x, 15 - y) <= 1 ? 0.92 : 1) * grain(r, 0.012)));
    for (const [x, y] of [[4, 3], [10, 4], [7, 7], [3, 10], [12, 9], [8, 12]]) { t.set(x, y, mixc(jam, WHITE, 0.3)); t.set(x + 1, y, jam); t.set(x, y + 1, jam); t.set(x + 1, y + 1, scale(jam, 0.72)); t.set(x + 1, y + 2, scale(ice, 0.86)); }
  });
  make('cake_bottom', (t) => each(t, (x, y) => scale(body(x, y), 0.84)));
  make('cake_item', (t) => art(t, r, ['', '', '', '', '......iiii......', '....iirriiii....', '..iiiiiiiirrii..', '.iirriiiriiiiii.', '.iiiiiiiiiirrii.', '.iiiirriiiiiiib.', '.biiiiiiiiibibb.', '.bbibbiibbibbbd.', '.bbbbbbibbbbbd..', '..dbbbbbbbbdd...', '....ddbbdd......'], { i: ice, r: jam, b: sponge, d: scale(sponge, 0.74) }, 0.03));
}

function metal(make: Make): void {
  COPPER_TONES.forEach(({ name, metal: m, spots, much }, age) => {
    const r = new Random(0xc0ba + age), k = (v: number): RGB => scale(mixc(m, spots, r.next() < much ? 0.45 : 0), v * grain(r, 0.05)), plain = [0.55, 0.78, 1, 1.22].map((v) => scale(m, v));
    make(`${name}copper_bars`, (t) => {
      clear(t);
      for (let y = 0; y < S; y++) for (const x of [1, 6, 9, 14]) { t.set(x, y, k(1)); t.set(x + 1, y, k(0.58)); }
      for (const y of [2, 13]) for (let x = 0; x < S; x++) { t.set(x, y, k(1.24)); t.set(x, y + 1, k(0.56)); }
      // A bead where the rails cross the bars.
      for (const y of [2, 13]) for (const x of [1, 6, 9, 14]) t.set(x, y, k(1.42));
    });
    make(`${name}copper_bars_top`, (t) => each(t, () => k(1)));
    const link: Record<string, number> = { l: 1.28, m: 0.95, d: 0.6 }, chain = ['lml', 'l.m', 'm.d', 'mdd', '.l.', '.m.', '.d.', '.m.'];
    make(`${name}copper_chain`, (t) => { clear(t); for (let y = 0; y < S; y++) [...chain[y % 8]].forEach((c, x) => { if (link[c]) t.set(6 + x, y, k(link[c])); }); });
    make(`${name}copper_chain_along`, (t) => { clear(t); for (let x = 0; x < S; x++) [...chain[x % 8]].forEach((c, y) => { if (link[c]) for (const o of [0, 1]) t.set(x, 6 + y + o, k(link[c])); }); });
    make(`${name}copper_chain_item`, (t) => art(t, r, ['', '.......lml......', '.......l.m......', '.......mdd......', '........l.......', '........m.......', '.......lml......', '.......l.m......', '.......m.d......', '.......mdd......', '........l.......', '........m.......', '.......lml......', '.......l.m......', '.......mdd......', ''], { l: plain[3], m: plain[2], d: plain[0] }));
    const fire: RGB[] = [[52, 150, 82], [112, 214, 120], [226, 255, 204]];
    make(`${name}copper_lantern`, (t) => {
      clear(t);
      for (let y = 7; y < S; y++) for (let x = 5; x < 11; x++) {
        const cap = y < 9, sx = Math.min(x - 5, 10 - x);
        if (cap && sx < 1) continue;
        t.set(x, y, cap ? k(y === 7 ? 1.3 : 1) : y === 9 || y === 15 ? k(y === 9 ? 1.25 : 0.66) : sx === 0 ? k(0.95) : scale(fire[y === 10 ? 0 : y >= 13 && sx === 2 ? 2 : 1], grain(r, 0.03)));
      }
    });
    make(`${name}copper_lantern_top`, (t) => each(t, (x, y) => { const e = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return k(e > 2 ? 1 : e > 1 ? 1.28 : 0.6); }));
    make(`${name}copper_lantern_item`, (t) => art(t, r, ['.......mm.......', '......m..m......', '......m..m......', '.......mm.......', '......hhhh......', '.....hmmmmd.....', '....hhhhhhmd....', '....mffoofmd....', '....mfoooofd....', '....mfoWWofd....', '....mfoWWofd....', '....mfoooofd....', '....mffoofmd....', '....mmmmmmdd....', '.....dddddd.....', ''],
      { h: plain[3], m: plain[2], d: plain[0], f: fire[0], o: fire[1], W: fire[2] }));
    make(`${name}lightning_rod`, (t) => { each(t, (x, y) => (y < 4 ? k(x === 0 || y === 0 ? 1.28 : x === 3 || y === 3 ? 0.72 : 1) : k(x & 1 ? 0.76 : 1.14))); });
    make(`${name}lightning_rod_item`, (t) => art(t, r, ['............lll.', '...........lmmd.', '...........lmmd.', '...........ddd..', '..........ld....', '.........ld.....', '........ld......', '.......ld.......', '......ld........', '.....ld.........', '....ld..........', '...ld...........', '..ld............', '..d.............'], { l: plain[3], m: plain[2], d: plain[0] }));
  });
  const r = new Random(0xc0bf);
  make('lightning_rod_on', (t) => each(t, (x, y) => scale(y < 4 && (x === 1 || x === 2) && (y === 1 || y === 2) ? WHITE : [226, 240, 252], grain(r, 0.03))));
  make('copper_flame', (t) => {
    clear(t);
    for (let y = 1; y < 16; y++) for (let x = 0; x < 16; x++) {
      const v = (y + 0.5) / 16, w = 5.2 * Math.sin(Math.PI * Math.min(1, v * 1.05)) * (0.35 + 0.65 * v), d = Math.abs(x + 0.5 - 8);
      if (d > w) continue;
      const heat = (1 - d / (w + 0.01)) * 0.7 + v * 0.45;
      t.set(x, y, heat > 0.85 ? [240, 255, 222] : heat > 0.6 ? [164, 244, 136] : heat > 0.4 ? [84, 206, 104] : [38, 140, 84]);
    }
  });
  make('copper_torch', (t) => {
    clear(t);
    for (let y = 0; y < 8; y++) { t.set(7, 8 + y, scale([134, 101, 56], y & 1 ? 0.92 : 1.02 - y * 0.015)); t.set(8, 8 + y, scale([101, 76, 42], y & 1 ? 0.92 : 1.02 - y * 0.015)); }
    t.set(7, 6, [238, 255, 214]); t.set(8, 6, [176, 246, 150]); t.set(7, 7, [112, 220, 110]); t.set(8, 7, [60, 168, 88]);
  });
}

function works(make: Make): void {
  const r = new Random(0x3a7e);
  // --- Ender chest: black stone with a green shimmer, and an eye for a lock ---
  const dark: RGB[] = [[14, 20, 26], [24, 34, 40], [38, 54, 58], [58, 84, 84]], glow: RGB = [44, 152, 128];
  const q = new Random(0xe4de), fog = smooth(q, 4, 4);
  const stone = (x: number, y: number): RGB => { const v = fog(x, y); return scale(v > 0.42 ? dark[2] : v > 0 ? dark[1] : dark[0], grain(r, 0.06)); };
  make('ender_chest_side', (t) => {
    each(t, (x, y) => {
      if (y < 2) return dark[3];
      const row = y - 2, edge = x <= 1 || x >= 14;
      if (row === 0) return dark[3]; if (row === 4) return dark[2]; if (row === 5) return [6, 8, 10]; if (row === 13) return dark[0];
      return edge ? scale(dark[2], (x === 1 || x === 14 ? 1.16 : 0.9) * grain(r, 0.04)) : stone(x, y);
    });
    for (const [x, y] of [[4, 4], [11, 5], [3, 10], [6, 12], [12, 11], [10, 13]]) { t.set(x, y, glow); t.set(x + 1, y, scale(glow, 0.55)); }
  });
  make('ender_chest_top', (t) => { each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return e <= 1 ? scale(dark[2], e ? 1.16 : 0.9) : e === 2 ? dark[0] : stone(x, y); }); for (const [x, y] of [[5, 5], [10, 6], [7, 10], [11, 11], [4, 9]]) { t.set(x, y, glow); t.set(x, y + 1, scale(glow, 0.5)); } });
  make('ender_chest_lock', (t) => each(t, (x, y) => (y <= 5 ? [162, 190, 176] : y >= 8 ? [70, 96, 90] : x === 7 ? [60, 190, 150] : [26, 92, 78])));
  // --- What is seen of chests and barrels when they stand open: the rim, and the dark within ---
  for (const [name, rim] of [['ender_chest_inside', dark[2]], ['chest_inside', [124, 84, 36]], ['copper_chest_inside', [168, 92, 68]], ['barrel_top_open', [120, 88, 52]]] as [string, RGB][]) make(name, (t) => each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y), e1 = name === 'barrel_top_open' ? e + 1 : e;
    if (e1 <= 1) return scale(rim, 1.05 * grain(r, 0.06));
    if (e1 === 2) return scale(rim, 0.72 * grain(r, 0.06));
    // Light falls on the far wall, the rest is in shadow.
    const deep = Math.min(1, (Math.min(x, 15 - x, y) - 2) / 4);
    return scale(rim, (0.34 - 0.2 * deep) * grain(r, 0.1));
  }));
  // --- Beacon: a cut stone full of light; and the beam ---
  make('beacon', (t) => each(t, (x, y) => { const dx = Math.abs(x - 7.5), dy = Math.abs(y - 7.5), d = dx + dy, e = Math.max(dx, dy); return scale(e > 4.5 ? [88, 186, 190] : d < 2.2 ? WHITE : d < 4.4 ? [206, 250, 248] : x + y < 15 ? [150, 232, 232] : [112, 208, 212], grain(r, 0.015)); }));
  make('beacon_beam', (t) => each(t, (x, y) => { const e = Math.min(x, 15 - x), run = (x * 5 + y) % 16 < 3; const v = e === 0 ? 196 : e < 3 ? 222 : 244; return [v + (run ? 11 : 0), v + (run ? 11 : 0), v + (run ? 11 : 0)]; }));
  // --- Crafter: an iron case, a grid on its lid, a mouth in front ---
  const iron: RGB[] = [[70, 72, 78], [104, 106, 112], [134, 136, 142], [170, 172, 178]], red: RGB = [122, 26, 18], lit: RGB = [255, 74, 40], wood: RGB[] = [[92, 66, 38], [126, 94, 56], [158, 122, 76]];
  const plate = (x: number, y: number): RGB => { const e = Math.min(x, y, 15 - x, 15 - y); return scale(e === 0 ? (x === 0 || y === 0 ? iron[3] : iron[0]) : iron[1 + ((x * 3 + y * 7) % 9 === 0 ? 1 : 0)], grain(r, 0.03)); };
  for (const end of ['', '_triggered', '_crafting'] as const) {
    const on = end !== '';
    make(`crafter_top${end}`, (t) => {
      each(t, plate);
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) t.set(2 + a * 4 + x, 2 + b * 4 + y, scale(end === '_crafting' && (a + b) % 2 === 0 ? wood[2] : wood[x === 0 || y === 0 ? 0 : 1], grain(r, 0.05)));
      for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) t.set(x, y, on ? lit : red);
    });
    make(`crafter_side${end}`, (t) => {
      each(t, plate);
      for (let x = 2; x < 14; x++) { t.set(x, 5, iron[0]); t.set(x, 10, iron[3]); for (let y = 6; y < 10; y++) t.set(x, y, scale(wood[(x >> 1) & 1 ? 1 : 0], (y === 6 ? 0.8 : 1) * grain(r, 0.05))); }
      for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) { t.set(x, y, on ? lit : red); t.set(x, y + 1, scale(on ? lit : red, 0.6)); }
    });
  }
  make('crafter_bottom', (t) => each(t, (x, y) => scale(plate(x, y), 0.86)));
  for (const busy of [false, true]) make(`crafter_north${busy ? '_crafting' : ''}`, (t) => {
    each(t, plate);
    for (let y = 4; y < 12; y++) for (let x = 3; x < 13; x++) t.set(x, y, y === 4 || x === 3 ? iron[0] : y === 11 || x === 12 ? iron[3] : busy && y > 6 && y < 10 ? scale(lit, 0.75) : [20, 18, 20]);
    for (const x of [5, 10]) { t.set(x, 2, busy ? lit : red); }
  });
  for (const on of [false, true]) make(`crafter_south${on ? '_triggered' : ''}`, (t) => { each(t, plate); for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); t.set(x, y, d > 2 ? iron[0] : scale(on ? lit : red, d > 1 ? 0.7 : 1)); } });
  // --- The bookshelf one takes from: six places ---
  const SPINES: [RGB, RGB][] = [[[146, 46, 38], [226, 184, 92]], [[46, 84, 140], [214, 220, 228]], [[70, 112, 48], [230, 208, 120]], [[120, 62, 134], [236, 196, 226]], [[186, 118, 38], [96, 44, 20]], [[48, 118, 118], [226, 238, 214]]];
  const board = (x: number, y: number) => scale([170, 138, 84], ((x * 3 + y) % 7 === 0 ? 0.9 : 1) * grain(r, 0.03));
  for (let books = 0; books < 64; books++) make(`chiseled_bookshelf_${books}`, (t) => {
    each(t, board);
    for (let slot = 0; slot < 6; slot++) {
      const x0 = 1 + (slot % 3) * 5, y0 = slot < 3 ? 1 : 9, [cover, band] = SPINES[slot], tall = [0, 1, 0, 1, 0, 0][slot];
      for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) {
        const hole: RGB = scale([66, 48, 28], y === 0 ? 0.6 : x === 0 ? 0.75 : 1);
        t.set(x0 + x, y0 + y, !(books >> slot & 1) ? hole : y < tall ? scale(hole, 0.7) : scale(y === tall + 1 || y === 4 ? band : cover, x === 0 ? 1.16 : x === 3 ? 0.68 : 1));
      }
    }
    for (let x = 0; x < S; x++) { t.set(x, 7, scale(t.get(x, 7), 1.12)); t.set(x, 8, scale(t.get(x, 8), 0.8)); }
  });
  make('chiseled_bookshelf_side', (t) => each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return scale(board(x, y), e === 0 ? 0.74 : e === 1 ? 1.1 : e === 2 ? 0.84 : y === 7 || y === 8 ? 0.9 : 0.97); }));
  make('chiseled_bookshelf_top', (t) => each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return scale(board(y, x), e === 0 ? 0.76 : e === 1 ? 1.1 : 0.98); }));
  // --- Cocoa ---
  const POD: RGB[][] = [[[92, 122, 42], [128, 158, 62], [160, 188, 90]], [[142, 108, 36], [184, 142, 58], [214, 176, 88]], [[134, 62, 20], [186, 96, 34], [220, 138, 66]]];
  for (let age = 0; age < 3; age++) make(`cocoa_stage${age}`, (t) => {
    clear(t);
    const w = 4 + age * 2, h = [5, 7, 9][age], u0 = [11, 9, 8][age], [lo, mid, hi] = POD[age];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, y, w - 1 - x, w - 1 - y); t.set(x, y, scale(e === 0 ? mid : e === 1 ? hi : mid, grain(r, 0.05))); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t.set(u0 + x, 4 + y, scale(x === 0 || y === 0 ? hi : x === w - 1 || y === h - 1 ? lo : x % 3 === 1 ? scale(mid, 0.86) : mid, grain(r, 0.05)));
    for (const [x, y] of [[12, 3], [12, 2], [13, 2], [13, 1], [14, 1], [14, 0], [15, 0]]) t.set(x, y, scale([116, 132, 52], grain(r, 0.08)));
  });
  make('cocoa_beans', (t) => art(t, r, ['', '', '', '.....ll.........', '....lmmd........', '...lmmmd...ll...', '...lmmmd..lmmd..', '....mmd..lmmmd..', '....ddll.lmmmd..', '.....lmmd.mmd...', '....lmmmd.dd....', '....lmmmd.......', '.....mmd........', '.....dd.........'], { l: [170, 108, 62], m: [124, 70, 36], d: [78, 42, 22] }, 0.05));
  // --- Scaffolding: poles of bamboo and a mat ---
  const cane: RGB[] = [[150, 124, 54], [190, 162, 78], [216, 190, 108]], lash: RGB = [110, 80, 40];
  make('scaffolding_side', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (const x of [0, 14]) { t.set(x, y, scale(y % 6 === 3 ? cane[0] : cane[2], grain(r, 0.04))); t.set(x + 1, y, scale(y % 6 === 3 ? cane[0] : cane[1], grain(r, 0.04))); }
    for (const y of [0, 2, 14]) for (let x = 2; x < 14; x++) { t.set(x, y, scale(x % 6 === 4 ? cane[0] : cane[2], grain(r, 0.04))); t.set(x, y + 1, scale(x % 6 === 4 ? cane[0] : cane[1], grain(r, 0.04))); }
    for (const y of [0, 1, 14, 15]) for (const x of [0, 1, 14, 15]) t.set(x, y, scale(lash, (x + y) & 1 ? 1 : 1.24));
  });
  make('scaffolding_top', (t) => { each(t, (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); return e < 2 ? scale(cane[e ? 1 : 2], grain(r, 0.04)) : ((x >> 1) + (y >> 1)) & 1 ? scale([206, 180, 112], (x & 1 ? 0.92 : 1) * grain(r, 0.03)) : scale([180, 152, 86], (y & 1 ? 0.9 : 1) * grain(r, 0.03)); }); for (const [x, y] of [[0, 0], [14, 0], [0, 14], [14, 14]]) for (let a = 0; a < 4; a++) t.set(x + (a & 1), y + (a >> 1), scale(lash, a & 1 ? 1 : 1.24)); });
  make('scaffolding_bottom', (t) => { clear(t); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const e = Math.min(x, y, 15 - x, 15 - y); if (e < 2) t.set(x, y, scale(cane[e], grain(r, 0.04))); } });
  make('scaffolding_item', (t) => art(t, r, ['.......mm.......', '.....mmllmm.....', '...mmllmmllmm...', '..lmllmmllmmld..', '..plmmllmmlldp..', '..p.llmmlldd.p..', '..p...lldd...p..', '..p....p.....p..', '..p....p.....p..', '..pp...p...ppp..', '..p.pp.p.pp..p..', '..p...ppp....p..', '..p....p.....p..', '.......p........', '.......p........'], { l: [206, 180, 112], m: cane[1], d: cane[0], p: cane[2] }, 0.04));
}

/** For builders of maps: marks that say what each is, on plain plates. */
function builders(make: Make): void {
  const r = new Random(0xb11d);
  const BULB = ['', '.......yy.......', '..y....yy....y..', '...y........y...', '.....wwwwww.....', '....wWWWWWWw....', '....wWWWWWWw....', '.yy.wWWWWWWw.yy.', '....wWWWWWWw....', '....wwWWWWww....', '.....wwwwww.....', '...y..gggg..y...', '..y...gddg...y..', '......gggg......', '.......dd.......'];
  make('light_item', (t) => art(t, r, BULB, { y: [255, 214, 92], w: [255, 226, 130], W: [255, 250, 214], g: [150, 152, 158], d: [98, 100, 108] }));
  // (As it is seen in the world: as bright as it shines, and how bright in figures.)
  const GLYPHS = [[7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1], [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 2, 2, 2], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7]];
  for (let level = 0; level < 16; level++) make(`light_${level}`, (t) => {
    const k = 0.25 + 0.75 * level / 15;
    art(t, r, BULB, { y: level > 7 ? [255, 214, 92] : [90, 82, 60], w: scale([255, 226, 130], k), W: scale([255, 250, 214], k), g: [150, 152, 158], d: [98, 100, 108] });
    const text = String(level), x0 = 8 - Math.ceil((text.length * 4 - 1) / 2);
    [...text].forEach((c, n) => { const rows = GLYPHS[+c]; for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (rows[y] >> (2 - x) & 1) t.set(x0 + n * 4 + x, 4 + y, level > 9 ? [70, 46, 10] : [255, 255, 255]); });
  });
  make('barrier_item', (t) => { clear(t); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const d = Math.hypot(x - 7.5, y - 7.5), on = d < 7.4 && d > 4.9 || d <= 4.9 && Math.abs(x - y) < 1.6; if (on) t.set(x, y, d > 6.7 || Math.abs(x - y) === 1 && d <= 4.9 ? [154, 18, 18] : [224, 38, 34]); } });
  make('structure_void_item', (t) => { clear(t); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) { const e = Math.min(x - 2, y - 2, 13 - x, 13 - y); if (e === 0 && (x + y) % 3) t.set(x, y, [70, 196, 190]); else if (Math.abs(x - 7.5) < 2 && Math.abs(y - 7.5) < 2) t.set(x, y, x + y < 15 ? [150, 240, 232] : [52, 150, 150]); } });
  const plate = (base: RGB, edge: RGB) => (x: number, y: number): RGB => { const e = Math.min(x, y, 15 - x, 15 - y); return scale(e === 0 ? edge : e === 1 ? scale(base, x === 1 || y === 1 ? 1.2 : 0.8) : base, grain(r, 0.03)); };
  const mark = (t: Tile, rows: string[], c: RGB, x0: number, y0: number) => rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') t.set(x0 + x, y0 + y, c); }));
  const grey = plate([62, 54, 74], [34, 28, 42]), mauve: RGB = [206, 176, 222];
  make('jigsaw_side', (t) => { each(t, grey); mark(t, ['...##...', '...##...', '...##...', '...##...', '...##...', '...##...', '...##...', '...##...'], [126, 104, 146], 4, 4); });
  make('jigsaw_lock', (t) => { each(t, grey); mark(t, ['...##...', '..####..', '.######.', '...##...', '...##...', '...##...', '...##...', '...##...'], mauve, 4, 4); });
  make('jigsaw_top', (t) => { each(t, grey); mark(t, ['..####..', '.######.', '###..###', '##....##', '##....##', '###..###', '.######.', '..####..'], mauve, 4, 4); });
  make('jigsaw_bottom', (t) => { each(t, grey); mark(t, ['########', '#......#', '#.####.#', '#.#..#.#', '#.#..#.#', '#.####.#', '#......#', '########'], [126, 104, 146], 4, 4); });
  const box = plate([82, 62, 92], [44, 30, 52]);
  const SIGNS: Record<string, [string[], RGB]> = {
    load: [['..####..', '..#..#..', '..#..#..', '###..###', '.#....#.', '..#..#..', '...##...', '########'], [150, 214, 240]], save: [['...##...', '..#..#..', '.#....#.', '###..###', '..#..#..', '..#..#..', '..####..', '########'], [240, 214, 150]],
    corner: [['########', '#......#', '#.......', '#.......', '#.......', '#.......', '#......#', '########'], [176, 240, 170]], data: [['.######.', '#......#', '#.####.#', '#......#', '#.####.#', '#......#', '#.###..#', '.######.'], [236, 170, 214]],
  };
  for (const [mode, [rows, c]] of Object.entries(SIGNS)) make(`structure_block_${mode}`, (t) => { each(t, box); mark(t, rows, c, 4, 4); });
  const TESTS: Record<string, [RGB, string[], RGB]> = {
    start: [[56, 92, 148], ['.##.....', '.####...', '.######.', '.#######', '.#######', '.######.', '.####...', '.##.....'], [214, 234, 255]], log: [[130, 104, 52], ['########', '........', '######..', '........', '#######.', '........', '####....', '........'], [255, 238, 190]],
    fail: [[146, 46, 44], ['##....##', '###..###', '.######.', '..####..', '..####..', '.######.', '###..###', '##....##'], [255, 214, 206]], accept: [[58, 124, 62], ['.......#', '......##', '.....###', '#...###.', '##.###..', '.####...', '..##....', '........'], [214, 255, 206]],
  };
  for (const [mode, [base, rows, c]] of Object.entries(TESTS)) make(`test_block_${mode}`, (t) => { each(t, plate(base, scale(base, 0.6))); mark(t, rows, c, 4, 4); });
  make('test_instance_block', (t) => { each(t, plate([72, 92, 104], [40, 54, 62])); mark(t, ['########', '#..##..#', '#..##..#', '########', '########', '#..##..#', '#..##..#', '########'], [166, 206, 222], 4, 4); });
}

export function paintRest(make: Make): void { glazed(make); colours(make); strawBed(make); cake(make); metal(make); works(make); builders(make); }
