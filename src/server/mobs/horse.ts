import { AIR, IS_GRASS } from '../../world/blocks';
import { getItem } from '../../inventory/items';
import type { ItemStack } from '../../inventory/Inventory';
import type { MountDef } from '../../mobs/defs';
import { LED_BY, HORSE_COLOURS, LLAMA_COLOURS, LLAMA_TEMPT, CAMEL_FOOD, HORSE_MARKINGS, HORSE_TEMPT, familyOf, horseCoat, type MobType } from '../../mobs/defs';
import {
  BreedGoal, FloatGoal, FollowParentGoal, Goal, LookAtPlayerGoal, MOVE, PanicGoal, RandomLookAroundGoal, StrollGoal, TemptGoal,
  setMobGoals, type GoalSelector, type MobEnv,
} from './goals';
import type { Mob, MountData, SavedMount } from './Mob';
import { rear, tickRear } from './stance';
export { rear } from './stance';
import { randomWalkTarget } from './pathfinding';

/**
 * Horses, donkeys, mules and skeleton horses (vanilla AbstractHorse and its
 * subclasses): each with its own strength, broken in by riding it until it
 * stops throwing you off, then saddled, armored or loaded. How a rider
 * steers one is in Mob.steer.
 */

/** Slots of a donkey's chest (vanilla: 5 columns of 3). */
export const CHEST_SLOTS = 15;
/** How much it can carry: a llama three slots per strength (vanilla getInventoryColumns). */
export const chestSlots = (m: { strength: number }) => (m.strength ? m.strength * 3 : CHEST_SLOTS);
/** May this go on its body: horse armor on a horse, a carpet on a llama? */
export const wearsOn = (d: MountDef, item: string): boolean => (d.armor === 'horse' ? !!getItem(item)?.horseArmor : d.armor === 'nautilus' ? !!getItem(item)?.nautilusArmor : d.armor === 'harness' ? item.endsWith('_harness') : d.armor === 'carpet' && item.endsWith('_carpet'));
/** Vanilla AbstractHorse.getMaxTemper. */
export const MAX_TEMPER = 100;

type Rand = () => number;
const int = (rand: Rand, n: number) => Math.floor(rand() * n);

/** Vanilla generateMaxHealth, generateJumpStrength and generateSpeed. */
const randomHealth = (r: Rand) => 15 + int(r, 8) + int(r, 9);
const randomJump = (r: Rand) => 0.4 + r() * 0.2 + r() * 0.2 + r() * 0.2;
const randomSpeed = (r: Rand) => (0.45 + r() * 0.3 + r() * 0.3 + r() * 0.3) * 0.25;
const RANGES = { health: [15, 30], jump: [0.4, 1], speed: [0.1125, 0.3375] } as const;

/** A new mount's own attributes (vanilla randomizeAttributes), without gear. */
export function newMount(type: MobType, rand: Rand): MountData {
  const base = { temper: 0, strength: 0, saddle: null, body: null, chest: null, version: 0 };
  switch (type) {
    case 'horse': return { ...base, health: randomHealth(rand), speed: randomSpeed(rand), jump: randomJump(rand) };
    case 'skeleton_horse': return { ...base, health: 15, speed: 0.2, jump: randomJump(rand) };
    case 'zombie_horse': return { ...base, health: 25, speed: 0.2, jump: randomJump(rand) };
    case 'camel': case 'camel_husk': return { ...base, health: 32, speed: 0.09, jump: 0.42 };
    case 'happy_ghast': return { ...base, health: 20, speed: 0.05, jump: 0 };
    case 'nautilus': return { ...base, health: 15, speed: 0.1, jump: 0 };
    case 'zombie_nautilus': return { ...base, health: 15, speed: 0.11, jump: 0 };
    case 'strider': return { ...base, health: 20, speed: 0.175, jump: 0 };
    case 'pig': return { ...base, health: 10, speed: 0.25, jump: 0 };
    // vanilla Llama.setRandomStrength: 1-3, or up to 5 one time in 25.
    case 'llama': case 'trader_llama': return { ...base, health: randomHealth(rand), speed: 0.175, jump: 0.5, strength: 1 + int(rand, rand() < 0.04 ? 5 : 3) };
    default: return { ...base, health: randomHealth(rand), speed: 0.175, jump: 0.5 };
  }
}

/**
 * One attribute of a foal (vanilla createOffspringAttribute): around its
 * parents' average, spread by how far apart they are and a little more, so
 * a foal can beat both; what falls outside the range folds back in.
 */
export function foalAttribute(a: number, b: number, [lo, hi]: readonly [number, number], rand: Rand): number {
  a = Math.max(lo, Math.min(hi, a)); b = Math.max(lo, Math.min(hi, b));
  const spread = Math.abs(a - b) + 0.3 * (hi - lo);
  const v = (a + b) / 2 + spread * ((rand() + rand() + rand()) / 3 - 0.5);
  return v > hi ? hi - (v - hi) : v < lo ? lo + (lo - v) : v;
}

export function randomHorseVariant(rand: Rand, colour?: string): string {
  return `${colour ?? HORSE_COLOURS[int(rand, HORSE_COLOURS.length)]}:${HORSE_MARKINGS[int(rand, HORSE_MARKINGS.length)]}`;
}

export const randomLlama = (rand: Rand): string => LLAMA_COLOURS[int(rand, LLAMA_COLOURS.length)];

/** Give a foal what it has from its parents (vanilla Horse.getBreedOffspring and setOffspringAttributes). */
export function inheritHorse(child: Mob, a: Mob, b: Mob, rand: Rand): void {
  const m = child.steed, p = a.steed, q = b.steed;
  if (!m || !p || !q || familyOf(child.type) === 'camel' || LED_BY[child.type] || child.type === 'happy_ghast' || familyOf(child.type) === 'nautilus') return;
  if (child.type === 'llama' || child.type === 'trader_llama') {
    // vanilla Llama.getBreedOffspring: as strong as either parent at best, and now and then a little stronger.
    m.strength = Math.min(5, int(rand, Math.max(p.strength, q.strength)) + 1 + (rand() < 0.03 ? 1 : 0));
    child.variant = rand() < 0.5 ? a.variant : b.variant;
  }
  m.health = foalAttribute(p.health, q.health, RANGES.health, rand);
  m.jump = foalAttribute(p.jump, q.jump, RANGES.jump, rand);
  m.speed = foalAttribute(p.speed, q.speed, RANGES.speed, rand);
  child.health = child.maxHealth;
  if (child.type !== 'horse') return;
  const [ca, ma] = horseCoat(a.variant), [cb, mb] = horseCoat(b.variant);
  const i = int(rand, 9), j = int(rand, 5);
  const c = i < 4 ? ca : i < 8 ? cb : HORSE_COLOURS[int(rand, HORSE_COLOURS.length)];
  child.variant = `${c}:${j < 2 ? ma : j < 4 ? mb : HORSE_MARKINGS[int(rand, HORSE_MARKINGS.length)]}`;
}

/** May these two have a foal (vanilla canMate and canParent: tamed, unridden and in full health; a horse and a donkey have a mule)? */
export function horsesMate(a: Mob, b: Mob): boolean {
  const fits = (m: Mob) => m.alive && !m.baby && m.broken && !m.isVehicle && !m.vehicle && m.inLove > 0 && m.health >= m.maxHealth && m.type !== 'mule' && !m.def.undead;
  const kin = a.type === b.type || (familyOf(a.type) === 'horse' && familyOf(b.type) === 'horse');
  return a !== b && kin && fits(a) && fits(b);
}

/** Restore a saved mount, item by item. */
export function loadMount(type: MobType, s: SavedMount | undefined, rand: Rand, stack: (s: unknown) => ItemStack | null): MountData {
  const m = newMount(type, rand);
  if (!s || typeof s !== 'object') return m;
  const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  m.temper = Math.round(num(s.temper, 0, 0, MAX_TEMPER));
  if (m.strength) m.strength = Math.round(num(s.strength, m.strength, 1, 5));
  m.health = num(s.health, m.health, 1, 100);
  m.speed = num(s.speed, m.speed, 0.05, 0.5);
  m.jump = num(s.jump, m.jump, 0.1, 2);
  m.saddle = stack(s.saddle);
  m.body = stack(s.body);
  if (Array.isArray(s.chest)) m.chest = Array.from({ length: chestSlots(m) }, (_, i) => stack(s.chest![i]));
  return m;
}

// --- Behaviour ------------------------------------------------------------------

/** Throws a rider or a clumsy hand off (vanilla makeMad): it rears, angrily. */
export function makeMad(m: Mob): void {
  if (!m.standing) rear(m);
}

/** Rearing and grazing hold it still (vanilla isImmobile), unless a rider holds the reins. */
export function mountBusy(m: Mob): boolean {
  return m.eating || m.standing;
}

/**
 * Every tick (vanilla AbstractHorse.aiStep and tick): heals now and then,
 * grazes a while on grass when left alone, and rears up and down.
 */
export function tickMount(m: Mob, env: MobEnv): void {
  if (LED_BY[m.type] || m.type === 'happy_ghast' || familyOf(m.type) === 'nautilus') return;
  if (Math.floor(env.rand() * 900) === 0 && m.health < m.maxHealth) { m.health = Math.min(m.maxHealth, m.health + 1); m.extraVersion++; }
  if (familyOf(m.type) === 'camel') return;
  if (!m.def.undead && !m.noAi) {
    if (!m.eating && !m.isVehicle && !m.standing && Math.floor(env.rand() * 300) === 0
      && IS_GRASS[env.world.getBlockOr(Math.floor(m.x), Math.floor(m.y) - 1, Math.floor(m.z), AIR)]) { m.eating = true; m.grazeTime = 0; if (familyOf(m.type) === 'horse') env.sound(m, 'entity.horse.eat', 0.6); }
    if (m.eating && (++m.grazeTime > 50 || m.isVehicle)) { m.eating = false; m.grazeTime = 0; }
  }
  if (!m.reins) tickRear(m);
}

/** What each food does: health, seconds of growing up, and temper (vanilla AbstractHorse.handleEating). */
const FOODS: Record<string, [heal: number, grow: number, temper: number]> = {
  wheat: [2, 20, 3], sugar: [1, 30, 3], hay_block: [20, 180, 0], apple: [3, 60, 3], carrot: [3, 60, 3], golden_carrot: [4, 60, 5], golden_apple: [10, 240, 10],
};
/** Llamas (vanilla Llama.handleEating) and camels eat their own. */
const LLAMA_FOODS: typeof FOODS = { wheat: [2, 10, 3], hay_block: [10, 90, 6] };
const CAMEL_FOODS: typeof FOODS = { cactus: [2, 10, 0] };
/** What the dead ones eat: it heals them, and a zombie horse comes round by it. */
const HUSK_FOODS: typeof FOODS = { rabbit_foot: [2, 10, 0] }, ZOMBIE_FOODS: typeof FOODS = { red_mushroom: [3, 60, 3] };

/** Feed it (vanilla fedFood): false when it has no use for the food now. */
export function feedMount(m: Mob, item: string, playerId: string, env: MobEnv, grow: (m: Mob, seconds: number) => void, love: (m: Mob, playerId: string) => void): boolean {
  const llama = familyOf(m.type) === 'llama', max = m.def.mount!.temper;
  const f = (llama ? LLAMA_FOODS : m.type === 'camel_husk' ? HUSK_FOODS : m.type === 'zombie_horse' ? ZOMBIE_FOODS : familyOf(m.type) === 'camel' ? CAMEL_FOODS : FOODS)[item.replace('blockbound:', '')];
  if (!f || !m.steed || !m.alive) return false;
  const [heal, seconds, temper] = f;
  let used = false;
  if (!m.def.undead && (llama ? LLAMA_TEMPT : familyOf(m.type) === 'camel' ? CAMEL_FOOD : HORSE_TEMPT).includes(item) && m.broken && m.growAge === 0 && m.inLove <= 0 && m.type !== 'mule') { love(m, playerId); used = true; }
  if (m.health < m.maxHealth) { m.health = Math.min(m.maxHealth, m.health + heal); used = true; }
  if (m.baby) { grow(m, seconds); used = true; }
  if (temper > 0 && (used || !m.tame) && m.steed.temper < max) { m.steed.temper = Math.min(max, m.steed.temper + temper); used = true; }
  if (used) { m.extraVersion++; env.event(m, 'fed'); }
  return used;
}

/** A player's hand, empty or not, on a mount nobody rides. 'ride': they get on. */
export function useOnMount(m: Mob, item: string | null): 'used' | 'done' | 'ride' | false {
  const d = m.def.mount, mount = m.steed;
  if (!d || !mount || m.baby) return false;
  if (!m.broken) {
    if (!d.temper) return false; // vanilla SkeletonHorse: a wild one takes no notice
    if (item) { makeMad(m); return 'done'; }
    return 'ride';
  }
  const one = (): ItemStack => ({ item: item!, count: 1 });
  if (item && d.chest && !mount.chest && item === 'blockbound:chest') { mount.chest = Array.from({ length: chestSlots(mount) }, () => null); changed(m); return 'used'; }
  if (item && d.saddle && !mount.saddle && item === 'blockbound:saddle') { mount.saddle = one(); changed(m); return 'used'; }
  if (item && !mount.body && wearsOn(d, item)) { mount.body = one(); changed(m); return 'used'; }
  return 'ride';
}

/** Its gear changed: tell clients and open screens. */
export function changed(m: Mob): void {
  if (m.steed) m.steed.version++;
  m.extraVersion++;
}

/** Shears take its gear off, one piece at a time (vanilla since 1.21.6). */
export function shearGear(m: Mob): ItemStack | null {
  const g = m.steed;
  if (!g || m.isVehicle) return null;
  const st = g.saddle ?? g.body;
  if (!st) return null;
  if (g.saddle) g.saddle = null; else g.body = null;
  changed(m);
  return st;
}

/** Everything it wears and carries, for when it dies (vanilla dropEquipment): the chest itself too. */
export function mountDrops(m: Mob): ItemStack[] {
  const g = m.steed;
  if (!g) return [];
  const out = [g.saddle, g.body, ...(g.chest ?? [])].filter((s): s is ItemStack => !!s);
  if (g.chest) out.push({ item: 'blockbound:chest', count: 1 });
  g.saddle = g.body = g.chest = null;
  g.version++;
  return out;
}

/**
 * An unbroken mount bolts about with its rider (vanilla
 * RunAroundLikeCrazyGoal): about every fifty ticks it either gives in, the
 * likelier the higher its temper, or throws them, a little tamer for it.
 */
export class BoltGoal extends Goal {
  readonly flags = MOVE;
  private target: { x: number; y: number; z: number } | null = null;
  constructor(m: Mob, env: MobEnv, private speed: number) { super(m, env); }
  canUse(): boolean {
    if (this.m.tame || !this.m.isVehicle) return false;
    this.target = randomWalkTarget(this.env.world, this.m, () => this.env.rand(), 5, 4, () => 0, false);
    return this.target !== null;
  }
  start(): void { const t = this.target!; this.m.navigateTo(this.env.world, t.x, t.y, t.z, this.speed); }
  canContinue(): boolean { return !this.m.tame && this.m.navigating && this.m.isVehicle; }
  tick(): void {
    const m = this.m, g = m.steed!;
    if (m.tame || Math.floor(this.env.rand() * 50) !== 0) return;
    const rider = m.riders[0];
    if (rider) {
      const max = m.def.mount!.temper;
      if (g.temper > 0 && Math.floor(this.env.rand() * max) < g.temper) { this.env.tame(m, rider); return; }
      g.temper = Math.min(max, g.temper + 5);
    }
    this.env.unseat(m);
    makeMad(m);
    this.env.event(m, 'tameFail');
  }
}

/** Rears for the fun of it (vanilla RandomStandGoal), about as often as it would whinny. */
export class RandomRearGoal extends Goal {
  readonly flags = 0;
  private next: number;
  constructor(m: Mob, env: MobEnv) { super(m, env); this.next = -m.def.ambientInterval; }
  canUse(): boolean {
    if (++this.next > 0 && Math.floor(this.env.rand() * 1000) < this.next) {
      this.next = -this.m.def.ambientInterval;
      return !mountBusy(this.m) && Math.floor(this.env.rand() * 10) === 0;
    }
    return false;
  }
  start(): void { rear(this.m); this.env.event(this.m, 'ambient'); }
  canContinue(): boolean { return false; }
}

function horseGoals(m: Mob, env: MobEnv, goals: GoalSelector): void {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 1.2));
  goals.add(1, new BoltGoal(m, env, 1.2));
  goals.add(2, new BreedGoal(m, env, 1));
  goals.add(3, new TemptGoal(m, env, 1.25, HORSE_TEMPT));
  goals.add(4, new FollowParentGoal(m, env, 1));
  goals.add(6, new StrollGoal(m, env, 0.7));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
  goals.add(9, new RandomRearGoal(m, env));
}
for (const t of ['horse', 'donkey', 'mule'] as const) setMobGoals(t, (m, env, goals) => horseGoals(m, env, goals));
/** A zombie horse grazes on nothing and has no foals; it wanders and shies like the others (vanilla ZombieHorse). */
setMobGoals('zombie_horse', (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 1.2));
  goals.add(1, new BoltGoal(m, env, 1.2));
  goals.add(3, new TemptGoal(m, env, 1.25, m.def.tempt));
  goals.add(6, new StrollGoal(m, env, 0.7));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
  goals.add(9, new RandomRearGoal(m, env));
});
/** A thunderstorm's trap (vanilla SkeletonTrapGoal): springs when a player comes within ten blocks. */
class TrapGoal extends Goal {
  readonly flags = 0;
  canUse(): boolean {
    if (!this.m.trap) return false;
    for (const p of this.env.players()) if (p.attackable && (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 < 100) return true;
    return false;
  }
  start(): void { this.env.springTrap(this.m); }
  canContinue(): boolean { return false; }
}

// vanilla SkeletonHorse adds no goals of its own beyond the shared ones, and does not float.
setMobGoals('skeleton_horse', (m, env, goals) => {
  goals.add(1, new TrapGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 1.2));
  goals.add(1, new BoltGoal(m, env, 1.2));
  goals.add(6, new StrollGoal(m, env, 0.7));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
  goals.add(9, new RandomRearGoal(m, env));
});

