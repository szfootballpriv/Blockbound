import type { Mob } from './Mob';
import { AvoidEntityGoal, FloatGoal, Goal, LookAtPlayerGoal, MOVE, RandomLookAroundGoal, StrollGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal, targetOf } from './monsters';

/**
 * Creepers (vanilla Creeper): silent until one stands within three blocks,
 * then it hisses and swells for a second and a half, and goes off. Whoever
 * gets seven blocks away or out of its sight in time lets it calm down again.
 * One struck by lightning goes off twice as hard; flint and steel sets any
 * of them off for good; cats and ocelots put them to flight.
 */
export interface CreeperData {
  /** 0 to 30: how far it is; and which way it goes, up (1) or down (-1). */
  swell: number;
  dir: 1 | -1;
  /** Set off with flint and steel or a fire charge: nothing stops it now. */
  lit: boolean;
  charged: boolean;
  /** Its blast has left a head already: one is all it gives. */
  spent?: boolean;
}
export const FUSE = 30;
export const CREEPER_POWER = 3;
export const newCreeper = (): CreeperData => ({ swell: 0, dir: -1, lit: false, charged: false });

/** vanilla SwellGoal. */
class SwellGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    const c = this.m.creeper!, p = targetOf(this.m, this.env);
    return c.dir > 0 || (!!p && gap2(this.m, p) < 9);
  }
  start(): void { this.m.stopNavigation(); }
  stop(): void { turn(this.m, -1); }
  tick(): void {
    const p = targetOf(this.m, this.env);
    turn(this.m, !p || gap2(this.m, p) > 49 || !this.env.canSee(this.m, p.x, p.eyeY, p.z) ? -1 : 1);
  }
}
const gap2 = (m: Mob, p: MobPlayer) => (m.x - p.x) ** 2 + (m.y - p.y) ** 2 + (m.z - p.z) ** 2;
function turn(m: Mob, dir: 1 | -1): void {
  const c = m.creeper!;
  if (c.dir === dir) return;
  c.dir = dir;
  m.extraVersion++;
}

/** It goes after people like the others, but never strikes (vanilla Creeper.doHurtTarget). */
class CreepUpGoal extends MeleeAttackGoal {
  protected strike(): void { /* its body is the weapon */ }
}

function* catsNear(m: Mob, env: MobEnv): Generator<MobPlayer> {
  for (const o of env.mobsNear(m.x, m.y, m.z, 6, 3, 6)) if ((o.type === 'cat' || o.type === 'ocelot') && o.alive) yield env.view(o);
}

setMobGoals('creeper', (m, env, goals, targets) => {
  goals.add(1, new FloatGoal(m, env));
  goals.add(2, new SwellGoal(m, env));
  goals.add(3, new AvoidEntityGoal(m, env, () => catsNear(m, env), 6, 1, 1.2));
  goals.add(4, new CreepUpGoal(m, env, 1, false));
  goals.add(5, new StrollGoal(m, env, 0.8));
  goals.add(6, new LookAtPlayerGoal(m, env, 8));
  goals.add(6, new RandomLookAroundGoal(m, env));
  targets.add(1, new NearestPlayerTargetGoal(m, env));
  targets.add(2, new HurtByTargetGoal(m, env));
});

/** One tick of its fuse (vanilla Creeper.tick); true: it goes off now. */
export function tickCreeper(m: Mob, env: MobEnv): boolean {
  const c = m.creeper!;
  if (c.lit) turn(m, 1);
  if (c.dir > 0 && c.swell === 0) env.sound(m, 'entity.creeper.primed', 1, 0.5);
  c.swell = Math.max(0, Math.min(FUSE, c.swell + c.dir));
  return c.swell >= FUSE;
}

/** Coming down from high brings it nearer to going off (vanilla Creeper.causeFallDamage). */
export function creeperFell(m: Mob, fell: number): void {
  const c = m.creeper!;
  c.swell = Math.min(FUSE - 5, c.swell + Math.floor(fell * 1.5));
}
