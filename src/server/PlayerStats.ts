import type { DamageCause, Difficulty, StatsSnapshot } from '../game/protocol';
import { addPoints, MAX_LEVEL, type XpState } from '../player/xp';
import type { EffectId } from '../inventory/items';
import { FIRE_CAUSES, effectTicks, loadEffects, mergeEffect, passTick, saveEffects, speedMultiplier, type EffectInstance, type SavedEffect } from '../mobs/effects';

export type { Difficulty };

export const MAX_HEALTH = 20;
export const MAX_FOOD = 20;
export const MAX_AIR = 300;
/** Food level at or below which the player can no longer sprint (vanilla 6). */
export const SPRINT_FOOD_LEVEL = 6;
/** Ticks to eat a food item (vanilla 32). */
export const EAT_TICKS = 32;
/** Ticks in powder snow until somebody is frozen through (vanilla getTicksRequiredToFreeze). */
export const FREEZE_TICKS = 140;


/** Food exhaustion each damage type causes (vanilla damage_type JSON). */
const DAMAGE_EXHAUSTION: Record<DamageCause, number> = {
  sulfurCubeHot: 0.1, freeze: 0, genericKill: 0, fall: 0, fireball: 0.1, witherSkull: 0.1, lava: 0.1, lightning: 0.1, inFire: 0.1, onFire: 0, drown: 0, inWall: 0, cactus: 0.1, starve: 0, outOfWorld: 0, mob: 0.1, arrow: 0.1, trident: 0.1, magic: 0, generic: 0, cramming: 0, sweetBerryBush: 0.1, player: 0.1, thrown: 0.1, thorns: 0.1, explosion: 0.1, hotFloor: 0.1, campfire: 0.1, badRespawn: 0.1, fallingAnvil: 0.1, wither: 0, sonicBoom: 0, flyIntoWall: 0, fireworks: 0.1, fallingStalactite: 0.1, stalagmite: 0,
};
/** Damage that armor does not reduce (vanilla #bypasses_armor). */
export const BYPASSES_ARMOR: ReadonlySet<DamageCause> = new Set(['fall', 'onFire', 'inWall', 'drown', 'starve', 'outOfWorld', 'magic', 'generic', 'cramming', 'wither', 'genericKill', 'sonicBoom', 'flyIntoWall', 'stalagmite', 'freeze']);
/** Damage that hurts creative players too (vanilla #bypasses_invulnerability). */
const BYPASSES_CREATIVE: ReadonlySet<DamageCause> = new Set(['outOfWorld', 'genericKill']);

/** What the player is touching this tick, probed by the server from the world. */
export interface SurvivalEnv {
  /** Eyes inside water (drowning). */
  eyesInWater: boolean;
  /** Body touching water (puts out fire, resets falling). */
  inWater: boolean;
  inLava: boolean;
  /** Body overlapping a fire block. */
  inFire?: boolean;
  /** The fire is soul fire, which burns twice as hot. */
  soulFire?: boolean;
  /** Stood on magma, and not on tiptoe or in frosty boots. */
  hotFloor?: boolean;
  /** In a lit campfire: what it hurts (vanilla: 1, a soul campfire 2). */
  campfire?: number;
  /** Exposed to rain (puts out fire). */
  inRain: boolean;
  /** Head inside a suffocating block. */
  inWall: boolean;
  touchingCactus: boolean;
  /** Moved inside a sweet berry bush past its first stage this tick. */
  inThornyBush?: boolean;
  /** Feet in powder snow, without anything of leather on. */
  freezing?: boolean;
  /** A turtle shell on its head. */
  turtleShell?: boolean;
  /** Respiration let it keep its breath this tick. */
  spareAir?: boolean;
  /** Below the world (y < -64). */
  belowWorld: boolean;
}

export interface SavedStats {
  health: number;
  food: number;
  saturation: number;
  exhaustion: number;
  foodTimer: number;
  air: number;
  fire: number;
  frozen?: number;
  fallDistance: number;
  effects?: SavedEffect[];
  absorption?: number;
  xp?: XpState;
  /** What the enchanting table will offer next (vanilla XpSeed). */
  enchantSeed?: number;
  /** Ticks since they last lay in a bed (vanilla TIME_SINCE_REST). */
  rest?: number;
  /** What sculk has warned them of (vanilla WardenSpawnTracker). */
  warned?: { level: number; ago: number; wait: number };
}

/**
 * Health, hunger, air and fire of one player (vanilla LivingEntity, Player
 * and FoodData rules). Each player owns one; nothing here is global, so a
 * multiplayer server simply ticks every player's stats.
 */
export class PlayerStats {
  /** How many hearts they have of their own (lifesteal servers give and take them). */
  hearts = MAX_HEALTH / 2;
  health = MAX_HEALTH;
  /** Extra (yellow) health from golden apples, lost first and never healed (vanilla absorption amount). */
  absorption = 0;
  food = MAX_FOOD;
  saturation = 5;
  exhaustion = 0;
  /** FoodData.tickTimer: drives natural regeneration and starvation. */
  foodTimer = 0;
  air = MAX_AIR;
  /** Ticks in powder snow, up to frozen through. */
  frozen = 0;
  private coldTicks = 0;
  /** Remaining ticks on fire. */
  fire = 0;
  /** How long what lights the player burns, against the usual (Fire Protection: vanilla burning_time). */
  burning: (ticks: number) => number = (t) => t;
  /** Ticks of damage immunity left (vanilla invulnerableTime, 20 after a hit). */
  invulnerable = 0;
  /** The last damage taken: hits during the first half of immunity only deal the excess. */
  lastHurt = 0;
  fallDistance = 0;
  dead = false;
  /** Asked when a hit would kill: does something keep them alive (a totem in hand, a match's rule)? */
  saves: ((cause: DamageCause) => boolean) | null = null;
  /** What the last hit came to with armor and all taken off, however much health there was to take. */
  lastDealt = 0;
  /** Ticks since death (the death screen fades in). */
  deathTime = 0;
  /** The cause and fall height of the latest damage, for the death message. */
  lastCause: DamageCause = 'generic';
  lastFall = 0;
  /** Experience: levels to spend and the way to the next. */
  readonly xp: XpState = { level: 0, progress: 0, total: 0 };
  /** What the enchanting table offers this player until they enchant something (0: not rolled yet). */
  enchantSeed = 0;
  /** Ticks since they last lay in a bed. */
  rest = 0;
  /** Warnings of shriekers: how many, how long ago the last, and how long until the next can come. */
  warned = { level: 0, ago: 0, wait: 0 };
  /** Status effects in force, by id. */
  readonly effects = new Map<EffectId, EffectInstance>();
  /** Counts every effect that came, went or changed, so the client hears of it (it counts the ticks down itself). */
  effectsVersion = 0;
  /** Who dealt the latest mob damage (for "was slain by"). */
  lastAttacker = '';
  /** Ticks counted for Peaceful's natural healing and food regain. */
  private peacefulTicks = 0;
  /** Does health come back by itself (the rule natural_health_regeneration)? */
  mends = true;

  constructor(public difficulty: Difficulty = 'normal') {}

  get onFire(): boolean {
    return this.fire > 0;
  }

  /** Their hearts, and two more for each level of Health Boost. */
  get maxHealth(): number {
    const e = this.effects.get('health_boost');
    return Math.max(1, this.hearts) * 2 + (e ? 4 * (e.amplifier + 1) : 0);
  }

  get hurtable(): boolean {
    return this.health < this.maxHealth;
  }

  canSprint(creative: boolean): boolean {
    return creative || this.food > SPRINT_FOOD_LEVEL;
  }

  /** Can the player eat (vanilla: when not full, or always for some foods)? */
  canEat(creative: boolean, alwaysEdible = false): boolean {
    return alwaysEdible || creative || this.food < MAX_FOOD;
  }

  addExhaustion(amount: number, creative = false): void {
    if (creative || this.dead) return;
    this.exhaustion = Math.min(40, this.exhaustion + amount);
  }

  heal(amount: number): void {
    if (this.dead || amount <= 0) return;
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  eat(nutrition: number, saturationModifier: number): void {
    this.food = Math.min(MAX_FOOD, this.food + nutrition);
    this.saturation = Math.min(this.food, this.saturation + nutrition * saturationModifier * 2);
  }

  /** Give a status effect (see mergeEffect for one that is there already). */
  addEffect(id: EffectId, duration: number, amplifier = 0): boolean {
    if (this.dead || duration === 0) return false;
    const cur = this.effects.get(id), more = { duration, amplifier };
    if (cur && !mergeEffect(cur, more)) return false;
    if (!cur) this.effects.set(id, more);
    this.effectsVersion++;
    // vanilla AbsorptionMobEffect.onEffectStarted: two hearts a level.
    if (id === 'absorption') this.absorption = Math.max(this.absorption, 4 * (amplifier + 1));
    return true;
  }

  /** An effect ends, or all of them (milk). */
  removeEffect(id?: EffectId): void {
    if (id ? !this.effects.delete(id) : !this.effects.size) return;
    if (!id) this.effects.clear();
    this.effectsEnded();
  }

  /** What an effect gave goes with it: the hearts of Health Boost and Absorption. */
  private effectsEnded(): void {
    this.effectsVersion++;
    this.health = Math.min(this.health, this.maxHealth);
    if (!this.effects.has('absorption')) this.absorption = 0;
  }

  /** Vanilla difficulty scaling of damage from mobs (Player.hurt: scalesWithDifficulty). */
  scaleMobDamage(amount: number): number {
    switch (this.difficulty) {
      case 'peaceful': return 0;
      case 'easy': return Math.min(amount / 2 + 1, amount);
      case 'hard': return amount * 1.5;
      default: return amount;
    }
  }

  /** Light the player for at least `ticks` (vanilla setSecondsOnFire keeps the longer). */
  ignite(ticks: number): void {
    ticks = this.burning(ticks);
    if (this.fire < ticks) this.fire = ticks;
  }

  /**
   * Apply damage (vanilla LivingEntity.hurt). Returns the health actually
   * lost, or 0 when immune. `absorb` turns the damage that gets through the
   * immunity frames into what reaches health (armor, vanilla actuallyHurt).
   */
  hurt(amount: number, cause: DamageCause, creative: boolean, absorb?: (dealt: number) => number): number {
    return amount <= 0 ? 0 : this.takeHit(amount, cause, creative, absorb).dealt;
  }

  /** Would this do nothing at all (vanilla isInvulnerableTo)? */
  immuneTo(cause: DamageCause, creative: boolean): boolean {
    return this.dead || (creative && !BYPASSES_CREATIVE.has(cause)) || (this.effects.has('fire_resistance') && FIRE_CAUSES.has(cause));
  }

  /**
   * hurt, telling also whether it was a hit of its own (`fresh`) or only the
   * excess over the one still being recovered from, which neither knocks back
   * nor starts the recovery anew. A hit a shield took comes here as 0.
   */
  takeHit(amount: number, cause: DamageCause, creative: boolean, absorb?: (dealt: number) => number): { dealt: number; fresh: boolean } {
    if (this.immuneTo(cause, creative)) return { dealt: 0, fresh: false };
    let dealt: number;
    const fresh = this.invulnerable <= 10;
    if (!fresh) {
      // Still recovering from the last hit: only a stronger hit deals its excess.
      if (amount <= this.lastHurt) return { dealt: 0, fresh };
      dealt = amount - this.lastHurt;
      this.lastHurt = amount;
    } else {
      dealt = amount;
      this.lastHurt = amount;
      this.invulnerable = 20;
    }
    if (dealt <= 0) return { dealt: 0, fresh };
    this.addExhaustion(DAMAGE_EXHAUSTION[cause], creative);
    if (absorb) dealt = absorb(dealt);
    // Absorption takes the hit first (vanilla Player.actuallyHurt).
    this.lastDealt = dealt;
    const soaked = Math.min(this.absorption, dealt);
    this.absorption -= soaked;
    const before = this.health;
    this.health = Math.max(0, this.health - (dealt - soaked));
    this.lastCause = cause;
    const took = before - this.health + soaked;
    if (this.health <= 0) { if (!BYPASSES_CREATIVE.has(cause) && this.saves?.(cause)) this.health = Math.max(this.health, 1); else this.dead = true; }
    return { dealt: took, fresh };
  }

  /**
   * Track falling from the player's reported movement (vanilla
   * Entity.checkFallDamage). Returns the fall damage to apply on landing.
   */
  updateFall(dy: number, onGround: boolean, env: { inWater: boolean; flying: boolean }, soft = 1): number {
    if (env.inWater || env.flying || this.effects.has('slow_falling') || this.effects.has('levitation')) { this.fallDistance = 0; return 0; }
    if (onGround) {
      const d = this.fallDistance;
      this.fallDistance = 0;
      this.lastFall = d;
      return Math.max(0, Math.ceil((d - 3 - (this.effects.has('jump_boost') ? this.effects.get('jump_boost')!.amplifier + 1 : 0)) * soft)); // vanilla: Jump Boost makes a block more of it safe a level
    }
    if (dy < 0) this.fallDistance -= dy;
    return 0;
  }

  /**
   * One server tick of everything that changes on its own: immunity, fire,
   * lava, drowning, suffocation, cactus, the void and the food timer.
   * `damage` applies (and reports) damage through the server.
   */
  tick(env: SurvivalEnv, creative: boolean, damage: (amount: number, cause: DamageCause) => void): void {
    if (this.dead) { this.deathTime++; return; }
    if (this.invulnerable > 0) this.invulnerable--;

    // Fire: water and rain put it out; otherwise 1 damage per second outside lava.
    if (env.inWater || env.inRain) this.fire = 0;
    if (this.fire > 0) {
      if (creative) this.fire = Math.max(0, this.fire - 4);
      else {
        if (this.fire % 20 === 0 && !env.inLava) damage(1, 'onFire');
        this.fire--;
      }
    }
    if (env.inFire) {
      // Vanilla BaseFireBlock.entityInside: set alight for 8 seconds and burn.
      if (!creative && !env.inWater) this.ignite(160);
      damage(env.soulFire ? 2 : 1, 'inFire');
    }
    if (env.inLava) {
      if (!creative) this.ignite(300);
      damage(4, 'lava');
      this.fallDistance *= 0.5;
    }

    // Air.
    // vanilla Player.turtleHelmetTick: a turtle shell stores 10 seconds of breath for the next dive.
    if (env.turtleShell && !env.eyesInWater) this.addEffect('water_breathing', 200, 0);
    if (env.eyesInWater && !creative && !this.effects.has('water_breathing')) {
      // (On a nautilus breath neither goes nor comes.)
      if (!env.spareAir && !this.effects.has('breath_of_the_nautilus')) this.air--;
      if (this.air <= -20) { this.air = 0; damage(2, 'drown'); }
    } else if (this.air < MAX_AIR && (!env.eyesInWater || !this.effects.has('breath_of_the_nautilus') || this.effects.has('water_breathing'))) {
      this.air = Math.min(MAX_AIR, this.air + 4);
    }

    this.tickEffects(creative, damage);
    // vanilla LivingEntity.aiStep: seven seconds to freeze through, and then half a heart every two seconds.
    this.frozen = env.freezing && !creative && this.fire <= 0 ? Math.min(FREEZE_TICKS, this.frozen + 1) : Math.max(0, this.frozen - 2);
    if (this.frozen < FREEZE_TICKS) this.coldTicks = 0; else if (++this.coldTicks % 40 === 0) damage(1, 'freeze');
    if (env.inWall) damage(1, 'inWall');
    if (env.touchingCactus) damage(1, 'cactus');
    if (env.hotFloor) damage(1, 'hotFloor');
    if (env.campfire) damage(env.campfire, 'campfire');
    if (env.inThornyBush) damage(1, 'sweetBerryBush');
    if (env.belowWorld) damage(4, 'outOfWorld');
    if (this.dead || creative) return;
    if (this.difficulty === 'peaceful' && this.mends) {
      // Vanilla Player.aiStep on Peaceful: heal 1 every second, regain food every half second.
      this.peacefulTicks++;
      if (this.peacefulTicks % 20 === 0) this.heal(1);
      if (this.peacefulTicks % 10 === 0 && this.food < MAX_FOOD) this.food++;
    }
    this.tickFood(damage);
  }

  /** Vanilla LivingEntity.tickEffects: hunger drains food, poison hurts down to half a heart, withering kills. */
  private tickEffects(creative: boolean, damage: (amount: number, cause: DamageCause) => void): void {
    for (const [id, e] of this.effects) {
      if (id === 'hunger') this.addExhaustion(0.005 * (e.amplifier + 1), creative);
      else if (id === 'saturation') this.eat(e.amplifier + 1, 1);
      else if (effectTicks(id, e.duration, e.amplifier)) {
        if (id === 'regeneration') this.heal(1);
        else if (id === 'wither') damage(1, 'wither');
        else if (id === 'poison' && this.health > 1) damage(1, 'magic');
      }
      if (this.dead) return;
      const now = passTick(e);
      if (now === 'over' || (id === 'absorption' && this.absorption <= 0)) this.removeEffect(id);
      else if (now === 'back') this.effectsEnded();
    }
  }

  /** Vanilla FoodData.tick. */
  private tickFood(damage: (amount: number, cause: DamageCause) => void): void {
    const peaceful = this.difficulty === 'peaceful';
    if (this.exhaustion > 4) {
      this.exhaustion -= 4;
      if (this.saturation > 0) this.saturation = Math.max(this.saturation - 1, 0);
      else if (!peaceful) this.food = Math.max(this.food - 1, 0);
    }
    if (this.mends && this.saturation > 0 && this.hurtable && this.food >= 20) {
      // Fast regeneration while saturated.
      if (++this.foodTimer >= 10) {
        const f = Math.min(this.saturation, 6);
        this.heal(f / 6);
        this.exhaustion = Math.min(40, this.exhaustion + f);
        this.foodTimer = 0;
      }
    } else if (this.mends && this.food >= 18 && this.hurtable) {
      if (++this.foodTimer >= 80) {
        this.heal(1);
        this.exhaustion = Math.min(40, this.exhaustion + 6);
        this.foodTimer = 0;
      }
    } else if (this.food <= 0) {
      if (++this.foodTimer >= 80) {
        const d = this.difficulty;
        if (this.health > 10 || d === 'hard' || (this.health > 1 && d === 'normal')) damage(1, 'starve');
        this.foodTimer = 0;
      }
    } else {
      this.foodTimer = 0;
    }
  }

  /** Gain experience; returns the levels gained. */
  gainXp(points: number): number { return this.dead ? 0 : addPoints(this.xp, points); }

  /** Back to full health and food after respawning (vanilla gives a fresh player). */
  reset(): void {
    this.food = MAX_FOOD;
    this.saturation = 5;
    this.exhaustion = 0;
    this.foodTimer = 0;
    this.air = MAX_AIR;
    this.fire = 0;
    this.frozen = 0;
    this.invulnerable = 0;
    this.lastHurt = 0;
    this.fallDistance = 0;
    this.dead = false;
    this.deathTime = 0;
    this.removeEffect();
    this.health = this.maxHealth;
    this.absorption = 0;
    this.xp.level = this.xp.progress = this.xp.total = 0;
  }

  snapshot(): StatsSnapshot {
    return {
      health: this.health, maxHealth: this.maxHealth, food: this.food, saturation: this.saturation,
      air: this.air, maxAir: MAX_AIR, onFire: this.onFire, dead: this.dead, effects: [...this.effects.keys()].sort(),
      active: [...this.effects].map(([id, e]) => ({ id, duration: e.duration, amplifier: e.amplifier })), effectsVersion: this.effectsVersion,
      level: this.xp.level, xp: this.xp.progress, speed: this.speedFactor(), ...(this.cold ? { cold: this.cold } : {}), ...(this.absorption > 0 ? { absorption: this.absorption } : {}),
    };
  }

  /** Vanilla movement speed modifiers. */
  speedFactor(): number { return speedMultiplier((id) => this.effects.get(id)) * (1 - 0.5 * this.cold); }
  /** How frozen it is, in tenths. */
  get cold(): number { return Math.floor(this.frozen * 10 / FREEZE_TICKS) / 10; }

  /** Something the client displays changed since `prev`? */
  static differs(a: StatsSnapshot, b: StatsSnapshot | null): boolean {
    return !b || a.health !== b.health || a.food !== b.food || a.saturation !== b.saturation || a.air !== b.air || a.onFire !== b.onFire || a.dead !== b.dead || a.effectsVersion !== b.effectsVersion || a.maxHealth !== b.maxHealth || a.speed !== b.speed || a.level !== b.level || a.xp !== b.xp || a.absorption !== b.absorption || a.cold !== b.cold;
  }

  save(): SavedStats {
    return {
      health: this.health, food: this.food, saturation: this.saturation, exhaustion: this.exhaustion,
      foodTimer: this.foodTimer, air: this.air, fire: this.fire, ...(this.frozen ? { frozen: this.frozen } : {}), fallDistance: this.fallDistance,
      effects: saveEffects(this.effects),
      ...(this.absorption > 0 ? { absorption: this.absorption } : {}),
      xp: { ...this.xp }, enchantSeed: this.enchantSeed, rest: this.rest, ...(this.warned.level ? { warned: { ...this.warned } } : {}),
    };
  }

  load(s: Partial<SavedStats> | undefined): void {
    if (!s) return;
    const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
    this.effects.clear();
    for (const [id, e] of loadEffects(s.effects)) this.effects.set(id, e);
    this.effectsVersion++;
    this.health = num(s.health, 0, this.maxHealth, MAX_HEALTH);
    this.food = Math.round(num(s.food, 0, MAX_FOOD, MAX_FOOD));
    this.saturation = num(s.saturation, 0, this.food, 5);
    this.exhaustion = num(s.exhaustion, 0, 40, 0);
    this.foodTimer = Math.round(num(s.foodTimer, 0, 80, 0));
    this.air = Math.round(num(s.air, -19, MAX_AIR, MAX_AIR));
    this.fire = Math.round(num(s.fire, 0, 32767, 0));
    this.frozen = Math.round(num(s.frozen, 0, FREEZE_TICKS, 0));
    this.fallDistance = num(s.fallDistance, 0, 1024, 0);
    this.absorption = this.effects.has('absorption') ? num(s.absorption, 0, 1024, 0) : 0;
    this.xp.level = Math.round(num(s.xp?.level, 0, MAX_LEVEL, 0));
    this.xp.progress = Math.min(num(s.xp?.progress, 0, 1, 0), 0.9999999);
    this.xp.total = Math.round(num(s.xp?.total, 0, 2147483647, 0));
    this.rest = Math.round(num(s.rest, 0, 2147483647, 0));
    this.enchantSeed = Math.round(num(s.enchantSeed, 0, 0xffffffff, 0));
    this.warned = { level: Math.round(num(s.warned?.level, 0, 4, 0)), ago: Math.round(num(s.warned?.ago, 0, 12000, 0)), wait: Math.round(num(s.warned?.wait, 0, 200, 0)) };
    // A save made on the death screen loads dead; the player respawns from there.
    this.dead = this.health <= 0;
  }
}

/** Vanilla-style death message for the last damage taken. */
export function deathMessage(name: string, cause: DamageCause, fall: number, attacker = '', foe = ''): string {
  // With someone after them, the other ways to die are told as part of the fight (vanilla death.attack.*.player).
  if (foe) {
    switch (cause) {
      case 'fall': return `${name} ${fall > 5 ? 'fell from a high place' : 'hit the ground too hard'} while trying to escape ${foe}`;
      case 'lava': return `${name} tried to swim in lava to escape ${foe}`;
      case 'inFire': return `${name} walked into fire while fighting ${foe}`;
      case 'hotFloor': return `${name} walked into the danger zone due to ${foe}`;
      case 'campfire': return `${name} walked into fire while fighting ${foe}`;
      case 'onFire': return `${name} was burned to a crisp while fighting ${foe}`;
      case 'drown': return `${name} drowned while trying to escape ${foe}`;
      case 'inWall': return `${name} suffocated in a wall while fighting ${foe}`;
      case 'magic': return `${name} was killed by magic while trying to escape ${foe}`;
      case 'wither': return `${name} withered away while fighting ${foe}`;
      case 'flyIntoWall': return `${name} experienced kinetic energy while trying to escape ${foe}`;
      default: break;
    }
  }
  switch (cause) {
    case 'player': return `${name} was slain by ${attacker || 'a player'}`;
    case 'mob': return `${name} was slain by ${attacker || 'a mob'}`;
    case 'arrow': return `${name} was shot by ${attacker || 'an arrow'}`;
    case 'trident': return `${name} was impaled by ${attacker || 'a trident'}`;
    case 'magic': return `${name} was killed by magic`;
    case 'fall': return fall > 5 ? `${name} fell from a high place` : `${name} hit the ground too hard`;
    case 'lava': return `${name} tried to swim in lava`;
    case 'lightning': return `${name} was struck by lightning`;
    case 'inFire': return `${name} went up in flames`;
    case 'onFire': return `${name} burned to death`;
    case 'drown': return `${name} drowned`;
    case 'inWall': return `${name} suffocated in a wall`;
    case 'cactus': return `${name} was pricked to death`;
    case 'sweetBerryBush': return `${name} was poked to death by a sweet berry bush`;
    case 'starve': return `${name} starved to death`;
    case 'outOfWorld': return `${name} fell out of the world`;
    case 'cramming': return `${name} was squished too much`;
    case 'thorns': return `${name} was killed while trying to hurt ${attacker || 'someone'}`;
    case 'sonicBoom': return `${name} was obliterated by a sonically-charged shriek`;
    case 'fallingStalactite': return `${name} was skewered by a falling stalactite`;
    case 'freeze': return `${name} froze to death`;
    case 'stalagmite': return `${name} was impaled on a stalagmite`;
    case 'fallingAnvil': return `${name} was squashed by a falling anvil`;
    case 'wither': return `${name} withered away`;
    case 'explosion': return attacker ? `${name} was blown up by ${attacker}` : `${name} blew up`;
    case 'sulfurCubeHot': return `${name} got too close to a hot sulfur cube`;
    case 'hotFloor': return `${name} discovered the floor was lava`;
    case 'campfire': return `${name} went up in flames`;
    case 'fireball': return `${name} was fireballed by ${attacker || 'a Ghast'}`;
    case 'witherSkull': return `${name} was shot by a skull from ${attacker || 'Wither'}`;
    case 'flyIntoWall': return `${name} experienced kinetic energy`;
    case 'fireworks': return attacker ? `${name} went off with a bang due to a firework fired by ${attacker}` : `${name} went off with a bang`;
    case 'genericKill': return `${name} was killed`;
    case 'badRespawn': return `${name} was killed by [Intentional Game Design]`;
    default: return `${name} died`;
  }
}
