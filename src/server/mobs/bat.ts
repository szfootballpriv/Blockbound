import type { Mob } from './Mob';
import type { MobEnv } from './goals';
import { AIR, IS_OPAQUE, IS_SOLID } from '../../world/blocks';

/**
 * The bat (vanilla Bat): it flits about caves with no path in mind, always
 * towards some spot a few blocks off, and hangs upside down from the ceiling
 * until somebody comes within 4 blocks.
 */

/** A ceiling it can hang from (vanilla isRedstoneConductor). */
const holds = (env: MobEnv, m: Mob): boolean => {
  const id = env.world.getBlockOr(Math.floor(m.x), Math.floor(m.y) + 1, Math.floor(m.z), AIR);
  return IS_SOLID[id] === 1 && IS_OPAQUE[id] === 1;
};

/** Hang from the block above the cell it is in. */
export function hang(m: Mob): void {
  m.vx = m.vy = m.vz = 0;
  m.y = Math.floor(m.y) + 1 - m.height;
  m.fallDistance = 0;
}

/** One tick of a bat's mind (vanilla Bat.customServerAiStep). */
export function tickBat(m: Mob, env: MobEnv): void {
  const r = (n: number) => Math.floor(env.rand() * n);
  if (m.sleeping) {
    m.forward = 0;
    let near = false;
    for (const p of env.players()) if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2 < 16) near = true;
    if (!holds(env, m) || near) { m.sleeping = false; if (near) env.sound(m, 'entity.bat.takeoff', 0.3, 0.9 + Math.random() * 0.2); }
    else if (r(200) === 0) m.headYaw = env.rand() * Math.PI * 2;
    return;
  }
  const cell = (t: { x: number; y: number; z: number }) => (t.x + 0.5 - m.x) ** 2 + (t.y + 0.5 - m.y) ** 2 + (t.z + 0.5 - m.z) ** 2;
  if (m.flitTo && (env.world.getBlockOr(m.flitTo.x, m.flitTo.y, m.flitTo.z, 1) !== AIR || m.flitTo.y <= env.world.minY)) m.flitTo = null;
  if (!m.flitTo || r(30) === 0 || cell(m.flitTo) < 4) {
    m.flitTo = { x: Math.floor(m.x + r(7) - r(7)), y: Math.floor(m.y + r(6) - 2), z: Math.floor(m.z + r(7) - r(7)) };
  }
  const t = m.flitTo;
  m.vx += (Math.sign(t.x + 0.5 - m.x) * 0.5 - m.vx) * 0.1;
  m.vy += (Math.sign(t.y + 0.1 - m.y) * 0.7 - m.vy) * 0.1;
  m.vz += (Math.sign(t.z + 0.5 - m.z) * 0.5 - m.vz) * 0.1;
  m.yaw = Math.atan2(-m.vx, -m.vz);
  m.forward = 0.5;
  if (r(100) === 0 && holds(env, m)) { m.sleeping = true; m.flitTo = null; }
}
