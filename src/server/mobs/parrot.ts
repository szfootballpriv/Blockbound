import type { Mob } from './Mob';
import {
  FloatGoal, Goal, LookAtPlayerGoal, PanicGoal, LOOK, MOVE,
  setMobGoals, type GoalSelector, type MobEnv,
} from './goals';
import { FollowOwnerGoal, SitWhenOrderedToSitGoal, ownerOf } from './tamable';
import { BLOCKS, COLLISION, FLUID_KIND, IS_SOLID } from '../../world/blocks';

/**
 * The parrot (vanilla Parrot and its goals): it flies between trees, keeps
 * company with whatever other mob is about, and once tamed follows its
 * owner and rides on their shoulder.
 */

const DEG = Math.PI / 180;
/** Where a parrot likes to perch (vanilla ParrotWanderGoal.getTreePos: leaves and logs). */
const PERCH: ReadonlySet<number> = new Set(BLOCKS.filter((b) => b.name.endsWith('_leaves') || b.name.endsWith('_log')).map((b) => b.id));
/** Ticks off a shoulder before it may land on one again (vanilla ShoulderRidingEntity). */
export const SHOULDER_COOLDOWN = 100;

const openAir = (env: MobEnv, x: number, y: number, z: number): boolean => {
  const id = env.world.getBlockOr(x, y, z, 1);
  return Number.isNaN(COLLISION[id * 6]) && FLUID_KIND[id] === 0;
};

/**
 * A free spot in the air within `spread` radians of `yaw`, up to `reach`
 * blocks off and `rise` up or down of `lift`; one inside the ground moves up
 * out of it, by up to `clear` blocks more (vanilla HoverRandomPos, AirRandomPos).
 */
export function airSpot(m: Mob, env: MobEnv, yaw: number, spread: number, reach: number, rise: number, lift: number, clear = 1): { x: number; y: number; z: number } | null {
  const r = () => env.rand(), w = env.world;
  for (let i = 0; i < 10; i++) {
    const a = yaw + (r() * 2 - 1) * spread, d = Math.sqrt(r()) * reach;
    const x = Math.floor(m.x - Math.sin(a) * d), z = Math.floor(m.z - Math.cos(a) * d);
    if (!w.isLoadedAt(x, z)) continue;
    let y = Math.floor(m.y) + Math.floor(r() * (rise * 2 + 1)) - rise + lift;
    if (IS_SOLID[w.getBlockOr(x, y, z, 0)]) {
      let up = 0;
      while (up < 16 && IS_SOLID[w.getBlockOr(x, y, z, 0)]) { y++; up++; }
      y += Math.floor(r() * clear);
    }
    if (openAir(env, x, y, z)) return { x: x + 0.5, y, z: z + 0.5 };
  }
  return null;
}

/**
 * Fly somewhere now and then (vanilla WaterAvoidingRandomFlyingGoal and
 * ParrotWanderGoal): nearly always a perch on a tree within 3 blocks across
 * and 6 up or down, else a spot in the air ahead.
 */
export class FlyWanderGoal extends Goal {
  readonly flags = MOVE;
  private target: { x: number; y: number; z: number } | null = null;
  constructor(m: Mob, env: MobEnv, private speed: number, private perches: boolean) { super(m, env); }
  private perch(): { x: number; y: number; z: number } | null {
    const m = this.m, w = this.env.world;
    const bx = Math.floor(m.x), by = Math.floor(m.y), bz = Math.floor(m.z);
    for (let y = by - 6; y <= by + 6; y++) for (let z = bz - 3; z <= bz + 3; z++) for (let x = bx - 3; x <= bx + 3; x++) {
      if (x === bx && y === by && z === bz) continue;
      if (PERCH.has(w.getBlockOr(x, y - 1, z, 0)) && openAir(this.env, x, y, z) && openAir(this.env, x, y + 1, z)) return { x: x + 0.5, y, z: z + 0.5 };
    }
    return null;
  }
  /** vanilla HoverRandomPos: up to 8 blocks off within 90 degrees of where it looks, lifted clear of the ground. */
  private hover(): { x: number; y: number; z: number } | null {
    return airSpot(this.m, this.env, this.m.yaw, Math.PI / 2, 8, 7, 0, 3);
  }
  canUse(): boolean {
    if (Math.floor(this.env.rand() * 120) !== 0) return false;
    this.target = (this.perches && !this.m.inWater && this.env.rand() >= 0.001 ? this.perch() : null) ?? this.hover();
    return this.target !== null;
  }
  start(): void { const t = this.target!; this.m.navigateTo(this.env.world, t.x, t.y, t.z, this.speed); }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** Land on the owner's shoulder when touching them (vanilla LandOnOwnersShoulderGoal). */
class LandOnOwnersShoulderGoal extends Goal {
  readonly flags = 0;
  canUse(): boolean {
    const m = this.m;
    return m.tame && !m.orderedToSit && !m.sitting && m.shoulderWait > SHOULDER_COOLDOWN && ownerOf(m, this.env) !== null;
  }
  canContinue(): boolean { return this.canUse(); }
  tick(): void { this.env.sitOnShoulder(this.m); }
}

/** Tag along with any other mob within 7 blocks, keeping 3 away (vanilla FollowMobGoal). */
class FollowMobGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private other: Mob | null = null;
  private recalc = 0;
  constructor(m: Mob, env: MobEnv, private speed: number, private stop2: number, private range: number) { super(m, env); }
  canUse(): boolean {
    if ((this.m.age + this.m.id) % 2 !== 0) return false; // vanilla looks for goals every other tick
    const m = this.m, r = this.range;
    this.other = null;
    for (const o of this.env.mobsNear(m.x, m.y, m.z, r, r, r)) {
      if (o.type !== m.type && o.alive && !o.effects.has('invisibility')) { this.other = o; break; }
    }
    return this.other !== null;
  }
  private dist2(): number {
    const o = this.other!, m = this.m;
    return (m.x - o.x) ** 2 + (m.y - o.y) ** 2 + (m.z - o.z) ** 2;
  }
  canContinue(): boolean {
    const o = this.other;
    return !!o && o.alive && !o.removed && this.m.navigating && this.dist2() > this.stop2 * this.stop2;
  }
  start(): void { this.recalc = 0; }
  stop(): void { this.other = null; this.m.stopNavigation(); }
  tick(): void {
    const o = this.other!, m = this.m;
    m.lookAt(o.x, o.eyeY, o.z, 10 * DEG, 40 * DEG);
    if (--this.recalc > 0) return;
    this.recalc = 10;
    if (this.dist2() > this.stop2 * this.stop2) { m.navigateTo(this.env.world, o.x, o.y, o.z, this.speed); return; }
    m.stopNavigation();
    m.navigateTo(this.env.world, m.x - (o.x - m.x), m.y, m.z - (o.z - m.z), this.speed);
  }
}

/** vanilla Parrot.registerGoals. */
function registerParrot(m: Mob, env: MobEnv, goals: GoalSelector): void {
  goals.add(0, new PanicGoal(m, env, 1.25));
  goals.add(0, new FloatGoal(m, env));
  // vanilla picks goals every other tick, so its 2% chance to stop and stare is 1% here; it interrupts following.
  goals.add(1, new LookAtPlayerGoal(m, env, 8, 0.01));
  goals.add(2, new SitWhenOrderedToSitGoal(m, env));
  // vanilla stops a block short, which often leaves it just out of reach of the shoulder: here it comes all the way.
  goals.add(2, new FollowOwnerGoal(m, env, 1, 5, 0.5));
  goals.add(2, new FlyWanderGoal(m, env, 1, true));
  goals.add(3, new LandOnOwnersShoulderGoal(m, env));
  goals.add(3, new FollowMobGoal(m, env, 1, 3, 7));
}

setMobGoals('parrot', registerParrot);
