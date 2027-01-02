import { COLLISION, DOOR_STATE, FLUID_KIND, FLUID_WATER } from '../../world/blocks';
import { familyOf } from '../../mobs/defs';
import { CHARGE_AGAIN, CHARGE_HURTS, SPEAR_REACH, getItem, type ChargeInfo } from '../../inventory/items';
import type { Mob } from './Mob';
import {
  AvoidEntityGoal, FloatGoal, Goal, LookAtPlayerGoal, RandomLookAroundGoal, StrollGoal, JUMP, LOOK, MOVE, TARGET,
  setMonsterGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { randomWalkTarget } from './pathfinding';

/**
 * Hostile mob AI (vanilla Zombie, Spider and Skeleton registerGoals):
 * finding and keeping a target, chasing and hitting it, spiders leaping and
 * losing interest in daylight, skeletons strafing around a target while
 * they draw and loose arrows, and hiding from the sun.
 */

const DEG = Math.PI / 180;

/** Vanilla Mob DEFAULT_ATTACK_REACH: the attack box is the body grown by this much sideways. */
export const ATTACK_REACH = Math.sqrt(2.04) - 0.6;

/** Player size, for hit boxes (vanilla Player dimensions). */
const PLAYER_HALF = 0.3;
const PLAYER_HEIGHT = 1.8;

/**
 * Is the target inside the mob's attack box (vanilla
 * Mob.isWithinMeleeAttackRange)? A rider attacks from the box of its
 * vehicle and itself together (vanilla getAttackBoundingBox).
 */
export function inMeleeRange(m: Mob, p: MobPlayer): boolean {
  const ph = p.halfWidth ?? PLAYER_HALF, pt = p.height ?? PLAYER_HEIGHT;
  const v = m.vehicle;
  const h = Math.max(m.width, v ? v.width : 0) / 2 + ATTACK_REACH;
  const cx = v ? v.x : m.x, cz = v ? v.z : m.z;
  const y0 = v ? Math.min(v.y, m.y) : m.y, y1 = Math.max(m.y + m.height, v ? v.y + v.height : -Infinity);
  return p.x + ph > cx - h && p.x - ph < cx + h
    && p.z + ph > cz - h && p.z - ph < cz + h
    && p.y + pt > y0 && p.y < y1;
}

/** The mob's current target, if it is still a valid player. */
export function targetOf(m: Mob, env: MobEnv): MobPlayer | null {
  if (!m.target) return null;
  const p = env.player(m.target);
  return p && p.attackable ? p : null;
}

/**
 * Look for the nearest player in range (vanilla NearestAttackableTargetGoal
 * for players): every tick a 1-in-10 chance to look; the player must be in
 * the follow range (only 4 blocks up or down), visible, and sneaking players
 * are only noticed at 80% of the range. A target out of sight for 3 seconds,
 * out of range, or in creative mode is dropped.
 */
/** Whom a head on one's shoulders deceives: noticed from half as far (vanilla LivingEntity.getVisibilityPercent). */
const DISGUISE: Record<string, string> = { 'blockbound:skeleton_skull': 'skeleton', 'blockbound:zombie_head': 'zombie', 'blockbound:creeper_head': 'creeper', 'blockbound:piglin_head': 'piglin' };
export class NearestPlayerTargetGoal extends Goal {
  readonly flags = TARGET;
  private unseen = 0;
  private candidate: MobPlayer | null = null;
  constructor(m: Mob, env: MobEnv, private mustSee = true) { super(m, env); }
  canUse(): boolean {
    if (Math.floor(this.env.rand() * 10) !== 0) return false;
    const range = this.range;
    let best: MobPlayer | null = null, bestD = Infinity;
    for (const p of this.env.players()) {
      if (!p.attackable || !this.accepts(p)) continue;
      if (Math.abs(p.y - this.m.y) > 4 + this.m.height) continue;
      const r = Math.max(2, range * (p.visible ?? 1) * (p.hat && DISGUISE[p.hat] === this.m.type ? 0.5 : 1));
      const d = (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2;
      if (d > r * r || d >= bestD) continue;
      if (this.mustSee && !this.env.canSee(this.m, p.x, p.eyeY, p.z)) continue;
      best = p; bestD = d;
    }
    this.candidate = best;
    return best !== null;
  }
  /** How far it looks (vanilla getFollowDistance). */
  protected get range(): number { return this.m.followRange; }
  /** The goal's own condition on a target (vanilla targetConditions selector). */
  protected accepts(p: MobPlayer): boolean { void p; return true; }
  start(): void {
    this.m.target = this.candidate!.id;
    this.unseen = 0;
  }
  canContinue(): boolean {
    return keepTarget(this.m, this.env, this.mustSee, () => ++this.unseen, () => { this.unseen = 0; });
  }
  stop(): void {
    this.m.target = null;
  }
}

/** vanilla TargetGoal.canContinueToUse. */
function keepTarget(m: Mob, env: MobEnv, mustSee: boolean, unseen: () => number, seen: () => void): boolean {
  const p = targetOf(m, env);
  if (!p) return false;
  const range = m.followRange;
  if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2 > range * range) return false;
  if (mustSee) {
    if (env.canSee(m, p.x, p.eyeY, p.z)) seen();
    else if (unseen() > 60) return false;
  }
  return true;
}

/**
 * Turn on whoever hurt it (vanilla HurtByTargetGoal). A pet never turns on
 * its owner or on the owner's other pets (vanilla TamableAnimal.canAttack).
 * With `alertOthers`, others of its kind nearby that have no target and the
 * same owner (or none) join in.
 */
export class HurtByTargetGoal extends Goal {
  readonly flags = TARGET;
  private seenHurt = -1;
  private unseen = 0;
  constructor(m: Mob, env: MobEnv, private alertOthers = false) { super(m, env); }
  canUse(): boolean {
    const by = this.m.lastHurtBy;
    if (!by || this.m.lastHurtByTime === this.seenHurt) return false;
    const p = this.env.player(by);
    // Not the mob it rides or that rides it (vanilla: same vehicle).
    if (p?.mob && p.mob.rootVehicle === this.m.rootVehicle) return false;
    if (this.m.owner !== null && (by === this.m.owner || p?.mob?.owner === this.m.owner)) return false;
    return !!p && p.attackable;
  }
  start(): void {
    this.m.target = this.m.lastHurtBy;
    this.seenHurt = this.m.lastHurtByTime;
    this.unseen = 0;
    if (!this.alertOthers) return;
    const m = this.m, r = m.followRange, by = this.env.player(m.lastHurtBy!);
    if (m.def.wild && by?.mob?.type === m.type) return; // two of a kind settle it between them
    for (const o of this.env.mobsNear(m.x, m.y, m.z, r, 10, r)) {
      if (o === m || o.type !== m.type || o.target !== null || o.owner !== m.owner || o === by?.mob) continue;
      if ((o.type === 'polar_bear' || o.def.wild) && o.baby) continue; // vanilla: cubs stay out of it
      if (o.type === 'panda' && o.variant !== 'aggressive') continue;
      if (o.def.wild && !this.env.canSee(o, m.x, m.eyeY, m.z)) continue; // nor do those that see nothing of it
      o.target = m.lastHurtBy;
    }
  }
  canContinue(): boolean {
    return keepTarget(this.m, this.env, false, () => ++this.unseen, () => { this.unseen = 0; });
  }
  stop(): void {
    this.m.target = null;
  }
}

/** Spiders only pick fights in the dark (vanilla Spider.SpiderTargetGoal). */
export class SpiderTargetGoal extends NearestPlayerTargetGoal {
  canUse(): boolean {
    if (this.env.brightness(Math.floor(this.m.x), Math.floor(this.m.eyeY), Math.floor(this.m.z)) >= 0.5) return false;
    return super.canUse();
  }
}

/**
 * Chase the target and hit it (vanilla MeleeAttackGoal): re-plan the path
 * every 4-10 ticks (less often when far or unreachable), hit once the
 * target is in the attack box and in sight, then wait 20 ticks.
 * Zombies give up when the target is out of sight; spiders keep going.
 */
export class MeleeAttackGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private repath = 0;
  protected cooldown = 0;
  private lastCheck = -100;
  private pathed: { x: number; y: number; z: number } | null = null;
  constructor(m: Mob, env: MobEnv, private speed: number, private followUnseen: boolean) { super(m, env); }
  canUse(): boolean {
    // vanilla: at most one attempt a second.
    if (this.m.age - this.lastCheck < 20) return false;
    this.lastCheck = this.m.age;
    const p = targetOf(this.m, this.env);
    if (!p) return false;
    return this.m.navigateTo(this.env.world, p.x, p.y, p.z, this.speed) || inMeleeRange(this.m, p);
  }
  canContinue(): boolean {
    const p = targetOf(this.m, this.env);
    if (!p) return false;
    if (!this.followUnseen) return this.m.navigating || inMeleeRange(this.m, p);
    return true;
  }
  start(): void {
    this.m.aggressive = true;
    this.repath = 0;
    this.cooldown = 0;
    this.pathed = null;
  }
  stop(): void {
    this.m.aggressive = false;
    this.m.stopNavigation();
    if (!targetOf(this.m, this.env)) this.m.target = null;
  }
  tick(): void {
    const p = targetOf(this.m, this.env);
    if (!p) return;
    this.m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    const d2 = (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2;
    this.repath = Math.max(this.repath - 1, 0);
    const sees = this.env.canSee(this.m, p.x, p.eyeY, p.z);
    const moved = !this.pathed || (p.x - this.pathed.x) ** 2 + (p.y - this.pathed.y) ** 2 + (p.z - this.pathed.z) ** 2 >= 1;
    if ((this.followUnseen || sees) && this.repath <= 0 && (moved || this.env.rand() < 0.05)) {
      this.pathed = { x: p.x, y: p.y, z: p.z };
      this.repath = 4 + Math.floor(this.env.rand() * 7);
      if (d2 > 1024) this.repath += 10;
      else if (d2 > 256) this.repath += 5;
      if (!this.m.navigateTo(this.env.world, p.x, p.y, p.z, this.speed)) this.repath += 15;
    }
    this.cooldown = Math.max(this.cooldown - 1, 0);
    this.strike(p, sees, d2);
    // Zombies raise their arms when a hit is near (vanilla ZombieAttackGoal).
    if (familyOf(this.m.type) === 'zombie') this.m.aggressive = this.cooldown < 10;
  }
  /** vanilla checkAndPerformAttack. */
  protected strike(p: MobPlayer, sees: boolean, d2: number): void {
    void d2;
    if (this.cooldown <= 0 && this.inReach(p) && sees) this.hit(p);
  }
  protected inReach(p: MobPlayer): boolean { return inMeleeRange(this.m, p); }
  protected hit(p: MobPlayer): void {
    this.cooldown = 20;
    this.m.swingTime = 6;
    this.env.event(this.m, 'attack');
    this.env.attack(this.m, p);
  }
}

/** Spiders let go of a target now and then in daylight (vanilla Spider.SpiderAttackGoal). */
export class SpiderAttackGoal extends MeleeAttackGoal {
  canContinue(): boolean {
    const b = this.env.brightness(Math.floor(this.m.x), Math.floor(this.m.eyeY), Math.floor(this.m.z));
    if (b >= 0.5 && Math.floor(this.env.rand() * 100) === 0) { this.m.target = null; return false; }
    return super.canContinue();
  }
}

/**
 * Pounce at a target 2-4 blocks away (vanilla LeapAtTargetGoal): a hop of
 * 0.4 up and 0.4 towards it, plus a fifth of its current motion.
 */
export class LeapAtTargetGoal extends Goal {
  readonly flags = JUMP | MOVE;
  constructor(m: Mob, env: MobEnv, private yd: number) { super(m, env); }
  canUse(): boolean {
    const p = targetOf(this.m, this.env);
    if (!p || !this.m.onGround) return false;
    const d2 = (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2;
    if (d2 < 4 || d2 > 16) return false;
    return Math.floor(this.env.rand() * 5) === 0;
  }
  canContinue(): boolean {
    return !this.m.onGround;
  }
  start(): void {
    const p = targetOf(this.m, this.env)!;
    let dx = p.x - this.m.x, dz = p.z - this.m.z;
    const len = Math.hypot(dx, dz);
    if (len > 1e-4) { dx = dx / len * 0.4 + this.m.vx * 0.2; dz = dz / len * 0.4 + this.m.vz * 0.2; }
    this.m.vx = dx; this.m.vz = dz;
    this.m.vy = this.yd;
  }
}

/**
 * The skeleton's bow (vanilla RangedBowAttackGoal): close in until the
 * target is within 15 blocks and has been in sight for a second, then
 * strafe around it - switching direction now and then, backing off when
 * closer than a quarter of the range - while drawing the bow for a full
 * second and loosing; then wait 2 seconds (1 on Hard).
 */
export class RangedBowAttackGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private seeTime = 0;
  private attackTime = -1;
  private strafingTime = -1;
  private clockwise = false;
  private backwards = false;
  constructor(m: Mob, env: MobEnv, private speed: number, private radius: number) { super(m, env); }
  private get interval(): number {
    // (Slower than vanilla's 20 and 40, as players asked.)
    const hard = this.env.difficulty() === 'hard';
    if (this.m.type === 'parched') return hard ? 70 : 90; // vanilla Parched: slower still
    if (this.m.type === 'bogged') return hard ? 60 : 80; // vanilla Bogged: slower with its poison arrows
    return hard ? 40 : 60;
  }
  canUse(): boolean {
    // vanilla AbstractSkeleton.reassessWeaponGoal: the bow goal only while holding a bow.
    return this.m.held === 'blockbound:bow' && targetOf(this.m, this.env) !== null;
  }
  canContinue(): boolean {
    return this.m.held === 'blockbound:bow' && (targetOf(this.m, this.env) !== null || this.m.navigating);
  }
  start(): void {
    this.m.aggressive = true;
  }
  stop(): void {
    this.m.aggressive = false;
    this.seeTime = 0;
    this.attackTime = -1;
    this.m.drawTicks = -1;
    this.m.stopNavigation();
  }
  tick(): void {
    const p = targetOf(this.m, this.env);
    if (!p) return;
    const m = this.m;
    const d2 = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2;
    const sees = this.env.canSee(m, p.x, p.eyeY, p.z);
    if (sees !== this.seeTime > 0) this.seeTime = 0;
    this.seeTime += sees ? 1 : -1;
    const r2 = this.radius * this.radius;
    if (d2 <= r2 && this.seeTime >= 20) {
      m.stopNavigation();
      this.strafingTime++;
    } else {
      if (m.age % 10 === 0 || !m.navigating) m.navigateTo(this.env.world, p.x, p.y, p.z, this.speed);
      this.strafingTime = -1;
    }
    if (this.strafingTime >= 20) {
      if (this.env.rand() < 0.3) this.clockwise = !this.clockwise;
      if (this.env.rand() < 0.3) this.backwards = !this.backwards;
      this.strafingTime = 0;
    }
    if (this.strafingTime > -1) {
      if (d2 > r2 * 0.75) this.backwards = false;
      else if (d2 < r2 * 0.25) this.backwards = true;
      m.strafeAt(this.backwards ? -0.5 : 0.5, this.clockwise ? 0.5 : -0.5, 0.25);
      m.faceTowards(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    } else {
      m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    }
    if (m.drawTicks >= 0) {
      if (!sees && this.seeTime < -60) m.drawTicks = -1;
      else if (sees) {
        m.drawTicks++;
        if (m.drawTicks >= 20) {
          m.drawTicks = -1;
          this.env.shoot(m, p, bowPower(20));
          this.attackTime = this.interval;
        }
      } else m.drawTicks++;
    } else if (--this.attackTime <= 0 && this.seeTime >= -60) {
      m.drawTicks = 0;
    }
  }
}

/** vanilla BowItem.getPowerForTime: how hard a bow drawn for `ticks` shoots (0..1). */
export function bowPower(ticks: number): number {
  let f = ticks / 20;
  f = (f * f + f * 2) / 3;
  return Math.min(1, f);
}

/**
 * Burning in daylight with no target, run for shade (vanilla FleeSunGoal):
 * a nearby spot the sky cannot reach, picked from ten tries.
 */
export class FleeSunGoal extends Goal {
  readonly flags = MOVE;
  private spot: { x: number; y: number; z: number } | null = null;
  constructor(m: Mob, env: MobEnv, private speed: number) { super(m, env); }
  canUse(): boolean {
    const m = this.m;
    if (m.target !== null || !this.env.isDay() || m.fire <= 0) return false;
    if (!this.env.seesSky(Math.floor(m.x), Math.floor(m.eyeY), Math.floor(m.z))) return false;
    this.spot = randomWalkTarget(this.env.world, m, () => this.env.rand(), 10, 3,
      (x, y, z) => (this.env.seesSky(x, y, z) ? -1 : 1), false);
    return this.spot !== null && !this.env.seesSky(this.spot.x, this.spot.y, this.spot.z);
  }
  canContinue(): boolean {
    return this.m.navigating;
  }
  start(): void {
    const s = this.spot!;
    this.m.navigateTo(this.env.world, s.x, s.y, s.z, this.speed);
  }
  stop(): void {
    this.m.stopNavigation();
  }
}

/**
 * Keep out of the sun by day (vanilla RestrictSunGoal): no flags of its
 * own, it only makes the mob's paths stop short of sunlit ground.
 */
export class RestrictSunGoal extends Goal {
  readonly flags = 0;
  canUse(): boolean { return this.env.isDay(); }
  start(): void { this.m.avoidSun = (x, y, z) => this.env.seesSky(x, y, z); }
  stop(): void { this.m.avoidSun = null; }
}

/** A skeleton without a bow fights hand to hand (vanilla AbstractSkeleton meleeGoal, speed 1.2). */
export class SkeletonMeleeGoal extends MeleeAttackGoal {
  canUse(): boolean { return this.m.held !== 'blockbound:bow' && super.canUse(); }
  canContinue(): boolean { return this.m.held !== 'blockbound:bow' && super.canContinue(); }
}

/** Ticks a zombie takes to break a door down (vanilla BreakDoorGoal DEFAULT_DOOR_BREAK_TIME). */
export const DOOR_BREAK_TICKS = 240;

/**
 * Zombies break wooden doors on Hard (vanilla BreakDoorGoal and
 * DoorInteractGoal): a zombie that can break doors, bumping into a closed
 * wooden door on its path, hammers on it for 12 seconds, cracking it as it
 * goes, then knocks it down. It gives up when it walks away (more than 2
 * blocks from the door) or the door opens.
 */
export class BreakDoorGoal extends Goal {
  readonly flags = 0;
  private door: { x: number; y: number; z: number } | null = null;
  private time = 0;
  private stage = -1;
  canUse(): boolean {
    if (!this.m.canBreakDoors || this.env.difficulty() !== 'hard' || !this.m.horizontalCollision) return false;
    this.door = this.findDoor();
    return this.door !== null;
  }
  /** The closed wooden door just ahead on its path, or at its own feet (vanilla DoorInteractGoal.canUse). */
  private findDoor(): { x: number; y: number; z: number } | null {
    const m = this.m, path = m.path;
    if (path) {
      for (let i = 0; i < Math.min(m.pathIndex + 2, path.length); i++) {
        const n = path[i];
        const c = { x: n.x, y: n.y + 1, z: n.z };
        if ((c.x + 0.5 - m.x) ** 2 + (c.y - m.y) ** 2 + (c.z + 0.5 - m.z) ** 2 > 2.25) continue;
        if (this.closedDoor(c.x, c.y, c.z)) return c;
      }
    }
    const c = { x: Math.floor(m.x), y: Math.floor(m.y) + 1, z: Math.floor(m.z) };
    return this.closedDoor(c.x, c.y, c.z) ? c : null;
  }
  private closedDoor(x: number, y: number, z: number): boolean {
    const st = DOOR_STATE[this.env.world.getBlock(x, y, z)];
    return !!st && !st.open && st.kind !== 'iron';
  }
  canContinue(): boolean {
    const d = this.door;
    if (!d || this.time > DOOR_BREAK_TICKS || this.env.difficulty() !== 'hard') return false;
    // vanilla isOpen check and closerToCenterThan(pos, 2.0).
    return this.closedDoor(d.x, d.y, d.z) && (d.x + 0.5 - this.m.x) ** 2 + (d.y + 0.5 - this.m.y) ** 2 + (d.z + 0.5 - this.m.z) ** 2 < 4;
  }
  start(): void {
    this.time = 0;
    this.stage = -1;
  }
  stop(): void {
    const d = this.door;
    if (d) this.env.doorProgress(this.m, d.x, d.y, d.z, -1);
    this.door = null;
  }
  tick(): void {
    const d = this.door!;
    if (Math.floor(this.env.rand() * 20) === 0) {
      this.env.doorBang(d.x, d.y, d.z);
      if (this.m.swingTime <= 0) { this.m.swingTime = 6; this.env.event(this.m, 'attack'); }
    }
    this.time++;
    const stage = Math.floor(this.time / DOOR_BREAK_TICKS * 10);
    if (stage !== this.stage) { this.env.doorProgress(this.m, d.x, d.y, d.z, stage); this.stage = stage; }
    if (this.time === DOOR_BREAK_TICKS && this.env.difficulty() === 'hard') {
      this.env.doorProgress(this.m, d.x, d.y, d.z, -1);
      this.env.breakDoor(d.x, d.y, d.z);
    }
  }
}

// --- Drowned -----------------------------------------------------------------------

/** vanilla Drowned.okTarget: by day a drowned only goes for what is in the water. */
function drownedOk(env: MobEnv, p: MobPlayer | null): boolean {
  return !!p && (!env.isDay() || env.inWater(p));
}

const isWater = (env: MobEnv, x: number, y: number, z: number) => FLUID_KIND[env.world.getBlockOr(x, y, z, 0)] === FLUID_WATER;

/** vanilla NearestAttackableTargetGoal(Player) with the okTarget selector. */
export class DrownedTargetGoal extends NearestPlayerTargetGoal {
  protected accepts(p: MobPlayer): boolean { return drownedOk(this.env, p); }
}

/** vanilla DrownedAttackGoal: a zombie's attack, only while the target is fair game. */
export class DrownedAttackGoal extends MeleeAttackGoal {
  canUse(): boolean { return drownedOk(this.env, targetOf(this.m, this.env)) && super.canUse(); }
  canContinue(): boolean { return drownedOk(this.env, targetOf(this.m, this.env)) && super.canContinue(); }
}

/**
 * vanilla DrownedTridentAttackGoal (a RangedAttackGoal): the arm with the
 * trident raised, it comes within ten blocks and throws every two seconds.
 */
export class DrownedTridentGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private wait = -1;
  private seeTime = 0;
  constructor(m: Mob, env: MobEnv, private speed: number, private radius: number) { super(m, env); }
  canUse(): boolean { return this.m.held === 'blockbound:trident' && drownedOk(this.env, targetOf(this.m, this.env)); }
  canContinue(): boolean { return this.canUse(); }
  start(): void { this.m.aggressive = true; this.m.drawTicks = 0; }
  stop(): void { this.m.aggressive = false; this.m.drawTicks = -1; this.seeTime = 0; this.wait = -1; this.m.stopNavigation(); }
  tick(): void {
    const { m, env } = this, p = targetOf(m, env);
    if (!p) return;
    const d2 = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2, sees = env.canSee(m, p.x, p.eyeY, p.z);
    this.seeTime = sees ? this.seeTime + 1 : 0;
    if (d2 <= this.radius * this.radius && this.seeTime >= 5) m.stopNavigation();
    else if (m.age % 10 === 0 || !m.navigating) m.navigateTo(env.world, p.x, p.y, p.z, this.speed);
    m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    if (--this.wait === 0) { if (sees && d2 <= this.radius * this.radius) env.throwTrident(m, p); this.wait = 40; }
    else if (this.wait < 0) this.wait = 40;
  }
}

/** vanilla DrownedGoToWaterGoal: caught on land by day, it heads for water within ten blocks. */
export class DrownedGoToWaterGoal extends Goal {
  readonly flags = MOVE;
  private spot: { x: number; y: number; z: number } | null = null;
  constructor(m: Mob, env: MobEnv, private speed: number) { super(m, env); }
  canUse(): boolean {
    if (!this.env.isDay() || this.m.inWater) return false;
    const r = () => this.env.rand();
    const bx = Math.floor(this.m.x), by = Math.floor(this.m.y), bz = Math.floor(this.m.z);
    this.spot = null;
    for (let i = 0; i < 10; i++) {
      const x = bx + Math.floor(r() * 20) - 10, y = by + 2 - Math.floor(r() * 8), z = bz + Math.floor(r() * 20) - 10;
      if (isWater(this.env, x, y, z)) { this.spot = { x, y, z }; break; }
    }
    return this.spot !== null;
  }
  canContinue(): boolean { return this.m.navigating && !this.m.inWater; }
  start(): void {
    const s = this.spot!;
    if (!this.m.navigateTo(this.env.world, s.x, s.y, s.z, this.speed, undefined, 1)) this.m.moveTo(s.x + 0.5, s.y, s.z + 0.5, this.speed);
  }
  stop(): void { this.m.stopNavigation(); }
}

/**
 * vanilla DrownedGoToBeachGoal (a MoveToBlockGoal, range 8 across and 2 up
 * or down): at night, near the surface, it makes for dry ground with room
 * to stand.
 */
export class DrownedGoToBeachGoal extends Goal {
  readonly flags = MOVE | JUMP;
  private nextStart = 0;
  private spot: { x: number; y: number; z: number } | null = null;
  private tries = 0;
  constructor(m: Mob, env: MobEnv, private speed: number) { super(m, env); }
  canUse(): boolean {
    if (this.nextStart > 0) { this.nextStart--; return false; }
    this.nextStart = 200 + Math.floor(this.env.rand() * 200);
    if (this.env.isDay() || !this.m.inWater || this.m.y < this.env.world.seaLevel - 3) return false;
    this.spot = this.find();
    return this.spot !== null;
  }
  /** vanilla MoveToBlockGoal.findNearestBlock: rings outward at heights 0, 1, -1, 2, -2. */
  private find(): { x: number; y: number; z: number } | null {
    const bx = Math.floor(this.m.x), by = Math.floor(this.m.y), bz = Math.floor(this.m.z);
    for (let k = 0; k <= 2; k = k > 0 ? -k : 1 - k) {
      for (let ring = 0; ring < 8; ring++) {
        for (let dx = -ring; dx <= ring; dx++) {
          for (let dz = -ring; dz <= ring; dz++) {
            if (Math.abs(dx) !== ring && Math.abs(dz) !== ring) continue;
            const x = bx + dx, y = by + k - 1, z = bz + dz;
            if (this.valid(x, y, z)) return { x, y, z };
          }
        }
      }
    }
    return null;
  }
  private valid(x: number, y: number, z: number): boolean {
    const w = this.env.world;
    const free = (yy: number) => { const id = w.getBlockOr(x, yy, z, 0); return Number.isNaN(COLLISION[id * 6]) && FLUID_KIND[id] === 0; };
    const ground = w.getBlockOr(x, y, z, 0);
    return free(y + 1) && free(y + 2) && !Number.isNaN(COLLISION[ground * 6]) && COLLISION[ground * 6 + 4] >= 1 && FLUID_KIND[ground] === 0;
  }
  canContinue(): boolean {
    const s = this.spot;
    return !!s && this.tries < 1200 && this.valid(s.x, s.y, s.z) && !this.env.isDay();
  }
  start(): void {
    this.m.searchingForLand = false;
    this.tries = 0;
    this.go();
  }
  private go(): void {
    const s = this.spot!;
    if (!this.m.navigateTo(this.env.world, s.x, s.y + 1, s.z, this.speed)) this.m.moveTo(s.x + 0.5, s.y + 1, s.z + 0.5, this.speed);
  }
  tick(): void {
    const s = this.spot!;
    const d2 = (s.x + 0.5 - this.m.x) ** 2 + (s.y + 1 - this.m.y) ** 2 + (s.z + 0.5 - this.m.z) ** 2;
    if (d2 <= 1) { this.spot = null; return; }
    this.tries++;
    // vanilla shouldRecalculatePath: every 40 ticks; and bob up through the water towards the bank.
    if (this.tries % 40 === 0 || !this.m.navigating) this.go();
    if (this.m.inWater && s.y + 1 > this.m.y - 0.5) this.m.jump();
  }
  stop(): void { this.m.stopNavigation(); }
}

/** vanilla DrownedSwimUpGoal: at night, deep down, it swims up towards the surface. */
export class DrownedSwimUpGoal extends Goal {
  readonly flags = MOVE;
  private stuck = false;
  constructor(m: Mob, env: MobEnv, private speed: number) { super(m, env); }
  canUse(): boolean {
    return !this.env.isDay() && this.m.inWater && this.m.y < this.env.world.seaLevel - 2;
  }
  canContinue(): boolean { return this.canUse() && !this.stuck; }
  start(): void {
    this.m.searchingForLand = true;
    this.stuck = false;
  }
  stop(): void {
    this.m.searchingForLand = false;
    this.m.stopNavigation();
  }
  tick(): void {
    if (this.m.y >= this.env.world.seaLevel - 1 || this.m.navigating) return;
    // vanilla DefaultRandomPos.getPosTowards(4, 8, the surface above it): a nearby open spot higher up.
    const r = () => this.env.rand();
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(this.m.x + (r() * 2 - 1) * 4), z = Math.floor(this.m.z + (r() * 2 - 1) * 4);
      const y = Math.min(this.env.world.seaLevel - 1, Math.floor(this.m.y) + 1 + Math.floor(r() * 8));
      if (!isWater(this.env, x, y, z)) continue;
      this.m.navigateTo(this.env.world, x + 0.5, y, z + 0.5, this.speed);
      return;
    }
    this.stuck = true;
  }
}

/**
 * With a spear in hand it lowers it ten blocks off and runs, or rides, at
 * its target and past it; the faster they meet the worse the thrust. Then it
 * goes off a way and comes again (vanilla SpearUseGoal and KineticWeapon,
 * whose thresholds are a fifth for mobs).
 */
export class SpearChargeGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private phase: 'near' | 'charge' | 'off' = 'near';
  private left = 0;
  private repath = 0;
  private met = -99;
  private past: { x: number; z: number }[] = [];
  private aim = { x: 0, z: 0 };
  private spear(): ChargeInfo | null { const t = this.m.held && getItem(this.m.held)?.tool; return t && t.kind === 'spear' ? t.charge ?? null : null; }
  canUse(): boolean { return !!this.spear() && !!targetOf(this.m, this.env); }
  canContinue(): boolean { return this.canUse(); }
  start(): void { this.phase = 'near'; this.repath = 0; this.past = []; this.m.aggressive = true; }
  stop(): void { this.m.drawTicks = -1; this.m.aggressive = false; this.m.thrust = 0; this.m.stopNavigation(); if (!targetOf(this.m, this.env)) this.m.target = null; }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env), info = this.spear();
    if (!p || !info) return;
    const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz), sees = this.env.canSee(m, p.x, p.eyeY, p.z);
    this.past.push({ x: m.x, z: m.z });
    if (this.past.length > 4) this.past.shift();
    if (this.phase !== 'off') m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    if (this.phase === 'near') {
      m.drawTicks = -1;
      if (d < 10 && sees && Math.abs(p.y - m.y) < 4) { this.phase = 'charge'; this.left = info.delay + info.hurts; m.drawTicks = 0; this.repath = 0; return; }
      if (--this.repath <= 0) { this.repath = 10; m.navigateTo(this.env.world, p.x, p.y, p.z, 1); }
      return;
    }
    if (this.phase === 'charge') {
      m.drawTicks++;
      // At them while they are before it, then on past where they were.
      if (d > 2.5) this.aim = { x: p.x + dx / d * 5, z: p.z + dz / d * 5 };
      if (--this.repath <= 0) { this.repath = 5; if (!m.navigateTo(this.env.world, this.aim.x, p.y, this.aim.z, 1)) m.navigateTo(this.env.world, p.x, p.y, p.z, 1); }
      if (m.drawTicks >= info.delay && m.age - this.met >= CHARGE_AGAIN && sees && d <= SPEAR_REACH - 1.5 && this.past.length > 1 && Math.abs(p.y - m.y) < 3) {
        const o = this.past[0], n = 20 / (this.past.length - 1), speed = ((m.x - o.x) * dx + (m.z - o.z) * dz) / Math.max(0.1, d) * n;
        if (speed >= CHARGE_HURTS * 0.2) {
          this.met = m.age;
          m.thrust = Math.floor(speed * info.multiplier) || 0.001;
          m.swingTime = 6;
          this.env.event(m, 'attack');
          this.env.attack(m, p);
          m.thrust = 0;
          this.away(p);
          return;
        }
      }
      if (--this.left <= 0) this.away(p);
      return;
    }
    m.drawTicks = -1;
    if (--this.left <= 0 || (!m.navigating && this.left < 50)) { this.phase = 'near'; this.repath = 0; }
  }
  /** Off again, on past them if it can. */
  private away(p: MobPlayer): void {
    const m = this.m, w = Math.atan2(m.z - p.z, m.x - p.x) + (this.env.rand() - 0.5) * 1.6;
    this.phase = 'off'; this.left = 60; m.drawTicks = -1;
    for (const r of [10, 7, 4]) if (m.navigateTo(this.env.world, p.x + Math.cos(w) * r, m.y, p.z + Math.sin(w) * r, 1)) return;
  }
}

/** The goals of each monster, with vanilla priorities and speeds. */
/** Wolves near a skeleton, which runs from them (vanilla AbstractSkeleton AvoidEntityGoal<Wolf>). */
function* wolvesNear(m: Mob, env: MobEnv): Generator<MobPlayer> {
  for (const o of env.mobsNear(m.x, m.y, m.z, 6, 3, 6)) if (o.type === 'wolf') yield env.view(o);
}

export function registerMonsters(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  if (m.type === 'drowned') {
    // vanilla Drowned.addBehaviourGoals: no door breaking; water by day, the shore by night.
    goals.add(1, new DrownedGoToWaterGoal(m, env, 1));
    goals.add(2, new DrownedTridentGoal(m, env, 1, 10));
    goals.add(2, new DrownedAttackGoal(m, env, 1, false));
    goals.add(5, new DrownedGoToBeachGoal(m, env, 1));
    goals.add(6, new DrownedSwimUpGoal(m, env, 1));
    goals.add(7, new StrollGoal(m, env, 1));
    goals.add(8, new LookAtPlayerGoal(m, env, 8));
    goals.add(8, new RandomLookAroundGoal(m, env));
    targets.add(1, new HurtByTargetGoal(m, env));
    targets.add(2, new DrownedTargetGoal(m, env));
    return;
  }
  switch (familyOf(m.type)) {
    case 'zombie':
      // Undead: no FloatGoal, zombies sink and walk along the bottom.
      goals.add(1, new BreakDoorGoal(m, env));
      goals.add(2, new SpearChargeGoal(m, env));
      goals.add(3, new MeleeAttackGoal(m, env, 1, false));
      goals.add(7, new StrollGoal(m, env, 1));
      goals.add(8, new LookAtPlayerGoal(m, env, 8));
      goals.add(8, new RandomLookAroundGoal(m, env));
      targets.add(1, new HurtByTargetGoal(m, env));
      targets.add(2, new NearestPlayerTargetGoal(m, env));
      break;
    case 'spider':
      goals.add(1, new FloatGoal(m, env));
      goals.add(3, new LeapAtTargetGoal(m, env, 0.4));
      goals.add(4, new SpiderAttackGoal(m, env, 1, true));
      goals.add(5, new StrollGoal(m, env, 0.8));
      goals.add(6, new LookAtPlayerGoal(m, env, 8));
      goals.add(6, new RandomLookAroundGoal(m, env));
      targets.add(1, new HurtByTargetGoal(m, env));
      targets.add(2, new SpiderTargetGoal(m, env));
      break;
    case 'skeleton':
      goals.add(2, new RestrictSunGoal(m, env));
      goals.add(3, new FleeSunGoal(m, env, 1));
      goals.add(3, new AvoidEntityGoal(m, env, () => wolvesNear(m, env), 6, 1, 1.2));
      goals.add(4, new RangedBowAttackGoal(m, env, 1, 15));
      goals.add(4, new SkeletonMeleeGoal(m, env, 1.2, false));
      goals.add(5, new StrollGoal(m, env, 1));
      goals.add(6, new LookAtPlayerGoal(m, env, 8));
      goals.add(6, new RandomLookAroundGoal(m, env));
      targets.add(1, new HurtByTargetGoal(m, env));
      targets.add(2, new NearestPlayerTargetGoal(m, env));
      break;
    default:
      goals.add(0, new FloatGoal(m, env));
      goals.add(7, new StrollGoal(m, env, 1));
  }
}

setMonsterGoals(registerMonsters);
