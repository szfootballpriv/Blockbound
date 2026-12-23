import type { Mob } from './Mob';
import {
  BreedGoal, FloatGoal, FollowParentGoal, Goal, LookAtPlayerGoal, PanicGoal, StrollGoal, TemptGoal, JUMP, LOOK, MOVE,
  setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { findPath } from './pathfinding';
import { BLOCKS, COLLISION, FLUID_KIND, IS_SOLID } from '../../world/blocks';
import { collectCollisions } from '../../player/physics';
import type { World } from '../../world/World';

/**
 * The goat (vanilla Goat and GoatAi). Now and then it squares up to
 * something standing still, lowers its head and charges; every half minute
 * or so it leaps to a ledge it could not walk to. A charge that ends in
 * hard rock or a tree trunk costs it a horn.
 */

const DEG = Math.PI / 180;
const GRAVITY = 0.08;
/** Blocks that snap a horn off (vanilla #snaps_goat_horn, those this game has). */
const SNAPS: ReadonlySet<number> = new Set(BLOCKS.filter((b) => b.name.endsWith('_log')
  || ['stone', 'coal_ore', 'iron_ore', 'copper_ore', 'emerald_ore'].includes(b.name.replace('blockbound:', ''))).map((b) => b.id));
export const GOAT_HORNS = ['ponder', 'sing', 'seek', 'feel', 'admire', 'call', 'yearn', 'dream'] as const;

const between = (env: MobEnv, a: number, b: number) => a + Math.floor(env.rand() * (b - a + 1));
export const screaming = (m: Mob) => m.variant === 'screaming';
/** Ticks until the next charge (vanilla TIME_BETWEEN_RAMS and TIME_BETWEEN_RAMS_SCREAMER). */
export const ramPause = (m: Mob, env: Pick<MobEnv, 'rand'>) => { const [a, b] = screaming(m) ? [100, 300] : [600, 6000]; return a + Math.floor(env.rand() * (b - a + 1)); };
/** Ticks until the next leap (vanilla TIME_BETWEEN_LONG_JUMPS). */
export const jumpPause = (env: Pick<MobEnv, 'rand'>) => 600 + Math.floor(env.rand() * 601);

/** A cell it can stand in on a full block (vanilla isStableDestination with no path malus). */
function stable(w: World, x: number, y: number, z: number, height: number): boolean {
  const below = w.getBlockOr(x, y - 1, z, 0);
  if (!IS_SOLID[below] || COLLISION[below * 6 + 4] < 1) return false;
  for (let k = 0; k < height; k++) {
    const id = w.getBlockOr(x, y + k, z, 1);
    if (!Number.isNaN(COLLISION[id * 6]) || FLUID_KIND[id] !== 0) return false;
  }
  return true;
}

/** How far a kind leaps, how often, and what it would rather land on (vanilla LongJumpToRandomPos, LongJumpToPreferredBlock). */
export interface LeapStyle {
  across: number;
  up: number;
  pause: (env: Pick<MobEnv, 'rand'>) => number;
  /** Landing cells it goes for half the time (frogs: lily pads). */
  prefer?: (w: World, x: number, y: number, z: number) => boolean;
}
const GOAT_LEAP: LeapStyle = { across: 5, up: 5, pause: jumpPause };

interface Cell { x: number; y: number; z: number }
const cellOf = (p: { x: number; y: number; z: number }): Cell => ({ x: Math.floor(p.x), y: Math.floor(p.y + 1e-3), z: Math.floor(p.z) });
const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y && a.z === b.z;

/**
 * Charge (vanilla PrepareRamNearestTarget and RamTarget): walk to a spot 4-7
 * blocks straight away from the victim, lower the head for a second, then
 * run at it three times as fast. It gives up if it cannot get into place in
 * 8 seconds, and starts over when the victim moves.
 */
export class RamGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  private victim: MobPlayer | null = null;
  private at: Cell | null = null;
  private from: Cell | null = null;
  private time = 0;
  private ready = 0;
  private to: { x: number; y: number; z: number } | null = null;
  private done = false;
  private last = { x: 0, z: 0 };

  private *victims(): Generator<MobPlayer> {
    if (this.env.difficulty() !== 'peaceful') for (const p of this.env.players()) if (p.attackable) yield p;
    const m = this.m, r = m.followRange;
    for (const o of this.env.mobsNear(m.x, m.y, m.z, r, r, r)) if (o !== m && o.type !== 'goat' && o.alive) yield this.env.view(o);
  }
  /** Where to charge a victim in `at` from: the far end of each clear straight run, nearest first. */
  private startFor(at: Cell): Cell | null {
    const w = this.env.world, h = Math.ceil(this.m.height), m = this.m;
    if (!stable(w, at.x, at.y, at.z, h)) return null;
    const spots: Cell[] = [];
    for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
      let n = 0;
      while (n < 7 && stable(w, at.x + dx * (n + 1), at.y, at.z + dz * (n + 1), h)) n++;
      if (n >= 4) spots.push({ x: at.x + dx * n, y: at.y, z: at.z + dz * n });
    }
    const d2 = (c: Cell) => (c.x + 0.5 - m.x) ** 2 + (c.y - m.y) ** 2 + (c.z + 0.5 - m.z) ** 2;
    spots.sort((a, b) => d2(a) - d2(b));
    return spots.find((c) => same(c, cellOf(m)) || findPath(w, m, c.x, c.y, c.z)?.reached) ?? null;
  }
  private choose(v: MobPlayer): boolean {
    this.at = cellOf(v);
    this.from = this.startFor(this.at);
    this.ready = 0;
    return this.from !== null;
  }
  canUse(): boolean {
    const m = this.m;
    if (m.ramWait > 0 || (m.age + m.id) % 10 !== 0 || !m.onGround || m.tempted || m.inLove > 0) return false;
    let best: MobPlayer | null = null, bestD = m.followRange ** 2;
    for (const v of this.victims()) {
      const d = (v.x - m.x) ** 2 + (v.y - m.y) ** 2 + (v.z - m.z) ** 2;
      if (d < bestD && this.env.canSee(m, v.x, v.eyeY, v.z)) { best = v; bestD = d; }
    }
    this.victim = best;
    return best !== null && this.choose(best);
  }
  canContinue(): boolean { return !this.done; }
  start(): void { this.time = 0; this.to = null; this.done = false; this.walk(); }
  stop(): void {
    const m = this.m;
    m.crouching = m.sprinting = false;
    m.stopNavigation();
    // vanilla PrepareRam.stop: a charge that never came to it waits only the shortest pause.
    if (this.to) m.ramWait = ramPause(m, this.env); else m.ramWait = screaming(m) ? 100 : 600;
    this.victim = this.to = null;
  }
  private walk(): void {
    const f = this.from!;
    if (!same(f, cellOf(this.m))) this.m.navigateTo(this.env.world, f.x + 0.5, f.y, f.z + 0.5, 1.25);
  }
  tick(): void {
    this.time++;
    if (this.to) { this.charge(); return; }
    const m = this.m, v = this.victim ? this.env.player(this.victim.id) : null;
    if (!v || !v.attackable || this.time > 160) { this.done = true; return; }
    m.lookAt(v.x, v.eyeY, v.z, 30 * DEG, 30 * DEG);
    const at = cellOf(v);
    if (!same(at, this.at!)) {
      m.crouching = false;
      if (!this.choose(v)) { this.done = true; return; }
      this.walk();
      return;
    }
    if (!same(cellOf(m), this.from!)) { m.crouching = false; this.ready = 0; if (!m.navigating) this.walk(); return; }
    m.crouching = true; // head down (vanilla entity event 58)
    if (++this.ready === 1) this.env.sound(m, 'entity.goat.prepare_ram');
    if (this.ready < 20) return;
    // vanilla getEdgeOfBlock: to the far edge of the block the victim stands in.
    this.to = { x: at.x + 0.5 + 0.5 * Math.sign(at.x - this.from!.x), y: at.y, z: at.z + 0.5 + 0.5 * Math.sign(at.z - this.from!.z) };
    this.time = 0;
    this.last = { x: m.x, z: m.z };
    m.sprinting = true;
  }
  private charge(): void {
    const m = this.m, to = this.to!;
    const dx = to.x - this.from!.x - 0.5, dz = to.z - this.from!.z - 0.5, len = Math.hypot(dx, dz) || 1;
    // Whoever it runs into is thrown back, the nearest first.
    const h = m.width / 2;
    for (const v of this.victims()) {
      const vh = v.halfWidth ?? 0.3;
      if (Math.abs(v.x - m.x) >= h + vh || Math.abs(v.z - m.z) >= h + vh || v.y >= m.y + m.height || v.y + (v.height ?? 1.8) <= m.y) continue;
      this.env.ram(m, v, (m.baby ? 1 : 2.5) * Math.max(0.2, Math.min(3, m.moveSpeed * 3 * 1.65)), -dx / len, -dz / len);
      this.done = true;
      return;
    }
    // Did it run into something that takes a horn off?
    const moved = Math.hypot(m.x - this.last.x, m.z - this.last.z);
    const c = cellOf({ x: m.x + dx / len, y: m.y, z: m.z + dz / len }), w = this.env.world;
    if (this.time > 2 && (SNAPS.has(w.getBlockOr(c.x, c.y, c.z, 0)) || SNAPS.has(w.getBlockOr(c.x, c.y + 1, c.z, 0)))) {
      this.env.event(m, 'attack');
      this.env.dropHorn(m);
      this.done = true;
      return;
    }
    this.last = { x: m.x, z: m.z };
    const left = (to.x - m.x) * dx / len + (to.z - m.z) * dz / len;
    if (left <= 0.25 || this.time > 200 || (this.time > 5 && moved < 0.01)) { this.done = true; return; }
    m.moveTo(to.x, m.y, to.z, 3);
  }
}

/**
 * The jump that carries a mob from where it stands to a spot, trying each
 * angle in turn, or null when none reaches it in the clear (vanilla
 * LongJumpUtil.calculateJumpVectorForAngle; the flight has no drag).
 */
export function longJump(w: World, m: Mob, target: Cell, angles: readonly number[], maxSpeed = 1.5): { x: number; y: number; z: number } | null {
  let dx = target.x + 0.5 - m.x, dz = target.z + 0.5 - m.z;
  const dy = target.y + 0.5 - m.y, full = Math.hypot(dx, dz);
  if (full < 1) return null;
  const ux = dx / full, uz = dz / full, d = full - 0.5;
  dx = ux * d; dz = uz * d;
  for (const deg of angles) {
    const a = deg * DEG, cos = Math.cos(a), sin = Math.sin(a);
    const v2 = d * d * GRAVITY / (d * Math.sin(2 * a) - 2 * dy * cos * cos);
    if (!(v2 > 0) || Math.sqrt(v2) > maxSpeed) continue;
    const v = Math.sqrt(v2), vx = v * cos, vy = v * sin, n = Math.ceil(d / vx) * 2;
    const h = m.width / 2 - 0.02;
    let clear = true;
    for (let i = 1; i < n && clear; i++) {
      const t = i / 2, x = m.x + ux * vx * t, y = m.y + vy * t - GRAVITY / 2 * t * t, z = m.z + uz * vx * t;
      if (collectCollisions(w, { minX: x - h, minY: y + 0.02, minZ: z - h, maxX: x + h, maxY: y + m.height, maxZ: z + h }, []).length) clear = false;
    }
    if (clear) return { x: ux * vx * 0.95, y: vy * 0.95, z: uz * vx * 0.95 };
  }
  return null;
}

/**
 * Leap somewhere up to 5 blocks off that it could not walk to (vanilla
 * LongJumpToRandomPos and LongJumpMidJump): it looks for a spot, stares at
 * it for 2 seconds, and goes.
 */
export class LongJumpGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  private jump: { x: number; y: number; z: number } | null = null;
  private spot: Cell | null = null;
  private wait = 0;
  private time = 0;
  private flying = false;
  private done = false;
  private choosy = false;
  constructor(m: Mob, env: MobEnv, private style: LeapStyle = GOAT_LEAP) { super(m, env); }
  canUse(): boolean {
    const m = this.m;
    return m.jumpWait <= 0 && m.onGround && !m.inWater && !m.inLava && !m.navigating && !m.tempted && m.inLove <= 0;
  }
  canContinue(): boolean { return !this.done; }
  start(): void { this.jump = null; this.time = this.wait = 0; this.flying = this.done = false; this.choosy = !!this.style.prefer && this.env.rand() < 0.5; this.m.stopNavigation(); }
  stop(): void {
    const m = this.m;
    m.discardFriction = m.pouncing = false;
    // vanilla: half the pause when it found nowhere to go.
    m.jumpWait = this.flying ? this.style.pause(this.env) : Math.floor(this.style.pause(this.env) / 2);
  }
  private search(): void {
    const m = this.m, w = this.env.world, c = cellOf(m);
    const angles = [65, 70, 75, 80].map((a) => [this.env.rand(), a]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
    const { across, up, prefer } = this.style;
    const spots: Cell[] = [];
    if (this.choosy) {
      for (let dy = -up; dy <= up; dy++) for (let dz = -across; dz <= across; dz++) for (let dx = -across; dx <= across; dx++) {
        if ((dx || dz) && prefer!(w, c.x + dx, c.y + dy, c.z + dz)) spots.push({ x: c.x + dx, y: c.y + dy, z: c.z + dz });
      }
      if (spots.length) spots.splice(0, spots.length, ...[0, 1].map(() => spots[Math.floor(this.env.rand() * spots.length)]));
      else this.choosy = false;
    }
    for (let i = 0; i < 4; i++) {
      const dx = between(this.env, -across, across), dy = between(this.env, -up, up), dz = between(this.env, -across, across);
      // Farther spots are likelier (vanilla weighs them by the distance squared).
      if ((dx === 0 && dz === 0) || this.env.rand() * (2 * across * across + up * up) >= dx * dx + dy * dy + dz * dz) continue;
      if (!this.choosy) spots.push({ x: c.x + dx, y: c.y + dy, z: c.z + dz });
    }
    for (const t of spots) {
      if (!prefer?.(w, t.x, t.y, t.z) && !stable(w, t.x, t.y, t.z, Math.ceil(m.height))) continue;
      const v = longJump(w, m, t, angles);
      // It only leaps where it could not walk; lily pads always count as such (vanilla FrogNodeEvaluator).
      if (!v || (!prefer?.(w, t.x, t.y, t.z) && findPath(w, m, t.x, t.y, t.z, 64)?.reached)) continue;
      this.jump = v; this.spot = t; this.wait = 0;
      return;
    }
  }
  tick(): void {
    const m = this.m;
    this.time++;
    if (this.flying) {
      if (this.time > 3 && (m.onGround || m.inWater || m.inLava)) { m.vx *= 0.1; m.vz *= 0.1; this.done = true; }
      return;
    }
    if (this.time > 200 || !m.onGround || m.lastHurtBy !== null) { this.done = true; return; }
    if (!this.jump) { this.search(); return; }
    const s = this.spot!;
    m.lookAt(s.x + 0.5, s.y + 0.5, s.z + 0.5, 30 * DEG, 40 * DEG);
    if (++this.wait < 40) return;
    this.flying = true;
    this.time = 0;
    m.yaw = Math.atan2(-this.jump.x, -this.jump.z);
    m.vx = this.jump.x; m.vy = this.jump.y; m.vz = this.jump.z;
    m.discardFriction = m.pouncing = true;
    this.env.event(m, 'hop');
  }
}

/** vanilla GoatAi: panic, breed, follow wheat, ram, leap, follow a parent, wander. */
function registerGoat(m: Mob, env: MobEnv, goals: GoalSelector): void {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 2));
  goals.add(2, new BreedGoal(m, env, 1));
  goals.add(3, new TemptGoal(m, env, 1.25, m.def.tempt));
  goals.add(4, new RamGoal(m, env));
  goals.add(5, new LongJumpGoal(m, env));
  goals.add(6, new FollowParentGoal(m, env, 1.25));
  goals.add(7, new StrollGoal(m, env, 1, 60));
  goals.add(8, new LookAtPlayerGoal(m, env, 6));
}

setMobGoals('goat', registerGoat);
