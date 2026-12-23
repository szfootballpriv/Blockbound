import { getItem } from '../inventory/items';
import { LINGERING_SCALE, POTIONS, type PotionId } from '../inventory/potions';
import { potionColour } from '../mobs/effects';
import type { EntityState } from '../game/protocol';

/**
 * What a lingering potion leaves in the air (vanilla AreaEffectCloud as
 * ThrownLingeringPotion makes it): three blocks wide each way, it hangs
 * for half a minute, shrinking all the while and by half a block for
 * everyone it takes hold of. Each of them feels it again only after a
 * second.
 */
const RADIUS = 3, ON_USE = -0.5, WAIT = 10, LASTS = 600, AGAIN = 20, SMALLEST = 0.5;
/** Clouds are half a block high. */
export const CLOUD_HEIGHT = 0.5;

export interface SavedCloud {
  kind: 'cloud';
  item: string;
  x: number; y: number; z: number;
  radius: number;
  age: number;
  owner?: string;
}

/** Someone a cloud can take hold of. */
export interface Breather { id: number | string; x: number; y: number; z: number; halfWidth: number; height: number }

export interface CloudHost {
  /** Everyone in reach who is not immune to what the potion does. */
  breathers(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, potion: PotionId): Iterable<Breather>;
  /** They feel it: effects at a quarter of their length, and half of what acts at once. */
  breathe(c: Cloud, who: Breather): void;
}

export class Cloud {
  readonly kind = 'cloud' as const;
  readonly vx = 0;
  readonly vy = 0;
  readonly vz = 0;
  radius = RADIUS;
  /** Ticks until a portal takes it (again), and how long one holds it. */
  portalWait = 0;
  gripped = 0;
  age = 0;
  removed = false;
  owner: string | null = null;
  sentX = NaN; sentY = NaN; sentZ = NaN;
  /** Someone breathed it in: clients hear how wide it is now. */
  stackChanged = false;
  /** Until when each of them is spared. */
  private felt = new Map<number | string, number>();

  constructor(readonly id: number, readonly item: string, readonly x: number, readonly y: number, readonly z: number) {}

  get potion(): PotionId { return getItem(this.item)!.potion!; }

  /** One tick (vanilla AreaEffectCloud.serverTick). */
  tick(host: CloudHost): void {
    this.age++;
    if (this.age - WAIT >= LASTS) { this.removed = true; return; }
    if (this.age < WAIT) return;
    this.radius -= RADIUS / LASTS;
    if (this.radius < SMALLEST) { this.removed = true; return; }
    if (this.age % 5 !== 0) return;
    for (const [id, until] of this.felt) if (this.age >= until) this.felt.delete(id);
    if (!POTIONS[this.potion].effects.length) { this.felt.clear(); return; }
    const r = this.radius;
    for (const b of host.breathers(this.x - r, this.y, this.z - r, this.x + r, this.y + CLOUD_HEIGHT, this.z + r, this.potion)) {
      if (this.felt.has(b.id) || (b.x - this.x) ** 2 + (b.z - this.z) ** 2 > this.radius ** 2) continue;
      this.felt.set(b.id, this.age + AGAIN);
      host.breathe(this, b);
      this.radius += ON_USE;
      this.stackChanged = true;
      if (this.radius < SMALLEST) { this.removed = true; return; }
    }
  }

  state(): EntityState {
    return { id: this.id, kind: 'cloud', x: this.x, y: this.y, z: this.z, vx: 0, vy: 0, vz: 0, stack: { item: this.item, count: 1 }, bob: 0, colour: potionColour(this.potion), radius: this.radius, waits: Math.max(0, WAIT - this.age) };
  }

  save(): SavedCloud {
    return { kind: 'cloud', item: this.item, x: this.x, y: this.y, z: this.z, radius: this.radius, age: this.age, ...(this.owner ? { owner: this.owner } : {}) };
  }

  static load(id: number, s: SavedCloud): Cloud | null {
    if (!getItem(s.item)?.lingers || ![s.x, s.y, s.z, s.radius, s.age].every(Number.isFinite)) return null;
    const c = new Cloud(id, s.item, s.x, s.y, s.z);
    c.radius = Math.max(0, Math.min(RADIUS, s.radius)); c.age = Math.max(0, Math.floor(s.age));
    c.owner = typeof s.owner === 'string' ? s.owner : null;
    return c;
  }
}

/** How a cloud's potion counts against one that is drunk: [what acts at once, how long the rest lasts]. */
export const CLOUD_STRENGTH = [0.5, LINGERING_SCALE] as const;
/** How much a cloud shrinks each tick (for clients, which see it shrink too). */
export const CLOUD_SHRINKS = RADIUS / LASTS;
