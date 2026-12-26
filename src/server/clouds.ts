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
/** A dragon's breath is slower to bite, and purple (vanilla ParticleTypes.DRAGON_BREATH). */
const BREATH_WAIT = 20, BREATH_COLOUR = 0xc83cff;
export const BREATH = 'blockbound:dragon_breath';
/** Clouds are half a block high. */
export const CLOUD_HEIGHT = 0.5;

export interface SavedCloud {
  kind: 'cloud';
  item: string;
  x: number; y: number; z: number;
  radius: number;
  age: number;
  owner?: string;
  /** The breath of a dragon: how much it hurts, how long it lies there, and how it spreads. */
  breath?: Breath;
}
export interface Breath { harm: number; lasts: number; grows: number }

/** Someone a cloud can take hold of. */
export interface Breather { id: number | string; x: number; y: number; z: number; halfWidth: number; height: number }

export interface CloudHost {
  /** Everyone in reach who is not immune to what the potion does. */
  breathers(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, potion: PotionId | null): Iterable<Breather>;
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
  breath: Breath | null = null;
  sentX = NaN; sentY = NaN; sentZ = NaN;
  /** Someone breathed it in: clients hear how wide it is now. */
  stackChanged = false;
  /** Until when each of them is spared. */
  private felt = new Map<number | string, number>();

  constructor(readonly id: number, readonly item: string, readonly x: number, readonly y: number, readonly z: number) {}

  get potion(): PotionId | null { return this.breath ? null : getItem(this.item)!.potion!; }
  private get wait(): number { return this.breath ? BREATH_WAIT : WAIT; }

  /** One tick (vanilla AreaEffectCloud.serverTick). */
  tick(host: CloudHost): void {
    this.age++;
    if (this.age - this.wait >= (this.breath?.lasts ?? LASTS)) { this.removed = true; return; }
    if (this.age < this.wait) return;
    this.radius += this.breath ? this.breath.grows : -RADIUS / LASTS;
    if (this.radius < SMALLEST) { this.removed = true; return; }
    if (this.age % 5 !== 0) return;
    for (const [id, until] of this.felt) if (this.age >= until) this.felt.delete(id);
    if (this.potion && !POTIONS[this.potion].effects.length) { this.felt.clear(); return; }
    const r = this.radius;
    for (const b of host.breathers(this.x - r, this.y, this.z - r, this.x + r, this.y + CLOUD_HEIGHT, this.z + r, this.potion)) {
      if (this.felt.has(b.id) || (b.x - this.x) ** 2 + (b.z - this.z) ** 2 > this.radius ** 2) continue;
      this.felt.set(b.id, this.age + AGAIN);
      host.breathe(this, b);
      if (this.breath) continue;
      this.radius += ON_USE;
      this.stackChanged = true;
      if (this.radius < SMALLEST) { this.removed = true; return; }
    }
  }

  state(): EntityState {
    return { id: this.id, kind: 'cloud', x: this.x, y: this.y, z: this.z, vx: 0, vy: 0, vz: 0, stack: { item: this.item, count: 1 }, bob: 0, colour: this.potion ? potionColour(this.potion) : BREATH_COLOUR, radius: this.radius, waits: Math.max(0, this.wait - this.age), ...(this.breath ? { grows: this.breath.grows } : {}) };
  }

  save(): SavedCloud {
    return { kind: 'cloud', item: this.item, x: this.x, y: this.y, z: this.z, radius: this.radius, age: this.age, ...(this.owner ? { owner: this.owner } : {}), ...(this.breath ? { breath: { ...this.breath } } : {}) };
  }

  static load(id: number, s: SavedCloud): Cloud | null {
    const h = s.breath && [s.breath.harm, s.breath.lasts, s.breath.grows].every(Number.isFinite) ? { harm: Math.max(0, Math.min(20, s.breath.harm)), lasts: Math.max(0, Math.min(1200, s.breath.lasts)), grows: Math.max(0, Math.min(0.1, s.breath.grows)) } : null;
    if ((!h && !getItem(s.item)?.lingers) || ![s.x, s.y, s.z, s.radius, s.age].every(Number.isFinite)) return null;
    const c = new Cloud(id, s.item, s.x, s.y, s.z);
    c.breath = h;
    c.radius = Math.max(0, Math.min(h ? 8 : RADIUS, s.radius)); c.age = Math.max(0, Math.floor(s.age));
    c.owner = typeof s.owner === 'string' ? s.owner : null;
    return c;
  }
}

/** How a cloud's potion counts against one that is drunk: [what acts at once, how long the rest lasts]. */
export const CLOUD_STRENGTH = [0.5, LINGERING_SCALE] as const;
/** How much a cloud shrinks each tick (for clients, which see it shrink too). */
export const CLOUD_SHRINKS = RADIUS / LASTS;
