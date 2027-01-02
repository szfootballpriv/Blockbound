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
  /** Brings one into the world, and says which. */
  hatch(type: MobType, x: number, y: number, z: number): number;
  /** Is one that it brought still there? */
  lives(id: number): boolean;
}
/** How one may be set otherwise (vanilla SpawnCount, SpawnRange, MaxNearbyEntities, RequiredPlayerRange, MinSpawnDelay, MaxSpawnDelay). */
export const SETTINGS = ['count', 'range', 'most', 'near', 'min', 'max'] as const;
export type Settings = Partial<Record<(typeof SETTINGS)[number], number>>;
/** One of several kinds it may bring, more or less often. */
export interface Choice { mob: MobType; weight: number }
export interface SavedSpawner { type: 'spawner'; x: number; y: number; z: number; mob: MobType | null; delay: number; set?: Settings; of?: Choice[] }

/**
 * Quicker than in Java, where 10 to 40 seconds go by between two groups (the
 * user's wish, for farms): the next group comes after 3 to 6 seconds, and at
 * once when the last of those before is dead. So that they never pile up, one
 * spawner has at most `OWN` of its own about.
 */
const MIN_DELAY = 60, MAX_DELAY = 120, AGAIN = 10, OWN = 12;
/** So long it can have taken to the next group at most, as a world was saved. */
const LONGEST = 800;
const COUNT = 4, MOST = 6, PLAYER = 16, RANGE = 4;
/** Out of the wild as it is made: it fires for the first time a second after somebody comes near. */
const FIRST_DELAY = 20;

const isMobType = (v: unknown): v is MobType => (MOB_TYPES as readonly string[]).includes(v as string);

/** A monster spawner (vanilla BaseSpawner). */
export class MobSpawner {
  readonly type = 'spawner' as const;
  delay = FIRST_DELAY;
  removed = false;
  /** Goes up whenever clients have something to be told: another mob, or another wait. */
  version = 0;
  /** Those it brought that are still about. */
  private readonly own = new Set<number>();
  /** What is not as usual with it. */
  rule: Settings = {};
  of: Choice[] = [];
  constructor(public x: number, public y: number, public z: number, public mob: MobType | null = null) {}

  save(): SavedSpawner { return { type: 'spawner', x: this.x, y: this.y, z: this.z, mob: this.mob, delay: this.delay, ...(Object.keys(this.rule).length ? { set: { ...this.rule } } : {}), ...(this.of.length ? { of: this.of.map((c) => ({ ...c })) } : {}) }; }
  static load(s: Partial<SavedSpawner> & { x: number; y: number; z: number }): MobSpawner {
    const b = new MobSpawner(s.x, s.y, s.z, isMobType(s.mob) ? s.mob : null);
    if (s.set && typeof s.set === 'object') for (const k of SETTINGS) if (Number.isFinite(s.set[k])) b.rule[k] = Math.max(0, Math.min(k === 'min' || k === 'max' || k === 'near' ? 32767 : 1000, Math.floor(s.set[k]!)));
    if (Array.isArray(s.of)) b.of = s.of.filter((c) => c && isMobType(c.mob) && c.weight > 0).slice(0, 64).map((c) => ({ mob: c.mob, weight: Math.min(1e6, Math.floor(c.weight)) }));
    if (Number.isFinite(s.delay)) b.delay = Math.max(0, Math.min(Math.max(LONGEST, b.rule.max ?? 0), Math.floor(s.delay!)));
    return b;
  }
  set(mob: MobType): void { this.mob = mob; this.of = []; this.version++; }
  /** Be as this says from now on. */
  take(s: Partial<SavedSpawner>): void { const b = MobSpawner.load({ ...this.save(), ...s, x: this.x, y: this.y, z: this.z }); this.mob = b.mob; this.delay = b.delay; this.rule = b.rule; this.of = b.of; this.version++; }

  /** The next of its kinds, by their weight. */
  private pick(w: SpawnerWorld): void {
    let n = Math.floor(w.rand() * this.of.reduce((s, c) => s + c.weight, 0));
    for (const c of this.of) if ((n -= c.weight) < 0) { this.mob = c.mob; return; }
  }

  /** One tick; true when something came of it that must be saved. */
  tick(w: SpawnerWorld): boolean {
    const { rule: o } = this;
    if (!this.mob && this.of.length) this.pick(w);
    const { mob } = this, count = o.count ?? COUNT, range = o.range ?? RANGE, most = o.most ?? MOST;
    if (!mob || !(w.works?.() ?? true) || !w.playerWithin(this.x + 0.5, this.y + 0.5, this.z + 0.5, o.near ?? PLAYER)) return false;
    if (this.own.size && o.min === undefined && o.max === undefined) {
      for (const id of this.own) if (!w.lives(id)) this.own.delete(id);
      // The last of them is dead: on with the next.
      if (!this.own.size && this.delay > AGAIN) { this.delay = AGAIN; this.version++; }
    }
    if (this.delay > 0) { this.delay--; return false; }
    let any = false;
    for (let i = 0; i < count; i++) {
      if (this.own.size >= Math.max(OWN, most)) { any = true; break; }
      const at = (o: number) => o + (w.rand() - w.rand()) * range + 0.5, x = at(this.x), y = this.y + Math.floor(w.rand() * 3) - 1, z = at(this.z);
      if ((MOBS[mob].category === 'monster' && w.peaceful() && !PEACEABLE.has(mob)) || !w.fits(mob, x, y, z)) continue;
      if (w.nearby(mob, this.x, this.y, this.z, range) >= most) { any = true; break; }
      this.own.add(w.hatch(mob, x, y, z));
      any = true;
    }
    if (!any) return false;
    const min = o.min ?? Math.min(MIN_DELAY, o.max ?? MIN_DELAY), max = o.max ?? Math.max(MAX_DELAY, min);
    this.delay = max <= min ? min : min + Math.floor(w.rand() * (max - min));
    if (this.of.length) this.pick(w);
    this.version++;
    return true;
  }
}
