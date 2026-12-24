import type { Mob } from './Mob';
import {
  AvoidEntityGoal, BreedGoal, FloatGoal, Goal, LookAtPlayerGoal, PanicGoal, RandomLookAroundGoal, StrollGoal, JUMP, LOOK, MOVE, TARGET,
  setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { HurtByTargetGoal, LeapAtTargetGoal, MeleeAttackGoal } from './monsters';
import { familyOf, WOLF_FOOD, type MobType } from '../../mobs/defs';
import { BLOCKS, COLLISION, FLUID_KIND, IS_SOLID } from '../../world/blocks';

/**
 * Tamed animals and the wolf (vanilla TamableAnimal, Wolf and the goals they
 * share): sitting when told to, following the owner (and teleporting to
 * them when left far behind), fighting whoever hurts the owner or whatever
 * the owner hits, begging, and the wolf's hunting and anger.
 */

const DEG = Math.PI / 180;

/** Leaves: no pet teleports onto a treetop (vanilla TamableAnimal.canTeleportTo). */
const LEAVES: ReadonlySet<number> = new Set(BLOCKS.filter((b) => b.name.endsWith('_leaves')).map((b) => b.id));

/** The owner as a target view, if online and not a spectator. */
export function ownerOf(m: Mob, env: MobEnv): MobPlayer | null {
  return m.owner ? env.player(m.owner) : null;
}

/** Players and mobs, by id: is this one a mob? */
export const isMobId = (id: string) => id.startsWith('mob:');

/**
 * vanilla Wolf.wantsToAttack: never its owner, never another pet of the same
 * owner; players only when they could be harmed.
 */
export function wantsToAttack(m: Mob, t: MobPlayer): boolean {
  if (!t.attackable) return false;
  if (m.owner && t.id === m.owner) return false;
  const o = t.mob;
  if (o && o.tame && o.owner === m.owner) return false;
  if (o && o === m) return false;
  return true;
}

/** Sit while told to (vanilla SitWhenOrderedToSitGoal): not in water or in the air. */
export class SitWhenOrderedToSitGoal extends Goal {
  readonly flags = JUMP | MOVE;
  canUse(): boolean {
    const m = this.m;
    if (!m.tame || m.inWater || !m.onGround) return false;
    const owner = ownerOf(m, this.env);
    if (!owner) return m.orderedToSit;
    // It stands up while its owner, within 12 blocks, is under attack.
    const d2 = (owner.x - m.x) ** 2 + (owner.y - m.y) ** 2 + (owner.z - m.z) ** 2;
    if (d2 < 144 && this.env.combat(owner.id, 'hurtBy')) return false;
    return m.orderedToSit;
  }
  start(): void {
    this.m.stopNavigation();
    this.m.sitting = true;
  }
  stop(): void {
    this.m.sitting = false;
  }
}

/**
 * Follow the owner (vanilla FollowOwnerGoal): start when more than `start`
 * blocks away, stop within `stop`; every 10 ticks re-path, or teleport next
 * to the owner when 12 or more blocks behind.
 */
export class FollowOwnerGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private owner: MobPlayer | null = null;
  private recalc = 0;
  constructor(m: Mob, env: MobEnv, private speed: number, private start2: number, private stop2: number) {
    super(m, env);
    this.start2 = start2 * start2;
    this.stop2 = stop2 * stop2;
  }
  private dist2(o: MobPlayer): number {
    return (o.x - this.m.x) ** 2 + (o.y - this.m.y) ** 2 + (o.z - this.m.z) ** 2;
  }
  canUse(): boolean {
    const o = ownerOf(this.m, this.env);
    if (!o || this.m.orderedToSit || this.m.vehicle) return false;
    if (this.dist2(o) < this.start2) return false;
    this.owner = o;
    return true;
  }
  canContinue(): boolean {
    const o = ownerOf(this.m, this.env);
    if (!o || this.m.orderedToSit || this.m.vehicle) return false;
    this.owner = o;
    return this.dist2(o) > this.stop2;
  }
  start(): void { this.recalc = 0; }
  stop(): void { this.owner = null; this.m.stopNavigation(); }
  tick(): void {
    const o = this.owner!;
    this.m.lookAt(o.x, o.eyeY, o.z, 10 * DEG, 40 * DEG);
    if (--this.recalc > 0) return;
    this.recalc = 10;
    if (this.dist2(o) >= 144) this.teleportNear(o);
    else this.m.navigateTo(this.env.world, o.x, o.y, o.z, this.speed);
  }
  /**
   * vanilla TamableAnimal.tryToTeleportToOwner: ten tries at a spot within 3
   * blocks (1 up or down) of the owner, not right on top of them, standing
   * on a solid floor (leaves only for fliers), with room for the body.
   */
  private teleportNear(o: MobPlayer): void {
    const w = this.env.world;
    const ox = Math.floor(o.x), oy = Math.floor(o.y), oz = Math.floor(o.z);
    const r = (a: number, b: number) => a + Math.floor(this.env.rand() * (b - a + 1));
    for (let i = 0; i < 10; i++) {
      const dx = r(-3, 3), dy = r(-1, 1), dz = r(-3, 3);
      if (Math.abs(dx) < 2 && Math.abs(dz) < 2) continue;
      const x = ox + dx, y = oy + dy, z = oz + dz;
      const floor = w.getBlockOr(x, y - 1, z, 0);
      if (!IS_SOLID[floor] || (!this.m.flies && LEAVES.has(floor)) || COLLISION[floor * 6 + 4] < 1) continue;
      let free = true;
      for (let k = 0; k < Math.ceil(this.m.height); k++) {
        const id = w.getBlockOr(x, y + k, z, 0);
        if (!Number.isNaN(COLLISION[id * 6]) || FLUID_KIND[id] !== 0) { free = false; break; }
      }
      if (!free) continue;
      this.m.x = x + 0.5; this.m.y = y; this.m.z = z + 0.5;
      this.m.vx = this.m.vy = this.m.vz = 0;
      this.m.fallDistance = 0;
      this.m.stopNavigation();
      return;
    }
  }
}

/** Attack whatever just hurt the owner (vanilla OwnerHurtByTargetGoal). */
export class OwnerHurtByTargetGoal extends Goal {
  readonly flags = TARGET;
  private seen = -1;
  private attacker: string | null = null;
  canUse(): boolean {
    if (!this.m.tame || this.m.orderedToSit) return false;
    const o = ownerOf(this.m, this.env);
    const by = o && this.env.combat(o.id, 'hurtBy');
    if (!by || by.time === this.seen) return false;
    const t = this.env.player(by.id);
    if (!t || !wantsToAttack(this.m, t)) return false;
    this.attacker = t.id;
    return true;
  }
  start(): void {
    this.seen = this.env.combat(this.m.owner!, 'hurtBy')?.time ?? -1;
    this.m.target = this.attacker;
  }
  canContinue(): boolean { return keepTarget(this.m, this.env); }
  stop(): void { if (this.m.target === this.attacker) this.m.target = null; }
}

/** Attack whatever the owner just hit (vanilla OwnerHurtTargetGoal). */
export class OwnerHurtTargetGoal extends Goal {
  readonly flags = TARGET;
  private seen = -1;
  private victim: string | null = null;
  canUse(): boolean {
    if (!this.m.tame || this.m.orderedToSit) return false;
    const o = ownerOf(this.m, this.env);
    const hit = o && this.env.combat(o.id, 'hit');
    if (!hit || hit.time === this.seen) return false;
    const t = this.env.player(hit.id);
    if (!t || !wantsToAttack(this.m, t)) return false;
    this.victim = t.id;
    return true;
  }
  start(): void {
    this.seen = this.env.combat(this.m.owner!, 'hit')?.time ?? -1;
    this.m.target = this.victim;
  }
  canContinue(): boolean { return keepTarget(this.m, this.env); }
  stop(): void { if (this.m.target === this.victim) this.m.target = null; }
}

/** vanilla TargetGoal.canContinueToUse without the sight check: alive and in range. */
function keepTarget(m: Mob, env: MobEnv): boolean {
  if (!m.target) return false;
  const t = env.player(m.target);
  if (!t || !t.attackable) return false;
  const r = m.followRange;
  return (t.x - m.x) ** 2 + (t.y - m.y) ** 2 + (t.z - m.z) ** 2 <= r * r;
}

/**
 * Target the nearest mob of some kinds (vanilla NearestAttackableTargetGoal
 * for a mob class, and NonTameRandomTargetGoal when `wildOnly`): one try in
 * `interval` ticks, within the follow range and 4 blocks up or down.
 */
export class NearestMobTargetGoal extends Goal {
  readonly flags = TARGET;
  protected found: Mob | null = null;
  constructor(m: Mob, env: MobEnv, private accept: (o: Mob) => boolean, private opts: { interval?: number; mustSee?: boolean; wildOnly?: boolean } = {}) {
    super(m, env);
  }
  canUse(): boolean {
    if (this.opts.wildOnly && this.m.tame) return false;
    if (Math.floor(this.env.rand() * (this.opts.interval ?? 10)) !== 0) return false;
    const r = this.m.followRange;
    let best: Mob | null = null, bestD = r * r;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, r, 4 + this.m.height, r)) {
      if (o === this.m || !o.alive || !this.accept(o)) continue;
      const d = (o.x - this.m.x) ** 2 + (o.y - this.m.y) ** 2 + (o.z - this.m.z) ** 2;
      if (d >= bestD) continue;
      if (this.opts.mustSee && !this.env.canSee(this.m, o.x, o.eyeY, o.z)) continue;
      best = o; bestD = d;
    }
    this.found = best;
    return best !== null;
  }
  start(): void { this.m.target = `mob:${this.found!.id}`; }
  canContinue(): boolean {
    if (this.opts.wildOnly && this.m.tame) return false;
    return keepTarget(this.m, this.env);
  }
  stop(): void { this.m.target = null; }
}

/**
 * Target the player it is angry at (vanilla NearestAttackableTargetGoal for
 * players with NeutralMob.isAngryAt): one try in 10 ticks, in sight.
 */
export class AngryAtPlayerGoal extends Goal {
  readonly flags = TARGET;
  canUse(): boolean {
    const id = this.m.angryAt;
    if (!id || isMobId(id) || this.m.angerTime <= 0) return false;
    if (Math.floor(this.env.rand() * 10) !== 0) return false;
    const p = this.env.player(id);
    if (!p || !p.attackable) return false;
    const r = this.m.followRange;
    if ((p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 > r * r) return false;
    return this.env.canSee(this.m, p.x, p.eyeY, p.z);
  }
  start(): void { this.m.target = this.m.angryAt; }
  canContinue(): boolean { return this.m.angerTime > 0 && keepTarget(this.m, this.env); }
  stop(): void { this.m.target = null; }
}

/**
 * Beg (vanilla BegGoal): a player within `range` holding something it wants
 * - a bone, or its food - gets stared at with a tilted head for 2-4 seconds.
 */
export class BegGoal extends Goal {
  readonly flags = LOOK;
  private player: MobPlayer | null = null;
  private time = 0;
  constructor(m: Mob, env: MobEnv, private range: number, private wants: (item: string) => boolean) { super(m, env); }
  private interesting(p: MobPlayer): boolean {
    return !!p.held && this.wants(p.held);
  }
  canUse(): boolean {
    let best: MobPlayer | null = null, bestD = this.range * this.range;
    for (const p of this.env.players()) {
      const d = (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2;
      if (d < bestD && this.interesting(p)) { best = p; bestD = d; }
    }
    this.player = best;
    return best !== null;
  }
  canContinue(): boolean {
    const p = this.player ? this.env.player(this.player.id) : null;
    if (!p || this.time <= 0 || !this.interesting(p)) return false;
    this.player = p;
    return (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 <= this.range * this.range;
  }
  start(): void {
    this.m.interested = true;
    this.time = 40 + Math.floor(this.env.rand() * 40);
  }
  stop(): void {
    this.m.interested = false;
    this.player = null;
  }
  tick(): void {
    const p = this.player!;
    this.m.lookAt(p.x, p.eyeY, p.z, 10 * DEG, 40 * DEG);
    this.time--;
  }
}

/** Animals a wild wolf hunts (vanilla Wolf.PREY_SELECTOR: sheep, rabbits and foxes). */
const WOLF_PREY: ReadonlySet<MobType> = new Set<MobType>(['sheep', 'rabbit', 'fox']);

/** A wild wolf gives a llama a wide berth, the more so the stronger it is (vanilla WolfAvoidEntityGoal). */
class WaryOfLlamaGoal extends AvoidEntityGoal {
  constructor(m: Mob, env: MobEnv) {
    super(m, env, function* () {
      if (m.tame) return;
      for (const o of env.mobsNear(m.x, m.y, m.z, 24, 3, 24)) {
        if (o.steed?.strength && o.alive && o.steed.strength >= Math.floor(env.rand() * 5)) { const t = env.player(`mob:${o.id}`); if (t) yield t; }
      }
    }, 24, 1.5, 1.5);
  }
  start(): void { this.m.target = null; super.start(); }
}

/** vanilla Wolf.registerGoals: priorities and speeds as in the game. */
export function registerWolf(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  goals.add(1, new FloatGoal(m, env));
  // vanilla TamableAnimalPanicGoal: only fire and the like, never a fight.
  goals.add(1, new PanicGoal(m, env, 1.5, true));
  goals.add(2, new SitWhenOrderedToSitGoal(m, env));
  goals.add(3, new WaryOfLlamaGoal(m, env));
  goals.add(4, new LeapAtTargetGoal(m, env, 0.4));
  goals.add(5, new MeleeAttackGoal(m, env, 1, true));
  goals.add(6, new FollowOwnerGoal(m, env, 1, 10, 2));
  goals.add(7, new BreedGoal(m, env, 1));
  goals.add(8, new StrollGoal(m, env, 1));
  goals.add(9, new BegGoal(m, env, 8, (item) => item === 'blockbound:bone' || WOLF_FOOD.includes(item)));
  goals.add(10, new LookAtPlayerGoal(m, env, 8));
  goals.add(10, new RandomLookAroundGoal(m, env));
  targets.add(1, new OwnerHurtByTargetGoal(m, env));
  targets.add(2, new OwnerHurtTargetGoal(m, env));
  targets.add(3, new HurtByTargetGoal(m, env, true));
  targets.add(4, new AngryAtPlayerGoal(m, env));
  targets.add(5, new NearestMobTargetGoal(m, env, (o) => WOLF_PREY.has(o.type), { wildOnly: true }));
  targets.add(7, new NearestMobTargetGoal(m, env, (o) => familyOf(o.type) === 'skeleton', { mustSee: false }));
}

setMobGoals('wolf', registerWolf);
