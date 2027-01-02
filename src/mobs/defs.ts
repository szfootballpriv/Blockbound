/**
 * Mob types and their stats, shared by the server (simulation) and the
 * client (models, sounds, picking). Sizes, health, speeds, attack values and
 * spawn rules follow the current Java Edition attributes; models, textures
 * and sounds are this game's own.
 */
import { DRAGON_HEALTH } from './dragon';
import { STEW_FLOWERS } from '../inventory/stew';
import { cookedWildMeat, rawWildMeat } from '../inventory/wildMeat';
import { CARTS, CART_HEIGHT, CART_SEAT, CART_TYPES, CART_WIDTH, type CartDef, type CartType } from './carts';
import { PROP_TYPES, type Prop, type PropType } from './props';
import { BOAT_TYPES, CRAFTS, CRAFT_TYPES, boatOf, type BoatType, type CraftDef, type CraftType } from './crafts';
/** What horse armor is made of (vanilla horse armor items). */
export const HORSE_ARMOR_MATERIALS = ['leather', 'copper', 'iron', 'golden', 'diamond', 'netherite'] as const;
export type HorseArmorMaterial = (typeof HORSE_ARMOR_MATERIALS)[number];

export type MobType = 'pig' | 'cow' | 'sheep' | 'chicken' | 'zombie' | 'spider' | 'skeleton'
  | 'husk' | 'drowned' | 'stray' | 'cave_spider' | 'wolf' | 'rabbit' | 'fox' | 'cat' | 'ocelot' | 'parrot' | 'goat' | 'polar_bear' | 'armadillo' | 'panda' | 'frog' | 'tadpole' | 'bat' | 'horse' | 'donkey' | 'mule' | 'skeleton_horse' | 'llama' | 'trader_llama' | 'camel'
  | 'cod' | 'salmon' | 'tropical_fish' | 'pufferfish' | 'squid' | 'glow_squid' | 'dolphin' | 'turtle' | 'axolotl' | 'bee'
  | 'slime' | 'silverfish' | 'bogged' | 'witch' | 'villager' | 'zombie_villager' | 'wandering_trader'
  | 'ghast' | 'blaze' | 'wither_skeleton' | 'magma_cube' | 'zombified_piglin' | 'piglin' | 'piglin_brute' | 'hoglin' | 'zoglin' | 'strider' | 'enderman' | 'happy_ghast' | 'phantom' | 'endermite'
  | 'creeper' | 'mooshroom' | 'parched' | 'frostbite' | 'snow_golem' | 'ravager' | 'creaking' | 'wither'
  | 'camel_husk' | 'zombie_horse' | 'illusioner' | 'giant' | 'copper_golem' | 'allay' | 'sniffer' | 'nautilus' | 'zombie_nautilus' | 'sulfur_cube'
  | 'iron_golem' | 'pillager' | 'vindicator' | 'evoker' | 'vex' | 'guardian' | 'elder_guardian' | 'warden' | 'breeze'
  | 'shulker' | 'ender_dragon' | ThingType
  | WildType | CraftType | CartType | 'mannequin';
/** What moves about and can be struck, but was never alive: crystals of the End, and what shulkers shoot. */
export const THING_TYPES = ['end_crystal', 'shulker_bullet', ...PROP_TYPES] as const;
export type ThingType = (typeof THING_TYPES)[number];
/** The wildlife of Stage 8.6: this game's own, not in Java Edition. */
export const WILD_TYPES = ['lion', 'tiger', 'leopard', 'cheetah', 'bear', 'elephant', 'giraffe', 'gorilla', 'hyena', 'bison', 'hippo', 'crocodile', 'shark', 'rhino', 'jaguar', 'anaconda', 'orca', 'eagle', 'blue_whale', 'snow_leopard', 'elephant_seal'] as const;
export type WildType = (typeof WILD_TYPES)[number];
/** Those of them that come in two looks. */
export const WILD_VARIANTS: Partial<Record<string, readonly string[]>> = { lion: ['male', 'female'], gorilla: ['silverback', 'black', 'blackback'], elephant: ['bull', 'cow'], jaguar: ['spotted', 'black'], elephant_seal: ['bull', 'cow'] };
/** Looks that are stronger than the rest of their kind: a black jaguar is a match for a lion. */
export const STRONGER: Partial<Record<string, Partial<Record<string, { health: number; attack: number }>>>> = { jaguar: { black: { health: 52, attack: 15 } } };
/** Monsters by kind that live on Peaceful all the same and do no harm there (vanilla since 26.2). */
export const PEACEABLE: ReadonlySet<MobType> = new Set<MobType>(['piglin', 'hoglin', 'shulker', 'ender_dragon', 'sulfur_cube']);
export const MOB_TYPES: readonly MobType[] = ['pig', 'cow', 'sheep', 'chicken', 'zombie', 'spider', 'skeleton', 'husk', 'drowned', 'stray', 'cave_spider', 'wolf', 'rabbit', 'fox', 'cat', 'ocelot', 'parrot', 'goat', 'polar_bear', 'armadillo', 'panda', 'frog', 'tadpole', 'bat', 'horse', 'donkey', 'mule', 'skeleton_horse', 'llama', 'trader_llama', 'camel', 'cod', 'salmon', 'tropical_fish', 'pufferfish', 'squid', 'glow_squid', 'dolphin', 'turtle', 'axolotl', 'bee', 'slime', 'silverfish', 'bogged', 'witch', 'villager', 'zombie_villager', 'wandering_trader', 'ghast', 'blaze', 'wither_skeleton', 'magma_cube', 'zombified_piglin', 'piglin', 'piglin_brute', 'hoglin', 'zoglin', 'strider', 'enderman', 'happy_ghast', 'phantom', 'endermite', 'iron_golem', 'pillager', 'vindicator', 'evoker', 'vex', 'guardian', 'elder_guardian', 'warden', 'breeze', 'shulker', ...WILD_TYPES,
  'creeper', 'mooshroom', 'parched', 'frostbite', 'snow_golem', 'ravager', 'creaking', 'wither',
  'camel_husk', 'zombie_horse', 'illusioner', 'giant', 'copper_golem', 'allay', 'sniffer', 'nautilus', 'zombie_nautilus', 'sulfur_cube'];
/** Those with a spawn egg: illusioners and giants come by command only (vanilla). */
export const EGG_TYPES: readonly MobType[] = [...MOB_TYPES.filter((t) => t !== 'illusioner' && t !== 'giant'), 'ender_dragon'];
/** Tameable mounts among the dead: they come at night with the monsters, and go again unless somebody made them their own. */
export const STRAYS: ReadonlySet<MobType> = new Set<MobType>(['camel_husk', 'zombie_horse']);
/** Everything that is kept and sent as a mob: the living, the craft and the carts. */
export const BODY_TYPES: readonly MobType[] = [...MOB_TYPES, ...CRAFT_TYPES, ...BOAT_TYPES, ...CART_TYPES, 'ender_dragon', 'mannequin', ...THING_TYPES];

/** Monster families: variants share their family's code (vanilla class hierarchy: Husk and Drowned extend Zombie, ...). */
export type MobFamily = 'camel' | 'nautilus' | 'cow' | 'zombie' | 'skeleton' | 'spider' | 'horse' | 'llama' | 'slime' | 'piglin' | 'hoglin';

/** vanilla MobCategory: animals, monsters, and bats, which come and go; villagers and traders ('misc') belong to none and stay. */
export type MobCategory = 'misc' | 'creature' | 'monster' | 'ambient' | 'water_creature' | 'water_ambient' | 'underground_water' | 'axolotls';

/** An animal players ride (vanilla AbstractHorse and its kin). */
export interface MountDef {
  /** How many can sit on it. */
  seats: number;
  /** Takes a saddle, and obeys its rider once it wears one. */
  saddle: boolean;
  /** What it wears on its body: horse armor, a carpet, or nothing. */
  armor: 'horse' | 'carpet' | 'harness' | 'nautilus' | null;
  /** Can carry a chest. */
  chest: boolean;
  /** Wild ones must be ridden until they give in: the most temper they can have (vanilla getMaxTemper), or 0 for those nobody tames so. */
  temper: number;
  /** Takes any rider from birth, as if tame (camels). */
  gentle?: boolean;
  /** Not to be sat on without a saddle (striders, pigs); true or absent: it may. */
  bare?: boolean;
  /** A charged jump is a dash forward, with a pause between dashes (camels). */
  dash?: boolean;
}

/** Those that go where a stick with their food on it leads them, and nowhere without one (vanilla ItemBasedSteering). `wears`: what a wave of it costs the stick. */
export const LED_BY: Partial<Record<MobType, { stick: string; wears: number }>> = {
  pig: { stick: 'blockbound:carrot_on_a_stick', wears: 7 },
  strider: { stick: 'blockbound:warped_fungus_on_a_stick', wears: 1 },
};

/** How far a camel's seat, head and body sink when it kneels (vanilla Camel.SITTING_HEIGHT_DIFFERENCE). */
export const KNEEL_DROP = 1.43;

/**
 * Where rider number `seat` of a mount sits, back from its middle and up
 * from its feet: slid back and up a little as a horse rears (vanilla
 * positionRider), down with a kneeling camel, which has room for a second
 * rider behind the hump.
 */
export function seatOffset(type: MobType, seat: number, rear: number, kneel: number, aboard = 1): { back: number; up: number; /** To the right. */ side?: number } {
  const d = MOBS[type];
  if (type === 'happy_ghast') return { back: [-1.7, 0, 1.7, 0][seat] ?? 0, up: d.seatHeight, side: [0, -1.7, 0, 1.7][seat] ?? 0 };
  // (In a boat one alone sits in the middle, and moves forward for a second: vanilla AbstractBoat.getPassengerAttachmentPoint.)
  if (d.craft) { const [side, up, back] = d.craft.seats[seat] ?? d.craft.seats[0]; return { side, up, back: d.craft.rows && aboard > 1 && seat === 0 ? back - 0.2 : back }; }
  if (type === 'camel' || type === 'camel_husk') return { back: seat === 0 ? -0.5 : 0.7, up: d.seatHeight - KNEEL_DROP * kneel };
  return { back: d.seatBack + 0.7 * rear, up: d.seatHeight + 0.15 * rear };
}

export interface MobDef {
  type: MobType;
  /** The family a monster belongs to (zombie for husks and drowned), or null for animals. */
  family: MobFamily | null;
  /** Drawn this much larger than its family's model (vanilla scale: husk 1.0625, cave spider 0.7). */
  scale: number;
  /** Swims through water after targets instead of walking the bottom (drowned). */
  swims: boolean;
  /**
   * Moves in water with vanilla's SmoothSwimmingMoveControl: a 'fish' lives
   * there and flops about on land, the 'amphibious' go in and out. Neither drowns.
   */
  swimmer: 'fish' | 'amphibious' | null;
  /** How large a baby is next to a grown one. */
  babyScale: number;
  /** Spawns as monsters do, yet nobody has a reason to fight it. */
  harmless?: boolean;
  /** Turns at once and gathers way like a fish (vanilla FishMoveControl). */
  darts: boolean;
  /** Swims with the strength of its own speed, and breathes air (dolphins). */
  dolphin: boolean;
  /** Drifts where its own pulses take it, with no path in mind (squid). */
  drifts: boolean;
  /** Has young ones that grow up, though it is no land animal (vanilla AgeableWaterCreature). */
  young: boolean;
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
  /** Fire and lava do it no harm (vanilla fireImmune). */
  fireImmune: boolean;
  /** How much of a knock it swallows, 0 to 1 (vanilla knockback_resistance). */
  steady: number;
  /** Blocks it can fall unharmed (vanilla safe_fall_distance). */
  safeFall: number;
  /** Takes no fall damage (vanilla #fall_damage_immune). */
  noFallDamage: boolean;
  /** Beats its wings to sink slowly (vanilla Chicken.aiStep). */
  flutters: boolean;
  /** Speed in the air for mobs that fly (vanilla flying_speed); 0: it cannot. */
  flySpeed: number;
  /** Floats: only its own pushes move it, and it never lands (vanilla Ghast.travel). */
  floats: boolean;
  /** Goes through walls as if they were air (vanilla Vex noPhysics). */
  ghostly: boolean;
  /** Water hurts it (vanilla isSensitiveToWater). */
  hatesWater: boolean;
  /** Stands and walks on lava (vanilla Strider.canStandOnFluid). */
  lavaWalker: boolean;
  /** Leaves this much experience (0: what is usual for its kind). */
  xp: number;
  /** Hangs in the air wherever it is (vanilla setNoGravity: bees). */
  hovers: boolean;
  /** Not caught or hurt by sweet berry bushes (vanilla: foxes and bees). */
  bushProof: boolean;
  /** Not caught in cobwebs (vanilla Spider.makeStuckInBlock). */
  webProof: boolean;
  /** Ticks between ambient sounds on average (vanilla getAmbientSoundInterval). */
  ambientInterval: number;
  /** Where a rider sits, above the feet and behind the centre (vanilla passenger attachment). */
  seatHeight: number;
  /** Players can ride it: how it is saddled, tamed and loaded; null for everything else. */
  mount: MountDef | null;
  /** Takes a lead (vanilla canBeLeashed), and how fast it follows on one. */
  leashable: boolean;
  leashSpeed: number;
  /** How high a ledge it walks up without jumping (vanilla step_height: horses a whole block). */
  stepHeight: number;
  /** Share of a fall beyond the safe height that hurts (vanilla fall_damage_multiplier: horses half). */
  fallDamage: number;
  seatBack: number;
  /** How far below its own feet it sits on a vehicle (vanilla ridingOffset: -0.7 for zombies and skeletons). */
  ridingOffset: number;
  /** Spawn egg colours: shell and spots (0xRRGGBB, close to vanilla's so eggs read at a glance). */
  eggColours: [number, number];
  /** Gets about by hopping only (vanilla Rabbit). */
  hops: boolean;
  /** Can be tamed (vanilla TamableAnimal), and its max health once tamed (wolves: 40). */
  tameable: boolean;
  /** What tames a wild one (vanilla: bones for wolves, raw fish for cats). */
  tameItems: readonly string[];
  tameHealth: number;
  /** A boat or a submarine: no animal at all, but it moves, is ridden and is kept like one. */
  craft: CraftDef | null;
  /** A minecart: like a craft, but it goes on rails. */
  cart: CartDef | null;
  /** Goes its own way through everything, wherever players are, and by no portal (the Ender Dragon). */
  boss: boolean;
  /** Not alive (see THING_TYPES). */
  thing: boolean;
  /** One of the wildlife: does players no harm at all on Peaceful. */
  wild: boolean;
  /** Of the wildlife: the most it does at a sprint in blocks a second, for how many ticks, and how far its nose is ahead of its middle. */
  sprint: number; stamina: number; nose: number;
  /** Of the longest of them: how far the body goes on behind its middle, so that it can be struck there too. */
  tail: number;
  /** Of the wildlife that swims: how fast, in blocks a second, at its ease and after something. */
  swim: readonly [number, number];
  /** Ticks from one blow of a wild animal to its next. */
  attackEvery: number;
  /** Most it turns in a tick while walking, in degrees: heavy animals wheel round, others spin at once. */
  turn: number;
  /** Blocks it may spawn on, by name (vanilla spawn rule tags); animals default to grass blocks. */
  spawnOn: readonly string[];
}

/** vanilla ItemTags.MEAT. */
export const MEAT: readonly string[] = ['beef', 'chicken', 'cooked_beef', 'cooked_chicken', 'cooked_mutton', 'cooked_porkchop', 'cooked_rabbit', 'mutton', 'porkchop', 'rabbit', 'rotten_flesh']
  .map((n) => `blockbound:${n}`);
/** vanilla ItemTags.WOLF_FOOD: meat, fish and rabbit stew; and the meat of the wildlife. */
export const WOLF_FOOD: readonly string[] = [...MEAT, ...['cod', 'cooked_cod', 'salmon', 'cooked_salmon', 'tropical_fish', 'pufferfish', 'rabbit_stew'].map((n) => `blockbound:${n}`), ...rawWildMeat(), ...cookedWildMeat()];

/** Wolf coats (vanilla WolfVariants), each from its biome; pale everywhere else. */
export const WOLF_VARIANTS = ['pale', 'woods', 'ashen', 'black', 'chestnut', 'rusty', 'spotted', 'striped', 'snowy'] as const;
export type WolfVariant = (typeof WOLF_VARIANTS)[number];
/**
 * vanilla wolf_variant spawn biomes: woods in forests, ashen in snowy taiga,
 * rusty in sparse jungle, spotted on savanna plateaus, striped in wooded
 * badlands, pale in taiga and elsewhere. Black (old-growth pine taiga),
 * chestnut (old-growth spruce taiga) and snowy (groves) come from biomes
 * this world does not generate yet.
 */
export function wolfVariantFor(biome: string): WolfVariant {
  switch (biome) {
    case 'forest': return 'woods';
    case 'snowy_taiga': return 'ashen';
    case 'sparse_jungle': return 'rusty';
    case 'savanna_plateau': return 'spotted';
    case 'wooded_badlands': return 'striped';
    case 'old_growth_pine_taiga': return 'black';
    case 'old_growth_spruce_taiga': return 'chestnut';
    case 'grove': return 'snowy';
    default: return 'pale';
  }
}

/** Rabbit coats (vanilla Rabbit.Variant), without the killer rabbit (vanilla makes it only by command). */
export const RABBIT_VARIANTS = ['brown', 'white', 'black', 'white_splotched', 'gold', 'salt'] as const;
export type RabbitVariant = (typeof RABBIT_VARIANTS)[number];
/** vanilla Rabbit.getRandomRabbitVariant: white or splotched in the snow, gold in deserts, else brown, salt or black. */
export function rabbitVariantFor(biome: string, rand: () => number): RabbitVariant {
  const i = Math.floor(rand() * 100);
  if (/^(snowy_|frozen_|deep_frozen_|jagged_peaks|grove)/.test(biome)) return i < 80 ? 'white' : 'white_splotched';
  if (biome === 'desert') return 'gold';
  return i < 50 ? 'brown' : i < 90 ? 'salt' : 'black';
}

/** vanilla ItemTags.CAT_FOOD and OCELOT_FOOD. */
export const CAT_FOOD: readonly string[] = ['blockbound:cod', 'blockbound:salmon'];
/** Cat coats (vanilla CatVariants). */
export const CAT_VARIANTS = ['tabby', 'black', 'red', 'siamese', 'british_shorthair', 'calico', 'persian', 'ragdoll', 'white', 'jellie', 'all_black'] as const;
export type CatVariant = (typeof CAT_VARIANTS)[number];
/** Any coat alike, but the all-black one only under a full moon (vanilla cat_variant spawn conditions). */
export function catVariantFor(fullMoon: boolean, rand: () => number): CatVariant {
  return CAT_VARIANTS[Math.floor(rand() * (CAT_VARIANTS.length - (fullMoon ? 0 : 1)))];
}

/** vanilla ItemTags.PARROT_FOOD, the seeds this game has. */
export const PARROT_FOOD: readonly string[] = ['wheat_seeds', 'melon_seeds', 'pumpkin_seeds', 'beetroot_seeds', 'torchflower_seeds', 'pitcher_pod'].map((n) => `blockbound:${n}`);
/** Parrot plumages, each as likely (vanilla Parrot.Variant). */
export const PARROT_VARIANTS = ['red_blue', 'blue', 'green', 'yellow_blue', 'gray'] as const;
export type ParrotVariant = (typeof PARROT_VARIANTS)[number];

/** Panda genes, which are also the personalities (vanilla Panda.Gene). */
export const PANDA_GENES = ['normal', 'lazy', 'worried', 'playful', 'brown', 'weak', 'aggressive'] as const;
export type PandaGene = (typeof PANDA_GENES)[number];

/** Frog kinds (vanilla FrogVariants), by where it spawned or grew up. */
export const FROG_VARIANTS = ['temperate', 'warm', 'cold'] as const;
export type FrogVariant = (typeof FROG_VARIANTS)[number];
/** vanilla #spawns_warm_variant_frogs and #spawns_cold_variant_frogs. */
export function frogVariantFor(biome: string): FrogVariant {
  if (/^(snowy_|frozen_|deep_frozen_|jagged_peaks$|ice_spikes$|grove$|deep_dark$|the_end$|end_|small_end_)/.test(biome)) return 'cold';
  return /^(desert|warm_ocean|mangrove_swamp|nether_wastes|soul_sand_valley|basalt_deltas|crimson_forest|warped_forest)$|savanna|jungle|badlands/.test(biome) ? 'warm' : 'temperate';
}

/** Pigs, cows and chickens of warm and cold lands (vanilla PigVariants, CowVariants and ChickenVariants). */
export type FarmVariant = FrogVariant;
export const FARM_ANIMALS: ReadonlySet<string> = new Set(['pig', 'cow', 'chicken']);
/** vanilla #spawns_cold_variant_farm_animals and #spawns_warm_variant_farm_animals: a wider reach than the frogs'. */
export function farmVariantFor(biome: string): FarmVariant {
  if (/^(cold_ocean|deep_cold_ocean|old_growth_pine_taiga|old_growth_spruce_taiga|taiga|stony_peaks|dappled_forest|ice_caves)$|^windswept_(forest|gravelly_hills|hills)$/.test(biome)) return 'cold';
  return /^(deep_)?lukewarm_ocean$/.test(biome) ? 'warm' : frogVariantFor(biome);
}
/** What a hen of each kind lays, and what hatches from it. */
export const EGG_OF: Record<string, string> = { warm: 'blockbound:brown_egg', cold: 'blockbound:blue_egg' };
export const CHICK_OF: Record<string, FarmVariant> = { 'blockbound:egg': 'temperate', 'blockbound:brown_egg': 'warm', 'blockbound:blue_egg': 'cold' };
/** (Kept together with the frogs'.) */
export function isFarmVariant(v: unknown): v is FarmVariant {
  return v === 'temperate' || v === 'warm' || v === 'cold';
}

/** Fox kinds (vanilla Fox.Variant): snow foxes where it is cold. */
export const FOX_VARIANTS = ['red', 'snow'] as const;
export type FoxVariant = (typeof FOX_VARIANTS)[number];
/** vanilla #spawns_snow_foxes. */
export function foxVariantFor(biome: string): FoxVariant {
  return /^(snowy_|frozen_|deep_frozen_|jagged_peaks|ice_spikes|grove)/.test(biome) ? 'snow' : 'red';
}

/** vanilla ItemTags.HORSE_FOOD and HORSE_TEMPT_ITEMS. */
export const HORSE_FOOD: readonly string[] = ['wheat', 'sugar', 'hay_block', 'apple', 'carrot', 'golden_carrot', 'golden_apple'].map((n) => `blockbound:${n}`);
export const HORSE_TEMPT: readonly string[] = ['blockbound:golden_carrot', 'blockbound:golden_apple'];
/** vanilla ItemTags.LLAMA_FOOD, LLAMA_TEMPT_ITEMS and CAMEL_FOOD. */
export const LLAMA_FOOD: readonly string[] = ['blockbound:wheat', 'blockbound:hay_block'];
export const LLAMA_TEMPT: readonly string[] = ['blockbound:hay_block'];
export const CAMEL_FOOD: readonly string[] = ['blockbound:cactus'];
export const LLAMA_COLOURS = ['creamy', 'white', 'brown', 'gray'] as const;
export type LlamaColour = (typeof LLAMA_COLOURS)[number];
/** Horse coats and the white markings over them (vanilla Variant and Markings); a horse's variant is `coat_marking`. */
export const HORSE_COLOURS = ['white', 'creamy', 'chestnut', 'brown', 'black', 'gray', 'dark_brown'] as const;
export type HorseColour = (typeof HORSE_COLOURS)[number];
export const HORSE_MARKINGS = ['none', 'white', 'white_field', 'white_dots', 'black_dots'] as const;
export type HorseMarking = (typeof HORSE_MARKINGS)[number];
/** A horse variant's coat and marking (anything unknown is a plain chestnut). */
export function horseCoat(variant: string | undefined): [HorseColour, HorseMarking] {
  const [c, m] = (variant ?? '').split(':');
  return [(HORSE_COLOURS as readonly string[]).includes(c) ? c as HorseColour : 'chestnut', (HORSE_MARKINGS as readonly string[]).includes(m) ? m as HorseMarking : 'none'];
}

/** Axolotl colours (vanilla Axolotl.Variant): the last only ever by breeding, one time in 1200. */
export const AXOLOTL_VARIANTS = ['lucy', 'wild', 'gold', 'cyan', 'blue'] as const;
export type AxolotlVariant = (typeof AXOLOTL_VARIANTS)[number];

/** Salmon come in three sizes (vanilla Salmon.Variant, weights 30, 50 and 15). */
export const SALMON_SIZES = ['small', 'medium', 'large'] as const;
/** What fits in a water bucket, and the bucket it makes (vanilla Bucketable). */
export const BUCKETS: Partial<Record<MobType, string>> = {
  tadpole: 'blockbound:tadpole_bucket', cod: 'blockbound:cod_bucket', salmon: 'blockbound:salmon_bucket', tropical_fish: 'blockbound:tropical_fish_bucket', pufferfish: 'blockbound:pufferfish_bucket',
  axolotl: 'blockbound:axolotl_bucket', sulfur_cube: 'blockbound:sulfur_cube_bucket',
};
/** vanilla #nautilus_food. */
export const NAUTILUS_FOOD: readonly string[] = ['cod', 'cooked_cod', 'salmon', 'cooked_salmon', 'pufferfish', 'tropical_fish', 'cod_bucket', 'salmon_bucket', 'pufferfish_bucket', 'tropical_fish_bucket'].map((n) => `blockbound:${n}`);
/** vanilla ItemTags.FISHES, which dolphins like. */
export const FISHES: readonly string[] = ['cod', 'cooked_cod', 'salmon', 'cooked_salmon', 'pufferfish', 'tropical_fish'].map((n) => `blockbound:${n}`);

/** The colours of dyes in vanilla's order. */
const DYES = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'] as const;
/** Tropical fish patterns, six on the small body and six on the large (vanilla TropicalFish.Pattern). */
export const TROPICAL_PATTERNS = ['kob', 'sunstreak', 'snooper', 'dasher', 'brinely', 'spotty', 'flopper', 'stripey', 'glitter', 'blockfish', 'betty', 'clayfish'] as const;
export type TropicalPattern = (typeof TROPICAL_PATTERNS)[number];
/** The 22 kinds nine in ten tropical fish belong to (vanilla COMMON_VARIANTS): pattern:body:markings. */
export const COMMON_TROPICAL = [
  'stripey:orange:gray', 'flopper:gray:gray', 'flopper:gray:blue', 'clayfish:white:gray', 'sunstreak:blue:gray', 'kob:orange:white', 'spotty:pink:light_blue', 'blockfish:purple:yellow',
  'clayfish:white:red', 'spotty:white:yellow', 'glitter:white:gray', 'clayfish:white:orange', 'dasher:cyan:pink', 'brinely:lime:light_blue', 'betty:red:white', 'snooper:gray:red',
  'blockfish:red:white', 'flopper:white:yellow', 'kob:red:white', 'sunstreak:gray:white', 'dasher:cyan:yellow', 'flopper:yellow:yellow',
] as const;
/** A tropical fish's variant taken apart (anything unknown is a clownfish: an orange and white kob). */
export function tropicalFish(variant: string | undefined): { pattern: TropicalPattern; base: string; colour: string; large: boolean } {
  const [p, b, c] = (variant ?? '').split(':');
  const known = (TROPICAL_PATTERNS as readonly string[]).includes(p) && (DYES as readonly string[]).includes(b) && (DYES as readonly string[]).includes(c);
  const pattern = known ? p as TropicalPattern : 'kob';
  return { pattern, base: known ? b : 'orange', colour: known ? c : 'white', large: TROPICAL_PATTERNS.indexOf(pattern) >= 6 };
}
/** Nine in ten are of a common kind, the rest anything at all (vanilla TropicalFish.finalizeSpawn). */
export function randomTropical(rand: () => number): string {
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rand() * a.length)];
  return rand() < 0.9 ? pick(COMMON_TROPICAL) : `${pick(TROPICAL_PATTERNS)}:${pick(DYES)}:${pick(DYES)}`;
}
/** Random salmon size by weight. */
export function randomSalmon(rand: () => number): string { const i = Math.floor(rand() * 95); return i < 30 ? 'small' : i < 80 ? 'medium' : 'large'; }
/** What a bucket remembers of the fish in it, as one number above 0 (0: nothing), and back. */
export function bucketData(type: MobType, variant: string, growAge = 0): number {
  if (type === 'axolotl') return 1 + Math.max(0, (AXOLOTL_VARIANTS as readonly string[]).indexOf(variant)) + 5 * (Math.max(-24000, Math.min(6000, Math.round(growAge))) + 24000);
  if (type === 'salmon') return 1 + (SALMON_SIZES as readonly string[]).indexOf(variant);
  if (type !== 'tropical_fish') return 0;
  const t = tropicalFish(variant);
  return 1 + TROPICAL_PATTERNS.indexOf(t.pattern) + 12 * ((DYES as readonly string[]).indexOf(t.base) + 16 * (DYES as readonly string[]).indexOf(t.colour));
}
export function bucketVariant(type: MobType, data: number | undefined): string | null {
  const n = Math.floor(data ?? 0) - 1;
  if (type === 'axolotl') return n < 0 ? null : AXOLOTL_VARIANTS[n % 5];
  if (type === 'salmon') return SALMON_SIZES[n] ?? null;
  if (type !== 'tropical_fish' || n < 0 || n >= 12 * 256) return null;
  return `${TROPICAL_PATTERNS[n % 12]}:${DYES[Math.floor(n / 12) % 16]}:${DYES[Math.floor(n / 192)]}`;
}

/** The age of the axolotl a bucket remembers (vanilla Age: below 0 a baby, above 0 not breeding again yet). */
export const bucketAge = (data: number | undefined): number => (data ? Math.max(-24000, Math.min(6000, Math.floor((data - 1) / 5) - 24000)) : 0);

/** A slime's size, 1 to 4 (vanilla getSize; it spawns as 1, 2 or 4), kept as its variant. */
export const slimeSize = (variant: string | undefined): number => Math.max(1, Math.min(4, Math.floor(Number(variant)) || 1));

/** How large it is next to its kind's full size: salmon by size, pufferfish by how blown up they are (vanilla getDefaultDimensions). */
export function sizeFactor(type: MobType, variant: string | undefined, puff: number | undefined): number {
  if (type === 'salmon') return variant === 'small' ? 0.5 : variant === 'large' ? 1.5 : 1;
  if (type === 'slime' || type === 'magma_cube') return slimeSize(variant);
  return type === 'pufferfish' ? (puff === 2 ? 1 : puff === 1 ? 0.7 : 0.5) : 1;
}

/** Something to be afraid of. */
export const isFoe = (d: MobDef): boolean => d.category === 'monster' && !d.harmless;

/** Can it have a baby from its own spawn egg? */
export const hasYoung = (type: MobType): boolean => (MOBS[type].category === 'creature' && !MOBS[type].swimmer && type !== 'allay') || MOBS[type].young;

/** Held and worn item slots (vanilla EquipmentSlot without the offhand). */
export const EQUIP_SLOTS = ['mainhand', 'head', 'chest', 'legs', 'feet'] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];
export const ARMOR_EQUIP_SLOTS = ['head', 'chest', 'legs', 'feet'] as const;

/** What bees are fed (vanilla #bee_food). */
const FLOWERS: readonly string[] = ['dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower', 'lily_of_the_valley', 'lilac', 'rose_bush', 'peony'].map((f) => `blockbound:${f}`);

function def(d: Partial<MobDef> & Pick<MobDef, 'type' | 'displayName' | 'category' | 'maxHealth' | 'width' | 'height' | 'speed'>): MobDef {
  return {
    family: null, scale: 1, swims: false, swimmer: null, darts: false, dolphin: false, drifts: false, young: false, babyScale: 0.5, eyeHeight: d.height * 0.85, attack: 0, armor: 0, followRange: 16, panicSpeed: 1.25, tempt: [], food: [], temptSpeed: 1,
    sunBurns: false, climbs: false, undead: false, fireImmune: false, steady: 0, safeFall: 3, noFallDamage: false, flutters: false, flySpeed: 0, floats: false, ghostly: false, hatesWater: false, lavaWalker: false, xp: 0, hovers: false, bushProof: false, webProof: d.type === 'spider' || d.type === 'cave_spider', ambientInterval: 80,
    mount: null, leashable: (d.category === 'creature' || !!d.young) && d.type !== 'panda' && d.type !== 'tadpole', leashSpeed: 1, stepHeight: 0.6, fallDamage: 1, seatHeight: d.height, seatBack: 0, ridingOffset: 0, eggColours: [0xcccccc, 0x666666], hops: false, tameable: false, tameItems: [], tameHealth: d.maxHealth,
    craft: null, cart: null, boss: false, thing: false, wild: false, sprint: 0, stamina: 0, swim: [4, 4.4], attackEvery: 20, nose: 0, tail: 0, turn: 90, spawnOn: ['blockbound:grass_block'], ...d,
  };
}

const PROP_NAMES: Record<PropType, string> = {
  painting: 'Painting', item_frame: 'Item Frame', glow_item_frame: 'Glow Item Frame', armor_stand: 'Armor Stand', cushion: 'Cushion', block_display: 'Block Display', item_display: 'Item Display', text_display: 'Text Display', interaction: 'Interaction', marker: 'Marker',
};
/** A hand lifts nobody onto any of them, but a cushion is there to be sat on. */
const PROPS = Object.fromEntries(PROP_TYPES.map((type) => [type, def({
  type, displayName: PROP_NAMES[type], category: 'misc', maxHealth: type === 'armor_stand' ? 20 : 1, width: type === 'armor_stand' ? 0.5 : 1, height: type === 'armor_stand' ? 1.975 : type === 'cushion' ? 0.25 : 1, speed: 0, steady: 1,
  noFallDamage: true, fireImmune: type !== 'armor_stand', bushProof: true, webProof: true, hovers: true, thing: true, leashable: false,
  ...(type === 'cushion' ? { seatHeight: 0.25, mount: { seats: 1, saddle: false, armor: null, chest: false, temper: 0, gentle: true } } : {}),
})])) as Record<PropType, MobDef>;

/** A craft among the mobs: its box is as wide as it is between beam and length; nothing about it lives. */
function craft(type: CraftType, displayName: string): MobDef {
  const c = CRAFTS[type];
  return def({
    type, displayName, category: 'misc', maxHealth: 1, width: (c.length + c.beam) / 2, height: c.height, eyeHeight: c.height, speed: 0, steady: 1, noFallDamage: true, bushProof: true, webProof: true, craft: c, leashable: false,
    mount: { seats: c.seats.length, saddle: false, armor: null, chest: false, temper: 0, gentle: true },
  });
}

/** A minecart among the mobs. Only the empty one can be sat in. */
function cart(type: CartType, displayName: string): MobDef {
  return def({
    type, displayName, category: 'misc', maxHealth: 1, width: CART_WIDTH, height: CART_HEIGHT, eyeHeight: CART_HEIGHT, speed: 0, steady: 1, noFallDamage: true, bushProof: true, webProof: true, cart: CARTS[type], leashable: false, seatHeight: CART_SEAT,
    ...(type === 'minecart' ? { mount: { seats: 1, saddle: false, armor: null, chest: false, temper: 0, gentle: true } } : {}),
  });
}

const bb = (n: string) => `blockbound:${n}`;
/** Boxes along a long body ahead of and behind its middle one, by how far each is ahead: its neck and head, and for the longest all of the rest. */
export function stretches(d: MobDef, k: number): { ahead: number; half: number }[] {
  const half = d.width * k * 0.35, front = d.nose * k - half, out: { ahead: number; half: number }[] = [];
  if (front > 0) out.push({ ahead: front, half });
  if (!d.tail) return out;
  for (let a = front - half * 2; a + half > d.width * k / 2; a -= half * 2) out.push({ ahead: a, half });
  for (let a = d.tail * k - half; a + half > d.width * k / 2; a -= half * 2) out.push({ ahead: -a, half });
  return out;
}

/** What the hunters among the wildlife eat, and the ground wildlife is at home on. */
const RED_MEAT = ['beef', 'porkchop', 'mutton', 'chicken', 'rabbit'].map(bb);
const meatFor = (type: string): string[] => [...RED_MEAT, ...rawWildMeat(type)];
const GRASSY = ['grass_block', 'dirt'].map(bb);
const LEAVES = ['jungle_leaves', 'acacia_leaves', 'oak_leaves'].map(bb);
const DEFS_COW: Parameters<typeof def>[0] = { type: 'cow' as MobType, eggColours: [0x443626, 0xa1a1a1], displayName: 'Cow', category: 'creature' as MobCategory, maxHealth: 10, width: 0.9, height: 1.4, eyeHeight: 1.3, speed: 0.2, panicSpeed: 2, tempt: ['blockbound:wheat'], food: ['blockbound:wheat'], temptSpeed: 1.25 };
export const MOBS: Record<MobType, MobDef> = {
  // (Its box is that of its pose: see mannequin.ts.)
  mannequin: def({ type: 'mannequin', displayName: 'Mannequin', category: 'misc', maxHealth: 20, width: 0.6, height: 1.8, eyeHeight: 1.62, speed: 0.1, leashable: false }),
  pig: def({ type: 'pig', eggColours: [0xf0a5a2, 0xdb635f], displayName: 'Pig', category: 'creature', maxHealth: 10, width: 0.9, height: 0.9, speed: 0.25, panicSpeed: 1.25, tempt: ['blockbound:carrot', 'blockbound:potato', 'blockbound:beetroot', 'blockbound:carrot_on_a_stick'], food: ['blockbound:carrot', 'blockbound:potato', 'blockbound:beetroot'], temptSpeed: 1.2, seatHeight: 0.86875, mount: { seats: 1, saddle: true, armor: null, chest: false, temper: 0, gentle: true, bare: false } }),
  cow: def(DEFS_COW),
  sheep: def({ type: 'sheep', eggColours: [0xe7e7e7, 0xffb5b5], displayName: 'Sheep', category: 'creature', maxHealth: 8, width: 0.9, height: 1.3, eyeHeight: 1.235, speed: 0.23, panicSpeed: 1.25, tempt: ['blockbound:wheat'], food: ['blockbound:wheat'], temptSpeed: 1.1 }),
  chicken: def({ type: 'chicken', eggColours: [0xa1a1a1, 0xff0000], displayName: 'Chicken', category: 'creature', maxHealth: 4, width: 0.4, height: 0.7, eyeHeight: 0.644, speed: 0.25, panicSpeed: 1.4, tempt: PARROT_FOOD, food: PARROT_FOOD, temptSpeed: 1, noFallDamage: true, flutters: true, seatHeight: 0.7, seatBack: 0.1 }),
  zombie: def({ type: 'zombie', eggColours: [0x00afaf, 0x799c65], displayName: 'Zombie', category: 'monster', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.74, speed: 0.23, attack: 3, armor: 2, followRange: 35, sunBurns: true, undead: true, ridingOffset: -0.7 }),
  spider: def({ type: 'spider', eggColours: [0x342d27, 0xa80e0e], displayName: 'Spider', category: 'monster', maxHealth: 16, width: 1.4, height: 0.9, eyeHeight: 0.65, speed: 0.3, attack: 2, climbs: true, seatHeight: 0.765 }),
  skeleton: def({ type: 'skeleton', eggColours: [0xc1c1c1, 0x494949], displayName: 'Skeleton', category: 'monster', maxHealth: 15, width: 0.6, height: 1.99, eyeHeight: 1.74, speed: 0.25, sunBurns: true, undead: true, ridingOffset: -0.7 }),
  // Variants (vanilla Husk, Drowned, Stray, CaveSpider): their family's stats with these differences.
  husk: def({ type: 'husk', eggColours: [0x797061, 0xe6cc94], displayName: 'Husk', category: 'monster', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.74, speed: 0.23, attack: 3, armor: 2, followRange: 35, undead: true, ridingOffset: -0.7, scale: 1.0625 }),
  drowned: def({ type: 'drowned', eggColours: [0x8ff1d7, 0x799c65], displayName: 'Drowned', category: 'monster', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.74, speed: 0.23, attack: 3, armor: 2, followRange: 35, sunBurns: true, undead: true, ridingOffset: -0.7, swims: true }),
  stray: def({ type: 'stray', eggColours: [0x617677, 0xdde4e3], displayName: 'Stray', category: 'monster', maxHealth: 15, width: 0.6, height: 1.99, eyeHeight: 1.74, speed: 0.25, sunBurns: true, undead: true, ridingOffset: -0.7 }),
  // vanilla Wolf: 8 health wild, 40 tamed; attack 4; speed 0.3.
  wolf: def({
    type: 'wolf', eggColours: [0xd7d3d3, 0xceaf96], displayName: 'Wolf', category: 'creature', maxHealth: 8, width: 0.6, height: 0.85, eyeHeight: 0.68,
    speed: 0.3, attack: 4, panicSpeed: 1.5, food: WOLF_FOOD, tameable: true, tameItems: ['blockbound:bone'], tameHealth: 40,
    spawnOn: ['grass_block', 'snow_block', 'snow', 'podzol', 'coarse_dirt'].map((n) => `blockbound:${n}`),
  }),
  // vanilla Rabbit: 3 health, speed 0.3 in hops.
  rabbit: def({
    type: 'rabbit', eggColours: [0x995f40, 0x734831], displayName: 'Rabbit', category: 'creature', maxHealth: 3, width: 0.4, height: 0.5,
    speed: 0.3, panicSpeed: 2.2, tempt: ['blockbound:carrot', 'blockbound:dandelion'], food: ['blockbound:carrot', 'blockbound:dandelion'], hops: true,
    spawnOn: ['grass_block', 'snow', 'snow_block', 'sand'].map((n) => `blockbound:${n}`),
  }),
  // vanilla Fox: 10 health, attack 2, speed 0.3, sees prey 32 blocks off, falls 5 blocks unharmed.
  fox: def({
    type: 'fox', eggColours: [0xd5b69f, 0xcc6920], displayName: 'Fox', category: 'creature', maxHealth: 10, width: 0.6, height: 0.7, eyeHeight: 0.4,
    speed: 0.3, attack: 2, followRange: 32, panicSpeed: 2.2, food: ['blockbound:sweet_berries'], bushProof: true, safeFall: 5,
    spawnOn: ['grass_block', 'snow', 'snow_block', 'podzol', 'coarse_dirt'].map((n) => `blockbound:${n}`),
  }),
  // vanilla Cat and Ocelot: 10 health, attack 3, speed 0.3, always landing on their feet.
  cat: def({
    type: 'cat', eggColours: [0xefc88e, 0x957256], displayName: 'Cat', category: 'creature', maxHealth: 10, width: 0.6, height: 0.7, eyeHeight: 0.35,
    speed: 0.3, attack: 3, panicSpeed: 1.5, food: CAT_FOOD, tameable: true, tameItems: CAT_FOOD, noFallDamage: true, ambientInterval: 120, scale: 0.8,
  }),
  ocelot: def({
    type: 'ocelot', eggColours: [0xefde7d, 0x564434], displayName: 'Ocelot', category: 'creature', maxHealth: 10, width: 0.6, height: 0.7, eyeHeight: 0.35,
    speed: 0.3, attack: 3, food: CAT_FOOD, noFallDamage: true, ambientInterval: 900,
    spawnOn: ['grass_block', 'oak_leaves', 'birch_leaves', 'spruce_leaves', 'jungle_leaves', 'dark_oak_leaves', 'acacia_leaves'].map((n) => `blockbound:${n}`),
  }),
  // vanilla Parrot: 6 health, flying speed 0.4; it cannot be bred.
  parrot: def({
    type: 'parrot', eggColours: [0x0da70b, 0xff0000], displayName: 'Parrot', category: 'creature', maxHealth: 6, width: 0.5, height: 0.9, eyeHeight: 0.54,
    speed: 0.2, flySpeed: 0.4, attack: 3, tameable: true, tameItems: PARROT_FOOD, noFallDamage: true, flutters: true,
    spawnOn: ['grass_block', ...['oak', 'birch', 'spruce', 'jungle', 'dark_oak', 'acacia'].flatMap((w) => [`${w}_leaves`, `${w}_log`])].map((n) => `blockbound:${n}`),
  }),
  // vanilla Goat: 10 health, attack 2, and 10 blocks more of a safe fall than others.
  goat: def({
    type: 'goat', eggColours: [0xa5947c, 0x55493e], displayName: 'Goat', category: 'creature', maxHealth: 10, width: 0.9, height: 1.3,
    speed: 0.2, attack: 2, panicSpeed: 2, tempt: ['blockbound:wheat'], food: ['blockbound:wheat'], temptSpeed: 1.25, safeFall: 13,
    spawnOn: ['grass_block', 'stone', 'snow', 'snow_block', 'gravel'].map((n) => `blockbound:${n}`),
  }),
  // vanilla PolarBear looks like this and keeps to itself like this, but has 30 health and attack 6: here it is the strongest of the bears, a match for a rhino. Not bred by hand. Its floor may be ice, but only in frozen oceans.
  polar_bear: def({
    type: 'polar_bear', eggColours: [0xf2f2f2, 0x959590], displayName: 'Polar Bear', category: 'creature', maxHealth: 90, attack: 28, attackEvery: 44, width: 1.4, height: 1.4,
    speed: 0.25, followRange: 20, panicSpeed: 2, scale: 1.2, steady: 0.75, wild: true, sprint: 6, stamina: 200, nose: 1.9, turn: 20, bushProof: true, ambientInterval: 240, spawnOn: ['grass_block', 'snow', 'snow_block', 'ice'].map((n) => `blockbound:${n}`),
  }),
  // vanilla Armadillo: 12 health, speed 0.14, bred with spider eyes.
  armadillo: def({
    type: 'armadillo', eggColours: [0xad716d, 0x824848], displayName: 'Armadillo', category: 'creature', maxHealth: 12, width: 0.7, height: 0.65, eyeHeight: 0.26,
    speed: 0.14, panicSpeed: 2, tempt: ['blockbound:spider_eye'], food: ['blockbound:spider_eye'], temptSpeed: 1.25,
    spawnOn: ['grass_block', 'red_sand', 'coarse_dirt', 'terracotta', 'white_terracotta', 'yellow_terracotta', 'orange_terracotta', 'red_terracotta', 'brown_terracotta', 'light_gray_terracotta'].map((n) => `blockbound:${n}`),
  }),
  // vanilla Panda: 20 health (10 when weak), attack 6; speed 0.15 (0.07 when lazy).
  panda: def({
    type: 'panda', eggColours: [0xe7e7e7, 0x1b1b22], displayName: 'Panda', category: 'creature', maxHealth: 20, width: 1.3, height: 1.25,
    speed: 0.15, attack: 6, panicSpeed: 2, tempt: ['blockbound:bamboo'], food: ['blockbound:bamboo'], temptSpeed: 1,
  }),
  // vanilla Frog: 10 health; falls 5 blocks further unharmed. Its speed attribute of 1 is scaled to 0.1 on land and 0.02 in water.
  frog: def({
    type: 'frog', eggColours: [0xd07444, 0xffc77c], displayName: 'Frog', category: 'creature', maxHealth: 10, width: 0.5, height: 0.5,
    speed: 0.1, attack: 10, panicSpeed: 2, tempt: ['blockbound:slime_ball'], food: ['blockbound:slime_ball'], temptSpeed: 1.25, safeFall: 8, swimmer: 'amphibious',
  }),
  tadpole: def({
    type: 'tadpole', eggColours: [0x6d533d, 0x160a00], displayName: 'Tadpole', category: 'creature', maxHealth: 6, width: 0.4, height: 0.3, eyeHeight: 0.195,
    speed: 0.1, panicSpeed: 2, tempt: ['blockbound:slime_ball'], food: ['blockbound:slime_ball'], temptSpeed: 1.25, swimmer: 'fish',
  }),
  // vanilla fish: 3 health, speed 0.7.
  cod: def({ type: 'cod', eggColours: [0xc1a76a, 0xe5c48b], displayName: 'Cod', category: 'water_ambient', maxHealth: 3, width: 0.5, height: 0.3, eyeHeight: 0.195, speed: 0.7, swimmer: 'fish', darts: true }),
  salmon: def({ type: 'salmon', eggColours: [0xa00f10, 0x0e8474], displayName: 'Salmon', category: 'water_ambient', maxHealth: 3, width: 0.7, height: 0.4, eyeHeight: 0.26, speed: 0.7, swimmer: 'fish', darts: true }),
  tropical_fish: def({ type: 'tropical_fish', eggColours: [0xef6915, 0xfff9ef], displayName: 'Tropical Fish', category: 'water_ambient', maxHealth: 3, width: 0.5, height: 0.4, eyeHeight: 0.26, speed: 0.7, swimmer: 'fish', darts: true }),
  pufferfish: def({ type: 'pufferfish', eggColours: [0xf6b201, 0x37c3f2], displayName: 'Pufferfish', category: 'water_ambient', maxHealth: 3, width: 0.7, height: 0.7, eyeHeight: 0.455, speed: 0.7, swimmer: 'fish', darts: true }),
  // vanilla Squid and GlowSquid: 10 health.
  squid: def({ type: 'squid', eggColours: [0x223b4d, 0x708899], displayName: 'Squid', category: 'water_creature', maxHealth: 10, width: 0.8, height: 0.8, eyeHeight: 0.4, speed: 0.7, swimmer: 'fish', drifts: true, young: true, ambientInterval: 120 }),
  glow_squid: def({ type: 'glow_squid', eggColours: [0x095656, 0x85f1bc], displayName: 'Glow Squid', category: 'underground_water', maxHealth: 10, width: 0.8, height: 0.8, eyeHeight: 0.4, speed: 0.7, swimmer: 'fish', drifts: true, young: true, ambientInterval: 120 }),
  // vanilla Dolphin: 10 health, speed 1.2 (0.12 here: see tickSmoothSwim), attack 3.
  dolphin: def({ type: 'dolphin', eggColours: [0x223b4d, 0xf9f9f9], displayName: 'Dolphin', category: 'water_creature', maxHealth: 10, width: 0.9, height: 0.6, eyeHeight: 0.3, speed: 0.12, attack: 3, swimmer: 'fish', dolphin: true, young: true, food: FISHES, ambientInterval: 120, noFallDamage: true }),
  // vanilla Turtle: 30 health, speed 0.25; hatchlings are three tenths of the size.
  turtle: def({
    type: 'turtle', eggColours: [0xe7e7e7, 0x00afaf], displayName: 'Turtle', category: 'creature', maxHealth: 30, width: 1.2, height: 0.4, speed: 0.25, panicSpeed: 1.2,
    tempt: ['blockbound:seagrass'], food: ['blockbound:seagrass'], temptSpeed: 1.1, stepHeight: 1, swimmer: 'amphibious', young: true, babyScale: 0.3, leashable: false, ambientInterval: 200,
    spawnOn: ['blockbound:sand'],
  }),
  // vanilla Axolotl: 14 health, attack 2. Its speed attribute of 1 is halved on land, where it also dawdles (0.15 here); in water see tickSmoothSwim.
  // It never lands for long: it hangs in the air with no weight at all (vanilla Bee.setNoGravity).
  bee: def({
    type: 'bee', displayName: 'Bee', category: 'creature', eggColours: [0xedc343, 0x43241b], maxHealth: 10, width: 0.7, height: 0.6, eyeHeight: 0.3,
    speed: 0.3, flySpeed: 0.6, hovers: true, attack: 2, tempt: FLOWERS, food: FLOWERS, temptSpeed: 1.25, noFallDamage: true, bushProof: true,
  }),
  axolotl: def({
    type: 'axolotl', eggColours: [0xfbc1e3, 0xa62d74], displayName: 'Axolotl', category: 'axolotls', maxHealth: 14, width: 0.75, height: 0.42, eyeHeight: 0.2751, speed: 0.15, attack: 2,
    tempt: ['blockbound:tropical_fish_bucket'], food: ['blockbound:tropical_fish_bucket'], stepHeight: 1, swimmer: 'amphibious', young: true, ambientInterval: 120, spawnOn: ['blockbound:clay'],
  }),
  // vanilla Bat: 6 health, spawning on the common stones of caves.
  bat: def({
    type: 'bat', eggColours: [0x4c3e30, 0x0f0f0f], displayName: 'Bat', category: 'ambient', maxHealth: 6, width: 0.5, height: 0.9, eyeHeight: 0.45, speed: 0, noFallDamage: true,
    spawnOn: ['stone', 'granite', 'diorite', 'andesite', 'tuff', 'deepslate'].map((n) => `blockbound:${n}`),
  }),
  // vanilla Horse, Donkey, Mule and SkeletonHorse: each horse has its own health, speed and jump (see server/mobs/horse.ts).
  horse: def({
    type: 'horse', eggColours: [0xc09e7d, 0xeee500], displayName: 'Horse', category: 'creature', maxHealth: 30, width: 1.3965, height: 1.6, eyeHeight: 1.52,
    speed: 0.225, panicSpeed: 1.2, food: HORSE_FOOD, tempt: HORSE_TEMPT, temptSpeed: 1.25, safeFall: 6, fallDamage: 0.5, stepHeight: 1, ambientInterval: 400, scale: 1.1,
    seatHeight: 1.44375, mount: { seats: 1, saddle: true, armor: 'horse', chest: false, temper: 100 },
  }),
  donkey: def({
    type: 'donkey', eggColours: [0x534539, 0x867566], displayName: 'Donkey', category: 'creature', maxHealth: 30, width: 1.3965, height: 1.5, eyeHeight: 1.425,
    speed: 0.175, panicSpeed: 1.2, food: HORSE_FOOD, tempt: HORSE_TEMPT, temptSpeed: 1.25, safeFall: 6, fallDamage: 0.5, stepHeight: 1, ambientInterval: 400, scale: 0.87,
    seatHeight: 1.1125, mount: { seats: 1, saddle: true, armor: null, chest: true, temper: 100 },
  }),
  mule: def({
    type: 'mule', eggColours: [0x1b0200, 0x51331d], displayName: 'Mule', category: 'creature', maxHealth: 30, width: 1.3965, height: 1.6, eyeHeight: 1.52,
    speed: 0.175, panicSpeed: 1.2, food: HORSE_FOOD, tempt: HORSE_TEMPT, temptSpeed: 1.25, safeFall: 6, fallDamage: 0.5, stepHeight: 1, ambientInterval: 400, scale: 0.92,
    seatHeight: 1.2125, mount: { seats: 1, saddle: true, armor: null, chest: true, temper: 100 },
  }),
  skeleton_horse: def({
    type: 'skeleton_horse', eggColours: [0x68684f, 0xe5e5d8], displayName: 'Skeleton Horse', category: 'creature', maxHealth: 15, width: 1.3965, height: 1.6, eyeHeight: 1.52,
    speed: 0.2, panicSpeed: 1.2, undead: true, safeFall: 6, fallDamage: 0.5, stepHeight: 1, ambientInterval: 400,
    seatHeight: 1.31875, mount: { seats: 1, saddle: true, armor: null, chest: false, temper: 0 },
  }),
  // vanilla Llama and TraderLlama: carried loads, no saddle, and a bad temper of their own (see server/mobs/llama.ts).
  llama: def({
    type: 'llama', eggColours: [0xc09e7d, 0x995f40], displayName: 'Llama', category: 'creature', maxHealth: 30, width: 0.9, height: 1.87, eyeHeight: 1.7765,
    speed: 0.175, panicSpeed: 1.2, food: LLAMA_FOOD, tempt: LLAMA_TEMPT, temptSpeed: 1.25, safeFall: 6, fallDamage: 0.5, stepHeight: 1, followRange: 40, ambientInterval: 400,
    seatHeight: 1.37, seatBack: 0.3, mount: { seats: 1, saddle: false, armor: 'carpet', chest: true, temper: 30 },
  }),
  trader_llama: def({
    type: 'trader_llama', eggColours: [0xeaa430, 0x456296], displayName: 'Trader Llama', category: 'creature', maxHealth: 30, width: 0.9, height: 1.87, eyeHeight: 1.7765,
    speed: 0.175, panicSpeed: 2, food: LLAMA_FOOD, tempt: LLAMA_TEMPT, temptSpeed: 1.25, safeFall: 6, fallDamage: 0.5, stepHeight: 1, followRange: 40, ambientInterval: 400,
    seatHeight: 1.37, seatBack: 0.3, mount: { seats: 1, saddle: false, armor: 'carpet', chest: true, temper: 30 },
  }),
  // vanilla Camel: two riders, high out of reach, kneeling to rest, and a dash instead of a jump (see server/mobs/camel.ts).
  camel: def({
    type: 'camel', eggColours: [0xfcc369, 0xcb9337], displayName: 'Camel', category: 'creature', maxHealth: 32, width: 1.7, height: 2.375, eyeHeight: 2.275,
    speed: 0.09, panicSpeed: 4, food: CAMEL_FOOD, tempt: CAMEL_FOOD, temptSpeed: 2.5, safeFall: 6, fallDamage: 0.5, stepHeight: 1.5, ambientInterval: 400,
    seatHeight: 2, mount: { seats: 2, saddle: true, armor: null, chest: false, temper: 0, gentle: true, dash: true },
  }),
  cave_spider: def({ type: 'cave_spider', eggColours: [0x0c424e, 0xa80e0e], displayName: 'Cave Spider', category: 'monster', maxHealth: 12, width: 0.7, height: 0.5, eyeHeight: 0.45, speed: 0.3, attack: 2, climbs: true, seatHeight: 0.4, scale: 0.7 }),
  // vanilla Slime at size 1: health is the square of its size, speed 0.2 + 0.1 a size, and only larger ones hurt (see Mob).
  slime: def({ type: 'slime', eggColours: [0x51a03e, 0x7ebf6e], displayName: 'Slime', category: 'monster', maxHealth: 1, width: 0.52, height: 0.52, eyeHeight: 0.325, speed: 0.2 }),
  silverfish: def({ type: 'silverfish', eggColours: [0x6e6e6e, 0x303030], displayName: 'Silverfish', category: 'monster', maxHealth: 8, width: 0.4, height: 0.3, eyeHeight: 0.13, speed: 0.25, attack: 1 }),
  bogged: def({ type: 'bogged', eggColours: [0x8a9c72, 0x314d1b], displayName: 'Bogged', category: 'monster', maxHealth: 16, width: 0.6, height: 1.99, eyeHeight: 1.74, speed: 0.25, sunBurns: true, undead: true, ridingOffset: -0.7 }),
  witch: def({ type: 'witch', eggColours: [0x340000, 0x51a03e], displayName: 'Witch', category: 'monster', maxHealth: 26, width: 0.6, height: 1.95, eyeHeight: 1.62, speed: 0.25 }),
  // vanilla Villager and WanderingTrader (see server/mobs/villager.ts, trader.ts): speeds they walk at half of or less.
  villager: def({
    type: 'villager', eggColours: [0x563c33, 0xbd8b72], displayName: 'Villager', category: 'misc', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.62, speed: 0.5, followRange: 48,
    young: true, leashable: false,
  }),
  wandering_trader: def({ type: 'wandering_trader', eggColours: [0x456296, 0xeaa430], displayName: 'Wandering Trader', category: 'misc', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.62, speed: 0.7 }),
  zombie_villager: def({
    type: 'zombie_villager', eggColours: [0x563c33, 0x799c65], displayName: 'Zombie Villager', category: 'monster', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.74, speed: 0.23, attack: 3, armor: 2,
    followRange: 35, sunBurns: true, undead: true, ridingOffset: -0.7,
  }),
  // The folk of the structures (see server/mobs/golem.ts, illagers.ts, guardian.ts, warden.ts, breeze.ts).
  iron_golem: def({ type: 'iron_golem', eggColours: [0xdbcdc1, 0x74a332], displayName: 'Iron Golem', category: 'misc', maxHealth: 100, width: 1.4, height: 2.7, eyeHeight: 2.295, speed: 0.25, attack: 15, steady: 1, stepHeight: 1, noFallDamage: true, leashable: true }),
  pillager: def({ type: 'pillager', eggColours: [0x532f36, 0x959b9b], displayName: 'Pillager', category: 'monster', maxHealth: 24, width: 0.6, height: 1.95, eyeHeight: 1.62, speed: 0.35, attack: 5, followRange: 32 }),
  vindicator: def({ type: 'vindicator', eggColours: [0x959b9b, 0x275e61], displayName: 'Vindicator', category: 'monster', maxHealth: 24, width: 0.6, height: 1.95, eyeHeight: 1.62, speed: 0.35, attack: 5, followRange: 12 }),
  evoker: def({ type: 'evoker', eggColours: [0x959b9b, 0x1e1c1a], displayName: 'Evoker', category: 'monster', maxHealth: 24, width: 0.6, height: 1.95, eyeHeight: 1.62, speed: 0.5, followRange: 12, xp: 10 }),
  vex: def({ type: 'vex', eggColours: [0x7a90a4, 0xe8edf1], displayName: 'Vex', category: 'monster', maxHealth: 14, width: 0.4, height: 0.8, eyeHeight: 0.51875, speed: 0.7, attack: 4, floats: true, ghostly: true, noFallDamage: true, webProof: true, xp: 3 }),
  guardian: def({ type: 'guardian', eggColours: [0x5a8272, 0xf17d30], displayName: 'Guardian', category: 'monster', maxHealth: 30, width: 0.85, height: 0.85, eyeHeight: 0.425, speed: 0.5, attack: 6, swimmer: 'fish', noFallDamage: true, ambientInterval: 160, xp: 10 }),
  elder_guardian: def({ type: 'elder_guardian', eggColours: [0xceccba, 0x747693], displayName: 'Elder Guardian', category: 'monster', maxHealth: 80, width: 1.9975, height: 1.9975, eyeHeight: 0.99875, speed: 0.3, attack: 8, swimmer: 'fish', noFallDamage: true, scale: 2.35, ambientInterval: 160, xp: 10 }),
  warden: def({ type: 'warden', eggColours: [0x0f4649, 0x39d6e0], displayName: 'Warden', category: 'monster', maxHealth: 500, width: 0.9, height: 2.9, eyeHeight: 2.465, speed: 0.3, attack: 30, steady: 1, followRange: 24, stepHeight: 1, fireImmune: true }),
  breeze: def({ type: 'breeze', eggColours: [0xaf94df, 0x9166df], displayName: 'Breeze', category: 'monster', maxHealth: 30, width: 0.6, height: 1.77, eyeHeight: 1.3452, speed: 0.63, attack: 3, followRange: 24, noFallDamage: true, xp: 10 }),
  // The Nether's own (see server/mobs/nether.ts, piglin.ts, strider.ts), and endermen.
  ghast: def({ type: 'ghast', eggColours: [0xf9f9f9, 0xbcbcbc], displayName: 'Ghast', category: 'monster', maxHealth: 10, width: 4, height: 4, eyeHeight: 2.6, speed: 0.1, followRange: 100, fireImmune: true, floats: true, scale: 4.5, noFallDamage: true }),
  // vanilla HappyGhast: a mount for the sky (see server/mobs/happyGhast.ts).
  happy_ghast: def({
    type: 'happy_ghast', eggColours: [0xf2ebe2, 0xd8a8a0], displayName: 'Happy Ghast', category: 'creature', maxHealth: 20, width: 4, height: 4, eyeHeight: 2.6, speed: 0.05, floats: true, scale: 4, babyScale: 0.2375, noFallDamage: true,
    food: ['blockbound:snowball'], ambientInterval: 120, seatHeight: 4, mount: { seats: 4, saddle: false, armor: 'harness', chest: false, temper: 0, gentle: true },
  }),
  blaze: def({ type: 'blaze', eggColours: [0xf6b201, 0xfff87e], displayName: 'Blaze', category: 'monster', maxHealth: 20, width: 0.6, height: 1.8, speed: 0.23, attack: 6, followRange: 48, fireImmune: true, hatesWater: true, flutters: true, noFallDamage: true, xp: 10 }),
  wither_skeleton: def({ type: 'wither_skeleton', eggColours: [0x141414, 0x474d4d], displayName: 'Wither Skeleton', category: 'monster', maxHealth: 20, width: 0.7, height: 2.4, eyeHeight: 2.1, speed: 0.25, attack: 4, fireImmune: true, undead: true, scale: 1.2, ridingOffset: -0.875 }),
  magma_cube: def({ type: 'magma_cube', eggColours: [0x340000, 0xfcfc00], displayName: 'Magma Cube', category: 'monster', maxHealth: 1, width: 0.52, height: 0.52, eyeHeight: 0.325, speed: 0.2, fireImmune: true, noFallDamage: true }),
  zombified_piglin: def({
    type: 'zombified_piglin', eggColours: [0xea9393, 0x4c7129], displayName: 'Zombified Piglin', category: 'monster', maxHealth: 20, width: 0.6, height: 1.95, eyeHeight: 1.79, speed: 0.23, attack: 5, armor: 2,
    followRange: 35, fireImmune: true, undead: true, ridingOffset: -0.7,
  }),
  piglin: def({ type: 'piglin', eggColours: [0x995f40, 0xf9f3a4], displayName: 'Piglin', category: 'monster', maxHealth: 16, width: 0.6, height: 1.95, eyeHeight: 1.79, speed: 0.35, attack: 5, ridingOffset: -0.7 }),
  piglin_brute: def({ type: 'piglin_brute', eggColours: [0x592a10, 0xf9f3a4], displayName: 'Piglin Brute', category: 'monster', maxHealth: 50, width: 0.6, height: 1.95, eyeHeight: 1.79, speed: 0.35, attack: 7, followRange: 12, ridingOffset: -0.7, xp: 20 }),
  hoglin: def({ type: 'hoglin', eggColours: [0xc66e55, 0x5f6464], displayName: 'Hoglin', category: 'monster', young: true, maxHealth: 40, width: 1.3964844, height: 1.4, speed: 0.3, attack: 6, steady: 0.6, food: ['blockbound:crimson_fungus'], seatHeight: 1.4 }),
  zoglin: def({ type: 'zoglin', eggColours: [0xc66e55, 0xe6e6e6], displayName: 'Zoglin', category: 'monster', maxHealth: 40, width: 1.3964844, height: 1.4, speed: 0.3, attack: 6, steady: 0.6, fireImmune: true, undead: true }),
  strider: def({
    type: 'strider', eggColours: [0x9c3436, 0x4d494d], displayName: 'Strider', category: 'creature', maxHealth: 20, width: 0.9, height: 1.7, speed: 0.175, panicSpeed: 1.65, fireImmune: true, hatesWater: true, lavaWalker: true, noFallDamage: true,
    food: ['blockbound:warped_fungus'], tempt: ['blockbound:warped_fungus', 'blockbound:warped_fungus_on_a_stick'], temptSpeed: 1.4, seatHeight: 1.7,
    mount: { seats: 1, saddle: true, armor: null, chest: false, temper: 0, gentle: true, bare: false },
  }),
  // The End (see server/mobs/dragon.ts and shulker.ts).
  shulker: def({ type: 'shulker', eggColours: [0x946794, 0x4d3852], displayName: 'Shulker', category: 'monster', maxHealth: 30, width: 1, height: 1, eyeHeight: 0.5, speed: 0, attack: 4, steady: 1, noFallDamage: true, bushProof: true, webProof: true, fireImmune: true }),
  ender_dragon: def({ type: 'ender_dragon', eggColours: [0x1c1c1c, 0xe079fa], displayName: 'Ender Dragon', category: 'monster', maxHealth: DRAGON_HEALTH, width: 16, height: 8, eyeHeight: 6, speed: 0, attack: 10, steady: 1, noFallDamage: true, fireImmune: true, bushProof: true, webProof: true, hovers: true, ghostly: true, boss: true }),
  end_crystal: def({ type: 'end_crystal', displayName: 'End Crystal', category: 'misc', maxHealth: 1, width: 2, height: 2, speed: 0, steady: 1, noFallDamage: true, fireImmune: true, bushProof: true, webProof: true, hovers: true, thing: true }),
  shulker_bullet: def({ type: 'shulker_bullet', displayName: 'Shulker Bullet', category: 'misc', maxHealth: 1, width: 0.3125, height: 0.3125, speed: 0, steady: 1, noFallDamage: true, fireImmune: true, bushProof: true, webProof: true, hovers: true, thing: true }),
  // What hangs, stands and shows things (see props.ts): how large each is, it says itself.
  ...PROPS,
  enderman: def({ type: 'enderman', eggColours: [0x161616, 0x2d0f3a], displayName: 'Enderman', category: 'monster', maxHealth: 40, width: 0.6, height: 2.9, eyeHeight: 2.55, speed: 0.3, attack: 7, followRange: 64, hatesWater: true, stepHeight: 1 }),
  phantom: def({ type: 'phantom', eggColours: [0x43518a, 0x88ff00], displayName: 'Phantom', category: 'monster', maxHealth: 20, width: 0.9, height: 0.5, eyeHeight: 0.175, speed: 0.1, attack: 6, followRange: 64, floats: true, sunBurns: true, undead: true, noFallDamage: true }),
  endermite: def({ type: 'endermite', eggColours: [0x161616, 0x6e6e6e], displayName: 'Endermite', category: 'monster', maxHealth: 8, width: 0.4, height: 0.3, eyeHeight: 0.13, speed: 0.25, attack: 2, xp: 3 }),
  /*
   * Wildlife. Health and attack are this game's own numbers, in health
   * points like everything here (2 to a heart); an attack is what it takes
   * from a player on Normal, before armor. Between one blow and the next
   * the big cats wait least, the heavy ones longest (attackEvery, in ticks).
   */
  lion: def({ type: 'lion', eggColours: [0xc9964f, 0x6b3a1c], displayName: 'Lion', category: 'creature', maxHealth: 52, attack: 15, attackEvery: 18, width: 1.2, height: 1.5, eyeHeight: 1.25, speed: 0.25, followRange: 24, steady: 0.2, food: meatFor('lion'), tempt: [], ambientInterval: 240, wild: true, sprint: 8, stamina: 120, nose: 1.6, turn: 30, safeFall: 5, spawnOn: GRASSY }),
  tiger: def({ type: 'tiger', eggColours: [0xd9762a, 0x1d1511], displayName: 'Tiger', category: 'creature', maxHealth: 54, attack: 17, attackEvery: 18, width: 1.25, height: 1.45, eyeHeight: 1.12, speed: 0.25, followRange: 24, steady: 0.2, food: meatFor('tiger'), ambientInterval: 300, wild: true, sprint: 7, stamina: 110, nose: 1.6, turn: 30, safeFall: 6, spawnOn: [...GRASSY, 'blockbound:mud'] }),
  leopard: def({ type: 'leopard', eggColours: [0xd9a855, 0x2a1d12], displayName: 'Leopard', category: 'creature', maxHealth: 26, attack: 10, attackEvery: 16, width: 0.95, height: 1.2, eyeHeight: 1.0, speed: 0.27, followRange: 20, food: meatFor('leopard'), ambientInterval: 320, wild: true, sprint: 6, stamina: 120, nose: 1.28, turn: 40, climbs: true, safeFall: 9, spawnOn: [...GRASSY, ...LEAVES] }),
  cheetah: def({ type: 'cheetah', eggColours: [0xe3bd77, 0x17120d], displayName: 'Cheetah', category: 'creature', maxHealth: 22, attack: 9, attackEvery: 14, width: 0.9, height: 1.35, eyeHeight: 1.15, speed: 0.3, followRange: 32, food: meatFor('cheetah'), ambientInterval: 240, wild: true, sprint: 10, stamina: 100, nose: 1.16, turn: 40, safeFall: 4, spawnOn: GRASSY }),
  bear: def({ type: 'bear', eggColours: [0x5a3a22, 0x2e1c10], displayName: 'Bear', category: 'creature', maxHealth: 72, attack: 23, attackEvery: 34, scale: 1.2, width: 1.6, height: 1.75, eyeHeight: 1.5, speed: 0.25, followRange: 20, steady: 0.5, food: [...['salmon', 'cod', 'sweet_berries', 'apple', 'honeycomb'].map(bb), ...meatFor('bear')], tempt: [], ambientInterval: 280, wild: true, sprint: 5, stamina: 160, nose: 2.0, turn: 20, bushProof: true, spawnOn: [...GRASSY, 'blockbound:podzol', 'blockbound:coarse_dirt', 'blockbound:snow_block'] }),
  elephant: def({ type: 'elephant', eggColours: [0x7c7873, 0xe9e2cf], displayName: 'Elephant', category: 'creature', maxHealth: 100, attack: 30, attackEvery: 50, scale: 1.2, width: 2.9, height: 3.9, eyeHeight: 3.3, speed: 0.22, followRange: 24, steady: 0.9, food: ['melon_slice', 'apple', 'wheat', 'bamboo', 'hay_block'].map(bb), tempt: ['melon_slice', 'apple', 'hay_block'].map(bb), temptSpeed: 1.1, ambientInterval: 360, wild: true, sprint: 4, stamina: 160, nose: 3.05, turn: 8, stepHeight: 1.1, safeFall: 3, spawnOn: GRASSY }),
  giraffe: def({ type: 'giraffe', eggColours: [0xe5c489, 0x8a4f22], displayName: 'Giraffe', category: 'creature', maxHealth: 30, attack: 16, attackEvery: 32, scale: 1.12, width: 1.6, height: 5.5, eyeHeight: 5.1, speed: 0.24, followRange: 32, steady: 0.3, food: ['apple', 'wheat', 'acacia_leaves'].map(bb), tempt: ['apple', 'acacia_leaves'].map(bb), temptSpeed: 1.1, ambientInterval: 500, wild: true, sprint: 6, stamina: 240, nose: 2.35, turn: 12, stepHeight: 1.1, safeFall: 4, spawnOn: GRASSY }),
  gorilla: def({ type: 'gorilla', eggColours: [0x2a2a2d, 0x8d8f94], displayName: 'Gorilla', category: 'creature', maxHealth: 50, attack: 20, attackEvery: 28, width: 1.3, height: 1.75, eyeHeight: 1.45, speed: 0.24, followRange: 20, steady: 0.5, food: ['bamboo', 'melon_slice', 'apple', 'sweet_berries'].map(bb), tempt: ['melon_slice'].map(bb), temptSpeed: 1, ambientInterval: 300, wild: true, sprint: 5, stamina: 120, nose: 1.3, turn: 25, safeFall: 6, spawnOn: GRASSY }),
  hyena: def({ type: 'hyena', eggColours: [0xa38a63, 0x3a2c1f], displayName: 'Hyena', category: 'creature', maxHealth: 12, attack: 3, attackEvery: 22, scale: 0.9, width: 0.8, height: 1.2, eyeHeight: 1.0, speed: 0.27, followRange: 24, food: [...meatFor('hyena'), 'blockbound:rotten_flesh', 'blockbound:bone'], ambientInterval: 160, wild: true, sprint: 7, stamina: 300, nose: 1.18, turn: 40, spawnOn: GRASSY }),
  bison: def({ type: 'bison', eggColours: [0x4a3220, 0x211710], displayName: 'Bison', category: 'creature', maxHealth: 85, attack: 10, attackEvery: 38, width: 1.7, height: 2.1, eyeHeight: 1.45, speed: 0.23, followRange: 20, steady: 0.7, food: ['wheat', 'hay_block'].map(bb), tempt: ['blockbound:wheat'], temptSpeed: 1.1, ambientInterval: 260, wild: true, sprint: 6, stamina: 240, nose: 1.87, turn: 14, stepHeight: 1.1, spawnOn: [...GRASSY, 'blockbound:snow_block'] }),
  hippo: def({ type: 'hippo', eggColours: [0x7a6468, 0xc08f8b], displayName: 'Hippo', category: 'creature', maxHealth: 70, attack: 21, attackEvery: 32, scale: 1.1, width: 1.95, height: 1.7, eyeHeight: 1.45, speed: 0.22, followRange: 18, steady: 0.7, swimmer: 'amphibious', food: ['melon_slice', 'seagrass', 'wheat'].map(bb), tempt: ['melon_slice'].map(bb), temptSpeed: 1, ambientInterval: 260, wild: true, sprint: 4, stamina: 120, nose: 2.45, turn: 10, stepHeight: 1.1, spawnOn: [...GRASSY, 'blockbound:sand', 'blockbound:gravel', 'blockbound:clay'] }),
  crocodile: def({ type: 'crocodile', eggColours: [0x5c6238, 0x2c2f1c], displayName: 'Crocodile', category: 'creature', maxHealth: 65, attack: 18, attackEvery: 28, scale: 0.85, width: 1.4, height: 0.75, eyeHeight: 0.6, speed: 0.2, followRange: 18, steady: 0.6, swimmer: 'amphibious', swim: [3.2, 5.5], food: [...meatFor('crocodile'), 'blockbound:cod', 'blockbound:salmon'], ambientInterval: 500, wild: true, sprint: 5, stamina: 80, nose: 2.18, turn: 14, stepHeight: 1, spawnOn: [...GRASSY, 'blockbound:sand', 'blockbound:gravel', 'blockbound:clay', 'blockbound:mud'] }),
  shark: def({ type: 'shark', eggColours: [0x5d6b78, 0xe8ecee], displayName: 'Shark', category: 'water_creature', young: true, maxHealth: 60, attack: 20, attackEvery: 24, scale: 1.05, width: 1.4, height: 1.2, eyeHeight: 0.7, speed: 0.2, followRange: 24, steady: 0.6, swimmer: 'fish', swim: [3.4, 8], food: ['blockbound:cod', 'blockbound:salmon', 'blockbound:tropical_fish', ...meatFor('shark')], ambientInterval: 600, wild: true, sprint: 8, stamina: 160, nose: 2.43, turn: 10 }),
  rhino: def({ type: 'rhino', eggColours: [0x8b8781, 0x55504b], displayName: 'Rhino', category: 'creature', maxHealth: 90, attack: 28, attackEvery: 44, scale: 1.15, width: 2.1, height: 2, eyeHeight: 1.5, speed: 0.23, followRange: 20, steady: 0.8, food: ['wheat', 'hay_block', 'apple'].map(bb), tempt: ['wheat', 'hay_block'].map(bb), temptSpeed: 1.1, ambientInterval: 320, wild: true, sprint: 7, stamina: 160, nose: 2.75, turn: 10, stepHeight: 1.1, spawnOn: GRASSY }),
  jaguar: def({ type: 'jaguar', eggColours: [0xd28f34, 0x1c1410], displayName: 'Jaguar', category: 'creature', maxHealth: 40, attack: 15, attackEvery: 17, width: 1.1, height: 1.3, eyeHeight: 1.05, speed: 0.26, followRange: 24, steady: 0.15, food: [...meatFor('jaguar'), 'blockbound:cod', 'blockbound:salmon'], ambientInterval: 300, wild: true, sprint: 7, stamina: 120, nose: 1.42, turn: 35, climbs: true, safeFall: 8, spawnOn: [...GRASSY, ...LEAVES, 'blockbound:mud'] }),
  anaconda: def({ type: 'anaconda', eggColours: [0x5d6330, 0x1d1c10], displayName: 'Anaconda', category: 'creature', maxHealth: 45, attack: 12, attackEvery: 30, width: 1.1, height: 0.55, eyeHeight: 0.45, speed: 0.19, followRange: 16, steady: 0.4, swimmer: 'amphibious', swim: [2.6, 5], food: [...meatFor('anaconda'), 'blockbound:cod', 'blockbound:salmon'], ambientInterval: 500, wild: true, sprint: 4, stamina: 100, nose: 2.5, tail: 2.9, turn: 16, stepHeight: 1, bushProof: true, spawnOn: [...GRASSY, 'blockbound:mud', 'blockbound:sand', 'blockbound:clay'] }),
  orca: def({ type: 'orca', eggColours: [0x14171c, 0xf2f4f5], displayName: 'Orca', category: 'water_creature', young: true, maxHealth: 120, attack: 26, attackEvery: 26, scale: 1.45, width: 1.9, height: 1.7, eyeHeight: 1, speed: 0.2, followRange: 28, steady: 0.8, swimmer: 'fish', swim: [3.8, 9], food: ['blockbound:cod', 'blockbound:salmon', 'blockbound:tropical_fish', ...meatFor('orca')], ambientInterval: 220, wild: true, sprint: 9, stamina: 220, nose: 2.9, tail: 3.4, turn: 7 }),
  eagle: def({ type: 'eagle', eggColours: [0x3a281a, 0xf4f2ea], displayName: 'Eagle', category: 'creature', maxHealth: 16, attack: 8, attackEvery: 20, scale: 0.85, width: 0.8, height: 0.95, eyeHeight: 0.8, speed: 0.2, followRange: 40, food: ['cod', 'salmon', 'rabbit', 'chicken'].map(bb), ambientInterval: 260, wild: true, sprint: 3, stamina: 200, nose: 0.55, turn: 40, noFallDamage: true, bushProof: true, spawnOn: [...GRASSY, ...LEAVES, 'blockbound:spruce_leaves', 'blockbound:birch_leaves', 'blockbound:stone', 'blockbound:snow_block', 'blockbound:podzol', 'blockbound:coarse_dirt', 'blockbound:red_sand', 'blockbound:terracotta', 'blockbound:gravel'] }),
  blue_whale: def({ type: 'blue_whale', eggColours: [0x4f6f87, 0xa9bfca], displayName: 'Blue Whale', category: 'water_creature', young: true, maxHealth: 300, attack: 36, attackEvery: 60, scale: 3.2, width: 4.8, height: 4.25, eyeHeight: 2.2, speed: 0.2, followRange: 32, steady: 1, swimmer: 'fish', swim: [2.4, 5.5], food: ['blockbound:cod', 'blockbound:salmon', 'blockbound:kelp'], ambientInterval: 500, wild: true, sprint: 5.5, stamina: 400, nose: 12, tail: 16, turn: 1.6 }),
  snow_leopard: def({ type: 'snow_leopard', eggColours: [0xc9c5bc, 0x3b3a3c], displayName: 'Snow Leopard', category: 'creature', maxHealth: 40, attack: 15, attackEvery: 17, width: 1.05, height: 1.25, eyeHeight: 1.02, speed: 0.27, followRange: 24, steady: 0.15, food: meatFor('snow_leopard'), ambientInterval: 360, wild: true, sprint: 7, stamina: 120, nose: 1.34, turn: 38, climbs: true, safeFall: 16, stepHeight: 1, bushProof: true, spawnOn: [...GRASSY, 'blockbound:snow_block', 'blockbound:stone', 'blockbound:packed_ice', 'blockbound:gravel', 'blockbound:podzol', 'blockbound:coarse_dirt'] }),
  elephant_seal: def({ type: 'elephant_seal', eggColours: [0x7a6553, 0xb08d76], displayName: 'Elephant Seal', category: 'creature', maxHealth: 80, attack: 22, attackEvery: 40, scale: 1.05, width: 1.6, height: 1.3, eyeHeight: 0.95, speed: 0.17, followRange: 18, steady: 0.8, swimmer: 'amphibious', swim: [3.4, 6.5], food: ['blockbound:cod', 'blockbound:salmon', 'blockbound:ink_sac'], ambientInterval: 260, wild: true, sprint: 3.2, stamina: 90, nose: 2.6, tail: 2.6, turn: 12, stepHeight: 1, spawnOn: [...GRASSY, 'blockbound:sand', 'blockbound:gravel', 'blockbound:stone', 'blockbound:snow_block', 'blockbound:ice', 'blockbound:packed_ice'] }),
  // vanilla Creeper, MushroomCow, Parched, Frostbite (26.4), SnowGolem, Ravager and Creaking (see server/mobs of the same names).
  creeper: def({ type: 'creeper', eggColours: [0x0da70b, 0x101010], displayName: 'Creeper', category: 'monster', maxHealth: 20, width: 0.6, height: 1.7, eyeHeight: 1.445, speed: 0.25, attack: 0 }),
  mooshroom: def({ ...DEFS_COW, type: 'mooshroom', eggColours: [0xa00f10, 0xb7b7b7], displayName: 'Mooshroom', spawnOn: ['blockbound:mycelium'] }),
  parched: def({ type: 'parched', eggColours: [0xc9b48a, 0x6f5a3c], displayName: 'Parched', category: 'monster', maxHealth: 16, width: 0.6, height: 1.99, eyeHeight: 1.74, speed: 0.25, undead: true, ridingOffset: -0.7 }),
  frostbite: def({ type: 'frostbite', eggColours: [0x7fb4d8, 0xe6f6ff], displayName: 'Frostbite', category: 'monster', maxHealth: 24, width: 0.6, height: 1.95, eyeHeight: 1.74, speed: 0.23, attack: 3, armor: 2, followRange: 35, sunBurns: true, undead: true, ridingOffset: -0.7 }),
  snow_golem: def({ type: 'snow_golem', eggColours: [0xd9f2f2, 0x81a4a4], displayName: 'Snow Golem', category: 'misc', maxHealth: 4, width: 0.7, height: 1.9, eyeHeight: 1.7, speed: 0.2, hatesWater: true, noFallDamage: true }),
  ravager: def({ type: 'ravager', eggColours: [0x757470, 0x5b5049], displayName: 'Ravager', category: 'monster', maxHealth: 100, width: 1.95, height: 2.2, eyeHeight: 1.87, speed: 0.3, attack: 12, steady: 0.75, followRange: 32, stepHeight: 1, xp: 20, seatHeight: 2.1 }),
  // vanilla WitherBoss (see server/mobs/wither.ts).
  wither: def({ type: 'wither', eggColours: [0x141414, 0x4d72a0], displayName: 'Wither', category: 'monster', maxHealth: 300, width: 0.9, height: 3.5, eyeHeight: 2.9, speed: 0.6, attack: 0, armor: 4, followRange: 40, fireImmune: true, undead: true, noFallDamage: true, webProof: true, xp: 50 }),
  creaking: def({ type: 'creaking', eggColours: [0x5f5a56, 0xfc7812], displayName: 'Creaking', category: 'monster', maxHealth: 1, width: 0.9, height: 2.7, eyeHeight: 2.3, speed: 0.4, attack: 3, followRange: 32, stepHeight: 1.0625 }),
  // vanilla CamelHusk and ZombieHorse: the dead ones of their kind, which come with a rider (see finalize.ts).
  // Copper golem and allay (server/mobs/copperGolem.ts, allay.ts).
  copper_golem: def({ type: 'copper_golem', eggColours: [0xc06b50, 0xe8a07c], displayName: 'Copper Golem', category: 'misc', maxHealth: 12, width: 0.49, height: 0.98, eyeHeight: 0.8125, speed: 0.2, stepHeight: 1, noFallDamage: true, leashable: true }),
  allay: def({ type: 'allay', eggColours: [0x00daff, 0x00adff], displayName: 'Allay', category: 'creature', maxHealth: 20, width: 0.35, height: 0.6, eyeHeight: 0.36, speed: 0.1, flySpeed: 0.1, hovers: true, attack: 2, noFallDamage: true }),
  // vanilla Sniffer: finds the seeds of plants long gone (see server/mobs/sniffer.ts).
  sniffer: def({
    type: 'sniffer', eggColours: [0x871e09, 0x537077], displayName: 'Sniffer', category: 'creature', maxHealth: 14, width: 1.9, height: 1.75, eyeHeight: 1.05, speed: 0.1, panicSpeed: 2, stepHeight: 1,
    food: ['blockbound:torchflower_seeds'], tempt: ['blockbound:torchflower_seeds'], temptSpeed: 1.25, ambientInterval: 120, leashable: true,
  }),
  // vanilla SulfurCube (see server/mobs/sulfurCube.ts): counted among the monsters of its caves, and no danger to anyone.
  sulfur_cube: def({
    type: 'sulfur_cube', eggColours: [0xd8cf4a, 0x7f7a1e], displayName: 'Sulfur Cube', category: 'monster', harmless: true, maxHealth: 8, width: 0.98, height: 0.98, eyeHeight: 0.6, speed: 0.4, young: true, xp: 2, leashable: true,
  }),
  // vanilla Nautilus and ZombieNautilus (see server/mobs/nautilus.ts); their speed counts ten times over in the water, like a dolphin's.
  nautilus: def({
    type: 'nautilus', eggColours: [0xdca785, 0x8c3b2e], displayName: 'Nautilus', category: 'water_creature', maxHealth: 15, width: 0.875, height: 0.95, eyeHeight: 0.2751, speed: 0.1, attack: 3, steady: 0.3,
    swimmer: 'fish', young: true, food: NAUTILUS_FOOD, tempt: NAUTILUS_FOOD, temptSpeed: 1.3, ambientInterval: 120, noFallDamage: true, followRange: 16, leashable: true,
    seatHeight: 1.1375, seatBack: -0.1, mount: { seats: 1, saddle: true, armor: 'nautilus', chest: false, temper: 0, bare: true, dash: true },
  }),
  zombie_nautilus: def({
    type: 'zombie_nautilus', eggColours: [0x4c7a55, 0xb3bfa1], displayName: 'Zombie Nautilus', category: 'monster', maxHealth: 15, width: 0.875, height: 0.95, eyeHeight: 0.2751, speed: 0.11, attack: 3, steady: 0.3,
    swimmer: 'fish', undead: true, sunBurns: true, food: NAUTILUS_FOOD, tempt: NAUTILUS_FOOD, temptSpeed: 1.3, ambientInterval: 120, noFallDamage: true, followRange: 16, leashable: true,
    seatHeight: 1.1375, seatBack: -0.1, mount: { seats: 1, saddle: true, armor: 'nautilus', chest: false, temper: 0, bare: true, dash: true },
  }),
  camel_husk: def({
    type: 'camel_husk', eggColours: [0xa07f52, 0x5c6b45], displayName: 'Camel Husk', category: 'creature', maxHealth: 32, width: 1.7, height: 2.375, eyeHeight: 2.275,
    speed: 0.09, panicSpeed: 4, food: ['blockbound:rabbit_foot'], tempt: ['blockbound:rabbit_foot'], temptSpeed: 2.5, undead: true, safeFall: 6, fallDamage: 0.5, stepHeight: 1.5, ambientInterval: 400,
    seatHeight: 2, mount: { seats: 2, saddle: true, armor: null, chest: false, temper: 0, gentle: true, dash: true },
  }),
  zombie_horse: def({
    type: 'zombie_horse', eggColours: [0x315234, 0x97c284], displayName: 'Zombie Horse', category: 'creature', maxHealth: 25, width: 1.3965, height: 1.6, eyeHeight: 1.52,
    speed: 0.2, panicSpeed: 1.2, food: ['blockbound:red_mushroom'], tempt: ['blockbound:red_mushroom'], temptSpeed: 1.25, undead: true, sunBurns: true, safeFall: 6, fallDamage: 0.5, stepHeight: 1, ambientInterval: 400, scale: 1.1,
    seatHeight: 1.31875, mount: { seats: 1, saddle: true, armor: 'horse', chest: false, temper: 100 },
  }),
  // vanilla Illusioner and Giant, which only commands bring.
  illusioner: def({ type: 'illusioner', eggColours: [0x135d9b, 0x959b9b], displayName: 'Illusioner', category: 'monster', maxHealth: 32, width: 0.6, height: 1.95, eyeHeight: 1.62, speed: 0.5, followRange: 18 }),
  giant: def({ type: 'giant', eggColours: [0x00afaf, 0x799c65], displayName: 'Giant', category: 'monster', maxHealth: 100, width: 3.6, height: 12, eyeHeight: 10.44, speed: 0.5, attack: 50, scale: 6 }),
  motor_boat: craft('motor_boat', 'Motor Boat'), expedition_boat: craft('expedition_boat', 'Iron Expedition Boat'), submarine: craft('submarine', 'Submarine'),
  ...(Object.fromEntries(BOAT_TYPES.map((t) => { const b = boatOf(t)!, w = b.wood.split('_').map((s) => s[0].toUpperCase() + s.slice(1)).join(' '); return [t, craft(t, `${w} ${b.raft ? 'Raft' : 'Boat'}${b.chest ? ' with Chest' : ''}`)]; })) as Record<BoatType, MobDef>),
  minecart: cart('minecart', 'Minecart'), chest_minecart: cart('chest_minecart', 'Minecart with Chest'), furnace_minecart: cart('furnace_minecart', 'Minecart with Furnace'),
  tnt_minecart: cart('tnt_minecart', 'Minecart with TNT'), hopper_minecart: cart('hopper_minecart', 'Minecart with Hopper'), command_block_minecart: cart('command_block_minecart', 'Minecart with Command Block'), spawner_minecart: cart('spawner_minecart', 'Minecart with Monster Spawner'),
};
MOBS.zombie.family = MOBS.husk.family = MOBS.drowned.family = MOBS.zombie_villager.family = MOBS.frostbite.family = 'zombie';
MOBS.skeleton.family = MOBS.stray.family = MOBS.bogged.family = MOBS.parched.family = 'skeleton';
MOBS.mooshroom.family = 'cow';
MOBS.camel_husk.family = 'camel';
MOBS.spider.family = MOBS.cave_spider.family = 'spider';
MOBS.horse.family = MOBS.donkey.family = MOBS.mule.family = MOBS.zombie_horse.family = MOBS.skeleton_horse.family = 'horse';
MOBS.trader_llama.family = 'llama';
MOBS.wither_skeleton.family = 'skeleton';
MOBS.slime.family = MOBS.magma_cube.family = 'slime';
MOBS.piglin.family = MOBS.piglin_brute.family = MOBS.zombified_piglin.family = 'piglin';
MOBS.hoglin.family = MOBS.zoglin.family = 'hoglin';
MOBS.nautilus.family = MOBS.zombie_nautilus.family = 'nautilus';

/** A mob's family, or its own type for animals. */
export function familyOf(type: MobType): MobFamily | MobType {
  return MOBS[type].family ?? type;
}

export { STEW_FLOWERS } from '../inventory/stew';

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
/** Tamed by a player (vanilla TamableAnimal.isTame). */
export const MOB_TAME = 256;
/** Sitting (vanilla isInSittingPose). */
export const MOB_SITTING = 512;
/** Angry at someone (vanilla NeutralMob.isAngry): bared teeth, raised tail. */
export const MOB_ANGRY = 1024;
/** Begging: head tilted at a player holding a bone or food (vanilla Wolf.isInterested). */
export const MOB_INTERESTED = 2048;
/** Soaked: a wolf's coat darkens until it shakes itself dry. */
export const MOB_WET = 4096;
/** Foxes (vanilla Fox flags): crouched to pounce, asleep, stuck head first in the snow, and in mid-pounce. */
export const MOB_CROUCHING = 8192;
export const MOB_SLEEPING = 16384;
export const MOB_FACEPLANTED = 32768;
export const MOB_POUNCING = 65536;
/** Cats: at a run, and curled up on a bed (vanilla isSprinting, Cat.isLying). */
export const MOB_SPRINTING = 131072;
export const MOB_LYING = 262144;
/** A flier in the air (vanilla Parrot.isFlying). */
export const MOB_FLYING = 524288;
/** A polar bear reared up on its hind legs (vanilla DATA_STANDING_ID). */
export const MOB_STANDING = 1048576;
/** An armadillo curled up in its shell. */
export const MOB_ROLLED = 2097152;
/** Pandas: munching (vanilla Panda.isEating), and trembling in a thunderstorm (isScared). */
export const MOB_EATING = 4194304;
export const MOB_SCARED = 8388608;
/** A swimmer that is in water (frogs kick instead of walking). */
export const MOB_SWIMMING = 16777216;
/** A piglin dancing for joy. */
export const MOB_DANCING = 33554432;

/** Entity reach for attacking (vanilla entity_interaction_range: 3, creative 5). */
export function entityReach(creative: boolean): number {
  return creative ? 5 : 3;
}

/**
 * Damage after armor (vanilla CombatRules.getDamageAfterAbsorb):
 * each armor point blocks 4%, reduced against big hits, at most 80%.
 */
export function damageAfterArmor(damage: number, armor: number, toughness = 0, breach = 0): number {
  const f = 2 + toughness / 4;
  const g = Math.max(0, Math.min(20, Math.max(armor - damage / f, armor * 0.2)));
  // vanilla Breach: armor does 15% less for each of its levels.
  return damage * (1 - Math.max(0, g / 25 - 0.15 * breach));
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

/** What a client knows of a mob it is pointing at, beyond its type. */
export interface MobInteractView {
  /** What hangs or stands there, and whether an armor stand has something in a slot. */
  prop?: Prop;
  has?: (slot: 'feet' | 'legs' | 'chest' | 'head' | 'mainhand' | 'offhand') => boolean;
  /** Tamed, and by this player. */
  tame?: boolean;
  ownedByMe?: boolean;
  angry?: boolean;
  baby?: boolean;
  health?: number;
  maxHealth?: number;
  /** A lead can go on it now; it hangs on mine, or on something. */
  leashable?: boolean;
  leash?: 'mine' | 'other';
  /** Something is tied to it. */
  holding?: boolean;
  /** The player sneaks: then villagers and traders are left alone. */
  sneaking?: boolean;
  /** Shorn already. */
  sheared?: boolean;
  /** The player holds an animal on a lead and sneaks; the tag in their hand has a name on it. */
  tying?: boolean;
  tagged?: boolean;
  /** It wears a saddle; it holds something already. */
  saddled?: boolean;
  busy?: boolean;
  /** An allay dances; a copper golem wears a poppy, is waxed, is no longer bright. */
  dances?: boolean;
  flowered?: boolean;
  waxed?: boolean;
  aged?: boolean;
  /** Every seat on its back is taken. */
  full?: boolean;
}

/**
 * Does using `item` on a mob of `type` act on the mob rather than being used
 * as usual (vanilla Mob.interact returning a consuming result on the client)?
 * Shears on sheep, a bucket on a cow, dye on sheep, a spawn egg on an animal
 * of its own kind, and breeding food on its animal; what tames a wild animal
 * that is not angry; anything on your own tamed animal (feeding, dyeing its
 * collar or telling it to sit). Shared by the client (to not eat the carrot
 * it is feeding to a pig) and the server.
 */
export function itemActsOnMob(item: string | null, type: MobType, view: MobInteractView = {}): boolean {
  // Names and leads come first, for every mob (vanilla Mob.checkAndHandleImportantInteractions and Entity.interact).
  if (item === 'blockbound:name_tag' && view.tagged) return true;
  if (view.leash === 'mine' || (view.tying && view.leashable && !view.baby)) return true;
  if (item === 'blockbound:shears' && (view.leash || view.holding)) return true;
  if (item === 'blockbound:lead' && view.leashable) return true;
  if (MOBS[type].mount && !LED_BY[type]) {
    // Anything used on a grown one feeds, equips, angers or mounts it.
    const d = MOBS[type].mount!, tame = !!view.tame || !!d.gentle;
    if (view.full) return false;
    // (A tame grown one in full health leaves all but golden food: then it is eaten or used as usual.)
    if (item && MOBS[type].food.includes(item)) return !tame || !!view.baby || MOBS[type].tempt.includes(item) || view.health === undefined || view.health < (view.maxHealth ?? 0);
    if (item === `blockbound:${type}_spawn_egg`) return true;
    return !view.baby && (tame || d.temper > 0);
  }
  if (LED_BY[type]) {
    if (item && (MOBS[type].food.includes(item) || item === `blockbound:${type}_spawn_egg`)) return true;
    if (item === 'blockbound:saddle' && !view.saddled && !view.baby) return true;
    return !!view.saddled && !view.full && !view.sneaking && !view.baby;
  }
  // A grown piglin that is not busy with something already takes gold (vanilla PiglinAi.canAdmire).
  if (type === 'piglin') return (item === 'blockbound:gold_ingot' && !view.baby && !view.busy);
  if (item === 'blockbound:cookie' && type === 'parrot') return true;
  if (MOBS[type].tameable) {
    if (view.tame) return !!view.ownedByMe || (!!item && MOBS[type].food.includes(item));
    if (item && MOBS[type].tameItems.includes(item)) return !view.angry;
  }
  if (item === 'blockbound:golden_apple' && type === 'zombie_villager') return true;
  // Anything used on them opens their trades, but their own egg.
  if ((type === 'villager' || type === 'wandering_trader') && !view.sneaking && item !== `blockbound:${type}_spawn_egg`) return true;
  if (type === 'allay') return item ? !view.busy || (item === 'blockbound:amethyst_shard' && !!view.dances) : !!view.busy;
  if (type === 'copper_golem') return !item ? !!view.busy : item === 'blockbound:shears' ? !!view.flowered : item === 'blockbound:honeycomb' ? !view.waxed : item.endsWith('_axe') && (!!view.waxed || !!view.aged);
  if (!item) return false;
  if (item === 'blockbound:shears') return type === 'sheep' || type === 'mooshroom' || ((type === 'bogged' || type === 'snow_golem') && !view.sheared);
  if (item.endsWith('_dye')) return type === 'sheep';
  if (item === 'blockbound:brush') return type === 'armadillo' && !view.baby;
  if (item === 'blockbound:water_bucket') return type in BUCKETS;
  if (item === 'blockbound:bucket') return type === 'cow' || type === 'mooshroom' || type === 'goat';
  if (type === 'creeper' && (item === 'blockbound:flint_and_steel' || item === 'blockbound:fire_charge')) return true;
  if (type === 'mooshroom' && (item === 'blockbound:bowl' || STEW_FLOWERS[item])) return true;
  if (item.endsWith('_spawn_egg')) return item === `blockbound:${type}_spawn_egg` && hasYoung(type);
  return MOBS[type].food.includes(item);
}
