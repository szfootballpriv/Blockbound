import { CAMEL_FOOD } from '../../mobs/defs';
import {
  BreedGoal, FloatGoal, FollowParentGoal, Goal, JUMP, LookAtPlayerGoal, MOVE, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal,
  setMobGoals, type MobEnv,
} from './goals';
import type { Mob } from './Mob';

/**
 * Camels (vanilla Camel and CamelAi): they kneel for a rest now and then,
 * and get up again before they go anywhere; ridden, they stride, gallop
 * and dash (Mob.steer).
 */

/** Ticks to kneel and to get back up (vanilla SITDOWN_DURATION_TICKS and STANDUP_DURATION_TICKS). */
export const KNEEL_TICKS = 40;
export const RISE_TICKS = 52;
/** It keeps a pose at least this long (vanilla RandomSitting with minimalPoseTicks 20 seconds). */
const MIN_POSE = 400;

export function kneelTo(m: Mob, down: boolean): void {
  if (m.sitting === down || (m.kneel > 0 && m.kneel < 1)) return;
  m.sitting = down;
  m.poseSince = m.age;
  m.stopNavigation();
}

/** Pain, or a sudden pool of water, has it on its feet at once (vanilla standUpInstantly). */
export function standAtOnce(m: Mob): void {
  if (!m.sitting && m.kneel === 0) return;
  m.sitting = false;
  m.kneel = 0;
  m.poseSince = m.age;
}

export function tickCamel(m: Mob, env: MobEnv): void {
  void env;
  m.kneel = m.sitting ? Math.min(1, m.kneel + 1 / KNEEL_TICKS) : Math.max(0, m.kneel - 1 / RISE_TICKS);
  if (m.sitting && m.inWater) standAtOnce(m);
  if (m.dashWait > 0) {
    m.dashWait--;
    // Clients count along; they need only the start and the end.
    if (m.dashWait === 0) m.extraVersion++;
  }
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

setMobGoals('camel', (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 4));
  goals.add(2, new BreedGoal(m, env, 1));
  goals.add(3, new TemptGoal(m, env, 2.5, CAMEL_FOOD));
  goals.add(4, new FollowParentGoal(m, env, 2.5));
  goals.add(5, new KneelGoal(m, env));
  goals.add(6, new StrollGoal(m, env, 2, 80));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
});
