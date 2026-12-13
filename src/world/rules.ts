import * as B from './blocks';
import { BLOCKS, COLLISION, FLUID_KIND, FLUID_LEVEL, IGNITE_ODDS, IS_OPAQUE, IS_SOLID } from './blocks';

/**
 * Block survival rules ("canSurvive" in Java Edition). The server checks
 * these when a neighbour changes and when a block is placed; blocks that can
 * no longer survive are removed (and drop their item in survival).
 *
 * Pure functions over a block reader, so they can also run on a client for
 * placement prediction.
 */
export interface BlockReader {
  getBlock(x: number, y: number, z: number): number;
  /** Combined light (max of sky and block light), 0-15. */
  getLight?(x: number, y: number, z: number): number;
}

const SUPPORT = new Array<Uint8Array | null>(B.BLOCK_COUNT).fill(null);
for (const b of BLOCKS) {
  if (!b.supportedBy) continue;
  const set = new Uint8Array(B.BLOCK_COUNT);
  for (const n of b.supportedBy) {
    const s = B.blockByName(n);
    if (s) set[s.id] = 1;
  }
  SUPPORT[b.id] = set;
}
const PARTNER = new Int32Array(B.BLOCK_COUNT).fill(-1);
for (const b of BLOCKS) if (b.partner) PARTNER[b.id] = B.blockIdByName(b.partner);

/** Offsets of the block a vine hangs on, per vine block. */
const VINE_SUPPORT: Record<number, [number, number]> = {
  [B.VINE_NORTH]: [0, -1], [B.VINE_SOUTH]: [0, 1], [B.VINE_EAST]: [1, 0], [B.VINE_WEST]: [-1, 0],
};

export function partnerOf(id: number): number {
  return PARTNER[id];
}

function supportOk(id: number, below: number): boolean {
  const s = SUPPORT[id];
  return !!s && s[below] === 1;
}

/** Full-face solid block a vine/snow layer can rest against. */
function sturdy(id: number): boolean {
  return IS_OPAQUE[id] === 1 || B.getBlock(id).name.endsWith('_leaves');
}

/** Does the block's top face fully support something (vanilla isFaceSturdy UP)? */
export function sturdyTop(id: number): boolean {
  if (!IS_SOLID[id]) return false;
  const o = id * 6;
  return COLLISION[o] <= 0 && COLLISION[o + 2] <= 0 && COLLISION[o + 3] >= 1 && COLLISION[o + 4] >= 1 && COLLISION[o + 5] >= 1;
}

const SIDES6: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Is any of the six neighbours flammable (vanilla FireBlock.isValidFireLocation)? */
export function hasFlammableNeighbour(w: BlockReader, x: number, y: number, z: number): boolean {
  for (const [dx, dy, dz] of SIDES6) if (IGNITE_ODDS[w.getBlock(x + dx, y + dy, z + dz)] > 0) return true;
  return false;
}

export function canSurvive(w: BlockReader, x: number, y: number, z: number, id: number): boolean {
  const def = BLOCKS[id];
  switch (def.survive) {
    case 'none':
      return true;
    case 'fire':
      return sturdyTop(w.getBlock(x, y - 1, z)) || hasFlammableNeighbour(w, x, y, z);
    case 'soil':
    case 'dead_bush':
      return supportOk(id, w.getBlock(x, y - 1, z));
    case 'double_lower':
      return supportOk(id, w.getBlock(x, y - 1, z)) && w.getBlock(x, y + 1, z) === PARTNER[id];
    case 'double_upper':
      return w.getBlock(x, y - 1, z) === PARTNER[id];
    case 'vine': {
      const [dx, dz] = VINE_SUPPORT[id];
      return sturdy(w.getBlock(x + dx, y, z + dz)) || w.getBlock(x, y + 1, z) === id;
    }
    case 'cactus': {
      const below = w.getBlock(x, y - 1, z);
      if (below !== B.CACTUS && below !== B.SAND && below !== B.RED_SAND) return false;
      // Vanilla: a cactus breaks when any solid block or fluid touches its sides.
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = w.getBlock(x + dx, y, z + dz);
        if (IS_SOLID[n] || FLUID_KIND[n] === B.FLUID_LAVA) return false;
      }
      return true;
    }
    case 'sugar_cane': {
      const below = w.getBlock(x, y - 1, z);
      if (below === B.SUGAR_CANE) return true;
      if (!supportOk(id, below)) return false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = w.getBlock(x + dx, y - 1, z + dz);
        if (FLUID_KIND[n] === B.FLUID_WATER || n === B.ICE) return true;
      }
      return false;
    }
    case 'lily_pad': {
      const below = w.getBlock(x, y - 1, z);
      return (FLUID_KIND[below] === B.FLUID_WATER && FLUID_LEVEL[below] === 0) || below === B.ICE;
    }
    case 'snow_layer': {
      const below = w.getBlock(x, y - 1, z);
      return below !== B.ICE && sturdy(below);
    }
    case 'mushroom': {
      const below = w.getBlock(x, y - 1, z);
      if (below === B.PODZOL) return true;
      if (!IS_OPAQUE[below]) return false;
      return !w.getLight || w.getLight(x, y, z) < 13;
    }
  }
  return true;
}

/** Vine block id that attaches to the block on side `face` (0 east .. 5 north, mesher order). */
export function vineForSide(face: number): number {
  switch (face) {
    case 0: return B.VINE_EAST;
    case 1: return B.VINE_WEST;
    case 4: return B.VINE_SOUTH;
    case 5: return B.VINE_NORTH;
  }
  return -1;
}
