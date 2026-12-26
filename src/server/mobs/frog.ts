import type { Mob } from './Mob';
import {
  BreedGoal, Goal, LookAtPlayerGoal, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal, JUMP, LOOK, MOVE, setMobGoals, type MobEnv,
} from './goals';
import { LongJumpGoal } from './goat';
import { randomSwimTarget } from './pathfinding';
import { AIR, COLLISION, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, IS_SOLID, LILY_PAD, WATER } from '../../world/blocks';
import type { World } from '../../world/World';
import { slimeSize } from '../../mobs/defs';

/**
 * Frogs and tadpoles (vanilla Frog, FrogAi, Tadpole, TadpoleAi). Frogs amble
 * and leap about swamps, onto lily pads if they can, and croak. A pair fed
 * slimeballs has no young of its own: one lays frogspawn on still water,
 * which hatches into tadpoles, and where a tadpole grows up decides what
 * kind of frog it becomes.
 */

/** Ticks a tadpole takes to grow up (vanilla Tadpole.ticksToBeFrog: 20 minutes). */
export const TADPOLE_TICKS = 24000;
/** Ticks until the next leap (vanilla TIME_BETWEEN_LONG_JUMPS). */
export const frogJumpPause = (env: Pick<MobEnv, 'rand'>): number => 100 + Math.floor(env.rand() * 41);

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Dry standing room on a full block. */
function dry(w: World, x: number, y: number, z: number): boolean {
  const below = w.getBlockOr(x, y - 1, z, AIR), here = w.getBlockOr(x, y, z, 1);
  return IS_SOLID[below] === 1 && COLLISION[below * 6 + 4] >= 1 && Number.isNaN(COLLISION[here * 6]) && FLUID_KIND[here] === 0;
}

/** Still water with air above, beside the ground under a frog standing in cell (x, y, z) (vanilla TryLaySpawnOnWaterNearLand). */
export function spawnSpot(w: World, x: number, y: number, z: number): { x: number; y: number; z: number } | null {
  if (!dry(w, x, y, z)) return null;
  for (const [dx, dz] of SIDES) {
    const id = w.getBlockOr(x + dx, y - 1, z + dz, AIR);
    if (FLUID_KIND[id] === FLUID_WATER && FLUID_LEVEL[id] === 0 && w.getBlockOr(x + dx, y, z + dz, 1) === AIR) return { x: x + dx, y, z: z + dz };
  }
  return null;
}

/** The nearest cell within `r` blocks (3 up or down) that passes. */
function nearest(m: Mob, r: number, ok: (x: number, y: number, z: number) => boolean): { x: number; y: number; z: number } | null {
  const cx = Math.floor(m.x), cy = Math.floor(m.y + 1e-3), cz = Math.floor(m.z);
  let best: { x: number; y: number; z: number } | null = null, bestD = Infinity;
  for (let dy = -3; dy <= 3; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestD && ok(cx + dx, cy + dy, cz + dz)) { bestD = d; best = { x: cx + dx, y: cy + dy, z: cz + dz }; }
  }
  return best;
}

/** Walk or swim somewhere it looks for now and then. */
abstract class SeekGoal extends Goal {
  readonly flags = MOVE;
  protected spot: { x: number; y: number; z: number } | null = null;
  private wait = 0;
  constructor(m: Mob, env: MobEnv, private speed: number, private pause: number) { super(m, env); }
  protected abstract wanted(): boolean;
  protected abstract find(): { x: number; y: number; z: number } | null;
  canUse(): boolean {
    if (!this.wanted() || this.wait-- > 0) return false;
    this.wait = this.pause;
    this.spot = this.find();
    return this.spot !== null;
  }
  start(): void { const s = this.spot!; this.m.navigateTo(this.env.world, s.x + 0.5, s.y, s.z + 0.5, this.speed); }
  canContinue(): boolean { return this.wanted() && this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** Carrying spawn, it looks for a bank and lays it (vanilla frog lay-spawn activity). */
class LaySpawnGoal extends SeekGoal {
  protected wanted(): boolean {
    const m = this.m;
    if (!m.pregnant) return false;
    if (m.onGround && !m.inWater) {
      const s = spawnSpot(this.env.world, Math.floor(m.x), Math.floor(m.y + 1e-3), Math.floor(m.z));
      if (s) { m.pregnant = false; this.env.laySpawn(m, s.x, s.y, s.z); return false; }
    }
    return true;
  }
  protected find() { return nearest(this.m, 8, (x, y, z) => spawnSpot(this.env.world, x, y, z) !== null); }
}

/** Out of the water it makes for some nearby (vanilla TryFindWater). */
export class FindWaterGoal extends SeekGoal {
  protected wanted(): boolean { return !this.m.inWater; }
  protected find() { return nearest(this.m, 8, (x, y, z) => this.env.world.getBlockOr(x, y, z, AIR) === WATER); }
}
/** In the water it makes for land after a while (vanilla TryFindLand). */
export class FindLandGoal extends SeekGoal {
  protected wanted(): boolean { return this.m.inWater; }
  protected find() { return nearest(this.m, 8, (x, y, z) => dry(this.env.world, x, y, z)); }
}

/** Swim somewhere at random (vanilla RandomStroll.swim: up to 10 blocks off, 7 up or down). */
export class SwimStrollGoal extends Goal {
  readonly flags = MOVE;
  private to: { x: number; y: number; z: number } | null = null;
  constructor(m: Mob, env: MobEnv, private speed: number, private interval: number) { super(m, env); }
  canUse(): boolean {
    if (!this.m.inWater || Math.floor(this.env.rand() * this.interval) !== 0) return false;
    this.to = randomSwimTarget(this.env.world, this.m, () => this.env.rand(), 10, 7);
    return this.to !== null;
  }
  start(): void { const t = this.to!; this.m.navigateTo(this.env.world, t.x + 0.5, t.y, t.z + 0.5, this.speed); }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** Away from whatever hurt it, under water (vanilla AnimalPanic for swimmers). */
export class SwimPanicGoal extends SwimStrollGoal {
  constructor(m: Mob, env: MobEnv, speed: number) { super(m, env, speed, 1); }
  canUse(): boolean { return this.m.lastHurtBy !== null && super.canUse(); }
}

/** Sit and croak for 3 seconds (vanilla Croak). */
class CroakGoal extends Goal {
  readonly flags = MOVE;
  private time = 0;
  private wait = 0;
  canUse(): boolean {
    if (this.wait > 0) { this.wait--; return false; }
    const m = this.m;
    return m.onGround && !m.inWater && !m.navigating && Math.floor(this.env.rand() * 60) === 0;
  }
  start(): void { this.time = 0; this.env.event(this.m, 'croak'); }
  tick(): void { this.time++; }
  canContinue(): boolean { return this.time < 60 && this.m.onGround && this.m.lastHurtBy === null; }
  stop(): void { this.wait = 100; }
}

/** Snap up a small slime or magma cube within reach of its tongue (vanilla ShootTongue). */
class TongueGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  private prey: Mob | null = null;
  private out = 0;
  canUse(): boolean {
    if (Math.floor(this.env.rand() * 10) !== 0) return false;
    let bestD = 100;
    this.prey = null;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, 10, 4, 10)) {
      const d = (o.x - this.m.x) ** 2 + (o.y - this.m.y) ** 2 + (o.z - this.m.z) ** 2;
      if ((o.type === 'slime' || o.type === 'magma_cube') && slimeSize(o.variant) === 1 && d < bestD && this.env.canSee(this.m, o.x, o.eyeY, o.z)) { bestD = d; this.prey = o; }
    }
    return this.prey !== null;
  }
  canContinue(): boolean { return this.out > 0 || (this.prey!.alive && Math.hypot(this.prey!.x - this.m.x, this.prey!.z - this.m.z) < 12); }
  start(): void { this.out = 0; }
  stop(): void { this.out = 0; this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, o = this.prey!;
    if (this.out > 0) {
      if (this.out === 6 && o.alive) this.env.swallow(m, o);
      this.out--;
      return;
    }
    m.lookAt(o.x, o.eyeY, o.z);
    if (Math.hypot(o.x - m.x, o.y - m.y, o.z - m.z) >= 1.75) { if (m.age % 5 === 0 || !m.navigating) m.navigateTo(this.env.world, o.x, o.y, o.z, 1.5); return; }
    m.stopNavigation();
    m.yaw = m.headYaw = Math.atan2(-(o.x - m.x), -(o.z - m.z));
    this.env.event(m, 'tongue');
    this.out = 10;
  }
}

/** Frogs stroll on land only; in water they swim instead. */
class LandStrollGoal extends StrollGoal {
  canUse(): boolean { return !this.m.inWater && super.canUse(); }
}

const onPad = (w: World, x: number, y: number, z: number) => w.getBlockOr(x, y, z, AIR) === LILY_PAD;

setMobGoals('frog', (m, env, goals) => {
  goals.add(1, new PanicGoal(m, env, 2));
  goals.add(2, new BreedGoal(m, env, 1));
  goals.add(3, new TemptGoal(m, env, 1.25, m.def.tempt));
  goals.add(3, new TongueGoal(m, env));
  goals.add(4, new LaySpawnGoal(m, env, 1, 40));
  goals.add(5, new LongJumpGoal(m, env, { across: 4, up: 2, pause: frogJumpPause, prefer: onPad }));
  goals.add(6, new FindLandGoal(m, env, 1.5, 100));
  goals.add(7, new SwimStrollGoal(m, env, 0.75, 60));
  goals.add(7, new LandStrollGoal(m, env, 1, 60));
  goals.add(8, new CroakGoal(m, env));
  goals.add(9, new LookAtPlayerGoal(m, env, 6));
  goals.add(10, new RandomLookAroundGoal(m, env));
});

setMobGoals('tadpole', (m, env, goals) => {
  goals.add(1, new SwimPanicGoal(m, env, 2));
  goals.add(2, new TemptGoal(m, env, 1.25, m.def.tempt));
  goals.add(3, new SwimStrollGoal(m, env, 0.5, 40));
  goals.add(4, new LookAtPlayerGoal(m, env, 6));
});

