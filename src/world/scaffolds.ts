import { ST_STATE, stBlock } from './blocks';
import type { BlockReader } from './rules';
import { sturdyTop } from './rules';

/** How far scaffolding may be from what it stands on (vanilla ScaffoldingBlock.STABILITY_MAX_DISTANCE): there it falls. */
export const TOO_FAR = 7;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** How far scaffolding here is from some that stands on firm ground, along the others (vanilla getDistance). */
export function scaffoldDistance(w: BlockReader, x: number, y: number, z: number): number {
  const under = w.getBlock(x, y - 1, z), below = ST_STATE[under];
  let far = TOO_FAR;
  if (below?.kind === 'scaffolding') far = below.distance;
  else if (sturdyTop(under)) return 0;
  for (const [dx, dz] of SIDES) {
    const s = ST_STATE[w.getBlock(x + dx, y, z + dz)];
    if (s?.kind === 'scaffolding') far = Math.min(far, s.distance + 1);
  }
  return far;
}
/** The block scaffolding here is: one that hangs out over nothing has a floor at its bottom too. */
export function scaffoldHere(w: BlockReader, x: number, y: number, z: number): number {
  const distance = scaffoldDistance(w, x, y, z);
  return stBlock({ kind: 'scaffolding', distance, bottom: distance > 0 && ST_STATE[w.getBlock(x, y - 1, z)]?.kind !== 'scaffolding' });
}
