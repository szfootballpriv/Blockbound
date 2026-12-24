import type { CubeDef, Face, PartDef, RGB } from '../model';
import { hash3 } from '../animals';

/**
 * What the wildlife's models share: legs of an upper and a lower part and a
 * foot. How they move is worked out from where the foot is to stand (see
 * pose.ts), so feet do not slide, knees bend when the body sinks and a leg
 * reaches up a step it stands on.
 */
export interface LegSpec {
  /** The hip or shoulder, for the right side (x > 0); its height is the length of the whole leg. */
  x: number;
  z: number;
  /** Length, width and depth of the parts, in pixels. */
  upper: [number, number, number];
  lower: [number, number, number];
  foot: [number, number, number];
  /** How far the thigh or shoulder reaches up beside the body. */
  over: number;
  /** How far the foot sticks out ahead of the ankle's middle. */
  toe: number;
  /** Which way the joint in the middle points: 1 ahead, -1 back. */
  bend: 1 | -1;
}
export interface Rig { front: LegSpec; back: LegSpec }

export const hipHeight = (l: LegSpec): number => l.upper[0] + l.lower[0] + l.foot[0];

/** The three parts of one leg: `name`, `name`2 and `name`3. */
export function leg(name: string, l: LegSpec, side: 1 | -1): PartDef[] {
  const x = l.x * side, y = hipHeight(l), y2 = y - l.upper[0], y3 = y2 - l.lower[0];
  const box = (w: number, y0: number, h: number, z0: number, d: number): CubeDef => ({ from: [x - w / 2, y0, z0], size: [w, h, d] });
  return [
    { name, pivot: [x, y, l.z], cubes: [box(l.upper[1], y2 - 0.5, l.upper[0] + l.over + 0.5, l.z - l.upper[2] / 2, l.upper[2])] },
    { name: `${name}2`, parent: name, pivot: [x, y2, l.z], cubes: [box(l.lower[1], y3, l.lower[0] + 1, l.z - l.lower[2] / 2, l.lower[2])] },
    { name: `${name}3`, parent: `${name}2`, pivot: [x, y3, l.z], cubes: [box(l.foot[1], 0, l.foot[0], l.z - l.foot[2] / 2 - l.toe, l.foot[2])] },
  ];
}
export const legs = (r: Rig): PartDef[] => [...leg('legFR', r.front, 1), ...leg('legFL', r.front, -1), ...leg('legBR', r.back, 1), ...leg('legBL', r.back, -1)];

// --- Paint -------------------------------------------------------------------------------------

export type P3 = [number, number, number];
/** Coordinates that run on round a body without a break: along it, and up its side and over its back. */
export function around(face: Face, p: P3, top: number, half: number): [number, number] {
  if (face === 'top') return [p[2], top + half - Math.abs(p[0])];
  if (face === 'front' || face === 'back') return [p[0] + (face === 'back' ? 40 : 90), p[1]];
  return [p[2], p[1]];
}
/** Which side of the animal a texel is on, so the two sides are not mirror images. */
export const side = (p: P3): number => (p[0] > 0 ? 1 : 0);

/**
 * Spots: one to a cell of `size` pixels, here and there skewed. Returns how
 * far a point is from the middle of the nearest, and that spot's own number.
 */
export function spots(a: number, b: number, size: number, seed: number): { d: number; n: number } {
  const ca = Math.floor(a / size), cb = Math.floor(b / size);
  let d = Infinity, n = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const x = (ca + i + 0.5 + (hash3(ca + i, cb + j, 1, seed) - 0.5) * 0.7) * size, y = (cb + j + 0.5 + (hash3(ca + i, cb + j, 2, seed) - 0.5) * 0.7) * size;
    const e = Math.hypot(a - x, (b - y) * 1.1);
    if (e < d) { d = e; n = hash3(ca + i, cb + j, 3, seed); }
  }
  return { d, n };
}
export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
export const rgb = (hex: number): RGB => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
