import type { Mob } from './Mob';
import {
  BreedGoal, Goal, GoalSelector, LookAtPlayerGoal, MoveToBlockGoal, PanicGoal, StrollGoal, TemptGoal, LOOK, MOVE, JUMP, setMobGoals, type MobEnv,
} from './goals';
import { NearestMobTargetGoal } from './tamable';
import { AIR, COLLISION, EGG_STATE, FLUID_KIND, FLUID_WATER, IS_SOLID, RED_SAND, SAND, TURTLE_EGGS, WATER } from '../../world/blocks';
import { SEA_LEVEL } from '../../world/constants';
import { familyOf } from '../../mobs/defs';
import type { World } from '../../world/World';

/**
 * Turtles (vanilla Turtle): at home on one beach all their life. They swim
 * far out, come back now and then - always to lay eggs, which they dig into
 * the sand there - and hatchlings scramble for the water while the undead
 * and half the animals of the land are after them.
 */
type Spot = { x: number; y: number; z: number };

const near2 = (m: Mob, s: Spot): number => (s.x + 0.5 - m.x) ** 2 + (s.y + 0.5 - m.y) ** 2 + (s.z + 0.5 - m.z) ** 2;
const isSand = (id: number): boolean => id === SAND || id === RED_SAND;
/** Where a turtle can be: in water, or on something solid. */
function restable(w: World, x: number, y: number, z: number): boolean {
  const id = w.getBlockOr(x, y, z, 1);
  if (FLUID_KIND[id]) return FLUID_KIND[id] === FLUID_WATER;
  return Number.isNaN(COLLISION[id * 6]) && IS_SOLID[w.getBlockOr(x, y - 1, z, AIR)] === 1;
}

/** A spot up to `h` blocks on and `v` up or down, within `angle` of the way to (tx, tz) (vanilla DefaultRandomPos.getPosTowards). */
function towards(m: Mob, env: MobEnv, h: number, v: number, tx: number, tz: number, angle: number): Spot | null {
  const to = Math.atan2(tz - m.z, tx - m.x);
  let best: Spot | null = null, value = -1;
  for (let i = 0; i < 10; i++) {
    const a = to + (2 * env.rand() - 1) * angle, d = Math.sqrt(env.rand()) * Math.SQRT2 * h;
    const dx = Math.cos(a) * d, dz = Math.sin(a) * d;
    if (Math.abs(dx) > h || Math.abs(dz) > h) continue;
    const x = Math.floor(m.x + dx), y = Math.floor(m.y) + Math.floor(env.rand() * (2 * v + 1)) - v, z = Math.floor(m.z + dz);
    if (!restable(env.world, x, y, z)) continue;
    // vanilla Turtle.getWalkTargetValue: water unless it is going home, and sand.
    const wet = FLUID_KIND[env.world.getBlockOr(x, y, z, AIR)] !== 0;
    const val = (wet && !m.goingHome) || isSand(env.world.getBlockOr(x, y - 1, z, AIR)) ? 10 : env.brightness(x, y, z) - 0.5;
    if (val > value) { value = val; best = { x, y, z }; }
  }
  return best;
}

/** Dig in and lay one to four eggs on the home beach (vanilla TurtleLayEggGoal). */
class LayEggGoal extends MoveToBlockGoal {
  constructor(m: Mob, env: MobEnv) { super(m, env, 1, 16); }
  protected valid(x: number, y: number, z: number): boolean {
    const w = this.env.world;
    return w.getBlockOr(x, y + 1, z, 1) === AIR && isSand(w.getBlockOr(x, y, z, AIR));
  }
  canUse(): boolean { return this.m.pregnant && near2(this.m, this.m.home!) < 81 && super.canUse(); }
  canContinue(): boolean { return this.m.pregnant && near2(this.m, this.m.home!) < 81 && super.canContinue(); }
  stop(): void { super.stop(); this.m.setLaying(0); }
  tick(): void {
    super.tick();
    const m = this.m;
    if (m.inWater || !this.reached) return;
    m.setLaying(m.laying + 1);
    if (m.laying <= 200) return;
    const p = this.pos!;
    this.env.world.setBlock(p.x, p.y + 1, p.z, TURTLE_EGGS[1 + Math.floor(this.env.rand() * 4)][0]);
    this.env.sound(m, 'entity.turtle.lay_egg', 0.3, 0.9 + Math.random() * 0.2);
    m.pregnant = false;
    m.setLaying(0);
    m.inLove = 600;
    m.persistent = true;
  }
}

/** On land with nothing to do there it makes for the water, a hatchling twice as fast (vanilla TurtleGoToWaterGoal). */
class GoToWaterGoal extends MoveToBlockGoal {
  protected recalcEvery = 160;
  private x0 = 0;
  private z0 = 0;
  start(): void { super.start(); this.x0 = this.m.x; this.z0 = this.m.z; }
  constructor(m: Mob, env: MobEnv) { super(m, env, m.baby ? 2 : 1, 24); }
  protected valid(x: number, y: number, z: number): boolean { return this.env.world.getBlockOr(x, y, z, AIR) === WATER; }
  canUse(): boolean {
    const m = this.m;
    return !m.inWater && (m.baby || (!m.goingHome && !m.pregnant)) && super.canUse();
  }
  canContinue(): boolean { return !this.m.inWater && super.canContinue(); }
  tick(): void {
    super.tick();
    // Its path is done with half of it still on the edge: slide on in, past the middle of that water.
    const m = this.m, p = this.pos!;
    if (m.navigating || (p.x + 0.5 - m.x) ** 2 + (p.z + 0.5 - m.z) ** 2 > 6) return;
    const dx = p.x + 0.5 - this.x0, dz = p.z + 0.5 - this.z0, d = Math.hypot(dx, dz) || 1;
    m.moveTo(p.x + 0.5 + dx / d, p.y, p.z + 0.5 + dz / d, 1);
  }
}

/** Home it goes, to lay or once in a while from far away (vanilla TurtleGoHomeGoal). */
class GoHomeGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private stuck = false;
  private close = 0;
  constructor(m: Mob, env: MobEnv) { super(m, env); }
  canUse(): boolean {
    const m = this.m;
    if (m.baby) return false;
    if (m.pregnant) return near2(m, m.home!) >= 49;
    return Math.floor(this.env.rand() * 700) === 0 && near2(m, m.home!) >= 4096;
  }
  start(): void { this.m.goingHome = true; this.stuck = false; this.close = 0; }
  stop(): void { this.m.goingHome = false; }
  canContinue(): boolean { return near2(this.m, this.m.home!) >= 49 && !this.stuck && this.close <= 600; }
  tick(): void {
    const m = this.m, h = m.home!, close = near2(m, h) < 256;
    if (close) this.close++;
    if (m.navigating) return;
    let to = towards(m, this.env, 16, 3, h.x + 0.5, h.z + 0.5, Math.PI / 10) ?? towards(m, this.env, 8, 7, h.x + 0.5, h.z + 0.5, Math.PI / 2);
    if (to && !close && this.env.world.getBlockOr(to.x, to.y, to.z, AIR) !== WATER) to = towards(m, this.env, 16, 5, h.x + 0.5, h.z + 0.5, Math.PI / 2);
    if (!to) { this.stuck = true; return; }
    m.navigateTo(this.env.world, to.x + 0.5, to.y, to.z + 0.5, 1);
  }
}

/** Long swims to nowhere in particular, up to 512 blocks off (vanilla TurtleTravelGoal). */
class TravelGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private to: Spot = { x: 0, y: 0, z: 0 };
  private stuck = false;
  constructor(m: Mob, env: MobEnv) { super(m, env); }
  canUse(): boolean { return !this.m.goingHome && !this.m.pregnant && this.m.inWater; }
  start(): void {
    const m = this.m, r = (n: number) => Math.floor(this.env.rand() * (2 * n + 1)) - n;
    let up = r(4);
    if (m.y + up > SEA_LEVEL - 1) up = 0;
    this.to = { x: m.x + r(512), y: m.y + up, z: m.z + r(512) };
    this.stuck = false;
  }
  tick(): void {
    const m = this.m;
    if (m.navigating) return;
    const to = towards(m, this.env, 16, 3, this.to.x, this.to.z, Math.PI / 10) ?? towards(m, this.env, 8, 7, this.to.x, this.to.z, Math.PI / 2);
    if (!to || !this.env.world.isLoadedAt(to.x - 34, to.z - 34) || !this.env.world.isLoadedAt(to.x + 34, to.z + 34)) { this.stuck = true; return; }
    m.navigateTo(this.env.world, to.x + 0.5, to.y, to.z + 0.5, 1);
  }
  canContinue(): boolean { return this.m.navigating && !this.stuck && !this.m.goingHome && this.m.inLove <= 0 && !this.m.pregnant; }
  stop(): void { this.m.stopNavigation(); }
}

class TurtleStrollGoal extends StrollGoal {
  canUse(): boolean { return !this.m.inWater && !this.m.goingHome && !this.m.pregnant && super.canUse(); }
}
class TurtleBreedGoal extends BreedGoal {
  canUse(): boolean { return !this.m.pregnant && super.canUse(); }
}

setMobGoals('turtle', (m, env, goals) => {
  goals.add(0, new PanicGoal(m, env, 1.2));
  goals.add(1, new TurtleBreedGoal(m, env, 1));
  goals.add(1, new LayEggGoal(m, env));
  goals.add(2, new TemptGoal(m, env, 1.1, m.def.tempt));
  goals.add(3, new GoToWaterGoal(m, env));
  goals.add(4, new GoHomeGoal(m, env));
  goals.add(7, new TravelGoal(m, env));
  goals.add(8, new LookAtPlayerGoal(m, env, 8));
  goals.add(9, new TurtleStrollGoal(m, env, 1, 100));
});

// --- Who is after them ------------------------------------------------------------------

/** Zombies seek out turtle eggs and jump on them until they break (vanilla ZombieAttackTurtleEggGoal). */
class StompEggsGoal extends MoveToBlockGoal {
  readonly flags = MOVE | JUMP | LOOK;
  protected accepted = 1.14;
  private ticks = 0;
  constructor(m: Mob, env: MobEnv) { super(m, env, 1, 24, 3); }
  protected valid(x: number, y: number, z: number): boolean {
    const w = this.env.world;
    return EGG_STATE[w.getBlockOr(x, y, z, AIR)] !== undefined && w.getBlockOr(x, y + 1, z, 1) === AIR && w.getBlockOr(x, y + 2, z, 1) === AIR;
  }
  canUse(): boolean { return this.env.griefing && super.canUse(); }
  start(): void { super.start(); this.ticks = 0; }
  stop(): void { super.stop(); this.m.fallDistance = 0; }
  tick(): void {
    super.tick();
    if (!this.reached) return;
    const m = this.m, p = this.pos!, w = this.env.world, id = w.getBlockOr(p.x, p.y, p.z, AIR);
    if (!EGG_STATE[id]) return;
    if (this.ticks > 0 && m.onGround) m.vy = 0.3;
    if (this.ticks % 2 === 0 && !m.onGround) m.vy = Math.min(m.vy, -0.3);
    if (this.ticks % 6 === 5) { this.env.blockBroken(p.x, p.y, p.z, id); this.env.sound(m, 'entity.zombie.destroy_egg', 0.5, 0.9 + Math.random() * 0.2); }
    if (this.ticks++ > 60) { this.env.blockBroken(p.x, p.y, p.z, id); this.env.sound(m, 'entity.turtle.egg_break', 0.7, 0.9 + Math.random() * 0.2); w.setBlock(p.x, p.y, p.z, AIR); }
  }
}

/** Hatchlings caught on land are prey (vanilla Turtle.BABY_ON_LAND_SELECTOR). */
const hatchling = (o: Mob): boolean => o.type === 'turtle' && o.baby && !o.inWater;
const HUNTERS: Partial<Record<string, number>> = { wolf: 6, fox: 4, cat: 1, ocelot: 1, skeleton: 3, stray: 3, bogged: 3 };

/** What other mobs do about turtles and their eggs, on top of their own goals. */
export function addTurtleGoals(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  const zombie = familyOf(m.type) === 'zombie';
  if (zombie) goals.add(4, new StompEggsGoal(m, env));
  const priority = zombie ? 5 : HUNTERS[m.type];
  if (priority !== undefined) targets.add(priority, new NearestMobTargetGoal(m, env, hatchling, { mustSee: true, wildOnly: m.type === 'wolf' || m.type === 'cat' }));
  // vanilla Drowned: axolotls too.
  if (m.type === 'drowned') targets.add(3, new NearestMobTargetGoal(m, env, (o) => o.type === 'axolotl' && !o.playDead, { mustSee: true }));
}
