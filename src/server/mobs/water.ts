import type { Mob } from './Mob';
import {
  Goal, LookAtPlayerGoal, RandomLookAroundGoal, LOOK, MOVE, JUMP, setMobGoals, type MobEnv, type MobPlayer,
} from './goals';
import { HurtByTargetGoal, MeleeAttackGoal } from './monsters';
import { SwimPanicGoal, SwimStrollGoal } from './frog';
import { randomSwimTarget } from './pathfinding';
import { AIR, FLUID_KIND, FLUID_WATER } from '../../world/blocks';
import type { World } from '../../world/World';
import type { MobType } from '../../mobs/defs';

/**
 * Life in the water (vanilla AbstractFish, Pufferfish, Squid, GlowSquid and
 * Dolphin): fish keep away from players and swim in schools behind a leader,
 * pufferfish blow themselves up, squid drift along in pulses, and dolphins
 * come up for air, leap, play with what floats about and swim with players.
 */

const isWater = (w: World, x: number, y: number, z: number): boolean => FLUID_KIND[w.getBlockOr(Math.floor(x), Math.floor(y), Math.floor(z), AIR)] === FLUID_WATER;
const isAir = (w: World, x: number, y: number, z: number): boolean => w.getBlockOr(Math.floor(x), Math.floor(y), Math.floor(z), 1) === AIR;
const dist2 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

// --- Fish ---------------------------------------------------------------------------

/** The most fish behind one leader, itself included (vanilla getMaxSchoolSize). */
export const SCHOOL_SIZE: Partial<Record<MobType, number>> = { cod: 8, salmon: 5, tropical_fish: 8 };

const following = (m: Mob): boolean => m.leader !== null && m.leader.alive;
export function leaveSchool(m: Mob): void {
  if (m.leader) m.leader.school = Math.max(1, m.leader.school - 1);
  m.leader = null;
}

/** Keep close to the leader of a school, or gather one (vanilla FollowFlockLeaderGoal). */
export class SchoolGoal extends Goal {
  readonly flags = 0;
  private repath = 0;
  private wait: number;
  constructor(m: Mob, env: MobEnv) { super(m, env); this.wait = this.pause(); }
  private pause(): number { return 100 + Math.floor(this.env.rand() * 100) % 20; }

  canUse(): boolean {
    const m = this.m, most = SCHOOL_SIZE[m.type]!;
    if (m.school > 1) return false;
    if (following(m)) return true;
    if (this.wait-- > 0) return false;
    this.wait = this.pause();
    const near = [...this.env.mobsNear(m.x, m.y, m.z, 8, 8, 8)].filter((o) => o.type === m.type && o.alive);
    const leader = near.find((o) => o.school > 1 && o.school < most) ?? m;
    for (const o of near) {
      if (leader.school >= most) break;
      if (o === leader || o.school > 1 || following(o)) continue;
      o.leader = leader;
      leader.school++;
    }
    return following(m);
  }
  canContinue(): boolean { return following(this.m) && dist2(this.m, this.m.leader!) <= 121; }
  start(): void { this.repath = 0; }
  stop(): void { leaveSchool(this.m); }
  tick(): void {
    if (--this.repath > 0) return;
    this.repath = 10;
    const m = this.m, l = m.leader!;
    // Each keeps its own place around the leader, so the school does not swim in one heap.
    const a = m.id * 2.4, r = 0.6 + (m.id % 3) * 0.5;
    const x = l.x + Math.cos(a) * r, y = l.y + ((m.id % 5) - 2) * 0.3, z = l.z + Math.sin(a) * r;
    const to = isWater(this.env.world, x, y, z) ? { x, y, z } : l;
    m.navigateTo(this.env.world, to.x, to.y, to.z, 1);
  }
}

/** Fish swim about on their own only while they follow nobody. */
class FishStrollGoal extends SwimStrollGoal {
  canUse(): boolean { return !following(this.m) && super.canUse(); }
}

/** Dart away from players who come within 8 blocks (vanilla AvoidEntityGoal for fish). */
class SwimAvoidGoal extends Goal {
  readonly flags = MOVE;
  private from: string | null = null;
  constructor(m: Mob, env: MobEnv, private range: number, private walk: number, private sprint: number) { super(m, env); }
  canUse(): boolean {
    const m = this.m;
    if (!m.inWater) return false;
    let best: MobPlayer | null = null, d = this.range * this.range;
    for (const p of this.env.players()) { const q = dist2(p, m); if (q < d && this.env.canSee(m, p.x, p.eyeY, p.z)) { d = q; best = p; } }
    if (!best) return false;
    // Of a few spots, the first one farther from the player than it is now.
    for (let i = 0; i < 4; i++) {
      const t = randomSwimTarget(this.env.world, m, () => this.env.rand(), 16, 7);
      if (!t || dist2({ x: t.x + 0.5, y: t.y, z: t.z + 0.5 }, best) < d) continue;
      if (!m.navigateTo(this.env.world, t.x + 0.5, t.y, t.z + 0.5, this.walk)) continue;
      this.from = best.id;
      return true;
    }
    return false;
  }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
  tick(): void {
    const p = this.from ? this.env.player(this.from) : null;
    if (p) this.m.pathSpeed = dist2(p, this.m) < 49 ? this.sprint : this.walk;
  }
}

for (const type of ['cod', 'salmon', 'tropical_fish', 'pufferfish'] as const) {
  setMobGoals(type, (m, env, goals) => {
    goals.add(0, new SwimPanicGoal(m, env, 1.25));
    goals.add(2, new SwimAvoidGoal(m, env, 8, 1.6, 1.4));
    goals.add(4, new FishStrollGoal(m, env, 1, 40));
    if (type !== 'pufferfish') goals.add(5, new SchoolGoal(m, env));
  });
}

/** Those a pufferfish is not afraid of (vanilla #not_scary_for_pufferfish). */
const NOT_SCARY: ReadonlySet<MobType> = new Set<MobType>(['turtle', 'axolotl', 'cod', 'pufferfish', 'salmon', 'tropical_fish', 'dolphin', 'squid', 'glow_squid', 'tadpole'] as MobType[]);

/** Whoever comes within 2 blocks makes it swell up in two steps, and touching it then hurts and poisons (vanilla Pufferfish). */
export function tickPufferfish(m: Mob, env: MobEnv): void {
  const near: MobPlayer[] = [];
  for (const p of env.players()) if (p.attackable && Math.abs(p.x - m.x) < 2.6 && Math.abs(p.z - m.z) < 2.6 && p.y < m.y + 2.7 && p.y + (p.height ?? 1.8) > m.y - 2) near.push(p);
  for (const o of env.mobsNear(m.x, m.y, m.z, 2.8, 2.8, 2.8)) if (o !== m && o.alive && !NOT_SCARY.has(o.type)) near.push(env.view(o));
  if (near.length) {
    m.deflate = 0;
    m.inflate++;
    if (m.puff === 0) setPuff(m, 1);
    else if (m.inflate > 40 && m.puff === 1) setPuff(m, 2);
  } else {
    m.inflate = 0;
    if (m.puff > 0) {
      m.deflate++;
      if (m.deflate > 60 && m.puff === 2) setPuff(m, 1);
      else if (m.deflate > 100 && m.puff === 1) setPuff(m, 0);
    }
  }
  if (m.puff === 0) return;
  const w = m.width / 2;
  for (const p of near) {
    const h = p.halfWidth ?? 0.3, reach = p.mob ? 0.3 : 0;
    if (Math.abs(p.x - m.x) < w + h + reach && Math.abs(p.z - m.z) < w + h + reach && p.y < m.y + m.height + reach && p.y + (p.height ?? 1.8) > m.y - reach) env.attack(m, p);
  }
}

/** How far a pufferfish is blown up: 0, 1 or 2. */
export function setPuff(m: Mob, puff: number): void {
  m.puff = puff;
  m.extraVersion++;
}

// --- Squid --------------------------------------------------------------------------

/** Its way: a random direction it keeps for a while, or away from whoever hurt it (vanilla SquidRandomMovementGoal and SquidFleeGoal). */
function steerSquid(m: Mob, env: MobEnv): void {
  const s = m.squid!;
  const foe = m.lastHurtBy !== null && m.inWater ? env.player(m.lastHurtBy) : null;
  if (foe && dist2(foe, m) < 100) {
    let dx = m.x - foe.x, dy = m.y - foe.y, dz = m.z - foe.z;
    const water = isWater(env.world, m.x + dx, m.y + dy, m.z + dz), air = isAir(env.world, m.x + dx, m.y + dy, m.z + dz);
    if (water || air) {
      const len = Math.hypot(dx, dy, dz) || 1, k = (len > 5 ? 3 - (len - 5) / 5 : 3) / len;
      dx *= k; dy *= k; dz *= k;
      if (air) dy = 0;
      s.tx = dx / 20; s.ty = dy / 20; s.tz = dz / 20;
    }
    return;
  }
  if (m.noActionTime > 100) { s.tx = s.ty = s.tz = 0; return; }
  if (Math.floor(env.rand() * 50) !== 0 && m.inWater && (s.tx || s.ty || s.tz)) return;
  const f = env.rand() * Math.PI * 2;
  s.tx = Math.cos(f) * 0.2; s.ty = -0.1 + env.rand() * 0.2; s.tz = Math.sin(f) * 0.2;
}

/** One tick of a squid (vanilla Squid.aiStep): it shoots forward as its arms close, then glides. */
export function tickSquid(m: Mob, env: MobEnv, taut: boolean): void {
  const s = m.squid!;
  if (!taut) steerSquid(m, env);
  s.beat += s.rate;
  if (s.beat > Math.PI * 2) {
    s.beat -= Math.PI * 2;
    if (Math.floor(env.rand() * 10) === 0) s.rate = 1 / (env.rand() + 1) * 0.2;
    env.event(m, 'pulse');
  }
  if (!m.inWater) {
    // Stranded: it lies on its side, waving its arms, and slides nowhere.
    m.vx = m.vz = 0;
    m.vy = (m.vy - 0.08) * 0.98;
    m.pitch += (-Math.PI / 2 - m.pitch) * 0.02;
    return;
  }
  if (s.beat < Math.PI) { if (s.beat / Math.PI > 0.75) s.push = 1; }
  else s.push *= 0.9;
  if (taut) return;
  m.vx = s.tx * s.push; m.vy = s.ty * s.push; m.vz = s.tz * s.push;
  const across = Math.hypot(m.vx, m.vz);
  if (across > 1e-5 || Math.abs(m.vy) > 1e-5) {
    let d = (Math.atan2(-m.vx, -m.vz) - m.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
    m.yaw += d * 0.1;
    m.pitch += (-Math.atan2(across, m.vy) - m.pitch) * 0.1;
  }
  m.headYaw = m.yaw;
}

/** Every squid beats its arms in its own time (vanilla: tentacleSpeed 0.1 to 0.2). */
export const newSquid = (rand: () => number): NonNullable<Mob['squid']> => ({ tx: 0, ty: 0, tz: 0, beat: rand() * Math.PI * 2, rate: 1 / (rand() + 1) * 0.2, push: 0 });

setMobGoals('squid', () => {});
setMobGoals('glow_squid', () => {});

// --- Dolphins -----------------------------------------------------------------------

/** Four minutes of breath, two of a wet skin (vanilla Dolphin). */
export const DOLPHIN_AIR = 4800;
export const DOLPHIN_MOISTURE = 2400;

/** Up for a breath before the last seven seconds of it (vanilla BreathAirGoal). */
class BreathAirGoal extends Goal {
  readonly flags = MOVE | LOOK;
  canUse(): boolean { return this.m.air < 140; }
  canContinue(): boolean { return this.canUse(); }
  interruptible(): boolean { return false; }
  start(): void { this.up(); }
  tick(): void {
    this.up();
    if (!isAir(this.env.world, this.m.x, this.m.eyeY, this.m.z)) this.m.vy += 0.02;
  }
  private up(): void {
    const m = this.m, w = this.env.world;
    if (m.navigating && m.age % 20 !== 0) return;
    // The nearest open water surface over a cell close by; straight up if there is none.
    const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
    for (let r = 0; r <= 1; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) for (let k = 0; k <= 40; k++) {
      if (!isWater(w, x + dx, y + k, z + dz)) break;
      if (isAir(w, x + dx, y + k + 1, z + dz) && m.navigateTo(w, x + dx + 0.5, y + k, z + dz + 0.5, 1.2)) return;
    }
    m.navigateTo(w, m.x, m.y + 8, m.z, 1.2);
  }
}

/** Swim along with a player who swims, now and then quickening their stroke (vanilla DolphinSwimWithPlayerGoal). */
class SwimWithPlayerGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private who: string | null = null;
  private last: { x: number; y: number; z: number } | null = null;
  private still = 0;
  private near(): MobPlayer | null {
    let best: MobPlayer | null = null, d = 100;
    for (const p of this.env.players()) { const q = dist2(p, this.m); if (q < d && this.env.inWater(p)) { d = q; best = p; } }
    return best;
  }
  canUse(): boolean {
    const p = this.near();
    if (!p || this.m.target === p.id) return false;
    const l = this.last;
    this.last = { x: p.x, y: p.y, z: p.z };
    if (!l || dist2(l, p) < 0.0016) return false; // treading water is not swimming
    this.who = p.id;
    return true;
  }
  canContinue(): boolean {
    const p = this.who ? this.env.player(this.who) : null;
    return !!p && this.still < 20 && this.env.inWater(p) && dist2(p, this.m) < 256;
  }
  start(): void { this.still = 0; this.env.effect(this.who!, 'dolphins_grace', 100); }
  stop(): void { this.who = null; this.last = null; this.m.stopNavigation(); }
  tick(): void {
    const p = this.env.player(this.who!), m = this.m;
    if (!p) return;
    this.still = this.last && dist2(this.last, p) < 0.0016 ? this.still + 1 : 0;
    this.last = { x: p.x, y: p.y, z: p.z };
    m.lookAt(p.x, p.eyeY, p.z, 20 * Math.PI / 180, 65 * Math.PI / 180);
    if (dist2(p, m) < 6.25) m.stopNavigation();
    else if (!m.navigating || m.age % 5 === 0) m.navigateTo(this.env.world, p.x, p.y, p.z, 4);
    if (Math.floor(this.env.rand() * 6) === 0) this.env.effect(p.id, 'dolphins_grace', 100);
  }
}

/** Leap out of the water and dive back in (vanilla DolphinJumpGoal). */
class DolphinJumpGoal extends Goal {
  readonly flags = MOVE | JUMP;
  private out = false;
  private ahead(): [number, number] {
    // Along the axis it faces most (vanilla getMotionDirection).
    const x = -Math.sin(this.m.yaw), z = -Math.cos(this.m.yaw);
    return Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0] : [0, Math.sign(z)];
  }
  canUse(): boolean {
    const m = this.m, w = this.env.world;
    if (!m.inWater || Math.floor(this.env.rand() * 10) !== 0) return false;
    const [dx, dz] = this.ahead(), y = Math.floor(m.y);
    return [0, 1, 4, 5, 6, 7].every((k) => {
      const x = Math.floor(m.x) + dx * k, z = Math.floor(m.z) + dz * k;
      return isWater(w, x, y, z) && isAir(w, x, y + 1, z) && isAir(w, x, y + 2, z);
    });
  }
  start(): void {
    const m = this.m, [dx, dz] = this.ahead();
    m.stopNavigation();
    m.vx += dx * 0.6; m.vy += 0.7; m.vz += dz * 0.6;
    m.pouncing = true;
    this.out = false;
    this.env.sound(m, 'entity.dolphin.jump');
  }
  canContinue(): boolean {
    const m = this.m;
    return !m.onGround && !(this.out && m.inWater && (m.vy * m.vy < 0.03 || Math.abs(m.pitch) < 0.17 || m.vy > -0.2));
  }
  interruptible(): boolean { return false; }
  stop(): void { this.m.pitch = 0; this.m.pouncing = false; }
  tick(): void {
    const m = this.m;
    if (!m.inWater) this.out = true;
    // Its nose follows the arc.
    const across = Math.hypot(m.vx, m.vz);
    if (across > 1e-3) { m.pitch = -Math.atan2(m.vy, across); m.yaw = m.headYaw = Math.atan2(-m.vx, -m.vz); }
  }
}

/** Fetch something that floats about and toss it ahead (vanilla PlayWithItemsGoal). */
class PlayWithItemsGoal extends Goal {
  readonly flags = 0;
  private wait = 0;
  private item() { for (const e of this.env.itemsNear(this.m.x, this.m.y, this.m.z, 8)) if (isWater(this.env.world, e.x, e.y, e.z)) return e; return null; }
  canUse(): boolean { return this.wait <= this.m.age && this.m.inWater && (this.m.held !== null || this.item() !== null); }
  start(): void { this.go(); }
  tick(): void {
    if (this.m.held) { this.env.toss(this.m); this.env.sound(this.m, 'entity.dolphin.play'); this.wait = this.m.age + Math.floor(this.env.rand() * 100); }
    else if (this.m.age % 5 === 0) this.go();
  }
  stop(): void { if (this.m.held) this.env.toss(this.m); }
  private go(): void { const e = this.item(); if (e) this.m.navigateTo(this.env.world, e.x, e.y, e.z, 1.2); }
}

/** It wanders only while it has no one to pay back (in vanilla the wandering often cuts its attack short). */
class DolphinStrollGoal extends SwimStrollGoal {
  canUse(): boolean { return this.m.target === null && super.canUse(); }
}

setMobGoals('dolphin', (m, env, goals, targets) => {
  goals.add(0, new BreathAirGoal(m, env));
  goals.add(2, new SwimWithPlayerGoal(m, env));
  goals.add(4, new DolphinStrollGoal(m, env, 1, 10));
  goals.add(4, new RandomLookAroundGoal(m, env));
  goals.add(5, new LookAtPlayerGoal(m, env, 6));
  goals.add(5, new DolphinJumpGoal(m, env));
  goals.add(6, new MeleeAttackGoal(m, env, 1.2, true));
  goals.add(8, new PlayWithItemsGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env, true));
});

/** Dolphins breathe air, dry out on land, and thrash about there trying to get back (vanilla Dolphin.tick). Returns true when drying hurts. */
export function tickDolphin(m: Mob, env: MobEnv, wet: boolean): boolean {
  if (wet) { m.moisture = DOLPHIN_MOISTURE; return false; }
  m.moisture--;
  if (m.onGround && !m.noAi) {
    // vanilla TryFindWaterGoal: towards any water within two blocks.
    const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
    find: for (let dy = -2; dy <= 0; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (isWater(env.world, x + dx, y + dy, z + dz)) {
      m.vx += dx * 0.1; m.vz += dz * 0.1;
      break find;
    }
    m.vx += (env.rand() * 2 - 1) * 0.2; m.vy = 0.5; m.vz += (env.rand() * 2 - 1) * 0.2;
    m.yaw = env.rand() * Math.PI * 2;
    m.onGround = false;
  }
  return m.moisture <= 0;
}
