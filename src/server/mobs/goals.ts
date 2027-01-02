import { atHome } from './homes';
import type { SoundName } from '../../audio/names';
import type { World } from '../../world/World';
import { AIR, FLUID_KIND, IS_GRASS, SHORT_GRASS, DIRT } from '../../world/blocks';
import { randomWalkTarget } from './pathfinding';
import { yawTowards, type Mob } from './Mob';
import type { Place } from './places';
import type { Job } from '../../mobs/trades';
import type { MapKind } from '../../game/maps';
import type { ItemStack } from '../../inventory/Inventory';
import { familyOf } from '../../mobs/defs';
import type { Difficulty } from '../../game/protocol';
import type { EffectId } from '../../inventory/items';
import type { PotionId } from '../../inventory/potions';
import type { Hive } from '../hive';
import type { GolemWork } from './copperGolem';

/**
 * Mob AI as prioritised goals (vanilla GoalSelector): each tick, running
 * goals that can no longer continue stop, then idle goals that can start
 * take their control flags (move, look, jump, target) from lower-priority
 * goals. Each mob type registers the same goals, priorities and speeds as
 * its vanilla counterpart.
 */
export const MOVE = 1, LOOK = 2, JUMP = 4, TARGET = 8;
const FLAGS = [MOVE, LOOK, JUMP, TARGET];

/** What goals may ask of the world and the players. */
export interface MobEnv {
  /** What land a column lies in (without `blockbound:`), or null where nobody knows. */
  biomeAt?(x: number, z: number): string | null;
  world: World;
  rand(): number;
  /** Players mobs can see and react to (alive, not spectating). */
  players(): Iterable<MobPlayer>;
  player(id: string): MobPlayer | null;
  /** Combined block and sky brightness 0..1 at a cell (vanilla getLightLevelDependentMagicValue). */
  brightness(x: number, y: number, z: number): number;
  /** Sky light can reach the cell (vanilla canSeeSky). */
  seesSky(x: number, y: number, z: number): boolean;
  isDay(): boolean;
  thundering(): boolean;
  /** Is the player or mob in water (vanilla isInWater)? */
  inWater(p: MobPlayer): boolean;
  /** May mobs change blocks (vanilla mobGriefing)? */
  griefing: boolean;
  /** Are the angry ones angry at everybody (the rule universal_anger)? */
  rage?(): boolean;
  raging?(m: Mob): void;
  /** Something a client should show: a sound, an animation. */
  event(m: Mob, event: 'eatGrass' | 'attack' | 'hop' | 'eatItem' | 'roll' | 'sneeze' | 'sulk' | 'croak' | 'fed' | 'tameFail' | 'spit' | 'pulse' | 'tongue' | 'heart' | 'love' | 'happy' | 'angry' | 'work' | 'warn' | 'swoop' | 'ambient' | 'special' | 'spout' | 'breach'): void;
  /** A sound of its own, from where it is. */
  sound(m: Mob, name: SoundName, volume?: number, pitch?: number): void;
  /** Leave experience at a spot. */
  dropXp(x: number, y: number, z: number, amount: number): void;
  /** Give a player a status effect. */
  effect(playerId: string, id: EffectId, ticks: number): void;
  /** Throw what it holds ahead (vanilla Dolphin's PlayWithItemsGoal.drop). */
  toss(m: Mob): void;
  /** A block destroyed by a mob: its break particles and sound for nearby players (vanilla level event 2001). */
  blockBroken(x: number, y: number, z: number, block: number): void;
  /** Melee hit on a player; returns whether it hurt. */
  attack(m: Mob, p: MobPlayer): boolean;
  /** Is there a clear line from the mob's eyes to the point (vanilla hasLineOfSight)? */
  canSee(m: Mob, x: number, y: number, z: number): boolean;
  difficulty(): Difficulty;
  /** Door breaking (vanilla BreakDoorGoal): crack stage 0-9 or -1, the bang, and the door going. */
  doorProgress(m: Mob, x: number, y: number, z: number, stage: number): void;
  doorBang(x: number, y: number, z: number): void;
  breakDoor(x: number, y: number, z: number): void;
  /** Loose an arrow at a player with a bow drawn to `power` (vanilla AbstractSkeleton.performRangedAttack). */
  shoot(m: Mob, p: MobPlayer, power: number): void;
  /** It throws the trident it holds. */
  throwTrident(m: Mob, p: MobPlayer): void;
  /** Spit at a target (vanilla Llama.spit). */
  spit(m: Mob, p: MobPlayer): void;
  /** Throw something that flies in a curve (snowballs, ice balls) at a target: how fast, and how wide of it. */
  lob(m: Mob, p: MobPlayer, item: string, speed: number, spread: number): void;
  /** Throw a splash potion at a target (vanilla Witch.performRangedAttack). */
  throwPotion(m: Mob, p: MobPlayer, item: string): void;
  /** Feel what a potion does, `k` of its full strength (1 when drunk). */
  takePotion(m: Mob, potion: PotionId, k?: number, by?: Mob): void;
  /** Break an infested block, letting out what hides in it (or just turn it to plain stone when mobs may not break blocks). */
  wakeBlock(x: number, y: number, z: number): void;
  /** Go in a puff, without dying (a silverfish crawling into stone). */
  vanish(m: Mob): void;
  /** A frog swallows a small slime (vanilla ShootTongue). */
  swallow(m: Mob, prey: Mob): void;
  /** A thunderstorm's skeleton horse springs its trap (vanilla SkeletonTrapGoal). */
  springTrap(m: Mob): void;
  /** Vanilla local difficulty at a position (0 to 6.75). */
  localDifficulty(x: number, y: number, z: number): number;
  /** Living mobs whose feet are within the box around (x, y, z) (vanilla getEntitiesOfClass with an inflated box). */
  mobsNear(x: number, y: number, z: number, dx: number, dy: number, dz: number): Iterable<Mob>;
  /** Two animals in love that may have young (vanilla Animal.canMate). */
  canMate(a: Mob, b: Mob): boolean;
  /** Have young (vanilla Animal.spawnChildFromBreeding). */
  breed(a: Mob, b: Mob): void;
  /** Mobs as target views, near a point. */
  view(o: Mob): MobPlayer;
  /** Something comes to light at a place. */
  yields?(x: number, y: number, z: number, item: string): void;
  /** Drop one of an item in front of a mob. */
  drop(m: Mob, item: string): void;
  /** A frog lays its spawn on the water below cell (x, y, z). */
  laySpawn(m: Mob, x: number, y: number, z: number): void;
  /** A goat's charge lands: damage without starting a feud, thrown back from (dx, dz) (vanilla RamTarget). */
  ram(m: Mob, p: MobPlayer, strength: number, dx: number, dz: number): void;
  /** Give it an owner (vanilla tame). */
  tame(m: Mob, playerId: string): void;
  /** Everyone riding it gets off (vanilla ejectPassengers). */
  unseat(m: Mob): void;
  /** Break one of a goat's horns off (vanilla Goat.dropHorn). */
  dropHorn(m: Mob): void;
  /** Settle on its owner's shoulder, if it touches them and they will have it (vanilla setEntityOnShoulder). */
  sitOnShoulder(m: Mob): boolean;
  /** Dropped items within `r` blocks on each axis that can be picked up, of one kind if given. */
  itemsNear(x: number, y: number, z: number, r: number, item?: string): Iterable<{ x: number; y: number; z: number; stack: ItemStack }>;
  /** A fox picks a ripe berry bush: one berry for its empty mouth, the rest dropped (vanilla FoxEatBerriesGoal.pickSweetBerries). */
  foxPicksBerries(m: Mob, x: number, y: number, z: number): void;
  /** Is it raining anywhere; do bees keep to their hives now (night or rain)? */
  raining(): boolean;
  /** Does rain fall on this cell? */
  rainingAt(x: number, y: number, z: number): boolean;
  beesStayHome(): boolean;
  /** The hive at a cell, and those with room within `r` blocks, nearest first. */
  hiveAt(x: number, y: number, z: number): Hive | null;
  hivesNear(x: number, y: number, z: number, r: number): Hive[];
  /** A bee goes into its hive, and out of the world. */
  enterHive(m: Mob): void;
  /** The world's clocks: the day (24000 ticks each, from sunrise) and every tick there was. */
  dayTime(): number;
  gameTime(): number;
  /** Open or shut a door. */
  toggleDoor(x: number, y: number, z: number): void;
  /** Villagers: the nearest bed nobody has, and work block of a job ('none': of any), that it can walk to. */
  freeBed(m: Mob): Place | null;
  freeWork(m: Mob, job: Job): Place | null;
  /** Does another villager have this place for its own (`older`: only one that was here first)? */
  claimed(what: 'bed' | 'work', p: Place, m: Mob, older?: boolean): boolean;
  /** Is someone else asleep in the bed whose head is here; and where one gets out of it. */
  bedTaken(x: number, y: number, z: number, m: Mob): boolean;
  bedside(x: number, y: number, z: number): Place | null;
  /** Compost one of an item, and take out what is ready; false when it does not go in. */
  compost(x: number, y: number, z: number, item: string): boolean;
  composterTaken(x: number, y: number, z: number): void;
  /** Two villagers have a child, if there is a bed for it. */
  villagerChild(a: Mob, b: Mob): boolean;
  /** Throw a stack to someone. */
  throwTo(m: Mob, to: Mob, stack: ItemStack): void;
  /** Throw a stack towards a point (vanilla BehaviorUtils.throwItem). */
  throwAt(m: Mob, x: number, y: number, z: number, stack: ItemStack): void;
  /** Wear or hold something when it is better than what it has; false when it is not. */
  equip(m: Mob, stack: ItemStack): boolean;
  /** Send a fireball from (x, y, z) along (dx, dy, dz): a ghast's that blows up, or a blaze's that burns. */
  fireball(m: Mob, x: number, y: number, z: number, dx: number, dy: number, dz: number, big: boolean): void;
  /** It is somewhere else all at once: show it where it was and where it is. */
  blinked(m: Mob, from: { x: number; y: number; z: number }): void;
  /** Could this block be here (vanilla canSurvive)? */
  fits(block: number, x: number, y: number, z: number): boolean;
  /** Pollen falls on a cell: a crop or berry bush there grows by one stage. */
  growCrop(x: number, y: number, z: number): boolean;
  /** Has this player made the villager hate them (vanilla: reputation of -100)? */
  hatedBy?(villager: Mob, playerId: string): boolean;
  /** A guardian's beam strikes (magic, on top of the blow); an elder's curse falls on a player. */
  zap?(m: Mob, p: MobPlayer, amount: number): void;
  /** A warden's shout strikes someone; and it makes it dark about it. */
  boom?(m: Mob, p: MobPlayer, amount: number): void;
  darken?(m: Mob, range: number): void;
  /** A map to the nearest place of a kind, as cartographers sell them. */
  chart?(m: Mob, kind: MapKind): ItemStack | null;
  curse?(m: Mob, playerId: string): void;
  /** An evoker's fangs come up at a spot after `wait` ticks; and a vex answers its call. */
  fangs?(m: Mob, x: number, y: number, z: number, angle: number, wait: number): void;
  callVex?(m: Mob, x: number, y: number, z: number): void;
  /** What copper golems work with. */
  golemWork?: GolemWork;
  /** A breeze shoots a ball of wind at someone. */
  wind?(m: Mob, p: MobPlayer): void;
  /** Who a player last hit (`hit`) or was last hurt by (`hurtBy`), within the last 5 seconds (vanilla lastHurtMob / lastHurtByMob). */
  combat(playerId: string, what: 'hit' | 'hurtBy'): { id: string; time: number } | null;
}

export interface MobPlayer {
  id: string;
  x: number;
  y: number;
  z: number;
  eyeY: number;
  /** Survival players can be targeted; creative ones are ignored. */
  attackable: boolean;
  held: string | null;
  sneaking: boolean;
  sprinting?: boolean;
  /** Wears a piece of gold (piglins). */
  gold?: boolean;
  /** Wears a carved pumpkin: endermen do not feel stared at. */
  masked?: boolean;
  /** Ticks since they last lay in a bed. */
  rest?: number;
  /** What they wear on the head: a creature's own head hides them from its kind. */
  hat?: string;
  /** How much of the usual distance they are noticed from (sneaking, invisible). */
  visible?: number;
  /** Which way a player looks (for animals a quick turn scares). */
  yaw?: number;
  pitch?: number;
  /** The head of the bed a player lies in, and for how many ticks (up to 100). */
  bed?: { x: number; y: number; z: number; timer: number };
  /** Set when the target is a mob (id `mob:<id>`). */
  mob?: Mob;
  /** Body size for hit boxes and pushing (players: 0.3 and their pose height). */
  halfWidth?: number;
  height?: number;
  /** The mob this player rides. */
  riding?: number;
  /** Health, and whether an effect is on it (for witches). */
  health?: number;
  hasEffect?(id: EffectId): boolean;
}

export abstract class Goal {
  abstract readonly flags: number;
  constructor(protected m: Mob, protected env: MobEnv) {}
  abstract canUse(): boolean;
  canContinue(): boolean { return this.canUse(); }
  start(): void {}
  stop(): void {}
  tick(): void {}
  interruptible(): boolean { return true; }
}

interface Slot { priority: number; goal: Goal; running: boolean }

export class GoalSelector {
  private slots: Slot[] = [];
  /** Which running goal holds each flag, in the order of FLAGS, and all flags held. */
  private locks: (Slot | null)[] = FLAGS.map(() => null);
  private held = 0;
  /** Flags no goal may use (vanilla setControlFlag false): a ridden mob's moving and looking. */
  disabled = 0;

  add(priority: number, goal: Goal): void {
    this.slots.push({ priority, goal, running: false });
    this.slots.sort((a, b) => a.priority - b.priority);
  }

  tick(): void {
    for (const s of this.slots) {
      if (s.running && ((s.goal.flags & this.disabled) !== 0 || !s.goal.canContinue())) this.stopSlot(s);
    }
    for (const s of this.slots) {
      if (s.running) continue;
      const flags = s.goal.flags;
      if ((flags & this.disabled) !== 0 || ((flags & this.held) !== 0 && !this.yields(s, flags)) || !s.goal.canUse()) continue;
      for (let i = 0; i < FLAGS.length; i++) {
        if (!(flags & FLAGS[i])) continue;
        const holder = this.locks[i];
        if (holder) this.stopSlot(holder);
        this.locks[i] = s;
        this.held |= FLAGS[i];
      }
      s.running = true;
      s.goal.start();
    }
    for (const s of this.slots) if (s.running) s.goal.tick();
  }

  /** Only go on with what it is at, and look for nothing new. */
  carryOn(): void { for (const s of this.slots) if (s.running) { if ((s.goal.flags & this.disabled) !== 0 || !s.goal.canContinue()) this.stopSlot(s); else s.goal.tick(); } }

  /** Would everyone who holds what this one needs give it up? */
  private yields(s: Slot, flags: number): boolean {
    for (let i = 0; i < FLAGS.length; i++) {
      const holder = flags & FLAGS[i] ? this.locks[i] : null;
      if (holder && (holder.priority <= s.priority || !holder.goal.interruptible())) return false;
    }
    return true;
  }

  private stopSlot(s: Slot): void {
    s.running = false;
    s.goal.stop();
    for (let i = 0; i < FLAGS.length; i++) if (this.locks[i] === s) { this.locks[i] = null; this.held &= ~FLAGS[i]; }
  }

  stopAll(): void {
    for (const s of this.slots) if (s.running) this.stopSlot(s);
  }

  running(): Goal[] {
    return this.slots.filter((s) => s.running).map((s) => s.goal);
  }
}

/** Swim up in water and lava (vanilla FloatGoal: jump 80% of ticks while deep enough). */
export class FloatGoal extends Goal {
  readonly flags = JUMP;
  canUse(): boolean {
    if (!this.m.inWater && !this.m.inLava) return false;
    // Deep enough: fluid above the threshold (vanilla getFluidJumpThreshold 0.4 of the height, at most 0.4).
    const thr = Math.min(0.4, this.m.height < 0.4 ? 0.2 : 0.4);
    const w = this.env.world;
    const id = w.getBlockOr(Math.floor(this.m.x), Math.floor(this.m.y + thr), Math.floor(this.m.z), 0);
    return FLUID_KIND[id] !== 0 || this.m.inLava;
  }
  tick(): void {
    if (this.env.rand() < 0.8) this.m.jump();
  }
}

/** Run to random spots for a while after being hurt or while burning (vanilla PanicGoal). */
export class PanicGoal extends Goal {
  readonly flags = MOVE;
  /** `environmental`: only fire and the like, not a fight (vanilla PANIC_ENVIRONMENTAL_CAUSES). */
  constructor(m: Mob, env: MobEnv, private speed: number, private environmental = false) { super(m, env); }
  private shouldPanic(): boolean {
    if (this.environmental) return this.m.fire > 0;
    // Hurt by anyone, a player or another mob (vanilla getLastHurtByMob), or burning.
    return this.m.lastHurtBy !== null || this.m.fire > 0;
  }
  canUse(): boolean {
    if (!this.shouldPanic()) return false;
    return this.pick();
  }
  private target: { x: number; y: number; z: number } | null = null;
  private pick(): boolean {
    const p = randomWalkTarget(this.env.world, this.m, () => this.env.rand(), 5, 4, () => 0, false);
    this.target = p;
    return p !== null;
  }
  start(): void {
    const t = this.target;
    if (t) this.m.navigateTo(this.env.world, t.x, t.y, t.z, this.speed);
  }
  canContinue(): boolean {
    return this.m.navigating;
  }
  stop(): void {
    this.m.stopNavigation();
  }
}

/** Follow a player holding a favourite food (vanilla TemptGoal: within 10 blocks, stops 2.5 away). */
export class TemptGoal extends Goal {
  readonly flags = MOVE | LOOK;
  protected player: MobPlayer | null = null;
  private calmDown = 0;
  constructor(m: Mob, env: MobEnv, private speed: number, private items: readonly string[]) { super(m, env); }
  private find(): MobPlayer | null {
    let best: MobPlayer | null = null, bestD = 100;
    for (const p of this.env.players()) {
      if (!p.held || !this.items.includes(p.held)) continue;
      const d = (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }
  canUse(): boolean {
    if (this.items.length === 0) return false;
    if (this.calmDown > 0) { this.calmDown--; return false; }
    this.player = this.find();
    return this.player !== null;
  }
  canContinue(): boolean {
    const p = this.player ? this.env.player(this.player.id) : null;
    if (!p || !p.held || !this.items.includes(p.held)) return false;
    this.player = p;
    return (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 < 100;
  }
  stop(): void {
    this.player = null;
    this.m.stopNavigation();
    this.calmDown = 100;
  }
  tick(): void {
    const p = this.player!;
    this.m.lookAt(p.x, p.eyeY, p.z, 30 * Math.PI / 180, 40 * Math.PI / 180);
    if ((p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 < 6.25) this.m.stopNavigation();
    else if (this.m.age % 10 === 0 || !this.m.navigating) this.m.navigateTo(this.env.world, p.x, p.y, p.z, this.speed);
  }
}

/**
 * Seek out a partner in love and have young (vanilla BreedGoal): the
 * nearest animal of the same kind in love within 8 blocks; walk up to it,
 * and after 3 seconds close together (within 3 blocks) a baby is born.
 */
export class BreedGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private partner: Mob | null = null;
  private loveTime = 0;
  constructor(m: Mob, env: MobEnv, private speed: number, private reach = 8) { super(m, env); }
  private find(): Mob | null {
    let best: Mob | null = null, bestD = Infinity;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, this.reach, 8, this.reach)) {
      if (!this.env.canMate(this.m, o)) continue;
      const d = (o.x - this.m.x) ** 2 + (o.y - this.m.y) ** 2 + (o.z - this.m.z) ** 2;
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }
  canUse(): boolean {
    if (this.m.inLove <= 0) return false;
    this.partner = this.find();
    return this.partner !== null;
  }
  canContinue(): boolean {
    const p = this.partner;
    // A panicking partner (hurt or burning) breaks it off (vanilla partner.isPanicking()).
    return !!p && p.alive && p.inLove > 0 && this.loveTime < 60 && p.lastHurtBy === null && p.fire <= 0;
  }
  stop(): void {
    this.partner = null;
    this.loveTime = 0;
  }
  tick(): void {
    const p = this.partner!;
    this.m.lookAt(p.x, p.eyeY, p.z, 10 * Math.PI / 180, 40 * Math.PI / 180);
    if (this.m.age % 10 === 0 || !this.m.navigating) this.m.navigateTo(this.env.world, p.x, p.y, p.z, this.speed);
    this.loveTime++;
    if (this.loveTime >= 60 && (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 < Math.max(9, (this.m.width + 1) ** 2)) this.env.breed(this.m, p);
  }
}

/**
 * A baby keeps near a grown-up of its kind (vanilla FollowParentGoal): the
 * nearest adult within 8 blocks (4 up or down); it walks over when more than
 * 3 blocks away and gives up beyond 16.
 */
export class FollowParentGoal extends Goal {
  readonly flags = MOVE;
  private parent: Mob | null = null;
  private recalc = 0;
  constructor(m: Mob, env: MobEnv, private speed: number) { super(m, env); }
  canUse(): boolean {
    if (!this.m.baby) return false;
    let best: Mob | null = null, bestD = Infinity;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, 8, 4, 8)) {
      // (A mule foal keeps to its horse or donkey parent: vanilla AbstractHorse.followMommy.)
      if (o === this.m || (o.type !== this.m.type && !(o.steed && this.m.steed && familyOf(o.type) === familyOf(this.m.type))) || o.baby || !o.alive) continue;
      const d = (o.x - this.m.x) ** 2 + (o.y - this.m.y) ** 2 + (o.z - this.m.z) ** 2;
      if (d < bestD) { bestD = d; best = o; }
    }
    if (!best || bestD < 9) return false;
    this.parent = best;
    return true;
  }
  canContinue(): boolean {
    const p = this.parent;
    if (!this.m.baby || !p || !p.alive) return false;
    const d = (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2;
    return d >= 9 && d <= 256;
  }
  start(): void { this.recalc = 0; }
  stop(): void { this.parent = null; this.m.stopNavigation(); }
  tick(): void {
    if (--this.recalc > 0) return;
    this.recalc = 10;
    const p = this.parent!;
    this.m.navigateTo(this.env.world, p.x, p.y, p.z, this.speed);
  }
}

/** Wander to a random nearby spot now and then (vanilla WaterAvoidingRandomStrollGoal, 1 in 120 ticks). */
export class StrollGoal extends Goal {
  readonly flags = MOVE;
  private target: { x: number; y: number; z: number } | null = null;
  constructor(m: Mob, env: MobEnv, private speed: number, private interval = 120) { super(m, env); }
  canUse(): boolean {
    // Mobs far from every player stay put (vanilla: noActionTime >= 100, counted from 32 blocks away, stops random strolling).
    // Animals do so only where nobody can make them out.
    if (this.m.noActionTime >= 100 && (this.m.def.category === 'monster' || this.m.far)) return false;
    if (Math.floor(this.env.rand() * this.interval) !== 0) return false;
    const monster = this.m.def.category === 'monster', wild = this.m.def.wild && !!this.env.biomeAt;
    // Animals prefer grass; monsters prefer the dark (vanilla getWalkTargetValue).
    const value = (x: number, y: number, z: number) => {
      // (And wild ones the land that is theirs.)
      const away = wild && !atHome(this.m.type, this.env.biomeAt!(x, z)) ? 20 : 0;
      if (!monster && IS_GRASS[this.env.world.getBlockOr(x, y - 1, z, AIR)]) return 10 - away;
      const b = this.env.brightness(x, y, z);
      return monster ? 0.5 - b : b - 0.5 - away;
    };
    this.target = randomWalkTarget(this.env.world, this.m, () => this.env.rand(), 10, 7, value, true);
    // Out of it they do not stroll.
    if (wild && this.target && !atHome(this.m.type, this.env.biomeAt!(this.target.x, this.target.z)) && atHome(this.m.type, this.env.biomeAt!(Math.floor(this.m.x), Math.floor(this.m.z)))) this.target = null;
    return this.target !== null;
  }
  start(): void {
    const t = this.target!;
    this.m.navigateTo(this.env.world, t.x, t.y, t.z, this.speed);
  }
  canContinue(): boolean {
    return this.m.navigating;
  }
  stop(): void {
    this.m.stopNavigation();
  }
}

/** Look at a nearby player for a few seconds (vanilla LookAtPlayerGoal: 2% chance, 40-80 ticks). */
export class LookAtPlayerGoal extends Goal {
  readonly flags = LOOK;
  private player: MobPlayer | null = null;
  private time = 0;
  constructor(m: Mob, env: MobEnv, private range: number, private chance = 0.02) { super(m, env); }
  canUse(): boolean {
    if (this.env.rand() >= this.chance) return false;
    let best: MobPlayer | null = null, bestD = this.range * this.range;
    for (const p of this.env.players()) {
      const d = (p.x - this.m.x) ** 2 + (p.eyeY - this.m.eyeY) ** 2 + (p.z - this.m.z) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    this.player = best;
    return best !== null;
  }
  canContinue(): boolean {
    const p = this.player ? this.env.player(this.player.id) : null;
    if (!p || this.time <= 0) return false;
    this.player = p;
    return (p.x - this.m.x) ** 2 + (p.z - this.m.z) ** 2 <= this.range * this.range;
  }
  start(): void {
    this.time = 40 + Math.floor(this.env.rand() * 40);
  }
  tick(): void {
    const p = this.player!;
    this.m.lookAt(p.x, p.eyeY, p.z);
    this.time--;
  }
}

/** Glance around at random (vanilla RandomLookAroundGoal: 2% chance, 20-40 ticks). */
export class RandomLookAroundGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private dx = 0;
  private dz = 0;
  private time = 0;
  canUse(): boolean {
    return this.env.rand() < 0.02;
  }
  canContinue(): boolean {
    return this.time >= 0;
  }
  start(): void {
    const a = Math.PI * 2 * this.env.rand();
    this.dx = Math.cos(a); this.dz = Math.sin(a);
    this.time = 20 + Math.floor(this.env.rand() * 20);
  }
  tick(): void {
    this.time--;
    this.m.lookAt(this.m.x + this.dx, this.m.eyeY, this.m.z + this.dz);
  }
}

/**
 * Sheep graze (vanilla EatBlockGoal): now and then (1 in 1000 ticks) a sheep
 * standing on grass lowers its head for 2 seconds, then eats the short grass
 * at its feet or turns the grass block below into dirt, and its wool grows
 * back.
 */
export class EatGrassGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  private time = 0;
  canUse(): boolean {
    if (Math.floor(this.env.rand() * 1000) !== 0) return false;
    const x = Math.floor(this.m.x), y = Math.floor(this.m.y), z = Math.floor(this.m.z);
    const w = this.env.world;
    return w.getBlockOr(x, y, z, AIR) === SHORT_GRASS || IS_GRASS[w.getBlockOr(x, y - 1, z, AIR)] === 1;
  }
  start(): void {
    this.time = 40;
    this.m.eatTime = 40;
    this.m.stopNavigation();
    this.env.event(this.m, 'eatGrass');
  }
  stop(): void {
    this.time = 0;
  }
  canContinue(): boolean {
    return this.time > 0;
  }
  tick(): void {
    this.time = Math.max(0, this.time - 1);
    if (this.time !== 4) return;
    this.m.eats(0.25);
    const x = Math.floor(this.m.x), y = Math.floor(this.m.y), z = Math.floor(this.m.z);
    const w = this.env.world;
    if (w.getBlockOr(x, y, z, AIR) === SHORT_GRASS) {
      if (this.env.griefing) { this.env.blockBroken(x, y, z, SHORT_GRASS); w.setBlock(x, y, z, AIR); }
      this.m.sheared = false;
    } else if (IS_GRASS[w.getBlockOr(x, y - 1, z, AIR)]) {
      if (this.env.griefing) { this.env.blockBroken(x, y - 1, z, w.getBlockOr(x, y - 1, z, AIR)); w.setBlock(x, y - 1, z, DIRT); }
      this.m.sheared = false;
    }
  }
}

/**
 * Keep away from something (vanilla AvoidEntityGoal): when one is within
 * `range` and in sight, run to a spot farther from it, at `sprint` speed
 * while it is within 7 blocks, else at `walk`.
 */
export class AvoidEntityGoal extends Goal {
  readonly flags = MOVE;
  private threat: MobPlayer | null = null;
  private away: { x: number; y: number; z: number } | null = null;
  constructor(m: Mob, env: MobEnv, private find: () => Iterable<MobPlayer>, private range: number, private walk: number, private sprint: number) {
    super(m, env);
  }
  canUse(): boolean {
    let best: MobPlayer | null = null, bestD = this.range * this.range;
    for (const t of this.find()) {
      const d = (t.x - this.m.x) ** 2 + (t.y - this.m.y) ** 2 + (t.z - this.m.z) ** 2;
      // Someone sneaking goes unnoticed a little longer (vanilla getVisibilityPercent 0.8).
      if (d >= bestD || d >= (this.range * (t.visible ?? 1)) ** 2 || !this.env.canSee(this.m, t.x, t.eyeY, t.z)) continue;
      best = t; bestD = d;
    }
    if (!best) return false;
    const away = randomWalkTarget(this.env.world, this.m, () => this.env.rand(), 16, 7,
      (x, y, z) => (x + 0.5 - best!.x) ** 2 + (y - best!.y) ** 2 + (z + 0.5 - best!.z) ** 2, true);
    if (!away || (away.x + 0.5 - best.x) ** 2 + (away.z + 0.5 - best.z) ** 2 < bestD) return false;
    this.threat = best;
    this.away = away;
    return true;
  }
  start(): void {
    const a = this.away!;
    this.m.navigateTo(this.env.world, a.x, a.y, a.z, this.walk);
  }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.threat = null; this.m.stopNavigation(); }
  tick(): void {
    const t = this.threat ? this.env.player(this.threat.id) : null;
    if (!t) return;
    const near = (t.x - this.m.x) ** 2 + (t.y - this.m.y) ** 2 + (t.z - this.m.z) ** 2 < 49;
    this.m.pathSpeed = near ? this.sprint : this.walk;
  }
}

/**
 * Walk to the nearest block of some kind and stand on it (vanilla
 * MoveToBlockGoal): one search every 10-20 seconds, `range` blocks out and
 * one up or down; gives up after a minute.
 */
export abstract class MoveToBlockGoal extends Goal {
  readonly flags: number = MOVE | JUMP;
  protected pos: { x: number; y: number; z: number } | null = null;
  protected reached = false;
  private wait = 0;
  private tries = 0;
  /** How close counts as there, to the middle of the cell above the block. */
  protected accepted = 1;
  protected recalcEvery = 40;
  constructor(m: Mob, env: MobEnv, private speed: number, private range: number, private vertical = 1) { super(m, env); }
  protected abstract valid(x: number, y: number, z: number): boolean;
  /** Ticks until the next search (vanilla nextStartTick). */
  protected nextStart(): number { return 200 + Math.floor(this.env.rand() * 200); }
  protected retryIn(ticks: number): void { this.wait = ticks; }
  canUse(): boolean {
    if (this.wait > 0) { this.wait--; return false; }
    this.wait = this.nextStart();
    return this.find();
  }
  canContinue(): boolean {
    const p = this.pos!;
    return this.tries >= -1200 && this.tries <= 1200 && this.valid(p.x, p.y, p.z);
  }
  start(): void { this.tries = 0; this.reached = false; this.go(); }
  stop(): void { this.m.stopNavigation(); }
  tick(): void {
    const p = this.pos!;
    const d2 = (p.x + 0.5 - this.m.x) ** 2 + (p.y + 1.5 - this.m.y) ** 2 + (p.z + 0.5 - this.m.z) ** 2;
    this.reached = d2 < this.accepted * this.accepted;
    if (this.reached) { this.tries--; return; }
    if (++this.tries % this.recalcEvery === 0) this.go();
  }
  private go(): void {
    const p = this.pos!;
    this.m.navigateTo(this.env.world, p.x + 0.5, p.y + 1, p.z + 0.5, this.speed);
  }
  private find(): boolean {
    const x0 = Math.floor(this.m.x), y0 = Math.floor(this.m.y), z0 = Math.floor(this.m.z);
    for (let k = 0; k <= this.vertical; k = k > 0 ? -k : 1 - k) {
      for (let r = 0; r < this.range; r++) for (let dx = -r; dx <= r; dx++) {
        // Only the ring at distance r: whole columns at its ends, two cells in between.
        for (let dz = -r; dz <= r; dz += Math.abs(dx) === r || r === 0 ? 1 : 2 * r) {
          if (!this.valid(x0 + dx, y0 + k - 1, z0 + dz)) continue;
          this.pos = { x: x0 + dx, y: y0 + k - 1, z: z0 + dz };
          return true;
        }
      }
    }
    return false;
  }
}

/** Face along (dx, dz) at once (used when a goal wants an immediate turn). */
export function faceTowards(m: Mob, x: number, z: number): void {
  m.yaw = yawTowards(x - m.x, z - m.z);
}

type Registrar = (m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector) => void;
/** Goal tables of mobs with files of their own (tamable.ts), which register themselves here. */
const REGISTRARS = new Map<string, Registrar>();
export function setMobGoals(type: string, fn: Registrar): void { REGISTRARS.set(type, fn); }

/** The goals each mob type runs, with vanilla priorities and speeds. */
export function registerGoals(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector): void {
  const d = m.def;
  const own = REGISTRARS.get(m.type);
  if (own) { own(m, env, goals, targets); return; }
  switch (m.type) {
    case 'pig':
    case 'cow': case 'mooshroom':
    case 'chicken':
    case 'sheep': {
      goals.add(0, new FloatGoal(m, env));
      goals.add(1, new PanicGoal(m, env, d.panicSpeed));
      goals.add(2, new BreedGoal(m, env, 1));
      goals.add(3, new TemptGoal(m, env, d.temptSpeed, d.tempt));
      // vanilla: cows follow their parent a little faster (1.25) than pigs, sheep and chickens (1.1).
      goals.add(4, new FollowParentGoal(m, env, m.type === 'cow' || m.type === 'mooshroom' ? 1.25 : 1.1));
      if (m.type === 'sheep') goals.add(5, new EatGrassGoal(m, env));
      goals.add(6, new StrollGoal(m, env, 1));
      goals.add(7, new LookAtPlayerGoal(m, env, 6));
      goals.add(8, new RandomLookAroundGoal(m, env));
      break;
    }
    default:
      registerMonsterGoals(m, env, goals, targets);
  }
}

/** Filled in by monsters.ts (kept apart so animals do not depend on combat AI). */
export let registerMonsterGoals: (m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector) => void = (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(7, new StrollGoal(m, env, 1));
  goals.add(8, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
};

export function setMonsterGoals(fn: typeof registerMonsterGoals): void {
  registerMonsterGoals = fn;
}
