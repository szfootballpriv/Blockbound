import type { Random } from '../world/gen/random';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';

const S = 16;

/** Draw a 16-row character picture; each letter's colour gets a little grain. */
function art(t: Tile, r: Random, rows: string[], colours: Record<string, RGB>, grain = 0.04): void {
  clear(t);
  rows.forEach((row, y) => [...row].forEach((k, x) => { const c = colours[k]; if (c) t.set(x, y, scale(c, 1 - grain + r.next() * grain * 2)); }));
}

const AMBER: RGB = [240, 146, 24], GLOW: RGB = [255, 200, 70], SYRUP: RGB = [186, 92, 12];

/** Papery rolls of nest, one over the other, each bulging into the light and shaded underneath. */
function nestSide(t: Tile, r: Random): void {
  const lit: RGB = [238, 196, 104], mid: RGB = [212, 160, 72], low: RGB = [158, 106, 42];
  const rolls = [0, 3, 6, 9, 13, 16];
  const wave = Array.from({ length: 6 }, () => r.next() * 6.28);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let k = 0;
    const yy = y + Math.sin(x * Math.PI / 4 + wave[Math.floor(y / 3)]) * 0.55;
    while (k < 4 && yy >= rolls[k + 1]) k++;
    const f = Math.max(0, Math.min(1, (yy - rolls[k]) / (rolls[k + 1] - rolls[k])));
    const c = f < 0.3 ? mixc(lit, mid, f / 0.3) : mixc(mid, low, (f - 0.3) / 0.7);
    // Fibres run along each roll.
    t.set(x, y, scale(c, (0.94 + r.next() * 0.1) * (r.next() < 0.08 ? 0.86 : 1)));
  }
}

/** Seen from above or below: rolls in rings around the middle. */
function nestRound(t: Tile, r: Random, under: boolean): void {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x - 7.5, dy = y - 7.5, a = Math.atan2(dy, dx);
    const d = Math.max(Math.abs(dx), Math.abs(dy)) * 0.45 + Math.hypot(dx, dy) * 0.55 + Math.sin(a * 5) * 0.35, f = (d % 2.6) / 2.6;
    const c = under ? mixc([176, 122, 50], [122, 78, 30], f) : mixc([240, 200, 108], [186, 132, 56], f);
    t.set(x, y, scale(c, 0.94 + r.next() * 0.1));
  }
  if (under) for (const [x, y] of [[7, 7], [8, 7], [7, 8], [8, 8], [6, 7], [9, 8]]) t.set(x, y, [66, 38, 14]);
}

/** A round way in, dark inside with a pale lip; `honey` runs out of it when the nest is full. */
function nestFront(t: Tile, r: Random, honey: boolean): void {
  nestSide(t, r);
  const hole = ['..ooooo..', '.oddddDo.', 'oddddddDo', 'oddddddDo', '.LddddDL.', '..LLLLL..'];
  const cols: Record<string, RGB> = honey
    ? { o: [146, 82, 22], d: [214, 116, 14], D: AMBER, L: GLOW }
    : { o: [134, 84, 32], d: [44, 24, 10], D: [74, 42, 16], L: [246, 210, 126] };
  hole.forEach((row, y) => [...row].forEach((k, x) => { if (cols[k]) t.set(x + 3, y + 5, scale(cols[k], 0.95 + r.next() * 0.1)); }));
  if (!honey) return;
  drip(t, r, [[4, 10, 2], [5, 11, 4], [6, 11, 2], [8, 11, 4], [9, 11, 1], [10, 10, 3], [2, 3, 2], [13, 6, 3], [12, 12, 2]]);
}

/** Honey running down from (x, y) for `len` pixels, brightest where it gathers at the end. */
function drip(t: Tile, r: Random, runs: [number, number, number][]): void {
  for (const [x, y, len] of runs) for (let k = 0; k <= len && y + k < S; k++) t.set(x, y + k, scale(k === len ? GLOW : k === 0 ? SYRUP : AMBER, 0.95 + r.next() * 0.1));
}

/** A box of pale boards: two of them with a dark gap, framed by the ends of the side panels. */
function hiveSide(t: Tile, r: Random): void {
  const board: RGB = [190, 152, 92], frame: RGB = [146, 108, 58];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const inner = x > 0 && x < 15 && y > 0 && y < 15;
    let c = inner ? board : frame;
    if (inner) {
      const row = (y - 1) % 7;
      if (row === 6) c = [88, 60, 28];
      else if (row === 0) c = scale(board, 1.12);
      else if (row === 5) c = scale(board, 0.84);
    }
    t.set(x, y, scale(c, (0.95 + r.next() * 0.08) * (inner && r.next() < 0.1 ? 0.9 : 1)));
  }
  for (const [x, y] of [[2, 3], [13, 3], [2, 10], [13, 10]]) t.set(x, y, [98, 84, 66]); // nails
}

/** Stage 5 K textures: nests, hives, honeycomb and bottles. */
export function paintBees(make: Make, r: Random): void {
  make('bee_nest_top', (t) => nestRound(t, r, false));
  make('bee_nest_bottom', (t) => nestRound(t, r, true));
  make('bee_nest_side', (t) => nestSide(t, r));
  make('bee_nest_front', (t) => nestFront(t, r, false));
  make('bee_nest_front_honey', (t) => nestFront(t, r, true));
  make('beehive_end', (t) => {
    // The lid: boards across, inside a frame.
    const board: RGB = [198, 160, 98];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const edge = Math.min(x, y, 15 - x, 15 - y);
      const c: RGB = edge === 0 ? [140, 102, 54] : edge === 1 ? [174, 134, 76] : (x - 2) % 4 === 3 ? [122, 86, 42] : board;
      t.set(x, y, scale(c, (0.94 + r.next() * 0.09) * (r.next() < 0.08 ? 0.9 : 1)));
    }
  });
  make('beehive_side', (t) => hiveSide(t, r));
  for (const honey of [false, true]) make(honey ? 'beehive_front_honey' : 'beehive_front', (t) => {
    hiveSide(t, r);
    // The slot they come and go by, with a landing board under it.
    for (let x = 4; x <= 11; x++) for (let y = 7; y <= 10; y++) {
      const c: RGB = y === 7 ? [96, 66, 32] : y === 10 ? [222, 184, 116] : honey ? (y === 8 ? [206, 108, 12] : AMBER) : y === 8 ? [36, 20, 10] : [58, 34, 14];
      t.set(x, y, scale(x === 4 || x === 11 ? (y === 10 ? [186, 146, 86] : [112, 78, 40]) : c, 0.96 + r.next() * 0.08));
    }
    if (honey) drip(t, r, [[5, 9, 3], [6, 10, 1], [7, 9, 5], [9, 9, 2], [10, 9, 4], [3, 6, 2], [12, 13, 1]]);
  });
  make('honeycomb_block', (t) => {
    // Hexagonal cells in staggered rows, walls lit from above, a little honey deep in each.
    const cell = ['.WWW.', 'WhddW', 'WdddW', 'WdDDW', '.WWW.'];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, scale([232, 140, 32], 0.95 + r.next() * 0.08));
    for (let row = 0; row < 4; row++) for (let col = -1; col < 4; col++) {
      const ox = col * 4 + (row % 2) * 2, oy = row * 4;
      cell.forEach((line, y) => [...line].forEach((k, x) => {
        const c: RGB | null = k === 'W' ? (y === 4 ? [198, 104, 18] : [250, 178, 62]) : k === 'h' ? [174, 82, 10] : k === 'd' ? [208, 108, 16] : k === 'D' ? [232, 142, 30] : null;
        if (c) t.set(((ox + x) % S + S) % S, (oy + y) % S, scale(c, 0.95 + r.next() * 0.08));
      }));
    }
  });
  make('honeycomb', (t) => art(t, r, [
    '................',
    '......ooo.......',
    '....ooLLLoo.....',
    '...oLLdddLLo....',
    '..oLddodLddLoo..',
    '..oBddDoLddDLLo.',
    '..oBdDDBoBoLddo.',
    '..ooBBBooLoBdDo.',
    '.oLLoooLLLLoBBo.',
    '.oLddLoBdddLoo..',
    '.oBdDDoBddDBLLo.',
    '..oBBBooBDDBddo.',
    '...ooo.ooBBoBBo.',
    '........ooo.oo..',
    '................',
    '................',
  ], { o: [126, 62, 8], L: [255, 206, 92], B: [232, 146, 34], d: [196, 98, 14], D: [220, 126, 24] }));
  const bottle = [
    '................',
    '......ccc.......',
    '......bcd.......',
    '.....ggggg......',
    '......g.g.......',
    '.....g...g......',
    '....gw....g.....',
    '...gwtttttsg....',
    '...gwthhmmmg....',
    '...gthhmmmmg....',
    '...gthmmmmng....',
    '...gthmmmmng....',
    '...gtmmmmnng....',
    '....gmmnnng.....',
    '.....ggggg......',
    '................',
  ];
  const glass: Record<string, RGB> = { g: [148, 178, 198], w: [240, 250, 255], c: [196, 214, 226], b: [170, 192, 208], d: [138, 162, 180] };
  make('glass_bottle', (t) => {
    art(t, r, bottle, glass, 0.03);
    // Empty: only a sheen down one side.
    for (const [x, y] of [[4, 7], [4, 8], [5, 7], [9, 12], [8, 13]]) t.set(x, y, [214, 232, 242]);
  });
  make('honey_bottle', (t) => art(t, r, bottle, {
    ...glass, c: [206, 162, 108], b: [170, 122, 70], d: [142, 98, 54], g: [196, 164, 122],
    t: [255, 226, 122], h: [255, 206, 74], m: [246, 162, 30], n: [212, 116, 16], s: [255, 214, 100],
  }));
}
