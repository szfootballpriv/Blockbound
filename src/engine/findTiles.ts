import { Random } from '../world/gen/random';
import { DYE_COLOURS } from '../world/blocks';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';
import { CLOTH, WOOD_TONES, art } from './craftTiles';
import { BOAT_TYPES, boatOf } from '../mobs/crafts';
import { TONES, WOOD, arrowAt, type ToolMaterial } from './weaponTiles';

/** Stage 8.5 textures: compasses and clocks, spears, discs, templates, banner patterns, fishing rods, harnesses. */

const S = 16;

/** The three watercraft as things to carry, seen from the side with the bow to the right. */
function boats(make: Make): void {
  const K: Record<string, RGB> = {
    o: [28, 34, 42], w: [240, 240, 234], W: [204, 208, 206], r: [212, 58, 48], R: [158, 36, 32], n: [38, 54, 78], g: [168, 214, 226], G: [214, 240, 246], k: [48, 52, 58], K: [78, 84, 92],
    s: [150, 160, 168], S: [110, 120, 130], b: [98, 118, 130], B: [72, 90, 100], a: [220, 142, 46], m: [128, 50, 42], M: [96, 36, 32], y: [238, 180, 50], Y: [196, 138, 28], t: [46, 116, 130], T: [32, 84, 96], p: [196, 148, 64], P: [240, 200, 110], l: [255, 246, 190], d: [120, 84, 50],
  };
  const r = new Random(8600);
  // Java's boats: a hull seen from the side with its oar, and a chest in it.
  for (const type of BOAT_TYPES) {
    const { wood, chest, raft } = boatOf(type)!, { plank, heart } = WOOD_TONES[wood], k = raft ? 6 : 7;
    const P: Record<string, RGB> = {
      o: scale(heart[0], 0.45), d: scale(plank, 0.72), p: plank, l: scale(heart[2], 1.04), h: scale(plank, 0.55), a: [126, 92, 48], A: [168, 126, 68], x: [92, 64, 30], k: [60, 40, 18], s: [214, 220, 224],
    };
    const hull = raft
      ? ['................', '................', '................', '.............oo.', '............oAo.', '...........oAo..', 'ooooooooooooAooo', 'olplplplplplAplo', 'opdpdpdpdpdAdpdo', 'olplplplplAaplpo', '.ooooooooaAooooo', '..ohdhdhoAAodho.', '..oooooooaaoooo.', '................', '................', '................']
      : ['................', '................', '................', '.............oo.', '............oAo.', '...........oAo..', 'oo........oAo.oo', 'oloooooooooAoolo', 'olllllllllAallpo', 'oppppppppAappppo', '.oddddddoAodddo.', '.opppppoaAoppdo.', '..oddddoAaoddo..', '...oooooaooooo..', '................', '................'];
    const load = ['..kkkkkkk.......', '..kaAAAak.......', '..kkkskkk.......', '..kaAsAak.......', '..kaAAAak.......'];
    make(type, (t) => {
      art(t, r, hull, P);
      if (chest) load.forEach((row, y) => [...row].forEach((c, x) => { if (P[c]) t.set(x, y + k - 4, P[c]); }));
    });
  }
  make('motor_boat', (t) => art(t, r, [
    '................', '................', '................', '................',
    '.........sG.....', '..oo.....sGg....', '.okko.ddd.sGgo..', '.orro.dd..osswo.', 'okkkowwwwwwwwwwo', 'oKkkorrrrrrrrro.', '.okoRRRRRRRRRo..', '.oooonnnnnnno...', '..po.oooooooo...', '.pop............', '..o.............', '................',
  ], K));
  make('expedition_boat', (t) => art(t, r, [
    '....r...........', '....s.kk........', '....s.aa........', '...bbbbbbbbl....', '...aaaaaaaaa....', '...s..s.gGgs....', '...s..s.gGgs...o', '...s.dssgggs..os', 'osssssBBBBBBsssS', 'obbbbbbbbbbbbbS.', 'oaaaaaaaaaaaaaS.', '.oBBBBBBBBBBBo..', '.ommmmmmmmmmmo..', '.poMMMMMMMMMo...', '.p.ooooooooo....', '................',
  ], K));
  make('submarine', (t) => art(t, r, [
    '......kk........', '......s.........', '......s.oso.....', '...oooooosoo....', '.t.oyyyyyyyyo...', '.toyyossosgGgo..', '.toyyogGogggGgo.', 'P.oyyogggggggGgo', 'PkoyysssssssssoS', 'pkoYyyyyyyyyyyo.', 'p.otttttttttttol', '.toYYsTTTTsYYool', '.toYYsTTTTsYo...', '.T.oYYYYYYYo.ss.', '....ooooooo.....', '................',
  ], K));
}
export const NEEDLES = 32;
export const SPEAR_MATERIALS: readonly ToolMaterial[] = ['wooden', 'stone', 'copper', 'iron', 'golden', 'diamond', 'netherite'];

/** A round case with a rim, light from the upper left; `face(dx, dy, d)` colours what is behind the glass. */
function dial(t: Tile, rim: [RGB, RGB, RGB, RGB], face: (dx: number, dy: number, d: number) => RGB): void {
  clear(t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy);
    if (d > 7.1) continue;
    if (d > 6.2) t.set(x, y, dx + dy > 1 ? scale(rim[0], 0.8) : rim[0]);
    else if (d > 4.7) t.set(x, y, dx + dy < -4 ? rim[3] : dx + dy < 1 ? rim[2] : rim[1]);
    else t.set(x, y, face(dx, dy, d));
  }
}

function compass(t: Tile, frame: number): void {
  dial(t, [[58, 60, 66], [122, 126, 134], [168, 172, 180], [222, 224, 230]], (dx, dy, d) => (d > 4 ? [40, 42, 48] : scale([70, 73, 82], 1 - (dx + dy) * 0.02)));
  // vanilla: frame 0 points down the picture (behind the holder), 16 straight up.
  const a = (frame / NEEDLES) * Math.PI * 2, ux = -Math.sin(a), uy = Math.cos(a);
  for (let s = -3.6; s <= 3.61; s += 0.3) {
    const x = Math.round(7.5 + ux * s - 0.001), y = Math.round(7.5 + uy * s - 0.001);
    t.set(x, y, s > 0.4 ? (s > 2.8 ? [255, 92, 72] : [222, 34, 28]) : [206, 208, 214]);
    if (s > 0 && s < 2) t.set(Math.round(7.5 + ux * s - uy * 0.8), Math.round(7.5 + uy * s + ux * 0.8), [158, 18, 18]);
  }
  t.set(7, 7, [250, 250, 252]); t.set(8, 8, [120, 122, 130]);
}

/** Sun and moon on a wheel behind the glass, half blue, half black; noon stands at the top in frame 0. */
function clockFace(t: Tile, frame: number): void {
  const a = (frame / NEEDLES) * Math.PI * 2, ux = -Math.sin(a), uy = -Math.cos(a);
  dial(t, [[104, 62, 12], [196, 138, 32], [240, 196, 60], [255, 238, 142]], (dx, dy, d) => {
    if (dy > 2.6) return dx + dy < 3 ? [226, 178, 52] : [178, 122, 30]; // the plate below hides the lower half of the wheel
    const up = dx * ux + dy * uy, side = -dx * uy + dy * ux;
    if (Math.hypot(up - 2.6, side) < 1.35) return [255, 236, 96];
    if (Math.hypot(up + 2.6, side) < 1.35) return Math.hypot(up + 2.3, side - 0.7) < 0.9 ? [150, 156, 176] : [222, 226, 240];
    if (Math.abs(up) < 0.8) return up * uy > 0 ? [226, 128, 70] : [150, 80, 96];
    return up > 0 ? (d > 3.9 ? [92, 142, 216] : [122, 172, 240]) : (Math.round(dx * 3 + dy * 7) % 5 === 0 ? [120, 124, 168] : [22, 22, 48]);
  });
}

/** Spear: a slim head at the top right, a long shaft with a binding, right across the picture. */
function spear(t: Tile, mat: ToolMaterial): void {
  clear(t);
  const [rim, shade, base, light, shine] = TONES[mat];
  for (let i = 0; i <= 11; i++) {
    const x = i, y = 15 - i;
    if (x + 1 < S) t.set(x + 1, y, WOOD[0]);
    t.set(x, y, i % 4 === 1 ? WOOD[3] : i === 9 || i === 10 ? [196, 186, 160] : WOOD[2]);
  }
  for (const [x, y, c] of [
    [10, 4, rim], [11, 3, rim], [12, 2, rim], [13, 1, rim], [14, 0, rim], [15, 0, shine], [15, 1, scale(rim, 0.86)], [14, 2, scale(rim, 0.86)], [13, 3, scale(rim, 0.86)], [12, 4, scale(rim, 0.86)], [11, 5, scale(rim, 0.86)],
    [14, 1, light], [13, 2, light], [12, 3, light], [11, 4, base], [10, 5, rim], [12, 5, scale(rim, 0.8)], [10, 3, rim], [13, 4, shade], [9, 4, rim], [11, 2, shade], [12, 6, scale(rim, 0.8)],
  ] as [number, number, RGB][]) t.set(x, y, c);
}
/** The colours of a spear held in the hand, a texel each: along the shaft in the first row, the head in the second (see spearModel). */
function spearHeld(t: Tile, mat: ToolMaterial): void {
  clear(t);
  const [rim, shade, base, light, shine] = TONES[mat];
  for (let i = 0; i < S; i++) t.set(i, 0, [WOOD[2], WOOD[1], WOOD[2], WOOD[3], WOOD[2], WOOD[3], WOOD[1]][i * 5 % 7]);
  [rim, shade, base, light, shine, [196, 184, 154], [150, 134, 102], WOOD[0]].forEach((c, i) => t.set(i, 1, c as RGB));
}

function rod(t: Tile, cast: boolean): void {
  clear(t);
  for (let i = 0; i <= 12; i++) { const x = 1 + i, y = 14 - i; t.set(x, y, i < 3 ? [92, 62, 30] : i % 4 === 0 ? [176, 134, 78] : [150, 110, 60]); if (x + 1 < S && i < 12) t.set(x + 1, y, i < 3 ? [58, 38, 18] : [92, 66, 34]); }
  t.set(4, 13, [120, 122, 130]); t.set(5, 13, [176, 178, 186]); t.set(5, 12, [146, 148, 156]);
  if (cast) return;
  for (let y = 3; y <= 10; y++) t.set(14, y, y % 2 ? [226, 226, 232] : [190, 190, 200]);
  t.set(14, 11, [214, 44, 36]); t.set(13, 11, [240, 240, 240]); t.set(14, 12, [150, 152, 160]); t.set(13, 13, [150, 152, 160]); t.set(12, 12, [150, 152, 160]);
}

const DISC_LOOKS: Record<string, [RGB, RGB]> = { pigstep: [[232, 180, 54], [168, 46, 38]], tears: [[236, 240, 250], [120, 168, 214]], lava_chicken: [[255, 138, 30], [250, 226, 196]] };
export function disc(t: Tile, [ring, dot]: [RGB, RGB]): void {
  clear(t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // Seen a little from the side: wider than high.
    const dx = x - 7.5, dy = (y - 7.5) * 1.18, d = Math.hypot(dx, dy);
    if (d > 7.2) continue;
    const gleam = Math.abs(Math.atan2(dy, dx) + 2.3) < 0.34 || Math.abs(Math.atan2(dy, dx) - 0.84) < 0.3;
    t.set(x, y, d > 6.3 ? [18, 16, 20] : d < 0.9 ? [22, 20, 24] : d < 1.9 ? dot : d < 3.2 ? scale(ring, dx + dy < 0 ? 1.06 : 0.82) : gleam ? [104, 100, 112] : Math.round(d * 2) % 2 ? [48, 44, 52] : [62, 58, 68]);
  }
}

/** A rolled sheet with a mark on it. */
export function sheet(t: Tile, r: Random, mark: string[], ink: RGB): void {
  art(t, r, ['', '.ooooooooooooo..', '.ollllllllllldo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '..olbbbbbbbbbdo.', '.oddddddddddddo.', '.ooooooooooooo..'],
    { o: [104, 86, 58], l: [250, 244, 224], b: [232, 222, 194], d: [196, 180, 146] });
  mark.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') t.set(4 + x, 4 + y, c === '#' ? ink : scale(ink, 1.6)); }));
}

export function template(t: Tile, r: Random, plate: [RGB, RGB, RGB, RGB], ink: RGB, mark: string[]): void {
  art(t, r, ['', '..oooooooooooo..', '..ollllllllldo..', '..olbbbbbbbbdo..', '..olbbbbbbbbdo..', '..olbbbbbbbbdo..', '..olbbbbbbbbdo..', '..olbbbbbbbbdo..', '..olbbbbbbbbdo..', '..olbbbbbbbbdo..', '..olbbbbbbbbdo..', '..olbbbbbbbddo..', '...olbbbbbbdo...', '....oddddddo....', '.....oooooo.....'],
    { o: plate[0], d: plate[1], b: plate[2], l: plate[3] });
  mark.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') t.set(4 + x, 3 + y, c === '#' ? ink : scale(ink, 0.6)); }));
}

function harness(t: Tile, c: RGB): void {
  clear(t);
  const leather: RGB = [122, 74, 40];
  for (let y = 2; y <= 13; y++) for (let x = 1; x <= 14; x++) {
    const edge = y === 2 || y === 13 || x === 1 || x === 14;
    if ((x === 1 || x === 14) && (y === 2 || y === 13)) continue;
    if (y >= 8 && x >= 5 && x <= 10) continue;
    t.set(x, y, edge || (y === 7 && x >= 5 && x <= 10) || (y > 7 && (x === 4 || x === 11)) ? scale(leather, x + y > 15 ? 0.6 : 0.85) : scale(c, y < 5 ? 1.05 : x > 11 ? 0.8 : 0.94));
  }
  // Goggles.
  for (const x0 of [3, 9]) for (let y = 4; y <= 6; y++) for (let x = x0; x < x0 + 4; x++) t.set(x, y, y === 4 ? [196, 160, 82] : x === x0 || x === x0 + 3 ? [150, 114, 52] : y === 5 && x === x0 + 1 ? [236, 250, 255] : [150, 200, 220]);
  t.set(7, 5, [150, 114, 52]); t.set(8, 5, [150, 114, 52]);
  for (const x of [2, 13]) { t.set(x, 11, [206, 170, 90]); t.set(x, 12, [150, 114, 52]); }
}

export function paintFinds(make: Make): void {
  const r = new Random(0xf17d5);
  for (let i = 0; i < NEEDLES; i++) { make(`compass_${i}`, (t) => compass(t, i)); make(`clock_${i}`, (t) => clockFace(t, i)); }
  make('spectral_arrow', (t) => {
    clear(t); arrowAt(t, 2, 13, 12);
    for (const [x, y, k] of [[10, 5, 1], [11, 5, 1.1], [12, 5, 1.15], [13, 4, 1.15], [13, 3, 1.05], [13, 2, 1], [12, 3, 1.2], [12, 4, 1.1], [11, 4, 1.1], [13, 5, 0.8], [13, 6, 0.7], [10, 6, 0.8]] as const) t.set(x, y, scale([236, 206, 84], k));
  });
  for (const m of SPEAR_MATERIALS) { make(`${m}_spear`, (t) => spear(t, m)); make(`${m}_spear_held`, (t) => spearHeld(t, m)); }
  boats(make);
  make('fishing_rod', (t) => rod(t, false));
  make('fishing_rod_cast', (t) => rod(t, true));
  make('note', (t) => {
    clear(t);
    for (const [x, y, w, h] of [[6, 1, 2, 11], [6, 1, 7, 3], [11, 1, 2, 9], [3, 10, 5, 4], [8, 8, 5, 4], [2, 11, 6, 2], [7, 9, 6, 2]]) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) t.set(x + i, y + j, j === 0 ? [255, 255, 255] : i === 0 ? [236, 236, 236] : [206, 206, 206]);
  });
  make('fishing_bobber', (t) => {
    clear(t);
    for (let y = 5; y <= 11; y++) for (let x = 5; x <= 10; x++) if (Math.hypot(x - 7.5, y - 8) < 3.4) t.set(x, y, scale(y < 8 ? [222, 46, 38] : [240, 240, 240], x < 7 ? 1.08 : x > 8 ? 0.78 : 1));
    t.set(7, 4, [70, 60, 60]); t.set(8, 4, [50, 42, 42]);
    for (const [x, y] of [[8, 12], [8, 13], [7, 14], [6, 13]]) t.set(x, y, [130, 132, 142]);
  });
  make('bubble', (t) => {
    clear(t);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 7.6 && d > 5.6) t.set(x, y, scale([196, 224, 255], x + y < 13 ? 1.12 : 0.82));
    }
    for (const [x, y] of [[5, 4], [4, 5], [5, 5], [6, 4], [4, 6]]) t.set(x, y, [255, 255, 255]);
  });
  make('soul', (t) => {
    // A pale face with a trailing wisp.
    clear(t);
    const rows = ['....####....', '..########..', '.##########.', '.##########.', '.##..##..##.', '.##..##..##.', '.##########.', '..####.###..', '..###..###..', '...######...', '....#####...', '.....####...', '......###...', '.......#....'];
    rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') t.set(x + 2, y + 1, mixc([236, 250, 250], [92, 196, 204], Math.min(1, Math.max(0, y / 13 * 0.9 + (r.next() - 0.5) * 0.25)))); else if (y > 3 && y < 9 && x > 1 && x < 10) t.set(x + 2, y + 1, [30, 74, 84]); }));
  });
  for (const [id, look] of Object.entries(DISC_LOOKS)) make(`music_disc_${id}`, (t) => disc(t, look));
  const ink: RGB = [58, 50, 44];
  make('flower_banner_pattern', (t) => sheet(t, r, ['.##.##..', '.##.##..', '##+++##.', '..+++...', '##+++##.', '.##.##..', '.##.##..'], [176, 74, 60]));
  make('skull_banner_pattern', (t) => sheet(t, r, ['.######.', '########', '#..##..#', '#..##..#', '###..###', '.######.', '.#.##.#.'], ink));
  make('piglin_banner_pattern', (t) => sheet(t, r, ['#......#', '########', '#.####.#', '########', '##.##.##', '##.##.##', '.######.'], [168, 88, 74]));
  make('field_masoned_banner_pattern', (t) => sheet(t, r, ['###.####', '###.####', '........', '######.#', '######.#', '........', '###.####', '###.####'], [146, 78, 62]));
  make('bordure_indented_banner_pattern', (t) => sheet(t, r, ['########', '#.#..#.#', '##....##', '#......#', '#......#', '##....##', '#.#..#.#', '########'], [74, 116, 56]));
  make('rib_armor_trim_smithing_template', (t) => template(t, r, [[52, 18, 20], [84, 32, 34], [112, 46, 46], [142, 66, 62]], [232, 216, 196], ['...##...', '##.##.##', '+######+', '...##...', '##.##.##', '+######+', '...##...', '.##..##.']));
  make('snout_armor_trim_smithing_template', (t) => template(t, r, [[22, 20, 26], [36, 33, 40], [52, 48, 57], [74, 69, 80]], [240, 192, 64], ['........', '.######.', '########', '#+#..#+#', '#+#..#+#', '########', '.######.', '..+..+..']));
  for (const c of DYE_COLOURS) make(`${c}_harness`, (t) => harness(t, mixc(CLOTH[c] as RGB, [128, 128, 128], 0.06)));
}
