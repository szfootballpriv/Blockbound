import { BLOCK_COUNT, BUBBLES_DOWN, BUBBLES_UP, MAGMA_BLOCK, SOUL_SAND, WATER } from './blocks';
import { WORLD_HEIGHT } from './constants';

/** Which way a bubble column carries: 1 up, -1 down, 0 for everything else. */
export const CURRENT = new Int8Array(BLOCK_COUNT);
CURRENT[BUBBLES_UP] = 1; CURRENT[BUBBLES_DOWN] = -1;

/** The column that rises from a block, or 0. */
export const columnOver = (below: number): number => (CURRENT[below] ? below : below === SOUL_SAND ? BUBBLES_UP : below === MAGMA_BLOCK ? BUBBLES_DOWN : 0);

type Editor = { getBlock(x: number, y: number, z: number): number; setBlock(x: number, y: number, z: number, id: number): boolean };

/** Still water over soul sand or magma turns into a column, up to the surface (vanilla BubbleColumnBlock.updateColumn). */
export function raiseColumn(w: Editor, x: number, y: number, z: number): void {
  const id = columnOver(w.getBlock(x, y - 1, z));
  if (!id) return;
  for (; y < WORLD_HEIGHT; y++) {
    const here = w.getBlock(x, y, z);
    if (here !== WATER && !(CURRENT[here] && here !== id)) return;
    w.setBlock(x, y, z, id);
  }
}

/**
 * What a column does to a body in it, for each of its cells the body touches
 * (vanilla Entity.onInsideBubbleColumn, and onAboveBubbleColumn under open
 * air, which throws it out). Returns whether it was in one.
 */
export function carryInBubbles(w: { getBlockOr(x: number, y: number, z: number, or: number): number }, b: { x: number; y: number; z: number; vy: number }, half: number, height: number): boolean {
  const e = 1e-5;
  let any = false;
  for (let y = Math.floor(b.y + e); y <= Math.floor(b.y + height - e); y++) for (let z = Math.floor(b.z - half + e); z <= Math.floor(b.z + half - e); z++) for (let x = Math.floor(b.x - half + e); x <= Math.floor(b.x + half - e); x++) {
    const way = CURRENT[w.getBlockOr(x, y, z, 0)];
    if (!way) continue;
    any = true;
    const over = w.getBlockOr(x, y + 1, z, 0), open = over === 0;
    if (way > 0) b.vy = open ? Math.min(1.8, b.vy + 0.1) : Math.min(0.7, b.vy + 0.06);
    else b.vy = open ? Math.max(-0.9, b.vy - 0.03) : Math.max(-0.3, b.vy - 0.03);
  }
  return any;
}
