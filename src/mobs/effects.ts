import type { EffectId } from '../inventory/items';
import { INSTANT_DAMAGE, INSTANT_HEALTH, POTIONS, type PotionEffect, type PotionId } from '../inventory/potions';

/**
 * Status effects as mobs carry them (vanilla MobEffects): their particle
 * colours, and the attribute changes they make. Players use the same ids.
 */
export interface EffectInstance {
  /** Ticks left, or -1 for an effect that never runs out (spawned spiders). */
  duration: number;
  /** Level - 1. */
  amplifier: number;
  /** A weaker one that lasts longer, waiting for this one to run out (vanilla hiddenEffect). */
  hidden?: EffectInstance;
}

const outlasts = (a: number, b: number): boolean => (a < 0 ? b >= 0 : b >= 0 && a > b);

/**
 * One more helping of an effect already there (vanilla
 * MobEffectInstance.update): a stronger one takes over, and what it leaves
 * of a longer, weaker one comes back after it; one just as strong only
 * makes it last longer; a weaker one that lasts longer waits its turn.
 * Says whether anything about the effect in force changed.
 */
export function mergeEffect(cur: EffectInstance, more: EffectInstance): boolean {
  if (more.amplifier > cur.amplifier) {
    if (outlasts(cur.duration, more.duration)) cur.hidden = { ...cur };
    cur.amplifier = more.amplifier; cur.duration = more.duration;
    return true;
  }
  if (!outlasts(more.duration, cur.duration)) return false;
  if (more.amplifier === cur.amplifier) { cur.duration = more.duration; return true; }
  if (cur.hidden) mergeEffect(cur.hidden, more); else cur.hidden = { duration: more.duration, amplifier: more.amplifier };
  return false;
}

/** A tick goes by: 'over' when the effect runs out, 'back' when the weaker one behind it takes its place. */
export function passTick(e: EffectInstance): 'over' | 'back' | null {
  for (let h = e.hidden; h; h = h.hidden) if (h.duration > 0) h.duration--;
  if (e.duration < 0 || --e.duration > 0) return null;
  const h = e.hidden;
  if (!h || h.duration === 0) return 'over';
  e.duration = h.duration; e.amplifier = h.amplifier; e.hidden = h.hidden;
  return 'back';
}

/** An effect as saved, with whatever waits behind it. */
export interface SavedEffect { id: EffectId; duration: number; amplifier: number; hidden?: EffectInstance }
export const saveEffects = (effects: Iterable<[EffectId, EffectInstance]>): SavedEffect[] => [...effects].map(([id, e]) => ({ id, ...e }));
/** Saved effects that make sense, back as they were. */
export function* loadEffects(saved: unknown): Generator<[EffectId, EffectInstance]> {
  const read = (e: Partial<EffectInstance> | null | undefined, depth: number): EffectInstance | null => {
    if (!e || typeof e.duration !== 'number' || !Number.isFinite(e.duration) || Math.floor(e.duration) === 0) return null;
    const hidden = depth < 8 ? read(e.hidden, depth + 1) : null;
    return { duration: Math.max(-1, Math.min(1e6, Math.floor(e.duration))), amplifier: Math.max(0, Math.min(255, Math.floor(Number(e.amplifier)) || 0)), ...(hidden ? { hidden } : {}) };
  };
  for (const s of Array.isArray(saved) ? (saved as (Partial<SavedEffect> | null)[]) : []) {
    const e = EFFECT_IDS.includes(s?.id as EffectId) ? read(s, 0) : null;
    if (e) yield [s!.id!, e];
  }
}

/** Vanilla effect colours (the swirl particles). */
export const EFFECT_COLOURS: Record<EffectId, number> = {
  speed: 0x33ebff,
  slowness: 0x8bafe0,
  strength: 0xffc700,
  weakness: 0x484d48,
  regeneration: 0xcd5cab,
  poison: 0x87a363,
  invisibility: 0xf6f6f6,
  hunger: 0x587653,
  absorption: 0x2552a5,
  nausea: 0x551d4a,
  dolphins_grace: 0x88a3be,
  water_breathing: 0x98dac0,
  fire_resistance: 0xff9900,
  haste: 0xd9c043,
  jump_boost: 0xfdff84,
  resistance: 0x9146f0,
  blindness: 0x1f1f23,
  night_vision: 0xc2ff66,
  wither: 0x736156,
  health_boost: 0xf87d23,
  saturation: 0xf82423,
  slow_falling: 0xf3cfb9,
  luck: 0x59c106,
  unluck: 0xc0a44d,
  glowing: 0x94a061,
  mining_fatigue: 0x4a4217,
  darkness: 0x292721,
  bad_omen: 0x0b6138,
  trial_omen: 0x16a6a6,
  wind_charged: 0xbdc9ff,
  levitation: 0xceffff,
  breath_of_the_nautilus: 0x00ffee,
  infested: 0x8c9b8c,
  oozing: 0x99ffa3,
  weaving: 0x78695a,
  freezing: 0x9fd8f2,
};

/** What each is called, and whether it does harm: those sit in a row of their own (vanilla MobEffectCategory). */
export const EFFECTS: Record<EffectId, { name: string; bad?: boolean }> = {
  speed: { name: 'Speed' },
  slowness: { name: 'Slowness', bad: true },
  haste: { name: 'Haste' },
  strength: { name: 'Strength' },
  jump_boost: { name: 'Jump Boost' },
  nausea: { name: 'Nausea', bad: true },
  regeneration: { name: 'Regeneration' },
  resistance: { name: 'Resistance' },
  fire_resistance: { name: 'Fire Resistance' },
  water_breathing: { name: 'Water Breathing' },
  invisibility: { name: 'Invisibility' },
  blindness: { name: 'Blindness', bad: true },
  night_vision: { name: 'Night Vision' },
  hunger: { name: 'Hunger', bad: true },
  weakness: { name: 'Weakness', bad: true },
  poison: { name: 'Poison', bad: true },
  wither: { name: 'Wither', bad: true },
  health_boost: { name: 'Health Boost' },
  absorption: { name: 'Absorption' },
  saturation: { name: 'Saturation' },
  slow_falling: { name: 'Slow Falling' },
  luck: { name: 'Luck' },
  unluck: { name: 'Bad Luck', bad: true },
  dolphins_grace: { name: "Dolphin's Grace" },
  glowing: { name: 'Glowing' },
  mining_fatigue: { name: 'Mining Fatigue', bad: true },
  darkness: { name: 'Darkness', bad: true },
  bad_omen: { name: 'Bad Omen' },
  trial_omen: { name: 'Trial Omen' },
  wind_charged: { name: 'Wind Charged', bad: true },
  levitation: { name: 'Levitation', bad: true },
  breath_of_the_nautilus: { name: 'Breath of the Nautilus' },
  infested: { name: 'Infested', bad: true },
  oozing: { name: 'Oozing', bad: true },
  weaving: { name: 'Weaving', bad: true },
  freezing: { name: 'Freezing', bad: true },
};

export const EFFECT_IDS = Object.keys(EFFECTS) as EffectId[];

const ROMAN = ['', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
/** "Speed II" (vanilla: levels past ten go unsaid). */
export const effectName = (id: PotionEffect['id'], amplifier: number): string => {
  const name = id === 'instant_health' ? 'Instant Health' : id === 'instant_damage' ? 'Instant Damage' : EFFECTS[id].name;
  return ROMAN[amplifier] ? `${name} ${ROMAN[amplifier]}` : name;
};
/** Ticks as m:ss, or h:mm:ss (vanilla StringUtil.formatTickDuration); an effect without end shows none. */
export function clock(ticks: number): string {
  if (ticks < 0) return '\u221e';
  const s = Math.floor(ticks / 20), two = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

/** Colour of a potion: the mix of its effects' (vanilla PotionContents.getColor); water is blue. */
export function potionColour(id: PotionId): number {
  let r = 0, g = 0, b = 0, n = 0;
  for (const e of POTIONS[id].effects) {
    const c = e.id === 'instant_health' ? 0xf82423 : e.id === 'instant_damage' ? 0xa9656a : EFFECT_COLOURS[e.id], w = e.amplifier + 1;
    r += ((c >> 16) & 255) * w; g += ((c >> 8) & 255) * w; b += (c & 255) * w; n += w;
  }
  return n ? (Math.floor(r / n) << 16) | (Math.floor(g / n) << 8) | Math.floor(b / n) : 0x385dc6;
}

/** Health a potion gives or takes at once, at `k` of its strength (vanilla HealOrHarmMobEffect). */
export const instantAmount = (e: PotionEffect, k = 1): number => Math.floor(k * ((e.id === 'instant_health' ? INSTANT_HEALTH : INSTANT_DAMAGE) << Math.min(e.amplifier, 20)) + 0.5);
/** What of a hit gets past Resistance: a fifth less for each level (vanilla getDamageAfterMagicAbsorb). */
export const resisted = (amount: number, e: EffectInstance | undefined): number => (e ? Math.max(0, amount * (25 - 5 * (e.amplifier + 1)) / 25) : amount);
/** Damage Resistance does nothing about (vanilla #bypasses_effects and #bypasses_resistance). */
export const PAST_RESISTANCE: ReadonlySet<string> = new Set(['starve', 'outOfWorld']);
/** Fall speed gained each tick, which Slow Falling makes a feather's (vanilla getEffectiveGravity). */
export const gravityOf = (gravity: number, slowFalling: boolean, vy: number): number => (slowFalling && vy <= 0 ? Math.min(gravity, 0.01) : gravity);
/** What a tick in the air makes of a speed upwards, before its drag: gravity, or `lift` levels of Levitation in place of it (vanilla travelInAir). */
export const fallBy = (vy: number, gravity: number, slowFalling: boolean, lift: number): number => (lift > 0 ? vy + (0.05 * lift - vy) * 0.2 : vy - gravityOf(gravity, slowFalling, vy));

/** Fire and lava, which fire resistance keeps out (vanilla #is_fire). */
export const FIRE_CAUSES: ReadonlySet<string> = new Set(['inFire', 'onFire', 'lava', 'hotFloor', 'campfire', 'fireball', 'sulfurCubeHot']);

/** Undead mobs ignore these (vanilla LivingEntity.canBeAffected for the undead). */
export const UNDEAD_IMMUNE: ReadonlySet<EffectId> = new Set(['poison', 'regeneration']);

/**
 * The swirl colour of a set of effects (vanilla PotionContents.getColor):
 * each effect's colour weighted by its level. Null with no effects.
 */
export function effectColour(effects: Iterable<[EffectId, EffectInstance]>): number | null {
  let r = 0, g = 0, b = 0, n = 0;
  for (const [id, e] of effects) {
    const c = EFFECT_COLOURS[id], w = e.amplifier + 1;
    r += ((c >> 16) & 255) * w; g += ((c >> 8) & 255) * w; b += (c & 255) * w; n += w;
  }
  if (n === 0) return null;
  return (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
}

/** Movement speed multiplier from speed and slowness (vanilla attribute modifiers, multiply total). */
export function speedMultiplier(get: (id: EffectId) => EffectInstance | undefined): number {
  const s = get('speed'), sl = get('slowness');
  let f = 1;
  if (s) f *= 1 + 0.2 * (s.amplifier + 1);
  if (sl) f *= Math.max(0, 1 - 0.15 * (sl.amplifier + 1));
  return f;
}

/** Attack damage added by strength and taken by weakness (vanilla: +3 and -4 per level). */
export function attackBonus(get: (id: EffectId) => EffectInstance | undefined): number {
  const s = get('strength'), w = get('weakness');
  return (s ? 3 * (s.amplifier + 1) : 0) - (w ? 4 * (w.amplifier + 1) : 0);
}

/** Does an effect act this tick (vanilla MobEffect.shouldApplyEffectTickThisTick)? */
export function effectTicks(id: EffectId, duration: number, amplifier: number): boolean {
  if (id === 'poison') { const k = 25 >> amplifier; return k <= 0 || duration % k === 0; }
  if (id === 'wither') { const k = 40 >> amplifier; return k <= 0 || duration % k === 0; }
  if (id === 'regeneration') { const k = 50 >> amplifier; return k <= 0 || duration % k === 0; }
  return false;
}
