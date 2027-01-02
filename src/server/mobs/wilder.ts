import { AIR, FLUID_KIND, FLUID_WATER, GRASS_BLOCK, GRAVEL, IS_SOLID, PACKED_ICE, SNOW_BLOCK, STONE } from '../../world/blocks';
import type { World } from '../../world/World';
import { SPRINT, type Mob } from './Mob';
import { Goal, JUMP, LOOK, MOVE, StrollGoal, TARGET, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { SwimStrollGoal } from './frog';
import { LongJumpGoal } from './goat';
import { inMeleeRange, targetOf } from './monsters';
import {
  ChargeGoal, ClimbAfterGoal, DefendGoal, DisplayGoal, GrazeGoal, HaulOutGoal, HerdGoal, HuntGoal, PounceGoal, RestGoal, SlipInGoal, StalkGoal, TREE_LEAP, TerritoryGoal,
  WarnGoal, WildAttackGoal, basks, byWater, common, dist2, dry, homeOf, hungry, idle, mayFight, onBranch, preysOn, specialAfter, struck, youngBy,
} from './wild';

/**
 * More of the wildlife (see wild.ts), none of them in Java Edition:
 *
 * - Rhinos (neutral, short of temper) graze the savanna alone or a cow with
 *   her calf; they see badly, and put their head down and charge.
 * - Jaguars (hostile when hungry) hunt in the jungle by day and night, on
 *   the ground, up trees and at the water's edge, crocodiles too. One in
 *   fifty is black.
 * - Anacondas (neutral, but not to be crowded in their water) lie in wait in
 *   swamps and jungle rivers and wind themselves round what they catch.
 * - Orcas (neutral) roam the cold seas in families that hunt together, give
 *   sharks no peace, leap, and come up to breathe.
 * - Eagles circle high over the woods, drop on what they see down there, and
 *   perch in the treetops; they come down on whoever hurts them too.
 * - Blue whales, the greatest of all animals, cross the deep oceans slowly
 *   and do nothing to anybody, but a blow of the tail is not to be provoked.
 * - Snow leopards are leopards of the snowy mountains, as strong as jaguars:
 *   they leap from rock to rock and live on goats.
 * - Elephant seals lie on cold beaches, one bull among his cows; bulls fight
 *   each other for them, and roar at whoever comes too close.
 */
const DEG = Math.PI / 180, TAU = Math.PI * 2;
const wrap = (a: number): number => a - Math.round(a / TAU) * TAU;
const wet = (w: World, x: number, y: number, z: number): boolean => FLUID_KIND[w.getBlockOr(Math.floor(x), Math.floor(y), Math.floor(z), 1)] === FLUID_WATER;

// --- Rhinos ---------------------------------------------------------------------------------

setMobGoals('rhino', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new ChargeGoal(m, env, 18, 70));
  goals.add(2, new WildAttackGoal(m, env, 220));
  // It hears and smells more than it sees: a snort, and then it comes, sure of what it saw or not.
  goals.add(2, new WarnGoal(m, env, { range: () => (youngBy(m, env) ? 10 : 5.5), close: 2.6, patience: 55, bold: () => true }));
  goals.add(9, new GrazeGoal(m, env));
  goals.add(9, new RestGoal(m, env, () => (env.isDay() ? 1 / 1800 : 1 / 500), 7));
  goals.add(9, new DisplayGoal(m, env, 2600, 40));
  goals.add(10, new StrollGoal(m, env, 0.9, 150));
  targets.add(3, new DefendGoal(m, env));
});

// --- Jaguars ---------------------------------------------------------------------------------

setMobGoals('jaguar', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new ClimbAfterGoal(m, env));
  goals.add(1, new StalkGoal(m, env, 6, 24));
  goals.add(1, new PounceGoal(m, env, 2, 3.4, 0.46));
  goals.add(1, new PounceGoal(m, env, 1.8, 3.4, 0.4, true)); // at home in the water as well
  goals.add(2, new WildAttackGoal(m, env, 220));
  goals.add(2, new WarnGoal(m, env, { range: () => (homeOf(m, env) ? 9 : 5), close: 2.2, patience: 60, bold: () => true }));
  goals.add(9, new RestGoal(m, env, () => (onBranch(m, env) ? 1 / 40 : 1 / 1200), 5));
  goals.add(10, new class extends LongJumpGoal { canUse(): boolean { return idle(this.m) && !this.m.baby && !this.m.lying && super.canUse(); } }(m, env, TREE_LEAP));
  goals.add(11, new StrollGoal(m, env, 0.9, 100));
  targets.add(3, new TerritoryGoal(m, env, () => (hungry(m) ? 13 : 0)));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env));
});

// --- Snow leopards ---------------------------------------------------------------------------

const CRAG: ReadonlySet<number> = new Set([SNOW_BLOCK, STONE, PACKED_ICE, GRAVEL, GRASS_BLOCK]);
const CRAG_LEAP = {
  across: 6, up: 5, pause: (env: Pick<MobEnv, 'rand'>) => 500 + Math.floor(env.rand() * 900),
  prefer: (w: World, x: number, y: number, z: number) => CRAG.has(w.getBlockOr(x, y - 1, z, AIR)),
};
setMobGoals('snow_leopard', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new ClimbAfterGoal(m, env));
  goals.add(1, new StalkGoal(m, env, 6, 26));
  // Nothing of its size jumps farther.
  goals.add(1, new PounceGoal(m, env, 2, 4.6, 0.5));
  goals.add(2, new WildAttackGoal(m, env, 200));
  goals.add(2, new WarnGoal(m, env, { range: () => (homeOf(m, env) ? 8 : 4), close: 2, patience: 60, bold: () => true }));
  goals.add(9, new RestGoal(m, env, () => (env.isDay() ? 1 / 900 : 1 / 2400), 6));
  goals.add(10, new class extends LongJumpGoal { canUse(): boolean { return idle(this.m) && !this.m.baby && !this.m.lying && super.canUse(); } }(m, env, CRAG_LEAP));
  goals.add(11, new StrollGoal(m, env, 0.9, 110));
  targets.add(3, new TerritoryGoal(m, env, () => (hungry(m) ? 12 : 0)));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env));
});

// --- Elephant seals --------------------------------------------------------------------------

setMobGoals('elephant_seal', (m, env, goals, targets) => {
  const bull = (): boolean => m.variant === 'bull';
  common(m, env, goals, targets);
  goals.add(1, new WildAttackGoal(m, env, 120));
  goals.add(2, new WarnGoal(m, env, { range: () => (m.inWater ? 0 : youngBy(m, env) ? 6.5 : bull() ? 5 : 3), close: 2, patience: 70, bold: bull }));
  goals.add(8, new SlipInGoal(m, env, 0.9, 140));
  goals.add(8, new HaulOutGoal(m, env, 0.8, 100));
  goals.add(8, new HerdGoal(m, env, 9));
  // Most of what it does ashore is lie there.
  goals.add(9, new RestGoal(m, env, () => (basks(m, env) || !env.isDay() ? 1 / 60 : 1 / 300), 3.5));
  goals.add(9, new DisplayGoal(m, env, 1500, 55, () => bull() && !m.inWater));
  goals.add(10, new SwimStrollGoal(m, env, 0.7, 100));
  goals.add(10, dry(m, env, 0.9, 200));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env, () => m.inWater));
});

// --- Anacondas -------------------------------------------------------------------------------

setMobGoals('anaconda', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new PounceGoal(m, env, 1.6, 3.6, 0.3, true));
  goals.add(1, new PounceGoal(m, env, 1.6, 2.8, 0.26));
  goals.add(2, new WildAttackGoal(m, env, 140));
  goals.add(2, new WarnGoal(m, env, { range: () => (youngBy(m, env) ? 6 : 4), close: 1.7, patience: 60, bold: () => youngBy(m, env) }));
  goals.add(8, new SlipInGoal(m, env, 1, 100));
  goals.add(8, new HaulOutGoal(m, env, 0.7, 160));
  goals.add(9, new RestGoal(m, env, () => (basks(m, env) ? 1 / 100 : 1 / 2000), 4));
  goals.add(10, new SwimStrollGoal(m, env, 0.5, 160));
  goals.add(10, dry(m, env, 0.8, 140));
  targets.add(3, new TerritoryGoal(m, env, () => (m.inWater ? (hungry(m) ? 8 : 3) : 0)));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env, () => byWater(m, env)));
});

// --- Orcas and blue whales ----------------------------------------------------------------------

/** How high the water stands over a spot in it: the first cell above that is none, or null under a roof or ice. */
function surfaceOver(w: World, x: number, y: number, z: number): number | null {
  for (let k = Math.floor(y); k < Math.floor(y) + 64; k++) if (!wet(w, x, k, z)) return w.getBlockOr(Math.floor(x), k, Math.floor(z), 1) === AIR ? k : null;
  return null;
}
/** Up for air now and then: it lies at the surface for a moment and blows. */
class SpoutGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private next = 0;
  private top = 0;
  private left = 0;
  private blown = false;
  constructor(m: Mob, env: MobEnv, private every: number) { super(m, env); this.next = Math.floor(env.rand() * every); }
  canUse(): boolean {
    const m = this.m;
    if (m.age < this.next || !m.inWater || m.target !== null || m.leash) return false;
    const top = surfaceOver(this.env.world, m.x, m.y, m.z);
    if (top === null) { this.next = m.age + 100; return false; }
    this.top = top;
    return true;
  }
  start(): void { this.left = 400; this.blown = false; }
  canContinue(): boolean { return this.left > 0 && this.m.inWater && this.m.target === null; }
  interruptible(): boolean { return true; }
  stop(): void { this.next = this.m.age + Math.floor(this.every * (0.6 + this.env.rand() * 0.8)); this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, up = this.top - m.height * 0.86;
    this.left--;
    if (this.blown || m.y > up - 0.7) {
      if (!this.blown) { this.blown = true; this.left = 50; this.env.event(m, 'spout'); }
      // It drifts on, its back just out of the water.
      m.vy += Math.max(-0.02, Math.min(0.02, (up - m.y) * 0.05));
      m.moveTo(m.x - Math.sin(m.yaw) * 12, Math.min(m.y, up), m.z - Math.cos(m.yaw) * 12, 0.5);
      return;
    }
    m.moveTo(m.x - Math.sin(m.yaw) * 14, up, m.z - Math.cos(m.yaw) * 14, 1);
  }
}

/** Out of the water in one great leap, and down on its side again. */
class BreachGoal extends Goal {
  readonly flags = MOVE | JUMP;
  private phase = 0;
  private time = 0;
  private wait = 0;
  constructor(m: Mob, env: MobEnv, private odds: number, private speed: number) { super(m, env); }
  canUse(): boolean {
    const m = this.m, w = this.env.world;
    if (!m.inWater || !idle(m) || m.age < this.wait || Math.floor(this.env.rand() * this.odds) !== 0) return false;
    // Deep water under it, and open water and sky where it will come down.
    const top = surfaceOver(w, m.x, m.y, m.z);
    if (top === null || top - m.y < m.height || top - m.y > 24) return false;
    const len = m.def.nose + m.def.tail;
    for (let k = 0; k <= 2; k++) {
      const x = m.x - Math.sin(m.yaw) * k * len * 0.6, z = m.z - Math.cos(m.yaw) * k * len * 0.6;
      if (!wet(w, x, top - 1, z) || !wet(w, x, top - 3, z) || w.getBlockOr(Math.floor(x), top + 3, Math.floor(z), 1) !== AIR) return false;
    }
    return true;
  }
  start(): void { this.phase = 0; this.time = 0; this.m.stopNavigation(); this.m.pouncing = true; }
  canContinue(): boolean { return this.phase < 2 && this.time < 160; }
  interruptible(): boolean { return false; }
  stop(): void { this.m.pouncing = false; this.m.pitch = 0; this.wait = this.m.age + 600; }
  tick(): void {
    const m = this.m, fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw);
    this.time++;
    if (this.phase === 0) {
      if (m.inWater) {
        // Faster and faster, almost straight up.
        const k = Math.min(1, this.time / 14) * this.speed;
        m.vy = Math.max(m.vy, k); m.vx = fx * k * 0.38; m.vz = fz * k * 0.38;
      } else this.phase = 1;
    } else if (m.inWater && m.vy < 0) { this.phase = 2; this.env.event(m, 'breach'); }
    const across = Math.hypot(m.vx, m.vz);
    m.pitch = Math.max(-1.35, Math.min(1.2, -Math.atan2(m.vy, Math.max(0.12, across))));
  }
}

setMobGoals('orca', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new PounceGoal(m, env, 2.2, 5, 0.16, true));
  goals.add(2, new WildAttackGoal(m, env, 320));
  goals.add(3, new WarnGoal(m, env, { range: () => (homeOf(m, env) ? 9 : 0), close: 3, patience: 80, bold: () => true })); // a calf is not to be come near
  goals.add(6, new SpoutGoal(m, env, 900));
  goals.add(8, new HerdGoal(m, env, 9, 1.1));
  goals.add(9, new BreachGoal(m, env, 900, 0.95));
  goals.add(10, new SwimStrollGoal(m, env, 1, 20));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env));
});

/** A whale does not turn about for a spot near by: it picks a long clear way through the deep and holds to it. */
class CruiseGoal extends Goal {
  readonly flags = MOVE;
  private to: { x: number; y: number; z: number } | null = null;
  private left = 0;
  canUse(): boolean {
    if (!this.m.inWater || this.m.age % 10 !== 0) return false;
    this.to = this.course();
    return this.to !== null;
  }
  canContinue(): boolean {
    const m = this.m, t = this.to!;
    if (--this.left <= 0 || !m.inWater) return false;
    // Is there a wall, or a shore, ahead of its head? Then another way.
    if (this.left % 20 === 0 && this.clear(m.yaw, m.y, m.def.nose * (m.baby ? 0.5 : 1) + 6) < m.def.nose * (m.baby ? 0.5 : 1) + 2) return false;
    return (t.x - m.x) ** 2 + (t.z - m.z) ** 2 > 64;
  }
  start(): void { this.left = 500; }
  stop(): void { this.m.stopNavigation(); }
  tick(): void { const t = this.to!; this.m.moveTo(t.x, t.y, t.z, this.m.baby ? 1.1 : 1); }
  /** How far it is clear that way, for the whole breadth and height of it. */
  private clear(yaw: number, y: number, most: number): number {
    const m = this.m, w = this.env.world, fx = -Math.sin(yaw), fz = -Math.cos(yaw), r = m.width / 2 + 0.5;
    for (let d = 2; d <= most; d += 3) for (const s of [0, r, -r]) {
      const x = m.x + fx * d - fz * s, z = m.z + fz * d + fx * s;
      if (!wet(w, x, y, z) || !wet(w, x, y + m.height, z)) return d - 3;
    }
    return most;
  }
  private course(): { x: number; y: number; z: number } | null {
    const m = this.m, w = this.env.world, top = surfaceOver(w, m.x, m.y, m.z);
    let floor = Math.floor(m.y);
    while (floor > m.y - 40 && wet(w, m.x, floor - 1, m.z)) floor--;
    const low = floor + 2, high = Math.max(low, (top ?? m.y + m.height + 1) - m.height - 1.5);
    let best: { x: number; y: number; z: number } | null = null, most = 6;
    for (let i = 0; i < 9; i++) {
      // Ahead rather than behind.
      const yaw = m.yaw + (this.env.rand() * 2 - 1) * (i < 5 ? 0.9 : Math.PI), y = Math.min(high, low + this.env.rand() * (high - low)), d = this.clear(yaw, Math.min(high, Math.max(low, y)), 42);
      const score = d - Math.abs(wrap(yaw - m.yaw)) * 6;
      if (score > most) { most = score; best = { x: m.x - Math.sin(yaw) * d, y, z: m.z - Math.cos(yaw) * d }; }
    }
    return best;
  }
}
/** A mouthful of sea: it opens its mouth wide for a while as it goes. */
class GulpGoal extends Goal {
  readonly flags = 0;
  private left = 0;
  canUse(): boolean { return this.m.inWater && idle(this.m) && Math.floor(this.env.rand() * 1400) === 0; }
  start(): void { this.left = 90; this.m.aggressive = false; }
  canContinue(): boolean { return --this.left > 0; }
  tick(): void { if (this.left % 18 === 0) this.env.event(this.m, 'eatItem'); }
}
/** Somebody hurt it: it comes round on them, slowly, and strikes with all of its length. */
class FlukeGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private windup = 0;
  private ran = 0;
  canUse(): boolean { return targetOf(this.m, this.env) !== null && !this.m.baby; }
  canContinue(): boolean { return this.canUse() && this.ran < 300; }
  start(): void { this.windup = this.ran = 0; }
  stop(): void { this.m.target = this.m.lastHurtBy = this.m.angryAt = null; this.m.angerTime = 0; this.m.sprinting = false; this.m.calm = 200; this.m.stopNavigation(); }
  /** How far they are from the nearest part of it. */
  private off(p: MobPlayer): number {
    const m = this.m, fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw), a = Math.max(-m.def.tail, Math.min(m.def.nose, (p.x - m.x) * fx + (p.z - m.z) * fz));
    return Math.hypot(p.x - m.x - fx * a, Math.max(0, m.y - p.y - 1.8, p.y - m.y - m.height), p.z - m.z - fz * a);
  }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env)!, off = this.off(p);
    this.ran++;
    m.sprinting = off > 5;
    m.moveTo(p.x, Math.min(p.y, m.y + 6), p.z, off > 5 ? SPRINT : 0.6);
    if (this.windup > 0) {
      if (--this.windup === 0 && off < 5.5) this.strike(p, true);
      return;
    }
    if (off > 4.2 || m.age < m.blowAt || !this.env.inWater(p)) return;
    this.ran = 0;
    if (m.landed >= specialAfter(m, p, this.env)) { m.landed = m.untilSpecial = 0; m.bout = p.id; this.windup = 6; struck(m, 6); this.env.event(m, 'special'); return; }
    struck(m);
    this.env.event(m, 'attack');
    this.strike(p, false);
  }
  private strike(p: MobPlayer, special: boolean): void { this.m.special = special; this.env.attack(this.m, p); this.m.special = false; }
}

setMobGoals('blue_whale', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new FlukeGoal(m, env));
  goals.add(5, new SpoutGoal(m, env, 1300));
  goals.add(9, new BreachGoal(m, env, 4000, 1.35));
  goals.add(9, new GulpGoal(m, env));
  goals.add(10, new CruiseGoal(m, env));
});

// --- Eagles ----------------------------------------------------------------------------------

type Mode = 'perch' | 'soar' | 'land' | 'stoop' | 'climb';
interface Wings { mode: Mode; left: number; ax: number; az: number; angle: number; way: number; radius: number; alt: number; to: { x: number; y: number; z: number }; speed: number; warned: boolean; /** Ticks it has had no footing on its perch. */ loose: number }
const wings = new WeakMap<Mob, Wings>();
const wingsOf = (m: Mob, env: Pick<MobEnv, 'rand'>): Wings => {
  let k = wings.get(m);
  if (!k) wings.set(m, k = { mode: 'perch', left: 200 + Math.floor(env.rand() * 600), ax: m.x, az: m.z, angle: env.rand() * TAU, way: env.rand() < 0.5 ? 1 : -1, radius: 12 + env.rand() * 10, alt: 16 + env.rand() * 12, to: { x: m.x, y: m.y, z: m.z }, speed: 0.2, warned: false, loose: 0 });
  return k;
};
/** What an eagle is doing. */
export const flightOf = (m: Mob, env: Pick<MobEnv, 'rand'>): Mode => wingsOf(m, env).mode;

/** From on high it looks out for something small. (A fish only just under the surface; and whoever is in the wood is safe under the leaves.) */
class SpyGoal extends Goal {
  readonly flags = TARGET;
  private found: Mob | null = null;
  canUse(): boolean {
    const m = this.m, env = this.env;
    if (m.baby || m.target !== null || (m.age + m.id) % 30 !== 0 || !hungry(m) || !idle(m) || !env.isDay()) return false;
    let best = Infinity;
    this.found = null;
    for (const o of env.mobsNear(m.x, m.y - 16, m.z, 34, 24, 34)) {
      if (!o.alive || !preysOn(m, o) || (o.inWater && wet(env.world, o.x, o.y + 1.6, o.z))) continue;
      const d = dist2(m, o);
      if (d < best && env.canSee(m, o.x, o.eyeY, o.z)) { best = d; this.found = o; }
    }
    return this.found !== null;
  }
  start(): void { this.m.target = `mob:${this.found!.id}`; }
}

setMobGoals('eagle', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(11, new StrollGoal(m, env, 0.8, 200));
  targets.add(3, new DefendGoal(m, env, false));
  targets.add(4, new SpyGoal(m, env));
});

/** A place to come down: the highest crown or rock of a dozen near by, never water. */
function roost(m: Mob, env: MobEnv): { x: number; y: number; z: number } | null {
  const w = env.world;
  let best: { x: number; y: number; z: number } | null = null;
  for (let i = 0; i < 14; i++) {
    const a = env.rand() * TAU, r = 3 + env.rand() * 20, x = Math.floor(m.x + Math.cos(a) * r), z = Math.floor(m.z + Math.sin(a) * r);
    let y = w.getHeight(x, z);
    while (y > w.seaLevel - 10 && w.getBlockOr(x, y, z, AIR) === AIR) y--;
    const id = w.getBlockOr(x, y, z, AIR);
    if (!IS_SOLID[id] || (best && y + 1 <= best.y)) continue;
    best = { x: x + 0.5, y: y + 1, z: z + 0.5 };
  }
  return best;
}
/** The top of the land, or the sea, there. */
const groundAt = (w: World, x: number, z: number): number => Math.max(w.seaLevel, w.getHeight(Math.floor(x), Math.floor(z)));

/** An eagle flies: every tick it steers itself, whatever its feet had in mind. */
export function tickEagle(m: Mob, env: MobEnv): void {
  const k = wingsOf(m, env), w = env.world;
  // The young cannot fly yet; one on a lead, in a boat or minding a mate stays down.
  if (m.baby || m.leash || m.vehicle || (m.onGround && (m.inLove > 0 || m.tempted))) { m.aloft = false; k.mode = 'perch'; m.pouncing = false; return; }
  const foe = targetOf(m, env), run = m.fleeing ? env.player(m.fleeing.from) : null;
  const go = (mode: Mode, left: number): void => { k.mode = mode; k.left = left; k.warned = false; };
  const rise = (): void => { k.ax = m.x; k.az = m.z; k.alt = 14 + env.rand() * 14; k.radius = 10 + env.rand() * 12; go('soar', 1200 + Math.floor(env.rand() * 2400)); };
  if (m.eating) { // down on what it caught
    if (m.onGround) { m.aloft = false; k.mode = 'perch'; k.left = 200; m.pouncing = false; return; }
    k.to = { x: m.x, y: m.y - 4, z: m.z }; k.mode = 'land'; k.left = 60;
  } else if (foe && mayFight(env, foe)) {
    if (k.mode !== 'stoop' && k.mode !== 'climb') go(m.onGround || m.y < foe.y + 5 ? 'climb' : 'stoop', 60);
  } else if (k.mode === 'stoop' || k.mode === 'climb') rise();
  if (run && k.mode !== 'soar') rise();

  switch (k.mode) {
    case 'perch': {
      m.aloft = false; m.pouncing = false;
      if (m.onGround) k.loose = 0; else if (!m.inWater && ++k.loose > 5) { k.loose = 0; rise(); break; }
      // Whoever comes near makes it take to the air, but not off its young, nor for a friend.
      let near = m.inWater;
      if ((m.age + m.id) % 5 === 0 && m.calm <= 0 && !homeOf(m, env)) for (const p of env.players()) if (p.attackable && dist2(m, p) < 20) near = true;
      if (near || (!m.lying && --k.left <= 0 && (env.isDay() || k.left < -2400))) { rise(); m.vy = 0.45; }
      return;
    }
    case 'soar': {
      const young = homeOf(m, env);
      if (young) { k.ax = young.x; k.az = young.z; }
      if (run) { k.ax = m.x + (m.x - run.x) * 2; k.az = m.z + (m.z - run.z) * 2; }
      k.angle += k.way * 0.35 / k.radius;
      const x = k.ax + Math.cos(k.angle) * k.radius, z = k.az + Math.sin(k.angle) * k.radius;
      k.to = { x: x - Math.sin(k.angle) * k.way * 6, y: Math.min(w.maxY - 8, Math.max(groundAt(w, m.x, m.z), groundAt(w, x, z)) + k.alt + Math.sin(m.age * 0.011) * 3), z: z + Math.cos(k.angle) * k.way * 6 };
      if (Math.floor(env.rand() * 700) === 0) { k.way = -k.way; k.radius = 10 + env.rand() * 14; }
      if (!run && (--k.left <= 0 || m.inLove > 0 || (!env.isDay() && k.left > 100 && env.rand() < 0.01))) {
        const at = roost(m, env);
        if (at) { k.to = at; go('land', 400); } else { k.left = 200; k.ax += (env.rand() - 0.5) * 60; k.az += (env.rand() - 0.5) * 60; }
      }
      break;
    }
    case 'land':
      if (m.onGround) { go('perch', 500 + Math.floor(env.rand() * 1200)); m.aloft = false; m.vx = m.vz = 0; return; }
      if (--k.left <= 0 || m.inWater) rise();
      break;
    case 'climb':
      k.to = { x: m.x - Math.sin(m.yaw) * 8, y: Math.max(foe!.y + 11, m.y + 3), z: m.z - Math.cos(m.yaw) * 8 };
      if (--k.left <= 0 || (m.y > foe!.y + 8 && m.age >= m.blowAt)) go('stoop', 120);
      break;
    case 'stoop': {
      const p = foe!, h = p.height ?? 1.8, d = Math.hypot(p.x - m.x, p.y + h * 0.7 - m.y, p.z - m.z);
      k.to = { x: p.x, y: p.y + h * 0.6, z: p.z };
      const special = m.landed >= specialAfter(m, p, env);
      if (special && !k.warned && d < 7) { k.warned = true; env.event(m, 'special'); }
      if (m.age >= m.blowAt && (inMeleeRange(m, p) || d < 1.6) && env.canSee(m, p.x, p.eyeY, p.z)) {
        struck(m);
        env.event(m, 'attack');
        if (special) { m.landed = m.untilSpecial = 0; m.bout = p.id; }
        m.special = special;
        env.attack(m, p);
        m.special = false;
        go('climb', 44);
      } else if (--k.left <= 0 || m.onGround || m.horizontalCollision) go('climb', 40);
      break;
    }
  }

  // --- On the wing -------------------------------------------------------------------------------
  m.stopNavigation();
  m.aloft = true;
  m.lying = m.crouching = m.standing = false;
  m.pouncing = k.mode === 'stoop' && m.vy < -0.15;
  const dx = k.to.x - m.x, dy = k.to.y - m.y, dz = k.to.z - m.z, flat = Math.hypot(dx, dz), top = { perch: 0, soar: 0.36, land: Math.min(0.42, 0.12 + Math.hypot(flat, dy) * 0.03), stoop: 1.05, climb: 0.5 }[k.mode] * (run ? 1.5 : 1);
  k.speed += (top - k.speed) * (k.mode === 'stoop' ? 0.09 : 0.06);
  const turn = (k.mode === 'stoop' ? 16 : k.mode === 'soar' ? 5 : 11) * DEG, off = flat > 0.3 ? wrap(Math.atan2(-dx, -dz) - m.yaw) : 0;
  m.yaw = m.headYaw = wrap(m.yaw + Math.max(-turn, Math.min(turn, off)));
  if (m.horizontalCollision && k.mode !== 'land') { m.yaw = m.headYaw = wrap(m.yaw + 0.6 * k.way); k.speed *= 0.6; }
  const aim = Math.atan2(dy, Math.max(0.5, flat)), steep = Math.max(k.mode === 'stoop' ? -1.4 : k.mode === 'land' ? -1.2 : -0.5, Math.min(k.mode === 'climb' ? 0.9 : 0.6, aim));
  const across = Math.cos(steep) * k.speed * (flat < 1.2 ? flat / 1.2 : 1) * Math.max(0.25, Math.cos(off));
  // (Drag takes about a tenth a tick: this makes up for it.)
  const ease = 0.25, gain = 1.27;
  m.vx += (-Math.sin(m.yaw) * across * gain - m.vx) * ease;
  m.vz += (-Math.cos(m.yaw) * across * gain - m.vz) * ease;
  m.vy += ((m.horizontalCollision && k.mode !== 'land' ? 0.35 : Math.sin(steep) * k.speed) * gain - m.vy) * ease;
  m.pitch = -steep * 0.8;
}
