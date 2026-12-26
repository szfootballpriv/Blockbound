import { isFoe } from '../../mobs/defs';
import type { Mob } from './Mob';
import {
  AvoidEntityGoal, BreedGoal, FloatGoal, FollowParentGoal, Goal, LookAtPlayerGoal, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal,
  JUMP, LOOK, MOVE, setMobGoals, type MobEnv, type MobPlayer,
} from './goals';
import { HurtByTargetGoal, MeleeAttackGoal } from './monsters';
import { AIR, BAMBOO_STATE } from '../../world/blocks';
import type { PandaGene } from '../../mobs/defs';

/**
 * The panda (vanilla Panda): slow and set on its bamboo, which it sits down
 * to eat. Every one has a personality from two genes: lazy ones lie on their
 * backs, worried ones hide from company and tremble in thunderstorms, playful
 * ones and cubs somersault, weak ones sneeze, aggressive ones keep fighting.
 */

const BAMBOO = 'blockbound:bamboo';

/** vanilla Panda.Gene.getRandom. */
export function randomGene(rand: () => number): PandaGene {
  const i = Math.floor(rand() * 16);
  return i === 0 ? 'lazy' : i === 1 ? 'worried' : i === 2 ? 'playful' : i === 4 ? 'aggressive' : i < 9 ? 'weak' : i < 11 ? 'brown' : 'normal';
}

/** The personality two genes make: weak and brown show only when both genes agree (vanilla Gene.getVariantFromGenes). */
export function personality(main: PandaGene, hidden: PandaGene): PandaGene {
  return main === 'weak' || main === 'brown' ? (main === hidden ? main : 'normal') : main;
}

export function setGenes(m: Mob, main: PandaGene, hidden: PandaGene): void {
  m.genes = [main, hidden];
  m.variant = personality(main, hidden);
  m.health = Math.min(m.health, m.maxHealth); // weak ones have half the health
  m.extraVersion++;
}

/** A cub takes one gene from each parent; each may change, 1 time in 32 (vanilla setGeneFromParents). */
export function inheritGenes(child: Mob, a: Mob, b: Mob, rand: () => number): void {
  const one = (p: Mob) => p.genes![rand() < 0.5 ? 0 : 1];
  const pair: [PandaGene, PandaGene] = rand() < 0.5 ? [one(a), one(b)] : [one(b), one(a)];
  child.health = child.def.maxHealth;
  setGenes(child, Math.floor(rand() * 32) === 0 ? randomGene(rand) : pair[0], Math.floor(rand() * 32) === 0 ? randomGene(rand) : pair[1]);
}

const scared = (m: Mob, env: MobEnv) => m.variant === 'worried' && env.thundering();
/** Free to do something else (vanilla canPerformAction). */
export const pandaFree = (m: Mob, env: MobEnv) => !m.lying && !scared(m, env) && !m.eating && m.rollTime === 0 && !m.sitting;

function sitDown(m: Mob): void {
  if (m.inWater) return;
  m.stopNavigation();
  m.sitting = true;
}
function stopEating(m: Mob): void { m.eating = false; m.munchTime = 0; }

/** Hand a panda bamboo: it sits down and eats, dropping what it held (vanilla mobInteract). */
export function giveBamboo(m: Mob, env: MobEnv): boolean {
  if (m.sitting || m.inWater) return false;
  sitDown(m);
  m.eating = true; m.munchTime = 0;
  if (m.held) env.drop(m, m.held);
  m.setEquip('mainhand', { item: BAMBOO, count: 1 });
  m.dropChances.mainhand = 2;
  return true;
}

/** Everything a panda does by the tick rather than by goal (vanilla Panda.tick and its handle... methods). */
export function tickPanda(m: Mob, env: MobEnv): void {
  if (m.target === null) m.gotBamboo = m.didBite = false;
  if (m.variant === 'worried') {
    if (env.thundering() && !m.inWater) { m.sitting = true; stopEating(m); }
    else if (!m.eating && !m.held) m.sitting = false;
  }
  m.scared = scared(m, env);
  if (m.sulkTime > 0) { m.sulkTime--; const p = env.player(m.sulkAt ?? ''); if (p) m.lookAt(p.x, p.eyeY, p.z, 1.6, 1.6); }
  if (m.sulkWait > 0) m.sulkWait--;
  if (m.sitWait > 0) m.sitWait--;
  if (m.lieWait > 0) m.lieWait--;
  // Eating (vanilla handleEating): it picks at its bamboo for 5 seconds or more.
  if (!m.eating && m.sitting && !m.scared && m.held && Math.floor(env.rand() * 80) === 1) m.eating = true;
  else if (!m.held || !m.sitting) stopEating(m);
  if (m.eating) {
    if (m.munchTime % 5 === 0) env.event(m, 'eatItem');
    if (m.munchTime > 80 && Math.floor(env.rand() * 20) === 1) {
      if (m.munchTime > 100) m.setEquip('mainhand', null);
      m.sitting = false;
      stopEating(m);
    } else m.munchTime++;
  }
  // Sneezing: a second's run-up, then every grown panda near jumps (vanilla afterSneeze).
  if (m.sneezeTime > 0 && ++m.sneezeTime > 20) {
    m.sneezeTime = 0;
    env.sound(m, 'entity.panda.sneeze');
    for (const o of env.mobsNear(m.x, m.y, m.z, 10, 10, 10)) if (o.type === 'panda' && !o.baby && o.alive && o.onGround && !o.inWater && pandaFree(o, env)) o.jump();
    if (Math.floor(env.rand() * 700) === 0) env.drop(m, 'blockbound:slime_ball');
  }
  if (m.rollTime > 0) roll(m);
}

/** A somersault in four hops (vanilla handleRoll). */
function roll(m: Mob): void {
  if (++m.rollTime > 33) { m.rollTime = 0; return; }
  const n = m.rollTime - 1;
  if (n === 1) {
    const k = m.baby ? 0.1 : 0.2;
    m.rollX = m.vx - Math.sin(m.yaw) * k;
    m.rollZ = m.vz - Math.cos(m.yaw) * k;
    m.vy = 0.27;
  } else if (n === 7 || n === 15 || n === 23) {
    m.vx = m.vz = 0;
    if (m.onGround) m.vy = 0.27;
    return;
  }
  m.vx = m.rollX; m.vz = m.rollZ;
}

class PandaPanicGoal extends PanicGoal {
  canContinue(): boolean { return !this.m.sitting && super.canContinue(); }
  start(): void { this.m.sitting = this.m.lying = false; super.start(); }
}

/** They breed only with bamboo growing near; without it they sulk (vanilla PandaBreedGoal). */
class PandaBreedGoal extends BreedGoal {
  private bambooNear(): boolean {
    const m = this.m, w = this.env.world, x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
    for (let dy = 0; dy < 3; dy++) for (let dx = -7; dx <= 7; dx++) for (let dz = -7; dz <= 7; dz++) if (BAMBOO_STATE[w.getBlockOr(x + dx, y + dy, z + dz, AIR)]) return true;
    return false;
  }
  canUse(): boolean {
    const m = this.m;
    if (m.sulkTime > 0 || !super.canUse()) return false;
    if (this.bambooNear()) return true;
    if (m.sulkWait <= 0) {
      m.sulkTime = 32;
      m.sulkWait = 600;
      let best = 64;
      m.sulkAt = null;
      for (const p of this.env.players()) { const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2; if (d < best) { best = d; m.sulkAt = p.id; } }
      this.env.event(m, 'sulk');
    }
    return false;
  }
}

class PandaAttackGoal extends MeleeAttackGoal {
  canUse(): boolean { return pandaFree(this.m, this.env) && super.canUse(); }
  protected hit(p: MobPlayer): void {
    super.hit(p);
    if (this.m.variant !== 'aggressive') this.m.didBite = true; // one bite is enough for most
  }
}

class PandaHurtByGoal extends HurtByTargetGoal {
  canContinue(): boolean { return !this.m.gotBamboo && !this.m.didBite && super.canContinue(); }
}

/** Worried pandas keep away from players and monsters. */
class PandaAvoidGoal extends AvoidEntityGoal {
  canUse(): boolean { return this.m.variant === 'worried' && pandaFree(this.m, this.env) && super.canUse(); }
}

/** Fetch bamboo lying about, sit down with it and stay a while (vanilla PandaSitGoal). */
class PandaSitGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    const m = this.m;
    if (m.sitWait > 0 || m.baby || m.inWater || m.sulkTime > 0 || !pandaFree(m, this.env)) return false;
    if (m.held) return true;
    return (m.age + m.id) % 10 === 0 && this.bamboo() !== null;
  }
  private bamboo(): { x: number; y: number; z: number } | null {
    for (const e of this.env.itemsNear(this.m.x, this.m.y, this.m.z, 6, BAMBOO)) return e;
    return null;
  }
  canContinue(): boolean {
    return !this.m.inWater && (this.m.variant === 'lazy' || Math.floor(this.env.rand() * 600) !== 1) && Math.floor(this.env.rand() * 2000) !== 1
      && (this.m.sitting || this.m.held !== null || this.m.navigating);
  }
  start(): void {
    const e = this.m.held ? null : this.bamboo();
    if (e) this.m.navigateTo(this.env.world, e.x, e.y, e.z, 1.2); else sitDown(this.m);
    this.m.sitWait = 0;
  }
  tick(): void { if (!this.m.sitting && this.m.held) sitDown(this.m); }
  stop(): void {
    const m = this.m;
    if (m.held) {
      this.env.drop(m, m.held);
      m.setEquip('mainhand', null);
      m.sitWait = (m.variant === 'lazy' ? 10 + Math.floor(this.env.rand() * 50) : 10 + Math.floor(this.env.rand() * 150)) * 20;
    } else m.sitWait = Math.max(m.sitWait, 200);
    m.sitting = false;
  }
}

/** Lazy pandas roll onto their backs and lie there (vanilla PandaLieOnBackGoal). */
class LieOnBackGoal extends Goal {
  readonly flags = 0;
  canUse(): boolean { return this.m.lieWait <= 0 && this.m.variant === 'lazy' && pandaFree(this.m, this.env) && Math.floor(this.env.rand() * 400) === 1; }
  canContinue(): boolean { return this.m.lying && !this.m.inWater && this.m.fire <= 0 && Math.floor(this.env.rand() * 2000) !== 1; }
  start(): void { this.m.lying = true; this.m.stopNavigation(); }
  stop(): void { this.m.lying = false; this.m.lieWait = 200; }
}

/** Cubs sneeze now and then, weak ones often (vanilla PandaSneezeGoal). */
class SneezeGoal extends Goal {
  readonly flags = 0;
  canUse(): boolean {
    if (!this.m.baby || this.m.sneezeTime > 0 || !pandaFree(this.m, this.env)) return false;
    return (this.m.variant === 'weak' && Math.floor(this.env.rand() * 500) === 1) || Math.floor(this.env.rand() * 6000) === 1;
  }
  canContinue(): boolean { return false; }
  start(): void { this.m.sneezeTime = 1; this.env.event(this.m, 'sneeze'); }
}

/** Cubs and playful pandas somersault, for sure at the top of a drop (vanilla PandaRollGoal). */
class RollGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  canUse(): boolean {
    const m = this.m;
    const playful = m.variant === 'playful';
    if ((!m.baby && !playful) || !m.onGround || m.inWater || !pandaFree(m, this.env)) return false;
    const x = Math.floor(m.x) + Math.round(-Math.sin(m.yaw)), z = Math.floor(m.z) + Math.round(-Math.cos(m.yaw)), y = Math.floor(m.y + 0.01);
    const w = this.env.world;
    if (w.getBlockOr(x, y - 1, z, 1) === AIR && w.getBlockOr(x, y, z, 1) === AIR) return true;
    return (playful && Math.floor(this.env.rand() * 60) === 1) || Math.floor(this.env.rand() * 500) === 1;
  }
  canContinue(): boolean { return this.m.rollTime > 0; }
  start(): void { this.m.stopNavigation(); this.m.rollTime = 1; this.env.event(this.m, 'roll'); }
}

class PandaLookGoal extends LookAtPlayerGoal {
  canUse(): boolean { return pandaFree(this.m, this.env) && super.canUse(); }
}

setMobGoals('panda', (m, env, goals, targets) => {
  function* people(): Generator<MobPlayer> { for (const p of env.players()) if (p.attackable) yield p; }
  function* monsters(): Generator<MobPlayer> { for (const o of env.mobsNear(m.x, m.y, m.z, 4, 3, 4)) if (o.alive && isFoe(o.def)) yield env.view(o); }
  goals.add(0, new FloatGoal(m, env));
  goals.add(2, new PandaPanicGoal(m, env, 2, true));
  goals.add(2, new PandaBreedGoal(m, env, 1));
  goals.add(3, new PandaAttackGoal(m, env, 1.2, true));
  goals.add(4, new TemptGoal(m, env, 1, m.def.tempt));
  goals.add(6, new PandaAvoidGoal(m, env, people, 8, 2, 2));
  goals.add(6, new PandaAvoidGoal(m, env, monsters, 4, 2, 2));
  goals.add(7, new PandaSitGoal(m, env));
  goals.add(8, new LieOnBackGoal(m, env));
  goals.add(8, new SneezeGoal(m, env));
  goals.add(9, new PandaLookGoal(m, env, 6));
  goals.add(10, new RandomLookAroundGoal(m, env));
  goals.add(12, new RollGoal(m, env));
  goals.add(13, new FollowParentGoal(m, env, 1.25));
  goals.add(14, new StrollGoal(m, env, 1));
  targets.add(1, new PandaHurtByGoal(m, env, true));
});
