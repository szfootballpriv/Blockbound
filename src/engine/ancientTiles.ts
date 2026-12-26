import { Random } from '../world/gen/random';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';
import { grain } from './netherTiles';

/** What sniffers dig up (torchflowers, pitcher plants), their egg, and beetroots. */
const S = 16;
type Key = Record<string, RGB>;
function draw(t: Tile, rows: readonly string[], key: Key, x0 = 0, y0 = 0): void {
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (key[c] && x + x0 >= 0 && x + x0 < S && y + y0 < S && y + y0 >= 0) t.set(x + x0, y + y0, key[c]); }));
}
const LEAF: RGB[] = [[36, 92, 78], [52, 122, 98], [78, 158, 122], [120, 198, 150]];
const POD: Key = { a: [38, 74, 104], b: [58, 116, 142], c: [92, 164, 180], d: [142, 210, 212], e: [196, 236, 226], r: [214, 120, 96], s: [244, 168, 126], y: [250, 214, 150] };

export function paintAncient(make: Make): void {
  const r = new Random(0xa2c1);
  const dot = (t: Tile, x: number, y: number, c: RGB) => { if (x >= 0 && x < S && y >= 0 && y < S) t.set(x, y, c); };

  // --- Beetroots: red stems with broad dark leaves; ripe ones push up out of the soil. ---------------------------------------
  for (let stage = 0; stage < 4; stage++) make(`beetroots_stage${stage}`, (t) => {
    clear(t);
    const h = [3, 5, 7, 10][stage];
    for (const [x0, lean] of [[2, -1], [6, 1], [9, -1], [13, 1]] as const) {
      for (let k = 0; k < h; k++) dot(t, x0 + Math.round(k / h * lean), 15 - k, scale([146, 34, 52], 1.1 - k * 0.02 + r.next() * 0.1));
      const top = 15 - h, w = [0, 1, 1, 2][stage];
      for (let dy = 0; dy <= 2 + stage; dy++) for (let dx = -w; dx <= w; dx++) {
        if (Math.abs(dx) === w && w > 0 && (dy === 0 || dy === 2 + stage)) continue;
        dot(t, x0 + lean + dx, top + dy, dx === 0 && dy > 0 ? [170, 48, 60] : scale([58, 128, 46], (1.12 - dy * 0.08) * grain(r, 0.08)));
      }
      if (stage === 3) for (const [dx, dy, c] of [[-1, 15, [122, 24, 40]], [0, 15, [170, 40, 58]], [1, 15, [138, 28, 46]], [0, 14, [196, 62, 78]], [-1, 14, [152, 34, 52]]] as [number, number, RGB][]) dot(t, x0 + dx, dy, c);
    }
  });
  const ROOT: Key = { a: [84, 14, 30], b: [126, 24, 44], c: [166, 38, 58], d: [204, 72, 88], g: [52, 112, 40], h: [82, 152, 56], t: [150, 44, 60] };
  make('beetroot', (t) => { clear(t); draw(t, ['..........hh....', '........h.ghh...', '........gh.gh...', '.........gt.....', '.....aaaat......', '....abccct......', '...abccddcb.....', '..abccddccba....', '..abcccccba.....', '..abcccccba.....', '..aabccccba.....', '...abbccba......', '..aaaabba.......', '.aba..aa........', '.a..............'], ROOT); });
  make('beetroot_seeds', (t) => { clear(t); const k: Key = { a: [98, 78, 48], b: [156, 128, 82], c: [198, 170, 118] }; for (const [x, y] of [[4, 4], [9, 3], [6, 8], [11, 8], [3, 11], [8, 12]]) draw(t, ['.bc', 'abb', '.a.'], k, x, y); });
  make('beetroot_soup', (t) => { clear(t); draw(t, ['................', '................', '................', '....bbbbbbbb....', '..bbrrrrrrrrbb..', '.bbrrsrrrrsrrbb.', '.wbbrrrssrrrbbw.', '.wwbbbbbbbbbbww.', '.dwwwwwwwwwwwwd.', '..dwwwwwwwwwwd..', '..dwwwwwwwwwwd..', '...ddwwwwwwdd...', '.....dddddd.....'], { b: [150, 110, 68], w: [128, 90, 52], d: [92, 62, 34], r: [156, 28, 44], s: [206, 74, 84] }); });

  // --- Torchflowers -----------------------------------------------------------------------------------------------------------------
  const CREST: Key = { a: [44, 96, 72], b: [70, 136, 92], c: [214, 92, 30], d: [246, 156, 44], e: [255, 220, 110] };
  make('torchflower_crop_0', (t) => { clear(t); draw(t, ['.b.b.', '.abb.', '..a..', '.ba..', '..ab.', '..a..'], CREST, 5, 10); });
  make('torchflower_crop_1', (t) => { clear(t); draw(t, ['...c...', '..cd...', '..cdc..', '..bcb..', '.bbab..', 'b..a...', '...ab..', '.b.a.b.', '..bab..', '...a...'], CREST, 4, 6); });
  make('torchflower_seeds', (t) => { clear(t); const k: Key = { a: [128, 48, 24], b: [208, 92, 34], c: [250, 176, 72] }; for (const [x, y] of [[3, 3], [9, 2], [6, 7], [11, 8], [3, 11], [8, 12]]) draw(t, ['.c.', 'abc', 'ab.'], k, x, y); });

  // --- Pitcher plants: a scaly blue bulb, wide leaves, and two pitchers with red lips. --------------------------------------------
  make('pitcher_bulb_side', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const scaleRow = (y + (x >> 2) % 2 * 2) % 4, c = mixc([58, 116, 142], [176, 152, 104], Math.max(0, (y - 11) / 6)); t.set(x, y, scale(c, (scaleRow === 0 ? 0.74 : scaleRow === 3 ? 1.2 : 1) * (x % 4 === 0 ? 0.88 : 1) * grain(r, 0.05))); }
  });
  make('pitcher_bulb_top', (t) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const d = Math.hypot(x - 7.5, y - 7.5), a = Math.atan2(y - 7.5, x - 7.5); t.set(x, y, scale(mixc([142, 206, 196], [62, 122, 146], Math.min(1, d / 6.5)), (Math.sin(a * 5 + d * 0.9) > 0.55 ? 0.78 : 1.04) * grain(r, 0.05))); }
  });
  const leaves = (t: Tile, base: number, list: readonly (readonly [dx: number, up: number])[]) => {
    for (const [dx, up] of list) for (let k = 0; k <= up; k++) {
      const f = k / up, x = 7.5 + dx * f * (1.15 - f * 0.15), y = base - up * Math.sin(f * 1.7), w = f < 0.2 ? 0 : f < 0.8 ? 1 : 0;
      for (let i = -w; i <= w; i++) dot(t, Math.round(x + (dx > 0 ? 0 : -0.01)), Math.round(y) + i, scale(LEAF[i < 0 ? 3 : i === 0 ? 2 : 1], grain(r, 0.06)));
      dot(t, Math.round(x), Math.round(y), scale(LEAF[2], grain(r, 0.06)));
    }
  };
  const stem = (t: Tile, x: number, y0: number, y1: number) => { for (let y = y0; y <= y1; y++) { dot(t, x, y, scale(LEAF[2], grain(r, 0.06))); dot(t, x + 1, y, scale(LEAF[0], grain(r, 0.06))); } };
  make('pitcher_crop_1', (t) => { clear(t); leaves(t, 11, [[-4, 4], [4, 4]]); stem(t, 7, 7, 11); });
  make('pitcher_crop_2', (t) => { clear(t); leaves(t, 11, [[-6, 5], [6, 5], [-3, 8], [3, 8]]); stem(t, 7, 4, 11); draw(t, ['.cc.', 'bcdb', 'abca'], POD, 6, 2); });
  make('pitcher_crop_3', (t) => { clear(t); leaves(t, 11, [[-7, 5], [7, 5], [-5, 8], [5, 8]]); stem(t, 7, 0, 11); });
  make('pitcher_crop_3_upper', (t) => { clear(t); stem(t, 7, 12, 15); draw(t, ['..bccb..', '.bcddcb.', 'abcddcba', 'abcccba.', '.abbbba.', '..aaaa..'], POD, 4, 7); });
  const PITCHER_A = ['.rsssr..', 'rsyyyssr', '.bcddcb.', '.bcdecb.', 'abcddcba', 'abcddcba', '.abcccba', '.abbbba.', '..aabb..'];
  const PITCHER_B = ['..rssr.', '.rsyysr', '.bcddcb', 'abcdecb', 'abcddba', '.abccb.', '..aab..'];
  make('pitcher_crop_4', (t) => { clear(t); leaves(t, 11, [[-7, 6], [7, 6], [-6, 9], [6, 9]]); stem(t, 7, 0, 11); });
  make('pitcher_crop_4_upper', (t) => { clear(t); stem(t, 7, 11, 15); draw(t, PITCHER_A, POD, 1, 3); draw(t, PITCHER_B, POD, 9, 5); });
  make('pitcher_plant_bottom', (t) => { clear(t); leaves(t, 15, [[-7, 6], [7, 6], [-6, 10], [6, 10], [-3, 12]]); stem(t, 7, 0, 15); });
  make('pitcher_plant_top', (t) => { clear(t); stem(t, 7, 11, 15); draw(t, PITCHER_A, POD, 1, 3); draw(t, PITCHER_B, POD, 9, 5); });
  make('pitcher_pod', (t) => { clear(t); draw(t, ['.......dd.......', '......dcc.......', '.....bccb.......', '....bccdcb......', '...bccddcab.....', '..bbcddccabb....', '..abccccbbaa....', '.abbbccbbbbaa...', '.aabbbbbbbaaa...', '..aabbbbbaaa....', '..aaabbbaaa.....', '...aaaaaaa......', '....a.a.a.......'], { ...POD, a: [64, 58, 52], b: [70, 122, 132] }, 1, 1); });

  // --- The sniffer's egg: red with green patches, and more of it broken every time. ----------------------------------------------
  const CRACKS = [[], [[7, 0], [7, 1], [8, 2], [8, 3], [7, 4], [6, 5], [7, 5], [9, 3]], [[7, 0], [7, 1], [8, 2], [8, 3], [7, 4], [6, 5], [7, 5], [9, 3], [10, 4], [11, 5], [11, 6], [5, 6], [4, 7], [4, 8], [7, 6], [8, 7], [8, 8], [12, 7], [3, 9], [9, 9], [2, 1], [2, 2], [3, 3], [13, 1], [13, 2]]] as const;
  const shell = (seed: number, hatch: number, top: boolean) => (t: Tile) => {
    const q = new Random(seed), spots = Array.from({ length: 7 }, () => [q.next() * 16, q.next() * 16, 1.4 + q.next() * 1.8]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const near = Math.min(...spots.map(([a, b, d]) => Math.hypot(x - a, y - b) - d)), up = top ? 1.08 : 1.16 - y * 0.024;
      const c: RGB = near < -0.7 ? [92, 152, 92] : near < 0 ? [58, 112, 74] : mixc([184, 62, 44], [150, 42, 38], q.next() * 0.7);
      t.set(x, y, scale(c, up * grain(q, 0.05)));
    }
    if (!top) for (let y = 0; y < S; y++) { for (const x of [1, 14]) t.set(x, y, scale([128, 36, 34], 1 - y * 0.02)); }
    for (const [x, y] of CRACKS[hatch]) { t.set(x, top ? y + 2 : y, [58, 18, 20]); if (hatch === 2) t.set(Math.min(15, x + 1), top ? y + 2 : y, [226, 126, 96]); }
  };
  for (const h of [0, 1, 2]) { make(`sniffer_egg_side_${h}`, shell(0x51f, h, false)); make(`sniffer_egg_top_${h}`, shell(0x520, h, true)); }
  make('sniffer_egg', (t) => {
    clear(t);
    const q = new Random(0x51f), spots = [[6, 5, 2.1], [10, 9, 2.4], [5, 11, 1.8], [9, 3, 1.2]];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot((x - 7.5) / 5.6, (y - 8) / (y < 8 ? 7.6 : 6.9));
      if (d > 1) continue;
      const near = Math.min(...spots.map(([a, b, w]) => Math.hypot(x - a, y - b) - w)), c: RGB = near < -0.6 ? [96, 158, 94] : near < 0 ? [58, 112, 74] : [184, 62, 44];
      t.set(x, y, d > 0.86 ? scale(c, 0.55) : scale(c, (1.24 - (x + y) * 0.022) * grain(q, 0.05)));
    }
  });
}
