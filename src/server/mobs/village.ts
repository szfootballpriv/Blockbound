import type { World } from '../../world/World';
import type { EffectId } from '../../inventory/items';
import type { MobType } from '../../mobs/defs';
import type { Mob } from './Mob';
import type { MobEnv } from './goals';
import { golemSpot } from './golem';
import { ILLAGERS } from './illagers';

/**
 * What the people of a village do together: call a golem to guard them,
 * take cover when the bell is rung, and be besieged on some nights.
 */
const dist2 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

export interface VillageEnv extends MobEnv {
  readonly time: number;
  /** One that comes as `reinforcement` does. */
  bring(type: MobType, x: number, y: number, z: number): Mob;
  mobs: ReadonlyMap<number, Mob>;
  addEffect(m: Mob, id: EffectId, ticks: number): void;
}

/** Whom villagers run from, and from how far (vanilla VillagerHostilesSensor). */
const FEARED: Partial<Record<MobType, number>> = { evoker: 12, vindicator: 10, pillager: 15, vex: 8, zoglin: 10 };
export const feared = (o: Mob): number => (o.def.family === 'zombie' ? 8 : FEARED[o.type] ?? 0);

/** Has it slept in the last day (vanilla golemSpawnConditionsMet)? Only then does it ask for a guard. */
const rested = (o: Mob, env: MobEnv): boolean => !!o.trader && o.trader.slept >= 0 && env.dayTime() - o.trader.slept < 24000;
const scared = (m: Mob, env: MobEnv): boolean => {
  if (m.lastHurtBy !== null && m.age - m.lastHurtByTime < 100) return true;
  for (const o of env.mobsNear(m.x, m.y, m.z, 15, 6, 15)) { const r = feared(o); if (r && dist2(o, m) < r * r) return true; }
  return false;
};

/**
 * vanilla Villager.spawnGolemIfNeeded: three frightened ones, or five that
 * talk it over, call an iron golem, unless one was seen lately.
 */
export function callGolem(m: Mob, env: VillageEnv): Mob | null {
  if (m.baby || !m.trader || (m.age + m.id) % 100 !== 0) return null;
  const fear = scared(m, env);
  if (!fear && (m.sleeping || Math.floor(env.rand() * 12) !== 0)) return null;
  if (!rested(m, env)) return null;
  const folk = [...env.mobsNear(m.x, m.y, m.z, 10, 10, 10)].filter((o) => o.type === 'villager' && rested(o, env));
  if (folk.length < (fear ? 3 : 5)) return null;
  for (const o of env.mobsNear(m.x, m.y, m.z, 32, 16, 32)) if (o.type === 'iron_golem') return null;
  const at = golemSpot(env.world, Math.floor(m.x), Math.floor(m.y), Math.floor(m.z), 8, () => env.rand());
  return at && env.bring('iron_golem', at[0] + 0.5, at[1], at[2] + 0.5);
}

/** The bell: villagers within 32 blocks make for their beds, and outlaws within 48 shine through the walls (vanilla BellBlockEntity). */
export const HIDE_TICKS = 300, GLOW_TICKS = 60, GLOW_AFTER = 40;
export function alarm(env: VillageEnv, x: number, y: number, z: number): boolean {
  const at = { x: x + 0.5, y, z: z + 0.5 };
  let outlaws = false;
  for (const m of env.mobs.values()) {
    if (!m.alive) continue;
    if (m.type === 'villager' && m.trader && dist2(m, at) < 32 * 32) m.trader.hide = HIDE_TICKS;
    outlaws ||= ILLAGERS.has(m.type) && dist2(m, at) < 32 * 32;
  }
  return outlaws;
}
export function revealOutlaws(env: VillageEnv, x: number, y: number, z: number): void {
  for (const m of env.mobs.values()) if (m.alive && ILLAGERS.has(m.type) && dist2(m, { x: x + 0.5, y, z: z + 0.5 }) < 48 * 48) env.addEffect(m, 'glowing', GLOW_TICKS);
}

/**
 * vanilla VillageSiege: at midnight, one night in ten, twenty zombies come
 * at once upon a village somebody is staying in.
 */
export class Siege {
  private left = 0;
  private wait = 0;
  private night = -1;
  private at: { x: number; y: number; z: number } | null = null;
  constructor(private env: VillageEnv, private ground: (x: number, z: number) => number | null) {}

  tick(world: World): void {
    const day = Math.floor(this.env.dayTime() / 24000), hour = this.env.dayTime() % 24000;
    if (this.env.difficulty() === 'peaceful' || hour < 18000 || hour > 23000) { this.left = 0; return; }
    if (this.night !== day) { this.night = day; if (hour < 18100 && Math.floor(this.env.rand() * 10) === 0) this.begin(); }
    if (this.left <= 0 || !this.at || --this.wait > 0) return;
    this.wait = 2;
    this.left--;
    for (let i = 0; i < 10; i++) {
      const x = this.at.x + Math.floor(this.env.rand() * 16) - 8, z = this.at.z + Math.floor(this.env.rand() * 16) - 8, y = this.ground(x, z);
      if (y === null || Math.abs(y - this.at.y) > 16 || !world.isLoadedAt(x, z)) continue;
      this.env.bring('zombie', x + 0.5, y, z + 0.5);
      return;
    }
  }

  /** Is there a village about a player? Then from which side they come. */
  begin(): boolean {
    for (const p of this.env.players()) {
      const folk = [...this.env.mobsNear(p.x, p.y, p.z, 48, 24, 48)].filter((o) => o.type === 'villager');
      if (folk.length < 5) continue;
      const cx = folk.reduce((n, o) => n + o.x, 0) / folk.length, cz = folk.reduce((n, o) => n + o.z, 0) / folk.length;
      for (let i = 0; i < 10; i++) {
        const a = this.env.rand() * Math.PI * 2, x = Math.floor(cx + Math.cos(a) * 32), z = Math.floor(cz + Math.sin(a) * 32), y = this.ground(x, z);
        if (y === null) continue;
        this.at = { x, y, z }; this.left = 20; this.wait = 0;
        return true;
      }
    }
    return false;
  }
}
