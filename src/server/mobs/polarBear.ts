import {
  FloatGoal, FollowParentGoal, LookAtPlayerGoal, PanicGoal, RandomLookAroundGoal, StrollGoal,
  setMobGoals, type MobPlayer,
} from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal } from './monsters';
import { AngryAtPlayerGoal, NearestMobTargetGoal } from './tamable';

/**
 * The polar bear (vanilla PolarBear): leaves you alone until you hurt it or
 * come near its cub, rears up before it strikes, and hunts foxes.
 */

/** Rear up as the next blow comes (vanilla PolarBearMeleeAttackGoal). */
class BearAttackGoal extends MeleeAttackGoal {
  canUse(): boolean { return !this.m.baby && super.canUse(); }
  protected strike(p: MobPlayer, sees: boolean, d2: number): void {
    const m = this.m;
    if (this.cooldown <= 0 && this.inReach(p) && sees) { this.hit(p); m.standing = false; return; }
    if (d2 < (m.width + 3) ** 2) {
      if (this.cooldown <= 0) { m.standing = false; this.cooldown = 20; }
      if (this.cooldown <= 10) m.standing = true;
    } else { this.cooldown = 20; m.standing = false; }
  }
  stop(): void { this.m.standing = false; super.stop(); }
}

/** A hurt cub runs and does not fight, but every grown bear about comes (vanilla PolarBearHurtByTargetGoal). */
class BearHurtByGoal extends HurtByTargetGoal {
  start(): void { super.start(); if (this.m.baby) this.m.target = null; }
}

/** With a cub by its side it goes for players within 10 blocks (vanilla PolarBearAttackPlayersGoal). */
class GuardCubGoal extends NearestPlayerTargetGoal {
  protected get range(): number { return this.m.followRange * 0.5; }
  canUse(): boolean {
    const m = this.m;
    if (m.baby || this.env.rand() >= 0.5 || !super.canUse()) return false;
    for (const o of this.env.mobsNear(m.x, m.y, m.z, 8, 4, 8)) if (o.type === 'polar_bear' && o.baby && o.alive) return true;
    return false;
  }
}

class CubPanicGoal extends PanicGoal {
  canUse(): boolean { return this.m.baby && super.canUse(); }
}

setMobGoals('polar_bear', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new BearAttackGoal(m, env, 1.25, true));
  goals.add(1, new CubPanicGoal(m, env, 2));
  goals.add(1, new PanicGoal(m, env, 2, true));
  goals.add(4, new FollowParentGoal(m, env, 1.25));
  goals.add(5, new StrollGoal(m, env, 1));
  goals.add(6, new LookAtPlayerGoal(m, env, 6));
  goals.add(7, new RandomLookAroundGoal(m, env));
  targets.add(1, new BearHurtByGoal(m, env, true));
  targets.add(2, new GuardCubGoal(m, env));
  targets.add(3, new AngryAtPlayerGoal(m, env));
  targets.add(4, new NearestMobTargetGoal(m, env, (o) => !m.baby && o.type === 'fox', { mustSee: true }));
});
