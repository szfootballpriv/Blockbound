/**
 * Mob types and their stats, shared by the server (simulation) and the
 * client (models, sounds, picking). Sizes, health, speeds, attack values and
 * spawn rules follow the current Java Edition attributes; models, textures
 * and sounds are this game's own.
 */
export type MobType = 'pig' | 'cow' | 'sheep' | 'chicken' | 'zombie' | 'spider' | 'skeleton'
  | 'husk' | 'drowned' | 'stray' | 'cave_spider';
export const MOB_TYPES: readonly MobType[] = ['pig', 'cow', 'sheep', 'chicken', 'zombie', 'spider', 'skeleton', 'husk', 'drowned', 'stray', 'cave_spider'];

/** Monster families: variants share their family's code (vanilla class hierarchy: Husk and Drowned extend Zombie, ...). */
export type MobFamily = 'zombie' | 'skeleton' | 'spider';

export type MobCategory = 'creature' | 'monster';

export interface MobDef {
  type: MobType;
  /** The family a monster belongs to (zombie for husks and drowned), or null for animals. */
  family: MobFamily | null;
  /** Drawn this much larger than its family's model (vanilla scale: husk 1.0625, cave spider 0.7). */
  scale: number;
  /** Swims through water after targets instead of walking the bottom (drowned). */
  swims: boolean;
  displayName: string;
  category: MobCategory;
  maxHealth: number;
  /** Bounding box width and height in blocks (vanilla EntityType.sized). */
  width: number;
  height: number;
  eyeHeight: number;
  /** Movement speed attribute (blocks per tick before friction scaling). */
  speed: number;
  /** Melee damage in half-hearts (vanilla attack_damage). */
  attack: number;
  /** Armor points (vanilla armor attribute). */
  armor: number;
  /** How far the mob looks for targets (vanilla follow_range). */
  followRange: number;
  /** Speed multiplier while fleeing after being hurt (vanilla PanicGoal). */
  panicSpeed: number;
  /** Items that make it follow a player holding them (vanilla TemptGoal), with the speed multiplier. */
  tempt: readonly string[];
  /** Breeding food (vanilla Animal.isFood): fed to make it fall in love or grow. */
  food: readonly string[];
  temptSpeed: number;
  /** Burns in daylight (vanilla Zombie/Skeleton isSunSensitive). */
  sunBurns: boolean;
  /** Can climb walls (vanilla Spider). */
  climbs: boolean;
  /** Undead: breathes under water (vanilla MobType.UNDEAD canBreatheUnderwater). */
  undead: boolean;
  /** Takes no fall damage (vanilla Chicken flaps its wings). */
  noFallDamage: boolean;
  /** Not caught or hurt by sweet berry bushes (vanilla: foxes and bees). */
  bushProof: boolean;
  /** Ticks between ambient sounds on average (vanilla getAmbientSoundInterval). */
  ambientInterval: number;
  /** Where a rider sits, above the feet and behind the centre (vanilla passenger attachment). */
  seatHeight: number;
  seatBack: number;
  /** How far below its own feet it sits on a vehicle (vanilla ridingOffset: -0.7 for zombies and skeletons). */
  ridingOffset: number;
  /** Spawn egg colours: shell and spots (0xRRGGBB, close to vanilla's so eggs read at a glance). */
  eggColours: [number, number];
}

/** Held and worn item slots (vanilla EquipmentSlot without the offhand). */
export const EQUIP_SLOTS = ['mainhand', 'head', 'chest', 'legs', 'feet'] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];
export const ARMOR_EQUIP_SLOTS = ['head', 'chest', 'legs', 'feet'] as const;

function def(d: Partial<MobDef> & Pick<MobDef, 'type' | 'displayName' | 'category' | 'maxHealth' | 'width' | 'height' | 'speed'>): MobDef {
  return {
    family: null, scale: 1, swims: false, eyeHeight: d.height * 0.85, attack: 0, armor: 0, followRange: 16, panicSpeed: 1.25, tempt: [], food: [], temptSpeed: 1,
    sunBurns: false, climbs: false, undead: false, noFallDamage: false, bushProof: false, ambientInterval: 80,
    seatHeight: d.height, seatBack: 0, ridingOffset: 0, eggColours: [0xcccccc, 0x666666], ...d,
  };
}

export const MOBS: Record<MobType, MobDef> = {
  pig: def({ type: 'pig', eggColours: [0xf0a5a2, 0xdb635f], displayName: 'Pig', category: 'creature', maxHealth: 10, width: 0.9, height: 0.9, speed: 0.25, panicSpeed: 1.25, tempt: ['blockbound:carrot', 'blockbound:potato'], food: ['blockbound:carrot', 'blockbound:potato'], temptSpeed: 1.2 }),
  cow: def({ type: 'cow', eggColours: [0x443626, 0xa1a1a1], displayName: 'Cow', category: 'creature', maxHealth: 10, width: 0.9, height: 1.4, eyeHeight: 1.3, speed: 0.2, panicSpeed: 2, tempt: ['blockbound:wheat'], food: ['blockbound:wheat'], temptSpeed: 1.25 }),
  sheep: def({ type: 'sheep', eggColours: [0xe7e7e7, 0xffb5b5], displayName: 'Sheep', category: 'creature', maxHealth: 8, width: 0.9, height: 1.3, eyeHeight: 1.235, speed: 0.23, panicSpeed: 1.25, tempt: ['blockbound:wheat'], food: ['blockbound:wheat'], temptSpeed: 1.1 }),
  chicken: def({ type: 'chicken', eggColours: [0xa1a1a1, 0xff0000], displayName: 'Chicken', category: 'creature', maxHealth: 4, width: 0.4, height: 0.7, eyeHeight: 0.644, speed: 0.25, panicSpeed: 1.4, tempt: ['blockbound:wheat_seeds'], food: ['blockbound:wheat_seeds'], temptSpeed: 1, noFallDamage: true, seatHeight: 0.7, seatBack: 0.1 }),
  zombie: def({ type: 'zombie', eggColours: [0x00afaf, 0x799c65], displayName: 'Zombie', category: 'monster', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.74, speed: 0.23, attack: 3, armor: 2, followRange: 35, sunBurns: true, undead: true, ridingOffset: -0.7 }),
  spider: def({ type: 'spider', eggColours: [0x342d27, 0xa80e0e], displayName: 'Spider', category: 'monster', maxHealth: 16, width: 1.4, height: 0.9, eyeHeight: 0.65, speed: 0.3, attack: 2, climbs: true, seatHeight: 0.765 }),
  skeleton: def({ type: 'skeleton', eggColours: [0xc1c1c1, 0x494949], displayName: 'Skeleton', category: 'monster', maxHealth: 20, width: 0.6, height: 1.99, eyeHeight: 1.74, speed: 0.25, sunBurns: true, undead: true, ridingOffset: -0.7 }),
  // Variants (vanilla Husk, Drowned, Stray, CaveSpider): their family's stats with these differences.
  husk: def({ type: 'husk', eggColours: [0x797061, 0xe6cc94], displayName: 'Husk', category: 'monster', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.74, speed: 0.23, attack: 3, armor: 2, followRange: 35, undead: true, ridingOffset: -0.7, scale: 1.0625 }),
  drowned: def({ type: 'drowned', eggColours: [0x8ff1d7, 0x799c65], displayName: 'Drowned', category: 'monster', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.74, speed: 0.23, attack: 3, armor: 2, followRange: 35, sunBurns: true, undead: true, ridingOffset: -0.7, swims: true }),
  stray: def({ type: 'stray', eggColours: [0x617677, 0xdde4e3], displayName: 'Stray', category: 'monster', maxHealth: 20, width: 0.6, height: 1.99, eyeHeight: 1.74, speed: 0.25, sunBurns: true, undead: true, ridingOffset: -0.7 }),
  cave_spider: def({ type: 'cave_spider', eggColours: [0x0c424e, 0xa80e0e], displayName: 'Cave Spider', category: 'monster', maxHealth: 12, width: 0.7, height: 0.5, eyeHeight: 0.45, speed: 0.3, attack: 2, climbs: true, seatHeight: 0.4, scale: 0.7 }),
};
MOBS.zombie.family = MOBS.husk.family = MOBS.drowned.family = 'zombie';
MOBS.skeleton.family = MOBS.stray.family = 'skeleton';
MOBS.spider.family = MOBS.cave_spider.family = 'spider';

/** A mob's family, or its own type for animals. */
export function familyOf(type: MobType): MobFamily | MobType {
  return MOBS[type].family ?? type;
}

/** Mob state flags sent to clients. */
export const MOB_ON_FIRE = 1;
export const MOB_SHEARED = 2;
/** Hostile and chasing a target: zombies raise their arms (vanilla isAggressive). */
export const MOB_AGGRESSIVE = 4;
export const MOB_CLIMBING = 8;
export const MOB_BABY = 16;
/** A skeleton drawing its bow. */
export const MOB_DRAWING = 32;
/** Under an invisibility effect: only worn items show. */
export const MOB_INVISIBLE = 64;
/** Turning into another mob (a zombie drowning into a drowned): it shakes (vanilla isUnderWaterConverting). */
export const MOB_CONVERTING = 128;

/** Entity reach for attacking (vanilla entity_interaction_range: 3, creative 5). */
export function entityReach(creative: boolean): number {
  return creative ? 5 : 3;
}

/**
 * Damage after armor (vanilla CombatRules.getDamageAfterAbsorb):
 * each armor point blocks 4%, reduced against big hits, at most 80%.
 */
export function damageAfterArmor(damage: number, armor: number, toughness = 0): number {
  const f = 2 + toughness / 4;
  const g = Math.max(0, Math.min(20, Math.max(armor - damage / f, armor * 0.2)));
  return damage * (1 - g / 25);
}

/**
 * Player attack damage (vanilla Player.attack): the weapon's damage scaled by
 * the attack strength f as 0.2 + 0.8 f^2; a critical hit (falling, f > 0.9,
 * not sprinting) multiplies it by 1.5.
 */
export function playerAttackDamage(base: number, strength: number, critical: boolean): number {
  const d = base * (0.2 + strength * strength * 0.8);
  return critical ? d * 1.5 : d;
}

/**
 * Does using `item` on a mob of `type` act on the mob rather than being used
 * as usual (vanilla Mob.interact returning a consuming result on the client)?
 * Shears on sheep, a bucket on a cow, dye on sheep, a spawn egg on an animal
 * of its own kind, and breeding food on its animal. Shared by the client (to
 * not eat the carrot it is feeding to a pig) and the server.
 */
export function itemActsOnMob(item: string | null, type: MobType): boolean {
  if (!item) return false;
  if (item === 'blockbound:shears' || item.endsWith('_dye')) return type === 'sheep';
  if (item === 'blockbound:bucket') return type === 'cow';
  if (item.endsWith('_spawn_egg')) return item === `blockbound:${type}_spawn_egg` && MOBS[type].category === 'creature';
  return MOBS[type].food.includes(item);
}
