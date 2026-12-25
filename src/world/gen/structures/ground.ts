import * as B from '../../blocks';
import * as BIO from '../../biomes';
import type { Horizontal } from '../../blocks';
import type { Land } from './index';
import { block, soft, type Box, type Page, type Paint } from './page';

export const BIO_NAME = (biome: number): string => BIO.biomeById(biome).name.slice('blockbound:'.length);
/** How the land lies under a building. */
export interface Lie { lo: number; hi: number; mid: number; wet: boolean; lake: boolean }
export function lieOf(land: Land, b: { x0: number; z0: number; x1: number; z1: number }, step = 3): Lie {
  const all: number[] = [];
  let wet = false, lake = false;
  const xs: number[] = [], zs: number[] = [];
  for (let x = b.x0; x < b.x1; x += step) xs.push(x);
  for (let z = b.z0; z < b.z1; z += step) zs.push(z);
  for (const z of [...zs, b.z1]) for (const x of [...xs, b.x1]) { all.push(land.surface(x, z)); wet ||= land.wet(x, z); }
  for (const x of [b.x0, b.x0 + b.x1 >> 1, b.x1]) for (const z of [b.z0, b.z0 + b.z1 >> 1, b.z1]) lake ||= land.lake(x, z, 2);
  all.sort((p, q) => p - q);
  return { lo: all[0], hi: all[all.length - 1], mid: all[all.length >> 1], wet, lake };
}

const PLANTS = new Set(['snow', 'short_grass', 'tall_grass', 'tall_grass_upper', 'fern', 'dead_bush', 'cactus', 'sugar_cane'].map((n) => block(n)));

/**
 * Make the land fit a building whose ground lies at y: level under it, and
 * sloping by a block a step around it, out to `rim` blocks. What stood on the
 * land goes with it, and the columns' heights are kept right for what grows
 * there later.
 */
export function settleGround(page: Page, b: { x0: number; z0: number; x1: number; z1: number }, y: number, rim = 3, clear = 0): void {
  level(page, { x0: b.x0 - rim, z0: b.z0 - rim, x1: b.x1 + rim, z1: b.z1 + rim }, clear, (x, z, t) => { const r = Math.max(b.x0 - x, x - b.x1, b.z0 - z, z - b.z1, 0); return [Math.min(Math.max(t, y - r), y + r), r]; });
}
/** Bring every column of a box to the height that is wanted there: `[height, how far from a building]`, or null to leave it. */
export function level(page: Page, b: { x0: number; z0: number; x1: number; z1: number }, clear: number, wanted: (x: number, z: number, now: number) => [want: number, r: number] | null): void {
  page.columns(b, (x, z) => {
    let t = page.top(x, z), was = page.get(x, t, z);
    const w = wanted(x, z, t);
    if (!w) return;
    const [want, r] = w;
    // A cave has opened here: under the building it is filled, around it nobody touches it.
    if (soft(was)) {
      if (r > 0) return;
      for (let i = 0; i < 24 && soft(page.get(x, t, z)); i++) t--;
      was = page.get(x, t, z);
      if (was === B.STONE || was < 0) was = B.GRASS_BLOCK;
    }
    const under = SUB.get(was) ?? was;
    if (want !== t || r === 0) {
      if (PLANTS.has(page.get(x, t + 1, z))) page.set(x, t + 1, z, B.AIR);
      for (let i = t; i > want; i--) page.set(x, i, z, B.AIR);
      for (let i = Math.min(t, want); i < want; i++) page.set(x, i, z, under);
      if (want < t && !soft(page.get(x, want - 1, z))) page.set(x, want - 1, z, under);
      page.set(x, want, z, was);
      page.setTop(x, z, want);
    }
    if (r === 0) for (let i = want + 1; i <= want + clear; i++) if (page.get(x, i, z) !== B.AIR) page.set(x, i, z, B.AIR);
  });
}
/** What lies under a kind of ground. */
const SUB = new Map<number, number>([[B.GRASS_BLOCK, B.DIRT], [B.PODZOL, B.DIRT], [B.SAND, B.SANDSTONE], [B.RED_SAND, B.RED_SANDSTONE], [B.GRAVEL, B.STONE]]);

export const FRONTS: readonly Horizontal[] = ['north', 'east', 'south', 'west'];
export const turnAt = (n: number): Horizontal => FRONTS[n & 3];

/** Stones as time has left them: one of several by a share each. */
export function mixed(page: Page, salt: number, ...of: (number | [id: number, share: number])[]): Paint {
  return (x, y, z) => {
    let f = page.chance(x, y, z, salt);
    for (const o of of) { if (typeof o === 'number') return o; if ((f -= o[1]) < 0) return o[0]; }
    return -1;
  };
}
export const boxOf = (x: number, z: number, w: number, d: number): Box => ({ x0: x, y0: 0, z0: z, x1: x + w - 1, y1: 0, z1: z + d - 1 });
