import { DEEP_ORE, GILDED_BLACKSTONE, GOLD_BLOCK, GOLD_ORE, NETHER_GOLD_ORE, SOUL_FIRE, BLOCKS } from '../../world/blocks';
import { getItem } from '../../inventory/items';
import { ENCHANTED_BOOK } from '../../inventory/enchantments';
import { potionItem } from '../../inventory/potions';
import { sameItem, type ItemStack } from '../../inventory/Inventory';
import type { EquipSlot } from '../../mobs/defs';
import { canReplace, pickupSlot } from './finalize';
import type { Mob } from './Mob';
import {
  AvoidEntityGoal, FloatGoal, Goal, LookAtPlayerGoal, RandomLookAroundGoal, StrollGoal, LOOK, MOVE, TARGET, setMobGoals, type MobEnv, type MobPlayer,
} from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal, targetOf } from './monsters';
import { AngryAtPlayerGoal, NearestMobTargetGoal } from './tamable';
import { AvoidBlocksGoal, FleeGoal } from './nether';

/**
 * Piglins and their brutes (vanilla PiglinAi and PiglinBruteAi): they leave
 * alone whoever wears a piece of gold, drop everything to admire it, and
 * give something back for an ingot. What angers one angers all around it.
 */

const DEG = Math.PI / 180;
/** Ticks a piglin looks at what it was given, and wants none after a player hit it (vanilla ADMIRE_DURATION, HIT_BY_PLAYER_MEMORY_TIMEOUT). */
export const ADMIRE_TICKS = 119;
const SULK_TICKS = 400;
/** Ticks its anger lasts (vanilla ANGER_DURATION). */
const ANGER_TICKS = 600;
const POCKETS = 8;

export const BARTERS_FOR = 'blockbound:gold_ingot';
const NUGGET = 'blockbound:gold_nugget';
/** vanilla #piglin_loved. */
export function lovedByPiglins(item: string): boolean {
  const id = item.replace('blockbound:', '');
  return id.startsWith('golden_') || /^(gold_block|gilded_blackstone|gold_ingot|glistering_melon_slice|raw_gold|(deepslate_|nether_)?gold_ore|raw_gold_block|clock|bell)$/.test(id);
}
const FOOD: ReadonlySet<string> = new Set(['blockbound:porkchop', 'blockbound:cooked_porkchop']);
const PREFERRED: ReadonlySet<string> = new Set(['blockbound:crossbow', 'blockbound:golden_spear']);
const REPELLENTS: ReadonlySet<string> = new Set(['blockbound:soul_torch']);
/** vanilla #piglin_repellents. */
const REPELS: ReadonlySet<number> = new Set([SOUL_FIRE, ...BLOCKS.filter((b) => /soul_(wall_)?torch/.test(b.name)).map((b) => b.id)]);
/** vanilla #guarded_by_piglins: blocks whose breaking angers them. */
export const GUARDED: ReadonlySet<number> = new Set([GOLD_BLOCK, GILDED_BLACKSTONE, GOLD_ORE, DEEP_ORE.gold, NETHER_GOLD_ORE, ...BLOCKS.filter((b) => /^blockbound:(chest|trapped_chest|barrel|ender_chest|raw_gold_block|(waxed_)?((exposed|weathered|oxidized)_)?copper_chest)(_|$)|shulker_box$/.test(b.name)).map((b) => b.id)]);

const isPiglin = (o: Mob) => o.type === 'piglin' || o.type === 'piglin_brute';
/** Has it nothing against this player (vanilla PiglinAi.isWearingSafeArmor)? */
const gilded = (p: MobPlayer) => !!p.gold;

// --- Bartering --------------------------------------------------------------------

type Offer = [weight: number, make: (r: () => number) => ItemStack];
const some = (item: string, lo = 1, hi = lo) => (r: () => number): ItemStack => ({ item: `blockbound:${item}`, count: lo + Math.floor(r() * (hi - lo + 1)) });
const speedy = (item: string) => (r: () => number): ItemStack => ({ item, count: 1, ench: { soul_speed: 1 + Math.floor(r() * 3) } });
const bottle = (item: string) => (): ItemStack => ({ item, count: 1 });
/**
 * What a piglin gives for an ingot (the newest gameplay/piglin_bartering
 * table).
 */
export const BARTER: readonly Offer[] = [
  [5, speedy(ENCHANTED_BOOK)], [8, speedy('blockbound:iron_boots')],
  [8, bottle(potionItem('fire_resistance'))], [8, bottle(potionItem('fire_resistance', 'splash'))], [10, bottle(potionItem('water'))],
  [10, some('iron_nugget', 10, 36)], [10, some('dried_ghast')], [10, some('ender_pearl', 2, 4)], [20, some('string', 3, 9)], [20, some('quartz', 5, 12)],
  [40, some('spectral_arrow', 6, 12)], [40, some('obsidian')], [40, some('crying_obsidian', 1, 3)], [40, some('fire_charge')], [40, some('leather', 2, 4)], [40, some('soul_sand', 2, 8)],
  [40, some('nether_brick', 2, 8)], [40, some('gravel', 8, 16)], [40, some('blackstone', 8, 16)],
];
const TOTAL = BARTER.reduce((n, [w]) => n + w, 0);
export function barter(rand: () => number): ItemStack {
  let n = Math.floor(rand() * TOTAL);
  for (const [w, make] of BARTER) if ((n -= w) < 0) return make(rand);
  return BARTER[BARTER.length - 1][1](rand);
}

/** Would it take an ingot from a hand held out to it (vanilla canAdmire)? */
export const takesGold = (m: Mob, item: string | null): boolean => m.type === 'piglin' && m.alive && !m.baby && item === BARTERS_FOR && m.noGold <= 0 && m.admiring <= 0;

/** Hold something up and look at it for six seconds. */
export function admire(m: Mob, st: ItemStack): void {
  m.setOffhand(st);
  m.admiring = ADMIRE_TICKS;
  m.stopNavigation();
}

/**
 * Where something would go, if it is worth having there (vanilla
 * Piglin.canReplaceCurrentItem): gold and crossbows before all else, then
 * what is better.
 */
export function piglinSlot(m: Mob, st: ItemStack): { slot: EquipSlot; count: number } | null {
  const slot: EquipSlot = getItem(st.item)?.armor?.slot ?? 'mainhand', cur = m.equipment[slot] ?? null;
  if (cur) {
    const dear = (s: ItemStack) => lovedByPiglins(s.item) || (slot === 'mainhand' && (s.item === 'blockbound:crossbow' || s.item === 'blockbound:golden_spear'));
    const a = dear(st), b = dear(cur);
    if (a !== b) return a ? { slot, count: 1 } : null;
    // (vanilla #piglin_preferred_weapons)
    if (!m.baby && PREFERRED.has(cur.item) !== PREFERRED.has(st.item)) return PREFERRED.has(st.item) ? { slot, count: 1 } : null;
    return canReplace(st, cur, slot) ? { slot, count: 1 } : null;
  }
  const got = pickupSlot(m, st);
  return got && { slot: got.slot, count: 1 };
}

/** Put a stack in its pockets; false when there is no room. */
export function pocketed(m: Mob, st: ItemStack): boolean {
  const max = getItem(st.item)?.maxStack ?? 64;
  for (const q of m.pockets) if (sameItem(q, st) && q.count + st.count <= max) { q.count += st.count; return true; }
  if (m.pockets.length >= POCKETS) return false;
  m.pockets.push({ ...st });
  return true;
}
const roomFor = (m: Mob, st: ItemStack) => m.pockets.length < POCKETS || m.pockets.some((q) => sameItem(q, st) && q.count + st.count <= (getItem(st.item)?.maxStack ?? 64));

/** Something in front of its feet: how much of it does it take, and what for (vanilla PiglinAi.pickUpItem)? */
export function piglinTakes(m: Mob, st: ItemStack): { count: number; for: 'admire' | 'pocket' | 'eat' | 'wear' } | null {
  if (m.type !== 'piglin' || (m.baby && st.item === 'blockbound:leather') || REPELLENTS.has(st.item)) return null;
  if (m.noGold > 0 && m.target !== null) return null;
  const busy = m.offhand !== null;
  if (st.item === NUGGET) return roomFor(m, st) ? { count: st.count, for: 'pocket' } : null;
  if (FOOD.has(st.item)) return m.fedFor <= 0 && roomFor(m, st) ? { count: 1, for: 'eat' } : null;
  if (lovedByPiglins(st.item)) return !busy && (st.item === BARTERS_FOR || roomFor(m, st)) ? { count: 1, for: 'admire' } : null;
  return piglinSlot(m, st) ? { count: 1, for: 'wear' } : null;
}

/**
 * It is done looking (vanilla stopHoldingOffHandItem). For an ingot, a
 * grown one with nothing on its mind gives something back; anything else
 * it wears or keeps. An ingot it was beaten over is gone.
 */
function putAway(m: Mob, env: MobEnv, deal: boolean): void {
  const st = m.offhand;
  m.setOffhand(null);
  m.admiring = 0;
  if (!st) return;
  if (st.item === BARTERS_FOR && !m.baby) {
    if (!deal) return;
    env.event(m, 'attack');
    m.swingTime = 6;
    tossTo(m, env, barter(() => env.rand()));
    return;
  }
  if (!env.equip(m, st) && !pocketed(m, st)) tossTo(m, env, st);
}

/** Throw something at the feet of the nearest player it sees, or anywhere (vanilla throwItems). */
function tossTo(m: Mob, env: MobEnv, st: ItemStack): void {
  let to: { x: number; y: number; z: number } | null = null, near = 16 * 16;
  for (const p of env.players()) {
    const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2;
    if (d < near && env.canSee(m, p.x, p.eyeY, p.z)) { near = d; to = { x: p.x, y: p.y + 1, z: p.z }; }
  }
  if (!to) { const a = env.rand() * Math.PI * 2; to = { x: m.x + Math.cos(a) * 3, y: m.y + 1, z: m.z + Math.sin(a) * 3 }; }
  m.lookAt(to.x, to.y, to.z, 60 * DEG);
  env.throwAt(m, to.x, to.y, to.z, st);
}

/** How long they make merry where someone they fought has fallen (vanilla StartCelebratingIfTargetDead, 300 ticks). */
const MERRY_TICKS = 300;
/**
 * Whom it was after is dead: it goes there and is glad of it; over a hoglin
 * one time in ten with a dance, all who fought it together (vanilla
 * PiglinAi.wantsToDance, which goes by the tick).
 */
function tickMerry(m: Mob, env: MobEnv): void {
  if (m.merry > 0 && (--m.merry === 0 || m.target !== null)) { m.merry = 0; m.feast = null; m.dancing = false; }
  const was = m.foe;
  if (was) {
    const p = env.player(was.id), fell = was.mob ? was.mob.dead : !!p && (p.health ?? 1) <= 0;
    if (fell) {
      m.foe = null; m.target = null; m.angryAt = null; m.angerTime = 0;
      m.feast = { x: was.x, y: was.y, z: was.z }; m.merry = MERRY_TICKS;
      m.dancing = was.mob?.type === 'hoglin' && luckOf(env.gameTime()) < 0.1;
      return;
    }
    if (p) { was.x = p.x; was.y = p.y; was.z = p.z; }
  }
  if (m.target === null) { if (was && !was.mob) return; m.foe = was?.mob && was.mob.alive ? was : null; return; }
  if (was?.id === m.target) return;
  const t = env.player(m.target);
  if (t) m.foe = { id: t.id, mob: t.mob, x: t.x, y: t.y, z: t.z };
}
/** The same for everyone within one tick. */
const luckOf = (tick: number): number => { let h = Math.imul(tick ^ 0x9e3779b9, 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Its own clocks, and the end of a long look at gold. */
export function tickPiglin(m: Mob, env: MobEnv): void {
  if (m.type === 'piglin' && !m.baby) tickMerry(m, env);
  if (m.noGold > 0) m.noGold--;
  if (m.fedFor > 0) m.fedFor--;
  if (m.huntIn > 0) m.huntIn--;
  if (m.offhand && --m.admiring <= 0) putAway(m, env, true);
  if (m.angerTime > 0 && m.angryAt && (m.age + m.id) % 20 === 0 && env.rage?.()) env.raging!(m);
  if (m.angerTime > 0 && --m.angerTime === 0) { m.angryAt = null; m.target = null; }
}

/** All it had about it, when it dies. */
export function piglinHoard(m: Mob): ItemStack[] {
  const out = [...(m.offhand ? [m.offhand] : []), ...m.pockets];
  m.offhand = null; m.pockets = [];
  return out;
}

// --- Anger ------------------------------------------------------------------------

/** Set it on someone, for thirty seconds (vanilla setAngerTarget). */
function enrage(m: Mob, target: string): void {
  if (m.offhand) return;
  m.angryAt = target.startsWith('mob:') ? null : target;
  m.angerTime = m.angryAt ? ANGER_TICKS : 0;
  m.target = target;
  if (m.type === 'piglin') m.huntIn = Math.max(m.huntIn, 600);
}

/** What a player did angers every idle piglin within 16 blocks (`seen`: that saw it; vanilla angerNearbyPiglins). */
export function angerPiglins(env: MobEnv, p: MobPlayer, seen: boolean): void {
  if (!p.attackable) return;
  for (const o of env.mobsNear(p.x, p.y, p.z, 16, 16, 16)) {
    if (!isPiglin(o) || o.baby || o.target !== null || (seen && !env.canSee(o, p.x, p.eyeY, p.z))) continue;
    enrage(o, p.id);
  }
}

/** Someone hit it (vanilla PiglinAi.wasHurtBy). */
export function piglinHurt(m: Mob, by: Mob | null, playerId: string | null, env: MobEnv): void {
  if (by && isPiglin(by)) return;
  const from = by ? `mob:${by.id}` : playerId;
  if (m.offhand) putAway(m, env, false);
  if (playerId) m.noGold = SULK_TICKS;
  if (!from) return;
  const rest = () => { for (const o of env.mobsNear(m.x, m.y, m.z, 16, 16, 16)) if (o !== m && isPiglin(o) && !o.baby && (o.target === null || playerId)) enrage(o, from); };
  if (m.baby) { m.fleeing = { from, ticks: 100 }; if (env.player(from)?.attackable) rest(); return; }
  if (by?.type === 'hoglin') {
    let piglins = 0, hoglins = 0;
    for (const o of env.mobsNear(m.x, m.y, m.z, 16, 16, 16)) if (isPiglin(o) && !o.baby) piglins++; else if (o.type === 'hoglin' && !o.baby) hoglins++;
    if (hoglins > piglins) { m.fleeing = { from, ticks: 100 + Math.floor(env.rand() * 301) }; m.target = null; return; }
  }
  const p = env.player(from), t = targetOf(m, env);
  if (!p?.attackable) return;
  // Someone much farther off than whom it is fighting does not turn its head.
  if (t && (p.x - m.x) ** 2 + (p.z - m.z) ** 2 > (t.x - m.x) ** 2 + (t.z - m.z) ** 2 + 16) return;
  enrage(m, from);
  rest();
}

// --- What it does -----------------------------------------------------------------

/** Stands and looks at the thing in its hand. */
class AdmireGoal extends Goal {
  readonly flags = MOVE | LOOK;
  canUse(): boolean { return this.m.offhand !== null; }
  start(): void { this.m.stopNavigation(); }
  tick(): void {
    // vanilla: its head bowed over its left hand (the client draws that).
    const m = this.m, a = m.yaw + 0.5;
    m.lookAt(m.x - Math.sin(a), m.y + 1, m.z - Math.cos(a), 10 * DEG, 20 * DEG);
  }
}

/** Gathers with the others where the prey fell; whoever dances keeps to the spot and is slower about it (vanilla celebrate activity). */
class MerryGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean { return this.m.feast !== null; }
  stop(): void { this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, at = m.feast;
    if (!at || m.navigating || m.age % 10) return;
    const far = m.dancing ? 4 : 2, d2 = (at.x - m.x) ** 2 + (at.y - m.y) ** 2 + (at.z - m.z) ** 2;
    if (d2 > far * far) { m.navigateTo(this.env.world, at.x, at.y, at.z, m.dancing ? 0.6 : 1); return; }
    if (this.env.rand() < 0.25) { const a = this.env.rand() * Math.PI * 2; m.navigateTo(this.env.world, m.x + Math.cos(a) * 2, m.y, m.z + Math.sin(a) * 2, 0.6); }
  }
}

/** Something golden on the ground within 9 blocks: it goes and gets it (vanilla GoToWantedItem). */
class FetchGoldGoal extends Goal {
  readonly flags = MOVE;
  private at: { x: number; y: number; z: number } | null = null;
  private wait = 0;
  canUse(): boolean {
    if (this.wait-- > 0) return false;
    this.wait = 10;
    const m = this.m;
    if (m.offhand !== null || (m.target !== null && m.baby) || (m.noGold > 0 && m.target !== null)) return false;
    let best = 81;
    this.at = null;
    for (const e of this.env.itemsNear(m.x, m.y, m.z, 9)) {
      const d = (e.x - m.x) ** 2 + (e.y - m.y) ** 2 + (e.z - m.z) ** 2;
      if (d >= best || !e.stack || !piglinTakes(m, e.stack) || !lovedByPiglins(e.stack.item) || !this.env.canSee(m, e.x, e.y + 0.2, e.z)) continue;
      best = d; this.at = { x: e.x, y: e.y, z: e.z };
    }
    return this.at !== null && this.m.navigateTo(this.env.world, this.at.x, this.at.y, this.at.z, 1);
  }
  canContinue(): boolean { return this.m.navigating && this.m.offhand === null; }
  stop(): void { this.m.stopNavigation(); this.wait = 0; }
}

/**
 * vanilla CrossbowAttack: draw it back (25 ticks), take aim for a second or
 * two, and shoot; closing in to 8 blocks, and stepping back from 5.
 */
export class CrossbowGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private phase: 'empty' | 'drawing' | 'loaded' | 'ready' = 'empty';
  private wait = 0;
  private armed(): boolean { return this.m.held === 'blockbound:crossbow'; }
  canUse(): boolean { return this.armed() && targetOf(this.m, this.env) !== null; }
  start(): void { if (this.phase !== 'ready') this.phase = 'empty'; }
  stop(): void { this.m.drawTicks = -1; this.m.aggressive = false; this.m.stopNavigation(); if (this.phase === 'drawing') this.phase = 'empty'; }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (!p) return;
    const d2 = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2, sees = this.env.canSee(m, p.x, p.eyeY, p.z);
    m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    if (d2 > 64 || !sees) { if (m.age % 10 === 0 || !m.navigating) m.navigateTo(this.env.world, p.x, p.y, p.z, 1); } else {
      m.stopNavigation();
      if (d2 < 25) { m.strafeAt(-0.75, 0, 0.75); m.faceTowards(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG); }
    }
    switch (this.phase) {
      case 'empty': if (sees && d2 <= 64) { this.phase = 'drawing'; m.drawTicks = 0; m.aggressive = false; } break;
      case 'drawing': if (++m.drawTicks >= 25) { m.drawTicks = -1; this.phase = 'loaded'; this.wait = 20 + Math.floor(this.env.rand() * 20); m.aggressive = true; } break;
      case 'loaded': if (--this.wait <= 0) this.phase = 'ready'; break;
      default: if (sees && d2 <= 100) { this.env.shoot(m, p, 1); m.aggressive = false; this.phase = 'empty'; }
    }
  }
}

/** Hand to hand, with whatever is no crossbow; the grown only. */
class PiglinMeleeGoal extends MeleeAttackGoal {
  canUse(): boolean { return this.m.held !== 'blockbound:crossbow' && !this.m.baby && super.canUse(); }
  canContinue(): boolean { return this.m.held !== 'blockbound:crossbow' && super.canContinue(); }
}

/** Players without a piece of gold on them (vanilla NEAREST_TARGETABLE_PLAYER_NOT_WEARING_GOLD); not while zombies of their kind are about. */
class UngildedTargetGoal extends NearestPlayerTargetGoal {
  protected accepts(p: MobPlayer): boolean { return !gilded(p); }
  canUse(): boolean { return !this.m.baby && !this.m.offhand && !this.m.fleeing && super.canUse(); }
  canContinue(): boolean { return !this.m.offhand && !this.m.fleeing && super.canContinue(); }
  start(): void {
    super.start();
    // (vanilla: whoever one goes for, the others go for too)
    const id = this.m.target!;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, 16, 16, 16)) if (o !== this.m && isPiglin(o) && !o.baby && o.target === null) enrage(o, id);
  }
}
/** Whom it was set on by others. */
class GrudgeGoal extends AngryAtPlayerGoal {
  canUse(): boolean { return !this.m.baby && !this.m.offhand && !this.m.fleeing && super.canUse(); }
  canContinue(): boolean { return !this.m.offhand && !this.m.fleeing && super.canContinue(); }
}
/** Its own reckoning with whoever hurts it is in piglinHurt; here it only holds on to the target it got there. */
class KeepAtItGoal extends Goal {
  readonly flags = TARGET;
  canUse(): boolean { return !this.m.baby && !this.m.offhand && !this.m.fleeing && targetOf(this.m, this.env) !== null; }
  canContinue(): boolean {
    const t = targetOf(this.m, this.env), r = this.m.followRange * 1.5;
    return this.canUse() && (t!.x - this.m.x) ** 2 + (t!.z - this.m.z) ** 2 < r * r && (this.m.angerTime > 0 || t!.mob !== undefined || !gilded(t!));
  }
  stop(): void { this.m.target = null; }
}

/** Now and then the grown go hunting, all together (vanilla StartHuntingHoglin: 30 to 120 seconds apart). */
class HuntGoal extends Goal {
  readonly flags = TARGET;
  private prey: Mob | null = null;
  canUse(): boolean {
    const m = this.m;
    if (m.baby || m.offhand || m.fleeing || m.target !== null || m.huntIn > 0 || m.age % 20) return false;
    m.huntIn = 600 + Math.floor(this.env.rand() * 1801);
    this.prey = null;
    for (const o of this.env.mobsNear(m.x, m.y, m.z, 16, 8, 16)) if (o.type === 'hoglin' && !o.baby && this.env.canSee(m, o.x, o.eyeY, o.z)) { this.prey = o; break; }
    return this.prey !== null;
  }
  start(): void {
    const id = `mob:${this.prey!.id}`;
    this.m.target = id;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, 16, 16, 16)) if (o !== this.m && o.type === 'piglin' && !o.baby && o.target === null && !o.offhand) { o.target = id; o.huntIn = 600 + Math.floor(this.env.rand() * 1801); }
  }
  canContinue(): boolean { return !this.m.offhand && !this.m.fleeing && targetOf(this.m, this.env) !== null; }
  stop(): void { this.m.target = null; }
}

/** Zombified piglins and zoglins make their skin crawl (vanilla: they keep 6 blocks away). */
function* horrors(m: Mob, env: MobEnv): Generator<MobPlayer> {
  for (const o of env.mobsNear(m.x, m.y, m.z, 6, 4, 6)) if (o.type === 'zombified_piglin' || o.type === 'zoglin') yield env.view(o);
}

setMobGoals('piglin', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new FleeGoal(m, env, 1));
  goals.add(1, new AvoidEntityGoal(m, env, () => horrors(m, env), 6, 1, 1));
  goals.add(1, new AvoidBlocksGoal(m, env, REPELS, 1));
  goals.add(2, new AdmireGoal(m, env));
  goals.add(3, new CrossbowGoal(m, env));
  goals.add(3, new PiglinMeleeGoal(m, env, 1, true));
  goals.add(4, new FetchGoldGoal(m, env));
  goals.add(5, new MerryGoal(m, env));
  goals.add(6, new StrollGoal(m, env, 0.6, 60));
  goals.add(7, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(2, new GrudgeGoal(m, env));
  targets.add(3, new NearestMobTargetGoal(m, env, (o) => !m.baby && o.type === 'wither_skeleton', { mustSee: true }));
  targets.add(4, new UngildedTargetGoal(m, env));
  targets.add(5, new HuntGoal(m, env));
  targets.add(6, new KeepAtItGoal(m, env));
});

/** Brutes care for no gold: they go for any player they see. */
setMobGoals('piglin_brute', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(3, new MeleeAttackGoal(m, env, 1, true));
  goals.add(6, new StrollGoal(m, env, 0.6, 60));
  goals.add(7, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env));
  targets.add(2, new NearestPlayerTargetGoal(m, env));
  targets.add(3, new NearestMobTargetGoal(m, env, (o) => o.type === 'wither_skeleton', { mustSee: true }));
});

