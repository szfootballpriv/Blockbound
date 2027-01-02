import { LED_BY } from '../../mobs/defs';
import { AIR, FLUID_KIND, FLUID_LAVA, LAVA, NETHER_PORTAL_X, NETHER_PORTAL_Z, RESPAWN_ANCHORS, WARPED, COLLISION } from '../../world/blocks';
import { yawTowards, type Mob } from './Mob';
import {
  BreedGoal, FloatGoal, FollowParentGoal, Goal, LookAtPlayerGoal, MoveToBlockGoal, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal,
  LOOK, MOVE, setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal, targetOf } from './monsters';
import { AngryAtPlayerGoal, NearestMobTargetGoal } from './tamable';
import { randomWalkTarget } from './pathfinding';

/**
 * The mobs of the Nether but for piglins (piglin.ts): ghasts, blazes,
 * zombified piglins, hoglins and zoglins, striders. Wither skeletons fight
 * as skeletons do (monsters.ts) and magma cubes hop like slimes (slime.ts).
 */

const DEG = Math.PI / 180;
const dist2 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** Ticks out of the Nether until a piglin or a hoglin turns (vanilla CONVERSION_TIME). */
export const HOMESICK_TICKS = 300;

// --- Ghasts ---------------------------------------------------------------------

/** Where a ghast is drifting to, and how long until it pushes itself on again (vanilla GhastMoveControl). */
const drifting = new WeakMap<Mob, { x: number; y: number; z: number; wait: number }>();

/** Is the way there clear for a body this large, a block at a time (vanilla GhastMoveControl.canReach)? */
function clearWay(m: Mob, env: MobEnv, dx: number, dy: number, dz: number, steps: number): boolean {
  const h = m.width / 2;
  for (let i = 1; i < steps; i++) {
    const x = m.x + dx * i, y = m.y + dy * i, z = m.z + dz * i;
    for (let by = Math.floor(y); by <= Math.floor(y + m.height); by++) for (let bz = Math.floor(z - h); bz <= Math.floor(z + h); bz++) for (let bx = Math.floor(x - h); bx <= Math.floor(x + h); bx++) {
      const id = env.world.getBlockOr(bx, by, bz, LAVA);
      if (!Number.isNaN(COLLISION[id * 6]) || FLUID_KIND[id]) return false;
    }
  }
  return true;
}

/** vanilla RandomFloatAroundGoal: it drifts from one spot to another within 16 blocks. */
class DriftGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    const to = drifting.get(this.m);
    if (!to) return true;
    const d = dist2(to, this.m);
    return d < 1 || d > 3600;
  }
  canContinue(): boolean { return false; }
  start(): void {
    const r = () => (this.env.rand() * 2 - 1) * 16, m = this.m;
    // Kept within the air there is between the floor and the roof of its world.
    const top = this.env.world.dimension.hasCeiling ? 118 : 250;
    drifting.set(m, { x: m.x + r(), y: Math.max(2, Math.min(top, m.y + r())), z: m.z + r(), wait: 0 });
  }
}

/** vanilla GhastLookGoal: it faces where it drifts, or whom it is after. */
class GhastLookGoal extends Goal {
  readonly flags = LOOK;
  canUse(): boolean { return true; }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (p) { if (dist2(p, m) < 4096) m.yaw = m.headYaw = yawTowards(p.x - m.x, p.z - m.z); } else if (m.vx * m.vx + m.vz * m.vz > 1e-6) m.yaw = m.headYaw = yawTowards(m.vx, m.vz);
  }
}

/** vanilla GhastShootFireballGoal: ten ticks to draw breath, ten more with its mouth open, and out it comes; then two seconds' rest. */
class GhastShootGoal extends Goal {
  readonly flags = 0;
  private charge = 0;
  canUse(): boolean { return targetOf(this.m, this.env) !== null; }
  start(): void { this.charge = 0; }
  stop(): void { this.m.drawTicks = -1; }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (!p) return;
    if (dist2(p, m) < 4096 && this.env.canSee(m, p.x, p.eyeY, p.z)) {
      this.charge++;
      if (this.charge === 10) this.env.event(m, 'warn');
      if (this.charge === 20) {
        const vx = -Math.sin(m.yaw) * 4, vz = -Math.cos(m.yaw) * 4, y = m.y + m.height / 2 + 0.5;
        this.env.event(m, 'attack');
        this.env.fireball(m, m.x + vx, y, m.z + vz, p.x - (m.x + vx), p.y + (p.height ?? 1.8) / 2 - y, p.z - (m.z + vz), true);
        this.charge = -40;
      }
    } else if (this.charge > 0) this.charge--;
    m.drawTicks = this.charge > 10 ? this.charge : -1;
  }
}

/** Only players at about its own height (vanilla: no more than 4 blocks above or below). */
class GhastTargetGoal extends NearestPlayerTargetGoal {
  protected accepts(p: MobPlayer): boolean { return Math.abs(p.y - this.m.y) <= 4; }
}

setMobGoals('ghast', (m, env, goals, targets) => {
  goals.add(5, new DriftGoal(m, env));
  goals.add(7, new GhastLookGoal(m, env));
  goals.add(7, new GhastShootGoal(m, env));
  targets.add(1, new GhastTargetGoal(m, env));
});

/** A ghast's body follows its aim: a push every few ticks, as long as the way is clear. */
export function tickGhast(m: Mob, env: MobEnv): void {
  const to = drifting.get(m);
  if (!to || to.wait-- > 0) return;
  to.wait = 2 + Math.floor(env.rand() * 5);
  const dx = to.x - m.x, dy = to.y - m.y, dz = to.z - m.z, d = Math.hypot(dx, dy, dz);
  if (d < 1e-6 || !clearWay(m, env, dx / d, dy / d, dz / d, Math.ceil(d))) { drifting.delete(m); return; }
  m.vx += dx / d * 0.1; m.vy += dy / d * 0.1; m.vz += dz / d * 0.1;
}

// --- Blazes ---------------------------------------------------------------------

/** vanilla Blaze.BlazeAttackGoal: it burns for three seconds, spits three small fireballs, and cools for five. */
class BlazeAttackGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private step = 0;
  private wait = 0;
  private unseen = 0;
  canUse(): boolean { return targetOf(this.m, this.env) !== null; }
  start(): void { this.step = 0; }
  stop(): void { this.m.blazing = false; this.unseen = 0; this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (!p) return;
    this.wait--;
    const sees = this.env.canSee(m, p.x, p.eyeY, p.z), d2 = dist2(p, m);
    this.unseen = sees ? 0 : this.unseen + 1;
    if (d2 < 4) {
      if (!sees) return;
      if (this.wait <= 0) { this.wait = 20; m.swingTime = 6; this.env.event(m, 'attack'); this.env.attack(m, p); }
      m.moveTo(p.x, p.y, p.z, 1);
    } else if (d2 < m.followRange ** 2 && sees) {
      if (this.wait <= 0) {
        this.step++;
        if (this.step === 1) { this.wait = 60; m.blazing = true; } else if (this.step <= 4) this.wait = 6; else { this.wait = 100; this.step = 0; m.blazing = false; }
        if (this.step > 1) {
          const y = m.y + m.height / 2, wide = Math.sqrt(Math.sqrt(d2)) * 0.5 * 2.297, off = () => (this.env.rand() - this.env.rand()) * wide;
          this.env.event(m, 'spit');
          this.env.fireball(m, m.x, y + 0.5, m.z, p.x - m.x + off(), p.y + (p.height ?? 1.8) / 2 - y, p.z - m.z + off(), false);
        }
      }
      m.lookAt(p.x, p.eyeY, p.z, 10 * DEG, 10 * DEG);
    } else if (this.unseen < 5) m.moveTo(p.x, p.y, p.z, 1);
  }
}

setMobGoals('blaze', (m, env, goals, targets) => {
  goals.add(4, new BlazeAttackGoal(m, env));
  goals.add(7, new StrollGoal(m, env, 1));
  goals.add(8, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env, true));
  targets.add(2, new NearestPlayerTargetGoal(m, env));
});

/** How far above its target's eyes a blaze likes to be, and until when. */
const heights = new WeakMap<Mob, { off: number; wait: number }>();
/** vanilla Blaze.customServerAiStep: it climbs while whoever it is after is above it. */
export function tickBlaze(m: Mob, env: MobEnv): void {
  let h = heights.get(m);
  if (!h || --h.wait <= 0) heights.set(m, h = { off: 0.5 + (env.rand() - env.rand()) * 6.891, wait: 100 });
  const p = targetOf(m, env);
  if (p && p.eyeY > m.eyeY + h.off) m.vy += (0.3 - m.vy) * 0.3;
}

// --- Zombified piglins -----------------------------------------------------------

setMobGoals('zombified_piglin', (m, env, goals, targets) => {
  goals.add(2, new MeleeAttackGoal(m, env, 1, false));
  goals.add(7, new StrollGoal(m, env, 1));
  goals.add(8, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env, true));
  targets.add(2, new AngryAtPlayerGoal(m, env));
});

/** When it next calls the others. */
const calls = new WeakMap<Mob, number>();
/** vanilla ZombifiedPiglin.maybeAlertOthers: every 4 to 6 seconds of a fight, all of its kind around that have nothing better to do. */
export function tickZombified(m: Mob, env: MobEnv): void {
  const p = targetOf(m, env);
  if (!p) { calls.delete(m); return; }
  const n = (calls.get(m) ?? 80 + Math.floor(env.rand() * 41)) - 1;
  if (n > 0) { calls.set(m, n); return; }
  calls.delete(m);
  if (!env.canSee(m, p.x, p.eyeY, p.z)) return;
  const r = m.followRange;
  for (const o of env.mobsNear(m.x, m.y, m.z, r, 10, r)) if (o !== m && o.type === m.type && o.target === null) o.target = p.id;
}

// --- Hoglins and zoglins ----------------------------------------------------------

/** What hoglins cannot stand (vanilla #hoglin_repellents). */
const REPELS: ReadonlySet<number> = new Set([WARPED.fungus, NETHER_PORTAL_X, NETHER_PORTAL_Z, ...RESPAWN_ANCHORS]);

/** The nearest of some blocks around a mob, 8 across and 4 up or down (vanilla HoglinSpecificSensor, PiglinSpecificSensor). */
export function nearestOf(m: Mob, env: MobEnv, blocks: ReadonlySet<number>): { x: number; y: number; z: number } | null {
  const x0 = Math.floor(m.x), y0 = Math.floor(m.y), z0 = Math.floor(m.z);
  let best: { x: number; y: number; z: number } | null = null, bestD = Infinity;
  for (let y = -4; y <= 4; y++) for (let z = -8; z <= 8; z++) for (let x = -8; x <= 8; x++) {
    const d = x * x + y * y + z * z;
    if (d < bestD && blocks.has(env.world.getBlockOr(x0 + x, y0 + y, z0 + z, AIR))) { bestD = d; best = { x: x0 + x + 0.5, y: y0 + y, z: z0 + z + 0.5 }; }
  }
  return best;
}

/** Keep away from blocks it fears, looked for once a second (vanilla SetWalkTargetAwayFrom.pos). */
export class AvoidBlocksGoal extends Goal {
  readonly flags = MOVE;
  private to: { x: number; y: number; z: number } | null = null;
  private wait = 0;
  constructor(m: Mob, env: MobEnv, private blocks: ReadonlySet<number>, private speed: number, private scared?: () => void) { super(m, env); }
  canUse(): boolean {
    if (this.wait-- > 0) return false;
    this.wait = 20;
    const b = nearestOf(this.m, this.env, this.blocks);
    if (!b) return false;
    this.scared?.();
    const here = dist2(this.m, b);
    const to = randomWalkTarget(this.env.world, this.m, () => this.env.rand(), 16, 7, (x, y, z) => dist2({ x: x + 0.5, y, z: z + 0.5 }, b), true);
    if (!to || dist2({ x: to.x + 0.5, y: to.y, z: to.z + 0.5 }, b) <= here) return false;
    this.to = to;
    return true;
  }
  canContinue(): boolean { return this.m.navigating; }
  start(): void { const t = this.to!; this.m.navigateTo(this.env.world, t.x, t.y, t.z, this.speed); }
  stop(): void { this.m.stopNavigation(); }
}

/** Run from whoever it lost its nerve to, for as long as that lasts (vanilla AVOID_TARGET). */
export class FleeGoal extends Goal {
  readonly flags = MOVE;
  constructor(m: Mob, env: MobEnv, private speed: number) { super(m, env); }
  private get from(): MobPlayer | null { return this.m.fleeing ? this.env.player(this.m.fleeing.from) : null; }
  canUse(): boolean { return this.from !== null; }
  tick(): void {
    const m = this.m, f = this.from;
    if (!f || (m.navigating && m.age % 20)) return;
    if (dist2(f, m) > 15 * 15) return;
    const to = randomWalkTarget(this.env.world, m, () => this.env.rand(), 16, 7, (x, y, z) => dist2({ x: x + 0.5, y, z: z + 0.5 }, f), true);
    if (to) m.navigateTo(this.env.world, to.x, to.y, to.z, this.speed);
  }
  stop(): void { this.m.stopNavigation(); }
}

/** A hoglin's or a zoglin's charge: slow blows that throw whoever they catch (vanilla HoglinBase and MeleeAttack). */
class TuskGoal extends MeleeAttackGoal {
  protected hit(p: MobPlayer): void {
    const m = this.m, r = () => this.env.rand();
    // vanilla hurtAndThrowTarget: half its strength and as much again at random; the young barely sting.
    m.blow = m.baby ? 0.5 : 3 + Math.floor(r() * 6);
    super.hit(p);
    this.cooldown = m.baby ? 15 : 40;
  }
}
/** How a blow of a grown hoglin throws its victim (vanilla HoglinBase.throwTarget). */
export function tuskThrow(m: Mob, x: number, z: number, steady: number, rand: () => number): [number, number, number] | null {
  const d = 1 - steady;
  if (m.baby || d <= 0) return null;
  const dx = x - m.x, dz = z - m.z, l = Math.hypot(dx, dz) || 1, a = (Math.floor(rand() * 21) - 10) * DEG, k = d * (rand() * 0.5 + 0.2);
  const nx = dx / l * k, nz = dz / l * k;
  return [nx * Math.cos(a) + nz * Math.sin(a), d * rand() * 0.5, nz * Math.cos(a) - nx * Math.sin(a)];
}

const grownPiglin = (o: Mob) => (o.type === 'piglin' || o.type === 'piglin_brute') && !o.baby;

/** Hoglins go for any player they see, unless they are scared, in love or young. */
class HoglinTargetGoal extends NearestPlayerTargetGoal {
  canUse(): boolean { return !this.m.baby && this.m.calm <= 0 && this.m.inLove <= 0 && !this.m.fleeing && super.canUse(); }
  canContinue(): boolean { return this.m.calm <= 0 && this.m.inLove <= 0 && !this.m.fleeing && super.canContinue(); }
}
/** It turns on whoever hurts it, and its herd with it (vanilla HoglinAi.maybeRetaliate). */
class HoglinRevengeGoal extends HurtByTargetGoal {
  canUse(): boolean { return !this.m.baby && !this.m.fleeing && super.canUse(); }
  canContinue(): boolean { return !this.m.fleeing && super.canContinue(); }
}

setMobGoals('hoglin', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new FleeGoal(m, env, 1.3));
  goals.add(1, new AvoidBlocksGoal(m, env, REPELS, 1, () => { m.calm = 200; m.target = null; }));
  goals.add(2, new BreedGoal(m, env, 0.6));
  goals.add(3, new TuskGoal(m, env, 1, true));
  goals.add(4, new FollowParentGoal(m, env, 0.6));
  goals.add(5, new StrollGoal(m, env, 0.4, 60));
  goals.add(7, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new HoglinRevengeGoal(m, env, true));
  targets.add(2, new HoglinTargetGoal(m, env));
});

/** A hoglin was hurt (vanilla HoglinAi.wasHurtBy): the young run, and so do the grown when the piglins are more than they are. */
export function hoglinHurt(m: Mob, by: Mob | null, playerId: string | null, env: MobEnv): void {
  const from = by ? `mob:${by.id}` : playerId;
  if (!from) return;
  m.calm = 0; m.inLove = 0;
  const run = () => { m.fleeing = { from, ticks: 100 + Math.floor(env.rand() * 301) }; m.target = null; };
  if (m.baby) { run(); return; }
  if (!by || !grownPiglin(by)) return;
  let piglins = 0, hoglins = 0;
  for (const o of env.mobsNear(m.x, m.y, m.z, 16, 16, 16)) if (grownPiglin(o)) piglins++; else if (o.type === 'hoglin' && !o.baby) hoglins++;
  if (piglins > hoglins) for (const o of env.mobsNear(m.x, m.y, m.z, 16, 16, 16)) if (o.type === 'hoglin' && !o.baby) { o.fleeing = { from, ticks: 100 + Math.floor(env.rand() * 301) }; o.target = null; }
}

/** Zoglins go for whatever lives, but their own kind. */
setMobGoals('zoglin', (m, env, goals, targets) => {
  goals.add(1, new TuskGoal(m, env, 1, true));
  goals.add(5, new StrollGoal(m, env, 0.4, 60));
  goals.add(7, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env));
  targets.add(2, new NearestPlayerTargetGoal(m, env));
  targets.add(3, new NearestMobTargetGoal(m, env, (o) => o.type !== 'zoglin', { mustSee: true }));
});

// --- Striders ---------------------------------------------------------------------

/** Off the lava it makes for the nearest there is (vanilla StriderGoToLavaGoal). */
class GoToLavaGoal extends MoveToBlockGoal {
  constructor(m: Mob, env: MobEnv) { super(m, env, 1, 8, 2); }
  canUse(): boolean { return !this.onLava() && super.canUse(); }
  canContinue(): boolean { return !this.onLava() && super.canContinue(); }
  private onLava(): boolean { return !this.m.cold; }
  protected nextStart(): number { return 40; }
  protected valid(x: number, y: number, z: number): boolean {
    const w = this.env.world, above = w.getBlockOr(x, y + 1, z, LAVA);
    return FLUID_KIND[w.getBlockOr(x, y, z, AIR)] === FLUID_LAVA && !FLUID_KIND[above] && Number.isNaN(COLLISION[above * 6]);
  }
}

setMobGoals('strider', (m, env, goals: GoalSelector) => {
  goals.add(1, new PanicGoal(m, env, 1.65));
  goals.add(2, new BreedGoal(m, env, 1));
  goals.add(3, new TemptGoal(m, env, 1.4, m.def.tempt));
  goals.add(4, new GoToLavaGoal(m, env));
  goals.add(5, new FollowParentGoal(m, env, 1));
  goals.add(7, new StrollGoal(m, env, 1, 60));
  goals.add(8, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
});

/** vanilla Strider.tick: it shivers wherever there is no lava at its feet or under them, and with a mount that does. */
export function tickStrider(m: Mob, env: MobEnv): void {
  const lava = (y: number) => FLUID_KIND[env.world.getBlockOr(Math.floor(m.x), y, Math.floor(m.z), AIR)] === FLUID_LAVA;
  const cold = !lava(Math.floor(m.y)) && !lava(Math.floor(m.y - 0.5));
  m.cold = m.vehicle?.type === 'strider' ? m.vehicle.cold : cold;
}

/** Wave the fungus, or a pig's carrot: a spurt of 7 to 49 seconds (vanilla ItemBasedSteering.boost); false while one lasts. */
export function spurt(m: Mob, rand: () => number): boolean {
  if (!LED_BY[m.type] || m.spurtFor > 0) return false;
  m.spurt = 0;
  m.spurtFor = 140 + Math.floor(rand() * 841);
  return true;
}

/** Does this mob turn into another out of the Nether, and into what? */
export const outOfPlace = (m: Mob): 'zoglin' | 'zombified_piglin' | null => (m.type === 'hoglin' ? 'zoglin' : m.type === 'piglin' || m.type === 'piglin_brute' ? 'zombified_piglin' : null);
