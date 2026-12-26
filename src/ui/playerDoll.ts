import type { ItemStack } from '../inventory/Inventory';
import { ARMOR_SLOTS, getItem, type ArmorMaterial, type ArmorSlot } from '../inventory/items';
import { ARMOR_COLOURS, ARMOR_SHAPES } from '../engine/armorShapes';

/**
 * The player figure in the inventory screen (vanilla shows the player model
 * there): a front view in pixel art, 20x36 with the body at (2,2), wearing
 * whatever armor is equipped. This game's own character: dark hair, a moss
 * green tunic, brown trousers and boots.
 */
type RGB = [number, number, number];
const W = 20, H = 36, OX = 2, OY = 2;

const SKIN: RGB = [214, 160, 124], SKIN_D: RGB = [178, 124, 92];
const HAIR: RGB = [58, 38, 26], HAIR_L: RGB = [86, 58, 38];
const EYE_W: RGB = [240, 240, 240], EYE: RGB = [52, 86, 60], MOUTH: RGB = [136, 76, 62];
const TUNIC: RGB = [78, 112, 58], TUNIC_D: RGB = [56, 82, 42], TUNIC_L: RGB = [102, 138, 74];
const BELT: RGB = [70, 46, 28], BUCKLE: RGB = [196, 170, 92];
const TROUSER: RGB = [104, 76, 52], TROUSER_D: RGB = [80, 58, 40];
const BOOT: RGB = [52, 40, 34], BOOT_L: RGB = [74, 58, 48];

const cache = new Map<string, string>();

function shade(c: RGB, k: number): RGB {
  return [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)];
}

/** Base figure, in body coordinates (16 x 32). */
function basePixel(x: number, y: number): RGB | null {
  if (y < 8) {
    // Head, 8x8.
    if (x < 4 || x > 11) return null;
    const hx = x - 4;
    if (y < 2 || ((hx === 0 || hx === 7) && y < 5)) return (hx + y) % 3 === 0 ? HAIR_L : HAIR;
    if (y === 2 && (hx === 1 || hx === 6)) return HAIR;
    if (y === 4 && (hx === 1 || hx === 5)) return EYE_W;
    if (y === 4 && (hx === 2 || hx === 6)) return EYE;
    if (y === 6 && hx >= 3 && hx <= 4) return MOUTH;
    return hx === 7 ? SKIN_D : SKIN;
  }
  if (y < 20) {
    // Arms, 4 wide either side; hands at the bottom.
    if (x < 4 || x > 11) {
      const outer = x === 0 || x === 15;
      if (y >= 17) return outer ? SKIN_D : SKIN;
      return y < 12 ? (outer ? TUNIC_D : TUNIC) : (outer ? SKIN_D : SKIN);
    }
    // Torso: a tunic with a collar, a belt at the bottom.
    if (y === 8 && x >= 6 && x <= 9) return SKIN;
    if (y === 9 && x >= 7 && x <= 8) return SKIN;
    if (y === 18) return x === 7 || x === 8 ? BUCKLE : BELT;
    if (x === 4) return TUNIC_L;
    if (x === 11) return TUNIC_D;
    return y === 19 ? TUNIC_D : TUNIC;
  }
  // Legs, 4 wide each; boots at the bottom.
  if (x < 4 || x > 11) return null;
  if (y >= 29) return x === 4 || x === 8 ? BOOT_L : BOOT;
  return x === 7 || x === 11 ? TROUSER_D : TROUSER;
}

/** Which body pixels each armor piece covers (vanilla armor layers: helmet, chestplate with sleeves, leggings, boots). */
function covers(slot: ArmorSlot, x: number, y: number): boolean {
  switch (slot) {
    case 'head': {
      if (x < 3 || x > 12 || y < -1 || y > 7) return false;
      // The face stays open.
      return !(y >= 3 && x >= 5 && x <= 10);
    }
    case 'chest': return (y >= 8 && y <= 19 && x >= 4 && x <= 11) || (y >= 8 && y <= 13 && (x <= 3 || x >= 12));
    case 'legs': return (y >= 17 && y <= 19 && x >= 4 && x <= 11) || (y >= 20 && y <= 28 && x >= 4 && x <= 11);
    case 'feet': return y >= 28 && y <= 32 && x >= 4 && x <= 11;
  }
}

/** The colour of a worn piece at a body pixel: lit left edge, shaded right edge, outline where it meets bare skin. */
function armorPixel(slot: ArmorSlot, material: ArmorMaterial, x: number, y: number): RGB | null {
  if (!covers(slot, x, y)) return null;
  const pal = ARMOR_COLOURS[material];
  const edge = !covers(slot, x, y - 1) || !covers(slot, x, y + 1) || !covers(slot, x - 1, y) || !covers(slot, x + 1, y);
  if (edge) return pal.O;
  // The gap between the legs.
  if ((slot === 'legs' && y >= 20) || slot === 'feet') { if (x === 7 || x === 8) return x === 7 ? pal.D : pal.L; }
  if (!covers(slot, x - 2, y)) return pal.L;
  if (!covers(slot, x + 2, y)) return pal.D;
  if (material === 'chainmail' && (x + y) % 2 === 0) return pal.D;
  if (material === 'leather' && (x * 7 + y * 3) % 11 === 0) return pal.D;
  if ((material === 'iron' || material === 'golden' || material === 'diamond') && x - y === -4) return pal.L;
  return pal.B;
}

/** The doll wearing `armor` (head to feet), as a data URL. */
export function playerDoll(armor: readonly (ItemStack | null)[]): string {
  const mats = ARMOR_SLOTS.map((_, i) => {
    const s = armor[i];
    const m = s ? getItem(s.item)?.armor?.material : undefined;
    return m && m !== 'elytra' ? m : null;
  });
  const key = mats.join(',');
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const x = px - OX, y = py - OY;
    let col = basePixel(x, y);
    // Feet are drawn first so leggings overlap their tops, like vanilla's two armor layers.
    for (const i of [3, 2, 1, 0]) {
      const m = mats[i];
      const a = m ? armorPixel(ARMOR_SLOTS[i], m, x, y) : null;
      if (a) col = a;
    }
    if (!col) continue;
    // A soft top-light over the whole figure.
    const lit = shade(col, 1.04 - (py / H) * 0.12);
    const o = (py * W + px) * 4;
    img.data[o] = Math.min(255, lit[0]);
    img.data[o + 1] = Math.min(255, lit[1]);
    img.data[o + 2] = Math.min(255, lit[2]);
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

/** The outline shown in an empty armor slot (vanilla empty_armor_slot_* sprites). */
/** A shield, for the empty offhand slot (vanilla empty_slot_shield). */
const SHIELD_OUTLINE = [
  '................', '..OOOOOOOOOOOO..', '..O....##....O..', '..O....##....O..', '..O....##....O..', '..O....##....O..', '..O....##....O..', '..O....##....O..',
  '..O....##....O..', '..O....##....O..', '..OO...##...OO..', '...O...##...O...', '...OO..##..OO...', '....OO.##.OO....', '.....OOOOOO.....', '................',
];

export function armorSlotOutline(slot: ArmorSlot | 'offhand'): string {
  const key = `outline-${slot}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const rows = slot === 'offhand' ? SHIELD_OUTLINE : ARMOR_SHAPES[slot];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const ch = rows[y][x];
    if (ch === '.') continue;
    ctx.fillStyle = ch === 'O' ? 'rgba(55,55,55,0.55)' : 'rgba(110,110,110,0.5)';
    ctx.fillRect(x, y, 1, 1);
  }
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}
