import type { Mob } from './Mob';
import {
  BreedGoal, FloatGoal, FollowParentGoal, Goal, LookAtPlayerGoal, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal,
  JUMP, LOOK, MOVE, setMobGoals, type MobEnv,
} from './goals';

/**
 * The armadillo (vanilla Armadillo and ArmadilloAi): curls into its shell
 * when the undead, someone running or whoever last hit it comes within 7
 * blocks, stays shut until they have gone, and sheds a scute now and then.
 */

/** Ticks it takes to curl up and to open again (vanilla ArmadilloState animation durations). */
export const ROLL_TICKS = 10;
export const UNROLL_TICKS = 30;
/** Ticks a scare lasts after the danger was last seen (vanilla DANGER_DETECTED_RECENTLY). */
export const DANGER_TICKS = 80;

/** Ticks to the next scute (vanilla pickNextScuteDropTime: 5-10 minutes). */
export const scutePause = (env: Pick<MobEnv, 'rand'>) => 6000 + Math.floor(env.rand() * 6000);

/** vanilla Armadillo.canStayRolledUp. */
const canCurl = (m: Mob) => m.fire <= 0 && !m.inWater && !m.inLava && !m.vehicle;

/** Something about to be afraid of (vanilla Armadillo.isScaredBy): within 7 blocks across and 2 up or down. */
export function scaredBySomething(m: Mob, env: MobEnv): boolean {
  const h = m.width / 2;
  const near = (x: number, y: number, z: number, half: number, height: number) => Math.abs(x - m.x) < h + 7 + half && Math.abs(z - m.z) < h + 7 + half
    && y < m.y + m.height + 2 && y + height > m.y - 2;
  for (const p of env.players()) if ((p.sprinting || p.id === m.lastHurtBy) && near(p.x, p.y, p.z, p.halfWidth ?? 0.3, p.height ?? 1.8)) return true;
  for (const o of env.mobsNear(m.x, m.y, m.z, 9, 5, 9)) {
    if (o !== m && o.alive && (o.def.undead || `mob:${o.id}` === m.lastHurtBy) && near(o.x, o.y, o.z, o.width / 2, o.height)) return true;
  }
  return false;
}

/** Curl up and stay so while there is danger about (vanilla ArmadilloBallUp). */
class BallUpGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  private time = 0;
  private peek = 0;
  canUse(): boolean { return this.m.danger > 0 && this.m.onGround && canCurl(this.m); }
  canContinue(): boolean { return this.m.roll !== 'idle' && canCurl(this.m); }
  start(): void {
    const m = this.m;
    m.stopNavigation();
    m.inLove = 0;
    m.roll = 'rolling';
    this.peek = 100 + Math.floor(this.env.rand() * 300);
    this.time = 0;
  }
  stop(): void { this.m.roll = 'idle'; }
  tick(): void {
    const m = this.m;
    this.time++;
    if (m.roll === 'rolling' && this.time >= ROLL_TICKS) m.roll = 'scared';
    else if (m.roll === 'scared' && m.danger < UNROLL_TICKS) { m.roll = 'unrolling'; this.time = 0; this.env.sound(m, 'entity.armadillo.unroll_start', 0.4); }
    // vanilla ArmadilloBallUp: every 5 to 20 seconds it looks out to see whether they are gone.
    else if (m.roll === 'scared' && --this.peek <= 0) { this.peek = 100 + Math.floor(this.env.rand() * 300); this.env.sound(m, 'entity.armadillo.peek', 0.4); }
    else if (m.roll === 'unrolling') {
      if (m.danger > UNROLL_TICKS) m.roll = 'scared';
      else if (this.time >= UNROLL_TICKS) m.roll = 'idle';
    }
  }
}

setMobGoals('armadillo', (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 2, true));
  goals.add(2, new BallUpGoal(m, env));
  goals.add(3, new BreedGoal(m, env, 1));
  goals.add(4, new TemptGoal(m, env, 1.25, m.def.tempt));
  goals.add(5, new FollowParentGoal(m, env, 1.25));
  goals.add(6, new StrollGoal(m, env, 1, 60));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
});
