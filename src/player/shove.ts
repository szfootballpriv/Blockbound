import { DX, DY, DZ } from '../world/signals';
import type { Moving, Shove } from '../world/moving';
import { collectCollisions, slideAlong, type BlockSource, type Box } from './physics';

/** How far something has been pushed in this tick, by axis. */
export interface Shoved { tick: number; by: [number, number, number] | number[] }
/** How far in each half of a push whose end came before its time: each half is a tick of its own, though both are done in one. */
export class CutPushes {
  private tick = -1;
  private sums = new Map<string, Shoved>();
  /** `push` as for a block that goes on by itself; what is left of its way, all of it now. */
  rest(m: Moving, tick: number, push: (m: Moving, from: number, step: number, so: Shoved) => void): void {
    if (this.tick !== tick) { this.tick = tick; this.sums.clear(); }
    for (let p = m.now; p < 1; p += 0.5) {
      const k = `${m.group}:${p}`;
      let so = this.sums.get(k);
      if (!so) this.sums.set(k, so = { tick, by: [0, 0, 0] });
      push(m, p, 0.5, so);
    }
  }
}
/** However many blocks push at once, nothing goes further in a tick than this (vanilla limitPistonMovement). */
const MOST = 0.51;

/** Pushed by a block that a piston moves: as far as there is room, and thrown off by slime (vanilla moveEntityByPiston). */
export function shoveBody(w: BlockSource, b: { x: number; y: number; z: number; vx: number; vy: number; vz: number; onGround?: boolean }, half: number, height: number, s: Shove, so: Shoved): void {
  const d = s.dir, axis = d < 2 ? 1 : d < 4 ? 2 : 0, sign = DX[d] + DY[d] + DZ[d];
  if (s.flung) { if (axis === 0) b.vx = sign; else if (axis === 1) b.vy = sign; else b.vz = sign; }
  if (s.by <= 0) return;
  const sum = Math.max(-MOST, Math.min(MOST, so.by[axis] + sign * s.by)), by = sum - so.by[axis];
  so.by[axis] = sum;
  if (Math.abs(by) <= 1e-5) return;
  const box: Box = { minX: b.x - half, minY: b.y, minZ: b.z - half, maxX: b.x + half, maxY: b.y + height, maxZ: b.z + half }, way: [number, number, number] = [0, 0, 0];
  way[axis] = by;
  const around = { minX: box.minX + Math.min(0, way[0]), minY: box.minY + Math.min(0, way[1]), minZ: box.minZ + Math.min(0, way[2]), maxX: box.maxX + Math.max(0, way[0]), maxY: box.maxY + Math.max(0, way[1]), maxZ: box.maxZ + Math.max(0, way[2]) };
  const [mx, my, mz] = slideAlong(collectCollisions(w, around, []), box, way[0], way[1], way[2]);
  b.x += mx; b.y += my; b.z += mz;
  // What it is pushed against stops it.
  if (mx !== way[0]) b.vx = 0;
  if (mz !== way[2]) b.vz = 0;
  if (my !== way[1]) b.vy = 0;
  if (axis === 1) b.onGround = my !== by && by < 0;
}

/** Pushed by a wall that glides: as far as the blocks leave room (other walls push for themselves), and no velocity of its own is lost by it. */
export function slide(w: BlockSource, b: { x: number; y: number; z: number }, half: number, height: number, dx: number, dy: number, dz: number): void {
  const box: Box = { minX: b.x - half, minY: b.y, minZ: b.z - half, maxX: b.x + half, maxY: b.y + height, maxZ: b.z + half };
  const around = { minX: box.minX + Math.min(0, dx), minY: box.minY + Math.min(0, dy), minZ: box.minZ + Math.min(0, dz), maxX: box.maxX + Math.max(0, dx), maxY: box.maxY + Math.max(0, dy), maxZ: box.maxZ + Math.max(0, dz) };
  const all = w.gliders, was = all?.off;
  if (all) all.off = true;
  const [mx, my, mz] = slideAlong(collectCollisions(w, around, []), box, dx, dy, dz);
  if (all) all.off = was;
  b.x += mx; b.y += my; b.z += mz;
}
