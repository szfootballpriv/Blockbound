import { AIR, COLLISION, IS_SOLID } from '../../world/blocks';
import { type MobType } from '../../mobs/defs';
import { yawTowards, type Mob } from './Mob';
import { AvoidEntityGoal, FloatGoal, Goal, LOOK, LookAtPlayerGoal, MOVE, RandomLookAroundGoal, StrollGoal, TARGET, setMobGoals, type GoalSelector, type MobEnv } from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal, RangedBowAttackGoal, targetOf } from './monsters';
import { NearestMobTargetGoal } from './tamable';
import { CrossbowGoal } from './piglin';

/**
 * Illagers (vanilla Pillager, Vindicator, Evoker) and the vexes an evoker
 * calls: outlaws who hate villagers, golems and players, and never harm one
 * another.
 */
const DEG = Math.PI / 180;
const dist2 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

export const ILLAGERS: ReadonlySet<MobType> = new Set<MobType>(['pillager', 'vindicator', 'evoker', 'illusioner', 'vex', 'witch']);

class OutlawHurtByGoal extends HurtByTargetGoal {
  constructor(m: Mob, env: MobEnv) { super(m, env, true); }
  canUse(): boolean {
    const by = this.m.lastHurtBy ? this.env.player(this.m.lastHurtBy) : null;
    return !(by?.mob && ILLAGERS.has(by.mob.type)) && super.canUse();
  }
}

function hates(m: Mob, env: MobEnv, targets: GoalSelector): void {
  targets.add(1, new OutlawHurtByGoal(m, env));
  targets.add(2, new NearestPlayerTargetGoal(m, env));
  targets.add(3, new NearestMobTargetGoal(m, env, (o) => o.type === 'villager' || o.type === 'wandering_trader', {}));
  targets.add(3, new NearestMobTargetGoal(m, env, (o) => o.type === 'iron_golem', { mustSee: true }));
}
function idles(m: Mob, env: MobEnv, goals: GoalSelector): void {
  goals.add(8, new StrollGoal(m, env, 0.6));
  goals.add(9, new LookAtPlayerGoal(m, env, 8));
  goals.add(10, new RandomLookAroundGoal(m, env));
}

setMobGoals('pillager', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(3, new CrossbowGoal(m, env));
  idles(m, env, goals); hates(m, env, targets);
});

class AxeGoal extends MeleeAttackGoal {}
setMobGoals('vindicator', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(4, new AxeGoal(m, env, 1, false));
  idles(m, env, goals); hates(m, env, targets);
  // One named Johnny goes for anything that lives (vanilla VindicatorJohnnyAttackGoal).
  targets.add(4, new NearestMobTargetGoal(m, env, (o) => m.customName === 'Johnny' && !ILLAGERS.has(o.type), { mustSee: true }));
});

// --- Evokers ----------------------------------------------------------------------

/** What it casts, for all to see: the colour of the dust about its hands. */
export type Spell = 'fangs' | 'summon' | 'wololo' | 'mirror' | 'blindness';

/** vanilla SpellcasterUseSpellGoal: it raises its arms, and the spell goes off after a while. */
abstract class SpellGoal extends Goal {
  readonly flags = MOVE | LOOK;
  protected warmup = 0;
  private next = 0;
  protected abstract readonly spell: Spell;
  protected abstract readonly cast: number;
  protected abstract readonly every: number;
  protected readonly delay: number = 20;
  protected ready(): boolean { return true; }
  protected abstract perform(): void;
  canUse(): boolean {
    const m = this.m;
    return m.age >= this.next && !m.spell && targetOf(m, this.env) !== null && this.ready();
  }
  canContinue(): boolean { return this.warmup > 0 || this.m.spell === this.spell && this.m.spellLeft > 0; }
  start(): void {
    const m = this.m;
    this.warmup = this.delay;
    m.setSpell(this.spell, this.cast);
    this.next = m.age + this.every;
    m.stopNavigation();
    if (m.type === 'illusioner') this.env.sound(m, this.spell === 'mirror' ? 'entity.illusioner.prepare_mirror' : 'entity.illusioner.prepare_blindness');
    else this.env.sound(m, this.spell === 'summon' ? 'entity.evoker.prepare_summon' : 'entity.evoker.prepare_attack');
  }
  stop(): void { this.warmup = 0; if (this.m.spell === this.spell) this.m.setSpell(null, 0); }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (p) m.lookAt(p.x, p.eyeY, p.z, 10 * DEG, 40 * DEG);
    if (this.warmup > 0 && --this.warmup === 0) { this.perform(); this.env.sound(m, m.type === 'illusioner' ? 'entity.illusioner.cast_spell' : 'entity.evoker.cast_spell'); }
  }
}

/** Is there ground to come out of near this height, and at what height (vanilla createSpellEntity)? */
export function fangGround(env: MobEnv, x: number, z: number, low: number, high: number): number | null {
  const bx = Math.floor(x), bz = Math.floor(z);
  for (let y = Math.floor(high); y >= Math.floor(low) - 1; y--) {
    const below = env.world.getBlockOr(bx, y - 1, bz, AIR);
    if (!IS_SOLID[below] || COLLISION[below * 6 + 4] !== 1) continue;
    const at = env.world.getBlockOr(bx, y, bz, AIR), top = Number.isNaN(COLLISION[at * 6]) ? 0 : COLLISION[at * 6 + 4];
    return top < 1 ? y + top : null;
  }
  return null;
}

/** Two rings of fangs about itself for someone close, else a line of sixteen towards them. */
class FangsGoal extends SpellGoal {
  protected readonly spell = 'fangs'; protected readonly cast = 40; protected readonly every = 100;
  protected perform(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (!p) return;
    const low = Math.min(p.y, m.y), high = Math.max(p.y, m.y) + 1, a = Math.atan2(p.z - m.z, p.x - m.x);
    const fang = (x: number, z: number, angle: number, wait: number) => { const y = fangGround(this.env, x, z, low, high); if (y !== null) this.env.fangs?.(m, x, y, z, angle, wait); };
    if (dist2(p, m) < 9) {
      for (let i = 0; i < 5; i++) { const b = a + i * Math.PI * 0.4; fang(m.x + Math.cos(b) * 1.5, m.z + Math.sin(b) * 1.5, b, 0); }
      for (let i = 0; i < 8; i++) { const b = a + i * Math.PI * 2 / 8 + 1.2566371; fang(m.x + Math.cos(b) * 2.5, m.z + Math.sin(b) * 2.5, b, 3); }
    } else for (let i = 0; i < 16; i++) { const d = 1.25 * (i + 1); fang(m.x + Math.cos(a) * d, m.z + Math.sin(a) * d, a, i); }
  }
}

/** Three vexes, while there are not yet many about. */
class SummonGoal extends SpellGoal {
  protected readonly spell = 'summon'; protected readonly cast = 100; protected readonly every = 340;
  protected ready(): boolean {
    let n = 0;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, 16, 16, 16)) if (o.type === 'vex') n++;
    return Math.floor(this.env.rand() * 8) + 1 > n;
  }
  protected perform(): void {
    const m = this.m, r = () => Math.floor(this.env.rand() * 5) - 2;
    for (let i = 0; i < 3; i++) this.env.callVex?.(m, Math.floor(m.x) + r() + 0.5, Math.floor(m.y) + 1, Math.floor(m.z) + r() + 0.5);
  }
}

/** With nobody to fight, a blue sheep turns red (vanilla EvokerWololoSpellGoal). */
class WololoGoal extends SpellGoal {
  protected readonly spell = 'wololo'; protected readonly cast = 60; protected readonly every = 140;
  protected readonly delay = 40;
  private sheep: Mob | null = null;
  private wait = 0;
  canUse(): boolean {
    const m = this.m;
    if (m.age < this.wait || targetOf(m, this.env) || m.spell || !this.env.griefing || m.age % 10 !== 0) return false;
    this.sheep = [...this.env.mobsNear(m.x, m.y, m.z, 16, 4, 16)].find((o) => o.type === 'sheep' && o.colour === 'blue') ?? null;
    return this.sheep !== null;
  }
  start(): void { this.wait = this.m.age + 140; super.start(); }
  tick(): void { if (this.sheep) this.m.lookAt(this.sheep.x, this.sheep.eyeY, this.sheep.z, 10 * DEG, 40 * DEG); if (this.warmup > 0 && --this.warmup === 0) this.perform(); }
  protected perform(): void { if (this.sheep?.alive) { this.sheep.colour = 'red'; this.sheep.extraVersion++; this.env.sound(this.m, 'entity.evoker.cast_spell'); } }
}

setMobGoals('evoker', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(2, new AvoidEntityGoal(m, env, () => [...env.players()].filter((p) => p.attackable), 8, 0.6, 1));
  goals.add(4, new SummonGoal(m, env));
  goals.add(5, new FangsGoal(m, env));
  goals.add(6, new WololoGoal(m, env));
  idles(m, env, goals); hates(m, env, targets);
});

// --- Illusioners --------------------------------------------------------------------

/** It is gone from sight for a minute, and four of it stand about instead (vanilla IllusionerMirrorSpellGoal). */
class MirrorGoal extends SpellGoal {
  protected readonly spell = 'mirror'; protected readonly cast = 20; protected readonly every = 340;
  protected ready(): boolean { return !this.m.effects.has('invisibility'); }
  protected perform(): void { this.m.addEffect('invisibility', 1200, 0); }
}
/** It blinds each new target once, where it is dangerous enough (vanilla IllusionerBlindnessSpellGoal). */
class BlindnessGoal extends SpellGoal {
  protected readonly spell = 'blindness'; protected readonly cast = 20; protected readonly every = 180;
  private last: string | null = null;
  protected ready(): boolean { const m = this.m; return m.target !== this.last && this.env.localDifficulty(m.x, m.y, m.z) > 2; }
  start(): void { super.start(); this.last = this.m.target; }
  protected perform(): void { const p = targetOf(this.m, this.env); if (p?.mob) p.mob.addEffect('blindness', 400, 0); else if (p) this.env.effect(p.id, 'blindness', 400); }
}
setMobGoals('illusioner', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(4, new MirrorGoal(m, env));
  goals.add(5, new BlindnessGoal(m, env));
  goals.add(6, new RangedBowAttackGoal(m, env, 0.5, 15));
  idles(m, env, goals); hates(m, env, targets);
});

export function tickEvoker(m: Mob): void { if (m.spellLeft > 0 && --m.spellLeft === 0) m.setSpell(null, 0); }

// --- Vexes ------------------------------------------------------------------------

/** Where a vex flies, how fast, and whether it is charging; whose it is and the spot it keeps to. */
interface VexMind { to: { x: number; y: number; z: number; speed: number } | null; }
const vexes = new WeakMap<Mob, VexMind>();
const vexOf = (m: Mob): VexMind => { let v = vexes.get(m); if (!v) vexes.set(m, v = { to: null }); return v; };

class VexChargeGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    const p = targetOf(this.m, this.env);
    return !!p && !vexOf(this.m).to && Math.floor(this.env.rand() * 4) === 0 && dist2(p, this.m) > 4;
  }
  canContinue(): boolean { return vexOf(this.m).to !== null && this.m.aggressive && targetOf(this.m, this.env) !== null; }
  start(): void { this.aim(); this.m.aggressive = true; this.env.sound(this.m, 'entity.vex.charge'); }
  stop(): void { this.m.aggressive = false; }
  private aim(): void { const p = targetOf(this.m, this.env); if (p) vexOf(this.m).to = { x: p.x, y: p.eyeY - 0.4, z: p.z, speed: 1 }; }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (!p) return;
    const w = m.width / 2 + 0.2 + (p.halfWidth ?? 0.3), h = p.height ?? 1.8;
    if (Math.abs(p.x - m.x) < w && Math.abs(p.z - m.z) < w && m.y < p.y + h + 0.2 && m.y + m.height > p.y - 0.2) { this.env.event(m, 'attack'); m.swingTime = 6; this.env.attack(m, p); m.aggressive = false; } else if (dist2(p, m) < 9) this.aim();
  }
}

class VexDriftGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean { return !vexOf(this.m).to && Math.floor(this.env.rand() * 4) === 0; }
  canContinue(): boolean { return false; }
  start(): void {
    const m = this.m, o = m.home ?? { x: Math.floor(m.x), y: Math.floor(m.y), z: Math.floor(m.z) }, r = (n: number) => Math.floor(this.env.rand() * n);
    for (let i = 0; i < 3; i++) {
      const x = o.x + r(15) - 7, y = o.y + r(11) - 5, z = o.z + r(15) - 7;
      if (this.env.world.getBlockOr(x, y, z, 1) === AIR) { vexOf(m).to = { x: x + 0.5, y: y + 0.5, z: z + 0.5, speed: 0.25 }; return; }
    }
  }
}

/** It fights whom its evoker fights (vanilla VexCopyOwnerTargetGoal). */
class WithOwnerGoal extends Goal {
  readonly flags = TARGET;
  private get ownerMob(): Mob | null { return this.m.summoner?.alive ? this.m.summoner : null; }
  canUse(): boolean { const o = this.ownerMob; return !!o?.target && targetOf(o, this.env) !== null; }
  start(): void { this.m.target = this.ownerMob!.target; }
  canContinue(): boolean { return targetOf(this.m, this.env) !== null; }
}

setMobGoals('vex', (m, env, goals, targets) => {
  goals.add(4, new VexChargeGoal(m, env));
  goals.add(8, new VexDriftGoal(m, env));
  goals.add(9, new LookAtPlayerGoal(m, env, 3));
  targets.add(1, new OutlawHurtByGoal(m, env));
  targets.add(2, new WithOwnerGoal(m, env));
  targets.add(3, new NearestPlayerTargetGoal(m, env));
});

/** vanilla VexMoveControl, and the time it has: half a minute to two, then it withers. */
export function tickVex(m: Mob, env: MobEnv, wither: () => void): void {
  const v = vexOf(m), to = v.to;
  if (to) {
    const dx = to.x - m.x, dy = to.y - m.y, dz = to.z - m.z, d = Math.hypot(dx, dy, dz);
    if (d < m.width) { v.to = null; m.vx *= 0.5; m.vy *= 0.5; m.vz *= 0.5; } else {
      const k = to.speed * 0.05 / d;
      m.vx += dx * k; m.vy += dy * k; m.vz += dz * k;
      const p = targetOf(m, env);
      m.yaw = m.headYaw = p ? yawTowards(p.x - m.x, p.z - m.z) : yawTowards(m.vx, m.vz);
    }
  }
  if (m.lifeLeft > 0 && --m.lifeLeft === 0) { m.lifeLeft = 20; wither(); }
}
/** How long one that was called lasts (vanilla: 20 * (30 + random 90)). */
export const vexLife = (rand: () => number): number => 20 * (30 + Math.floor(rand() * 90));
