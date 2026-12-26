import { isFoe } from '../../mobs/defs';
import type { Mob } from './Mob';
import {
  AvoidEntityGoal, BreedGoal, FloatGoal, LookAtPlayerGoal, MoveToBlockGoal, PanicGoal, StrollGoal, TemptGoal,
  setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { AIR, CARROTS, FARMLAND_MOISTURE } from '../../world/blocks';

/**
 * The rabbit (vanilla Rabbit): it only ever hops (Mob.def.hops), bolts from
 * players, wolves and monsters, follows carrots and dandelions, and raids
 * carrot patches.
 */

/** Growth stage of a carrot crop block, or -1. */
const carrotAge = (id: number) => CARROTS.indexOf(id);

/** Eat a grown carrot crop down a stage (vanilla Rabbit.RaidGardenGoal), at most every couple of seconds. */
export class RaidGardenGoal extends MoveToBlockGoal {
  constructor(m: Mob, env: MobEnv) { super(m, env, 0.7, 16); }
  canUse(): boolean {
    return this.env.griefing && this.m.carrotTicks <= 0 && super.canUse();
  }
  protected valid(x: number, y: number, z: number): boolean {
    const w = this.env.world;
    return FARMLAND_MOISTURE[w.getBlockOr(x, y, z, AIR)] >= 0 && carrotAge(w.getBlockOr(x, y + 1, z, AIR)) === CARROTS.length - 1;
  }
  tick(): void {
    super.tick();
    const p = this.pos!, w = this.env.world;
    this.m.lookAt(p.x + 0.5, p.y + 1, p.z + 0.5, 10 * Math.PI / 180, 40 * Math.PI / 180);
    if (!this.reached) return;
    const id = w.getBlockOr(p.x, p.y + 1, p.z, AIR), age = carrotAge(id);
    if (age !== CARROTS.length - 1) return;
    this.env.blockBroken(p.x, p.y + 1, p.z, id);
    w.setBlock(p.x, p.y + 1, p.z, CARROTS[age - 1]);
    this.m.carrotTicks = 40;
    this.retryIn(10);
  }
}

/** vanilla Rabbit.registerGoals: priorities, speeds and ranges as in the game. */
function registerRabbit(m: Mob, env: MobEnv, goals: GoalSelector): void {
  function* players(): Generator<MobPlayer> { for (const p of env.players()) if (p.attackable) yield p; }
  function* mobs(range: number, scary: (o: Mob) => boolean): Generator<MobPlayer> {
    for (const o of env.mobsNear(m.x, m.y, m.z, range, 3, range)) if (o.alive && scary(o)) yield env.view(o);
  }
  goals.add(1, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 2.2));
  goals.add(2, new BreedGoal(m, env, 0.8));
  goals.add(3, new TemptGoal(m, env, 1, m.def.tempt));
  goals.add(4, new AvoidEntityGoal(m, env, players, 8, 2.2, 2.2));
  goals.add(4, new AvoidEntityGoal(m, env, () => mobs(10, (o) => o.type === 'wolf'), 10, 2.2, 2.2));
  goals.add(4, new AvoidEntityGoal(m, env, () => mobs(4, (o) => isFoe(o.def)), 4, 2.2, 2.2));
  goals.add(5, new RaidGardenGoal(m, env));
  goals.add(6, new StrollGoal(m, env, 0.6));
  goals.add(11, new LookAtPlayerGoal(m, env, 10));
}

setMobGoals('rabbit', registerRabbit);
