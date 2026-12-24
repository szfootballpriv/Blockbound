import { PEACEABLE, MOBS, MOB_TYPES, type MobType } from '../mobs/defs';

/** What a spawner needs to know of the world and do in it. */
export interface SpawnerWorld {
  /** Do spawners work (the rule spawner_blocks_work)? */
  works?(): boolean;
  rand(): number;
  peaceful(): boolean;
  /** Is a living player (not a spectator) this near? */
  playerWithin(x: number, y: number, z: number, r: number): boolean;
  /** Room for its body, and a place its kind can come up from a spawner. */
  fits(type: MobType, x: number, y: number, z: number): boolean;
  /** How many of a kind stand within `r` of the block. */
  nearby(type: MobType, x: number, y: number, z: number, r: number): number;
  hatch(type: MobType, x: number, y: number, z: number): void;
}
export interface SavedSpawner { type: 'spawner'; x: number; y: number; z: number; mob: MobType | null; delay: number }

const MIN_DELAY = 200, MAX_DELAY = 800, COUNT = 4, MOST = 6, PLAYER = 16, RANGE = 4;
/** Out of the wild as it is made: it fires for the first time a second after somebody comes near. */
const FIRST_DELAY = 20;

/** A monster spawner (vanilla BaseSpawner). */
export class MobSpawner {
  readonly type = 'spawner' as const;
  delay = FIRST_DELAY;
  removed = false;
  /** Goes up whenever clients have something to be told: another mob, or another wait. */
  version = 0;
  constructor(readonly x: number, readonly y: number, readonly z: number, public mob: MobType | null = null) {}

  save(): SavedSpawner { return { type: 'spawner', x: this.x, y: this.y, z: this.z, mob: this.mob, delay: this.delay }; }
  static load(s: Partial<SavedSpawner> & { x: number; y: number; z: number }): MobSpawner {
    const b = new MobSpawner(s.x, s.y, s.z, (MOB_TYPES as readonly string[]).includes(s.mob ?? '') ? s.mob! : null);
    if (Number.isFinite(s.delay)) b.delay = Math.max(0, Math.min(MAX_DELAY, Math.floor(s.delay!)));
    return b;
  }
  set(mob: MobType): void { this.mob = mob; this.version++; }

  /** One tick; true when something came of it that must be saved. */
  tick(w: SpawnerWorld): boolean {
    const { mob } = this;
    if (!mob || !(w.works?.() ?? true) || !w.playerWithin(this.x + 0.5, this.y + 0.5, this.z + 0.5, PLAYER)) return false;
    if (this.delay > 0) { this.delay--; return false; }
    let any = false;
    for (let i = 0; i < COUNT; i++) {
      const at = (o: number) => o + (w.rand() - w.rand()) * RANGE + 0.5, x = at(this.x), y = this.y + Math.floor(w.rand() * 3) - 1, z = at(this.z);
      if ((MOBS[mob].category === 'monster' && w.peaceful() && !PEACEABLE.has(mob)) || !w.fits(mob, x, y, z)) continue;
      if (w.nearby(mob, this.x, this.y, this.z, RANGE) >= MOST) { any = true; break; }
      w.hatch(mob, x, y, z);
      any = true;
    }
    if (!any) return false;
    this.delay = MIN_DELAY + Math.floor(w.rand() * (MAX_DELAY - MIN_DELAY));
    this.version++;
    return true;
  }
}
