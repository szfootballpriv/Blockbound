import type { Mob } from './Mob';
import {
  BreedGoal, FollowParentGoal, Goal, LookAtPlayerGoal, RandomLookAroundGoal, StrollGoal, TemptGoal, MOVE, LOOK, JUMP, setMobGoals, type MobEnv,
} from './goals';
import { MeleeAttackGoal } from './monsters';
import { NearestMobTargetGoal } from './tamable';
import { FindWaterGoal, SwimStrollGoal } from './frog';
import type { MobType } from '../../mobs/defs';

/**
 * Axolotls (vanilla Axolotl and AxolotlAi): they hunt fish and squid, fight
 * the drowned on sight, play dead when it goes badly and come round healed,
 * and lend their strength to a player who finishes off what they fight.
 */
/** How long it breathes out of water: 5 minutes (vanilla getMaxAirSupply 6000). */
export const AXOLOTL_AIR = 6000;
/** Playing dead lasts 10 seconds, and it hunts at most every 2 minutes. */
export const PLAY_DEAD_TICKS = 200;
export const HUNT_COOLDOWN = 2400;

/** vanilla #axolotl_hunt_targets. */
const PREY: ReadonlySet<MobType> = new Set<MobType>(['tropical_fish', 'pufferfish', 'salmon', 'cod', 'squid', 'glow_squid', 'tadpole']);
export const isPrey = (type: MobType): boolean => PREY.has(type);

/** Belly up and still, healing, until the 10 seconds are over (vanilla PlayDead). */
class PlayDeadGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  canUse(): boolean { return this.m.playDead > 0 && this.m.inWater; }
  start(): void { this.m.target = null; this.m.stopNavigation(); }
  stop(): void { this.m.setPlayDead(0); }
}

/** Fair game: in the water within 8 blocks, drowned always, prey when it has not hunted lately (vanilla AxolotlAttackablesSensor). */
class AxolotlTargetGoal extends NearestMobTargetGoal {
  constructor(m: Mob, env: MobEnv) {
    super(m, env, (o) => o.inWater && (o.type === 'drowned' || (m.huntWait <= 0 && PREY.has(o.type))) && (o.x - m.x) ** 2 + (o.y - m.y) ** 2 + (o.z - m.z) ** 2 <= 64, { mustSee: true });
  }
  canUse(): boolean { return this.m.playDead <= 0 && this.m.inLove <= 0 && super.canUse(); }
  canContinue(): boolean {
    const p = this.m.target ? this.env.player(this.m.target) : null;
    return this.m.playDead <= 0 && !!p?.mob?.inWater && super.canContinue();
  }
}

setMobGoals('axolotl', (m, env, goals, targets) => {
  goals.add(0, new PlayDeadGoal(m, env));
  goals.add(1, new BreedGoal(m, env, 0.2));
  goals.add(2, new TemptGoal(m, env, 0.5, m.def.tempt));
  goals.add(3, new MeleeAttackGoal(m, env, 0.6, true));
  goals.add(4, new FollowParentGoal(m, env, 0.6));
  goals.add(5, new FindWaterGoal(m, env, 0.5, 40));
  goals.add(6, new SwimStrollGoal(m, env, 0.5, 40));
  goals.add(6, new class extends StrollGoal { canUse(): boolean { return !this.m.inWater && super.canUse(); } }(m, env, 0.5, 60));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new AxolotlTargetGoal(m, env));
});
