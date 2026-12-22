import { AIR, HOST_INFESTED, INFESTED_HOST } from '../../world/blocks';
import { FloatGoal, Goal, MOVE, StrollGoal, setMobGoals, type MobEnv } from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal } from './monsters';
import type { Mob } from './Mob';

/**
 * Silverfish (vanilla Silverfish): they hide in stone that looks like any
 * other. One that is hurt and lives calls the rest out of the stone around
 * it; left alone, they slip back in.
 */

/** Ticks from the blow to the call (vanilla SilverfishWakeUpFriendsGoal.notifyHurt). */
export const ALARM_TICKS = 20;

/** Break infested blocks up to 5 up or down and 10 across, stopping after each one half the time (vanilla SilverfishWakeUpFriendsGoal). */
class WakeFriendsGoal extends Goal {
  readonly flags = 0;
  canUse(): boolean { return this.m.alarm > 0; }
  tick(): void {
    if (--this.m.alarm > 0) return;
    const w = this.env.world, x = Math.floor(this.m.x), y = Math.floor(this.m.y), z = Math.floor(this.m.z);
    // From its own height outwards, up before down: 0, 1, -1, 2, -2 ...
    const out = (n: number) => { const a = [0]; for (let i = 1; i <= n; i++) a.push(i, -i); return a; };
    const ys = out(5), across = out(10);
    for (const dy of ys) for (const dx of across) for (const dz of across) {
      if (INFESTED_HOST[w.getBlockOr(x + dx, y + dy, z + dz, AIR)] === undefined) continue;
      this.env.wakeBlock(x + dx, y + dy, z + dz);
      if (this.env.rand() < 0.5) return;
    }
  }
}

const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

/** With nobody to bite it wanders, or crawls into stone beside it (vanilla SilverfishMergeWithStoneGoal). */
class HideInStoneGoal extends StrollGoal {
  readonly flags = MOVE;
  private into: { x: number; y: number; z: number; to: number } | null = null;
  constructor(m: Mob, env: MobEnv) { super(m, env, 1, 10); }
  canUse(): boolean {
    this.into = null;
    if (this.m.target !== null || this.m.navigating) return false;
    if (this.env.griefing && Math.floor(this.env.rand() * 10) === 0) {
      const [dx, dy, dz] = SIDES[Math.floor(this.env.rand() * 6)];
      const x = Math.floor(this.m.x) + dx, y = Math.floor(this.m.y + 0.5) + dy, z = Math.floor(this.m.z) + dz;
      const to = HOST_INFESTED[this.env.world.getBlockOr(x, y, z, AIR)];
      if (to !== undefined) { this.into = { x, y, z, to }; return true; }
    }
    return super.canUse();
  }
  canContinue(): boolean { return this.into === null && super.canContinue(); }
  start(): void {
    const b = this.into;
    if (!b) { super.start(); return; }
    this.env.world.setBlock(b.x, b.y, b.z, b.to);
    this.env.vanish(this.m);
  }
}

setMobGoals('silverfish', (m, env, goals, targets) => {
  goals.add(1, new FloatGoal(m, env));
  goals.add(3, new WakeFriendsGoal(m, env));
  goals.add(4, new MeleeAttackGoal(m, env, 1, false));
  goals.add(5, new HideInStoneGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env, true));
  targets.add(2, new NearestPlayerTargetGoal(m, env));
});
