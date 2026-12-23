import type { Mob } from './Mob';

/** How hard it pushes itself on: a third of its flying speed over five (vanilla 0.05 x 5/3), every few ticks. */
export const PUSH = 0.05 * 5 / 3;

export function turn(from: number, to: number, k: number): number {
  const d = to - from;
  return from + Math.atan2(Math.sin(d), Math.cos(d)) * k;
}

/** The front rider's keys (vanilla HappyGhast.tickRidden, getRiddenInput): it goes where they look, up with the jump key, turning to them little by little. */
export function steerHappyGhast(m: Mob): void {
  const r = m.rideInput!;
  m.yaw = m.headYaw = turn(m.yaw, r.yaw, 0.08);
  m.pitch = r.pitch * 0.5;
  let ahead = 0, up = 0;
  if (r.forward) {
    ahead = Math.cos(r.pitch); up = Math.sin(r.pitch);
    if (r.forward < 0) { ahead *= -0.5; up *= -0.5; }
  }
  if (r.jump) up += 0.5;
  const k = 3.9 * 0.05 * PUSH, sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
  m.vx += (-ahead * sin - r.strafe * cos) * k;
  m.vz += (-ahead * cos + r.strafe * sin) * k;
  m.vy += up * k;
  m.forward = m.strafe = m.leap = 0;
  m.jumping = false;
}
