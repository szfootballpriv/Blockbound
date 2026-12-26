import type { ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';

/**
 * Flying on elytra: the same sums for the player's own page and for the
 * server that checks them (vanilla LivingEntity.updateFallFlyingMovement and
 * FireworkRocketEntity.tick). Speeds are in blocks a tick; a pitch above 0
 * looks up.
 */
export const ELYTRA = 'blockbound:elytra', ROCKET = 'blockbound:firework_rocket';
/** One point of wear a second in the air (vanilla: every other ten ticks). */
export const WEAR_TICKS = 20;
/** The body lies along the air: as high as it is wide, the eyes low in it. */
export const PRONE_HEIGHT = 0.6, PRONE_EYE = 0.4;

export interface Velocity { vx: number; vy: number; vz: number }

/** Will these carry anybody? On their last point they do not open (vanilla nextDamageWillBreak). */
export function carries(worn: Pick<ItemStack, 'item' | 'damage'> | null | undefined): boolean {
  return worn?.item === ELYTRA && (worn.damage ?? 0) < getItem(ELYTRA)!.maxDamage - 1;
}

/** Worn through: they look it, and only membranes mend them. */
export const isSpent = (s: Pick<ItemStack, 'item' | 'damage'>): boolean => s.item === ELYTRA && !carries(s);

/** One tick of gliding. */
export function glide(v: Velocity, yaw: number, pitch: number, gravity: number): void {
  const flat = Math.cos(pitch), lx = -Math.sin(yaw), lz = -Math.cos(yaw), c2 = flat * flat, speed = Math.hypot(v.vx, v.vz), ahead = flat > 1e-6;
  v.vy += gravity * (-1 + c2 * 0.75);
  // Falling turns into going ahead,
  if (v.vy < 0 && ahead) { const lift = v.vy * -0.1 * c2; v.vx += lx * lift; v.vy += lift; v.vz += lz * lift; }
  // and speed, with the nose up, into height.
  if (pitch > 0 && ahead) { const up = speed * Math.sin(pitch) * 0.04; v.vx -= lx * up; v.vy += up * 3.2; v.vz -= lz * up; }
  if (ahead) { v.vx += (lx * speed - v.vx) * 0.1; v.vz += (lz * speed - v.vz) * 0.1; }
  v.vx *= 0.99; v.vy *= 0.98; v.vz *= 0.99;
}

/** One tick of a rocket's push. */
export function boost(v: Velocity, yaw: number, pitch: number): void {
  const c = Math.cos(pitch), lx = -Math.sin(yaw) * c, ly = Math.sin(pitch), lz = -Math.cos(yaw) * c;
  v.vx += lx * 0.1 + (lx * 1.5 - v.vx) * 0.5;
  v.vy += ly * 0.1 + (ly * 1.5 - v.vy) * 0.5;
  v.vz += lz * 0.1 + (lz * 1.5 - v.vz) * 0.5;
}

/**
 * The most a tick of gliding can come to, for speeds no larger than these:
 * `vh` along the ground, `vv` up, `low` the fastest fall. The way they look is
 * known; which way they were going, and how many of the rockets have gone off
 * for them yet, is not.
 */
export function glideLimits(vh: number, vv: number, low: number, pitch: number, gravity: number, rockets: number): { far: number; up: number; low: number } {
  const c = Math.cos(pitch), s = Math.sin(pitch), c2 = c * c;
  for (let i = 0; i < rockets; i++) {
    vh = Math.max(vh, vh * 0.5 + 0.85 * c); vv = Math.max(vv, vv * 0.5 + 0.85 * s); low = Math.min(low, low * 0.5 + 0.85 * s);
  }
  const g = gravity * (-1 + c2 * 0.75), climb = s > 0 ? vh * s * 0.04 : 0, sink = (y: number) => (y < 0 ? y * (1 - 0.1 * c2) : y);
  return { far: (vh + Math.max(0, -(low + g)) * 0.1 * c2 + climb) * 0.99, up: (sink(vv + g) + climb * 3.2) * 0.98, low: sink(low + g) * 0.98 };
}

/** What a flight into a wall costs, by the speed lost to it (vanilla handleFallFlyingCollisions). */
export const crashDamage = (before: number, after: number): number => Math.max(0, (before - after) * 10 - 3);

/** Ticks a rocket burns for (vanilla FireworkRocketEntity: ten for each measure of powder and one more, and a little chance). */
export const burnTime = (flight: number, rand: () => number): number => 10 * (1 + flight) + Math.floor(rand() * 6) + Math.floor(rand() * 7);
