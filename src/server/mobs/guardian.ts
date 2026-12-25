import { AIR, FLUID_KIND, FLUID_WATER } from '../../world/blocks';
import { yawTowards, type Mob } from './Mob';
import { Goal, LOOK, LookAtPlayerGoal, MOVE, RandomLookAroundGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { NearestPlayerTargetGoal, targetOf } from './monsters';
import { NearestMobTargetGoal } from './tamable';
import { SwimStrollGoal } from './frog';

/**
 * Guardians (vanilla Guardian and ElderGuardian): the watch of an ocean
 * monument. They hold whoever swims by in a beam that gathers strength for
 * four seconds (three for an elder's) and then strikes; their spikes hurt
 * whoever strikes them while they rest; and an elder lays a weariness on
 * everyone within fifty blocks.
 */
const dist2 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** How long the beam gathers (vanilla getAttackDuration). */
export const beamTicks = (m: Mob): number => (m.type === 'elder_guardian' ? 60 : 80);
/** Every minute an elder looks round for the brave (vanilla ElderGuardian.customServerAiStep). */
export const CURSE_EVERY = 1200, CURSE_RANGE = 50, CURSE_TICKS = 6000;

/** vanilla GuardianAttackGoal: still in the water, eyes on them, half a second before the beam, then the wait. */
class BeamGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private time = 0;
  canUse(): boolean { return targetOf(this.m, this.env) !== null; }
  canContinue(): boolean { const p = targetOf(this.m, this.env); return !!p && (this.m.type === 'elder_guardian' || dist2(p, this.m) > 9); }
  start(): void { this.time = -10; this.m.stopNavigation(); this.face(); }
  stop(): void { this.m.setBeam(null); this.m.target = null; }
  private face(): MobPlayer | null {
    const m = this.m, p = targetOf(m, this.env);
    if (p) { m.lookAt(p.x, p.eyeY, p.z, Math.PI / 2, Math.PI / 2); m.yaw = yawTowards(p.x - m.x, p.z - m.z); }
    return p;
  }
  tick(): void {
    const m = this.m, p = this.face();
    m.stopNavigation();
    if (!p) return;
    if (!this.env.canSee(m, p.x, p.eyeY, p.z)) { m.setBeam(null); m.target = null; return; }
    this.time++;
    if (this.time === 0) m.setBeam(p.id);
    else if (this.time >= beamTicks(m)) {
      const hard = this.env.difficulty() === 'hard';
      m.setBeam(null);
      m.blow = 1 + (hard ? 2 : 0) + (m.type === 'elder_guardian' ? 2 : 0);
      this.env.zap?.(m, p, m.blow);
      m.blow = null;
      this.env.attack(m, p);
      m.target = null;
    }
  }
}

/** It goes for players, squid and axolotls more than three blocks away (vanilla GuardianAttackSelector). */
class PreyGoal extends NearestPlayerTargetGoal {
  protected accepts(p: MobPlayer): boolean { return dist2(p, this.m) > 9; }
}

/** Back to the monument when it has gone astray (vanilla MoveTowardsRestrictionGoal, 16 blocks). */
class HomeGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    const h = this.m.home;
    return !!h && dist2({ x: h.x + 0.5, y: h.y, z: h.z + 0.5 }, this.m) > (this.m.type === 'elder_guardian' ? 100 : 400) && this.env.rand() < 0.05 && this.m.navigateTo(this.env.world, h.x + 0.5, h.y, h.z + 0.5, 1);
  }
  canContinue(): boolean { return this.m.navigating; }
}

for (const type of ['guardian', 'elder_guardian'] as const) setMobGoals(type, (m, env, goals, targets) => {
  goals.add(4, new BeamGoal(m, env));
  goals.add(5, new HomeGoal(m, env));
  goals.add(7, new SwimStrollGoal(m, env, 1, type === 'elder_guardian' ? 400 : 80));
  goals.add(8, new LookAtPlayerGoal(m, env, 8));
  goals.add(9, new RandomLookAroundGoal(m, env));
  targets.add(1, new PreyGoal(m, env));
  targets.add(1, new NearestMobTargetGoal(m, env, (o) => (o.type === 'squid' || o.type === 'glow_squid' || o.type === 'axolotl') && dist2(o, m) > 9, { mustSee: true }));
});

const wet = (env: MobEnv, x: number, y: number, z: number) => FLUID_KIND[env.world.getBlockOr(Math.floor(x), Math.floor(y), Math.floor(z), AIR)] === FLUID_WATER;

/** On dry land it flops about; an elder keeps its curse going (vanilla Guardian.aiStep, ElderGuardian.customServerAiStep). */
export function tickGuardian(m: Mob, env: MobEnv): void {
  if (!m.home) m.home = { x: Math.floor(m.x), y: Math.floor(m.y), z: Math.floor(m.z) };
  if (!m.inWater && m.onGround) {
    m.vy += 0.5; m.vx += (env.rand() * 2 - 1) * 0.4; m.vz += (env.rand() * 2 - 1) * 0.4;
    m.yaw = env.rand() * Math.PI * 2; m.onGround = false;
    env.sound(m, `entity.${m.type as 'guardian'}.flop`);
  }
  if (m.type === 'elder_guardian' && (m.age + m.id) % CURSE_EVERY === 0) {
    for (const p of env.players()) if (p.attackable && dist2(p, m) < CURSE_RANGE ** 2 && wet(env, m.x, m.y + 0.5, m.z)) env.curse?.(m, p.id);
  }
}

/** What its spikes do to whoever strikes it at rest (vanilla Guardian.hurt). */
export const spiky = (m: Mob): boolean => (m.type === 'guardian' || m.type === 'elder_guardian') && !m.navigating;
