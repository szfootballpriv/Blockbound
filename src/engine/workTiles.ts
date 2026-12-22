import type { Random } from '../world/gen/random';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

/** Stage 5 L textures: the blocks villagers work at, what they sell, and the pictures on the trading screen. */

const S = 16;
type R = Random;
const each = (t: Tile, f: (x: number, y: number) => RGB | null): void => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = f(x, y); if (c) t.set(x, y, c); }
};
const rect = (t: Tile, r: R, x0: number, y0: number, x1: number, y1: number, c: RGB, grain = 0.05): void => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) t.set(x, y, scale(c, 1 - grain + r.next() * grain * 2));
};
/** A box in relief: light on its top and left edges, dark on the others. */
const relief = (t: Tile, r: R, x0: number, y0: number, x1: number, y1: number, c: RGB, k = 0.22): void => {
  rect(t, r, x0, y0, x1, y1, c);
  for (let x = x0; x <= x1; x++) { t.set(x, y0, scale(c, 1 + k)); t.set(x, y1, scale(c, 1 - k)); }
  for (let y = y0 + 1; y <= y1; y++) { t.set(x0, y, scale(c, 1 + k * 0.7)); t.set(x1, y, scale(c, 1 - k)); }
};
/** Boards lying across (or standing up), four pixels wide, their joints and grain. */
const boards = (t: Tile, r: R, c: RGB, up = false): void => {
  for (let b = 0; b < 4; b++) {
    const f = 0.92 + r.next() * 0.14, seam = r.nextInt(S);
    for (let k = 0; k < 4; k++) for (let i = 0; i < S; i++) {
      const v = f * (k === 3 ? 0.68 : i === seam ? 0.74 : r.next() < 0.13 ? 0.86 : 0.95 + r.next() * 0.08);
      if (up) t.set(b * 4 + k, i, scale(c, v)); else t.set(i, b * 4 + k, scale(c, v));
    }
  }
};
const rough = (t: Tile, r: R, c: RGB, lo = 0.88, hi = 1.08): void => each(t, () => scale(c, lo + r.next() * (hi - lo)));
const frame = (t: Tile, c: RGB): void => { for (let i = 0; i < S; i++) { t.set(i, 0, scale(c, 1.15)); t.set(0, i, scale(c, 1.08)); t.set(i, 15, scale(c, 0.62)); t.set(15, i, scale(c, 0.72)); } };

const OAK: RGB = [164, 132, 80], SPRUCE: RGB = [116, 86, 50], BIRCH: RGB = [200, 184, 134], DARK: RGB = [70, 46, 24];
const IRON: RGB = [172, 174, 178], SLATE: RGB = [78, 80, 88], STONE: RGB = [128, 128, 128], SOOT: RGB = [24, 22, 22];

function fire(t: Tile, r: R, x0: number, y0: number, x1: number, y1: number): void {
  for (let x = x0; x <= x1; x++) {
    const tongue = y0 + r.next() * (y1 - y0) * 0.75;
    for (let y = y0; y <= y1; y++) {
      const heat = (y - tongue) / (y1 - y0 + 1) + (r.next() - 0.5) * 0.2;
      t.set(x, y, y < tongue ? [58, 22, 12] : heat > 0.6 ? [255, 240, 160] : heat > 0.3 ? [255, 176, 48] : [224, 92, 20]);
    }
  }
}

function kitchens(make: Make, r: R): void {
  // Smoker: a stone oven in a log frame, with a grate over the fire.
  const wall = (t: Tile) => {
    rough(t, r, [104, 98, 90], 0.86, 1.06);
    for (const y of [4, 9]) for (let x = 0; x < S; x++) t.set(x, y, scale([72, 68, 62], 0.9 + r.next() * 0.2));
    for (const [y0, off] of [[0, 5], [5, 11], [10, 4]]) for (let y = y0; y < y0 + 4; y++) { t.set(off, y, [72, 68, 62]); t.set((off + 8) % 16, y, [72, 68, 62]); }
    for (const y of [0, 1, 14, 15]) for (let x = 0; x < S; x++) t.set(x, y, scale(DARK, (y % 2 ? 0.86 : 1.2) * (0.92 + r.next() * 0.16)));
    for (const x of [0, 1, 14, 15]) for (let y = 2; y < 14; y++) t.set(x, y, scale(DARK, (x % 2 ? 0.86 : 1.16) * (0.92 + r.next() * 0.16)));
  };
  make('smoker_side', wall);
  make('smoker_bottom', (t) => { boards(t, r, DARK); frame(t, DARK); });
  make('smoker_top', (t) => {
    wall(t);
    relief(t, r, 3, 3, 12, 12, [92, 90, 88]);
    for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) t.set(x, y, x % 2 || y === 7 || y === 8 ? scale([70, 70, 72], 0.9 + r.next() * 0.2) : SOOT);
  });
  const smoker = (lit: boolean) => (t: Tile) => {
    wall(t);
    relief(t, r, 3, 3, 12, 6, [84, 82, 80]);
    for (let x = 4; x < 12; x += 2) t.set(x, 5, SOOT); // smoke slots
    rect(t, r, 3, 8, 12, 13, SOOT, 0.2);
    if (lit) fire(t, r, 4, 9, 11, 13); else rect(t, r, 4, 12, 11, 13, [56, 40, 30], 0.3);
    for (let x = 3; x <= 12; x++) t.set(x, 9, x % 3 === 0 ? [60, 60, 62] : [104, 104, 108]);
    for (const x of [5, 8, 11]) for (let y = 8; y < 11; y++) t.set(x, y, [92, 92, 96]);
  };
  make('smoker_front', smoker(false));
  make('smoker_front_on', smoker(true));

  // Blast furnace: iron plates bolted over dark stone.
  const plates = (t: Tile) => {
    rough(t, r, [92, 92, 96], 0.9, 1.08);
    relief(t, r, 0, 0, 15, 5, [150, 150, 154]);
    for (const x of [2, 13]) { t.set(x, 2, [212, 212, 216]); t.set(x, 3, [92, 92, 96]); }
    for (let i = 0; i < S; i++) { t.set(i, 15, [52, 52, 56]); t.set(i, 6, [50, 50, 54]); }
    for (let y = 7; y < 15; y++) for (const x of [0, 15]) t.set(x, y, scale(IRON, 0.7));
  };
  make('blast_furnace_side', (t) => { plates(t); for (const [x, y] of [[4, 9], [9, 11], [12, 8], [5, 13]]) rect(t, r, x, y, x + 2, y, [70, 70, 74]); });
  make('blast_furnace_top', (t) => {
    relief(t, r, 0, 0, 15, 15, [142, 142, 146]);
    relief(t, r, 3, 3, 12, 12, [88, 88, 92]);
    rect(t, r, 5, 5, 10, 10, SOOT, 0.2);
    for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) t.set(x, y, [214, 214, 218]);
  });
  const blast = (lit: boolean) => (t: Tile) => {
    plates(t);
    relief(t, r, 2, 7, 13, 14, [120, 120, 124]);
    rect(t, r, 4, 9, 11, 13, SOOT, 0.2);
    if (lit) fire(t, r, 4, 9, 11, 13);
    for (const x of [5, 8, 10]) for (let y = 8; y <= 13; y++) t.set(x, y, lit && y > 10 ? [122, 70, 44] : [84, 84, 88]);
    rect(t, r, 5, 2, 10, 3, lit ? [214, 96, 34] : [54, 54, 58], 0.1);
  };
  make('blast_furnace_front', blast(false));
  make('blast_furnace_front_on', blast(true));
}

function carpentry(make: Make, r: R): void {
  // Barrel: tapering staves held by two iron hoops, the lid with its bung.
  const hoop = (t: Tile, y: number) => { for (let x = 0; x < S; x++) { t.set(x, y, scale([128, 118, 108], 0.94 + r.next() * 0.12)); t.set(x, y + 1, scale([84, 76, 68], 0.94 + r.next() * 0.12)); } };
  make('barrel_side', (t) => { boards(t, r, SPRUCE, true); hoop(t, 2); hoop(t, 12); for (let x = 0; x < S; x++) { t.set(x, 0, scale(SPRUCE, 1.12)); t.set(x, 15, scale(SPRUCE, 0.62)); } for (const x of [3, 11]) for (const y of [2, 12]) t.set(x, y, [186, 176, 162]); });
  const lid = (t: Tile, bung: boolean) => {
    boards(t, r, scale(SPRUCE, 1.12));
    for (let i = 0; i < S; i++) for (const k of [0, 1]) for (const [x, y] of [[i, k], [k, i], [i, 15 - k], [15 - k, i]]) t.set(x, y, scale(SPRUCE, (k ? 0.58 : 0.92) + r.next() * 0.08));
    if (bung) { relief(t, r, 6, 6, 9, 9, [92, 64, 36]); rect(t, r, 7, 7, 8, 8, [42, 28, 16]); }
  };
  make('barrel_top', (t) => lid(t, true));
  make('barrel_bottom', (t) => lid(t, false));

  // Loom: threads strung over a frame, with a strip of cloth half woven.
  const cream: RGB = [226, 220, 200];
  make('loom_side', (t) => { boards(t, r, SPRUCE); for (let y = 0; y < S; y++) for (const x of [0, 1, 14, 15]) t.set(x, y, scale(SPRUCE, (x % 14 ? 0.72 : 1.1) + r.next() * 0.06)); });
  make('loom_bottom', (t) => { boards(t, r, scale(SPRUCE, 0.9)); frame(t, SPRUCE); });
  make('loom_top', (t) => { boards(t, r, SPRUCE); relief(t, r, 0, 0, 15, 2, scale(SPRUCE, 1.05)); relief(t, r, 0, 13, 15, 15, scale(SPRUCE, 1.05)); for (let x = 2; x < 14; x++) for (let y = 3; y < 13; y++) if (x % 2 === 0) t.set(x, y, scale(cream, 0.86 + r.next() * 0.14)); });
  make('loom_front', (t) => {
    relief(t, r, 0, 0, 15, 15, SPRUCE);
    rect(t, r, 2, 2, 13, 13, [52, 38, 24], 0.12);
    for (let x = 3; x < 13; x += 2) for (let y = 2; y < 9; y++) t.set(x, y, scale(cream, 0.9 + r.next() * 0.12));
    for (let y = 8; y < 14; y++) for (let x = 3; x < 13; x++) {
      const stripe: RGB = y === 9 || y === 12 ? [174, 58, 48] : y === 10 && x % 3 === 0 ? [58, 92, 150] : cream;
      t.set(x, y, scale(stripe, (x + y) % 2 ? 0.94 : 1.03));
    }
    relief(t, r, 1, 6, 14, 7, [146, 112, 66]); // the beater
  });

  // Fletching table: birch, with an arrow and a feather laid out on it.
  make('fletching_table_top', (t) => {
    boards(t, r, BIRCH); frame(t, BIRCH);
    for (let k = 0; k < 9; k++) t.set(3 + k, 12 - k, [118, 88, 52]);
    for (const [x, y] of [[12, 3], [11, 3], [12, 4], [13, 2]]) t.set(x, y, [102, 104, 112]);
    for (const [x, y] of [[3, 11], [2, 12], [4, 13], [3, 13], [2, 11], [4, 12]]) t.set(x, y, [238, 238, 240]);
    for (let k = 0; k < 5; k++) { t.set(9 + k, 12 - k, [96, 132, 168]); t.set(10 + k, 12 - k, [146, 182, 212]); }
  });
  const fletch = (front: boolean) => (t: Tile) => {
    boards(t, r, BIRCH);
    relief(t, r, 0, 0, 15, 2, scale(BIRCH, 0.92));
    for (let y = 3; y < S; y++) for (const x of [0, 15]) t.set(x, y, scale(BIRCH, x ? 0.68 : 0.84));
    if (front) {
      // A target, and arrows standing in a quiver.
      for (let y = 4; y < 14; y++) for (let x = 2; x < 10; x++) { const d = Math.hypot(x - 5.5, y - 8.5); if (d < 4) t.set(x, y, d < 1.2 ? [196, 50, 40] : d < 2.4 ? [236, 230, 216] : [196, 50, 40]); }
      rect(t, r, 11, 8, 13, 13, [122, 78, 44]); for (const x of [11, 13]) { t.set(x, 5, [240, 240, 240]); t.set(x, 6, [220, 220, 224]); t.set(x, 7, [140, 108, 66]); } t.set(12, 4, [240, 240, 240]); t.set(12, 5, [220, 220, 224]); t.set(12, 6, [140, 108, 66]);
    } else {
      relief(t, r, 3, 5, 12, 8, scale(BIRCH, 0.88)); relief(t, r, 3, 10, 12, 13, scale(BIRCH, 0.88));
      for (const y of [6, 11]) { t.set(7, y, [90, 90, 96]); t.set(8, y, [150, 150, 156]); }
    }
  };
  make('fletching_table_front', fletch(true));
  make('fletching_table_side', fletch(false));

  // Smithing table: a dark iron top on dark oak, tools hung on its side.
  make('smithing_table_top', (t) => { relief(t, r, 0, 0, 15, 15, SLATE); for (let i = 2; i < 14; i++) { t.set(i, 2, scale(SLATE, 0.7)); t.set(2, i, scale(SLATE, 0.7)); t.set(i, 13, scale(SLATE, 1.3)); t.set(13, i, scale(SLATE, 1.3)); } for (let k = 0; k < 7; k++) t.set(4 + k, 10 - (k >> 1), scale(SLATE, 1.5)); for (let k = 0; k < 4; k++) t.set(7 + k, 11, scale(SLATE, 0.6)); });
  make('smithing_table_bottom', (t) => { boards(t, r, DARK); frame(t, DARK); });
  const smith = (front: boolean) => (t: Tile) => {
    boards(t, r, scale(DARK, 1.1));
    relief(t, r, 0, 0, 15, 3, SLATE);
    for (let y = 4; y < S; y++) for (const x of [0, 1, 14, 15]) t.set(x, y, scale(DARK, (x % 2 ? 0.8 : 1.3) + r.next() * 0.1));
    if (front) {
      rect(t, r, 3, 6, 7, 8, [150, 152, 158]); for (let y = 9; y < 14; y++) t.set(5, y, [146, 108, 62]); // hammer
      for (let y = 6; y < 11; y++) { t.set(10, y, [142, 144, 150]); t.set(12, y, [112, 114, 120]); } t.set(11, 10, [160, 162, 168]); t.set(11, 11, [132, 134, 140]); t.set(10, 12, [142, 144, 150]); t.set(12, 12, [112, 114, 120]); t.set(10, 13, [142, 144, 150]); t.set(12, 13, [112, 114, 120]); // tongs
    } else relief(t, r, 4, 6, 11, 13, scale(DARK, 1.35));
  };
  make('smithing_table_front', smith(true));
  make('smithing_table_side', smith(false));

  // Composter: slats with dark gaps between, and what rots inside.
  make('composter_side', (t) => {
    each(t, (x, y) => (y % 4 === 3 ? scale([58, 40, 22], 0.9 + r.next() * 0.2) : scale(OAK, (y % 4 === 0 ? 1.04 : 0.84) * (0.9 + r.next() * 0.12) * (x < 2 || x > 13 ? 0.82 : 0.96))));
    for (const x of [1, 14]) for (const y of [1, 5, 9, 13]) t.set(x, y, [96, 74, 44]);
  });
  make('composter_top', (t) => { boards(t, r, scale(OAK, 0.94)); frame(t, OAK); });
  make('composter_bottom', (t) => { boards(t, r, scale(OAK, 0.8)); });
  const rot = (t: Tile, ready: boolean) => each(t, () => {
    const k = r.next();
    return scale(ready && k > 0.72 ? [226, 224, 212] : k > 0.8 ? [92, 118, 44] : k > 0.62 ? [128, 88, 46] : k > 0.56 ? [168, 132, 60] : [74, 50, 28], 0.86 + r.next() * 0.26);
  });
  make('composter_compost', (t) => rot(t, false));
  make('composter_ready', (t) => rot(t, true));
}

function stonework(make: Make, r: R): void {
  const cast: RGB = [66, 66, 70];
  const pot = (t: Tile, f = 1) => { rough(t, r, scale(cast, f), 0.86, 1.1); for (let i = 0; i < 9; i++) t.set(r.nextInt(S), r.nextInt(S), scale(cast, 1.36 * f)); };
  make('cauldron_side', (t) => { pot(t); for (let x = 0; x < S; x++) { t.set(x, 0, scale(cast, 1.5)); t.set(x, 1, scale(cast, 1.24)); t.set(x, 2, scale(cast, 0.66)); t.set(x, 12, scale(cast, 0.6)); } for (let y = 3; y < 12; y++) { t.set(0, y, scale(cast, 1.25)); t.set(15, y, scale(cast, 0.74)); } relief(t, r, 6, 4, 9, 7, scale(cast, 1.1)); rect(t, r, 7, 5, 8, 7, scale(cast, 0.55)); });
  make('cauldron_top', (t) => { pot(t, 1.25); frame(t, scale(cast, 1.3)); });
  make('cauldron_inner', (t) => { pot(t, 0.72); for (let i = 0; i < 10; i++) t.set(r.nextInt(S), r.nextInt(S), [84, 62, 48]); });

  make('stonecutter_side', (t) => { rough(t, r, STONE, 0.86, 1.08); for (let x = 0; x < S; x++) { t.set(x, 7, scale(STONE, 1.24)); t.set(x, 8, scale(STONE, 0.78)); t.set(x, 15, scale(STONE, 0.56)); } relief(t, r, 2, 10, 13, 13, scale(STONE, 0.86)); for (const x of [3, 12]) t.set(x, 12, [206, 206, 210]); });
  make('stonecutter_top', (t) => { rough(t, r, STONE, 0.9, 1.08); frame(t, STONE); rect(t, r, 1, 7, 14, 8, [44, 44, 46], 0.1); for (let x = 1; x < 15; x++) t.set(x, 9, scale(STONE, 1.22)); for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) t.set(x, y, [206, 206, 210]); });
  make('stonecutter_bottom', (t) => { rough(t, r, scale(STONE, 0.86)); frame(t, scale(STONE, 0.86)); });
  // The saw: teeth round a disc, a third of a tooth further on in each picture.
  for (let k = 0; k < 3; k++) make(`stonecutter_saw_${k}`, (t) => {
    clear(t);
    for (let y = 0; y < 7; y++) for (let x = 1; x < 15; x++) {
      const dx = x - 7.5, dy = y - 7.6, d = Math.hypot(dx, dy), a = (Math.atan2(dy, dx) * 16) / (Math.PI * 2) + k / 3;
      if (d > 5.7 + (a - Math.floor(a)) * 1.5) continue;
      const shine = ((a / 4) % 1 + 1) % 1;
      t.set(x, y, d < 2 ? [92, 92, 96] : d > 5.4 ? [228, 230, 234] : scale([176, 178, 184], shine < 0.3 ? 1.16 : shine > 0.8 ? 0.82 : 0.97));
    }
  });

  make('grindstone_round', (t) => { rough(t, r, [146, 144, 140], 0.88, 1.06); for (let y = 0; y < S; y++) { t.set(4, y, [112, 110, 108]); t.set(11, y, [104, 102, 100]); if (y % 4 === 1) rect(t, r, 6, y, 9, y, [124, 122, 118]); } });
  make('grindstone_side', (t) => { each(t, (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 5.5)), a = Math.hypot(x - 7.5, y - 5.5); return scale(d > 5 ? [106, 104, 102] : Math.floor(a) % 3 === 0 ? [128, 126, 122] : [150, 148, 144], 0.92 + r.next() * 0.1); }); relief(t, r, 6, 4, 9, 7, DARK); });
  make('grindstone_pivot', (t) => { boards(t, r, scale(DARK, 1.2)); relief(t, r, 5, 3, 10, 8, scale(DARK, 1.35)); relief(t, r, 7, 5, 8, 6, IRON); });

  make('brewing_stand_base', (t) => { rough(t, r, [122, 120, 118], 0.82, 1.1); for (let i = 0; i < 24; i++) t.set(r.nextInt(S), r.nextInt(S), [92, 90, 90]); });
  make('brewing_stand_rod', (t) => each(t, (x, y) => scale(mixc([255, 208, 72], [206, 112, 26], y / 15), (x % 2 ? 0.82 : 1.06) * (0.94 + r.next() * 0.12))));
  make('brewing_stand', (t) => {
    clear(t);
    for (let y = 1; y < 12; y++) { t.set(7, y, y % 3 ? [255, 206, 74] : [255, 240, 160]); t.set(8, y, y % 3 ? [214, 138, 34] : [236, 170, 52]); }
    for (const y of [4]) for (let x = 3; x < 13; x++) if (x < 7 || x > 8) t.set(x, y, [186, 122, 40]);
    for (const x of [3, 12]) for (let y = 5; y < 7; y++) t.set(x, y, [150, 94, 30]);
    relief(t, r, 1, 11, 6, 13, [122, 120, 118]); relief(t, r, 9, 11, 14, 13, [122, 120, 118]); relief(t, r, 5, 12, 10, 14, [138, 136, 134]);
  });

  // Polished stone: the same grain, smooth, with a bevelled edge.
  for (const [name, c, fleck] of [['granite', [154, 106, 88], [190, 146, 128]], ['diorite', [192, 192, 194], [150, 150, 154]], ['andesite', [134, 136, 136], [160, 164, 162]]] as [string, RGB, RGB][])
    make(`polished_${name}`, (t) => { rough(t, r, c, 0.95, 1.04); for (let i = 0; i < 26; i++) t.set(r.nextInt(S), r.nextInt(S), scale(fleck, 0.95 + r.next() * 0.1)); frame(t, c); });
  make('chiseled_stone_bricks', (t) => {
    const c: RGB = [124, 124, 124];
    rough(t, r, c, 0.9, 1.06); frame(t, c);
    for (const [k, f] of [[3, 0.68], [4, 1.18], [6, 0.7]] as const) for (let i = k; i < 16 - k; i++) { t.set(i, k, scale(c, f)); t.set(k, i, scale(c, f)); t.set(i, 15 - k, scale(c, f > 1 ? 0.86 : f * 1.5)); t.set(15 - k, i, scale(c, f > 1 ? 0.86 : f * 1.5)); }
  });
  make('glowstone', (t) => {
    const pts = Array.from({ length: 9 }, () => [r.next() * S, r.next() * S, r.next()]);
    each(t, (x, y) => {
      let a = 1e9, b = 1e9, k = 0;
      for (const p of pts) for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const d = Math.hypot(x - p[0] - ox, y - p[1] - oy); if (d < a) { b = a; a = d; k = p[2]; } else if (d < b) b = d; }
      return b - a < 1 ? scale([148, 96, 42], 0.9 + r.next() * 0.2) : scale(mixc([255, 226, 132], [226, 168, 74], Math.min(1, a / 4.5) * 0.8 + k * 0.2), 0.94 + r.next() * 0.1);
    });
  });
}

function food(make: Make, r: R): void {
  make('cookie', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.6, (y - 8) * 1.08);
      if (d < 5.6) t.set(x, y, d > 4.8 ? (y > 8 ? [122, 74, 34] : [168, 110, 56]) : scale(mixc([222, 164, 96], [190, 128, 68], (x + y) / 26), 0.95 + r.next() * 0.1));
    }
    for (const [x, y] of [[5, 6], [9, 5], [7, 8], [11, 8], [5, 10], [9, 11]]) { t.set(x, y, [70, 40, 22]); t.set(x + 1, y, [96, 58, 34]); }
  });
  make('pumpkin_pie', (t) => {
    clear(t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot((x - 7.5) / 6.6, (y - 7.5) / 4.6);
      if (d < 1) t.set(x, y, d > 0.78 ? scale([206, 148, 78], (x + y) % 3 ? 1 : 0.86) : scale(mixc([232, 140, 48], [200, 102, 30], (x + y) / 26), 0.95 + r.next() * 0.1));
      else if (y > 7 && y < 13 && Math.hypot((x - 7.5) / 6.2, (y - 9.5) / 4.2) < 1) t.set(x, y, scale([164, 108, 52], 0.92 + r.next() * 0.12));
    }
    for (const [x, y] of [[7, 5], [8, 5], [7, 6], [8, 6]]) t.set(x, y, [250, 240, 224]);
  });
  make('suspicious_stew', (t) => {
    clear(t);
    const wood: RGB = [134, 98, 54];
    for (let y = 6; y <= 13; y++) { const w = y < 9 ? 6.6 : 6.6 - (y - 8) * 0.95; for (let x = 0; x < S; x++) if (Math.abs(x - 7.5) < w) t.set(x, y, scale(wood, (x < 5 ? 1.12 : x > 10 ? 0.72 : 0.94) * (0.95 + r.next() * 0.1))); }
    for (let x = 2; x < 14; x++) for (let y = 5; y <= 7; y++) if (y !== 5 || (x > 2 && x < 13)) t.set(x, y, scale([116, 142, 92], 0.92 + r.next() * 0.16));
    for (const [x, y, c] of [[5, 5, [226, 74, 74]], [6, 5, [190, 48, 52]], [9, 6, [240, 214, 92]], [11, 5, [176, 132, 214]], [4, 6, [168, 124, 82]], [8, 4, [236, 236, 236]], [7, 5, [212, 212, 214]]] as [number, number, RGB][]) t.set(x, y, c);
  });
}

export function paintWork(make: Make, r: Random): void {
  kitchens(make, r);
  carpentry(make, r);
  stonework(make, r);
  food(make, r);
}
