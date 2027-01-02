import { MIN_Y } from '../world/constants';
import type { World } from '../world/World';
import { FLUID_KIND, FLUID_WATER } from '../world/blocks';
import { rayBox } from '../interaction/raycast';
import { getItem } from '../inventory/items';
import { cleanRocket, type Rocket } from '../inventory/endItems';
import type { EntityState } from '../game/protocol';
import { clipBlocks, type ArrowTarget } from './arrows';
import type { Seeking } from './eyes';

/**
 * Thrown items (vanilla ThrowableItemProjectile: eggs): a 0.25 x 0.25
 * projectile that flies with drag 0.99 (0.8 in water) and gravity 0.03,
 * and breaks on the first entity or block it meets. What happens then is
 * up to the host (an egg may hatch chicks).
 */

export type Fireball = 'big' | 'small' | 'wind' | 'dragon' | 'skull' | 'blue';
export interface SavedThrown {
  kind: 'thrown';
  item: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  fireball?: Fireball;
  rocket?: Omit<Flying, 'rider'>;
  eye?: Seeking;
}

export interface ThrownHost {
  /** A tick of a firework rocket (see fireworks.ts). */
  rocket?(t: Thrown): void;
  /** A tick of an eye of ender (see eyes.ts). */
  eye?(t: Thrown): void;
  /** Mobs and players near the flight (see ArrowHost.targets). */
  targets(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, owner?: number | string | null): Iterable<ArrowTarget>;
  /** It struck an entity (vanilla onHitEntity: a zero-damage hit that still knocks back). */
  hitEntity(t: Thrown, target: ArrowTarget): void;
  /** It struck a block, on the side (nx, ny, nz). */
  hitBlock?(t: Thrown, x: number, y: number, z: number, nx: number, ny: number, nz: number): void;
  /** Charges of wind that are under way: whatever else is thrown breaks on them in mid-air, so that a pearl brings its thrower there (vanilla: they can be picked, #redirectable_projectile). */
  winds?(): Iterable<Thrown>;
  /** Does it bounce off (a breeze)? */
  bounces?(t: Thrown, target: ArrowTarget): boolean;
  /** It broke, against an entity or a block (vanilla onHit). */
  broke(t: Thrown): void;
}

/** Half as wide as a charge of wind is. */
const WIND_HALF = 0.15625;
/** How large a ball of wind is drawn (`bob` in what clients are told): no other size is this one. */
export const WIND_SIZE = 1.1;
/** And a ball of a dragon's breath. */
export const DRAGON_SIZE = 2;
/** And a skull a wither shot. */
export const SKULL_SIZE = 1.25;
/** And an eye of ender on its way. */
export const EYE_SIZE = 1.04;

/** How a rocket is drawn (`bob`): on its way up, shot straight, or not at all while it pushes somebody. */
export const ROCKET_SIZE = 1.01, ROCKET_SHOT = 1.02, ROCKET_WORN = 1.03;
export const isRocket = (bob: number): boolean => bob === ROCKET_SIZE || bob === ROCKET_SHOT || bob === ROCKET_WORN;
export interface Flying { life: number; until: number; of: Rocket; straight?: true; rider?: string }

export class Thrown {
  /** Ticks until a portal takes it (again). */
  portalWait = 0;
  gripped = 0;
  readonly kind = 'thrown' as const;
  x: number; y: number; z: number;
  vx = 0; vy = 0; vz = 0;
  /** Ticks since it was thrown; the thrower cannot be hit until it has flown clear. */
  age = 0;
  removed = false;
  /** The entity it broke on, if any. */
  struck: ArrowTarget | null = null;
  owner: number | string | null = null;
  /** A ghast's fireball or a blaze's: it flies straight on, faster and faster, and burns (vanilla AbstractHurtingProjectile); a charge of wind flies as fast as it was thrown. */
  fireball: Fireball | null = null;
  /** How hard a charge of wind bursts: a player's own, or a breeze's (wider, and less hard). */
  strong = false;
  /** A firework rocket: so old, going off when it is `until`, with its powder and stars. `rider`: whom it pushes; `straight`: shot from a crossbow. */
  rocket: Flying | null = null;
  /** An eye of ender: where it is going. */
  eye: Seeking | null = null;
  /** Where it was before its last tick of flight. */
  lastX: number; lastY: number; lastZ: number;
  /** Position last sent to clients. */
  sentX = NaN; sentY = NaN; sentZ = NaN;
  /** Never changes in flight (kept for the shared entity sync). */
  stackChanged = false;

  constructor(readonly id: number, readonly item: string, x: number, y: number, z: number) {
    this.x = this.lastX = x; this.y = this.lastY = y; this.z = this.lastZ = z;
  }

  /** Launch like vanilla Projectile.shootFromRotation (speed 1.5, inaccuracy 1 for a player's throw). */
  shoot(dx: number, dy: number, dz: number, speed: number, inaccuracy: number, rand: () => number): void {
    const l = Math.hypot(dx, dy, dz) || 1;
    const tri = () => (rand() - rand()) * 0.0172275 * inaccuracy;
    const x = dx / l + tri(), y = dy / l + tri(), z = dz / l + tri();
    const m = Math.hypot(x, y, z) || 1;
    this.vx = x / m * speed; this.vy = y / m * speed; this.vz = z / m * speed;
  }

  state(): EntityState {
    return { id: this.id, kind: 'thrown', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, stack: { item: this.item, count: 1 }, bob: this.rocket ? (this.rocket.rider ? ROCKET_WORN : this.rocket.straight ? ROCKET_SHOT : ROCKET_SIZE) : this.eye ? EYE_SIZE : this.fireball === 'big' ? 3 : this.fireball === 'dragon' ? DRAGON_SIZE : this.fireball === 'wind' ? WIND_SIZE : this.fireball === 'skull' || this.fireball === 'blue' ? SKULL_SIZE : this.fireball ? 0.75 : 0 };
  }

  save(): SavedThrown {
    return { kind: 'thrown', item: this.item, x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, ...(this.eye ? { eye: { ...this.eye } } : {}), ...(this.fireball ? { fireball: this.fireball } : {}), ...(this.rocket ? { rocket: { life: this.rocket.life, until: this.rocket.until, of: this.rocket.of, ...(this.rocket.straight ? { straight: true as const } : {}) } } : {}) };
  }

  static load(id: number, s: SavedThrown): Thrown | null {
    if (typeof s.item !== 'string' || ![s.x, s.y, s.z, s.vx, s.vy, s.vz].every(Number.isFinite)) return null;
    const t = new Thrown(id, s.item, s.x, s.y, s.z);
    t.vx = s.vx; t.vy = s.vy; t.vz = s.vz;
    t.age = 100;
    const of = s.rocket && cleanRocket(s.rocket.of);
    if (of) t.rocket = { life: Math.max(0, s.rocket!.life | 0), until: Math.max(0, Math.min(60, s.rocket!.until | 0)), of, ...(s.rocket!.straight ? { straight: true as const } : {}) };
    const e = s.eye;
    if (e && [e.x, e.y, e.z, e.life].every(Number.isFinite)) t.eye = { x: e.x, y: e.y, z: e.z, life: e.life, whole: !!e.whole };
    if (s.fireball === 'big' || s.fireball === 'small' || s.fireball === 'wind' || s.fireball === 'dragon' || s.fireball === 'skull' || s.fireball === 'blue') t.fireball = s.fireball;
    return t;
  }
}

/** Vanilla ThrowableProjectile.tick. */
export function tickThrown(t: Thrown, world: World, host: ThrownHost, gate = Infinity): void {
  t.age++;
  t.lastX = t.x; t.lastY = t.y; t.lastZ = t.z;
  if (t.rocket) { host.rocket?.(t); return; }
  if (t.eye) { host.eye?.(t); return; }
  if (t.fireball && t.fireball !== 'wind') {
    // vanilla AbstractHurtingProjectile.applyInertia: pushed on by a tenth of a block a tick, slowed by a twentieth.
    const v = Math.hypot(t.vx, t.vy, t.vz), wet = FLUID_KIND[world.getBlockOr(Math.floor(t.x), Math.floor(t.y), Math.floor(t.z), 0)] === FLUID_WATER;
    const k = v > 1e-9 ? (1 + 0.1 / v) * (wet ? 0.8 : t.fireball === 'blue' ? 0.73 : 0.95) : 0; // (vanilla WitherSkull.getInertia: the blue ones are slow)
    t.vx *= k; t.vy *= k; t.vz *= k;
  }
  const dx = t.vx, dy = t.vy, dz = t.vz;
  let block = clipBlocks(world, t.x, t.y, t.z, dx, dy, dz);
  const through = gate <= (block ? block.t : 1); // (see tickArrow)
  if (through) block = null;
  const reach = through ? gate : block ? block.t : 1;
  const ex = t.x + dx * reach, ey = t.y + dy * reach, ez = t.z + dz * reach;
  let best = Infinity, hit: ArrowTarget | null = null;
  for (const e of host.targets(Math.min(t.x, ex) - 1, Math.min(t.y, ey) - 1, Math.min(t.z, ez) - 1, Math.max(t.x, ex) + 1, Math.max(t.y, ey) + 1, Math.max(t.z, ez) + 1, t.owner)) {
    if (e.id === t.owner && t.age < 5) continue;
    const g = e.halfWidth + 0.3, gz = (e.halfDepth ?? e.halfWidth) + 0.3;
    const r = rayBox(t.x, t.y, t.z, dx, dy, dz, e.x - g, e.y - 0.3, e.z - gz, e.x + g, e.y + e.height + 0.3, e.z + gz);
    if (r && r.t <= reach && r.t < best) { best = r.t; hit = e; }
  }
  // On a charge of wind in mid-air. Both go so fast that where they stand at the end of a tick
  // says little: they meet when their ways do, each with its own step (a charge that has had its
  // turn this tick is taken back by it).
  let onWind = false;
  if (!t.fireball && host.winds) for (const c of host.winds()) {
    if (c === t || c.removed || Math.abs(c.x - t.x) > 8 || Math.abs(c.y - t.y) > 8 || Math.abs(c.z - t.z) > 8) continue;
    const went = c.id < t.id && c.age > 0 ? 1 : 0, cx = c.x - c.vx * went, cy = c.y - c.vy * went, cz = c.z - c.vz * went, g = WIND_HALF + 0.3;
    const r = rayBox(t.x, t.y, t.z, dx - c.vx, dy - c.vy, dz - c.vz, cx - g, cy - 0.3, cz - g, cx + g, cy + WIND_HALF * 2 + 0.3, cz + g);
    if (r && r.t <= reach && r.t < best) { best = r.t; hit = null; onWind = true; }
  }
  if (hit && host.bounces?.(t, hit)) {
    // vanilla ProjectileDeflection.REVERSE: back where it came from, at half the speed.
    t.x += dx * best * 0.9; t.y += dy * best * 0.9; t.z += dz * best * 0.9;
    t.vx *= -0.5; t.vy *= -0.5; t.vz *= -0.5;
    t.owner = hit.id; t.age = 0;
    return;
  }
  if (hit || onWind || block) {
    const k = hit || onWind ? best : block!.t;
    t.x += dx * k; t.y += dy * k; t.z += dz * k;
    t.struck = hit;
    if (hit) host.hitEntity(t, hit);
    else if (block && !onWind && host.hitBlock) {
      // Which side it came in by: the one its last step crossed.
      const px = t.x - dx * 1e-3, py = t.y - dy * 1e-3, pz = t.z - dz * 1e-3, c = [px - block.bx - 0.5, py - block.by - 0.5, pz - block.bz - 0.5], a = c.map(Math.abs), i = a[1] >= a[0] && a[1] >= a[2] ? 1 : a[0] >= a[2] ? 0 : 2;
      const n = [0, 0, 0]; n[i] = Math.sign(c[i]);
      host.hitBlock(t, block.bx, block.by, block.bz, n[0], n[1], n[2]);
    }
    host.broke(t);
    t.removed = true;
    return;
  }
  if (through) { t.x += dx * gate; t.y += dy * gate; t.z += dz * gate; return; }
  t.x += dx; t.y += dy; t.z += dz;
  if (t.fireball) { if (t.y < MIN_Y - 64 || t.age > 600) t.removed = true; return; }
  const inWater = FLUID_KIND[world.getBlockOr(Math.floor(t.x), Math.floor(t.y), Math.floor(t.z), 0)] === FLUID_WATER;
  const drag = inWater ? 0.8 : 0.99;
  t.vx *= drag; t.vy *= drag; t.vz *= drag;
  t.vy -= t.item === 'blockbound:llama_spit' ? 0.06 : t.item === 'blockbound:experience_bottle' ? 0.07 : getItem(t.item)?.splash ? 0.05 : 0.03; // vanilla getDefaultGravity of each
  if (t.y < MIN_Y - 64) t.removed = true;
}
