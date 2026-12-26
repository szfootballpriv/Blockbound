import { isFoe } from '../../mobs/defs';
import { AIR, IS_OPAQUE, IS_SOLID, SNOW, SNOW_BLOCK } from '../../world/blocks';
import type { World } from '../../world/World';
import type { Mob } from './Mob';
import { Goal, LOOK, LookAtPlayerGoal, MOVE, RandomLookAroundGoal, StrollGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal, targetOf } from './monsters';
import { NearestMobTargetGoal } from './tamable';

/**
 * Those of the snow: snow golems (vanilla SnowGolem), who leave snow where
 * they walk, pelt every monster with snowballs and melt where it is warm or
 * wet; and frostbites, the frozen dead of the ice caves, who throw balls of
 * ice from afar and come on with their hands when they have none left.
 */

/**
 * Throw something at a target now and then and keep it in sight (vanilla
 * RangedAttackGoal): the farther it is, the longer until the next one.
 */
export class PeltGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private wait = -1;
  private seen = 0;
  constructor(m: Mob, env: MobEnv, private speed: number, private every: readonly [number, number], private range: number, private loose: (p: MobPlayer) => void, private armed: () => boolean = () => true) { super(m, env); }
  canUse(): boolean { return this.armed() && targetOf(this.m, this.env) !== null; }
  start(): void { this.m.aggressive = true; }
  stop(): void { this.seen = 0; this.wait = -1; this.m.aggressive = false; }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (!p) return;
    const d = Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z), sees = this.env.canSee(m, p.x, p.eyeY, p.z);
    this.seen = sees ? this.seen + 1 : 0;
    if (d <= this.range && this.seen >= 5) m.stopNavigation();
    else if (!m.navigating || m.age % 10 === 0) m.navigateTo(this.env.world, p.x, p.y, p.z, this.speed);
    m.lookAt(p.x, p.eyeY, p.z, Math.PI / 6, Math.PI / 6);
    const pause = this.every[0] + (this.every[1] - this.every[0]) * Math.min(1, d / this.range);
    if (this.wait > 0) this.wait--;
    if (this.wait === 0 && sees) { this.loose(p); m.swingTime = 6; this.wait = Math.floor(pause); }
    else if (this.wait < 0) this.wait = Math.floor(pause);
  }
}

setMobGoals('snow_golem', (m, env, goals, targets) => {
  goals.add(1, new PeltGoal(m, env, 1.25, [20, 20], 10, (p) => {
    // vanilla SnowGolem.performRangedAttack.
    env.lob(m, p, 'blockbound:snowball', 1.6, 12);
    env.sound(m, 'entity.snow_golem.shoot', 1, 0.4 / (env.rand() * 0.4 + 0.8));
  }));
  goals.add(2, new StrollGoal(m, env, 1));
  goals.add(3, new LookAtPlayerGoal(m, env, 6));
  goals.add(4, new RandomLookAroundGoal(m, env));
  targets.add(1, new NearestMobTargetGoal(m, env, (o) => isFoe(o.def) && !o.def.thing, { mustSee: true }));
});

/** Where its feet have been lies snow, and warmth is the end of it (vanilla SnowGolem.aiStep). True: it melts. */
export function tickSnowGolem(m: Mob, env: MobEnv, warm: boolean): boolean {
  if (env.griefing) for (let i = 0; i < 4; i++) {
    const x = Math.floor(m.x + (i % 2 * 2 - 1) * 0.25), y = Math.floor(m.y), z = Math.floor(m.z + ((i >> 1) % 2 * 2 - 1) * 0.25), w = env.world;
    const under = w.getBlockOr(x, y - 1, z, AIR);
    if (w.getBlockOr(x, y, z, SNOW) === AIR && IS_SOLID[under] && IS_OPAQUE[under]) w.setBlock(x, y, z, SNOW);
  }
  return warm;
}

/** Two blocks of snow under a carved pumpkin just put at (x, y, z) (vanilla CarvedPumpkinBlock). */
export function snowBody(world: World, x: number, y: number, z: number): [number, number, number][] | null {
  return world.getBlock(x, y - 1, z) === SNOW_BLOCK && world.getBlock(x, y - 2, z) === SNOW_BLOCK ? [[x, y, z], [x, y - 1, z], [x, y - 2, z]] : null;
}

/** Hands, once it has thrown what it had. */
class ColdHandsGoal extends MeleeAttackGoal {
  canUse(): boolean { return this.m.held !== ICE_BALL && super.canUse(); }
  canContinue(): boolean { return this.m.held !== ICE_BALL && super.canContinue(); }
}
export const ICE_BALL = 'blockbound:ice_ball';

setMobGoals('frostbite', (m, env, goals, targets) => {
  goals.add(1, new PeltGoal(m, env, 1, [30, 50], 12, (p) => {
    env.lob(m, p, ICE_BALL, 1.5, 6);
    env.sound(m, 'entity.snowball.throw', 1, 0.4 / (env.rand() * 0.4 + 0.8));
  }, () => m.held === ICE_BALL));
  goals.add(2, new ColdHandsGoal(m, env, 1, false));
  goals.add(7, new StrollGoal(m, env, 1));
  goals.add(8, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env));
  targets.add(2, new NearestPlayerTargetGoal(m, env));
});
