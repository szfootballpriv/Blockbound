import * as B from '../../../blocks';
import type { Horizontal } from '../../../blocks';
import { canReplace } from './replace';

/**
 * Structures are drawn a chunk at a time: every piece is asked to draw all of
 * itself and what falls outside the chunk is dropped. So nothing a piece does
 * may depend on what it finds (but for pillars, which end on the ground), and
 * anything left to chance comes from a hash of the place.
 */
export interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
export const meets = (a: Box, b: Box): boolean => a.x0 <= b.x1 && a.x1 >= b.x0 && a.z0 <= b.z1 && a.z1 >= b.z0 && a.y0 <= b.y1 && a.y1 >= b.y0;
export const holds = (b: Box, x: number, y: number, z: number): boolean => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && z >= b.z0 && z <= b.z1;

/** What a structure leaves behind for the server: chests to fill, spawners, and those who live there. */
export interface StructureChest { type: 'chest'; x: number; y: number; z: number; loot: string; seed: number }
export interface StructureSpawner { type: 'spawner'; x: number; y: number; z: number; mob: string }
/** `loot`: what a cart with a chest carries; `note`: what else is asked of it, by the name of the kind (a villager's trade, a leader). */
export interface StructureMob { type: string; x: number; y: number; z: number; yaw: number; seed: number; loot?: string; note?: string }
export interface Left { blockEntities: (StructureChest | StructureSpawner)[]; mobs: StructureMob[] }

const VOLUME = 128 * 256;
/** One chunk to draw in. */
export class Sheet {
  readonly left: Left = { blockEntities: [], mobs: [] };
  /** Drawing only what goes down to the ground, or all but that. */
  footing = false;
  constructor(readonly out: Uint16Array, readonly cx: number, readonly cz: number) {}
  set(x: number, y: number, z: number, id: number): void {
    x -= this.cx * 16; z -= this.cz * 16;
    if (x >= 0 && z >= 0 && x < 16 && z < 16 && y > 0 && y < 127) this.out[y << 8 | z << 4 | x] = id;
  }
  has(x: number, z: number): boolean { return x >> 4 === this.cx && z >> 4 === this.cz; }
  get(x: number, y: number, z: number): number { const i = y << 8 | (z & 15) << 4 | (x & 15); return i >= 0 && i < VOLUME ? this.out[i] : B.BEDROCK; }
}

/** Ways to face, as seen from the door of a piece. */
export type Way = 'on' | 'back' | 'left' | 'right';
export const STEP: Record<Horizontal, readonly [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const TURN: Record<Way, (f: Horizontal) => Horizontal> = {
  on: (f) => f, back: (f) => B.CLOCKWISE[B.CLOCKWISE[f]], left: (f) => B.COUNTER_CLOCKWISE[f], right: (f) => B.CLOCKWISE[f],
};
export const turned = (f: Horizontal, w: Way): Horizontal => TURN[w](f);

/** Where a piece begins: the middle of its door on the walking level, and the way one goes in. */
export interface Door { x: number; y: number; z: number; facing: Horizontal }
/** A place seen from a door: `a` to the right, `h` up, `d` on. */
export function from(o: Door, a: number, h: number, d: number): [number, number, number] {
  const [fx, fz] = STEP[o.facing];
  return [o.x + fx * d - fz * a, o.y + h, o.z + fz * d + fx * a];
}
export function boxOf(o: Door, a0: number, h0: number, d0: number, a1: number, h1: number, d1: number): Box {
  const [x0, y0, z0] = from(o, a0, h0, d0), [x1, y1, z1] = from(o, a1, h1, d1);
  return { x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1) };
}

/** A block, or what decides on one from its place. */
export type Paint = number | ((x: number, y: number, z: number) => number);

/** Draws in the frame of a door. A paint that gives a number below 0 leaves what is there. */
export class Pen {
  constructor(readonly sheet: Sheet, readonly door: Door) {}

  fill(a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, paint: Paint): void {
    const b = boxOf(this.door, a0, h0, d0, a1, h1, d1), s = this.sheet;
    if (s.footing) return;
    const x0 = Math.max(b.x0, s.cx * 16), x1 = Math.min(b.x1, s.cx * 16 + 15), z0 = Math.max(b.z0, s.cz * 16), z1 = Math.min(b.z1, s.cz * 16 + 15);
    for (let y = Math.max(1, b.y0); y <= Math.min(126, b.y1); y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const id = typeof paint === 'number' ? paint : paint(x, y, z);
      if (id >= 0) s.out[y << 8 | (z & 15) << 4 | (x & 15)] = id;
    }
  }
  /** A paint that goes by the place as seen from the door. */
  local(f: (a: number, h: number, d: number) => number): Paint {
    const { x: ox, y: oy, z: oz, facing } = this.door, [fx, fz] = STEP[facing];
    return (x, y, z) => f((x - ox) * -fz + (z - oz) * fx, y - oy, (x - ox) * fx + (z - oz) * fz);
  }
  put(a: number, h: number, d: number, paint: Paint): void { this.fill(a, h, d, a, h, d, paint); }
  /** From here down to the ground (vanilla fillColumnDown), over a whole area. */
  pillar(a0: number, d0: number, a1: number, d1: number, h: number, paint: Paint): void {
    const b = boxOf(this.door, a0, h, d0, a1, h, d1), s = this.sheet;
    if (!s.footing) return;
    for (let z = Math.max(b.z0, s.cz * 16); z <= Math.min(b.z1, s.cz * 16 + 15); z++) for (let x = Math.max(b.x0, s.cx * 16); x <= Math.min(b.x1, s.cx * 16 + 15); x++)
      for (let y = b.y0; y > 1 && canReplace(s.get(x, y, z)); y--) s.out[y << 8 | (z & 15) << 4 | (x & 15)] = typeof paint === 'number' ? paint : paint(x, y, z);
  }
  /** Stairs of a family with their high side on `way`. */
  stairs(a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, base: string, way: Way, half: 'bottom' | 'top' = 'bottom'): void {
    this.fill(a0, h0, d0, a1, h1, d1, B.shapeBlock({ kind: 'stairs', base, facing: turned(this.door.facing, way), half }));
  }
  /** A chest that opens towards `way`. */
  chest(a: number, h: number, d: number, way: Way, loot: string, seed: number): void {
    const [x, y, z] = from(this.door, a, h, d);
    if (!this.sheet.has(x, z) || this.sheet.footing) return;
    this.sheet.set(x, y, z, B.chestBlock(turned(this.door.facing, way), 'single'));
    this.sheet.left.blockEntities.push({ type: 'chest', x, y, z, loot, seed });
  }
  spawner(a: number, h: number, d: number, mob: string): void {
    const [x, y, z] = from(this.door, a, h, d);
    if (!this.sheet.has(x, z) || this.sheet.footing) return;
    this.sheet.set(x, y, z, B.SPAWNER);
    this.sheet.left.blockEntities.push({ type: 'spawner', x, y, z, mob });
  }
  mob(type: string, a: number, h: number, d: number, seed: number): void {
    const [x, y, z] = from(this.door, a, h, d);
    if (this.sheet.has(x, z) && !this.sheet.footing) this.sheet.left.mobs.push({ type, x: x + 0.5, y, z: z + 0.5, yaw: (seed >>> 8) % 628 / 100, seed });
  }
}
