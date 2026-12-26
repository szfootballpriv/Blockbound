import { collectCollisions, type BlockSource } from '../player/physics';
import { stOf } from './blocks';
import { DX, DY, DZ, wayOf } from './signals';

/** Has the lid of the shulker box here the half block it needs to come out (vanilla ShulkerBoxBlock.canOpen)? */
export function lidFree(w: BlockSource, x: number, y: number, z: number, id: number): boolean {
  const s = stOf(id, 'shulker_box');
  if (!s) return false;
  const d = wayOf(s.facing), e = 1e-6, side = (at: number, step: number): [number, number] => (step ? [at + (step > 0 ? 1 : -0.5) + e, at + (step > 0 ? 1.5 : 0) - e] : [at + e, at + 1 - e]);
  const [minX, maxX] = side(x, DX[d]), [minY, maxY] = side(y, DY[d]), [minZ, maxZ] = side(z, DZ[d]);
  return !collectCollisions(w, { minX, maxX, minY, maxY, minZ, maxZ }).some((b) => b.minX < maxX && b.maxX > minX && b.minY < maxY && b.maxY > minY && b.minZ < maxZ && b.maxZ > minZ);
}
