import type { World } from '../world/World';
import { BEEHIVE, COLLISION, FACING_STEP, FIRE_AGE, HIVE_STATE, MAX_HONEY, hiveBlock, type HiveState } from '../world/blocks';
import type { Mob, SavedMob } from './mobs/Mob';

/** Bees to a hive, and ticks one stays inside: longer when it has nectar to turn into honey (vanilla BeehiveBlockEntity). */
export const HIVE_BEES = 3;
const STAY_WITH_NECTAR = 2400, STAY_EMPTY = 600;

export type Cell = { x: number; y: number; z: number };
interface Occupant { bee: SavedMob; ticks: number; stay: number }
export interface SavedHive { type: 'hive'; x: number; y: number; z: number; bees: Occupant[]; flower?: [number, number, number] }

/** What a hive needs from the rest of the server. */
export interface HiveHost {
  world: World;
  rand(): number;
  /** Do bees keep to their hives now (vanilla: night or rain)? */
  beesStayHome(): boolean;
  /** Bring a saved bee back into the world. */
  release(bee: SavedMob): Mob | null;
  /** Something for players near the hive to hear. */
  fx(kind: 'hiveEnter' | 'hiveExit', x: number, y: number, z: number): void;
}

/**
 * The bees in a nest or hive and the flower they tell each other of
 * (vanilla BeehiveBlockEntity). They come out by day when their time is up,
 * and one that brought nectar leaves honey behind.
 */
export class Hive {
  readonly type = 'hive' as const;
  readonly bees: Occupant[] = [];
  flower: Cell | null = null;
  removed = false;

  constructor(readonly x: number, readonly y: number, readonly z: number) {}

  get full(): boolean { return this.bees.length >= HIVE_BEES; }

  /** Is there fire in any of the 27 cells around it (vanilla isFireNearby)? */
  nearFire(world: World): boolean {
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (FIRE_AGE[world.getBlockOr(this.x + dx, this.y + dy, this.z + dz, 0)] >= 0) return true;
    }
    return false;
  }

  /** A bee goes in (vanilla addOccupant). The caller takes it out of the world. */
  enter(m: Mob, host: HiveHost): boolean {
    if (this.full || !m.bee) return false;
    if (m.bee.flower && (!this.flower || host.rand() < 0.5)) this.flower = { ...m.bee.flower };
    this.bees.push({ bee: m.save(), ticks: 0, stay: m.bee.nectar ? STAY_WITH_NECTAR : STAY_EMPTY });
    host.fx('hiveEnter', this.x + 0.5, this.y + 0.5, this.z + 0.5);
    return true;
  }

  /** Put a newborn hive's own bees in, some of the way through their stay (vanilla BeehiveDecorator). */
  settle(bee: SavedMob, ticks: number): void {
    if (!this.full) this.bees.push({ bee, ticks, stay: STAY_EMPTY });
  }

  /** One tick; true when a bee came out. */
  tick(host: HiveHost): boolean {
    let changed = false;
    for (let i = 0; i < this.bees.length; i++) {
      const o = this.bees[i];
      if (o.ticks++ <= o.stay || !this.letOut(o, host, false)) continue;
      this.bees.splice(i--, 1);
      changed = true;
    }
    return changed;
  }

  /** Everyone out, whatever the weather (vanilla releaseAllOccupants with EMERGENCY). `was`: the hive block, when it is gone already. */
  empty(host: HiveHost, was?: HiveState): Mob[] {
    const out: Mob[] = [];
    for (const o of this.bees.splice(0)) { const m = this.letOut(o, host, true, was); if (m) out.push(m); }
    return out;
  }

  /** vanilla releaseOccupant: out of the hole in front, unless something blocks it or it is no time to be out. */
  private letOut(o: Occupant, host: HiveHost, emergency: boolean, was?: HiveState): Mob | null {
    if (!emergency && host.beesStayHome()) return null;
    const w = host.world, st = was ?? HIVE_STATE[w.getBlockOr(this.x, this.y, this.z, 0)];
    const [sx, sz] = FACING_STEP[st?.facing ?? 'south'];
    const blocked = !Number.isNaN(COLLISION[w.getBlockOr(this.x + sx, this.y, this.z + sz, BEEHIVE) * 6]);
    if (blocked && !emergency) return null;
    const width = (o.bee.growAge ?? 0) < 0 ? 0.35 : 0.7, d = blocked ? 0 : 0.55 + width / 2;
    const age = o.bee.growAge ?? 0;
    const m = host.release({
      ...o.bee, x: this.x + 0.5 + sx * d, y: this.y + 0.5 - 0.3, z: this.z + 0.5 + sz * d, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(-sx, -sz),
      // It grew up a little inside.
      growAge: age < 0 ? Math.min(0, age + o.ticks) : Math.max(0, age - o.ticks), inLove: Math.max(0, (o.bee.inLove ?? 0) - o.ticks),
    });
    if (!m?.bee) return null;
    if (this.flower && !m.bee.flower && host.rand() < 0.9) m.bee.flower = { ...this.flower };
    m.bee.hive = { x: this.x, y: this.y, z: this.z };
    m.bee.sinceNectar = 0;
    if (!emergency && m.bee.nectar) {
      m.bee.nectar = false; m.bee.crops = 0; m.extraVersion++;
      if (st && st.honey < MAX_HONEY) {
        const more = Math.floor(host.rand() * 100) === 0 ? 2 : 1;
        w.setBlock(this.x, this.y, this.z, hiveBlock({ ...st, honey: Math.min(MAX_HONEY, st.honey + more) }));
      }
    }
    host.fx('hiveExit', this.x + 0.5, this.y + 0.5, this.z + 0.5);
    return m;
  }

  save(): SavedHive {
    return {
      type: 'hive', x: this.x, y: this.y, z: this.z, bees: this.bees.map((o) => ({ ...o })),
      ...(this.flower ? { flower: [this.flower.x, this.flower.y, this.flower.z] as [number, number, number] } : {}),
    };
  }

  static load(s: SavedHive): Hive {
    const h = new Hive(s.x, s.y, s.z);
    for (const o of Array.isArray(s.bees) ? s.bees.slice(0, HIVE_BEES) : []) {
      if (o?.bee?.mob !== 'bee') continue;
      h.bees.push({ bee: o.bee, ticks: Math.max(0, Math.floor(o.ticks) || 0), stay: o.stay === STAY_WITH_NECTAR ? STAY_WITH_NECTAR : STAY_EMPTY });
    }
    if (Array.isArray(s.flower) && s.flower.length === 3 && s.flower.every(Number.isFinite)) h.flower = { x: s.flower[0], y: s.flower[1], z: s.flower[2] };
    return h;
  }
}
