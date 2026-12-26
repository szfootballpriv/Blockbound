import * as B from '../../blocks';
import { hashInts, Random } from '../random';

/**
 * What stands at fixed places in the End: the ten pillars around the middle,
 * the fountain that leads home, the slab one arrives on, and the gateways.
 * The land is made with it, and the dragon's fight builds it again.
 */
export type Cell = readonly [x: number, y: number, z: number, id: number];

export interface Pillar { x: number; z: number; r: number; height: number; /** Its crystal sits in a cage of iron bars. */ caged: boolean }
export const PILLAR_RING = 42;
/** The pillars of a world (vanilla EndSpikeFeature): always ten in a ring, of ten heights that are dealt out by the seed. */
export function pillarsOf(seed: number): Pillar[] {
  const order = shuffled(10, new Random(hashInts(seed, 0xe5d, 1)));
  return order.map((l, i) => {
    const a = 2 * (-Math.PI + Math.PI / 10 * i);
    return { x: Math.floor(PILLAR_RING * Math.cos(a) + 1e-9), z: Math.floor(PILLAR_RING * Math.sin(a) + 1e-9), r: 2 + Math.floor(l / 3), height: 76 + 3 * l, caged: l === 1 || l === 2 };
  });
}
export function shuffled(n: number, r: { nextInt(n: number): number }): number[] {
  const out = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = r.nextInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const BARS = B.blockIdByName('blockbound:iron_bars');
/** All of a pillar, and the air that belongs to it. */
export function* pillarCells(p: Pillar): Generator<Cell> {
  const d = p.r;
  for (let y = 0; y <= p.height + 10; y++) for (let dz = -d; dz <= d; dz++) for (let dx = -d; dx <= d; dx++) {
    if (y < p.height && dx * dx + dz * dz <= d * d + 1) yield [p.x + dx, y, p.z + dz, B.OBSIDIAN];
    else if (y > 65) yield [p.x + dx, y, p.z + dz, B.AIR];
  }
  if (p.caged) for (let dy = 0; dy <= 3; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.abs(dx) === 2 || Math.abs(dz) === 2 || dy === 3) yield [p.x + dx, p.height + dy, p.z + dz, BARS];
  }
  yield [p.x, p.height, p.z, B.BEDROCK];
  yield [p.x, p.height + 1, p.z, B.FIRE];
}

/** The bowl of bedrock in the middle (vanilla EndPodiumFeature); `y` is the height of its rim. */
export function* fountainCells(y: number, open: boolean): Generator<Cell> {
  for (let dy = -1; dy <= 32; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const far = dx * dx + dz * dz + (dy > 0 ? 0 : dy * dy), inner = far < 6.25;
    if (!inner && far >= 12.25) continue;
    if (dy < 0) yield [dx, y + dy, dz, inner ? B.BEDROCK : B.END_STONE];
    else if (dy > 0) { if (dy <= 6) yield [dx, y + dy, dz, B.AIR]; } else yield [dx, y, dz, !inner ? B.BEDROCK : open ? B.END_PORTAL : B.AIR];
  }
  for (let i = 0; i < 4; i++) yield [0, y + i, 0, B.BEDROCK];
  yield [0, y + 2, -1, B.WALL_TORCHES.south]; yield [0, y + 2, 1, B.WALL_TORCHES.north];
  yield [1, y + 2, 0, B.WALL_TORCHES.west]; yield [-1, y + 2, 0, B.WALL_TORCHES.east];
}

/** Where everyone comes into the End, and the slab that is laid there each time (vanilla EndPlatformFeature). */
export const ARRIVAL = { x: 100, y: 49, z: 0 } as const;
export function* arrivalCells(): Generator<Cell> {
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy < 3; dy++) yield [ARRIVAL.x + dx, ARRIVAL.y + dy, ARRIVAL.z + dz, dy === -1 ? B.OBSIDIAN : B.AIR];
}

/** A gateway: one block of it between two caps of bedrock (vanilla EndGatewayFeature). */
export function* gatewayCells(x: number, y: number, z: number): Generator<Cell> {
  for (let dy = -2; dy <= 2; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const edge = Math.abs(dx) + Math.abs(dz);
    if (dy === 0) yield [x + dx, y, z + dz, edge ? B.AIR : B.END_GATEWAY];
    else if (Math.abs(dy) === 2) yield [x + dx, y + dy, z + dz, edge ? B.AIR : B.BEDROCK];
    else yield [x + dx, y + dy, z + dz, edge === 2 ? B.AIR : B.BEDROCK];
  }
}
/** The twenty places around the middle where a gateway opens for a dragon that was beaten, in the order they do. */
export function gatewaysOf(seed: number): { x: number; y: number; z: number }[] {
  return shuffled(20, new Random(hashInts(seed, 0xe5d, 2))).map((i) => {
    const a = 2 * (-Math.PI + Math.PI / 20 * i);
    return { x: Math.floor(96 * Math.cos(a) + 1e-9), y: 75, z: Math.floor(96 * Math.sin(a) + 1e-9) };
  });
}

/** A small island (vanilla EndIslandFeature): `y` is its flat top. */
export function* isletCells(x: number, y: number, z: number, r: { nextInt(n: number): number }): Generator<Cell> {
  let f = r.nextInt(3) + 4;
  for (let dy = 0; f > 0.5; dy--) {
    for (let dx = Math.floor(-f); dx <= Math.ceil(f); dx++) for (let dz = Math.floor(-f); dz <= Math.ceil(f); dz++) if (dx * dx + dz * dz <= (f + 1) ** 2) yield [x + dx, y + dy, z + dz, B.END_STONE];
    f -= r.nextInt(2) + 0.5;
  }
}
