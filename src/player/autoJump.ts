import { JUMP_BOOST_RISE, PLAYER_HEIGHT, PLAYER_WIDTH, SNEAK_HEIGHT, collectCollisions, jumpFactor, type BlockSource, type Box, type PhysicsState } from './physics';

/** How high a jump carries without any effect, as far as this is concerned (vanilla: 1.2 blocks). */
const REACH = 1.2;

/** What of a block somebody can stand on or run against: its highest point, or null where there is nothing. */
function topOf(world: BlockSource, x: number, y: number, z: number): number | null {
  const e = 1e-3, boxes = collectCollisions(world, { minX: x + e, maxX: x + 1 - e, minY: y + e, maxY: y + 1 - e, minZ: z + e, maxZ: z + 1 - e });
  return boxes.length ? Math.max(...boxes.map((b) => b.maxY)) : null;
}
/** Does the box touch the one spanned by these two points? */
const touches = (b: Box, a: readonly number[], c: readonly number[]): boolean =>
  b.minX < Math.max(a[0], c[0]) && b.maxX > Math.min(a[0], c[0]) && b.minY < Math.max(a[1], c[1]) && b.maxY > Math.min(a[1], c[1]) && b.minZ < Math.max(a[2], c[2]) && b.maxZ > Math.min(a[2], c[2]);

/**
 * Should somebody who just walked from (`fx`, `fz`) to where they are jump by
 * themself, because there is a step ahead they could get up (vanilla
 * LocalPlayer.updateAutoJump)? `walk` is the way the keys ask for, `speed` how
 * fast they walk, `leap` the level of Jump Boost.
 */
export function shouldAutoJump(world: BlockSource, p: PhysicsState, fx: number, fz: number, walk: { forward: number; strafe: number }, yaw: number, speed: number, leap = 0): boolean {
  if (!p.onGround || p.crouching || p.flying || p.gliding || (!walk.forward && !walk.strafe) || jumpFactor(world, p) < 1) return false;
  let dx = p.x - fx, dz = p.z - fz, sq = dx * dx + dz * dz;
  const lookX = -Math.sin(yaw), lookZ = -Math.cos(yaw);
  if (sq <= 0.001) {
    // Held up: the way one wants to go counts.
    dx = (lookX * walk.forward + lookZ * walk.strafe) * speed; dz = (lookZ * walk.forward - lookX * walk.strafe) * speed;
    sq = dx * dx + dz * dz;
    if (sq <= 0.001) return false;
  }
  const far = Math.sqrt(sq), ux = dx / far, uz = dz / far;
  if (ux * lookX + uz * lookZ < -0.15) return false; // (not when walking backwards)
  const px = Math.floor(p.x), pz = Math.floor(p.z), head = Math.floor(p.y + (p.crouching ? SNEAK_HEIGHT : PLAYER_HEIGHT));
  if (topOf(world, px, head, pz) !== null || topOf(world, px, head + 1, pz) !== null) return false;
  const high = REACH + leap * JUMP_BOOST_RISE, ahead = Math.max(speed * 7, far), half = PLAYER_WIDTH / 2, w = PLAYER_WIDTH;
  const ex = p.x + dx + ux * ahead, ez = p.z + dz + uz * ahead, y = p.y + 0.51;
  const all = collectCollisions(world, { minX: Math.min(p.x, ex) - w, maxX: Math.max(p.x, ex) + w, minY: p.y, maxY: p.y + PLAYER_HEIGHT, minZ: Math.min(p.z, ez) - w, maxZ: Math.max(p.z, ez) + w });
  // Two lines along the way, one at each shoulder.
  const sx = -uz * half, sz = ux * half;
  const hit = all.find((b) => touches(b, [p.x - sx, y, p.z - sz], [ex - sx, y, ez - sz]) || touches(b, [p.x + sx, y, p.z + sz], [ex + sx, y, ez + sz]));
  if (!hit) return false;
  let top = hit.maxY;
  const bx = Math.floor((hit.minX + hit.maxX) / 2), by = Math.floor((hit.minY + hit.maxY) / 2), bz = Math.floor((hit.minZ + hit.maxZ) / 2);
  for (let n = 1; n < high; n++) {
    const t = topOf(world, bx, by + n, bz);
    if (t !== null) { top = t; if (top - p.y > high) return false; }
    if (n > 1 && topOf(world, px, head + n, pz) !== null) return false;
  }
  return top - p.y > 0.5 && top - p.y <= high;
}
