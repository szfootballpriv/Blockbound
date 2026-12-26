import type { Mob } from './Mob';
import { BreedGoal, FollowParentGoal, Goal, LOOK, LookAtPlayerGoal, MOVE, TARGET, TemptGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { HurtByTargetGoal } from './monsters';
import { FindWaterGoal, SwimPanicGoal, SwimStrollGoal } from './frog';
import { changed, wearsOn } from './horse';
import { tickGait } from './stance';
import { getItem } from '../../inventory/items';

/**
 * Nautiluses (vanilla AbstractNautilus, Nautilus, ZombieNautilus): shells that
 * drift about the sea, hunt pufferfish and pay back whoever hits them with a
 * charge. Pufferfish win one over; saddled it carries its rider through the
 * water, and as long as they sit on it their breath does not run out. The dead
 * ones carry the drowned, and serve the living just as well.
 */
const TAMING = new Set(['blockbound:pufferfish', 'blockbound:pufferfish_bucket']);
/** How far a tame one strays from where it was left: less with a saddle on (vanilla getNautilusRestrictionRadius). */
const HOME = 32, HOME_SADDLED = 16;
/** Ticks between two charges, and between two hunts of its own accord. */
const CHARGE_REST = 80, HUNT_REST = 1200;

/** A player's hand on it (vanilla AbstractNautilus.mobInteract). */
export function useOnNautilus(m: Mob, item: string | null, playerId: string, env: MobEnv): 'used' | 'done' | 'ride' | false {
  if (!m.alive) return false;
  const food = !!item && m.def.food.includes(item), g = m.steed!;
  if (m.baby) return false; // (food: like any other young animal)
  if (item && !m.tame && TAMING.has(item)) {
    env.event(m, 'fed');
    if (Math.floor(env.rand() * 3) === 0) { env.tame(m, playerId); m.persistent = true; m.anchor = { x: m.x, y: m.y, z: m.z }; } else env.event(m, 'tameFail');
    return 'used';
  }
  if (food && m.health < m.maxHealth) {
    const f = getItem(item!)?.food;
    m.health = Math.min(m.maxHealth, m.health + (f ? 2 * f.nutrition : 1));
    m.extraVersion++;
    env.event(m, 'fed');
    return 'used';
  }
  if (item && m.tame) {
    const d = m.def.mount!, one = { item, count: 1 };
    if (item === 'blockbound:saddle' && !g.saddle) { g.saddle = one; changed(m); return 'used'; }
    if (!g.body && wearsOn(d, item)) { g.body = one; changed(m); return 'used'; }
  }
  return m.tame && !food && !m.isVehicle ? 'ride' : false;
}

/** Every tick: it catches its breath after a dash, and lends its rider some. */
export function tickNautilus(m: Mob, env: MobEnv): void {
  if (!m.reins) tickGait(m);
  if (m.preyWait > 0) m.preyWait--;
  if (m.riders.length && m.age % 40 === 0) env.effect(m.riders[0], 'breath_of_the_nautilus', 60);
  // Where its rider gets off is where it lives from then on.
  if (m.riders.length) m.anchor = { x: m.x, y: m.y, z: m.z };
}

/** Whom it goes for by itself: a pufferfish now and then, if nobody owns it. */
class HuntGoal extends Goal {
  readonly flags = TARGET;
  private prey: Mob | null = null;
  canUse(): boolean {
    const m = this.m;
    if (m.tame || m.baby || m.preyWait > 0 || !m.inWater || m.target !== null || Math.floor(this.env.rand() * 20) !== 0) return false;
    let near = 256;
    this.prey = null;
    for (const o of this.env.mobsNear(m.x, m.y, m.z, 16, 16, 16)) {
      const d = (o.x - m.x) ** 2 + (o.y - m.y) ** 2 + (o.z - m.z) ** 2;
      if (o.type === 'pufferfish' && o.alive && o.inWater && d < near && this.env.canSee(m, o.x, o.eyeY, o.z)) { near = d; this.prey = o; }
    }
    return this.prey !== null;
  }
  start(): void { this.m.target = `mob:${this.prey!.id}`; this.m.preyWait = HUNT_REST; }
  canContinue(): boolean { return this.prey!.alive && this.m.target === `mob:${this.prey!.id}`; }
  stop(): void { this.m.target = null; }
}

/** It turns to them, gathers itself and shoots forward, shell first (vanilla NautilusAi with ChargeAttack). */
class ShellChargeGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private t = 0; private wait = 0; private going = 0;
  private get foe(): MobPlayer | null { const m = this.m; return m.target ? this.env.player(m.target) : null; }
  canUse(): boolean { const p = this.foe; return !!p && p.attackable && !this.m.baby && this.m.inWater; }
  canContinue(): boolean { return this.canUse() && this.t < 1200; }
  start(): void { this.t = this.going = 0; this.wait = 10; this.m.aggressive = true; }
  stop(): void { this.m.aggressive = false; this.m.target = null; this.m.stopNavigation(); }
  tick(): void {
    const { m, env } = this, p = this.foe!;
    this.t++;
    const ty = p.y + (p.height ?? 1.8) / 2, dx = p.x - m.x, dy = ty - (m.y + m.height / 2), dz = p.z - m.z, d = Math.hypot(dx, dy, dz) || 1;
    m.lookAt(p.x, ty, p.z);
    if (this.going > 0) {
      this.going--;
      if (d < 1.1 + (p.halfWidth ?? 0.3)) {
        this.going = 0;
        env.event(m, 'attack');
        env.attack(m, p);
        m.vx *= -0.4; m.vz *= -0.4;
      }
      return;
    }
    if (this.wait > 0) this.wait--;
    if (this.wait === 0 && d < 12 && env.inWater(p) && env.canSee(m, p.x, ty, p.z)) {
      m.stopNavigation();
      m.yaw = m.headYaw = Math.atan2(-dx, -dz);
      m.vx += dx / d * 0.9; m.vy += dy / d * 0.9; m.vz += dz / d * 0.9;
      m.leapt = 'dash';
      this.going = 15; this.wait = CHARGE_REST;
      return;
    }
    // Between charges it keeps a few blocks off, or comes closer when they get away.
    if (d > 8 && m.age % 10 === 0) m.navigateTo(env.world, p.x, p.y, p.z, 1.1);
    else if (d <= 8) m.stopNavigation();
  }
}

/** A tame one goes back to where it was left (vanilla restrictTo). */
class HomewardGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    const m = this.m, h = m.anchor, r = m.steed?.saddle ? HOME_SADDLED : HOME;
    return !!h && m.tame && m.inWater && !m.isVehicle && (h.x - m.x) ** 2 + (h.y - m.y) ** 2 + (h.z - m.z) ** 2 > r * r && m.navigateTo(this.env.world, h.x, h.y, h.z, 1);
  }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** The young swim away from what hurts them; the grown ones do not. */
class YoungPanicGoal extends SwimPanicGoal { canUse(): boolean { return this.m.baby && super.canUse(); } }

for (const type of ['nautilus', 'zombie_nautilus'] as const) setMobGoals(type, (m, env, goals, targets) => {
  goals.add(0, new FindWaterGoal(m, env, 1, 20));
  if (type === 'nautilus') { goals.add(1, new YoungPanicGoal(m, env, 1.4)); goals.add(2, new BreedGoal(m, env, 0.4)); goals.add(4, new FollowParentGoal(m, env, 1.1)); }
  goals.add(2, new ShellChargeGoal(m, env));
  goals.add(3, new TemptGoal(m, env, 1.3, m.def.tempt));
  goals.add(5, new HomewardGoal(m, env));
  goals.add(6, new SwimStrollGoal(m, env, 1, 40));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  targets.add(1, new HurtByTargetGoal(m, env));
  if (type === 'nautilus') targets.add(2, new HuntGoal(m, env));
});
