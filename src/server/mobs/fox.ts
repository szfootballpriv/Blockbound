import type { Mob } from './Mob';
import {
  AvoidEntityGoal, BreedGoal, FloatGoal, FollowParentGoal, Goal, LookAtPlayerGoal, MoveToBlockGoal, PanicGoal, StrollGoal,
  JUMP, LOOK, MOVE, TARGET, setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { LeapAtTargetGoal, MeleeAttackGoal } from './monsters';
import { NearestMobTargetGoal } from './tamable';
import { randomWalkTarget } from './pathfinding';
import { BERRY_AGE, COLLISION, GRASS_BLOCK, SNOW } from '../../world/blocks';

/**
 * The fox (vanilla Fox): shy of players, asleep by day under cover, out at
 * night after chickens and rabbits, which it stalks, crouches before and
 * pounces on from above; it carries things in its mouth, eats berries off
 * the bush, and trusts and defends the players who bred its parents.
 */

const DEG = Math.PI / 180;
const ALL = MOVE | LOOK | JUMP;
/** Ticks of crouching before it is ready to pounce (vanilla crouchAmount: 0.2 a tick up to 3). */
export const CROUCH_TICKS = 15;

const trusts = (m: Mob, id: string) => m.trusted.includes(id);
/** vanilla Fox.canMove. */
const free = (m: Mob) => !m.sleeping && !m.sitting && !m.faceplanted;
function target(m: Mob, env: MobEnv): MobPlayer | null {
  const t = m.target ? env.player(m.target) : null;
  return t && t.attackable ? t : null;
}
const dist2 = (m: Mob, t: { x: number; y: number; z: number }) => (t.x - m.x) ** 2 + (t.y - m.y) ** 2 + (t.z - m.z) ** 2;

/** Stop every pose (vanilla Fox.clearStates). */
export function clearFoxStates(m: Mob): void {
  m.interested = m.crouching = m.sitting = m.sleeping = m.faceplanted = m.pouncing = false;
}

/** Something near that keeps it awake (vanilla FoxAlertableEntitiesSelector, 12 blocks out and 6 up or down). */
function alerted(m: Mob, env: MobEnv): boolean {
  for (const o of env.mobsNear(m.x, m.y, m.z, 12, 6, 12)) {
    if (o === m || !o.alive || o.type === 'fox') continue;
    if (!o.tame) return true; // pets do not worry it
  }
  for (const p of env.players()) {
    if (!p.attackable || trusts(m, p.id) || p.sneaking) continue;
    if (Math.abs(p.x - m.x) <= 12 && Math.abs(p.y - m.y) <= 6 && Math.abs(p.z - m.z) <= 12) return true;
  }
  return false;
}

/** Nothing solid between it and its prey, for a clean leap (vanilla Fox.isPathClear). */
function pathClear(m: Mob, env: MobEnv, t: MobPlayer): boolean {
  const dx = t.x - m.x, dz = t.z - m.z;
  for (let i = 0; i < 6; i++) for (let k = 1; k < 4; k++) {
    const id = env.world.getBlockOr(Math.floor(m.x + dx * i / 6), Math.floor(m.y + k), Math.floor(m.z + dz * i / 6), 0);
    if (!Number.isNaN(COLLISION[id * 6])) return false;
  }
  return true;
}

/** Stuck head first in the snow after a bad pounce, for 2 seconds (vanilla FaceplantGoal). */
class FaceplantGoal extends Goal {
  readonly flags = ALL;
  private left = 0;
  canUse(): boolean { return this.m.faceplanted; }
  canContinue(): boolean { return this.m.faceplanted && this.left > 0; }
  start(): void { this.left = 40; this.m.stopNavigation(); }
  stop(): void { this.m.faceplanted = false; }
  tick(): void { this.left--; }
}

/** Creep up on prey more than 6 blocks off, then crouch, tail up (vanilla StalkPreyGoal). */
class StalkPreyGoal extends Goal {
  readonly flags = MOVE | LOOK;
  canUse(): boolean {
    const m = this.m;
    if (m.sleeping || m.crouching || m.interested) return false;
    const t = target(m, this.env);
    return !!t?.mob && (t.mob.type === 'chicken' || t.mob.type === 'rabbit') && dist2(m, t) > 36;
  }
  start(): void { this.m.sitting = this.m.faceplanted = false; }
  stop(): void {
    const m = this.m, t = target(m, this.env);
    const ready = !!t && pathClear(m, this.env, t);
    m.interested = m.crouching = ready;
    if (ready) { m.stopNavigation(); m.lookAt(t!.x, t!.eyeY, t!.z, 75 * DEG, 40 * DEG); }
  }
  tick(): void {
    const m = this.m, t = target(m, this.env);
    if (!t) return;
    m.lookAt(t.x, t.eyeY, t.z, 75 * DEG, 40 * DEG);
    if (dist2(m, t) <= 36) { m.interested = m.crouching = true; m.stopNavigation(); }
    else if (m.age % 10 === 0 || !m.navigating) m.navigateTo(this.env.world, t.x, t.y, t.z, 1.5);
  }
}

/** Leap high and come down on the prey (vanilla FoxPounceGoal); a miss into snow sticks it there. */
class PounceGoal extends Goal {
  readonly flags = ALL;
  private rising = false;
  private landed = false;
  canUse(): boolean {
    const m = this.m;
    if (!m.crouching || m.crouchTicks < CROUCH_TICKS || !m.onGround) return false;
    const t = target(m, this.env);
    if (!t) return false;
    if (pathClear(m, this.env, t)) return true;
    m.crouching = m.interested = false;
    return false;
  }
  canContinue(): boolean {
    const m = this.m;
    return !this.landed && !m.faceplanted && target(m, this.env) !== null;
  }
  interruptible(): boolean { return false; }
  start(): void {
    const m = this.m, t = target(m, this.env)!;
    m.stopNavigation();
    m.pouncing = true;
    m.interested = false;
    const d = Math.sqrt(dist2(m, t)) || 1;
    m.yaw = m.headYaw = Math.atan2(-(t.x - m.x), -(t.z - m.z));
    m.vx += (t.x - m.x) / d * 0.8;
    m.vy += 0.9;
    m.vz += (t.z - m.z) / d * 0.8;
    this.rising = true;
    this.landed = false;
  }
  stop(): void {
    const m = this.m;
    m.crouching = m.interested = m.pouncing = false;
    m.crouchTicks = 0;
  }
  tick(): void {
    const m = this.m, t = target(m, this.env);
    if (!m.onGround) this.rising = false;
    else if (!this.rising) this.landed = true;
    // The nose follows the flight: up on the way up, down on the way down (positive pitch looks down).
    if (!m.onGround) m.pitch = -Math.atan2(m.vy, Math.hypot(m.vx, m.vz));
    if (t && dist2(m, t) <= 4) { this.env.event(m, 'attack'); this.env.attack(m, t); }
    else if (this.landed && m.pitch > 0 && this.env.world.getBlockOr(Math.floor(m.x), Math.floor(m.y), Math.floor(m.z), 0) === SNOW) {
      m.pitch = 60 * DEG;
      m.target = null;
      m.faceplanted = true;
    }
  }
}

/** By day, or in a thunderstorm, get under cover (vanilla Fox.SeekShelterGoal). */
class SeekShelterGoal extends Goal {
  readonly flags = MOVE;
  private wait = 100;
  private spot: { x: number; y: number; z: number } | null = null;
  canUse(): boolean {
    const m = this.m, env = this.env;
    if (m.sleeping || m.target !== null) return false;
    if (!env.seesSky(Math.floor(m.x), Math.floor(m.y), Math.floor(m.z))) return false;
    if (!env.thundering()) {
      if (this.wait > 0) { this.wait--; return false; }
      this.wait = 100;
      if (!env.isDay()) return false;
    }
    this.spot = randomWalkTarget(env.world, m, () => env.rand(), 10, 3, (x, y, z) => (env.seesSky(x, y, z) ? -1 : 1), true);
    return this.spot !== null && !env.seesSky(this.spot.x, this.spot.y, this.spot.z);
  }
  start(): void { clearFoxStates(this.m); const s = this.spot!; this.m.navigateTo(this.env.world, s.x, s.y, s.z, 1.25); }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** Sleep through the day under cover while nothing is about (vanilla Fox.SleepGoal). */
class SleepGoal extends Goal {
  readonly flags = ALL;
  private wait: number;
  constructor(m: Mob, env: MobEnv) { super(m, env); this.wait = Math.floor(env.rand() * 140); }
  private canSleep(): boolean {
    if (this.wait > 0) { this.wait--; return false; }
    const m = this.m, env = this.env;
    if (!env.isDay() || m.inWater || m.target !== null || env.thundering()) return false;
    const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
    if (env.seesSky(x, y, z)) return false;
    if (env.world.getBlockOr(x, y - 1, z, 0) !== GRASS_BLOCK && env.brightness(x, y, z) < 0.5) return false;
    return !alerted(m, env);
  }
  canUse(): boolean { return !this.m.navigating && this.m.onGround && this.canSleep(); }
  canContinue(): boolean { return this.canSleep(); }
  start(): void {
    clearFoxStates(this.m);
    this.m.sleeping = true;
    this.m.stopNavigation();
  }
  stop(): void { this.wait = Math.floor(this.env.rand() * 140); clearFoxStates(this.m); }
}

/** Bite, once it is up on its feet (vanilla FoxMeleeAttackGoal). */
class FoxMeleeGoal extends MeleeAttackGoal {
  canUse(): boolean { return free(this.m) && !this.m.crouching && super.canUse(); }
  start(): void { this.m.interested = false; super.start(); }
}

/** Eat ripe berries off a bush (vanilla FoxEatBerriesGoal): two seconds there, one berry in the mouth, the rest on the ground. */
class EatBerriesGoal extends MoveToBlockGoal {
  protected accepted = 2;
  protected recalcEvery = 100;
  private waited = 0;
  constructor(m: Mob, env: MobEnv) { super(m, env, 1.2, 12); }
  canUse(): boolean { return !this.m.sleeping && super.canUse(); }
  start(): void { this.waited = 0; this.m.sitting = false; super.start(); }
  // The goal's block is the ground: the bush stands on it.
  protected valid(x: number, y: number, z: number): boolean {
    return BERRY_AGE[this.env.world.getBlockOr(x, y + 1, z, 0)] >= 2;
  }
  tick(): void {
    super.tick();
    if (this.reached && ++this.waited >= 40) { this.waited = 0; const p = this.pos!; this.env.foxPicksBerries(this.m, p.x, p.y + 1, p.z); }
  }
}

/** Go and fetch something lying about, with its mouth empty (vanilla FoxSearchForItemsGoal). */
class SearchForItemsGoal extends Goal {
  readonly flags = MOVE;
  private item(): { x: number; y: number; z: number } | null {
    for (const e of this.env.itemsNear(this.m.x, this.m.y, this.m.z, 8)) return e;
    return null;
  }
  canUse(): boolean {
    const m = this.m;
    if (m.held || m.target !== null || m.lastHurtBy !== null || !free(m)) return false;
    return Math.floor(this.env.rand() * 10) === 0 && this.item() !== null;
  }
  canContinue(): boolean { return !this.m.held && this.m.navigating; }
  start(): void { this.go(); }
  stop(): void { this.m.stopNavigation(); }
  tick(): void { if (this.m.age % 10 === 0) this.go(); }
  private go(): void { const e = this.item(); if (e) this.m.navigateTo(this.env.world, e.x, e.y, e.z, 1.2); }
}

/** Sit down and look about for a while (vanilla PerchAndSearchGoal). */
class PerchGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private looks = 0;
  private lookTime = 0;
  private dx = 0;
  private dz = 0;
  canUse(): boolean {
    const m = this.m;
    return m.lastHurtBy === null && this.env.rand() < 0.02 && !m.sleeping && m.target === null && !m.navigating && !m.pouncing && !m.crouching && !alerted(m, this.env);
  }
  canContinue(): boolean { return this.looks > 0 && this.m.target === null && this.m.lastHurtBy === null; }
  start(): void {
    this.turn();
    this.looks = 2 + Math.floor(this.env.rand() * 3);
    this.m.sitting = true;
    this.m.stopNavigation();
  }
  stop(): void { this.m.sitting = false; }
  tick(): void {
    if (--this.lookTime <= 0) { this.looks--; this.turn(); }
    this.m.lookAt(this.m.x + this.dx, this.m.eyeY, this.m.z + this.dz, 10 * DEG, 40 * DEG);
  }
  private turn(): void {
    if (this.env.rand() < 0.4) this.env.sound(this.m, 'entity.fox.sniff', 0.6);
    const a = Math.PI * 2 * this.env.rand();
    this.dx = Math.cos(a); this.dz = Math.sin(a);
    this.lookTime = 80 + Math.floor(this.env.rand() * 20);
  }
}

/** Go for whatever hurt a player it trusts (vanilla DefendTrustedTargetGoal). */
class DefendTrustedGoal extends Goal {
  readonly flags = TARGET;
  private foe: string | null = null;
  private seen = -1;
  canUse(): boolean {
    if (this.m.sleeping && this.m.trusted.length === 0) return false;
    for (const id of this.m.trusted) {
      const by = this.env.combat(id, 'hurtBy');
      if (!by || by.time === this.seen) continue;
      const t = this.env.player(by.id);
      if (!t?.attackable || t.mob === this.m || (t.mob?.type === 'fox' && t.mob.trusted.includes(id))) continue;
      this.foe = by.id; this.seen = by.time;
      return true;
    }
    return false;
  }
  start(): void { this.m.target = this.foe; this.m.defending = true; clearFoxStates(this.m); }
  canContinue(): boolean {
    const t = target(this.m, this.env);
    return !!t && dist2(this.m, t) <= this.m.followRange ** 2;
  }
  stop(): void { this.m.defending = false; if (this.m.target === this.foe) this.m.target = null; }
}

class FoxPanicGoal extends PanicGoal {
  canUse(): boolean { return !this.m.defending && super.canUse(); }
}
class FoxStrollGoal extends StrollGoal {
  canUse(): boolean { return free(this.m) && !this.m.crouching && super.canUse(); }
}
class FoxLookGoal extends LookAtPlayerGoal {
  canUse(): boolean { return !this.m.faceplanted && !this.m.interested && super.canUse(); }
  canContinue(): boolean { return !this.m.faceplanted && !this.m.interested && super.canContinue(); }
}

/** vanilla Fox.registerGoals: priorities, speeds and ranges as in the game. */
function registerFox(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  function* strangers(): Generator<MobPlayer> {
    if (m.defending) return;
    for (const p of env.players()) if (p.attackable && !p.sneaking && !trusts(m, p.id)) yield p;
  }
  function* wolves(): Generator<MobPlayer> {
    if (m.defending) return;
    for (const o of env.mobsNear(m.x, m.y, m.z, 8, 3, 8)) if (o.alive && (o.type === 'polar_bear' || (o.type === 'wolf' && !o.tame))) yield env.view(o);
  }
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new FaceplantGoal(m, env));
  goals.add(2, new FoxPanicGoal(m, env, 2.2));
  goals.add(3, new BreedGoal(m, env, 1));
  goals.add(4, new AvoidEntityGoal(m, env, strangers, 16, 1.6, 1.4));
  goals.add(4, new AvoidEntityGoal(m, env, wolves, 8, 1.6, 1.4));
  goals.add(5, new StalkPreyGoal(m, env));
  goals.add(6, new PounceGoal(m, env));
  goals.add(6, new SeekShelterGoal(m, env));
  goals.add(7, new FoxMeleeGoal(m, env, 1.2, true));
  goals.add(7, new SleepGoal(m, env));
  goals.add(8, new FollowParentGoal(m, env, 1.25));
  goals.add(10, new EatBerriesGoal(m, env));
  goals.add(10, new LeapAtTargetGoal(m, env, 0.4));
  goals.add(11, new FoxStrollGoal(m, env, 1));
  goals.add(11, new SearchForItemsGoal(m, env));
  goals.add(12, new FoxLookGoal(m, env, 24));
  goals.add(13, new PerchGoal(m, env));
  targets.add(3, new DefendTrustedGoal(m, env));
  targets.add(4, new NearestMobTargetGoal(m, env, (o) => o.type === 'chicken' || o.type === 'rabbit'));
}

setMobGoals('fox', registerFox);
