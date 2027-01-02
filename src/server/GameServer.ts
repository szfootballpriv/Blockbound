import { isFrame, isHung } from '../mobs/props';
import { placeProp, useOnProp } from './hangings';
import type { SoundName } from '../audio/names';
import { goTo, tellPlayers, watch, watchTick } from './watching';
import { cauldronHolds, dousedIn, ripen } from './restLife';
import { addInput, led, rideState, takeInput, wouldLead } from './mobs/reins';
import { END, OVERWORLD, isGround } from '../world/dimensions';
import { Maps } from './maps';
import { Waypoints } from './waypoints';
import type { Dimensions } from './Dimensions';
import type { SavedMob } from './mobs/Mob';
import { World } from '../world/World';
import {
  AIR, BLOCKS, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, IS_OPAQUE, IS_SOLID, CACTUS, FIRE_AGE, FLUID_LAVA, IS_REPLACEABLE,
  blockByName, getBlock,
} from '../world/blocks';
import { MAP_KINDS, type MapKind } from '../game/maps';
import * as B from '../world/blocks';
import { SHEEP_WOOL_COLOURS } from '../world/blocks';
import { givesWay, isLoose } from '../world/fluids';
import { BEET, growCropAt, TORCH } from '../world/crops';
import { bedPartnerStep, canSurvive, fullCube, partnerOf, sturdyTop } from '../world/rules';
import { isDay } from '../world/daytime';
import { WorldSim, type TimeState, type WeatherState } from './WorldSim';
import { BOX_SIZE, Inventory, copyStack, loadStacks, loadedTip, sameItem, type Hand, type ItemStack } from '../inventory/Inventory';
import { ARMOR_SLOTS, AXE_DISABLE_TICKS, CROSSBOW_SPEED, SHIELD_WEAR_FROM, attackStrengthDelay, getItem, itemForBlock, tipOf, type EffectId, type ItemDef } from '../inventory/items';
import { enchantLevel, enchantsOf, loadTicks, MENDING, bonusDamage, burnTicks, powerBonus, protection, sweepRatio, wearAfter, type TargetKind } from '../inventory/enchantments';
import { charge, jab, type Charge } from './spears';
import { drownedHurls, hurl, loyalHost, tridentHits, tridentLands, wet } from './trident';
import { SPIN_DAMAGE, mayHurl } from '../inventory/trident';
import { clipBlocks, SPECTRAL, SPECTRAL_TICKS } from './arrows';
import { afterHit, frostWalk, setAlight, targetKind } from './enchantHits';
import { FOE_TICKS, GROUND_VY, SHIELDED, attackPlayer, canSeeBox, shieldFaces, type Blow, type Hit, type WorldRules } from './pvp';
import type { Outfit } from '../net/wire';
import { blockedBy, lookOf, placementTarget, planPlacement } from './placement';
import { PLAYER_WAIT, Portals, type SavedPortal } from './portals';
import { BossBars } from './bossBars';
import { isWitherSkull } from './mobs/wither';
import { HELD_USES, begin, goOn, leftOff, openBook, signBook, turnState, writePages } from './handy';
import { pointAt } from '../inventory/bundles';
import { bottleBreath, breathBursts, endHost, inhale, partStruck, partTargets } from './endStrikes';
import { EndGates } from './endGates';
import { newcomerHost, witherRose } from './newcomers';
import { buildCopperGolem, chestVoice } from './copperWork';
import { STATUE_POSES } from '../world/copperBlocks';
import { caught } from './mobs/ravager';
import { SWALLOWABLE } from '../mobs/sulfurCube';
import { CHICK_OF, LED_BY, isFoe, STEW_FLOWERS } from '../mobs/defs';
import { TheEnd, type SavedEnd } from './end';
import { BlockUses } from './BlockUses';
import { Redstone } from './redstone/engine';
import { byHand, redstoneHost } from './redstone/host';
import { DX, DY, DZ, FACES, HEAD, KIND, PISTON, STRING } from '../world/signals';
import { alongTrack, climbs, IS_RAIL, railOf } from '../world/rails';
import { Trails, canTouch } from './lag';
import type { MoveGuard } from './moveGuard';
import { PlayerSync, type Step } from './playerSync';
import type { ClientMessage, Difficulty, FxKind, GameMode, MenuSnapshot, ServerMessage, StatsSnapshot, DamageCause } from '../game/protocol';
import { DIFFICULTIES, SLOT_OUTSIDE, mortal, type MobEvent } from '../game/protocol';
import type { GameRules } from '../game/gamerules';
import { ROCKET, WEAR_TICKS, carries, crashDamage } from '../player/glide';
import { flyRocket, lightHeld, setOff, shoot } from './fireworks';
import { inPowder, PLAYER_HEIGHT, PLAYER_WIDTH, RIDER_SINK, collectCollisions, eyeHeight, poseHeight, boxesIntersect, roomFor, fitsPose, fluidSurface, isClimbing, isInLava, isInWater, onSouls, stuckIn, byHoney, onto, softness } from '../player/physics';
import { blockXp, breakTicks, durabilityCost, lootFor, reachFor } from '../interaction/breaking';
import { raycast } from '../interaction/raycast';
import { besideMount } from './dismount';
import { MAX_Y, MIN_Y } from '../world/constants';
import { Random } from '../world/gen/random';
import { stemsOf } from './WorldSim';
import { Fishing, type Bobber } from './fishing';
import { EntityManager, PICKUP_DELAY_THROWN, type ItemEntity } from './entities';
import type { Arrow, ArrowTarget } from './arrows';
import type { Thrown } from './thrown';
import { BABY_START_AGE, bornAt, Mob } from './mobs/Mob';
import { bowPower } from './mobs/monsters';
import { newTraderClock, type TraderClock } from './mobs/trader';
import { canLeash, knotId } from './mobs/leash';
import { fireStateAt } from './fire';
import { explode, wholeOf, type Blast } from './explosions';
import { headOf, packMoving, type Moving } from '../world/moving';
import { BlockEntityManager, type Chest, type SavedBlockEntity } from './blockEntities';
import type { Hive } from './hive';
import { ChestMenu, CraftingMenu, FurnaceMenu, MerchantMenu, MountMenu, StonecutterMenu, type Menu, type MenuOwner } from './menus';
import { BeaconMenu, CrafterMenu } from './restMenus';
import { AnvilMenu, BrewingMenu, CartographyMenu, EnchantingMenu, GrindstoneMenu, LoomMenu, SmithingMenu } from './stationMenus';
import { ANVIL_WEAR_CHANCE, SHELF_SPOTS, shelfAt } from '../inventory/stations';
import { recipeById } from '../inventory/recipeBook';
import { compost, compostChance, emptyComposter } from './composting';
import { crush } from './anvils';
import { ORB_HALF, ORB_SIZE } from './xpOrbs';
import { addLevels, deathXp } from '../player/xp';
import { BYPASSES_ARMOR, EAT_TICKS, PlayerStats, deathMessage, type SurvivalEnv } from './PlayerStats';
import { MobManager } from './mobs/manager';
import { GUARDED } from './mobs/piglin';
import { spurt } from './mobs/nether';
import { validFloor } from './mobs/spawner';
import { CURRENT } from '../world/bubbles';
import { isPortal, portalAxis } from '../world/portalShape';
import type { MobPlayer } from './mobs/goals';
import { cartItem, type CartType } from '../mobs/carts';
import { CRAFTS } from '../mobs/crafts';
import { hullFits, waterLevel } from './mobs/craft';
import { BUCKETS, EGG_TYPES, bucketAge, bucketData, bucketVariant, damageAfterArmor, entityReach, playerAttackDamage, type MobType } from '../mobs/defs';
import { moonPhase, skyDarken, timeOfDay } from '../world/daytime';
import { SECRET, dataToShow } from '../world/blockData';
import { STIR, Sculk } from './sculk';
import { caveHost, groveHost, impaled, treadCaves } from './caveWorks';
import { flyEye, throwEye } from './eyes';
import { lastBreath, stirs } from './lastEffects';
import { SMASH_FROM, gust, smashDamage, smashed, softLanding } from './wind';
import { SHATTERS, potDrops } from './structureUses';
import { lidFree } from '../world/boxLid';
import { EFFECTS, FIRE_CAUSES, attackBonus, fallBy, instantAmount, PAST_RESISTANCE, resisted, UNDEAD_IMMUNE, type SavedEffect } from '../mobs/effects';
import { CLOUD_STRENGTH, type Breather } from './clouds';
import { ARROW_SCALE, POTIONS, potionItem, SPLASH_MIN_TICKS, SPLASH_RANGE, type PotionId } from '../inventory/potions';
import { MOON_BRIGHTNESS, localDifficulty } from '../mobs/difficulty';
import { CHUNK_SIZE, LAND_TOP } from '../world/constants';
import { JavaLand } from '../world/gen/java/land';
import { landKind, variantOf, type Variant } from '../world/gen/variants';
import { FLOWER_FOREST, PLAINS, biomeById } from '../world/biomes';
import { fertilizeBamboo, growSapling } from './plants';
import { fertilizeNether } from './netherPlants';
import { box, containerAt, Hoppers, type Container } from './containers';
import { stoke } from './mobs/cart';
import { Dispensers } from './redstone/dispensers';
import { Commands, type SavedCommands } from './commands/Commands';
import { CommandBlocks } from './commands/blocks';

/** Things a player did or that happened to them, for statistics. */
/** What has a lid, by the name of its sound. */
type LidKind = 'barrel' | 'shulker_box' | 'ender_chest' | ReturnType<typeof chestVoice>;
export type Deed = 'death' | 'playerKill' | 'mobKill' | 'break' | 'place';

/** Where someone comes back to life: a bed's head, or a respawn anchor. Without a dimension, the overworld (older saves). */
/** `forced`: given by a command, so no bed or anchor has to be there. */
const WIND_CHARGE = 'blockbound:wind_charge';
export interface SpawnPoint { x: number; y: number; z: number; dimension?: string; forced?: boolean }

/** The skeletons that shoot. */
/** What a ball of ice takes from whoever it hits. */
const ICE_BALL_HARM = 2;
const ARCHERS: ReadonlySet<string> = new Set(['skeleton', 'stray', 'bogged', 'parched']);

export interface ServerPlayer {
  id: string;
  /** Display name (death messages, later the player list). */
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  onGround: boolean;
  flying: boolean;
  sprinting: boolean;
  /** Crouching pose (sneak): lower eyes and box, uses items on menu blocks. */
  sneaking: boolean;
  gameMode: GameMode;
  /** May use operator actions (difficulty). The singleplayer host is an operator. */
  op: boolean;
  /** How much their commands may do: 0 what everyone may, 2 cheats, 3 what administrators may, 4 all (see commands/Commands.ts). */
  rank: number;
  /** Tags commands gave them. */
  tags: Set<string>;
  inventory: Inventory;
  /** What is in their ender chest, wherever one stands. */
  ender: { items: (ItemStack | null)[]; version: number; removed: boolean };
  stats: PlayerStats;
  breaking: { x: number; y: number; z: number; startTick: number; /** The same by the clock on the wall (ms). */ startAt?: number } | null;
  /** From how high up they were flung by a charge of wind or struck with a mace: a fall counts only below that. */
  liftedFrom: { y: number; tick: number } | null;
  /** Blocks it said it broke before their time had come: they break when it has. */
  late: { x: number; y: number; z: number; startTick: number; at: number; /** Which of their counted messages it was: not confirmed before it is done (see server/room.ts). */ n?: number }[];
  /** What came of their latest messages: the ids of the things it made, from `from` up to but not including `to`. Their page has shown those already (see net/shadow.ts). */
  made: { from: number; to: number; n: number; tick: number }[];
  /** Where it was at the last survival tick (vanilla xOld / zOld: thorny bushes hurt only while moving). */
  tickX: number;
  tickZ: number;
  /** The open container menu (2x2 inventory grid, crafting table or furnace). */
  menu: Menu | null;
  /** The chest or barrel they are looking into: where, for its lid's sound. */
  lid: { key: string; kind: LidKind; x: number; y: number; z: number } | null;
  /** Item in use (eaten, drawn, raised): its hand and slot, the item and ticks so far. */
  using: { hand: Hand; slot: number; item: string; ticks: number; charge?: Charge; /** Since when, by the clock on the wall (ms). */ since?: number } | null;
  /** Clothes other than the usual (the rival of the PvP mode). */
  skin?: 'rival';
  /** A companion in a world of one's own (src/buddies): the night does not wait for it to sleep. */
  helper?: boolean;
  /** How many ticks behind they see others (online). */
  lag: number;
  /** The tick whose picture of the others they have before them, as they say. */
  seen?: number;
  who?: [id: number, k: number];
  /** Online: their own tick, as of their last move, and where they were in the ticks before (which others see them in). */
  k?: number;
  steps?: Step[];
  /** Where they were when they last reached for what lies about. */
  reached?: { x: number; y: number; z: number };
  /** The clothes they chose, online. */
  outfit?: Outfit;
  /** The main hand is the left one. */
  lefty?: boolean;
  /** Parts of their skin's outer layer that they do not show. */
  bare?: number;
  /** The number attacks name this player by. */
  entityId: number;
  /**
   * A sprint hit uses the sprint up: it counts again only once the player
   * has stopped and started anew (vanilla: the server clears the flag and
   * hears of sprinting only when it changes). This is what W-tapping resets.
   */
  sprintSpent: boolean;
  /** Their wings stay shut (a server's rule after a fight). */
  wingless: boolean;
  /** Upward motion while in the air, from its moves (blocks a tick). */
  airVy: number;
  /** How far its last move went (vanilla getKnownMovement), and in which tick: what it throws or shoots has this motion as well. */
  motion: { x: number; y: number; z: number; tick: number };
  /** Ticks until the next experience orb is taken (vanilla takeXpDelay). */
  xpDelay: number;
  /** The block it last stepped onto. */
  lastCell: string;
  /** The structure one was last told to be in; undefined: told nothing yet. */
  /** The biome of the caves they were last told of (0: none). */
  cave?: number;
  place?: string | null;
  /** Tick a level-up last rang. */
  levelRang: number;
  /** Items that cannot be used until the given tick. */
  cooldowns: Map<string, number>;
  /** The same by the clock on the wall (ms), for those who play from elsewhere. */
  coolBy: Map<string, number>;
  /** The last player who hurt them, for the death message (vanilla CombatTracker). */
  foe: { name: string; tick: number } | null;
  /** Other players this one's client knows: entity id to the look last sent. */
  others: Map<number, { flags: number; look: string }>;
  /** Item entities this player's client knows about. */
  tracked: Set<number>;
  /** The head of the bed the player is lying in, or null. */
  sleeping: { x: number; y: number; z: number } | null;
  /** Which way the bed lies that they are in, foot to head. */
  bedYaw?: number;
  /** Ticks asleep, up to 100 (vanilla sleepCounter): the night passes when everyone reaches 100. */
  sleepTimer: number;
  /** The dimension it is in, or was last. */
  dimension: string;
  /** Came from another dimension, and its client has not said yet that it is here: until then what it asks for was meant for there, and nothing hurts it. The tick this ends at in any case, or 0. */
  unsettled: number;
  /** Ticks in a portal, and ticks until one takes them again. */
  portal: { time: number; wait: number };
  /** Ticks until a gateway takes them again, and where they were a tick ago. */
  gateRest: number;
  stepped?: { x: number; y: number; z: number };
  /** Flying on their wings, for so many ticks, with the speed the last one left them; lying flat, for that or for want of room; and until when rockets push them. */
  gliding: boolean;
  /** Sprints through the water, stretched out. */
  swimming: boolean;
  prone: boolean;
  /** Carried along by a trident with Riptide: for how many moves yet, and with which one. */
  spin: { left: number; slot: number; item: ItemStack; /** Their page has said that they do. */ seen: boolean; until: number } | null;
  glide: { ticks: number; vx: number; vz: number };
  rockets: number[];
  /** The mount they came through a portal with, to sit on again when they are there. */
  remount: number | null;
  /** Respawn point: the head of the bed last used, or null for the world spawn. */
  spawnPoint: SpawnPoint | null;
  /** Parrots riding along, at most two: left shoulder, then right (vanilla ShoulderEntityLeft/Right). */
  shoulders: SavedMob[];
  /** Tick the last one settled (vanilla timeEntitySatOnShoulder). */
  shoulderTick: number;
  /** The mob it rides, or null (see `mounted`). */
  riding: number | null;
  /** As a spectator: whose eyes they look out of. */
  watching: number | null;
  /** They have come home from the End before; and how many ticks longer nothing harms them while they read. */
  sawCredits: boolean;
  reading: number;
  /** Moves sent before the latest teleport are ignored (their `tp` is stale). */
  /** The tick their own game last said where they are. */
  stirred: number;
  teleportId: number;
  /** Ticks since the last attack or item switch (vanilla attackStrengthTicker, tracked by the server too). */
  attackTicker: number;
  /** What their fishing rod has out. */
  bobber?: Bobber | null;
  /** Item held last tick (switching items restarts the attack strength). */
  lastHeld: string | null;
  /** Last state sent, to send only changes. */
  sent: { /** Spawners it knows of, by place, and how much of each. */ spawners: Map<string, number>; /** What it knows blocks to keep. */ blockData: Map<string, number>; stats: StatsSnapshot | null; menuVersion: number; invDirty: boolean; menuDirty: boolean };
  send: (msg: ServerMessage) => void;
}

/** What of an ender chest is saved: nothing when there is nothing in it. */
export const savedEnder = (p: ServerPlayer): (ItemStack | null)[] | undefined => (p.ender.items.some((s) => s) ? p.ender.items.map((s) => (s ? copyStack(s) : null)) : undefined);

/** A new player record with default stats; the transport supplies `send`. */
export function createServerPlayer(init: {
  id: string; name?: string; x: number; y: number; z: number; yaw?: number; pitch?: number; flying?: boolean;
  gameMode: GameMode; op?: boolean; rank?: number; tags?: string[]; inventory?: Inventory; stats?: PlayerStats; send: (msg: ServerMessage) => void;
  spawnPoint?: SpawnPoint | null; ender?: (ItemStack | null)[]; sawCredits?: boolean; shoulders?: SavedMob[]; dimension?: string; portalWait?: number;
}): ServerPlayer {
  const inventory = init.inventory ?? new Inventory(), stats = init.stats ?? new PlayerStats();
  stats.burning = (ticks) => burnTicks(ticks, inventory.armor);
  return {
    id: init.id, name: init.name ?? 'Player', x: init.x, y: init.y, z: init.z, yaw: init.yaw ?? 0, pitch: init.pitch ?? 0,
    onGround: false, flying: init.gameMode === 'spectator' || (!!init.flying && init.gameMode === 'creative'), sprinting: false, sneaking: false, gameMode: init.gameMode, op: !!init.op, rank: init.rank ?? 0, tags: new Set(init.tags ?? []),
    inventory, stats, ender: { items: loadStacks(BOX_SIZE, init.ender), version: 0, removed: false }, breaking: null, late: [], made: [], liftedFrom: null, menu: null, lid: null, using: null,
    lag: 0, entityId: 0, sprintSpent: false, wingless: false, airVy: 0, motion: { x: 0, y: 0, z: 0, tick: 0 }, xpDelay: 0, lastCell: '', levelRang: -1000, cooldowns: new Map(), coolBy: new Map(), foe: null, others: new Map(),
    tracked: new Set(), sleeping: null, sleepTimer: 0, attackTicker: 0, tickX: NaN, tickZ: NaN, lastHeld: null, dimension: init.dimension ?? OVERWORLD.id, unsettled: 0, gateRest: 0, gliding: false, prone: false, swimming: false, spin: null, glide: { ticks: 0, vx: 0, vz: 0 }, rockets: [], portal: { time: 0, wait: Math.max(0, Math.min(PLAYER_WAIT, Math.floor(init.portalWait ?? 0) || 0)) }, remount: null, spawnPoint: init.spawnPoint ?? null, shoulders: (init.shoulders ?? []).slice(0, 2), shoulderTick: 0, riding: null, watching: null, sawCredits: !!init.sawCredits, reading: 0, stirred: 0, teleportId: 0, sent: { spawners: new Map(), blockData: new Map(), stats: null, menuVersion: -1, invDirty: true, menuDirty: false }, send: init.send,
  };
}

/** How fast a crossbow shoots a rocket (vanilla). */
const ROCKET_SPEED = 1.6;
/** One pearl in twenty lets an endermite out (vanilla ThrownEnderpearl.onHit). */
const MITE_CHANCE = 0.05;
const TOTEM = 'blockbound:totem_of_undying';
const PEARL = 'blockbound:ender_pearl';
const DIFFICULTY_SET: ReadonlySet<string> = new Set(DIFFICULTIES);
/** What a spectator may still send: moving and looking, closing screens, and operator settings. */
const SPECTATOR_MESSAGES: ReadonlySet<ClientMessage['t']> = new Set<ClientMessage['t']>(['move', 'closeInventory', 'leaveBed', 'respawn', 'setDifficulty', 'selectSlot', 'attack', 'spectate', 'placeBlock', 'lectern']);

/** Ticks it takes to eat or drink something up; what is neither never is. */
const mealTicks = (item: string): number => { const d = getItem(item); return d?.food ? d.food.ticks ?? EAT_TICKS : d?.use === 'drink' ? EAT_TICKS : Infinity; };
/** So many ticks more than were counted here somebody far away may say they held something: on the way one message can overtake the time of another. */
const HELD_SLACK = 4, MEAL_WAIT = 10;
/** So much sooner than it should (ms) something may be used again by somebody far away. */
const COOL_SLACK = 200;
/** So many blocks may wait for their time to break (see breakBlock). */
const MAX_LATE = 24;
/** What nobody may do while a match counts down. */
const FROZEN_MESSAGES: ReadonlySet<ClientMessage['t']> = new Set<ClientMessage['t']>(['attack', 'startUse', 'placeBlock', 'useItem', 'startBreak', 'breakBlock', 'extinguish', 'interact', 'drop']);

/** How far (horizontally) clients are told about dropped items (vanilla: 6 chunks). */
export const ITEM_TRACKING_RANGE = 96;
/** How far clients are told about mobs (vanilla tracking range: animals 10 chunks, monsters 8). */
export const MOB_TRACKING_RANGE = 128;
/** Seen and heard from much farther than the rest. */
const FAR_FX: ReadonlySet<FxKind> = new Set<FxKind>(['dragonGrowl', 'gatewayOpens']);
/** Menus close when the player is further than this from their block (vanilla 8). */
const MENU_RANGE = 8;
/** Natural ground the player may be (re)spawned on. */
/** Levels of an effect on a player (0: none). */
const levelOf = (p: ServerPlayer, id: EffectId): number => { const e = p.stats.effects.get(id); return e ? e.amplifier + 1 : 0; };
const isAxe = (item: string | undefined): boolean => !!item && getItem(item)?.tool?.kind === 'axe';
const SPAWN_GROUND = new Set([...B.GRASSES, B.SAND, B.RED_SAND, B.SNOW_BLOCK, B.DIRT, B.COARSE_DIRT, B.PODZOL, B.STONE, B.GRAVEL, B.TERRACOTTA_BLOCK]);

/**
 * The integrated (authoritative) game server. Every gameplay mutation -
 * breaking, placing, inventory moves, crafting, eating, damage - is validated
 * and applied here, never directly by client code. Nothing assumes a single
 * player: every player has their own stats, menu, tracked entities and
 * teleport counter, and a dedicated multiplayer server reuses this class with
 * network transports instead of direct callbacks.
 */
/** Can water or lava be poured where this block is? */
const takesFluid = (id: number): boolean => id === AIR || IS_REPLACEABLE[id] === 1 || FIRE_AGE[id] >= 0 || FLUID_KIND[id] !== 0;
/** Which way and how far Punch throws whoever an arrow hits (vanilla AbstractArrow.doKnockback). */
function shoved(a: Arrow): [number, number] {
  const l = Math.hypot(a.vx, a.vz);
  return l > 1e-9 ? [a.vx / l * 0.6 * a.punch, a.vz / l * 0.6 * a.punch] : [0, 0];
}

/** From how much of the usual distance a player is noticed: sneaking helps, and being invisible much more, the less armor there is to be seen (vanilla getVisibilityPercent). */
export function visibility(p: ServerPlayer): number {
  const worn = p.inventory.armor.filter(Boolean).length / 4;
  return (p.sneaking ? 0.8 : 1) * (p.stats.effects.has('invisibility') ? 0.7 * Math.max(0.1, worn) : 1);
}

export class GameServer {
  readonly players = new Map<string, ServerPlayer>();
  tickCount = 0;
  /** Fluids, neighbour updates, random ticks and weather. */
  readonly sim: WorldSim;
  /** Dust, switches, and all they work. */
  readonly redstone: Redstone;
  readonly hoppers: Hoppers;
  readonly dispensers: Dispensers;
  readonly commandBlocks: CommandBlocks;
  /** Signs, shelves, campfires, and what tools do to blocks. */
  readonly uses: BlockUses;
  readonly entities: EntityManager;
  readonly mobs: MobManager;
  readonly blockEntities: BlockEntityManager;
  /** What its land was made from, and by which version of the makers; none for one that was not made by them. */
  readonly land: { seed: number; version?: number; explored?: string };
  /** Works out the biomes of the caves, in worlds that have them (generator version 6 and later); made when first asked for. */
  private caves: JavaLand | null | undefined;
  /** What kind of world it is (world/gen/variants.ts). */
  get variant(): Variant { return variantOf(this.land.version ?? 0); }
  /** The biome of the caves at a block, where it is not that of the land above; 0: none. */
  below(x: number, y: number, z: number): number {
    if (this.caves === undefined) this.caves = this.world.dimension.id === OVERWORLD.id && this.variant.version >= 6 && !/flat|debug/.test(this.variant.kind) ? new JavaLand(this.land.seed, 6000, landKind(this.variant)) : null;
    if (!this.caves || y < MIN_Y || y >= LAND_TOP) return 0;
    return this.caves.layers(this.caves.near(Math.floor(x), Math.floor(z)))?.[(Math.floor(y) - MIN_Y) >> 2] ?? 0;
  }
  /** The biome of a block: the caves' own down there, else that of the land; -1 where there is no land yet. */
  biomeAt(x: number, y: number, z: number): number {
    const c = this.world.getChunk(Math.floor(x) >> 4, Math.floor(z) >> 4);
    return c ? this.below(x, y, z) || c.getBiome(Math.floor(x) & 15, Math.floor(z) & 15) : -1;
  }
  /** World spawn: new and respawning players appear here. */
  spawn: { x: number; y: number; z: number };
  /**
   * Ticks players have spent near each chunk (vanilla LevelChunk
   * inhabitedTime), keyed "cx,cz"; saved with the world. Local difficulty
   * grows with it.
   */
  readonly inhabited = new Map<string, number>();
  rng: Random;
  /** The server's dice. */
  readonly rand = (): number => this.rng.next();
  readonly fishing = new Fishing(this);
  /** Rules of a match, where there is one: what may be changed, and whether hits count yet. */
  rules: WorldRules | null = null;
  readonly playerSync = new PlayerSync(this);
  /** Positions whose removal must not drop loot (the other half of a broken double plant). */
  private noDrop = new Set<string>();
  private _difficulty: Difficulty;
  /** A locked difficulty cannot be changed (vanilla "Lock World Difficulty"; always locked in Hardcore). */
  difficultyLocked: boolean;
  /** Hardcore (vanilla): Hard difficulty for good, and a player who dies can only spectate. */
  hardcore: boolean;

  /** Checks what players say about where they are: set where they are not to be believed (online). */
  guard: MoveGuard | null = null;
  /** Where everyone was lately, for players on slow connections (only kept when they are elsewhere). */
  readonly trails = new Trails();
  /** Players can hurt each other (vanilla server property pvp). */
  get pvp(): boolean { return this.gamerules.get('pvp'); }
  set pvp(on: boolean) { this.gamerules.set('pvp', on); }
  /** The dead keep what they carry, experience included (vanilla game rule keepInventory). */
  get keepInventory(): boolean { return this.gamerules.get('keep_inventory'); }
  set keepInventory(on: boolean) { this.gamerules.set('keep_inventory', on); }
  /** Whoever keeps count of what players do, and tells others who died. */
  record: ((p: ServerPlayer, what: Deed, message?: string) => void) | null = null;

  /** One player hurt another. */
  onFight: ((p: ServerPlayer, by: { id: string; name: string }) => void) | null = null;
  /** Somebody died of what another player did to them, or while getting away from it. */
  onSlain: ((p: ServerPlayer, foe: string) => void) | null = null;
  /** Somebody used up the last life they had. */
  onLastLife: ((p: ServerPlayer) => void) | null = null;

  /** The other dimensions of its world, where it has any. */
  dimensions: Dimensions | null = null;
  readonly portals: Portals;
  /** End portals and gateways; and what is special about the End, there. */
  readonly gates: EndGates;
  readonly bars = new BossBars(this);
  readonly end: TheEnd | null;
  /** Places people want to find again: the same ones for all dimensions of a world. */
  readonly waypoints: Waypoints;
  /** The maps of a world. */
  readonly maps: Maps;
  /** Maces crafted in this world, and how many there may be (a rule of servers). One count for all dimensions. */
  readonly maces: { made: number; most: number; on?: (p: ServerPlayer, made: number, most: number) => void };
  /** Commands, game rules and scores: the same ones for all dimensions of a world. */
  readonly commands: Commands;
  get gamerules(): GameRules { return this.commands.rules; }

  constructor(readonly world: World, opts: {
    /** The server of the dimension that keeps the clock: this one is another dimension of the same world. */
    main?: GameServer;
    weather?: WeatherState; time?: TimeState; seed?: number; /** What its land was made from, when that is not `seed`. */ terrain?: number; spawn?: { x: number; y: number; z: number } | null;
    difficulty?: Difficulty; difficultyLocked?: boolean; hardcore?: boolean; inhabited?: Record<string, number>; trader?: TraderClock; portals?: SavedPortal[]; end?: SavedEnd; commands?: SavedCommands; /** Where structures may not be (WorldMeta.explored). */ explored?: string; /** How its land was made (what /locate needs to know). */ land?: number;
  } = {}) {
    this.commands = opts.main?.commands ?? new Commands(this, opts.commands);
    this.waypoints = opts.main?.waypoints ?? new Waypoints(this);
    this.maps = opts.main?.maps ?? new Maps(this);
    this.maces = opts.main?.maces ?? { made: 0, most: Infinity };
    this.land = { seed: opts.terrain ?? opts.seed ?? 1, version: opts.main?.land.version ?? opts.land, explored: opts.explored };
    for (const [k, v] of Object.entries(opts.inhabited ?? {})) if (/^-?\d+,-?\d+$/.test(k) && Number.isFinite(v) && v > 0) this.inhabited.set(k, Math.floor(v));
    this.hardcore = !!opts.hardcore;
    this._difficulty = this.hardcore ? 'hard' : opts.difficulty ?? 'normal';
    this.difficultyLocked = this.hardcore || !!opts.difficultyLocked;
    // (Before the simulation: what a signal does comes first, and then what falls off a wall.)
    this.redstone = new Redstone(world, redstoneHost(this));
    this.sim = new WorldSim(world, () => [...this.players.values()], opts.weather, opts.seed, opts.time, opts.main?.sim.time);
    this.sim.rules = this.gamerules;
    this.sim.onLightning = (x, y, z) => {
      // vanilla ServerLevel.tickThunder: sometimes a bolt burns nothing and leaves a skeleton horse standing there.
      if (this.mobs.spawning && this.rng.next() < this.localDifficultyAt(x, z) * 0.01) { this.mobs.setTrap(x + 0.5, y, z + 0.5); this.flash(x + 0.5, y, z + 0.5); }
      else this.lightning(...this.uses.rest.drawn(x, y, z));
    };
    this.sim.onFall = (x, y, z) => { this.entities.startFalling(x, y, z); };
    this.sim.onBreak = (x, y, z) => this.wreck(x, y, z);
    this.sim.caves.host = caveHost(this);
    this.sim.groves.host = groveHost(this);
    this.uses = new BlockUses(this);
    this.hoppers = new Hoppers(this);
    this.dispensers = new Dispensers(this);
    this.commandBlocks = new CommandBlocks(this);
    this.sim.onSwitch = (x, y, z) => this.redstone.resume(x, y, z);
    this.sim.onExplosive = (x, y, z) => this.lightTnt(x, y, z);
    this.sim.onCopper = (x, y, z, id) => this.uses.more.weather(x, y, z, id, this.rng);
    this.sim.onChorus = (x, y, z, did) => this.sound(`block.chorus_flower.${did === 'grew' ? 'grow' : 'death'}`, x + 0.5, y + 0.5, z + 0.5);
    this.sim.onSponge = (x, y, z, id) => this.uses.more.sponge(x, y, z, id);
    this.sim.onNest = (x, y, z) => {
      const h = this.blockEntities.hiveAt(x, y, z);
      // vanilla BeehiveDecorator: two or three bees, some way into their stay.
      if (h && h.bees.length === 0) for (let i = 2 + this.rng.nextInt(2); i > 0; i--) h.settle(this.mobs.unborn('bee', x, y, z), this.rng.nextInt(599));
      if (h) this.blockEntities.markDirty(h);
    };
    this.sim.onGhastling = (x, y, z, facing) => { this.mobs.hatchGhastling(x, y, z, B.TURN_OF[facing] * -Math.PI / 8 + Math.PI); this.fxAt('ghastling', x + 0.5, y + 0.5, z + 0.5); };
    this.sim.onHatch = (x, y, z) => { this.mobs.hatch(x, y, z); };
    this.sim.onSnifferEgg = (x, y, z, id, hatched) => {
      this.breakFx(x, y, z, id);
      this.sound(hatched ? 'block.sniffer_egg.hatch' : 'block.sniffer_egg.crack', x + 0.5, y + 0.5, z + 0.5, 0.7, 0.9 + Math.random() * 0.2);
      if (hatched) this.mobs.spawn('sniffer', x + 0.5, y, z + 0.5, Math.random() * Math.PI * 2).setGrowAge(bornAt('sniffer'));
    };
    this.sim.onHydration = (x, y, z) => this.sound('block.dried_ghast.transition', x + 0.5, y + 0.5, z + 0.5);
    this.sim.onEgg = (x, y, z, id, hatched) => { this.breakFx(x, y, z, id); this.sound(hatched ? 'entity.turtle.egg_hatch' : 'entity.turtle.egg_crack', x + 0.5, y + 0.2, z + 0.5, 0.7, 0.9 + Math.random() * 0.2); if (hatched) this.mobs.hatchTurtles(x, y, z, hatched); };
    this.sim.onPortalTick = (x, y, z) => {
      // vanilla NetherPortalBlock.randomTick: now and then a zombified piglin comes through on its own.
      if (!this.mobs.spawning || this.rng.nextInt(2000) >= DIFFICULTIES.indexOf(this._difficulty)) return;
      while (portalAxis(this.world.getBlock(x, y, z))) y--;
      if (!validFloor(this.world.getBlock(x, y, z)) || ![...this.players.values()].some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < 128 * 128)) return;
      this.mobs.spawnFinalized('zombified_piglin', x + 0.5, y + 1, z + 0.5, this.rng.next() * Math.PI * 2, 'structure').portalWait = 300;
    };
    this.sim.onDecay = (x, y, z, id) => { for (const st of lootFor(id, null, () => this.rng.next())) this.dropBlock(x, y, z, st); };
    this.sim.onWeatherChanged = (w) => {
      for (const p of this.players.values()) p.send({ t: 'weather', raining: w.raining, thundering: w.thundering });
    };
    this.sim.difficultyId = DIFFICULTIES.indexOf(this._difficulty);
    // Burnt blocks leave no loot.
    this.sim.removeWithoutLoot = (x, y, z) => {
      const k = `${x},${y},${z}`;
      this.noDrop.add(k);
      this.world.setBlock(x, y, z, AIR);
      this.noDrop.delete(k);
    };
    this.rng = new Random((opts.seed ?? 1) ^ 0x17e3);
    this.spawn = opts.spawn ?? { x: 0.5, y: 100, z: 0.5 };
    const rand = () => this.rng.next();
    this.entities = new EntityManager(world, rand, opts.main?.entities.ids);
    this.entities.fallHost = {
      crush: (e, dmg) => crush(this, e, dmg),
      landed: (e, x, y, z, broke) => B.stOf(e.block, 'spike') ? this.breakFx(x, y, z, e.block) : this.fxAt(broke ? 'anvilBreak' : 'anvilLand', x + 0.5, y + 0.5, z + 0.5),
      // vanilla PrimedTnt.explode; what it breaks is all there to be picked up.
      boom: (e) => { if (this.gamerules.get('tnt_explodes')) this.explode({ x: e.x, y: e.y + 0.0625 * 0.98, z: e.z, power: 4, spares: true, cause: 'explosion', by: this.thrower(e.litBy) }); },
    };
    this.entities.leaves = () => this.gamerules.get('entity_drops');
    this.heedRules();
    const seed = opts.seed ?? 1;
    this.mobs = new MobManager({
      world, rand, seed, terrain: opts.terrain ?? seed, below: (x, y, z) => this.below(x, y, z),
      players: () => this.mobPlayers(),
      player: (id) => { const p = this.players.get(id); return p ? this.mobPlayer(p) : null; },
      isDay: () => this.isDayNow(),
      skyDarken: () => Math.floor(skyDarken(timeOfDay(this.sim.time.day), this.sim.weather.raining ? 1 : 0, this.sim.weather.thundering ? 1 : 0)),
      rainingAt: (x, y, z) => this.sim.weather.raining && this.sim.precipitationAt(x, y, z) === 'rain' && this.world.getHeight(x, z) <= y,
      difficulty: () => this._difficulty,
      thundering: () => this.sim.weather.thundering,
      dropXp: (x, y, z, n) => this.entities.dropXp(x, y, z, n),
      killed: (id) => { const p = this.players.get(id); if (p) { this.commands.scores.count(p, 'totalKillCount'); this.record?.(p, 'mobKill'); } },
      fullMoon: () => moonPhase(this.sim.time.day) === 0,
      shoulder: (m) => this.takeOnShoulder(m),
      unseat: (m) => { for (const id of [...m.riders]) { const p = this.players.get(id); if (p) this.getOff(p); } },
      reseat: (m, riders) => { for (const id of riders) { const p = this.players.get(id); if (p) this.getOn(p, m); } },
      creative: (id) => this.players.get(id)?.gameMode === 'creative',
      arriving: (id) => { const p = this.players.get(id); return p ? p.unsettled > 0 || p.remount !== null : !!this.dimensions?.travelling(id); },
      ridersFell: (m, dmg) => { for (const id of [...m.riders]) { const p = this.players.get(id); if (p) this.damage(p, dmg, 'fall'); } },
      worldSpawn: () => this.spawn,
      attackPlayer: (m, p, ram) => this.mobAttack(m, p, ram),
      afterHit: (m, victim) => afterHit(this, m, victim, m.equipment.mainhand, true),
      heldBy: (id) => this.players.get(id)?.inventory.selectedStack() ?? null,
      holderPlayer: (id) => { const p = this.players.get(id); return !p ? null : p.stats.dead || p.gameMode === 'spectator' ? 'gone' : { x: p.x, y: p.y, z: p.z, riding: p.riding }; },
      shootArrow: (m, p, power) => this.mobShoot(m, p, power),
      hurlTrident: (m, p) => drownedHurls(this, m, p),
      spit: (m, p) => {
        // vanilla Llama.spit: from its mouth at a third of the way up the target, with a wide spread.
        const t = this.entities.spawnThrown('blockbound:llama_spit', m.x - Math.sin(m.yaw) * (m.width + 1) * 0.5, m.eyeY - 0.1, m.z - Math.cos(m.yaw) * (m.width + 1) * 0.5);
        t.owner = m.id;
        const dx = p.x - m.x, dz = p.z - m.z;
        t.shoot(dx, p.y + (p.height ?? 1.8) / 3 - t.y + Math.hypot(dx, dz) * 0.2, dz, 1.5, 10, () => this.rng.next());
      },
      fireball: (m, x, y, z, dx, dy, dz, big) => {
        const t = this.entities.spawnThrown('blockbound:fire_charge', x, y, z), d = Math.hypot(dx, dy, dz) || 1;
        t.fireball = big ? 'big' : 'small';
        t.owner = m.id;
        t.vx = dx / d * 0.1; t.vy = dy / d * 0.1; t.vz = dz / d * 0.1;
      },
      wind: (m, p) => {
        // vanilla Breeze Shoot: from its middle at the middle of whoever it is after, the straighter the harder the world.
        const y = m.y + m.height / 2 + 0.3, t = this.entities.spawnThrown(WIND_CHARGE, m.x, y, m.z);
        t.fireball = 'wind'; t.owner = m.id;
        t.shoot(p.x - m.x, p.y + (p.height ?? 1.8) * (p.riding === undefined ? 0.3 : 0.8) - y, p.z - m.z, 0.7, Math.max(0, 5 - DIFFICULTIES.indexOf(this._difficulty) * 4), () => this.rng.next());
      },
      ...endHost(this),
      ...newcomerHost(this),
      hurl: (id, vx, vy, vz) => { const p = this.players.get(id); if (p) this.fling(p, vx, vy, vz); },
      steadiness: (id) => { const p = this.players.get(id); return p ? p.inventory.armor.reduce((n, st) => n + (st ? getItem(st.item)?.armor?.steady ?? 0 : 0), 0) : 0; },
      throwPotion: (m, p, item) => {
        // vanilla Witch.performRangedAttack: a slow lob, higher the farther the target is.
        const t = this.entities.spawnThrown(item, m.x, m.eyeY - 0.1, m.z);
        t.owner = m.id;
        const dx = p.x - m.x, dz = p.z - m.z;
        t.shoot(dx, p.eyeY - 1.1 - t.y + Math.hypot(dx, dz) * 0.2, dz, 0.75, 8, () => this.rng.next());
      },
      sound: (name, x, y, z, volume, pitch) => this.sound(name, x, y, z, volume, pitch),
      moon: () => MOON_BRIGHTNESS[moonPhase(this.sim.time.day)],
      blast: (x, y, z, power) => this.explode({ x, y, z, power, spares: true, railsHold: true, cause: 'explosion' }),
      gather: (m) => { const h = m.hold!, me = box([h], () => { h.version++; }); if (!this.hoppers.pull(me, m.x, m.y, m.z, false)) this.hoppers.sweep(me, m); },
      runCart: (m) => this.commandBlocks.cart(m),
      cage: (c) => { c.tick(this.blockEntities.spawnerWorld!); },
      puff: (m) => this.fxAt('puff', m.x, m.y, m.z, Math.round(m.width * 10)),
      playerEffect: (id, effect, ticks, amplifier = 0) => { this.players.get(id)?.stats.addEffect(effect, ticks, amplifier); },
      frost: (m) => frostWalk(this, m, 1),
      zap: (m, id, amount, how = 'magic') => {
        const p = this.players.get(id);
        if (!p || p.stats.dead || p.gameMode === 'creative') return;
        p.stats.lastAttacker = m.displayName;
        this.damage(p, how === 'thorns' ? p.stats.scaleMobDamage(amount) : amount, how);
      },
      reads: (x, y, z) => this.redstone.outputChanged(x, y, z),
      emptied: (m, was) => { if (was.map && m.prop?.at) this.maps.unhung(was.map.id, ...m.prop.at); },
      splinters: (m) => this.fxAt('splinters', m.x, m.y + m.height / 1.5, m.z),
      dressed: (m, worn) => { const material = getItem(worn)?.armor?.material; if (material) this.fx('equip', m.x, m.y + 1, m.z, material); },
      broke: (x, y, z) => this.breakFx(x, y, z, this.world.getBlock(x, y, z)),
      shout: (x, y, z, dx, dy, dz, n) => this.fx('boom', x, y, z, `${dx.toFixed(3)},${dy.toFixed(3)},${dz.toFixed(3)}`, n),
      stirs: (m) => stirs(this, { x: m.x, y: m.y, z: m.z, height: m.height, has: (id) => m.effects.has(id) }),
      lastBreath: (m) => lastBreath(this, { x: m.x, y: m.y, z: m.z, height: m.height, has: (id) => m.effects.has(id) }),
      darken: (x, y, z, range) => this.uses.sculk.darken(x, y, z, range),
      chart: (kind, x, z) => (opts.main ? null : this.maps.chart(kind, x, z)), leads: (s) => this.maps.leads(s),
      died: (m, xp, by) => {
        const who = by !== null ? this.players.get(by) ?? null : null;
        this.uses.sculk.hear(STIR.die, m.x, m.y + m.height / 2, m.z, { player: who, mob: who ? null : m });
        return xp > 0 && this.uses.sculk.awake && this.uses.sculk.died(m, xp);
      },
      curse: (id) => { this.players.get(id)?.send({ t: 'curse' }); },
      jaws: (x, y, z, angle, wait) => this.fx('fangs', x, y, z, angle.toFixed(3), wait),
      trampleEgg: (x, y, z, chance) => this.trampleEgg(x, y, z, chance),
      treads: (x, y, z, feet) => this.sim.caves.underfoot(x, y, z, feet, this.mobs.griefing),
      impaled: (x, y, z, fell) => impaled(this, x, y, z, fell),
      axolotlHelps: (id) => { const st = this.players.get(id)?.stats; st?.addEffect('regeneration', Math.min(2400, (st.effects.get('regeneration')?.duration ?? 0) + 100), 0); },
      flash: (x, y, z) => this.flash(x, y, z),
      localDifficulty: (x, _y, z) => this.localDifficultyAt(x, z),
      spawnItem: (x, y, z, st, v, delay) => { this.entities.spawnItem(x, y, z, st, v, delay); },
      itemsTouching: (x0, y0, z0, x1, y1, z1) => this.entities.itemsTouching(x0, y0, z0, x1, y1, z1),
      itemTaken: (e, m, count) => this.mobTookItem(e as ItemEntity, m, count),
      doorProgress: (m, x, y, z, stage) => this.sendNear(x, y, z, 32, { t: 'blockCrack', id: m.id, x, y, z, stage }),
      doorBang: (x, y, z) => this.fxAt('doorBang', x + 0.5, y + 0.5, z + 0.5),
      breakDoor: (x, y, z) => this.zombieBreaksDoor(x, y, z),
      harvestBerries: (x, y, z) => this.harvestBerries(x, y, z),
      blockBroken: (x, y, z, block) => this.breakFx(x, y, z, block),
      allocId: () => this.entities.allocId(),
      raining: () => this.sim.weather.raining,
      beesStayHome: () => this.sim.weather.raining || !this.isDayNow(),
      hiveAt: (x, y, z) => this.blockEntities.hiveAt(x, y, z),
      hivesNear: (x, y, z, r) => {
        const d = (h: Hive) => (h.x + 0.5 - x) ** 2 + (h.y + 0.5 - y) ** 2 + (h.z + 0.5 - z) ** 2;
        return [...this.blockEntities.hives.values()].filter((h) => !h.full && d(h) <= r * r).sort((a, b) => d(a) - d(b));
      },
      enterHive: (m) => {
        const c = m.bee?.hive, h = c && this.blockEntities.hiveAt(c.x, c.y, c.z);
        if (!h || !h.enter(m, this.blockEntities.hiveHost!)) return false;
        this.blockEntities.markDirty(h);
        return true;
      },
      dayTime: () => this.sim.time.day,
      gameTime: () => this.sim.time.game,
      toggleDoor: (x, y, z) => { this.toggleDoor(x, y, z); },
      playerInBed: (x, y, z) => [...this.players.values()].some((p) => p.sleeping && p.sleeping.x === x && p.sleeping.y === y && p.sleeping.z === z),
      bedside: (x, y, z) => this.standUpPosition(x, y, z),
      compost: (x, y, z, item) => { const { used, grew } = compost(world, x, y, z, item, rand); if (used) this.composted(x, y, z, grew); return used; },
      composterTaken: (x, y, z) => { if (emptyComposter(world, x, y, z)) this.entities.popResource(x, y + 1, z, { item: 'blockbound:bone_meal', count: 1 }); },
      traderClock: { ...newTraderClock(), ...(Number.isFinite(opts.trader?.delay) && Number.isFinite(opts.trader?.chance) ? opts.trader : {}) },
      grew: (x, y, z) => this.fxAt('bonemeal', x + 0.5, y + 0.5, z + 0.5, 15),
    }, this.entities.removedThisTick);
    this.entities.mobs = this.mobs;
    this.entities.arrowHost = {
      rand,
      targets: (x0, y0, z0, x1, y1, z1, owner) => this.arrowTargets(x0, y0, z0, x1, y1, z1, owner),
      hit: (a, t, dmg) => this.arrowHit(a, t, dmg),
      landed: (a, ...at) => {
        this.uses.sculk.hear(STIR.land, at[0], at[1], at[2], { player: typeof a.owner === 'string' ? this.players.get(a.owner) ?? null : null, shot: true });
        this.arrowStruck(a);
        this.redstone.struck(a.groundX, a.groundY, a.groundZ, at, true);
        this.knocksDown(a.groundX, a.groundY, a.groundZ);
        if (a.fire > 0 && a.groundBlock === B.TNT && this.mayChange(a.groundX, a.groundY, a.groundZ)) this.detonate(a.groundX, a.groundY, a.groundZ, typeof a.owner === 'string' ? a.owner : null);
        // vanilla CampfireBlock.onProjectileHit: an arrow on fire lights one that is out.
        if (a.fire > 0) this.uses.kindle(a.groundX, a.groundY, a.groundZ);
      },
      rainingAt: (x, y, z) => this.sim.isRainingAt(x, y, z),
      ...loyalHost(this),
    };
    this.entities.orbHost = {
      rand,
      nearest: (x, y, z, range) => {
        let best: ServerPlayer | null = null, near = range * range;
        for (const p of this.players.values()) {
          if (p.gameMode === 'spectator' || p.stats.dead) continue;
          const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2;
          if (d < near) { near = d; best = p; }
        }
        return best && { x: best.x, y: best.y, z: best.z, eye: eyeHeight(best.sneaking, best.prone) };
      },
    };
    this.entities.cloudHost = {
      breathers: (...box) => this.breathers(...box),
      breathe: (c, who) => {
        const o = typeof who.id === 'number' ? this.mobs.mobs.get(who.id) : this.players.get(who.id);
        if (c.mix) {
          for (const e of c.mix) {
            const ticks = e.duration < 0 ? -1 : Math.floor(e.duration * CLOUD_STRENGTH[1]);
            if (o && ticks) ('inventory' in o ? o.stats : o).addEffect(e.id, ticks, e.amplifier);
          }
          return;
        }
        if (!c.potion) { inhale(this, c, who.id); return; }
        if (o) this.feel(o, c.potion, CLOUD_STRENGTH[0], this.thrower(c.owner), CLOUD_STRENGTH[1] / CLOUD_STRENGTH[0]);
      },
    };
    this.entities.thrownHost = {
      targets: (x0, y0, z0, x1, y1, z1, owner) => this.arrowTargets(x0, y0, z0, x1, y1, z1, owner),
      hitEntity: (t, target) => this.thrownHit(t, target),
      winds: () => this.windsAloft(),
      rocket: (t) => flyRocket(this, t),
      eye: (t) => flyEye(this, t),
      hitBlock: (t, x, y, z, nx, ny, nz) => {
        this.redstone.struck(x, y, z, [t.x, t.y, t.z], false);
        this.knocksDown(x, y, z);
        if (t.fireball === 'small' && this.world.getBlock(x, y, z) === B.TNT && (typeof t.owner === 'string' || this.mobs.griefing)) { this.detonate(x, y, z, typeof t.owner === 'string' ? t.owner : null); return; }
        // vanilla SmallFireball.onHitBlock: it sets fire to the side it hits.
        if (t.fireball !== 'small' || (typeof t.owner !== 'string' && !this.mobs.griefing)) return;
        const fx = x + nx, fy = y + ny, fz = z + nz, f = this.world.getBlockOr(fx, fy, fz, 1) === AIR ? fireStateAt(this.world, fx, fy, fz, 0) : -1;
        if (f >= 0) this.world.setBlock(fx, fy, fz, f);
      },
      broke: (t) => this.thrownBroke(t),
      bounces: (t, target) => {
        const m = target.kind === 'mob' ? this.mobs.mobs.get(target.id as number) : undefined;
        if (m?.type !== 'breeze' || t.fireball === 'wind') return false;
        this.sound('entity.breeze.deflect', m.x, m.y + 1, m.z);
        return true;
      },
    };
    this.mobs.rules = this.gamerules;
    this.portals = new Portals(this, opts.portals);
    this.entities.gates = this.gates = new EndGates(this);
    this.end = world.dimension.id === END.id ? new TheEnd(this, opts.end) : null;
    this.blockEntities = new BlockEntityManager(world);
    this.blockEntities.touched = (x, y, z) => this.redstone.outputChanged(x, y, z);
    this.blockEntities.runHoppers = (all) => this.hoppers.run(all);
    this.blockEntities.hiveHost = {
      world, rand,
      beesStayHome: () => this.sim.weather.raining || !this.isDayNow(),
      release: (bee) => this.mobs.load(bee),
      fx: (kind, x, y, z) => this.fx(kind, x, y, z),
    };
    this.blockEntities.spawnerWorld = {
      rand, peaceful: () => this._difficulty === 'peaceful',
      playerWithin: (x, y, z, r) => { for (const p of this.players.values()) if (!p.stats.dead && p.gameMode !== 'spectator' && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < r * r) return true; return false; },
      works: () => this.gamerules.get('spawner_blocks_work'),
      fits: (type, x, y, z) => this.mobs.roomFor(type, x, y, z) && this.mobs.spawner.fromSpawner(type, Math.floor(x), Math.floor(y), Math.floor(z)),
      nearby: (type, x, y, z, r) => { let n = 0; for (const m of this.mobs.mobs.values()) { const h = m.width / 2; if (m.type === type && !m.removed && m.x + h > x - r && m.x - h < x + 1 + r && m.z + h > z - r && m.z - h < z + 1 + r && m.y + m.height > y - r && m.y < y + 1 + r) n++; } return n; },
      hatch: (type, x, y, z) => { const m = this.mobs.spawnFinalized(type, x, y, z, rand() * Math.PI * 2, 'spawner'); this.mobEvent(m, 'poof'); return m.id; },
      lives: (id) => { const m = this.mobs.mobs.get(id); return !!m && !m.removed && !m.dead; },
    };
    this.blockEntities.spill = (x, y, z, s) => this.entities.popResource(x, y, z, s);
    this.blockEntities.boxed = (x, y, z, s) => this.dropBlock(x, y, z, s);
    this.blockEntities.humming = (x, y, z) => this.sound('block.beehive.work', x + 0.5, y, z + 0.5);
    if (!opts.main) this.blockEntities.charts = (to, x, z) => {
      if (to === 'on_treasure_maps') return this.maps.chart('treasure', x, z);
      if (!Object.hasOwn(MAP_KINDS, to)) return null;
      // (A camp's map leads to a camp in another land than its own.)
      const own = biomeById(this.world.getChunk(Math.floor(x) >> 4, Math.floor(z) >> 4)?.getBiome(Math.floor(x) & 15, Math.floor(z) & 15) ?? 0).name.slice('blockbound:'.length), kinds = Object.keys(MAP_KINDS) as MapKind[];
      let k = to as MapKind;
      if (MAP_KINDS[k].to === `abandoned_camp:${own}`) k = kinds[kinds.indexOf(k) + (k === 'windswept_camp' ? -1 : 1)];
      return this.maps.chart(k, x, z);
    };
    this.blockEntities.brewed = (x, y, z) => this.fxAt('brew', x + 0.5, y + 0.5, z + 0.5);
    this.blockEntities.spillXp = (x, y, z, n) => this.entities.dropXp(x + 0.5, y + 0.5, z + 0.5, n);
    this.blockEntities.rand = rand;
    // Entities and block entities live in chunks: restore on load, store on unload.
    world.onChunkAdded((c) => { this.entities.chunkLoaded(c); this.blockEntities.chunkLoaded(c); });
    world.onChunkRemoved((c) => { this.entities.storeInChunk(c, true); this.blockEntities.storeInChunk(c, true); });
    // Plants that lose their support or are washed away by water drop their loot.
    let portalOut = -1;
    world.onBlockChanged((ch) => {
      if (this.acting && this.uses?.sculk.awake && ch.id !== AIR && !FLUID_KIND[ch.id] && (ch.prev === AIR || FLUID_KIND[ch.prev]) && !getBlock(ch.id).name.endsWith('_wool')) this.uses.sculk.hear(STIR.place, ch.x + 0.5, ch.y + 0.5, ch.z + 0.5, { player: this.acting });
      // A portal goes out all at once: it is heard once.
      if (isPortal(ch.prev) && !isPortal(ch.id) && portalOut !== this.tickCount) { portalOut = this.tickCount; this.sound('block.portal.break', ch.x + 0.5, ch.y + 0.5, ch.z + 0.5); }
      if ((BLOCKS[ch.prev].bedPart === 'head' && ch.id !== ch.prev) || (B.ANCHOR_CHARGE[ch.prev] >= 0 && B.ANCHOR_CHARGE[ch.id] < 0)) this.bedRemoved(ch.x, ch.y, ch.z);
      const def = getBlock(ch.prev);
      if ((def.survive === 'none' && ch.prev !== B.COBWEB && !(FLUID_KIND[ch.id] && isLoose(ch.prev))) || FIRE_AGE[ch.prev] >= 0) return;
      if (def.survive === 'seagrass' && BLOCKS[ch.id].survive === 'seagrass') return; // grown taller
      if (ch.id !== AIR && FLUID_KIND[ch.id] !== FLUID_WATER) return;
      const k = `${ch.x},${ch.y},${ch.z}`;
      if (this.noDrop.delete(k)) return;
      // (Water takes them without a sound: vanilla FlowingFluid.beforeDestroyingBlock only drops them.)
      if (ch.id === AIR) this.breakFx(ch.x, ch.y, ch.z, ch.prev);
      if (def.survive === 'double_upper') return; // the lower half carries the loot
      for (const s of ch.prev === B.COBWEB ? [{ item: 'blockbound:string', count: 1 }] : lootFor(ch.prev, null, rand, true)) this.dropBlock(ch.x, ch.y, ch.z, s);
    });
  }

  /** Rules that something else has to be told of. */
  private heedRules(): void {
    const r = this.gamerules, wells = () => { this.world.noWells = !r.get('water_source_conversion'); this.world.lavaWells = r.get('lava_source_conversion'); };
    wells();
    r.heard.push((name, value) => {
      if (name === 'water_source_conversion' || name === 'lava_source_conversion') wells();
      else if (name === 'advance_time') for (const p of this.players.values()) this.sendTime(p);
      else if (name === 'immediate_respawn' || name === 'reduced_debug_info') for (const p of this.players.values()) p.send({ t: 'gamerule', name, value: !!value });
    });
  }

  /** Store every loaded chunk's entities and block entities before a save. */
  prepareSave(): void {
    for (const c of this.world.allChunks()) {
      this.entities.storeInChunk(c, false);
      this.blockEntities.storeInChunk(c, false);
    }
  }

  onDifficulty: ((d: Difficulty) => void) | null = null;
  get difficulty(): Difficulty {
    return this._difficulty;
  }

  /** Change the world difficulty for everyone (returns false when locked). */
  setDifficulty(d: Difficulty): boolean {
    if (this.difficultyLocked && d !== this._difficulty) return false;
    for (const s of this.family()) s.applyDifficulty(d);
    this.onDifficulty?.(d);
    return true;
  }
  private applyDifficulty(d: Difficulty): void {
    this._difficulty = d;
    this.sim.difficultyId = DIFFICULTIES.indexOf(d);
    for (const p of this.players.values()) {
      p.stats.difficulty = d;
      p.send({ t: 'difficulty', difficulty: d, locked: this.difficultyLocked });
    }
  }

  /** The servers of all dimensions of this world, this one included. */
  private *family(): Generator<GameServer> { if (this.dimensions) for (const r of this.dimensions.all) yield r.server; else yield this; }

  addPlayer(p: ServerPlayer): void {
    if (!p.entityId) p.entityId = this.entities.allocId();
    this.players.set(p.id, p);
    p.stats.saves = () => this.saved(p);
    p.dimension = this.world.dimension.id;
    // Whoever comes from another dimension knows nothing of this one yet.
    p.tracked.clear(); p.others.clear(); p.sent.spawners.clear(); p.sent.blockData.clear();
    p.sent.stats = null;
    p.lastCell = ''; p.tickX = p.tickZ = NaN; p.place = undefined; p.cave = 0;
    p.breaking = null; p.late.length = 0;
    p.portal = { time: 0, wait: p.portal.wait };
    this.end?.fight.forget(p.id);
    this.bars.forget(p.id);
    p.stepped = undefined;
    if (p.portal.wait > 0) p.send({ t: 'portalRest' });
    p.stats.difficulty = this._difficulty;
    p.send({ t: 'difficulty', difficulty: this._difficulty, locked: this.difficultyLocked });
    // A stack carried when the game was saved goes back into the inventory.
    const left = p.inventory.returnCursor();
    if (left > 0) this.markInv(p);
    // Stacks saved with nowhere to go land at the player's feet.
    for (const s of p.inventory.overflow.splice(0)) this.throwItem(p, s, true);
    p.send({ t: 'weather', raining: this.sim.weather.raining, thundering: this.sim.weather.thundering });
    this.sendTime(p, true);
    p.sent.invDirty = true;
    this.flush(p);
    if (p.stats.dead) p.send({ t: 'death', message: deathMessage(p.name, 'generic', 0), score: p.stats.xp.total });
  }

  removePlayer(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.closeMenu(p, false);
    this.leaveSeat(p);
    p.sleeping = null;
    this.uses.stop(id);
    this.gates.forget(id);
    this.end?.fight.forget(id);
    this.bars.forget(id);
    this.players.delete(id);
    this.playerSync.left(p);
  }

  /** (Whatever lights up or goes dark in the course of a tick is lit anew once, at its end.) */
  tick(): void {
    const { light } = this.world;
    light.hold();
    try { this.step(); } finally { light.release(); }
  }
  private step(): void {
    this.tickCount++;
    if (this.commands.main === this) this.commands.tick();
    this.redstone.tick();
    this.sim.tick();
    this.redstone.pistons.run();
    this.blockEntities.tick();
    this.uses.tick();
    this.portals.ready();
    this.entities.tick();
    this.fishing.tick();
    this.mobs.tick();
    this.redstone.pistons.advance();
    // Whoever has not moved treads on nothing new; now and then all are looked at, for what was put under them.
    const all = this.tickCount % 10 === 0;
    for (const e of this.redstone.host.weights()) if (all || !(e instanceof Mob) || e.x !== e.sentX || e.y !== e.sentY || e.z !== e.sentZ) this.redstone.tread(e);
    this.portals.tick();
    this.gates.tick();
    this.end?.tick();
    this.bars.tick();
    for (const p of this.players.values()) if (p.riding !== null) this.tickRider(p);
    if (this.tickCount % 20 === 0) { this.tickInhabited(); this.tellPlaces(); }
    if (this.world.border !== Infinity) for (const p of this.players.values()) if (!p.stats.dead) this.keepInside(p);
    for (const p of this.players.values()) this.tickPlayer(p);
    this.maps.tick(this);
    if (this.guard) {
      this.trails.record(this.tickCount, this.mobs.mobs.values());
      this.trails.record(this.tickCount, [...this.players.values()].map((p) => ({ id: p.entityId, x: p.x, y: p.y, z: p.z })));
      for (const p of this.players.values()) if (p.late.length) this.breakLate(p);
    }
    this.checkSleep();
    this.syncMobs();
    this.syncEntities();
    if (this.tickCount % 5 === 0) this.syncSpawners();
    if (this.tickCount % 2 === 0) this.syncBlockData();
    this.playerSync.tick();
    // The clock, once a second (vanilla ServerLevel sends time every 20 ticks).
    if (this.tickCount % 20 === 0) for (const p of this.players.values()) this.sendTime(p);
    for (const p of this.players.values()) this.flush(p);
  }

  private breakLate(p: ServerPlayer): void {
    const due = p.late.filter((l) => l.at <= this.tickCount), now = p.breaking;
    if (!due.length) return;
    p.late = p.late.filter((l) => l.at > this.tickCount);
    for (const l of due) {
      if (p.stats.dead || p.gameMode === 'spectator') continue;
      p.breaking = l;
      this.making(p, l.n, () => this.breakBlock(p, l.x, l.y, l.z, true));
    }
    p.breaking = now;
  }

  private sendTime(p: ServerPlayer, joins = false): void {
    p.send({ t: 'time', dayTime: this.sim.time.day, gameTime: this.sim.time.game, ...(this.gamerules.get('advance_time') ? {} : { held: true as const }), ...(joins ? { spawn: [Math.floor(this.spawn.x), Math.floor(this.spawn.z)] as [number, number] } : {}) });
  }

  /** The world begins somewhere else from now on (the /setworldspawn command). */
  setSpawn(x: number, y: number, z: number): void {
    this.spawn = { x, y, z };
    this.spawnMoved?.();
    for (const s of this.family()) for (const p of s.players.values()) this.sendTime(p, true);
  }
  spawnMoved: (() => void) | null = null;

  /** Set the day clock (the /time set command; tests). */
  setDayTime(day: number): void {
    this.sim.time.day = Math.max(0, Math.floor(day));
    for (const s of this.family()) for (const p of s.players.values()) this.sendTime(p);
  }

  /**
   * A lightning bolt (vanilla LightningBolt): on Normal and Hard it sets fire
   * where it strikes and to up to four cells around; it hurts and ignites
   * players within 3 blocks and burns up items. Everyone in range sees it.
   */
  lightning(x: number, y: number, z: number): void {
    const w = this.world;
    if (this._difficulty === 'normal' || this._difficulty === 'hard') {
      const light = (fx: number, fy: number, fz: number) => {
        if (w.getBlock(fx, fy, fz) !== AIR) return;
        const f = fireStateAt(w, fx, fy, fz, 0);
        if (f >= 0) w.setBlock(fx, fy, fz, f);
      };
      light(x, y, z);
      for (let i = 0; i < 4; i++) light(x + this.rng.nextInt(3) - 1, y + this.rng.nextInt(3) - 1, z + this.rng.nextInt(3) - 1);
    }
    this.uses.rest.struck(x, y - 1, z);
    const cx = x + 0.5, cz = z + 0.5;
    for (const p of this.players.values()) {
      if (p.stats.dead) continue;
      if (Math.abs(p.x - cx) <= 3.3 && Math.abs(p.z - cz) <= 3.3 && p.y + poseHeight(p.sneaking, p.prone) >= y - 3 && p.y <= y + 6 + 3) {
        if (p.gameMode !== 'creative') p.stats.ignite(160);
        this.damage(p, 5, 'lightning');
      }
    }
    // vanilla Entity.thunderHit, and what becomes of villagers, pigs, mooshrooms and creepers.
    for (const m of [...this.mobs.mobsNear(cx, y + 3, cz, 3, 6, 3)]) if (m.type !== 'villager' || this._difficulty !== 'peaceful') this.mobs.struck(m);
    for (const e of this.entities.items.values()) {
      if (Math.abs(e.x - cx) <= 3.3 && Math.abs(e.z - cz) <= 3.3 && e.y >= y - 3 && e.y <= y + 9) {
        this.entities.burnedThisTick.push(e.x, e.y, e.z);
        this.entities.remove(e);
      }
    }
    this.flash(cx, y, cz);
  }

  /** Show a bolt at (cx, y, cz) without its harm (vanilla LightningBolt.setVisualOnly). */
  private flash(cx: number, y: number, cz: number): void {
    const seed = this.rng.nextInt(0x7fffffff);
    for (const p of this.players.values()) {
      // Vanilla: everyone within render range sees the bolt (thunder is heard everywhere).
      if ((p.x - cx) ** 2 + (p.z - cz) ** 2 <= 512 * 512) p.send({ t: 'lightning', x: cx, y, z: cz, seed });
    }
  }

  /** Whose message is being seen to: what is heard meanwhile is their doing. */
  acting: ServerPlayer | null = null;
  /** `n`: which of their counted messages this is, for those who play from elsewhere. */
  handle(playerId: string, msg: ClientMessage, n?: number): void {
    const p = this.players.get(playerId);
    if (!p) return;
    this.acting = p;
    try { this.making(p, n, () => this.handleMessage(p, msg)); } finally { this.acting = null; }
    this.flush(p);
  }

  /** What this brings into the world is of a player's message `n`: they are told so, for they have seen it already. */
  private making(p: ServerPlayer, n: number | undefined, what: () => void): void {
    const { ids } = this.entities, from = ids.next;
    what();
    if (n === undefined || ids.next === from) return;
    p.made = p.made.filter((m) => m.tick > this.tickCount - 5);
    p.made.push({ from, to: ids.next, n, tick: this.tickCount });
  }
  private ownOf(p: ServerPlayer, id: number): { own?: number } {
    for (const m of p.made) if (id >= m.from && id < m.to) return { own: m.n };
    return {};
  }

  /** They took a slot of the hotbar while they could do nothing: their page must hear that it is still the other. */
  private unheard(p: ServerPlayer, msg: ClientMessage): void { if (msg.t === 'selectSlot') this.markInv(p); }

  private handleMessage(p: ServerPlayer, msg: ClientMessage): void {
    if (p.unsettled) {
      if (msg.t !== 'move' || (msg.tp ?? 0) !== p.teleportId) { this.unheard(p, msg); return; }
      p.unsettled = 0;
    }
    if (msg.t === 'command') { this.commands.typed(this, p, msg.text); return; }
    if (msg.t === 'suggest') { if (msg.text.length <= 256 || p.rank >= 2) this.commands.suggest(this, p, msg.id, msg.text); return; }
    if (p.stats.dead && msg.t !== 'respawn' && msg.t !== 'move' && msg.t !== 'closeInventory') { this.unheard(p, msg); return; }
    // A spectator only looks around: no breaking, placing, using, attacking, inventory or dropping.
    if (p.gameMode === 'spectator' && !SPECTATOR_MESSAGES.has(msg.t)) return this.reject(p, msg.t, 'spectating');
    if (this.rules?.clicked && (msg.t === 'placeBlock' || msg.t === 'startBreak') && this.inReach(p, msg.x, msg.y, msg.z, true) && this.rules.clicked(p, msg.x, msg.y, msg.z)) { this.unheard(p, msg); return this.reject(p, msg.t, 'taken'); }
    if (this.rules && FROZEN_MESSAGES.has(msg.t) && (this.rules.frozen || this.rules.frozenFor?.(p) || this.rules.mayAct?.(p, msg.t) === false)) { this.unheard(p, msg); return this.reject(p, msg.t, 'not yet'); }
    switch (msg.t) {
      case 'move':
        this.sees(p, msg);
        this.handleMove(p, msg);
        if (msg.k !== undefined) this.playerSync.moved(p);
        return;
      case 'ride':
        this.sees(p, msg);
        this.handleRide(p, msg);
        return;
      case 'mainHand': p.lefty = msg.left; return;
      case 'skinParts': p.bare = msg.hide; return;
      case 'selectSlot':
        p.inventory.select(msg.slot);
        if (p.using?.hand === 'main' && p.using.slot !== p.inventory.selected) this.stopUsing(p, false);
        return;
      case 'startBreak':
        if (this.inReach(p, msg.x, msg.y, msg.z, true)) { this.redstone.glow(msg.x, msg.y, msg.z); this.redstone.tap(msg.x, msg.y, msg.z); }
        if (mortal(p.gameMode) && this.world.getBlock(msg.x, msg.y, msg.z) === B.DRAGON_EGG && this.inReach(p, msg.x, msg.y, msg.z) && this.mayChange(msg.x, msg.y, msg.z)) { this.eggLeaps(msg.x, msg.y, msg.z); return; }
        p.breaking = { x: msg.x, y: msg.y, z: msg.z, startTick: this.tickCount, startAt: performance.now() };
        return;
      case 'extinguish':
        this.extinguish(p, msg.x, msg.y, msg.z);
        return;
      case 'abortBreak':
        p.breaking = null;
        return;
      case 'breakBlock':
        this.breakBlock(p, msg.x, msg.y, msg.z);
        return;
      case 'placeBlock':
        if (this.withHand(p, msg.hand, () => this.useOnBlock(p, msg.x, msg.y, msg.z, msg.face, msg.height, msg.across, msg.hand))) this.playerSync.event(p, msg.hand === 'off' ? 'swingOff' : 'swing');
        return;
      case 'setCommand': this.setCommand(p, msg); return;
      case 'setWaypoint': this.waypoints.put(p, msg); return;
      case 'waypoint': this.waypoints.handle(p, msg); return;
      case 'signText': this.uses.written(p, msg.x, msg.y, msg.z, msg.lines); return;
      case 'bookPages': writePages(this, p, msg.slot, msg.at, msg.pages, msg.total); return;
      case 'signBook': signBook(this, p, msg.slot, msg.title); return;
      case 'lectern': this.uses.lecterns.handle(p, msg.do, msg.page); return;
      case 'peek': this.peek(p, msg.x, msg.y, msg.z); return;
      case 'pickBlock':
        this.pickBlock(p, msg.x, msg.y, msg.z, msg.whole);
        return;
      case 'pickEntity': {
        // vanilla Entity.getPickResult: the egg of a creature, or the thing itself.
        const m = this.mobs.mobs.get(msg.id), q = m?.prop;
        // (A frame gives what is in it, a picture itself, a cushion its colour.)
        if (m && q && Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) < 10 && (q.item || q.colour)) { p.inventory.pick(q.item && isFrame(m.type) ? q.item.item : `blockbound:${q.colour}_cushion`, p.gameMode === 'creative'); this.markInv(p); return; }
        const item = m && (getItem(`blockbound:${m.type}_spawn_egg`) ? `blockbound:${m.type}_spawn_egg` : m.cart ? cartItem(m.type) : `blockbound:${m.type}`);
        if (m && item && getItem(item) && Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) < 10) { p.inventory.pick(item, p.gameMode === 'creative'); this.markInv(p); }
        return;
      }
      case 'openInventory':
        this.closeMenu(p, false);
        // In the saddle the inventory key opens the mount's (vanilla HasCustomInventoryScreen).
        if (!this.openMount(p, this.mounted(p))) this.openMenu(p, new CraftingMenu(this.menuOwner(p), 2));
        return;
      case 'inventoryClick':
        if (p.menu) {
          p.menu.click(msg.slot, msg.button, msg.shift);
          p.sent.menuDirty = true;
        } else if (msg.slot === SLOT_OUTSIDE) {
          const c = p.inventory.cursor;
          if (c) {
            if (msg.button === 0) { this.throwItem(p, c); p.inventory.cursor = null; } else { this.throwItem(p, copyStack(c, 1)); c.count--; if (c.count <= 0) p.inventory.cursor = null; }
          }
        } else p.inventory.click(msg.slot, msg.button, msg.shift);
        this.markInv(p);
        return;
      case 'inventoryKey':
        if (p.menu) { if (typeof msg.to === 'number') p.menu.swap(msg.slot, msg.to); else p.menu.throwOut(msg.slot, msg.to === 'all'); p.sent.menuDirty = true; this.markInv(p); }
        return;
      case 'bundlePick':
        if (p.menu) { p.menu.point(msg.slot, msg.index); p.sent.menuDirty = true; } else pointAt(p.inventory.slots[msg.slot] ?? null, msg.index);
        this.markInv(p);
        return;
      case 'menuButton':
        if (p.menu && Number.isInteger(msg.index)) { p.menu.choose(msg.index); p.sent.menuDirty = true; this.markInv(p); }
        return;
      case 'placeRecipe': {
        const r = recipeById.get(msg.id);
        if (r && p.menu instanceof CraftingMenu) { p.menu.placeRecipe(r, msg.most); p.sent.menuDirty = true; this.markInv(p); }
        return;
      }
      case 'closeInventory':
        this.closeMenu(p, false);
        this.returnCursor(p);
        return;
      case 'creativeSetSlot':
        if (p.gameMode !== 'creative') return this.reject(p, msg.t, 'not creative');
        p.inventory.setSlot(msg.slot, msg.stack);
        this.markInv(p);
        return;
      case 'creativeSetCursor':
        if (p.gameMode !== 'creative') return this.reject(p, msg.t, 'not creative');
        p.inventory.setCursor(msg.stack);
        this.markInv(p);
        return;
      case 'drop': {
        const inv = p.inventory, s = inv.selectedStack();
        if (!s) return;
        const n = msg.all ? s.count : 1;
        const thrown = copyStack(s, n);
        inv.removeFromSlot(inv.selected, n);
        this.throwItem(p, thrown);
        if (p.using?.hand === 'main' && !inv.selectedStack()) this.stopUsing(p, false);
        this.markInv(p);
        return;
      }
      case 'startUse':
        this.startUsing(p, msg.hand === 'off' ? 'off' : 'main');
        return;
      case 'swapHands':
        // vanilla handlePlayerAction: whatever was in use is let go.
        if (p.using) this.stopUsing(p, false);
        p.inventory.swapHands();
        this.markInv(p);
        return;
      case 'anvilName': if (p.menu instanceof AnvilMenu) { p.menu.rename(msg.name); p.sent.menuDirty = true; } return;
      case 'useItem':
        if (this.rules?.used) { const h = msg.hand === 'off' ? p.inventory.offhand : p.inventory.slots[p.inventory.selected]; if (h && this.rules.used(p, h.item)) { this.playerSync.event(p, msg.hand === 'off' ? 'swingOff' : 'swing'); return; } }
        if (Number.isFinite(msg.yaw) && Number.isFinite(msg.pitch) && this.withHand(p, msg.hand, () => this.useItem(p, msg.yaw, msg.pitch, msg.hand))) this.playerSync.event(p, msg.hand === 'off' ? 'swingOff' : 'swing');
        return;
      case 'stopUse':
        if (p.using) p.using.ticks = this.heldFor(p.using, msg.ticks);
        // Letting go of a drawn bow looses the arrow (vanilla releaseUsingItem); anything else is cancelled.
        if (p.using?.item === 'blockbound:bow') this.releaseBow(p);
        else if (p.using && getItem(p.using.item)?.use === 'hurl') hurl(this, p);
        else if (p.using && getItem(p.using.item)?.loads) this.loadCrossbow(p);
        else if (p.using && mealTicks(p.using.item) <= p.using.ticks) this.finishUsing(p);
        else if (p.using) this.stopUsing(p, false);
        return;
      case 'respawn':
        if (!p.stats.dead) return;
        this.respawn(p);
        // vanilla ServerGamePacketListenerImpl.handleClientCommand: in Hardcore the respawned player spectates.
        if (this.hardcore || p.stats.hearts <= 0) { this.setGameMode(p, 'spectator'); this.onLastLife?.(p); }
        return;
      case 'leaveBed':
        if (p.sleeping) this.wake(p, false);
        return;
      case 'stab': jab(this, p); break;
      case 'attack':
        if (p.gameMode === 'spectator') { watch(this, p, msg.id); return; }
        this.attackEntity(p, msg.id);
        return;
      case 'creditsRead': p.reading = 0; return;
      case 'spectate':
        if (p.gameMode !== 'spectator') return;
        if (msg.do === 'stop') watch(this, p, null);
        else if (msg.do === 'list') tellPlayers(this, p);
        else if (msg.id) goTo(this, p, msg.id);
        return;
      case 'interact':
        this.interactEntity(p, msg.id, msg.h);
        return;
      case 'swing':
        // A swing at the air restarts the attack strength, as on the client.
        p.attackTicker = 0;
        this.playerSync.event(p, 'swing');
        return;
      case 'setDifficulty':
        if (!p.op) { this.reject(p, 'setDifficulty', 'not an operator'); return; }
        if (!DIFFICULTY_SET.has(msg.difficulty) || !this.setDifficulty(msg.difficulty)) this.reject(p, 'setDifficulty', 'difficulty is locked');
        return;
    }
  }

  // --- Movement, falling and exhaustion -------------------------------------

  /** How much of a fall is felt on the block at someone's feet (vanilla fallOn: on hay and honey a fifth, on slime nothing). */
  private softness(p: ServerPlayer): number { return softness(onto(this.world, p), p.sneaking); }

  /** What a player says they had before them, and when that was. */
  private sees(p: ServerPlayer, m: { seen?: number; k?: number; who?: [number, number] }): void {
    if (m.seen !== undefined) p.seen = m.seen;
    // (Their count begins again with a new connection.)
    if (m.k !== undefined && (m.k > (p.k ?? -1) || m.k < p.k! - 200)) { if (m.k < (p.k ?? 0)) p.steps = undefined; p.k = m.k; }
    p.who = m.who;
  }

  private handleMove(p: ServerPlayer, msg: Extract<ClientMessage, { t: 'move' }>): void {
    if (![msg.x, msg.y, msg.z, msg.yaw, msg.pitch].every(Number.isFinite)) return;
    if ((msg.tp ?? 0) !== p.teleportId) return; // sent before a teleport
    p.stirred = this.tickCount;
    if (p.watching !== null) return;
    if (p.sleeping || p.riding !== null) { p.yaw = msg.yaw; p.pitch = msg.pitch; return; } // lying still in bed, or carried
    // Before a round begins everyone stays where they were put.
    if ((this.rules?.frozen || this.rules?.frozenFor?.(p)) && Math.hypot(msg.x - p.x, msg.z - p.z) > 0.5) { this.teleport(p, p.x, p.y, p.z); return; }
    if (this.guard) {
      if (p.stats.dead) { p.yaw = msg.yaw; p.pitch = msg.pitch; return; } // a body stays where it fell
      const from = { x: p.x, y: p.y, z: p.z }, put = this.guard.check(p, msg);
      if (put) {
        this.moved(p, msg, from);
        if (!p.stats.dead) this.guard.settle(p, () => this.teleport(p, put.x, put.y, put.z));
        return;
      }
    }
    this.moved(p, msg, p);
  }

  /** A player is where `msg` says; `from` is where it was. */
  private moved(p: ServerPlayer, msg: Extract<ClientMessage, { t: 'move' }>, from: { x: number; y: number; z: number }): void {
    const dx = msg.x - from.x, dy = msg.y - from.y, dz = msg.z - from.z;
    p.x = msg.x; p.y = msg.y; p.z = msg.z; p.yaw = msg.yaw; p.pitch = msg.pitch;
    p.onGround = msg.onGround;
    p.motion = { x: dx, y: dy, z: dz, tick: this.tickCount };
    p.flying = p.gameMode === 'spectator' || (msg.flying && p.gameMode === 'creative');
    if (p.stats.dead || p.gameMode === 'spectator') { p.gliding = p.prone = p.swimming = false; p.spin = null; return; }
    if (p.spin) { if (msg.spinning) { p.spin.seen = true; p.spin.left--; } else if (p.spin.seen) p.spin = null; if (p.spin && p.spin.left < 0) p.spin = null; }
    const creative = p.gameMode === 'creative';
    if (!msg.sprinting) p.sprintSpent = false;
    p.sprinting = !!msg.sprinting && !p.sprintSpent && p.stats.canSprint(creative);
    const inWater = isInWater(this.world, p, undefined, poseHeight(p.sneaking, p.prone));
    p.swimming = !!msg.swimming && inWater && p.sprinting && !p.flying;
    const glided = this.wing(p, msg, inWater);
    p.airVy = p.onGround ? GROUND_VY : p.gliding ? dy : fallBy(dy, 0.08, p.stats.effects.has('slow_falling'), p.stats.effects.has('levitation') ? p.stats.effects.get('levitation')!.amplifier + 1 : 0) * 0.98;
    p.sneaking = !!msg.sneaking && !p.flying && !p.prone;
    // Water and climbing vines break a fall, and so does a sweet berry bush (vanilla makeStuckInBlock resets it).
    if (p.liftedFrom && (p.onGround || p.flying || inWater)) softLanding(this, p);
    // (vanilla checkFallDistanceAccumulation: nobody falls who glides down gently.)
    if (glided && dy > -0.5 && p.stats.fallDistance > 1) p.stats.fallDistance = 1;
    const falling = p.stats.fallDistance;
    const caught = stuckIn(this.world, p.x, p.y, p.z, PLAYER_WIDTH / 2, poseHeight(p.sneaking, p.prone)) >= 0;
    const slides = dy < -0.04 && dy > -0.2 && !p.onGround && !p.flying && byHoney(this.world, p, PLAYER_WIDTH / 2, poseHeight(p.sneaking, p.prone));
    if (slides) this.smear(p);
    const fall = p.stats.updateFall(dy, p.onGround, { inWater: inWater || isClimbing(this.world, p) || caught || slides, flying: p.flying }, this.softness(p));
    // Landing on farmland can trample it back to dirt (vanilla FarmBlock.fallOn: chance fallDistance - 0.5).
    if (p.onGround && falling > 0.5) {
      const bx = Math.floor(p.x), by = Math.floor(p.y - 0.2), bz = Math.floor(p.z);
      if (B.FARMLAND_MOISTURE[this.world.getBlock(bx, by, bz)] >= 0 && this.rng.next() < falling - 0.5) this.sim.turnToDirt(bx, by, bz);
    }
    // Turtle eggs break underfoot: one time in 3 when landed on, one in 100 for each tick of walking over them unless sneaking.
    if (p.onGround && !p.flying) {
      const bx = Math.floor(p.x), by = Math.floor(p.y - 0.2), bz = Math.floor(p.z);
      if (B.EGG_STATE[this.world.getBlock(bx, by, bz)]) {
        if (falling > 0) this.trampleEgg(bx, by, bz, 3);
        if (!p.sneaking && (dx !== 0 || dz !== 0)) this.trampleEgg(bx, by, bz, 100);
      }
    }
    const spiked = p.onGround && falling > 0 ? impaled(this, p.x, p.y, p.z, falling) : 0;
    if (spiked > fall) { const far = p.stats.lastFall; this.damage(p, spiked, 'stalagmite'); p.stats.lastFall = far; }
    else if (fall > 0) {
      const lastFall = p.stats.lastFall;
      this.damage(p, fall, 'fall');
      p.stats.lastFall = lastFall;
    }
    if (glided) this.crash(p, dx, dz);
    if (creative) return;
    // Vanilla Player.checkMovementStatistics exhaustion (ignore implausible jumps such as teleports).
    const horiz = Math.hypot(dx, dz);
    if (horiz < 2) {
      if (inWater) p.stats.addExhaustion(0.01 * Math.hypot(horiz, dy));
      else if (p.sprinting && p.onGround) p.stats.addExhaustion(0.1 * horiz);
    }
    if (msg.jumped) p.stats.addExhaustion(p.sprinting ? 0.2 : 0.05);
  }

  /** Do their wings carry them, by what the server knows (vanilla canGlide)? */
  mayGlide(p: ServerPlayer): boolean { return !p.wingless && !p.onGround && !p.flying && p.riding === null && !p.stats.dead && !p.stats.effects.has('levitation') && carries(p.inventory.armor[1]); }

  /** Open wings, for as long as they say so and may; true for a tick that was spent on them. */
  private wing(p: ServerPlayer, msg: Extract<ClientMessage, { t: 'move' }>, wet: boolean): boolean {
    const was = p.gliding;
    p.gliding = !!msg.gliding && !wet && this.mayGlide(p);
    // Flat on their wings, and after that for as long as there is no room above them.
    // (And swimmers.)
    // (Somebody a block has come to stand in stays as they were: lying down would be no help.)
    p.prone = p.gliding || p.swimming || !!p.spin?.seen || (!p.flying && !roomFor(this.world, p, true) && (p.prone || roomFor(this.world, p, false, true)));
    if (p.gliding && !was) p.glide = { ticks: 0, vx: 0, vz: 0 };
    if (p.gliding && ++p.glide.ticks % WEAR_TICKS === 0) this.wearPiece(p, 1, 1);
    return p.gliding || was;
  }

  /** Into a wall on open wings: the speed lost to it hurts. */
  private crash(p: ServerPlayer, dx: number, dz: number): void {
    const g = p.glide, before = Math.hypot(g.vx, g.vz), h = PLAYER_WIDTH / 2, box = { minX: p.x - h, maxX: p.x + h, minY: p.y + 1e-3, maxY: p.y + poseHeight(p.sneaking, p.prone) - 1e-3, minZ: p.z - h, maxZ: p.z + h };
    const wall = (vx: number, vz: number): boolean => collectCollisions(this.world, { ...box, minX: box.minX + Math.min(0, vx), maxX: box.maxX + Math.max(0, vx), minZ: box.minZ + Math.min(0, vz), maxZ: box.maxZ + Math.max(0, vz) }, []).length > 0;
    g.vx = g.vx && wall(Math.sign(g.vx) * 0.01, 0) ? 0 : dx;
    g.vz = g.vz && wall(0, Math.sign(g.vz) * 0.01) ? 0 : dz;
    const hurts = crashDamage(before, Math.hypot(g.vx, g.vz));
    if (hurts <= 0 || before < 0.3 || (g.vx === dx && g.vz === dz)) return;
    this.sound(hurts > 4 ? 'entity.player.big_fall' : 'entity.player.small_fall', p.x, p.y, p.z);
    this.damage(p, hurts, 'flyIntoWall');
  }

  // --- Riding -----------------------------------------------------------------

  /** The mob a player rides, or null. */
  mounted(p: ServerPlayer): Mob | null {
    const m = p.riding !== null ? this.mobs.mobs.get(p.riding) : undefined;
    return m && m.riders.includes(p.id) ? m : null;
  }

  /** Climb on (vanilla doPlayerRide): the rider ends up looking the way the mount faces. */
  getOn(p: ServerPlayer, m: Mob): boolean {
    const seats = m.def.mount?.seats ?? 0;
    if (!m.alive || (m.passengers.length && !m.def.craft?.rows) || m.riders.length + m.passengers.length >= seats || (m.craft?.under && m.def.craft!.rows) || p.riding !== null || p.stats.dead || p.sleeping || p.gameMode === 'spectator') return false;
    this.closeMenu(p, false);
    if (p.using) this.stopUsing(p, false);
    p.breaking = null;
    m.eating = m.standing = false;
    // One that floats waits for its rider: from afar their first word takes a while, and it would have drifted on until then.
    if (m.type === 'happy_ghast' && m.riders.length === 0) m.vx = m.vy = m.vz = 0;
    m.riders.push(p.id);
    m.extraVersion++;
    if (m.riders.length === 1) this.mobs.takeReins(m);
    p.riding = m.id;
    p.gliding = p.prone = p.swimming = false; p.spin = null;
    if (!m.prop) { p.yaw = m.yaw; p.pitch = m.pitch; }
    p.sneaking = p.sprinting = p.flying = false;
    p.stats.fallDistance = 0;
    this.sitOn(p, m);
    p.send({ t: 'mount', id: m.id, seat: m.riders.length - 1, yaw: p.yaw, pitch: p.pitch });
    // (Who plays from afar takes the reins at once.)
    if (m.riders.length === 1 && wouldLead(m)) p.send({ t: 'rode', id: m.id, n: 0, s: rideState(m) });
    return true;
  }

  /** Let go of the mount without going anywhere. */
  leaveSeat(p: ServerPlayer): Mob | null {
    const m = p.riding !== null ? this.mobs.mobs.get(p.riding) ?? null : null;
    if (p.riding === null) return null;
    p.riding = null;
    if (m) {
      const i = m.riders.indexOf(p.id);
      if (i >= 0) m.riders.splice(i, 1);
      if (i === 0) { m.rideInput = null; m.reins = null; m.leap = 0; }
      m.extraVersion++;
      // Whoever sat behind moves up.
      m.riders.forEach((id, seat) => this.players.get(id)?.send({ t: 'mount', id: m.id, seat }));
    }
    p.stats.fallDistance = 0;
    p.send({ t: 'mount', id: null });
    return m;
  }

  /** Get off, beside the mount (vanilla stopRiding and dismountTo). */
  getOff(p: ServerPlayer, at?: { x: number; y: number; z: number }): void {
    const m = p.riding !== null ? this.mobs.mobs.get(p.riding) : undefined;
    if (p.riding === null) return;
    let to: { x: number; y: number; z: number } = m ? besideMount(this.world, m) : p;
    // (Who plays from afar stands there already, worked out from where they had steered it to; a stride from here that is as good.)
    if (at && m && Math.hypot(at.x - to.x, at.z - to.z) < 2.5 && Math.abs(at.y - to.y) < 1.6 && fitsPose(this.world, at, false) && !clipBlocks(this.world, m.x, m.y + m.height, m.z, at.x - m.x, at.y + 0.9 - m.y - m.height, at.z - m.z)) to = at;
    this.leaveSeat(p);
    this.teleport(p, to.x, to.y, to.z);
  }

  /** Put a rider where their seat is (a player sits 0.6 lower than their feet: vanilla Player vehicle attachment). */
  private sitOn(p: ServerPlayer, m: Mob): void {
    const s = m.seatAt(Math.max(0, m.riders.indexOf(p.id)));
    p.x = s.x; p.y = s.y - RIDER_SINK; p.z = s.z;
    p.onGround = m.onGround;
  }

  /** After the mounts have moved: riders go along, and get off a dead one or one that has taken them under water. */
  private tickRider(p: ServerPlayer): void {
    const m = this.mounted(p);
    if (!m || !m.alive) { this.getOff(p); return; }
    // vanilla Strider and Pig.getControllingPassenger: it goes where a warped fungus, or a carrot, on a stick leads it.
    const by = LED_BY[m.type];
    if (by && m.riders[0] === p.id) m.lured = p.inventory.selectedStack()?.item === by.stick || p.inventory.offhand?.item === by.stick;
    this.sitOn(p, m);
    // Who steers from afar works it out ahead of us, from this.
    if (m.reins && m.riders[0] === p.id && this.tickCount % 2 === 0) p.send({ t: 'rode', id: m.id, n: m.reins.n, ...(led(m) ? { s: rideState(m) } : {}) });
    p.stats.fallDistance = 0;
    // vanilla #dismounts_underwater: all but the skeleton horse. (And a submarine is made for it.)
    if (!m.def.undead && m.def.family !== 'nautilus' && !m.def.craft?.dives && this.survivalEnv(p).eyesInWater) this.getOff(p);
  }

  /** The rider's keys and view for this tick (vanilla ServerboundPlayerInput and MoveVehicle). */
  private handleRide(p: ServerPlayer, msg: Extract<ClientMessage, { t: 'ride' }>): void {
    if (![msg.forward, msg.strafe, msg.yaw, msg.pitch].every(Number.isFinite)) return;
    const m = this.mounted(p);
    if (!m) return;
    p.yaw = msg.yaw; p.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, msg.pitch));
    if (msg.sneak) { this.getOff(p, msg.at && [msg.at.x, msg.at.y, msg.at.z].every(Number.isFinite) ? msg.at : undefined); return; }
    if (m.riders[0] !== p.id) return;
    const unit = (v: number) => Math.max(-1, Math.min(1, v));
    const input = { forward: unit(msg.forward), strafe: unit(msg.strafe), yaw: p.yaw, pitch: p.pitch, sprint: !!msg.sprint, jump: !!msg.jump, down: !!msg.down, ...(msg.leap !== undefined ? { leap: msg.leap } : {}) };
    if (msg.n !== undefined && !m.cart) addInput(m, { ...input, n: msg.n }); else takeInput(m, input);
  }

  /** Look at a mount's gear and load (vanilla openCustomInventoryScreen): only a tame one, ridden by nobody else. */
  private openMount(p: ServerPlayer, m: Mob | null): boolean {
    if (m?.lifeless) {
      const hold = m.hold;
      if (!hold || !m.alive) return false;
      this.openMenu(p, new ChestMenu(this.menuOwner(p), [hold], () => m.alive && (p.riding === m.id || (m.x - p.x) ** 2 + (m.y - p.y) ** 2 + (m.z - p.z) ** 2 <= MENU_RANGE * MENU_RANGE), () => {}, m.customName ?? (m.craft && !m.def.craft!.rows ? 'Cargo Hold' : m.def.displayName)));
      return true;
    }
    if (!m || !m.steed || LED_BY[m.type] || m.type === 'happy_ghast' || !m.alive || !m.broken || m.baby || (m.isVehicle && !m.riders.includes(p.id))) return false;
    this.openMenu(p, new MountMenu(this.menuOwner(p), m, () => p.riding === m.id || (m.x - p.x) ** 2 + (m.y - p.y) ** 2 + (m.z - p.z) ** 2 <= MENU_RANGE * MENU_RANGE));
    return true;
  }

  // --- Survival ---------------------------------------------------------------

  /** What the player's body is touching, for damage and fire (vanilla baseTick checks). */
  survivalEnv(p: ServerPlayer): SurvivalEnv {
    const w = this.world;
    const ey = p.y + eyeHeight(p.sneaking, p.prone);
    const ex = Math.floor(p.x), eyb = Math.floor(ey), ez = Math.floor(p.z);
    const eyeId = w.getBlock(ex, eyb, ez);
    let eyesInWater = false;
    if (FLUID_KIND[eyeId] === FLUID_WATER) {
      const full = FLUID_KIND[w.getBlock(ex, eyb + 1, ez)] === FLUID_WATER;
      // vanilla LivingEntity.baseTick: there is air to breathe among bubbles.
      eyesInWater = !CURRENT[eyeId] && ey - eyb < (full ? 1 : fluidSurface(eyeId));
    }
    const h = PLAYER_WIDTH / 2;
    // Suffocation: a 0.8-wide slice at eye height inside a suffocating block (vanilla isInWall).
    let inWall = false;
    // (A sleeper lies on the bed with a tiny box: never inside a wall.)
    if (!p.sleeping && (!p.flying || p.gameMode !== 'creative')) {
      const r = h * 0.8;
      for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
        const id = w.getBlock(Math.floor(p.x + ox), eyb, Math.floor(p.z + oz));
        if (IS_SOLID[id] && IS_OPAQUE[id] && getBlock(id).collisionBox?.[4] === 1) { inWall = true; break; }
      }
    }
    // Cactus: any cactus cell overlapping the body (its collision box is inset, so touching counts).
    // Fire: any fire cell the body overlaps (vanilla entityInside).
    let touchingCactus = false, inFire = false, soulFire = false, thorns = false, campfire = 0, hotCauldron = false;
    const e = 1e-7;
    for (let y = Math.floor(p.y + e); y <= Math.floor(p.y + poseHeight(p.sneaking, p.prone) - e); y++) {
      for (let z = Math.floor(p.z - h + e); z <= Math.floor(p.z + h - e); z++) {
        for (let x = Math.floor(p.x - h + e); x <= Math.floor(p.x + h - e); x++) {
          const id = w.getBlock(x, y, z);
          if (id === CACTUS) touchingCactus = true;
          else if (FIRE_AGE[id] >= 0) { inFire = true; if (id === B.SOUL_FIRE) soulFire = true; }
          else if (B.BERRY_AGE[id] > 0) thorns = true;
          else if (B.CAMPFIRE_STATE[id]?.lit) campfire = Math.max(campfire, B.CAMPFIRE_STATE[id]!.soul ? 2 : 1);
          else if (B.IS_CAULDRON[id]) {
            const holds = cauldronHolds(id, y, p.y, p.y + poseHeight(p.sneaking, p.prone));
            if (holds === 'lava') hotCauldron = true;
            else if (holds && p.stats.fire > 0) { p.stats.fire = 0; if (this.mayChange(x, y, z) && p.gameMode !== 'adventure') dousedIn(w, x, y, z); }
          }
        }
      }
    }
    const headY = Math.floor(p.y + poseHeight(p.sneaking, p.prone));
    const inRain = this.sim.precipitationAt(ex, headY, ez) === 'rain' && w.getHeight(ex, ez) <= headY;
    // vanilla SweetBerryBushBlock.entityInside: a bush past its first stage hurts whoever moved in it this tick.
    const moved = Math.abs(p.x - p.tickX) >= 0.003 || Math.abs(p.z - p.tickZ) >= 0.003;
    p.tickX = p.x; p.tickZ = p.z;
    // Dry in a boat, and in a submarine there is air.
    const craft = p.riding !== null ? this.mounted(p)?.def.craft : undefined;
    if (craft?.dives) eyesInWater = false;
    return {
      eyesInWater, inWater: !craft && isInWater(w, p), inLava: !p.flying && (hotCauldron || isInLava(w, p)), inFire, soulFire, inRain: inRain && !craft?.dives, inWall: inWall && !craft && p.riding === null, touchingCactus,
      inThornyBush: thorns && moved,
      freezing: ((!p.flying && p.riding === null && inPowder(w, p)) || p.stats.effects.has('freezing')) && !p.inventory.armor.some((a) => /_leather_|:leather_/.test(a?.item ?? '')),
      // vanilla MagmaBlock.stepOn: not for those who tread carefully.
      campfire: enchantLevel(p.inventory.armor[3], 'frost_walker') ? 0 : campfire,
      hotFloor: p.onGround && !p.sneaking && !p.riding && w.getBlock(ex, Math.floor(p.y - 0.2), ez) === B.MAGMA_BLOCK && !enchantLevel(p.inventory.armor[3], 'frost_walker'),
      turtleShell: p.inventory.armor[0]?.item === 'blockbound:turtle_helmet',
      // vanilla decreaseAirSupply: with Respiration l, only one breath in l + 1 is used.
      spareAir: eyesInWater && this.rand() >= 1 / (enchantLevel(p.inventory.armor[0], 'respiration') + 1),
      belowWorld: p.y < MIN_Y - 64,
    };
  }

  /** Deal damage through the player's stats; reports it and handles death. */
  damage(p: ServerPlayer, amount: number, cause: DamageCause, from?: { x: number; z: number }): number {
    return this.strike(p, amount, cause, from).dealt;
  }

  /**
   * damage, telling what became of the hit (vanilla LivingEntity.hurtServer):
   * a raised shield facing where it came from takes all of it, and an axe
   * (`disables`, in ticks) knocks that shield aside.
   */
  strike(p: ServerPlayer, amount: number, cause: DamageCause, from?: { x: number; z: number }, disables = 0, pierces = false, breach = 0): Hit {
    // Only a snowball counts for something without hurting (vanilla #knocks_back_players_even_with_zero_damage).
    const none: Hit = { dealt: 0, fresh: false, blocked: false };
    const creative = p.gameMode === 'creative';
    // Spectators cannot be hurt by anything (vanilla Player.isInvulnerableTo).
    if (p.gameMode === 'spectator' || p.unsettled || p.reading > 0 || amount < 0 || (amount === 0 && cause !== 'thrown') || p.stats.immuneTo(cause, creative)) return none;
    if (this.rules && !this.rules.hurts(p)) return none;
    if ((cause === 'fall' && !this.gamerules.get('fall_damage')) || (cause === 'drown' && !this.gamerules.get('drowning_damage')) || (FIRE_CAUSES.has(cause) && !this.gamerules.get('fire_damage'))) return none;
    // vanilla Player.canHarmPlayer: nothing a team-mate does by hand or shoots.
    if (from && this.rules?.allied) {
      const by = from as { id?: unknown; inventory?: unknown; owner?: unknown; sentBy?: unknown }, who = by.inventory && typeof by.id === 'string' ? by.id : typeof by.owner === 'string' ? by.owner : typeof by.sentBy === 'string' ? by.sentBy : null;
      if (who !== null && who !== p.id && this.rules.allied(who, p.id)) return none;
      if (who !== null && who !== p.id) this.rules.touched?.(p, who);
    }
    const blocked = !!from && !pierces && SHIELDED.has(cause) && shieldFaces(p, from);
    if (cause === 'fallingAnvil' && p.inventory.armor[0]) { this.wearPiece(p, 0, Math.floor(Math.max(1, amount))); amount *= 0.75; } // vanilla #damages_helmet
    if (blocked) this.shieldTakes(p, amount, disables, p.stats.invulnerable <= 10);
    const absorb = (d: number) => resisted(BYPASSES_ARMOR.has(cause) ? d : this.armorAbsorb(p, d, breach), PAST_RESISTANCE.has(cause) ? undefined : p.stats.effects.get('resistance')) * (1 - protection(p.inventory.armor, cause));
    const { dealt, fresh } = p.stats.takeHit(blocked ? 0 : amount, cause, creative, absorb);
    if (dealt > 0 || (cause === 'thrown' && fresh && !blocked)) {
      this.playerSync.event(p, 'hurt');
      this.uses.sculk.hear(p.stats.dead ? STIR.die : STIR.hurt, p.x, p.y + 0.9, p.z, { player: p });
      // Getting hurt wakes a sleeper (vanilla LivingEntity.hurt).
      if (p.sleeping) this.wake(p, false);
      this.releaseShoulders(p); // vanilla Player.hurt
      const dir = from ? Math.atan2(from.z - p.z, from.x - p.x) * 180 / Math.PI : undefined;
      p.send({ t: 'hurt', amount: dealt, cause, dir });
      const bearer = { x: p.x, y: p.y, z: p.z, height: poseHeight(p.sneaking, p.prone), has: (id: EffectId) => p.stats.effects.has(id), player: true };
      if (dealt > 0 && p.stats.effects.size) stirs(this, bearer);
      if (p.stats.dead) {
        if (p.stats.effects.size) lastBreath(this, bearer);
        // Whoever dealt the last blow, or shot it, did it, even when it was the only one.
        const by = from as { id?: unknown; name?: string; inventory?: unknown; owner?: unknown; ownerName?: string } | undefined;
        const who = by && (by.inventory && typeof by.id === 'string' ? { id: by.id, name: by.name! } : typeof by.owner === 'string' && by.ownerName ? { id: by.owner, name: by.ownerName } : null);
        if (who && who.id !== p.id) p.foe = { name: who.name, tick: this.tickCount };
        this.die(p);
      }
    }
    return { dealt, fresh, blocked };
  }

  /** A shield takes a hit: it wears by 1 + the damage from 3 up, and breaks when it runs out. */
  private shieldTakes(p: ServerPlayer, amount: number, disables: number, fresh: boolean): void {
    const u = p.using!;
    // Silent on what comes within the half second after the last hit (vanilla BlocksAttacks.onBlocked: only for a hit of its own).
    if (fresh) this.fxAt('shieldBlock', p.x, p.y + 1, p.z);
    if (amount >= SHIELD_WEAR_FROM) this.damageItemIn(p, u.slot, 1 + Math.floor(amount));
    if (!p.inventory.at(u.slot)) { this.stopUsing(p, false); this.fxAt('shieldBreak', p.x, p.y + 1, p.z); }
    if (disables > 0) {
      this.setCooldown(p, u.item, disables);
      if (p.using) this.stopUsing(p, false);
      this.fxAt('shieldBreak', p.x, p.y + 1, p.z);
    }
  }

  /** Keep an item from being used for a while (vanilla ItemCooldowns). */
  setCooldown(p: ServerPlayer, item: string, ticks: number): void {
    if (ticks > 0) { p.cooldowns.set(item, this.tickCount + ticks); p.coolBy.set(item, performance.now() + ticks * 50); } else { p.cooldowns.delete(item); p.coolBy.delete(item); }
    p.send({ t: 'cooldown', item, ticks });
  }
  /** Must it still rest? (For those far away also by the clock on the wall, and not to the moment: two messages need not take equally long.) */
  private cooling(p: ServerPlayer, item: string): boolean {
    return (p.cooldowns.get(item) ?? 0) > this.tickCount && !(this.guard && performance.now() > (p.coolBy.get(item) ?? Infinity) - COOL_SLACK);
  }

  /**
   * Push a player (vanilla LivingEntity.knockback, once for each push, then
   * ClientboundSetEntityMotionPacket). The server does not know how its
   * players steer: to it one on the ground stands still, and one in the air
   * only rises or falls. The push therefore replaces whatever running the
   * player was doing. (x, z) points towards where the push comes from.
   */
  knock(p: ServerPlayer, ...pushes: { strength: number; x: number; z: number; lift?: number }[]): void {
    let vx = 0, vz = 0, vy = p.onGround ? GROUND_VY : p.airVy;
    const firm = (1 - p.inventory.armor.reduce((n, s) => n + ((s && getItem(s.item)?.armor?.steady) || 0), 0)) * (this.rules?.sway?.(p) ?? 1);
    for (const k of pushes) {
      if (k.lift) { vx += k.x * firm; vz += k.z * firm; vy += k.lift; continue; } // added as it is (Punch)
      const d = Math.hypot(k.x, k.z);
      if (d < 1e-5) continue;
      // vanilla knockback_resistance: a tenth of it is lost on each piece of netherite.
      const by = k.strength * firm;
      if (by <= 0) continue;
      vx = vx / 2 - k.x / d * by;
      vz = vz / 2 - k.z / d * by;
      if (p.onGround) vy = Math.min(0.4, vy / 2 + by);
    }
    if (vx !== 0 || vz !== 0) p.send({ t: 'knockback', vx, vy, vz });
  }

  /** Something flings a player, on top of whatever motion they have (vanilla Entity.push from an explosion). */
  fling(p: ServerPlayer, vx: number, vy: number, vz: number, own = false): void {
    if (vx || vy || vz) p.send({ t: 'knockback', vx, vy, vz, add: true, ...(own ? { own } : {}) });
  }

  /** Something blows up. */
  explode(b: Blast): void { explode(this, b); }

  /** Tell everyone within `far` blocks. */
  told(msg: ServerMessage, x: number, z: number, far: number): void {
    for (const o of this.players.values()) if ((o.x - x) ** 2 + (o.z - z) ** 2 <= far * far) o.send(msg);
  }

  /** Run something with the offhand's item in the hand that does things. */
  private withHand<T>(p: ServerPlayer, hand: Hand | undefined, run: () => T): T {
    if (hand !== 'off') return run();
    const inv = p.inventory;
    inv.swapHands();
    try { return run(); } finally { inv.swapHands(); }
  }

  /**
   * Armor takes the hit (vanilla LivingEntity.getDamageAfterArmorAbsorb):
   * every worn piece first loses max(1, damage / 4) durability, then what is
   * still worn reduces the damage by its armor points and toughness.
   */
  private armorAbsorb(p: ServerPlayer, amount: number, breach = 0): number {
    this.hurtArmor(p, amount);
    const { defense, toughness } = p.inventory.armorValue();
    return defense > 0 ? damageAfterArmor(amount, defense, toughness, breach) : amount;
  }

  /** Wear every worn piece (vanilla Inventory.hurtArmor); a piece that runs out breaks. */
  private hurtArmor(p: ServerPlayer, amount: number): void {
    if (amount <= 0 || p.gameMode === 'creative') return;
    for (let i = 0; i < p.inventory.armor.length; i++) this.wearPiece(p, i, Math.floor(Math.max(1, amount / 4)));
  }

  /** Wear one worn piece, as far as Unbreaking lets it. */
  wearPiece(p: ServerPlayer, i: number, amount: number): void {
    const s = p.inventory.armor[i], def = s ? getItem(s.item) : undefined;
    if (!s || !def || def.maxDamage <= 0 || p.gameMode === 'creative') return;
    const wear = wearAfter(s, amount, this.rand);
    if (wear <= 0) return;
    s.damage = (s.damage ?? 0) + wear;
    if (s.damage >= def.maxDamage) {
      p.inventory.armor[i] = null;
      p.send({ t: 'toolBroke', item: s.item });
      this.sound('entity.item.break', p.x, p.y + 1, p.z, 0.8, 0.8 + Math.random() * 0.4, p);
    }
    this.markInv(p);
  }

  private tickPlayer(p: ServerPlayer): void {
    const st = p.stats;
    // vanilla Player.tick: the attack strength ticker counts up and restarts on an item switch.
    p.attackTicker++;
    if (p.spin && this.tickCount > p.spin.until) p.spin = null;
    const held = p.inventory.selectedStack()?.item ?? null;
    if (held !== p.lastHeld) { p.attackTicker = 0; p.lastHeld = held; }
    // Stepping onto a new block (vanilla LivingEntity.onChangedBlock).
    const cell = `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
    // vanilla Soul Speed: every quarter second a soul gets out from under the feet.
    if (this.tickCount % 5 === 0 && p.onGround && !p.flying && p.riding === null && p.gameMode !== 'spectator' && !st.dead && enchantLevel(p.inventory.armor[3], 'soul_speed') && Math.hypot(p.x - p.tickX, p.z - p.tickZ) > 1e-3 && onSouls(this.world, p))
      this.fx('soulStep', p.x + (this.rand() - 0.5) * PLAYER_WIDTH, p.y + 0.1, p.z + (this.rand() - 0.5) * PLAYER_WIDTH, undefined, Math.atan2(p.tickX - p.x, p.tickZ - p.z));
    if (cell !== p.lastCell && p.onGround && p.gameMode !== 'spectator' && !st.dead) {
      p.lastCell = cell;
      const frost = enchantLevel(p.inventory.armor[3], 'frost_walker');
      if (frost && p.riding === null) frostWalk(this, p, frost);
      // vanilla Soul Speed: one new block of soul sand or soil in 25 wears the boots.
      if (p.riding === null && enchantLevel(p.inventory.armor[3], 'soul_speed') && this.rand() < 0.04 && onSouls(this.world, p)) this.wearPiece(p, 3, 1);
    }
    if (p.reading > 0) p.reading--;
    if (p.gameMode === 'spectator') {
      // No hunger, air, fire or damage while spectating.
      st.fire = 0;
      watchTick(this, p);
    } else if (p.unsettled) {
      if (this.tickCount >= p.unsettled) p.unsettled = 0;
    } else if (!st.dead && this.world.isLoadedAt(p.x, p.z)) {
      if (p.remount !== null) {
        const m = this.mobs.mobs.get(p.remount);
        p.remount = null;
        if (m && Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) < 16) this.getOn(p, m);
      }
      if (this.portals.tread(p) || this.gates.tread(p)) return;
      st.mends = this.gamerules.get('natural_health_regeneration');
      st.tick(this.survivalEnv(p), p.gameMode === 'creative', (a, c) => { this.damage(p, a, c); });
    } else if (st.dead) st.deathTime++;
    if (!st.dead && p.gameMode !== 'spectator') treadCaves(this, p);
    if (p.using) this.tickUsing(p);
    if (p.breaking && this.tickCount % 5 === 0) this.playerSync.event(p, 'swing');
    if (p.sleeping) this.tickSleeping(p); else p.stats.rest++;
    Sculk.forget(p);
    // vanilla Player.aiStep: falling, swimming, flying and sleeping shake parrots off.
    if (p.shoulders.length && (st.fallDistance > 0.5 || p.flying || p.sleeping || st.dead || isInWater(this.world, p))) this.releaseShoulders(p);
    if (p.xpDelay > 0) p.xpDelay--;
    if (!st.dead && p.gameMode !== 'spectator') { this.pickUpItems(p); this.pickUpArrows(p); this.pickUpXp(p); }
    if (p.menu && !p.menu.stillValid()) this.closeMenu(p, true);
    if (p.menu && p.menu.version !== p.sent.menuVersion) p.sent.menuDirty = true;
  }

  /**
   * vanilla LandOnOwnersShoulderGoal and ServerPlayer.setEntityOnShoulder: a
   * pet touching its owner settles on a free shoulder while they stand, but not if they fly,
   * swim, sleep or spectate. It is kept as saved data, with the player.
   */
  private takeOnShoulder(m: Mob): boolean {
    const p = m.owner ? this.players.get(m.owner) : undefined;
    if (!p || p.shoulders.length >= 2 || !p.onGround || p.stats.dead || p.gameMode === 'spectator' || p.flying || p.sleeping || isInWater(this.world, p)) return false;
    const r = (PLAYER_WIDTH + m.width) / 2;
    if (Math.abs(m.x - p.x) >= r || Math.abs(m.z - p.z) >= r || m.y >= p.y + poseHeight(p.sneaking, p.prone) || m.y + m.height <= p.y) return false;
    p.shoulders.push(m.save());
    p.shoulderTick = this.tickCount;
    return true;
  }

  /** Set the parrots down again at shoulder height (vanilla removeEntitiesOnShoulder: not within a second of the last one settling). */
  private releaseShoulders(p: ServerPlayer, now = false): void {
    if (!p.shoulders.length || (!now && p.shoulderTick + 20 >= this.tickCount)) return;
    for (const s of p.shoulders) {
      const m = this.mobs.load({ ...s, x: p.x, y: p.y + 0.7, z: p.z, vx: 0, vy: 0, vz: 0, yaw: p.yaw });
      if (m) { m.owner = p.id; m.orderedToSit = false; }
    }
    p.shoulders = [];
  }

  /** `p` was hurt by another player: if they die soon it is that one's doing (vanilla lastHurtByPlayer). */
  fought(p: ServerPlayer, by: { id: string; name: string }): void {
    p.foe = { name: by.name, tick: this.tickCount };
    this.onFight?.(p, by);
  }

  /** Dead on the spot, by the hand of whoever they were running from. */
  slay(p: ServerPlayer, foe: string, cause: DamageCause = 'generic'): void {
    if (p.stats.dead) return;
    p.foe = foe ? { name: foe, tick: this.tickCount } : null;
    p.stats.lastCause = cause;
    p.stats.health = 0;
    p.stats.dead = true;
    this.die(p);
  }

  /** A blow that kills: is there a totem of undying in either hand (vanilla LivingEntity.checkTotemDeathProtection and DeathProtection)? */
  private saved(p: ServerPlayer): boolean {
    if (this.rules?.spares?.(p)) return true;
    const inv = p.inventory, main = inv.slots[inv.selected]?.item === TOTEM;
    if (!main && inv.offhand?.item !== TOTEM) return false;
    if (main) inv.slots[inv.selected] = null; else inv.offhand = null;
    this.markInv(p);
    const st = p.stats;
    st.removeEffect();
    st.addEffect('regeneration', 900, 1); st.addEffect('absorption', 100, 1); st.addEffect('fire_resistance', 800, 0);
    p.send({ t: 'playerEvent', id: p.entityId, event: 'totem' });
    this.playerSync.event(p, 'totem');
    return true;
  }

  private die(p: ServerPlayer): void {
    this.waypoints.died(p);
    p.stats.rest = 0;
    this.gamerules.get('ender_pearls_vanish_on_death') && [...this.family()].forEach((s) => { for (const t of [...s.entities.thrown.values()]) if (t.owner === p.id && t.item === PEARL) s.entities.remove(t); });
    this.commands.scores.count(p, 'deathCount');
    this.mobs.playerDied(p.id);
    if (p.sleeping) this.wake(p, false);
    this.leaveSeat(p);
    this.closeMenu(p, false);
    p.using = null;
    p.breaking = null;
    if (this.rules?.keepInventory || this.keepInventory) { this.sendDeath(p); return; }
    // Part of their experience stays behind for whoever comes for it; the rest is gone when they rise again.
    if (p.gameMode !== 'spectator') this.entities.dropXp(p.x, p.y, p.z, deathXp(p.stats.xp.level));
    p.stats.xp.level = p.stats.xp.progress = 0;
    // Everything the player carried scatters around them (vanilla Inventory.dropAll).
    const inv = p.inventory;
    // Cursed things vanish instead (vanilla Player.destroyVanishingCursedItems).
    const gone = (s: ItemStack | null) => (enchantLevel(s, 'vanishing_curse') ? null : s);
    inv.slots = inv.slots.map(gone); inv.armor = inv.armor.map(gone); inv.offhand = gone(inv.offhand); inv.cursor = gone(inv.cursor);
    if (inv.cursor) { this.throwItem(p, inv.cursor, true); inv.cursor = null; }
    for (let i = 0; i < inv.slots.length; i++) {
      const s = inv.slots[i];
      if (s) { this.throwItem(p, s, true); inv.slots[i] = null; }
    }
    for (let i = 0; i < inv.armor.length; i++) {
      const s = inv.armor[i];
      if (s) { this.throwItem(p, s, true); inv.armor[i] = null; }
    }
    if (inv.offhand) { this.throwItem(p, inv.offhand, true); inv.offhand = null; }
    this.markInv(p);
    this.sendDeath(p);
  }

  private sendDeath(p: ServerPlayer): void {
    const st = p.stats;
    const foe = p.foe && this.tickCount - p.foe.tick <= FOE_TICKS ? p.foe.name : '';
    const message = deathMessage(p.name, st.lastCause, st.lastFall, st.lastAttacker, foe);
    p.send({ t: 'death', message, score: st.xp.total });
    this.playerSync.event(p, 'death');
    // (Online the room tells everyone, in every dimension; in a match its own display does.)
    if (!this.record && !this.rules && this.gamerules.get('show_death_messages')) for (const s of this.family()) for (const o of s.players.values()) o.send({ t: 'line', text: [{ s: message }] });
    this.rules?.died(p, message);
    if (foe) this.onSlain?.(p, foe);
    const by = foe && st.lastAttacker !== p.name ? [...this.players.values()].find((o) => o.name === foe && o !== p) : undefined;
    if (by) { this.commands.scores.count(by, 'playerKillCount'); this.commands.scores.count(by, 'totalKillCount'); }
    this.record?.(p, 'death', message);
    if (by) this.record?.(by, 'playerKill');
  }

  /**
   * Change a player's game mode (vanilla ServerPlayer.setGameMode). Becoming
   * a spectator drops whatever the player was doing and makes them fly.
   */
  setGameMode(p: ServerPlayer, mode: GameMode): void {
    if (p.gameMode === mode) return;
    watch(this, p, null);
    p.gameMode = mode;
    if (mode === 'spectator') {
      this.releaseShoulders(p, true);
      this.leaveSeat(p);
      if (p.sleeping) this.wake(p, false);
      this.closeMenu(p, false);
      this.returnCursor(p);
      p.using = null;
      p.breaking = null;
      p.sneaking = false;
      p.flying = true;
      p.stats.fire = 0;
      p.stats.fallDistance = 0;
      // Mobs chasing them lose interest.
      for (const m of this.mobs.mobs.values()) if (m.target === p.id) m.target = null;
    } else if (mortal(mode)) p.flying = false;
    p.sent.stats = null;
    p.send({ t: 'gameMode', mode });
  }

  respawn(p: ServerPlayer): void {
    if (this.rules && !this.rules.mayRespawn) return;
    // Back in the dimension of their bed or anchor, else where the world begins.
    const main = this.dimensions?.main.server ?? this, home = p.spawnPoint && this.dimensions?.get(p.spawnPoint.dimension ?? OVERWORLD.id)?.server || main;
    // (An anchor far from where they died has to be there before it can take them in.)
    if (home !== this || (p.spawnPoint && this.dimensions && !this.world.dimension.natural && !this.world.isLoadedAt(p.spawnPoint.x, p.spawnPoint.z))) {
      const at = p.spawnPoint ?? main.spawn;
      this.comeTo(p, home, at, (there) => there.revive(p));
      return;
    }
    const at = this.revive(p);
    if (at) { this.teleport(p, at.x, at.y, at.z); return; }
    if (main !== this) {
      this.dimensions!.travel(p, { to: main.world.dimension.id, x: main.spawn.x, y: main.spawn.y, z: main.spawn.z, reach: 1, arrive: () => this.beginAnew() });
      return;
    }
    const s = this.beginAnew();
    this.teleport(p, s.x, s.y, s.z);
  }

  /** To their bed or anchor in another dimension, if it is still there; else on to where the world begins. */
  private comeTo(p: ServerPlayer, home: GameServer, at: { x: number; y: number; z: number }, wake: (there: GameServer) => { x: number; y: number; z: number } | null): boolean {
    const main = this.dimensions!.main.server, begin = { to: main.world.dimension.id, ...main.spawn, reach: 1, arrive: () => this.beginAnew() };
    let lost = false;
    return this.dimensions!.travel(p, {
      to: home.world.dimension.id, x: at.x, y: at.y, z: at.z, reach: 1,
      arrive: (there) => { const spot = wake(there); if (spot) return spot; if (there === main) return this.beginAnew(); lost = true; return { x: at.x, y: at.y, z: at.z }; },
      after: () => { if (lost) this.dimensions!.travel(p, begin); },
    });
  }
  /** Out of the End, alive: to where they would wake (vanilla findRespawnPositionAndUseSpawnBlock, with nothing used up). */
  goHome(p: ServerPlayer): boolean {
    const dims = this.dimensions, main = dims?.main.server;
    if (!dims || !main) return false;
    const home = p.spawnPoint && dims.get(p.spawnPoint.dimension ?? OVERWORLD.id)?.server || main;
    return this.comeTo(p, home, p.spawnPoint ?? main.spawn, (there) => there.homeOf(p, false));
  }

  /** Alive again, at their bed if it is still there: where to stand, or null when it is not and they have to start from where the world begins. */
  private revive(p: ServerPlayer): { x: number; y: number; z: number } | null {
    const xp = { ...p.stats.xp };
    p.stats.reset();
    if (this.keepInventory) Object.assign(p.stats.xp, xp);
    p.foe = null;
    for (const item of [...p.cooldowns.keys()]) this.setCooldown(p, item, 0);
    this.playerSync.event(p, 'respawn');
    return this.homeOf(p, true);
  }

  /** Beside their bed or anchor when it is still there (vanilla ServerPlayer.findRespawnPositionAndUseSpawnBlock), or null. */
  private homeOf(p: ServerPlayer, spend: boolean): { x: number; y: number; z: number } | null {
    const bed = p.spawnPoint;
    if (bed) {
      if (bed.forced) {
        const free = (y: number) => { const at = this.world.getBlockOr(bed.x, y, bed.z, AIR); return !IS_SOLID[at] && !FLUID_KIND[at]; };
        if (free(bed.y) && free(bed.y + 1)) return { x: bed.x + 0.5, y: bed.y + 0.1, z: bed.z + 0.5 };
      } else if (!this.world.isLoadedAt(bed.x, bed.z)) {
        // Unloaded chunks do not change, and breaking a bed clears the points using it: it is still there.
        return { x: bed.x + 0.5, y: bed.y + 0.5625, z: bed.z + 0.5 };
      }
      const id = this.world.getBlock(bed.x, bed.y, bed.z), charge = this.world.dimension.anchors ? B.ANCHOR_CHARGE[id] : 0;
      const at = bed.forced ? null : BLOCKS[id].bedPart === 'head' ? this.standUpPosition(bed.x, bed.y, bed.z) : charge > 0 ? this.besideAnchor(bed.x, bed.y, bed.z) : null;
      if (at && charge > 0 && spend) { this.world.setBlock(bed.x, bed.y, bed.z, B.RESPAWN_ANCHORS[charge - 1]); this.sound('block.respawn_anchor.deplete', bed.x + 0.5, bed.y + 0.5, bed.z + 0.5); } // each time costs a charge
      if (at) return at;
      p.spawnPoint = null;
      p.send({ t: 'message', text: 'You have no home bed or charged respawn anchor, or it was obstructed' });
    }
    return null;
  }

  /** Where the world begins, on its ground if that is loaded. */
  private beginAnew(): { x: number; y: number; z: number } {
    const s = this.dimensions?.main.server ?? this, { spawn } = s;
    return s.world.isLoadedAt(spawn.x, spawn.z) ? s.spawnSpot() : spawn;
  }
  /** Somewhere around the world's spawn point, as far as the rule respawn_radius lets it be (vanilla PlayerSpawnFinder). */
  spawnSpot(): { x: number; y: number; z: number } {
    const x = Math.floor(this.spawn.x), z = Math.floor(this.spawn.z), r = Math.min(this.gamerules.get('respawn_radius'), 64);
    for (let i = 0; r > 0 && i < 24; i++) {
      const px = x - r + this.rng.nextInt(2 * r + 1), pz = z - r + this.rng.nextInt(2 * r + 1), at = this.world.isLoadedAt(px, pz) && this.world.within(px, pz) ? this.surfaceAt(px, pz) : null;
      // (Not on a hill or down a hole beside it.)
      if (at && Math.abs(at.y - this.spawn.y) <= Math.max(8, r)) return at;
    }
    return this.findSpawnPoint(x, z);
  }

  // --- Matches ------------------------------------------------------------------------

  /** A player as good as new, somewhere else: health, hunger, effects, cooldowns and whatever they were doing. */
  renew(p: ServerPlayer, x: number, y: number, z: number, yaw: number, pitch?: number): void {
    const dead = p.stats.dead;
    this.closeMenu(p, false);
    p.stats.reset();
    p.foe = null;
    p.using = p.breaking = null;
    p.sprintSpent = p.sprinting = p.sneaking = false;
    p.airVy = 0;
    p.attackTicker = 100;
    p.lastHeld = p.inventory.selectedStack()?.item ?? null;
    for (const item of [...p.cooldowns.keys()]) this.setCooldown(p, item, 0);
    this.markInv(p);
    if (dead) this.playerSync.event(p, 'respawn');
    p.send({ t: 'renewed' });
    this.teleport(p, x, y, z, yaw, pitch);
    p.pitch = pitch ?? 0;
  }

  /** Tell everyone to stand still, or that they may move. */
  hold(on: boolean): void { for (const p of this.players.values()) p.send({ t: 'hold', on }); }

  /** Set a block without loot or a burst of fragments for what was there. */
  setQuietly(x: number, y: number, z: number, id: number): void {
    const k = `${x},${y},${z}`;
    this.noDrop.add(k);
    this.world.setBlock(x, y, z, id);
    this.noDrop.delete(k);
  }

  /** Many blocks at once: nothing falls off, flows or switches before the last of them is there. */
  together(f: () => void): void { this.redstone.together(() => this.sim.together(f)); }

  /** Take away what belongs together (a bed, a door) at once: no half of it drops for want of the other. */
  clearQuietly(cells: [number, number, number][]): void {
    for (const [x, y, z] of cells) this.noDrop.add(`${x},${y},${z}`);
    for (const [x, y, z] of cells) this.world.setBlock(x, y, z, B.remnant(this.world.getBlock(x, y, z)));
    for (const [x, y, z] of cells) this.noDrop.delete(`${x},${y},${z}`);
  }

  /** While `f` runs, what is taken from these cells leaves nothing. */
  quietly(cells: readonly { x: number; y: number; z: number }[], f: () => void): void {
    const keys = cells.map((c) => `${c.x},${c.y},${c.z}`);
    for (const k of keys) this.noDrop.add(k);
    try { f(); } finally { for (const k of keys) this.noDrop.delete(k); }
  }
  /** Something a block leaves (the rule block_drops). */
  dropBlock(x: number, y: number, z: number, s: ItemStack): void { if (this.gamerules.get('block_drops')) this.entities.popResource(x, y, z, s); }
  /** Something that flies struck here: it takes a chorus flower down (vanilla ChorusFlowerBlock.onProjectileHit). */
  private knocksDown(x: number, y: number, z: number): void {
    this.sim.caves.struck(x, y, z);
    if (!B.stOf(this.world.getBlock(x, y, z), 'chorus_flower') || !this.mayChange(x, y, z) || !this.gamerules.get('projectiles_can_break_blocks')) return;
    this.wreck(x, y, z);
    this.dropBlock(x, y, z, { item: 'blockbound:chorus_flower', count: 1 });
  }
  /** The dragon's egg is somewhere else at a touch (vanilla DragonEggBlock.teleport). */
  eggLeaps(x: number, y: number, z: number): void {
    const w = this.world, r = this.rng, step = (n: number) => r.nextInt(n) - r.nextInt(n);
    for (let i = 0; i < 1000; i++) {
      const tx = x + step(16), ty = y + step(8), tz = z + step(16);
      if (w.getBlockOr(tx, ty, tz, B.STONE) !== AIR || !w.within(tx, tz) || ty < w.minY || ty >= w.maxY) continue;
      w.setBlock(tx, ty, tz, B.DRAGON_EGG);
      this.setQuietly(x, y, z, AIR);
      this.fxAt('leap', x + 0.5, y + 0.5, z + 0.5, undefined, `${tx - x},${ty - y},${tz - z}`);
      return;
    }
  }
  /** What someone has eaten sets them down close by (vanilla TeleportRandomlyConsumeEffect): 16 tries, on ground, dry, where they fit. */
  private setAstray(p: ServerPlayer): void {
    const w = this.world, r = this.rng, h = PLAYER_WIDTH / 2;
    for (let i = 0; i < 16; i++) {
      const x = p.x + (r.next() - 0.5) * 16, z = p.z + (r.next() - 0.5) * 16;
      let y = Math.max(w.minY, Math.min((w.dimension.hasCeiling ? 128 : w.maxY) - 1, p.y + (r.next() - 0.5) * 16));
      if (!w.isLoadedAt(x, z) || !w.within(Math.floor(x), Math.floor(z))) continue;
      let by = Math.floor(y);
      while (by > w.minY && !IS_SOLID[w.getBlock(Math.floor(x), by - 1, Math.floor(z))]) { by--; y--; }
      if (by <= w.minY) continue;
      const box = { minX: x - h, maxX: x + h, minY: y, maxY: y + PLAYER_HEIGHT, minZ: z - h, maxZ: z + h };
      let wet = false;
      for (let cy = Math.floor(box.minY); cy <= Math.floor(box.maxY); cy++) for (let cz = Math.floor(box.minZ); cz <= Math.floor(box.maxZ); cz++) for (let cx = Math.floor(box.minX); cx <= Math.floor(box.maxX); cx++) if (FLUID_KIND[w.getBlock(cx, cy, cz)]) wet = true;
      if (wet || collectCollisions(w, box).some((b) => boxesIntersect(b, box))) continue;
      const from = { x: p.x, y: p.y, z: p.z };
      this.teleport(p, x, y, z);
      for (const at of [from, p]) this.sound('item.chorus_fruit.teleport', at.x, at.y, at.z);
      this.fxAt('leap', from.x, from.y + 1, from.z, undefined, [x - from.x, y - from.y, z - from.z].map((v) => v.toFixed(2)).join());
      return;
    }
  }

  /** A block breaks by itself, and drops what it drops without a tool. */
  wreck(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    if (id === AIR) return;
    const { whole, loot } = wholeOf(this, x, y, z, id);
    this.clearQuietly(whole);
    if (FLUID_KIND[id] || FIRE_AGE[id] >= 0) return;
    this.breakFx(x, y, z, id);
    for (const st of id === B.COBWEB ? [{ item: 'blockbound:string', count: 1 }] : lootFor(loot, null, this.rand, true)) this.dropBlock(x, y, z, st);
  }
  /** Blocks have set off on their way: whoever has a copy of the world is told. (Single player shares the world itself.) */
  setOff(all: readonly Moving[]): void {
    if (!all.length || !this.guard) return;
    const msg: ServerMessage = { t: 'moving', d: all.flatMap(packMoving) }, { x, z } = all[0];
    for (const p of this.players.values()) if (Math.abs(p.x - x) < 200 && Math.abs(p.z - z) < 200) p.send(msg);
    this.guard.pistons(all);
  }

  // --- Beds and sleeping ------------------------------------------------------------

  /** Is it day for sleeping right now (vanilla Level.isDay; thunderstorms count as night)? */
  isDayNow(): boolean {
    return isDay(this.sim.time.day, this.sim.weather.raining, this.sim.weather.thundering);
  }

  /** The head half of the bed at (x, y, z), or null when there is no bed there. */
  bedHead(x: number, y: number, z: number): { x: number; y: number; z: number } | null {
    const id = this.world.getBlock(x, y, z);
    const def = BLOCKS[id];
    if (def.bedPart === 'head') return { x, y, z };
    if (def.bedPart !== 'foot') return null;
    const [dx, dz] = bedPartnerStep(id);
    return BLOCKS[this.world.getBlock(x + dx, y, z + dz)].bedPart === 'head' ? { x: x + dx, y, z: z + dz } : null;
  }

  /**
   * Right-click on a bed (vanilla BedBlock.use and ServerPlayer.startSleepInBed):
   * too far or obstructed beds refuse; otherwise the bed becomes the respawn
   * point, and at night (or in a thunderstorm) the player lies down.
   */
  useBed(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const head = this.bedHead(x, y, z);
    // vanilla: where no days pass, a bed blows up under whoever tries it. (One of straw only falls apart.)
    const straw = !!B.stOf(this.world.getBlock(x, y, z), 'straw_bed');
    if (!this.world.dimension.natural) {
      if (p.stats.dead || p.gameMode === 'spectator') return false;
      const at = head ?? { x, y, z }, id = this.world.getBlock(at.x, at.y, at.z), [dx, dz] = bedPartnerStep(id);
      if (straw) { this.fallsApart(at.x, at.y, at.z); return true; }
      this.clearQuietly([[at.x, at.y, at.z], ...(this.world.getBlock(at.x + dx, at.y, at.z + dz) === partnerOf(id) ? [[at.x + dx, at.y, at.z + dz] as [number, number, number]] : [])]);
      this.explode({ x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5, power: 5, fire: true, cause: 'badRespawn' });
      return true;
    }
    if (!head || p.sleeping || p.stats.dead) return false;
    const headId = this.world.getBlock(head.x, head.y, head.z);
    const [fdx, fdz] = bedPartnerStep(headId);
    const near = (bx: number, bz: number) => Math.abs(p.x - (bx + 0.5)) <= 3 && Math.abs(p.y - head.y) <= 2 && Math.abs(p.z - (bz + 0.5)) <= 3;
    if (!near(head.x, head.z) && !near(head.x + fdx, head.z + fdz)) { p.send({ t: 'message', text: 'You may not rest now; the bed is too far away' }); return false; }
    const above = this.world.getBlock(head.x, head.y + 1, head.z);
    if (IS_SOLID[above] && IS_OPAQUE[above]) { p.send({ t: 'message', text: 'This bed is obstructed' }); return false; }
    const sp = p.spawnPoint;
    const here = this.world.dimension.id;
    if (!straw && (!sp || sp.x !== head.x || sp.y !== head.y || sp.z !== head.z || (sp.dimension ?? OVERWORLD.id) !== here)) {
      p.spawnPoint = { ...head, dimension: here };
      p.send({ t: 'message', text: 'Respawn point set' });
    }
    if (this.isDayNow()) { p.send({ t: 'message', text: 'You can sleep only at night' }); return false; }
    // Monsters within 8 blocks across and 5 up or down keep survival players awake (vanilla Player.startSleepInBed).
    if (p.gameMode !== 'creative') {
      const bx = head.x + 0.5, by = head.y, bz = head.z + 0.5;
      for (const m of this.mobs.touching(bx - 8, by - 5, bz - 8, bx + 8, by + 5, bz + 8)) {
        if (isFoe(m.def)) { p.send({ t: 'message', text: 'You may not rest now; there are monsters nearby' }); return false; }
      }
    }
    for (const o of this.players.values()) {
      const s = o.sleeping;
      if (o !== p && s && s.x === head.x && s.y === head.y && s.z === head.z) { p.send({ t: 'message', text: 'This bed is occupied' }); return false; }
    }
    if (this.mobs.rouse(head.x, head.y, head.z)) { p.send({ t: 'message', text: 'This bed is occupied' }); return false; }
    this.closeMenu(p, false);
    this.leaveSeat(p);
    if (p.using) this.stopUsing(p, false);
    p.breaking = null;
    p.sleeping = { ...head };
    p.bedYaw = Math.atan2(fdx, fdz) || 0; // (the way from head to foot is `fdx`, `fdz`)
    p.sleepTimer = 0;
    p.stats.rest = 0;
    p.sneaking = false; p.sprinting = false;
    // Lie on the head half (vanilla setPosToBed: 0.6875 up, in the middle).
    this.teleport(p, head.x + 0.5, head.y + (straw ? 0.375 : 0.6875), head.z + 0.5);
    p.send({ t: 'sleep', x: head.x, y: head.y, z: head.z, facing: BLOCKS[headId].facing ?? 'south' });
    this.announceSleepers();
    return true;
  }

  /**
   * Right-click on a respawn anchor (vanilla RespawnAnchorBlock): glowstone
   * charges it, up to four; charged, it becomes the point to come back to
   * in the Nether, and blows up anywhere else.
   */
  private useAnchor(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const w = this.world, charge = B.ANCHOR_CHARGE[w.getBlock(x, y, z)], held = p.inventory.selectedStack()?.item;
    if (charge < 0 || p.stats.dead || p.gameMode === 'spectator') return false;
    if (charge < 4 && held === 'blockbound:glowstone') {
      this.chargeAnchor(x, y, z);
      if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); }
      return true;
    }
    if (charge === 0 || (charge < 4 && p.inventory.offhand?.item === 'blockbound:glowstone')) return false;
    if (!w.dimension.anchors) {
      this.clearQuietly([[x, y, z]]);
      const wet = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => FLUID_KIND[w.getBlock(x + dx, y + dy, z + dz)] === FLUID_WATER);
      this.explode({ x: x + 0.5, y: y + 0.5, z: z + 0.5, power: 5, fire: !wet, breaks: !wet, cause: 'badRespawn' });
      return true;
    }
    const sp = p.spawnPoint;
    if (!sp || sp.x !== x || sp.y !== y || sp.z !== z || sp.dimension !== w.dimension.id) {
      p.spawnPoint = { x, y, z, dimension: w.dimension.id };
      p.send({ t: 'message', text: 'Respawn point set' });
      this.fx('setAnchor', x + 0.5, y + 0.5, z + 0.5);
    }
    return true;
  }

  chargeAnchor(x: number, y: number, z: number): void {
    this.world.setBlock(x, y, z, B.RESPAWN_ANCHORS[B.ANCHOR_CHARGE[this.world.getBlock(x, y, z)] + 1]);
    this.fx('chargeAnchor', x + 0.5, y + 0.5, z + 0.5);
  }
  /** Where there is room to stand around an anchor (vanilla findStandUpPosition): beside it, below, above, then on it. */
  private besideAnchor(x: number, y: number, z: number): { x: number; y: number; z: number } | null {
    const w = this.world, free = (id: number) => !IS_SOLID[id] && !FLUID_KIND[id] && FIRE_AGE[id] < 0;
    const fits = (cx: number, cy: number, cz: number) => free(w.getBlock(cx, cy, cz)) && free(w.getBlock(cx, cy + 1, cz)) && sturdyTop(w.getBlock(cx, cy - 1, cz)) && w.getBlock(cx, cy - 1, cz) !== B.MAGMA_BLOCK;
    for (const dy of [0, -1, 1]) for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (fits(x + dx, y + dy, z + dz)) return { x: x + dx + 0.5, y: y + dy, z: z + dz + 0.5 };
    }
    return fits(x, y + 1, z) ? { x: x + 0.5, y: y + 1, z: z + 0.5 } : null;
  }

  /** Get out of bed and stand up beside it (`slept`: the night was skipped). */
  wake(p: ServerPlayer, slept: boolean): void {
    const bed = p.sleeping;
    if (!bed) return;
    p.sleeping = null;
    p.sleepTimer = 0;
    const at = BLOCKS[this.world.getBlock(bed.x, bed.y, bed.z)].bedPart === 'head' ? this.standUpPosition(bed.x, bed.y, bed.z) : null;
    const to = at ?? { x: p.x, y: bed.y + 0.5625, z: p.z };
    this.teleport(p, to.x, to.y, to.z);
    p.send({ t: 'wake', slept });
    // One of straw is slept in once, however long.
    if (B.stOf(this.world.getBlock(bed.x, bed.y, bed.z), 'straw_bed')) this.fallsApart(bed.x, bed.y, bed.z);
  }

  /** Both halves of a bed are gone, and nothing is left of them. */
  private fallsApart(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z), [dx, dz] = bedPartnerStep(id), cells: [number, number, number][] = [[x, y, z]];
    if (this.world.getBlock(x + dx, y, z + dz) === partnerOf(id)) cells.push([x + dx, y, z + dz]);
    this.clearQuietly(cells);
    for (const [a, b, c] of cells) this.breakFx(a, b, c, id);
  }

  private tickSleeping(p: ServerPlayer): void {
    const bed = p.sleeping!;
    if (p.sleepTimer < 100) p.sleepTimer++;
    // The bed was broken, or morning came (vanilla Player.tick).
    if (BLOCKS[this.world.getBlock(bed.x, bed.y, bed.z)].bedPart !== 'head' || this.isDayNow()) this.wake(p, false);
  }

  /** "N/M players sleeping" for everyone, when more than one player is online (vanilla SleepStatus). */
  private announceSleepers(): void {
    const awake = [...this.players.values()].filter((o) => !o.stats.dead && !o.helper && o.gameMode !== 'spectator');
    if (awake.length < 2) return;
    const n = awake.filter((o) => o.sleeping).length, part = this.gamerules.get('players_sleeping_percentage');
    if (part > 100) return; // (then nobody can skip the night)
    for (const o of this.players.values()) o.send({ t: 'message', text: `${n}/${Math.max(1, Math.ceil(awake.length * part / 100))} players sleeping` });
  }

  /**
   * When enough of the living (all, unless players_sleeping_percentage says
   * otherwise) have slept 100 ticks, skip to the next morning, clear the
   * weather and wake everyone (vanilla ServerLevel.tick).
   */
  private checkSleep(): void {
    // Spectators do not need to sleep (vanilla SleepStatus counts only non-spectators).
    const living = [...this.players.values()].filter((o) => !o.stats.dead && !o.helper && o.gameMode !== 'spectator');
    if (living.length === 0 || living.filter((o) => o.sleeping && o.sleepTimer >= 100).length < Math.max(1, Math.ceil(living.length * this.gamerules.get('players_sleeping_percentage') / 100))) return;
    if (this.gamerules.get('advance_time')) { const next = this.sim.time.day + 24000; this.setDayTime(next - (next % 24000)); }
    if (this.gamerules.get('advance_weather')) this.sim.resetWeatherCycle();
    for (const o of living) this.wake(o, true);
    for (const o of this.players.values()) if (o.helper) { o.stats.rest = 0; if (o.sleeping) this.wake(o, true); }
  }

  /** A bed head or an anchor was removed: players using it as their respawn point lose it, sleepers wake. */
  private bedRemoved(x: number, y: number, z: number): void {
    for (const o of this.dimensions?.players() ?? this.players.values()) {
      const s = o.spawnPoint;
      if (s && s.x === x && s.y === y && s.z === z && (s.dimension ?? OVERWORLD.id) === this.world.dimension.id) o.spawnPoint = null;
    }
  }

  /**
   * Where to stand when leaving or respawning at the bed whose head is at
   * (x, y, z) (vanilla BedBlock.findStandUpPosition): beside the head, beside
   * the foot, past either end, then on top of the bed.
   */
  standUpPosition(x: number, y: number, z: number): { x: number; y: number; z: number } | null {
    const w = this.world;
    const headId = w.getBlock(x, y, z);
    const [fx, fz] = B.FACING_STEP[BLOCKS[headId].facing ?? 'south'];
    const [lx, lz] = [-fz, fx]; // the bed's side
    const footX = x - fx, footZ = z - fz;
    const free = (id: number) => !IS_SOLID[id] && !FLUID_KIND[id];
    const fits = (cx: number, cy: number, cz: number) =>
      free(w.getBlock(cx, cy, cz)) && free(w.getBlock(cx, cy + 1, cz)) && sturdyTop(w.getBlock(cx, cy - 1, cz));
    const cells: [number, number][] = [
      [x + lx, z + lz], [x - lx, z - lz], [footX + lx, footZ + lz], [footX - lx, footZ - lz],
      [footX - fx, footZ - fz], [x + fx, z + fz],
      [x + lx + fx, z + lz + fz], [x - lx + fx, z - lz + fz], [footX + lx - fx, footZ + lz - fz], [footX - lx - fx, footZ - lz - fz],
    ];
    for (const dy of [0, -1, 1]) {
      for (const [cx, cz] of cells) if (fits(cx, y + dy, cz)) return { x: cx + 0.5, y: y + dy, z: cz + 0.5 };
    }
    // On the bed itself, if there is head room.
    if (free(w.getBlock(x, y + 1, z)) && free(w.getBlock(x, y + 2, z))) return { x: x + 0.5, y: y + 0.5625, z: z + 0.5 };
    return null;
  }

  teleport(p: ServerPlayer, x: number, y: number, z: number, yaw?: number, pitch?: number, keeps = false): void {
    this.leaveSeat(p);
    p.teleportId++;
    p.x = x; p.y = y; p.z = z;
    if (yaw !== undefined) p.yaw = yaw;
    if (pitch !== undefined) p.pitch = pitch;
    p.stats.fallDistance = 0;
    p.send({ t: 'teleport', x, y, z, yaw, ...(pitch !== undefined ? { pitch } : {}), tp: p.teleportId, ...(keeps ? { keeps: true as const } : {}) });
  }

  /**
   * Back inside the border, whatever took them past it: a spectator's flight,
   * a ride, a portal, or a border that came closer.
   */
  /** Tells everybody when they come into a structure or leave it. */
  private tellPlaces(): void {
    // The biome about the head, where it is a cave's own: fog, water and what is heard follow it.
    for (const p of this.players.values()) { const b = this.below(p.x, p.y + 1.6, p.z); if (b !== (p.cave ?? 0)) p.send({ t: 'cave', biome: p.cave = b }); }
    if (this.mobs.haunts) for (const p of this.players.values()) {
      const at = this.mobs.haunts.where(p.x, p.y + 0.5, p.z);
      if (at !== undefined && at !== p.place) p.send({ t: 'place', name: p.place = at });
    }
  }

  private keepInside(p: ServerPlayer): void {
    const most = this.world.border - PLAYER_WIDTH / 2;
    if (Math.abs(p.x) <= most + 1e-3 && Math.abs(p.z) <= most + 1e-3) return;
    const into = (v: number) => Math.max(-most, Math.min(most, v)), x = into(p.x), z = into(p.z);
    if (p.gameMode === 'spectator') { this.teleport(p, x, p.y, z); return; }
    const mount = this.leaveSeat(p);
    if (mount) { mount.x = Math.max(-this.world.border + 1, Math.min(this.world.border - 1, mount.x)); mount.z = Math.max(-this.world.border + 1, Math.min(this.world.border - 1, mount.z)); }
    const free = (y: number) => !collectCollisions(this.world, { minX: x - 0.299, maxX: x + 0.299, minZ: z - 0.299, maxZ: z + 0.299, minY: y + 1e-3, maxY: y + 1.8 }).length;
    if (!this.world.isLoadedAt(x, z) || free(p.y)) { this.teleport(p, x, p.y, z); return; }
    // The nearest room to stand in, upwards first.
    let y = Math.floor(p.y);
    for (let d = 1; d < 384; d++) { if (free(y + d)) { y += d; break; } if (y - d > this.world.minY && free(y - d)) { y -= d; break; } }
    this.teleport(p, x, y, z);
  }

  /** Dry, open ground to stand on in this column, if that is what is on top of it. */
  private surfaceAt(px: number, pz: number): { x: number; y: number; z: number } | null {
    const w = this.world;
    let y = MAX_Y - 1;
    // Skip air and plants (grass, flowers, snow layers); stop at fluids and solid blocks.
    while (y > w.minY) {
      const id = w.getBlock(px, y, pz);
      if (IS_SOLID[id] || FLUID_KIND[id]) break;
      y--;
    }
    if (!SPAWN_GROUND.has(w.getBlock(px, y, pz))) return null;
    const a = w.getBlock(px, y + 1, pz), b = w.getBlock(px, y + 2, pz);
    // (Nor in an open End portal: whoever comes home would be sent straight back.)
    if (a === B.END_PORTAL || b === B.END_PORTAL) return null;
    return !IS_SOLID[a] && !FLUID_KIND[a] && !IS_SOLID[b] && !FLUID_KIND[b] ? { x: px + 0.5, y: y + 1, z: pz + 0.5 } : null;
  }

  /** vanilla BonusChestFeature: a chest near where the world begins with what one needs first, and torches about it. */
  placeBonusChest(seed: number): boolean {
    const w = this.world, r = new Random(seed ^ 0xb0c5), cx = Math.floor(this.spawn.x) >> 4, cz = Math.floor(this.spawn.z) >> 4;
    const free = (x: number, y: number, z: number) => w.getBlock(x, y, z) === B.AIR || (B.IS_REPLACEABLE[w.getBlock(x, y, z)] === 1 && !FLUID_KIND[w.getBlock(x, y, z)]);
    for (let n = 0; n < 256; n++) {
      const x = cx * 16 + r.nextInt(16), z = cz * 16 + r.nextInt(16), y = w.getHeight(x, z);
      if (!free(x, y, z) || !IS_SOLID[w.getBlock(x, y - 1, z)] || (x === Math.floor(this.spawn.x) && z === Math.floor(this.spawn.z))) continue;
      w.setBlock(x, y, z, B.blockIdByName('blockbound:chest'));
      this.blockEntities.fill(x, y, z, 'spawn_bonus_chest', r.nextUint());
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (free(x + dx, y, z + dz) && B.IS_OPAQUE[w.getBlock(x + dx, y - 1, z + dz)]) w.setBlock(x + dx, y, z + dz, B.TORCH);
      return true;
    }
    return false;
  }

  /** Find a dry, open surface near (x, z) to stand on (needs the area loaded). */
  findSpawnPoint(x: number, z: number): { x: number; y: number; z: number } {
    const w = this.world;
    for (let r = 0; r <= 8; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const at = this.surfaceAt(x + dx, z + dz);
        if (at) return at;
      }
    }
    const h = Math.max(w.getHeight(x, z), w.seaLevel + 1);
    return { x: x + 0.5, y: h + 1, z: z + 0.5 };
  }

  // --- Eating -------------------------------------------------------------------

  private startUsing(p: ServerPlayer, hand: Hand): void {
    const slot = p.inventory.handSlot(hand), s = p.inventory.at(slot);
    const start = () => { p.using = { hand, slot, item: s!.item, ticks: 0, since: performance.now() }; if (getItem(s!.item)?.use === 'block') this.sound('item.shield.raise', p.x, p.y + 1, p.z, 0.5, 0.9 + Math.random() * 0.2); };
    if (s && this.cooling(p, s.item)) { p.send({ t: 'useFinished', done: false }); return; }
    if (s && (getItem(s.item)?.use === 'block' || getItem(s.item)?.use === 'spear')) { start(); return; }
    if (s && HELD_USES.has(getItem(s.item)?.use ?? '')) { start(); begin(this, p, s); return; }
    // A bow draws when there is an arrow to shoot, or always in creative (vanilla BowItem.use).
    if (s?.item === 'blockbound:bow') {
      if (p.gameMode !== 'creative' && p.inventory.ammoSlot() < 0) {
        p.send({ t: 'useFinished', done: false });
        return;
      }
      start();
      return;
    }
    // A crossbow is drawn back the same way, unless it has its arrow already (then using it shoots: see shootCrossbow).
    if (s && getItem(s.item)?.loads) {
      if (s.loaded || (p.gameMode !== 'creative' && p.inventory.ammoSlot() < 0 && p.inventory.rocketSlot(hand) < 0)) p.send({ t: 'useFinished', done: false });
      else start();
      return;
    }
    if (s && getItem(s.item)?.use === 'hurl') {
      if (mayHurl(s, () => wet(this, p))) start(); else p.send({ t: 'useFinished', done: false });
      return;
    }
    // Milk can always be drunk (vanilla MilkBucketItem: ItemUtils.startUsingInstantly).
    if (s && getItem(s.item)?.use === 'drink') {
      start();
      return;
    }
    const food = s ? getItem(s.item)?.food : null;
    if (!s || !food || !p.stats.canEat(p.gameMode === 'creative', food.alwaysEdible)) {
      p.send({ t: 'useFinished', done: false });
      return;
    }
    start();
  }

  /** What a potion does to a player, `k` of its full strength and `last` of its length (see MobManager.takePotion). */
  private drinkPotion(p: ServerPlayer, id: PotionId, k = 1, by?: Mob | ServerPlayer, last = 1): void {
    for (const e of POTIONS[id].effects) {
      if (p.stats.dead) return;
      const n = e.duration > 0 ? 0 : instantAmount(e, k);
      if (e.id === 'instant_health') p.stats.heal(n);
      else if (e.id === 'instant_damage') {
        if (n <= 0) continue;
        if (by && by !== p && 'inventory' in by) this.fought(p, by);
        this.damage(p, n, 'magic', by && by !== p ? by : undefined);
      } else {
        const ticks = Math.floor(k * last * e.duration + 0.5);
        if (ticks > SPLASH_MIN_TICKS || k === 1) p.stats.addEffect(e.id, ticks, e.amplifier);
      }
    }
  }

  /** Who a cloud can take hold of: the undead shrug off what does nothing to them. */
  private *breathers(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, potion: PotionId | null, mix: SavedEffect[] | null): Generator<Breather> {
    for (const o of this.bodies(minX, minY, minZ, maxX, maxY, maxZ)) {
      if (!('inventory' in o) && o.dragon) continue;
      if (!('inventory' in o) && (potion || mix) && o.def.undead && (mix ?? POTIONS[potion!].effects).every((e) => UNDEAD_IMMUNE.has(e.id as EffectId))) continue;
      yield { id: o.id, x: o.x, y: o.y, z: o.z, halfWidth: 'inventory' in o ? PLAYER_WIDTH / 2 : o.width / 2, height: 'inventory' in o ? poseHeight(o.sneaking, o.prone) : o.height };
    }
  }

  /** Who threw something, if they are still about. */
  private thrower(owner: number | string | null): Mob | ServerPlayer | undefined {
    return typeof owner === 'number' ? this.mobs.mobs.get(owner) : owner !== null ? this.players.get(owner) : undefined;
  }

  /** Everyone alive whose body is in a box: mobs, then players. */
  private *bodies(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Generator<Mob | ServerPlayer> {
    for (const m of [...this.mobs.touching(minX, minY, minZ, maxX, maxY, maxZ)]) if (!m.def.thing) yield m;
    const h = PLAYER_WIDTH / 2;
    for (const p of this.players.values()) {
      if (p.stats.dead || p.gameMode === 'spectator' || p.x + h < minX || p.x - h > maxX || p.y > maxY || p.y + poseHeight(p.sneaking, p.prone) < minY || p.z + h < minZ || p.z - h > maxZ) continue;
      yield p;
    }
  }

  /** A mob or player feels a potion someone threw. */
  private feel(o: Mob | ServerPlayer, id: PotionId, k: number, by: Mob | ServerPlayer | undefined, last = 1): void {
    // Where players cannot fight, what they throw does no harm to others either.
    if (!this.pvp && 'inventory' in o && by && 'inventory' in by && by !== o && POTIONS[id].effects.some((e) => e.id === 'instant_damage' || (e.id !== 'instant_health' && EFFECTS[e.id].bad))) return;
    if ('inventory' in o) this.drinkPotion(o, id, k, by, last);
    else this.mobs.takePotion(o, id, k, by && !('inventory' in by) ? by : undefined, by && 'inventory' in by ? { id: by.id, x: by.x, z: by.z } : undefined, last);
  }

  /** A bottle of water breaks: it puts out fires where it hits, and whoever burns near it (vanilla ThrownPotion.onHitAsWater). */
  private douse(t: Thrown): void {
    const x = Math.floor(t.x), y = Math.floor(t.y), z = Math.floor(t.z);
    for (const [dx, dy, dz] of [[0, 0, 0], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
      this.uses.douse(x + dx, y + dy, z + dz);
      if (FIRE_AGE[this.world.getBlockOr(x + dx, y + dy, z + dz, AIR)] < 0) continue;
      this.world.setBlock(x + dx, y + dy, z + dz, AIR);
      this.fx('extinguish', x + dx + 0.5, y + dy + 0.5, z + dz + 0.5);
    }
    const R = SPLASH_RANGE;
    for (const o of this.bodies(t.x - R, t.y - R / 2, t.z - R, t.x + R, t.y + R / 2, t.z + R)) {
      if (Math.hypot(o.x - t.x, o.y - t.y, o.z - t.z) >= R) continue;
      if ('inventory' in o) o.stats.fire = 0;
      else { o.fire = 0; if (o.def.hatesWater) this.mobs.hurt(o, 1, { cause: 'magic' }); }
    }
  }

  /**
   * A splash potion bursts (vanilla ThrownSplashPotion.onHitAsPotion):
   * everyone within four blocks feels it, less the farther they are; whoever
   * it hit gets all of it.
   */
  private splash(t: Thrown, id: PotionId): void {
    this.fx('splash', t.x, t.y, t.z, id);
    if (id === 'water') { this.douse(t); return; }
    if (getItem(t.item)?.lingers) { if (POTIONS[id].effects.length) this.entities.spawnCloud(t.item, t.x, t.y, t.z, typeof t.owner === 'string' ? t.owner : null); return; }
    const strength = (x: number, y: number, z: number, o: number | string) => (t.struck?.id === o ? 1 : 1 - Math.hypot(x - t.x, y - t.y, z - t.z) / SPLASH_RANGE);
    const by = this.thrower(t.owner), R = SPLASH_RANGE;
    for (const o of this.bodies(t.x - R, t.y - R / 2, t.z - R, t.x + R, t.y + R / 2, t.z + R)) {
      const k = strength(o.x, o.y, o.z, o.id);
      if (k > 0) this.feel(o, id, k, by);
    }
  }

  stopUsing(p: ServerPlayer, done: boolean): void {
    if (p.using) leftOff(this, p, p.using.item);
    p.using = null;
    p.send({ t: 'useFinished', done });
  }

  private tickUsing(p: ServerPlayer): void {
    const u = p.using!;
    const s = p.inventory.at(u.slot);
    if ((u.hand === 'main' && p.inventory.selected !== u.slot) || !s || s.item !== u.item) { this.stopUsing(p, false); return; }
    if (HELD_USES.has(getItem(u.item)?.use ?? '')) { u.ticks++; if (!goOn(this, p, s, u.ticks)) this.stopUsing(p, false); return; }
    if (getItem(u.item)?.use === 'spear') { u.ticks = Math.min(u.ticks + 1, 72000); charge(this, p); return; }
    if (u.item === 'blockbound:bow' || getItem(u.item)?.use === 'block' || getItem(u.item)?.use === 'hurl') { u.ticks = Math.min(u.ticks + 1, 72000); return; }
    if (getItem(u.item)?.loads) {
      u.ticks = Math.min(u.ticks + 1, 72000);
      // vanilla CrossbowItem.onUseTick: heard at a fifth and at half of the way.
      const load = loadTicks(s), begun = Math.ceil(load * 0.2), half = Math.ceil(load * 0.5);
      if (u.ticks === begun || u.ticks === half) { if (u.ticks === begun && enchantLevel(s, 'quick_charge')) this.sound('item.crossbow.quick_charge', p.x, p.y + 1, p.z, 0.5); else this.fxAt('crossbowLoad', p.x, p.y + 1, p.z, u.ticks === begun ? 0 : 1); }
      return;
    }
    // (Whoever is far away says themselves when they are done; only if nothing is heard of it, it is over by the count here.)
    if (++u.ticks >= mealTicks(u.item) + (this.guard ? MEAL_WAIT : 0)) this.finishUsing(p);
  }

  /** For how long something has been in use: as long as whoever is far away says, if it can be so long. */
  private heldFor(u: NonNullable<ServerPlayer['using']>, said: number | undefined): number {
    if (!this.guard || said === undefined) return u.ticks;
    return Math.min(said, Math.max(u.ticks, Math.floor((performance.now() - (u.since ?? Infinity)) / 50)) + HELD_SLACK);
  }

  /** It is eaten or drunk up. */
  private finishUsing(p: ServerPlayer): void {
    const u = p.using!, s = p.inventory.at(u.slot);
    if (!s || s.item !== u.item) { this.stopUsing(p, false); return; }
    const food = getItem(s.item)?.food, potion = getItem(s.item)?.potion;
    if (potion) {
      // vanilla PotionItem.finishUsingItem: feel it, and keep the bottle.
      this.drinkPotion(p, potion);
      if (p.gameMode !== 'creative') {
        p.inventory.put(u.slot, { item: 'blockbound:glass_bottle', count: 1 });
        this.markInv(p);
      }
    } else if (s.item === 'blockbound:ominous_bottle') {
      // vanilla OminousBottleAmplifier: Bad Omen for an hour and forty minutes, and nothing is left of the bottle.
      p.stats.addEffect('bad_omen', 120000, s.data ?? 0);
      this.sound('item.ominous_bottle.dispose', p.x, p.y + 1, p.z);
      if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(u.slot, 1); this.markInv(p); }
    } else if (getItem(s.item)?.use === 'drink') {
      // vanilla MilkBucketItem.finishUsingItem: clear every effect, leave the empty bucket.
      p.stats.removeEffect();
      if (p.gameMode !== 'creative') {
        p.inventory.put(u.slot, s.count > 1 ? { ...s, count: s.count - 1 } : { item: 'blockbound:bucket', count: 1 });
        if (s.count > 1 && p.inventory.add('blockbound:bucket', 1) > 0) this.throwItem(p, { item: 'blockbound:bucket', count: 1 });
        this.markInv(p);
      }
    } else if (food) {
      p.stats.eat(food.nutrition, food.saturationModifier);
      if (food.moves) { this.setAstray(p); this.setCooldown(p, s.item, 20); }
      if (food.cures) p.stats.removeEffect(food.cures);
      // Some foods may give an effect (vanilla FoodProperties: raw chicken 30% hunger, spider eyes poison).
      const flower = s.item === 'blockbound:suspicious_stew' && s.data ? Object.values(STEW_FLOWERS)[s.data - 1] : null;
      const effects = flower ? [{ id: flower[0] as EffectId, duration: flower[1], amplifier: 0, chance: 1 }] : food.effects ?? [];
      for (const e of food.oneEffect ? [effects[Math.floor(this.rng.next() * effects.length)]] : effects) if (this.rng.next() < e.chance) p.stats.addEffect(e.id, e.duration, e.amplifier);
      if (p.gameMode !== 'creative') {
        p.inventory.removeFromSlot(u.slot, 1);
        if (food.remainder) {
          if (!p.inventory.at(u.slot)) p.inventory.put(u.slot, { item: food.remainder, count: 1 });
          else {
            const left = p.inventory.add(food.remainder, 1);
            if (left > 0) this.throwItem(p, { item: food.remainder, count: left });
          }
        }
        this.markInv(p);
      }
      this.uses.sculk.hear(STIR.eat, p.x, p.y + 1.5, p.z, { player: p });
      this.sound('entity.player.burp', p.x, p.y + 1.5, p.z, 0.5, 0.9 + Math.random() * 0.1, p);
    }
    this.stopUsing(p, true);
  }

  /**
   * Loose an arrow from a drawn bow (vanilla BowItem.releaseUsing): power
   * from the draw time, too weak below 0.1; three blocks a tick at full draw
   * with a little scatter, critical when fully drawn. Uses an arrow and wears
   * the bow in survival; creative arrows cannot be picked up by others.
   */
  private releaseBow(p: ServerPlayer): void {
    const u = p.using!;
    const creative = p.gameMode === 'creative';
    this.stopUsing(p, true);
    const power = bowPower(u.ticks);
    if (power < 0.1) return;
    const inv = p.inventory;
    const ammo = inv.ammoSlot();
    if (ammo < 0 && !creative) return;
    const ey = p.y + eyeHeight(p.sneaking, p.prone) - 0.1;
    const bow = inv.at(u.slot), endless = enchantLevel(bow, 'infinity') > 0;
    const a = this.entities.spawnArrow(p.x, ey, p.z);
    a.owner = p.id;
    a.ownerName = p.name;
    a.pickup = creative || (endless && inv.at(ammo)?.item === 'blockbound:arrow') ? 'creativeOnly' : 'allowed';
    a.crit = power >= 1;
    a.as(inv.at(ammo)?.item);
    this.arrowFrom(a, bow);
    const cp = Math.cos(p.pitch);
    a.shoot(-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp, power * 3, 1, () => this.rng.next());
    this.carriedAlong(p, a);
    if (!creative) {
      // vanilla Infinity saves plain arrows only.
      if (!endless || a.spectral || a.tip) inv.removeFromSlot(ammo, 1);
      this.damageItemIn(p, u.slot, 1);
      this.markInv(p);
    }
    // vanilla: entity.arrow.shoot at volume 1, pitch 1 / (r * 0.4 + 1.2) + power / 2, heard by everyone near.
    this.fxAt('bowShoot', p.x, ey, p.z, power);
  }

  /**
   * Letting go of a crossbow (vanilla CrossbowItem.releaseUsing): drawn back
   * all the way, an arrow goes in and stays there; sooner, nothing happens
   * and no arrow is spent.
   */
  private loadCrossbow(p: ServerPlayer): void {
    const u = p.using!, inv = p.inventory, s = inv.at(u.slot), creative = p.gameMode === 'creative';
    this.stopUsing(p, true);
    if (!s || s.loaded || u.ticks < loadTicks(s)) return;
    const held = inv.rocketSlot(u.hand), ammo = held >= 0 ? held : inv.ammoSlot();
    if (ammo < 0 && !creative) return;
    const rocket = held >= 0 ? inv.at(held)!.rocket : undefined;
    if (rocket) s.rocket = rocket;
    const spectral = inv.at(ammo)?.item === SPECTRAL, tip = tipOf(inv.at(ammo)?.item);
    s.loaded = held >= 0 ? (creative ? 'freeRocket' : 'rocket') : spectral ? (creative ? 'freeSpectral' : 'spectral') : `${creative ? 'free' : 'arrow'}${tip ? `:${tip}` as const : ''}`;
    if (!creative) inv.removeFromSlot(ammo, 1);
    this.markInv(p);
    this.fxAt('crossbowLoad', p.x, p.y + 1, p.z, 2);
  }

  /**
   * Shoot a loaded crossbow (vanilla CrossbowItem.performShooting): at once
   * and always at full strength, a little faster than a fully drawn bow and
   * critical from a player's hands. It wears by one.
   */
  private shootCrossbow(p: ServerPlayer, yaw: number, pitch: number): void {
    const inv = p.inventory, s = inv.selectedStack()!, free = s.loaded!.startsWith('free'), spectral = /spectral/i.test(s.loaded!), tip = loadedTip(s.loaded), rocket = /rocket/i.test(s.loaded!), of = s.rocket;
    delete s.loaded;
    delete s.rocket;
    const ey = p.y + eyeHeight(p.sneaking, p.prone) - 0.1;
    // Multishot: two more to either side, 10 degrees off across the line of sight (vanilla ProjectileWeaponItem.shoot); only the one that was loaded can be picked up.
    const cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
    for (const side of enchantLevel(s, 'multishot') ? [0, 1, -1] : [0]) {
      const k = Math.cos(side * Math.PI / 18), r = Math.sin(side * Math.PI / 18), way = [-sy * cp * k + cy * r, sp * k, -cy * cp * k - sy * r] as const;
      if (rocket) {
        // vanilla: slower than an arrow, from a little lower, and it wears the crossbow by three.
        shoot(this, of, p.x, ey - 0.05, p.z, ...way, ROCKET_SPEED, 1, p.id);
        this.damageItemIn(p, inv.selected, 3);
        continue;
      }
      const a = this.entities.spawnArrow(p.x, ey, p.z);
      a.crossbow = true;
      a.owner = p.id;
      a.ownerName = p.name;
      a.pickup = free || side ? 'creativeOnly' : 'allowed';
      a.crit = true;
      a.spectral = spectral;
      a.tip = tip;
      this.arrowFrom(a, s);
      a.shoot(...way, CROSSBOW_SPEED, 1, this.rand);
      this.damageItemIn(p, inv.selected, 1);
    }
    this.markInv(p);
    this.fxAt('crossbowShoot', p.x, ey, p.z);
  }

  /** What the enchantments of the weapon that sends an arrow give it. */
  private arrowFrom(a: Arrow, weapon: ItemStack | null | undefined): void {
    const e = enchantsOf(weapon);
    a.damage += powerBonus(e.power ?? 0);
    a.punch = e.punch ?? 0;
    a.pierce = e.piercing ?? 0;
    if (e.flame) a.fire = 2000; // vanilla: alight for 100 seconds
  }

  // --- Items in the world ------------------------------------------------------

  /**
   * Throw a stack from the player's eyes (vanilla Player.drop): forward along
   * the view, or scattered in every direction when `around` (death).
   */
  throwItem(p: ServerPlayer, stack: ItemStack, around = false): ItemEntity | null {
    const r = () => this.rng.next();
    let v: [number, number, number];
    if (around) {
      const f = r() * 0.5, g = r() * Math.PI * 2;
      v = [-Math.sin(g) * f, 0.2, Math.cos(g) * f];
    } else {
      const cp = Math.cos(p.pitch), k = r() * Math.PI * 2, l = 0.02 * r();
      v = [-Math.sin(p.yaw) * cp * 0.3 + Math.cos(k) * l, Math.sin(p.pitch) * 0.3 + 0.1 + (r() - r()) * 0.1, -Math.cos(p.yaw) * cp * 0.3 + Math.sin(k) * l];
    }
    return this.entities.spawnItem(p.x, p.y + eyeHeight(p.sneaking, p.prone) - 0.3, p.z, stack, v, PICKUP_DELAY_THROWN);
  }

  /** Pick up items touching the player's box grown by (1, 0.5, 1) (vanilla Player.aiStep). */
  private pickUpItems(p: ServerPlayer): void {
    // In the saddle, whatever the mount touches too (vanilla: the two boxes together, grown by (1, 0, 1)).
    const v = this.mounted(p), h = v ? v.width / 2 : PLAYER_WIDTH / 2;
    // (Whose moves come from afar, two at a time, passes everything on the way as well.)
    const w = p.reached, from = p.lag && w && Math.abs(w.x - p.x) < 2 && Math.abs(w.y - p.y) < 2 && Math.abs(w.z - p.z) < 2 ? w : p;
    p.reached = { x: p.x, y: p.y, z: p.z };
    const { min, max } = Math;
    for (const e of this.entities.itemsTouching(min(p.x, from.x) - h - 1, v ? v.y : min(p.y, from.y) - 0.5, min(p.z, from.z) - h - 1, max(p.x, from.x) + h + 1, max(p.y, from.y) + poseHeight(p.sneaking, p.prone) + (v ? 0 : 0.5), max(p.z, from.z) + h + 1)) {
      if (e.pickupDelay > 0) continue;
      const before = e.stack.count;
      const left = p.inventory.addStack(e.stack);
      if (left === before) continue;
      for (const o of this.players.values()) if (o.tracked.has(e.id)) o.send({ t: 'itemPickup', id: e.id, playerId: p.id, count: before - left });
      if (left <= 0) this.entities.remove(e);
      else { e.stack.count = left; e.stackChanged = true; }
      this.markInv(p);
    }
  }

  /** Orbs touching the same box give their experience one at a time, two ticks apart (vanilla ExperienceOrb.playerTouch). */
  private pickUpXp(p: ServerPlayer): void {
    if (p.xpDelay > 0) return;
    const h = PLAYER_WIDTH / 2 + 1 + ORB_HALF, top = p.y + poseHeight(p.sneaking, p.prone) + 0.5;
    for (const o of this.entities.orbs.values()) {
      if (o.removed || Math.abs(o.x - p.x) > h || Math.abs(o.z - p.z) > h || o.y > top || o.y + ORB_SIZE < p.y - 0.5) continue;
      p.xpDelay = 2;
      for (const q of this.players.values()) if (q.tracked.has(o.id)) q.send({ t: 'itemPickup', id: o.id, playerId: p.id, count: 1 });
      if (--o.count <= 0) this.entities.remove(o);
      this.giveXp(p, this.mend(p, o.value));
      return;
    }
  }

  /**
   * Mending (vanilla ExperienceOrb.repairPlayerItems): the points of an orb go
   * into something worn or held that needs them, picked at random, two
   * durability a point; what is left over is experience.
   */
  private mend(p: ServerPlayer, points: number): number {
    const inv = p.inventory;
    while (points > 0) {
      const worn = [inv.selectedStack(), inv.offhand, ...inv.armor].filter((s): s is ItemStack => !!s?.damage && enchantLevel(s, 'mending') > 0);
      if (!worn.length) break;
      const s = worn[Math.floor(this.rand() * worn.length)], n = Math.min(points * MENDING, s.damage!);
      if (s.damage === n) delete s.damage; else s.damage! -= n;
      points -= Math.floor(n / MENDING);
      this.markInv(p);
    }
    return points;
  }

  /** Experience for a player, with the chime every five levels (vanilla giveExperienceLevels). */
  giveXp(p: ServerPlayer, points: number): void {
    const gained = p.stats.gainXp(points), level = p.stats.xp.level;
    if (gained > 0 && Math.floor(level / 5) > Math.floor((level - gained) / 5) && this.tickCount - p.levelRang > 100) {
      p.levelRang = this.tickCount;
      this.fxAt('levelUp', p.x, p.y, p.z, level);
    }
  }

  /**
   * Tell every player about the item entities near them: spawns, moves,
   * stack changes and removals. Each player tracks their own set.
   */
  private syncEntities(): void {
    const ents = this.entities;
    const all = [...ents.all()];
    const range2 = ITEM_TRACKING_RANGE * ITEM_TRACKING_RANGE;
    const moved: ReturnType<typeof ents.all> extends Generator<infer E> ? E[] : never = [];
    for (const e of all) {
      // (Not yet sent at all is NaN, and that counts as moved.)
      if (!(Math.abs(e.x - e.sentX) + Math.abs(e.y - e.sentY) + Math.abs(e.z - e.sentZ) <= 1e-4)) moved.push(e);
    }
    for (const p of this.players.values()) {
      const removed: number[] = [];
      for (const id of p.tracked) {
        const e = ents.items.get(id) ?? ents.falling.get(id) ?? ents.arrows.get(id) ?? ents.thrown.get(id) ?? ents.orbs.get(id) ?? ents.clouds.get(id) ?? ents.bobbers.get(id);
        if (!e && this.mobs.mobs.has(id)) continue; // mobs are synced by syncMobs
        if (!e || (e.x - p.x) ** 2 + (e.z - p.z) ** 2 > range2 * 1.1) { p.tracked.delete(id); removed.push(id); }
      }
      if (removed.length) p.send({ t: 'entityRemove', ids: removed });
      for (const e of all) {
        if (p.tracked.has(e.id)) {
          if (e.stackChanged) p.send({ t: 'entityAdd', entity: e.state() });
          continue;
        }
        if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 > range2) continue;
        p.tracked.add(e.id);
        p.send({ t: 'entityAdd', entity: e.state(), ...this.ownOf(p, e.id) });
      }
      const data: number[] = [];
      for (const e of moved) if (p.tracked.has(e.id)) data.push(e.id, e.x, e.y, e.z);
      if (data.length) p.send({ t: 'entityMoves', data });
    }
    for (const e of moved) { e.sentX = e.x; e.sentY = e.y; e.sentZ = e.z; }
    for (const e of all) e.stackChanged = false;
    this.entities.removedThisTick.length = 0;
    const burned = this.entities.burnedThisTick;
    for (let i = 0; i < burned.length; i += 3) this.fx('itemBurn', burned[i], burned[i + 1], burned[i + 2]);
    burned.length = 0;
  }

  // --- Mobs and combat ---------------------------------------------------------

  /**
   * Chunks within 128 blocks of a player gain inhabited time (vanilla
   * ServerChunkCache.tickChunks: chunks in spawning range), counted here
   * once a second.
   */
  private tickInhabited(): void {
    const seen = new Set<string>();
    for (const p of this.players.values()) {
      if (p.gameMode === 'spectator') continue;
      const pcx = Math.floor(p.x / CHUNK_SIZE), pcz = Math.floor(p.z / CHUNK_SIZE);
      for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) {
        const k = `${pcx + dx},${pcz + dz}`;
        if (seen.has(k) || !this.world.getChunk(pcx + dx, pcz + dz)) continue;
        seen.add(k);
        this.inhabited.set(k, (this.inhabited.get(k) ?? 0) + 20);
      }
    }
  }

  /** Vanilla local difficulty at a column (DifficultyInstance for its chunk). */
  localDifficultyAt(x: number, z: number): number {
    const k = `${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`;
    const moon = MOON_BRIGHTNESS[moonPhase(this.sim.time.day)];
    return localDifficulty(this._difficulty, this.sim.time.game, this.inhabited.get(k) ?? 0, moon);
  }

  /** A player as mobs see them. */
  private mobPlayer(p: ServerPlayer): MobPlayer {
    return {
      id: p.id, x: p.x, y: p.y, z: p.z, eyeY: p.y + eyeHeight(p.sneaking, p.prone),
      attackable: p.gameMode !== 'creative' && !p.stats.dead && p.reading <= 0 && this._difficulty !== 'peaceful', // (vanilla LivingEntity.canAttack)
      held: p.inventory.selectedStack()?.item ?? null, sneaking: p.sneaking, sprinting: p.sprinting, visible: visibility(p), hat: p.inventory.armor[0]?.item,
      yaw: p.yaw, pitch: p.pitch, bed: p.sleeping ? { ...p.sleeping, timer: p.sleepTimer } : undefined,
      halfWidth: PLAYER_WIDTH / 2, height: poseHeight(p.sneaking, p.prone), riding: p.riding ?? undefined,
      rest: p.stats.rest, masked: p.inventory.armor[0]?.item === 'blockbound:carved_pumpkin',
      gold: p.inventory.armor.some((st) => st?.item.startsWith('blockbound:golden_')),
      health: p.stats.health, hasEffect: (id) => p.stats.effects.has(id),
    };
  }

  private *mobPlayers(): Generator<MobPlayer> {
    // Mobs neither see, target, spawn around nor stay loaded for spectators (vanilla EntitySelector.NO_SPECTATORS).
    for (const p of this.players.values()) if (!p.stats.dead && p.gameMode !== 'spectator') yield this.mobPlayer(p);
  }

  /** Spawn a mob (spawn eggs and commands later; tests now). */
  spawnMob(type: MobType, x: number, y: number, z: number, yaw?: number): Mob {
    return this.mobs.spawn(type, x, y, z, yaw);
  }

  /**
   * A player attacks a mob (vanilla Player.attack): damage scales with the
   * attack strength, a falling full-strength hit is critical (x1.5), a
   * sprinting full-strength hit knocks back further, and a full-strength
   * sword hit on the ground sweeps the mobs beside the target.
   */
  /** Why a body cannot be struck from an eye (null: it can). Over a network, where it was a moment ago counts too. */
  outOfReach(p: ServerPlayer, ex: number, ey: number, ez: number, id: number, at: { x: number; y: number; z: number }, half: number, height: number, deep = half): 'too far' | 'not in sight' | null {
    const reach = entityReach(p.gameMode === 'creative') + 1, w = this.world;
    let near = false;
    const hit = (o: { x: number; y: number; z: number }) => {
      const dx = Math.max(0, Math.abs(ex - o.x) - half), dz = Math.max(0, Math.abs(ez - o.z) - deep), dy = Math.max(0, o.y - ey, ey - (o.y + height));
      if (dx * dx + dy * dy + dz * dz > reach * reach) return false;
      near = true;
      return canSeeBox(w, ex, ey, ez, o.x, o.y, o.z, half, height, false, deep);
    };
    if (hit(at)) return null;
    // The neck and head of a long animal are as good to strike as its middle, and the tail of the longest.
    const m = this.mobs.mobs.get(id);
    if (m) for (const s of m.stretches) if (hit({ x: at.x - Math.sin(m.yaw) * s.ahead, y: at.y, z: at.z - Math.cos(m.yaw) * s.ahead })) return null;
    if (this.guard) for (const o of this.trails.past(id, this.tickCount, p.lag)) if (hit(o)) return null;
    return near ? 'not in sight' : 'too far';
  }

  attackEntity(p: ServerPlayer, id: number): boolean {
    // Nobody strikes with a hand that is busy eating, drawing or blocking (vanilla Minecraft.startAttack).
    if (p.stats.dead || p.sleeping || p.using) return false;
    this.playerSync.event(p, 'swing');
    const m = this.mobs.mobs.get(id);
    if (!m) return this.batBack(p, id) || attackPlayer(this, p, this.playerSync.byEntity(id));
    if (!m.alive) return false;
    const h = m.width / 2;
    const ex = p.x, ey = p.y + eyeHeight(p.sneaking, p.prone), ez = p.z;
    const struck = m.dragon ? partStruck(this, p, m) : null, part = struck && 'part' in struck ? struck.part : undefined;
    const no = struck ? ('no' in struck ? struck.no : null) : this.outOfReach(p, ex, ey, ez, id, m, m.halfX, m.height, m.halfZ);
    if (no) { this.reject(p, 'attack', no); return false; }
    if (this.rules?.struckMob?.(p, m)) return true;
    if (m.lifeless) {
      const b = this.blow(p, targetKind(m));
      this.mobs.hurt(m, b.damage, { cause: 'player', player: { id: p.id, x: p.x, z: p.z } });
      this.hitCosts(p, b.item);
      return true;
    }
    const { item, weapon, strong, sprintHit, crit, sweep, damage, plain, strength, push, fell } = this.blow(p, targetKind(m));
    const dealt = this.mobs.hurt(m, damage, { cause: 'player', player: { id: p.id, x: p.x, z: p.z }, breach: enchantLevel(weapon, 'breach'), part });
    const look: [number, number] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    const at = { x: p.x, y: ey, z: p.z };
    if (dealt <= 0) {
      this.fxAt('attackNoDamage', at.x, at.y, at.z);
      return false;
    }
    this.mobs.noteFight(p.id, 'hit', m);
    if (push) {
      // vanilla: +1 knockback along the look for a sprint and for each level of Knockback, and the attacker stops sprinting.
      this.mobs.knockback(m, push, look[0], look[1]);
      p.sprinting = false;
      p.sprintSpent = true;
      if (sprintHit) this.fxAt('attackKnockback', at.x, at.y, at.z);
    }
    if (sweep) {
      for (const o of this.mobs.touching(m.x - h - 1, m.y - 0.25, m.z - h - 1, m.x + h + 1, m.y + m.height + 0.25, m.z + h + 1)) {
        if (o === m || o.def.thing || o.dragon || (o.x - p.x) ** 2 + (o.y - p.y) ** 2 + (o.z - p.z) ** 2 >= 9) continue;
        this.mobs.knockback(o, 0.4, look[0], look[1]);
        const swept = (1 + sweepRatio(enchantLevel(weapon, 'sweeping_edge')) * plain + bonusDamage(weapon, targetKind(o))) * strength;
        if (this.mobs.hurt(o, swept, { cause: 'player', player: { id: p.id, x: p.x, z: p.z } }) > 0) afterHit(this, p, o, weapon, true);
      }
      // The sweep arc in front of the player (vanilla sweepAttack particle at the look, half height).
      this.fxAt('attackSweep', p.x - look[0], p.y + poseHeight(p.sneaking, p.prone) * 0.5, p.z - look[1]);
    }
    if (crit) { this.fxAt('attackCrit', at.x, at.y, at.z); this.mobEvent(m, 'crit'); }
    else if (!sweep) this.fxAt(strong ? 'attackStrong' : 'attackWeak', at.x, at.y, at.z);
    // Damage indicator hearts for a hit of more than 2 (vanilla: one per 2 damage, at half height).
    if (dealt > 2) this.fxAt('damageIndicator', m.x, m.y + m.height * 0.5, m.z, Math.floor(dealt * 0.5));
    afterHit(this, p, m, weapon, true);
    if (fell) smashed(this, p, m, fell, enchantLevel(weapon, 'wind_burst'), (f) => f === m);
    this.hitCosts(p, item);
    return true;
  }

  /** A ghast's fireball struck by a player goes where they look, and is theirs now (vanilla AIM_DEFLECT). */
  private batBack(p: ServerPlayer, id: number): boolean {
    const t = this.entities.thrown.get(id);
    if (t?.fireball !== 'big' || t.removed) return false;
    const ey = p.y + eyeHeight(p.sneaking, p.prone);
    if (this.outOfReach(p, p.x, ey, p.z, id, { x: t.x, y: t.y - 0.5, z: t.z }, 0.5, 1)) return false;
    const c = Math.cos(p.pitch);
    t.owner = p.id; t.age = 0;
    t.vx = -Math.sin(p.yaw) * c; t.vy = Math.sin(p.pitch); t.vz = -Math.cos(p.yaw) * c;
    p.attackTicker = 0;
    this.fxAt('attackStrong', p.x, ey, p.z);
    return true;
  }

  /** What Strength and Weakness add to a player's blows. */
  attackBonusOf(p: ServerPlayer): number { return attackBonus((id) => p.stats.effects.get(id)); }

  /** How hard a player's next hit lands, restarting their attack strength (vanilla Player.attack, first half). */
  blow(p: ServerPlayer, target: TargetKind): Blow {
    // (Whoever spins along behind a trident strikes with that: vanilla autoSpinAttackDmg.)
    const held = p.spin ? p.spin.item : p.inventory.selectedStack();
    const item = held ? getItem(held.item) : undefined;
    // vanilla: what a weapon gives its bearer (its damage and its speed) changes once a tick, so a blow in the very moment of
    // changing hands still has that of the thing before, while its enchantments and its smash are the new one's: attribute swapping.
    const base = p.spin ? SPIN_DAMAGE : (p.lastHeld ? getItem(p.lastHeld)?.tool?.attackDamage : undefined) ?? 1;
    const f = Math.max(0, Math.min(1, (p.attackTicker + 0.5) / attackStrengthDelay(p.lastHeld, levelOf(p, 'haste'), levelOf(p, 'mining_fatigue'))));
    p.attackTicker = 0;
    const strong = f > 0.9;
    const sprintHit = p.sprinting && strong;
    const crit = strong && p.stats.fallDistance > 0 && !p.onGround && p.riding === null && !isClimbing(this.world, p) && !isInWater(this.world, p) && !p.sprinting && !p.stats.effects.has('blindness');
    const plain = playerAttackDamage(Math.max(0, base + attackBonus((id) => p.stats.effects.get(id))), f, crit);
    // A mace that comes down from above strikes the harder the further it fell.
    const fell = item?.tool?.kind === 'mace' && p.stats.fallDistance > SMASH_FROM ? p.stats.fallDistance : 0, smash = smashDamage(fell, enchantLevel(held, 'density')) * (crit ? 1.5 : 1);
    // What the enchantments add grows with the strength of the blow, but not with a critical one.
    const damage = plain + smash + bonusDamage(held, target) * f, push = (sprintHit ? 0.5 : 0) + 0.5 * enchantLevel(held, 'knockback');
    return { item, weapon: held, strong, sprintHit, crit, damage, plain, fell, strength: f, push, sweep: strong && !crit && !sprintHit && p.onGround && item?.tool?.kind === 'sword' };
  }

  /** Hunger and wear for a hit that landed (swords 1, other tools 2). */
  hitCosts(p: ServerPlayer, item: ItemDef | undefined): void {
    p.stats.addExhaustion(0.1, p.gameMode === 'creative');
    if (p.spin) { if (p.inventory.at(p.spin.slot)?.item === p.spin.item.item) this.damageItemIn(p, p.spin.slot, 1); return; }
    if (item?.tool && item.tool.kind !== 'shears') this.damageHeldItem(p, ['sword', 'mace', 'trident'].includes(item.tool.kind) ? 1 : 2);
  }

  /** Names and leads, before anything of the mob's own (vanilla Mob.checkAndHandleImportantInteractions and Entity.interact). */
  private nameOrLeash(p: ServerPlayer, m: Mob, held: ItemStack | null): boolean {
    const useOne = () => { if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); } };
    if (held?.item === 'blockbound:name_tag' && held.name) {
      m.customName = held.name;
      m.persistent = true;
      m.extraVersion++;
      useOne();
      return true;
    }
    // Sneaking, whatever the player leads is tied to this one instead.
    if (p.sneaking && canLeash(m) && !m.baby) {
      const led = this.mobs.leashedTo(p.id, p).filter((o) => o !== m && m.leash?.holder !== `mob:${o.id}`);
      for (const o of led) this.mobs.leash(o, `mob:${m.id}`);
      if (led.length) { this.leashSound(m.x, m.y + 0.5, m.z); return true; }
    }
    if (held?.item === 'blockbound:shears') {
      const tied = [...(m.leash ? [m] : []), ...this.mobs.leashedTo(`mob:${m.id}`)];
      if (tied.length) {
        for (const o of tied) this.mobs.unleash(o, true);
        this.mobEvent(m, 'shear');
        this.damageHeldItem(p, 1);
        return true;
      }
    }
    if (m.leash?.holder === p.id) { this.mobs.unleash(m, p.gameMode !== 'creative'); this.sound('item.lead.untied', m.x, m.y + 0.5, m.z); return true; }
    if (held?.item === 'blockbound:lead' && canLeash(m) && !(m.leash && !/^(mob|knot):/.test(m.leash.holder))) {
      if (m.leash) this.mobs.unleash(m, true);
      this.mobs.leash(m, p.id);
      this.leashSound(m.x, m.y + 0.5, m.z);
      useOne();
      return true;
    }
    return false;
  }

  /**
   * A fence is used (vanilla LeadItem.bindPlayerMobs and
   * LeashFenceKnotEntity.interact): whatever the player leads is tied to it;
   * leading nothing, they take what is tied there; shears cut it all loose.
   */
  private useFence(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const knot = knotId(x, y, z), at = { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, tied = this.mobs.leashedTo(knot);
    if (tied.length && p.inventory.selectedStack()?.item === 'blockbound:shears') {
      for (const m of tied) this.mobs.unleash(m, true);
      this.mobEvent(tied[0], 'shear');
      this.damageHeldItem(p, 1);
      return true;
    }
    const led = this.mobs.leashedTo(p.id, at, 7);
    for (const m of led) this.mobs.leash(m, knot);
    if (!led.length) for (const m of tied) this.mobs.leash(m, p.id);
    if (!led.length && !tied.length) return false;
    this.leashSound(at.x, at.y, at.z);
    return true;
  }

  private leashSound(x: number, y: number, z: number): void { this.fx('leash', x, y, z); }

  /** Use the held item on a mob: shears on a sheep. */
  interactEntity(p: ServerPlayer, id: number, high = 0): boolean {
    if (p.stats.dead || p.sleeping) return false;
    const m = this.mobs.mobs.get(id);
    if (!m || !m.alive) return false;
    if (m.prop ? this.outOfReach(p, p.x, p.y + eyeHeight(p.sneaking, p.prone), p.z, id, m, m.halfX, m.height, m.halfZ) === 'too far' : (m.x - p.x) ** 2 + (m.y - p.y) ** 2 + (m.z - p.z) ** 2 > 36) return false;
    const held = p.inventory.selectedStack();
    if (m.prop && !(m.type === 'armor_stand' && held?.item === 'blockbound:name_tag')) return useOnProp(this, p, m, Math.max(0, Math.min(m.height, high)));
    if (this.nameOrLeash(p, m, held)) return true;
    if (held?.item === 'blockbound:shears' && (this.mobs.shear(m) || this.mobs.shearBogged(m) || this.mobs.shearOther(m))) {
      this.damageHeldItem(p, 1);
      return true;
    }
    if (m.type === 'sulfur_cube') {
      const did = this.mobs.useOnCube(m, held?.item ?? null, p.id);
      if (did === 'cut') { this.damageHeldItem(p, 1); return true; }
      if (did === 'used') { if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); } return true; }
      if (did === 'lit') {
        const steel = held!.item === 'blockbound:flint_and_steel';
        this.sound(steel ? 'item.flintandsteel.use' : 'item.firecharge.use', m.x, m.y + 0.5, m.z);
        if (steel) this.damageHeldItem(p, 1); else if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); }
        return true;
      }
    }
    // vanilla Armadillo.mobInteract: brushing one costs the brush 16 of its 64 uses.
    if (held?.item === 'blockbound:brush' && this.mobs.brush(m)) {
      this.damageHeldItem(p, 16);
      this.sound('entity.armadillo.brush', m.x, m.y + 0.3, m.z);
      return true;
    }
    // vanilla Creeper.mobInteract: flint and steel, or a fire charge, sets it off.
    if (held && (held.item === 'blockbound:flint_and_steel' || held.item === 'blockbound:fire_charge') && this.mobs.lightCreeper(m)) {
      this.sound(held.item === 'blockbound:flint_and_steel' ? 'item.flintandsteel.use' : 'item.firecharge.use', m.x, m.y + 1, m.z, 1, 0.8 + this.rng.next() * 0.4);
      if (held.item === 'blockbound:flint_and_steel') this.damageHeldItem(p, 1); else if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); }
      return true;
    }
    // vanilla MushroomCow.mobInteract: stew into a bowl, and flowers for the brown ones.
    if (m.type === 'mooshroom' && held) {
      const stew = held.item === 'blockbound:bowl' ? this.mobs.milkStew(m) : null;
      if (stew) {
        if (p.gameMode === 'creative') { if (p.inventory.findSlot(stew.item) < 0) p.inventory.addStack(stew); }
        else if (held.count === 1) p.inventory.slots[p.inventory.selected] = stew;
        else { held.count--; if (p.inventory.addStack(stew) > 0) this.throwItem(p, stew); }
        this.markInv(p);
        return true;
      }
      if (this.mobs.feedFlower(m, held.item)) { if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); } return true; }
    }
    // vanilla Cow and Goat.mobInteract: a bucket on a grown cow or goat fills with milk (creative keeps the empty bucket).
    if (held?.item === 'blockbound:bucket' && (m.type === 'cow' || m.type === 'mooshroom' || m.type === 'goat') && !m.baby) {
      this.fx('milk', m.x, m.y + 1, m.z, m.type);
      const inv = p.inventory;
      if (p.gameMode === 'creative') {
        if (inv.findSlot('blockbound:milk_bucket') < 0) inv.add('blockbound:milk_bucket', 1);
      } else if (held.count === 1) {
        inv.slots[inv.selected] = { item: 'blockbound:milk_bucket', count: 1 };
      } else {
        held.count--;
        if (inv.add('blockbound:milk_bucket', 1) > 0) this.throwItem(p, { item: 'blockbound:milk_bucket', count: 1 });
      }
      this.markInv(p);
      return true;
    }
    // vanilla Bucketable.bucketMobPickup: a water bucket takes a fish or a tadpole, and keeps its kind, its age and its name.
    const into = BUCKETS[m.type];
    const cube = m.type === 'sulfur_cube'; // (a dry bucket for a grown sulfur cube, block and all)
    if (held?.item === (cube ? 'blockbound:bucket' : 'blockbound:water_bucket') && into && !(cube && (m.baby || m.cubeFuse >= 0))) {
      const data = cube ? SWALLOWABLE.indexOf(m.carried ?? '') + 1 : m.type === 'tadpole' ? m.tadAge : bucketData(m.type, m.variant, m.growAge);
      const full: ItemStack = { item: into, count: 1, ...(data > 0 ? { data } : {}), ...(m.customName ? { name: m.customName } : {}) };
      if (cube) this.sound('entity.sulfur_cube.absorb', m.x, m.y + 0.4, m.z); else this.fx('fillWater', m.x, m.y + 0.2, m.z);
      this.mobs.remove(m);
      if (cube && p.gameMode !== 'creative' && held.count > 1) { held.count--; if (p.inventory.addStack(full) > 0) this.throwItem(p, full); }
      else if (p.gameMode !== 'creative') p.inventory.slots[p.inventory.selected] = full;
      else if (p.inventory.findSlot(full.item) < 0) p.inventory.addStack(full);
      this.markInv(p);
      return true;
    }
    const useOne = () => {
      if (p.gameMode === 'creative') return;
      p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.markInv(p);
    };
    // A boat: sneaking, look into its hold; otherwise sit down in it.
    if (m.craft) return p.sneaking ? this.openMount(p, m) : this.getOn(p, m) || (!!m.def.craft!.rows && p.riding !== m.id && this.openMount(p, m));
    if (m.cart) {
      if (m.hold) return this.openMount(p, m);
      if (m.cart.cell) return this.commandBlocks.showCart(p, m);
      if (m.type === 'furnace_minecart') { const coal = held?.item === 'blockbound:coal' || held?.item === 'blockbound:charcoal'; if (stoke(m, p, coal)) useOne(); return coal || m.cart.fuel > 0; }
      return !p.sneaking && m.type === 'minecart' && this.getOn(p, m);
    }
    if (m.steed && held?.item !== `blockbound:${m.type}_spawn_egg`) {
      if (held?.item === 'blockbound:shears' && !p.sneaking && this.mobs.shearMount(m)) { this.damageHeldItem(p, 1); return true; }
      // vanilla mobInteract: sneaking, look into its bags; otherwise feed it, dress it or climb on.
      if (p.sneaking && (!m.isVehicle || m.def.mount!.seats > 1) && this.openMount(p, m)) return true;
      const used = this.mobs.interactMount(m, p.id, held?.item ?? null, p.sneaking);
      if (used === 'used') {
        useOne();
        // (What was in a bucket is eaten; the water stays.)
        if (held?.item.endsWith('fish_bucket') || /:(cod|salmon)_bucket$/.test(held?.item ?? '')) if (p.gameMode !== 'creative' && p.inventory.addStack({ item: 'blockbound:water_bucket', count: 1 }) > 0) this.throwItem(p, { item: 'blockbound:water_bucket', count: 1 });
      }
      return used === 'ride' ? this.getOn(p, m) : used !== false;
    }
    if (this.mobs.mendGolem(m, held?.item ?? null)) { useOne(); return true; }
    if (m.copper) {
      const did = this.mobs.interactCopper(m, this.mobPlayer(p), held?.item ?? null);
      if (did === 'used') useOne(); else if (did === 'worn') this.damageHeldItem(p, 1);
      if (did) return true;
    }
    if (m.allay && held?.item !== 'blockbound:allay_spawn_egg') {
      const did = this.mobs.interactAllay(m, this.mobPlayer(p), held ?? null);
      if (did === 'used') useOne();
      else if (did) { if (p.inventory.addStack(did.back) > 0) this.throwItem(p, did.back); this.markInv(p); }
      return did !== false;
    }
    // vanilla PiglinAi.mobInteract: an ingot for something in return.
    if (held && this.mobs.offerGold(m, held.item)) { useOne(); return true; }
    if (m.def.tameable) {
      const used = this.mobs.interactPet(m, p.id, held?.item ?? null, held?.damage, held);
      if (used === 'used') useOne();
      if (used === 'sheared') this.damageHeldItem(p, 1);
      return used !== false;
    }
    // vanilla ZombieVillager.mobInteract: a golden apple after a splash of weakness.
    if (held?.item === 'blockbound:golden_apple' && m.type === 'zombie_villager') {
      if (this.mobs.startCure(m, p.id)) useOne();
      return true;
    }
    // vanilla Villager and WanderingTrader.mobInteract.
    if ((m.type === 'villager' || m.type === 'wandering_trader') && !p.sneaking && held?.item !== `blockbound:${m.type}_spawn_egg`) {
      const merchant = this.mobs.trade(m, p.id);
      if (!merchant) return false;
      if (merchant === 'no') return true;
      this.closeMenu(p, false);
      this.openMenu(p, new MerchantMenu(this.menuOwner(p), merchant, () => m.alive && !p.stats.dead && m.trader?.customer === p.id && (m.x - p.x) ** 2 + (m.y - p.y) ** 2 + (m.z - p.z) ** 2 <= 64));
      return true;
    }
    if (m.type === 'panda') {
      const used = this.mobs.interactPanda(m, p.id, held?.item ?? null);
      if (used === 'used') useOne();
      if (used) return true;
    }
    if (!held) return false;
    if (m.type === 'ocelot' && this.mobs.interactOcelot(m, p, held.item)) { useOne(); return true; }
    // vanilla DyeItem.interactLivingEntity: recolour an unsheared sheep.
    if (held.item.endsWith('_dye') && m.type === 'sheep') {
      const colour = held.item.slice('blockbound:'.length, -'_dye'.length) as B.SheepColour;
      if (!SHEEP_WOOL_COLOURS.includes(colour) || !this.mobs.dye(m, colour)) return false;
      this.fx('dye', m.x, m.y + 0.6, m.z);
      useOne();
      return true;
    }
    // vanilla Mob.spawnOffspringFromSpawnEgg: an egg of the animal's own kind makes a baby.
    if (held.item === `blockbound:${m.type}_spawn_egg`) {
      if (!this.mobs.spawnBabyFromEgg(m, p.id)) return false;
      useOne();
      return true;
    }
    // vanilla Animal.mobInteract: breeding food makes it fall in love, or helps a baby grow.
    if (m.def.food.includes(held.item)) {
      if (!this.mobs.feed(m, p.id)) return false;
      // vanilla Axolotl.usePlayerItem: it takes the fish and leaves the water.
      if (m.type === 'axolotl') {
        if (p.gameMode !== 'creative') { p.inventory.slots[p.inventory.selected] = { item: 'blockbound:water_bucket', count: 1 }; this.markInv(p); }
      } else useOne();
      return true;
    }
    return false;
  }

  /**
   * A monster's melee hit (vanilla Mob.doHurtTarget): its attack damage,
   * scaled by difficulty, knockback away from it, and a burning zombie may
   * set the player alight.
   */
  private mobAttack(m: Mob, mp: MobPlayer, ram?: { strength: number; x: number; z: number }): boolean {
    const p = this.players.get(mp.id);
    if (!p || p.stats.dead || p.gameMode === 'creative') return false;
    const weapon = m.equipment.mainhand;
    const amount = p.stats.scaleMobDamage(m.attackDamage + bonusDamage(weapon, targetKind(p)));
    if (amount <= 0) return false;
    p.stats.lastAttacker = m.displayName;
    // A mob's axe knocks a shield aside too (vanilla getSecondsToDisableBlocking).
    const { dealt, fresh, blocked } = this.strike(p, amount, 'mob', m, isAxe(m.equipment.mainhand?.item) ? AXE_DISABLE_TICKS : 0);
    // vanilla noAggroMobAttack: a goat's charge does not bring the player's pets down on it. A shield takes half its shove.
    if (ram) {
      if (dealt > 0 || blocked) this.knock(p, { strength: ram.strength * (blocked ? 0.5 : 1), x: ram.x, z: ram.z });
      return dealt > 0;
    }
    if (blocked && m.ravager && caught(m, this.mobs) === 'throws') this.knock(p, { strength: 1, x: m.x - p.x, z: m.z - p.z });
    if (dealt > 0 || blocked) this.mobs.noteFight(p.id, 'hurtBy', m);
    if (dealt <= 0) return false;
    const base = { strength: 0.4, x: m.x - p.x, z: m.z - p.z }, shove = 0.5 * enchantLevel(weapon, 'knockback');
    if (fresh) { if (shove) this.knock(p, base, { ...base, strength: shove }); else this.knock(p, base); }
    afterHit(this, m, p, weapon, true);
    // vanilla doHurtTarget: burning zombies set you alight, husks leave you hungry, cave spiders poison.
    this.mobs.hitEffects(m, p.x, p.z, (ticks) => p.stats.ignite(ticks), (id, ticks) => { if (ticks > 0) p.stats.addEffect(id, ticks, 0); });
    return true;
  }

  /**
   * A skeleton looses an arrow (vanilla AbstractSkeleton.performRangedAttack):
   * from just below its eyes at the target's lower third, aimed a little high
   * for the drop, at 1.6 blocks a tick with less scatter on harder
   * difficulties; base damage 2 plus a small difficulty-weighted random part.
   */
  private mobShoot(m: Mob, mp: MobPlayer, power: number): void {
    const level = DIFFICULTIES.indexOf(this._difficulty);
    const a = this.entities.spawnArrow(m.x, m.eyeY - 0.1, m.z);
    a.owner = m.id;
    a.ownerName = m.displayName;
    const tri = (mode: number, dev: number) => mode + dev * (this.rng.next() - this.rng.next());
    // (Weaker than vanilla's, as players asked: a third less from a skeleton's bow, and not as sure of its aim.)
    const archer = ARCHERS.has(m.type);
    a.damage = (power * 2 + tri(level * 0.11, 0.57425)) * (archer ? 0.65 : 1);
    this.arrowFrom(a, m.equipment.mainhand);
    const ty = mp.y + (mp.height ?? 1.8) / 3;
    const dx = mp.x - m.x, dz = mp.z - m.z;
    a.shoot(dx, ty - a.y + Math.hypot(dx, dz) * 0.2, dz, 1.6, 14 - level * 4 + (archer ? 4 : 0), () => this.rng.next());
    // vanilla Stray.getArrow: its arrows carry Slowness for 30 seconds.
    if (m.type === 'stray') a.effect = { id: 'slowness', duration: 600 };
    if (m.type === 'parched') a.effect = { id: 'weakness', duration: 600 }; // vanilla Parched.getArrow
    if (m.type === 'bogged') a.effect = { id: 'poison', duration: 100 }; // vanilla Bogged.getArrow: five seconds
  }

  /** Mobs and living, non-spectating players near an arrow's path. */
  private arrowStruck(a: Arrow): void {
    if (a.trident) { tridentLands(this, a); return; }
    if (a.crossbow) this.sound('item.crossbow.hit', a.x, a.y, a.z, 1, 1.2 / (Math.random() * 0.2 + 0.9)); else this.fxAt('arrowHit', a.x, a.y, a.z);
  }
  *arrowTargets(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, owner?: number | string | null): Generator<ArrowTarget> {
    // A mob's arrow never hits the mob it rides or its own riders (vanilla canHitEntity: same vehicle).
    const shooter = typeof owner === 'number' ? this.mobs.mobs.get(owner) : undefined;
    const root = shooter?.rootVehicle;
    const archer = typeof owner === 'string' ? this.players.get(owner) : undefined, mount = archer?.riding;
    // Whoever shoots from afar aims at what they see, and that is a moment old: there it strikes as well.
    const ago = this.guard && archer?.lag ? Math.max(0, Math.min(archer.lag + 4, this.tickCount - (archer.seen ?? this.tickCount - archer.lag))) : 0, wide = ago ? 3 : 0, past = (id: number) => (ago ? this.trails.at(id, this.tickCount, ago) : null);
    for (const m of this.mobs.reaching(x0 - 2 - wide, y0 - wide, z0 - 2 - wide, x1 + 2 + wide, y1 + wide, z1 + 2 + wide)) {
      if ((root && m !== shooter && m.rootVehicle === root) || m.id === mount) continue;
      if (m.dragon) { if (m !== shooter) yield* partTargets(m, past(m.id)); continue; }
      if (m.prop) { if (isHung(m.type) || m.type === 'cushion' || (m.type === 'armor_stand' && !m.prop.unseen && !m.prop.stand!.spot)) yield { kind: 'mob', id: m.id, x: m.x, y: m.y, z: m.z, halfWidth: m.halfX, halfDepth: m.halfZ, height: m.height }; continue; }
      yield { kind: 'mob', id: m.id, x: m.x, y: m.y, z: m.z, halfWidth: m.width / 2, height: m.height };
      const was = past(m.id);
      if (was) yield { kind: 'mob', id: m.id, ...was, halfWidth: m.width / 2, height: m.height };
      // The head of a long animal sticks out of its box.
      for (const s of m.stretches) yield { kind: 'mob', id: m.id, x: m.x - Math.sin(m.yaw) * s.ahead, y: m.y, z: m.z - Math.cos(m.yaw) * s.ahead, halfWidth: s.half, height: m.height };
    }
    const h = PLAYER_WIDTH / 2;
    for (const p of this.players.values()) {
      // vanilla AbstractArrow.canHitEntity: past those of one's own side.
      if (p.stats.dead || p.gameMode === 'spectator' || (typeof owner === 'string' && owner !== p.id && this.rules?.allied?.(owner, p.id))) continue;
      const ht = poseHeight(p.sneaking, p.prone), was = p === archer || !ago ? null : this.playerSync.seenBy(archer!, p) ?? past(p.entityId);
      if (was) yield { kind: 'player', id: p.id, ...was, halfWidth: h, height: ht };
      if (p.x + h < x0 || p.x - h > x1 || p.z + h < z0 || p.z - h > z1 || p.y + ht < y0 || p.y > y1) continue;
      yield { kind: 'player', id: p.id, x: p.x, y: p.y, z: p.z, halfWidth: h, height: ht };
    }
  }

  /**
   * An arrow hits a mob or player: damage, and knockback along its flight
   * (vanilla Projectile.calculateHorizontalHurtKnockbackDirection). Mob-shot
   * arrows scale with difficulty against players like any mob attack.
   */
  private arrowHit(a: Arrow, t: ArrowTarget, damage: number): boolean | 'back' {
    if (a.trident) return tridentHits(this, a, t);
    const back = { x: -a.vx, z: -a.vz };
    if (t.kind === 'mob') {
      const m = this.mobs.mobs.get(t.id as number);
      if (!m) return false;
      if (m.type === 'breeze') { this.sound('entity.breeze.deflect', m.x, m.y + 1, m.z); return false; } // vanilla #deflects_projectiles
      const shooter = typeof a.owner === 'string' ? this.players.get(a.owner) : undefined;
      // A mob's arrow: the mob that shot it is who the victim turns on (vanilla skeleton infighting).
      const mobShooter = typeof a.owner === 'number' ? this.mobs.mobs.get(a.owner) : undefined;
      // A burning arrow lights them first, so that what falls is cooked; not if it only glances off.
      const fire = m.fire;
      if (a.fire > 0) setAlight(m, 100);
      const dealt = this.mobs.hurt(m, damage, {
        cause: 'arrow', from: { x: m.x + back.x, z: m.z + back.z },
        player: shooter ? { id: shooter.id, x: shooter.x, z: shooter.z } : undefined,
        mob: mobShooter?.alive ? mobShooter : undefined, part: t.part,
      });
      if (m.type === 'tnt_minecart' && a.fire > 0) this.mobs.ignite(m, a.vx * a.vx + a.vy * a.vy + a.vz * a.vz);
      if (m.lifeless) m.fire = 0;
      if (dealt > 0) this.arrowStruck(a);
      if (dealt > 0 && shooter) this.mobs.noteFight(shooter.id, 'hit', m);
      if (dealt <= 0) { m.fire = fire; return false; }
      if (a.effect && m.alive) m.addEffect(a.effect.id, a.effect.duration, 0);
      if (a.spectral && m.alive) m.addEffect('glowing', SPECTRAL_TICKS, 0);
      if (a.tip && m.alive) this.feel(m, a.tip, 1, shooter ?? mobShooter, ARROW_SCALE);
      if (a.punch && m.alive) { const [px, pz] = shoved(a), k = 1 - m.steady; if (k > 0) { m.vx += px * k; m.vy += 0.1; m.vz += pz * k; } }
      afterHit(this, shooter ?? mobShooter, m, null, false);
      return true;
    }
    const p = this.players.get(t.id as string);
    if (!p || p.stats.dead) return false;
    if (typeof a.owner === 'string' && a.owner !== p.id && !this.pvp) return false; // it glances off
    const amount = typeof a.owner === 'number' ? p.stats.scaleMobDamage(damage) : damage;
    if (amount <= 0) return true; // Peaceful: the arrow breaks harmlessly
    const prevAttacker = p.stats.lastAttacker;
    p.stats.lastAttacker = a.ownerName || 'Arrow';
    // Nothing holds up an arrow that pierces, a shield no more than a body (vanilla BlocksAttacks.resolveBlockedDamage).
    const { dealt, fresh } = this.strike(p, amount, 'arrow', a, 0, a.pierce > 0);
    if (typeof a.owner === 'string' && a.owner !== p.id && dealt > 0) this.fought(p, { id: a.owner, name: a.ownerName });
    if (dealt <= 0) { p.stats.lastAttacker = prevAttacker; return false; }
    this.arrowStruck(a);
    // The archer hears that it struck home (vanilla ClientboundGameEvent ARROW_HIT_PLAYER).
    const by = typeof a.owner === 'string' && a.owner !== p.id ? this.players.get(a.owner) : undefined;
    if (by) by.send({ t: 'sound', name: 'entity.arrow.hit_player', x: by.x, y: by.y + 1, z: by.z, volume: 0.18, pitch: 0.45 });
    const archer = typeof a.owner === 'number' ? this.mobs.mobs.get(a.owner) : undefined;
    if (archer?.alive) this.mobs.noteFight(p.id, 'hurtBy', archer);
    const base = { strength: 0.4, x: back.x, z: back.z };
    if (a.punch) { const [x, z] = shoved(a); this.knock(p, ...(fresh ? [base] : []), { strength: 0, x, z, lift: 0.1 }); } else if (fresh) this.knock(p, base);
    if (a.effect) p.stats.addEffect(a.effect.id, a.effect.duration, 0);
    if (a.spectral) p.stats.addEffect('glowing', SPECTRAL_TICKS, 0);
    if (a.tip && !p.stats.dead) this.feel(p, a.tip, 1, archer ?? by ?? undefined, ARROW_SCALE);
    if (a.fire > 0) setAlight(p, 100);
    afterHit(this, archer ?? (typeof a.owner === 'string' ? this.players.get(a.owner) : undefined), p, null, false);
    return true;
  }

  /**
   * Throw the held egg or snowball (vanilla EggItem.use, SnowballItem.use): from just below the eyes along
   * the look at 1.5 blocks a tick with a little spread, with a throw sound;
   * one is used up outside creative.
   */
  throwHeld(p: ServerPlayer, yaw: number, pitch: number): boolean {
    const stack = p.inventory.selectedStack();
    if (!stack || p.stats.dead || p.gameMode === 'spectator' || this.cooling(p, stack.item)) return false;
    const cp = Math.cos(pitch);
    if (stack.item === WIND_CHARGE) {
      // vanilla WindChargeItem: straight from the eyes, and another only half a second later.
      const c = this.entities.spawnThrown(WIND_CHARGE, p.x, p.y + eyeHeight(p.sneaking, p.prone) - 0.15, p.z);
      c.owner = p.id; c.fireball = 'wind'; c.strong = true;
      c.shoot(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp, 1.5, 1, () => this.rng.next());
      this.carriedAlong(p, c);
      this.sound('entity.wind_charge.throw', p.x, p.y + 1.5, p.z, 0.5, 0.4 / (this.rng.next() * 0.4 + 0.8));
      this.setCooldown(p, WIND_CHARGE, 10);
      this.spendOne(p);
      return true;
    }
    const t = this.entities.spawnThrown(stack.item, p.x, p.y + eyeHeight(p.sneaking, p.prone) - 0.1, p.z);
    t.owner = p.id;
    // vanilla SplashPotionItem: lobbed, 20 degrees above the look and slower than an egg.
    const bottle = stack.item === 'blockbound:experience_bottle', splash = bottle || getItem(stack.item)?.splash; // vanilla ExperienceBottleItem: the same, a little faster
    t.shoot(-Math.sin(yaw) * cp, Math.sin(splash ? pitch + Math.PI / 9 : pitch), -Math.cos(yaw) * cp, bottle ? 0.7 : splash ? 0.5 : 1.5, 1, () => this.rng.next());
    this.carriedAlong(p, t);
    this.fx('eggThrow', p.x, p.y + 1.5, p.z, stack.item);
    if (stack.item === PEARL) this.setCooldown(p, PEARL, 20);
    if (p.gameMode !== 'creative') {
      p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.markInv(p);
    }
    return true;
  }

  /** What leaves someone's hand goes on with their own motion too (vanilla Projectile.shootFromRotation): farther at a run, higher in a leap. */
  carriedAlong(p: ServerPlayer, t: { vx: number; vy: number; vz: number }): void {
    if (this.tickCount - p.motion.tick > 4) return;
    t.vx += p.motion.x; t.vz += p.motion.z;
    if (!p.onGround) t.vy += p.motion.y;
  }

  /**
   * An egg or a snowball struck someone. Neither hurts. Mobs flinch and are
   * pushed by both (vanilla hurt for 0); players only by snowballs, and only
   * without a shield in the way.
   */
  private thrownHit(t: Thrown, target: ArrowTarget): void {
    if (t.fireball === 'dragon') return; // (it bursts into a cloud: that does it all)
    if (getItem(t.item)?.splash || t.item === 'blockbound:experience_bottle') return; // the burst does it all
    if (t.fireball) { this.fireballHit(t, target); return; }
    const back = { x: -t.vx, z: -t.vz };
    if (t.item === 'blockbound:llama_spit') {
      // vanilla LlamaSpit.onHitEntity: one point of damage, and the target knows who spat.
      const m = typeof t.owner === 'number' ? this.mobs.mobs.get(t.owner) : undefined;
      if (target.kind === 'mob') { const v = this.mobs.mobs.get(target.id as number); if (v && v !== m) this.mobs.hurt(v, 1, { cause: 'mob', from: { x: v.x + back.x, z: v.z + back.z }, mob: m }); }
      else { const p = this.players.get(target.id as string); if (p) { p.stats.lastAttacker = m?.displayName ?? 'Llama'; this.damage(p, 1, 'mob', t); } }
      return;
    }
    if (target.kind === 'mob') {
      const m = this.mobs.mobs.get(target.id as number);
      const thrower = typeof t.owner === 'string' ? this.players.get(t.owner) : undefined;
      // vanilla Snowball.onHitEntity: a snowball hurts a blaze.
      if (m) this.mobs.hurt(m, t.item === 'blockbound:ice_ball' ? ICE_BALL_HARM : m.type === 'blaze' && t.item === 'blockbound:snowball' ? 3 : 0, { cause: 'thrown', from: { x: m.x + back.x, z: m.z + back.z }, player: thrower ? { id: thrower.id, x: thrower.x, z: thrower.z } : undefined, part: target.part });
      return;
    }
    const p = this.players.get(target.id as string);
    // (A ball of ice hurts like a small blow; what it does exactly is not known outside the game's code.)
    if (p && t.item === 'blockbound:ice_ball' && (this.pvp || typeof t.owner !== 'string' || t.owner === p.id)) {
      const m = typeof t.owner === 'number' ? this.mobs.mobs.get(t.owner) : undefined, by = typeof t.owner === 'string' && t.owner !== p.id ? this.players.get(t.owner) : undefined;
      if (m) p.stats.lastAttacker = m.displayName;
      const { fresh, blocked } = this.strike(p, m ? p.stats.scaleMobDamage(ICE_BALL_HARM) : ICE_BALL_HARM, 'thrown', t);
      if (!fresh || blocked) return;
      if (by) this.fought(p, by);
      this.knock(p, { strength: 0.4, x: back.x, z: back.z });
      return;
    }
    if (!p || t.item !== 'blockbound:snowball' || (!this.pvp && t.owner !== p.id)) return;
    const { fresh, blocked } = this.strike(p, 0, 'thrown', t);
    if (!fresh || blocked) return;
    const by = typeof t.owner === 'string' && t.owner !== p.id ? this.players.get(t.owner) : undefined;
    if (by) this.fought(p, by);
    this.knock(p, { strength: 0.4, x: back.x, z: back.z });
  }

  /**
   * A thrown egg broke (vanilla ThrownEgg.onHit): crumbs, and 1 time in 8 a
   * chick hatches - 1 time in 32 of those, four.
   */
  private thrownBroke(t: Thrown): void {
    if (t.fireball === 'wind') { this.windBursts(t); return; }
    if (t.fireball === 'dragon') { breathBursts(this, t); return; }
    if (t.fireball) {
      // vanilla LargeFireball.onHit; whose it was last answers for it.
      if (t.fireball === 'skull' || t.fireball === 'blue') this.explode({ x: t.x, y: t.y, z: t.z, power: 1, breaks: this.mobs.griefing, levels: t.fireball === 'blue', cause: 'explosion', by: this.thrower(t.owner) });
      if (t.fireball === 'big') this.explode({ x: t.x, y: t.y, z: t.z, power: 1, fire: this.mobs.griefing, breaks: this.mobs.griefing, cause: 'explosion', by: this.thrower(t.owner) });
      return;
    }
    if (t.item === PEARL) { this.pearlLands(t); return; }
    const potion = getItem(t.item)?.potion;
    if (potion) { this.splash(t, potion); return; }
    if (t.item === 'blockbound:experience_bottle') { // vanilla ThrownExperienceBottle.onHit
      this.fx('splash', t.x, t.y, t.z, 'water');
      this.entities.dropXp(t.x, t.y, t.z, 3 + this.rng.nextInt(5) + this.rng.nextInt(5));
      return;
    }
    this.fx('thrownBreak', t.x, t.y, t.z, t.item);
    if (!CHICK_OF[t.item]) return;
    if (Math.floor(this.rng.next() * 8) !== 0) return;
    const n = Math.floor(this.rng.next() * 32) === 0 ? 4 : 1;
    const yaw = Math.atan2(-t.vx, -t.vz);
    for (let i = 0; i < n; i++) {
      const chick = this.mobs.spawn('chicken', t.x, t.y, t.z, yaw);
      chick.variant = CHICK_OF[t.item];
      chick.setGrowAge(BABY_START_AGE);
    }
  }

  /** A charge of wind this player threw that is under way close to them (see MoveGuard.charge). */
  chargeNear(p: ServerPlayer): number | null {
    for (const t of this.entities.thrown.values()) if (t.fireball === 'wind' && t.owner === p.id && !t.removed && Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) < 5) return t.id;
    return null;
  }

  private *windsAloft(): Generator<Thrown> { for (const t of this.entities.thrown.values()) if (t.fireball === 'wind') yield t; }

  /** A charge of wind bursts (vanilla WindCharge and BreezeWindCharge.explode). */
  windBursts(t: Thrown): void {
    const by = this.thrower(t.owner), v = Math.hypot(t.vx, t.vy, t.vz) || 1, back = t.struck ? 0 : 0.25;
    // (Just before what it struck, not in it.)
    gust(this, { x: t.x - t.vx / v * back, y: t.y - t.vy / v * back, z: t.z - t.vz / v * back, by, kind: t.strong, ...(t.strong ? { radius: 1.2, push: 1.22 } : { radius: 3 }) });
  }

  /** A wither's skull struck someone (vanilla WitherSkull.onHitEntity): 8, and they wither for ten seconds, forty on Hard; whoever dies of it mends the wither. */
  private skullHit(t: Thrown, target: ArrowTarget): void {
    const by = this.thrower(t.owner), mob = by && !('inventory' in by) ? by : undefined, player = by && !mob ? by as ServerPlayer : undefined;
    const ticks = this._difficulty === 'hard' ? 800 : this._difficulty === 'normal' ? 200 : 0, fed = () => { if (mob?.alive) mob.health = Math.min(mob.maxHealth, mob.health + 5); };
    if (target.kind === 'mob') {
      const m = this.mobs.mobs.get(target.id as number);
      if (!m || this.mobs.hurt(m, 8, { cause: 'witherSkull', mob, player: player && { id: player.id, x: player.x, z: player.z }, from: { x: m.x - t.vx, z: m.z - t.vz }, part: target.part }) <= 0) return;
      if (!m.alive) fed(); else if (ticks) this.mobs.addEffect(m, 'wither', ticks, 1);
      return;
    }
    const p = this.players.get(target.id as string);
    if (!p || (typeof t.owner === 'string' && t.owner !== p.id && !this.pvp)) return;
    p.stats.lastAttacker = mob?.displayName ?? player?.name ?? '';
    const { dealt, fresh } = this.strike(p, p.stats.scaleMobDamage(8), 'witherSkull', t);
    if (dealt <= 0) return;
    if (mob) this.mobs.noteFight(p.id, 'hurtBy', mob);
    if (p.stats.dead) { fed(); if (mob?.wither) witherRose(this, p.x, p.y, p.z); return; }
    if (ticks) p.stats.addEffect('wither', ticks, 1);
    if (fresh) this.knock(p, { strength: 0.4, x: -t.vx, z: -t.vz });
  }

  /** A fireball struck someone: a ghast's for 6, a blaze's for 5 and five seconds of fire (vanilla LargeFireball and SmallFireball.onHitEntity). */
  private fireballHit(t: Thrown, target: ArrowTarget): void {
    if (t.fireball === 'skull' || t.fireball === 'blue') { this.skullHit(t, target); return; }
    const small = t.fireball === 'small', amount = t.fireball === 'wind' ? 1 : small ? 5 : 6, by = this.thrower(t.owner);
    if (target.kind === 'mob') {
      const m = this.mobs.mobs.get(target.id as number);
      if (!m || (m.prop && t.fireball === 'wind' && m.type !== 'armor_stand')) return; // (vanilla: wind does nothing to what hangs)
      const was = m.fire;
      if (small && !m.def.fireImmune) setAlight(m, 100);
      const player = by && 'inventory' in by ? by : undefined, mob = by && !('inventory' in by) ? by : undefined;
      if (this.mobs.hurt(m, amount, { cause: 'fireball', mob, player: player && { id: player.id, x: player.x, z: player.z }, from: { x: m.x - t.vx, z: m.z - t.vz }, part: target.part }) <= 0) m.fire = was;
      return;
    }
    const p = this.players.get(target.id as string);
    if (!p || (typeof t.owner === 'string' && t.owner !== p.id && !this.pvp)) return;
    const was = p.stats.fire;
    p.stats.lastAttacker = by ? ('inventory' in by ? by.name : by.displayName) : '';
    if (small) p.stats.ignite(100);
    const { dealt, fresh } = this.strike(p, p.stats.scaleMobDamage(amount), 'fireball', t);
    if (dealt <= 0) { p.stats.fire = was; return; }
    if (by && !('inventory' in by)) this.mobs.noteFight(p.id, 'hurtBy', by);
    if (fresh) this.knock(p, { strength: 0.4, x: -t.vx, z: -t.vz });
  }

  /** An ender pearl breaks, and whoever threw it is there (vanilla ThrownEnderpearl.onHit); it hurts like a fall. */
  private pearlLands(t: Thrown): void {
    this.fx('thrownBreak', t.x, t.y, t.z, t.item);
    this.fx('blink', t.x, t.y, t.z);
    const id = typeof t.owner === 'string' ? t.owner : '', dims = this.dimensions;
    // Whoever threw it may be in another dimension: it went through a portal.
    const home = this.players.has(id) || !dims || dims.travelling(id) ? this as GameServer : dims.of(id)?.server ?? this, p = home.players.get(id);
    if (!p || p.stats.dead || p.sleeping || p.gameMode === 'spectator') return;
    home.fx('blink', p.x, p.y, p.z);
    if (this.rand() < MITE_CHANCE && this._difficulty !== 'peaceful' && !isGround(this.world.dimension.id)) home.mobs.spawn('endermite', p.x, p.y, p.z);
    // Where it was a moment before it broke; a little aside or up when there is no room there.
    const spots = [0, 0.3, 0.6, 1].flatMap((up) => [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]].map(([dx, dz]) => ({ x: t.lastX + dx, y: t.lastY + up, z: t.lastZ + dz })));
    const to = spots.find((s) => fitsPose(this.world, s, false)) ?? spots[0];
    // (It hurts also whoever is only just arriving in another world: vanilla ServerPlayer.isInvulnerableTo.)
    const lands = (): void => { const wait = p.unsettled; p.unsettled = 0; p.stats.lastAttacker = ''; if (p.gameMode !== 'creative') this.damage(p, 5, 'fall'); p.unsettled = wait; };
    if (home !== this) { dims!.travel(p, { to: this.world.dimension.id, ...to, reach: 1, arrive: () => to, after: lands }); return; }
    // (Since 1.21.2 one keeps the motion one had, and what a charge of wind took off the fall is over with.)
    this.teleport(p, to.x, to.y, to.z, undefined, undefined, true);
    p.liftedFrom = null;
    lands();
  }

  /** Pick up landed arrows the player may take (vanilla AbstractArrow.playerTouch). */
  private pickUpArrows(p: ServerPlayer): void {
    const h = PLAYER_WIDTH / 2, ht = poseHeight(p.sneaking, p.prone);
    for (const a of this.entities.arrows.values()) {
      if ((!a.inGround && !a.homing) || a.shake > 0 || a.removed) continue;
      // (A trident only to whoever threw it, as long as they are about.)
      if (a.trident && a.owner !== p.id && typeof a.owner === 'string' && this.players.has(a.owner)) continue;
      if (a.x < p.x - h - 1 || a.x > p.x + h + 1 || a.z < p.z - h - 1 || a.z > p.z + h + 1 || a.y < p.y - 0.5 || a.y > p.y + ht + 0.5) continue;
      if (a.pickup === 'disallowed') continue;
      const returns = a.homing > 0 && a.owner === p.id;
      if ((a.pickup === 'allowed' || returns) && (p.gameMode !== 'creative' || (a.trident && a.pickup === 'allowed'))) {
        const st = a.trident ? copyStack(a.trident, 1) : { item: a.item, count: 1 };
        if (p.inventory.addStack(st) > 0) continue; // no room
        this.markInv(p);
      } else if (a.pickup === 'creativeOnly' && p.gameMode !== 'creative') continue;
      for (const o of this.players.values()) if (o.tracked.has(a.id)) o.send({ t: 'itemPickup', id: a.id, playerId: p.id, count: 1 });
      this.entities.remove(a);
    }
  }

  mobEvent(m: Mob, event: MobEvent): void {
    this.mobs.events.push({ id: m.id, event });
  }

  /** An effect at a position for every player within 64 blocks. */
  /** Send a message to every player within `range` blocks of a point. */
  private sendNear(x: number, y: number, z: number, range: number, msg: ServerMessage): void {
    for (const o of this.players.values()) if ((o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 <= range * range) o.send(msg);
  }

  /** A mob picked up (part of) a dropped item: it flies to the mob for everyone tracking it. */
  private mobTookItem(e: ItemEntity, m: Mob, count: number): void {
    for (const o of this.players.values()) if (o.tracked.has(e.id)) o.send({ t: 'itemPickup', id: e.id, playerId: '', count, mobId: m.id });
    if (count >= e.stack.count) this.entities.remove(e);
    else { e.stack.count -= count; e.stackChanged = true; }
  }

  /** A zombie broke a door: both halves go without loot, with break particles and the door-break sound. */
  private zombieBreaksDoor(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    const st = B.DOOR_STATE[id];
    if (!st) return;
    const oy = st.half === 'lower' ? y + 1 : y - 1;
    const other = B.DOOR_STATE[this.world.getBlock(x, oy, z)];
    const cells: [number, number, number][] = [[x, y, z]];
    if (other && other.kind === st.kind && other.half !== st.half) cells.push([x, oy, z]);
    for (const [cx, cy, cz] of cells) this.noDrop.add(`${cx},${cy},${cz}`);
    this.breakFx(x, Math.min(y, oy), z, id);
    for (const [cx, cy, cz] of cells) this.world.setBlock(cx, cy, cz, AIR);
    this.noDrop.clear();
    this.fxAt('doorBreak', x + 0.5, y + 0.5, z + 0.5);
  }

  fxAt(kind: FxKind, x: number, y: number, z: number, count?: number, id?: string): void {
    const msg: ServerMessage = { t: 'fx', kind, x, y, z };
    if (count !== undefined) msg.count = count;
    if (id !== undefined) msg.id = id;
    for (const o of this.players.values()) {
      if ((o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 <= 64 * 64) o.send(msg);
    }
  }

  /**
   * Tell every player about the mobs near them: new ones, moves and turns,
   * flag changes and one-off events. Removals go out with the other
   * entities' (syncEntities).
   */
  private syncMobs(): void {
    const mobs = this.mobs;
    // The dragon and its crystals are seen from the far side of their island.
    const range = (m: Mob) => (m.def.boss || m.type === 'end_crystal' ? 256 * 256 : MOB_TRACKING_RANGE * MOB_TRACKING_RANGE);
    const moved: Mob[] = [];
    const flagged: Mob[] = [];
    for (const m of mobs.mobs.values()) {
      if (m.sliding) this.smear(m);
      if (Math.abs(m.x - m.sentX) + Math.abs(m.y - m.sentY) + Math.abs(m.z - m.sentZ) > 1e-4
        || Math.abs(m.yaw - m.sentYaw) + Math.abs(m.headYaw - m.sentHead) + Math.abs(m.pitch - m.sentPitch) > 1e-3) moved.push(m);
      if (m.flags !== m.sentFlags || m.extraVersion !== m.sentExtraVersion) flagged.push(m);
    }
    for (const p of this.players.values()) {
      for (const id of p.tracked) {
        const m = mobs.mobs.get(id);
        if (m && (m.x - p.x) ** 2 + (m.z - p.z) ** 2 > range(m) * 1.1) { p.tracked.delete(id); p.send({ t: 'entityRemove', ids: [id] }); }
      }
      for (const m of mobs.mobs.values()) {
        if (m.type === 'marker') continue; // (vanilla: nobody is ever told of one)
        if (p.tracked.has(m.id) || (m.x - p.x) ** 2 + (m.z - p.z) ** 2 > range(m)) continue;
        p.tracked.add(m.id);
        p.send({ t: 'mobAdd', mob: m.state(), ...this.ownOf(p, m.id) });
      }
      const data: number[] = [];
      for (const m of moved) if (p.tracked.has(m.id)) data.push(m.id, m.x, m.y, m.z, m.yaw, m.headYaw, m.pitch);
      if (data.length) p.send({ t: 'mobMoves', data });
      for (const m of flagged) {
        if (!p.tracked.has(m.id)) continue;
        if (m.extraVersion !== m.sentExtraVersion) p.send({ t: 'mobData', id: m.id, flags: m.flags, extra: m.extra() ?? null, ...(m.type === 'sheep' ? { colour: SHEEP_WOOL_COLOURS.indexOf(m.colour) } : {}) });
        else p.send({ t: 'mobData', id: m.id, flags: m.flags });
      }
      for (const e of mobs.events) if (p.tracked.has(e.id)) p.send({ t: 'mobEvent', id: e.id, event: e.event });
    }
    for (const m of moved) { m.sentX = m.x; m.sentY = m.y; m.sentZ = m.z; m.sentYaw = m.yaw; m.sentHead = m.headYaw; m.sentPitch = m.pitch; }
    for (const m of flagged) { m.sentFlags = m.flags; m.sentExtraVersion = m.extraVersion; }
    mobs.events.length = 0;
  }

  /** Tell players what turns in the spawners near them, and how long until it comes out. */
  private syncSpawners(): void {
    const all = this.blockEntities.spawners;
    for (const p of this.players.values()) {
      const known = p.sent.spawners;
      for (const k of known.keys()) if (!all.has(k)) known.delete(k);
      for (const [k, s] of all) {
        const far = Math.max(Math.abs(p.x - s.x), Math.abs(p.z - s.z)), v = known.get(k);
        if (far > 80) { known.delete(k); continue; }
        if (!s.mob || far > 64 || v === s.version) continue;
        known.set(k, s.version);
        p.send({ t: 'spawner', x: s.x, y: s.y, z: s.z, mob: s.mob, delay: s.delay });
      }
    }
  }

  /** Tell players what is written, laid or hung near them (world/blockData.ts). */
  private syncBlockData(): void {
    const all = this.blockEntities.kept;
    for (const p of this.players.values()) {
      const known = p.sent.blockData;
      for (const k of known.keys()) if (!all.has(k)) known.delete(k); // the client sees that the block is gone
      for (const [k, b] of all) {
        if (SECRET[b.data.kind]) continue;
        const far = Math.max(Math.abs(p.x - b.x), Math.abs(p.z - b.z)), v = known.get(k);
        if (far > 96) { known.delete(k); continue; }
        if (far > 80 || v === b.version) continue;
        known.set(k, b.version);
        p.send({ t: 'blockData', x: b.x, y: b.y, z: b.z, data: dataToShow(b.data) /* a game in the same process must not see it change by itself */, ...(b.data.kind === 'jukebox' && b.since >= 0 ? { played: this.tickCount - b.since } : {}) });
      }
    }
  }

  // --- Menus -------------------------------------------------------------------

  private menuOwner(p: ServerPlayer): MenuOwner {
    return {
      inventory: p.inventory,
      drop: (s) => { this.throwItem(p, s); },
      onCrafted: (s) => {
        this.markInv(p);
        if (s.item === 'blockbound:mace') { this.maces.made += s.count; this.maces.on?.(p, this.maces.made, this.maces.most); }
      },
      mayMake: (item) => item !== 'blockbound:mace' || this.maces.made < this.maces.most,
      creative: () => p.gameMode === 'creative',
      gainXp: (n) => this.entities.dropXp(p.x, p.y, p.z, n),
      levels: {
        have: () => p.stats.xp.level,
        spend: (n) => addLevels(p.stats.xp, -n),
        seed: () => p.stats.enchantSeed,
        reseed: () => { p.stats.enchantSeed = Math.floor(this.rng.next() * 0x100000000); },
      },
      rand: () => this.rng.next(),
      onArmorChanged: (_slot, before, after) => {
        this.markInv(p);
        if (after && before?.item !== after.item) this.equipFx(p, after.item);
      },
    };
  }

  private openMenu(p: ServerPlayer, menu: Menu): void {
    this.dropLid(p);
    p.menu = menu;
    p.sent.menuDirty = true;
    this.markInv(p);
  }

  /** Close the player's menu; `notify` tells the client (the server closed it). */
  closeMenu(p: ServerPlayer, notify: boolean): void {
    if (!p.menu) return;
    p.menu.close();
    const was = p.menu instanceof ChestMenu ? p.menu.places().filter((c) => B.CHEST_STATE[this.world.getBlockOr(c.x, c.y, c.z, AIR)]?.trapped) : [];
    p.menu = null;
    for (const c of was) this.redstone.gaveOther(c.x, c.y, c.z);
    this.dropLid(p);
    p.sent.menuDirty = false;
    this.returnCursor(p);
    if (notify) p.send({ t: 'menu', menu: null });
    this.markInv(p);
  }

  /** A chest or a barrel is open as long as anyone looks into it (vanilla ContainerOpenersCounter): the first lifts its lid, the last lets it fall. */
  private lift(p: ServerPlayer, kind: LidKind, x: number, y: number, z: number): void {
    if (p.gameMode === 'spectator') return; // (nobody hears or sees them look)
    const key = `${x},${y},${z}`, others = this.lookers(key);
    p.lid = { key, kind, x, y, z };
    if (!others.length) this.sound(`block.${kind}.open`, x, y, z, 0.5, 0.9 + Math.random() * 0.1);
    else for (const o of [p, ...others]) o.send({ t: 'lid', x, y, z, shared: true });
  }
  private dropLid(p: ServerPlayer): void {
    const l = p.lid;
    p.lid = null;
    if (!l) return;
    const others = this.lookers(l.key);
    if (!others.length) this.sound(`block.${l.kind}.close`, l.x, l.y, l.z, 0.5, 0.9 + Math.random() * 0.1);
    else if (others.length === 1) others[0].send({ t: 'lid', x: l.x, y: l.y, z: l.z, shared: false });
  }
  private lookers(key: string): ServerPlayer[] { return [...this.players.values()].filter((o) => o.lid?.key === key); }

  private returnCursor(p: ServerPlayer): void {
    const c = p.inventory.cursor;
    if (!c) return;
    const left = p.inventory.returnCursor();
    if (left > 0) this.throwItem(p, copyStack(c, left));
    this.markInv(p);
  }

  private nearBlock(p: ServerPlayer, x: number, y: number, z: number): boolean {
    return (p.x - x - 0.5) ** 2 + (p.y + eyeHeight(p.sneaking, p.prone) - y - 0.5) ** 2 + (p.z - z - 0.5) ** 2 <= MENU_RANGE * MENU_RANGE;
  }

  /**
   * Open a chest, with its other half (vanilla ChestBlock.useWithoutItem):
   * not while a full block or a sitting cat keeps either lid shut.
   */
  private openChest(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(x, y, z), parts = this.chestParts(x, y, z);
    if (!parts) return false;
    this.openMenu(p, new ChestMenu(this.menuOwner(p), parts, () => this.world.getBlock(x, y, z) === id && this.nearBlock(p, x, y, z) && !p.stats.dead, (c) => this.blockEntities.filled(c)));
    if (B.CHEST_STATE[id]!.trapped) for (const c of parts) this.redstone.gaveOther(c.x, y, c.z);
    this.lift(p, chestVoice(id), parts.reduce((n, c) => n + c.x, 0) / parts.length + 0.5, y + 0.5, parts.reduce((n, c) => n + c.z, 0) / parts.length + 0.5);
    return true;
  }
  /** What is in the chest here and in its other half, the right half (the upper rows) first; null while something holds its lid down. */
  chestParts(x: number, y: number, z: number, anyway = false): Chest[] | null {
    const cells = B.chestCells(this.world, x, y, z);
    if (!anyway) for (const [cx, cz] of cells) {
      const above = this.world.getBlock(cx, y + 1, cz);
      if ((IS_SOLID[above] && IS_OPAQUE[above]) || this.mobs.catOn(cx, y + 1, cz)) return null;
    }
    return cells.map(([cx, cz]) => this.blockEntities.chestAt(cx, y, cz)!);
  }

  /** What a hopper or a dropper reaches at a place: the block there, or something on wheels or afloat (vanilla HopperBlockEntity.getContainerAt). */
  containerNear(x: number, y: number, z: number): Container | null {
    const c = containerAt(this, x, y, z);
    if (c) return c;
    const all: Container[] = [];
    for (const m of this.mobs.touching(x, y, z, x + 1, y + 1, z + 1)) { const hold = m.hold; if (hold) all.push(box([hold], () => { hold.version++; })); }
    return all.length ? all[Math.floor(this.rand() * all.length)] : null;
  }

  /** Someone has written on the screen of a command block, or of a cart with one. */
  private setCommand(p: ServerPlayer, m: Extract<ClientMessage, { t: 'setCommand' }>): void {
    const cart = m.cart === undefined ? null : this.mobs.mobs.get(m.cart), c = m.cart === undefined ? this.blockEntities.commandAt(m.x, m.y, m.z) : cart?.alive ? cart.cart?.cell : null;
    if (!c || p.stats.dead || !this.commandBlocks.allowed(p)) return;
    if (cart ? (cart.x - p.x) ** 2 + (cart.y - p.y) ** 2 + (cart.z - p.z) ** 2 > MENU_RANGE * MENU_RANGE : !this.nearBlock(p, m.x, m.y, m.z)) { this.reject(p, 'setCommand', 'out of reach'); return; }
    this.commandBlocks.set(p, c, m);
  }

  /** What is in a chest, a furnace or the like that they stand before and could open: told before they do, for whom the answer would take a while. */
  private peek(p: ServerPlayer, x: number, y: number, z: number): void {
    if (p.stats.dead || p.gameMode === 'spectator' || !this.inReach(p, x, y, z)) return;
    const o = this.menuOwner(p), here = () => true, none = () => undefined;
    let menu: Menu | null = null;
    switch (getBlock(this.world.getBlock(x, y, z)).menu) {
      case 'chest': { const c = this.chestParts(x, y, z); if (c) menu = new ChestMenu(o, c, here, none); break; }
      case 'barrel': case 'dispenser': case 'hopper': { const c = this.blockEntities.chestAt(x, y, z); if (c) menu = new ChestMenu(o, [c], here, none); break; }
      case 'shulker': { const c = lidFree(this.world, x, y, z, this.world.getBlock(x, y, z)) && this.blockEntities.chestAt(x, y, z); if (c) menu = new ChestMenu(o, [c], here, none, c.name || 'Shulker Box', true); break; }
      case 'crafter': { const k = this.blockEntities.keptAt(x, y, z); if (k) menu = new CrafterMenu(o, k as never, here, none, () => B.stOf(this.world.getBlock(x, y, z), 'crafter')?.triggered === true); break; }
      case 'beacon': { const k = this.blockEntities.keptAt(x, y, z); if (k) menu = new BeaconMenu(o, k as never, here, none); break; }
      case 'ender_chest': if (!fullCube(this.world.getBlock(x, y + 1, z))) menu = new ChestMenu(o, [p.ender], here, none, 'Ender Chest'); break;
      case 'brewing': { const s = this.blockEntities.standAt(x, y, z); if (s) menu = new BrewingMenu(o, s, here); break; }
      case 'furnace': { const f = this.blockEntities.furnaceAt(x, y, z, true); if (f) menu = new FurnaceMenu(o, f, here); break; }
    }
    if (menu) p.send({ t: 'peeked', x, y, z, menu: menu.snapshot() });
  }

  /** Open the menu of a crafting table, furnace or chest. Returns false when the block has none. */
  private openBlockMenu(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(x, y, z);
    const kind = getBlock(id).menu;
    if (p.gameMode === 'spectator' && B.stOf(id, 'lectern')?.book) { this.uses.lecterns.read(p, x, y, z); return true; }
    if (!kind) return false;
    if (kind === 'command') return p.gameMode !== 'spectator' && this.commandBlocks.show(p, x, y, z);
    this.closeMenu(p, false);
    // vanilla: piglins who see it take it ill when their chests are opened.
    if (p.gameMode !== 'spectator' && (kind === 'chest' || kind === 'barrel' || kind === 'shulker' || kind === 'ender_chest')) this.mobs.angerPiglins(this.mobPlayer(p), true);
    const valid = () => this.world.getBlock(x, y, z) === id && this.nearBlock(p, x, y, z) && !p.stats.dead;
    if (kind === 'chest') {
      this.openChest(p, x, y, z);
    } else if (kind === 'barrel') {
      this.openMenu(p, new ChestMenu(this.menuOwner(p), [this.blockEntities.chestAt(x, y, z)!], valid, (c) => this.blockEntities.filled(c), 'Barrel'));
      this.lift(p, 'barrel', x + 0.5, y + 0.5, z + 0.5);
    } else if (kind === 'ender_chest') {
      // vanilla EnderChestBlock: the same 27 places in all of them, and only whoever opens it sees their own.
      if (fullCube(this.world.getBlock(x, y + 1, z))) return true;
      this.openMenu(p, new ChestMenu(this.menuOwner(p), [p.ender], valid, () => { p.ender.version++; }, 'Ender Chest'));
      this.lift(p, 'ender_chest', x + 0.5, y + 0.5, z + 0.5);
    } else if (kind === 'crafter' || kind === 'beacon') {
      const k = this.blockEntities.keptAt(x, y, z)!, here = () => this.blockEntities.keptAt(x, y, z) === k && this.nearBlock(p, x, y, z) && !p.stats.dead;
      const told = () => this.blockEntities.changed(k);
      this.openMenu(p, kind === 'crafter' ? new CrafterMenu(this.menuOwner(p), k as never, here, told, () => B.stOf(this.world.getBlock(x, y, z), 'crafter')?.triggered === true)
        : new BeaconMenu(this.menuOwner(p), k as never, here, () => { told(); this.sound('block.beacon.power_select', x + 0.5, y + 0.5, z + 0.5); }));
    } else if (kind === 'shulker') {
      // (With something solid before its lid it stays shut.)
      if (!lidFree(this.world, x, y, z, id)) return true;
      const c = this.blockEntities.chestAt(x, y, z)!;
      this.openMenu(p, new ChestMenu(this.menuOwner(p), [c], () => !c.removed && this.nearBlock(p, x, y, z) && !p.stats.dead, (it) => this.blockEntities.filled(it), c.name || 'Shulker Box', true));
      this.lift(p, 'shulker_box', x + 0.5, y + 0.5, z + 0.5);
    } else if (kind === 'dispenser' || kind === 'hopper') {
      const c = this.blockEntities.chestAt(x, y, z)!, here = () => !c.removed && this.nearBlock(p, x, y, z) && !p.stats.dead;
      this.openMenu(p, new ChestMenu(this.menuOwner(p), [c], here, (it) => this.blockEntities.filled(it), B.RS_STATE[id]!.kind === 'dropper' ? 'Dropper' : kind === 'hopper' ? 'Item Hopper' : 'Dispenser'));
    } else if (kind === 'stonecutter') {
      this.openMenu(p, new StonecutterMenu(this.menuOwner(p), valid));
    } else if (kind === 'grindstone') {
      this.openMenu(p, new GrindstoneMenu(this.menuOwner(p), valid, () => this.fxAt('grind', x + 0.5, y + 0.5, z + 0.5)));
    } else if (kind === 'cartography') {
      this.openMenu(p, new CartographyMenu(this.menuOwner(p), valid, (id) => { const m = this.maps.get(id); return m && { scale: m.scale, locked: m.locked }; }, () => this.fxAt('chart', x + 0.5, y + 0.5, z + 0.5)));
    } else if (kind === 'loom') {
      this.openMenu(p, new LoomMenu(this.menuOwner(p), valid, () => this.fxAt('loom', x + 0.5, y + 0.5, z + 0.5)));
    } else if (kind === 'smithing') {
      this.openMenu(p, new SmithingMenu(this.menuOwner(p), valid, () => this.fxAt('smith', x + 0.5, y + 1, z + 0.5)));
    } else if (kind === 'enchanting') {
      const owner = this.menuOwner(p);
      this.openMenu(p, new EnchantingMenu(owner, valid, () => this.shelfPower(x, y, z), () => this.fxAt('enchant', x + 0.5, y + 0.75, z + 0.5)));
    } else if (kind === 'anvil') {
      const anvil = () => B.ANVIL_WEAR[this.world.getBlock(x, y, z)] >= 0 && this.nearBlock(p, x, y, z) && !p.stats.dead;
      this.openMenu(p, new AnvilMenu(this.menuOwner(p), anvil, () => this.wearAnvil(p, x, y, z)));
    } else if (kind === 'brewing') {
      const stand = this.blockEntities.standAt(x, y, z)!;
      this.openMenu(p, new BrewingMenu(this.menuOwner(p), stand, () => this.nearBlock(p, x, y, z) && !p.stats.dead));
    } else if (kind === 'crafting') {
      this.openMenu(p, new CraftingMenu(this.menuOwner(p), 3, () => this.world.getBlock(x, y, z) === id && this.nearBlock(p, x, y, z) && !p.stats.dead));
    } else {
      const f = this.blockEntities.furnaceAt(x, y, z, true);
      if (!f) return false;
      this.openMenu(p, new FurnaceMenu(this.menuOwner(p), f, () => this.nearBlock(p, x, y, z) && !p.stats.dead));
    }
    return true;
  }

  /** Bookshelves an enchanting table draws on (vanilla EnchantingTableBlock.isValidBookShelf). */
  shelfPower(x: number, y: number, z: number): number {
    const at = (dx: number, dy: number, dz: number) => this.world.getBlock(x + dx, y + dy, z + dz);
    return SHELF_SPOTS.filter((s) => shelfAt((...d) => at(...d) === B.BOOKSHELF, (...d) => getBlock(at(...d)).replaceable, s)).length;
  }

  /** Using an anvil wears it now and then, until it is gone (vanilla AnvilMenu.onTake). */
  private wearAnvil(p: ServerPlayer, x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z), wear = B.ANVIL_WEAR[id];
    let gone = false;
    if (wear >= 0 && p.gameMode !== 'creative' && this.rng.next() < ANVIL_WEAR_CHANCE) {
      gone = wear >= 2;
      this.noDrop.add(`${x},${y},${z}`);
      this.world.setBlock(x, y, z, gone ? AIR : B.ANVILS[wear + 1][getBlock(id).facing as keyof typeof B.ANVILS[number]]);
      this.noDrop.clear();
    }
    this.fxAt(gone ? 'anvilBreak' : 'anvilUse', x + 0.5, y + 0.5, z + 0.5);
  }

  // --- Sending ------------------------------------------------------------------

  markInv(p: ServerPlayer): void {
    p.sent.invDirty = true;
  }

  /** Send whatever changed for this player: inventory, open menu and stats. */
  private flush(p: ServerPlayer): void {
    if (p.sent.invDirty) {
      p.sent.invDirty = false;
      p.send({ t: 'inventory', inventory: p.inventory.snapshot() });
    }
    if (p.sent.menuDirty && p.menu) {
      p.sent.menuDirty = false;
      const snap: MenuSnapshot = p.menu.snapshot();
      p.sent.menuVersion = p.menu.version;
      p.send({ t: 'menu', menu: snap });
    }
    const stats = p.stats.snapshot();
    if (PlayerStats.differs(stats, p.sent.stats)) {
      p.sent.stats = stats;
      p.send({ t: 'stats', stats });
    }
  }

  reject(p: ServerPlayer, action: ClientMessage['t'], reason: string): void {
    p.send({ t: 'actionRejected', action, reason });
  }

  /** `anyway`: whatever stands between. */
  inReach(p: ServerPlayer, x: number, y: number, z: number, anyway = false): boolean {
    const ex = p.x, ey = p.y + eyeHeight(p.sneaking, p.prone), ez = p.z;
    const dx = x + 0.5 - ex, dy = y + 0.5 - ey, dz = z + 0.5 - ez;
    // Distance to block centre; allow the half-diagonal of the block as slack.
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) > reachFor(p.gameMode) + 0.87 + 0.5) return false;
    // From elsewhere anything can be asked for, through walls too. (Crouching and rising take a moment: either eye height will do.)
    return !this.guard || anyway || canTouch(this.world, ex, ey, ez, x, y, z) || canTouch(this.world, ex, p.y + eyeHeight(!p.sneaking), ez, x, y, z);
  }

  // --- Blocks -------------------------------------------------------------------

  breakBlock(p: ServerPlayer, x: number, y: number, z: number, late = false): boolean {
    const id = this.world.getBlock(x, y, z);
    const def = getBlock(id);
    if (id === AIR || !def.selectable) return false;
    const b = p.breaking, started = b && b.x === x && b.y === y && b.z === z ? b.startTick : null, before = p.late.at(-1);
    if (!this.inReach(p, x, y, z)) {
      // What hides it is about to break: it has its turn after that.
      if (!late && before && started !== null && p.late.length < MAX_LATE && this.inReach(p, x, y, z, true)) { p.late.push({ x, y, z, startTick: started, at: before.at }); return false; }
      this.reject(p, 'breakBlock', 'out of reach');
      return false;
    }
    if (!this.world.within(x, z) || p.gameMode === 'adventure' || (this.rules && !this.rules.mayBreak(x, y, z))) { p.breaking = null; this.reject(p, 'breakBlock', 'protected'); return false; }
    // vanilla GameMasterBlock: only operators in Creative Mode take one away.
    if (def.menu === 'command' && !this.commandBlocks.allowed(p)) { p.breaking = null; this.reject(p, 'breakBlock', 'operators only'); return false; }
    const held = p.inventory.selectedStack();
    const heldDef = held ? getItem(held.item) : undefined;
    // Vanilla: creative players holding a sword cannot break blocks.
    if (p.gameMode === 'creative' && (heldDef?.tool?.kind === 'sword' || heldDef?.tool?.kind === 'trident')) return false;
    if (heldDef?.use === 'debug') { turnState(this, p, held!, x, y, z, false); return false; }
    if (mortal(p.gameMode)) {
      if (def.hardness < 0) { this.reject(p, 'breakBlock', 'unbreakable'); return false; }
      // Best case (on the ground, dry) so latency and jumping never refuse a legitimate break.
      const needed = breakTicks(id, 'survival', true, false, held, { haste: levelOf(p, 'haste'), fatigue: levelOf(p, 'mining_fatigue') });
      // Allow generous slack for latency, but refuse instamining.
      const time = Math.floor(needed * 0.7), due = started === null ? Infinity : started + time;
      // (By the clock on the wall as well: a server that is behind must not take longer over a block than they did.)
      const dug = started !== null && b!.startAt !== undefined && this.guard ? (performance.now() - b!.startAt) / 50 : 0;
      if (needed > 1 && this.tickCount < due && dug < time) {
        // Messages held up on the way may arrive close together: then it breaks when its time has come (vanilla hasDelayedDestroy), one after the other.
        if (this.guard && started !== null && time < 200 && p.late.length < MAX_LATE) { p.late.push({ x, y, z, startTick: started, at: Math.max(due, (before?.at ?? 0) + time) }); return false; }
        this.reject(p, 'breakBlock', 'too fast');
        return false;
      }
    }
    // Breaking either half of a two-tall plant removes the other without a second drop.
    let lootId = id, lootY = y;
    if (def.survive === 'double_upper' || def.survive === 'double_lower') {
      const oy = def.survive === 'double_upper' ? y - 1 : y + 1;
      if (this.world.getBlock(x, oy, z) === partnerOf(id)) {
        this.noDrop.add(`${x},${oy},${z}`);
        if (def.survive === 'double_upper') { lootId = partnerOf(id); lootY = oy; }
      }
    }
    // A door drops once (from its lower half), whichever half is broken; the other half just goes.
    const door = B.DOOR_STATE[id];
    if (door) {
      const oy = door.half === 'upper' ? y - 1 : y + 1;
      const other = B.DOOR_STATE[this.world.getBlock(x, oy, z)];
      if (other && other.kind === door.kind && other.half !== door.half) {
        this.noDrop.add(`${x},${oy},${z}`);
        if (door.half === 'upper') { lootId = this.world.getBlock(x, oy, z); lootY = oy; }
      }
    }
    // A bed drops once, whichever half is broken; the other half just goes.
    if (def.survive === 'bed') {
      const [dx, dz] = bedPartnerStep(id);
      if (this.world.getBlock(x + dx, y, z + dz) === partnerOf(id)) this.noDrop.add(`${x + dx},${y},${z + dz}`);
    }
    // A broken hive sets its bees on whoever broke it (vanilla BeehiveBlock.playerDestroy).
    const hive = B.HIVE_STATE[id] ? this.blockEntities.hiveAt(x, y, z) : null;
    // Silk Touch lifts the hive with everyone in it, none the wiser.
    const silk = mortal(p.gameMode) && enchantLevel(held, 'silk_touch') > 0;
    const carried = hive && silk ? { honey: B.HIVE_STATE[id]!.honey, bees: hive.bees.splice(0) } : null;
    const bees = hive?.empty(this.blockEntities.hiveHost!) ?? [];
    // In creative the head of a piston takes the rest along, and nothing is left of it (vanilla PistonHeadBlock.playerWillDestroy).
    if (KIND[id] === HEAD && p.gameMode === 'creative') { const f = FACES[id] ^ 1, b = [x + DX[f], y + DY[f], z + DZ[f]] as [number, number, number]; if (KIND[this.world.getBlock(...b)] === PISTON && headOf(this.world.getBlock(...b)) === id) this.clearQuietly([b]); }
    const keeps = this.blockEntities.keptAt(x, y, z)?.data, pot = keeps?.kind === 'pot' ? keeps : null;
    // Our own removal must not count as a "lost its support" drop.
    this.noDrop.add(`${x},${y},${z}`);
    // vanilla TurtleEggBlock.playerDestroy: they are broken one at a time (in creative, all at once).
    const eggs = mortal(p.gameMode) ? (B.EGG_STATE[id]?.eggs ?? 1) - 1 : 0;
    // Cut with shears, a tripwire does not give the alarm.
    if (KIND[id] === STRING && held?.item === 'blockbound:shears') this.redstone.disarm(x, y, z);
    this.blockEntities.boxes = mortal(p.gameMode) ? 'keep' : 'full';
    const ok = this.world.setBlock(x, y, z, eggs > 0 ? B.TURTLE_EGGS[eggs][B.EGG_STATE[id]!.hatch] : (id === B.ICE || B.FROSTED_ICE.includes(id)) && mortal(p.gameMode) && !silk && !this.world.dimension.ultraWarm && this.iceOver(x, y - 1, z) ? B.WATER : B.remnant(id));
    this.blockEntities.boxes = 'keep';
    this.noDrop.clear();
    if (!ok) return false;
    p.breaking = null;
    this.record?.(p, 'break');
    this.breakFx(x, y, z, id);
    this.rules?.broke?.(p, x, y, z, id);
    if (hive && !silk) this.mobs.angerBees(x + 0.5, y + 0.5, z + 0.5, bees, p.id);
    if (GUARDED.has(id)) this.mobs.angerPiglins(this.mobPlayer(p), false);
    if (B.INFESTED_HOST[id] !== undefined && mortal(p.gameMode) && !silk) this.mobs.releaseSilverfish(x, y, z);
    if (mortal(p.gameMode)) {
      if (pot) for (const s of potDrops(pot.sherds, SHATTERS.has(heldDef?.tool?.kind ?? ''))) this.dropBlock(x, y, z, s);
      else for (const s of lootFor(lootId, held, this.rand)) this.dropBlock(x, lootY, z, carried && (carried.bees.length || carried.honey) ? { ...s, hive: carried } : s);
      if (this.gamerules.get('block_drops')) this.entities.dropXp(x + 0.5, y + 0.5, z + 0.5, blockXp(lootId, held, this.rand));
      p.stats.addExhaustion(0.005);
      if (held && heldDef) this.damageHeldItem(p, durabilityCost(id, heldDef));
    }
    // Plants that lose their support, fluids that can now flow, etc. are
    // handled by the world simulation's neighbour updates.
    return true;
  }

  /** Broken ice leaves water where there is something to hold it (vanilla IceBlock.playerDestroy). */
  private iceOver(x: number, y: number, z: number): boolean {
    const id = this.world.getBlockOr(x, y, z, AIR);
    return B.IS_SOLID[id] === 1 || FLUID_KIND[id] !== 0;
  }

  /**
   * Take the honey from a full hive (vanilla BeehiveBlock.useItemOn): three
   * honeycombs with shears, a bottle of honey with a glass bottle. The bees
   * come out and are not pleased, unless there is smoke to lull them.
   */
  private takeHoney(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const held = p.inventory.selectedStack();
    if (held?.item !== 'blockbound:shears' && held?.item !== 'blockbound:glass_bottle') return false;
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
    const shears = held.item === 'blockbound:shears';
    if (shears) this.damageHeldItem(p, 1);
    else {
      if (p.gameMode !== 'creative') p.inventory.removeFromSlot(p.inventory.selected, 1);
      if (!p.inventory.slots[p.inventory.selected]) p.inventory.slots[p.inventory.selected] = { item: 'blockbound:honey_bottle', count: 1 };
      else if (p.inventory.add('blockbound:honey_bottle', 1) > 0 && p.gameMode !== 'creative') this.throwItem(p, { item: 'blockbound:honey_bottle', count: 1 });
      this.markInv(p);
    }
    this.robHive(x, y, z, shears, p.id);
    return true;
  }
  /** The honey is out of the hive here: as combs that fall out, or into a bottle. The bees blame `by`, if anyone. */
  robHive(x: number, y: number, z: number, shears: boolean, by: string | null): void {
    this.fx(shears ? 'shearHive' : 'fillBottle', x + 0.5, y + 0.5, z + 0.5);
    this.world.setBlock(x, y, z, B.hiveBlock({ ...B.HIVE_STATE[this.world.getBlock(x, y, z)]!, honey: 0 }));
    if (shears) this.dropBlock(x, y, z, { item: 'blockbound:honeycomb', count: 3 });
    const h = this.blockEntities.hiveAt(x, y, z);
    if (!h) return; // (a page has the block, not who lives in it)
    if (h.bees.length > 0 && !this.uses.smoky(x, y, z)) { // vanilla: with nobody home, or smoke below, nobody minds
      const out = h.empty(this.blockEntities.hiveHost!);
      if (by !== null) this.mobs.angerBees(x + 0.5, y + 0.5, z + 0.5, out, by);
      this.blockEntities.markDirty(h);
    }
  }

  /**
   * Pick a bush's berries (vanilla SweetBerryBushBlock.useWithoutItem): 1-2,
   * one more when ripe, popping out of the bush, which goes back to age 1.
   */
  pickBerries(x: number, y: number, z: number): boolean {
    const n = this.harvestBerries(x, y, z);
    if (n > 0) this.dropBlock(x, y, z, { item: 'blockbound:sweet_berries', count: n });
    return n > 0;
  }

  /** Strip a ripe bush: the berries it gave, or 0 when it had none. The caller puts them somewhere. */
  private harvestBerries(x: number, y: number, z: number): number {
    const age = B.BERRY_AGE[this.world.getBlock(x, y, z)];
    if (!(age >= 2)) return 0;
    this.world.setBlock(x, y, z, B.SWEET_BERRY_BUSH[1]);
    this.fx('pickBerries', x + 0.5, y + 0.5, z + 0.5);
    return 1 + this.rng.nextInt(2) + (age === 3 ? 1 : 0);
  }

  /**
   * Open or close a door (vanilla DoorBlock.useWithoutItem): both halves
   * swing together, with the door sound for everyone nearby.
   */
  toggleDoor(x: number, y: number, z: number): boolean {
    const st = B.DOOR_STATE[this.world.getBlock(x, y, z)];
    if (!st) return false;
    const lower = B.DOOR_STATE[this.world.getBlock(x, st.half === 'lower' ? y : y - 1, z)];
    return !!lower && byHand(this.world.getBlock(x, y, z)) && this.redstone.swing(x, y, z, !lower.open);
  }
  /** Set the TNT here off, by hand or by fire. */
  detonate(x: number, y: number, z: number, by: string | null): boolean {
    if (this.world.getBlock(x, y, z) !== B.TNT || !this.gamerules.get('tnt_explodes')) return false;
    this.world.setBlock(x, y, z, AIR);
    this.lightTnt(x, y, z, by);
    return true;
  }
  /** Light the TNT that stood at a cell (it is gone already); `fuse`: shorter for one that a blast caught. */
  lightTnt(x: number, y: number, z: number, by: string | null = null, fuse?: number): void {
    this.entities.lightTnt(x, y, z, B.TNT, fuse, by);
    this.sound('entity.tnt.primed', x + 0.5, y, z + 0.5);
  }

  /**
   * Place a door: the lower half at (x, y, z) and the upper above, facing
   * the player's look, hinged by vanilla DoorBlock.getHinge: towards solid
   * blocks beside it, and so that two doors side by side make a double door.
   */
  private placeDoor(p: ServerPlayer, x: number, y: number, z: number, base: number, existing: number): boolean {
    const w = this.world;
    const kind = B.DOOR_STATE[base]!.kind;
    if (y + 1 >= w.maxY || !getBlock(w.getBlock(x, y + 1, z)).replaceable) { this.reject(p, 'placeBlock', 'occupied'); return false; }
    if (!sturdyTop(w.getBlock(x, y - 1, z))) { this.reject(p, 'placeBlock', 'needs support'); return false; }
    const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw);
    const facing = Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'east' : 'west') : (lz > 0 ? 'south' : 'north');
    const ccw = { north: 'west', west: 'south', south: 'east', east: 'north' } as const;
    const cw = { north: 'east', east: 'south', south: 'west', west: 'north' } as const;
    const [lsx, lsz] = B.FACING_STEP[ccw[facing]], [rsx, rsz] = B.FACING_STEP[cw[facing]];
    const full = (bx: number, by: number, bz: number) => {
      const b = BLOCKS[w.getBlock(bx, by, bz)];
      const c = b.collisionBox;
      return b.solid && !!c && c[0] <= 0 && c[1] <= 0 && c[2] <= 0 && c[3] >= 1 && c[4] >= 1 && c[5] >= 1;
    };
    const lowerDoor = (bx: number, bz: number) => { const d = B.DOOR_STATE[w.getBlock(bx, y, bz)]; return !!d && d.kind === kind && d.half === 'lower'; };
    const score = (full(x + lsx, y, z + lsz) ? -1 : 0) + (full(x + lsx, y + 1, z + lsz) ? -1 : 0) + (full(x + rsx, y, z + rsz) ? 1 : 0) + (full(x + rsx, y + 1, z + rsz) ? 1 : 0);
    const leftDoor = lowerDoor(x + lsx, z + lsz), rightDoor = lowerDoor(x + rsx, z + rsz);
    const hinge: 'left' | 'right' = (leftDoor && !rightDoor) || score > 0 ? 'right' : 'left';
    const st = { kind, facing, hinge, open: false } as const;
    // Room for both halves: no player inside the closed door.
    const box = B.doorBox(facing, hinge, false);
    for (const other of this.players.values()) {
      if (other.stats.dead || other.gameMode === 'spectator') continue;
      const h = PLAYER_WIDTH / 2;
      const pb = { minX: other.x - h, minY: other.y, minZ: other.z - h, maxX: other.x + h, maxY: other.y + poseHeight(other.sneaking, other.prone), maxZ: other.z + h };
      const db = { minX: x + box[0], minY: y, minZ: z + box[2], maxX: x + box[3], maxY: y + 2, maxZ: z + box[5] };
      if (boxesIntersect(db, pb)) { this.reject(p, 'placeBlock', 'player in the way'); return false; }
    }
    if (existing !== AIR) this.noDrop.add(`${x},${y},${z}`);
    const above = w.getBlock(x, y + 1, z);
    if (above !== AIR) this.noDrop.add(`${x},${y + 1},${z}`);
    // The upper half goes in first so the lower half is valid the moment it appears.
    w.setBlock(x, y + 1, z, B.doorBlock({ ...st, half: 'upper' }));
    const ok = w.setBlock(x, y, z, B.doorBlock({ ...st, half: 'lower' }));
    this.noDrop.clear();
    if (!ok) { w.setBlock(x, y + 1, z, AIR); return false; }
    this.fx('place', x + 0.5, y + 0.5, z + 0.5, BLOCKS[base].name);
    if (mortal(p.gameMode)) {
      p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.markInv(p);
    }
    return true;
  }

  /**
   * A spawn egg used on a block (vanilla SpawnEggItem.useOn): the mob
   * appears in the clicked cell if it has no collision (grass, flowers),
   * else in front of the clicked face, standing on the ground there. The
   * egg is used up outside creative.
   */
  private useSpawnEgg(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean {
    const stack = p.inventory.selectedStack();
    const type = stack ? getItem(stack.item)?.spawns : undefined;
    if (!stack || !type || !(EGG_TYPES as readonly string[]).includes(type)) return false;
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
    const clicked = this.world.getBlock(x, y, z);
    const cage = this.blockEntities.spawners.get(`${x},${y},${z}`);
    if (cage) { // vanilla: the egg goes into the spawner
      cage.set(type as MobType);
      this.blockEntities.markDirty(cage);
      if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); }
      return true;
    }
    const trial = B.ST_STATE[clicked]?.kind === 'trial_spawner' ? this.blockEntities.keptAt(x, y, z) : null;
    if (trial?.data.kind === 'trial') { // and into a trial spawner, which begins anew with it
      Object.assign(trial.data, { mob: type, players: [], spawned: 0, next: 0, until: 0, table: '' });
      this.world.setBlock(x, y, z, B.stBlock({ kind: 'trial_spawner', mode: 'waiting', ominous: false }));
      this.blockEntities.changed(trial);
      if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); }
      return true;
    }
    const empty = !B.IS_SOLID[clicked];
    const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][face] ?? [0, 1, 0];
    const [tx, ty, tz] = empty ? [x, y, z] : [x + n[0], y + n[1], z + n[2]];
    if (B.IS_SOLID[this.world.getBlock(tx, ty, tz)] || !this.world.isLoadedAt(tx, tz)) return false;
    // Mob physics settles it onto partial blocks (farmland, slabs) on its first tick.
    const hatched = this.mobs.spawnFinalized(type as MobType, tx + 0.5, ty, tz + 0.5, p.yaw + Math.PI, 'egg');
    this.rules?.hatched?.(p, hatched);
    if (p.gameMode !== 'creative') {
      p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.markInv(p);
    }
    return true;
  }

  /** Punch out a fire (vanilla: clicking the block it burns on). */
  extinguish(p: ServerPlayer, x: number, y: number, z: number): boolean {
    if (p.stats.dead || p.gameMode === 'adventure' || FIRE_AGE[this.world.getBlock(x, y, z)] < 0) return false;
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'extinguish', 'out of reach'); return false; }
    this.world.setBlock(x, y, z, AIR);
    this.fx('extinguish', x + 0.5, y + 0.5, z + 0.5);
    return true;
  }

  /**
   * Something is heard at a place, by everyone it carries to (vanilla
   * Level.playSound: 16 blocks, and as many more for each unit of volume
   * above 1); not by `but`, whose own game plays it already.
   */
  sound(name: SoundName, x: number, y: number, z: number, volume = 1, pitch = 1, but?: ServerPlayer): void {
    const range = 16 * Math.max(1, volume);
    this.uses.sculk.noise(name, x, y, z);
    for (const o of this.players.values()) {
      if (o === but || (o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 > range * range) continue;
      o.send({ t: 'sound', name, x, y, z, ...(volume === 1 ? {} : { volume }), ...(pitch === 1 ? {} : { pitch }) });
    }
  }



  /** Tell players within 64 blocks about an effect (particles and sounds); `id` names the block involved. */
  fx(kind: FxKind, x: number, y: number, z: number, id?: string, power?: number): void {
    this.uses.sculk.noise(kind, x, y, z);
    for (const o of this.players.values()) {
      const dx = o.x - x, dy = o.y - y, dz = o.z - z;
      if (dx * dx + dy * dy + dz * dz <= (FAR_FX.has(kind) ? 192 * 192 : 64 * 64)) o.send({ t: 'fx', kind, x, y, z, ...(id === undefined ? {} : { id }), ...(power === undefined ? {} : { count: power }) });
    }
  }

  /** Tell nearby players a block was destroyed so they show its break particles. */
  breakFx(x: number, y: number, z: number, id: number): void {
    if (!getBlock(id).name.endsWith('_wool')) this.uses.sculk.hear(STIR.destroy, x + 0.5, y + 0.5, z + 0.5, { player: this.acting });
    const name = getBlock(id).name;
    for (const o of this.players.values()) {
      const dx = o.x - x, dy = o.y - y, dz = o.z - z;
      if (dx * dx + dy * dy + dz * dz <= 64 * 64) o.send({ t: 'blockBreakFx', x, y, z, id: name });
    }
  }

  /** Wear the selected tool; it breaks when its durability runs out. */
  /** Someone slides down a block of honey: now and then one hears it, and sees it drip (vanilla HoneyBlock.maybeDoSlideEffects). */
  private smear(o: { x: number; y: number; z: number }): void {
    if (this.rand() < 0.2) this.sound('block.honey_block.slide', o.x, o.y, o.z);
    if (this.rand() < 0.2) this.fx('honeySlide', o.x, o.y, o.z);
  }
  damageHeldItem(p: ServerPlayer, amount: number): void {
    this.damageItemIn(p, p.inventory.selected, amount);
  }

  damageItemIn(p: ServerPlayer, slot: number, amount: number): void {
    const inv = p.inventory, s = inv.at(slot);
    const def = s ? getItem(s.item) : undefined;
    if (!s || !def || amount <= 0 || def.maxDamage <= 0 || p.gameMode === 'creative') return;
    amount = wearAfter(s, amount, this.rand);
    if (amount <= 0) return;
    s.damage = (s.damage ?? 0) + amount;
    if (s.damage >= def.maxDamage) {
      inv.put(slot, null);
      // (What held a carrot or a fungus is a fishing rod again: vanilla hurtAndConvertOnBreak.)
      if (def.use === 'lure') { const { damage: _d, ...rest } = s; inv.put(slot, { ...rest, item: 'blockbound:fishing_rod' }); }
      p.send({ t: 'toolBroke', item: s.item });
      this.sound('entity.item.break', p.x, p.y + 1, p.z, 0.8, 0.8 + Math.random() * 0.4, p);
    }
    this.markInv(p);
  }

  /** Where a block would go when using the item on (x,y,z) face `face`. */
  placementTarget(x: number, y: number, z: number, face: number): [number, number, number] { return placementTarget(this.world, x, y, z, face); }

  /** Right-click on a block: open its menu, or place the held block. */
  useOnBlock(p: ServerPlayer, x: number, y: number, z: number, face: number, height = 0, across?: number, hand: Hand = 'main'): boolean {
    // A spectator looks into things, and no more (vanilla ServerPlayerGameMode.useItemOn).
    if (p.gameMode === 'spectator') return p.watching === null && !p.stats.dead && this.inReach(p, x, y, z) && this.openBlockMenu(p, x, y, z);
    // Sneaking with an item in hand uses the item instead of opening the block (vanilla).
    const bypass = p.sneaking && (p.inventory.selectedStack() !== null || p.inventory.offhand !== null);
    if (!bypass && BLOCKS[this.world.getBlock(x, y, z)].bedPart) {
      if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
      return this.useBed(p, x, y, z);
    }
    if (B.IS_FENCE[this.world.getBlock(x, y, z)] && !bypass && this.inReach(p, x, y, z) && this.useFence(p, x, y, z)) return true;
    if (B.DOOR_STATE[this.world.getBlock(x, y, z)] && !bypass) {
      if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
      if (byHand(this.world.getBlock(x, y, z))) return this.toggleDoor(x, y, z);
    }
    const shape = B.SHAPE_STATE[this.world.getBlock(x, y, z)]?.kind;
    if ((shape === 'gate' || shape === 'trapdoor' || shape === 'button') && !bypass) {
      if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
      if (byHand(this.world.getBlock(x, y, z))) return this.redstone.use(x, y, z, lookOf(p.yaw));
    }
    if (KIND[this.world.getBlock(x, y, z)] && !bypass && !p.stats.dead && this.inReach(p, x, y, z) && this.mayChange(x, y, z)) {
      // (A head goes on top of a note block, instead of tuning it.)
      const head = face === 2 && B.RS_STATE[this.world.getBlock(x, y, z)]?.kind === 'note' && /_(skull|head)$/.test(p.inventory.selectedStack()?.item ?? '');
      if (!head && this.redstone.use(x, y, z, lookOf(p.yaw))) return true;
    }
    if (B.LIT_ORE[this.world.getBlock(x, y, z)] && this.inReach(p, x, y, z)) this.redstone.glow(x, y, z);
    if (B.HIVE_STATE[this.world.getBlock(x, y, z)]?.honey === B.MAX_HONEY && !bypass && this.takeHoney(p, x, y, z)) return true;
    // Picking sweet berries (vanilla SweetBerryBushBlock.useItemOn / useWithoutItem): bone meal grows a bush that is not ripe yet instead.
    const berryAge = B.BERRY_AGE[this.world.getBlock(x, y, z)];
    if (berryAge > 1 && !bypass && !(berryAge < 3 && p.inventory.selectedStack()?.item === 'blockbound:bone_meal')) {
      if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
      return this.pickBerries(x, y, z);
    }
    const vines = B.stOf(this.world.getBlock(x, y, z), 'cave_vines');
    if (vines?.berries && !bypass && this.inReach(p, x, y, z)) {
      // vanilla CaveVines.use: one berry, and the vine stays.
      this.world.setBlock(x, y, z, B.stBlock({ ...vines, berries: false }));
      this.dropBlock(x, y, z, { item: 'blockbound:glow_berries', count: 1 });
      this.fx('pickBerries', x + 0.5, y + 0.5, z + 0.5);
      return true;
    }
    if (!bypass && B.ANCHOR_CHARGE[this.world.getBlock(x, y, z)] >= 0 && this.inReach(p, x, y, z) && this.useAnchor(p, x, y, z)) return true;
    if (!bypass && this.inReach(p, x, y, z) && (this.useComposter(p, x, y, z) || (this.mayChange(x, y, z) && !p.stats.dead && this.uses.rest.cauldron(p, x, y, z)))) return true;
    if (getBlock(this.world.getBlock(x, y, z)).menu && !bypass) {
      if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
      return this.openBlockMenu(p, x, y, z);
    }
    if (!p.stats.dead && this.inReach(p, x, y, z)) {
      const done = (bypass ? null : this.uses.use(p, x, y, z, face, across, hand, height)) ?? (p.gameMode === 'adventure' ? null : this.uses.work(p, x, y, z, face));
      if (done !== null) return done;
    }
    if (p.gameMode === 'adventure') { this.reject(p, 'placeBlock', 'adventure'); return false; }
    return this.placeBlock(p, x, y, z, face, height);
  }

  /** Compost what is held, or take the bone meal out of a composter that is ready (vanilla ComposterBlock). */
  private useComposter(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const w = this.world;
    if (B.COMPOST_LEVEL[w.getBlock(x, y, z)] < 0) return false;
    if (this.composterEmptied(x, y, z)) {
      this.entities.popResource(x, y + 1, z, { item: 'blockbound:bone_meal', count: 1 });
      return true;
    }
    const st = p.inventory.selectedStack();
    if (!st || !compostChance(st.item)) return false;
    if (this.compostHere(x, y, z, st.item)) this.spendOne(p); // (else full, and settling)
    return true;
  }
  /** Take the bone meal out of a composter that is ready. */
  composterEmptied(x: number, y: number, z: number): boolean {
    if (!emptyComposter(this.world, x, y, z)) return false;
    this.sound('block.composter.empty', x + 0.5, y + 0.5, z + 0.5);
    return true;
  }
  /** One of an item goes into a composter; false when it takes no more. */
  compostHere(x: number, y: number, z: number, item: string): boolean {
    const { used, grew } = compost(this.world, x, y, z, item, () => this.rng.next());
    if (used) this.composted(x, y, z, grew);
    return used;
  }
  /** Something went into a composter: a rustle, and green sparks when it rose. */
  private composted(x: number, y: number, z: number, grew: boolean): void {
    this.sound(grew ? 'block.composter.fill_success' : 'block.composter.fill', x + 0.5, y + 0.5, z + 0.5);
    if (B.COMPOST_LEVEL[this.world.getBlock(x, y, z)] >= 7) this.sound('block.composter.ready', x + 0.5, y + 0.5, z + 0.5);
    if (grew) this.fxAt('bonemeal', x + 0.5, y + 0.8, z + 0.5, 8);
  }

  /** May this block be changed by using something on it? */
  mayChange(x: number, y: number, z: number): boolean { return this.world.within(x, z) && (!this.rules || (this.rules.mayBreak(x, y, z) && this.rules.mayPlace(x, y, z))); }
  /** Do the rules of a match let something be put here? */
  private mayPlace(x: number, y: number, z: number): boolean { return this.world.within(x, z) && (!this.rules || this.rules.mayPlace(x, y, z)); }

  placeBlock(p: ServerPlayer, x: number, y: number, z: number, face: number, height = 0): boolean {
    const stack = p.inventory.selectedStack();
    const item = stack ? getItem(stack.item) : undefined;
    if (item?.use === 'ignite') return this.ignite(p, x, y, z, face);
    if (item?.use === 'fertilize') return this.fertilize(p, x, y, z) || this.fertilizeWater(p, x, y, z, face);
    if (item?.use === 'till' && this.till(p, x, y, z, face)) return true;
    if (item?.use === 'spawn') return this.useSpawnEgg(p, x, y, z, face);
    if (item?.use === 'debug') return turnState(this, p, stack!, x, y, z, true);
    if (item?.use === 'hang') return placeProp(this, p, x, y, z, face, height);
    if (stack?.item === ROCKET) return this.inReach(p, x, y, z) && setOff(this, p, stack, x, y, z, face);
    if (!stack || !item || item.block === null) return false;
    if (getBlock(item.block).menu === 'command' && !this.commandBlocks.allowed(p)) { this.reject(p, 'placeBlock', 'operators only'); return false; }
    const pl = planPlacement(this.world, p, item.block, x, y, z, face, () => this.inReach(p, x, y, z), this.rules || this.world.border !== Infinity ? (bx, by, bz) => this.mayPlace(bx, by, bz) : undefined, height);
    if (pl === null) return false;
    if (typeof pl === 'string') { this.reject(p, 'placeBlock', pl); return false; }
    if ('door' in pl) return this.placeDoor(p, pl.x, pl.y, pl.z, pl.door, pl.existing);
    const { x: tx, y: ty, z: tz, def, existing, upper, joins, bedHead } = pl, hive = B.HIVE_STATE[def.id];
    for (const other of this.players.values()) if (!other.stats.dead && blockedBy(pl, other)) { this.reject(p, 'placeBlock', 'player in the way'); return false; }
    // Replacing a plant (tall grass) does not drop it.
    if (existing !== AIR) this.noDrop.add(`${tx},${ty},${tz}`);
    const ok = this.world.setBlock(tx, ty, tz, def.id);
    this.noDrop.clear();
    if (!ok) return false;
    if (B.IS_SHULKER_BOX[def.id]) this.blockEntities.unpack(tx, ty, tz, stack);
    if (stack.entity) this.blockEntities.putAt(tx, ty, tz, stack.entity as unknown as SavedBlockEntity);
    if (hive && stack.hive) {
      // A hive taken up with its bees is set down with them (vanilla block entity data on the item).
      if (stack.hive.honey) this.world.setBlock(tx, ty, tz, B.hiveBlock({ ...B.HIVE_STATE[def.id]!, honey: stack.hive.honey }));
      const h = this.blockEntities.hiveAt(tx, ty, tz)!;
      h.bees.push(...stack.hive.bees.map((o) => ({ ...o })));
      this.blockEntities.markDirty(h);
    }
    if (upper >= 0) this.world.setBlock(tx, ty + 1, tz, upper);
    if (joins) this.world.setBlock(joins[0], ty, joins[1], joins[2]);
    const kept = this.blockEntities.keptAt(tx, ty, tz);
    if (kept?.data.kind === 'banner') { if (stack.patterns) kept.data.patterns = stack.patterns; if (stack.name) kept.data.name = stack.name; this.blockEntities.changed(kept); }
    if (kept?.data.kind === 'sign') this.uses.write(p, tx, ty, tz, true);
    if (kept?.data.kind === 'pot' && stack.sherds) { kept.data.sherds = stack.sherds; this.blockEntities.changed(kept); }
    const cell = def.menu === 'command' ? this.blockEntities.commandAt(tx, ty, tz) : null;
    if (cell) { cell.track = this.gamerules.get('send_command_feedback'); if (stack.name) cell.name = stack.name; }
    if (B.BAMBOO_STATE[def.id] && this.world.getBlock(tx, ty - 1, tz) === B.BAMBOO_SAPLING) this.world.setBlock(tx, ty - 1, tz, B.bamboo(false)); // a shoot built on becomes a cane
    if (bedHead) this.world.setBlock(bedHead[0], bedHead[1], bedHead[2], bedHead[3]);
    // The block's place sound for everyone nearby (vanilla BlockItem.place plays SoundType.placeSound).
    this.fx('place', tx + 0.5, ty + 0.5, tz + 0.5, def.name);
    this.record?.(p, 'place');
    this.rules?.placed?.(p, tx, ty, tz, def.id);
    if (/^blockbound:(carved_pumpkin|jack_o_lantern)/.test(def.name) && !this.mobs.buildGolem(tx, ty, tz) && !this.mobs.buildSnowGolem(tx, ty, tz)) buildCopperGolem(this, tx, ty, tz);
    const statue = stack.data ? B.stOf(def.id, 'statue') : undefined;
    if (statue) this.world.setBlock(tx, ty, tz, B.stBlock({ ...statue, wet: B.stOf(this.world.getBlock(tx, ty, tz), 'statue')!.wet, pose: STATUE_POSES[stack.data! & 3] }));
    if (isWitherSkull(def.id)) this.mobs.buildWither(tx, ty, tz);
    if (item.id === 'blockbound:powder_snow_bucket') { if (mortal(p.gameMode)) this.turnInto(p, 'blockbound:bucket'); }
    else if (mortal(p.gameMode)) {
      p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.markInv(p);
    }
    return true;
  }

  /** One of the held stack becomes something else: in place, beside the rest of them, or thrown down when there is no room (vanilla ItemUtils.createFilledResult). */
  turnInto(p: ServerPlayer, item: string): void {
    const inv = p.inventory, st = inv.selectedStack()!;
    if (p.gameMode === 'creative') { if (inv.findSlot(item) < 0) inv.add(item, 1); }
    else if (st.count === 1) inv.slots[inv.selected] = { item, count: 1 };
    else { st.count--; if (inv.add(item, 1) > 0) this.throwItem(p, { item, count: 1 }); }
    this.markInv(p);
  }

  /** Begin a map of where one is (vanilla EmptyMapItem.use). */
  private startMap(p: ServerPlayer, stack: ItemStack): boolean {
    if (p.stats.dead || p.gameMode === 'spectator') return false;
    const made = this.maps.start(this.world.dimension.id, p.x, p.z);
    if (p.gameMode !== 'creative' && --stack.count <= 0) p.inventory.slots[p.inventory.selected] = made;
    else if (p.inventory.addStack(made) > 0) this.throwItem(p, made);
    this.fxAt('chart', p.x, p.y, p.z);
    this.markInv(p);
    return true;
  }

  /** Dip an empty bottle in water (vanilla BottleItem.use); the water stays as it was. */
  private fillBottle(p: ServerPlayer, yaw: number, pitch: number): boolean {
    if (p.stats.dead || p.gameMode === 'spectator') return false;
    const cp = Math.cos(pitch);
    const hit = raycast(this.world, p.x, p.y + eyeHeight(p.sneaking, p.prone), p.z, -Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp, reachFor(p.gameMode), true);
    if (!hit || FLUID_KIND[hit.block] !== FLUID_WATER) return false;
    this.turnInto(p, potionItem('water'));
    this.fx('fillBottle', p.x, p.y + 1, p.z);
    return true;
  }

  /**
   * Use the held item along the player's look (vanilla Item.use). Buckets:
   * an empty one scoops up the first fluid source the ray meets, a full one
   * pours its fluid into the clicked cell when that can hold it, else in front
   * of the clicked face (vanilla BucketItem.use / emptyContents). The ray is
   * traced here from the server's own eye position; only the angles come
   * from the client, as in vanilla's use-item packet.
   */
  useItem(p: ServerPlayer, yaw: number, pitch: number, hand: Hand = 'main'): boolean {
    const stack = p.inventory.selectedStack();
    const item = stack ? getItem(stack.item) : undefined;
    if (stack && item?.armor) return this.equipHeld(p);
    // (In Adventure mode nothing is built with: vanilla mayUseItemAt.)
    if (p.gameMode === 'adventure' && (item?.use === 'bucket' || item?.use === 'cart')) return false;
    if (stack && (item?.use === 'write' || item?.use === 'read')) return openBook(p, stack, p.inventory.handSlot(hand));
    if (stack && item?.use === 'throw') return this.throwHeld(p, yaw, pitch);
    if (stack && item?.use === 'craft') return this.launch(p, stack, yaw, pitch);
    if (stack && item?.use === 'cart') return this.setOnRails(p, stack, yaw, pitch);
    if (stack && item?.use === 'lure') {
      // vanilla FoodOnAStickItem.use: wave it for a spurt.
      const m = this.mounted(p);
      if (!m || LED_BY[m.type]?.stick !== stack.item || !m.ridden || !spurt(m, this.rand)) return false;
      this.damageHeldItem(p, LED_BY[m.type]!.wears);
      return true;
    }
    if (stack?.item === ROCKET) return lightHeld(this, p, stack);
    if (stack?.item === 'blockbound:ender_eye') return throwEye(this, p);
    if (stack && item?.use === 'map') return this.startMap(p, stack);
    if (stack && item?.use === 'fish') return this.fishing.use(p, hand, yaw, pitch);
    // (No swing of the arm: vanilla answers CONSUME.)
    if (stack?.loaded) { if (!p.using && !p.stats.dead && p.gameMode !== 'spectator') this.shootCrossbow(p, yaw, pitch); return false; }
    if (stack && item?.use === 'bottle') return bottleBreath(this, p) || this.fillBottle(p, yaw, pitch);
    if (!stack || item?.use !== 'bucket') return false;
    const cp = Math.cos(pitch);
    const ex = p.x, ey = p.y + eyeHeight(p.sneaking, p.prone), ez = p.z;
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const reach = reachFor(p.gameMode);
    const w = this.world;
    const creative = p.gameMode === 'creative';
    if (item.fluid === '') {
      const hit = raycast(w, ex, ey, ez, dx, dy, dz, reach, true);
      if (!hit || (this.rules && !this.rules.mayBreak(hit.x, hit.y, hit.z))) return false;
      const filled = this.scoop(hit.x, hit.y, hit.z);
      if (!filled) return false;
      // vanilla ItemUtils.createFilledResult: creative keeps the empty bucket and gains a full one it lacks.
      if (creative) {
        if (p.inventory.findSlot(filled) < 0) p.inventory.add(filled, 1);
      } else if (stack.count === 1) {
        p.inventory.slots[p.inventory.selected] = { item: filled, count: 1 };
      } else {
        stack.count--;
        const left = p.inventory.add(filled, 1);
        if (left > 0) this.throwItem(p, { item: filled, count: left });
      }
      this.markInv(p);
      return true;
    }
    const hit = raycast(w, ex, ey, ez, dx, dy, dz, reach);
    if (!hit) return false;
    let [tx, ty, tz] = [hit.x, hit.y, hit.z];
    if (!takesFluid(w.getBlock(tx, ty, tz)) && !(item.fluid === 'water' && B.WET_OF.has(w.getBlock(tx, ty, tz)) && !p.sneaking)) { tx += hit.nx; ty += hit.ny; tz += hit.nz; }
    if (ty < w.minY || ty >= w.maxY || !w.isLoadedAt(tx, tz) || !this.mayPlace(tx, ty, tz)) return false;
    if (item.fluid === 'water' && !item.holds && this.mayChange(hit.x, hit.y, hit.z) && !w.dimension.ultraWarm && this.uses.douse(hit.x, hit.y, hit.z)) {
      this.fx('emptyWater', hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      if (!creative) { p.inventory.slots[p.inventory.selected] = { item: 'blockbound:bucket', count: 1 }; this.markInv(p); }
      return true;
    }
    if (!this.pour(stack, tx, ty, tz, yaw)) { this.reject(p, 'useItem', 'occupied'); return false; }
    if (!creative) {
      p.inventory.slots[p.inventory.selected] = { item: 'blockbound:bucket', count: 1 };
      this.markInv(p);
    }
    return true;
  }

  /** Take the source out of a cell: the bucket it fills, or null when there is none to take (vanilla BucketPickup). */
  scoop(x: number, y: number, z: number): string | null {
    const w = this.world, id = w.getBlock(x, y, z);
    const dry = B.DRY_OF.get(id);
    if (id === B.POWDER_SNOW && w.isLoadedAt(x, z)) { w.setBlock(x, y, z, AIR); this.sound('item.bucket.fill_powder_snow' as SoundName, x + 0.5, y + 0.5, z + 0.5); return 'blockbound:powder_snow_bucket'; }
    if (dry !== undefined && w.isLoadedAt(x, z)) { w.setBlock(x, y, z, dry); this.fx('fillWater', x + 0.5, y + 0.5, z + 0.5); return 'blockbound:water_bucket'; }
    if (!FLUID_KIND[id] || FLUID_LEVEL[id] !== 0 || (B.remnant(id) !== AIR && !CURRENT[id]) || !w.isLoadedAt(x, z)) return null; // (no water out of seagrass)
    const lava = FLUID_KIND[id] === FLUID_LAVA;
    w.setBlock(x, y, z, AIR);
    this.fx(lava ? 'fillLava' : 'fillWater', x + 0.5, y + 0.5, z + 0.5);
    return lava ? 'blockbound:lava_bucket' : 'blockbound:water_bucket';
  }

  /** Pour a bucket out into a cell, with what swims in it (vanilla BucketItem.emptyContents); false when there is no room for it. */
  pour(stack: ItemStack, tx: number, ty: number, tz: number, yaw: number): boolean {
    const w = this.world, item = getItem(stack.item)!, fluid = item.fluid === 'lava' ? B.LAVA : B.WATER;
    const there = w.getBlock(tx, ty, tz);
    if (item.holds === 'sulfur_cube') {
      // (No water with this one.)
      if (IS_SOLID[there]) return false;
      const m = this.mobs.spawn('sulfur_cube', tx + 0.5, ty, tz + 0.5, yaw), block = SWALLOWABLE[(stack.data ?? 0) - 1];
      if (block && getItem(block)) m.carried = block;
      m.persistent = true;
      if (stack.name) m.customName = stack.name;
      this.sound('entity.sulfur_cube.eject', m.x, m.y + 0.4, m.z);
      return true;
    }
    const soaks = item.fluid === 'water' && !w.dimension.ultraWarm ? B.WET_OF.get(there) : undefined;
    if (soaks === undefined && !takesFluid(there) && !givesWay(there)) return false;
    // vanilla: water goes up in steam where the air burns.
    const boils = item.fluid === 'water' && w.dimension.ultraWarm;
    if (boils) this.fx('boil', tx + 0.5, ty + 0.5, tz + 0.5);
    // A plant, rail, torch or the like in the way is broken with its drops first (vanilla destroyBlock(pos, true)).
    if (soaks === undefined && !boils && there !== AIR && !FLUID_KIND[there] && FIRE_AGE[there] < 0) w.setBlock(tx, ty, tz, AIR);
    if (!boils) {
      w.setBlock(tx, ty, tz, soaks ?? fluid);
      this.fx(item.fluid === 'lava' ? 'emptyLava' : 'emptyWater', tx + 0.5, ty + 0.5, tz + 0.5);
    }
    // vanilla MobBucketItem: what was swimming in it comes out too.
    if (item.holds) {
      const m = this.mobs.spawn(item.holds as MobType, tx + 0.5, ty, tz + 0.5, yaw);
      if (m.type === 'tadpole') m.tadAge = stack.data ?? 0;
      else m.variant = bucketVariant(m.type, stack.data) ?? m.variant;
      if (m.type === 'axolotl') m.setGrowAge(bucketAge(stack.data));
      m.persistent = true; // vanilla FromBucket
      if (stack.name) m.customName = stack.name;
    }
    return true;
  }

  /**
   * Put a boat down where the player looks, on water or on land (vanilla
   * BoatItem.use): lying the way they face, or the nearest way there is room
   * for the whole hull. A submarine may be let down under water.
   */
  private launch(p: ServerPlayer, stack: ItemStack, yaw: number, pitch: number): boolean {
    const type = getItem(stack.item)!.craft!, d = CRAFTS[type], w = this.world, cp = Math.cos(pitch);
    const ex = p.x, ey = p.y + eyeHeight(p.sneaking, p.prone), ez = p.z;
    const hit = raycast(w, ex, ey, ez, -Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp, reachFor(p.gameMode) + (d.rows ? 0.5 : 1), true);
    if (!hit || this.rules || p.riding !== null) return false;
    if (d.rows) return this.launchBoat(p, stack, yaw, hit);
    const x = hit.x + hit.at[0] + hit.nx * d.beam / 2, z = hit.z + hit.at[2] + hit.nz * d.beam / 2;
    if (!w.isLoadedAt(x, z)) return false;
    const level = waterLevel(w, x, hit.y, z), top = hit.y + hit.at[1] + 1e-3;
    const y = level === null ? top : d.dives && level - top > d.draft ? top : level - d.draft;
    // Its own length ahead of where they look first, so that it does not lie across their feet.
    for (const ahead of [d.length * 0.3, 0, d.length * 0.55]) for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.57, 1.2, -1.2]) {
      const at = { x: x - Math.sin(yaw) * ahead, z: z - Math.cos(yaw) * ahead }, facing = yaw + turn;
      if (!w.isLoadedAt(at.x, at.z) || !hullFits(w, d, at.x, y, at.z, facing)) continue;
      const half = (d.length + d.beam) / 4;
      if ([...this.mobs.touching(at.x - half, y, at.z - half, at.x + half, y + d.height, at.z + half)].some((m) => m.craft)) continue;
      const m = this.mobs.spawn(type, at.x, y, at.z, facing);
      if (stack.name) m.customName = stack.name;
      this.sound('entity.vehicle.place', m.x, m.y, m.z);
      if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); }
      return true;
    }
    p.send({ t: 'message', text: `There is no room for the ${getItem(stack.item)!.displayName} here` });
    return false;
  }

  /** A boat to be rowed: right where they look, a little way into the water (vanilla BoatItem.use). */
  private launchBoat(p: ServerPlayer, stack: ItemStack, yaw: number, hit: NonNullable<ReturnType<typeof raycast>>): boolean {
    const type = getItem(stack.item)!.craft!, d = CRAFTS[type], w = this.world, x = hit.x + hit.at[0], z = hit.z + hit.at[2];
    const y = hit.y + hit.at[1] - (B.FLUID_KIND[w.getBlock(hit.x, hit.y, hit.z)] === B.FLUID_WATER ? 0.12 : 0), h = d.beam / 2;
    if (!w.isLoadedAt(x, z) || !hullFits(w, d, x, y + 1e-3, z, yaw)) return false;
    if ([...this.mobs.touching(x - h, y, z - h, x + h, y + d.height, z + h)].some((m) => m.craft)) return false;
    const m = this.mobs.spawn(type, x, y + 1e-3, z, yaw);
    if (stack.name) m.customName = stack.name;
    this.sound('entity.vehicle.place', x, y, z);
    if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); }
    return true;
  }

  /** Set a minecart on the rail one looks at (vanilla MinecartItem.useOn). */
  private setOnRails(p: ServerPlayer, stack: ItemStack, yaw: number, pitch: number): boolean {
    const w = this.world, cp = Math.cos(pitch), hit = raycast(w, p.x, p.y + eyeHeight(p.sneaking, p.prone), p.z, -Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp, reachFor(p.gameMode) + 0.5);
    if (!hit || !IS_RAIL[w.getBlock(hit.x, hit.y, hit.z)] || this.rules || p.gameMode === 'spectator') return false;
    if (getItem(stack.item)!.cart === 'command_block_minecart' && !this.commandBlocks.allowed(p)) { this.reject(p, 'placeBlock', 'operators only'); return false; }
    this.addCart(getItem(stack.item)!.cart!, hit.x + 0.5, hit.y + 0.0625 + (climbs(railOf(w.getBlock(hit.x, hit.y, hit.z))!.shape) ? 0.5 : 0), hit.z + 0.5, stack);
    if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); }
    return true;
  }
  /** A new cart, lying along the track there. */
  addCart(type: CartType, x: number, y: number, z: number, stack?: ItemStack): Mob {
    const a = alongTrack(this.world, x, y, z, 0.3), b = alongTrack(this.world, x, y, z, -0.3), m = this.mobs.spawn(type, x, y, z, a && b ? Math.atan2(b.x - a.x, b.z - a.z) : 0);
    if (stack?.name) m.customName = stack.name;
    return m;
  }

  /**
   * Put on the held armor, swapping with whatever that slot holds (vanilla
   * Equipable.swapWithEquipmentSlot, 1.19.4+). In creative the hand keeps
   * its item and a copy is worn. Fails when the same item is already worn.
   */
  equipHeld(p: ServerPlayer): boolean {
    const inv = p.inventory, held = inv.selectedStack();
    const piece = held ? getItem(held.item)?.armor : undefined;
    if (!held || !piece) return false;
    const slot = ARMOR_SLOTS.indexOf(piece.slot);
    const worn = inv.armor[slot] ?? null;
    if (worn && sameItem(worn, held)) { this.reject(p, 'useItem', 'already worn'); return false; }
    const creative = p.gameMode === 'creative';
    if (enchantLevel(worn, 'binding_curse') && !creative) { this.reject(p, 'useItem', 'bound'); return false; }
    inv.armor[slot] = copyStack(held);
    if (creative) { if (worn) inv.slots[inv.selected] = worn; } else inv.slots[inv.selected] = worn;
    this.equipFx(p, held.item);
    this.markInv(p);
    return true;
  }

  /** The equip sound of a piece of armor, heard by everyone near the wearer. */
  equipFx(p: ServerPlayer, item: string): void {
    const material = getItem(item)?.armor?.material;
    if (material) this.fx('equip', p.x, p.y + 1, p.z, material);
  }

  /**
   * Hoe on grass or dirt: farmland (coarse dirt becomes dirt). Not from
   * below, and only with air above (vanilla HoeItem.useOn).
   */
  till(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean {
    const w = this.world;
    const id = w.getBlock(x, y, z);
    const to = B.IS_GRASS[id] || id === B.DIRT ? B.FARMLAND[0] : id === B.COARSE_DIRT ? B.DIRT : -1;
    if (to < 0 || face === 3 /* bottom */ || y + 1 >= w.maxY || w.getBlock(x, y + 1, z) !== AIR) return false;
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
    w.setBlock(x, y, z, to);
    this.fx('till', x + 0.5, y + 1, z + 0.5);
    if (mortal(p.gameMode)) this.damageHeldItem(p, 1);
    return true;
  }

  /**
   * Bone meal on a block (vanilla BoneMealItem.growCrop): crops gain 2-5
   * stages, saplings have a 45% chance to grow a stage (or into a tree),
   * short grass and ferns grow tall, and a grass block sprouts grass and
   * flowers around it. Used up (outside creative) whenever the block could
   * grow, whether or not it did, with green sparkles.
   */
  fertilize(p: ServerPlayer, x: number, y: number, z: number): boolean {
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
    return this.fertilizeAt(x, y, z) && this.spendOne(p);
  }
  /** One of what is in hand is used up. */
  private spendOne(p: ServerPlayer): true {
    if (p.gameMode !== 'creative') {
      p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.markInv(p);
    }
    return true;
  }
  /** Bone meal on what grows at a place, whoever puts it there; false when it does nothing. */
  fertilizeAt(x: number, y: number, z: number): boolean {
    const w = this.world, rng = this.rng, id = w.getBlock(x, y, z);
    let wide = false;
    const kind = B.CROP_KIND[id];
    if (kind || B.stOf(id, 'pitcher')) {
      // vanilla CropBlock.getBonemealAgeIncrease: two to five ages, a third of that for beetroots, one for what sniffers dig up.
      const by = 2 + rng.nextInt(4);
      if (!growCropAt(w, x, y, z, kind === BEET ? Math.floor(by / 3) : kind >= TORCH || !kind ? 1 : by)) return false;
    } else if (B.STEM_STATE[id]) {
      // vanilla StemBlock.performBonemeal: two to five stages; one that ripens tries for its fruit at once.
      const s = B.STEM_STATE[id]!, to = Math.min(7, s.age + 2 + rng.nextInt(4));
      if (s.age >= 7) return false;
      w.setBlock(x, y, z, stemsOf(s.plant).ages[to]);
      if (to === 7) this.sim.growStem(x, y, z);
    } else if (B.SAPLING_KIND[id]) {
      if (rng.next() < 0.45) {
        const [s0, s1] = B.SAPLINGS[B.WOOD_KINDS[B.SAPLING_KIND[id] - 1]];
        if (id === s0) w.setBlock(x, y, z, s1);
        else growSapling(w, x, y, z, rng);
      }
    } else if (B.BERRY_AGE[id] >= 0) {
      // vanilla SweetBerryBushBlock.performBonemeal: one stage, up to ripe.
      if (B.BERRY_AGE[id] >= 3) return false;
      w.setBlock(x, y, z, B.SWEET_BERRY_BUSH[B.BERRY_AGE[id] + 1]);
    } else if (B.stOf(id, 'cocoa')) {
      if (!ripen(w, x, y, z)) return false;
    } else if (id === B.BAMBOO_SAPLING || B.BAMBOO_STATE[id]) {
      if (!fertilizeBamboo(w, x, y, z, rng)) return false;
    } else if (id === B.SHORT_GRASS || id === B.FERN) {
      // vanilla TallGrassBlock.performBonemeal: the double-tall version, when there is room above.
      if (y + 1 >= w.maxY || w.getBlock(x, y + 1, z) !== AIR) return false;
      const [lower, upper] = id === B.FERN ? [B.LARGE_FERN, B.LARGE_FERN_UPPER] : [B.TALL_GRASS, B.TALL_GRASS_UPPER];
      w.setBlock(x, y, z, lower);
      w.setBlock(x, y + 1, z, upper);
    } else if (id === B.SEAGRASS) {
      // vanilla SeagrassBlock.performBonemeal: taller, where there is water for it.
      if (!this.growSeagrass(x, y, z)) return false;
    } else if (B.IS_GRASS[id]) {
      if (y + 1 >= w.maxY || w.getBlock(x, y + 1, z) !== AIR) return false;
      this.spreadGrass(x, y, z);
      wide = true;
    } else {
      const grew = fertilizeNether(w, x, y, z, rng) || this.sim.caves.fertilize(x, y, z, id) || this.sim.groves.fertilize(x, y, z, id);
      if (!grew) return false;
      wide = grew === 'wide';
    }
    this.fxAt('bonemeal', x + 0.5, y + (wide ? 1 : 0.5), z + 0.5, wide ? 30 : 15, wide ? 'wide' : undefined);
    return true;
  }

  private growSeagrass(x: number, y: number, z: number): boolean {
    const w = this.world;
    if (y + 1 >= MAX_Y || w.getBlock(x, y + 1, z) !== B.WATER) return false;
    w.setBlock(x, y, z, B.TALL_SEAGRASS);
    w.setBlock(x, y + 1, z, B.TALL_SEAGRASS_UPPER);
    return true;
  }

  /**
   * Bone meal on the ground under water makes seagrass spring up around
   * (vanilla BoneMealItem.growWaterPlant): 128 short random walks from the
   * clicked spot; seagrass already there may grow tall.
   */
  private fertilizeWater(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean {
    const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][face] ?? [0, 1, 0];
    return this.inReach(p, x, y, z) && IS_OPAQUE[this.world.getBlock(x, y, z)] === 1 && this.fertilizeWaterAt(x + n[0], y + n[1], z + n[2]) && this.spendOne(p);
  }
  fertilizeWaterAt(cx: number, cy: number, cz: number): boolean {
    const w = this.world, rng = this.rng;
    if (cy <= w.minY || cy >= w.maxY || w.getBlock(cx, cy, cz) !== B.WATER) return false;
    outer: for (let i = 0; i < 128; i++) {
      let px = cx, py = cy, pz = cz;
      for (let j = 0; j < i / 16; j++) {
        px += rng.nextInt(3) - 1;
        py += Math.trunc(((rng.nextInt(3) - 1) * rng.nextInt(3)) / 2);
        pz += rng.nextInt(3) - 1;
        if (py <= w.minY || py >= w.maxY || !w.isLoadedAt(px, pz) || IS_OPAQUE[w.getBlock(px, py, pz)]) continue outer;
      }
      const here = w.getBlock(px, py, pz);
      if (here === B.WATER && canSurvive(w, px, py, pz, B.SEAGRASS)) w.setBlock(px, py, pz, B.SEAGRASS);
      else if (here === B.SEAGRASS && rng.nextInt(10) === 0) this.growSeagrass(px, py, pz);
    }
    this.fxAt('bonemeal', cx + 0.5, cy + 0.5, cz + 0.5, 30, 'wide');
    return true;
  }

  /**
   * One of the turtle eggs at (x, y, z) breaks underfoot (vanilla
   * TurtleEggBlock.destroyEgg), one time in `chance`.
   */
  trampleEgg(x: number, y: number, z: number, chance: number): void {
    const id = this.world.getBlock(x, y, z), st = B.EGG_STATE[id];
    if (!st || this.rng.nextInt(chance) !== 0) return;
    this.breakFx(x, y, z, id);
    this.sound('entity.turtle.egg_break', x + 0.5, y + 0.2, z + 0.5, 0.7, 0.9 + Math.random() * 0.2);
    this.world.setBlock(x, y, z, st.eggs > 1 ? B.TURTLE_EGGS[st.eggs - 1][st.hatch] : AIR);
  }

  /**
   * Grass and flowers sprout around a bone-mealed grass block (vanilla
   * GrassBlock.performBonemeal): 128 short random walks over grass from the
   * block above; each ends by planting short grass, or a flower 1 time in 8,
   * where there is air; short grass already there may grow tall.
   */
  private spreadGrass(x: number, y: number, z: number): void {
    const w = this.world, rng = this.rng;
    const chunk = w.getChunk(Math.floor(x / 16), Math.floor(z / 16));
    const biome = chunk ? chunk.getBiome(((x % 16) + 16) % 16, ((z % 16) + 16) % 16) : PLAINS;
    const flowers = biome === FLOWER_FOREST
      ? [B.DANDELION, B.POPPY, B.ALLIUM, B.AZURE_BLUET, B.RED_TULIP, B.ORANGE_TULIP, B.WHITE_TULIP, B.PINK_TULIP, B.OXEYE_DAISY, B.CORNFLOWER, B.LILY_OF_THE_VALLEY]
      : biome === PLAINS ? [B.DANDELION, B.POPPY, B.AZURE_BLUET, B.OXEYE_DAISY, B.CORNFLOWER] : [B.DANDELION, B.POPPY];
    outer: for (let i = 0; i < 128; i++) {
      let px = x, py = y + 1, pz = z;
      for (let j = 0; j < i / 16; j++) {
        px += rng.nextInt(3) - 1;
        py += Math.floor(((rng.nextInt(3) - 1) * rng.nextInt(3)) / 2);
        pz += rng.nextInt(3) - 1;
        if (py <= w.minY || py >= w.maxY || !w.isLoadedAt(px, pz)) continue outer;
        if (!B.IS_GRASS[w.getBlock(px, py - 1, pz)] || getBlock(w.getBlock(px, py, pz)).solid) continue outer;
      }
      const here = w.getBlock(px, py, pz);
      if (here === B.SHORT_GRASS && rng.nextInt(10) === 0 && py + 1 < MAX_Y && w.getBlock(px, py + 1, pz) === AIR) {
        w.setBlock(px, py, pz, B.TALL_GRASS);
        w.setBlock(px, py + 1, pz, B.TALL_GRASS_UPPER);
        continue;
      }
      if (here !== AIR) continue;
      const plant = rng.nextInt(8) === 0 ? flowers[rng.nextInt(flowers.length)] : B.SHORT_GRASS;
      if (canSurvive(w, px, py, pz, plant)) w.setBlock(px, py, pz, plant);
    }
  }

  /** Flint and steel: set fire to the cell in front of the clicked face (vanilla FlintAndSteelItem.useOn). */
  ignite(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean {
    const clicked = this.world.getBlock(x, y, z);
    if (clicked === AIR || !getBlock(clicked).selectable) { this.reject(p, 'placeBlock', 'no target'); return false; }
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
    const charge = p.inventory.selectedStack()?.item === 'blockbound:fire_charge';
    const strike = (x: number, y: number, z: number): void => { if (charge) this.sound('item.firecharge.use', x + 0.5, y + 0.5, z + 0.5, 1, 1 + (Math.random() - Math.random()) * 0.2); else this.fx('ignite', x + 0.5, y + 0.5, z + 0.5); };
    const spent = (): true => {
      // Flint and steel wears; a fire charge is gone (vanilla FireChargeItem.useOn).
      if (mortal(p.gameMode)) { if (p.inventory.selectedStack()?.item === 'blockbound:fire_charge') { p.inventory.removeFromSlot(p.inventory.selected, 1); this.markInv(p); } else this.damageHeldItem(p, 1); }
      return true;
    };
    if (clicked === B.TNT && this.mayChange(x, y, z)) {
      if (!this.gamerules.get('tnt_explodes')) { p.send({ t: 'message', text: 'TNT explosions are disabled' }); this.reject(p, 'placeBlock', 'disabled'); return false; }
      strike(x, y, z); this.detonate(x, y, z, p.id); return spent();
    }
    if ((B.CAMPFIRE_STATE[clicked]?.lit === false || /^(candle|candle_cake)$/.test(B.ST_STATE[clicked]?.kind ?? '')) && this.mayChange(x, y, z) && (this.uses.kindle(x, y, z) || this.uses.more.kindle(x, y, z))) { strike(x, y, z); return spent(); }
    const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][face] ?? [0, 1, 0];
    const tx = x + n[0], ty = y + n[1], tz = z + n[2];
    if (ty < this.world.minY || ty >= this.world.maxY || !this.world.isLoadedAt(tx, tz) || this.world.getBlock(tx, ty, tz) !== AIR || !this.mayPlace(tx, ty, tz)) { this.reject(p, 'placeBlock', 'occupied'); return false; }
    const fire = fireStateAt(this.world, tx, ty, tz, 0), portal = this.portals.light(tx, ty, tz);
    if (fire < 0 && !portal) { this.reject(p, 'placeBlock', 'cannot burn here'); return false; }
    if (!portal) this.world.setBlock(tx, ty, tz, fire);
    strike(tx, ty, tz);
    if (portal) this.sound('block.portal.light', tx + 0.5, ty + 0.5, tz + 0.5, 0.8);
    return spent();
  }

  pickBlock(p: ServerPlayer, x: number, y: number, z: number, whole = false): void {
    const id = this.world.getBlock(x, y, z);
    const item = itemForBlock(id);
    if (!item || !this.inReach(p, x, y, z)) return;
    const holds = whole && p.gameMode === 'creative' && (getBlock(id).menu !== 'command' || this.commandBlocks.allowed(p)) ? this.blockEntities.savedAt(x, y, z) : null;
    p.inventory.pick(item.id, p.gameMode === 'creative', holds ? { item: item.id, count: 1, entity: { ...holds } as ItemStack['entity'] } : undefined);
    this.markInv(p);
  }

  /**
   * The player's inventory as it should be saved: the carried stack and any
   * items in an open crafting grid are folded back in.
   */
  savedInventory(p: ServerPlayer): ReturnType<Inventory['snapshot']> {
    const inv = new Inventory();
    inv.load(p.inventory.snapshot());
    const extra: ItemStack[] = [];
    for (const s of p.menu?.loose() ?? []) extra.push(copyStack(s));
    for (const s of extra) {
      const left = inv.addStack(s);
      if (left > 0 && !inv.cursor) inv.cursor = copyStack(s, left);
      else if (left > 0) inv.overflow.push(copyStack(s, left));
    }
    return inv.snapshot();
  }
}

export function blockNameValid(name: string): boolean {
  return !!blockByName(name);
}
