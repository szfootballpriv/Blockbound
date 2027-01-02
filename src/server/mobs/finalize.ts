import { OUTLAW_BANNER } from '../../inventory/bannerPatterns';
import { selectEnchants, toEnchants } from '../../inventory/enchantments';
import { ARMOR_SLOTS, getItem, type ArmorSlot, type EffectId } from '../../inventory/items';
import type { ItemStack } from '../../inventory/Inventory';
import { specialMultiplier } from '../../mobs/difficulty';
import type { Difficulty } from '../../game/protocol';
import { familyOf, type EquipSlot } from '../../mobs/defs';
import { BABY_START_AGE, type Mob } from './Mob';

/**
 * What a monster gets when it first appears (vanilla Mob.finalizeSpawn and
 * its overrides in Zombie, AbstractSkeleton and Spider): armor, weapons,
 * item pickup, babies, leaders, jockeys and spider effects, all scaled by
 * the local difficulty where it spawns.
 */

/** Why a mob appeared (vanilla EntitySpawnReason, the ones this game has). */
export type SpawnReason = 'natural' | 'chunk' | 'egg' | 'reinforcement' | 'jockey' | 'breeding' | 'structure' | 'spawner' | 'command';

/** Armor tiers in vanilla order (Mob.getEquipmentForSlot): leather, copper, gold, chainmail, iron, diamond. */
export const ARMOR_TIERS = ['leather', 'copper', 'golden', 'chainmail', 'iron', 'diamond'] as const;
const PIECE: Record<ArmorSlot, string> = { head: 'helmet', chest: 'chestplate', legs: 'leggings', feet: 'boots' };
/** Armor slots in vanilla EquipmentSlot.VALUES order: feet first, so boots are the likeliest piece. */
const ARMOR_ORDER: ArmorSlot[] = ['feet', 'legs', 'chest', 'head'];

export function armorFor(slot: ArmorSlot, tier: number): string {
  return `blockbound:${ARMOR_TIERS[tier]}_${PIECE[slot]}`;
}

export interface FinalizeEnv {
  rand(): number;
  difficulty(): Difficulty;
  /** Effective local difficulty at the mob. */
  localDifficulty(x: number, y: number, z: number): number;
  /** Spawn another mob (a jockey's mount or rider) and finalize it. */
  spawnFinalized(type: Mob['type'], x: number, y: number, z: number, yaw: number, reason: SpawnReason): Mob;
  /** Adult or baby chickens near a point that nobody rides. */
  /** The tick it is. */
  now?(): number;
  biomeAt?(x: number, z: number): string | null;
  chickensNear(x: number, y: number, z: number): Iterable<Mob>;
}

/** When husks last came: those of one tick are one group. */
const lastHusk = new WeakMap<FinalizeEnv, number>();

/**
 * vanilla Mob.populateDefaultEquipmentSlots: with a chance of 15% times the
 * special multiplier a monster wears armor of one tier: from the boots up,
 * stopping after each piece with 25% chance (10% on Hard).
 */
export function populateArmor(m: Mob, env: FinalizeEnv, sm: number): void {
  const r = () => env.rand();
  if (!(r() < 0.15 * sm)) return;
  let tier = Math.floor(r() * 3);
  const stop = env.difficulty() === 'hard' ? 0.1 : 0.25;
  for (let i = 0; i < 3; i++) if (r() < 0.1087) tier++;
  let first = true;
  for (const slot of ARMOR_ORDER) {
    if (!first && r() < stop) break;
    first = false;
    if (!m.equipment[slot]) m.setEquip(slot, { item: armorFor(slot, tier), count: 1 });
  }
}

/**
 * vanilla Mob.populateDefaultEquipmentEnchantments: a weapon is enchanted
 * with a chance of 25% times the special multiplier and each piece of armor
 * with 50%, worth 5 to 22 levels, the more the more dangerous it is there.
 */
export function enchantGear(m: Mob, env: FinalizeEnv, sm: number): void {
  const r = () => env.rand();
  for (const slot of ['mainhand', ...ARMOR_SLOTS] as const) {
    const st = m.equipment[slot], def = st && getItem(st.item);
    if (!def || !(r() < (slot === 'mainhand' ? 0.25 : 0.5) * sm)) continue;
    const ench = toEnchants(selectEnchants(r, def, 5 + Math.floor(r() * (Math.floor(sm * 17) + 1))));
    if (Object.keys(ench).length) m.setEquip(slot, { ...st, ench });
  }
}

/** Spider effects (vanilla Spider.SpiderEffectsGroupData.setRandomEffect). */
export function randomSpiderEffect(rand: () => number): EffectId {
  const i = Math.floor(rand() * 5);
  if (i <= 1) return 'speed';
  if (i <= 2) return 'strength';
  if (i <= 3) return 'regeneration';
  return 'invisibility';
}

/**
 * vanilla Zombie.handleAttributes: a wider follow range now and then, and a
 * rare leader with more health, more reinforcements and door breaking
 * (where its kind can break doors: not the drowned).
 */
export function zombieAttributes(m: Mob, env: FinalizeEnv, sm: number): void {
  const r = () => env.rand();
  const range = r() * 1.5 * sm;
  if (range > 1) m.followBonus = 1 + range;
  if (r() < sm * 0.05) {
    m.reinforce += r() * 0.25 + 0.5;
    m.healthBonus = 1 + r() * 3 + 1;
    if (m.type !== 'drowned') m.canBreakDoors = true;
  }
}

/** What a wild fox may carry in its mouth (vanilla Fox.populateDefaultEquipmentSlots): one in five has something, and always drops it. */
export function foxMouth(m: Mob, r: () => number): void {
  if (!(r() < 0.2)) return;
  const f = r();
  const item = f < 0.05 ? 'emerald' : f < 0.2 ? 'egg' : f < 0.4 ? (r() < 0.5 ? 'rabbit_foot' : 'rabbit_hide') : f < 0.6 ? 'wheat' : f < 0.8 ? 'leather' : 'feather';
  m.setEquip('mainhand', { item: `blockbound:${item}`, count: 1 });
  m.dropChances.mainhand = 2;
}

/** One in seventeen that comes by itself leads the others (vanilla PatrollingMonster.finalizeSpawn): the banner is on its head, and it always loses it. */
function captain(m: Mob, r: () => number, reason: SpawnReason): void {
  if (reason === 'structure' || r() >= 0.06) return;
  m.setEquip('head', { item: `blockbound:${OUTLAW_BANNER.base}_banner`, count: 1, name: 'Ominous Banner', patterns: OUTLAW_BANNER.patterns.map((p) => [...p]) });
  m.dropChances.head = 2;
}
export const isCaptain = (m: Mob): boolean => (m.type === 'pillager' || m.type === 'vindicator') && !!m.equipment.head?.item.endsWith('_banner');

/** Give a monster what vanilla gives it when it spawns. */
export function finalizeSpawn(m: Mob, env: FinalizeEnv, reason: SpawnReason): void {
  const r = () => env.rand();
  const effective = env.localDifficulty(m.x, m.y, m.z);
  const sm = specialMultiplier(effective);
  // Cave spiders get nothing (vanilla CaveSpider.finalizeSpawn skips the spider's).
  if (m.type === 'cave_spider') return;
  // The Nether's armed folk (vanilla populateDefaultEquipmentSlots of each).
  const hold = (item: string) => m.setEquip('mainhand', { item: `blockbound:${item}`, count: 1 });
  switch (m.type) {
    case 'wither_skeleton':
      m.canPickUpLoot = r() < 0.55 * sm;
      hold('stone_sword');
      return;
    case 'zombified_piglin':
      m.canPickUpLoot = r() < 0.55 * sm;
      if (reason !== 'jockey' && r() < 0.05) m.baby = true;
      hold(Math.floor(r() * 20) === 0 ? 'golden_spear' : 'golden_sword');
      enchantGear(m, env, sm);
      return;
    case 'piglin':
      m.canPickUpLoot = true;
      if (reason !== 'structure' && r() < 0.2) { m.baby = true; return; }
      hold(r() < 0.5 ? 'crossbow' : Math.floor(r() * 10) === 0 ? 'golden_spear' : 'golden_sword');
      for (const slot of ['head', 'chest', 'legs', 'feet'] as const) if (r() < 0.1) m.setEquip(slot, { item: `blockbound:golden_${PIECE[slot]}`, count: 1 });
      enchantGear(m, env, sm);
      m.huntIn = 600 + Math.floor(r() * 1801);
      return;
    case 'piglin_brute': hold('golden_axe'); m.persistent = true; return;
    // The illagers, armed each in its own way; a captain has its banner from whoever sets it down.
    case 'pillager': hold('crossbow'); enchantGear(m, env, sm); captain(m, r, reason); return;
    case 'vindicator': hold('iron_axe'); enchantGear(m, env, sm); captain(m, r, reason); return;
    case 'illusioner': hold('bow'); return;
    // vanilla ZombieHorse.finalizeSpawn: it comes with a zombie on its back, lance in hand.
    case 'zombie_horse': {
      if (reason !== 'natural') return;
      const rider = env.spawnFinalized('zombie', m.x, m.y, m.z, m.yaw, 'jockey');
      rider.baby = false;
      rider.setEquip('mainhand', { item: 'blockbound:iron_spear', count: 1 });
      rider.mount(m);
      return;
    }
    case 'vex': hold('iron_sword'); m.dropChances.mainhand = 0; return;
    case 'zoglin': if (r() < 0.2) m.baby = true; return;
    case 'strider': {
      // vanilla Strider.finalizeSpawn: one in thirty has a rider with a fungus on a stick, one in ten of the rest a young one on its back.
      if (m.baby || reason === 'jockey' || !m.steed) return;
      if (Math.floor(r() * 30) === 0) {
        const rider = env.spawnFinalized('zombified_piglin', m.x, m.y, m.z, m.yaw, 'jockey');
        rider.setEquip('mainhand', { item: 'blockbound:warped_fungus_on_a_stick', count: 1 });
        m.steed.saddle = { item: 'blockbound:saddle', count: 1 };
        m.extraVersion++;
        rider.mount(m);
      } else if (Math.floor(r() * 10) === 0) {
        const young = env.spawnFinalized('strider', m.x, m.y, m.z, m.yaw, 'jockey');
        young.setGrowAge(BABY_START_AGE);
        young.mount(m);
      }
      return;
    }
    default: break;
  }
  switch (familyOf(m.type)) {
    case 'fox': foxMouth(m, r); break;
    case 'zombie': {
      // Half the frostbites come with a ball of ice to throw.
      if (m.type === 'frostbite' && r() < 0.5) m.setEquip('mainhand', { item: 'blockbound:ice_ball', count: 1 });
      m.canPickUpLoot = r() < 0.55 * sm;
      // vanilla Husk.finalizeSpawn: one group in ten has a camel husk with it, for two: a husk with a spear, and a parched behind.
      if (m.type === 'husk' && reason === 'natural') {
        const now = env.now?.() ?? 0, first = lastHusk.get(env) !== now;
        lastHusk.set(env, now);
        if (first && r() < 0.1) {
          const camel = env.spawnFinalized('camel_husk', m.x, m.y, m.z, m.yaw, 'jockey'), second = env.spawnFinalized('parched', m.x, m.y, m.z, m.yaw, 'jockey');
          m.setEquip('mainhand', { item: 'blockbound:iron_spear', count: 1 });
          m.mount(camel); second.mount(camel);
          zombieAttributes(m, env, sm);
          return;
        }
      }
      // vanilla Drowned.finalizeSpawn: outside rivers, one in some thirty rides a zombie nautilus.
      if (m.type === 'drowned' && reason === 'natural' && !/river/.test(env.biomeAt?.(m.x, m.z) ?? '') && r() < 0.03125) {
        const shell = env.spawnFinalized('zombie_nautilus', m.x, m.y, m.z, m.yaw, 'jockey');
        m.mount(shell);
        zombieAttributes(m, env, sm);
        return;
      }
      // Babies (vanilla Zombie.getSpawnAsBabyOdds), and now and then a chicken jockey.
      if (reason !== 'jockey' && r() < 0.05) {
        m.baby = true;
        if (r() < 0.05) {
          const chicken = [...env.chickensNear(m.x, m.y, m.z)][0];
          if (chicken) { chicken.chickenJockey = true; chicken.persistent = false; m.mount(chicken); }
        } else if (r() < 0.05) {
          const chicken = env.spawnFinalized('chicken', m.x, m.y, m.z, m.yaw, 'jockey');
          chicken.chickenJockey = true;
          chicken.persistent = false;
          m.mount(chicken);
        }
      }
      // Drowned cannot break doors, and wear nothing. One in ten has a trident or a fishing rod, and a few a shell in the other hand,
      // which they always leave behind (vanilla Drowned.populateDefaultEquipmentSlots, finalizeSpawn).
      const drowned = m.type === 'drowned';
      if (drowned) armDrowned(m, r);
      const doors = r() < sm * 0.1;
      if (!drowned) m.canBreakDoors = doors;
      if (!drowned) populateArmor(m, env, sm);
      // vanilla Zombie.populateDefaultEquipmentSlots: an iron sword, spear or shovel, 1% (5% on Hard).
      if (!drowned && r() < (env.difficulty() === 'hard' ? 0.05 : 0.01)) {
        const n = Math.floor(r() * 6);
        m.setEquip('mainhand', { item: `blockbound:iron_${n === 0 ? 'sword' : n === 1 ? 'spear' : 'shovel'}`, count: 1 });
      }
      if (!drowned) enchantGear(m, env, sm);
      zombieAttributes(m, env, sm);
      break;
    }
    case 'slime': {
      // vanilla Slime.finalizeSpawn: 1, 2 or 4, and larger where it is more dangerous.
      let i = Math.floor(r() * 3);
      if (i < 2 && r() < 0.5 * sm) i++;
      m.variant = String(1 << i);
      m.health = m.maxHealth;
      m.extraVersion++;
      break;
    }
    case 'skeleton':
      // vanilla AbstractSkeleton.finalizeSpawn: armor, a bow, and item pickup.
      populateArmor(m, env, sm);
      m.setEquip('mainhand', { item: 'blockbound:bow', count: 1 });
      enchantGear(m, env, sm);
      m.canPickUpLoot = r() < 0.55 * sm;
      break;
    case 'spider': {
      // vanilla Spider.finalizeSpawn: 1 in 100 carries a skeleton.
      if (Math.floor(r() * 100) === 0 && reason !== 'jockey') {
        const rider = env.spawnFinalized('skeleton', m.x, m.y, m.z, m.yaw, 'jockey');
        rider.mount(m);
      }
      if (env.difficulty() === 'hard' && r() < 0.1 * sm) m.addEffect(randomSpiderEffect(r), -1, 0);
      break;
    }
    default:
      break;
  }
}

/**
 * Picking up items (vanilla Mob.equipItemIfPossible and
 * canReplaceCurrentItem): armor goes to its slot when it is better than
 * what is worn, anything else to the hand when the hand is empty or the new
 * item is a better weapon or tool. Returns the slot and how many it takes,
 * or null.
 */
export function pickupSlot(m: Mob, stack: ItemStack): { slot: EquipSlot; count: number } | null {
  const item = getItem(stack.item);
  if (!item) return null;
  let slot: EquipSlot = item.armor ? item.armor.slot : 'mainhand';
  let ok = canReplace(stack, m.equipment[slot] ?? null, slot);
  if (slot !== 'mainhand' && !ok) {
    slot = 'mainhand';
    ok = !m.equipment.mainhand;
  }
  if (!ok) return null;
  return { slot, count: slot === 'mainhand' ? stack.count : 1 };
}

/** What a drowned comes with (vanilla). */
export function armDrowned(m: Mob, r: () => number): void {
  if (r() > 0.9) m.setEquip('mainhand', { item: Math.floor(r() * 16) < 10 ? 'blockbound:trident' : 'blockbound:fishing_rod', count: 1 });
  if (r() < 0.03) m.setOffhand({ item: 'blockbound:nautilus_shell', count: 1 });
}

/** Is the new item worth swapping in (vanilla Mob.canReplaceCurrentItem)? */
export function canReplace(next: ItemStack, cur: ItemStack | null, slot: EquipSlot): boolean {
  if (!cur) return true;
  const n = getItem(next.item), c = getItem(cur.item);
  if (!n || !c) return false;
  const lessWorn = (next.damage ?? 0) < (cur.damage ?? 0);
  if (slot !== 'mainhand') {
    if (!n.armor || !c.armor) return false;
    if (n.armor.defense !== c.armor.defense) return n.armor.defense > c.armor.defense;
    if (n.armor.toughness !== c.armor.toughness) return n.armor.toughness > c.armor.toughness;
    return lessWorn;
  }
  // (vanilla: a trident before everything but another that is less worn.)
  if (c.tool?.kind === 'trident') return n.tool?.kind === 'trident' && lessWorn;
  if (n.tool?.kind === 'trident') return true;
  const isSword = (i: typeof n) => i.tool?.kind === 'sword';
  const isDigger = (i: typeof n) => i.tool && ['pickaxe', 'axe', 'shovel', 'hoe'].includes(i.tool.kind);
  if (isSword(n)) {
    if (!isSword(c)) return true;
    if (n.tool!.attackDamage !== c.tool!.attackDamage) return n.tool!.attackDamage > c.tool!.attackDamage;
    return lessWorn;
  }
  if (next.item === 'blockbound:bow' && cur.item === 'blockbound:bow') return lessWorn;
  if (isDigger(n)) {
    if (c.block) return true;
    if (isDigger(c)) {
      if (n.tool!.attackDamage !== c.tool!.attackDamage) return n.tool!.attackDamage > c.tool!.attackDamage;
      return lessWorn;
    }
  }
  return false;
}
