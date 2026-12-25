import { FLUID_KIND, IS_SOLID } from '../../world/blocks';
import { FloatGoal, Goal, JUMP, LOOK, LookAtPlayerGoal, MOVE, RandomLookAroundGoal, StrollGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { HurtByTargetGoal, NearestPlayerTargetGoal, targetOf } from './monsters';
import { NearestMobTargetGoal } from './tamable';
import { longJump } from './goat';
import type { Mob } from './Mob';

/**
 * The breeze (vanilla BreezeAi): it draws breath and leaps about whoever it
 * fights, lands and shoots a ball of wind that throws them, and slides away
 * from those who come too near. Arrows and all that is thrown bounce off it.
 */
const DEG = Math.PI / 180;
/** Ticks: a breath before a leap; a breath before a shot and what follows it; between shots and between leaps. */
export const INHALE = 10, CHARGE = 15, RECOVER = 4, SHOT_PAUSE = 10, LEAP_PAUSE = 10, SLIDE_MOST = 40;
const NEAR = 4, FAR = 16;
type Act = 'inhale' | 'jump' | 'shoot' | 'rest' | 'slide' | null;

/** Where a leap may end: about the one it fights, more often behind them than not (vanilla BreezeUtil.randomPointBehindTarget). */
function landing(m: Mob, env: MobEnv, p: MobPlayer): { x: number; y: number; z: number } | null {
  const w = env.world, behind = Math.atan2(p.x - m.x, p.z - m.z) + (env.rand() - 0.5) * Math.PI / 2, d = NEAR + env.rand() * 4;
  const x = Math.floor(p.x + Math.sin(behind) * d), z = Math.floor(p.z + Math.cos(behind) * d), y0 = Math.floor(p.y);
  if (!w.isLoadedAt(x, z)) return null;
  for (const dy of [0, 1, -1, 2, -2, 3, -3]) {
    const y = y0 + dy;
    if (IS_SOLID[w.getBlockOr(x, y - 1, z, 0)] && !IS_SOLID[w.getBlockOr(x, y, z, 1)] && !IS_SOLID[w.getBlockOr(x, y + 1, z, 1)] && !FLUID_KIND[w.getBlockOr(x, y, z, 0)]) return { x, y, z };
  }
  return null;
}

export class BreezeGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  private act: Act = null;
  private time = 0;
  private shotAt = 0;
  private leapAt = 0;
  private stuck = 0;
  private v: { x: number; y: number; z: number } | null = null;
  canUse(): boolean { return targetOf(this.m, this.env) !== null; }
  canContinue(): boolean { return this.act !== null || this.canUse(); }
  start(): void { this.turn(null); this.stuck = 0; }
  stop(): void { this.turn(null); this.m.discardFriction = false; this.m.stopNavigation(); }
  private turn(act: Act): void { this.act = act; this.time = 0; this.m.setAct(act === 'rest' ? null : act); }

  tick(): void {
    const m = this.m, env = this.env, p = targetOf(m, env);
    this.time++;
    if (p) m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    if (this.act === 'jump') {
      if ((m.onGround && this.time > 2) || m.inWater || this.time > 100) {
        m.discardFriction = false; m.vx = m.vz = 0;
        env.sound(m, 'entity.breeze.land');
        this.leapAt = m.age + (m.hurtTime > 0 ? 2 : LEAP_PAUSE);
        this.turn(null);
      }
      return;
    }
    if (!p) { this.turn(null); return; }
    const d = Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z);
    switch (this.act) {
      case 'inhale':
        m.stopNavigation();
        if (this.time < INHALE) return;
        if (!this.v || !m.onGround) { this.turn(null); return; }
        m.yaw = Math.atan2(-this.v.x, -this.v.z);
        m.vx = this.v.x; m.vy = this.v.y; m.vz = this.v.z;
        m.discardFriction = true; m.onGround = false;
        env.sound(m, 'entity.breeze.jump');
        this.turn('jump');
        return;
      case 'shoot':
        m.stopNavigation();
        if (this.time < CHARGE) return;
        if (env.canSee(m, p.x, p.eyeY, p.z)) { env.wind?.(m, p); env.sound(m, 'entity.breeze.shoot'); }
        this.shotAt = m.age + SHOT_PAUSE;
        this.turn('rest');
        return;
      case 'rest': if (this.time >= RECOVER) this.turn(null); return;
      case 'slide':
        if (!m.navigating || this.time > SLIDE_MOST) { m.stopNavigation(); this.turn(null); }
        return;
      default:
    }
    if (!m.onGround && !m.inWater) return;
    const sees = env.canSee(m, p.x, p.eyeY, p.z);
    if (sees && d <= FAR && d > 2 && m.age >= this.shotAt) {
      // (It breathes in without moving while it takes aim.)
      env.sound(m, 'entity.breeze.inhale');
      this.turn('shoot');
      return;
    }
    if (m.onGround && m.age >= this.leapAt && !m.inWater) {
      for (let i = 0; i < 4; i++) {
        const to = landing(m, env, p), v = to && longJump(env.world, m, to, [40, 55, 60, 75, 80], 1.4);
        if (!v) continue;
        this.v = v;
        env.sound(m, 'entity.breeze.inhale');
        this.turn('inhale');
        return;
      }
      this.leapAt = m.age + LEAP_PAUSE;
    }
    if (d < NEAR || !sees || d > FAR || ++this.stuck > 40) {
      this.stuck = 0;
      // Away from someone near, else to where it can see them again.
      const away = d < NEAR, a = Math.atan2(m.x - p.x, m.z - p.z) + (env.rand() - 0.5) * 1.6, far = away ? 5 + env.rand() * 3 : 0;
      const tx = away ? p.x + Math.sin(a) * far : p.x, tz = away ? p.z + Math.cos(a) * far : p.z;
      m.navigateTo(env.world, tx, p.y, tz, 0.6);
      if (m.navigating) { env.sound(m, 'entity.breeze.slide'); this.turn('slide'); }
    }
  }
}

setMobGoals('breeze', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new BreezeGoal(m, env));
  goals.add(8, new StrollGoal(m, env, 0.6));
  goals.add(9, new LookAtPlayerGoal(m, env, 8));
  goals.add(10, new RandomLookAroundGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env, false));
  targets.add(2, new NearestPlayerTargetGoal(m, env));
  targets.add(3, new NearestMobTargetGoal(m, env, (o) => o.type === 'iron_golem', { mustSee: true }));
});
