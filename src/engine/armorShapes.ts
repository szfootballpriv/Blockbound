import type { ArmorMaterial, ArmorSlot } from '../inventory/items';

/**
 * Pixel masks of the four armor pieces (16x16, this game's own drawings),
 * shared by the item icons and the empty armor slot outlines. 'O' is the
 * outline, 'L' the lit edge, 'B' the body, 'D' the shaded edge.
 */
export const ARMOR_SHAPES: Record<ArmorSlot, string[]> = {
  head: [
    '................',
    '................',
    '.....OOOOOO.....',
    '...OOLLLLLLOO...',
    '..OLLLBBBBBBDO..',
    '.OLLBBBBBBBBBDO.',
    '.OLBBBBBBBBBBDO.',
    '.OLBBBBBBBBBBDO.',
    '.OLBBOOOOOOBBDO.',
    '.OLBO......OBDO.',
    '.OBDO......OBDO.',
    '.OBDO......OBDO.',
    '.OOOO......OOOO.',
    '................',
    '................',
    '................',
  ],
  chest: [
    '................',
    '.OOOOO....OOOOO.',
    'OLLLBBO..OBBBBDO',
    'OLBBBBBOOBBBBBDO',
    'OLBBBBBBBBBBBBDO',
    'OLBBBBBBBBBBBBDO',
    'OOOLBBBBBBBBDOOO',
    '..OLBBBBBBBBDO..',
    '..OLBBBBBBBBDO..',
    '..OLBBBBBBBBDO..',
    '..OLBBBBBBBBDO..',
    '..OLBBBBBBBBDO..',
    '..OBBBBBBBBBDO..',
    '..OBDDDDDDDDDO..',
    '..OOOOOOOOOOOO..',
    '................',
  ],
  legs: [
    '................',
    '................',
    '..OOOOOOOOOOOO..',
    '..OLLLLLLLLLBO..',
    '..OLBBBBBBBBDO..',
    '..OLBBBBBBBBDO..',
    '..OLBBBOOBBBDO..',
    '..OLBBO..OBBDO..',
    '..OLBBO..OBBDO..',
    '..OLBBO..OBBDO..',
    '..OLBBO..OBBDO..',
    '..OLBBO..OBBDO..',
    '..OBBDO..OBBDO..',
    '..OOOOO..OOOOO..',
    '................',
    '................',
  ],
  feet: [
    '................',
    '................',
    '................',
    '..OOOO....OOOO..',
    '..OLBO....OLBO..',
    '..OLBO....OLBO..',
    '..OLBO....OLBO..',
    '..OLBO....OLBO..',
    '.OLBBO...OLBBO..',
    'OLBBBO..OLBBBO..',
    'OLBBBO..OLBBBO..',
    'OBBBDO..OBBBDO..',
    'OOOOOO..OOOOOO..',
    '................',
    '................',
    '................',
  ],
};

type RGB = [number, number, number];

/** Colours per material: outline, lit edge, body, shade. */
export const ARMOR_COLOURS: Record<ArmorMaterial, { O: RGB; L: RGB; B: RGB; D: RGB }> = {
  leather: { O: [58, 32, 16], L: [196, 134, 88], B: [160, 101, 64], D: [112, 66, 38] },
  chainmail: { O: [38, 38, 42], L: [196, 196, 204], B: [146, 146, 154], D: [92, 92, 100] },
  iron: { O: [56, 56, 60], L: [246, 246, 246], B: [204, 204, 208], D: [138, 138, 144] },
  golden: { O: [92, 60, 8], L: [255, 244, 156], B: [244, 204, 62], D: [192, 132, 22] },
  diamond: { O: [16, 66, 66], L: [186, 252, 246], B: [84, 222, 212], D: [30, 150, 150] },
  turtle: { O: [22, 60, 24], L: [146, 216, 108], B: [71, 158, 62], D: [38, 104, 40] },
};

const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * The colour of one pixel of an armor icon, or null where it is transparent.
 * Lit from the top left: the body grades from the lit tone to the shade
 * across the piece, with each material's own surface on top (stitches,
 * rings, a brushed sheen, a gold glint, gem facets).
 */
export function armorPixel(slot: ArmorSlot, material: ArmorMaterial, x: number, y: number): RGB | null {
  const ch = ARMOR_SHAPES[slot][y]?.[x];
  if (!ch || ch === '.') return null;
  const pal = ARMOR_COLOURS[material];
  if (ch === 'O') return pal.O;
  // Diagonal light: 0 at the top-left, 1 at the bottom-right.
  const t = Math.max(0, Math.min(1, (x + y * 1.2 - 4) / 20));
  let c = t < 0.5 ? mixc(pal.L, pal.B, t * 2) : mixc(pal.B, pal.D, (t - 0.5) * 2);
  if (ch === 'L') c = mixc(pal.L, c, 0.25);
  if (ch === 'D') c = mixc(pal.D, c, 0.2);
  switch (material) {
    case 'turtle':
      // Scutes with dark seams between them.
      if (ch !== 'O' && ((x + (Math.floor(y / 3) & 1) * 2) % 4 === 0 || y % 3 === 0)) c = mixc(c, pal.O, 0.45);
      break;
    case 'leather':
      // Stitches along the inside of the outline and a scuff or two.
      if (ch === 'B' && (x * 7 + y * 3) % 13 === 0) c = mixc(c, pal.D, 0.6);
      if (ch === 'L' && (x + y) % 2 === 0) c = [228, 196, 150];
      break;
    case 'chainmail':
      // Interlocking rings: alternate rows offset by one.
      if (ch !== 'D' && ((x + (y & 1)) & 1) === 0) c = mixc(c, pal.O, 0.55);
      break;
    case 'iron': case 'golden':
      // A bright glint along the diagonal, a rivet or two near the edges.
      if (ch === 'B' && (x - y === 2 || x - y === 3) && y < 9) c = mixc(c, [255, 255, 255], material === 'golden' ? 0.45 : 0.6);
      if (slot === 'chest' && ch === 'B' && y === 3 && (x === 3 || x === 12)) c = mixc(pal.L, [255, 255, 255], 0.5);
      break;
    case 'diamond':
      // Gem facets in diagonal bands, with a sparkle.
      if (ch === 'B' && ((x + y) >> 1) % 3 === 0) c = mixc(c, pal.L, 0.45);
      if (ch === 'B' && ((x + y) >> 1) % 3 === 2) c = mixc(c, pal.D, 0.3);
      if (x === 4 && y === 5) c = [240, 255, 254];
      break;
  }
  return c.map((v) => Math.round(v)) as RGB;
}
