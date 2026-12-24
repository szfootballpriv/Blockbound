/**
 * Pixel-art HUD sprites (hearts, food, air bubbles, furnace gauges) drawn
 * from small character grids into cached data URLs. Each character is one
 * pixel; '.' is transparent.
 */
const cache = new Map<string, string>();

export function sprite(key: string, rows: string[], palette: Record<string, string>): string {
  const hit = cache.get(key);
  if (hit) return hit;
  const h = rows.length, w = rows[0].length;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const col = palette[rows[y][x]];
    if (!col) continue;
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  }
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

const HEART = [
  '.KKK.KKK.',
  'KAAAKAAAK',
  'KAWAAAAAK',
  'KAAAAAAAK',
  'KAAAAAASK',
  '.KAAAASK.',
  '..KAASK..',
  '...KSK...',
  '....K....',
];

/** Fill the left half (columns < 5) of a grid with `a`, the rest with `b`, keeping outlines. */
function halves(rows: string[], cut: number, left: string, right: string): string[] {
  return rows.map((r) => [...r].map((ch, x) => (ch === 'K' || ch === '.' ? ch : x < cut ? (ch === 'A' ? left : ch) : right)).join(''));
}

/**
 * Hardcore heart (this game's own design): a thorned crown along the top
 * and two dark marks, so a hardcore world reads as different at a glance.
 */
const HARDCORE_HEART = [
  'K.K...K.K',
  'KAKK.KKAK',
  'KAWAKAAAK',
  'KAAAAAAAK',
  'KADAAADSK',
  '.KAAAASK.',
  '..KAASK..',
  '...KSK...',
  '....K....',
];

const HEART_PAL = { K: '#1a0505', A: '#d8202a', W: '#ffd0d0', S: '#8c0f16', E: '#3a2020', D: '#5a0a10' };

export type HeartKind = 'full' | 'half' | 'empty' | 'flash' | 'flashHalf';

/** Poisoned hearts turn a sickly yellow-green (vanilla HeartType.POISIONED). */
const POISON_PAL = { A: '#94a51c', W: '#e2ec9a', S: '#566312', D: '#3c4608' };

/** Withered ones are all but black (vanilla HeartType.WITHERED). */
const WITHER_PAL = { A: '#2e2a2c', W: '#6c6468', S: '#151214', D: '#050404' };
export type HeartTint = 'poison' | 'wither' | null;
const TINTS = { poison: POISON_PAL, wither: WITHER_PAL };

export function heartIcon(kind: HeartKind, outlineFlash = false, tint: HeartTint = null, hardcore = false): string {
  const pal = { ...HEART_PAL, ...(tint ? TINTS[tint] : {}), K: outlineFlash ? '#ffffff' : HEART_PAL.K };
  const flashPal = { ...pal, A: '#ffffff', W: '#ffffff', S: '#d8d8d8', D: '#c8c8c8' };
  const key = `${outlineFlash}-${tint}-${hardcore}`;
  const shape = hardcore ? HARDCORE_HEART : HEART;
  switch (kind) {
    case 'full': return sprite(`heart-full-${key}`, shape, pal);
    case 'empty': return sprite(`heart-empty-${key}`, shape.map((r) => r.replace(/[AWSD]/g, 'E')), pal);
    case 'half': return sprite(`heart-half-${key}`, halves(shape, 5, 'A', 'E'), pal);
    case 'flash': return sprite(`heart-flash-${key}`, shape, flashPal);
    case 'flashHalf': return sprite(`heart-flashhalf-${key}`, halves(shape, 5, 'A', 'E'), { ...flashPal, E: pal.E });
  }
}

/** A mount's hearts are brown (vanilla heart/vehicle_*). */
export function mountHeartIcon(kind: 'full' | 'half' | 'empty'): string {
  const pal = { ...HEART_PAL, A: '#c8642c', W: '#f6d0a8', S: '#8a3c14', D: '#54240c' };
  return sprite(`heart-mount-${kind}`, kind === 'full' ? HEART : kind === 'half' ? halves(HEART, 5, 'A', 'E') : HEART.map((r) => r.replace(/[AWSD]/g, 'E')), pal);
}

/** Absorption hearts are golden (vanilla HeartType.ABSORBING). */
export function absorptionIcon(kind: 'full' | 'half', hardcore = false): string {
  const pal = { ...HEART_PAL, A: '#e8b41c', W: '#fff6c0', S: '#a87a0c', D: '#5a3c04' };
  const shape = hardcore ? HARDCORE_HEART : HEART;
  return sprite(`heart-gold-${kind}-${hardcore}`, kind === 'full' ? shape : halves(shape, 5, 'A', 'E'), pal);
}

const FOOD = [
  '...KKKK..',
  '..KMMMMK.',
  '.KMHMMMDK',
  '.KMMMMMDK',
  '.KMMMMDK.',
  '..KMDDK..',
  '.KBK.KK..',
  'KBBK.....',
  '.KK......',
];
const FOOD_PAL = { K: '#2a1206', M: '#c26a2c', H: '#f0b070', D: '#8a4418', B: '#eee6d6', E: '#3a2a20' };

/** With the Hunger effect the shanks go a rotten green (vanilla food_full_hunger). */
const HUNGER_PAL = { ...FOOD_PAL, M: '#7f8e2e', H: '#b9c46a', D: '#4c5a16', B: '#c9cfa6', E: '#2e3418' };

export function foodIcon(kind: 'full' | 'half' | 'empty', hunger = false): string {
  const pal = hunger ? HUNGER_PAL : FOOD_PAL;
  const key = hunger ? '-hunger' : '';
  if (kind === 'full') return sprite(`food-full${key}`, FOOD, pal);
  const empty = FOOD.map((r) => r.replace(/[MHDB]/g, 'E'));
  if (kind === 'empty') return sprite(`food-empty${key}`, empty, pal);
  // Half: the right half stays filled (the bar drains from the left of each shank).
  return sprite(`food-half${key}`, FOOD.map((r) => [...r].map((ch, x) => (x < 4 && 'MHDB'.includes(ch) ? 'E' : ch)).join('')), pal);
}

/** Armor points: a chestplate, two points per icon (vanilla armor_full / half / empty sprites). */
const ARMOR = [
  '.KK...KK.',
  'KWAK.KABK',
  'KAAAKAABK',
  'KKAAAAAKK',
  '.KWAAAAK.',
  '.KAAAABK.',
  '.KAAAABK.',
  '.KAAAABK.',
  '.KKKKKKK.',
];
const ARMOR_PAL = { K: '#1b1b1b', A: '#c6c9cc', W: '#ffffff', B: '#7f8488', E: '#3a3a3a' };

export function armorIcon(kind: 'full' | 'half' | 'empty'): string {
  if (kind === 'full') return sprite('armor-full', ARMOR, ARMOR_PAL);
  if (kind === 'empty') return sprite('armor-empty', ARMOR.map((r) => r.replace(/[AWB]/g, 'E')), ARMOR_PAL);
  return sprite('armor-half', ARMOR.map((r) => [...r].map((ch, x) => (x >= 5 && 'AWB'.includes(ch) ? 'E' : ch)).join('')), ARMOR_PAL);
}

const BUBBLE = [
  '..OOOOO..',
  '.OBBBBBO.',
  'OBWWBBBBO',
  'OBWBBBBBO',
  'OBBBBBBBO',
  'OBBBBBBBO',
  'OBBBBBBBO',
  '.OBBBBBO.',
  '..OOOOO..',
];
const BUBBLE_POP = [
  '..O...O..',
  '.........',
  'O.......O',
  '.........',
  '.........',
  '.........',
  'O.......O',
  '.........',
  '..O...O..',
];
const BUBBLE_PAL = { O: '#e8f4ff', B: '#3d7fd0', W: '#ffffff' };

export function bubbleIcon(pop: boolean): string {
  return pop ? sprite('bubble-pop', BUBBLE_POP, BUBBLE_PAL) : sprite('bubble', BUBBLE, BUBBLE_PAL);
}

/** What points at what comes out: 22 x 15 at a station, 16 x 13 beside the 2 x 2 grid (as in vanilla's crafting_table.png and inventory.png). */
const ARROW = [
  '..............F.......',
  '..............FF......',
  '..............FFF.....',
  '..............FFFF....',
  '..............FFFFF...',
  '..............FFFFFF..',
  'FFFFFFFFFFFFFFFFFFFFF.',
  'FFFFFFFFFFFFFFFFFFFFFF',
  'FFFFFFFFFFFFFFFFFFFFF.',
  '..............FFFFFF..',
  '..............FFFFF...',
  '..............FFFF....',
  '..............FFF.....',
  '..............FF......',
  '..............F.......',
];
const SMALL_ARROW = [
  '.........F......',
  '.........FF.....',
  '.........FFF....',
  '.........FFFF...',
  '.........FFFFF..',
  'FFFFFFFFFFFFFFF.',
  'FFFFFFFFFFFFFFFF',
  'FFFFFFFFFFFFFFF.',
  '.........FFFFF..',
  '.........FFFF...',
  '.........FFF....',
  '.........FF.....',
  '.........F......',
];
export function arrowIcon(full: boolean, small = false): string {
  return sprite(`arrow-${full}-${small}`, small ? SMALL_ARROW : ARROW, { F: full ? '#ffffff' : '#8b8b8b' });
}

/** Furnace flame (14x14), unlit outline or burning. */
export function flameIcon(lit: boolean): string {
  const rows = [
    '......F.......',
    '......FF......',
    '.....FFF......',
    '.....FFFF..F..',
    '..F..FYFF..F..',
    '..FF.FYYFF.FF.',
    '..FFFFYYYFFFF.',
    '.FFFYYYWYYFFF.',
    '.FFYYYWWYYYFF.',
    '.FFYYWWWWYYFF.',
    'FFFYYWWWWYYFFF',
    'FFFYYWWWWYYFFF',
    '.FFFYYWWYYFFF.',
    '..FFFFFFFFFF..',
  ];
  return sprite(`flame-${lit}`, rows, lit ? { F: '#e8571c', Y: '#ffb627', W: '#fff4b0' } : { F: '#8b8b8b', Y: '#8b8b8b', W: '#8b8b8b' });
}

// A sword on its side: a dark hilt with its guard, then the blade.
const SWORD_BAR = [
  '...G............',
  'HHhGBBBBBBBBBBBB',
  'HhhGbbbbbbbbbb..',
  '...G............',
];

/** Attack strength under the crosshair: the bar still to fill, its filling, and the plus shown when a full hit is ready. */
export function attackBarIcon(part: 'empty' | 'fill' | 'ready'): string {
  if (part === 'ready') return sprite('attack-ready', ['.B.', 'BBB', '.B.'], { B: '#ffffff' });
  const dark = '#3a3b3c';
  return part === 'empty' ? sprite('attack-empty', SWORD_BAR, { G: dark, H: dark, h: dark, B: dark, b: dark })
    : sprite('attack-fill', SWORD_BAR, { G: '#7f6b69', H: '#6b5856', h: '#5a4a48', B: '#ffffff', b: '#dadce8' });
}

/**
 * The experience bar, 182x5: a dark groove cut into eighteen notches, and
 * the same shape filled with bright green (vanilla experience_bar_background
 * and _progress).
 */
export function xpBarIcon(full: boolean): string {
  const rows = Array.from({ length: 5 }, (_, y) => Array.from({ length: 182 }, (_, x) => {
    if ((x === 0 || x === 181) && (y === 0 || y === 4)) return '.';
    const edge = y === 0 || y === 4 || x === 0 || x === 181;
    const notch = x > 1 && x < 180 && (x - 1) % 10 === 9;
    if (edge) return notch ? 'K' : 'k';
    return notch ? 'n' : y === 1 ? 'a' : y === 2 ? 'b' : 'c';
  }).join(''));
  return full ? sprite('xp-full', rows, { K: '#0d1a02', k: '#1d3508', n: '#4d8a12', a: '#d8ff8a', b: '#80ff20', c: '#56b80f' })
    : sprite('xp-empty', rows, { K: '#000000', k: '#0b0d08', n: '#15180f', a: '#1c2114', b: '#2b3220', c: '#3a4229' });
}

const BOOK = [
  '................',
  '..KKKKKKKKKKKK..',
  '.KGLLLLLLLLLLGK.',
  '.KGLGGGGGGGGLGK.',
  '.KGLGGYYYYGGLGK.',
  '.KGLGYGGGGYGLGK.',
  '.KGLGGGGGGYGLGK.',
  '.KGLGGGGYYGGLGK.',
  '.KGLGGGGYGGGLGK.',
  '.KGLGGGGGGGGLGK.',
  '.KGLGGGGYGGGLGK.',
  '.KGLLLLLLLLLLGK.',
  '.KDPPPPPPPPPPPK.',
  '.KDWWWWWWWWWWWK.',
  '..KKKKKKKKKKKK..',
  '................',
];
/** The green book that opens the recipe book. */
export function bookIcon(): string {
  return sprite('recipe-book', BOOK, { K: '#16240f', G: '#4c8a2c', L: '#6fb544', D: '#356020', Y: '#f4e27a', P: '#d9d2b8', W: '#f6f1df' });
}

/** A grid with a hand's worth in it: all recipes, or (green) only those that can be made. */
export function funnelIcon(on: boolean): string {
  return sprite(`recipe-filter-${on}`, [
    'KKKKKKKKKKK',
    'KFFFFFFFFFK',
    '.KFFFFFFSK.',
    '..KFFFFSK..',
    '...KFFSK...',
    '....KFSK...',
    '....KFSK...',
    '....KFSK...',
    '....KSSK...',
    '....KKKK...',
  ], on ? { K: '#1d3a12', F: '#7fd84f', S: '#4b9a2c' } : { K: '#2b2b2b', F: '#e0e0e0', S: '#9a9a9a' });
}

export function lensIcon(): string {
  return sprite('recipe-lens', [
    '..KKKK....',
    '.KWWWWK...',
    'KWCCCCWK..',
    'KWCCCCWK..',
    'KWCCCCWK..',
    'KWCCCCWK..',
    '.KWWWWK...',
    '..KKKKBK..',
    '......KBK.',
    '.......KK.',
  ], { K: '#2b2b2b', W: '#ffffff', C: '#b9dbe6', B: '#7a5a34' });
}

/** To the next page of the recipe book, or back. */
export function pageArrow(next: boolean): string {
  const rows = ['KK......', 'KFK.....', 'KFFK....', 'KFFFK...', 'KFFFFK..', 'KFFFFFK.', 'KFFFFFFK', 'KFFFFFK.', 'KFFFFK..', 'KFFFK...', 'KFFK....', 'KFK.....', 'KK......'];
  return sprite(`recipe-page-${next}`, next ? rows : rows.map((r) => [...r].reverse().join('')), { K: '#2b2b2b', F: '#f0f0f0' });
}
