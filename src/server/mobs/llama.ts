import { LLAMA_TEMPT, familyOf } from '../../mobs/defs';
import {
  BreedGoal, FloatGoal, FollowParentGoal, Goal, LOOK, LookAtPlayerGoal, MOVE, TARGET, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal,
  setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { BoltGoal } from './horse';
import { CaravanGoal } from './leash';
import { HurtByTargetGoal, targetOf } from './monsters';
import { NearestMobTargetGoal } from './tamable';
import type { Mob } from './Mob';

/**
 * Llamas (vanilla Llama): pack animals ridden but never steered. One that is
 * hurt spits back, once; all of them spit at wild wolves on sight.
 */

/** Keep its distance and spit every two seconds (vanilla RangedAttackGoal(1.25, 40, 20)). */
export class SpitGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private wait = -1;
  private seen = 0;
  constructor(m: Mob, env: MobEnv, private speed: number, private interval: number, private radius: number) { super(m, env); }
  canUse(): boolean { return targetOf(this.m, this.env) !== null; }
  canContinue(): boolean { return targetOf(this.m, this.env) !== null || this.m.navigating; }
  stop(): void { this.wait = -1; this.seen = 0; this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (!p) return;
    const d2 = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2, sees = this.env.canSee(m, p.x, p.eyeY, p.z);
    this.seen = sees ? this.seen + 1 : 0;
    if (d2 <= this.radius ** 2 && this.seen >= 5) m.stopNavigation();
    else if (!m.navigating || m.age % 10 === 0) m.navigateTo(this.env.world, p.x, p.y, p.z, this.speed);
    m.lookAt(p.x, p.eyeY, p.z, Math.PI / 6, Math.PI / 6);
    if (this.wait < 0) this.wait = this.interval;
    if (--this.wait > 0 || !sees || d2 > this.radius ** 2) return;
    this.wait = this.interval;
    m.yaw = m.headYaw = Math.atan2(-(p.x - m.x), -(p.z - m.z));
    this.fire(p);
  }
  protected fire(p: MobPlayer): void { this.env.spit(this.m, p); }
}

/** Spit back at whoever hurt it, once (vanilla LlamaHurtByTargetGoal). */
class SpitBackGoal extends HurtByTargetGoal {
  start(): void { this.m.didSpit = false; super.start(); }
  canContinue(): boolean {
    if (this.m.didSpit) { this.m.didSpit = false; return false; }
    return super.canContinue();
  }
}

/** It stands its ground while it has someone to spit at. */
class LlamaPanicGoal extends PanicGoal {
  canUse(): boolean { return this.m.target === null && !(this.m.lastHurtBy && this.m.age - this.m.lastHurtByTime < 5) && super.canUse(); }
}

export function llamaGoals(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new BoltGoal(m, env, 1.2));
  goals.add(2, new CaravanGoal(m, env, 2.1));
  goals.add(3, new SpitGoal(m, env, 1.25, 40, 20));
  goals.add(3, new LlamaPanicGoal(m, env, m.def.panicSpeed));
  goals.add(4, new BreedGoal(m, env, 1));
  goals.add(5, new TemptGoal(m, env, 1.25, LLAMA_TEMPT));
  goals.add(6, new FollowParentGoal(m, env, 1));
  goals.add(7, new StrollGoal(m, env, 0.7));
  goals.add(8, new LookAtPlayerGoal(m, env, 6));
  goals.add(9, new RandomLookAroundGoal(m, env));
  targets.add(1, new SpitBackGoal(m, env));
  // vanilla LlamaAttackWolfGoal: any wolf nobody has tamed.
  targets.add(2, new NearestMobTargetGoal(m, env, (o) => familyOf(o.type) === 'wolf' && !o.tame && (o.x - m.x) ** 2 + (o.z - m.z) ** 2 < 100, { interval: 16 }));
}
setMobGoals('llama', llamaGoals);

/** A trader's llamas turn on whoever hurts the trader (vanilla TraderLlamaDefendWanderingTraderGoal). */
class DefendTraderGoal extends Goal {
  readonly flags = TARGET;
  private at = -1;
  private foe(): string | null {
    const t = this.m.leashMob;
    return t?.type === 'wandering_trader' && t.alive && t.lastHurtBy !== null && t.lastHurtByTime !== this.at ? t.lastHurtBy : null;
  }
  canUse(): boolean { const f = this.foe(); return f !== null && !!this.env.player(f)?.attackable; }
  start(): void { this.m.target = this.foe(); this.at = this.m.leashMob!.lastHurtByTime; }
  canContinue(): boolean { return !this.m.didSpit && targetOf(this.m, this.env) !== null; }
  stop(): void { this.m.target = null; this.m.didSpit = false; }
}
setMobGoals('trader_llama', (m, env, goals, targets) => {
  llamaGoals(m, env, goals, targets);
  targets.add(1, new DefendTraderGoal(m, env));
});
