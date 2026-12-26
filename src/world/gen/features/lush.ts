import * as B from '../../blocks';
import { FLUID_KIND, IS_REPLACEABLE } from '../../blocks';

/** The plants of lush caves, for the makers of land and for bone meal alike. */
export interface Ground { get(x: number, y: number, z: number): number; set(x: number, y: number, z: number, id: number): void }
export interface Dice { next(): number; nextInt(n: number): number }

/** May a tree grow through this (vanilla TreeFeature.validTreePos)? */
const gives = (id: number): boolean => id === B.AIR || B.ANY_LEAF_KIND[id] !== 0 || (IS_REPLACEABLE[id] === 1 && FLUID_KIND[id] === 0) || id === B.AZALEA || id === B.FLOWERING_AZALEA || B.SAPLING_KIND[id] !== 0;
const airy = (id: number): boolean => id === B.AIR || (IS_REPLACEABLE[id] === 1 && FLUID_KIND[id] === 0);

/**
 * An azalea tree with its foot here (vanilla azalea_tree: BendingTrunkPlacer
 * and RandomSpreadFoliagePlacer): an oak trunk that bends over, and a
 * scattered crown, one leaf in four in flower. False when there is no room.
 */
export function growAzalea(g: Ground, x: number, y: number, z: number, r: Dice): boolean {
  const high = 4 + r.nextInt(3);
  for (let h = 1; h <= high; h++) if (!gives(g.get(x, y + h, z))) return false;
  const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][r.nextInt(4)], knots: [number, number, number][] = [];
  const log = (a: number, b: number, c: number) => { if (gives(g.get(a, b, c))) g.set(a, b, c, B.OAK_LOG); };
  g.set(x, y - 1, z, B.ROOTED_DIRT);
  let cx = x, cy = y, cz = z;
  const top = high - 1;
  for (let j = 0; j <= top; j++) {
    if (j + 1 >= top + r.nextInt(2)) { cx += dx; cz += dz; }
    log(cx, cy, cz);
    if (j >= 3) knots.push([cx, cy, cz]);
    cy++;
  }
  for (let k = 0, far = 1 + r.nextInt(2); k <= far; k++) { log(cx, cy, cz); knots.push([cx, cy, cz]); cx += dx; cz += dz; }
  for (const [a, b, c] of knots) for (let i = 0; i < 50; i++) {
    const px = a + r.nextInt(3) - r.nextInt(3), py = b + r.nextInt(2) - r.nextInt(2), pz = c + r.nextInt(3) - r.nextInt(3);
    if (airy(g.get(px, py, pz))) g.set(px, py, pz, r.nextInt(4) === 0 ? B.FLOWERING_AZALEA_LEAVES : B.AZALEA_LEAVES);
  }
  return true;
}

/** What comes up on moss (vanilla moss_vegetation, by weight). */
export function mossPlant(g: Ground, x: number, y: number, z: number, r: Dice): void {
  let n = r.nextInt(96);
  if ((n -= 4) < 0) g.set(x, y, z, B.FLOWERING_AZALEA);
  else if ((n -= 7) < 0) g.set(x, y, z, B.AZALEA);
  else if ((n -= 25) < 0) g.set(x, y, z, B.MOSS_CARPET);
  else if ((n -= 50) < 0) g.set(x, y, z, B.SHORT_GRASS);
  else if (g.get(x, y + 1, z) === B.AIR) { g.set(x, y, z, B.TALL_GRASS); g.set(x, y + 1, z, B.TALL_GRASS_UPPER); }
}
