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
    '................',
    '....OOOOOOOO....',
    '...OLLLLLLLBO...',
    '..OLLBBBBBBBDO..',
    '..OLBBBBBBBBDO..',
    '..OLBBBBBBBBDO..',
    '..OLBBOOOOBBDO..',
    '..OLBO....OBDO..',
    '..OBDO....OBDO..',
    '..OOO......OOO..',
    '................',
    '................',
    '................',
    '................',
  ],
  chest: [
    '................',
    '..OOOO....OOOO..',
    '.OLLBBO..OBBBDO.',
    '.OLBBBBOOBBBBDO.',
    '.OLBBBBBBBBBBDO.',
    '.OOLBBBBBBBBDOO.',
    '...OLBBBBBBDO...',
    '...OLBBBBBBDO...',
    '...OLBBBBBBDO...',
    '...OLBBBBBBDO...',
    '...OLBBBBBBDO...',
    '...OBBBBBBBDO...',
    '...OBDDDDDDDO...',
    '...OOOOOOOOOO...',
    '................',
    '................',
  ],
  legs: [
    '................',
    '................',
    '...OOOOOOOOOO...',
    '...OLLLLLLLBO...',
    '...OLBBBBBBDO...',
    '...OLBBOOBBDO...',
    '...OLBO..OBDO...',
    '...OLBO..OBDO...',
    '...OLBO..OBDO...',
    '...OLBO..OBDO...',
    '...OLBO..OBDO...',
    '...OBDO..OBDO...',
    '...OOOO..OOOO...',
    '................',
    '................',
    '................',
  ],
  feet: [
    '................',
    '................',
    '................',
    '................',
    '..OOOO....OOOO..',
    '..OLBO....OLBO..',
    '..OLBO....OLBO..',
    '..OLBO....OLBO..',
    '.OLLBO...OLLBO..',
    'OLBBBO..OLBBBO..',
    'OBBBDO..OBBBDO..',
    'OOOOOO..OOOOOO..',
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
  chainmail: { O: [38, 38, 42], L: [196, 196, 204], B: [146, 146, 154], D: [92, 92, 100] },
  iron: { O: [56, 56, 60], L: [246, 246, 246], B: [204, 204, 208], D: [138, 138, 144] },
  golden: { O: [92, 60, 8], L: [255, 244, 156], B: [244, 204, 62], D: [192, 132, 22] },
  diamond: { O: [16, 66, 66], L: [186, 252, 246], B: [84, 222, 212], D: [30, 150, 150] },
};

/** The colour of one pixel of an armor icon, or null where it is transparent. */
export function armorPixel(slot: ArmorSlot, material: ArmorMaterial, x: number, y: number): RGB | null {
  const ch = ARMOR_SHAPES[slot][y]?.[x];
  if (!ch || ch === '.') return null;
  const pal = ARMOR_COLOURS[material];
  const c = pal[ch as 'O' | 'L' | 'B' | 'D'];
  // Chainmail: a ring pattern of dark links through the body.
  if (material === 'chainmail' && (ch === 'B' || ch === 'L') && (x + y) % 2 === 0) return pal.D;
  // A little wear in the leather and a glint in the metals.
  if (material === 'leather' && ch === 'B' && (x * 7 + y * 3) % 11 === 0) return pal.D;
  if ((material === 'iron' || material === 'golden' || material === 'diamond') && ch === 'B' && (x - y === 3 || x - y === 4) && y < 8) return pal.L;
  return c;
}
