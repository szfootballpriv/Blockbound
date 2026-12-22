import type { Mob } from './Mob';
import {
  BreedGoal, FloatGoal, FollowParentGoal, Goal, LOOK, MOVE, TemptGoal,
  setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { airSpot } from './parrot';
import { HurtByTargetGoal, MeleeAttackGoal } from './monsters';
import { AngryAtPlayerGoal } from './tamable';
import { yawTowards } from './Mob';
import type { Cell } from '../hive';
import { FACING_STEP, HIVE_STATE, IS_FLOWER } from '../../world/blocks';

/**
 * The bee (vanilla Bee and its goals): by day it looks for a flower, hovers
 * over it until it is covered in pollen, helps the crops it passes on the
 * way home to grow, and goes into its hive to make honey. At night and in
 * the rain it stays in. Whoever hurts one, or robs its hive, is stung by all
 * of them; a bee that has stung dies soon after.
 */
export interface BeeData {
  /** Covered in pollen. */
  nectar: boolean;
  /** It has lost its sting, and for how many ticks. */
  stung: boolean;
  stungFor: number;
  /** Its hive and the flower it knows. */
  hive: Cell | null;
  flower: Cell | null;
  /** Ticks out of the hive with nothing to show for it. */
  sinceNectar: number;
  /** Ticks until it may go in (the hive was opened), looks for another hive, and looks for another flower. */
  stayOut: number;
  hiveWait: number;
  flowerWait: number;
  /** Crops helped along since it last was at a flower. */
  crops: number;
  pollinating: boolean;
  /** Ticks under water. */
  wet: number;
  /** Hives it could not get to. */
  avoid: Cell[];
}

export const newBee = (rand: () => number): BeeData => ({
  nectar: false, stung: false, stungFor: 0, hive: null, flower: null, sinceNectar: 0, stayOut: 0, hiveWait: 0,
  flowerWait: 20 + Math.floor(rand() * 41), crops: 0, pollinating: false, wet: 0, avoid: [],
});

/** Ticks without nectar before it gives up and goes home, or back to the flower it knows. */
const TIRED = 3600, MISSES_FLOWER = 600;
const TOO_FAR = 48, MAX_CROPS = 10;

export function saveBee(b: BeeData): SavedBee {
  const at = (c: Cell | null): [number, number, number] | undefined => (c ? [c.x, c.y, c.z] : undefined);
  return { nectar: b.nectar, stung: b.stung, stungFor: b.stungFor, hive: at(b.hive), flower: at(b.flower), sinceNectar: b.sinceNectar, stayOut: b.stayOut, crops: b.crops };
}
export interface SavedBee { nectar?: boolean; stung?: boolean; stungFor?: number; hive?: number[]; flower?: number[]; sinceNectar?: number; stayOut?: number; crops?: number }
export function loadBee(s: SavedBee | undefined, rand: () => number): BeeData {
  const b = newBee(rand);
  if (!s || typeof s !== 'object') return b;
  const at = (c: unknown): Cell | null => (Array.isArray(c) && c.length === 3 && c.every(Number.isInteger) ? { x: c[0], y: c[1], z: c[2] } : null);
  const n = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
  b.nectar = s.nectar === true; b.stung = s.stung === true; b.stungFor = n(s.stungFor, 1200);
  b.hive = at(s.hive); b.flower = at(s.flower);
  b.sinceNectar = n(s.sinceNectar, 1e6); b.stayOut = n(s.stayOut, 400); b.crops = n(s.crops, MAX_CROPS);
  return b;
}

const within = (m: Mob, c: Cell, r: number): boolean => (c.x + 0.5 - m.x) ** 2 + (c.y + 0.5 - m.y) ** 2 + (c.z + 0.5 - m.z) ** 2 < r * r;

/** Its hive is still there and not out of reach (vanilla isHiveValid). */
const hiveOk = (m: Mob, env: MobEnv): boolean => !!m.bee!.hive && within(m, m.bee!.hive, TOO_FAR) && env.hiveAt(m.bee!.hive.x, m.bee!.hive.y, m.bee!.hive.z) !== null;

/** vanilla Bee.wantsToEnterHive: home with nectar, for the night, out of the rain, or tired of looking; never towards a fire. */
export function wantsHive(m: Mob, env: MobEnv): boolean {
  const b = m.bee!;
  if (b.stayOut > 0 || b.pollinating || b.stung || m.target) return false;
  if (b.sinceNectar <= TIRED && !b.nectar && !env.beesStayHome()) return false;
  const h = b.hive && env.hiveAt(b.hive.x, b.hive.y, b.hive.z);
  return !(h && h.nearFire(env.world));
}

/** Everything about a bee that is not a goal (vanilla Bee.aiStep and customServerAiStep), before its goals run. */
export function tickBee(m: Mob, env: MobEnv): void {
  const b = m.bee!;
  if (b.stayOut > 0) b.stayOut--;
  if (b.hiveWait > 0) b.hiveWait--;
  if (b.flowerWait > 0) b.flowerWait--;
  if (!b.nectar) b.sinceNectar++;
  if (m.age % 20 === 0 && b.hive && !hiveOk(m, env)) b.hive = null;
  // It turns over to sting whoever is within reach.
  const t = m.target && m.angry && !b.stung ? env.player(m.target) : null;
  m.standing = !!t && (t.x - m.x) ** 2 + (t.y - m.y) ** 2 + (t.z - m.z) ** 2 < 4;
}

/** It has stung: no more anger, and little time left (vanilla Bee.doHurtTarget). */
export function sting(m: Mob): void {
  m.bee!.stung = true;
  m.angerTime = 0; m.angryAt = null; m.target = null; m.lastHurtBy = null;
  m.extraVersion++;
}

/** Fly some of the way towards a cell, wandering a little (vanilla pathfindRandomlyTowards). */
function driftTowards(m: Mob, env: MobEnv, c: Cell): void {
  const dy = c.y - Math.floor(m.y), up = dy > 2 ? 4 : dy < -2 ? -4 : 0;
  const far = Math.abs(c.x - Math.floor(m.x)) + Math.abs(dy) + Math.abs(c.z - Math.floor(m.z));
  const [h, v] = far < 15 ? [Math.max(1, far >> 1), Math.max(1, far >> 1)] : [6, 8];
  const s = airSpot(m, env, yawTowards(c.x + 0.5 - m.x, c.z + 0.5 - m.z), Math.PI / 10, h, v, up);
  if (s) m.navigateTo(env.world, s.x, s.y, s.z, 1);
}

abstract class BeeGoal extends Goal {
  readonly flags: number = MOVE;
  get b() { return this.m.bee!; }
  protected abstract can(): boolean;
  protected keep(): boolean { return this.can(); }
  /** An angry bee has other things on its mind (vanilla BaseBeeGoal). */
  canUse(): boolean { return !this.m.angry && this.can(); }
  canContinue(): boolean { return !this.m.angry && this.keep(); }
}

class BeeAttackGoal extends MeleeAttackGoal {
  canUse(): boolean { return this.m.angry && !this.m.bee!.stung && super.canUse(); }
  canContinue(): boolean { return this.m.angry && !this.m.bee!.stung && super.canContinue(); }
  protected hit(p: MobPlayer): void { super.hit(p); this.cooldown = 20; }
}

class EnterHiveGoal extends BeeGoal {
  readonly flags = 0;
  protected can(): boolean {
    const h = this.b.hive;
    if (!h || !within(this.m, h, 2) || !wantsHive(this.m, this.env)) return false;
    const hive = this.env.hiveAt(h.x, h.y, h.z);
    if (hive && !hive.full) return true;
    this.b.hive = null;
    return false;
  }
  protected keep(): boolean { return false; }
  start(): void { this.env.enterHive(this.m); }
}

class PollinateGoal extends BeeGoal {
  readonly flags = MOVE | LOOK;
  private done = 0;
  private ticks = 0;
  private hover: { x: number; y: number; z: number } | null = null;
  private seen = -1;
  private flower(): boolean { const f = this.b.flower; return !!f && IS_FLOWER[this.env.world.getBlockOr(f.x, f.y, f.z, 0)] === 1; }
  private find(): Cell | null {
    const m = this.m, w = this.env.world, x0 = Math.floor(m.x), y0 = Math.floor(m.y), z0 = Math.floor(m.z);
    let best: Cell | null = null, d0 = Infinity;
    for (let dy = -5; dy <= 5; dy++) for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      const d = dx * dx + dy * dy + dz * dz;
      if (d < d0 && IS_FLOWER[w.getBlockOr(x0 + dx, y0 + dy, z0 + dz, 0)]) { d0 = d; best = { x: x0 + dx, y: y0 + dy, z: z0 + dz }; }
    }
    return best;
  }
  protected can(): boolean {
    const b = this.b;
    if (b.flowerWait > 0 || b.nectar || this.env.raining()) return false;
    const f = this.find();
    if (!f) { b.flowerWait = 20 + Math.floor(this.env.rand() * 41); return false; }
    b.flower = f;
    this.m.navigateTo(this.env.world, f.x + 0.5, f.y, f.z + 0.5, 1.2);
    return true;
  }
  protected keep(): boolean {
    const b = this.b;
    if (!b.pollinating || !b.flower || this.env.raining()) return false;
    if (this.done > 400) return this.env.rand() < 0.2;
    if (this.m.age % 20 === 0 && !this.flower()) { b.flower = null; return false; }
    return true;
  }
  start(): void {
    this.done = this.ticks = 0;
    this.hover = null;
    this.seen = this.m.lastHurtByTime;
    this.b.pollinating = true;
    this.b.sinceNectar = 0;
  }
  stop(): void {
    const b = this.b;
    if (this.done > 400) { b.nectar = true; this.m.extraVersion++; }
    b.pollinating = false;
    b.flowerWait = 200;
    this.m.stopNavigation();
  }
  tick(): void {
    const b = this.b, m = this.m, r = () => (this.env.rand() * 2 - 1) / 3;
    if (m.lastHurtByTime !== this.seen && m.lastHurtBy) { b.pollinating = false; return; } // vanilla Bee.hurt: disturbed
    if (++this.ticks > 600) { b.flower = null; b.pollinating = false; return; }
    const f = b.flower!, at = { x: f.x + 0.5, y: f.y + 0.6, z: f.z + 0.5 };
    const away = (p: { x: number; y: number; z: number }) => Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z);
    if (away(at) > 1) {
      this.hover = at;
      if (!m.navigating) m.moveTo(at.x, at.y, at.z, 0.35);
      return;
    }
    if (m.navigating) m.stopNavigation();
    this.hover ??= at;
    let go = true;
    if (away(this.hover) <= 0.1) {
      go = Math.floor(this.env.rand() * 25) === 0;
      if (go) this.hover = { x: at.x + r(), y: at.y, z: at.z + r() };
    }
    if (go) m.moveTo(this.hover.x, this.hover.y, this.hover.z, 0.35);
    m.lookAt(at.x, at.y, at.z, 30 * Math.PI / 180, 30 * Math.PI / 180);
    this.done++;
  }
}

/** Pick a hive with room, the nearest it has not given up on (vanilla BeeLocateHiveGoal). */
class LocateHiveGoal extends BeeGoal {
  readonly flags = 0;
  protected can(): boolean { return this.b.hiveWait === 0 && !this.b.hive && wantsHive(this.m, this.env); }
  protected keep(): boolean { return false; }
  start(): void {
    const b = this.b, m = this.m;
    b.hiveWait = 200;
    const near = this.env.hivesNear(m.x, m.y, m.z, 20);
    if (!near.length) return;
    let pick = near.find((h) => !b.avoid.some((a) => a.x === h.x && a.y === h.y && a.z === h.z));
    if (!pick) { b.avoid = []; pick = near[0]; }
    b.hive = { x: pick.x, y: pick.y, z: pick.z };
  }
}

class GoToHiveGoal extends BeeGoal {
  private ticks = 0;
  private stuck = 0;
  protected can(): boolean {
    const h = this.b.hive;
    return !!h && !within(this.m, h, 2) && hiveOk(this.m, this.env) && wantsHive(this.m, this.env);
  }
  start(): void { this.ticks = this.stuck = 0; }
  stop(): void { this.m.stopNavigation(); }
  private giveUp(): void {
    const b = this.b;
    b.avoid.push(b.hive!);
    while (b.avoid.length > 3) b.avoid.shift();
    b.hive = null; b.hiveWait = 200;
  }
  tick(): void {
    const m = this.m, h = this.b.hive!;
    if (++this.ticks > 2400) { this.giveUp(); return; }
    if (m.navigating) return;
    if (!within(m, h, 16)) { driftTowards(m, this.env, h); return; }
    // To the air before its hole, where there is room to go in.
    const [sx, sz] = FACING_STEP[HIVE_STATE[this.env.world.getBlockOr(h.x, h.y, h.z, 0)]?.facing ?? 'south'];
    m.navigateTo(this.env.world, h.x + sx + 0.5, h.y, h.z + sz + 0.5, 1);
    const e = m.pathEnd;
    if (!e || Math.max(Math.abs(e.x - h.x), Math.abs(e.y - h.y), Math.abs(e.z - h.z)) > 1) { if (++this.stuck > 3) this.giveUp(); }
  }
}

/** Back to a flower it knows when it has found no other for a while (vanilla BeeGoToKnownFlowerGoal). */
class GoToFlowerGoal extends BeeGoal {
  private ticks = 0;
  protected can(): boolean {
    const b = this.b;
    return !!b.flower && b.sinceNectar > MISSES_FLOWER && !b.nectar && !this.env.raining() && !within(this.m, b.flower, 2);
  }
  start(): void { this.ticks = 0; }
  stop(): void { this.m.stopNavigation(); }
  tick(): void {
    const b = this.b, f = b.flower!;
    if (++this.ticks > 2400 || !within(this.m, f, TOO_FAR)) { b.flower = null; return; }
    if (!this.m.navigating) driftTowards(this.m, this.env, f);
  }
}

/** Pollen falling on crops below helps them grow (vanilla BeeGrowCropGoal). */
class GrowCropGoal extends BeeGoal {
  readonly flags = 0;
  protected can(): boolean { return this.b.crops < MAX_CROPS && this.env.rand() >= 0.3 && this.b.nectar && hiveOk(this.m, this.env); }
  tick(): void {
    if (Math.floor(this.env.rand() * 30) !== 0) return;
    const m = this.m;
    for (let i = 1; i <= 2; i++) if (this.env.growCrop(Math.floor(m.x), Math.floor(m.y) - i, Math.floor(m.z))) this.b.crops++;
  }
}

/** Drift about, back towards the hive when it has strayed (vanilla BeeWanderGoal). */
class BeeWanderGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean { return !this.m.navigating && Math.floor(this.env.rand() * 10) === 0; }
  canContinue(): boolean { return this.m.navigating; }
  start(): void {
    const m = this.m, h = m.bee!.hive;
    const home = h && !within(m, h, 24) && hiveOk(m, this.env);
    const s = airSpot(m, this.env, home ? yawTowards(h.x + 0.5 - m.x, h.z + 0.5 - m.z) : m.yaw, Math.PI / 2, 8, 7, 0, 3);
    if (s) m.navigateTo(this.env.world, s.x, s.y, s.z, 1);
  }
}

class BeeHurtGoal extends HurtByTargetGoal {
  canUse(): boolean { return !this.m.bee!.stung && super.canUse(); }
  canContinue(): boolean { return !this.m.bee!.stung && super.canContinue(); }
}
class BeeAngryGoal extends AngryAtPlayerGoal {
  canUse(): boolean { return !this.m.bee!.stung && super.canUse(); }
}

/** vanilla Bee.registerGoals. */
function registerBee(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  goals.add(0, new BeeAttackGoal(m, env, 1.4, true));
  goals.add(1, new EnterHiveGoal(m, env));
  goals.add(2, new BreedGoal(m, env, 1));
  goals.add(3, new TemptGoal(m, env, 1.25, m.def.tempt));
  goals.add(4, new PollinateGoal(m, env));
  goals.add(5, new FollowParentGoal(m, env, 1.25));
  goals.add(5, new LocateHiveGoal(m, env));
  goals.add(5, new GoToHiveGoal(m, env));
  goals.add(6, new GoToFlowerGoal(m, env));
  goals.add(7, new GrowCropGoal(m, env));
  goals.add(8, new BeeWanderGoal(m, env));
  goals.add(9, new FloatGoal(m, env));
  targets.add(1, new BeeHurtGoal(m, env, true));
  targets.add(2, new BeeAngryGoal(m, env));
}

setMobGoals('bee', registerBee);
