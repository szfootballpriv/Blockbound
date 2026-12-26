import type { ArmorMaterial, ArmorSlot } from '../inventory/items';

/**
 * Pixel masks of the four armor pieces (16x16, this game's own drawings in
 * vanilla's proportions), shared by the item icons and the empty armor slot
 * outlines. 'O' is the outline, 'S' the shine, 'L' the lit edge, 'B' the body,
 * 'D' the shaded edge and 'I' the dark inside of the helmet.
 */
export const ARMOR_SHAPES: Record<ArmorSlot, string[]> = {
  head: [
    '................',
    '................',
    '................',
    '....OOOOOOOO....',
    '...OSLLLBBBDO...',
    '...OLLBBBBBDO...',
    '...OLBBBBBBDO...',
    '...OLBIIIIBDO...',
    '...OLBIIIIBDO...',
    '...OLIIIIIIDO...',
    '...OBIIIIIIDO...',
    '....OO....OO....',
    '................',
    '................',
    '................',
    '................',
  ],
  chest: [
    '................',
    '.OOOO......OOOO.',
    '.OSLBOO..OOLBDO.',
    '.OLBBBBOOBBBBDO.',
    '.OLLLBBBBBBBBDO.',
    '.OOLSLBBBBBBDOO.',
    '..OOSLLBBBBDOO..',
    '...OLLBBBBBDO...',
    '...OLBBBBBDDO...',
    '...OLBBBBBDDO...',
    '...OLBBBBBDDO...',
    '...OBBBBBDDDO...',
    '....OBDDDDDO....',
    '.....OOOOOO.....',
    '................',
    '................',
  ],
  legs: [
    '................',
    '................',
    '...OOOOOOOOOO...',
    '...OSSLLLLBDO...',
    '...OLLBBBBBDO...',
    '...OLBBBBBDDO...',
    '...OLBDOODBDO...',
    '...OLBO..OLBO...',
    '...OLBO..OLBO...',
    '...OLBO..OLBO...',
    '...OLBO..OBDO...',
    '...OBDO..OBDO...',
    '...OBDO..OBDO...',
    '...OOOO..OOOO...',
    '................',
    '................',
  ],
  feet: [
    '................',
    '................',
    '................',
    '...OOOO..OOOO...',
    '...OSLO..OSLO...',
    '...OLBO..OLBO...',
    '...OLBO..OLBO...',
    '...OLBO..OLBO...',
    '..OOLBO..OLBOO..',
    '.OSLBBO..OLBBBO.',
    '.OLBBDO..OLBBDO.',
    '.OOOOOO..OOOOOO.',
    '................',
    '................',
    '................',
    '................',
  ],
};

type RGB = [number, number, number];

/** Colours per material: outline, lit edge, body, shade. */
export const ARMOR_COLOURS: Record<ArmorMaterial, { O: RGB; L: RGB; B: RGB; D: RGB }> = {
  leather: { O: [58, 32, 16], L: [196, 134, 88], B: [160, 101, 64], D: [112, 66, 38] },
  copper: { O: [72, 32, 20], L: [252, 184, 146], B: [212, 122, 88], D: [150, 78, 54] },
  chainmail: { O: [38, 38, 42], L: [196, 196, 204], B: [146, 146, 154], D: [92, 92, 100] },
  iron: { O: [56, 56, 60], L: [246, 246, 246], B: [204, 204, 208], D: [138, 138, 144] },
  golden: { O: [92, 60, 8], L: [255, 244, 156], B: [244, 204, 62], D: [192, 132, 22] },
  diamond: { O: [16, 66, 66], L: [186, 252, 246], B: [84, 222, 212], D: [30, 150, 150] },
  netherite: { O: [22, 17, 20], L: [124, 110, 112], B: [74, 65, 69], D: [48, 41, 45] },
  turtle: { O: [22, 60, 24], L: [146, 216, 108], B: [71, 158, 62], D: [38, 104, 40] },
};

const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The colour of one pixel of an armor icon, or null where it is transparent: a few clear tones, with each material's own surface on top. */
export function armorPixel(slot: ArmorSlot, material: ArmorMaterial, x: number, y: number): RGB | null {
  const ch = ARMOR_SHAPES[slot][y]?.[x];
  if (!ch || ch === '.') return null;
  const pal = ARMOR_COLOURS[material];
  // Darkest at the bottom right, like the rims of the tools.
  if (ch === 'O') return x + y > 16 ? mixc(pal.O, [0, 0, 0], 0.25) : pal.O;
  if (ch === 'I') return mixc(pal.O, [0, 0, 0], y < 8 ? 0.55 : 0.4);
  let c: RGB = ch === 'S' ? mixc(pal.L, [255, 255, 255], 0.6) : ch === 'L' ? pal.L : ch === 'D' ? pal.D : pal.B;
  // The body darkens a little towards the bottom.
  if (ch === 'B' && y > 7) c = mixc(c, pal.D, (y - 7) * 0.07);
  if (material === 'chainmail' && (x + y) % 2 === 0) c = mixc(c, pal.O, 0.6); // rings
  if (material === 'turtle' && ch !== 'S' && ((x + (Math.floor(y / 3) & 1) * 2) % 4 === 0 || y % 3 === 0)) c = mixc(c, pal.O, 0.4); // scutes
  if (material === 'leather') {
    // Laces down the front and seams at the knees and ankles.
    if (slot === 'chest' && (x === 7 || x === 8) && y > 3 && y < 12) c = (x + y) % 2 ? mixc(c, pal.O, 0.45) : c;
    if ((slot === 'legs' && y === 9) || (slot === 'feet' && y === 7)) c = mixc(c, pal.O, 0.4);
  }
  return c.map((v) => Math.round(v)) as RGB;
}
