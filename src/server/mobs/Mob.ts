import { propBox, type Prop, type PropBox, type PropType } from '../../mobs/props';
import { mannequinBox, type Mannequin } from '../../mobs/mannequin';
import type { Dragon } from './dragon';
import { SHUT_ARMOR, type Bullet, type Shell } from './shell';
import { steerHappyGhast } from './ghastRide';
import { steerNautilus } from './nautilusRide';
import { ARCHETYPES, archetypeOf, type Archetype } from '../../mobs/sulfurCube';
import type { Reins } from './reins';
import type { World } from '../../world/World';
import { carryInBubbles } from '../../world/bubbles';
import { onSnow, snowBoots, CLIMBABLE, STUCK, WOVEN, groundSlipperiness, groundSpeed, jumpFactor, onSlime, slideDown, isInLava, isInWater, moveBox, collectCollisions, stuckIn, type MovingBody } from '../../player/physics';
import { COBWEB, COLLISION, FLUID_KIND, FLUID_LAVA, FLUID_WATER, IS_OPAQUE, IS_SOLID, SHEEP_WOOL_COLOURS, type SheepColour } from '../../world/blocks';
import {
  EQUIP_SLOTS, KNEEL_DROP, familyOf, seatOffset, MOBS, MOB_AGGRESSIVE, MOB_ANGRY, MOB_BABY, MOB_CLIMBING, MOB_CONVERTING, MOB_DRAWING, MOB_INTERESTED, MOB_INVISIBLE, MOB_ON_FIRE,
  MOB_SHEARED, MOB_SITTING, MOB_TAME, MOB_WET, MOB_CROUCHING, MOB_SLEEPING, MOB_FACEPLANTED, MOB_POUNCING, MOB_SPRINTING, MOB_LYING, MOB_FLYING, MOB_STANDING, MOB_ROLLED, type PandaGene, MOB_EATING, MOB_SCARED, MOB_SWIMMING, MOB_DANCING,
  type EquipSlot, type MobDef, type MobType,
  sizeFactor, slimeSize,
  stretches, STRONGER,
  FARM_ANIMALS, LED_BY,
} from '../../mobs/defs';
import { attackBonus, effectColour, fallBy, mergeEffect, saveEffects, speedMultiplier, type EffectInstance, type SavedEffect } from '../../mobs/effects';
import type { MobExtra, MobState } from '../../game/protocol';
import { copyStack, type ItemStack } from '../../inventory/Inventory';
import { saveCart, type CartState, type SavedCart } from './cart';
import { saveCraft, type CraftState, type SavedCraft } from './craft';
import { ARMOR_SLOTS, getItem, type EffectId } from '../../inventory/items';
import { saveBee, type BeeData, type SavedBee } from './bee';
import { saveTrader, type SavedTrader, type TraderData } from './villager';
import type { SlimeData } from './slime';
import type { CreeperData } from './creeper';
import type { RavagerData } from './ravager';
import type { CreakingData } from './creaking';
import { armoured, type WitherData } from './wither';
import { copperStage, type CopperMind } from './copperGolem';
import type { AllayMind } from './allay';
import type { SnifferMind } from './sniffer';
import { saveLeash, type Leash, type SavedLeash } from './leash';
import { findPath, nodeCentre, treeBy, type PathNode } from './pathfinding';

const DEG = Math.PI / 180;
const GRAVITY = 0.08;
const JUMP_POWER = 0.42;
/** Vanilla getFlyingSpeed for mobs in the air. */
const AIR_SPEED = 0.02;
/** Ticks a hit makes a mob invulnerable (vanilla invulnerableDuration). */
export const INVULNERABLE_TICKS = 20;
/** Ticks the fall-over death animation runs before the mob vanishes (vanilla tickDeath). */
export const DEATH_TICKS = 20;

/** Wrap an angle to (-PI, PI]. */
export function wrap(a: number): number {
  a %= Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  else if (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/** Turn `from` towards `to` by at most `max` (vanilla Mth.rotlerp / rotateTowards). */
export function rotateTowards(from: number, to: number, max: number): number {
  const d = wrap(to - from);
  return wrap(from + Math.max(-max, Math.min(max, d)));
}

/** What of a thing is kept, and what is told of it. */
export const saveProp = (p: Prop): Prop => ({ ...p, ...(p.item ? { item: copyStack(p.item) } : {}) });
const shownProp = (p: Prop): Prop => { const { struck: _a, used: _b, keeps: _c, ...rest } = saveProp(p); return rest; };

/** Yaw that faces along (dx, dz) in this game's convention (0 looks towards -Z). */
export function yawTowards(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

/** A mob's save record, stored with its chunk. */
export interface SavedMob {
  kind: 'mob';
  mob: MobType;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number;
  health: number;
  fire: number;
  age: number;
  /** Creepers: struck by lightning, how far they are, set off by hand. */
  copper?: { age: number; waxed?: boolean; left: number; flower?: boolean };
  allay?: { liked: string | null; twin: number };
  sniffer?: { rest: number; been: [number, number, number][] };
  anchor?: [number, number, number];
  charged?: boolean; charge?: number; swell?: number; lit?: boolean;
  /** Mooshrooms: the flower they ate. */
  flower?: string;
  persistent: boolean;
  sheared?: boolean;
  colour?: SheepColour;
  eggTime?: number;
  baby?: boolean;
  /** A zombie's chance to call reinforcements on Hard (vanilla spawn_reinforcements attribute). */
  reinforce?: number;
  /** Zombies: ticks under water, and the conversion countdown (vanilla InWaterTime, DrownedConversionTime). */
  inWaterTime?: number;
  conversionTime?: number;
  air?: number;
  fallDistance?: number;
  /** Worn and held items, with their drop chances when they differ from the default. */
  equipment?: Partial<Record<EquipSlot, ItemStack>>;
  /** Left-handed. */
  lefty?: boolean;
  dropChances?: Partial<Record<EquipSlot, number>>;
  canPickUpLoot?: boolean;
  effects?: SavedEffect[];
  /** Mobs riding this one (vanilla Passengers), saved inside their vehicle. */
  passengers?: SavedMob[];
  /** Animals: vanilla AgeableMob Age (negative while a baby, positive while breeding is on cooldown). */
  growAge?: number;
  /** Animals: ticks of love mode left (vanilla InLove). */
  inLove?: number;
  /** Zombies: max health multiplier (a leader's bonus, vanilla leader_zombie_bonus). */
  healthBonus?: number;
  /** Follow range multiplier (vanilla random_spawn_bonus). */
  followBonus?: number;
  /** Zombies: break wooden doors on Hard (vanilla CanBreakDoors). */
  canBreakDoors?: boolean;
  /** Chickens: carrying a baby zombie (vanilla IsChickenJockey). */
  chickenJockey?: boolean;
  /** Tamed animals: the owning player's id (vanilla Owner), and told to sit (vanilla Sitting). */
  owner?: string;
  sitting?: boolean;
  /** A tamed wolf's collar (vanilla CollarColor). */
  collar?: SheepColour;
  /** Coat or kind (vanilla variant): a wolf's coat. */
  variant?: string;
  /** Goats: horns left, the tune they play, ticks to the next charge and leap. */
  horns?: number;
  instrument?: number;
  ramWait?: number;
  /** Armadillos: ticks to the next scute. */
  scuteTime?: number;
  /** Frogs: carrying spawn; tadpoles: ticks lived; bats: hanging asleep. */
  pregnant?: boolean;
  tadAge?: number;
  resting?: boolean;
  bee?: SavedBee;
  /** Pandas: the main and the hidden gene. */
  genes?: string[];
  jumpWait?: number;
  /** Mounts: temper, own attributes, gear and load, and the players on its back when saved. */
  mount?: SavedMount;
  /** Wildlife: ticks until it is hungry again. */
  huntWait?: number;
  /** What a meal still gives back, and ticks until it may pick a fight with a rival. */
  healing?: number;
  /** The trial spawner that sent it ("x,y,z"). */
  trial?: string;
  rivalWait?: number;
  outcast?: boolean;
  /** Wildlife: ticks it stays calm, what is left of its breath, and whom it is running from. */
  calm?: number;
  breath?: number;
  /** Wildlife: its own mark, and those of its parents (see family.ts). */
  tag?: string;
  mother?: string;
  father?: string;
  fleeing?: { from: string; ticks: number };
  /** Boats: how battered they are, and what lies in their hold. */
  /** End crystals: on a base of bedrock. Shulkers: the side they hold on by. */
  based?: boolean;
  face?: number;
  craft?: SavedCraft;
  cart?: SavedCart;
  leash?: SavedLeash;
  /** Villagers and traders: work, wares, pockets, bed and opinions; and when a visitor goes. */
  trader?: SavedTrader;
  leaveIn?: number;
  puff?: number;
  moisture?: number;
  name?: string;
  trap?: boolean;
  trapTime?: number;
  riders?: string[];
  /** Turtles: the beach they hatched on (vanilla HomePos). */
  home?: [number, number, number];
  /** Ocelots: trusts players (vanilla Trusting). */
  trusting?: boolean;
  /** Foxes: the players it trusts (vanilla Trusted). */
  trusted?: string[];
  /** Neutral mobs: ticks of anger left and at whom (vanilla AngerTime, AngryAt). */
  angerTime?: number;
  angryAt?: string;
  offhand?: ItemStack;
  admiring?: number;
  pockets?: ItemStack[];
  homesick?: number;
  /** A vex's time. */
  lifeLeft?: number;
  noGold?: number;
  carried?: string;
  /** Ticks until a portal takes it again (vanilla PortalCooldown). */
  portalWait?: number;
  /** What commands made of it. */
  noAi?: boolean;
  invulnerable?: boolean;
  glowing?: boolean;
  tags?: string[];
  uid?: string;
  /** What hangs, stands or shows something. */
  prop?: Prop;
  man?: Mannequin;
  weightless?: boolean;
}

/** What makes one mount differ from the next, and what it wears and carries. */
export interface MountData {
  /** How close it is to giving in, 0-100 (vanilla Temper). */
  temper: number;
  /** Its own max health, speed and jump strength attributes. */
  health: number;
  speed: number;
  jump: number;
  saddle: ItemStack | null;
  /** Horse armor or a carpet. */
  body: ItemStack | null;
  /** Llamas: 1-5, three slots of load each (vanilla strength). */
  strength: number;
  /** The slots of the chest it carries, or null without one. */
  chest: (ItemStack | null)[] | null;
  /** Bumped when gear or load change, for open screens. */
  version: number;
}
export type SavedMount = Omit<MountData, 'version'>;

/** What the player steering a mount wants of it. */
export interface RideInput { forward: number; strafe: number; yaw: number; pitch: number; sprint?: boolean; /** The jump key is down (happy ghasts rise). */ jump?: boolean; /** The key that takes a submarine down is. */ down?: boolean }

/** A newborn animal's age: 20 minutes to grow up (vanilla AgeableMob.BABY_START_AGE). */
export const BABY_START_AGE = -24000;
/** ... and of this kind (a snifflet takes two days of the world). */
export const bornAt = (type: MobType): number => (type === 'sniffer' ? 2 * BABY_START_AGE : BABY_START_AGE);
/** Breeding cooldown after having young (vanilla Animal: setAge(6000)). */
export const BREED_COOLDOWN = 6000;
/** Love mode length after being fed (vanilla Animal.setInLove: 600). */
export const LOVE_TICKS = 600;

/** Vanilla Mob.DEFAULT_EQUIPMENT_DROP_CHANCE; 2 means "always, undamaged" (picked-up items). */
export const DEFAULT_DROP_CHANCE = 0.085;

/** Of the wildlife: as fast as it can (any speed is held to what its kind can do). */
export const SPRINT = 99;
/** The speed attribute that carries a walker `v` blocks a second over common ground: 20 v = s^2 * 0.98 / (1 - 0.6 * 0.91), as measured. */
export const sprintSpeed = (v: number): number => Math.sqrt(v / 20 * 0.454);

/**
 * A living mob on the server (vanilla Mob / LivingEntity): position and
 * velocity, health, damage immunity, fire, air and falling, plus the
 * controls its AI drives - where to walk (MoveControl), where to look
 * (LookControl), how the body follows the head (BodyRotationControl) and a
 * path to follow (PathNavigation). The goals in goals.ts decide what it does.
 */
/** Those light enough to walk on powder snow (vanilla #powder_snow_walkable_mobs). */
const SNOW_FEET: ReadonlySet<string> = new Set(['rabbit', 'endermite', 'silverfish', 'fox']);
/** Those the cold does nothing to (vanilla #freeze_immune_entity_types). */
export const COLD_PROOF: ReadonlySet<string> = new Set(['stray', 'polar_bear', 'snow_golem', 'wither', 'frostbite', 'snow_leopard', 'elephant_seal']);
/** Those it hurts five times as much. */
export const COLD_HURTS: ReadonlySet<string> = new Set(['strider', 'blaze', 'magma_cube']);
export class Mob implements MovingBody {
  readonly kind = 'mob' as const;
  /** Whoever hatched it from an egg in a match: what it does is their doing (by player id). */
  sentBy: string | null = null;
  readonly def: MobDef;
  x: number; y: number; z: number;
  vx = 0; vy = 0; vz = 0;
  onGround = false;
  horizontalCollision = false;
  /** It ran into something this tick. */
  get bumped(): boolean { return this.horizontalCollision; }
  /** What only these kinds have (see the files of their names). */
  creeper: CreeperData | null = null;
  ravager: RavagerData | null = null;
  creaking: CreakingData | null = null;
  wither: WitherData | null = null;
  copper: CopperMind | null = null;
  allay: AllayMind | null = null;
  sniffer: SnifferMind | null = null;
  /** A tame nautilus: where it was left; and any: ticks until it hunts again. */
  anchor: { x: number; y: number; z: number } | null = null;
  preyWait = 0;
  /** Sulfur cubes: ticks until one full of TNT goes off (-1: not lit), the tick its last push was heard, how hard it just bounced; and dead, whether two small ones are left of it. */
  cubeFuse = -1;
  pushHeard = -100;
  bounced = 0;
  halves = false;
  /** What the block in it makes of it. */
  get stuffing(): Archetype | null { return this.carried !== null && this.type === 'sulfur_cube' ? ARCHETYPES[archetypeOf(this.carried) ?? 'regular'] : null; }
  /** Mooshrooms: what the last flower put into it (a flower's item id). */
  flower: string | null = null;
  inWater = false;
  inLava = false;
  /** Body yaw (movement direction), head yaw and head pitch, in radians. */
  yaw = 0;
  headYaw = 0;
  pitch = 0;
  health: number;
  /** Red flash after a hit (vanilla hurtTime, 10 ticks). */
  hurtTime = 0;
  invulnerable = 0;
  lastHurt = 0;
  deathTime = 0;
  dead = false;
  removed = false;
  fire = 0;
  /** Ticks spent in powder snow, and frozen through in it. */
  frozen = 0;
  coldTicks = 0;
  /** What the pace it comes on at adds to a thrust of its spear. */
  thrust = 0;
  air = 300;
  fallDistance = 0;
  age = 0;
  /** The age at which a wild animal can strike again. */
  blowAt = 0;
  /** Blows it has landed since its last special attack, how many it takes to the next, and whether this one is it: twice the damage. */
  landed = 0;
  untilSpecial = 0;
  special = false;
  /** The animal it has used one on in this fight. */
  bout: string | null = null;
  /** Wild animals: whom they fight to the death. */
  mortal: string | null = null;
  /** Somebody set it down here a moment ago: at the first rival it does not leave it at a roar. */
  eager = false;
  /** For how long whoever it is after has been where it cannot follow. */
  outOfReach = 0;
  /** Ticks without a player nearby (vanilla noActionTime), for despawning. */
  noActionTime = 0;
  /** Is everybody more than 64 blocks away? */
  far = false;
  /** Never despawns (animals, named or picked-up mobs). */
  persistent: boolean;
  /** vanilla NoAI: the mob stands still. */
  noAi = false;
  /** Nothing hurts it but the void and commands (vanilla Invulnerable); it glows for good; and its tags. */
  sacred = false;
  glows = false;
  readonly tags = new Set<string>();
  /** What scores and lists know it by, once something asked (vanilla UUID). */
  uid: string | null = null;
  mark(rand: () => number): string { return this.uid ??= `~${[0, 1, 2].map(() => Math.floor(rand() * 0x100000).toString(36).padStart(4, '0')).join('')}`; }
  sheared = false;
  /** Sheep: wool colour (vanilla DyeColor, natural colours only). */
  colour: SheepColour = 'white';
  /** Chicken: ticks until it lays an egg. */
  eggTime = 0;
  /** Sheep: eating-grass animation ticks left (vanilla eatAnimationTick). */
  eatTime = 0;
  /** Ticks counting towards the next ambient sound (vanilla ambientSoundTime). */
  ambientTime = 0;
  /**
   * Who last hurt it and when (vanilla lastHurtByMob): a player id, or
   * `mob:<id>` for another mob. Panic and revenge follow this.
   */
  lastHurtBy: string | null = null;
  lastHurtByTime = 0;
  /** The player who last hurt it (vanilla lastHurtByPlayer): player-only loot and equipment drops. */
  lastHurtByPlayer: string | null = null;
  lastHurtByPlayerTime = 0;
  /** What it is hunting: a player id or `mob:<id>` (monsters). */
  target: string | null = null;
  aggressive = false;
  climbing = false;
  /** A baby (vanilla isBaby): half size; baby monsters are faster, baby animals grow up. */
  baby = false;
  /**
   * Animals (vanilla AgeableMob.age): below 0 a baby counting up to 0, when
   * it grows up; above 0 an adult that cannot breed yet, counting down.
   */
  growAge = 0;
  /** Animals: ticks of love mode left (vanilla inLove), and the player who fed it. */
  inLove = 0;
  loveCause: string | null = null;
  /** Animals: ticks of green sparkles after being fed as a baby (vanilla forcedAgeTimer). */
  forcedAge = 0;
  /** Arm swing after a melee attack (vanilla swingTime, 6 ticks). */
  swingTime = 0;
  /** Ticks spent drawing a bow (skeletons), or -1 when not drawing (vanilla useItemRemaining). */
  drawTicks = -1;
  /** One in twenty holds things in the left hand (vanilla Mob.finalizeSpawn). */
  lefty = false;
  /** Held and worn items (vanilla equipment slots). */
  readonly equipment: Partial<Record<EquipSlot, ItemStack>> = {};
  /** Chance each item drops on death (vanilla handDropChances / armorDropChances). */
  readonly dropChances: Record<EquipSlot, number> = { mainhand: DEFAULT_DROP_CHANCE, head: DEFAULT_DROP_CHANCE, chest: DEFAULT_DROP_CHANCE, legs: DEFAULT_DROP_CHANCE, feet: DEFAULT_DROP_CHANCE };
  /** Picks up items it walks over (vanilla canPickUpLoot). */
  canPickUpLoot = false;
  /** Status effects in force (vanilla activeEffects). */
  readonly effects = new Map<EffectId, EffectInstance>();
  /** The mob it rides and the mobs riding it (vanilla vehicle / passengers). */
  vehicle: Mob | null = null;
  readonly passengers: Mob[] = [];
  /** Ticks until a portal takes it (again). */
  portalWait = 0;
  /** Piglins: whom they are after, where the last of them fell, how long they make merry about it, and whether they dance. */
  foe: { id: string; mob?: Mob; x: number; y: number; z: number } | null = null;
  feast: { x: number; y: number; z: number } | null = null;
  merry = 0;
  dancing = false;
  /** How long a portal holds it while the other side loads. */
  gripped = 0;
  /** So far from everybody that it stands still. */
  afar = false;
  /** Players who sat on it when it went through one: it stands still until they are there too, or this tick. */
  awaits: { riders: string[]; until: number } | null = null;
  /** Mounts only (null for everything else), and the players riding, by id: the first one steers. */
  steed: MountData | null = null;
  /** What makes a boat of it; null for the living. */
  craft: CraftState | null = null;
  cart: CartState | null = null;
  /** Ticks until a cart may pick it up again (vanilla boardingCooldown). */
  boardWait = 0;
  /** A boat or a cart: moved, struck and kept, but nothing lives in it. */
  /** What absorption still takes of blows. */
  soak = 0;
  /** The body of a player that nobody is in (see mobs/mannequin.ts). */
  man: Mannequin | null = null;
  /** What makes a picture, a frame, an armor stand or a cushion of it (see mobs/props.ts). */
  prop: Prop | null = null;
  private box: PropBox | null = null;
  private boxOf: Prop | null = null;
  /** Nothing pulls it down, if a command said so; and the tick it was last struck, for an armor stand. */
  weightless = false;
  struckAt: number | null = null;
  /** How large a thing is: it says so itself, and half of it may be thinner than the other. */
  get own(): PropBox { if (this.boxOf !== this.prop || !this.box) { this.boxOf = this.prop; this.box = propBox(this.type as PropType, this.prop!); } return this.box; }
  resized(): void { this.box = null; this.extraVersion++; }
  get halfX(): number { return this.prop ? this.own.hx : this.width / 2; }
  get halfZ(): number { return this.prop ? this.own.hz : this.width / 2; }
  get lifeless(): boolean { return !!this.craft || !!this.cart || this.def.thing; }
  /** What makes a dragon of it, or a shulker, or what one shot; and whether a crystal stands on its base of bedrock. */
  dragon: Dragon | null = null;
  shell: Shell | null = null;
  bullet: Bullet | null = null;
  based = false;
  /** Never kept with its chunk: whoever put it here sees to it. */
  fleeting = false;
  /** What lies in a boat's hold or a cart. */
  get hold(): CraftState['hold'] { return this.craft?.hold ?? this.cart?.hold ?? null; }
  readonly riders: string[] = [];
  /** The steering player's keys and view, and a jump waiting to happen (0-1; vanilla playerJumpPendingScale). */
  /** A happy ghast someone stands on keeps still for so many more ticks. */
  still = 0;
  rideInput: RideInput | null = null;
  /** Its rider plays from afar: what they asked for and it has not done yet (see reins.ts). */
  reins: Reins | null = null;
  leap = 0;
  leaping = false;
  /** How far it has reared up (0-1, vanilla standAnim), for how long yet, and ticks of grazing. */
  rear = 0;
  rearTime = 0;
  grazeTime = 0;
  /** It may be ridden on while rearing (it reared to jump; vanilla allowStandSliding). */
  rearSlide = false;
  /** Camels: how far down it has knelt (0-1), since when it has held this pose, and ticks until the next dash. */
  kneel = 0;
  poseSince = 0;
  dashWait = 0;
  /** Fish: the one it follows, and how many swim with it when it leads (vanilla schoolSize). */
  leader: Mob | null = null;
  school = 1;
  /** Pufferfish: how blown up it is (0-2), and ticks spent swelling and shrinking. */
  puff = 0;
  inflate = 0;
  deflate = 0;
  /** Squid: its heading, where its arms are in their beat and how hard it pushes (vanilla tentacleMovement, tentacleSpeed, speed). */
  squid: { tx: number; ty: number; tz: number; beat: number; rate: number; push: number } | null = null;
  /** Bees: what it carries, where it lives and what it is up to. */
  bee: BeeData | null = null;
  /** Guardians: whom the beam is on; evokers: the spell in hand and how long it takes yet; vexes: who called them, and the time they have (0: no end). */
  beam: string | null = null;
  setBeam(to: string | null): void { if (this.beam !== to) { this.beam = to; this.extraVersion++; } }
  spell: string | null = null;
  spellLeft = 0;
  setSpell(spell: string | null, ticks: number): void { this.spellLeft = ticks; if (this.spell !== spell) { this.spell = spell; this.extraVersion++; } }
  summoner: Mob | null = null;
  lifeLeft = 0;
  /** What it is about, for all to see: a warden climbing out of the ground, a breeze drawing breath. */
  act: string | null = null;
  setAct(act: string | null): void { if (this.act !== act) { this.act = act; this.extraVersion++; } }
  /** What a charging boar's next blow deals (it varies), when that is not the usual. */
  blow: number | null = null;
  /** Piglins: what it holds up in its other hand, for how long it will look at it, how long it wants none, and what it has pocketed. */
  offhand: ItemStack | null = null;
  admiring = 0;
  noGold = 0;
  pockets: ItemStack[] = [];
  /** Piglins and hoglins: ticks out of the Nether; ticks until it has an appetite, or feels like hunting, again. */
  homesick = 0;
  fedFor = 0;
  huntIn = 0;
  /** What it runs from, and for how long yet (a player's id or `mob:<id>`). */
  fleeing: { from: string; ticks: number } | null = null;
  /** Hoglins: ticks it stays calm after a scare. */
  calm = 0;
  /** Wildlife: ticks of sprint left in it, spent until it has caught its breath, and the pace it is up to. */
  breath = 0;
  winded = false;
  /** Wildlife: its own mark, those of its parents (see family.ts), and for how long yet it fights for its young. */
  tag = '';
  mother = '';
  father = '';
  guarding = 0;
  /** Health its clients were last told of. */
  shownHealth = -1;
  private pace = 0;
  /** Ticks since it last saw what it is after. */
  blind = 0;
  /** Blazes: alight, about to shoot. */
  blazing = false;
  /** Striders: shivering out of the lava; led on by its rider's fungus; ticks into a spurt, of how many. */
  cold = false;
  lured = false;
  spurt = 0;
  spurtFor = 0;
  /** Endermen: the block it carries (by name), when it last went for someone, and ticks it has looked into someone's eyes. */
  carried: string | null = null;
  targetSince = 0;
  staredAt = false;
  setOffhand(st: ItemStack | null): void { this.offhand = st; this.extraVersion++; }
  /** Glow squid: ticks it stays dark after a hit. */
  darkTicks = 0;
  /** Dolphins: ticks until their skin is dry. */
  moisture = 2400;
  /** The lead on it, the mob holding the other end (kept for saving), and the name on its tag. */
  leash: Leash | null = null;
  leashMob: Mob | null = null;
  customName: string | null = null;
  /** Llamas in a line: the one ahead and the one behind. */
  caravanHead: Mob | null = null;
  caravanTail: Mob | null = null;
  /** Skeleton horses: a thunderstorm's trap, waiting for someone to come near (vanilla isTrap), and for how long it has. */
  trap = false;
  trapTime = 0;
  /** Trader llamas: ticks until it goes with its trader, and llamas: it has spat at whoever hurt it. */
  didSpit = false;
  /** Bumped when equipment, effects or riding change, so clients hear about it. */
  extraVersion = 0;
  sentExtraVersion = 0;

  // --- Controls driven by the AI -------------------------------------------
  /** Movement input (vanilla zza / xxa) and the speed it moves at. */
  forward = 0;
  strafe = 0;
  speed = 0;
  jumping = false;
  private jumpDelay = 0;
  private jumpRequested = false;
  /** MoveControl: where it is walking to and the speed multiplier. */
  private move: { x: number; y: number; z: number; speed: number; jumping: boolean } | null = null;
  private strafing: { forward: number; strafe: number; speed: number } | null = null;
  /** LookControl: a point to look at and how long the request lasts. */
  private look: { x: number; y: number; z: number; ticks: number; yawSpeed: number; pitchSpeed: number } | null = null;
  /** BodyRotationControl state. */
  private lastStableHead = 0;
  private headStableTime = 0;
  /** PathNavigation. */
  path: PathNode[] | null = null;
  /** Villagers, zombie villagers and wandering traders. */
  trader: TraderData | null = null;
  /** Ticks until a wandering trader or its llama goes (0: it stays). */
  leaveIn = 0;
  /** Zombies: the chance a hit on Hard calls another zombie (vanilla spawn_reinforcements, 0..0.1 at spawn). */
  reinforce = 0;
  /** Max health multiplier: 1, or more for a zombie leader (vanilla leader_zombie_bonus). */
  healthBonus = 1;
  /** Follow range multiplier (vanilla random_spawn_bonus on zombies). */
  followBonus = 1;
  /** Zombies: break wooden doors on Hard (vanilla Zombie.canBreakDoors); such zombies path through closed doors. */
  canBreakDoors = false;
  /** Fliers: upward input while steering through the air, and no gravity then (vanilla FlyingMoveControl). */
  rise = 0;
  private hovering = false;
  /** An eagle on the wing: it steers itself (see skies.ts), and nothing pulls it down. */
  aloft = false;
  /** Goats: ticks to the next charge and leap, the horns it has (1 left, 2 right) and the tune its horns play (0-3). */
  ramWait = 0;
  jumpWait = 0;
  horns = 0;
  instrument = 0;
  wasBaby = false;
  /** Mid-leap: no drag at all (vanilla setDiscardFriction). */
  discardFriction = false;
  /** Armadillos: how far it has curled up, ticks the last scare still lasts, and ticks to the next scute. */
  roll: 'idle' | 'rolling' | 'scared' | 'unrolling' = 'idle';
  danger = 0;
  scuteTime = 0;
  /**
   * Pandas: its two genes; eating and for how long; ticks into a sneeze and a
   * somersault (0 = none) and its push; sulking for want of bamboo, at whom;
   * waits before it sulks, sits or lies down again; and whether it has been
   * bought off with bamboo or has had its bite in a fight.
   */
  genes: [PandaGene, PandaGene] | null = null;
  eating = false;
  munchTime = 0;
  sneezeTime = 0;
  rollTime = 0;
  rollX = 0;
  rollZ = 0;
  sulkTime = 0;
  sulkAt: string | null = null;
  sulkWait = 0;
  sitWait = 0;
  lieWait = 0;
  scared = false;
  gotBamboo = false;
  didBite = false;
  /** Slimes: where to and when it hops next (see slime.ts). */
  slime: SlimeData | null = null;
  /** Silverfish: ticks until it calls the others out (0: no reason to). */
  alarm = 0;
  /** Polar bears: reared up on its hind legs. */
  standing = false;
  /** Parrots: ticks since it last left a shoulder (vanilla ShoulderRidingEntity.rideCooldownCounter). */
  shoulderWait = 0;
  /** Chickens: a chicken jockey's mount (no eggs, may despawn; vanilla Chicken.isChickenJockey). */
  chickenJockey = false;
  /** Zombies and husks: ticks with eyes under water, -1 when out (vanilla Zombie.inWaterTime). */
  inWaterTime = 0;
  /** Ticks left until it turns into a drowned (or a husk into a zombie); -1 when not converting. */
  conversionTime = -1;
  /** Drowned: heading for the surface or the shore (vanilla Drowned.searchingForLand). */
  searchingForLand = false;
  /** Drowned: swimming this tick, set by the manager from searchingForLand and the target (vanilla wantsToSwim). */
  wantsToSwim = false;
  /** Eyes under water, as of the last physics tick. */
  underWater = false;
  /** Swimming navigation: straight for the spot through open water (vanilla WaterBoundPathNavigation). */
  private swimGoal: { x: number; y: number; z: number; speed: number; since: number } | null = null;
  /**
   * Set while RestrictSunGoal runs (vanilla GroundPathNavigation.avoidSun):
   * a mob standing in shade cuts every new path at its first sunlit cell.
   */
  avoidSun: ((x: number, y: number, z: number) => boolean) | null = null;
  pathIndex = 0;
  pathSpeed = 1;
  private pathProgressTick = 0;
  /** Tamed animals: the owning player's id (vanilla TamableAnimal owner); null when wild. */
  owner: string | null = null;
  /** On its way down a wall of honey. */
  sliding = false;
  /** Told to sit by its owner (vanilla orderedToSit), and sitting now (vanilla isInSittingPose). */
  orderedToSit = false;
  sitting = false;
  /** A tamed wolf's collar colour (vanilla Wolf.getCollarColor, red by default). */
  collar: SheepColour = 'red';
  /** Coat or kind (vanilla variants): a wolf's coat; empty for mobs without variants. */
  variant = '';
  /** Neutral mobs (vanilla NeutralMob): ticks of anger left and the player or mob it is angry at. */
  angerTime = 0;
  angryAt: string | null = null;
  /** Begging at a player holding something it wants (vanilla Wolf.isInterested). */
  interested = false;
  /** Wolves: wet from water or rain, and shaking it off (vanilla Wolf.isWet / isShaking). */
  wet = false;
  shakeTime = -1;
  /** Rabbits: ticks to wait on the ground before the next hop, and whether it just leapt (for clients). */
  private hopDelay = 0;
  private hopGrounded = false;
  hopped = false;
  /** Its rider had it leap, or a camel dash, this tick. */
  leapt: 'jump' | 'dash' | null = null;
  /** What it was about when it was last listened to (see MobManager.voiceMood). */
  readonly mood = { after: false, runs: false, looks: false, ridden: false };
  /** Rabbits: not hungry for carrots until this runs down (vanilla moreCarrotTicks). */
  carrotTicks = 0;
  /** Foxes (vanilla Fox flags): asleep, crouched before a pounce (and for how long), leaping, head first in the snow. */
  sleeping = false;
  crouching = false;
  crouchTicks = 0;
  pouncing = false;
  faceplanted = false;
  /** Foxes: the players it trusts (vanilla Trusted, at most two), and whether it is defending one. */
  trusted: string[] = [];
  defending = false;
  /** Foxes: ticks since it last ate, for eating what it carries (vanilla ticksSinceEaten). */
  sinceEaten = 0;
  /** Cats: curled up on a bed; cats and ocelots: at a run, and following a player's fish. */
  lying = false;
  sprinting = false;
  tempted = false;
  /** Ocelots: no longer afraid of players (vanilla Ocelot.isTrusting). */
  trusting = false;
  /** Frogs: carrying spawn to lay (vanilla IS_PREGNANT). Tadpoles: ticks lived towards a frog. */
  pregnant = false;
  tadAge = 0;
  /** Bats: the cell it is flitting to; it hangs from the ceiling while `sleeping`. */
  flitTo: { x: number; y: number; z: number } | null = null;
  /** Last state sent to clients. */
  sentX: number; sentY: number; sentZ: number; sentYaw = 0; sentHead = 0; sentPitch = 0; sentFlags = 0;

  constructor(readonly id: number, readonly type: MobType, x: number, y: number, z: number) {
    this.def = MOBS[type];
    this.x = x; this.y = y; this.z = z;
    // Clients learn of a new mob from its full state; moves are sent relative to that.
    this.sentX = x; this.sentY = y; this.sentZ = z;
    this.health = this.def.maxHealth;
    this.breath = this.def.stamina;
    this.persistent = this.def.category === 'creature' || this.def.category === 'misc';
  }

  /** Breeds and grows up (vanilla Animal; passive creatures). */
  get isAnimal(): boolean { return this.def.category === 'creature' || this.def.young; }

  /** Set an animal's age (vanilla AgeableMob.setAge): it is a baby exactly while the age is negative. */
  setGrowAge(age: number): void {
    this.growAge = age;
    const baby = age < 0;
    if (baby === this.baby) return;
    // The young of the wildlife have half the health; what is left of it grows up with them.
    const left = this.health / this.maxHealth;
    this.baby = baby;
    if (this.def.wild || this.type === 'sulfur_cube') { this.health = left * this.maxHealth; this.extraVersion++; }
  }

  /** Max health attribute (vanilla MAX_HEALTH with its modifiers): a tamed wolf has 40. */
  get maxHealth(): number { return this.steed ? this.steed.health : (this.def.family === 'slime' ? slimeSize(this.variant) ** 2 : this.type === 'panda' && this.variant === 'weak' ? 10 : this.owner !== null ? this.def.tameHealth : STRONGER[this.type]?.[this.variant]?.health ?? this.def.maxHealth) * this.healthBonus * ((this.def.wild || this.type === 'sulfur_cube') && this.baby ? 0.5 : 1); }
  /** Tamed by a player (vanilla TamableAnimal.isTame). */
  /** What messages call it. */
  get displayName(): string { return this.customName ?? this.def.displayName; }
  get tame(): boolean { return this.owner !== null; }
  /** Lets itself be ridden and dressed: tamed, or gentle by nature. */
  get broken(): boolean { return this.owner !== null || !!this.def.mount?.gentle; }
  /** Angry at someone (vanilla NeutralMob.isAngry). */
  get angry(): boolean { return this.angerTime > 0; }
  /** Follow range attribute: how far it notices and paths to targets. */
  get followRange(): number { return this.def.followRange * this.followBonus; }
  /** PathMob: striders walk on lava; what does not burn walks through fire. */
  get lavaWalker(): boolean { return this.def.lavaWalker; }
  get fireproof(): boolean { return this.def.fireImmune; }
  /** PathMob: foxes do not mind sweet berry bushes. */
  get bushProof(): boolean { return this.def.bushProof; }
  /** PathMob: zombies that break doors plan paths through closed ones (vanilla setCanOpenDoors). */
  get usesLadders(): boolean { return this.type === 'villager'; }
  get canOpenDoors(): boolean { return this.canBreakDoors || this.type === 'villager' || this.type === 'vindicator' || this.type === 'copper_golem'; }
  get width(): number { return this.prop ? Math.max(this.own.hx, this.own.hz) * 2 : this.man ? mannequinBox(this.man)[0] : (this.baby ? this.def.width * this.def.babyScale : this.def.width) * sizeFactor(this.type, this.variant, this.puff); }
  get height(): number { return this.prop ? this.own.height : this.man ? mannequinBox(this.man)[1] : (this.def.height - (familyOf(this.type) === 'camel' && this.sitting ? KNEEL_DROP : 0)) * (this.baby ? this.def.babyScale : 1) * sizeFactor(this.type, this.variant, this.puff); }
  get eyeY(): number { return this.prop ? this.y + this.own.height * (this.type === 'armor_stand' ? 0.9 : 0.5) : this.man ? this.y + mannequinBox(this.man)[2] : this.y + (this.baby ? this.def.eyeHeight * this.def.babyScale : this.def.eyeHeight) * sizeFactor(this.type, this.variant, this.puff) - (familyOf(this.type) === 'camel' && this.sitting ? KNEEL_DROP * (this.baby ? 0.5 : 1) : 0); }
  /**
   * Movement speed attribute: baby zombies get +50% (vanilla
   * SPEED_MODIFIER_BABY), speed and slowness scale it.
   */
  get moveSpeed(): number {
    if (this.type === 'witch' && this.eating) return 0; // vanilla SPEED_MODIFIER_DRINKING takes away all it has
    const base = this.steed ? this.steed.speed * (this.cold ? 0.66 : 1) : this.def.family === 'slime' ? 0.2 + 0.1 * slimeSize(this.variant) : this.type === 'panda' && this.variant === 'lazy' ? 0.07 : this.baby && this.def.category === 'monster' && !this.def.young ? this.def.speed * (this.type === 'piglin' ? 1.2 : 1.5)
      // vanilla: an angry zombified piglin is a little quicker, an enderman after someone much, and a shivering strider slower.
      : this.def.speed + (this.type === 'zombified_piglin' && this.angerTime > 0 ? 0.05 : this.type === 'enderman' && this.target !== null ? 0.15 : 0);
    return this.effects.size ? base * speedMultiplier((id) => this.effects.get(id)) : base;
  }
  /** Turtles: where home is, on the way there, and ticks into digging a nest (0: not laying). */
  home: { x: number; y: number; z: number } | null = null;
  goingHome = false;
  laying = 0;
  setLaying(ticks: number): void { if ((ticks > 0) !== (this.laying > 0)) this.extraVersion++; this.laying = ticks; }
  /** Axolotls: ticks left of playing dead, and until it hunts again. */
  playDead = 0;
  huntWait = 0;
  /** Health a meal still gives it back, bit by bit (see eats). */
  healing = 0;
  /** The trial spawner that sent it ("x,y,z"): it counts those still about. */
  trial: string | null = null;
  /** Wildlife: ticks until it may pick a fight with a rival again, and left of its roar over one it drove off. */
  rivalWait = 0;
  roar = 0;
  /** Gorillas: a silverback that was beaten, and lives apart from the troop until he wins one. */
  outcast = false;
  /** It ate: `share` of its full health comes back over the next while. */
  eats(share: number): void { if (this.health < this.maxHealth) this.healing = Math.max(this.healing, Math.ceil(this.maxHealth * share)); }
  setPlayDead(ticks: number): void { if ((ticks > 0) !== (this.playDead > 0)) this.extraVersion++; this.playDead = ticks; }
  /** Anyone on its back. */
  get isVehicle(): boolean { return this.riders.length > 0 || this.passengers.length > 0; }
  /** A player holds the reins: saddled, and someone in front (vanilla getControllingPassenger). */
  get ridden(): boolean { return (!LED_BY[this.type] || this.lured) && this.rideInput !== null && this.riders.length > 0 && (this.type === 'happy_ghast' ? this.still <= 0 && this.steed?.body : this.steed?.saddle) != null; }
  get alive(): boolean { return !this.dead && !this.removed; }

  /** The held item's id, if any. */
  get held(): string | null {
    return this.equipment.mainhand?.item ?? null;
  }

  /** Armor points: the mob's own plus what it wears (vanilla armor attribute with item modifiers). */
  get armor(): number {
    let a = this.def.armor + (this.shell && !this.shell.peek ? SHUT_ARMOR : 0) + (this.type === 'magma_cube' ? 3 * slimeSize(this.variant) : 0);
    for (const s of EQUIP_SLOTS) { const st = this.equipment[s]; if (st) a += getItem(st.item)?.armor?.defense ?? 0; }
    if (this.steed?.body) { const b = getItem(this.steed.body.item); a += (b?.horseArmor ?? b?.nautilusArmor)?.defense ?? 0; }
    return Math.min(30, a);
  }

  /** How much of a knock it swallows: by nature, and a tenth for each piece of netherite it wears. */
  get steady(): number {
    let k = this.def.steady;
    for (const s of EQUIP_SLOTS) { const st = this.equipment[s]; if (st) k += getItem(st.item)?.armor?.steady ?? 0; }
    if (this.steed?.body && /:netherite_(horse|nautilus)_armor$/.test(this.steed.body.item)) k += 0.1;
    if (this.carried) k += this.stuffing?.resist ?? 0;
    return Math.min(1, k);
  }

  get toughness(): number {
    let t = 0;
    for (const s of EQUIP_SLOTS) { const st = this.equipment[s]; if (st) t += getItem(st.item)?.armor?.toughness ?? 0; }
    if (this.steed?.body) { const b = getItem(this.steed.body.item); t += (b?.horseArmor ?? b?.nautilusArmor)?.toughness ?? 0; }
    return t;
  }

  /**
   * Melee damage (vanilla attack_damage attribute): the mob's own, plus
   * what the held weapon adds over a bare hand, plus strength, less weakness.
   */
  get attackDamage(): number {
    const st = this.equipment.mainhand;
    const weapon = st ? Math.max(0, (getItem(st.item)?.tool?.attackDamage ?? 1) - 1) : 0;
    if (this.thrust > 0) return this.def.attack + this.thrust;
    const fx = this.effects.size ? attackBonus((id) => this.effects.get(id)) : 0;
    // vanilla Goat.ageBoundaryReached: a kid butts for 1.
    const base = this.type === 'goat' && this.baby ? 1 : this.type === 'pufferfish' ? 1 + this.puff : this.def.family === 'slime' ? slimeSize(this.variant) + (this.type === 'magma_cube' ? 2 : 0) : (this.blow ?? STRONGER[this.type]?.[this.variant]?.attack ?? this.def.attack) * (this.def.wild && this.baby ? 0.5 : 1) * (this.special ? 2 : 1);
    return Math.max(0, base + weapon + fx);
  }

  /** Put an item in a slot (null empties it). */
  /** Does it wear wolf armor (kept in the chest slot)? */
  get wolfArmor(): ItemStack | null {
    const st = this.equipment.chest;
    return st?.item === 'blockbound:wolf_armor' ? st : null;
  }

  /** How cracked its wolf armor is, 0-3 (vanilla Crackiness.WOLF_ARMOR: below 95, 69 and 32% left). */
  get armorCrack(): number {
    const left = this.wolfArmor ? 1 - (this.wolfArmor.damage ?? 0) / 64 : 1;
    return left < 0.32 ? 3 : left < 0.69 ? 2 : left < 0.95 ? 1 : 0;
  }

  setEquip(slot: EquipSlot, stack: ItemStack | null): void {
    if (stack) this.equipment[slot] = stack;
    else delete this.equipment[slot];
    this.extraVersion++;
  }

  /** Give an effect (see mergeEffect for one that is there already). */
  addEffect(id: EffectId, duration: number, amplifier = 0): boolean {
    if (this.lifeless) return false;
    const cur = this.effects.get(id), more = { duration, amplifier };
    if (cur && !mergeEffect(cur, more)) return false;
    if (!cur) this.effects.set(id, more);
    if (id === 'absorption') this.soak = Math.max(this.soak, 4 * (amplifier + 1));
    this.extraVersion++;
    return true;
  }

  removeEffect(id: EffectId): void {
    if (this.effects.delete(id)) this.extraVersion++;
    if (id === 'absorption') this.soak = 0;
  }

  /** The mob at the bottom of a stack of riders. */
  get rootVehicle(): Mob {
    let v: Mob = this;
    while (v.vehicle) v = v.vehicle;
    return v;
  }

  /** The mob steering this one: its first rider (vanilla getControllingPassenger). */
  get controller(): Mob | null {
    const p = this.passengers[0];
    return p && !p.noAi ? p : null;
  }

  /** Climb on (vanilla startRiding). */
  mount(v: Mob): void {
    if (v === this || this.vehicle === v) return;
    this.dismount();
    this.vehicle = v;
    v.passengers.push(this);
    this.stopNavigation();
    v.stopNavigation();
    this.vx = this.vy = this.vz = 0;
    this.extraVersion++; v.extraVersion++;
    this.positionOnVehicle();
  }

  /** Get off (vanilla stopRiding / removeVehicle), stepping down beside the vehicle. */
  dismount(): void {
    const v = this.vehicle;
    if (!v) return;
    this.vehicle = null;
    this.boardWait = 60;
    const i = v.passengers.indexOf(this);
    if (i >= 0) v.passengers.splice(i, 1);
    this.y = v.y + Math.max(0, Math.min(v.height, this.y - v.y));
    this.fallDistance = 0;
    this.extraVersion++; v.extraVersion++;
  }

  /**
   * Where a rider sits (vanilla passenger and vehicle attachments): on a
   * spider 0.765 up, on a chicken 0.7 up and 0.1 back; zombies and
   * skeletons sit 0.7 lower than their feet (half that as babies).
   */
  positionOnVehicle(): void {
    const v = this.vehicle;
    if (!v) return;
    if ((v.def.mount?.seats ?? 1) > 1) {
      // (Players sit in front of whatever else is aboard.)
      const s = v.seatAt(v.riders.length + Math.max(0, v.passengers.indexOf(this)));
      this.x = s.x; this.y = s.y + this.def.ridingOffset * (this.baby ? 0.5 : 1); this.z = s.z;
      this.vx = v.vx; this.vy = v.vy; this.vz = v.vz; this.onGround = v.onGround; this.fallDistance = 0;
      return;
    }
    const seat = v.def.seatHeight * (v.baby ? 0.5 : 1);
    const back = v.def.seatBack * (v.baby ? 0.5 : 1);
    const offset = this.def.ridingOffset * (this.baby ? 0.5 : 1);
    this.x = v.x + Math.sin(v.yaw) * back;
    this.z = v.z + Math.cos(v.yaw) * back;
    // The rider's own attachment point is -ridingOffset above its feet.
    this.y = v.y + seat + offset;
    this.vx = v.vx; this.vy = v.vy; this.vz = v.vz;
    this.onGround = v.onGround;
    this.fallDistance = 0;
  }

  /**
   * Where rider number `seat` sits (vanilla getPassengerAttachmentPoint and
   * AbstractHorse.positionRider): slid back and up a little as it rears.
   */
  seatAt(seat: number): { x: number; y: number; z: number } {
    const o = seatOffset(this.type, seat, this.rear, this.kneel, this.riders.length + this.passengers.length);
    const s = o.side ?? 0;
    return { x: this.x + Math.sin(this.yaw) * o.back + Math.cos(this.yaw) * s, y: this.y + o.up, z: this.z + Math.cos(this.yaw) * o.back - Math.sin(this.yaw) * s };
  }

  /** Pathfinding: through the air (vanilla FlyingPathNavigation). */
  get flies(): boolean { return this.def.flySpeed > 0; }
  /** Pathfinding: through water (see MobDef.swimmer). */
  /** The rest of a long body, ahead of its box and behind it. */
  get stretches(): { ahead: number; half: number }[] { return this.def.nose ? stretches(this.def, this.baby ? this.def.babyScale : 1) : []; }
  get swimmer(): 'fish' | 'amphibious' | null { return this.def.swimmer; }

  get flags(): number {
    return (this.fire > 0 || this.blazing ? MOB_ON_FIRE : 0) | (this.sheared ? MOB_SHEARED : 0) | (this.aggressive ? MOB_AGGRESSIVE : 0) | (this.climbing ? MOB_CLIMBING : 0)
      | (this.baby ? MOB_BABY : 0) | (this.drawTicks >= 0 ? MOB_DRAWING : 0) | (this.effects.has('invisibility') ? MOB_INVISIBLE : 0)
      | (this.conversionTime >= 0 || this.homesick > 0 || (this.trader?.cure ?? -1) >= 0 ? MOB_CONVERTING : 0) | (this.owner !== null ? MOB_TAME : 0) | (this.sitting ? MOB_SITTING : 0)
      | (this.angry || (this.type === 'enderman' && this.target !== null) ? MOB_ANGRY : 0) | (this.interested || this.staredAt || this.admiring > 0 ? MOB_INTERESTED : 0) | (this.wet ? MOB_WET : 0)
      | (this.crouching ? MOB_CROUCHING : 0) | (this.sleeping ? MOB_SLEEPING : 0) | (this.faceplanted ? MOB_FACEPLANTED : 0) | (this.pouncing ? MOB_POUNCING : 0)
      | (this.sprinting && !this.winded ? MOB_SPRINTING : 0) | (this.lying ? MOB_LYING : 0) | ((this.def.flySpeed > 0 && !this.onGround) || this.aloft ? MOB_FLYING : 0) | (this.standing ? MOB_STANDING : 0) | (this.roll === 'rolling' || this.roll === 'scared' ? MOB_ROLLED : 0)
      | (this.eating ? MOB_EATING : 0) | (this.scared || this.cold ? MOB_SCARED : 0) | (this.def.swimmer && this.inWater ? MOB_SWIMMING : 0) | (this.dancing ? MOB_DANCING : 0);
  }

  /** Equipment, vehicle and effect swirl colour for clients. */
  extra(): MobExtra | undefined {
    const e: MobExtra = {};
    let any = false;
    for (const s of EQUIP_SLOTS) {
      const st = this.equipment[s];
      if (!st) continue;
      (e.equip ??= {})[s] = st.item; any = true;
      if (st.trim) (e.trims ??= {})[s] = `${st.trim.pattern}:${st.trim.material}`;
      if (st.dye !== undefined) (e.dyes ??= {})[s] = st.dye;
      if (st.ench) e.glint = (e.glint ?? 0) | (s === 'mainhand' ? 1 : 4 << ARMOR_SLOTS.indexOf(s));
    }
    if (this.lefty && e.equip) e.lefty = true;
    if (this.vehicle) { e.vehicle = this.vehicle.id; any = true; }
    if (this.glows || this.effects.has('glowing')) { e.glowing = true; any = true; }
    const c = this.effects.size ? effectColour(this.effects) : null;
    if (c !== null) { e.effectColour = c; any = true; }
    if (this.owner !== null) { e.owner = this.owner; e.collar = SHEEP_WOOL_COLOURS.indexOf(this.collar); any = true; }
    // (A farm animal of the plain kind says nothing of it: there are many.)
    if (this.variant && !(this.variant === 'temperate' && FARM_ANIMALS.has(this.type))) { e.variant = this.variant; any = true; }
    if (this.type === 'goat') { e.horns = this.horns; any = true; }
    const crack = this.armorCrack;
    if (crack > 0) { e.armorCrack = crack; any = true; }
    if (this.riders.length) { e.riders = [...this.riders]; any = true; }
    if (this.steed?.saddle) { e.saddle = true; any = true; }
    if (this.craft?.oars) { e.oars = this.craft.oars; any = true; }
    if (this.cart && (this.cart.fuel > 0 || this.cart.fuse >= 0)) { e.lit = Math.max(0, this.cart.fuse); any = true; }
    if (this.steed?.chest) { e.chest = true; any = true; }
    if (this.puff) { e.puff = this.puff; any = true; }
    const inHand = this.offhand?.item ?? this.carried;
    if (inHand) { e.offhand = inHand; any = true; }
    const stage = this.type === 'turtle' ? (this.laying > 0 ? 2 : this.pregnant ? 1 : 0) : this.bee ? (this.bee.nectar ? 1 : 0) | (this.bee.stung ? 2 : 0) : this.playDead > 0 ? 1 : 0;
    const how = this.creeper ? (this.creeper.dir > 0 ? 1 : 0) | (this.creeper.charged ? 2 : 0) : this.ravager ? (this.ravager.stun > 0 ? 1 : this.ravager.roar > 0 ? 2 : 0)
      : this.creaking ? (this.creaking.awake ? 1 : 0) | (this.creaking.still ? 2 : 0) | (this.creaking.tearing ? 4 : 0) | (this.creaking.shudder ? 8 : 0) : this.wither ? (this.wither.charge > 0 ? 1 : armoured(this) ? 2 : 0) : 0;
    if (this.wither) { const { charge, side } = this.wither; if (charge > 0) { e.peek = charge; any = true; } if (side[0] || side[1]) { e.heads = [side[0] ?? '', side[1] ?? '']; any = true; } }
    const own = this.copper ? copperStage(this.copper) : this.allay?.dancing ? 1 : this.sniffer?.does ?? 0;
    if (own) { e.stage = own; any = true; }
    if (stage || how) { e.stage = stage || how; any = true; }
    if (this.cubeFuse >= 0) { e.lit = this.cubeFuse; any = true; }
    if (this.beam) { e.beam = this.beam; any = true; }
    if (this.dragon) { e.variant = this.dragon.phase; any = true; }
    if (this.based) { e.variant = 'based'; any = true; }
    if (this.shell) { e.face = this.shell.face; if (this.shell.peek) e.peek = this.shell.peek; any = true; }
    const doing = this.spell ?? this.act;
    if (doing) { e.variant = doing; any = true; }
    if (this.type === 'iron_golem') { e.health = Math.ceil(this.health); e.maxHealth = this.maxHealth; any = true; }
    if (this.leash) { e.leash = this.leash.holder; any = true; }
    if (this.customName) { e.name = this.customName; any = true; }
    if (this.dashWait > 0) { e.dashWait = this.dashWait; any = true; }
    if (this.steed?.body) { e.body = this.steed.body.item; any = true; if (this.steed.body.dye !== undefined) (e.dyes ??= {}).body = this.steed.body.dye; }
    if (this.def.tameable || this.steed || this.def.wild) { e.health = Math.ceil(this.health); e.maxHealth = Math.ceil(this.maxHealth); any = true; }
    if (this.prop) { e.prop = shownProp(this.prop); any = true; }
    if (this.man) { e.man = { ...this.man }; any = true; }
    return any ? e : undefined;
  }

  state(): MobState {
    return {
      id: this.id, mob: this.type, x: this.x, y: this.y, z: this.z, yaw: this.yaw, headYaw: this.headYaw, pitch: this.pitch,
      health: this.health, flags: this.flags, deathTime: this.deathTime,
      colour: this.type === 'sheep' ? SHEEP_WOOL_COLOURS.indexOf(this.colour) : undefined,
      extra: this.extra(),
    };
  }

  save(): SavedMob {
    if (this.lifeless) return this.saveBoat();
    const s: SavedMob = {
      kind: 'mob', mob: this.type, x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, yaw: this.yaw,
      health: this.health, fire: this.fire, age: this.age, persistent: this.persistent, air: this.air, fallDistance: this.fallDistance,
    };
    if (this.lefty) s.lefty = true;
    if (this.man) s.man = { ...this.man };
    if (this.type === 'sheep') { s.sheared = this.sheared; s.colour = this.colour; }
    if ((this.type === 'bogged' || this.type === 'snow_golem') && this.sheared) s.sheared = true;
    if (this.creeper) { if (this.creeper.charged) s.charged = true; if (this.creeper.swell) s.swell = this.creeper.swell; if (this.creeper.lit) s.lit = true; }
    if (this.wither?.charge) s.charge = this.wither.charge;
    if (this.creaking?.heart) s.home = [this.creaking.heart.x, this.creaking.heart.y, this.creaking.heart.z];
    if (this.flower) s.flower = this.flower;
    if (this.copper) { const c = this.copper; s.copper = { age: c.age, left: c.left, ...(c.waxed ? { waxed: true } : {}), ...(c.flower ? { flower: true } : {}) }; }
    if (this.allay) s.allay = { liked: this.allay.liked, twin: this.allay.twin };
    if (this.anchor) s.anchor = [this.anchor.x, this.anchor.y, this.anchor.z];
    if (this.sniffer) s.sniffer = { rest: this.sniffer.rest, been: this.sniffer.been.map((p) => [...p]) };
    if (this.type === 'chicken') s.eggTime = this.eggTime;
    if (this.baby) s.baby = true;
    if (this.isAnimal) {
      if (this.growAge !== 0) s.growAge = this.growAge;
      if (this.inLove > 0) s.inLove = this.inLove;
    }
    if (this.def.family === 'zombie') s.reinforce = this.reinforce;
    if (this.inWaterTime > 0) s.inWaterTime = this.inWaterTime;
    if (this.conversionTime >= 0) s.conversionTime = this.conversionTime;
    if (this.healthBonus !== 1) s.healthBonus = this.healthBonus;
    if (this.followBonus !== 1) s.followBonus = this.followBonus;
    if (this.canBreakDoors) s.canBreakDoors = true;
    if (this.chickenJockey) s.chickenJockey = true;
    if (this.steed) {
      const m = this.steed, copy = (st: ItemStack | null) => (st ? { ...st } : null);
      s.mount = { temper: m.temper, health: m.health, speed: m.speed, jump: m.jump, strength: m.strength, saddle: copy(m.saddle), body: copy(m.body), chest: m.chest?.map(copy) ?? null };
      if (this.owner !== null) s.owner = this.owner;
      if (this.riders.length) s.riders = [...this.riders];
      if (this.sitting) s.sitting = true;
      if (this.trap) { s.trap = true; s.trapTime = this.trapTime; }
    } else if (this.owner !== null) { s.owner = this.owner; s.sitting = this.orderedToSit; s.collar = this.collar; }
    if (this.healing > 0) s.healing = this.healing;
    if (this.trial) s.trial = this.trial;
    if (this.shell) s.face = this.shell.face;
    if (this.def.wild) {
      if (this.huntWait > 0) s.huntWait = this.huntWait;
      s.rivalWait = this.rivalWait;
      if (this.outcast) s.outcast = true;
      if (this.calm > 0) s.calm = this.calm;
      if (this.breath < this.def.stamina) s.breath = Math.round(this.breath);
      if (this.fleeing) s.fleeing = { ...this.fleeing };
      if (this.tag) s.tag = this.tag;
      if (this.mother) s.mother = this.mother;
      if (this.father) s.father = this.father;
    }
    if (this.puff) s.puff = this.puff;
    if (this.offhand) { s.offhand = { ...this.offhand }; s.admiring = this.admiring; }
    if (this.pockets.length) s.pockets = this.pockets.map((st) => ({ ...st }));
    if (this.homesick > 0) s.homesick = this.homesick;
    if (this.noGold > 0) s.noGold = this.noGold;
    if (this.carried) s.carried = this.carried;
    if (this.lifeLeft > 0) s.lifeLeft = this.lifeLeft;
    if (this.home) s.home = [this.home.x, this.home.y, this.home.z];
    if (this.def.dolphin) s.moisture = this.moisture;
    if (this.trader) s.trader = saveTrader(this.trader);
    if (this.leaveIn > 0) s.leaveIn = this.leaveIn;
    if (this.leash) s.leash = saveLeash(this, null);
    if (this.customName) s.name = this.customName;
    if (this.variant) s.variant = this.variant;
    if (this.type === 'goat') { s.horns = this.horns; s.instrument = this.instrument; s.ramWait = this.ramWait; s.jumpWait = this.jumpWait; }
    if (this.genes) s.genes = [...this.genes];
    if (this.type === 'armadillo') s.scuteTime = this.scuteTime;
    if (this.pregnant) s.pregnant = true;
    if (this.bee) s.bee = saveBee(this.bee);
    if (this.type === 'tadpole') s.tadAge = this.tadAge;
    if (this.type === 'bat' && this.sleeping) s.resting = true;
    if (this.trusting) s.trusting = true;
    if (this.trusted.length) s.trusted = [...this.trusted];
    if (this.angerTime > 0 && this.angryAt) { s.angerTime = this.angerTime; s.angryAt = this.angryAt; }
    for (const slot of EQUIP_SLOTS) {
      const st = this.equipment[slot];
      if (!st) continue;
      (s.equipment ??= {})[slot] = { ...st };
      if (this.dropChances[slot] !== DEFAULT_DROP_CHANCE) (s.dropChances ??= {})[slot] = this.dropChances[slot];
    }
    if (this.canPickUpLoot) s.canPickUpLoot = true;
    if (this.portalWait > 0) s.portalWait = this.portalWait;
    if (this.effects.size) s.effects = saveEffects(this.effects);
    if (this.passengers.length) s.passengers = this.passengers.filter((p) => p.alive).map((p) => p.save());
    return Object.assign(s, this.saveMarks());
  }
  /** What commands have made of it, and called it. */
  private saveMarks(): Partial<SavedMob> {
    return { ...(this.noAi ? { noAi: true } : {}), ...(this.sacred ? { invulnerable: true } : {}), ...(this.glows ? { glowing: true } : {}), ...(this.tags.size ? { tags: [...this.tags] } : {}), ...(this.uid ? { uid: this.uid } : {}) };
  }
  loadMarks(s: SavedMob): void {
    this.noAi = s.noAi === true; this.sacred = s.invulnerable === true; this.glows = s.glowing === true;
    for (const t of Array.isArray(s.tags) ? s.tags : []) if (typeof t === 'string' && t && this.tags.size < 1024) this.tags.add(t);
    if (typeof s.uid === 'string' && s.uid.startsWith('~')) this.uid = s.uid;
  }

  private saveBoat(): SavedMob {
    return {
      ...this.saveMarks(),
      kind: 'mob', mob: this.type, x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, yaw: this.yaw, health: this.health, fire: 0, age: this.age, persistent: true,
      ...(this.craft ? { craft: saveCraft(this.craft) } : this.cart ? { cart: saveCart(this.cart) } : this.based ? { based: true } : {}), ...(this.prop ? this.savedProp() : {}), ...(this.passengers.length ? { passengers: this.passengers.filter((p) => p.alive).map((p) => p.save()) } : {}), ...(this.riders.length ? { riders: [...this.riders] } : {}), ...(this.customName ? { name: this.customName } : {}), ...(this.portalWait > 0 ? { portalWait: this.portalWait } : {}),
    };
  }

  private savedProp(): Partial<SavedMob> {
    const worn = Object.entries(this.equipment).filter(([, st]) => st);
    return {
      prop: saveProp(this.prop!), fire: this.fire, ...(this.customName ? { name: this.customName } : {}), ...(this.weightless ? { weightless: true } : {}),
      ...(worn.length ? { equipment: Object.fromEntries(worn.map(([k, st]) => [k, { ...st! }])) } : {}), ...(this.offhand ? { offhand: { ...this.offhand } } : {}),
    };
  }

  /** Does this mob's box touch the box given? */
  touches(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): boolean {
    const h = this.halfX, k = this.halfZ;
    return this.x + h > minX && this.x - h < maxX && this.y + this.height > minY && this.y < maxY && this.z + k > minZ && this.z - k < maxZ;
  }

  // --- AI controls ---------------------------------------------------------

  /**
   * The mob this one's movement orders go to: a rider steers its vehicle
   * (vanilla: a vehicle with a mob passenger has its own movement goals
   * switched off and follows the rider's navigation).
   */
  private get steered(): Mob | null {
    const v = this.vehicle;
    return v && !v.cart && v.controller === this && !v.noAi ? v : null;
  }

  /** MoveControl.setWantedPosition. */
  moveTo(x: number, y: number, z: number, speed: number): void {
    const v = this.steered;
    if (v) { v.moveTo(x, y, z, speed); return; }
    if (this.vehicle) return;
    this.move = { x, y, z, speed, jumping: false };
    this.strafing = null;
  }

  /** MoveControl.strafe (skeletons circling a target). */
  strafeAt(forward: number, strafe: number, speed: number): void {
    const v = this.steered;
    if (v) { v.strafeAt(forward, strafe, speed); return; }
    if (this.vehicle) return;
    this.strafing = { forward, strafe, speed };
    this.move = null;
  }

  /** JumpControl.jump: jump on the next tick. */
  jump(): void {
    const v = this.steered;
    if (v) { v.jump(); return; }
    this.jumpRequested = true;
  }

  /**
   * Turn the body and head straight towards a point by at most `maxYaw`
   * (vanilla Mob.lookAt, used by attacking skeletons while they strafe).
   */
  faceTowards(x: number, y: number, z: number, maxYaw: number, maxPitch: number): void {
    const dx = x - this.x, dz = z - this.z, dy = y - this.eyeY;
    const v = this.steered;
    if (v) v.yaw = rotateTowards(v.yaw, yawTowards(dx, dz), maxYaw);
    this.yaw = rotateTowards(this.yaw, yawTowards(dx, dz), maxYaw);
    this.headYaw = this.yaw;
    this.pitch = rotateTowards(this.pitch, -Math.atan2(dy, Math.hypot(dx, dz)), maxPitch);
  }

  /** LookControl.setLookAt. */
  lookAt(x: number, y: number, z: number, yawSpeed = 10 * DEG, pitchSpeed = 40 * DEG): void {
    this.look = { x, y, z, ticks: 2, yawSpeed, pitchSpeed };
  }

  /** PathNavigation.moveTo: find a path to a cell and follow it. */
  navigateTo(world: World, x: number, y: number, z: number, speed: number, maxNodes?: number, reach = 0): boolean {
    const v = this.steered;
    if (v) return v.navigateTo(world, x, y, z, speed, maxNodes ?? Math.max(64, Math.round(this.followRange * 16)), reach);
    if (this.vehicle) return false;
    if (this.swimNav) {
      // vanilla Drowned: a swimming drowned uses water navigation, straight through open water.
      this.path = null;
      this.swimGoal = { x, y, z, speed, since: this.age };
      return true;
    }
    this.swimGoal = null;
    const nodes = maxNodes ?? Math.max(64, Math.round(this.followRange * 16));
    const p = findPath(world, this, Math.floor(x), Math.floor(y), Math.floor(z), nodes, reach);
    if (p && this.avoidSun && !this.avoidSun(Math.floor(this.x), Math.floor(this.y + 0.5), Math.floor(this.z))) {
      const i = p.nodes.findIndex((n) => this.avoidSun!(n.x, n.y, n.z));
      if (i >= 0) p.nodes.length = i;
    }
    if (!p || p.nodes.length < 2) { this.stopNavigation(); return false; }
    this.path = p.nodes;
    this.pathIndex = 1;
    this.pathSpeed = speed;
    this.pathProgressTick = this.age;
    return true;
  }

  stopNavigation(): void {
    const v = this.steered;
    if (v) v.stopNavigation();
    this.path = null;
    this.swimGoal = null;
    this.move = null;
    this.forward = 0;
    this.rise = 0;
    this.hovering = false;
  }

  get navigating(): boolean {
    const v = this.steered;
    return v ? v.path !== null : this.path !== null || this.swimGoal !== null;
  }

  /** Is it swimming, and so navigating through water rather than along the bottom (vanilla Drowned.updateSwimming)? */
  get swimNav(): boolean {
    return this.def.swims && this.wantsToSwim && this.inWater;
  }

  /** The destination of the current path. */
  get pathEnd(): PathNode | null {
    const v = this.steered;
    const path = v ? v.path : this.path;
    return path ? path[path.length - 1] : null;
  }

  /** PathNavigation.tick: advance along the path and steer towards the next node. */
  /** Can a swimmer go there straight, through open water all the way? */
  private clearSwim(world: World, x: number, y: number, z: number): boolean {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z, n = Math.ceil(Math.hypot(dx, dy, dz) * 2), hw = this.width / 2, h = this.height;
    for (let i = 1; i <= n; i++) {
      const cx = this.x + dx * i / n, cy = this.y + dy * i / n, cz = this.z + dz * i / n;
      if (FLUID_KIND[world.getBlockOr(Math.floor(cx), Math.floor(cy + h / 2), Math.floor(cz), 0)] !== FLUID_WATER) return false;
      if (collectCollisions(world, { minX: cx - hw, minY: cy, minZ: cz - hw, maxX: cx + hw, maxY: cy + h, maxZ: cz + hw }).length) return false;
    }
    return true;
  }

  private followPath(world: World): void {
    const sg = this.swimGoal;
    if (sg) {
      // Out of the water, or there (vanilla WaterBoundPathNavigation), or stuck for 4 seconds: done.
      const d2 = (sg.x - this.x) ** 2 + (sg.y - this.y) ** 2 + (sg.z - this.z) ** 2;
      if (!this.swimNav || d2 < 1 || this.age - sg.since > 80) { this.swimGoal = null; this.move = null; this.forward = 0; return; }
      this.move = { x: sg.x, y: sg.y, z: sg.z, speed: sg.speed, jumping: false };
      return;
    }
    const path = this.path;
    if (!path) return;
    const w = this.width;
    const maxDist = w > 0.75 ? w / 2 : 0.75 - w / 2;
    while (this.pathIndex < path.length) {
      const [cx, cy, cz] = nodeCentre(path[this.pathIndex], w);
      if (Math.abs(this.x - cx) < maxDist && Math.abs(this.z - cz) < maxDist && Math.abs(this.y - cy) < 1) {
        this.pathIndex++;
        this.pathProgressTick = this.age;
        continue;
      }
      // At a run it may shoot past a step between two ticks: on to the next once it is behind it (vanilla shouldTargetNextNodeInDirection).
      const next = path[this.pathIndex + 1];
      if (this.def.wild && next && Math.abs(this.y - cy) < 1 && Math.abs(this.x - cx) < 1.5 && Math.abs(this.z - cz) < 1.5) {
        const [nx, , nz] = nodeCentre(next, w);
        if ((cx - this.x) * (nx - cx) + (cz - this.z) * (nz - cz) < 0) { this.pathIndex++; this.pathProgressTick = this.age; continue; }
      }
      break;
    }
    if (this.def.swimmer === 'fish' && this.inWater) {
      // vanilla WaterBoundPathNavigation.followThePath: cut straight to the farthest of the next six steps in a clear line.
      for (let i = Math.min(this.pathIndex + 6, path.length - 1); i > this.pathIndex; i--) {
        const [tx, ty, tz] = nodeCentre(path[i], w);
        if ((tx - this.x) ** 2 + (ty - this.y) ** 2 + (tz - this.z) ** 2 > 36 || !this.clearSwim(world, tx, ty, tz)) continue;
        this.pathIndex = i;
        this.pathProgressTick = this.age;
        break;
      }
    }
    if (this.pathIndex >= path.length) { this.stopNavigation(); return; }
    // Stuck (pushed against something, the world changed): give up after 4 seconds without progress.
    // (A turtle on land needs most of that for a single block: vanilla counts by speed.)
    if (this.age - this.pathProgressTick > (this.type === 'turtle' && !this.inWater ? 400 : 80)) { this.stopNavigation(); return; }
    const [cx, cy, cz] = nodeCentre(path[this.pathIndex], w);
    this.moveTo(cx, cy, cz, this.pathSpeed);
  }

  /**
   * vanilla Rabbit's jump and move controls: it sits on the ground for half a
   * second after landing (one tick when running for its life), then leaps
   * towards where it is going; it only gains ground in the air.
   */
  private tickHop(): boolean {
    const m = this.move;
    if (this.inWater || this.inLava) { this.hopGrounded = false; return true; }
    if (!this.onGround) { this.hopGrounded = false; return true; }
    if (!this.hopGrounded) {
      this.hopGrounded = true;
      this.hopDelay = m && m.speed >= 2.2 ? 1 : 10;
    }
    if (this.hopDelay > 0) this.hopDelay--;
    if (m && this.hopDelay === 0) {
      this.yaw = yawTowards(m.x - this.x, m.z - this.z);
      this.jumpRequested = true;
      this.hopped = true;
      return true;
    }
    this.forward = 0;
    this.speed = 0;
    return false;
  }

  /** vanilla Rabbit.getJumpPower: low hops when strolling, high ones up a block or against a wall. */
  private hopPower(): number {
    const m = this.move, next = this.path?.[this.pathIndex];
    if (this.horizontalCollision || (next && next.y > this.y + 0.5) || (m && m.y > this.y + 0.5)) return 0.5;
    return m && m.speed <= 0.6 ? 0.2 : 0.3;
  }

  /** MoveControl.tick. */
  private tickMove(): void {
    if (this.def.hops && !this.tickHop()) return;
    const s = this.strafing;
    if (s) {
      this.speed = s.speed * this.moveSpeed;
      this.forward = s.forward;
      this.strafe = s.strafe;
      this.strafing = null;
      return;
    }
    const m = this.move;
    this.strafe = 0;
    if (this.def.wild && !m) this.gather(0);
    if (this.slime) { this.tickSlime(this.slime); return; }
    if (this.def.swimmer) this.rise = 0;
    if (this.def.swims && this.underWater && this.wantsToSwim) { this.tickSwimMove(); return; }
    if (this.def.flySpeed > 0) { this.tickFlyMove(); return; }
    if (this.def.drifts) { this.forward = 0; return; }
    if (this.def.darts && this.inWater) { this.tickDart(); return; }
    if (this.type === 'turtle') { this.tickTurtle(); return; }
    if (this.def.swimmer && this.inWater) { this.tickSmoothSwim(); return; }
    if (!m) { this.forward = 0; return; }
    if (m.jumping) {
      this.speed = this.def.wild ? this.gather(m.speed) : m.speed * this.moveSpeed;
      this.forward = this.speed;
      if (this.onGround || this.inWater) this.move = null;
      return;
    }
    const dx = m.x - this.x, dz = m.z - this.z, dy = m.y - this.y;
    if (dx * dx + dy * dy + dz * dz < 2.5e-7) { this.forward = 0; this.move = null; return; }
    const heading = yawTowards(dx, dz);
    this.yaw = rotateTowards(this.yaw, heading, this.def.turn * DEG);
    this.speed = this.def.wild ? this.gather(m.speed) : m.speed * this.moveSpeed;
    // A heavy animal slows down to turn, or it would go round and round.
    if (this.def.turn < 90) this.speed *= Math.max(0.1, Math.cos(wrap(heading - this.yaw))) ** 0.5;
    this.forward = this.speed;
    // Jump up onto the next block (vanilla: more than a step higher and close by).
    if (!this.def.hops && dy > this.def.stepHeight && dx * dx + dz * dz < Math.max(1, this.width)) {
      this.jump();
      m.jumping = true;
    }
    if (this.path === null) this.move = null; // a one-off nudge, not a path
  }

  /**
   * How fast one of the wildlife goes now, wanting `want` times its walking
   * speed (SPRINT: all it can). It gathers speed, the heavier the slower,
   * and a sprint lasts only as long as its breath: then it trots until it
   * has got most of it back.
   */
  private gather(want: number): number {
    const d = this.def, k = this.effects.size ? speedMultiplier((id) => this.effects.get(id)) : 1, top = sprintSpeed(d.sprint), trot = Math.max(d.speed * 1.1, top * 0.72);
    const goal = Math.min(want * d.speed, this.winded ? trot : top);
    if (this.pace > trot * 1.02) { this.breath--; if (this.breath <= 0) this.winded = true; } else if (this.breath < d.stamina) { this.breath += 0.4; if (this.breath > d.stamina * 0.6) this.winded = false; }
    const up = top * (0.075 - d.steady * 0.045);
    this.pace += Math.max(-top * 0.12, Math.min(up, goal - this.pace));
    return this.pace * k;
  }

  /**
   * vanilla SlimeMoveControl: it turns where it wants to go, and only moves
   * while a hop lasts: on the ground it waits out its pause standing still.
   */
  /** A sulfur cube with a block in it bounces off floors, ceilings and walls. */
  private rebound(a: Archetype, came: readonly number[], stood: boolean): void {
    const hit = (now: number, was: number, least: number): number => {
      if (now !== 0 || Math.abs(was) < least) return now;
      this.bounced = Math.max(this.bounced, Math.abs(was) * a.bounce);
      return -was * a.bounce;
    };
    const up = came[1] < 0 && !stood && this.onGround ? hit(0, came[1], 0.12) : came[1] > 0 && this.vy === 0 ? hit(0, came[1], 0.12) : this.vy;
    this.vx = hit(this.vx, came[0], 0.05); this.vz = hit(this.vz, came[2], 0.05); this.vy = up;
    if (up > 0 && came[1] < 0) this.onGround = false;
  }
  /** Then gravity, and as much drag as its block leaves (vanilla attributes friction_modifier and air_drag_modifier). It never falls hard. */
  private settle(a: Archetype, world: World, slip: number): number {
    const keep = (was: number, by: number) => Math.max(0, 1 - (1 - was) * (1 + by));
    const k = this.onGround ? keep(slip * 0.91, a.grip) : keep(0.91, a.drag);
    this.vx *= k; this.vz *= k;
    this.vy = fallBy(this.vy, GRAVITY, this.effects.has('slow_falling'), this.effects.has('levitation') ? this.effects.get('levitation')!.amplifier + 1 : 0) * keep(0.98, a.drag);
    this.fallDistance = 0;
    this.underWater = this.eyesInWater(world);
    return 0;
  }

  private tickSlime(s: SlimeData): void {
    this.yaw = this.headYaw = rotateTowards(this.yaw, s.dir, 90 * DEG);
    const want = s.want;
    s.want = 0;
    this.speed = this.forward = want * this.moveSpeed;
    if (!want || !this.onGround) return;
    if (s.wait-- <= 0) { s.wait = s.pause; this.jump(); } else this.speed = this.forward = 0;
  }

  /**
   * vanilla FishMoveControl: with somewhere to go it gathers speed over a few
   * ticks, faces that way at once and slides up or down; else it hangs still.
   */
  private tickDart(): void {
    if (this.underWater) this.vy += 0.005;
    const m = this.move;
    if (!m) { this.speed = 0; this.forward = 0; return; }
    if (this.path === null) this.move = null;
    this.speed += (m.speed * this.moveSpeed - this.speed) * 0.125;
    const dx = m.x - this.x, dy = m.y - this.y, dz = m.z - this.z, d = Math.hypot(dx, dy, dz);
    if (Math.abs(dy) > 1e-4) this.vy += this.speed * (dy / d) * 0.1;
    if (Math.abs(dx) > 1e-4 || Math.abs(dz) > 1e-4) this.yaw = this.headYaw = rotateTowards(this.yaw, yawTowards(dx, dz), 90 * DEG);
    this.forward = this.speed;
  }

  /**
   * vanilla TurtleMoveControl: slow to gather speed, at half of it away from
   * home and on land, a third as a hatchling in the water.
   */
  private tickTurtle(): void {
    const h = this.home;
    if (this.inWater) {
      this.vy += 0.005;
      if (h && (h.x + 0.5 - this.x) ** 2 + (h.y + 0.5 - this.y) ** 2 + (h.z + 0.5 - this.z) ** 2 >= 256) this.speed = Math.max(this.speed / 2, 0.08);
      if (this.baby) this.speed = Math.max(this.speed / 3, 0.06);
    } else if (this.onGround) this.speed = Math.max(this.speed / 2, 0.06);
    const m = this.move;
    if (!m) { this.speed = 0; this.forward = 0; return; }
    if (this.path === null) this.move = null;
    const dx = m.x - this.x, dy = m.y - this.y, dz = m.z - this.z, d = Math.hypot(dx, dy, dz);
    if (d < 1e-5) { this.speed = 0; this.forward = 0; return; }
    if (Math.abs(dx) > 1e-4 || Math.abs(dz) > 1e-4) this.yaw = rotateTowards(this.yaw, yawTowards(dx, dz), 90 * DEG);
    this.speed += (m.speed * this.moveSpeed - this.speed) * 0.125;
    if (this.inWater) this.vy += this.speed * (dy / d) * 0.1;
    this.forward = this.speed;
  }

  /**
   * vanilla SmoothSwimmingMoveControl in water: buoyed up a little, it turns
   * at most 10 degrees a tick, tilts towards its goal and swims the way it points.
   */
  private tickSmoothSwim(): void {
    if (this.type === 'guardian' || this.type === 'elder_guardian') { this.tickGuard(); return; }
    const axolotl = this.type === 'axolotl'; // stronger and nimbler, and it hangs where it is
    if (!axolotl) this.vy += 0.005;
    const m = this.move;
    if (!m) { this.speed = 0; this.forward = 0; this.rise = 0; return; }
    if (this.path === null) this.move = null;
    const dx = m.x - this.x, dy = m.y - this.y, dz = m.z - this.z, across = Math.hypot(dx, dz);
    if (dx * dx + dy * dy + dz * dz < 2.5e-7) { this.forward = 0; this.rise = 0; return; }
    if (across > 1e-3) this.yaw = this.headYaw = rotateTowards(this.yaw, yawTowards(dx, dz), (axolotl ? 20 : this.def.wild ? Math.min(10, this.def.turn) : 10) * DEG);
    this.pitch = rotateTowards(this.pitch, Math.max(-85 * DEG, Math.min(85 * DEG, -Math.atan2(dy, across))), (this.def.wild ? Math.min(5, this.def.turn) : 5) * DEG);
    const k = axolotl ? m.speed * this.moveSpeed / this.def.speed : m.speed * this.moveSpeed * 10; // the attribute itself is 1
    this.speed = k * (axolotl ? 0.1 : this.def.family === 'nautilus' ? 0.011 : 0.02);
    this.forward = Math.cos(this.pitch) * k;
    this.rise = -Math.sin(this.pitch) * k;
    if (this.def.wild) { this.speed = (this.sprinting ? this.def.swim[1] : Math.min(1.1, m.speed) * this.def.swim[0]) / 200; this.forward = Math.cos(this.pitch); this.rise = -Math.sin(this.pitch); }
  }

  /** vanilla GuardianMoveControl: it wriggles forward, bobbing, the way it wants to go. */
  private tickGuard(): void {
    const m = this.move;
    if (!m) { this.speed = 0; this.forward = 0; this.rise = 0; return; }
    if (this.path === null) this.move = null;
    const dx = m.x - this.x, dy = m.y - this.y, dz = m.z - this.z, d = Math.hypot(dx, dy, dz) || 1;
    this.yaw = this.headYaw = rotateTowards(this.yaw, yawTowards(dx, dz), 90 * DEG);
    this.speed += (m.speed * this.moveSpeed - this.speed) * 0.125;
    this.forward = this.speed;
    const sway = Math.sin((this.age + this.id) * 0.5) * 0.05, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    this.vx += sway * c * 0.5; this.vz -= sway * s * 0.5;
    this.vy += Math.sin((this.age + this.id) * 0.75) * 0.05 * (0.5 + 0.5 * Math.abs(s + c)) * 0.5 + this.speed * (dy / d) * 0.1;
  }

  /**
   * vanilla FlyingMoveControl: no gravity while it has somewhere to go,
   * turning at most 90 degrees a tick, up or down as hard as forward.
   */
  private tickFlyMove(): void {
    const m = this.move;
    this.hovering = m !== null;
    this.rise = 0;
    if (!m) { this.forward = 0; return; }
    const dx = m.x - this.x, dy = m.y - this.y, dz = m.z - this.z;
    if (this.path === null) this.move = null;
    if (dx * dx + dy * dy + dz * dz < 2.5e-7) { this.forward = 0; return; }
    if (dx * dx + dz * dz > 1e-4) this.yaw = rotateTowards(this.yaw, yawTowards(dx, dz), 90 * DEG);
    this.speed = m.speed * (this.onGround ? this.moveSpeed : this.def.flySpeed);
    this.forward = this.speed;
    this.rise = dy > 0 ? this.speed : -this.speed;
  }

  /**
   * vanilla DrownedMoveControl: under water it rises a touch when its target
   * is above or it is heading for land, steers in three dimensions towards
   * the wanted spot, and sinks slowly when it has nowhere to go.
   */
  private tickSwimMove(): void {
    this.zeroSmallMotion();
    const m = this.move;
    const t = this.swimTargetY;
    if ((t !== null && t > this.y) || this.searchingForLand) this.vy += 0.002;
    if (!m) {
      this.speed = 0; this.forward = 0;
      if (!this.onGround) this.vy -= 0.008;
      return;
    }
    const dx = m.x - this.x, dy = m.y - this.y, dz = m.z - this.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-4) { this.forward = 0; this.move = null; return; }
    this.yaw = rotateTowards(this.yaw, yawTowards(dx, dz), 90 * DEG);
    this.speed += (m.speed * this.moveSpeed - this.speed) * 0.125;
    this.forward = this.speed;
    // Vanilla adds speed * dx * 0.005 sideways, so a far goal pulls harder.
    this.vx += this.speed * dx * 0.005;
    this.vy += this.speed * dy / d * 0.1;
    this.vz += this.speed * dz * 0.005;
    if (this.path === null && !this.swimGoal) this.move = null;
  }

  /** vanilla LivingEntity.aiStep: motion under 0.003 on an axis stops. */
  private zeroSmallMotion(): void {
    if (Math.abs(this.vx) < 0.003) this.vx = 0;
    if (Math.abs(this.vz) < 0.003) this.vz = 0;
    if (Math.abs(this.vy) < 0.003) this.vy = 0;
  }

  /** The height of the target it is chasing, if any (set by the manager for swimming). */
  swimTargetY: number | null = null;

  /** LookControl.tick plus the head-to-body clamp (vanilla max head turn 75 degrees). */
  private tickLook(): void {
    // vanilla FoxLookControl: asleep it does not look about, and a pounce sets its own pitch.
    if (this.sleeping || this.pouncing || this.faceplanted) { this.look = null; return; }
    if (this.def.swimmer && this.inWater && this.path) return; // it looks where it swims
    // The great swimmers steer by their heads, at their own slow pace: nothing may turn them back meanwhile.
    if (this.def.wild && this.def.swimmer === 'fish' && this.inWater && this.forward !== 0) { this.look = null; return; }
    const l = this.look;
    if (l && l.ticks > 0) {
      l.ticks--;
      const dx = l.x - this.x, dz = l.z - this.z, dy = l.y - this.eyeY;
      this.headYaw = rotateTowards(this.headYaw, yawTowards(dx, dz), l.yawSpeed);
      this.pitch = rotateTowards(this.pitch, -Math.atan2(dy, Math.hypot(dx, dz)), l.pitchSpeed);
    } else {
      this.look = null;
      this.headYaw = rotateTowards(this.headYaw, this.yaw, 10 * DEG);
      this.pitch = rotateTowards(this.pitch, 0, 10 * DEG);
    }
  }

  /** BodyRotationControl: the body follows the head when it stands still for a while. */
  private tickBody(dx: number, dz: number): void {
    const max = 75 * DEG;
    if (dx * dx + dz * dz > 2.5e-7) {
      this.headYaw = this.yaw + Math.max(-max, Math.min(max, wrap(this.headYaw - this.yaw)));
      this.lastStableHead = this.headYaw;
      this.headStableTime = 0;
      return;
    }
    if (Math.abs(wrap(this.headYaw - this.lastStableHead)) > 15 * DEG) {
      this.headStableTime = 0;
      this.lastStableHead = this.headYaw;
      this.yaw = this.headYaw - Math.max(-max, Math.min(max, wrap(this.headYaw - this.yaw)));
    } else if (++this.headStableTime > 10) {
      const f = Math.max(0, Math.min(1, (this.headStableTime - 10) / 10));
      const limit = max * (1 - f);
      this.yaw = wrap(this.headYaw - Math.max(-limit, Math.min(limit, wrap(this.headYaw - this.yaw))));
    }
    this.headYaw = wrap(this.headYaw);
  }

  /** The controls' part of a tick (vanilla Mob.serverAiStep after the goals). */
  tickControls(world: World): void {
    this.followPath(world);
    this.tickMove();
    this.tickLook();
    this.jumping = this.jumpRequested;
    this.jumpRequested = false;
    void world;
  }

  // --- Physics -------------------------------------------------------------

  /** Can the body move by (dx, dy, dz) without hitting anything (vanilla isFree)? */
  private isFree(world: World, dx: number, dy: number, dz: number): boolean {
    const h = this.width / 2;
    const box = { minX: this.x - h + dx, minY: this.y + dy, minZ: this.z - h + dz, maxX: this.x + h + dx, maxY: this.y + this.height + dy, maxZ: this.z + h + dz };
    return collectCollisions(world, box, []).length === 0 && !isInWater(world, { x: this.x + dx, y: this.y + dy, z: this.z + dz }, h) && !isInLava(world, { x: this.x + dx, y: this.y + dy, z: this.z + dz }, h);
  }

  private onClimbable(world: World): boolean {
    if (this.def.climbs && this.climbing) return true;
    return CLIMBABLE[world.getBlockOr(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z), 0)] === 1;
  }

  /** Add movement input to velocity in the facing frame (vanilla Entity.moveRelative). */
  private moveRelative(amount: number): void {
    let f = this.forward * 0.98, s = this.strafe * 0.98;
    let up = this.rise;
    const len2 = f * f + s * s + up * up;
    if (len2 < 1e-7) return;
    if (len2 > 1) { const l = Math.sqrt(len2); f /= l; s /= l; up /= l; }
    f *= amount; s *= amount;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.vx += -f * sin - s * cos;
    this.vz += -f * cos + s * sin;
    this.vy += up * amount;
  }

  /**
   * The rider's keys become its own (vanilla AbstractHorse.tickRidden,
   * getRiddenInput and executeRidersJump): it faces where the rider looks,
   * half as fast sideways and a quarter backwards, stands still while it
   * rears, and leaps when a charged jump is let go on the ground. In deep
   * water it swims with its back out.
   */
  private steer(world: World): void {
    if (this.type === 'happy_ghast') { steerHappyGhast(this); return; }
    if (this.def.family === 'nautilus') { steerNautilus(this); return; }
    const r = this.rideInput!, mount = this.steed!;
    this.yaw = this.headYaw = wrap(r.yaw);
    this.pitch = r.pitch * 0.5;
    if (LED_BY[this.type]) {
      // vanilla Strider and Pig.getRiddenInput and getRiddenSpeed, ItemBasedSteering: always onward after what hangs there, in spurts when it is waved.
      if (this.spurtFor > 0 && this.spurt++ > this.spurtFor) this.spurtFor = this.spurt = 0;
      const boost = this.spurtFor > 0 ? 1 + 1.15 * Math.sin(this.spurt / this.spurtFor * Math.PI) : 1;
      this.speed = mount.speed * (this.type === 'pig' ? 0.225 : this.cold ? 0.35 : 0.55) * boost;
      this.forward = 1; this.strafe = 0; this.jumping = false; this.leap = 0;
      return;
    }
    const dash = this.def.mount!.dash;
    // vanilla Camel.getRiddenSpeed: it gallops while its rider sprints, but not right after a dash.
    this.sprinting = !!dash && !!r.sprint && r.forward > 0 && this.dashWait === 0;
    this.speed = this.moveSpeed + (this.sprinting ? 0.1 : 0);
    this.jumping = false;
    this.forward = r.forward > 0 ? r.forward : r.forward * 0.25;
    this.strafe = r.strafe * 0.5;
    if (this.onGround && this.leap === 0 && this.standing && !this.rearSlide) this.forward = this.strafe = 0;
    if (this.kneel > 0) { this.forward = this.strafe = this.leap = 0; }
    if (dash) {
      if (this.leap > 0 && this.onGround && this.dashWait === 0) this.dash();
      this.leap = 0;
    }
    if (this.onGround) {
      this.leaping = false;
      if (this.leap > 0) {
        this.vy = mount.jump * this.leap;
        this.leapt = 'jump';
        this.leaping = true;
        this.onGround = false;
        if (this.forward > 0) {
          this.vx -= Math.sin(this.yaw) * 0.4 * this.leap;
          this.vz -= Math.cos(this.yaw) * 0.4 * this.leap;
        }
        this.leap = 0;
      }
    }
    // vanilla floatInWaterWhileRidden (1.21.11): up by 0.04 a tick wherever the water is deeper than 0.4.
    if (this.inWater && !this.def.undead && isInWater(world, { x: this.x, y: this.y + 0.4, z: this.z }, 0.1)) this.vy += 0.04;
  }

  /** vanilla Camel.executeRidersJump: a long, low bound where it is heading, and 55 ticks to catch its breath. */
  private dash(): void {
    const f = 22.2222 * this.leap * this.moveSpeed;
    this.vx -= Math.sin(this.yaw) * f;
    this.vz -= Math.cos(this.yaw) * f;
    this.vy += 1.4285 * this.leap * this.steed!.jump;
    this.onGround = false;
    this.dashWait = 55;
    this.leapt = 'dash';
    this.extraVersion++;
  }

  /** In the air after a jump its rider asked for. */
  get midLeap(): boolean { return this.leaping; }

  /**
   * Vanilla LivingEntity.aiStep + travel: jumping, then water, lava or
   * ground movement with block friction, gravity and drag. Returns how far
   * it fell this tick (for fall damage) when it landed.
   */
  travel(world: World): number {
    const h = this.width / 2;
    this.inWater = isInWater(world, this, h);
    this.inLava = !this.inWater && isInLava(world, this, h);
    if (this.jumpDelay > 0) this.jumpDelay--;
    if (this.ridden) this.steer(world);
    if (this.def.lavaWalker) this.inLava = false;
    if (this.jumping) {
      const cube = this.type === 'magma_cube';
      // vanilla MagmaCube.goDownInWater / jumpInLiquid: a leap out of lava, the higher the larger.
      if (cube && this.inLava) this.vy = 0.22 + slimeSize(this.variant) * 0.05;
      else if (this.inWater || this.inLava) this.vy += 0.04;
      else if (this.onGround && this.jumpDelay === 0) {
        this.vy = (this.def.hops ? this.hopPower() : cube ? JUMP_POWER + slimeSize(this.variant) * 0.1 : JUMP_POWER) * jumpFactor(world, this) + (this.effects.has('jump_boost') ? 0.1 * (this.effects.get('jump_boost')!.amplifier + 1) : 0);
        this.jumpDelay = 10;
        if (this.def.hops && this.forward > 0 && this.vx * this.vx + this.vz * this.vz < 0.01) {
          // vanilla Rabbit.jumpFromGround: a push forward from a standing start.
          this.vx -= Math.sin(this.yaw) * 0.1;
          this.vz -= Math.cos(this.yaw) * 0.1;
        }
      }
    } else this.jumpDelay = 0;
    const swimming = this.def.swims && this.underWater && this.wantsToSwim;
    // (A swimmer's move control already did this before steering, as vanilla aiStep does before serverAiStep.)
    if (!swimming) this.zeroSmallMotion();
    const oldY = this.y;
    const wasOnGround = this.onGround;
    const full = this.stuffing, came = full ? [this.vx, this.vy, this.vz] : null;
    if (this.def.drifts) {
      this.moveSelf(world); // vanilla Squid.travel: its own pulses are all that moves it
      this.fallDistance = 0;
    } else if (this.def.floats) {
      this.moveSelf(world);
      const k = this.inWater ? 0.8 : this.inLava ? 0.5 : 0.91;
      this.vx *= k; this.vy *= k; this.vz *= k;
      this.fallDistance = 0;
    } else if (swimming) {
      // vanilla Drowned.travel: swimming under water, no gravity, drag 0.9.
      this.moveRelative(0.01);
      this.moveSelf(world);
      this.vx *= 0.9; this.vy *= 0.9; this.vz *= 0.9;
      this.fallDistance = 0;
    } else if (this.def.swimmer && this.inWater) {
      // vanilla Frog.travel and AbstractFish.travel: drag 0.9; a fish hangs level, a frog drifts up.
      const fish = this.def.swimmer === 'fish';
      const turtle = this.type === 'turtle';
      this.moveRelative(turtle ? 0.1 : this.type === 'guardian' || this.type === 'elder_guardian' ? 0.1 : fish && !this.def.dolphin && !this.def.wild && this.def.family !== 'nautilus' ? 0.01 : this.speed);
      this.moveSelf(world);
      this.vx *= 0.9; this.vy *= 0.9; this.vz *= 0.9;
      // vanilla Turtle.travel: it sinks a little, but for the last of the way home.
      if (turtle && !(this.goingHome && this.home && (this.home.x + 0.5 - this.x) ** 2 + (this.home.y + 0.5 - this.y) ** 2 + (this.home.z + 0.5 - this.z) ** 2 < 400)) this.vy -= 0.005;
      if (fish) this.vy -= 0.005;
      else if (this.horizontalCollision && this.isFree(world, this.vx, this.vy + 0.6 - this.y + oldY, this.vz)) this.vy = 0.3;
      this.fallDistance = 0;
    } else if (this.inWater || this.inLava) {
      if (full?.floats && isInWater(world, { x: this.x, y: this.y + this.height * 0.45, z: this.z }, h)) this.vy += 0.05;
      this.moveRelative(0.02);
      this.moveSelf(world);
      const k = this.inWater ? 0.8 : 0.5;
      this.vx *= k; this.vy *= 0.8 * (this.inWater ? 1 : 0.625); this.vz *= k;
      this.vy -= this.inWater ? GRAVITY / 16 : GRAVITY / 4;
      // Climb out onto a bank (vanilla: free 0.6 above where the move would end).
      if (this.horizontalCollision && this.isFree(world, this.vx, this.vy + 0.6 - this.y + oldY, this.vz)) this.vy = 0.3;
      this.fallDistance = 0;
    } else {
      const slip = this.onGround ? groundSlipperiness(world, this) : 1;
      const friction = this.onGround ? slip * 0.91 : 0.91;
      this.moveRelative(this.onGround ? this.speed * (0.21600002 / (slip * slip * slip)) : this.ridden ? this.speed * 0.1 : AIR_SPEED);
      const climbing = this.onClimbable(world);
      if (climbing) {
        // vanilla handleOnClimbable: slow sideways, fall at most 0.15 a tick.
        this.vx = Math.max(-0.15, Math.min(0.15, this.vx));
        this.vz = Math.max(-0.15, Math.min(0.15, this.vz));
        this.vy = Math.max(this.vy, -0.15);
        this.fallDistance = 0;
      }
      this.moveSelf(world);
      if (full && came) { this.rebound(full, came, wasOnGround); return this.settle(full, world, slip); }
      const slowed = groundSpeed(world, this) * onSlime(world, this);
      this.vx *= slowed; this.vz *= slowed;
      // (Villagers keep climbing while their way goes on above them.)
      const onUp = climbing && this.usesLadders && (this.path?.[this.pathIndex]?.y ?? -Infinity) > this.y;
      if ((this.horizontalCollision || this.jumping || onUp) && climbing) this.vy = 0.2;
      // vanilla FlyingAnimal: the same drag upwards as sideways.
      this.vy = (this.hovering || this.aloft || this.def.hovers ? this.vy : fallBy(this.vy, GRAVITY, this.effects.has('slow_falling'), this.effects.has('levitation') ? this.effects.get('levitation')!.amplifier + 1 : 0)) * (this.discardFriction ? 1 : this.def.flySpeed > 0 ? friction : 0.98);
      if (!this.discardFriction) { this.vx *= friction; this.vz *= friction; }
      // Chickens flap their wings and drift down (vanilla Chicken.aiStep).
      // (A parrot heading down does so as fast as it climbs: braked too, it would hang in the air for ages.)
      if (this.def.flutters && !this.onGround && !this.hovering && this.vy < 0) this.vy *= 0.6;
    }
    if (this.def.lavaWalker) this.standOnLava(world);
    if (this.inWater && carryInBubbles(world, this, this.width / 2, this.height)) this.fallDistance = 0;
    this.sliding = !this.inWater && !this.def.floats && slideDown(world, this, this.width / 2, this.height);
    if (this.sliding) this.fallDistance = 0;
    this.underWater = this.eyesInWater(world);
    // Spiders cling to the wall they bump into (vanilla Spider.tick setClimbing).
    if (this.def.climbs) this.climbing = this.horizontalCollision && (!this.def.wild || treeBy(world, this)); // a leopard climbs trees only
    // Falling (vanilla Entity.checkFallDamage).
    const dy = this.y - oldY;
    if (this.inWater || this.effects.has('slow_falling') || this.effects.has('levitation')) this.fallDistance = 0;
    if (this.onGround) {
      const fell = !wasOnGround || this.fallDistance > 0 ? this.fallDistance : 0;
      this.fallDistance = 0;
      return fell;
    }
    if (dy < 0) this.fallDistance -= dy;
    return 0;
  }

  /**
   * Lava holds it up at half its height, as if it were a slab (vanilla
   * LiquidBlock.STABLE_SHAPE and Strider.floatStrider); from further down
   * it rises.
   */
  private standOnLava(world: World): void {
    const h = this.width / 2 - 1e-6, y = Math.floor(this.y + 1e-6);
    const lava = (x: number, cy: number, z: number) => FLUID_KIND[world.getBlockOr(x, cy, z, 0)] === FLUID_LAVA;
    for (let z = Math.floor(this.z - h); z <= Math.floor(this.z + h); z++) for (let x = Math.floor(this.x - h); x <= Math.floor(this.x + h); x++) {
      if (!lava(x, y, z)) continue;
      if (lava(x, y + 1, z)) { this.vy = this.vy * 0.5 + 0.05 + GRAVITY; this.fallDistance = 0; return; }
      const top = y + 0.5;
      if (this.y > top || this.vy > 0) continue;
      if (this.y < top - 0.1) this.y = Math.min(top, this.y + 0.1); else this.y = top;
      this.vy = 0; this.onGround = true; this.fallDistance = 0;
    }
  }

  /** The block it was caught in last tick (a sweet berry bush), or -1 (vanilla stuckSpeedMultiplier). */
  stuck = -1;
  /** Where it was at its last tick (vanilla xOld / zOld). */
  tickX = NaN;
  /**
   * Standing still in a world that stands still, nothing comes out different
   * from the tick before: what its body touches (`calmAt`) and where it goes
   * (`stillAt`) were worked out when the world was at this many changes, each
   * with the place and size it had then.
   */
  private calmAt = -1; private calmY = NaN; private calmHeight = 0;
  private stillAt = -1;
  private restX = NaN; private restY = NaN; private restZ = NaN; private restVy = 0;
  /** Are the results of the last tick's look at its surroundings still good? */
  sameAround(world: World): boolean { return this.calmAt === world.changes && this.x === this.tickX && this.y === this.calmY && this.z === this.tickZ && this.height === this.calmHeight && !this.inLava && this.fire <= 0 && !this.vehicle; }
  /** Its surroundings were just looked at and do nothing to it. */
  calmHere(world: World): void { this.calmAt = world.changes; this.calmY = this.y; this.calmHeight = this.height; }
  /** One tick of moving, unless it would only stand where it stands. */
  moveOn(world: World): number {
    const idle = this.onGround && this.vx === 0 && this.vz === 0 && this.forward === 0 && this.strafe === 0 && this.rise === 0 && !this.jumping && !this.ridden && !this.hovering && !this.aloft && this.effects.size === 0 && this.stuck < 0;
    if (idle && this.stillAt === world.changes && this.vy === this.restVy && this.x === this.restX && this.y === this.restY && this.z === this.restZ) { this.jumpDelay = 0; return 0; }
    const x = this.x, y = this.y, z = this.z, vy = this.vy, fell = this.travel(world);
    this.stillAt = idle && fell === 0 && x === this.x && y === this.y && z === this.z && vy === this.vy && this.vx === 0 && this.vz === 0 && this.onGround && !this.inWater && !this.inLava && !this.def.lavaWalker ? world.changes : -1;
    this.restX = this.x; this.restY = this.y; this.restZ = this.z; this.restVy = this.vy;
    return fell;
  }
  tickZ = NaN;

  /**
   * Move by the velocity with collision (vanilla Entity.move). Caught in a
   * bush, the move is slowed and the motion lost; afterwards it notes what it
   * is caught in now (foxes slip through bushes untouched, spiders through webs).
   */
  private moveSelf(world: World): void {
    let dx = this.vx, dy = this.vy, dz = this.vz;
    if (this.def.ghostly) { this.x += dx; this.y += dy; this.z += dz; this.onGround = false; this.horizontalCollision = false; return; }
    if (this.stuck >= 0) {
      const k = this.stuck * 3;
      if (this.effects.size && this.effects.has('weaving') && this.stuck === COBWEB) { dx *= WOVEN[0]; dy *= WOVEN[1]; dz *= WOVEN[2]; } else { dx *= STUCK[k]; dy *= STUCK[k + 1]; dz *= STUCK[k + 2]; }
      this.vx = this.vy = this.vz = 0;
      this.stuck = -1;
    }
    const go = () => moveBox(this, this.width / 2, this.height, world, dx, dy, dz, true, this.def.stepHeight);
    if (SNOW_FEET.has(this.type) || snowBoots(this.equipment.feet?.item)) onSnow(this.y, go); else go();
    this.stuck = stuckIn(world, this.x, this.y, this.z, this.width / 2, this.height, this.def.bushProof ? 'web' : this.def.webProof ? 'bush' : null);
    if (this.stuck >= 0) this.fallDistance = 0;
  }

  /** Movement done each tick after the AI (vanilla Mob.tickHeadTurn + body rotation). */
  turnBody(dx: number, dz: number): void {
    if (this.def.drifts || (this.def.swimmer === 'fish' && this.inWater)) return; // they turn as they swim
    this.tickBody(dx, dz);
  }

  /** Are its eyes under water (drowning)? */
  eyesInWater(world: World): boolean {
    const ey = this.eyeY;
    const id = world.getBlockOr(Math.floor(this.x), Math.floor(ey), Math.floor(this.z), 0);
    return FLUID_KIND[id] === FLUID_WATER;
  }

  /**
   * Is its head inside a block that suffocates (vanilla Entity.isInWall: a
   * solid, full one, so not glass or leaves)? Land that is not loaded yet
   * holds a mob back like rock, but does not hurt it.
   */
  inWall(world: World): boolean {
    if (this.def.ghostly) return false;
    const r = this.width * 0.4, y = Math.floor(this.eyeY);
    for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
      const id = world.getBlockOr(Math.floor(this.x + ox), y, Math.floor(this.z + oz), 0);
      if (IS_SOLID[id] && IS_OPAQUE[id] && COLLISION[id * 6 + 4] === 1) return true;
    }
    return false;
  }
}
