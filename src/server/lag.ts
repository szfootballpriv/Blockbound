import type { World } from '../world/World';
import { clipBlocks } from './arrows';

/** So far back at most. */
export const TRAIL_TICKS = 14;

/**
 * Where everyone was during the last moments. Whoever plays over a
 * network sees others where they were a moment ago, and strikes there: a
 * hit counts if it would have hit at any of those moments.
 */
export class Trails {
  private all = new Map<number, { at: Float64Array; last: number }>();

  /** Once a tick. */
  record(tick: number, who: Iterable<{ id: number; x: number; y: number; z: number }>): void {
    const i = (tick % TRAIL_TICKS) * 4;
    for (const o of who) {
      let t = this.all.get(o.id);
      if (!t) this.all.set(o.id, t = { at: new Float64Array(TRAIL_TICKS * 4).fill(-1), last: 0 });
      t.at[i] = tick; t.at[i + 1] = o.x; t.at[i + 2] = o.y; t.at[i + 3] = o.z;
      t.last = tick;
    }
    if (tick % 100 === 0) for (const [id, t] of this.all) if (tick - t.last > TRAIL_TICKS) this.all.delete(id);
  }

  /** Where it was `ago` ticks back, if that is known. */
  at(id: number, now: number, ago: number): { x: number; y: number; z: number } | null {
    const t = this.all.get(id), k = Math.min(Math.round(ago), TRAIL_TICKS - 1), i = ((now - k + TRAIL_TICKS * 2) % TRAIL_TICKS) * 4;
    return t && k > 0 && t.at[i] === now - k ? { x: t.at[i + 1], y: t.at[i + 2], z: t.at[i + 3] } : null;
  }

  /** The places of the last `ticks` ticks, latest first. */
  *past(id: number, now: number, ticks: number): Generator<{ x: number; y: number; z: number }> {
    const t = this.all.get(id);
    if (!t) return;
    for (let k = 0; k <= Math.min(ticks, TRAIL_TICKS - 1); k++) {
      const i = ((now - k + TRAIL_TICKS * 2) % TRAIL_TICKS) * 4;
      if (t.at[i] === now - k) yield { x: t.at[i + 1], y: t.at[i + 2], z: t.at[i + 3] };
    }
  }
}

/**
 * Can the eye see some side of a block? Rays to spots just off each side
 * that faces it, stopped by whatever has a collision box. Generous: it only
 * has to refuse what is done through walls.
 */
export function canTouch(world: World, ex: number, ey: number, ez: number, x: number, y: number, z: number): boolean {
  const off = 0.03, spots = [0.5, 0.06, 0.94];
  const sides: [number, number][] = []; // axis, side
  const eye = [ex, ey, ez], b = [x, y, z];
  for (let a = 0; a < 3; a++) { if (eye[a] > b[a] + 1) sides.push([a, 1 + off]); else if (eye[a] < b[a]) sides.push([a, -off]); }
  if (!sides.length) return true; // the eye is in it
  for (const [a, d] of sides) for (const u of spots) for (const v of spots) {
    const q = [x, y, z];
    q[a] += d; q[(a + 1) % 3] += u; q[(a + 2) % 3] += v;
    if (!clipBlocks(world, ex, ey, ez, q[0] - ex, q[1] - ey, q[2] - ez)) return true;
  }
  // Blocks that do not fill their space (a slab, a flower) are seen inside it.
  for (const u of spots) if (!clipBlocks(world, ex, ey, ez, x + 0.5 - ex, y + u - ey, z + 0.5 - ez)) return true;
  // Someone whose eyes are in a block (sand fell on them) has to dig themselves out.
  const c = clipBlocks(world, ex, ey, ez, x + 0.5 - ex, y + 0.5 - ey, z + 0.5 - ez);
  return !!c && ((c.bx === x && c.by === y && c.bz === z) || c.t < 1e-6);
}
