import { Random } from '../world/gen/random';
import { ALL_WOODS, type AnyWood } from '../world/buildingBlocks';
import { DYE_COLOURS } from '../world/blocks';
import { TINT_A, clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Stage 8.5 textures: stripped wood, signs, shelves, lanterns, campfires, pumpkins, banners and dried ghasts. */

const S = 16;
const each = (t: Tile, f: (x: number, y: number) => RGB | null): void => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = f(x, y); if (c) t.set(x, y, c); }
};
const grain = (r: Random, k = 0.05) => 1 - k + r.next() * k * 2;
const pick = (tones: RGB[], v: number): RGB => tones[Math.max(0, Math.min(tones.length - 1, Math.floor(v * tones.length)))];
export function art(t: Tile, r: Random, rows: string[], colours: Record<string, RGB>, k = 0.02): void {
  clear(t);
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (colours[c]) t.set(x, y, scale(colours[c], grain(r, k))); }));
}

/** Of each wood: the inside of a trunk (three tones, dark to light), its planks, its bark. */
export const WOOD_TONES: Record<AnyWood, { heart: [RGB, RGB, RGB]; plank: RGB; bark: RGB }> = {
  oak: { heart: [[150, 120, 70], [177, 144, 86], [192, 160, 102]], plank: [164, 132, 80], bark: [104, 82, 50] },
  birch: { heart: [[172, 152, 98], [196, 177, 119], [214, 196, 140]], plank: [196, 178, 124], bark: [216, 214, 208] },
  spruce: { heart: [[94, 70, 40], [115, 89, 52], [130, 102, 62]], plank: [116, 86, 50], bark: [60, 40, 20] },
  jungle: { heart: [[146, 108, 66], [171, 132, 84], [186, 148, 98]], plank: [160, 115, 80], bark: [87, 67, 27] },
  acacia: { heart: [[148, 76, 46], [174, 92, 59], [190, 108, 70]], plank: [168, 90, 50], bark: [103, 96, 86] },
  dark_oak: { heart: [[62, 47, 30], [80, 62, 40], [96, 76, 50]], plank: [66, 43, 20], bark: [60, 46, 26] },
  cherry: { heart: [[196, 126, 128], [214, 148, 146], [230, 172, 166]], plank: [227, 180, 171], bark: [58, 36, 47] },
  pale_oak: { heart: [[208, 196, 192], [226, 216, 212], [242, 234, 230]], plank: [227, 217, 214], bark: [96, 86, 82] },
  mangrove: { heart: [[96, 38, 34], [122, 52, 46], [146, 68, 58]], plank: [122, 56, 50], bark: [90, 69, 44] },
  poplar: { heart: [[176, 160, 112], [198, 184, 138], [216, 204, 162]], plank: [204, 188, 136], bark: [150, 148, 128] },
  bamboo: { heart: [[160, 140, 58], [190, 170, 78], [212, 194, 106]], plank: [194, 174, 82], bark: [130, 148, 56] },
  crimson: { heart: [[106, 42, 70], [137, 57, 90], [156, 72, 106]], plank: [104, 49, 72], bark: [70, 22, 31] },
  warped: { heart: [[38, 116, 112], [57, 150, 147], [78, 172, 164]], plank: [44, 108, 104], bark: [50, 48, 70] },
};

function wood(make: Make, r: Random): void {
  for (const w of ALL_WOODS) {
    const { heart, plank, bark } = WOOD_TONES[w];
    // Peeled wood: smooth, its grain in long upright lines.
    make(`stripped_${w}_log`, (t) => {
      const lines = Array.from({ length: S }, (_, x) => [0.62, 0.5, 0.7, 0.34, 0.6, 0.74, 0.52, 0.66, 0.3, 0.58, 0.72, 0.5, 0.64, 0.36, 0.56, 0.7][x]);
      each(t, (x, y) => scale(pick(heart, lines[x] + (r.next() - 0.5) * 0.12), grain(r, 0.03) * (((x * 7 + y * 3) % 23) === 0 ? 0.9 : 1)));
      for (let i = 0; i < 5; i++) { const x = r.nextInt(S), y = r.nextInt(S), len = 3 + r.nextInt(5); for (let k = 0; k < len; k++) t.set(x, (y + k) % S, heart[0]); }
    });
    make(`stripped_${w}_log_top`, (t) => each(t, (x, y) => {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), k = Math.floor(d + 0.5), round = Math.hypot(x - 7.5, y - 7.5) > 9.4;
      if (k >= 8 || round) return scale(heart[1], grain(r, 0.04));
      return scale(k === 7 ? heart[0] : k % 2 ? heart[2] : k === 0 ? heart[0] : heart[1], grain(r, 0.03));
    }));
    // The board of a sign in the upper half, its post below. (A sign's front takes the rows from 0 to 7, its edges 7 and 8.)
    make(`${w}_sign_face`, (t) => {
      each(t, (x, y) => {
        if (y < 9) {
          const rim = y === 0 || x === 0 ? 1.12 : y >= 7 || x === 15 ? 0.72 : 0, line = y === 3 && x > 0 && x < 15;
          return scale(plank, (rim || (line ? 0.84 : 1 + ((x * 5 + y * 3) % 11 === 0 ? -0.07 : 0.03))) * grain(r, 0.035));
        }
        return scale(w === 'birch' ? plank : bark, (x % 3 === 0 ? 0.82 : 1.05) * grain(r, 0.06));
      });
    });
    make(`${w}_hanging_sign_face`, (t) => each(t, (x, y) => {
      if (y < 6) return scale(heart[1], grain(r, 0.05));
      const e = Math.min(x - 1, 14 - x, y - 6, 15 - y);
      if (e <= 0) return scale(heart[y === 6 || x <= 1 ? 2 : 0], (y === 15 || x >= 14 ? 0.86 : 1.02) * grain(r, 0.03));
      return scale(e === 1 ? heart[0] : heart[1], (y % 4 === 1 ? 0.95 : 1.02) * grain(r, 0.03));
    }));
    // A shelf from the front: the board above and below, the back in shadow, and three places parted by a thin line.
    make(`${w}_shelf`, (t) => each(t, (x, y) => {
      if (y < 4 || y > 11) {
        const row = y < 4 ? y : y - 12;
        return scale(plank, (row === 0 ? 1.16 : row === 3 ? 0.72 : 1) * ((x + (y < 4 ? 0 : 5)) % 11 === 7 ? 0.86 : 1) * grain(r, 0.04));
      }
      if (x === 0 || x === 15) return scale(plank, 0.86 * grain(r, 0.04));
      const part = x === 5 || x === 10;
      return scale(plank, (part ? 0.44 : y === 4 ? 0.5 : y === 5 ? 0.58 : 0.68) * grain(r, 0.05));
    }));
    // Items: a sign on its post, and one on its chains.
    make(`${w}_sign`, (t) => {
      const lit = scale(plank, 1.15), dim = scale(plank, 0.68), post = w === 'birch' ? scale(plank, 0.8) : bark;
      clear(t);
      for (let y = 2; y <= 9; y++) for (let x = 1; x <= 14; x++) t.set(x, y, scale(y === 2 || x === 1 ? lit : y === 9 || x === 14 ? dim : (y === 4 || y === 6) && x > 3 && x < 12 - (y === 6 ? 2 : 0) ? scale(plank, 0.5) : plank, grain(r, 0.03)));
      for (let y = 10; y <= 14; y++) { t.set(7, y, scale(post, 1.12)); t.set(8, y, scale(post, 0.8)); }
    });
    make(`${w}_hanging_sign`, (t) => {
      clear(t);
      const link: RGB = [82, 88, 104], shine: RGB = [128, 136, 154];
      for (let x = 1; x <= 14; x++) { t.set(x, 0, scale(heart[2], grain(r, 0.03))); t.set(x, 1, scale(heart[0], grain(r, 0.03))); }
      for (const x of [3, 11]) for (let y = 2; y < 6; y++) { t.set(x + (y & 1), y, shine); if (y & 1) t.set(x, y, link); else t.set(x + 1, y, link); }
      for (let y = 6; y <= 14; y++) for (let x = 1; x <= 14; x++) t.set(x, y, scale(y === 6 || x === 1 ? heart[2] : y === 14 || x === 14 ? heart[0] : (y === 9 || y === 11) && x > 3 && x < (y === 9 ? 12 : 10) ? scale(heart[0], 0.6) : heart[1], grain(r, 0.03)));
    });
    if (w === 'crimson' || w === 'warped') continue;
    // Trapdoors, each wood with a pattern of its own.
    make(`${w}_trapdoor`, (t) => {
      clear(t);
      each(t, (x, y) => {
        const e = Math.min(x, y, 15 - x, 15 - y), sx = Math.min(x, 15 - x), sy = Math.min(y, 15 - y);
        const hole = w === 'oak' ? sx > 2 && sx < 7 && sy > 2 && sy < 7
          : w === 'jungle' ? (sx > 2 && sx < 7 && sy > 2 && sy < 7 && !(sx === 3 && sy === 3) && !(sx === 6 && sy === 6))
            : w === 'acacia' ? (sx > 2 && sx < 7 && (sy === 3 || sy === 4 || sy === 6)) && x !== y
              : w === 'cherry' ? Math.hypot(sx - 7.5, sy - 4) < 1.7 || Math.hypot(sx - 4, sy - 7.5) < 1.7 : w === 'mangrove' ? e > 2 && (x + y) % 5 > 1 && (x - y + 32) % 5 > 1
                : w === 'poplar' ? sx > 2 && (sy === 3 || sy === 4 || sy === 6) : w === 'bamboo' ? e > 3 && x % 3 !== 1 && sy > 4 : false;
        if (hole) return null;
        const band = w === 'spruce' ? (sy === 2 || sy === 3 ? 0.76 : 0) : w === 'dark_oak' ? (e > 2 && (sx === 5 || sy === 5) ? 0.7 : 0) : w === 'pale_oak' ? (sx === 4 || sx === 7 ? 0.8 : 0) : w === 'bamboo' ? (x % 3 === 0 ? 0.8 : x % 3 === 1 ? 1.12 : 0) : w === 'birch' ? (sx === 7 || sy === 7 ? 1.14 : e === 3 ? 0.84 : 0) : 0;
        return scale(plank, (e === 0 ? 0.72 : e === 1 ? 1.14 : band || (y % 4 === 3 ? 0.88 : 1)) * grain(r, 0.04));
      });
      if (w === 'spruce' || w === 'dark_oak' || w === 'birch') for (const y of [4, 11]) { t.set(0, y, [84, 84, 90]); t.set(1, y, [122, 122, 130]); t.set(2, y, [92, 92, 98]); }
    });
  }
}

const LINK: Record<string, RGB> = { l: [102, 110, 130], m: [66, 72, 90], d: [40, 44, 58] };
function metal(make: Make, r: Random): void {
  // Links seen from the front and from the side by turns, down the middle of the tile.
  const chain = ['lml', 'l.m', 'm.d', 'mdd', '.l.', '.m.', '.d.', '.m.'];
  make('iron_chain', (t) => { clear(t); for (let y = 0; y < S; y++) [...chain[y % 8]].forEach((c, x) => { if (LINK[c]) t.set(6 + x, y, scale(LINK[c], grain(r, 0.04))); }); });
  make('iron_chain_along', (t) => { clear(t); for (let x = 0; x < S; x++) [...chain[x % 8]].forEach((c, y) => { if (LINK[c]) for (const o of [0, 1]) t.set(x, 6 + y + o, scale(LINK[c], grain(r, 0.04))); }); });
  make('iron_chain_item', (t) => art(t, r, ['', '.......lml......', '.......l.m......', '.......mdd......', '........l.......', '........m.......', '.......lml......', '.......l.m......', '.......m.d......', '.......mdd......', '........l.......', '........m.......', '.......lml......', '.......l.m......', '.......mdd......', ''], LINK));
  // Both chains of a hanging sign, meeting under what they hang from: rows 0 to 5.
  make('sign_chains', (t) => {
    clear(t);
    for (let y = 0; y < 6; y++) for (const s of [-1, 1]) { const x = 7.5 + s * (1 + y * 1.05); t.set(Math.floor(x), y, scale(y & 1 ? LINK.m : LINK.l, grain(r, 0.04))); t.set(Math.floor(x + 1), y, scale(LINK.d, grain(r, 0.04))); }
  });
  for (const soul of [false, true]) {
    const name = soul ? 'soul_lantern' : 'lantern';
    const iron: RGB[] = [[48, 53, 68], [70, 77, 96], [98, 107, 130]];
    const fire: RGB[] = soul ? [[44, 146, 156], [96, 220, 226], [216, 255, 252]] : [[214, 116, 38], [250, 180, 76], [255, 240, 176]];
    // The housing at columns 5-10: rows 9-15 the body, 7-8 its cap.
    make(name, (t) => {
      clear(t);
      for (let y = 7; y < 16; y++) for (let x = 5; x < 11; x++) {
        const cap = y < 9, sx = Math.min(x - 5, 10 - x);
        if (cap && sx < 1) continue;
        const c = cap ? iron[y === 7 ? 2 : 1] : y === 9 || y === 15 ? iron[y === 9 ? 2 : 0] : sx === 0 ? iron[1] : fire[y === 10 ? 0 : y >= 13 && sx === 2 ? 2 : y === 14 || sx === 1 ? 1 : 1];
        t.set(x, y, scale(c, grain(r, 0.03)));
      }
    });
    make(`${name}_top`, (t) => each(t, (x, y) => { const e = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return scale(e > 2 ? iron[1] : e > 1 ? iron[2] : iron[0], grain(r, 0.04)); }));
    make(`${name}_item`, (t) => art(t, r, ['.......mm.......', '......m..m......', '......m..m......', '.......mm.......', '......hhhh......', '.....hmmmmd.....', '....hhhhhhmd....', '....mffoofmd....', '....mfoooofd....', '....mfoWWofd....', '....mfoWWofd....', '....mfoooofd....', '....mffoofmd....', '....mmmmmmdd....', '.....dddddd.....', ''],
      { h: iron[2], m: iron[1], d: iron[0], f: fire[0], o: fire[1], W: fire[2] }));
  }
  make('raw_gold_block', (t) => {
    const tones: RGB[] = [[158, 96, 18], [206, 142, 34], [236, 180, 52], [252, 214, 96]];
    const pts = Array.from({ length: 9 }, () => [r.next() * S, r.next() * S, r.next()]);
    each(t, (x, y) => {
      let a = 99, b = 99, k = 0;
      for (const [px, py, v] of pts) { let dx = Math.abs(x + 0.5 - px), dy = Math.abs(y + 0.5 - py); dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy); const d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; k = v; } else if (d < b) b = d; }
      return scale(b - a < 0.9 ? tones[0] : pick(tones, 0.45 + k * 0.3 + (a < 1.6 ? 0.3 : 0)), grain(r, 0.04));
    });
  });
  // Lodestone: chiselled stone round a dark iron heart.
  const stone: RGB[] = [[86, 87, 92], [118, 119, 124], [146, 147, 152], [170, 171, 176]];
  make('lodestone_side', (t) => each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y);
    if (e === 0) return scale(x === 0 || y === 0 ? stone[3] : stone[0], grain(r, 0.04));
    if (e === 1) return scale(stone[2], grain(r, 0.04));
    if (e === 2) return scale(stone[0], 0.9 * grain(r, 0.04));
    const arrow = Math.abs(x - 7.5) + Math.abs(y - 7.5);
    return scale(arrow < 3 ? [58, 60, 68] : (x + y) % 5 === 0 ? stone[1] : stone[2], grain(r, 0.05));
  }));
  make('lodestone_top', (t) => each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y), d = Math.hypot(x - 7.5, y - 7.5);
    if (e === 0) return scale(x === 0 || y === 0 ? stone[3] : stone[0], grain(r, 0.04));
    if (e === 1) return scale(stone[2], grain(r, 0.04));
    if (d < 2) return scale([48, 50, 58], grain(r, 0.05));
    if (d < 3.2) return scale([198, 70, 54], x + y < 15 ? 1.1 : 0.8);
    if (d < 4.4) return scale([64, 66, 76], grain(r, 0.05));
    if (Math.abs(x - 7.5) < 1 || Math.abs(y - 7.5) < 1) return scale(stone[0], 0.9);
    return scale(stone[1 + ((x ^ y) & 1)], grain(r, 0.04));
  }));
  const board: RGB = [120, 80, 56];
  make('jukebox_side', (t) => each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y);
    if (e === 0) return scale(board, (x === 0 || y === 0 ? 1.1 : 0.55) * grain(r, 0.04));
    if (e === 1) return scale(board, 0.62 * grain(r, 0.04));
    const rung = (x + (y >> 2) * 3) % 6;
    return scale(board, (y % 4 === 1 ? 0.7 : rung === 0 ? 0.76 : 1.02) * grain(r, 0.05));
  }));
  make('jukebox_top', (t) => each(t, (x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y);
    if (e < 2) return scale(board, (e === 0 ? (x === 0 || y === 0 ? 1.12 : 0.6) : 0.92) * grain(r, 0.04));
    if (y >= 7 && y <= 8 && x > 2 && x < 13) return scale([22, 16, 14], grain(r, 0.1)); // the slot a disc goes in
    if ((y === 6 || y === 9) && x > 2 && x < 13) return scale(board, 0.58);
    return scale(board, (e === 2 ? 0.7 : 1.16) * grain(r, 0.05));
  }));
}

function fires(make: Make, r: Random): void {
  const bark: RGB[] = [[52, 38, 22], [78, 58, 34], [104, 80, 48]], heart: RGB[] = [[134, 104, 60], [170, 136, 82], [196, 160, 100]];
  const log = (t: Tile, x: number, y: number) => t.set(x, y, scale(pick(bark, ((y * 5 + (x >> 2) * 3) % 7) / 7), grain(r, 0.06)));
  // Logs as they lie: rows 12 to 15 are a side of one, 4 high.
  make('campfire_log', (t) => each(t, (x, y) => scale(pick(bark, ((x * 3 + y * 5) % 9) / 9), grain(r, 0.06))));
  make('campfire_log_side', (t) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) log(t, x, y); });
  make('campfire_log_along', (t) => each(t, (x, y) => scale(pick(bark, ((x * 5 + (y >> 2) * 3) % 7) / 7), grain(r, 0.06))));
  make('campfire_log_end', (t) => each(t, (x, y) => { const a = x & 3, b = y & 3, rim = a === 0 || a === 3 || b === 0 || b === 3; return scale(rim ? bark[1] : heart[(a + b) & 1 ? 1 : 2], grain(r, 0.05)); }));
  const ash: RGB[] = [[46, 42, 40], [66, 62, 60], [92, 88, 84]];
  make('campfire_ash', (t) => each(t, () => scale(pick(ash, r.next()), grain(r, 0.06))));
  for (const [name, hot] of [['campfire', [[176, 52, 14], [236, 120, 28], [255, 206, 92]]], ['soul_campfire', [[18, 104, 116], [48, 190, 196], [178, 250, 246]]]] as [string, RGB[]][]) {
    make(`${name}_log_lit`, (t) => each(t, (x, y) => {
      const v = Math.sin(x * 1.7 + (y & 3) * 2.1) + Math.sin(x * 0.63 + 1.4);
      return v > 0.9 ? scale(hot[v > 1.5 ? 2 : 1], grain(r, 0.05)) : v > 0.45 ? scale(hot[0], grain(r, 0.06)) : scale(pick(bark, r.next() * 0.7), grain(r, 0.06));
    }));
    make(`${name}_ash_lit`, (t) => each(t, () => { const v = r.next(); return v < 0.16 ? hot[2] : v < 0.4 ? hot[1] : v < 0.6 ? hot[0] : scale(pick(ash, r.next()), grain(r, 0.05)); }));
    // Three tongues that sway and lick, eight frames that meet end to end.
    for (let f = 0; f < 8; f++) make(`${name}_fire_${f}`, (t) => {
      clear(t);
      const a = f / 8 * Math.PI * 2;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const up = 15 - y;
        let heat = -1;
        for (const [cx, wide, tall, ph] of [[7.6, 3.4, 15, 0], [3.8, 2.3, 9.5, 2.2], [11.6, 2.4, 10.5, 4.1]]) {
          const h = tall * (0.86 + 0.14 * Math.sin(a + ph)), k = up / h;
          if (k > 1) continue;
          const sway = Math.sin(a + ph + up * 0.45) * up * 0.09, w = wide * Math.pow(1 - k, 0.72) * (0.92 + 0.1 * Math.sin(up * 1.2 - a * 2 + ph));
          heat = Math.max(heat, (1 - Math.abs(x + 0.5 - cx - sway) / Math.max(0.2, w)) * (1.15 - k * 0.6));
        }
        // Sparks that rise above the flames.
        const spark = [[5, 0], [9, 3], [12, 6]].some(([sx, o]) => x === sx && y === 7 - ((f + o) % 8));
        if (heat <= 0) { if (spark) t.set(x, y, hot[1]); continue; }
        t.set(x, y, scale(hot[heat > 0.62 ? 2 : heat > 0.28 ? 1 : 0], grain(r, 0.03)));
      }
    });
    make(`${name}_item`, (t) => art(t, r, ['', '', '.......f........', '.....f.ff.......', '.....ffoff..f...', '....ffoWoff.f...', '....foWWWoff....', '...ffoWWWoff....', '...ffoWWooff....', '..bbfoooofbbh...', '.bhhbbffbbhhhb..', '.dbbhhbbhhbbbd..', '..ddbbhhbbbdd...', '.bhhbbddbbhhhb..', '.dbbd....dbbbd..', ''],
      { f: hot[0], o: hot[1], W: hot[2], b: bark[1], h: bark[2], d: bark[0] }));
  }
}

function garden(make: Make, r: Random): void {
  const skin: RGB[] = [[150, 78, 14], [190, 108, 20], [216, 132, 32], [234, 158, 58]];
  const rib = [2, 3, 2, 0, 1, 3, 2, 0, 2, 3, 2, 1, 0, 2, 3, 1];
  const side = (t: Tile) => each(t, (x, y) => scale(skin[y === 15 ? Math.max(0, rib[x] - 1) : rib[x]], (y === 0 ? 0.9 : 1) * grain(r, 0.05)));
  make('pumpkin_side', side);
  make('pumpkin_top', (t) => {
    each(t, (x, y) => { const dx = x - 7.5, dy = y - 7.5, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy); return scale(skin[Math.cos(a * 8) > 0.35 ? 3 : Math.cos(a * 8) < -0.55 ? 0 : 2], (d < 3 ? 0.78 : 1) * grain(r, 0.05)); });
    for (const [x, y] of [[7, 7], [8, 7], [7, 8], [8, 8], [8, 6], [9, 6]]) t.set(x, y, scale([104, 122, 42], y === 6 ? 1.15 : 0.9 + (x & 1) * 0.15));
  });
  const FACE = ['', '', '', '..xx........xx..', '..xxx......xxx..', '..xxxx....xxxx..', '..xxxxx..xxxxx..', '', '.......xx.......', '', '.xx..........xx.', '.xxxx.xxxx.xxxx.', '..xxxxxxxxxxxx..', '...xx.xxxx.xx...', '', ''];
  for (const lit of [false, true]) make(lit ? 'jack_o_lantern' : 'carved_pumpkin', (t) => {
    side(t);
    FACE.forEach((row, y) => [...row].forEach((c, x) => {
      if (c !== 'x') return;
      const rim = FACE[y - 1]?.[x] !== 'x', low = FACE[y + 1]?.[x] !== 'x';
      t.set(x, y, scale(lit ? (rim ? [214, 130, 20] : low ? [255, 246, 170] : [252, 206, 70]) : rim ? [44, 20, 6] : low ? [104, 58, 14] : [66, 32, 8], grain(r, 0.04)));
    }));
  });
  // Stems are grey: how ripe they are colours them. One stands in the middle, one bends over to its fruit.
  make('stem', (t) => { clear(t); for (let y = 0; y < S; y++) { const w = [7, 8, 8, 7, 7, 8, 7, 7][y & 7]; t.set(w, y, scale([214, 214, 214], grain(r, 0.08)), TINT_A); t.set(w === 7 ? 8 : 7, y, scale([160, 160, 160], grain(r, 0.08)), TINT_A); if (y % 5 === 2) t.set(w === 7 ? 9 : 6, y, [190, 190, 190], TINT_A); } });
  const bent = (t: Tile, flip: boolean) => {
    clear(t);
    const set = (x: number, y: number, k: number) => t.set(flip ? 15 - x : x, y, scale([224, 199, 28], k * grain(r, 0.06)));
    for (let x = 8; x < 16; x++) { const y = Math.round(8 - Math.sin((x - 8) / 8 * Math.PI * 0.9) * 2.4); set(x, y, 0.95); set(x, y + 1, 0.68); }
    for (const [x, y] of [[8, 8], [8, 9], [9, 6]]) set(x, y, 0.85);
  };
  make('stem_attached_e', (t) => bent(t, false));
  make('stem_attached_w', (t) => bent(t, true));
}

function seeds(make: Make, r: Random): void {
  const at = [[4, 3], [8, 2], [11, 5], [3, 8], [7, 7], [11, 10], [5, 12], [9, 13]];
  for (const [name, c] of [['pumpkin_seeds', [226, 214, 164]], ['melon_seeds', [62, 52, 48]]] as [string, RGB][]) make(name, (t) => {
    clear(t);
    for (const [x, y] of at) for (const [dx, dy, k] of [[0, 0, 1.1], [1, 0, 1], [0, 1, 0.92], [1, 1, 0.74], [0, 2, 0.66]] as const) t.set(x + dx, Math.min(15, y + dy), scale(c, (name === 'melon_seeds' && k > 1 ? 1.7 : k) * grain(r, 0.03)));
  });
}

/** Colours of cloth (vanilla DyeColor's texture colours). */
export const CLOTH: Record<string, RGB> = {
  white: [249, 255, 254], orange: [249, 128, 29], magenta: [199, 78, 189], light_blue: [58, 179, 218], yellow: [254, 216, 61], lime: [128, 199, 31], pink: [243, 139, 170], gray: [71, 79, 82],
  light_gray: [157, 157, 151], cyan: [22, 156, 156], purple: [137, 50, 184], blue: [60, 68, 170], brown: [131, 84, 50], green: [94, 124, 22], red: [176, 46, 38], black: [29, 29, 33],
};
function banners(make: Make, r: Random): void {
  const pole: RGB = [142, 110, 66];
  make('banner_pole', (t) => each(t, (x, y) => scale(pole, (x & 1 ? 0.78 : 1.08) * ((y * 5 + x) % 9 === 0 ? 0.86 : 1) * grain(r, 0.05))));
  make('banner_pole_bar', (t) => each(t, (x, y) => scale(pole, (y & 1 ? 0.74 : 1.1) * ((x * 5 + y) % 9 === 0 ? 0.86 : 1) * grain(r, 0.05))));
  for (const c of DYE_COLOURS) make(`${c}_banner`, (t) => {
    clear(t);
    const cloth = CLOTH[c];
    for (let x = 2; x <= 13; x++) { t.set(x, 0, scale(pole, 1.1)); t.set(x, 1, scale(pole, 0.76)); }
    for (let y = 2; y <= 12; y++) for (let x = 3; x <= 12; x++) t.set(x, y, scale(cloth, (x === 3 ? 1.05 : x === 12 || y === 12 ? 0.68 : (x + (y >> 2)) % 5 === 0 ? 0.88 : 0.96) * grain(r, 0.03)));
    for (let y = 13; y <= 15; y++) { t.set(7, y, pole); t.set(8, y, scale(pole, 0.72)); }
  });
}

function driedGhasts(make: Make, r: Random): void {
  for (let h = 0; h < 4; h++) {
    // From grey dust to the white of a living ghast; its eyes open as it goes.
    const k = h / 3, tones = ([[[118, 112, 112], [148, 142, 142]], [[152, 146, 146], [190, 186, 188]], [[180, 174, 172], [226, 224, 226]]] as [RGB, RGB][]).map(([a, b]) => mixc(a, b, k));
    const skin = (t: Tile, q: Random) => each(t, (x, y) => {
      const crease = Math.sin(x * 1.1 + Math.sin(y * 0.9) * 1.6) + Math.sin(y * 1.35 + 0.7);
      return scale(crease < -0.9 + k * 0.7 && crease > -1.4 ? scale(tones[0], 0.8 + k * 0.12) : pick(tones, 0.55 + crease * 0.24), grain(q, 0.05));
    });
    const seed = 0x9a57 + h;
    make(`dried_ghast_${h}_side`, (t) => skin(t, new Random(seed)));
    make(`dried_ghast_${h}_top`, (t) => skin(t, new Random(seed + 40)));
    make(`dried_ghast_${h}_front`, (t) => {
      skin(t, new Random(seed + 80));
      // Columns 3-12, rows 6-15 are its face.
      const dark: RGB = mixc([54, 48, 50], [40, 34, 38], k), tear: RGB = mixc([104, 96, 96], [132, 126, 130], k);
      for (const x0 of [4, 9]) {
        for (let x = x0; x < x0 + 3; x++) { t.set(x, 10, dark); if (h >= 2) t.set(x, 9, dark); if (h === 3) t.set(x, 11, dark); }
        if (h === 3) { t.set(x0 + 1, 10, [176, 40, 36]); t.set(x0 + 1, 9, [214, 78, 60]); }
        t.set(x0 + 1, 12, tear); if (h < 3) t.set(x0 + 1, 13, tear);
      }
      for (let x = 6; x < 10; x++) t.set(x, 14, h < 2 ? tear : dark);
    });
    make(`dried_ghast_${h}_tentacles`, (t) => { const q = new Random(seed + 120); each(t, (x, y) => scale(tones[(x + y) % 3 === 0 ? 0 : 1], grain(q, 0.06))); });
  }
  void r;
}

export function paintCraft(make: Make): void {
  const r = new Random(0x85c0);
  wood(make, r);
  metal(make, r);
  fires(make, r);
  garden(make, r);
  seeds(make, new Random(0x5eed));
  banners(make, r);
  driedGhasts(make, r);
}
