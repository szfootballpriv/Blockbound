import { hungAt, isProp, newProp, type Prop, type PropType } from '../../mobs/props';
import { loadMannequin } from '../../mobs/mannequin';
import { loadProp, strikeProp, tickProp } from './props';
import { CAVE_TICKS } from '../caveLife';
import { cauldronHolds, dousedIn } from '../restLife';
import { hurtDragon, newDragon, tickDragon } from './dragon';
import { LIFTS, newShell, type Bullet } from './shell';
import { aimBullet, shulkerHurt, tickBullet, tickShulker } from './shulker';
import type { DragonPart } from '../../mobs/dragon';
import { clipBlocks } from '../arrows';
import { fireStateAt } from '../fire';
import { GameRules } from '../../game/gamerules';
import type { SoundName } from '../../audio/names';
import { tickHappyGhast, useOnHappyGhast } from './happyGhast';
import { bonusDamage, enchantLevel, protection, wearAfter } from '../../inventory/enchantments';
import { setAlight, targetKind } from '../enchantHits';
import type { World } from '../../world/World';
import type { Chunk } from '../../world/Chunk';
import { FROGSPAWN, INFESTED_HOST, blockByName, blockIdByName,
  AIR, BERRY_AGE, IS_CAULDRON, CACTUS, COLLISION, FIRE_AGE, SHEEP_WOOL_COLOURS, BEDROCK, EGG_STATE, SWEET_BERRY_BUSH, type SheepColour,
} from '../../world/blocks';
import { BLOCKS, MAGMA_BLOCK, CAMPFIRE_STATE, SOUL_FIRE } from '../../world/blocks';
import { BAMBOO_STATE, FLUID_KIND, FLUID_LAVA, FLUID_WATER, bambooShiftX, bambooShiftZ } from '../../world/blocks';
import { carry } from '../../world/fluids';
import { IS_SHAPED, shapeAt } from '../../world/shapes';
import { rayBox } from '../../interaction/raycast';
import { biomeById } from '../../world/biomes';
import { CHUNK_SIZE, MAX_Y, MIN_Y } from '../../world/constants';
import { Random } from '../../world/gen/random';
import { eachStep, wouldLead } from './reins';
import { fullness } from '../../inventory/fullness';
import { bubbled, craftDrops, loadCraft, newCraft, tickCraft, type CraftEnv } from './craft';
import { craftOf, hullSpots, type CraftType } from '../../mobs/crafts';
import { blowUp, cartDrops, couple, lightCart, loadCart, newCart, nudge, tickCart, type CartEnv } from './cart';
import type { CartType } from '../../mobs/carts';
import type { MobSpawner } from '../mobSpawner';
import { CREEPER_POWER, FUSE, creeperFell, newCreeper, tickCreeper } from './creeper';
import { snowBody, tickSnowGolem } from './snowFolk';
import { newRavager, raids, reels, tickRavager } from './ravager';
import { newWither, tickWither, armoured, CHARGE_TICKS, witherBody, type WitherWorks } from './wither';
import { newCreaking, tearDown, tickCreaking } from './creaking';
import { EGG_OF, FARM_ANIMALS, LED_BY, farmVariantFor, isFarmVariant, STRAYS, STEW_FLOWERS, BODY_TYPES, PEACEABLE, WILD_VARIANTS, ARMOR_EQUIP_SLOTS, EQUIP_SLOTS, MOBS, WILD_TYPES, CAT_VARIANTS, FROG_VARIANTS, AXOLOTL_VARIANTS, PANDA_GENES, PARROT_VARIANTS, FOX_VARIANTS, RABBIT_VARIANTS, WOLF_VARIANTS, damageAfterArmor, familyOf, horseCoat, LLAMA_COLOURS, SALMON_SIZES, hasYoung, slimeSize, randomSalmon, randomTropical, tropicalFish, catVariantFor, foxVariantFor, rabbitVariantFor, wolfVariantFor, frogVariantFor, type EquipSlot, type MobType, type PandaGene, type WildType } from '../../mobs/defs';
import { isInLava, isInWater, onto, softness } from '../../player/physics';
import { CURRENT } from '../../world/bubbles';
import { specialMultiplier } from '../../mobs/difficulty';
import { FIRE_CAUSES, PAST_RESISTANCE, UNDEAD_IMMUNE, effectTicks, instantAmount, loadEffects, passTick, resisted } from '../../mobs/effects';
import { POTIONS, SPLASH_MIN_TICKS, arrowItem, type PotionId } from '../../inventory/potions';
import { getItem, type EffectId } from '../../inventory/items';
import { isCaptain, finalizeSpawn, foxMouth, pickupSlot, zombieAttributes, type FinalizeEnv, type SpawnReason } from './finalize';
import type { DamageCause, Difficulty, MobEvent } from '../../game/protocol';
import { COLD_HURTS, COLD_PROOF, BABY_START_AGE, bornAt, BREED_COOLDOWN, DEATH_TICKS, DEFAULT_DROP_CHANCE, INVULNERABLE_TICKS, LOVE_TICKS, Mob, type SavedMob } from './Mob';
import { findCraftingRecipe } from '../../inventory/recipes';
import { GoalSelector, JUMP, LOOK, MOVE, registerGoals, type MobEnv, type MobPlayer } from './goals';
import './monsters'; // hostile AI registers itself with the goal tables
import './tamable'; // so do wolves
import './rabbit';
import './parrot';
import './polarBear';
import { REARING_TICKS, bond, comeOfAge, court, litter, settle, succeed, wrongPair } from './family';
import { WILD_MEAT, type MeatAnimal } from '../../inventory/wildMeat';
import { tickEagle } from './wilder';
import { animalsOf, wildPlace } from './homes';
import { SPECIAL_HOLD, cry, dine, killed as wildKill, peaceful as isPeaceful, placedPause, prevailed, rivalPause, scavenges, soothe, spars, tickWild, toTheDeath, wantsFood, wildThrow, wildVariant, wildYoungOf } from './wild';
import { frogJumpPause, TADPOLE_TICKS } from './frog';
import { hang, tickBat } from './bat';
import { AXOLOTL_AIR, HUNT_COOLDOWN, PLAY_DEAD_TICKS, isPrey } from './axolotl';
import { addTurtleGoals } from './turtle';
import { DOLPHIN_AIR, leaveSchool, newSquid, tickDolphin, tickPufferfish, tickSquid } from './water';
import { giveBamboo, inheritGenes, pandaFree, personality, randomGene, setGenes, tickPanda } from './panda';
import { DANGER_TICKS, scaredBySomething, scutePause } from './armadillo';
import { GOAT_HORNS, jumpPause, ramPause, screaming } from './goat';
import { feedMount, horsesMate, inheritHorse, loadMount, mountBusy, mountDrops, newMount, randomHorseVariant, randomLlama, rear, shearGear, tickMount, useOnMount } from './horse';
import './llama';
import { PhantomSpawner, tickPhantom } from './phantom';
import { miteGone } from './endermite';
import { TraderSpawner, VISIT_TICKS, besideCell, stockUp, tickTrader, type TraderClock } from './trader';
import { fillChest } from '../loot';
import { CART_TYPES } from '../../mobs/carts';
import { dress, eatForChild, farewell, greet, loadTrader, newTrader, pocket, progress, reputation, think, tickVillager, traded, wakeUp, wantsItem } from './villager';
import { Places, type Place } from './places';
import { findPath } from './pathfinding';
import { NearestMobTargetGoal } from './tamable';
import { JOBS, JOB_NAMES, jobAt, learnt, type Job } from '../../mobs/trades';
import type { Merchant } from '../menus';
import { touchPlayers } from './slime';
import { ALARM_TICKS } from './silverfish';
import { tickWitch } from './witch';
import './breeze';
import { agePause, newCopper, tickCopperGolem, type GolemWork } from './copperGolem';
import { tickNautilus, useOnNautilus } from './nautilus';
import { CUBE_POWER, cubePushed, cubeStruck, disgorge, lightCube, swallow, tickCube } from './sulfurCube';
import { archetypeOf } from '../../mobs/sulfurCube';
import { DIG_REST, newSniffer, PLACES } from './sniffer';
import { growCropAt } from '../../world/crops';
import { allayRoom, hearsNote, newAllay, tickAllay, TWIN_TICKS } from './allay';
import './warden';
import { busy } from './wardenMind';
import { BUILT, GOLEM_LIFT, golemBody, golemCracks } from './golem';
import { GLOW_AFTER, Siege, alarm, callGolem, revealOutlaws } from './village';
import { CURSE_TICKS, spiky, tickGuardian } from './guardian';
import { ILLAGERS, tickEvoker, tickVex, vexLife } from './illagers';
import type { Hive } from '../hive';
import { loadBee, newBee, sting, tickBee } from './bee';
import { canLeash, leaveCaravan, loadLeash, tickLeash, type LeashWorld } from './leash';
import type { MapKind } from '../../game/maps';
import { cleanName, copyStack, sanitize, type ItemStack } from '../../inventory/Inventory';
import { tickCamel, standAtOnce } from './camel';
import { CREEP, DASH } from './cat';
import { CROUCH_TICKS, clearFoxStates } from './fox';
import './piglin';
import { admire, lovedByPiglins, pocketed, piglinHoard, piglinHurt, piglinSlot, piglinTakes, takesGold, tickPiglin, angerPiglins } from './piglin';
import { HOMESICK_TICKS, hoglinHurt, outOfPlace, tickBlaze, tickGhast, tickStrider, tickZombified, tuskThrow } from './nether';
import { blink, tickEnderman } from './enderman';
import { canSurvive } from '../../world/rules';
import { END, NETHER, isGround } from '../../world/dimensions';
import { NetherNoise } from '../../world/gen/nether/noise';
import type { Haunts } from './haunts';
import { NetherStructures } from '../../world/gen/nether/structures';
import { collectCollisions, inPowder } from '../../player/physics';
import { NaturalSpawner, babyInGroup, lavaUnderRoof, biomeAllows, groupSize, spawnsOn, risky, START_PEACE } from './spawner';

/** What the mob system needs from the server. */
export interface MobHost {
  world: World;
  /** A player struck something dead. */
  killed?(playerId: string): void;
  /** Leave experience orbs at a spot. */
  dropXp(x: number, y: number, z: number, amount: number): void;
  rand(): number;
  seed: number;
  /** The seed the land was made from: where its structures stand follows from it. */
  terrain: number;
  /** The biome of the caves at a block, where it is not that of the land above; 0: none. */
  below?(x: number, y: number, z: number): number;
  players(): Iterable<MobPlayer>;
  player(id: string): MobPlayer | null;
  isDay(): boolean;
  /** Vanilla skyDarken (0-11): how much the sky light is dimmed by night and weather. */
  skyDarken(): number;
  /** Is rain falling on this cell? */
  rainingAt(x: number, y: number, z: number): boolean;
  difficulty(): Difficulty;
  thundering(): boolean;
  fullMoon(): boolean;
  /** Take a pet onto its owner's shoulder; false when it cannot sit there now. The pet then leaves the world. */
  shoulder(m: Mob): boolean;
  /** Where a player who holds a lead is; 'gone' when dead, null when not here. */
  holderPlayer(id: string): { x: number; y: number; z: number; riding: number | null } | 'gone' | null;
  /** Every player riding it gets off, beside it. */
  unseat(m: Mob): void;
  /** A saved mount is back in the world: those of `riders` who are here get back on. */
  reseat(m: Mob, riders: string[]): void;
  /** A player has come here but is not standing in the world yet. */
  arriving(id: string): boolean;
  /** Is this player in creative mode? */
  creative?(id: string): boolean;
  /** The mount fell, and its riders feel it too. */
  ridersFell(m: Mob, damage: number): void;
  /** The world spawn (no natural spawning within 24 blocks of it). */
  worldSpawn(): { x: number; z: number };
  /** A monster's melee hit on a player (difficulty scaling, knockback). */
  attackPlayer(m: Mob, p: MobPlayer, ram?: { strength: number; x: number; z: number }): boolean;
  /** What a comparator reads beside this cell may have changed; an armor stand broke to bits, or was dressed; the world's clock, for what remembers when. */
  reads?(x: number, y: number, z: number): void;
  /** A frame lost what was in it. */
  emptied?(m: Mob, was: ItemStack): void;
  splinters?(m: Mob): void;
  dressed?(m: Mob, item: string): void;
  /** One mob's blow on another landed: what the enchantments of both do. */
  afterHit(m: Mob, victim: Mob): void;
  /** What a player holds in their main hand. */
  heldBy(id: string): ItemStack | null;
  /** A skeleton looses an arrow at a target (a player or a mob). */
  shootArrow(m: Mob, p: MobPlayer, power: number): void;
  /** A drowned throws the trident it holds. */
  hurlTrident(m: Mob, p: MobPlayer): void;
  /** A llama spits at someone (vanilla LlamaSpit). */
  spit(m: Mob, p: MobPlayer): void;
  /** A ghast or a blaze sends a fireball off. */
  fireball(m: Mob, x: number, y: number, z: number, dx: number, dy: number, dz: number, big: boolean): void;
  /** The dragon spits a ball of its breath; the breath lies somewhere, `r` wide for so many ticks; it strikes a player. */
  breath?(m: Mob, x: number, y: number, z: number, dx: number, dy: number, dz: number): void;
  haze?(m: Mob, x: number, y: number, z: number, r: number, ticks: number, harm: number): void;
  maul?(m: Mob, playerId: string, amount: number): void;
  /** What a shulker shot strikes a player: did it hurt? */
  lift?(bullet: Mob, shooter: Mob | undefined, playerId: string): boolean;
  /** An end crystal was broken, or something else broke it. */
  crystal?(m: Mob, src: MobDamage): void;
  /** A breeze shoots a ball of wind. */
  wind?(m: Mob, p: MobPlayer): void;
  /** Something throws a player into the air. */
  hurl(playerId: string, vx: number, vy: number, vz: number): void;
  /** How little a blow moves a player, 0 to 1 (vanilla knockback resistance). */
  steadiness(playerId: string): number;
  /** Magic from a mob, or its spikes, hurts a player; an elder guardian's curse shows itself to one; fangs come up out of the ground. */
  zap?(m: Mob, playerId: string, amount: number, how?: 'magic' | 'thorns' | 'sonicBoom' | 'sulfurCubeHot'): void;
  /** Freeze the water about the feet of a mob, three blocks around. */
  frost?(m: Mob): void;
  /** A warden's shout, `n` blocks along (dx, dy, dz); darkness about a place; something died (true: a catalyst has what it knew). */
  shout?(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number): void;
  darken?(x: number, y: number, z: number, range: number): void;
  /** A map to somewhere, made near (x, z); and does the one on offer lead anywhere? */
  chart?(kind: MapKind, x: number, z: number): ItemStack | null;
  leads?(s: ItemStack): boolean;
  died?(m: Mob, xp: number, by: string | null): boolean;
  curse?(playerId: string): void;
  jaws?(x: number, y: number, z: number, angle: number, wait: number): void;
  /** The crumbs and the noise of a block that is about to go. */
  broke?(x: number, y: number, z: number): void;
  /** A snow golem or a frostbite throws something. */
  lob?(m: Mob, p: MobPlayer, item: string, speed: number, spread: number): void;
  /** A creeper goes off; what was on it hangs in the air. */
  burst?(m: Mob, power: number): void;
  /** A blow that did nothing to a creaking: its heart shows itself. */
  heartStruck?(m: Mob): void;
  /** A wither shoots a skull, is whole, breaks what is about it; and what it kills leaves a rose. */
  witherWorks?: WitherWorks;
  witherRose?(x: number, y: number, z: number): void;
  /** What its effects do when it is hurt, and as it dies (see lastEffects.ts). */
  stirs?(m: Mob): void;
  lastBreath?(m: Mob): void;
  /** What copper golems work with; a jukebox plays near by; there is a note block here. */
  golemWork?: GolemWork;
  music?(x: number, y: number, z: number, r: number): boolean;
  noteBlock?(x: number, y: number, z: number): boolean;
  /** Is the heart of a creaking still there and awake? */
  heartBeats?(m: Mob): boolean;
  /** Is it warm enough for snow to melt here? */
  melts?(x: number, y: number, z: number): boolean;
  /** Sparks over something waxed or scraped. */
  glints?(m: Mob, colour: string): void;
  /** A witch throws a splash potion. */
  throwPotion(m: Mob, p: MobPlayer, item: string): void;
  /** How bright the moon is, 0 (new) to 1 (full). */
  moon(): number;
  /** Something to be heard at a place. */
  sound?(name: SoundName, x: number, y: number, z: number, volume?: number, pitch?: number): void;
  /** A cart full of TNT goes off, and the rails under it hold. */
  blast(x: number, y: number, z: number, power: number): void;
  /** A cart with a hopper takes something in. */
  gather(m: Mob): void;
  /** A cart with a command block runs its command. */
  runCart(m: Mob): void;
  /** A tick of a spawner that rides in a cart. */
  cage?(c: MobSpawner): void;
  /** A puff of smoke the size of a mob. */
  puff(m: Mob): void;
  playerEffect(id: string, effect: EffectId, ticks: number, amplifier?: number): void;
  /** Regeneration for a player who fought beside an axolotl: 5 seconds more each time, 2 minutes at most. */
  axolotlHelps(id: string): void;
  /** One of the turtle eggs there breaks, one time in `chance`. */
  trampleEgg(x: number, y: number, z: number, chance: number): void;
  /** One stands on something that gives way. */
  treads(x: number, y: number, z: number, feet: number): void;
  /** What coming down on a spike does to one that fell so far. */
  impaled(x: number, y: number, z: number, fell: number): number;
  /** A bolt that is only for show. */
  flash(x: number, y: number, z: number): void;
  /** Vanilla local difficulty at a position (DifficultyInstance.getEffectiveDifficulty). */
  localDifficulty(x: number, y: number, z: number): number;
  spawnItem(x: number, y: number, z: number, stack: ItemStack, v?: [number, number, number], pickupDelay?: number): void;
  /** Dropped items whose box touches the box given. */
  itemsTouching(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Iterable<{ stack: ItemStack; pickupDelay: number; x: number; y: number; z: number }>;
  /** A mob took `count` of a dropped item (the item flies to it; the rest stays). */
  itemTaken(e: { stack: ItemStack; pickupDelay: number }, m: Mob, count: number): void;
  /** A zombie works at a door: crack stage 0-9, or -1 when it stops. */
  doorProgress(m: Mob, x: number, y: number, z: number, stage: number): void;
  /** A zombie bangs on a door (vanilla level event 1019). */
  doorBang(x: number, y: number, z: number): void;
  /** A zombie breaks a door down: both halves go, without a drop (vanilla levelEvents 1021 and 2001). */
  breakDoor(x: number, y: number, z: number): void;
  /** Pick a ripe berry bush down to a bare one: how many berries it gave (0 when it was not ripe). */
  harvestBerries(x: number, y: number, z: number): number;
  /** Break particles and sound of a block a mob destroyed. */
  blockBroken(x: number, y: number, z: number, block: number): void;
  allocId(): number;
  raining(): boolean;
  beesStayHome(): boolean;
  hiveAt(x: number, y: number, z: number): Hive | null;
  hivesNear(x: number, y: number, z: number, r: number): Hive[];
  enterHive(m: Mob): boolean;
  dayTime(): number;
  gameTime(): number;
  toggleDoor(x: number, y: number, z: number): void;
  /** Is a player asleep in the bed whose head is here; and where one gets out of it. */
  playerInBed(x: number, y: number, z: number): boolean;
  bedside(x: number, y: number, z: number): Place | null;
  compost(x: number, y: number, z: number, item: string): boolean;
  composterTaken(x: number, y: number, z: number): void;
  /** When the next wandering trader comes. */
  traderClock: TraderClock;
  /** Sparkles over something that just grew. */
  grew(x: number, y: number, z: number): void;
}

/** Who or what hurt a mob. */
export interface MobDamage {
  cause: DamageCause | 'player' | 'thrown';
  /** The attacking player (knockback direction, panic, player-only loot). */
  player?: { id: string; x: number; z: number };
  /** The attacking mob (a melee hit, or the shooter of an arrow): revenge and panic. */
  mob?: Mob;
  /** Where the knockback comes from when it is not the player's position (an arrow's flight). */
  from?: { x: number; z: number };
  /** Knocks nobody back by itself (vanilla #no_knockback: an explosion pushes in its own way). */
  shoves?: false;
  /** The part of a dragon it struck; and that it was shot by a shulker. */
  part?: DragonPart;
  bullet?: true;
  /** Breach on the mace that struck. */
  breach?: number;
}

/** Damage that armor does not reduce (vanilla #bypasses_armor). */
/** Harm wolf armor does not take in the wolf's stead (vanilla #bypasses_wolf_armor). */
const BYPASSES_WOLF_ARMOR: ReadonlySet<MobDamage['cause']> = new Set(['cramming', 'drown', 'inWall', 'magic', 'starve', 'outOfWorld']);
/** What a boat can be broken by. */
/** Those no boat takes in (vanilla #cannot_be_pushed_onto_boats). */
const LANDLUBBERS: ReadonlySet<MobType> = new Set<MobType>(['elder_guardian', 'cod', 'pufferfish', 'salmon', 'tropical_fish', 'dolphin', 'squid', 'glow_squid', 'tadpole', 'creaking', 'nautilus', 'zombie_nautilus', 'sulfur_cube', 'shark', 'orca']);
const CRAFT_FEELS: ReadonlySet<MobDamage['cause']> = new Set(['player', 'arrow', 'trident', 'explosion', 'fireball', 'lava', 'mob', 'fallingAnvil', 'lightning']);
const BYPASSES_ARMOR: ReadonlySet<MobDamage['cause']> = new Set(['fall', 'onFire', 'drown', 'inWall', 'starve', 'outOfWorld', 'magic', 'generic', 'cramming', 'wither', 'sonicBoom', 'freeze']);

/** Does the line from a point along (dx, dy, dz) pass through the box before its end? */
function lineHits(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const h = rayBox(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz);
  return !!h && h.t <= 1;
}

/** Vanilla maxEntityCramming game rule. */
export const MAX_CRAMMING = 24;
/** Ticks a hurt mob remembers who hit it (vanilla lastHurtByMob / lastHurtByPlayerMemoryTime). */
const HURT_MEMORY = 100;

/** Farther than this (squared) from everybody, a mob that only stands about has its turn every so many ticks: that is where most of them are. */
/** From how far on (squared), and in how many turns it has one of its own: by how strained the machine is, for those within 32 blocks, within 56, and beyond. */
const RESTS: readonly (readonly [readonly [number, number], readonly [number, number], readonly [number, number]])[] = [
  [[Infinity, 1], [Infinity, 1], [Infinity, 1]],
  [[Infinity, 1], [0, 2], [0, 4]],
  [[576, 2], [0, 3], [0, 8]],
  [[256, 2], [0, 5], [0, 14]],
  [[196, 3], [0, 8], [0, 24]],
];
/** What a creeper leaves when a skeleton shoots it (vanilla #creeper_drop_music_discs; the ones this game has). */
const TOTEM = 'blockbound:totem_of_undying';
const HEAD_OF: Partial<Record<MobType, string>> = { creeper: 'creeper_head', zombie: 'zombie_head', skeleton: 'skeleton_skull', wither_skeleton: 'wither_skeleton_skull', piglin: 'piglin_head' };
const CREEPER_DISCS = ['13', 'cat', 'blocks', 'chirp', 'far', 'mall', 'mellohi', 'stal', 'strad', 'ward', '11', 'wait'].filter((d) => !!getItem(`blockbound:music_disc_${d}`));
const DOZE_FROM = 48 * 48, DOZE_EVERY = 4;
/** Those whose time apart is only standing and strolling. (Others have habits that run by the clock: they fish, sneeze, chew, dry out.) */
const DOZERS: ReadonlySet<string> = new Set(['pig', 'cow', 'sheep', 'chicken', 'horse', 'donkey', 'mule', 'llama', 'rabbit', 'zombie', 'husk', 'frostbite', 'parched', 'creeper', 'mooshroom', 'skeleton', 'stray', 'bogged', 'spider', 'cave_spider', 'creeper', ...WILD_TYPES.filter((t) => !MOBS[t].swimmer && t !== 'eagle')]);
/** Is it standing about with nothing going on, so that nobody could tell? Then what only counts time goes on, and nothing else does. */
function dozes(m: Mob): boolean {
  if (!DOZERS.has(m.type) || !m.onGround || m.navigating || m.target !== null || m.lastHurtBy !== null || m.fleeing || m.dead || m.hurtTime > 0 || m.fire > 0 || m.inWater || m.inLava || m.jumping || m.inLove > 0
    || m.effects.size > 0 || m.vx * m.vx + m.vz * m.vz > 1e-6 || m.leash || m.riders.length > 0 || m.passengers.length > 0 || m.tempted || m.eatTime > 0 || m.eating || m.conversionTime >= 0
    || m.healing > 0 || m.leaveIn > 0 || m.air < 300) return false;
  timePasses(m);
  return true;
}
/** What only counts time goes on in a turn that is left out. */
function timePasses(m: Mob): void {
  m.noActionTime++;
  if (m.growAge < -DOZE_EVERY) m.growAge++; else if (m.growAge > DOZE_EVERY) m.growAge--;
  if (m.eggTime > DOZE_EVERY) m.eggTime--;
  if (m.huntWait > 0) m.huntWait--;
  if (m.rivalWait > 0) m.rivalWait--;
  if (m.calm > 0) m.calm--;
}

/** Chance per attempt that a chunk gets another animal group: four times as many groups as with vanilla's 0.1. */
const CREATURE_PROBABILITY = 0.3;
/** New land stops getting animals where there are this many to a chunk already, counted over the chunks this far about. (In vanilla about 0.4 are born to a chunk.) */
const CROWD = 2, CROWD_RADIUS = 2;

/** Vanilla Sheep.getRandomSheepColor: mostly white, sometimes black, grey, brown, rarely pink. */
export function randomSheepColour(rand: () => number): SheepColour {
  const i = Math.floor(rand() * 100);
  if (i < 5) return 'black';
  if (i < 10) return 'gray';
  if (i < 15) return 'light_gray';
  if (i < 18) return 'brown';
  return Math.floor(rand() * 500) === 0 ? 'pink' : 'white';
}

/** Chance for each animal after the first of a spawning group to be a baby (vanilla AgeableMobGroupData). */
export const BABY_SPAWN_CHANCE = 0.05;

/**
 * A lamb's colour (vanilla DyeColor.getMixedColor): what the parents' two
 * dyes craft into, when that is a dye; otherwise one parent's colour.
 */
export function mixedColour(a: SheepColour, b: SheepColour, rand: () => number): SheepColour {
  const r = findCraftingRecipe([{ item: `blockbound:${a}_dye`, count: 1 }, { item: `blockbound:${b}_dye`, count: 1 }, null, null], 2);
  const out = r?.result.item.replace('blockbound:', '').replace(/_dye$/, '');
  if (r && r.result.item.endsWith('_dye') && (SHEEP_WOOL_COLOURS as readonly string[]).includes(out!)) return out as SheepColour;
  return rand() < 0.5 ? a : b;
}

/** Vanilla dimension brightness curve: raw light 0-15 to 0..1. */
export function brightnessCurve(level: number): number {
  const f = level / 15;
  return f / (4 - 3 * f);
}

/**
 * Every mob in the loaded world: ticks their AI, movement and surroundings
 * (fire, water, falls), applies damage and death, drops loot, spawns
 * animals with newly generated chunks and saves mobs with their chunk.
 * Nothing assumes one player: mobs see every player the host lists.
 */
export class MobManager implements MobEnv {
  readonly mobs = new Map<number, Mob>();
  private ai = new Map<number, { goals: GoalSelector; targets: GoalSelector }>();
  /** Things clients should show this tick (sounds, animations). */
  readonly events: { id: number; event: MobEvent }[] = [];
  /** The world's game rules. */
  rules = new GameRules();
  private mayGrief = true;
  /** Do they change blocks and pick things up? */
  get griefing(): boolean { return this.mayGrief && this.rules.get('mob_griefing'); }
  set griefing(on: boolean) { this.mayGrief = on; }
  /** Natural spawning on (vanilla doMobSpawning); false: not in this world, whatever its rules say. */
  private maySpawn = true;
  get spawning(): boolean { return this.maySpawn && this.rules.get('spawn_mobs'); }
  set spawning(on: boolean) { this.maySpawn = on; }
  readonly spawner: NaturalSpawner;
  /** How many times as many animals there are, on new land and on old. More where only one person's own computer has to keep up. */
  plenty = 1;
  /** Who comes where a structure of the overworld stands, from whoever makes the land. */
  haunts: Haunts | null = null;
  /** Where fortresses stand, in a dimension that has them. */
  private readonly structures: NetherStructures | null;
  readonly world: World;

  constructor(readonly host: MobHost, private removedThisTick: number[]) {
    this.world = host.world;
    if (host.world.dimension.id === NETHER.id) { const n = new NetherNoise(host.terrain); this.structures = new NetherStructures(host.terrain, (x, z) => n.biomeAt(x, z)); } else this.structures = null;
    this.spawner = new NaturalSpawner({
      world: host.world,
      rand: () => host.rand(),
      players: () => host.players(),
      difficulty: () => host.difficulty(),
      monsters: () => this.rules.get('spawn_monsters'),
      skyDarken: () => host.skyDarken(),
      thundering: () => host.thundering(),
      worldSpawn: () => host.worldSpawn(),
      seed: host.seed,
      moon: () => host.moon(),
      animalsAt: (x, z) => {
        const c = this.world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
        return c ? animalsOf(biomeById(c.getBiome(x & 15, z & 15)).name.slice(11), x, z, (bx, bz) => this.biomeAt(bx, bz)) : null;
      },
      biomeAt: (x, z, y) => this.biomeAt(x, z, y),
      fortress: (x, y, z) => { const w = this.structures; return w && w.fortress(x, y, z); },
      haunt: (c, x, y, z) => this.haunts?.at(c, x, y, z) ?? null,
      living: () => this.mobs.values(),
      halloween: () => { const d = new Date(), n = (d.getMonth() + 1) * 100 + d.getDate(); return n >= 1020 && n <= 1103; },
      plenty: () => this.plenty,
      wild: () => { let n = 0; for (const m of this.mobs.values()) if (!m.afar && m.def.wild && m.def.category === 'creature') n++; return n; },
      count: (cat) => {
        let n = 0;
        for (const m of this.mobs.values()) if (!m.dead && !m.afar && m.def.category === cat && !(cat !== 'creature' && m.persistent)) n++;
        return n;
      },
      spawn: (type, x, y, z, yaw) => this.spawnFinalized(type, x, y, z, yaw, 'natural'),
    });
    this.places = new Places(host.world);
    this.phantoms = new PhantomSpawner({
      world: host.world, rand: () => host.rand(), skyDarken: () => host.skyDarken(), players: () => host.players(), localDifficulty: (x, y, z) => this.localDifficulty(x, y, z), seesSky: (x, y, z) => this.seesSky(x, y, z),
      level: () => ({ peaceful: 0, easy: 1, normal: 2, hard: 3 })[host.difficulty()], bring: (type, x, y, z) => { if (host.difficulty() !== 'peaceful') this.spawnFinalized(type, x, y, z, 0, 'natural'); },
    });
    this.traders = new TraderSpawner(host.traderClock, {
      rand: () => host.rand(),
      players: () => [...host.players()],
      ground: (x, z) => this.ground(x, z),
      room: (x, y, z) => [0, 1, 2].every((k) => { const id = this.world.getBlockOr(x, y + k, z, BEDROCK); return Number.isNaN(COLLISION[id * 6]) && FLUID_KIND[id] === 0; }),
      bring: (x, y, z, to) => { this.visit(x, y, z, to); return true; },
    });
  }

  // --- Villagers and traders --------------------------------------------------
  /** The feet height of the open ground in a column, or null. */
  private ground(x: number, z: number): number | null {
    const w = this.world, y = w.getHeight(x, z);
    return y > w.minY && COLLISION[w.getBlockOr(x, y - 1, z, AIR) * 6 + 4] === 1 ? y : null;
  }
  private readonly places: Places;
  readonly traders: TraderSpawner;
  readonly phantoms: PhantomSpawner;

  dayTime(): number { return this.host.dayTime(); }
  gameTime(): number { return this.host.gameTime(); }
  toggleDoor(x: number, y: number, z: number): void { this.host.toggleDoor(x, y, z); }
  bedside(x: number, y: number, z: number): Place | null { return this.host.bedside(x, y, z); }
  compost(x: number, y: number, z: number, item: string): boolean { return this.host.compost(x, y, z, item); }
  composterTaken(x: number, y: number, z: number): void { this.host.composterTaken(x, y, z); }
  claimed(what: 'bed' | 'work', p: Place, m: Mob, older = false): boolean {
    for (const o of this.mobs.values()) {
      const q = o !== m && o.type === 'villager' && o.alive && (!older || o.id < m.id) ? o.trader?.[what] : null;
      if (q && q.x === p.x && q.y === p.y && q.z === p.z) return true;
    }
    return false;
  }
  bedTaken(x: number, y: number, z: number, m: Mob): boolean {
    if (this.host.playerInBed(x, y, z)) return true;
    for (const o of this.mobs.values()) if (o !== m && o.sleeping && o.trader?.bed && o.trader.bed.x === x && o.trader.bed.y === y && o.trader.bed.z === z) return true;
    return false;
  }
  /** The villager asleep in a bed gets up for a player (vanilla kickVillagerOutOfBed). */
  rouse(x: number, y: number, z: number): boolean {
    for (const o of this.mobs.values()) if (o.sleeping && o.trader?.bed && o.trader.bed.x === x && o.trader.bed.y === y && o.trader.bed.z === z) { wakeUp(o, this); return true; }
    return false;
  }
  private freePlace(m: Mob, what: 'bed' | 'work', fits: (block: number) => boolean): Place | null {
    // Only one it can walk to; the nearest two are tried (vanilla tries five over time).
    const own = m.trader?.[what];
    return this.places.near(m.x, m.y, m.z, 48, (id, p) => fits(id) && !(own && own.x === p.x && own.y === p.y && own.z === p.z) && !this.claimed(what, p, m)).slice(0, 2)
      .find((p) => (Math.abs(p.x + 0.5 - m.x) < 2 && Math.abs(p.y - m.y) < 2 && Math.abs(p.z + 0.5 - m.z) < 2) || findPath(this.world, m, p.x, p.y, p.z, 768, 1)?.reached) ?? null;
  }
  freeBed(m: Mob): Place | null { return this.freePlace(m, 'bed', (id) => BLOCKS[id].bedPart === 'head'); }
  freeWork(m: Mob, job: Job): Place | null { return this.freePlace(m, 'work', (id) => { const j = jobAt(id); return !!j && (job === 'none' || job === j); }); }
  villagerChild(a: Mob, b: Mob): boolean {
    const bed = this.freeBed(a);
    if (!bed) return false;
    const child = this.offspring(a, b);
    child.trader!.bed = bed;
    for (const p of [a, b]) { eatForChild(p.trader!); p.setGrowAge(BREED_COOLDOWN); }
    this.event(child, 'happy');
    return true;
  }
  throwTo(m: Mob, to: Mob, stack: ItemStack): void {
    const dx = to.x - m.x, dy = to.y - m.y, dz = to.z - m.z, d = Math.hypot(dx, dy, dz) || 1;
    this.host.spawnItem(m.x, m.eyeY - 0.3, m.z, stack, [dx / d * 0.3, dy / d * 0.3 + 0.1, dz / d * 0.3], 10);
  }

  throwAt(m: Mob, x: number, y: number, z: number, stack: ItemStack): void {
    const dx = x - m.x, dy = y - m.y, dz = z - m.z, d = Math.hypot(dx, dy, dz) || 1;
    this.host.spawnItem(m.x, m.eyeY - 0.3, m.z, stack, [dx / d * 0.3, dy / d * 0.3, dz / d * 0.3], 10);
  }
  equip(m: Mob, st: ItemStack): boolean {
    const got = piglinSlot(m, st);
    if (!got) return false;
    this.takeUp(m, got.slot, { ...st, count: got.count });
    return true;
  }
  /** Put a chest on one that can carry it. */
  loadUp(m: Mob): void { if (useOnMount(m, 'blockbound:chest') === 'used') this.sound(m, `entity.${familyOf(m.type) === 'llama' ? 'llama' : 'donkey'}.chest` as SoundName); }
  /** Something it found, in place of what it had there, which falls (vanilla Mob.equipItemIfPossible). */
  private takeUp(m: Mob, slot: EquipSlot, st: ItemStack): void {
    const cur = m.equipment[slot];
    if (cur && Math.max(this.rand() - 0.1, 0) < m.dropChances[slot]) this.host.spawnItem(m.x, m.y, m.z, { ...cur });
    m.setEquip(slot, st);
    m.dropChances[slot] = 2;
    m.persistent = true;
  }
  fireball(m: Mob, x: number, y: number, z: number, dx: number, dy: number, dz: number, big: boolean): void { this.host.fireball(m, x, y, z, dx, dy, dz, big); }
  wind(m: Mob, p: MobPlayer): void { this.host.wind?.(m, p); }
  breathe(m: Mob, x: number, y: number, z: number, dx: number, dy: number, dz: number): void { this.host.breath?.(m, x, y, z, dx, dy, dz); }
  cloud(m: Mob, x: number, y: number, z: number, r: number, ticks: number, harm: number): void { this.host.haze?.(m, x, y, z, r, ticks, harm); }
  hurl(id: string, vx: number, vy: number, vz: number): void { this.host.hurl(id, vx, vy, vz); }
  blow(m: Mob, p: MobPlayer, amount: number): void { this.host.maul?.(m, p.id, amount); }
  gone(x: number, y: number, z: number): void { this.world.setBlock(x, y, z, AIR); }
  /** A shulker shoots at someone. */
  homes(m: Mob, p: MobPlayer): void {
    const b = this.spawn('shulker_bullet', m.x, m.y + 0.35, m.z, 0), axis = [1, 1, 2, 2, 0, 0][m.shell!.face];
    b.fleeting = b.persistent = true;
    b.bullet = { owner: m.id, target: p.id, dir: -1, steps: 0, dx: 0, dy: 0, dz: 0 };
    aimBullet(b, this, axis);
  }
  /** Does it meet something on its way this tick? Then it is over with it. */
  strikes(m: Mob, b: Bullet): boolean {
    const y = m.y + m.height / 2, block = clipBlocks(this.world, m.x, y, m.z, m.vx, m.vy, m.vz), shooter = this.mobs.get(b.owner);
    let near = block ? block.t : 1, hit: MobPlayer | Mob | null = null;
    const meets = (o: { x: number; y: number; z: number }, half: number, height: number): boolean => { const r = rayBox(m.x, y, m.z, m.vx, m.vy, m.vz, o.x - half - 0.3, o.y - 0.3, o.z - half - 0.3, o.x + half + 0.3, o.y + height + 0.3, o.z + half + 0.3); if (!r || r.t > near || r.t < 0 && Math.abs(o.x - m.x) > half + 0.3) return false; near = Math.max(0, r.t); return true; };
    for (const p of this.host.players()) if (p.attackable && meets(p, p.halfWidth ?? 0.3, p.height ?? 1.8)) hit = p;
    for (const o of this.mobsNear(m.x, m.y, m.z, 4, 5, 4)) if (o !== m && !o.def.thing && !o.dragon && !(o === shooter && m.age < 10) && meets(o, o.width / 2, o.height)) hit = o;
    if (!hit && !block) return false;
    m.x += m.vx * near; m.y += m.vy * near; m.z += m.vz * near;
    if (hit && 'def' in hit) { if (this.hurt(hit, 4, { cause: 'thrown', mob: shooter, bullet: true, from: { x: hit.x - m.vx, z: hit.z - m.vz } }) > 0) this.addEffect(hit, 'levitation', LIFTS, 0); }
    else if (hit) this.host.lift?.(m, shooter, hit.id);
    this.sound(m, 'entity.shulker_bullet.hit', 1, 1);
    this.host.puff(m);
    this.remove(m);
    return true;
  }
  /** An end crystal goes at a touch, and so does what a shulker shot. */
  private hurtThing(m: Mob, amount: number, src: MobDamage): number {
    if (m.prop) return strikeProp(this, m, amount, src);
    if (!m.alive || amount <= 0) return 0;
    this.remove(m);
    if (m.bullet) { this.sound(m, 'entity.shulker_bullet.hurt', 1, 1); this.host.puff(m); } else if (src.cause !== 'outOfWorld' && src.cause !== 'generic') this.host.crystal?.(m, src);
    return 1;
  }
  /** What some kinds have more than others, when they come and when they come back. */
  private endow(m: Mob): void {
    if (isProp(m.type)) m.prop = newProp(m.type);
    if (m.type === 'mannequin') { m.man = {}; m.persistent = true; }
    if (m.type === 'shulker') m.shell = newShell();
    if (m.type === 'creeper') m.creeper = newCreeper();
    if (m.type === 'ravager') m.ravager = newRavager();
    if (m.type === 'creaking') m.creaking = newCreaking();
    if (m.type === 'copper_golem') m.copper = newCopper(() => this.rand());
    if (m.type === 'allay') { m.allay = newAllay(); m.canPickUpLoot = true; m.persistent = true; }
    if (m.type === 'sniffer') m.sniffer = newSniffer();
    if (m.type === 'wither') { m.wither = newWither(); m.persistent = true; }
    if (m.type === 'ender_dragon') m.dragon = newDragon(Math.floor(m.x), Math.floor(m.z), null);
  }
  blinked(m: Mob, from: { x: number; y: number; z: number }): void { void from; this.event(m, 'blink'); }
  fits(block: number, x: number, y: number, z: number): boolean { return canSurvive(this.world, x, y, z, block); }
  /** Piglins around a player who breaks or opens what is theirs. */
  angerPiglins(p: MobPlayer, seen: boolean): void { angerPiglins(this, p, seen); }
  /** An ingot held out to a piglin: it takes it (vanilla PiglinAi.mobInteract). */
  offerGold(m: Mob, item: string): boolean {
    if (!takesGold(m, item)) return false;
    admire(m, { item, count: 1 });
    return true;
  }

  /** A player wants to trade: null when it has nothing for them (it shakes its head), else its list, once it has seen who asks. */
  trade(m: Mob, playerId: string): (() => Merchant) | 'no' | null {
    const t = m.trader;
    if (!t || m.type === 'zombie_villager' || !m.alive || m.sleeping || t.customer !== null) return null;
    if (!m.baby) stockUp(m, this);
    if (t.offers.some((o) => o.gives.map && this.host.leads?.(o.gives) === false)) t.offers = t.offers.filter((o) => !o.gives.map || this.host.leads!(o.gives));
    if (m.baby || !t.offers.length) { this.event(m, 'no'); return 'no'; }
    greet(t, playerId);
    t.customer = playerId;
    const villager = m.type === 'villager';
    return () => ({
      title: m.customName ?? (villager ? JOB_NAMES[t.job] : m.def.displayName), offers: t.offers, version: t.version,
      ...(villager ? { level: t.level, progress: progress(t) } : {}),
      traded: (o) => traded(m, o, this), left: () => { if (t.customer === playerId) farewell(t); },
    });
  }

  /** A golden apple for a zombie villager weakened by a potion starts its cure (vanilla ZombieVillager.mobInteract): 3 to 5 minutes. */
  startCure(m: Mob, playerId: string | null): boolean {
    if (m.type !== 'zombie_villager' || !m.alive || !m.effects.has('weakness') || m.trader!.cure >= 0) return false;
    const ticks = 3600 + Math.floor(this.rand() * 2401);
    m.trader!.cure = ticks;
    m.trader!.curer = playerId;
    m.effects.delete('weakness');
    m.addEffect('strength', ticks, 0);
    m.persistent = true;
    m.extraVersion++;
    this.event(m, 'cure');
    return true;
  }
  /** The cure runs; beds close by speed it up a little (vanilla getConversionProgress). */
  private tickCure(m: Mob): boolean {
    const t = m.trader!;
    if (t.cure < 0) return false;
    let step = 1;
    if (this.rand() < 0.01) {
      let beds = 0;
      for (let y = -4; y < 4; y++) for (let z = -4; z < 4; z++) for (let x = -4; x < 4 && beds < 14; x++) {
        if (BLOCKS[this.world.getBlockOr(Math.floor(m.x) + x, Math.floor(m.y) + y, Math.floor(m.z) + z, AIR)].bedPart) { beds++; if (this.rand() < 0.3) step++; }
      }
    }
    if ((t.cure -= step) > 0) return false;
    // What it wore and picked up falls off (vanilla finishConversion).
    for (const slot of EQUIP_SLOTS) {
      const st = m.equipment[slot];
      if (st && (m.dropChances[slot] ?? 0) > 1) this.host.spawnItem(m.x, m.y, m.z, { ...st });
      m.setEquip(slot, null);
    }
    m.effects.clear();
    const curer = t.curer, v = this.convert(m, 'villager'), n = v.trader!;
    n.cure = -1; n.curer = null;
    if (curer) { think(n, curer, 'cured', 20); think(n, curer, 'helped', 25); }
    if (n.job !== 'none' && !n.offers.length) n.offers = learnt(n.job, 1, [], () => this.rand(), (k) => this.chart(v, k));
    v.addEffect('nausea', 200, 0);
    return true;
  }

  /** A wandering trader arrives with its two llamas, and makes for a player. */
  visit(x: number, y: number, z: number, to: Place): Mob {
    const m = this.spawn('wandering_trader', x, y, z);
    m.leaveIn = VISIT_TICKS;
    m.home = { ...to };
    for (let i = 0; i < 2; i++) {
      const at = besideCell(m, this) ?? { x: Math.floor(x), y, z: Math.floor(z) };
      const l = this.spawn('trader_llama', at.x + 0.5, at.y, at.z + 0.5);
      l.leaveIn = VISIT_TICKS;
      this.leash(l, `mob:${m.id}`);
    }
    return m;
  }
  /** Visitors go when their time is up, llamas with their trader (vanilla maybeDespawn). */
  private tickVisit(m: Mob): boolean {
    if (m.type === 'wandering_trader') { if (m.trader!.customer !== null || --m.leaveIn > 0) return false; m.leaveIn = 1; } else {
      const lead = m.leashMob?.type === 'wandering_trader' && m.leashMob.alive ? m.leashMob : null;
      if (m.tame || m.riders.length || (m.leash && !lead)) return false;
      m.leaveIn = lead && lead.leaveIn > 0 ? lead.leaveIn - 1 : m.leaveIn - 1;
      if (m.leaveIn > 0) return false;
      this.unleash(m, false);
    }
    this.remove(m);
    return true;
  }

  // --- MobEnv --------------------------------------------------------------
  rand(): number { return this.host.rand(); }
  players(): Iterable<MobPlayer> { return this.host.players(); }
  /** A player by id, or a mob by `mob:<id>`, as a target view. */
  player(id: string): MobPlayer | null {
    if (id.startsWith('mob:')) {
      const o = this.mobs.get(Number(id.slice(4)));
      return o && o.alive ? this.view(o) : null;
    }
    return this.host.player(id);
  }
  biomeAt(x: number, z: number, y?: number): string | null {
    x = Math.floor(x); z = Math.floor(z);
    if (y !== undefined) { const b = this.host.below?.(x, Math.floor(y), z); if (b) return biomeById(b).name.replace('blockbound:', ''); }
    const c = this.world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    return c ? biomeById(c.getBiome(x & 15, z & 15)).name.replace('blockbound:', '') : null;
  }

  /** Ticks run, the clock for what players remember of their fights. */
  time = 0;
  /** Each player's last fight, for their pets (vanilla lastHurtMob, lastHurtByMob). */
  private fights = new Map<string, { hit?: { id: string; time: number }; hurtBy?: { id: string; time: number } }>();
  /** A player hit this mob, or was hurt by it: their pets join in. */
  noteFight(playerId: string, what: 'hit' | 'hurtBy', m: Mob): void {
    let f = this.fights.get(playerId);
    if (!f) this.fights.set(playerId, f = {});
    f[what] = { id: `mob:${m.id}`, time: this.time };
  }
  combat(playerId: string, what: 'hit' | 'hurtBy'): { id: string; time: number } | null {
    const e = this.fights.get(playerId)?.[what];
    if (!e || this.time - e.time > HURT_MEMORY) return null;
    return this.player(e.id) ? e : null;
  }
  /** A mob as other mobs see it when it is their target. */
  view(o: Mob): MobPlayer {
    return {
      id: `mob:${o.id}`, x: o.x, y: o.y, z: o.z, eyeY: o.eyeY, attackable: o.alive && o.playDead <= 0, held: o.held, sneaking: false, visible: o.effects.has('invisibility') ? 0.07 : 1,
      mob: o, halfWidth: o.width / 2, height: o.height, health: o.health, hasEffect: (id) => o.effects.has(id),
    };
  }
  /** While they have their turns, where many of them are: by squares of 16 blocks, as they stood when the tick began. */
  private squares: Map<number, Mob[]> | null = null;
  private static square(x: number, z: number): number { return (Math.floor(x / 16) + 0x100000) * 0x200000 + Math.floor(z / 16) + 0x100000; }
  private intoSquare(m: Mob): void {
    const k = MobManager.square(m.x, m.z), s = this.squares!.get(k);
    if (s) s.push(m); else this.squares!.set(k, [m]);
  }
  *mobsNear(x: number, y: number, z: number, dx: number, dy: number, dz: number): Iterable<Mob> {
    if (this.squares && dx <= 40 && dz <= 40) {
      // (Three blocks more on every side, for how far one may have come since.)
      for (let sx = Math.floor((x - dx - 3) / 16); sx <= Math.floor((x + dx + 3) / 16); sx++) for (let sz = Math.floor((z - dz - 3) / 16); sz <= Math.floor((z + dz + 3) / 16); sz++) {
        const s = this.squares.get(MobManager.square(sx * 16, sz * 16));
        if (s) for (const m of s) if (m.alive && Math.abs(m.x - x) <= dx && Math.abs(m.y - y) <= dy && Math.abs(m.z - z) <= dz && this.mobs.get(m.id) === m) yield m;
      }
      return;
    }
    for (const m of this.mobs.values()) {
      if (!m.alive || Math.abs(m.x - x) > dx || Math.abs(m.y - y) > dy || Math.abs(m.z - z) > dz) continue;
      yield m;
    }
  }

  raining(): boolean { return this.host.raining(); }
  rainingAt(x: number, y: number, z: number): boolean { return this.host.rainingAt(x, y, z); }
  beesStayHome(): boolean { return this.host.beesStayHome(); }
  hiveAt(x: number, y: number, z: number): Hive | null { return this.host.hiveAt(x, y, z); }
  hivesNear(x: number, y: number, z: number, r: number): Hive[] { return this.host.hivesNear(x, y, z, r); }
  enterHive(m: Mob): void {
    if (m.leash) this.unleash(m, true);
    if (this.host.enterHive(m)) this.remove(m);
  }
  growCrop(x: number, y: number, z: number): boolean {
    const id = this.world.getBlockOr(x, y, z, AIR), berry = BERRY_AGE[id];
    if (growCropAt(this.world, x, y, z, 1)) { /* (it did) */ }
    else if (berry >= 0 && berry < 3) this.world.setBlock(x, y, z, SWEET_BERRY_BUSH[berry + 1]);
    else return false;
    this.host.grew(x, y, z);
    return true;
  }
  /** Bees whose hive was robbed or broken go for a player near them; `now`: those that just came out (vanilla emptyAllLivingFromHive, angerNearbyBees). */
  angerBees(x: number, y: number, z: number, now: Mob[], playerId: string | null): void {
    const p = playerId ? this.player(playerId) : null;
    if (p?.attackable) for (const m of now) {
      if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2 <= 16) m.target = p.id;
    }
    const near = [...this.players()].filter((q) => q.attackable && Math.abs(q.x - x) <= 8.5 && Math.abs(q.y - y) <= 6.5 && Math.abs(q.z - z) <= 8.5);
    if (!near.length) return;
    for (const m of this.mobsNear(x, y, z, 8.5, 6.5, 8.5)) if (m.bee && !m.bee.stung && !m.target) m.target = near[Math.floor(this.rand() * near.length)].id;
  }

  localDifficulty(x: number, y: number, z: number): number {
    return this.host.localDifficulty(x, y, z);
  }
  isDay(): boolean { return this.host.isDay(); }
  thundering(): boolean { return this.host.thundering(); }
  brightness(x: number, y: number, z: number): number {
    const sky = this.world.getSkyLight(x, y, z) - this.host.skyDarken();
    const block = this.world.getBlockLight(x, y, z);
    return brightnessCurve(Math.max(0, sky, block));
  }
  seesSky(x: number, y: number, z: number): boolean {
    return this.world.getSkyLight(x, y, z) >= 15;
  }
  blockBroken(x: number, y: number, z: number, block: number): void {
    this.host.blockBroken(x, y, z, block);
  }

  event(m: Mob, event: MobEvent): void {
    this.events.push({ id: m.id, event });
  }
  sound(m: Mob, name: SoundName, volume = 1, pitch = 1): void {
    this.host.sound?.(name, m.x, m.y + m.height / 2, m.z, volume, pitch * (m.baby ? 1.5 : 1));
  }
  /**
   * What a change of mood sounds like (vanilla: the piglins' and hoglins'
   * brains, Fox and EnderMan setTarget): the moment it goes for someone,
   * runs from something, or holds up a piece of gold.
   */
  private voiceMood(m: Mob): void {
    const after = m.target !== null && !m.dead, runs = m.fleeing !== null, looks = m.admiring > 0, was = m.mood;
    if (after && !was.after) {
      const name = ({ piglin: 'entity.piglin.angry', piglin_brute: 'entity.piglin_brute.angry', hoglin: 'entity.hoglin.angry', zoglin: 'entity.zoglin.angry', zombified_piglin: 'entity.zombified_piglin.angry', fox: 'entity.fox.aggro', wolf: 'entity.wolf.growl', enderman: 'entity.enderman.scream', ocelot: 'entity.cat.hiss' } as Partial<Record<MobType, SoundName>>)[m.type];
      if (name) this.sound(m, name, 1, 0.9 + Math.random() * 0.2);
    }
    if (runs && !was.runs && (m.type === 'piglin' || m.type === 'hoglin')) this.sound(m, `entity.${m.type}.retreat`);
    if (looks && !was.looks) this.sound(m, 'entity.piglin.admiring_item');
    was.after = after; was.runs = runs; was.looks = looks;
    if (m.type === 'strider' && m.tempted && Math.random() < 1 / 140) this.sound(m, 'entity.strider.happy');
    else if (m.type === 'strider' && m.lastHurtBy !== null && Math.random() < 1 / 60) this.sound(m, 'entity.strider.retreat');
    if (m.bee?.pollinating && m.age % 20 === 0 && Math.random() < 0.4) this.sound(m, 'entity.bee.pollinate');
    if (m.type === 'happy_ghast') {
      const ridden = m.riders.length > 0;
      if (ridden !== was.ridden) this.sound(m, ridden ? 'entity.happy_ghast.harness_goggles_down' : 'entity.happy_ghast.harness_goggles_up');
      was.ridden = ridden;
    }
    if (m.def.family === 'nautilus') {
      const own = m.type === 'nautilus' ? 'nautilus' : 'zombie_nautilus';
      if (m.leapt) { this.sound(m, `entity.${own}.dash`); m.leapt = null; }
      if (m.dashWait === 1 && m.riders.length) this.sound(m, `entity.${own}.dash_ready`);
      return;
    }
    if (m.leapt) { this.sound(m, m.leapt === 'dash' ? 'entity.camel.dash' : 'entity.horse.jump', m.leapt === 'dash' ? 1 : 0.4); m.leapt = null; }
    if (m.def.mount?.dash && m.dashWait === 1) this.sound(m, 'entity.camel.dash_ready');
  }
  /** What it says of itself (vanilla PiglinAi.getSoundForCurrentActivity and AbstractVillager.getAmbientSound); null: its usual. */
  private speech(m: Mob): SoundName | null {
    if (m.type === 'villager' || m.type === 'wandering_trader') return m.trader?.customer != null ? `entity.${m.type}.trade` : null;
    if (m.allay) return m.held ? 'entity.allay.ambient_with_item' : 'entity.allay.ambient_without_item';
    if (m.type !== 'piglin' || m.baby || m.target !== null) return null;
    if (m.fleeing) return 'entity.piglin.retreat';
    if (m.admiring > 0) return 'entity.piglin.admiring_item';
    if (m.merry > 0) return 'entity.piglin.celebrate';
    for (const p of this.host.players()) if (p.held && lovedByPiglins(p.held) && (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2 < 64 && this.canSee(m, p.x, p.eyeY, p.z)) return 'entity.piglin.jealous';
    return null;
  }
  hatedBy(villager: Mob, playerId: string): boolean { return reputation(villager.trader?.opinions[playerId]) <= -100; }
  zap(m: Mob, p: MobPlayer, amount: number): void {
    if (p.mob) this.hurt(p.mob, amount, { cause: 'magic', mob: m }); else this.host.zap?.(m, p.id, amount);
  }
  boom(m: Mob, p: MobPlayer, amount: number): void {
    const x = m.x, y = m.y + 1.6, z = m.z, dx = p.x - x, dy = p.eyeY - y, dz = p.z - z, d = Math.hypot(dx, dy, dz) || 1, ux = dx / d, uy = dy / d, uz = dz / d;
    this.host.shout?.(x, y, z, ux, uy, uz, Math.floor(d) + 7);
    if (p.mob) { this.hurt(p.mob, amount, { cause: 'sonicBoom', mob: m }); const k = 1 - (p.mob.def.steady ?? 0); p.mob.vx += ux * 2.5 * k; p.mob.vy += uy * 0.5 * k; p.mob.vz += uz * 2.5 * k; return; }
    this.host.zap?.(m, p.id, amount, 'sonicBoom');
    const k = 1 - this.host.steadiness(p.id);
    this.host.hurl(p.id, ux * 2.5 * k, uy * 0.5 * k, uz * 2.5 * k);
  }
  chart(m: Mob, kind: MapKind): ItemStack | null { return this.host.chart?.(kind, m.x, m.z) ?? null; }
  darken(m: Mob, range: number): void { this.host.darken?.(m.x, m.y, m.z, range); }
  curse(m: Mob, playerId: string): void { this.host.playerEffect(playerId, 'mining_fatigue', CURSE_TICKS, 2); this.host.curse?.(playerId); void m; }
  /** (VillageEnv) */
  bring(type: MobType, x: number, y: number, z: number): Mob { return this.spawnFinalized(type, x, y, z, this.rand() * Math.PI * 2, 'reinforcement'); }
  private readonly siege = new Siege(this, (x, z) => this.ground(x, z));
  private readonly bells: { x: number; y: number; z: number; at: number }[] = [];
  /** A bell was rung. */
  bell(x: number, y: number, z: number): void { if (alarm(this, x, y, z)) this.bells.push({ x, y, z, at: this.time + GLOW_AFTER }); }
  private tickVillages(): void {
    while (this.bells[0]?.at <= this.time) { const b = this.bells.shift()!; this.host.sound?.('block.bell.resonate', b.x + 0.5, b.y + 0.5, b.z + 0.5, 1); revealOutlaws(this, b.x, b.y, b.z); }
    if (this.spawning && this.world.dimension.natural && this.rules.get('spawn_monsters')) this.siege.tick(this.world);
  }
  /** Somebody set a pumpkin on a body of iron: is it one? */
  buildGolem(x: number, y: number, z: number): Mob | null {
    const b = golemBody(this.world, x, y, z);
    if (!b) return null;
    for (const [cx, cy, cz] of b.cells) { this.host.broke?.(cx, cy, cz); this.world.setBlock(cx, cy, cz, AIR); }
    const g = this.spawn('iron_golem', b.feet[0] + 0.5, b.feet[1] + 0.05, b.feet[2] + 0.5, this.rand() * Math.PI * 2);
    g.tags.add(BUILT);
    g.persistent = true;
    return g;
  }
  /** A carved pumpkin put on two blocks of snow makes a snow golem of them (vanilla CarvedPumpkinBlock). */
  buildSnowGolem(x: number, y: number, z: number): Mob | null {
    const b = snowBody(this.world, x, y, z);
    if (!b) return null;
    for (const [cx, cy, cz] of b) { this.host.broke?.(cx, cy, cz); this.world.setBlock(cx, cy, cz, AIR); }
    const g = this.spawn('snow_golem', x + 0.5, y - 1.95, z + 0.5, this.rand() * Math.PI * 2);
    g.persistent = true;
    return g;
  }
  /** A wither skeleton skull set on four blocks of soul sand or soil and beside two others: a wither (vanilla WitherSkullBlock.checkSpawn). */
  buildWither(x: number, y: number, z: number): Mob | null {
    if (this.host.difficulty() === 'peaceful' || y < this.world.minY + 2) return null;
    const b = witherBody(this.world, x, y, z);
    if (!b) return null;
    for (const [cx, cy, cz] of b.cells) { this.host.broke?.(cx, cy, cz); this.world.setBlock(cx, cy, cz, AIR); }
    const m = this.spawn('wither', b.foot[0] + 0.5, b.foot[1] + 0.05, b.foot[2] + 0.5, b.yaw);
    m.wither!.charge = CHARGE_TICKS;
    m.health = m.maxHealth / 3;
    m.extraVersion++;
    return m;
  }
  get golemWork(): GolemWork | undefined { return this.host.golemWork; }
  yields(x: number, y: number, z: number, item: string): void { this.host.spawnItem(x, y, z, { item, count: 1 }, [0, 0.1, 0], 10); }
  /** A note block sounded: allays about hear it. */
  heardNote(x: number, y: number, z: number): void { for (const m of this.mobsNear(x + 0.5, y + 0.5, z + 0.5, 16, 16, 16)) if (m.allay) hearsNote(m, x, y, z); }
  /**
   * vanilla CopperGolem.mobInteract: an empty hand gets what it carries; shears take the poppy off its antenna;
   * honeycomb keeps it as it is, and an axe takes that off again, or an age of green.
   */
  interactCopper(m: Mob, p: MobPlayer, item: string | null): 'done' | 'used' | 'worn' | false {
    const c = m.copper;
    if (!c || !m.alive) return false;
    const st = m.equipment.mainhand;
    if (!item) {
      if (!st) return false;
      m.setEquip('mainhand', null);
      this.throwAt(m, p.x, p.y, p.z, st);
      return 'done';
    }
    if (item === 'blockbound:shears') {
      if (!c.flower) return false;
      c.flower = false;
      m.extraVersion++;
      this.host.spawnItem(m.x, m.y + m.height, m.z, { item: 'blockbound:poppy', count: 1 });
      this.sound(m, 'entity.copper_golem.shear');
      return 'worn';
    }
    if (item === 'blockbound:honeycomb') {
      if (c.waxed) return false;
      c.waxed = true;
      m.extraVersion++;
      this.sound(m, 'item.honeycomb.wax_on');
      this.host.glints?.(m, 'f0a13a');
      return 'used';
    }
    if (!item.endsWith('_axe') || (!c.waxed && !c.age)) return false;
    this.sound(m, c.waxed ? 'item.axe.wax_off' : 'item.axe.scrape');
    this.host.glints?.(m, c.waxed ? 'ffffff' : '53c3a0');
    if (c.waxed) c.waxed = false; else { c.age--; c.left = agePause(() => this.rand()); }
    m.extraVersion++;
    return 'worn';
  }
  /** vanilla Allay.mobInteract: it takes one of what is held out to it, and gives it back to an empty hand; dancing, a shard of amethyst makes two of it. */
  interactAllay(m: Mob, p: MobPlayer, st: ItemStack | null): 'used' | { back: ItemStack } | false {
    const a = m.allay;
    if (!a || !m.alive) return false;
    if (a.dancing && st?.item === 'blockbound:amethyst_shard' && a.twin <= 0) {
      const twin = this.spawn('allay', m.x, m.y, m.z, m.yaw);
      a.twin = twin.allay!.twin = TWIN_TICKS;
      this.event(m, 'heart');
      this.sound(m, 'block.amethyst_block.chime', 2);
      return 'used';
    }
    const held = m.equipment.mainhand;
    if (!held && st) {
      m.setEquip('mainhand', { ...st, count: 1 });
      m.dropChances.mainhand = 2;
      a.liked = p.id;
      this.sound(m, 'entity.allay.item_given', 2);
      return 'used';
    }
    if (!held || st) return false;
    m.setEquip('mainhand', null);
    a.liked = null;
    this.sound(m, 'entity.allay.item_taken', 2);
    for (const q of m.pockets.splice(0)) this.throwAt(m, p.x, p.y, p.z, q);
    return { back: held };
  }
  /** An iron ingot mends a golem that is hurt (vanilla IronGolem.mobInteract). */
  mendGolem(m: Mob, item: string | null): boolean {
    if (m.type !== 'iron_golem' || item !== 'blockbound:iron_ingot' || m.health >= m.maxHealth) return false;
    m.health = Math.min(m.maxHealth, m.health + 25);
    m.extraVersion++;
    this.sound(m, 'entity.iron_golem.repair', 1, 1 + (this.rand() - this.rand()) * 0.2);
    return true;
  }
  /** Fangs on their way up, or up. */
  private readonly jaws: { by: Mob; x: number; y: number; z: number; wait: number; age: number; hit: Set<string> }[] = [];
  fangs(m: Mob, x: number, y: number, z: number, angle: number, wait: number): void {
    this.jaws.push({ by: m, x, y, z, wait, age: 0, hit: new Set() });
    this.host.jaws?.(x, y, z, angle, wait);
  }
  /** vanilla EvokerFangs: six points of magic on whoever stands in them as they shut, eight ticks after they come up. */
  private tickJaws(): void {
    for (let i = this.jaws.length - 1; i >= 0; i--) {
      const j = this.jaws[i];
      if (j.wait-- > 0) continue;
      if (++j.age === 8) {
        this.host.sound?.('entity.evoker_fangs.attack', j.x, j.y, j.z, 1, 0.85 + this.rand() * 0.2);
        const near = (o: { x: number; y: number; z: number }, half: number, tall: number) => Math.abs(o.x - j.x) < 0.45 + half && Math.abs(o.z - j.z) < 0.45 + half && o.y < j.y + 0.8 && o.y + tall > j.y;
        for (const o of [...this.mobsNear(j.x, j.y, j.z, 3, 4, 3)]) if (o !== j.by && !ILLAGERS.has(o.type) && near(o, o.width / 2, o.height)) this.hurt(o, 6, { cause: 'magic', mob: j.by });
        for (const p of [...this.players()]) if (p.attackable && near(p, 0.3, p.height ?? 1.8)) this.host.zap?.(j.by, p.id, 6);
      }
      if (j.age > 22) this.jaws.splice(i, 1);
    }
  }
  callVex(m: Mob, x: number, y: number, z: number): void {
    const v = this.spawnFinalized('vex', x, y, z, m.yaw, 'reinforcement');
    v.summoner = m;
    v.home = { x: Math.floor(m.x), y: Math.floor(m.y) + 1, z: Math.floor(m.z) };
    v.lifeLeft = vexLife(() => this.rand());
  }

  attack(m: Mob, p: MobPlayer): boolean {
    // Whatever its goals say: on Peaceful no wild animal lays a paw on a player.
    if (m.def.wild && !p.mob && isPeaceful(this)) return false;
    const hit = p.mob ? this.mobAttackMob(m, p.mob) : this.host.attackPlayer(m, p);
    if (hit && m.def.family === 'hoglin') {
      const v = tuskThrow(m, p.x, p.z, p.mob ? p.mob.steady : this.host.steadiness(p.id), () => this.rand());
      if (v && p.mob) { p.mob.vx += v[0]; p.mob.vy += v[1]; p.mob.vz += v[2]; } else if (v) this.host.hurl(p.id, ...v);
    }
    if (hit && m.type === 'iron_golem') {
      // vanilla IronGolem.doHurtTarget: up into the air with whoever it struck.
      const k = GOLEM_LIFT * Math.max(0, 1 - (p.mob ? p.mob.steady : this.host.steadiness(p.id)));
      if (p.mob) p.mob.vy += k; else this.host.hurl(p.id, 0, k, 0);
    }
    if (hit && m.def.wild) {
      if (!m.special) m.landed++;
      else {
        const hold = SPECIAL_HOLD[m.type as WildType];
        if (p.mob) this.event(p.mob, 'crit');
        if (hold && p.mob) this.addEffect(p.mob, 'slowness', hold); else if (hold) this.effect(p.id, 'slowness', hold);
      }
      const v = wildThrow(m, p.x, p.z, p.mob ? p.mob.steady : this.host.steadiness(p.id));
      if (v && p.mob) { p.mob.vx += v[0]; p.mob.vy = Math.max(p.mob.vy, v[1]); p.mob.vz += v[2]; } else if (v) this.host.hurl(p.id, ...v);
    }
    return hit;
  }
  ram(m: Mob, p: MobPlayer, strength: number, dx: number, dz: number): void {
    this.event(m, 'attack');
    if (!p.mob) { this.host.attackPlayer(m, p, { strength, x: dx, z: dz }); return; }
    if (this.hurt(p.mob, m.attackDamage, { cause: 'mob', from: { x: p.mob.x + dx, z: p.mob.z + dz } }) > 0) this.knockback(p.mob, strength, dx, dz);
  }
  dropHorn(m: Mob): void {
    if (!m.horns) return;
    this.sound(m, 'entity.goat.horn_break');
    const side = m.horns === 3 ? 1 + Math.floor(this.rand() * 2) : m.horns;
    m.horns &= ~side;
    m.extraVersion++;
    const r = (a: number, b: number) => a + this.rand() * (b - a);
    this.host.spawnItem(m.x, m.y + m.height, m.z, { item: `blockbound:${GOAT_HORNS[m.instrument + (screaming(m) ? 4 : 0)]}_goat_horn`, count: 1 }, [r(-0.2, 0.2), r(0.3, 0.7), r(-0.2, 0.2)]);
  }
  laySpawn(m: Mob, x: number, y: number, z: number): void {
    this.world.setBlock(x, y, z, FROGSPAWN);
    this.sound(m, 'entity.frog.lay_spawn');
    m.persistent = true;
  }
  /**
   * Frogspawn hatches (vanilla FrogspawnBlock.spawnTadpoles): 2 to 5
   * tadpoles in the water below, which stay for good.
   */
  hatch(x: number, y: number, z: number): void {
    const at = () => Math.max(0.2, Math.min(0.8, this.rand()));
    for (let n = 2 + Math.floor(this.rand() * 4); n > 0; n--) this.spawn('tadpole', x + at(), y - 0.5, z + at());
  }
  /** A dried ghast has had water enough (vanilla DriedGhastBlock.spawnGhastling). */
  hatchGhastling(x: number, y: number, z: number, yaw: number): void {
    const m = this.spawn('happy_ghast', x + 0.5, y, z + 0.5, yaw);
    m.setGrowAge(BABY_START_AGE);
    m.persistent = true;
    this.event(m, 'grow');
  }

  /** Turtle eggs hatch: this beach is home to each of them (vanilla TurtleEggBlock.randomTick). */
  hatchTurtles(x: number, y: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const t = this.spawn('turtle', x + 0.3 + i * 0.2, y, z + 0.3, 0);
      t.setGrowAge(BABY_START_AGE);
      t.home = { x, y, z };
    }
  }
  inWater(p: MobPlayer): boolean {
    return p.mob ? p.mob.inWater : isInWater(this.world, p, p.halfWidth ?? 0.3);
  }

  /**
   * What a hit does besides damage (vanilla doHurtTarget overrides): a
   * burning, empty-handed zombie may set the target alight; a husk's bare
   * hand leaves it hungry; a cave spider poisons it on Normal and Hard.
   */
  hitEffects(m: Mob, x: number, z: number, ignite: (ticks: number) => void, effect: (id: EffectId, ticks: number) => void): void {
    const f = this.localDifficulty(m.x, m.y, m.z);
    if (familyOf(m.type) === 'zombie' && !m.held && m.fire > 0 && this.rand() < f * 0.3) ignite(2 * Math.floor(f) * 20);
    if (m.type === 'husk' && !m.held) effect('hunger', 140 * Math.floor(f));
    if (m.type === 'pufferfish') effect('poison', 60 * m.puff);
    if (m.type === 'wither_skeleton') effect('wither', 200);
    if (m.type === 'cave_spider') {
      const d = this.host.difficulty();
      if (d === 'normal') effect('poison', 7 * 20);
      else if (d === 'hard') effect('poison', 15 * 20);
    }
    if (m.type === 'bee') {
      const d = this.host.difficulty();
      if (d === 'normal') effect('poison', 10 * 20);
      else if (d === 'hard') effect('poison', 18 * 20);
      sting(m);
    }
    void x; void z;
  }

  /**
   * One mob's melee hit on another (vanilla Mob.doHurtTarget): its attack
   * damage with no difficulty scaling, knockback away from it, and a
   * burning, empty-handed zombie may set the target alight.
   */
  mobAttackMob(m: Mob, t: Mob): boolean {
    if (!t.alive || t === m) return false;
    const weapon = m.equipment.mainhand;
    let harm = m.attackDamage + bonusDamage(weapon, targetKind(t));
    const rival = spars(m, t);
    if (rival) {
      harm *= 0.2 + this.rand() * 0.6;
      // Mostly the loser gets away with its life, unless it is to the death.
      if (harm >= t.health && t.health > 1.5 && !toTheDeath(m, t) && this.rand() < 0.9) harm = t.health - 1;
    }
    const dealt = this.hurt(t, harm, { cause: 'mob', mob: m });
    if (dealt <= 0) return false;
    this.knockback(t, 0.5 * enchantLevel(weapon, 'knockback'), m.x - t.x, m.z - t.z);
    this.host.afterHit(m, t);
    if (rival && !t.alive) prevailed(m);
    this.hitEffects(m, t.x, t.z, (ticks) => { setAlight(t, ticks); }, (id, ticks) => { if (ticks > 0) t.addEffect(id, ticks, 0); });
    return true;
  }
  difficulty(): Difficulty {
    return this.host.difficulty();
  }
  doorProgress(m: Mob, x: number, y: number, z: number, stage: number): void {
    this.host.doorProgress(m, x, y, z, stage);
  }
  doorBang(x: number, y: number, z: number): void {
    this.host.doorBang(x, y, z);
  }
  breakDoor(x: number, y: number, z: number): void {
    this.host.breakDoor(x, y, z);
  }
  throwTrident(m: Mob, p: MobPlayer): void { this.host.hurlTrident(m, p); }
  shoot(m: Mob, p: MobPlayer, power: number): void {
    this.event(m, 'shoot');
    this.host.shootArrow(m, p, power);
  }

  spit(m: Mob, p: MobPlayer): void {
    m.didSpit = true;
    this.event(m, 'spit');
    this.host.spit(m, p);
  }
  throwPotion(m: Mob, p: MobPlayer, item: string): void { this.event(m, 'attack'); this.host.throwPotion(m, p, item); }

  /**
   * What a potion does to a mob (vanilla MobEffect.applyInstantenousEffect,
   * and splashes shortening an effect with distance): healing hurts the
   * undead, and harming heals them.
   */
  takePotion(m: Mob, potion: PotionId, k = 1, by?: Mob, player?: { id: string; x: number; z: number }, last = 1): void {
    for (const e of POTIONS[potion].effects) {
      if (!m.alive) return;
      if (e.id === 'instant_health' || e.id === 'instant_damage') {
        const heals = (e.id === 'instant_health') !== m.def.undead;
        const n = instantAmount({ ...e, id: heals ? 'instant_health' : 'instant_damage' }, k);
        if (heals) m.health = Math.min(m.maxHealth, m.health + n);
        else if (n > 0) this.hurt(m, n, { cause: 'magic', mob: by, player });
        continue;
      }
      const ticks = Math.floor(k * last * e.duration + 0.5);
      if (ticks > SPLASH_MIN_TICKS || k === 1) this.addEffect(m, e.id, ticks, e.amplifier);
    }
  }

  wakeBlock(x: number, y: number, z: number): void {
    const id = this.world.getBlockOr(x, y, z, AIR), host = INFESTED_HOST[id];
    if (host === undefined) return;
    if (!this.griefing) { this.world.setBlock(x, y, z, host); return; }
    this.world.setBlock(x, y, z, AIR);
    this.host.blockBroken(x, y, z, id);
    this.releaseSilverfish(x, y, z);
  }
  /** One comes out of the block that was here (vanilla InfestedBlock.spawnInfestation). */
  releaseSilverfish(x: number, y: number, z: number): Mob {
    const m = this.spawn('silverfish', x + 0.5, y, z + 0.5);
    this.host.puff(m);
    return m;
  }
  vanish(m: Mob): void { this.host.puff(m); this.remove(m); }
  swallow(m: Mob, prey: Mob): void {
    this.hurt(prey, 10, { cause: 'mob', mob: m }); // vanilla Frog attack damage
  }

  /** Make a slime this big, at full health (vanilla Slime.setSize). */
  setSlimeSize(m: Mob, size: number): void {
    m.variant = String(size);
    m.health = m.maxHealth;
    m.extraVersion++;
  }

  /** What is left of a slime falls apart into two to four of half its size (vanilla Slime.remove). */
  private split(m: Mob): void {
    const size = slimeSize(m.variant);
    if (size < 2) return;
    const n = 2 + Math.floor(this.rand() * 3), f = m.width / 2;
    for (let i = 0; i < n; i++) {
      const s = this.spawn(m.type, m.x + (i % 2 - 0.5) * f, m.y + 0.5, m.z + (Math.floor(i / 2) - 0.5) * f);
      this.setSlimeSize(s, Math.floor(size / 2));
      s.persistent = m.persistent;
      s.customName = m.customName;
      s.noAi = m.noAi;
    }
  }

  /** Two small ones are left of a sulfur cube (vanilla SulfurCube). */
  private halve(m: Mob): void {
    for (const d of [-1, 1]) {
      const s = this.spawn('sulfur_cube', m.x + d * m.width / 4, m.y + 0.2, m.z + d * m.width / 4);
      s.setGrowAge(-24000);
      s.persistent = m.persistent;
      s.customName = m.customName;
      s.noAi = m.noAi;
    }
  }

  /** What is done to a sulfur cube with something in hand: a block or slimeball for it, shears, fire. */
  useOnCube(m: Mob, item: string | null, playerId: string | null): 'used' | 'cut' | 'lit' | false {
    if (m.type !== 'sulfur_cube' || !m.alive || !item) return false;
    if (item === 'blockbound:slime_ball') {
      if (!m.baby) return false;
      m.setGrowAge(m.growAge + Math.floor(-m.growAge / 20 * 0.1) * 20);
      this.event(m, 'grow'); this.event(m, 'fed');
      return 'used';
    }
    if (item === 'blockbound:shears') return this.shearCube(m) ? 'cut' : false;
    if ((item === 'blockbound:flint_and_steel' || item === 'blockbound:fire_charge') && this.lightCreeper(m)) return 'lit';
    void playerId;
    if (!swallow(m, item)) return false;
    this.sound(m, 'entity.sulfur_cube.absorb');
    return 'used';
  }
  /** Out with its block. */
  shearCube(m: Mob): boolean {
    const item = disgorge(m);
    if (!item) return false;
    this.host.spawnItem(m.x, m.y + m.height, m.z, { item, count: 1 }, [(this.rand() - 0.5) * 0.1, 0.25, (this.rand() - 0.5) * 0.1], 40);
    this.sound(m, 'entity.sulfur_cube.eject');
    return true;
  }

  canSee(m: Mob, x: number, y: number, z: number): boolean {
    // Cell by cell along the line, against the shapes that are there (vanilla clips against block colliders):
    // an open door hides only what is behind its thin panel, a slab only what is below its top.
    const sx = m.x, sy = m.eyeY, sz = m.z;
    const dx = x - sx, dy = y - sy, dz = z - sz;
    let cx = Math.floor(sx), cy = Math.floor(sy), cz = Math.floor(sz);
    const ix = Math.sign(dx), iy = Math.sign(dy), iz = Math.sign(dz);
    // Fractions of the line: to the next cell wall on each axis, and from wall to wall.
    const wx = ix ? 1 / Math.abs(dx) : Infinity, wy = iy ? 1 / Math.abs(dy) : Infinity, wz = iz ? 1 / Math.abs(dz) : Infinity;
    let tx = ix ? (ix > 0 ? cx + 1 - sx : sx - cx) * wx : Infinity, ty = iy ? (iy > 0 ? cy + 1 - sy : sy - cy) * wy : Infinity, tz = iz ? (iz > 0 ? cz + 1 - sz : sz - cz) * wz : Infinity;
    for (let guard = 0; guard < 400; guard++) {
      const id = this.world.getBlockOr(cx, cy, cz, BEDROCK), o = id * 6;
      if (IS_SHAPED[id]) {
        for (const f of shapeAt(this.world, id, cx, cy, cz, false)) if (lineHits(sx, sy, sz, dx, dy, dz, cx + f[0], cy + f[1], cz + f[2], cx + f[3], cy + f[4], cz + f[5])) return false;
      } else if (!Number.isNaN(COLLISION[o])) {
        const c = COLLISION;
        if (c[o] === 0 && c[o + 1] === 0 && c[o + 2] === 0 && c[o + 3] === 1 && c[o + 4] === 1 && c[o + 5] === 1) return false;
        const bx = BAMBOO_STATE[id] ? bambooShiftX(cx, cz) : 0, bz = BAMBOO_STATE[id] ? bambooShiftZ(cx, cz) : 0;
        if (lineHits(sx, sy, sz, dx, dy, dz, cx + bx + c[o], cy + c[o + 1], cz + bz + c[o + 2], cx + bx + c[o + 3], cy + c[o + 4], cz + bz + c[o + 5])) return false;
      }
      const next = Math.min(tx, ty, tz);
      if (next > 1) break;
      if (tx === next) { cx += ix; tx += wx; } else if (ty === next) { cy += iy; ty += wy; } else { cz += iz; tz += wz; }
    }
    return true;
  }

  get count(): number {
    return this.mobs.size;
  }

  /** Spawn a mob with its feet at (x, y, z). */
  /**
   * Spawn a mob and give it what vanilla gives a new mob of its kind
   * (armor, weapons, babies, jockeys, leaders, spider effects; see
   * finalize.ts). Natural spawning, spawn eggs and reinforcements use this.
   */
  spawnFinalized(type: MobType, x: number, y: number, z: number, yaw: number, reason: SpawnReason): Mob {
    const m = this.spawn(type, x, y, z, yaw);
    finalizeSpawn(m, this.finalizeEnv, reason);
    if (m.def.wild && (reason === 'egg' || reason === 'command')) { m.rivalWait = placedPause(() => this.rand()); m.eager = true; m.huntWait = 1200 + Math.floor(this.rand() * 1200); }
    return m;
  }

  private readonly finalizeEnv: FinalizeEnv = {
    rand: () => this.rand(),
    difficulty: () => this.host.difficulty(),
    localDifficulty: (x, y, z) => this.localDifficulty(x, y, z),
    spawnFinalized: (type, x, y, z, yaw, reason) => this.spawnFinalized(type, x, y, z, yaw, reason),
    now: () => this.time,
    biomeAt: (x, z) => this.biomeAt(x, z),
    chickensNear: (x, y, z) => [...this.mobsNear(x, y, z, 5, 3, 5)].filter((c) => c.type === 'chicken' && c.alive && c.passengers.length === 0),
  };

  /**
   * vanilla Mob.aiStep pickup: a mob that can pick up loot takes items
   * touching its box grown by (1, 0, 1) when they are better than what it
   * has (see finalize.ts pickupSlot). What it held before drops (with its
   * slot's chance less 0.1); a picked-up item always drops on death and the
   * mob no longer despawns.
   */
  private pickUpLoot(m: Mob): void {
    const h = m.width / 2;
    for (const e of this.host.itemsTouching(m.x - h - 1, m.y, m.z - h - 1, m.x + h + 1, m.y + m.height, m.z + h + 1)) {
      if (e.pickupDelay > 0 || e.stack.count <= 0) continue;
      if (m.trader && m.type === 'villager') {
        const n = m.sleeping || !wantsItem(m.trader, e.stack.item) ? 0 : pocket(m.trader, e.stack);
        if (n > 0) this.host.itemTaken(e, m, n);
        continue;
      }
      if (m.type === 'sulfur_cube') {
        if (e.stack.ench || !archetypeOf(e.stack.item) || !swallow(m, e.stack.item)) continue;
        this.sound(m, 'entity.sulfur_cube.absorb');
        this.host.itemTaken(e, m, 1);
        return;
      }
      if (m.allay) {
        // vanilla InventoryCarrier.pickUpItem: more of what it was given, a stack of it at most.
        const n = Math.min(e.stack.count, allayRoom(m, e.stack));
        if (n <= 0) continue;
        if (m.pockets[0]) m.pockets[0].count += n; else m.pockets.push({ ...e.stack, count: n });
        this.host.itemTaken(e, m, n);
        continue;
      }
      if (m.type === 'panda') {
        // vanilla Panda.pickUpItem: bamboo, into empty paws.
        if (m.held || m.baby || e.stack.item !== 'blockbound:bamboo') continue;
        m.setEquip('mainhand', { item: e.stack.item, count: 1 });
        m.dropChances.mainhand = 2;
        this.host.itemTaken(e, m, 1);
        return;
      }
      if (m.type === 'piglin') {
        const got = piglinTakes(m, e.stack);
        if (!got) continue;
        const st = { ...e.stack, count: got.count };
        this.host.itemTaken(e, m, got.count);
        if (got.for === 'admire') { admire(m, st); if (st.item !== 'blockbound:gold_ingot') m.persistent = true; }
        else if (got.for === 'pocket') pocketed(m, st);
        else if (got.for === 'eat') { m.fedFor = 200; this.event(m, 'eatItem'); }
        else this.equip(m, st);
        return;
      }
      if (m.type === 'dolphin') {
        // vanilla Dolphin.pickUpItem: the whole stack, into an empty mouth.
        if (m.gripped) continue;
        const n = e.stack.count;
        m.setEquip('mainhand', { ...e.stack });
        m.dropChances.mainhand = 2;
        this.host.itemTaken(e, m, n);
        return;
      }
      if (m.def.wild) {
        // Hunters eat what they find.
        if (m.baby || m.eating || m.target !== null || !m.def.food.includes(e.stack.item) || !wantsFood(m)) continue;
        this.host.itemTaken(e, m, 1);
        dine(m, this, false);
        return;
      }
      if (m.type === 'fox') { if (this.foxTakes(m, e.stack)) { this.host.itemTaken(e, m, 1); return; } continue; }
      const got = pickupSlot(m, e.stack);
      if (!got) continue;
      this.takeUp(m, got.slot, { ...e.stack, count: got.count });
      this.host.itemTaken(e, m, got.count);
    }
  }

  /**
   * A fox takes one of anything with an empty mouth, or drops what it has
   * for food once it is peckish (vanilla Fox.canHoldItem and pickUpItem).
   */
  private foxTakes(m: Mob, stack: ItemStack): boolean {
    const cur = m.equipment.mainhand;
    const isFood = (id: string) => !!getItem(id)?.food;
    if (cur && !(m.sinceEaten > 0 && isFood(stack.item) && !isFood(cur.item))) return false;
    if (cur) this.sound(m, 'entity.fox.spit');
    if (cur) this.host.spawnItem(m.x - Math.sin(m.yaw), m.y + 1, m.z - Math.cos(m.yaw), { ...cur });
    m.setEquip('mainhand', { ...stack, count: 1 });
    m.dropChances.mainhand = 2;
    m.sinceEaten = 0;
    return true;
  }

  sitOnShoulder(m: Mob): boolean {
    if (!m.alive || m.vehicle || !this.host.shoulder(m)) return false;
    this.remove(m);
    return true;
  }

  effect(playerId: string, id: EffectId, ticks: number): void { this.host.playerEffect(playerId, id, ticks); }

  toss(m: Mob): void {
    const st = m.equipment.mainhand;
    if (!st) return;
    // vanilla: 0.3 a tick the way it looks, with a little scatter.
    const c = Math.cos(m.pitch) * 0.3, a = this.rand() * Math.PI * 2, s = 0.02 * this.rand();
    this.host.spawnItem(m.x, m.eyeY - 0.3, m.z, { ...st }, [-Math.sin(m.yaw) * c + Math.cos(a) * s, -Math.sin(m.pitch) * 0.45, -Math.cos(m.yaw) * c + Math.sin(a) * s], 40);
    m.setEquip('mainhand', null);
  }

  drop(m: Mob, item: string): void {
    this.host.spawnItem(m.x - Math.sin(m.yaw), m.y, m.z - Math.cos(m.yaw), { item, count: 1 }, [0, 0.1, 0]);
  }

  *itemsNear(x: number, y: number, z: number, r: number, item?: string): Generator<{ x: number; y: number; z: number; stack: ItemStack }> {
    for (const e of this.host.itemsTouching(x - r, y - r, z - r, x + r, y + r, z + r)) if (e.pickupDelay <= 0 && e.stack.count > 0 && (!item || e.stack.item === item)) yield e;
  }

  foxPicksBerries(m: Mob, x: number, y: number, z: number): void {
    if (!this.griefing) return;
    let n = this.host.harvestBerries(x, y, z);
    if (n > 0 && !m.held) {
      m.setEquip('mainhand', { item: 'blockbound:sweet_berries', count: 1 });
      m.dropChances.mainhand = 2;
      n--;
    }
    if (n > 0) this.host.spawnItem(x + 0.5, y + 0.5, z + 0.5, { item: 'blockbound:sweet_berries', count: n });
  }

  /**
   * vanilla Fox.aiStep and tick: water, prey or thunder wake it, losing its
   * prey ends the crouch, and 30 seconds after its last meal it eats the
   * food it carries, chewing for the last two.
   */
  private tickFox(m: Mob): void {
    const t = m.target ? this.player(m.target) : null;
    if (m.target && !t) m.target = null;
    if (m.sleeping && (m.inWater || m.target !== null || this.host.thundering())) clearFoxStates(m);
    if (m.inWater || m.sleeping) m.sitting = false;
    if (m.target === null) m.crouching = m.interested = false;
    m.crouchTicks = m.crouching ? Math.min(CROUCH_TICKS, m.crouchTicks + 1) : 0;
    m.sinceEaten++;
    const food = m.held ? getItem(m.held)?.food : null;
    if (!food || m.target !== null || !m.onGround || m.sleeping) return;
    if (m.sinceEaten > 600) {
      this.event(m, 'eatItem');
      m.setEquip('mainhand', food.remainder ? { item: food.remainder, count: 1 } : null);
      m.sinceEaten = 0;
    } else if (m.sinceEaten > 560 && this.rand() < 0.1) this.event(m, 'eatItem');
  }

  spawn(type: MobType, x: number, y: number, z: number, yaw = this.rand() * Math.PI * 2): Mob {
    const m = new Mob(this.host.allocId(), type, x, y, z);
    m.yaw = yaw; m.headYaw = yaw;
    m.ambientTime = -Math.floor(this.rand() * m.def.ambientInterval);
    if (type === 'sheep') m.colour = randomSheepColour(() => this.rand());
    if (type === 'wolf') m.variant = wolfVariantFor(this.biomeAt(x, z) ?? '');
    if (type === 'rabbit') m.variant = rabbitVariantFor(this.biomeAt(x, z) ?? '', () => this.rand());
    if (type === 'cat') m.variant = catVariantFor(this.host.fullMoon(), () => this.rand());
    if (type === 'parrot') m.variant = PARROT_VARIANTS[Math.floor(this.rand() * PARROT_VARIANTS.length)];
    if (type === 'goat') {
      // vanilla Goat.finalizeSpawn: 1 in 50 screams; 1 in 10 is a horn short.
      m.variant = this.rand() < 0.02 ? 'screaming' : 'normal';
      m.horns = this.rand() < 0.1 ? 1 + Math.floor(this.rand() * 2) : 3;
      m.instrument = Math.floor(this.rand() * 4);
      m.ramWait = ramPause(m, this);
      m.jumpWait = jumpPause(this);
    }
    m.lefty = this.rand() < 0.05;
    if (type === 'armadillo') m.scuteTime = scutePause(this);
    if (type === 'panda') { setGenes(m, randomGene(() => this.rand()), randomGene(() => this.rand())); m.canPickUpLoot = true; }
    if (FARM_ANIMALS.has(type)) m.variant = farmVariantFor(this.biomeAt(x, z) ?? '');
    if (type === 'frog') { m.variant = frogVariantFor(this.biomeAt(x, z) ?? ''); m.jumpWait = frogJumpPause(this); }
    if (type === 'turtle') m.home = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) };
    if (type === 'axolotl') { m.variant = AXOLOTL_VARIANTS[Math.floor(this.rand() * 4)]; m.air = AXOLOTL_AIR; }
    if (m.def.wild) {
      m.variant = wildVariant(type, this.rand() < 0.35 ? 0 : 2, () => this.rand());
      m.health = m.maxHealth;
      m.huntWait = Math.floor(this.rand() * 6000);
      m.rivalWait = rivalPause(m, () => this.rand());
      m.canPickUpLoot = scavenges(type);
    }
    if (type === 'ocelot' || STRAYS.has(type)) m.persistent = false;
    if (type === 'salmon') m.variant = randomSalmon(() => this.rand());
    if (type === 'tropical_fish') m.variant = randomTropical(() => this.rand());
    if (m.def.drifts) m.squid = newSquid(() => this.rand());
    if (m.def.dolphin) { m.air = DOLPHIN_AIR; m.canPickUpLoot = true; }
    if (type === 'bee') m.bee = newBee(() => this.rand());
    if (type === 'mooshroom') m.variant = 'red';
    if (m.def.family === 'slime') { m.variant = '1'; m.health = m.maxHealth; m.slime = { dir: yaw, want: 0, wait: Math.floor(this.rand() * 10), pause: 10 }; }
    if (m.def.craft) m.craft = newCraft(type as CraftType);
    else if (m.def.cart) m.cart = newCart(type as CartType);
    else if (m.def.mount) { m.steed = newMount(type, () => this.rand()); m.health = m.maxHealth; }
    if (type === 'horse') m.variant = randomHorseVariant(() => this.rand());
    if (type === 'llama' || type === 'trader_llama') m.variant = randomLlama(() => this.rand());
    if (type === 'sulfur_cube') { m.slime = { dir: yaw, want: 0, wait: Math.floor(this.rand() * 10), pause: 10 }; m.canPickUpLoot = true; }
    this.endow(m);
    if (type === 'zombie_nautilus' && this.biomeAt(x, z) === 'warm_ocean') m.variant = 'warm'; // vanilla #spawns_coral_variant_zombie_nautilus
    if (familyOf(type) === 'camel') m.poseSince = -600; // free to kneel when it likes
    if (type === 'fox') { m.variant = foxVariantFor(this.biomeAt(x, z) ?? ''); m.canPickUpLoot = true; }
    if (type === 'villager' || type === 'zombie_villager' || type === 'wandering_trader') {
      m.trader = newTrader(() => this.rand());
      // vanilla ZombieVillager: whatever it was before.
      if (type === 'zombie_villager') m.trader.job = JOBS[Math.floor(this.rand() * JOBS.length)];
      if (type === 'villager') { m.canPickUpLoot = true; m.dropChances.mainhand = 0; }
      if (type !== 'wandering_trader') dress(m);
    }
    if (type === 'chicken') m.eggTime = 6000 + Math.floor(this.rand() * 6000);
    if (familyOf(type) === 'zombie') m.reinforce = this.rand() * 0.1; // vanilla Zombie.handleAttributes
    if (type === 'piglin') m.canPickUpLoot = true;
    if (familyOf(type) === 'skeleton') m.setEquip('mainhand', { item: type === 'wither_skeleton' ? 'blockbound:stone_sword' : 'blockbound:bow', count: 1 }); // vanilla AbstractSkeleton: always a bow
    this.add(m);
    return m;
  }

  /** Something that hangs, stands or shows something, as it is to be. */
  place(type: PropType, x: number, y: number, z: number, yaw: number, prop: Prop): Mob {
    const m = new Mob(this.host.allocId(), type, x, y, z);
    m.yaw = m.headYaw = yaw;
    m.prop = prop;
    this.add(m);
    return m;
  }

  /** A mob as it would be saved, without ever being in the world (the bees of a nest that grew). */
  unborn(type: MobType, x: number, y: number, z: number): SavedMob {
    const m = new Mob(0, type, x + 0.5, y, z + 0.5);
    if (type === 'bee') m.bee = { ...newBee(() => this.rand()), hive: { x, y, z } };
    return m.save();
  }

  private add(m: Mob): void {
    this.mobs.set(m.id, m);
    if (this.squares) this.intoSquare(m);
    if (m.lifeless || m.dragon || m.shell || m.man) { this.ai.set(m.id, { goals: new GoalSelector(), targets: new GoalSelector() }); return; }
    const goals = new GoalSelector(), targets = new GoalSelector();
    registerGoals(m, this, goals, targets);
    addTurtleGoals(m, this, goals, targets);
    // vanilla Zombie.addBehaviourGoals: after players, any villager or trader, seen or not.
    if (m.def.family === 'zombie') targets.add(3, new NearestMobTargetGoal(m, this, (o) => o.type === 'villager' || o.type === 'wandering_trader'));
    // And the guards of a village (vanilla Zombie, AbstractSkeleton and Spider).
    if (m.def.family === 'zombie' || m.def.family === 'skeleton' || m.def.family === 'spider') targets.add(3, new NearestMobTargetGoal(m, this, (o) => o.type === 'iron_golem', { mustSee: true }));
    // vanilla WitherSkeleton.registerGoals: and piglins.
    if (m.type === 'wither_skeleton') targets.add(3, new NearestMobTargetGoal(m, this, (o) => o.type === 'piglin' || o.type === 'piglin_brute'));
    this.ai.set(m.id, { goals, targets });
  }

  /** Is a cat sitting in the cell at (x, y, z)? It keeps the chest under it shut (vanilla ChestBlock.isCatSittingOnChest). */
  catOn(x: number, y: number, z: number): boolean {
    for (const m of this.mobs.values()) {
      if (m.type === 'cat' && m.sitting && m.y + m.height > y && m.y < y + 1 && Math.abs(m.x - x - 0.5) < 0.5 + m.width / 2 && Math.abs(m.z - z - 0.5) < 0.5 + m.width / 2) return true;
    }
    return false;
  }

  remove(m: Mob): void {
    if (m.removed) return;
    for (const r of [...m.passengers]) { if (r.removed) r.dismount(); else this.remove(r); }
    if (m.riders.length) this.host.unseat(m);
    m.dismount();
    leaveSchool(m);
    m.removed = true;
    this.mobs.delete(m.id);
    this.ai.delete(m.id);
    this.removedThisTick.push(m.id);
  }

  tick(): void {
    this.time++;
    if (this.jaws.length) this.tickJaws();
    this.tickVillages();
    const players = [...this.host.players()];
    const peaceful = this.host.difficulty() === 'peaceful';
    const ticked: Mob[] = [], range = (this.world.awake * 16) ** 2;
    if (this.mobs.size > 40) { this.squares = new Map(); for (const m of this.mobs.values()) this.intoSquare(m); }
    for (const m of this.mobs.values()) {
      // Riders tick right after their vehicle (vanilla ServerLevel.tickPassenger).
      if (m.vehicle || m.removed) continue;
      if (m.def.boss) { this.tickMob(m, 0); continue; }
      if (!this.world.isLoadedAt(m.x, m.z)) continue;
      if (this.checkDespawn(m, players, peaceful)) continue;
      // Far from everyone: frozen, like vanilla entities outside the simulation distance.
      let near = Infinity;
      for (const p of players) near = Math.min(near, (p.x - m.x) ** 2 + (p.z - m.z) ** 2);
      if (m.afar = near > range && players.length > 0) continue;
      if (m.gripped) continue;
      if (m.awaits) { if (m.riders.length < m.awaits.riders.length && this.time < m.awaits.until && m.awaits.riders.some((id) => this.host.arriving(id))) continue; m.awaits = null; }
      if (near > DOZE_FROM && players.length > 0 && (this.time + m.id) % DOZE_EVERY !== 0 && dozes(m)) continue;
      if (this.strain > 0 && players.length > 0 && this.rests(m, near)) continue;
      this.tickMob(m, near);
      ticked.push(m);
      if (m.passengers.length) this.tickRiders(m, near);
    }
    this.squares = null;
    this.push(ticked, players);
    if (this.spawning) { this.spawner.tick(); if (this.world.dimension.natural) { if (this.rules.get('spawn_wandering_traders')) this.traders.tick(); if (this.rules.get('spawn_phantoms')) this.phantoms.tick(); } }
  }

  /**
   * How hard the machine finds it to keep up, 0 (not at all) to 4; set by whoever
   * runs the clock (server/hub.ts). The harder, the more seldom those have a turn
   * whom nobody is near: better a cow far off that walks at half its pace than a
   * whole world that does. Fights, and whatever a player rides or has just
   * struck, are never slowed.
   */
  strain = 0;
  private rests(m: Mob, near2: number): boolean {
    const [from, every] = near2 < 1024 ? RESTS[this.strain][0] : near2 < 3136 ? RESTS[this.strain][1] : RESTS[this.strain][2];
    if (near2 < from || (this.time + m.id) % every === 0) return false;
    if (m.riders.length || m.leash || m.dead || m.hurtTime > 0 || m.fire > 0 || (near2 < 1600 && (m.target !== null || m.lastHurtBy !== null || m.fleeing)) || !m.onGround && !m.inWater) return false;
    timePasses(m);
    return true;
  }

  private tickRiders(v: Mob, near: number): void {
    for (const r of [...v.passengers]) {
      if (r.removed) { r.dismount(); continue; }
      this.tickMob(r, near);
      if (r.vehicle && r.passengers.length) this.tickRiders(r, near);
    }
  }

  /**
   * Entity pushing (vanilla LivingEntity.pushEntities and Entity.push): mobs
   * whose boxes overlap push each other apart, weaker the further apart
   * their centres are; players push mobs too (players are pushed on their
   * own client). Riders move with their vehicle and are not pushed. With
   * more than maxEntityCramming mobs in one box, it takes cramming damage
   * (6, a 1-in-4 chance each tick).
   */
  private push(list: Mob[], players: MobPlayer[]): void {
    const grid = new Map<number, Mob[]>();
    const key = (cx: number, cz: number) => ((cx & 0xffff) << 16) | (cz & 0xffff);
    const pushable = (m: Mob) => m.alive && !m.man?.still && !(m.sleeping && m.trader) && !m.noAi && !m.vehicle && !m.cart && !m.def.thing && !m.shell && m.type !== 'bat'; // vanilla Bat.isPushable
    for (const m of list) {
      if (!pushable(m)) continue;
      const k = key(Math.floor(m.x / 4), Math.floor(m.z / 4));
      const cell = grid.get(k);
      if (cell) cell.push(m); else grid.set(k, [m]);
    }
    if (grid.size === 0) return;
    const shove = (a: { x: number; z: number }, b: Mob, both: Mob | null) => {
      let dx = b.x - a.x, dz = b.z - a.z;
      let d = Math.max(Math.abs(dx), Math.abs(dz));
      if (d < 0.01) return;
      d = Math.sqrt(d);
      dx /= d; dz /= d;
      const e = Math.min(1, 1 / d);
      // Both mobs run pushEntities each tick, so a pair is pushed twice.
      dx *= e * 0.05 * 2; dz *= e * 0.05 * 2;
      const felt = (m: Mob) => { const s = m.stuffing; return s ? cubePushed(m, s, Math.hypot(dx, dz), this) : 1; };
      if (!b.isVehicle) { const k = felt(b); b.vx += dx * k; b.vz += dz * k; }
      if (both && !both.isVehicle) { const k = felt(both); both.vx -= dx * k; both.vz -= dz * k; }
    };
    for (const [k, cell] of grid) {
      const cx = (k >> 16) << 16 >> 16, cz = (k << 16) >> 16;
      for (const a of cell) {
        const h = a.width / 2;
        let crowd = 0;
        const most = this.rules.get('max_entity_cramming');
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const other = grid.get(key(gx, gz));
          if (!other) continue;
          for (const b of other) {
            if (b === a || !b.alive) continue;
            const hb = b.width / 2;
            if (Math.abs(a.x - b.x) >= h + hb || Math.abs(a.z - b.z) >= h + hb || b.y >= a.y + a.height || b.y + b.height <= a.y) continue;
            crowd++;
            if (b.id > a.id) shove(a, b, a);
          }
        }
        if (most > 0 && crowd >= most && Math.floor(this.rand() * 4) === 0) this.hurt(a, 6, { cause: 'cramming' });
      }
    }
    for (const p of players) {
      if (p.halfWidth === undefined || p.riding !== undefined) continue;
      const ph = p.halfWidth, pt = p.height ?? 1.8;
      const cx = Math.floor(p.x / 4), cz = Math.floor(p.z / 4);
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
        for (const b of grid.get(key(gx, gz)) ?? []) {
          const hb = b.width / 2;
          if (Math.abs(p.x - b.x) >= ph + hb || Math.abs(p.z - b.z) >= ph + hb || b.y >= p.y + pt || b.y + b.height <= p.y) continue;
          shove(p, b, null);
        }
      }
    }
  }

  /**
   * vanilla Mob.checkDespawn: Peaceful clears monsters; mobs that may
   * despawn vanish beyond 128 blocks from every player, and past 32 blocks
   * have a 1-in-800 chance each tick once idle for 30 seconds.
   */
  private checkDespawn(m: Mob, players: MobPlayer[], peaceful: boolean): boolean {
    if (peaceful && m.def.category === 'monster' && !PEACEABLE.has(m.type)) { this.remove(m); return true; }
    if (m.persistent || m.leash || m.customName || players.length === 0 || m.dead || m.riders.length) return false;
    if (STRAYS.has(m.type) && (m.tame || m.steed?.saddle)) { m.persistent = true; return false; }
    if (m.type === 'ocelot' && (m.trusting || m.age <= 2400)) return false; // vanilla Ocelot.removeWhenFarAway
    let d2 = Infinity;
    for (const p of players) d2 = Math.min(d2, (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2);
    if (d2 > (m.def.category === 'water_ambient' ? 64 * 64 : 128 * 128)) { this.remove(m); return true; } // vanilla getDespawnDistance
    if (m.noActionTime > 600 && Math.floor(this.rand() * 800) === 0 && d2 > 32 * 32) { this.remove(m); return true; }
    return false;
  }

  /** vanilla EndCrystal.tick: in the End there is always a fire about it. */
  private tickCrystal(m: Mob): void {
    if (!m.bullet && m.type === 'shulker_bullet') { this.remove(m); return; }
    if (this.world.dimension.id !== END.id || !m.alive) return;
    const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
    if (this.world.getBlock(x, y, z) !== AIR) return;
    const f = fireStateAt(this.world, x, y, z, 0);
    if (f >= 0) this.world.setBlock(x, y, z, f);
  }

  private tickMob(m: Mob, nearest2: number): void {
    m.age++;
    if (m.hurtTime > 0) m.hurtTime--;
    if (m.invulnerable > 0) m.invulnerable--;
    if (m.boardWait > 0) m.boardWait--;
    if (m.dragon) { tickDragon(m, this); return; }
    if (m.bullet) { tickBullet(m, this); return; }
    if (m.prop) { tickProp(this, m); return; }
    if (m.def.thing) { this.tickCrystal(m); return; }
    if (m.craft) { this.tickCraft(m); return; }
    if (m.cart) { this.tickCart(m); return; }
    if (m.dead) {
      // vanilla tickDeath: fall over for 20 ticks, then vanish in a puff.
      if (++m.deathTime >= DEATH_TICKS) { if (m.def.family === 'slime') this.split(m); if (m.halves) this.halve(m); if (m.effects.size) this.host.lastBreath?.(m); this.remove(m); }
      return;
    }
    if (m.lastHurtBy !== null && m.age - m.lastHurtByTime > HURT_MEMORY) m.lastHurtBy = null;
    if (m.lastHurtByPlayer !== null && m.age - m.lastHurtByPlayerTime > HURT_MEMORY) m.lastHurtByPlayer = null;
    if (m.vehicle && !m.vehicle.alive) m.dismount();
    if (m.caravanHead && !m.caravanHead.alive) leaveCaravan(m);
    if (m.effects.size) { this.tickEffects(m); if (m.dead) return; }
    if (m.isAnimal) this.tickAnimal(m);
    if (m.huntWait > 0) m.huntWait--;
    if (m.rivalWait > 0) m.rivalWait--;
    if (m.healing > 0 && (m.age + m.id) % 20 === 0) this.mend(m);
    // Wounds of the wild ones close by themselves too, only slowly: a point every three seconds.
    else if (m.def.wild && m.healing <= 0 && m.health < m.maxHealth && (m.age + m.id) % 60 === 0) this.mend(m);
    if (m.playDead > 0) m.setPlayDead(m.playDead - 1);
    if (m.type === 'wolf') this.tickWolf(m);
    if (m.type === 'fox') this.tickFox(m);
    if (m.type === 'cat' || m.type === 'ocelot') this.tickCat(m);
    if (m.steed) tickMount(m, this);
    if (familyOf(m.type) === 'camel') tickCamel(m, this);
    if (m.trap && ++m.trapTime >= 18000) { this.remove(m); return; } // vanilla: a trap nobody finds fades after 15 minutes
    if (m.type === 'parrot') m.shoulderWait++;
    if (m.type === 'goat') this.tickGoat(m);
    if (m.type === 'frog' && m.jumpWait > 0) m.jumpWait--;
    if (m.type === 'tadpole' && ++m.tadAge >= TADPOLE_TICKS) { this.growUp(m); return; }
    if (m.def.wild) { this.tickAnger(m); if (Math.ceil(m.health) !== m.shownHealth) { m.shownHealth = Math.ceil(m.health); m.extraVersion++; } if (!m.noAi) { tickWild(m, this); if (m.type === 'eagle') tickEagle(m, this); if (this.spawning) court(m, this); } }
    if (m.fleeing && (--m.fleeing.ticks <= 0 || !this.player(m.fleeing.from))) m.fleeing = null;
    if (m.calm > 0) m.calm--;
    if (!m.noAi) switch (m.type) {
      case 'ghast': tickGhast(m, this); break;
      case 'happy_ghast': tickHappyGhast(m, this); break;
      case 'blaze': tickBlaze(m, this); break;
      case 'zombified_piglin': this.tickAnger(m); tickZombified(m, this); break;
      case 'piglin': case 'piglin_brute': tickPiglin(m, this); break;
      case 'enderman': tickEnderman(m, this); break;
      case 'phantom': tickPhantom(m); break;
      case 'endermite': if (miteGone(m)) { this.remove(m); return; } break;
      case 'creeper': if (tickCreeper(m, this)) { this.remove(m); this.host.burst?.(m, CREEPER_POWER * (m.creeper!.charged ? 2 : 1)); return; } break;
      case 'snow_golem': if (tickSnowGolem(m, this, m.age % 20 === 0 && !!this.host.melts?.(m.x, m.y, m.z))) { this.hurt(m, 1, { cause: 'onFire' }); if (m.dead) return; } break;
      case 'wither': if (this.host.witherWorks) tickWither(m, this, this.host.witherWorks); break;
      case 'copper_golem': tickCopperGolem(m, this); if (m.removed) return; break;
      case 'sniffer': if (m.sniffer!.rest > 0) m.sniffer!.rest--; break;
      case 'nautilus': case 'zombie_nautilus': tickNautilus(m, this); break;
      case 'sulfur_cube':
        if (tickCube(m, this, { zap: (id) => this.host.zap?.(m, id, 1, 'sulfurCubeHot'), hurt: (o) => this.hurt(o, 1, { cause: 'sulfurCubeHot', shoves: false }), frost: () => this.host.frost?.(m) })) {
          const { x, y, z } = m;
          this.remove(m);
          if (this.rules.get('tnt_explodes')) this.host.blast(x, y + m.height / 2, z, CUBE_POWER);
          return;
        }
        break;
      case 'allay': tickAllay(m, (x, y, z, r) => !!this.host.music?.(x, y, z, r), (x, y, z) => !!this.host.noteBlock?.(x, y, z)); break;
      case 'ravager': tickRavager(m, this, () => this.ravagerRoars(m)); break;
      case 'creaking':
        if (tickCreaking(m, this)) { this.host.puff(m); this.remove(m); return; }
        if (m.creaking!.heart && !m.creaking!.tearing && !this.host.heartBeats?.(m)) tearDown(m, this);
        break;
      default: break;
    }
    if (m.type === 'strider') tickStrider(m, this);
    const turns = outOfPlace(m);
    if (turns) {
      // vanilla AbstractPiglin and Hoglin.customServerAiStep: fifteen seconds in a world that is not theirs.
      if (this.world.dimension.piglinSafe || m.noAi) m.homesick = 0;
      else if (++m.homesick > HOMESICK_TICKS) {
        for (const st of piglinHoard(m)) this.host.spawnItem(m.x, m.y, m.z, st);
        const n = this.convert(m, turns);
        n.addEffect('nausea', 200, 0);
        return;
      }
    }
    if (m.bee) {
      this.tickAnger(m);
      // vanilla Bee.customServerAiStep: one that has stung does not live long, nor one under water.
      if (m.bee.stung && ++m.bee.stungFor % 5 === 0 && Math.floor(this.rand() * Math.max(1, Math.min(1200, 1200 - m.bee.stungFor))) === 0) { this.hurt(m, m.health, { cause: 'generic' }); if (m.dead) return; }
      m.bee.wet = m.underWater ? m.bee.wet + 1 : 0;
      if (m.bee.wet > 20) { this.hurt(m, 1, { cause: 'drown' }); if (m.dead) return; }
      if (!m.noAi) tickBee(m, this);
    }
    if (m.type === 'armadillo') this.tickArmadillo(m);
    if (m.type === 'witch' && !m.noAi) tickWitch(m, this);
    if (m.type === 'evoker' || m.type === 'illusioner') tickEvoker(m);
    if (m.type === 'vex' && !m.noAi) { tickVex(m, this, () => this.hurt(m, 1, { cause: 'generic' })); if (m.dead) return; }
    if ((m.type === 'guardian' || m.type === 'elder_guardian') && !m.noAi) tickGuardian(m, this);
    if (m.type === 'iron_golem') this.tickAnger(m);
    if (m.leaveIn > 0 && !m.noAi && this.tickVisit(m)) return;
    if (m.type === 'villager' && !m.noAi) { tickVillager(m, this); if (m.trader!.hide > 0) m.trader!.hide--; if (this.world.dimension.natural) callGolem(m, this); }
    if (m.type === 'wandering_trader' && !m.noAi) tickTrader(m, this);
    if (m.type === 'zombie_villager' && this.tickCure(m)) return;
    if (m.type === 'panda' && !m.noAi) tickPanda(m, this);
    if (m.type === 'pufferfish' && !m.noAi) tickPufferfish(m, this);
    if (m.darkTicks > 0 && --m.darkTicks === 0) { m.variant = ''; m.extraVersion++; }
    if (m.carrotTicks > 0) m.carrotTicks = Math.max(0, m.carrotTicks - Math.floor(this.rand() * 3));
    m.noActionTime = nearest2 < 32 * 32 ? 0 : m.noActionTime + 1;
    m.far = nearest2 > 64 * 64 && nearest2 < Infinity;
    // Ambient sounds (vanilla Mob.baseTick: chance grows each tick, then resets).
    if (Math.floor(this.rand() * 1000) < m.ambientTime++) {
      m.ambientTime = -m.def.ambientInterval;
      const own = this.speech(m);
      if (own) this.sound(m, own, 1, 0.9 + Math.random() * 0.2); else this.event(m, 'ambient');
    }
    this.voiceMood(m);
    this.tickSurroundings(m);
    if (m.dead || m.removed) return; // (the cold makes something else of some)
    if (familyOf(m.type) === 'zombie' && !m.noAi && this.tickConversion(m)) return;
    if (m.def.swims) {
      // vanilla Drowned.wantsToSwim: heading for land, or chasing something in the water.
      const t = m.target ? this.player(m.target) : null;
      m.wantsToSwim = m.searchingForLand || (!!t && this.inWater(t));
      m.swimTargetY = t ? t.y : null;
    }
    let taut = false;
    if (m.leash && !m.vehicle) {
      const s = tickLeash(m, this.leashWorld, m.lastHurtBy !== null && m.age - m.lastHurtByTime < 60);
      if (s === 'broken') { this.unleash(m, true); this.sound(m, 'item.lead.break'); }
      taut = s === 'taut';
    }
    if (m.shell) { tickShulker(m, this); return; }
    // vanilla NoAI: no goals, no movement of its own (used by tests and screenshots).
    if (m.ridden || (m.riders.length > 0 && (familyOf(m.type) === 'camel' || wouldLead(m)))) m.stopNavigation(); // a player holds the reins (see Mob.steer), or will as soon as their first word is here
    else if (m.noAi || m.man || (m.steed && mountBusy(m)) || reels(m) || (m.wither && m.wither.charge > 0) || (m.creaking && (m.creaking.still || m.creaking.tearing > 0))) { if (m.creaking) { m.vx = m.vz = 0; m.path = null; } m.forward = m.strafe = 0; m.jumping = false; }
    else {
      const ai = this.ai.get(m.id)!;
      // vanilla Mob.updateControlFlags: a mob ridden by another mob leaves moving, looking and jumping to its rider.
      // One dragged along on a lead has no say in where it goes (vanilla onElasticLeashPull).
      ai.goals.disabled = m.controller ? MOVE | LOOK | JUMP : taut ? MOVE : 0;
      // (Java looks for something new to do every other tick only; here that is for when the machine is hard pressed.)
      if (this.strain > 1 && (this.time + m.id) % 2) { ai.targets.carryOn(); ai.goals.carryOn(); }
      else { ai.targets.tick(); ai.goals.tick(); }
      if (m.removed) return; // a bee gone into its hive
      if (m.type === 'panda' && !pandaFree(m, this)) m.stopNavigation(); // vanilla PandaMoveControl: it stays put
      if (m.sleeping && m.trader) { m.vx = m.vy = m.vz = 0; m.fallDistance = 0; m.path = null; return; } // in bed
      m.tickControls(this.world);
      if (m.type === 'bat') {
        tickBat(m, this);
        if (m.sleeping) { hang(m); return; }
      }
      if (m.squid) tickSquid(m, this, taut);
      if (m.def.darts || m.type === 'tadpole' ? !m.inWater && m.onGround : false) {
        // vanilla AbstractFish.aiStep: out of water it flops about.
        m.vx += (this.rand() * 2 - 1) * 0.05; m.vy = 0.4; m.vz += (this.rand() * 2 - 1) * 0.05;
        m.onGround = false;
      }
    }
    if (m.vehicle) {
      // vanilla Mob.rideTick: sit on the vehicle, body turned with it.
      m.positionOnVehicle();
      // (Two in a boat lie across it: vanilla AbstractBoat.positionRider.)
      const v = m.vehicle;
      if (!v.cart) m.yaw = v.yaw + (v.def.craft?.rows && m.isAnimal && v.riders.length + v.passengers.length === v.def.mount!.seats && v.def.mount!.seats > 1 ? (m.id % 2 ? -1 : 1) * Math.PI / 2 : 0);
      m.turnBody(0, 0);
      return;
    }
    // vanilla Mannequin.isEffectiveAi: one that is not to be moved does not even fall.
    if (m.man?.still) { m.vx = m.vy = m.vz = 0; m.fallDistance = 0; return; }
    const ox = m.x, oz = m.z;
    let fell = 0;
    eachStep(m, () => { fell = Math.max(fell, m.moveOn(this.world)); });
    if (m.type === 'bat') m.vy *= 0.6; // vanilla Bat.tick
    if (m.hopped) { m.hopped = false; this.event(m, 'hop'); }
    if (fell > 0 && m.creeper) creeperFell(m, fell);
    if (fell > 0 && !m.def.noFallDamage) {
      const soft = softness(onto(this.world, m), false);
      const dmg = Math.ceil((fell - m.def.safeFall - (m.effects.has('jump_boost') ? m.effects.get('jump_boost')!.amplifier + 1 : 0)) * m.def.fallDamage * soft);
      const spiked = m.onGround ? this.host.impaled(m.x, m.y, m.z, fell) : 0;
      if (spiked > dmg) this.hurt(m, spiked, { cause: 'stalagmite' });
      else if (dmg > 0) { this.hurt(m, dmg, { cause: 'fall' }); if (m.riders.length) this.host.ridersFell(m, dmg); }
    }
    if (m.onGround && m.type !== 'turtle' && m.type !== 'bat') {
      // vanilla TurtleEggBlock.stepOn and fallOn: eggs break underfoot; zombies know how to land on them.
      const ex = Math.floor(m.x), ey = Math.floor(m.y - 0.2), ez = Math.floor(m.z);
      const under = this.world.getBlockOr(ex, ey, ez, AIR);
      if (CAVE_TICKS[under]) this.host.treads(ex, ey, ez, m.y);
      if (EGG_STATE[under] && this.griefing) this.host.trampleEgg(ex, ey, ez, fell > 0 && familyOf(m.type) !== 'zombie' ? 3 : 100);
    }
    if (!m.man) m.turnBody(m.x - ox, m.z - oz);
    if (m.slime && !m.noAi && m.type !== 'sulfur_cube') touchPlayers(m, this);
    if (m.canPickUpLoot && m.alive && this.rules.get('mob_griefing')) this.pickUpLoot(m);
    if (m.eatTime > 0) m.eatTime--;
    if (m.type === 'chicken' && !m.baby && !m.chickenJockey && --m.eggTime <= 0) {
      // vanilla Chicken.aiStep: an egg every 5-10 minutes.
      this.host.spawnItem(m.x, m.y, m.z, { item: EGG_OF[m.variant] ?? 'blockbound:egg', count: 1 });
      this.event(m, 'egg');
      m.eggTime = 6000 + Math.floor(this.rand() * 6000);
    }
  }

  /**
   * vanilla Zombie.tick: thirty seconds with its eyes under water starts a
   * fifteen-second conversion, a zombie into a drowned and a husk into a
   * zombie (drowned do not convert). Returns true when it converted.
   */
  private tickConversion(m: Mob): boolean {
    if (m.conversionTime >= 0) {
      if (--m.conversionTime < 0) { this.convert(m, m.type === 'husk' ? 'zombie' : 'drowned'); return true; }
    } else if (m.type !== 'drowned' && m.type !== 'frostbite') {
      if (m.eyesInWater(this.world)) {
        if (++m.inWaterTime >= 600) { m.conversionTime = 300; m.inWaterTime = -1; }
      } else m.inWaterTime = -1;
    }
    return false;
  }

  /**
   * vanilla Mob.convertTo (keeping equipment) and Zombie.convertToZombieType:
   * the new mob takes the old one's place, age, persistence, equipment, drop
   * chances, effects, rider and mount; its zombie attributes are rolled
   * afresh and it keeps door breaking where its kind can break doors.
   */
  convert(m: Mob, to: MobType): Mob {
    const n = this.spawn(to, m.x, m.y, m.z, m.yaw);
    n.headYaw = m.headYaw; n.pitch = m.pitch;
    n.vx = m.vx; n.vy = m.vy; n.vz = m.vz;
    n.baby = m.baby;
    n.persistent = m.persistent;
    n.noAi = m.noAi;
    n.canPickUpLoot = m.canPickUpLoot;
    n.fire = m.fire;
    for (const slot of EQUIP_SLOTS) {
      const st = m.equipment[slot];
      n.setEquip(slot, st ? { ...st } : null);
      n.dropChances[slot] = m.dropChances[slot];
    }
    for (const [id, e] of m.effects) n.effects.set(id, { ...e });
    n.customName = m.customName;
    n.sacred = m.sacred; n.glows = m.glows; n.uid = m.uid;
    for (const t of m.tags) n.tags.add(t);
    if (familyOf(to) === 'zombie') {
      zombieAttributes(n, this.finalizeEnv, specialMultiplier(this.localDifficulty(n.x, n.y, n.z)));
      n.canBreakDoors = to !== 'drowned' && m.canBreakDoors;
    }
    // A villager keeps its trade through being a zombie and back.
    if (n.trader && m.trader) { n.trader = { ...m.trader, customer: null, bed: null, work: null }; dress(n); if (to === 'villager' && m.baby) n.setGrowAge(BABY_START_AGE); }
    const vehicle = m.vehicle;
    const riders = [...m.passengers];
    for (const r of riders) r.dismount();
    m.dismount();
    this.event(n, 'converted');
    this.remove(m);
    if (vehicle?.alive) n.mount(vehicle);
    for (const r of riders) if (r.alive) r.mount(n);
    return n;
  }

  /** A tadpole becomes a frog, of the kind that belongs where it is now (vanilla Tadpole.ageUp). */
  private growUp(m: Mob): void {
    const f = this.spawn('frog', m.x, m.y, m.z, m.yaw);
    f.headYaw = m.headYaw;
    f.noAi = m.noAi;
    this.event(f, 'grow');
    this.sound(f, 'entity.tadpole.grow_up', 0.15);
    this.remove(m);
  }

  /** A boat's tick: it moves, and lava or the void is the end of it. */
  private tickCraft(m: Mob): void {
    eachStep(m, () => tickCraft(m, this.craftEnv));
    if (m.y < MIN_Y - 64) { m.craft!.gone = true; this.wreck(m); return; }
    if (m.inLava && m.age % 10 === 0) this.hurt(m, 4, { cause: 'lava' });
    if (!m.def.craft!.rows || m.removed) return;
    // vanilla AbstractBoat.tick: three seconds under water, or a column of bubbles that goes down, and everybody is out.
    if (bubbled(m, this.world) || m.craft!.sunk >= 60) { this.host.unseat(m); for (const r of [...m.passengers]) r.dismount(); }
    this.takeIn(m);
  }
  /** Whatever a boat runs into gets in, if nobody steers it and there is room (vanilla AbstractBoat.tick); the rest it pushes. */
  private takeIn(m: Mob): void {
    const h = m.width / 2 + 0.2, seats = m.def.mount!.seats;
    for (const o of this.touching(m.x - h, m.y + 0.01, m.z - h, m.x + h, m.y + m.height - 0.01, m.z + h)) {
      if (o === m || o.vehicle || o.noAi || o.cart || o.def.thing || o.type === 'bat' || o.dragon || o.shell || (o.sleeping && o.trader)) continue;
      if (o.craft) { if (o.id > m.id) this.fend(m, o); continue; }
      if (!m.riders.length && m.passengers.length < seats && !o.isVehicle && o.width < m.width && !LANDLUBBERS.has(o.type) && !o.leash) o.mount(m);
      else this.fend(m, o);
    }
  }
  /** vanilla Entity.push: two that touch go apart a little. */
  private fend(a: Mob, b: Mob): void {
    let dx = b.x - a.x, dz = b.z - a.z, d = Math.max(Math.abs(dx), Math.abs(dz));
    if (d < 0.01) return;
    d = Math.sqrt(d);
    const k = Math.min(1, 1 / d) / d * 0.05;
    dx *= k; dz *= k;
    if (!a.isVehicle) { a.vx -= dx; a.vz -= dz; }
    if (!b.isVehicle) { b.vx += dx; b.vz += dz; }
  }
  private readonly craftEnv: CraftEnv = ((self: MobManager): CraftEnv => ({
    get world() { return self.world; },
    sound: (m, name, volume, pitch) => self.sound(m, name, volume, pitch),
    runDown: (x, y, z, into, drop) => {
      const id = self.world.getBlockOr(x, y, z, AIR);
      self.world.setBlock(x, y, z, into);
      self.host.blockBroken(x, y, z, id);
      if (drop) self.host.spawnItem(x + 0.5, y + 0.2, z + 0.5, drop);
    },
  }))(this);

  /** A cart's tick: along the rails, or off them, and into whatever is in its way. */
  private tickCart(m: Mob): void {
    const c = m.cart!, w = this.world;
    m.inWater = isInWater(w, m, m.width / 2);
    m.inLava = isInLava(w, m, m.width / 2);
    const fell = tickCart(m, this.cartEnv, c.hold ? fullness(c.hold.items) : 0);
    if (m.removed) return;
    if (m.y < MIN_Y - 64) { c.gone = true; this.wreck(m); return; }
    if (fell >= 4) {
      const dmg = Math.floor(fell - 3 + 1e-6);
      if (m.riders.length) this.host.ridersFell(m, dmg);
      for (const r of [...m.passengers]) if (!r.def.noFallDamage) this.hurt(r, dmg, { cause: 'fall' });
    }
    const harm = this.harmAt(m);
    if (harm) { this.hurt(m, harm === 'lava' ? 4 : 1, { cause: harm }); if (m.removed) return; }
    this.jostle(m);
  }
  /** Lava, fire and cactus wear a cart down. */
  private harmAt(m: Mob): 'lava' | 'inFire' | 'cactus' | null {
    if (m.inLava) return 'lava';
    const h = m.width / 2 - 1e-4, w = this.world;
    for (let y = Math.floor(m.y + 1e-4); y <= Math.floor(m.y + m.height - 1e-4); y++) for (let z = Math.floor(m.z - h); z <= Math.floor(m.z + h); z++) for (let x = Math.floor(m.x - h); x <= Math.floor(m.x + h); x++) {
      const id = w.getBlockOr(x, y, z, AIR);
      if (id === CACTUS) return 'cactus';
      if (FIRE_AGE[id] >= 0) return 'inFire';
    }
    return null;
  }
  /**
   * What touches a cart gives it a push and gets one; an empty one that goes
   * fast enough picks up whoever stands in its way (vanilla
   * pushAndPickupEntities, and LivingEntity.pushEntities from their side).
   */
  private jostle(m: Mob): void {
    const h = m.width / 2 + 0.2, near = [...this.touching(m.x - h, m.y, m.z - h, m.x + h, m.y + m.height, m.z + h)], fast = m.vx * m.vx + m.vz * m.vz >= 0.01;
    const inside = (o: Mob) => Math.abs(o.x - m.x) < (o.width + m.width) / 2 && Math.abs(o.z - m.z) < (o.width + m.width) / 2;
    for (const o of near) {
      if (o === m || o.vehicle || o.noAi || o.type === 'bat' || o.craft) continue;
      if (o.cart) { if (o.id > m.id && inside(o)) { couple(m, o); couple(o, m); } continue; }
      if (fast && m.type === 'minecart' && !m.isVehicle && !o.isVehicle && o.def.category !== 'misc' && o.width <= 1.4 && o.boardWait <= 0) { o.mount(m); continue; }
      if (!inside(o)) continue;
      const [x, z] = nudge(m, o);
      if (!o.isVehicle) { o.vx += x; o.vz += z; }
    }
    for (const p of this.host.players()) {
      const r = (p.halfWidth ?? 0.3) + m.width / 2;
      if (p.halfWidth === undefined || p.riding !== undefined || Math.abs(p.x - m.x) >= r || Math.abs(p.z - m.z) >= r || p.y >= m.y + m.height || p.y + (p.height ?? 1.8) <= m.y) continue;
      nudge(m, p);
    }
  }
  private readonly cartEnv: CartEnv = ((self: MobManager): CartEnv => ({
    get world() { return self.world; },
    rand: () => self.rand(),
    sound: (m, name, volume, pitch) => self.sound(m, name, volume, pitch),
    shake: (m) => self.event(m, 'hurt'),
    blow: (m, power) => self.blowCart(m, power),
    damp: () => !self.rules.get('tnt_explodes'),
    eject: (m) => { self.host.unseat(m); for (const r of [...m.passengers]) r.dismount(); },
    command: (m) => self.host.runCart(m),
    gather: (m) => self.host.gather(m),
    cage: (c) => self.host.cage?.(c),
  }))(this);
  /** Its TNT goes off: rails near it stay as they are. */
  private blowCart(m: Mob, power: number): void {
    if (m.removed) return;
    const { x, y, z } = m;
    this.remove(m);
    if (this.rules.get('tnt_explodes')) this.host.blast(x, y, z, power);
  }
  /** A flaming arrow hit it: what TNT is in it goes off at once. */
  ignite(m: Mob, speed2: number): void { if (m.type === 'tnt_minecart' && !m.removed) blowUp(m, this.cartEnv, speed2); }

  /** It falls apart: whoever sat in it is put beside it, and what is left lies where it was. */
  wreck(m: Mob): void {
    if (m.removed) return;
    const left = !this.rules.get('entity_drops') ? [] : m.craft ? craftDrops(m) : cartDrops(m);
    if (m.hold) m.hold.removed = true;
    this.sound(m, 'entity.vehicle.break');
    this.host.puff(m);
    this.remove(m);
    for (const s of left) this.host.spawnItem(m.x, m.y + 0.4, m.z, s);
  }

  /**
   * A blow to a boat (vanilla VehicleEntity.hurtServer): ten points for each
   * of damage, mending with time; past what its hull stands it falls apart.
   * Iron feels only half of an arrow or a blast. Drowning, magic and the
   * like are nothing to it.
   */
  private hurtCraft(m: Mob, amount: number, src: MobDamage): number {
    if (!m.alive || amount <= 0 || !CRAFT_FEELS.has(src.cause)) return 0;
    const c = m.craft!;
    if (src.player && src.cause === 'player' && this.host.creative?.(src.player.id)) { c.gone = true; this.wreck(m); return amount; }
    c.hull += amount * (src.cause === 'player' || m.def.craft!.rows ? 10 : 5);
    m.hurtTime = 10;
    this.event(m, 'hurt');
    if (c.hull > craftOf(m.type)!.hull) this.wreck(m);
    return amount;
  }

  /** A blow to a cart (vanilla VehicleEntity.hurtServer, MinecartTNT.destroy): four hearts and a bit break it. */
  private hurtCart(m: Mob, amount: number, src: MobDamage): number {
    if (!m.alive || amount <= 0 || src.cause === 'magic' || src.cause === 'drown') return 0;
    const c = m.cart!;
    if (src.player && src.cause === 'player' && this.host.creative?.(src.player.id)) { c.gone = true; this.wreck(m); return amount; }
    c.hull += amount * 10;
    m.hurtTime = 10;
    this.event(m, 'hurt');
    if (c.hull <= 40) return amount;
    if (m.type === 'tnt_minecart' && this.rules.get('tnt_explodes') && (src.cause === 'explosion' || src.cause === 'fireball' || src.cause === 'lava' || src.cause === 'inFire' || m.vx * m.vx + m.vz * m.vz >= 0.01)) {
      c.hull = 0;
      lightCart(m, this.cartEnv, Math.floor(this.rand() * 20) + Math.floor(this.rand() * 20) + 1);
      return amount;
    }
    this.wreck(m);
    return amount;
  }

  /** Fire, lava, water, air, suffocation, cactus, the void and sunlight (vanilla Entity/LivingEntity.baseTick). */
  private tickSurroundings(m: Mob): void {
    const w = this.world;
    // Currents carry along whatever is not at home in them (vanilla isPushedByFluid).
    if ((m.inWater || m.inLava) && !m.vehicle && !m.def.swimmer && !m.def.drifts && !(m.def.swims && m.wantsToSwim && m.underWater)) carry(w, m, m.width / 2, m.height, m.inWater ? FLUID_WATER : FLUID_LAVA, false);
    if (m.sameAround(w) && !(m.def.sunBurns && this.host.isDay())) return;
    // vanilla baseTick updateInWaterStateAndDoFluidPushing: before the AI, so goals see where it is now.
    if (!m.vehicle) m.inWater = isInWater(w, m, m.width / 2);
    if (m.y < MIN_Y - 64) { this.hurt(m, 4, { cause: 'outOfWorld' }); if (m.dead) return; }
    // Cells the body overlaps: fire and cactus.
    const h = m.width / 2, e = 1e-7;
    let inFire = 0, cactus = false, thorns = false, campfire = 0, hotCauldron = false;
    for (let y = Math.floor(m.y + e); y <= Math.floor(m.y + m.height - e); y++) {
      for (let z = Math.floor(m.z - h + e); z <= Math.floor(m.z + h - e); z++) for (let x = Math.floor(m.x - h + e); x <= Math.floor(m.x + h - e); x++) {
        const id = w.getBlockOr(x, y, z, AIR);
        if (FIRE_AGE[id] >= 0) inFire = Math.max(inFire, id === SOUL_FIRE ? 2 : 1);
        else if (id === CACTUS) cactus = true;
        else if (CAMPFIRE_STATE[id]?.lit) campfire = Math.max(campfire, CAMPFIRE_STATE[id]!.soul ? 2 : 1);
        else if (BERRY_AGE[id] > 0) thorns = true;
        else if (IS_CAULDRON[id]) {
          const holds = cauldronHolds(id, y, m.y, m.y + m.height);
          if (holds === 'lava') hotCauldron = true;
          else if (holds && m.fire > 0) { m.fire = 0; if (this.griefing) dousedIn(w, x, y, z); }
        }
      }
    }
    // vanilla SweetBerryBushBlock.entityInside: a grown bush hurts an animal that moved in it (not foxes).
    const moved = Math.abs(m.x - m.tickX) >= 0.003 || Math.abs(m.z - m.tickZ) >= 0.003;
    m.tickX = m.x; m.tickZ = m.z;
    if (thorns && moved && !m.def.bushProof) { this.hurt(m, 1, { cause: 'sweetBerryBush' }); if (m.dead) return; }
    // Cactus is inset: touching its sides counts too.
    if (!cactus) {
      for (const [ox, oz] of [[h + 0.01, 0], [-h - 0.01, 0], [0, h + 0.01], [0, -h - 0.01]]) {
        if (w.getBlockOr(Math.floor(m.x + ox), Math.floor(m.y + 0.5), Math.floor(m.z + oz), AIR) === CACTUS) cactus = true;
      }
    }
    const bx = Math.floor(m.x), by = Math.floor(m.eyeY), bz = Math.floor(m.z);
    if (m.inWater || this.host.rainingAt(bx, by, bz)) m.fire = 0;
    if (m.def.fireImmune) m.fire = 0;
    // vanilla isSensitiveToWater: water and rain are to them what fire is to others.
    if (m.def.hatesWater && (m.inWater || this.host.rainingAt(bx, by, bz))) { this.hurt(m, 1, { cause: 'drown' }); if (m.dead) return; }
    if (m.inLava || hotCauldron) { if (!m.def.fireImmune) setAlight(m, 300); this.hurt(m, 4, { cause: 'lava' }); }
    if (inFire) { if (!m.inWater && !m.def.fireImmune) setAlight(m, 160); this.hurt(m, inFire, { cause: 'inFire' }); }
    if (m.fire > 0) {
      if (m.fire % 20 === 0 && !m.inLava) this.hurt(m, 1, { cause: 'onFire' });
      m.fire--;
    }
    if (m.dead) return;
    // Burning in daylight (vanilla isSunBurnTick).
    if (m.def.sunBurns && this.host.isDay()) {
      const b = this.brightness(bx, by, bz);
      if (b > 0.5 && this.rand() * 30 < (b - 0.4) * 2 && !m.inWater && !this.host.rainingAt(bx, by, bz) && this.seesSky(bx, by, bz)) {
        // vanilla Zombie/AbstractSkeleton.aiStep: a helmet shades the head and wears instead (0 or 1 a burn tick).
        const helmet = m.equipment.head;
        if (m.steed?.body) { /* vanilla sunProtectionSlot: what a horse wears shades it, and does not wear */ } else if (helmet) {
          const max = getItem(helmet.item)?.maxDamage ?? 0;
          if (max > 0) {
            helmet.damage = (helmet.damage ?? 0) + Math.floor(this.rand() * 2); // vanilla: Unbreaking does not count here
            if (helmet.damage >= max) { m.setEquip('head', null); this.event(m, 'itemBreak'); }
          }
        } else setAlight(m, 160);
      }
    }
    // Riders of chickens and spiders get off under water (vanilla #dismounts_underwater).
    if (m.vehicle && m.eyesInWater(w) && (m.vehicle.type === 'chicken' || m.vehicle.type === 'zombie_horse' || familyOf(m.vehicle.type) === 'spider')) m.dismount();
    if (m.def.dolphin) {
      if (m.eyesInWater(w)) { if (--m.air <= -20) { m.air = 0; this.hurt(m, 2, { cause: 'drown' }); } } else m.air = DOLPHIN_AIR;
      if (!m.dead && tickDolphin(m, this, m.inWater || this.host.rainingAt(bx, by, bz))) this.hurt(m, 1, { cause: 'drown' });
    } else if (m.type === 'axolotl') {
      if (m.inWater || this.host.rainingAt(bx, by, bz)) m.air = AXOLOTL_AIR;
      else if (--m.air <= -20) { m.air = 0; this.hurt(m, 2, { cause: 'drown' }); }
    } else if (m.swimmer === 'fish') {
      // vanilla WaterAnimal.handleAirSupply: 15 seconds out of water, then it dries out.
      if (m.inWater) m.air = 300;
      else if (--m.air <= -20) { m.air = 0; this.hurt(m, 2, { cause: 'drown' }); }
    } else if (m.eyesInWater(w) && !m.def.undead && !m.swimmer && !m.copper && !CURRENT[w.getBlockOr(Math.floor(m.x), Math.floor(m.eyeY), Math.floor(m.z), 0)]) {
      if (--m.air <= -20) { m.air = 0; this.hurt(m, 2, { cause: 'drown' }); }
    } else if (m.air < 300) m.air = Math.min(300, m.air + 4);
    if (m.dead) return;
    const powder = inPowder(w, m) || m.effects.has('freezing');
    if (powder || m.frozen > 0) {
      const cold = powder && !COLD_PROOF.has(m.type) && !m.vehicle && m.fire <= 0 && !Object.values(m.equipment).some((e) => /:leather_/.test(e?.item ?? ''));
      m.frozen = cold ? Math.min(140, m.frozen + 1) : Math.max(0, m.frozen - 2);
      if (m.frozen < 140) m.coldTicks = 0;
      // vanilla Skeleton.tick: seven seconds in it, and fifteen more, make a stray of it, which does not hurt it.
      else if (m.type === 'zombie' || m.type === 'husk') { if (++m.coldTicks >= 460) { this.convert(m, 'frostbite'); return; } } // (thirty seconds in all)
      else if (m.type === 'skeleton') { if (++m.coldTicks >= 300) { this.convert(m, 'stray'); return; } }
      else if (++m.coldTicks % 40 === 0) this.hurt(m, COLD_HURTS.has(m.type) ? 5 : 1, { cause: 'freeze' });
      if (m.dead) return;
    }
    const wall = m.inWall(w);
    if (wall) this.hurt(m, 1, { cause: 'inWall' });
    if (cactus) this.hurt(m, 1, { cause: 'cactus' });
    if (campfire && !enchantLevel(m.equipment.feet, 'frost_walker')) this.hurt(m, campfire, { cause: 'campfire' });
    if (m.onGround && !m.vehicle && w.getBlockOr(bx, Math.floor(m.y - 0.2), bz, AIR) === MAGMA_BLOCK && !enchantLevel(m.equipment.feet, 'frost_walker')) this.hurt(m, 1, { cause: 'hotFloor' });
    // Dry, breathing and unharmed where it stands: so it stays until it moves or something about it changes.
    else if (!wall && !cactus && !campfire && !hotCauldron && !inFire && !thorns && !m.inWater && !m.vehicle && !powder && !m.frozen && m.fire <= 0 && m.air >= 300 && !m.def.hatesWater && !m.def.dolphin && m.type !== 'axolotl' && m.swimmer !== 'fish') m.calmHere(w);
  }

  /**
   * Hurt a mob (vanilla LivingEntity.hurt): during the first half of its
   * immunity only a bigger hit deals its excess, without a new flash or
   * knockback; otherwise it flashes red, is knocked back from the attacker
   * and becomes immune for 20 ticks. Armor reduces most damage. Returns the
   * health lost.
   */
  hurt(m: Mob, amount: number, src: MobDamage): number {
    if (m.sacred && !m.prop && src.cause !== 'outOfWorld' && !(src.player && this.host.creative?.(src.player.id))) return 0;
    if (m.def.thing) return this.hurtThing(m, amount, src);
    if (m.dragon) return hurtDragon(m, this, amount, src);
    if (m.shell && !m.shell.peek && (src.cause === 'arrow' || src.cause === 'trident')) return 0; // vanilla Shulker.hurt: a shut one is proof against arrows
    if (m.craft) return this.hurtCraft(m, amount, src);
    if (m.carried && m.alive && m.type === 'sulfur_cube' && cubeStruck(m, this, src)) return 0;
    if (m.creaking) {
      if (m.creaking.tearing && src.cause !== 'outOfWorld') return 0;
      // vanilla Creaking.hurtServer: one that a heart keeps feels nothing; the heart does.
      if (m.creaking.heart && src.cause !== 'outOfWorld') {
        if ((!src.player && !src.mob && src.cause !== 'arrow' && src.cause !== 'trident') || m.creaking.shudder) return 0;
        m.creaking.shudder = 8; m.extraVersion++;
        this.sound(m, 'entity.creaking.sway', 1, 1);
        this.host.heartStruck?.(m);
        return 0;
      }
    }
    if (m.wither && src.cause !== 'outOfWorld') {
      // vanilla WitherBoss.hurtServer: nothing while it gathers strength, nothing of its own kind or of the dead, and no arrow once it is at half its health.
      if (m.wither.charge > 0 || src.cause === 'drown' || src.mob?.def.undead || (armoured(m) && (src.cause === 'arrow' || src.cause === 'trident' || src.cause === 'thrown'))) return 0;
      if (m.wither.smash <= 0) m.wither.smash = 20;
      m.wither.idle[0] += 3; m.wither.idle[1] += 3;
    }
    if (m.type === 'warden' && busy(m) && src.cause !== 'outOfWorld') return 0;
    if (m.allay?.liked && src.player?.id === m.allay.liked) return 0; // vanilla Allay.hurtServer: whoever it works for cannot hurt it
    if (m.cart) return this.hurtCart(m, amount, src);
    // A thrown egg hits for nothing yet still flinches and knocks back (vanilla hurt with 0 damage).
    if (!m.alive || amount < 0 || (amount === 0 && src.cause !== 'thrown')) return 0;
    // vanilla Ghast.hurt: its own fireball, sent back to it by a player.
    if (m.type === 'ghast' && src.cause === 'fireball' && src.player) amount = 1000;
    else if (m.type === 'enderman' && (src.cause === 'arrow' || src.cause === 'trident' || src.cause === 'thrown' || src.cause === 'fireball')) { if (!m.noAi) blink(m, this, 64); return 0; } // vanilla EnderMan.hurt: nothing that flies ever hits it
    else if ((m.def.fireImmune || m.effects.has('fire_resistance')) && FIRE_CAUSES.has(src.cause)) return 0;
    if (m.type === 'witch' && (src.cause === 'magic' || src.cause === 'thorns')) { if (src.mob === m) return 0; amount *= 0.15; } // vanilla Witch.getDamageAfterMagicAbsorb
    if (src.cause === 'fallingAnvil' && m.equipment.head) { this.wearPiece(m, 'head', Math.floor(Math.max(1, amount))); amount *= 0.75; } // vanilla #damages_helmet
    if (m.roll !== 'idle') amount = Math.max(0, (amount - 1) / 2); // vanilla Armadillo.hurt: half of it stops at the shell
    let dealt: number;
    let fresh = false;
    if (m.invulnerable > INVULNERABLE_TICKS / 2) {
      if (amount <= m.lastHurt) return 0;
      dealt = amount - m.lastHurt;
      m.lastHurt = amount;
    } else {
      dealt = amount;
      m.lastHurt = amount;
      m.invulnerable = INVULNERABLE_TICKS;
      m.hurtTime = 10;
      fresh = true;
    }
    if (!BYPASSES_ARMOR.has(src.cause)) {
      this.wearArmor(m, dealt);
      const armor = m.armor;
      if (armor > 0) dealt = damageAfterArmor(dealt, armor, m.toughness, src.breach);
    }
    if (!PAST_RESISTANCE.has(src.cause)) dealt = resisted(dealt, m.effects.get('resistance'));
    dealt *= 1 - protection(ARMOR_EQUIP_SLOTS.map((s) => m.equipment[s]), src.cause);
    let absorbed = 0;
    if (m.wolfArmor && !BYPASSES_WOLF_ARMOR.has(src.cause)) { absorbed = dealt; dealt = 0; this.wearWolfArmor(m, absorbed); }
    if (m.soak > 0) { const s = Math.min(m.soak, dealt); m.soak -= s; absorbed += s; dealt -= s; }
    const before = m.health;
    // vanilla Axolotl.hurt: one time in three a blow in the water makes it play dead, the likelier the harder it was hit.
    if (m.type === 'axolotl' && !m.noAi && m.inWater && !m.playDead && (src.player || src.mob) && dealt < m.health
      && Math.floor(this.rand() * 3) === 0 && (Math.floor(this.rand() * 3) < dealt || m.health / m.maxHealth < 0.5)) {
      m.setPlayDead(PLAY_DEAD_TICKS);
      this.addEffect(m, 'regeneration', PLAY_DEAD_TICKS, 0);
    }
    const cracks = m.type === 'iron_golem' ? golemCracks(m) : 0;
    const shield = m.wither && armoured(m);
    m.health = Math.max(0, m.health - dealt);
    if (m.wither && armoured(m) !== shield) m.extraVersion++;
    if (m.type === 'iron_golem' && m.health > 0) { m.extraVersion++; if (golemCracks(m) !== cracks) this.sound(m, 'entity.iron_golem.damage', 1, 1); }
    // A cry from a young one brings those who stand by it, even if it was its last.
    if (m.def.wild && m.baby && (src.player || src.mob)) cry(m, src.player ? src.player.id : `mob:${src.mob!.id}`, this);
    if (spiky(m) && src.cause === 'player' && src.player) this.host.zap?.(m, src.player.id, 2, 'thorns');
    if (spiky(m) && src.cause === 'mob' && src.mob) this.hurt(src.mob, 2, { cause: 'thorns', mob: m });
    if (m.type === 'iron_golem') m.extraVersion++;
    if (m.type === 'panda') { m.sitting = m.lying = false; m.rollTime = 0; }
    if (m.type === 'bat') m.sleeping = false;
    if (m.type === 'glow_squid') { if (!m.darkTicks) { m.variant = 'dark'; m.extraVersion++; } m.darkTicks = 100; } // vanilla setDarkTicks
    if (m.squid && fresh && (src.player || src.mob)) this.event(m, 'ink');
    if (m.type === 'armadillo' && (src.player || src.mob)) m.danger = DANGER_TICKS; // vanilla actuallyHurt
    if (m.steed) { m.extraVersion++; if (Math.floor(this.rand() * 3) === 0) rear(m); if (familyOf(m.type) === 'camel') standAtOnce(m); } // vanilla AbstractHorse.getHurtSound
    if (m.def.tameable) { m.orderedToSit = false; m.extraVersion++; } // vanilla Wolf.hurt: a hurt pet gets up
    if (src.player) {
      m.lastHurtBy = src.player.id;
      m.lastHurtByTime = m.age;
      m.lastHurtByPlayer = src.player.id;
      m.lastHurtByPlayerTime = m.age;
    } else if (src.mob && src.mob !== m && src.mob.alive) {
      m.lastHurtBy = `mob:${src.mob.id}`;
      m.lastHurtByTime = m.age;
    }
    const from = src.from ?? src.player ?? src.mob;
    if (fresh && from && src.shoves !== false) this.knockback(m, 0.4, from.x - m.x, from.z - m.z);
    if (fresh) this.event(m, 'hurt');
    if (m.type === 'villager' && src.player && m.health > 0) { think(m.trader!, src.player.id, 'hurt', 25); this.event(m, 'angry'); }
    if (m.type === 'silverfish' && m.alarm === 0 && (src.player || src.mob || src.cause === 'magic')) m.alarm = ALARM_TICKS;
    if (dealt > 0 && m.effects.size && m.effects.has('infested')) this.host.stirs?.(m);
    if (m.health <= 0 && !this.spared(m, src)) this.die(m, src);
    else if (!m.noAi) {
      if (m.type === 'piglin') piglinHurt(m, src.mob ?? null, src.player?.id ?? null, this);
      if (m.shell) shulkerHurt(m, this, src);
      if (m.type === 'hoglin') hoglinHurt(m, src.mob ?? null, src.player?.id ?? null, this);
      if (m.type === 'enderman' && !src.player && !src.mob && Math.floor(this.rand() * 10) !== 0) blink(m, this);
    }
    if (familyOf(m.type) === 'zombie' && before > m.health) this.callReinforcements(m, src);
    return before - m.health + absorbed;
  }

  /**
   * vanilla Zombie.hurt: on Hard, a zombie hurt while it has a target (or by
   * a player) may call another zombie within 7-40 blocks on each axis. The
   * spot must pass the zombie's spawn rules (solid floor, room, darkness),
   * fluid-free room, darkness) and have no player within 7 blocks. Caller and callee both
   * lose 0.05 of their own reinforcement chance.
   */
  callReinforcements(m: Mob, src: MobDamage): Mob | null {
    if (this.host.difficulty() !== 'hard' || !this.spawning) return null;
    const target = this.player(m.target ?? src.player?.id ?? '');
    if (!target || !target.attackable) return null;
    if (this.rand() >= m.reinforce) return null;
    const between = (a: number, b: number) => a + Math.floor(this.rand() * (b - a + 1));
    const players = [...this.players()];
    for (let i = 0; i < 50; i++) {
      const x = Math.floor(m.x) + between(7, 40) * between(-1, 1);
      const y = Math.floor(m.y) + between(7, 40) * between(-1, 1);
      const z = Math.floor(m.z) + between(7, 40) * between(-1, 1);
      if (y <= this.world.minY || y >= this.world.maxY - 2 || !this.world.isLoadedAt(x + 0.5, z + 0.5)) continue;
      // vanilla: another of its own kind, where that kind may spawn (a drowned in water).
      if (!this.spawner.canSpawnAt(m.type, x, y, z)) continue;
      if (players.some((p) => (p.x - x - 0.5) ** 2 + (p.y - y) ** 2 + (p.z - z - 0.5) ** 2 < 49)) continue;
      const z2 = this.spawnFinalized(m.type, x + 0.5, y, z + 0.5, this.rand() * Math.PI * 2, 'reinforcement');
      z2.target = target.id;
      m.reinforce = Math.max(0, m.reinforce - 0.05);
      z2.reinforce = Math.max(0, z2.reinforce - 0.05);
      return z2;
    }
    return null;
  }

  /**
   * Vanilla LivingEntity.knockback: push away from (dx, dz) - the direction
   * of the attacker - halving the current motion, and pop up off the ground.
   */
  knockback(m: Mob, strength: number, dx: number, dz: number): void {
    if (m.man?.still) return;
    strength *= 1 - m.steady;
    if (strength <= 0) return;
    let len = Math.hypot(dx, dz);
    if (len < 1e-5) { dx = this.rand() - this.rand(); dz = this.rand() - this.rand(); len = Math.hypot(dx, dz) || 1; }
    const nx = dx / len * strength, nz = dz / len * strength;
    m.vx = m.vx / 2 - nx;
    m.vz = m.vz / 2 - nz;
    const full = m.stuffing;
    if (full) m.vy = Math.max(0, m.vy) / 2 + full.lift * (1 - m.steady);
    else if (m.onGround) m.vy = Math.min(0.4, m.vy / 2 + strength);
  }

  /** It is over with it, whatever it wears (vanilla Entity.kill); a boat or a cart is gone, and what was in it lies there. */
  kill(m: Mob): void {
    if (!m.alive) return;
    if (m.dragon) { hurtDragon(m, this, m.health, { cause: 'generic' }); return; }
    if (m.prop) { strikeProp(this, m, 1, { cause: 'outOfWorld' }); return; }
    if (m.lifeless) { for (const s of m.hold?.items.splice(0) ?? []) if (s) this.host.spawnItem(m.x, m.y, m.z, s); if (m.hold) m.hold.removed = true; this.remove(m); return; }
    m.health = 0;
    this.event(m, 'hurt');
    this.die(m, { cause: 'generic' });
  }
  /** Does this kind stay where there are no monsters? */
  staysOnPeaceful(type: MobType): boolean { return PEACEABLE.has(type); }

  /** A totem of undying in either hand saves whoever holds it, not only players (vanilla LivingEntity.checkTotemDeathProtection). */
  private spared(m: Mob, src: MobDamage): boolean {
    if (src.cause === 'outOfWorld') return false;
    const main = m.equipment.mainhand?.item === TOTEM;
    if (!main && m.offhand?.item !== TOTEM) return false;
    if (main) m.setEquip('mainhand', null); else m.setOffhand(null);
    m.health = 1;
    for (const id of [...m.effects.keys()]) m.removeEffect(id);
    this.addEffect(m, 'regeneration', 900, 1); this.addEffect(m, 'absorption', 100, 1); this.addEffect(m, 'fire_resistance', 800, 0);
    this.event(m, 'totem');
    return true;
  }

  private die(m: Mob, src: MobDamage): void {
    if (m.type === 'villager') {
      // vanilla Zombie.killedEntity: half the villagers they kill on Normal, and all on Hard, rise again as their own kind.
      const d = this.host.difficulty();
      if (src.mob?.def.family === 'zombie' && (d === 'hard' || (d === 'normal' && this.rand() < 0.5))) {
        m.setEquip('mainhand', null);
        m.effects.clear();
        const z = this.convert(m, 'zombie_villager');
        z.persistent = z.trader!.xp > 0;
        z.fire = 0;
        return;
      }
      // Whoever saw it does not forget (vanilla Villager.tellWitnessesThatIWasMurdered).
      if (src.player) for (const o of this.mobsNear(m.x, m.y, m.z, 16, 16, 16)) if (o !== m && o.type === 'villager' && this.canSee(o, m.x, m.eyeY, m.z)) think(o.trader!, src.player.id, 'killed', 25);
    }
    m.dead = true;
    m.deathTime = 0;
    if (m.type === 'gorilla') succeed(m, this);
    m.stopNavigation();
    this.ai.get(m.id)?.goals.stopAll();
    const jockey = m.vehicle?.type === 'chicken';
    for (const r of [...m.passengers]) r.dismount();
    if (m.riders.length) this.host.unseat(m);
    m.dismount();
    this.event(m, 'death');
    // (Also where its withering finished what a skull began.)
    const slayer = src.mob ?? (m.lastHurtBy?.startsWith('mob:') ? this.mobs.get(Number(m.lastHurtBy.slice(4))) : undefined);
    if (slayer?.wither && !m.def.thing) this.host.witherRose?.(m.x, m.y, m.z); // vanilla LivingEntity.createWitherRose
    // vanilla Creeper.canDropMobsSkull: one that lightning charged leaves the head of one it kills.
    const bomb = src.cause === 'explosion' ? src.mob?.creeper : undefined, head = HEAD_OF[m.type];
    if (bomb?.charged && !bomb.spent && head) { bomb.spent = true; this.host.spawnItem(m.x, m.y + m.height / 2, m.z, { item: `blockbound:${head}`, count: 1 }); }
    this.unleash(m, true);
    leaveCaravan(m);
    const byPlayer = !!src.player || m.lastHurtByPlayer !== null;
    if (src.player) this.host.killed?.(src.player.id);
    /** What whoever struck the last blow holds: Looting counts for arrows too, and Fire Aspect cooks only what it struck itself. */
    const weapon = src.player ? this.host.heldBy(src.player.id) : src.mob?.equipment.mainhand;
    const killedWith = { jockey, fireball: src.cause === 'fireball', looting: enchantLevel(weapon, 'looting'), cooks: (src.cause === 'player' || src.cause === 'mob') && enchantLevel(weapon, 'fire_aspect') > 0 };
    const eaten = src.mob?.def.wild ? wildKill(src.mob, m, this) : 0;
    if (src.mob?.isAnimal && !src.mob.def.wild && m.def.category !== 'monster') src.mob.eats(0.5);
    if (src.mob?.type === 'axolotl' && isPrey(m.type)) src.mob.huntWait = HUNT_COOLDOWN;
    // vanilla AxolotlAi.onStopAttacking: a player who finishes off what an axolotl fights is healed for it.
    if (src.player) for (const o of this.mobsNear(m.x, m.y, m.z, 20, 20, 20)) if (o.type === 'axolotl' && o.target === `mob:${m.id}`) { this.host.axolotlHelps(src.player.id); break; }
    // Baby animals drop nothing (vanilla: their loot tables give nothing to a baby).
    const leaves = this.rules.get('mob_drops');
    if (leaves && !(m.isAnimal && m.baby)) {
      // A wild hunter eats of the meat of what it killed, and its pride with it, a piece each; what they leave is there for others.
      let bites = byPlayer ? 0 : eaten;
      for (const s of this.loot(m, byPlayer, src.mob, killedWith)) {
        if (getItem(s.item)?.food) { const n = Math.min(bites, s.count); bites -= n; s.count -= n; }
        if (s.count > 0) this.host.spawnItem(m.x, m.y, m.z, s);
      }
    }
    for (const s of this.equipmentDrops(m, byPlayer, killedWith)) this.host.spawnItem(m.x, m.y, m.z, s);
    for (const s of mountDrops(m)) this.host.spawnItem(m.x, m.y, m.z, s);
    for (const s of piglinHoard(m)) this.host.spawnItem(m.x, m.y, m.z, s);
    if (m.type === 'drowned' && m.offhand) { this.host.spawnItem(m.x, m.y, m.z, m.offhand); m.offhand = null; }
    m.halves = m.type === 'sulfur_cube' && !m.baby && !m.carried && src.cause !== 'explosion' && src.cause !== 'outOfWorld';
    if (m.carried && m.type === 'sulfur_cube') { this.host.spawnItem(m.x, m.y, m.z, { item: m.carried, count: 1 }); m.carried = null; }
    if (m.carried) { const block = BLOCKS[blockIdByName(m.carried)]; this.host.spawnItem(m.x, m.y, m.z, { item: block.item ?? block.name, count: 1 }); m.carried = null; }
    const taken = this.host.died?.(m, leaves && !m.baby ? this.xpReward(m) : 0, src.player?.id ?? null);
    if (byPlayer && leaves && !taken) this.host.dropXp(m.x, m.y, m.z, this.xpReward(m));
  }

  /**
   * Experience a kill leaves (vanilla Mob.getBaseExperienceReward): 5 for a
   * monster, a slime's size, 1 to 3 for an animal, nothing for its young,
   * and 1 to 3 more for each thing a monster came equipped with.
   */
  xpReward(m: Mob): number {
    const few = () => 1 + Math.floor(this.rand() * 3);
    if (m.type === 'iron_golem' || m.type === 'snow_golem' || m.type === 'copper_golem' || m.type === 'allay' || m.type === 'creaking' || m.type === 'villager' || m.type === 'wandering_trader' || m.type === 'bat' || m.type === 'tadpole') return 0;
    // The stronger one of the wildlife is, the more it leaves: 4 for a hyena, 28 for an elephant.
    if (m.def.wild) return m.baby ? 0 : 1 + Math.round(m.maxHealth / 6 + m.def.attack / 3);
    if (m.def.category !== 'monster') return m.baby ? 0 : few();
    if (m.type === 'hoglin' && m.baby) return 0;
    let xp = m.def.family === 'slime' ? slimeSize(m.variant) : m.def.xp || (m.baby && m.def.family === 'zombie' ? 12 : 5);
    for (const slot of EQUIP_SLOTS) if (m.equipment[slot] && m.dropChances[slot] <= 1) xp += few();
    return xp;
  }

  dropXp(x: number, y: number, z: number, amount: number): void { this.host.dropXp(x, y, z, amount); }

  /**
   * vanilla Mob.dropCustomDeathLoot: each item drops with its slot's chance
   * when a player had a hand in the kill (always for picked-up items, which
   * have a chance above 1). Items that were not picked up come out worn: a
   * random part of their durability is used up.
   */
  equipmentDrops(m: Mob, byPlayer: boolean, { looting = 0 } = {}): ItemStack[] {
    const out: ItemStack[] = [];
    for (const slot of EQUIP_SLOTS) {
      const st = m.equipment[slot];
      if (!st) continue;
      const chance = m.dropChances[slot];
      const always = chance > 1;
      if (enchantLevel(st, 'vanishing_curse')) continue; // vanilla: a cursed item is never dropped
      if (!always && !(byPlayer && this.rand() < chance + 0.01 * looting)) continue;
      const drop = copyStack(st);
      const max = getItem(st.item)?.maxDamage ?? 0;
      if (!always && max > 0) {
        const a = Math.max(max - 25, 1);
        const used = max - Math.floor(this.rand() * Math.floor(this.rand() * a + 1)) - 1;
        drop.damage = Math.max(0, Math.min(max - 1, used));
      }
      out.push(drop);
    }
    return out;
  }

  /**
   * Worn armor wears with the damage it blocks (vanilla
   * LivingEntity.hurtArmor: a quarter of the damage, at least 1, per piece);
   * a piece that runs out breaks.
   */
  private wearArmor(m: Mob, damage: number): void {
    const wear = Math.max(1, Math.floor(damage / 4));
    for (const slot of ARMOR_EQUIP_SLOTS) this.wearPiece(m, slot, wear);
  }

  /** Wear one worn piece, as far as Unbreaking lets it. */
  wearPiece(m: Mob, slot: EquipSlot, amount: number): void {
    const st = m.equipment[slot], item = st ? getItem(st.item) : undefined;
    if (!st || !item?.armor || item.maxDamage <= 0) return;
    st.damage = (st.damage ?? 0) + wearAfter(st, amount, this.host.rand);
    if (st.damage >= item.maxDamage) m.setEquip(slot, null);
  }

  /** Wolf armor takes the whole blow and a point of wear for each of damage (vanilla Wolf.actuallyHurt). */
  private wearWolfArmor(m: Mob, damage: number): void {
    const st = m.wolfArmor!;
    st.damage = (st.damage ?? 0) + Math.ceil(damage);
    m.extraVersion++;
    if (st.damage >= getItem(st.item)!.maxDamage) { m.setEquip('chest', null); this.event(m, 'itemBreak'); }
  }

  /**
   * Status effects tick down (vanilla LivingEntity.tickEffects): poison
   * deals 1 every 25 ticks (faster at higher levels) but never kills,
   * regeneration heals 1 every 50. Effects with a duration of -1 last
   * forever.
   */
  private tickEffects(m: Mob): void {
    for (const [id, e] of [...m.effects]) {
      if (m.def.undead && UNDEAD_IMMUNE.has(id)) { m.removeEffect(id); continue; }
      const clock = e.duration < 0 ? m.age : e.duration;
      if (effectTicks(id, clock, e.amplifier)) {
        if (id === 'poison' && m.health > 1) this.hurt(m, 1, { cause: 'magic' });
        else if (id === 'wither') { this.hurt(m, 1, { cause: 'wither' }); if (!m.alive) return; }
        else if (id === 'regeneration' && m.health < m.maxHealth) m.health = Math.min(m.maxHealth, m.health + 1);
      }
      const now = passTick(e);
      if (now === 'over') m.removeEffect(id); else if (now === 'back') m.extraVersion++;
    }
  }

  /** What it ate does it good: a point a second, while nothing is hurting it. */
  private mend(m: Mob): void {
    if (m.health >= m.maxHealth) { m.healing = 0; return; }
    if (m.target !== null || (m.lastHurtBy !== null && m.age - m.lastHurtByTime < 60)) return;
    m.health = Math.min(m.maxHealth, m.health + 1);
    if (m.healing > 0) m.healing--;
    if (m.def.tameable || m.steed) m.extraVersion++;
  }

  /** Give a mob an effect it can take (undead ignore poison and regeneration). */
  addEffect(m: Mob, id: EffectId, duration: number, amplifier = 0): boolean {
    if (!m.alive || m.lifeless || m.dragon || (m.def.undead && UNDEAD_IMMUNE.has(id)) || m.wither || (id === 'wither' && m.type === 'wither_skeleton') || (id === 'weakness' && m.type === 'parched')
      || (id === 'infested' && m.type === 'silverfish') || (id === 'oozing' && m.type === 'slime')) return false; // vanilla #immune_to_infested, #immune_to_oozing
    return m.addEffect(id, duration, amplifier);
  }

  /** Vanilla entity loot tables; meat comes out cooked when the mob died burning. */
  loot(m: Mob, byPlayer: boolean, killer?: Mob, { looting = 0, cooks = false, fireball = false, jockey = false } = {}): ItemStack[] {
    const r = () => this.rand();
    const upTo = (n: number) => Math.floor(r() * (n + 1));
    const between = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
    const cook = (raw: string) => (m.fire > 0 || cooks ? `blockbound:cooked_${raw}` : `blockbound:${raw}`);
    const out: ItemStack[] = [];
    /** The great animals' own meat. */
    const meat = () => { const w = WILD_MEAT[m.type as MeatAnimal]; add(cook(`${m.type}_meat`), between(w.drops[0], w.drops[1])); };
    // Looting adds up to its level to most things (vanilla enchanted_count_increase), `plain` ones aside.
    const plain = (item: string, count: number) => { if (count > 0) out.push({ item, count }); };
    const add = (item: string, count: number) => plain(item, count + (looting ? Math.round(r() * looting) : 0));
    /** A rare find of a player's kill: `p`, or with Looting `q` and `per` more for each level past the first. */
    const rare = (p: number, q: number, per: number) => byPlayer && r() < (looting ? q + per * (looting - 1) : p);
    switch (m.type) {
      case 'pig': add(cook('porkchop'), between(1, 3)); break;
      case 'cow': add('blockbound:leather', upTo(2)); add(cook('beef'), between(1, 3)); break;
      case 'sheep':
        if (!m.sheared) plain(`blockbound:${m.colour}_wool`, 1);
        add(cook('mutton'), between(1, 2));
        break;
      case 'rabbit':
        // vanilla rabbit loot: hide 0-1, one rabbit, and a foot in 10% of player kills.
        add('blockbound:rabbit_hide', upTo(1));
        add(cook('rabbit'), 1);
        if (rare(0.1, 0.13, 0.03)) plain('blockbound:rabbit_foot', 1);
        break;
      case 'cat': plain('blockbound:string', upTo(2)); break;
      case 'horse': case 'donkey': case 'mule': case 'llama': case 'trader_llama': add('blockbound:leather', upTo(2)); break;
      case 'skeleton_horse': add('blockbound:bone', upTo(2)); break;
      // vanilla: a shell from one in twenty, looting helps; rotten flesh from the dead ones, both only for a player.
      case 'nautilus': if (rare(0.05, 0.06, 0.01)) plain('blockbound:nautilus_shell', 1); break;
      case 'zombie_nautilus': if (byPlayer) add('blockbound:rotten_flesh', upTo(3)); break;
      case 'zombie_horse': case 'camel_husk': add('blockbound:rotten_flesh', between(2, 3)); break;
      case 'panda': plain('blockbound:bamboo', 1); break;
      // vanilla polar bear loot: cod three times in four, else salmon, up to 2. (Goats drop nothing in Java Edition.)
      case 'polar_bear': add(cook(r() < 0.75 ? 'cod' : 'salmon'), upTo(2)); break;
      // Wildlife: hides and meat, by size; bones of the hunters.
      case 'lion': case 'tiger': add('blockbound:leather', between(1, 2)); add('blockbound:bone', upTo(2)); meat(); break;
      case 'snow_leopard': add('blockbound:leather', between(1, 2)); add('blockbound:bone', upTo(1)); break;
      case 'elephant_seal': add('blockbound:leather', between(2, 4)); add('blockbound:bone', between(1, 2)); add(cook(r() < 0.5 ? 'salmon' : 'cod'), upTo(2)); meat(); break;
      case 'leopard': case 'cheetah': add('blockbound:leather', upTo(1)); add('blockbound:bone', upTo(1)); break;
      case 'hyena': add('blockbound:bone', upTo(1)); break;
      case 'bear': add('blockbound:leather', between(1, 2)); add('blockbound:bone', upTo(2)); add(cook(r() < 0.5 ? 'salmon' : 'cod'), upTo(1)); meat(); break;
      case 'elephant': add('blockbound:leather', between(4, 8)); add('blockbound:bone', between(2, 4)); meat(); break;
      case 'giraffe': add('blockbound:leather', between(1, 3)); add('blockbound:bone', upTo(2)); meat(); break;
      case 'gorilla': add('blockbound:bone', upTo(2)); if (r() < 0.5) add('blockbound:bamboo', between(1, 2)); break;
      case 'bison': add('blockbound:leather', between(1, 3)); meat(); break;
      case 'crocodile': add('blockbound:leather', between(2, 3)); add('blockbound:bone', upTo(2)); meat(); break;
      case 'shark': meat(); add(cook(r() < 0.5 ? 'salmon' : 'cod'), upTo(1)); break;
      case 'rhino': add('blockbound:leather', between(3, 5)); add('blockbound:bone', between(1, 3)); meat(); break;
      case 'jaguar': add('blockbound:leather', between(1, 2)); add('blockbound:bone', upTo(2)); meat(); break;
      case 'anaconda': add('blockbound:leather', between(1, 3)); add('blockbound:bone', upTo(1)); meat(); break;
      case 'orca': add('blockbound:bone', between(1, 3)); add(cook(r() < 0.5 ? 'salmon' : 'cod'), upTo(3)); meat(); break;
      case 'eagle': add('blockbound:feather', between(2, 4)); add('blockbound:bone', upTo(1)); break;
      case 'blue_whale': add('blockbound:bone', between(8, 14)); meat(); break;
      case 'hippo': add('blockbound:leather', between(2, 4)); add('blockbound:bone', upTo(2)); meat(); break;
      case 'parrot': add('blockbound:feather', between(1, 2)); break;
      // vanilla fish loot: the fish itself, and bone meal 1 time in 20.
      case 'cod': case 'salmon': plain(cook(m.type), 1); if (r() < 0.05) plain('blockbound:bone_meal', 1); break;
      case 'tropical_fish': case 'pufferfish': plain(`blockbound:${m.type}`, 1); if (r() < 0.05) plain('blockbound:bone_meal', 1); break;
      case 'turtle': add('blockbound:seagrass', upTo(2)); break;
      case 'squid': add('blockbound:ink_sac', between(1, 3)); break;
      case 'glow_squid': add('blockbound:glow_ink_sac', between(1, 3)); break;
      case 'dolphin': add(cook('cod'), upTo(1)); break;
      case 'chicken': add('blockbound:feather', upTo(2)); add(cook('chicken'), 1); break;
      case 'zombie': case 'husk': case 'zombie_villager':
        add('blockbound:rotten_flesh', upTo(2));
        // vanilla zombie loot: a rare drop for a player kill, 2.5%: an iron ingot, a carrot or a potato.
        if (rare(0.025, 0.035, 0.01)) plain(['blockbound:iron_ingot', 'blockbound:carrot', m.fire > 0 || cooks ? 'blockbound:baked_potato' : 'blockbound:potato'][Math.floor(r() * 3)], 1);
        // A baby on a chicken had the disc about its chicken.
        if (byPlayer && m.type === 'zombie' && m.baby && jockey) plain('blockbound:music_disc_lava_chicken', 1);
        break;
      case 'drowned':
        // vanilla drowned loot: rotten flesh, and 11% a copper ingot for a player kill.
        add('blockbound:rotten_flesh', upTo(2));
        if (rare(0.11, 0.13, 0.02)) plain('blockbound:copper_ingot', 1);
        break;
      case 'spider': case 'cave_spider':
        add('blockbound:string', upTo(2));
        if (byPlayer) add('blockbound:spider_eye', Math.max(0, between(-1, 1)));
        break;
      case 'slime':
        // vanilla slime loot: only the smallest leave slimeballs, and always one inside a frog.
        if (slimeSize(m.variant) === 1) { if (killer?.type === 'frog') plain('blockbound:slime_ball', 1); else add('blockbound:slime_ball', upTo(2)); }
        break;
      case 'witch': {
        // vanilla witch loot: one to three handfuls of her stock, and redstone.
        const stock = ['glowstone_dust', 'sugar', 'spider_eye', 'glass_bottle', 'gunpowder', 'stick', 'stick'];
        for (let i = between(1, 3); i > 0; i--) add(`blockbound:${stock[Math.floor(r() * stock.length)]}`, upTo(2));
        add('blockbound:redstone', between(4, 8));
        break;
      }
      // The newest entity loot tables of the Nether's mobs.
      case 'ghast': add('blockbound:ghast_tear', upTo(1)); add('blockbound:gunpowder', upTo(2)); if (fireball && byPlayer) plain('blockbound:music_disc_tears', 1); break;
      case 'blaze': if (byPlayer) add('blockbound:blaze_rod', upTo(1)); break;
      case 'wither_skeleton':
        add('blockbound:coal', between(-1, 1)); add('blockbound:bone', upTo(2));
        if (rare(0.025, 0.035, 0.01)) plain('blockbound:wither_skeleton_skull', 1);
        break;
      // (vanilla: the smallest leave a froglight, of the frog's own kind, when a frog eats them.)
      case 'magma_cube': if (slimeSize(m.variant) === 1 && killer?.type === 'frog') plain(`blockbound:${({ warm: 'pearlescent', cold: 'verdant' } as Record<string, string>)[killer.variant] ?? 'ochre'}_froglight`, 1); else if (slimeSize(m.variant) > 1) add('blockbound:magma_cream', between(-2, 1)); break;
      case 'zombified_piglin':
        add('blockbound:rotten_flesh', upTo(1)); add('blockbound:gold_nugget', upTo(1));
        if (rare(0.025, 0.035, 0.01)) plain('blockbound:gold_ingot', 1);
        break;
      case 'hoglin': add(cook('porkchop'), between(2, 4)); add('blockbound:leather', upTo(1)); break;
      case 'zoglin': add('blockbound:rotten_flesh', between(1, 3)); break;
      case 'strider': add('blockbound:string', between(2, 5)); break;
      case 'phantom': if (byPlayer) add('blockbound:phantom_membrane', upTo(1)); break;
      case 'enderman': add('blockbound:ender_pearl', upTo(1)); break;
      // The folk of the structures (vanilla's newest entity loot tables).
      case 'iron_golem': plain('blockbound:poppy', upTo(2)); plain('blockbound:iron_ingot', between(3, 5)); break;
      case 'pillager': add('blockbound:arrow', upTo(2)); if (isCaptain(m)) out.push({ item: 'blockbound:ominous_bottle', count: 1, data: Math.floor(r() * 5) }); break;
      case 'vindicator': if (byPlayer) add('blockbound:emerald', upTo(1)); break;
      case 'evoker': plain('blockbound:totem_of_undying', 1); if (byPlayer) add('blockbound:emerald', upTo(1)); break;
      case 'guardian': case 'elder_guardian': {
        add('blockbound:prismarine_shard', upTo(2));
        // Of five in hand, two fish, two crystals, or nothing.
        const k = Math.floor(r() * 5);
        if (k < 2) add(cook('cod'), 1); else if (k < 4) add('blockbound:prismarine_crystals', 1);
        if (m.type === 'elder_guardian') { if (byPlayer) plain('blockbound:wet_sponge', 1); if (r() < 0.2) plain('blockbound:tide_armor_trim_smithing_template', 1); }
        if (rare(0.025, 0.035, 0.01)) plain(cook(['cod', 'salmon', 'tropical_fish', 'pufferfish'][Math.floor(r() * 4)]), 1);
        break;
      }
      case 'warden': plain('blockbound:sculk_catalyst', 1); break;
      case 'wither': plain('blockbound:nether_star', 1); break;
      case 'shulker': if (r() < 0.5 + 0.0625 * looting) plain('blockbound:shulker_shell', 1); break;
      case 'breeze': if (byPlayer) add('blockbound:breeze_rod', between(1, 2)); break;
      case 'skeleton': case 'stray': case 'bogged': case 'parched': add('blockbound:arrow', upTo(2)); add('blockbound:bone', upTo(2));
        // (The dipped arrows they shoot: one, half the time, a little oftener with looting.)
        if (byPlayer && m.type !== 'skeleton') add(arrowItem(m.type === 'stray' ? 'slowness' : m.type === 'bogged' ? 'poison' : 'weakness'), Math.min(1, upTo(1)));
        break;
      case 'creeper':
        add('blockbound:gunpowder', upTo(2));
        // Shot down by a skeleton, it leaves a disc (vanilla #creeper_drop_music_discs).
        if (killer?.def.family === 'skeleton') plain(`blockbound:music_disc_${CREEPER_DISCS[Math.floor(r() * CREEPER_DISCS.length)]}`, 1);
        break;
      case 'mooshroom': add('blockbound:leather', upTo(2)); add(cook('beef'), between(1, 3)); break;
      case 'frostbite': add('blockbound:rotten_flesh', upTo(2)); add('blockbound:ice_ball', upTo(3)); break;
      case 'snow_golem': plain('blockbound:snowball', upTo(15)); break;
      case 'ravager': plain('blockbound:saddle', 1); break;
      case 'copper_golem': add('blockbound:copper_ingot', between(1, 3)); break;
    }
    return out;
  }

  /**
   * Animals age and love (vanilla AgeableMob.aiStep and Animal.aiStep): a
   * baby counts up to 0 and grows up, a parent counts its cooldown down to
   * 0; love mode wears off, sending a heart every half second.
   */
  private tickAnimal(m: Mob): void {
    if (m.growAge < 0) { m.setGrowAge(m.growAge + 1); if (!m.baby) this.grownUp(m); }
    else if (m.growAge > 0) m.growAge--;
    if (m.growAge !== 0) m.inLove = 0;
    if (m.inLove > 0) {
      m.inLove--;
      if (m.inLove % 10 === 0) this.event(m, 'heart');
    }
    if (m.inLove <= 0) m.loveCause = null;
  }

  /**
   * Feed an animal its breeding food (vanilla Animal.mobInteract): a grown
   * animal off cooldown falls in love; a baby grows up a tenth of the time it
   * has left. False when it takes nothing (in love already, or on cooldown).
   */
  feed(m: Mob, playerId: string | null): boolean {
    if (m.type === 'tadpole') {
      // vanilla Tadpole.feed: a tenth of the time it has left.
      if (!m.alive) return false;
      m.tadAge += Math.floor(Math.floor(Math.max(0, TADPOLE_TICKS - m.tadAge) / 20) * 0.1) * 20;
      this.event(m, 'grow');
      return true;
    }
    if (m.type === 'dolphin' && !m.baby) {
      // vanilla Dolphin.mobInteract: it takes a fish gladly. (There is no treasure to lead anyone to yet.)
      if (!m.alive) return false;
      this.event(m, 'fed'); this.event(m, 'grow');
      return true;
    }
    if (m.def.wild) {
      // One that is after a player takes nothing from anyone; any other is calmer for it.
      if (!m.alive || (m.target !== null && !m.target.startsWith('mob:'))) return false;
      soothe(m);
    }
    if (!m.isAnimal || !m.alive || m.roll !== 'idle') return false; // vanilla: a curled-up armadillo takes nothing
    const hurt = m.health < m.maxHealth && m.healing <= 0;
    m.eats(0.4);
    if (m.growAge === 0 && m.inLove <= 0) {
      m.inLove = LOVE_TICKS;
      m.loveCause = playerId;
      this.event(m, 'love'); this.event(m, 'fed');
      return true;
    }
    if (m.baby) {
      // vanilla AgeableMob.ageUp(getSpeedUpSecondsWhenFeeding(-age), true)
      this.growBy(m, Math.floor(Math.floor(-m.growAge / 20) * 0.1));
      this.event(m, 'fed');
      return true;
    }
    // Not in the mood, but with wounds to mend.
    if (hurt) this.event(m, 'fed');
    return hurt;
  }

  /** vanilla Turtle.ageBoundaryReached: it sheds a scute when it is grown. */
  private grownUp(m: Mob): void {
    if (m.type === 'turtle') this.host.spawnItem(m.x, m.y, m.z, { item: 'blockbound:turtle_scute', count: 1 });
    if (m.def.wild) comeOfAge(m, this);
  }

  /** Food brings a baby closer to growing up (vanilla AgeableMob.ageUp). */
  private growBy(m: Mob, seconds: number): void {
    const before = m.growAge;
    const age = Math.min(0, before + seconds * 20);
    m.forcedAge += age - before;
    m.setGrowAge(age);
    if (before < 0 && age === 0) this.grownUp(m);
    // Grown up by feeding: the forced growth becomes its breeding cooldown (vanilla quirk).
    if (m.growAge === 0) { m.setGrowAge(m.forcedAge); m.forcedAge = 0; }
    this.event(m, 'grow');
  }

  /** A player uses an item, or a bare hand, on a mount nobody rides (vanilla AbstractHorse.mobInteract). */
  interactMount(m: Mob, playerId: string, item: string | null, sneaking = false): 'used' | 'done' | 'ride' | false {
    if (m.type === 'happy_ghast') {
      const did = useOnHappyGhast(m, item, sneaking, () => this.growBy(m, Math.floor(Math.floor(-m.growAge / 20) * 0.1)));
      if (did === 'used') { if (m.baby) this.event(m, 'fed'); else this.sound(m, 'entity.happy_ghast.equip'); }
      return did;
    }
    if (m.def.family === 'nautilus') {
      const wore = m.steed!.body, did = useOnNautilus(m, item, playerId, this);
      if (did === 'used' && item === 'blockbound:saddle') this.sound(m, 'item.saddle.equip', 0.5); else if (did === 'used' && wore !== m.steed!.body) this.sound(m, 'item.armor.equip_nautilus');
      return did || (!!item && m.type === 'nautilus' && m.def.food.includes(item) && (m.baby || m.tame) && this.feed(m, playerId) ? 'used' : false);
    }
    if (LED_BY[m.type]) {
      // vanilla Strider and Pig.mobInteract: fed like any animal, saddled when grown, and then sat on.
      if (!m.alive) return false;
      if (item && m.def.food.includes(item)) return this.feed(m, playerId) ? 'used' : false;
      if (item === 'blockbound:saddle' && !m.baby && !m.steed!.saddle) { m.steed!.saddle = { item, count: 1 }; m.steed!.version++; m.extraVersion++; this.sound(m, m.type === 'pig' ? 'entity.pig.saddle' : 'entity.strider.saddle', 0.5); return 'used'; }
      return m.steed!.saddle && !m.isVehicle && !sneaking ? 'ride' : false;
    }
    if (!m.alive || m.passengers.length || m.riders.length >= (m.def.mount?.seats ?? 0)) return false;
    if (item && m.def.food.includes(item)) {
      const ate = feedMount(m, item, playerId, this, (b, s) => this.growBy(b, s), (b, id) => { b.inLove = LOVE_TICKS; b.loveCause = id; this.event(b, 'love'); });
      return ate ? 'used' : false;
    }
    const did = useOnMount(m, item);
    if (did === 'used') {
      const llama = familyOf(m.type) === 'llama';
      if (item === 'blockbound:saddle') this.sound(m, 'item.saddle.equip', 0.5);
      else if (item === 'blockbound:chest') this.sound(m, llama ? 'entity.llama.chest' : 'entity.donkey.chest', 1, 0.9 + Math.random() * 0.2);
      else this.sound(m, llama ? 'entity.llama.swag' : 'entity.horse.armor', 0.5);
    } else if (did === 'done' && m.standing) this.sound(m, `entity.${m.type === 'donkey' || m.type === 'mule' ? m.type : 'horse'}.angry`, 0.8);
    return did;
  }

  /** Shears take a mount's saddle or armor off; false when it wears none. */
  shearMount(m: Mob): boolean {
    const st = m.alive ? shearGear(m) : null;
    if (!st) return false;
    this.host.spawnItem(m.x, m.y + m.height * 0.75, m.z, st);
    this.event(m, 'shear');
    if (m.type === 'happy_ghast') this.sound(m, 'entity.happy_ghast.unequip');
    return true;
  }

  unseat(m: Mob): void { this.host.unseat(m); }

  private get leashWorld(): LeashWorld { return { world: this.world, mobs: this.mobs, holderPlayer: (id) => this.host.holderPlayer(id) }; }

  /** Put a mob on a lead, or hand the end it hangs on to someone else. */
  leash(m: Mob, holder: string): void {
    m.leash = { holder, lost: 0 };
    m.leashMob = holder.startsWith('mob:') ? this.mobs.get(Number(holder.slice(4))) ?? null : null;
    leaveCaravan(m);
    if (m.vehicle) m.dismount();
    m.extraVersion++;
  }

  /** Take its lead off, and drop it unless it was free. */
  unleash(m: Mob, drop: boolean): void {
    if (!m.leash) return;
    m.leash = m.leashMob = null;
    m.extraVersion++;
    if (drop) this.host.spawnItem(m.x, m.y + m.height * 0.5, m.z, { item: 'blockbound:lead', count: 1 });
  }

  /** The mobs whose leads end at `holder`, within `range` of a place if one is given. */
  leashedTo(holder: string, near?: { x: number; y: number; z: number }, range = 16): Mob[] {
    const out: Mob[] = [];
    for (const m of this.mobs.values()) {
      if (m.leash?.holder === holder && m.alive && (!near || (Math.abs(m.x - near.x) <= range && Math.abs(m.y - near.y) <= range && Math.abs(m.z - near.z) <= range))) out.push(m);
    }
    return out;
  }

  /** Lightning in a thunderstorm left a skeleton horse that nobody has ridden (vanilla ServerLevel.tickThunder). */
  setTrap(x: number, y: number, z: number): Mob {
    const m = this.spawn('skeleton_horse', x, y, z, this.rand() * Math.PI * 2);
    m.trap = true;
    m.setGrowAge(0);
    return m;
  }

  /**
   * vanilla SkeletonTrapGoal.tick: a flash, and four horsemen: skeletons in
   * iron helmets with bows. The horses are tame, and anyone's once their riders fall.
   */
  springTrap(m: Mob): void {
    this.host.flash(m.x, m.y, m.z);
    for (let i = 0; i < 4; i++) {
      const h = i === 0 ? m : this.spawn('skeleton_horse', m.x, m.y, m.z, m.yaw);
      h.trap = false;
      h.owner = 'nobody';
      h.persistent = true;
      h.invulnerable = 60;
      h.extraVersion++;
      if (i > 0) { const push = () => (this.rand() - this.rand()) * 1.1485; h.vx += push(); h.vz += push(); }
      const s = this.finalizeEnv.spawnFinalized('skeleton', h.x, h.y, h.z, h.yaw, 'jockey');
      s.persistent = true;
      s.invulnerable = 60;
      if (!s.equipment.head) s.setEquip('head', { item: 'blockbound:iron_helmet', count: 1 });
      s.mount(h);
    }
  }

  /** Stop what it was doing: a rider has taken over. */
  takeReins(m: Mob): void {
    this.ai.get(m.id)?.goals.stopAll();
    m.stopNavigation();
  }

  /** Two animals in love that may breed (vanilla Animal.canMate). */
  canMate(a: Mob, b: Mob): boolean {
    if (a.steed && !LED_BY[a.type]) return horsesMate(a, b);
    // vanilla Wolf.canMate: both tamed, and the partner not sitting.
    if (a.def.tameable && (!a.tame || !b.tame || b.sitting)) return false;
    if (wrongPair(a, b)) return false;
    return a !== b && a.type === b.type && a.alive && b.alive && a.inLove > 0 && b.inLove > 0 && !a.baby && !b.baby;
  }

  /**
   * Two animals have young (vanilla Animal.spawnChildFromBreeding): a baby
   * at the first parent, both parents on a 5-minute cooldown and out of
   * love. A lamb's wool mixes its parents' colours the way two dyes craft,
   * or takes one parent's colour when they do not mix.
   */
  breed(a: Mob, b: Mob): Mob | null {
    if (!this.canMate(a, b)) return null;
    // (Wildlife that paired off by itself earns nobody anything, and rears its young for a good while.)
    const alone = a.def.wild && a.loveCause === null && b.loveCause === null, rest = alone ? REARING_TICKS : BREED_COOLDOWN;
    if (!alone) this.host.dropXp(a.x, a.y, a.z, 1 + Math.floor(this.rand() * 7)); // vanilla finalizeSpawnChildFromBreeding
    if (a.type === 'frog' || a.type === 'turtle') {
      // vanilla Frog.spawnChildFromBreeding: no young yet, one of them carries spawn.
      a.pregnant = true;
      a.extraVersion++;
      a.setGrowAge(BREED_COOLDOWN); b.setGrowAge(BREED_COOLDOWN);
      a.inLove = b.inLove = 0;
      a.loveCause = b.loveCause = null;
      this.event(a, 'love');
      return null;
    }
    if (a.type === 'sniffer') {
      // vanilla Sniffer.spawnChildFromBreeding: an egg, which has to be put down and left alone.
      this.host.spawnItem(...this.nosed(a), { item: 'blockbound:sniffer_egg', count: 1 }, [0, 0.1, 0], 10);
      this.sound(a, 'block.sniffer_egg.plop', 1, 0.9 + Math.random() * 0.2);
      a.setGrowAge(BREED_COOLDOWN); b.setGrowAge(BREED_COOLDOWN);
      a.inLove = b.inLove = 0;
      a.loveCause = b.loveCause = null;
      this.event(a, 'love');
      return null;
    }
    const child = this.offspring(a, b);
    if (a.def.wild) for (let n = litter(a.type, () => this.rand()); n > 1; n--) this.offspring(a, b);
    if (a.type === 'fox') { clearFoxStates(a); clearFoxStates(b); }
    a.setGrowAge(rest); b.setGrowAge(rest);
    a.inLove = b.inLove = 0;
    a.loveCause = b.loveCause = null;
    this.event(a, 'love');
    return child;
  }

  private nosed(m: Mob): [number, number, number] { return [m.x, m.y + m.height / 2, m.z]; }
  /** A baby of `a`'s kind at `a` (sheep colour from both parents). */
  private offspring(a: Mob, b: Mob): Mob {
    // A horse and a donkey have a mule (vanilla Horse and Donkey getBreedOffspring).
    const child = this.spawn(a.type !== b.type ? 'mule' : a.type, a.x, a.y, a.z, a.yaw);
    child.setGrowAge(bornAt(child.type));
    if (child.steed) inheritHorse(child, a, b, () => this.rand());
    if (a.def.wild) { child.variant = wildYoungOf(a, b, () => this.rand()); bond(child, a, b); }
    // vanilla Goat.getBreedOffspring: it takes after one parent, or screams anyway 1 time in 50.
    if (a.type === 'goat' && screaming(this.rand() < 0.5 ? a : b)) child.variant = 'screaming';
    if (a.type === 'panda') inheritGenes(child, a, b, () => this.rand());
    // vanilla Axolotl.getBreedOffspring: blue 1 time in 1200, else as one of its parents.
    if (a.type === 'axolotl') child.variant = this.rand() < 1 / 1200 ? 'blue' : this.rand() < 0.5 ? a.variant : b.variant;
    // vanilla MushroomCow.getOffspringVariant: two of one colour have a calf of the other 1 time in 1024.
    if (a.type === 'mooshroom') child.variant = a.variant === b.variant && Math.floor(this.rand() * 1024) === 0 ? (a.variant === 'brown' ? 'red' : 'brown') : this.rand() < 0.5 ? a.variant : b.variant;
    if (FARM_ANIMALS.has(a.type)) child.variant = this.rand() < 0.5 ? a.variant : b.variant; // vanilla Pig, Cow and Chicken getBreedOffspring
    if (a.type === 'turtle') child.home = a.home && { ...a.home };
    if (a.type === 'sheep') child.colour = mixedColour(a.colour, b.colour, () => this.rand());
    // vanilla Rabbit.getBreedOffspring: one parent's coat, but 1 in 20 has the biome's own.
    if (a.type === 'rabbit' && Math.floor(this.rand() * 20) !== 0) child.variant = this.rand() < 0.5 ? a.variant : b.variant;
    if (a.type === 'fox') {
      // vanilla Fox.getBreedOffspring and FoxBreedGoal: one parent's kind, and it trusts whoever fed them.
      child.variant = this.rand() < 0.5 ? a.variant : b.variant;
      for (const id of [a.loveCause, b.loveCause]) if (id && !child.trusted.includes(id)) child.trusted.push(id);
    }
    if (a.def.tameable) {
      // vanilla Wolf and Cat getBreedOffspring: one parent's coat; a pet's pup belongs to the same owner, its collar mixed from both.
      child.variant = this.rand() < 0.5 ? a.variant : b.variant;
      if (a.owner !== null) {
        child.owner = a.owner;
        child.health = child.maxHealth;
        child.collar = mixedColour(a.collar, b.collar, () => this.rand());
      }
    }
    return child;
  }

  /**
   * A player uses an item (or an empty hand) on a wolf or a cat (vanilla
   * Wolf and Cat mobInteract). A bone (or raw fish for cats) tames a wild,
   * calm one with a 1 in 3 chance. A pet takes its food to heal (a wolf 2
   * health per nutrition point, a cat 1), then as
   * breeding food; its owner can dye its collar, and anything else tells it
   * to sit or stand. 'used' takes one of the item.
   */
  interactPet(m: Mob, playerId: string, item: string | null, damage = 0, held?: ItemStack | null): 'used' | 'done' | 'sheared' | false {
    if (!m.alive || !m.def.tameable) return false;
    if (m.type === 'parrot') return this.interactParrot(m, playerId, item);
    const food = !!item && m.def.food.includes(item);
    if (!m.tame) {
      if (item && m.def.tameItems.includes(item) && !m.angry) {
        if (Math.floor(this.rand() * 3) === 0) this.tame(m, playerId);
        else this.event(m, 'tameFail');
        return 'used';
      }
      return food && this.feed(m, playerId) ? 'used' : false;
    }
    if (food && m.health < m.maxHealth) {
      m.health = Math.min(m.maxHealth, m.health + (m.type === 'wolf' ? 2 : 1) * (getItem(item!)?.food?.nutrition ?? 1));
      m.extraVersion++;
      this.event(m, 'fed');
      return 'used';
    }
    const mine = m.owner === playerId;
    if (mine && item?.endsWith('_dye')) {
      const c = item.slice('blockbound:'.length, -'_dye'.length) as SheepColour;
      if ((SHEEP_WOOL_COLOURS as readonly string[]).includes(c) && c !== m.collar) {
        m.collar = c;
        m.extraVersion++;
        return 'used';
      }
    }
    if (mine && m.type === 'wolf') {
      // vanilla Wolf.mobInteract: put armor on it, cut it off with shears, or mend it with scutes while it sits.
      const worn = m.wolfArmor;
      if (item === 'blockbound:wolf_armor' && !worn && !m.baby) {
        m.setEquip('chest', held ? copyStack(held, 1) : damage > 0 ? { item, count: 1, damage } : { item, count: 1 });
        m.dropChances.chest = 2;
        this.sound(m, 'item.armor.equip_generic');
        return 'used';
      }
      if (item === 'blockbound:shears' && worn) {
        m.setEquip('chest', null);
        this.host.spawnItem(m.x, m.y + 0.5, m.z, { ...worn });
        this.event(m, 'shear');
        return 'sheared';
      }
      if (item === 'blockbound:armadillo_scute' && worn && (worn.damage ?? 0) > 0 && m.orderedToSit) {
        worn.damage = Math.max(0, worn.damage! - 8);
        if (worn.damage === 0) delete worn.damage;
        this.sound(m, 'item.armor.equip_generic', 1, 1.3);
        m.extraVersion++;
        return 'used';
      }
    }
    if (food && this.feed(m, playerId)) return 'used';
    if (item === `blockbound:${m.type}_spawn_egg`) return this.spawnBabyFromEgg(m) ? 'used' : false;
    if (!mine) return false;
    m.orderedToSit = !m.orderedToSit;
    m.jumping = false;
    m.stopNavigation();
    m.target = null;
    return 'done';
  }

  /** vanilla Parrot.mobInteract: seeds tame one time in ten; on the ground its owner tells it to sit or come along. */
  private interactParrot(m: Mob, playerId: string, item: string | null): 'used' | 'done' | false {
    if (item === 'blockbound:cookie') {
      // Chocolate is poison to birds (vanilla Parrot.mobInteract).
      m.addEffect('poison', 900, 0);
      const p = this.player(playerId);
      this.hurt(m, 1e6, { cause: 'player', player: { id: playerId, x: p?.x ?? m.x + 1, z: p?.z ?? m.z } });
      return 'used';
    }
    if (!m.tame) {
      if (!item || !m.def.tameItems.includes(item)) return false;
      if (Math.floor(this.rand() * 10) === 0) { this.tame(m, playerId); m.orderedToSit = false; }
      else this.event(m, 'tameFail');
      return 'used';
    }
    if (m.owner !== playerId || !m.onGround) return false;
    m.orderedToSit = !m.orderedToSit;
    m.stopNavigation();
    return 'done';
  }

  /**
   * vanilla Ocelot.mobInteract: raw fish held out to an ocelot that has come
   * for it, within 3 blocks, wins its trust one time in three.
   */
  interactOcelot(m: Mob, p: { x: number; y: number; z: number }, item: string): boolean {
    if (!m.alive || m.type !== 'ocelot' || m.trusting || !m.tempted || !m.def.food.includes(item)) return false;
    if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2 >= 9) return false;
    if (Math.floor(this.rand() * 3) === 0) { m.trusting = true; m.persistent = true; this.event(m, 'tamed'); }
    else this.event(m, 'tameFail');
    return true;
  }

  /** vanilla Armadillo.customServerAiStep and its scare sensor (every 5 ticks). */
  private tickArmadillo(m: Mob): void {
    if (m.danger > 0) m.danger--;
    if (!m.noAi && (m.age + m.id) % 5 === 0 && scaredBySomething(m, this)) m.danger = DANGER_TICKS;
    if (!m.baby && --m.scuteTime <= 0) {
      this.drop(m, 'blockbound:armadillo_scute');
      this.sound(m, 'entity.armadillo.scute_drop', 1, 0.8 + Math.random() * 0.4);
      m.scuteTime = scutePause(this);
    }
  }

  /**
   * vanilla Panda.mobInteract: rouse one from its back; bamboo buys off an
   * angry one, helps a cub grow, puts a grown one in love, or is eaten.
   */
  interactPanda(m: Mob, playerId: string, item: string | null): 'used' | 'done' | false {
    if (!m.alive || m.scared) return false;
    if (m.lying) { m.lying = false; return 'done'; }
    if (!item || !m.def.food.includes(item)) return false;
    if (m.target !== null) m.gotBamboo = true;
    if (this.feed(m, playerId)) return 'used';
    return giveBamboo(m, this) ? 'used' : false;
  }

  /** Brush a scute off a grown armadillo (vanilla Armadillo.brushOffScute). */
  brush(m: Mob): boolean {
    if (m.type !== 'armadillo' || !m.alive || m.baby) return false;
    this.drop(m, 'blockbound:armadillo_scute');
    return true;
  }

  /** A kid has no horns until it grows up (vanilla Goat.ageBoundaryReached). */
  private tickGoat(m: Mob): void {
    if (m.ramWait > 0) m.ramWait--;
    if (m.jumpWait > 0) m.jumpWait--;
    const horns = m.baby ? 0 : m.wasBaby ? 3 : m.horns;
    if (horns !== m.horns) { m.horns = horns; m.extraVersion++; }
    m.wasBaby = m.baby;
  }

  /** vanilla Cat and Ocelot customServerAiStep: creeping and running show in how it moves. */
  private tickCat(m: Mob): void {
    if (m.target && !this.player(m.target)) m.target = null;
    m.crouching = m.navigating && m.pathSpeed === CREEP;
    m.sprinting = m.navigating && m.pathSpeed === DASH;
  }

  /** Give a mob an owner (vanilla TamableAnimal.tame): full health at its tamed maximum, sitting, hearts. */
  tame(m: Mob, playerId: string): void {
    m.owner = playerId;
    m.stopNavigation();
    if (m.steed) { m.steed.temper = m.def.mount!.temper; m.extraVersion++; this.event(m, 'tamed'); return; } // vanilla AbstractHorse.tameWithName
    m.health = m.maxHealth;
    m.target = null;
    m.lastHurtBy = null;
    m.angerTime = 0; m.angryAt = null;
    m.orderedToSit = true;
    m.extraVersion++;
    this.event(m, 'tamed');
  }

  /**
   * vanilla Wolf.aiStep and NeutralMob.updatePersistentAnger: a new target
   * makes it angry for 20-39 seconds, running down while it is not after a
   * player; when that ends it forgets. Out of the water or rain and standing
   * still, a wet wolf shakes itself dry.
   */
  private tickAnger(m: Mob): void {
    // The rule universal_anger: whoever is nearest will do.
    if (m.angerTime > 0 && m.angryAt && !m.angryAt.startsWith('mob:') && this.rules.get('universal_anger') && (m.age + m.id) % 20 === 0) this.raging(m);
    const t = m.target ? this.player(m.target) : null;
    if (m.target && (!t || !t.attackable)) m.target = null;
    if (!t && m.angryAt?.startsWith('mob:')) { m.angerTime = 0; m.angryAt = null; }
    else if (t && t.id !== m.angryAt) { m.angryAt = t.id; m.angerTime = 400 + Math.floor(this.rand() * 381); }
    if (m.angerTime > 0 && (!t || t.mob) && --m.angerTime === 0) { m.angryAt = null; m.target = null; m.lastHurtBy = null; }
  }
  rage(): boolean { return this.rules.get('universal_anger'); }
  /** Angry at everybody: it goes for the nearest player it sees. */
  raging(m: Mob): void {
    let best = m.followRange ** 2, to: MobPlayer | null = null;
    for (const p of this.host.players()) { const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2; if (d < best && p.attackable && p.id !== m.owner && this.canSee(m, p.x, p.eyeY, p.z)) { best = d; to = p; } }
    if (to && to.id !== m.target) m.target = m.angryAt = to.id;
  }
  /** Whoever they were angry at is dead: that is enough for them (vanilla NeutralMob.playerDied). */
  playerDied(id: string): void {
    if (!this.rules.get('forgive_dead_players')) return;
    for (const m of this.mobs.values()) if (m.angryAt === id) { m.angryAt = null; m.angerTime = 0; if (m.target === id) m.target = null; if (m.lastHurtBy === id) m.lastHurtBy = null; }
  }
  private tickWolf(m: Mob): void {
    this.tickAnger(m);
    const wet = m.inWater || this.host.rainingAt(Math.floor(m.x), Math.floor(m.y + m.height), Math.floor(m.z));
    if (wet) { m.wet = true; m.shakeTime = -1; }
    else if (m.wet && m.shakeTime < 0 && m.onGround && !m.navigating) { m.shakeTime = 0; this.event(m, 'shake'); }
    if (m.shakeTime >= 0 && ++m.shakeTime >= 40) { m.shakeTime = -1; m.wet = false; }
  }

  /** A spawn egg used on an animal of its own kind makes a baby (vanilla Mob.spawnOffspringFromSpawnEgg). */
  spawnBabyFromEgg(m: Mob, playerId: string | null = null): Mob | null {
    if (!hasYoung(m.type) || !m.alive) return null;
    const child = this.offspring(m, m);
    child.yaw = 0;
    if (m.type === 'fox') child.trusted = playerId ? [playerId] : []; // vanilla Fox.onOffspringSpawnedFromEgg
    return child;
  }

  /** Dye a sheep (vanilla DyeItem.interactLivingEntity): only an unsheared sheep of another colour. */
  dye(m: Mob, colour: SheepColour): boolean {
    if (m.type !== 'sheep' || !m.alive || m.sheared || m.colour === colour) return false;
    m.colour = colour;
    m.extraVersion++; // clients get the new colour with the next mobData
    return true;
  }

  /** Cut the mushrooms off a bogged: two, of either kind (vanilla Bogged.shear). */
  shearBogged(m: Mob): boolean {
    if (m.type !== 'bogged' || m.sheared || !m.alive) return false;
    m.sheared = true;
    for (let i = 0; i < 2; i++) this.host.spawnItem(m.x, m.y + m.height, m.z, { item: this.rand() < 0.5 ? 'blockbound:brown_mushroom' : 'blockbound:red_mushroom', count: 1 });
    this.event(m, 'shear');
    return true;
  }

  /** A mooshroom's mushrooms come off and leave a cow; a snow golem loses its pumpkin (vanilla MushroomCow.shear, SnowGolem.shear). */
  shearOther(m: Mob): boolean {
    if (!m.alive) return false;
    if (m.type === 'snow_golem') {
      if (m.sheared) return false;
      m.sheared = true;
      this.host.spawnItem(m.x, m.eyeY, m.z, { item: 'blockbound:carved_pumpkin', count: 1 });
      this.sound(m, 'entity.snow_golem.shear');
      return true;
    }
    if (m.type !== 'mooshroom' || m.baby) return false;
    const brown = m.variant === 'brown', grown = m.growAge;
    this.sound(m, 'entity.mooshroom.shear');
    this.host.puff(m);
    const cow = this.convert(m, 'cow');
    cow.setGrowAge(grown);
    for (let i = 0; i < 5; i++) this.host.spawnItem(m.x, m.y + m.height, m.z, { item: `blockbound:${brown ? 'brown' : 'red'}_mushroom`, count: 1 });
    return true;
  }
  /**
   * A bowl held to a mooshroom fills with stew; a brown one that ate a
   * flower gives a stew with what was in it (vanilla MushroomCow.mobInteract).
   */
  milkStew(m: Mob): ItemStack | null {
    if (m.type !== 'mooshroom' || !m.alive || m.baby) return null;
    const f = m.flower && STEW_FLOWERS[m.flower] ? Object.keys(STEW_FLOWERS).indexOf(m.flower) + 1 : 0;
    this.sound(m, f ? 'entity.mooshroom.suspicious_milk' : 'entity.mooshroom.milk');
    m.flower = null;
    return f ? { item: 'blockbound:suspicious_stew', count: 1, data: f } : { item: 'blockbound:mushroom_stew', count: 1 };
  }
  feedFlower(m: Mob, item: string): boolean {
    if (m.type !== 'mooshroom' || m.variant !== 'brown' || !m.alive || !STEW_FLOWERS[item]) return false;
    if (m.flower) { this.host.puff(m); return false; }
    m.flower = item;
    this.sound(m, 'entity.mooshroom.eat');
    return true;
  }
  /** Flint and steel or a fire charge held to a creeper (vanilla Creeper.mobInteract). */
  lightCreeper(m: Mob): boolean {
    if (lightCube(m)) { this.sound(m, 'entity.tnt.primed'); return true; }
    if (!m.creeper || !m.alive || m.creeper.lit) return false;
    m.creeper.lit = true;
    return true;
  }
  /** Struck by lightning (vanilla thunderHit of each kind); every other body is burned by it. */
  struck(m: Mob): void {
    if (m.type === 'armor_stand' || m.type === 'cushion') strikeProp(this, m, 5, { cause: 'lightning' });
    if (!m.alive || m.def.thing) return;
    if (m.type === 'villager') { m.setEquip('mainhand', null); this.convert(m, 'witch').persistent = true; return; }
    if (m.type === 'pig' && this.host.difficulty() !== 'peaceful') {
      const z = this.convert(m, 'zombified_piglin');
      z.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 });
      z.persistent = true;
      return;
    }
    if (m.type === 'mooshroom') { m.variant = m.variant === 'brown' ? 'red' : 'brown'; m.extraVersion++; this.sound(m, 'entity.mooshroom.convert', 2, 1); return; }
    if (m.creeper) { m.creeper.charged = true; m.extraVersion++; }
    if (m.copper && !m.copper.waxed) { m.copper.age = 0; m.copper.left = agePause(() => this.rand()); m.extraVersion++; } // vanilla: as on copper blocks, the green is struck off
    if (!m.def.fireImmune) setAlight(m, 160);
    this.hurt(m, m.type === 'turtle' ? 1e6 : 5, { cause: 'lightning' });
  }
  /** vanilla Ravager.roar: six points for all but raiders within four blocks, and everybody is thrown off. */
  private ravagerRoars(m: Mob): void {
    const shove = (x: number, z: number) => { const dx = x - m.x, dz = z - m.z, d = Math.max(dx * dx + dz * dz, 0.001); return [dx / d * 4, 0.2, dz / d * 4] as const; };
    for (const o of [...this.mobsNear(m.x, m.y, m.z, 5, 5, 5)]) {
      if (o === m || !o.alive || o.def.thing) continue;
      if (!raids(o.type)) this.hurt(o, 6, { cause: 'mob', mob: m });
      const [x, y, z] = shove(o.x, o.z); o.vx += x; o.vy += y; o.vz += z;
    }
    for (const p of [...this.players()]) {
      if (!p.attackable || Math.abs(p.x - m.x) > 5 || Math.abs(p.z - m.z) > 5 || Math.abs(p.y - m.y) > 5) continue;
      this.host.zap?.(m, p.id, 6);
      this.host.hurl(p.id, ...shove(p.x, p.z));
    }
    this.host.puff(m);
  }
  lob(m: Mob, p: MobPlayer, item: string, speed: number, spread: number): void { this.host.lob?.(m, p, item, speed, spread); }

  /** Shear a sheep (vanilla Sheep.shear): 1-3 wool popping out, and it is bare until it eats grass. */
  shear(m: Mob): boolean {
    if (m.type !== 'sheep' || m.sheared || !m.alive) return false;
    m.sheared = true;
    const n = 1 + Math.floor(this.rand() * 3);
    for (let i = 0; i < n; i++) {
      const r = () => this.rand();
      this.host.spawnItem(m.x, m.y + 1, m.z, { item: `blockbound:${m.colour}_wool`, count: 1 }, [r() * 0.2 - 0.1 + (r() - r()) * 0.1, 0.2 + r() * 0.05, r() * 0.2 - 0.1 + (r() - r()) * 0.1]);
    }
    this.event(m, 'shear');
    return true;
  }

  /** Mobs whose box touches the box given. */
  /** Those a line through the box may meet, whose bodies can be far longer than their own box. */
  *reaching(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Generator<Mob> {
    for (const m of this.mobs.values()) {
      const l = m.def.tail ? Math.max(m.def.nose, m.def.tail) : 0;
      if (m.alive && m.touches(minX - l, minY, minZ - l, maxX + l, maxY, maxZ + l)) yield m;
    }
  }
  *touching(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Generator<Mob> {
    for (const m of this.mobs.values()) if (m.alive && m.touches(minX, minY, minZ, maxX, maxY, maxZ)) yield m;
  }

  /** The backs of happy ghasts, and the decks of boats, that someone at p may be standing on. */
  backsNear(p: { id?: string; x: number; y: number; z: number }): { x: number; z: number; top: number; halfWidth: number }[] {
    const out: { x: number; z: number; top: number; halfWidth: number }[] = [];
    for (const m of this.mobs.values()) if (m.type === 'happy_ghast' && m.alive && !m.baby && Math.abs(p.x - m.x) < 4 && Math.abs(p.z - m.z) < 4 && p.y > m.y + m.height - 1.2 && p.y < m.y + m.height + 5) out.push({ x: m.x, z: m.z, top: m.y + m.height, halfWidth: m.width / 2 });
      else if (m.def.craft && m.alive && !m.riders.includes(p.id ?? '') && Math.abs(p.x - m.x) < 5 && Math.abs(p.z - m.z) < 5 && p.y > m.y + m.def.craft.deck - 1.2 && p.y < m.y + m.def.craft.deck + 5) {
        for (const s of hullSpots(m.def.craft)) out.push({ x: m.x - Math.sin(m.yaw) * s, z: m.z - Math.cos(m.yaw) * s, top: m.y + m.def.craft.deck, halfWidth: m.def.craft.beam / 2 });
      }
    return out;
  }

  // --- Chunks: generation spawns, saving and loading ------------------------

  /**
   * Animals that come with a newly generated chunk (vanilla
   * NaturalSpawner.spawnMobsForChunkGeneration): while a roll of 30%
   * succeeds, a group of 4 of one biome animal spawns on grass in the chunk.
   * Seeded by the chunk, so a chunk regenerated from the seed gets the same
   * animals; the chunk is then kept in storage with them.
   */
  /** Is there room for the body of one with its feet here? */
  roomFor(type: MobType, x: number, y: number, z: number): boolean {
    const { width: w, height: h } = MOBS[type];
    return this.world.isLoadedAt(x, z) && collectCollisions(this.world, { minX: x - w / 2, minY: y, minZ: z - w / 2, maxX: x + w / 2, maxY: y + h, maxZ: z + w / 2 }).length === 0;
  }

  /** One of those a structure comes with. */
  private settleIn(b: { type: string; x: number; y: number; z: number; yaw: number; note?: string; loot?: string }): void {
    if (!(BODY_TYPES as readonly string[]).includes(b.type)) return;
    if ((CART_TYPES as readonly string[]).includes(b.type)) {
      const c = this.spawn(b.type as MobType, b.x, b.y, b.z, b.yaw);
      if (b.loot && c.hold) fillChest(c.hold.items, b.loot, Math.floor(this.rand() * 0x7fffffff));
      return;
    }
    if (MOBS[b.type as MobType].category === 'monster' && this.host.difficulty() === 'peaceful' && !PEACEABLE.has(b.type as MobType)) return;
    const m = this.spawnFinalized(b.type as MobType, b.x, b.y, b.z, b.yaw, 'structure');
    m.persistent = true;
    if (b.note === 'baby') { if (m.isAnimal) m.setGrowAge(bornAt(m.type)); else m.baby = true; }
    if (b.note === 'nitwit' && m.trader) { m.trader.job = 'nitwit'; dress(m); }
    if (b.note === 'captain') m.setEquip('head', { item: 'blockbound:white_banner', count: 1 });
  }

  chunkGenerated(chunk: Chunk): number {
    if (isGround(this.world.dimension.id)) return 0; // nobody but the fighters
    // Those a structure came with stay for good.
    for (const b of chunk.born ?? []) this.settleIn(b);
    if (chunk.born?.length) chunk.dirty = chunk.modified = true;
    chunk.born = null;
    const x0 = chunk.cx * CHUNK_SIZE, z0 = chunk.cz * CHUNK_SIZE;
    const rng = new Random((this.host.seed ^ Math.imul(chunk.cx, 341873128) ^ Math.imul(chunk.cz, 132897987) ^ 0x5eed) | 0);
    const r = () => rng.next();
    const biome = biomeById(chunk.getBiome(8, 8));
    let table = animalsOf(biome.name.slice(11), x0 + 8, z0 + 8, (x, z) => this.biomeAt(x, z));
    const start = this.host.worldSpawn();
    if (table && Math.hypot(x0 + 8 - start.x, z0 + 8 - start.z) < START_PEACE + 12) table = table.filter(([t]) => !risky(t));
    if (!table?.length) return 0;
    const total = table.reduce((a, [, w]) => a + w, 0);
    let spawned = 0;
    // (A chance of p brings p / (1 - p) groups.)
    const more = CREATURE_PROBABILITY / (1 - CREATURE_PROBABILITY) * this.plenty, chance = more / (1 + more);
    // (Where chunk after chunk is good land there is an end to it all the same: each one costs time every tick.)
    let room = 0;
    for (let dz = -CROWD_RADIUS; dz <= CROWD_RADIUS; dz++) for (let dx = -CROWD_RADIUS; dx <= CROWD_RADIUS; dx++) if (this.world.getChunk(chunk.cx + dx, chunk.cz + dz)) room += CROWD;
    for (const m of this.mobs.values()) if (m.def.category === 'creature' && Math.max(Math.abs(m.x - x0 - 8), Math.abs(m.z - z0 - 8)) < (CROWD_RADIUS + 0.5) * CHUNK_SIZE) room--;
    for (let groups = 0; spawned < room && r() < chance && groups < 4; groups++) {
      let inGroup = 0;
      let coat: string | null = null; // one coat for the whole group (vanilla RabbitGroupData, WolfPackData)
      let pick = r() * total;
      let entry = table[0];
      for (const e of table) { if ((pick -= e[1]) < 0) { entry = e; break; } }
      const type = entry[0], size = groupSize(entry, r);
      const def = MOBS[type];
      const born: Mob[] = [];
      let lx = Math.floor(r() * 16), lz = Math.floor(r() * 16);
      const sx = lx, sz = lz;
      for (let i = 0; i < size; i++) {
        for (let tries = 0; tries < 4; tries++) {
          const y = this.groundFor(type, x0 + lx, z0 + lz, def.height);
          if (y !== null) {
            const m = this.spawn(type, x0 + lx + 0.5, y, z0 + lz + 0.5, r() * Math.PI * 2);
            if (type === 'sheep') m.colour = randomSheepColour(r);
            if (type === 'rabbit') m.variant = rabbitVariantFor(this.biomeAt(m.x, m.z) ?? '', r);
            if (type === 'horse') m.variant = randomHorseVariant(r, coat ??= m.variant.split(':')[0]); // one colour, own markings
            else if (type === 'llama') m.variant = coat ??= m.variant;
            else if (type === 'parrot') m.variant = PARROT_VARIANTS[Math.floor(r() * PARROT_VARIANTS.length)]; // each its own
            else if (def.wild) { m.variant = wildVariant(type, inGroup, r); m.health = m.maxHealth; m.huntWait = Math.floor(r() * 6000); }
            else if (m.variant && type !== 'goat' && type !== 'panda') m.variant = coat ??= m.variant;
            // vanilla AgeableMob.finalizeSpawn: after the first of a group, each has a 5% chance to be a baby.
            if (babyInGroup(type, inGroup++, r)) m.setGrowAge(BABY_START_AGE);
            if (def.wild) { born.push(m); settle(born); }
            if (type === 'fox') foxMouth(m, r);
            spawned++;
            break;
          }
          lx += Math.floor(r() * 5) - Math.floor(r() * 5);
          lz += Math.floor(r() * 5) - Math.floor(r() * 5);
          while (lx < 0 || lx >= 16 || lz < 0 || lz >= 16) {
            lx = sx + Math.floor(r() * 5) - Math.floor(r() * 5);
            lz = sz + Math.floor(r() * 5) - Math.floor(r() * 5);
          }
        }
      }
    }
    if (spawned > 0) { chunk.dirty = true; chunk.modified = true; }
    return spawned;
  }

  /** The feet height of an animal standing on the topmost block of a column its kind spawns on, or null. */
  private groundFor(type: MobType, x: number, z: number, height: number): number | null {
    const w = this.world;
    if (type === 'strider') return lavaUnderRoof(w, x, z);
    const top = Math.min(MAX_Y - 2, w.getHeight(x, z) + 1);
    for (let y = top; y > Math.max(w.minY, top - 24); y--) {
      const floor = w.getBlockOr(x, y - 1, z, AIR);
      if (type === 'turtle' && y >= w.seaLevel + 4) continue; // vanilla checkTurtleSpawnRules
      if (!spawnsOn(type, floor) || !biomeAllows(type, floor, this.biomeAt(x, z)) || !wildPlace(type, w, x, y, z, (bx, bz) => this.biomeAt(bx, bz))) continue;
      let free = true;
      for (let k = 0; k < Math.ceil(height); k++) if (!Number.isNaN(COLLISION[w.getBlockOr(x, y + k, z, BEDROCK) * 6])) { free = false; break; }
      return free ? y : null;
    }
    return null;
  }

  /** Restore a mob saved with a chunk. */
  load(s: SavedMob): Mob | null {
    if (!(BODY_TYPES as readonly string[]).includes(s.mob) || ![s.x, s.y, s.z].every(Number.isFinite)) return null;
    const m = new Mob(this.host.allocId(), s.mob, s.x, s.y, s.z);
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    m.vx = num(s.vx, 0); m.vy = num(s.vy, 0); m.vz = num(s.vz, 0);
    m.yaw = num(s.yaw, 0); m.headYaw = m.yaw;
    m.healthBonus = Math.max(1, Math.min(4, num(s.healthBonus, 1)));
    m.followBonus = Math.max(0.5, Math.min(3, num(s.followBonus, 1)));
    m.canBreakDoors = familyOf(m.type) === 'zombie' && m.type !== 'drowned' && s.canBreakDoors === true;
    m.chickenJockey = m.type === 'chicken' && s.chickenJockey === true;
    const stack = (v: unknown): ItemStack | null => {
      const st = v as ItemStack | null, def = st && typeof st === 'object' ? getItem(st.item) : undefined;
      return st && def && st.count > 0 ? sanitize(st) : null;
    };
    if (m.type === 'shulker_bullet') return null;
    this.endow(m);
    m.lefty = s.lefty === true;
    if (m.man) m.man = loadMannequin(s.man);
    if (m.shell && Number.isInteger(s.face)) m.shell.face = Math.max(0, Math.min(5, s.face!));
    if (m.prop) {
      const prop = loadProp(m.type as PropType, s.prop);
      if (!prop) return null;
      m.prop = prop;
      if (prop.at) { const at = hungAt(m.type as PropType, prop); m.x = m.sentX = at.x; m.y = m.sentY = at.y; m.z = m.sentZ = at.z; }
      m.customName = cleanName(s.name) || null;
      m.weightless = s.weightless === true;
      if (m.type === 'armor_stand') {
        m.health = Math.max(1, Math.min(20, num(s.health, 20))); m.fire = Math.max(0, Math.min(1200, num(s.fire, 0)));
        for (const slot of EQUIP_SLOTS) { const st = stack(s.equipment?.[slot]); if (st) m.equipment[slot] = st; }
        m.offhand = stack(s.offhand);
      }
    }
    if (m.def.thing) { m.based = s.based === true; m.loadMarks(s); m.age = Math.max(0, Math.round(num(s.age, 0))); this.add(m); for (const ps of Array.isArray(s.passengers) ? s.passengers.slice(0, 16) : []) this.load({ ...ps, x: m.x, y: m.y, z: m.z })?.mount(m); if (m.type === 'cushion' && Array.isArray(s.riders)) this.host.reseat(m, s.riders.filter((r): r is string => typeof r === 'string').slice(0, 1)); return m; }
    if (m.def.craft || m.def.cart) {
      if (m.def.craft) m.craft = loadCraft(m.type as CraftType, s.craft, stack); else m.cart = loadCart(m.type as CartType, s.cart, stack);
      m.customName = cleanName(s.name) || null;
      m.loadMarks(s);
      m.age = Math.max(0, Math.round(num(s.age, 0)));
      m.portalWait = Math.max(0, Math.min(300, num(s.portalWait, 0)));
      this.add(m);
      if (Array.isArray(s.riders)) this.host.reseat(m, s.riders.filter((r): r is string => typeof r === 'string').slice(0, m.def.mount?.seats ?? 0));
      if (m.type === 'minecart' || m.def.craft?.rows) for (const ps of Array.isArray(s.passengers) ? s.passengers.slice(0, m.def.mount!.seats) : []) this.load({ ...ps, x: m.x, y: m.y, z: m.z })?.mount(m);
      return m;
    }
    if (m.def.mount) {
      m.steed = loadMount(m.type, s.mount, () => this.rand(), stack);
      if (typeof s.owner === 'string' && s.owner) m.owner = s.owner;
      if (m.type === 'horse') m.variant = horseCoat(s.variant).join(':');
      if (m.steed.strength && (LLAMA_COLOURS as readonly string[]).includes(s.variant ?? '')) m.variant = s.variant!;
      if (familyOf(m.type) === 'camel' && s.sitting) { m.sitting = true; m.kneel = 1; m.poseSince = 0; }
      if (m.type === 'skeleton_horse' && s.trap) { m.trap = true; m.trapTime = typeof s.trapTime === 'number' ? s.trapTime : 0; }
    }
    // The owner first: a pet's max health is higher.
    if (m.def.tameable && typeof s.owner === 'string' && s.owner) {
      m.owner = s.owner;
      m.orderedToSit = s.sitting === true;
      if ((SHEEP_WOOL_COLOURS as readonly string[]).includes(s.collar ?? '')) m.collar = s.collar!;
    }
    if (m.type === 'villager' || m.type === 'zombie_villager' || m.type === 'wandering_trader') {
      m.trader = loadTrader(s.trader, () => this.rand(), stack);
      if (m.type !== 'wandering_trader') dress(m);
      if (m.type === 'villager') m.dropChances.mainhand = 0;
    }
    m.leaveIn = m.trader || m.type === 'trader_llama' ? Math.max(0, Math.min(VISIT_TICKS, Math.floor(num(s.leaveIn, 0)))) : 0;
    if (m.type === 'rabbit' && (RABBIT_VARIANTS as readonly string[]).includes(s.variant ?? '')) m.variant = s.variant!;
    if (m.type === 'cat') m.variant = (CAT_VARIANTS as readonly string[]).includes(s.variant ?? '') ? s.variant! : 'tabby';
    if (m.type === 'parrot') m.variant = (PARROT_VARIANTS as readonly string[]).includes(s.variant ?? '') ? s.variant! : 'red_blue';
    if (m.type === 'goat') {
      m.variant = s.variant === 'screaming' ? 'screaming' : 'normal';
      m.horns = Math.max(0, Math.min(3, Math.floor(num(s.horns, 3))));
      m.instrument = Math.max(0, Math.min(3, Math.floor(num(s.instrument, 0))));
      m.ramWait = Math.max(0, Math.min(6000, Math.round(num(s.ramWait, 600))));
      m.jumpWait = Math.max(0, Math.min(1200, Math.round(num(s.jumpWait, 600))));
    }
    if (m.type === 'panda') {
      const gene = (i: number): PandaGene => (PANDA_GENES as readonly unknown[]).includes(s.genes?.[i]) ? s.genes![i] as PandaGene : 'normal';
      m.genes = [gene(0), gene(1)];
      m.variant = personality(m.genes[0], m.genes[1]);
      m.health = Math.min(m.health, m.maxHealth);
      m.canPickUpLoot = true;
    }
    if (FARM_ANIMALS.has(m.type)) m.variant = isFarmVariant(s.variant) ? s.variant : 'temperate';
    if (m.type === 'frog') {
      m.variant = (FROG_VARIANTS as readonly string[]).includes(s.variant ?? '') ? s.variant! : 'temperate';
      m.pregnant = s.pregnant === true;
    }
    if (m.type === 'salmon') m.variant = (SALMON_SIZES as readonly string[]).includes(s.variant ?? '') ? s.variant! : 'medium';
    if (m.type === 'tropical_fish') { const t = tropicalFish(s.variant); m.variant = `${t.pattern}:${t.base}:${t.colour}`; }
    if (m.type === 'axolotl') { m.variant = (AXOLOTL_VARIANTS as readonly string[]).includes(s.variant ?? '') ? s.variant! : 'lucy'; m.air = Math.max(0, Math.min(AXOLOTL_AIR, Math.round(num(s.air, AXOLOTL_AIR)))); }
    if ((m.type === 'guardian' || m.type === 'elder_guardian' || m.type === 'vex') && Array.isArray(s.home) && s.home.length === 3 && s.home.every(Number.isFinite)) m.home = { x: s.home[0], y: s.home[1], z: s.home[2] };
    if (m.type === 'vex') m.lifeLeft = Math.max(0, Math.min(2400, Math.round(num(s.lifeLeft, 0))));
    if (m.type === 'turtle') {
      const h = s.home;
      m.home = Array.isArray(h) && h.length === 3 && h.every(Number.isFinite) ? { x: h[0], y: h[1], z: h[2] } : { x: Math.floor(m.x), y: Math.floor(m.y), z: Math.floor(m.z) };
      m.pregnant = s.pregnant === true;
    }
    if (m.def.family === 'slime') { m.variant = String(slimeSize(s.variant)); m.slime = { dir: m.yaw, want: 0, wait: 10, pause: 10 }; }
    if (m.type === 'bogged' || m.type === 'snow_golem') m.sheared = s.sheared === true;
    if (m.creeper) { m.creeper.charged = s.charged === true; m.creeper.lit = s.lit === true; m.creeper.swell = Math.max(0, Math.min(FUSE - 1, Math.floor(num(s.swell, 0)))); }
    if (m.type === 'mooshroom') { m.variant = s.variant === 'brown' ? 'brown' : 'red'; if (typeof s.flower === 'string' && STEW_FLOWERS[s.flower]) m.flower = s.flower; }
    if (m.wither) { m.wither.charge = Math.max(0, Math.min(CHARGE_TICKS, Math.floor(num(s.charge, 0)))); m.persistent = true; }
    if (m.creaking && Array.isArray(s.home) && s.home.length === 3 && s.home.every(Number.isFinite)) m.creaking.heart = { x: s.home[0], y: s.home[1], z: s.home[2] };
    if (m.copper && s.copper) { const c = s.copper; Object.assign(m.copper, { age: Math.max(0, Math.min(3, Math.floor(num(c.age, 0)))), left: Math.max(1, Math.min(560000, Math.floor(num(c.left, 504000)))), waxed: c.waxed === true, flower: c.flower === true }); }
    if (m.allay) {
      m.allay.liked = typeof s.allay?.liked === 'string' ? s.allay.liked : null;
      m.allay.twin = Math.max(0, Math.min(TWIN_TICKS, Math.floor(num(s.allay?.twin, 0))));
      m.pockets = (Array.isArray(s.pockets) ? s.pockets : []).slice(0, 1).map(stack).filter((q): q is ItemStack => !!q);
    }
    if (m.type === 'bee') m.bee = loadBee(s.bee, () => this.rand());
    if (m.type === 'pufferfish') m.puff = Math.max(0, Math.min(2, Math.floor(num(s.puff, 0))));
    if (m.def.drifts) m.squid = newSquid(() => this.rand());
    if (m.def.dolphin) m.moisture = Math.max(0, Math.min(2400, Math.round(num(s.moisture, 2400))));
    if (m.type === 'tadpole') m.tadAge = Math.max(0, Math.min(TADPOLE_TICKS - 1, Math.round(num(s.tadAge, 0))));
    if (m.type === 'bat') m.sleeping = s.resting === true;
    if (m.type === 'armadillo') m.scuteTime = Math.max(0, Math.min(12000, Math.round(num(s.scuteTime, 6000))));
    if (m.type === 'ocelot') m.trusting = s.trusting === true;
    if (m.type === 'fox') {
      m.variant = (FOX_VARIANTS as readonly string[]).includes(s.variant ?? '') ? s.variant! : 'red';
      m.trusted = (Array.isArray(s.trusted) ? s.trusted : []).filter((t): t is string => typeof t === 'string' && t !== '').slice(0, 2);
    }
    if (m.def.family === 'piglin' || m.type === 'zoglin') m.baby = s.baby === true;
    if (outOfPlace(m)) m.homesick = Math.max(0, Math.min(HOMESICK_TICKS, Math.round(num(s.homesick, 0))));
    if (m.type === 'drowned') m.offhand = stack(s.offhand);
    if (m.type === 'piglin') {
      m.offhand = stack(s.offhand);
      m.admiring = m.offhand ? Math.max(1, Math.min(200, Math.round(num(s.admiring, 1)))) : 0;
      m.noGold = Math.max(0, Math.min(400, Math.round(num(s.noGold, 0))));
      m.pockets = (Array.isArray(s.pockets) ? s.pockets : []).slice(0, 8).map(stack).filter((q): q is ItemStack => !!q);
    }
    if (m.type === 'sulfur_cube') { m.carried = typeof s.carried === 'string' && archetypeOf(s.carried) && getItem(s.carried) ? s.carried : null; m.slime = { dir: m.yaw, want: 0, wait: 10, pause: 10 }; }
    if (m.type === 'enderman' && typeof s.carried === 'string' && blockByName(s.carried)) m.carried = s.carried;
    if (m.def.wild) {
      const kinds = WILD_VARIANTS[m.type];
      if (kinds) m.variant = kinds.includes(s.variant ?? '') ? s.variant! : kinds[1];
      m.huntWait = Math.max(0, Math.min(24000, Math.round(num(s.huntWait, 0))));
      // (Never longer than it would wait now: it was three times that once.)
      m.rivalWait = Math.max(0, Math.min(m.type === 'gorilla' ? 24000 : 1200, Math.round(num(s.rivalWait, rivalPause(m, () => this.rand())))));
      m.outcast = s.outcast === true && m.variant === 'silverback' && m.type === 'gorilla';
      m.calm = Math.max(0, Math.min(1200, Math.round(num(s.calm, 0))));
      m.breath = Math.max(0, Math.min(m.def.stamina, num(s.breath, m.def.stamina)));
      m.winded = m.breath <= 0;
      const mark = (v: unknown): string => (typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v) ? v : '');
      m.tag = mark(s.tag); m.mother = mark(s.mother); m.father = mark(s.father);
      if (s.fleeing && typeof s.fleeing.from === 'string' && !s.fleeing.from.startsWith('mob:')) m.fleeing = { from: s.fleeing.from, ticks: Math.max(1, Math.min(400, Math.round(num(s.fleeing.ticks, 1)))) };
    }
    if (m.type === 'wolf' || m.type === 'polar_bear' || m.def.wild || m.type === 'bee' || m.def.family === 'piglin') {
      if (m.type === 'wolf') m.variant = (WOLF_VARIANTS as readonly string[]).includes(s.variant ?? '') ? s.variant! : 'pale';
      // Mob ids change between sessions, so only anger at a player carries over.
      if (typeof s.angryAt === 'string' && !s.angryAt.startsWith('mob:')) { m.angryAt = s.angryAt; m.angerTime = Math.max(0, Math.min(780, Math.round(num(s.angerTime, 0)))); }
    }
    m.health = Math.max(0.5, Math.min(m.maxHealth, num(s.health, m.maxHealth)));
    m.fire = Math.max(0, Math.round(num(s.fire, 0)));
    m.age = Math.max(0, Math.round(num(s.age, 0)));
    m.air = Math.max(-19, Math.min(m.def.dolphin ? DOLPHIN_AIR : 300, Math.round(num(s.air, 300))));
    m.fallDistance = Math.max(0, num(s.fallDistance, 0));
    m.persistent = STRAYS.has(m.type) ? s.persistent === true : m.type === 'ocelot' ? m.trusting || s.persistent === true : s.persistent !== false || m.def.category === 'creature';
    if (m.type === 'sheep') {
      m.sheared = !!s.sheared;
      m.colour = (SHEEP_WOOL_COLOURS as readonly string[]).includes(s.colour ?? '') ? s.colour! : 'white';
    }
    if (m.def.family === 'nautilus') {
      if (Array.isArray(s.anchor) && s.anchor.length === 3 && s.anchor.every(Number.isFinite)) m.anchor = { x: s.anchor[0], y: s.anchor[1], z: s.anchor[2] };
      m.variant = m.type === 'zombie_nautilus' && s.variant === 'warm' ? 'warm' : '';
    }
    if (m.sniffer) {
      m.sniffer.rest = Math.max(0, Math.min(DIG_REST, Math.round(num(s.sniffer?.rest, 0))));
      m.sniffer.been = (Array.isArray(s.sniffer?.been) ? s.sniffer.been : []).filter((p) => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isInteger(v))).slice(0, PLACES);
    }
    if (m.type === 'chicken') m.eggTime = Math.max(1, Math.round(num(s.eggTime, 6000)));
    if (m.isAnimal) {
      m.setGrowAge(Math.round(Math.max(bornAt(m.type), Math.min(BREED_COOLDOWN, num(s.growAge, 0)))));
      if (m.def.wild) m.health = Math.max(0.5, Math.min(m.maxHealth, num(s.health, m.maxHealth)));
      m.inLove = m.growAge === 0 ? Math.max(0, Math.min(LOVE_TICKS, Math.round(num(s.inLove, 0)))) : 0;
    }
    if (familyOf(m.type) === 'zombie') {
      m.baby = s.baby === true;
      m.reinforce = Math.max(0, Math.min(1, num(s.reinforce, this.rand() * 0.1)));
      m.inWaterTime = Math.max(-1, Math.min(600, Math.round(num(s.inWaterTime, 0))));
      m.conversionTime = Math.max(-1, Math.min(300, Math.round(num(s.conversionTime, -1))));
    }
    if (s.equipment && typeof s.equipment === 'object') {
      for (const slot of EQUIP_SLOTS) {
        const st = s.equipment[slot];
        if (!st || !getItem(st.item) || !(st.count > 0)) continue;
        m.equipment[slot] = sanitize(st);
        const c = s.dropChances?.[slot];
        m.dropChances[slot] = typeof c === 'number' && Number.isFinite(c) ? c : DEFAULT_DROP_CHANCE;
      }
    }
    // Skeletons saved before mobs had equipment carried their bow implicitly.
    if (familyOf(m.type) === 'skeleton' && !s.equipment && m.type !== 'wither_skeleton') m.setEquip('mainhand', { item: 'blockbound:bow', count: 1 });
    else if (familyOf(m.type) === 'skeleton' && !s.equipment?.mainhand) m.setEquip('mainhand', null);
    m.canPickUpLoot = s.canPickUpLoot === true || scavenges(m.type) || !!m.allay;
    m.healing = Math.max(0, Math.min(m.maxHealth, Math.round(num(s.healing, 0))));
    if (typeof s.trial === 'string') m.trial = s.trial.slice(0, 40);
    m.portalWait = Math.max(0, Math.min(300, num(s.portalWait, 0)));
    for (const [id, e] of loadEffects(s.effects)) m.effects.set(id, e);
    m.ambientTime = -Math.floor(this.rand() * m.def.ambientInterval);
    m.loadMarks(s);
    this.add(m);
    for (const ps of Array.isArray(s.passengers) ? s.passengers : []) {
      const r = this.load({ ...ps, x: m.x, y: m.y, z: m.z });
      if (r) r.mount(m);
    }
    m.leash = canLeash(m) ? loadLeash(s.leash) : null;
    m.customName = cleanName(s.name) || null;
    if (m.steed && Array.isArray(s.riders)) this.host.reseat(m, s.riders.filter((r): r is string => typeof r === 'string').slice(0, m.def.mount!.seats));
    return m;
  }
}
