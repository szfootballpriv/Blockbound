import type { World } from '../world/World';
import { FLUID_KIND, FLUID_WATER } from '../world/blocks';
import { rayBox } from '../interaction/raycast';
import { getItem } from '../inventory/items';
import type { EntityState } from '../game/protocol';
import { clipBlocks, type ArrowTarget } from './arrows';

/**
 * Thrown items (vanilla ThrowableItemProjectile: eggs): a 0.25 x 0.25
 * projectile that flies with drag 0.99 (0.8 in water) and gravity 0.03,
 * and breaks on the first entity or block it meets. What happens then is
 * up to the host (an egg may hatch chicks).
 */

export interface SavedThrown {
  kind: 'thrown';
  item: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
}

export interface ThrownHost {
  /** Mobs and players near the flight (see ArrowHost.targets). */
  targets(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, owner?: number | string | null): Iterable<ArrowTarget>;
  /** It struck an entity (vanilla onHitEntity: a zero-damage hit that still knocks back). */
  hitEntity(t: Thrown, target: ArrowTarget): void;
  /** It broke, against an entity or a block (vanilla onHit). */
  broke(t: Thrown): void;
}

export class Thrown {
  /** Ticks until a portal takes it (again). */
  portalWait = 0;
  readonly kind = 'thrown' as const;
  x: number; y: number; z: number;
  vx = 0; vy = 0; vz = 0;
  /** Ticks since it was thrown; the thrower cannot be hit until it has flown clear. */
  age = 0;
  removed = false;
  /** The entity it broke on, if any. */
  struck: ArrowTarget | null = null;
  owner: number | string | null = null;
  /** Position last sent to clients. */
  sentX = NaN; sentY = NaN; sentZ = NaN;
  /** Never changes in flight (kept for the shared entity sync). */
  stackChanged = false;

  constructor(readonly id: number, readonly item: string, x: number, y: number, z: number) {
    this.x = x; this.y = y; this.z = z;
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
    return { id: this.id, kind: 'thrown', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, stack: { item: this.item, count: 1 }, bob: 0 };
  }

  save(): SavedThrown {
    return { kind: 'thrown', item: this.item, x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz };
  }

  static load(id: number, s: SavedThrown): Thrown | null {
    if (typeof s.item !== 'string' || ![s.x, s.y, s.z, s.vx, s.vy, s.vz].every(Number.isFinite)) return null;
    const t = new Thrown(id, s.item, s.x, s.y, s.z);
    t.vx = s.vx; t.vy = s.vy; t.vz = s.vz;
    t.age = 100;
    return t;
  }
}

/** Vanilla ThrowableProjectile.tick. */
export function tickThrown(t: Thrown, world: World, host: ThrownHost): void {
  t.age++;
  const dx = t.vx, dy = t.vy, dz = t.vz;
  const block = clipBlocks(world, t.x, t.y, t.z, dx, dy, dz);
  const reach = block ? block.t : 1;
  const ex = t.x + dx * reach, ey = t.y + dy * reach, ez = t.z + dz * reach;
  let best = Infinity, hit: ArrowTarget | null = null;
  for (const e of host.targets(Math.min(t.x, ex) - 1, Math.min(t.y, ey) - 1, Math.min(t.z, ez) - 1, Math.max(t.x, ex) + 1, Math.max(t.y, ey) + 1, Math.max(t.z, ez) + 1, t.owner)) {
    if (e.id === t.owner && t.age < 5) continue;
    const g = e.halfWidth + 0.3;
    const r = rayBox(t.x, t.y, t.z, dx, dy, dz, e.x - g, e.y - 0.3, e.z - g, e.x + g, e.y + e.height + 0.3, e.z + g);
    if (r && r.t <= reach && r.t < best) { best = r.t; hit = e; }
  }
  if (hit || block) {
    const k = hit ? best : block!.t;
    t.x += dx * k; t.y += dy * k; t.z += dz * k;
    t.struck = hit;
    if (hit) host.hitEntity(t, hit);
    host.broke(t);
    t.removed = true;
    return;
  }
  t.x += dx; t.y += dy; t.z += dz;
  const inWater = FLUID_KIND[world.getBlockOr(Math.floor(t.x), Math.floor(t.y), Math.floor(t.z), 0)] === FLUID_WATER;
  const drag = inWater ? 0.8 : 0.99;
  t.vx *= drag; t.vy *= drag; t.vz *= drag;
  t.vy -= t.item === 'blockbound:llama_spit' ? 0.06 : t.item === 'blockbound:experience_bottle' ? 0.07 : getItem(t.item)?.splash ? 0.05 : 0.03; // vanilla getDefaultGravity of each
  if (t.y < -64) t.removed = true;
}
