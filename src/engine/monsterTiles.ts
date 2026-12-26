import { Random } from '../world/gen/random';
import { POTION_LOOKS, type PotionLook } from '../inventory/potions';
import { potionColour } from '../mobs/effects';
import { clear, mixc, scale, type Make, type RGB, type Tile } from './TexturePainter';
import { arrowAt } from './weaponTiles';

/** Stage 5 L textures: potions in their two bottles, gunpowder and glowstone dust. */

const hash = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };

/** Draw a 16-row character picture with a little grain. */
function art(t: Tile, r: Random, rows: string[], colours: Record<string, RGB>, grain = 0.03): void {
  clear(t);
  rows.forEach((row, y) => [...row].forEach((k, x) => { const c = colours[k]; if (c) t.set(x, y, scale(c, 1 - grain + r.next() * grain * 2)); }));
}

// A corked bottle to drink from.
const BOTTLE = [
  '................',
  '......ccd.......',
  '......bcd.......',
  '.....ggwgg......',
  '......gsg.......',
  '.....gg.sg......',
  '....gw....g.....',
  '...gwtttttsg....',
  '..gwthhhmmmsg...',
  '..gthHhmmmmng...',
  '..gthhmmmmmng...',
  '..gthmmmmmnng...',
  '..gttmmmmnnng...',
  '...gmmmnnnng....',
  '....ggggggg.....',
  '................',
];
// A round flask with a long neck to throw by.
const FLASK = [
  '................',
  '...........gg...',
  '..........gwsg..',
  '..........gs.g..',
  '.........gs.g...',
  '.....gggggsg....',
  '...ggw....gg....',
  '..gw.......sg...',
  '..gttttttttmg...',
  '.gthHhhmmmmmng..',
  '.gthhhmmmmmnng..',
  '.gthhmmmmmmnng..',
  '..gtmmmmmmnng...',
  '..ggmmmmnnngg...',
  '....gggggg......',
  '................',
];

// What lingers is kept in a round bottle with ears, its neck bound in gold.
const EARED = [
  '................',
  '......cccc......',
  '......bccd......',
  '.....oOOOOo.....',
  '......gwsg......',
  '..gg..gwsg..gg..',
  '.g..ggw..sgg..g.',
  '.g..gwttttsg..g.',
  '..ggwthhhmmsgg..',
  '...gthHhmmmng...',
  '...gthhmmmmng...',
  '...gthmmmmnng...',
  '...gttmmmnnng...',
  '....gmmmnnng....',
  '.....gggggg.....',
  '................',
];

function heap(t: Tile, r: Random, lo: RGB, hi: RGB, spark: RGB): void {
  // A little heap of powder, lit from the upper left, with loose grains around it.
  clear(t);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const top = 4.5 + ((x - 7.2) ** 2) * 0.17 + (hash(x, 3) - 0.5) * 1.6, floor = 12.6 - ((x - 7.5) ** 2) * 0.035;
    if (y >= top && y <= floor && x > 0 && x < 15) {
      const light = 1 - (y - top) / 9 - (x - 7) * 0.05;
      const c = mixc(lo, hi, Math.max(0, Math.min(1, light * 0.8 + (hash(x, y) - 0.5) * 0.55)));
      t.set(x, y, hash(x * 3, y * 5) > 0.9 ? spark : scale(c, 0.96 + r.next() * 0.08));
    }
  }
  for (const [x, y] of [[2, 11], [13, 12], [12, 9], [3, 8], [10, 13], [5, 14]]) t.set(x, y, mixc(lo, hi, 0.45));
}

export function paintMonsterItems(make: Make, r: Random): void {
  make('gunpowder', (t) => heap(t, r, [52, 52, 54], [150, 150, 152], [196, 196, 198]));
  make('glowstone_dust', (t) => heap(t, r, [150, 96, 22], [255, 214, 92], [255, 246, 178]));
  // (The first eleven keep drawing on the shared run of chance, so that no tile after them changes.)
  const own = new Random(0x907104), first = POTION_LOOKS.indexOf('healing'), old = POTION_LOOKS.slice(first, first + 11);
  const paint = (p: PotionLook, r: Random, lingering: boolean) => {
    const n = potionColour(p), c: RGB = [(n >> 16) & 255, (n >> 8) & 255, n & 255], w: RGB = [255, 255, 255];
    const glass: Record<string, RGB> = {
      g: mixc([142, 172, 194], c, 0.12), w: [242, 250, 255], s: [206, 226, 238], c: [204, 158, 104], b: [168, 120, 70], d: [140, 96, 54],
      t: mixc(c, w, 0.45), h: mixc(c, w, 0.26), H: mixc(c, w, 0.7), m: c, n: scale(c, 0.7), o: [150, 104, 30], O: [236, 190, 78],
    };
    if (lingering) { make(`lingering_${p}_potion`, (t) => art(t, r, EARED, glass)); return; }
    make(`${p}_potion`, (t) => art(t, r, BOTTLE, glass));
    make(`splash_${p}_potion`, (t) => art(t, r, FLASK, glass));
  };
  for (const p of old) paint(p, r, false);
  for (const p of POTION_LOOKS) { if (!old.includes(p)) paint(p, own, false); paint(p, own, true); }
  // Arrows with a drop of it on the head, running down the shaft.
  for (const p of POTION_LOOKS) make(`tipped_arrow_${p}`, (t) => {
    clear(t); arrowAt(t, 2, 13, 12);
    const n = potionColour(p), c: RGB = [(n >> 16) & 255, (n >> 8) & 255, n & 255], w: RGB = [255, 255, 255];
    for (const [x, y, k] of [[10, 5, 0], [11, 5, 1], [12, 5, 1], [13, 4, 1], [13, 3, 0], [13, 2, 2], [12, 3, 2], [12, 4, 1], [11, 4, 2], [13, 5, -1], [13, 6, -1], [10, 6, -1]] as const) t.set(x, y, k < 0 ? scale(c, 0.62) : k === 0 ? scale(c, 0.85) : k === 1 ? c : mixc(c, w, 0.4));
  });
}
