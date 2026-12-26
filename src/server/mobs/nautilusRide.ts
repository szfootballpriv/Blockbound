import type { Mob } from './Mob';
import { turn } from './ghastRide';

/** Ticks until it can dash again (vanilla AbstractNautilus.DASH_COOLDOWN_TICKS). */
export const NAUTILUS_REST = 40;

/** The front rider's keys on a nautilus (vanilla AbstractNautilus.getRiddenInput, getRiddenSpeed and executeRidersJump): it swims where they look, and a charged jump is a dash that way. */
export function steerNautilus(m: Mob): void {
  const r = m.rideInput!, own = m.moveSpeed * 10; // (its speed as Java counts it: 1)
  m.yaw = m.headYaw = turn(m.yaw, r.yaw, 0.5);
  m.pitch += (-r.pitch * 0.5 - m.pitch) * 0.5;
  let ahead = 0, up = 0;
  if (r.forward) {
    const back = r.forward < 0 ? -0.5 : 1;
    ahead = Math.cos(r.pitch) * back; up = Math.sin(r.pitch) * back;
  }
  m.speed = (m.inWater ? 0.0325 : 0.02) * own;
  m.forward = ahead; m.strafe = r.strafe;
  m.rise = m.inWater ? up : 0;
  m.jumping = false;
  if (m.leap > 0 && m.dashWait === 0) {
    const f = (m.inWater ? 1.2 : 0.5) * m.leap * own, flat = Math.cos(r.pitch);
    m.vx -= Math.sin(r.yaw) * flat * f;
    m.vy += Math.sin(r.pitch) * f;
    m.vz -= Math.cos(r.yaw) * flat * f;
    m.onGround = false;
    m.dashWait = NAUTILUS_REST;
    m.leapt = 'dash';
    m.extraVersion++;
  }
  m.leap = 0;
}
