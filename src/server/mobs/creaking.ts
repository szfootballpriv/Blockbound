import type { Mob } from './Mob';
import { FloatGoal, LookAtPlayerGoal, RandomLookAroundGoal, StrollGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { MeleeAttackGoal, NearestPlayerTargetGoal } from './monsters';

/**
 * Creakings (vanilla Creaking): figures of pale wood that walk at night as
 * long as the heart in a pale oak beats for them. They come only while
 * nobody looks: under anybody's eyes they stand like trees. Nothing hurts
 * one that a heart keeps; what strikes it only shows where the heart is.
 */
export interface CreakingData {
  /** The heart that keeps it, or null: one out of an egg lives and dies like others. */
  heart: { x: number; y: number; z: number } | null;
  /** It has seen its prey and wakes; somebody looks and it stands still. */
  awake: boolean;
  still: boolean;
  /** Ticks left of falling apart (0: it does not), and of shuddering under a blow that did nothing. */
  tearing: number;
  shudder: number;
}
export const newCreaking = (): CreakingData => ({ heart: null, awake: false, still: false, tearing: 0, shudder: 0 });
export const TEAR_TICKS = 45;
/** Farther than this from its heart it falls apart (vanilla CreakingHeartBlockEntity.DISTANCE_CREAKING_TOO_FAR). */
export const HEART_REACH = 34;

class WakenedGoal extends NearestPlayerTargetGoal {
  protected accepts(p: MobPlayer): boolean { void p; return true; }
}

setMobGoals('creaking', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new MeleeAttackGoal(m, env, 1, true));
  goals.add(5, new StrollGoal(m, env, 0.3));
  goals.add(6, new LookAtPlayerGoal(m, env, 8));
  goals.add(7, new RandomLookAroundGoal(m, env));
  targets.add(1, new WakenedGoal(m, env, false));
});

/** Does somebody look at it (vanilla Creaking.checkCanMove, LivingEntity.isLookingAtMe with a cone of half a block)? */
function watched(m: Mob, env: MobEnv, p: MobPlayer): boolean {
  if (p.pitch === undefined || p.yaw === undefined) return false;
  const c = Math.cos(p.pitch), lx = -Math.sin(p.yaw) * c, ly = Math.sin(p.pitch), lz = -Math.cos(p.yaw) * c;
  for (const y of [m.eyeY, m.y + 0.5, (m.eyeY + m.y) / 2]) {
    const dx = m.x - p.x, dy = y - p.eyeY, dz = m.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
    if ((dx * lx + dy * ly + dz * lz) / d > 0.5 && env.canSee(m, p.x, p.eyeY, p.z)) return true;
  }
  return false;
}

/** One tick of it: may it move? True: it is no more. */
export function tickCreaking(m: Mob, env: MobEnv): boolean {
  const c = m.creaking!;
  if (c.shudder > 0 && --c.shudder === 0) m.extraVersion++;
  if (c.tearing > 0) return --c.tearing === 0;
  let still = false;
  for (const p of env.players()) {
    if (!p.attackable) continue;
    const d2 = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2;
    if (d2 > 32 * 32 || !watched(m, env, p)) continue;
    if (c.awake) { still = true; break; }
    // Seen for the first time from near enough, it wakes (vanilla: within twelve blocks).
    if (d2 < 144) { c.awake = true; m.extraVersion++; m.target = p.id; env.sound(m, 'entity.creaking.activate', 1, 1); still = true; break; }
  }
  if (c.awake && m.target === null && !still) { c.awake = false; m.extraVersion++; env.sound(m, 'entity.creaking.deactivate', 1, 1); }
  if (still !== c.still) {
    c.still = still;
    m.extraVersion++;
    if (still) m.stopNavigation();
    env.sound(m, still ? 'entity.creaking.freeze' : 'entity.creaking.unfreeze', 1, 1);
  }
  return false;
}

/** Its heart is gone, or the sun is up: it falls apart where it stands. */
export function tearDown(m: Mob, env: MobEnv): void {
  const c = m.creaking!;
  if (c.tearing) return;
  c.tearing = TEAR_TICKS;
  m.stopNavigation();
  m.extraVersion++;
  env.sound(m, 'entity.creaking.twitch', 1, 1);
}
