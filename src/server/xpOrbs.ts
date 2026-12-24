import { MIN_Y } from '../world/constants';
import { carryInBubbles } from '../world/bubbles';
import type { World } from '../world/World';
import { FLUID_KIND, FLUID_LAVA, SLIPPERINESS } from '../world/blocks';
import { bodyInsideBlock, moveBody } from '../player/physics';
import type { EntityState } from '../game/protocol';

/** Experience orbs: half a block across (vanilla EntityType.EXPERIENCE_ORB). */
export const ORB_HALF = 0.25;
export const ORB_SIZE = 0.5;
/** They fade after 5 minutes (vanilla 6000 ticks). */
export const ORB_LIFETIME = 6000;
/** How far off a player draws them in. */
export const ORB_RANGE = 8;

export interface SavedOrb {
  kind: 'xp';
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  value: number;
  count: number;
  age: number;
  health: number;
}

/** Someone orbs fly to: their feet and the height of their eyes. */
export interface OrbTarget { x: number; y: number; z: number; eye: number }

export interface OrbHost {
  /** The nearest player within reach who can collect (alive, not a spectator). */
  nearest(x: number, y: number, z: number, range: number): OrbTarget | null;
  rand(): number;
}

/**
 * One experience orb (vanilla ExperienceOrb): `value` points, `count` times
 * over once others like it have merged in, so a big pile stays a few entities.
 */
export class XpOrb {
  /** Ticks until a portal takes it (again). */
  portalWait = 0;
  gripped = 0;
  readonly kind = 'xp' as const;
  vx = 0; vy = 0; vz = 0;
  onGround = false;
  age = 0;
  health = 5;
  removed = false;
  /** Clients never see how many are merged, so nothing has to be sent again. */
  stackChanged = false;
  sentX = NaN; sentY = NaN; sentZ = NaN;

  constructor(readonly id: number, public x: number, public y: number, public z: number, readonly value: number, public count = 1) {}

  state(): EntityState {
    return { id: this.id, kind: 'xp', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, stack: { item: 'xp', count: this.value }, bob: 0 };
  }

  save(): SavedOrb {
    return { kind: 'xp', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, value: this.value, count: this.count, age: this.age, health: this.health };
  }

  static load(id: number, s: SavedOrb): XpOrb | null {
    if (![s.x, s.y, s.z].every(Number.isFinite) || !(s.value > 0) || !(s.count > 0)) return null;
    const o = new XpOrb(id, s.x, s.y, s.z, Math.min(32767, Math.floor(s.value)), Math.floor(s.count));
    o.vx = s.vx || 0; o.vy = s.vy || 0; o.vz = s.vz || 0;
    o.age = Math.max(0, Math.min(ORB_LIFETIME - 1, s.age | 0));
    if (s.health > 0) o.health = Math.min(5, s.health);
    return o;
  }

  /** Can these two become one (vanilla canMerge: the same worth, and ids alike modulo 40 so a burst still looks like many)? */
  mergesWith(o: XpOrb): boolean {
    return o !== this && !o.removed && o.value === this.value && (o.id - this.id) % 40 === 0;
  }

  /** One tick. Returns false once it is gone (too old, burnt, below the world). */
  tick(world: World, host: OrbHost): boolean {
    const bx = Math.floor(this.x), bz = Math.floor(this.z);
    const eye = world.getBlock(bx, Math.floor(this.y + ORB_SIZE * 0.85), bz);
    const feet = world.getBlock(bx, Math.floor(this.y), bz);
    if (FLUID_KIND[eye] !== 0 && FLUID_KIND[eye] !== FLUID_LAVA) {
      // Under water it drifts upward (vanilla setUnderwaterMovement).
      this.vx *= 0.99; this.vz *= 0.99;
      this.vy = Math.min(this.vy + 5e-4, 0.06);
    } else this.vy -= 0.03;
    if (FLUID_KIND[feet] === FLUID_LAVA) {
      this.vx = (host.rand() - host.rand()) * 0.2; this.vy = 0.2; this.vz = (host.rand() - host.rand()) * 0.2;
      this.health -= 4;
      if (this.health <= 0) return false;
    }
    const t = host.nearest(this.x, this.y, this.z, ORB_RANGE);
    if (t) {
      const dx = t.x - this.x, dy = t.y + t.eye / 2 - this.y, dz = t.z - this.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < ORB_RANGE * ORB_RANGE && d2 > 1e-8) {
        const d = Math.sqrt(d2), k = (1 - d / ORB_RANGE) ** 2 * 0.1;
        this.vx += (dx / d) * k; this.vy += (dy / d) * k; this.vz += (dz / d) * k;
      }
    }
    if (bodyInsideBlock(this, ORB_HALF, ORB_SIZE, world)) { this.y += 0.1; this.vy = Math.max(0, this.vy); }
    else {
      const falling = this.vy;
      moveBody(this, ORB_HALF, ORB_SIZE, world, this.vx, this.vy, this.vz);
      const f = this.onGround ? SLIPPERINESS[world.getBlockOr(Math.floor(this.x), Math.floor(this.y - 0.99), Math.floor(this.z), 0)] * 0.98 : 0.98;
      this.vx *= f; this.vz *= f; this.vy *= 0.98;
      // A small bounce (vanilla: the falling speed turned round, times 0.4).
      if (this.onGround && falling < 0) this.vy = falling < -0.06 ? -falling * 0.4 : 0;
    }
    if (FLUID_KIND[feet]) carryInBubbles(world, this, ORB_HALF, ORB_SIZE);
    return ++this.age < ORB_LIFETIME && this.y >= MIN_Y - 64;
  }
}
