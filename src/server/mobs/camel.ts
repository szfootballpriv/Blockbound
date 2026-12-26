import { CAMEL_FOOD } from '../../mobs/defs';
import {
  BreedGoal, FloatGoal, FollowParentGoal, Goal, JUMP, LookAtPlayerGoal, MOVE, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal,
  setMobGoals, type MobEnv,
} from './goals';
import type { Mob } from './Mob';
import { kneelTo, tickGait } from './stance';
export { KNEEL_TICKS, kneelTo, RISE_TICKS, standAtOnce } from './stance';

/**
 * Camels (vanilla Camel and CamelAi): they kneel for a rest now and then,
 * and get up again before they go anywhere; ridden, they stride, gallop
 * and dash (Mob.steer).
 */

/** It keeps a pose at least this long (vanilla RandomSitting with minimalPoseTicks 20 seconds). */
const MIN_POSE = 400;

export function tickCamel(m: Mob, env: MobEnv): void {
  void env;
  if (!m.reins) tickGait(m);
}

/** Kneel for a while when nothing calls it (vanilla CamelAi.RandomSitting). */
class KneelGoal extends Goal {
  readonly flags = MOVE | JUMP;
  canUse(): boolean {
    const m = this.m;
    if (m.sitting || m.kneel > 0) return true;
    return !m.inWater && m.onGround && !m.isVehicle && !m.baby && m.age - m.poseSince >= MIN_POSE && Math.floor(this.env.rand() * 240) === 0;
  }
  start(): void { if (this.m.kneel === 0) kneelTo(this.m, true); }
  canContinue(): boolean { return this.m.sitting || this.m.kneel > 0; }
  tick(): void {
    const m = this.m;
    if (m.sitting && m.kneel === 1 && (m.riders.length > 1 ? false : m.age - m.poseSince >= MIN_POSE && Math.floor(this.env.rand() * 240) === 0)) kneelTo(m, false);
  }
  /** Food, love or fright: up it gets. */
  stop(): void { if (this.m.sitting) kneelTo(this.m, false); }
}

for (const t of ['camel', 'camel_husk'] as const) setMobGoals(t, (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 4));
  if (t === 'camel') goals.add(2, new BreedGoal(m, env, 1));
  goals.add(3, new TemptGoal(m, env, 2.5, t === 'camel' ? CAMEL_FOOD : m.def.tempt));
  goals.add(4, new FollowParentGoal(m, env, 2.5));
  goals.add(5, new KneelGoal(m, env));
  goals.add(6, new StrollGoal(m, env, 2, 80));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
});
