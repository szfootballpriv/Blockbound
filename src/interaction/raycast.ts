import { ST_STATE, bambooShiftX, bambooShiftZ, getBlock } from '../world/blocks';
import { IS_SHAPED, shapeBoxes } from '../world/shapes';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../engine/tiles';

const CELL = [0, 0, 0, 1, 1, 1];
const FLUID_BOX = [0, 0, 0, 1, 8 / 9, 1];

export interface RayHit {
  x: number;
  y: number;
  z: number;
  /** Face of the hit block that was entered (face order of tiles.ts). */
  face: number;
  nx: number;
  ny: number;
  nz: number;
  distance: number;
  block: number;
  /** Where on the block, from its lower west and north edges (0 to 1). */
  at: [number, number, number];
}

export interface BlockReader {
  getBlock(x: number, y: number, z: number): number;
}

/** Ray vs axis-aligned box (slab method). Returns entry distance and axis. */
export function rayBox(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
  minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number,
): { t: number; axis: number } | null {
  let tmin = -Infinity, tmax = Infinity, axis = -1;
  const o = [ox, oy, oz], d = [dx, dy, dz], mn = [minX, minY, minZ], mx = [maxX, maxY, maxZ];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-12) {
      if (o[a] < mn[a] || o[a] > mx[a]) return null;
      continue;
    }
    let t1 = (mn[a] - o[a]) / d[a], t2 = (mx[a] - o[a]) / d[a];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) { tmin = t1; axis = a; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  // From inside the box: the side one looks away from (vanilla VoxelShape.clip, Direction.getApproximateNearest).
  if (tmin < 0) axis = Math.abs(d[1]) >= Math.max(Math.abs(d[0]), Math.abs(d[2])) ? 1 : Math.abs(d[0]) > Math.abs(d[2]) ? 0 : 2;
  return { t: Math.max(0, tmin), axis: axis < 0 ? 1 : axis };
}

/**
 * Voxel traversal (Amanatides & Woo) from an origin along a normalised
 * direction. Each visited block's selection box is tested precisely, so plants
 * with small boxes can be looked past. Liquids are not selectable unless
 * `fluidSources` is set (used for placing lily pads on water).
 */
export function raycast(world: BlockReader, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number, fluidSources = false, held: string | null = null): RayHit | null {
  // vanilla: light is only there for whoever holds some, and with more scaffolding in hand the whole cell of some is aimed at.
  const lights = held === 'blockbound:light', poles = held === 'blockbound:scaffolding';
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - ox : ox - x) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - oy : oy - y) * tDeltaY : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - oz : oz - z) * tDeltaZ : Infinity;
  let t = 0;
  for (let guard = 0; guard < 256 && t <= maxDist; guard++) {
    const id = world.getBlock(x, y, z);
    const def = getBlock(id);
    const fluidHit = fluidSources && def.fluid !== null && def.fluid.level === 0;
    const whole = (lights && ST_STATE[id]?.kind === 'light') || (poles && ST_STATE[id]?.kind === 'scaffolding');
    if (def.selectable || fluidHit || whole) {
      let b = fluidHit ? FLUID_BOX : whole ? CELL : def.selectionBox;
      if (IS_SHAPED[id] && !whole) {
        // The nearest of its parts.
        let near = Infinity;
        const cx = x, cy = y, cz = z;
        for (const f of shapeBoxes(id, (ax, ay, az) => world.getBlock(cx + ax, cy + ay, cz + az), false)) {
          const h = rayBox(ox, oy, oz, dx, dy, dz, x + f[0], y + f[1], z + f[2], x + f[3], y + f[4], z + f[5]);
          if (h && h.t < near) { near = h.t; b = f; }
        }
      }
      const stalk = def.renderType === 'bamboo', sx = stalk ? bambooShiftX(x, z) : 0, sz = stalk ? bambooShiftZ(x, z) : 0;
      const hit = rayBox(ox, oy, oz, dx, dy, dz, x + sx + b[0], y + b[1], z + sz + b[2], x + sx + b[3], y + b[4], z + sz + b[5]);
      if (hit && hit.t <= maxDist) {
        const d = [dx, dy, dz][hit.axis];
        const n = [0, 0, 0];
        n[hit.axis] = d > 0 ? -1 : 1;
        const face = hit.axis === 0 ? (n[0] > 0 ? FACE_EAST : FACE_WEST)
          : hit.axis === 1 ? (n[1] > 0 ? FACE_UP : FACE_DOWN)
            : (n[2] > 0 ? FACE_SOUTH : FACE_NORTH);
        return { x, y, z, face, nx: n[0], ny: n[1], nz: n[2], distance: hit.t, block: id, at: [ox + dx * hit.t - x, oy + dy * hit.t - y, oz + dz * hit.t - z] };
      }
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; }
    else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; }
    else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; }
  }
  return null;
}
