import type { Mob } from './Mob';
import { FloatGoal, LookAtPlayerGoal, RandomLookAroundGoal, StrollGoal, setMobGoals } from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal } from './monsters';

/**
 * Endermites (vanilla Endermite): one ender pearl in twenty lets one out
 * where its thrower stood. They bite, endermen cannot stand them, and two
 * minutes later they are gone, unless they have a name.
 */
export const MITE_TICKS = 2400;

setMobGoals('endermite', (m, env, goals, targets) => {
  goals.add(1, new FloatGoal(m, env));
  goals.add(2, new MeleeAttackGoal(m, env, 1, false));
  goals.add(3, new StrollGoal(m, env, 1));
  goals.add(7, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env, true));
  targets.add(2, new NearestPlayerTargetGoal(m, env));
});

export const miteGone = (m: Mob): boolean => m.age >= MITE_TICKS && !m.persistent && !m.customName;
