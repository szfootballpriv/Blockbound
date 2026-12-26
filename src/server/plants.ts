import type { World } from '../world/World';
import * as B from '../world/blocks';
import { MAX_Y } from '../world/constants';
import { canSurvive } from '../world/rules';
import { EARTHY, soaked, wetSource } from '../world/growths';
import { growTree, nestSpot, type TreeKind, type TreeWriter } from '../world/gen/features/trees';

/**
 * Plant growth on the live world (vanilla SaplingBlock, TreeGrower,
 * LeavesBlock, SugarCaneBlock, CactusBlock). Generation draws the same tree
 * shapes into proto-chunks; here they grow block by block through the world,
 * so lighting, meshing and clients follow as for any other change.
 */

export interface Rand {
  nextInt(n: number): number;
  next(): number;
}

/** Leaves further than this many steps from a log (through leaves) decay (vanilla LeavesBlock.DECAY_DISTANCE - 1). */
export const LEAF_REACH = 6;

const NEIGHBOURS6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Can a growing tree put a log or leaves here (vanilla TreeFeature.validTreePos: air, leaves, replaceable plants, saplings)? */
function treeCanReplace(id: number): boolean {
  return id === B.AIR || B.ANY_LEAF_KIND[id] !== 0 || B.SAPLING_KIND[id] !== 0
    || (B.IS_REPLACEABLE[id] === 1 && B.FLUID_KIND[id] === 0) || id === B.SNOW;
}

/** Is there a log within LEAF_REACH steps of (x, y, z), walking only through leaves? */
export function leavesConnected(w: World, x: number, y: number, z: number): boolean {
  const seen = new Set<string>([`${x},${y},${z}`]);
  let frontier: number[] = [x, y, z];
  for (let d = 1; d <= LEAF_REACH && frontier.length; d++) {
    const next: number[] = [];
    for (let i = 0; i < frontier.length; i += 3) {
      for (const [dx, dy, dz] of NEIGHBOURS6) {
        const nx = frontier[i] + dx, ny = frontier[i + 1] + dy, nz = frontier[i + 2] + dz;
        const k = `${nx},${ny},${nz}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const id = w.getBlock(nx, ny, nz);
        if (B.IS_LOG[id]) return true;
        if (B.ANY_LEAF_KIND[id] && d < LEAF_REACH) next.push(nx, ny, nz);
      }
    }
    frontier = next;
  }
  return false;
}

/**
 * Natural leaves that may have lost their link to a log after the block at
 * (x, y, z) changed: those within LEAF_REACH steps of it through leaves.
 */
export function leavesNear(w: World, x: number, y: number, z: number): number[] {
  const out: number[] = [];
  const seen = new Set<string>([`${x},${y},${z}`]);
  let frontier: number[] = [x, y, z];
  for (let d = 1; d <= LEAF_REACH && frontier.length; d++) {
    const next: number[] = [];
    for (let i = 0; i < frontier.length; i += 3) {
      for (const [dx, dy, dz] of NEIGHBOURS6) {
        const nx = frontier[i] + dx, ny = frontier[i + 1] + dy, nz = frontier[i + 2] + dz;
        const k = `${nx},${ny},${nz}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const id = w.getBlock(nx, ny, nz);
        if (!B.ANY_LEAF_KIND[id]) continue;
        if (B.LEAF_KIND[id]) out.push(nx, ny, nz);
        next.push(nx, ny, nz);
      }
    }
    frontier = next;
  }
  return out;
}

/** The tree a sapling of `kind` grows into, and its trunk height (vanilla TreeGrower configured features). */
function treeFor(kind: B.WoodKind, wide: boolean, r: Rand): { kind: TreeKind; height: number } | null {
  switch (kind) {
    case 'oak': return r.nextInt(10) === 0 ? { kind: 'fancy_oak', height: 8 + r.nextInt(5) } : { kind: 'oak', height: 4 + r.nextInt(3) };
    case 'birch': return { kind: 'birch', height: 5 + r.nextInt(3) };
    case 'spruce': return { kind: 'spruce', height: 6 + r.nextInt(4) };
    case 'jungle': return wide ? { kind: 'mega_jungle', height: 10 + r.nextInt(20) } : { kind: 'jungle', height: 4 + r.nextInt(7) };
    case 'acacia': return { kind: 'acacia', height: 5 + r.nextInt(3) };
    // A cherry's trunk is seven or eight high; a mangrove stands on its roots; the others as their trees in the wild.
    case 'cherry': return { kind: 'cherry', height: 7 + r.nextInt(2) };
    case 'poplar': return { kind: 'poplar', height: 7 + r.nextInt(5) };
    case 'mangrove': return { kind: 'mangrove', height: r.nextInt(20) < 17 ? 4 + r.nextInt(2) + r.nextInt(10) : 2 + r.nextInt(2) + r.nextInt(5) };
    case 'pale_oak': return wide ? { kind: 'pale_oak', height: 6 + r.nextInt(3) + r.nextInt(2) } : null;
    case 'dark_oak': return wide ? { kind: 'dark_oak', height: 6 + r.nextInt(3) } : null;
  }
}

/** The north-west corner of a 2x2 of same-kind saplings that includes (x, z), if any (vanilla checks the four placements). */
function twoByTwo(w: World, x: number, y: number, z: number, kind: number): [number, number] | null {
  for (const [ox, oz] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
    let ok = true;
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      if (B.SAPLING_KIND[w.getBlock(x + ox + dx, y, z + oz + dz)] !== kind) { ok = false; break; }
    }
    if (ok) return [x + ox, z + oz];
  }
  return null;
}

/**
 * Grow the sapling at (x, y, z) into a tree (vanilla TreeGrower.growTree).
 * Returns false and leaves the sapling when there is no room.
 */
export function growSapling(w: World, x: number, y: number, z: number, r: Rand): boolean {
  const kindIdx = B.SAPLING_KIND[w.getBlock(x, y, z)];
  if (!kindIdx) return false;
  const kind = B.WOOD_KINDS[kindIdx - 1];
  // Jungle saplings in a 2x2 grow a mega jungle tree; dark oak needs the 2x2.
  const corner = kind === 'jungle' || kind === 'dark_oak' || kind === 'pale_oak' ? twoByTwo(w, x, y, z, kindIdx) : null;
  const choice = treeFor(kind, !!corner, r);
  if (!choice) return false;
  const [tx, tz] = corner ?? [x, z];
  const foot = corner ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
  if (y + choice.height + 2 >= w.maxY || y <= w.minY) return false;
  // Room for the trunk and soil under it.
  for (const [dx, dz] of foot) {
    const below = w.getBlock(tx + dx, y - 1, tz + dz);
    if (!EARTHY[below] && !(kind === 'mangrove' && (below === B.CLAY || B.FLUID_KIND[w.getBlock(tx, y, tz)] === B.FLUID_WATER))) return false;
    for (let h = 0; h <= choice.height; h++) if (!treeCanReplace(w.getBlock(tx + dx, y + h, tz + dz))) return false;
  }
  const saplings = foot.map(([dx, dz]) => w.getBlock(tx + dx, y, tz + dz));
  for (const [dx, dz] of foot) w.setBlock(tx + dx, y, tz + dz, B.AIR);
  const writer: TreeWriter = {
    log: (bx, by, bz, id) => { if (by >= w.minY && by < w.maxY && w.isLoadedAt(bx, bz) && treeCanReplace(w.getBlock(bx, by, bz))) w.setBlock(bx, by, bz, id); },
    leaf: (bx, by, bz, id) => {
      if (by < w.minY || by >= w.maxY || !w.isLoadedAt(bx, bz)) return;
      const here = w.getBlock(bx, by, bz);
      if (here === B.AIR || here === B.SNOW || (B.IS_REPLACEABLE[here] === 1 && B.FLUID_KIND[here] === 0 && !B.ANY_LEAF_KIND[here])) w.setBlock(bx, by, bz, id);
    },
    vine: (bx, by, bz, id) => { if (by >= w.minY && by < w.maxY && w.isLoadedAt(bx, bz) && w.getBlock(bx, by, bz) === B.AIR) w.setBlock(bx, by, bz, id); },
    ground: (bx, by, bz) => { const g = w.getBlock(bx, by, bz); if (g === B.GRASS_BLOCK || g === B.PODZOL) w.setBlock(bx, by, bz, B.DIRT); },
    floor: (bx, bz, by) => { let f = by; while (f > w.minY && by - f < 24 && !B.IS_SOLID[w.getBlockOr(bx, f, bz, B.STONE)]) f--; return f; },
    root: (bx, by, bz) => {
      if (by < w.minY || by >= w.maxY || !w.isLoadedAt(bx, bz)) return;
      const here = w.getBlock(bx, by, bz);
      if (here === B.MUD || here === B.MUDDY_ROOTS) w.setBlock(bx, by, bz, B.MUDDY_ROOTS);
      else if (wetSource(here)) w.setBlock(bx, by, bz, soaked(B.MANGROVE_ROOTS, true));
      else if (treeCanReplace(here) || here === B.MOSS_CARPET) w.setBlock(bx, by, bz, B.MANGROVE_ROOTS);
    },
  };
  // vanilla AbstractTreeGrower: an oak or birch with a flower within two blocks may grow with a bee nest.
  let nearFlower = false;
  if (kind === 'oak' || kind === 'birch' || kind === 'cherry') for (let dy = -1; dy <= 1; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (B.IS_FLOWER[w.getBlock(x + dx, y + dy, z + dz)]) nearFlower = true;
  const spec = { ...(kind === 'poplar' ? { variant: r.nextInt(3) } : {}), kind: choice.kind, x: tx, y, z: tz, height: choice.height, salt: (r.next() * 4294967296) >>> 0 };
  growTree(spec, writer);
  // A shape that put no log where the sapling was failed to grow: put the saplings back.
  if (!B.IS_LOG[w.getBlock(tx, y, tz)] && kind !== 'mangrove') {
    foot.forEach(([dx, dz], i) => { if (w.getBlock(tx + dx, y, tz + dz) === B.AIR) w.setBlock(tx + dx, y, tz + dz, saplings[i]); });
    return false;
  }
  if (nearFlower && r.next() < 0.05) {
    const n = nestSpot(spec);
    if (n && w.getBlock(n.x, n.y, n.z) === B.AIR && w.getBlock(n.x, n.y, n.z + 1) === B.AIR) { w.setBlock(n.x, n.y, n.z, B.BEE_NEST); w.ticks.schedule(n.x, n.y, n.z, 1); }
  }
  return true;
}

/**
 * Sugar cane and cactus grow up to 3 tall: when the cell above is air, a
 * random tick grows one more block with probability 1/16 (vanilla counts an
 * age 0-15 and grows on reaching 15; same mean time, without the 16 extra
 * block states).
 */
/** The bamboo above or below a stalk, up to 16 (vanilla getHeightAboveUpToMax and getHeightBelowUpToMax). */
function bambooCount(w: World, x: number, y: number, z: number, dir: 1 | -1): number {
  let n = 0;
  while (n < 16 && B.BAMBOO_STATE[w.getBlock(x, y + dir * (n + 1), z)]) n++;
  return n;
}

/**
 * Add a block to the top of a bamboo (vanilla BambooStalkBlock.growBamboo):
 * leaves move up with the top, stalks thicken from the third block, and a
 * cane 11 or more tall may stop for good (always at 16). `height` is how tall
 * it is now. A shoot turns into a stalk with leaves above it.
 */
export function growBamboo(w: World, x: number, y: number, z: number, height: number, r: Rand): boolean {
  if (y + 1 >= MAX_Y || w.getBlock(x, y + 1, z) !== B.AIR) return false;
  const here = w.getBlock(x, y, z);
  if (here === B.BAMBOO_SAPLING) {
    w.setBlock(x, y, z, B.bamboo(false));
    return w.setBlock(x, y + 1, z, B.bamboo(false, 'small'));
  }
  const top = B.BAMBOO_STATE[here];
  if (!top) return false;
  const below = B.BAMBOO_STATE[w.getBlock(x, y - 1, z)], below2 = B.BAMBOO_STATE[w.getBlock(x, y - 2, z)];
  let leaves: B.BambooLeaves = 'none';
  if (height >= 1) {
    if (!below || below.leaves === 'none') leaves = 'small';
    else {
      leaves = 'large';
      if (below2) {
        w.setBlock(x, y - 1, z, B.bamboo(below.thick, 'small', below.done));
        w.setBlock(x, y - 2, z, B.bamboo(below2.thick, 'none', below2.done));
      }
    }
  }
  const done = (height >= 11 && r.next() < 0.25) || height === 15;
  return w.setBlock(x, y + 1, z, B.bamboo(top.thick || !!below2, leaves, done));
}

/** vanilla BambooStalkBlock and BambooSaplingBlock randomTick, given the light above: 1 in 3. */
export function bambooRandomTick(w: World, x: number, y: number, z: number, light: number, r: Rand): void {
  if (light < 9 || w.getBlock(x, y + 1, z) !== B.AIR || r.nextInt(3) !== 0) return;
  const s = B.BAMBOO_STATE[w.getBlock(x, y, z)];
  if (s?.done) return;
  const height = s ? bambooCount(w, x, y, z, -1) + 1 : 0;
  if (height < 16) growBamboo(w, x, y, z, height, r);
}

/** Bone meal grows a bamboo 1 or 2 blocks (vanilla performBonemeal); false when it cannot grow. */
export function fertilizeBamboo(w: World, x: number, y: number, z: number, r: Rand): boolean {
  if (w.getBlock(x, y, z) === B.BAMBOO_SAPLING) return growBamboo(w, x, y, z, 0, r);
  let top = y + bambooCount(w, x, y, z, 1), height = top - y + bambooCount(w, x, y, z, -1) + 1;
  if (height >= 16 || B.BAMBOO_STATE[w.getBlock(x, top, z)]!.done || w.getBlock(x, top + 1, z) !== B.AIR) return false;
  for (let n = 1 + r.nextInt(2); n > 0; n--) {
    if (height >= 16 || B.BAMBOO_STATE[w.getBlock(x, top, z)]!.done || !growBamboo(w, x, top, z, height, r)) break;
    top++; height++;
  }
  return true;
}

export function growColumn(w: World, x: number, y: number, z: number, id: number, r: Rand): boolean {
  if (y + 1 >= MAX_Y || w.getBlock(x, y + 1, z) !== B.AIR) return false;
  let height = 1;
  while (height < 3 && w.getBlock(x, y - height, z) === id) height++;
  if (height >= 3 || r.nextInt(16) !== 0) return false;
  w.setBlock(x, y + 1, z, id);
  // A cactus that grew beside a block breaks off at once and drops (vanilla CactusBlock.randomTick).
  if (!canSurvive(w, x, y + 1, z, id)) w.setBlock(x, y + 1, z, B.AIR);
  return true;
}
