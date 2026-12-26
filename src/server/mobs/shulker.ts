import { AIR, COLLISION } from '../../world/blocks';
import { MAX_Y } from '../../world/constants';
import { sturdyAt } from '../../world/rules';
import type { MobPlayer } from './goals';
import type { MobManager, MobDamage } from './manager';
import type { Mob } from './Mob';
export * from './shell';

/**
 * Shulkers and what they shoot (vanilla Shulker and ShulkerBullet): a box
 * that holds on to a block, opens to look and to shoot, is hard as iron
 * while it is shut, and is somewhere else when it has had enough. Its shots
 * go along the axes, turning as they go, and lift whoever they strike.
 */
/** Down, up, north, south, west, east: the block it holds on to is that way. */
export const FACES: readonly (readonly [number, number, number])[] = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
/** How far a lid is open to look out, and to shoot, in hundredths. */
const LOOKS = 30, SHOOTS = 100;
function open(m: Mob, env: MobManager, peek: number): void {
  const s = m.shell!;
  if (s.peek === peek) return;
  if (!peek) env.sound(m, 'entity.shulker.close', 1, 1);
  else if (!s.peek) env.sound(m, 'entity.shulker.open', 1, 1);
  s.peek = peek;
  m.extraVersion++;
}

/** Can one hold on here, by this side? */
function holds(env: MobManager, x: number, y: number, z: number, face: number): boolean {
  const w = env.world, [dx, dy, dz] = FACES[face], id = w.getBlockOr(x, y, z, 1);
  if (id !== AIR && !Number.isNaN(COLLISION[id * 6])) return false;
  const out = w.getBlockOr(x - dx, y - dy, z - dz, 1);
  return Number.isNaN(COLLISION[out * 6]) && sturdyAt(w.getBlockOr(x + dx, y + dy, z + dz, AIR), face ^ 1);
}
/** A side by which it can hold on there, or -1. */
export function hold(env: MobManager, x: number, y: number, z: number): number {
  for (let f = 0; f < 6; f++) if (holds(env, x, y, z, f)) return f;
  return -1;
}

/** Off to somewhere within eight blocks (vanilla teleportSomewhere). */
export function jumpAway(m: Mob, env: MobManager): boolean {
  if (m.noAi || !m.alive) return false;
  const x0 = Math.floor(m.x), y0 = Math.floor(m.y), z0 = Math.floor(m.z), r = () => Math.floor(env.rand() * 17) - 8;
  for (let i = 0; i < 5; i++) {
    const x = x0 + r(), y = y0 + r(), z = z0 + r();
    if (y <= env.world.minY || y >= MAX_Y || !env.world.isLoadedAt(x, z) || env.world.getBlock(x, y, z) !== AIR) continue;
    if ([...env.mobsNear(x + 0.5, y, z + 0.5, 1, 1, 1)].some((o) => o !== m && o.type === 'shulker')) continue;
    const face = hold(env, x, y, z);
    if (face < 0) continue;
    const from = { x: m.x, y: m.y, z: m.z };
    m.dismount();
    m.x = x + 0.5; m.y = y; m.z = z + 0.5;
    m.shell!.face = face; m.shell!.peek = 0; m.shell!.look = 0;
    m.target = null;
    m.extraVersion++;
    env.blinked(m, from);
    env.sound(m, 'entity.shulker.teleport', 1, 1);
    return true;
  }
  return false;
}

/** One tick, in the place of walking about. */
export function tickShulker(m: Mob, env: MobManager): void {
  const s = m.shell!, r = (n: number) => Math.floor(env.rand() * n);
  m.vx = m.vy = m.vz = 0; m.fallDistance = 0;
  if (m.vehicle || m.noAi) return;
  const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
  m.x = x + 0.5; m.y = y; m.z = z + 0.5; m.yaw = 0; m.onGround = true;
  if (!holds(env, x, y, z, s.face) && env.world.isLoadedAt(x, z)) {
    const f = hold(env, x, y, z);
    if (f >= 0) { s.face = f; m.extraVersion++; } else jumpAway(m, env);
  }
  const peace = env.difficulty() === 'peaceful';
  let p = m.target ? env.player(m.target) : null;
  if (p && (!p.attackable || peace)) p = m.target = null;
  // Whoever hurt it, or a player it sees within sixteen blocks.
  if (!p && !peace) {
    const by = m.lastHurtBy !== null && m.age - m.lastHurtByTime < 100 ? env.player(m.lastHurtBy) : null;
    if (by?.attackable && by.mob?.type !== 'shulker') p = by;
    else if (m.age % 10 === 0) {
      let near = m.followRange ** 2;
      for (const q of env.players()) { const d = (q.x - m.x) ** 2 + (q.y - m.y) ** 2 + (q.z - m.z) ** 2; if (q.attackable && d < near * (q.visible ?? 1) ** 2 && env.canSee(m, q.x, q.eyeY, q.z)) { near = d; p = q; } }
    }
    if (p) { m.target = p.id; m.targetSince = m.age; s.wait = 20; open(m, env, SHOOTS); }
  }
  if (p) {
    s.look = 0;
    open(m, env, SHOOTS);
    turnTo(m, p);
    s.wait--;
    if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2 >= 400) { m.target = null; open(m, env, 0); return; }
    if (s.wait > 0) return;
    s.wait = 20 + r(10) * 10;
    env.homes(m, p);
    env.sound(m, 'entity.shulker.shoot', 2, (env.rand() - env.rand()) * 0.2 + 1);
    return;
  }
  // Nobody about: now and then it looks out.
  if (s.look > 0) { if (--s.look === 0) open(m, env, 0); } else if (s.peek && m.target === null) open(m, env, 0);
  else if (r(40) === 0) { s.look = 20 * (1 + r(3)); open(m, env, LOOKS); }
  if (r(50) === 0) m.headYaw = env.rand() * Math.PI * 2;
}
function turnTo(m: Mob, p: MobPlayer): void {
  const dx = p.x - m.x, dz = p.z - m.z, dy = p.eyeY - m.y - 0.5;
  m.headYaw = Math.atan2(-dx, -dz);
  m.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

/** It was hurt, and lives: half gone, it may be off; one struck by a shot of its own kind may leave another behind. */
export function shulkerHurt(m: Mob, env: MobManager, src: MobDamage): void {
  if (m.health < m.maxHealth * 0.5 && Math.floor(env.rand() * 4) === 0) { jumpAway(m, env); return; }
  if (!src.bullet || !m.shell!.peek) return;
  const at = { x: m.x, y: m.y, z: m.z };
  if (!jumpAway(m, env)) return;
  let n = 0;
  for (const o of env.mobsNear(at.x, at.y, at.z, 8.5, 8.5, 8.5)) if (o.type === 'shulker') n++;
  if (env.rand() < (n - 1) / 5) return;
  const c = env.spawn('shulker', at.x, at.y, at.z, 0);
  c.persistent = m.persistent;
}

// --- What it shoots ------------------------------------------------------------------------------
const SPEED = 0.15;
export function aimBullet(m: Mob, env: MobManager, axis: number | null): void {
  const b = m.bullet!, p = env.player(b.target), w = env.world;
  const up = p ? (p.height ?? 1.8) / 2 : 0.5, tx = Math.floor(p ? p.x : m.x), ty = p ? p.y + up : Math.floor(m.y) - 1 + up, tz = Math.floor(p ? p.z : m.z);
  let gx = tx + 0.5, gy = ty, gz = tz + 0.5, dir = -1;
  if ((tx + 0.5 - m.x) ** 2 + (Math.floor(ty) + 0.5 - m.y) ** 2 + (tz + 0.5 - m.z) ** 2 >= 4) {
    const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z), ways: number[] = [], t = [tx, Math.floor(ty), tz], at = [x, y, z];
    const free = (f: number) => { const [dx, dy, dz] = FACES[f]; return w.getBlockOr(x + dx, y + dy, z + dz, 1) === AIR; };
    for (const [i, less, more] of [[0, 4, 5], [1, 0, 1], [2, 2, 3]] as const) if (axis !== i) { if (at[i] < t[i] && free(more)) ways.push(more); else if (at[i] > t[i] && free(less)) ways.push(less); }
    dir = Math.floor(env.rand() * 6);
    if (ways.length) dir = ways[Math.floor(env.rand() * ways.length)];
    else for (let i = 5; !free(dir) && i > 0; i--) dir = Math.floor(env.rand() * 6);
    gx = m.x + FACES[dir][0]; gy = m.y + FACES[dir][1]; gz = m.z + FACES[dir][2];
  }
  b.dir = dir;
  const dx = gx - m.x, dy = gy - m.y, dz = gz - m.z, l = Math.hypot(dx, dy, dz);
  b.dx = l ? dx / l * SPEED : 0; b.dy = l ? dy / l * SPEED : 0; b.dz = l ? dz / l * SPEED : 0;
  b.steps = 10 + Math.floor(env.rand() * 5) * 10;
}
const AXIS = [1, 1, 2, 2, 0, 0];

export function tickBullet(m: Mob, env: MobManager): void {
  const b = m.bullet!, w = env.world, p = env.player(b.target);
  if (env.difficulty() === 'peaceful' || !w.isLoadedAt(m.x, m.z) || m.y < w.minY - 32 || m.age > 2400) { env.remove(m); return; }
  if (!p || !p.attackable) m.vy -= 0.04;
  else {
    b.dx = Math.max(-1, Math.min(1, b.dx * 1.025)); b.dy = Math.max(-1, Math.min(1, b.dy * 1.025)); b.dz = Math.max(-1, Math.min(1, b.dz * 1.025));
    m.vx += (b.dx - m.vx) * 0.2; m.vy += (b.dy - m.vy) * 0.2; m.vz += (b.dz - m.vz) * 0.2;
  }
  if (env.strikes(m, b)) return;
  m.x += m.vx; m.y += m.vy; m.z += m.vz;
  m.yaw = m.headYaw = Math.atan2(-m.vx, -m.vz); m.pitch = Math.atan2(m.vy, Math.hypot(m.vx, m.vz));
  if (!p?.attackable) return;
  const axis = b.dir < 0 ? null : AXIS[b.dir];
  if (b.steps > 0 && --b.steps === 0) { aimBullet(m, env, axis); return; }
  if (b.dir < 0) return;
  const [dx, dy, dz] = FACES[b.dir], x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z), ahead = w.getBlockOr(x + dx, y + dy, z + dz, AIR);
  if (ahead !== AIR && !Number.isNaN(COLLISION[ahead * 6]) && COLLISION[ahead * 6 + 4] === 1) aimBullet(m, env, axis);
  else if ([x === Math.floor(p.x), y === Math.floor(p.y), z === Math.floor(p.z)][axis!]) aimBullet(m, env, axis);
}
