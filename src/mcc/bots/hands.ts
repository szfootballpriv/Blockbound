import type { BotClient } from '../../bot/BotClient';
import { raycast } from '../../interaction/raycast';
import type { MccMatch, Seat } from '../match';

/** Where in the hotbar something is, or -1. */
export const slotWith = (me: BotClient, item: string): number => me.inventory.slots.findIndex((s, i) => i < 9 && s?.item === `blockbound:${item}`);

/** Points just inside a cell on the faces of what is round it: a click there puts a block in the cell. */
const INNER: readonly [number, number, number][] = [
  [0.5, 0, 0.5], [0.5, 0, 0.2], [0.5, 0, 0.8], [0.2, 0, 0.5], [0.8, 0, 0.5],
  ...[0.85, 0.5, 0.2].flatMap((h): [number, number, number][] => [[0, h, 0.5], [1, h, 0.5], [0.5, h, 0], [0.5, h, 1], [0, h, 0.2], [1, h, 0.2], [0, h, 0.8], [1, h, 0.8]]), [0.5, 1, 0.5],
];
/** Look at a place where a click would put a block into this cell. False: there is none to be seen from here. */
export function aimInto(me: BotClient, x: number, y: number, z: number, reach = 4.4): boolean {
  const p = me.physics, ey = me.eyeY, w = me.server.world;
  for (const [fx, fy, fz] of INNER) {
    // A hair beyond the face, so that the ray does go into the block there.
    const tx = x + fx + (fx === 0 ? -0.02 : fx === 1 ? 0.02 : 0), ty = y + fy + (fy === 0 ? -0.02 : fy === 1 ? 0.02 : 0), tz = z + fz + (fz === 0 ? -0.02 : fz === 1 ? 0.02 : 0);
    const dx = tx - p.x, dy = ty - ey, dz = tz - p.z, l = Math.hypot(dx, dy, dz);
    if (l > reach) continue;
    const h = raycast(w, p.x, ey, p.z, dx / l, dy / l, dz / l, reach);
    if (!h || h.x + h.nx !== x || h.y + h.ny !== y || h.z + h.nz !== z) continue;
    me.yaw = Math.atan2(-dx, -dz); me.pitch = Math.atan2(dy, Math.max(1e-3, Math.hypot(dx, dz)));
    return true;
  }
  return false;
}

/** In a race: somebody of its side asked it to wait for them, and they are not here yet. */
export function waits(me: BotClient, m: MccMatch, seat: Seat): boolean {
  const o = m.orderOf(seat);
  if (o?.do !== 'stay' || !me.physics.onGround) return false;
  const s = m.seat(o.with), b = s && m.body(s), p = me.physics;
  if (!b || !s.up || Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) < 3.5) { m.standing.delete(seat); return false; }
  me.yaw = Math.atan2(-(b.x - p.x), -(b.z - p.z));
  return true;
}
