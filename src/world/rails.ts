/**
 * Where rails lead: the ends of each shape, and the place of a cart on them
 * (vanilla AbstractMinecart.exits, getPos and getPosOffs). The server moves
 * carts by it, and the client lays them on the track by it.
 */
import { BLOCK_COUNT, RS_STATE, type RsOf } from './blocks';
import type { RailKind, RailShape } from './redstoneBlocks';

type End = readonly [x: number, y: number, z: number];
const N: End = [0, 0, -1], S: End = [0, 0, 1], W: End = [-1, 0, 0], E: End = [1, 0, 0];
const low = ([x, , z]: End): End => [x, -1, z];
/** The two ends of a rail: which neighbour each leads to, and whether that lies a block lower. */
export const ENDS: Record<RailShape, readonly [End, End]> = {
  north_south: [N, S], east_west: [W, E],
  ascending_east: [low(W), E], ascending_west: [W, low(E)], ascending_north: [N, low(S)], ascending_south: [low(N), S],
  south_east: [S, E], south_west: [S, W], north_west: [N, W], north_east: [N, E],
};
export const climbs = (s: RailShape): boolean => s.startsWith('ascending');

/** 1 for every rail; what kind it is, its shape, and whether it is on. */
export const IS_RAIL = new Uint8Array(BLOCK_COUNT);
for (let id = 0; id < BLOCK_COUNT; id++) if (RS_STATE[id]?.kind === 'rail') IS_RAIL[id] = 1;
export const railOf = (id: number): { rail: RailKind; shape: RailShape; powered: boolean } | null => (IS_RAIL[id] ? RS_STATE[id] as RsOf<'rail'> : null);

interface Blocks { getBlockOr(x: number, y: number, z: number, or: number): number }

/** The rail a cart at (x, y, z) is on: the cell it is in, or the one right below. */
export function railCell(w: Blocks, x: number, y: number, z: number): [number, number, number] {
  const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
  return [bx, IS_RAIL[w.getBlockOr(bx, by - 1, bz, 0)] ? by - 1 : by, bz];
}

/** The nearest place on the track to a cart at (x, y, z), or null when there is no rail. */
export function onTrack(w: Blocks, x: number, y: number, z: number): { x: number; y: number; z: number } | null {
  const [bx, by, bz] = railCell(w, x, y, z), r = railOf(w.getBlockOr(bx, by, bz, 0));
  if (!r) return null;
  const [a, b] = ENDS[r.shape];
  const x0 = bx + 0.5 + a[0] * 0.5, y0 = by + 0.0625 + a[1] * 0.5, z0 = bz + 0.5 + a[2] * 0.5;
  const dx = (b[0] - a[0]) * 0.5, dy = b[1] - a[1], dz = (b[2] - a[2]) * 0.5;
  const t = dx === 0 ? z - bz : dz === 0 ? x - bx : ((x - x0) * dx + (z - z0) * dz) * 2;
  return { x: x0 + dx * t, y: y0 + dy * t + (dy < 0 ? 1 : dy > 0 ? 0.5 : 0), z: z0 + dz * t };
}

/** As onTrack, for a point `far` along the track from there (either way): what tells how a cart lies. */
export function alongTrack(w: Blocks, x: number, y: number, z: number, far: number): { x: number; y: number; z: number } | null {
  const [bx, by, bz] = railCell(w, x, y, z), r = railOf(w.getBlockOr(bx, by, bz, 0));
  if (!r) return null;
  const [a, b] = ENDS[r.shape], dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
  const px = x + dx / len * far, pz = z + dz / len * far;
  let py = by + (climbs(r.shape) ? 1 : 0);
  if (a[1] && Math.floor(px) - bx === a[0] && Math.floor(pz) - bz === a[2]) py += a[1];
  else if (b[1] && Math.floor(px) - bx === b[0] && Math.floor(pz) - bz === b[2]) py += b[1];
  return onTrack(w, px, py, pz);
}
