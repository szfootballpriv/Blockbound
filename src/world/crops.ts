import { AIR, CROPS, CROP_AGE, CROP_KIND, IS_REPLACEABLE, PITCHER, PITCHER_UPPER, stOf } from './blocks';
import { PITCHER_TALL } from './ancientPlants';

interface Ground { getBlock(x: number, y: number, z: number): number; getBlockOr(x: number, y: number, z: number, or: number): number; setBlock(x: number, y: number, z: number, id: number): boolean; maxY: number }

/** Kinds of crops (see CROPS). */
export const BEET = 4, TORCH = 5, PITCHERS = 6;
/** The last block of a crop's growth: what it is when nothing more comes of it. */
export const isRipe = (id: number): boolean => CROP_KIND[id] > 0 && CROP_KIND[id] !== TORCH && CROP_AGE[id] >= CROPS[CROP_KIND[id]].length - 1;
/** What a farmer cuts (vanilla: a CropBlock at its last age; a torchflower is a flower by then, a pitcher crop was never one). */
export const isHarvest = (id: number): boolean => isRipe(id) && CROP_KIND[id] <= BEET;

/** A crop gets older by so many ages, whichever half of it one means; false when it is not a crop, is ripe, or has no room above it. */
export function growCropAt(w: Ground, x: number, y: number, z: number, by: number): boolean {
  let id = w.getBlock(x, y, z);
  if (stOf(id, 'pitcher')?.upper) id = w.getBlock(x, --y, z);
  const kind = CROP_KIND[id], list = CROPS[kind];
  if (!list || CROP_AGE[id] >= list.length - 1) return false;
  const to = Math.min(list.length - 1, CROP_AGE[id] + by);
  if (kind === PITCHERS && to >= PITCHER_TALL) {
    const over = w.getBlockOr(x, y + 1, z, -1);
    if (y + 1 >= w.maxY || (over !== AIR && !PITCHER_UPPER.includes(over) && (over < 0 || !IS_REPLACEABLE[over]))) return false;
    // (The upper half first: neither stands without the other.)
    w.setBlock(x, y + 1, z, PITCHER_UPPER[to]);
    w.setBlock(x, y, z, PITCHER[to]);
    return true;
  }
  if (to !== CROP_AGE[id]) w.setBlock(x, y, z, list[to]);
  return true;
}
