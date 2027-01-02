import { BEDROCK, blockIdByName, BLOCKS, LIGHT_OPACITY } from './blocks';

/**
 * What beacons are built of and what they give (vanilla BeaconBlockEntity):
 * the steps of the pyramid under one, the powers it may be given, and its
 * beam, dyed by the glass it goes through. Server and page both ask here.
 */

/** The powers of each step of the pyramid. */
export const BEACON_POWERS: readonly (readonly string[])[] = [['speed', 'haste'], ['resistance', 'jump_boost'], ['strength'], ['regeneration']];
/** All of them, in the order a choice is numbered by (from 1; 0 is none). */
export const BEACON_LIST: readonly string[] = BEACON_POWERS.flat();
/** What a power is paid with (vanilla #beacon_payment_items). */
export const BEACON_PAYMENT: ReadonlySet<string> = new Set(['netherite_ingot', 'emerald', 'diamond', 'gold_ingot', 'iron_ingot'].map((n) => `blockbound:${n}`));
/** Ticks between one look at the pyramid and the next. */
export const BEACON_EVERY = 80;
export const beaconRange = (levels: number): number => levels * 10 + 10;
export const beaconTicks = (levels: number): number => (9 + levels * 2) * 20;

/** What a beacon of so many steps can give out of what was asked for; '' for what it cannot. */
export function beaconPowers(levels: number, primary: unknown, secondary: unknown): { primary: string; secondary: string } {
  const first = typeof primary === 'string' && BEACON_POWERS.slice(0, Math.min(3, levels)).some((t) => t.includes(primary)) ? primary : '';
  return { primary: first, secondary: levels >= 4 && first && (secondary === 'regeneration' || secondary === first) ? secondary as string : '' };
}

const BASE = new Set(['iron_block', 'gold_block', 'diamond_block', 'emerald_block', 'netherite_block'].map((n) => blockIdByName(`blockbound:${n}`)));
interface Cells { getBlock(x: number, y: number, z: number): number; minY: number; maxY: number }

/** Whole steps of the pyramid under a beacon, 0 to 4. */
export function beaconLevels(w: Cells, x: number, y: number, z: number): number {
  for (let n = 1; n <= 4; n++) {
    if (y - n < w.minY) return n - 1;
    for (let dx = -n; dx <= n; dx++) for (let dz = -n; dz <= n; dz++) if (!BASE.has(w.getBlock(x + dx, y - n, z + dz))) return n - 1;
  }
  return 4;
}

/** Dyes as light is dyed by them (vanilla DyeColor.textureDiffuseColor). */
export const DYE_LIGHT: Readonly<Record<string, number>> = {
  white: 0xf9fffe, orange: 0xf9801d, magenta: 0xc74ebd, light_blue: 0x3ab3da, yellow: 0xfed83d, lime: 0x80c71f, pink: 0xf38baa, gray: 0x474f52, light_gray: 0x9d9d97, cyan: 0x169c9c, purple: 0x8932b8, blue: 0x3c44aa, brown: 0x835432, green: 0x5e7c16, red: 0xb02e26, black: 0x1d1d21,
};
/** The colour a block dyes a beam, or nothing. */
const DYES = new Map<number, number>();
for (const b of BLOCKS) { const c = /^blockbound:(\w+)_stained_glass(_pane)?$/.exec(b.name)?.[1]; if (c && c in DYE_LIGHT) DYES.set(b.id, DYE_LIGHT[c]); }
const mid = (a: number, b: number): number => ((a >> 16) + (b >> 16) >> 1) << 16 | ((a >> 8 & 255) + (b >> 8 & 255) >> 1) << 8 | (a & 255) + (b & 255) >> 1;

export interface BeamPart { y0: number; y1: number; colour: number }
/** The beam over a beacon from below upwards, a part for each colour; null when something does not let it through. */
export function beaconBeam(w: Cells, x: number, y: number, z: number): BeamPart[] | null {
  const parts: BeamPart[] = [{ y0: y, y1: y + 1, colour: 0xf9fffe }];
  let dyed = false;
  for (let at = y + 1; at < w.maxY; at++) {
    const id = w.getBlock(x, at, z), last = parts[parts.length - 1];
    if (id) {
      const dye = DYES.get(id);
      if (dye !== undefined) {
        const colour = dyed ? mid(last.colour, dye) : dye;
        dyed = true;
        if (colour !== last.colour) { parts.push({ y0: at, y1: at + 1, colour }); continue; }
      } else if (LIGHT_OPACITY[id] >= 15 && id !== BEDROCK) return null;
    }
    last.y1 = at + 1;
  }
  return parts;
}
