import type { Mob } from './Mob';
import {
  AvoidEntityGoal, BreedGoal, FloatGoal, Goal, LookAtPlayerGoal, MoveToBlockGoal, PanicGoal, StrollGoal, TemptGoal,
  LOOK, MOVE, setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { LeapAtTargetGoal } from './monsters';
import { FollowOwnerGoal, NearestMobTargetGoal, SitWhenOrderedToSitGoal, ownerOf } from './tamable';
import { AIR, BLOCKS } from '../../world/blocks';

/**
 * Cats and ocelots (vanilla Cat, Ocelot): shy animals that creep up to a
 * still player holding raw fish and bolt when they move. A tamed cat
 * follows, sits on beds and warm furnaces, sleeps beside its owner and may
 * leave a gift in the morning; an ocelot only learns to trust.
 */

const DEG = Math.PI / 180;
const FACING_DIR = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] } as const;
/** Movement speeds that show as creeping and running (vanilla Cat.customServerAiStep). */
export const CREEP = 0.6;
export const DASH = 1.33;

/** What a cat may bring its owner in the morning (vanilla cat_morning_gift); a phantom's membrane one time in five as often as the rest. */
export const CAT_GIFTS = ['rabbit_hide', 'rabbit_foot', 'chicken', 'feather', 'rotten_flesh', 'string', 'phantom_membrane'].map((n) => `blockbound:${n}`);
const gift = (rand: () => number): string => CAT_GIFTS[Math.min(CAT_GIFTS.length - 1, Math.floor(rand() * 62 / 10))];

/**
 * Follow a player holding fish (vanilla TemptGoal with canScare): once
 * within 6 blocks, a step or a quick turn of the head scares it off.
 */
class ShyTemptGoal extends TemptGoal {
  private last: { x: number; y: number; z: number; yaw: number; pitch: number } | null = null;
  /** A cat now and then picks a player it is bold with (vanilla CatTemptGoal.selectedPlayer). */
  private bold: string | null = null;
  constructor(m: Mob, env: MobEnv, private wild: () => boolean, private shy: () => boolean) { super(m, env, CREEP, m.def.food); }
  canUse(): boolean { return this.wild() && super.canUse(); }
  canContinue(): boolean {
    if (!super.canContinue()) return false;
    const p = this.player!, l = this.last;
    if (this.shy() && this.bold !== p.id) {
      const near = (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 < 36;
      if (near && l) {
        if ((p.x - l.x) ** 2 + (p.y - l.y) ** 2 + (p.z - l.z) ** 2 > 0.01) return false;
        const turned = Math.abs(Math.atan2(Math.sin((p.yaw ?? 0) - l.yaw), Math.cos((p.yaw ?? 0) - l.yaw)));
        if (turned > 5 * DEG || Math.abs((p.pitch ?? 0) - l.pitch) > 5 * DEG) return false;
      }
      this.last = { x: near && l ? l.x : p.x, y: near && l ? l.y : p.y, z: near && l ? l.z : p.z, yaw: p.yaw ?? 0, pitch: p.pitch ?? 0 };
    }
    return true;
  }
  start(): void {
    super.start();
    const p = this.player!;
    this.last = { x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? 0, pitch: p.pitch ?? 0 };
    this.m.tempted = true;
  }
  stop(): void { super.stop(); this.m.tempted = false; }
  tick(): void {
    super.tick();
    if (this.bold === null) { if (Math.floor(this.env.rand() * 600) === 0) this.bold = this.player!.id; }
    else if (Math.floor(this.env.rand() * 500) === 0) this.bold = null;
  }
}

/** Creep up on prey, dash the last few blocks and bite (vanilla OcelotAttackGoal). */
class CatAttackGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private cooldown = 0;
  private get prey(): MobPlayer | null {
    const t = this.m.target ? this.env.player(this.m.target) : null;
    return t && t.attackable ? t : null;
  }
  private d2(t: MobPlayer): number { return (t.x - this.m.x) ** 2 + (t.y - this.m.y) ** 2 + (t.z - this.m.z) ** 2; }
  canUse(): boolean { return this.prey !== null; }
  canContinue(): boolean { const t = this.prey; return t !== null && this.d2(t) <= 225; }
  stop(): void { this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, t = this.prey;
    if (!t) return;
    m.lookAt(t.x, t.eyeY, t.z, 30 * DEG, 30 * DEG);
    const d = this.d2(t), reach = (m.width * 2) ** 2;
    const speed = d > reach && d < 16 ? DASH : d < 225 ? CREEP : 0.8;
    if (!m.navigating || m.age % 5 === 0) m.navigateTo(this.env.world, t.x, t.y, t.z, speed);
    m.pathSpeed = speed;
    this.cooldown = Math.max(this.cooldown - 1, 0);
    if (d <= reach && this.cooldown <= 0) {
      this.cooldown = 20;
      this.env.event(m, 'attack');
      this.env.attack(m, t);
    }
  }
}

const bedPartAt = (env: MobEnv, x: number, y: number, z: number) => BLOCKS[env.world.getBlockOr(x, y, z, AIR)].bedPart;
/** May a cat settle by itself: it is somebody's, and was not told to sit. */
const atEase = (m: Mob) => m.tame && !m.orderedToSit;

/** Curl up on a bed (vanilla CatLieOnBedGoal). */
class LieOnBedGoal extends MoveToBlockGoal {
  protected accepted = 1.25;
  constructor(m: Mob, env: MobEnv) { super(m, env, 1.1, 8, 6); }
  protected nextStart(): number { return 40; }
  protected valid(x: number, y: number, z: number): boolean {
    return this.env.world.getBlockOr(x, y + 1, z, AIR) === AIR && bedPartAt(this.env, x, y, z) !== null;
  }
  canUse(): boolean { return atEase(this.m) && !this.m.lying && super.canUse(); }
  canContinue(): boolean { return atEase(this.m) && super.canContinue(); }
  start(): void { super.start(); this.m.sitting = false; }
  stop(): void { super.stop(); this.m.lying = false; }
  tick(): void { super.tick(); this.m.sitting = false; this.m.lying = this.reached; }
}

/** Sit on a warm furnace or the foot of a bed or on a chest (vanilla CatSitOnBlockGoal). */
class SitOnBlockGoal extends MoveToBlockGoal {
  protected accepted = 1.25;
  constructor(m: Mob, env: MobEnv) { super(m, env, 0.8, 8); }
  protected valid(x: number, y: number, z: number): boolean {
    const w = this.env.world;
    if (w.getBlockOr(x, y + 1, z, AIR) !== AIR) return false;
    const b = BLOCKS[w.getBlockOr(x, y, z, AIR)];
    return b.bedPart === 'foot' || (b.menu === 'furnace' && b.lightEmission > 0) || b.menu === 'chest';
  }
  canUse(): boolean { return atEase(this.m) && super.canUse(); }
  canContinue(): boolean { return atEase(this.m) && super.canContinue(); }
  stop(): void { super.stop(); this.m.sitting = false; }
  tick(): void { super.tick(); this.m.sitting = this.reached; }
}

/** Lie down beside its sleeping owner, and sometimes leave a gift in the morning (vanilla CatRelaxOnOwnerGoal). */
class RelaxOnOwnerGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private spot: { x: number; y: number; z: number } | null = null;
  private onBed = 0;
  private slept = 0;
  private asleep(): MobPlayer | null {
    if (!atEase(this.m)) return null;
    const o = ownerOf(this.m, this.env);
    return o?.bed ? o : null;
  }
  canUse(): boolean {
    const o = this.asleep(), m = this.m;
    if (!o || (o.x - m.x) ** 2 + (o.y - m.y) ** 2 + (o.z - m.z) ** 2 > 100) return false;
    const { x, y, z } = o.bed!;
    const facing = BLOCKS[this.env.world.getBlockOr(x, y, z, AIR)].facing;
    if (bedPartAt(this.env, x, y, z) !== 'head' || !facing) return false;
    const [dx, dz] = FACING_DIR[facing];
    this.spot = { x: x - dx, y, z: z - dz };
    for (const c of this.env.mobsNear(this.spot.x + 0.5, y, this.spot.z + 0.5, 2, 2, 2)) if (c !== m && c.type === 'cat' && c.lying) return false;
    return true;
  }
  canContinue(): boolean { return this.asleep() !== null; }
  start(): void { this.m.sitting = false; this.onBed = 0; this.go(); }
  private go(): void { const s = this.spot!; this.m.navigateTo(this.env.world, s.x + 0.5, s.y + 0.5, s.z + 0.5, 1.1); }
  tick(): void {
    const m = this.m, s = this.spot!;
    this.slept = this.asleep()?.bed?.timer ?? this.slept;
    m.sitting = false;
    if ((s.x + 0.5 - m.x) ** 2 + (s.y + 0.5 - m.y) ** 2 + (s.z + 0.5 - m.z) ** 2 < 2.5) { if (++this.onBed > 16) m.lying = true; }
    else { m.lying = false; if (m.age % 10 === 0 || !m.navigating) this.go(); }
  }
  stop(): void {
    const m = this.m;
    // Its owner slept the night through: seven times in ten there is a gift.
    if (m.lying && this.slept >= 98 && this.env.isDay() && ownerOf(m, this.env) && this.env.rand() < 0.7) {
      this.env.drop(m, gift(() => this.env.rand()));
    }
    m.lying = false;
    this.slept = 0;
    m.stopNavigation();
  }
}

/** Keep away from players (vanilla CatAvoidEntityGoal, OcelotAvoidEntityGoal) while wild. */
const avoidPlayers = (m: Mob, env: MobEnv, wild: () => boolean) => new AvoidEntityGoal(m, env, function* () {
  if (wild()) for (const p of env.players()) if (p.attackable) yield p;
}, 16, 0.8, DASH);

/** vanilla Cat.registerGoals. */
function registerCat(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  const wild = () => !m.tame;
  goals.add(1, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 1.5));
  goals.add(2, new SitWhenOrderedToSitGoal(m, env));
  goals.add(3, new RelaxOnOwnerGoal(m, env));
  goals.add(4, new ShyTemptGoal(m, env, wild, wild));
  goals.add(4, avoidPlayers(m, env, wild));
  goals.add(5, new LieOnBedGoal(m, env));
  goals.add(6, new FollowOwnerGoal(m, env, 1, 10, 5));
  goals.add(7, new SitOnBlockGoal(m, env));
  goals.add(8, new LeapAtTargetGoal(m, env, 0.3));
  goals.add(9, new CatAttackGoal(m, env));
  goals.add(10, new BreedGoal(m, env, 0.8));
  goals.add(11, new StrollGoal(m, env, 0.8));
  goals.add(12, new LookAtPlayerGoal(m, env, 10));
  targets.add(1, new NearestMobTargetGoal(m, env, (o) => o.type === 'rabbit', { wildOnly: true }));
}

/** vanilla Ocelot.registerGoals. */
function registerOcelot(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  goals.add(1, new FloatGoal(m, env));
  goals.add(3, new ShyTemptGoal(m, env, () => true, () => !m.trusting));
  goals.add(4, avoidPlayers(m, env, () => !m.trusting));
  goals.add(7, new LeapAtTargetGoal(m, env, 0.3));
  goals.add(8, new CatAttackGoal(m, env));
  goals.add(9, new BreedGoal(m, env, 0.8));
  goals.add(10, new StrollGoal(m, env, 0.8));
  goals.add(11, new LookAtPlayerGoal(m, env, 10));
  targets.add(1, new NearestMobTargetGoal(m, env, (o) => o.type === 'chicken'));
}

setMobGoals('cat', registerCat);
setMobGoals('ocelot', registerOcelot);
