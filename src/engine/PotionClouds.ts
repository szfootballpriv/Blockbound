import type { EntityState } from '../game/protocol';
import { CLOUD_SHRINKS } from '../server/clouds';

/**
 * The clouds lingering potions leave, as the client sees them: nothing but
 * swirls in the potion's colour over the round patch it covers (vanilla
 * AreaEffectCloud.clientTick): a few in the middle until it has spread.
 */
interface Haze { x: number; y: number; z: number; radius: number; waits: number; colour: number }

export class PotionClouds {
  private clouds = new Map<number, Haze>();

  constructor(private swirl: (x: number, y: number, z: number, colour: number) => void) {}

  get count(): number { return this.clouds.size; }

  add(s: EntityState): void {
    this.clouds.set(s.id, { x: s.x, y: s.y, z: s.z, radius: s.radius ?? 3, waits: s.waits ?? 0, colour: s.colour ?? 0x385dc6 });
  }

  clear(): void { this.clouds.clear(); }
  remove(ids: number[]): void { for (const id of ids) this.clouds.delete(id); }

  /** Once a client tick, for those within `far` of the eyes. */
  tick(eyeX: number, eyeZ: number, far = 48): void {
    for (const c of this.clouds.values()) {
      const waiting = c.waits > 0;
      if (waiting) c.waits--; else c.radius -= CLOUD_SHRINKS;
      if (c.radius <= 0 || (waiting && Math.random() < 0.5) || (c.x - eyeX) ** 2 + (c.z - eyeZ) ** 2 > far * far) continue;
      const r = waiting ? 0.2 : c.radius, n = waiting ? 2 : Math.ceil(Math.PI * r * r);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
        this.swirl(c.x + Math.cos(a) * d, c.y, c.z + Math.sin(a) * d, waiting && Math.random() < 0.5 ? 0xffffff : c.colour);
      }
    }
  }
}
