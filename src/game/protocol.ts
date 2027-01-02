import type { Prop } from '../mobs/props';
import type { SoundName } from '../audio/names';
import type { SoundCategory } from '../audio/SoundEngine';
import type { BlockData } from '../world/blockData';
import type { CommandMode } from '../world/redstoneBlocks';
import type { Outfit } from '../net/wire';
import type { Mannequin } from '../mobs/mannequin';
import type { Rich } from '../commands/rich';
import type { Waypoint } from './waypoints';
import type { Page, Signed } from '../inventory/books';
import type { MapView } from './maps';
import type { EffectId } from '../inventory/items';
import type { EnchantId } from '../inventory/enchantments';
import type { FireworkStar } from '../inventory/endItems';
import type { Hand, InventorySnapshot, ItemStack } from '../inventory/Inventory';
import type { EquipSlot, MobType } from '../mobs/defs';

/**
 * Client <-> server message protocol. Singleplayer runs an integrated server
 * in the same thread and passes these objects directly; a multiplayer stage
 * serialises the very same messages over a WebSocket. All messages must stay
 * structured-clone / JSON friendly (no class instances, no functions).
 */
/**
 * A player's game mode. Hardcore is not a mode but a world flag (survival
 * locked at Hard with one life); a hardcore player who dies spectates.
 */
export type GameMode = 'survival' | 'creative' | 'adventure' | 'spectator';
/** In these one can be hurt, gets hungry and uses things up. */
export const mortal = (m: GameMode): boolean => m === 'survival' || m === 'adventure';
/** World difficulty (vanilla): hunger, starvation and, later, mob damage scale with it. */
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['peaceful', 'easy', 'normal', 'hard'];

/**
 * Inventory click addresses: 0-35 are the player's own slots (0-8 hotbar),
 * MENU_SLOT_BASE + i is slot i of the open menu (crafting grid, furnace),
 * and SLOT_OUTSIDE (vanilla's -999) drops the carried stack.
 */
export const MENU_SLOT_BASE = 100;
export const SLOT_OUTSIDE = -999;

export type MenuKind = 'inventory' | 'crafting' | 'furnace' | 'chest' | 'mount' | 'stonecutter' | 'grindstone' | 'merchant' | 'enchanting' | 'anvil' | 'brewing' | 'smithing' | 'loom' | 'cartography' | 'crafter' | 'beacon';

/** One line of a trader's list as its customer sees it: what it costs now, and what it cost at first. */
export interface OfferSnapshot { a: ItemStack; base: number; b: ItemStack | null; gives: ItemStack; soldOut: boolean; /** How often it can still be had. */ left?: number }

/** The menu a player has open, besides their own inventory slots. */
export interface MenuSnapshot {
  id: number;
  kind: MenuKind;
  /**
   * inventory: [result, 4 grid]; crafting: [result, 9 grid];
   * furnace: [input, fuel, output]; chest: its 27 slots, or 54 for a double one;
   * mount: [saddle, body armor], then the 15 slots of its chest if it carries one;
   * stonecutter: [input, result]; grindstone, anvil and merchant: [input, input, result];
   * enchanting: [item, lapis lazuli]; brewing: [three bottles, ingredient, blaze powder];
   * smithing: [template, what to upgrade, material, result]; loom: [banner, dye, pattern, result];
   * crafter: [9 grid, what it makes]; beacon: [what pays].
   */
  slots: (ItemStack | null)[];
  /** Furnace and brewing stand: remaining fuel (0-1) and progress (0-1); and the ticks a brew still takes. */
  burn?: number;
  cook?: number;
  left?: number;
  /** Mounts: which one it is. */
  mob?: number;
  /** What it is called, where its kind does not say (a barrel, a smoker, a villager's trade). */
  title?: string;
  /** A shulker box: no other goes into it. */
  picky?: true;
  /** Stonecutters and looms: what the stone can be cut to or the patterns there are, and which is chosen (-1: none). */
  cuts?: string[];
  picked?: number;
  /** Crafters: a bit for each place that is switched off, and whether a signal reaches it. */
  off?: number;
  on?: boolean;
  /** Beacons: the powers it gives (`level`: the steps of its pyramid). */
  powers?: [primary: string, secondary: string];
  /** Traders: their list, and for villagers their level and how far they are to the next (0-1). */
  offers?: OfferSnapshot[];
  level?: number;
  progress?: number;
  /** Enchanting tables and anvils: the levels the player has. */
  have?: number;
  /** Enchanting tables: the three offers (the level each needs, 0 for none, and the one enchantment it gives away), the shelves that count, and what the runes on them are drawn from. */
  enchants?: { level: number; id?: EnchantId; l?: number }[];
  power?: number;
  runes?: number;
  /** Anvils: what the work costs in levels, and the name written in the field. */
  cost?: number;
  name?: string;
}

export interface StatsSnapshot {
  health: number;
  maxHealth: number;
  food: number;
  saturation: number;
  /** Air supply in ticks (300 = full). */
  air: number;
  maxAir: number;
  onFire: boolean;
  dead: boolean;
  /** Experience: whole levels, and how far to the next (0-1). */
  level: number;
  xp: number;
  /** Active status effects (poison tints the hearts, hunger the food bar). */
  effects: string[];
  /** The same with their levels and the ticks they had left when `effectsVersion` last went up. */
  active?: { id: EffectId; duration: number; amplifier: number }[];
  effectsVersion?: number;
  /** Walking speed from effects (vanilla movement speed: speed +20% and slowness -15% a level); 1 when none. */
  speed?: number;
  /** Yellow absorption health on top (golden apples), when there is any. */
  absorption?: number;
  /** How far powder snow has frozen it through, 0 to 1. */
  cold?: number;
}

/** World effects the server reports to nearby players. */
export type FxKind = 'itemBurn' | 'extinguish' | 'boil' | 'chargeAnchor' | 'smith' | 'setAnchor' | 'ignite' | 'leash' | 'fillWater' | 'fillLava' | 'emptyWater' | 'emptyLava' | 'till' | 'place'
  /** A piece of armor was put on; `id` is its material (vanilla item.armor.equip_*). */
  | 'equip'
  /** A splash potion bursts (`id`: the potion); a puff of smoke `count` tenths of a block wide. */
  | 'splash' | 'puff' | 'splinters'
  /** Bone meal used on a block: green sparkles (`count`; `id` 'wide' spreads them over the 3x3 around it, for grass). */
  | 'bonemeal'
  /** Sparks about a block, `id` their colour: wax put on or scraped off, copper made bright. Grains of the block `id` off a brush. */
  | 'glints' | 'brushed'
  /** Somebody was put out of a match: a ring of sparks where they stood, `id` its colour. */
  | 'koRing'
  /** An evoker's fangs: `id` which way they face, `count` ticks until they come up. */
  | 'fangs'
  /** A burst of wind `count` blocks wide; a mace comes down (`count` 2: hard) and throws up dust. */
  | 'gust' | 'smash'
  /** A spring of sulfur blows, through `count` blocks of water. */
  | 'geyser'
  /** Something was heard: it runs to `id` ("x,y,z") in `count` ticks. A shrieker goes off; a catalyst blooms; sculk spreads. A warden's shout goes `count` blocks along `id`. */
  | 'vibration' | 'shriek' | 'sculkSoul' | 'sculkCharge' | 'boom'
  /** Trial spawners and vaults (`id` 'ominous'): someone was noticed (`count` of them), a mob is sent out, a reward comes up; and an item `id` that hangs in the air and then drops (`count`). */
  | 'trialNotice' | 'trialSpawn' | 'eject' | 'omen'
  /** Bees go in and out of a hive; its honey is cut out or bottled. */
  | 'hiveEnter' | 'hiveExit' | 'shearHive' | 'fillBottle'
  /** A cow was milked. */
  | 'milk'
  /** A sheep was dyed (vanilla item.dye.use); an egg was thrown, and broke (`id`: the item, for crumbs). */
  | 'dye' | 'eggThrow' | 'thrownBreak'
  /** An eye of ender that was thrown breaks. */
  | 'eyeBreaks'
  /** Someone or something is suddenly here, or gone from here. */
  | 'blink'
  /** Something was here a moment ago and is now `id` ("dx,dy,dz") further: motes along the way. */
  | 'leap'
  /** Someone comes through a gateway of the End, and one opens; a dragon that is not there yet can be heard; an eye was the last in a portal's frame. */
  | 'gateway' | 'gatewayOpens' | 'dragonGrowl' | 'portalOpens' | 'breathBursts'
  /** A zombie bangs on a wooden door, and breaks it down (vanilla entity.zombie.attack_wooden_door / break_wooden_door). */
  | 'doorBang' | 'doorBreak'
  /** Player attack sounds (vanilla entity.player.attack.*) and the sword sweep arc. */
  | 'attackStrong' | 'attackWeak' | 'attackCrit' | 'attackSweep' | 'attackKnockback' | 'attackNoDamage' | 'damageIndicator'
  /** An arrow struck a block (vanilla entity.arrow.hit) or a player (entity.arrow.hit_player for the shooter). */
  | 'arrowHit'
  /** A player loosed an arrow (`count` carries the bow's power, 0-1). */
  | 'bowShoot'
  /** A crossbow is drawn back (`count`: how far, 0 to 2 for the start, the middle and the arrow going in), and shoots. */
  | 'crossbowLoad' | 'crossbowShoot' | 'anvilLand' | 'anvilBreak' | 'anvilUse' | 'enchant' | 'grind' | 'brew'
  /** A shield took a hit; an axe knocked one aside, or one wore out. */
  | 'shieldBlock' | 'shieldBreak'
  /** A door opened or closed, a zombie pounded on one, or broke it down. */
  | 'clickOn' | 'clickOff' | 'doorOpen' | 'doorClose' | 'doorBang' | 'doorBreak'
  /** Sweet berries picked from a bush (vanilla block.sweet_berry_bush.pick_berries). */
  | 'pickBerries'
  /** Five more levels reached (`count`: the level). */
  | 'levelUp'
  /** An axe strips a log; shears carve a pumpkin; a compass is set by a lodestone. */
  /** Spears: a jab, one that hit, the lunge after it, and lowered long enough to be carried into someone. `count` 1: a wooden one. */
  | 'spearJab' | 'spearHit' | 'spearLunge' | 'spearReady'
  /** Soul Speed at work: `power` is the way they run. */
  | 'soulStep'
  | 'cast' | 'reel' | 'bobberSplash' | 'fishTrail' | 'fishBites' | 'fishRipple'
  | 'loom' | 'chart' | 'ghastling' | 'strip' | 'carve' | 'lodestone'
  /** Something is put on a shelf, taken off it, or changes places with what was there. */
  | 'shelfPut' | 'shelfTake' | 'shelfSwap'
  /** Food goes over a campfire; one is put out. */
  | 'campfireAdd' | 'campfireOut'
  /** Ink on a sign, wax on one, and one that is waxed already. */
  | 'signGlow' | 'signWax' | 'signWaxed'
  /** A redstone torch burns out; a note block plays (`count`: the note, 0 to 24); a dispenser puffs smoke (`count`: which way, 0 to 5: down, up, north, south, west, east). */
  | 'fizz' | 'note' | 'dispensed'
  /** Drips of honey off someone who slides down it. */
  | 'honeySlide';

export type DamageCause = 'fall' | 'lava' | 'lightning' | 'inFire' | 'onFire' | 'drown' | 'inWall' | 'cactus' | 'starve' | 'outOfWorld' | 'mob' | 'arrow' | 'trident' | 'magic' | 'generic' | 'cramming' | 'thorns' | 'explosion' | 'fallingAnvil' | 'wither'
  /** Stood on magma; a bed or an anchor used in the wrong dimension. */
  | 'hotFloor' | 'badRespawn' | 'campfire' | 'sulfurCubeHot'
  /** What a warden shouts. */
  | 'sonicBoom'
  /** Flew into a wall on elytra; a firework went off beside them. */
  | 'flyIntoWall' | 'fireworks'
  /** A spike came down on them; they came down on one. */
  | 'fallingStalactite' | 'stalagmite' | 'freeze'
  /** A ghast's or a blaze's fireball. */
  | 'fireball' | 'witherSkull'
  | 'sweetBerryBush'
  /** A snowball: no damage, only the push. */
  | 'thrown'
  /** Hit by another player. */
  | 'player'
  /** The /kill command: past everything. */
  | 'genericKill';

export interface BossBar { name: string; health: number;
  /** Its colour (pink unless said), and whether the sky darkens while it is there. */
  colour?: 'purple'; dark?: true }
export interface EntityState {
  id: number;
  /** A dropped item, a falling sand/gravel block (`stack` holds the block's item), an arrow, or an experience orb (`stack.count` is its worth). */
  kind: 'item' | 'fallingBlock' | 'arrow' | 'thrown' | 'xp' | 'cloud' | 'bobber';
  /** Whose bobber it is (a player's id), and whether the rod is in their offhand. */
  owner?: string; off?: true;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  stack: ItemStack;
  /** Items: ticks until it can be picked up. */
  wait?: number;
  /** Seconds-based seed for the bob/spin animation so clients agree. */
  bob: number;
  /** Arrows: facing (radians, yaw 0 faces -Z) and whether it is stuck in a block. */
  yaw?: number;
  pitch?: number;
  inGround?: boolean;
  /** Tipped arrows: the swirl colour of their effect (0xRRGGBB). */
  /** Arrows: alight. */
  burning?: boolean;
  /** Tridents: on the way back to their owner, tail first. */
  back?: true;
  colour?: number;
  /** Clouds of lingering potions: how wide they are now, and the ticks before they spread out. */
  radius?: number;
  waits?: number;
  /** A dragon's breath: how much wider it is each tick. */
  grows?: number;
  /** Of what a creeper left behind: how much it shrinks each tick. */
  shrinks?: number;
  /** TNT that is lit (a falling block): ticks left when this was sent. */
  fuse?: number;
}

/** A mob as clients first learn of it (vanilla ClientboundAddEntityPacket plus its data). */
export interface MobState {
  id: number;
  mob: MobType;
  x: number;
  y: number;
  z: number;
  /** Body yaw, head yaw and head pitch in radians (yaw 0 faces -Z, like the player). */
  yaw: number;
  headYaw: number;
  pitch: number;
  health: number;
  /** MOB_* flags (mobs/defs.ts): on fire, sheared, aggressive, climbing. */
  flags: number;
  /** Ticks into its death (it falls over over 20 ticks), 0 while alive. */
  deathTime: number;
  /** Sheep: wool colour, an index into SHEEP_WOOL_COLOURS. */
  colour?: number;
  extra?: MobExtra;
}

/** What a mob wears and holds, what it rides and its effect swirls. */
export interface MobExtra {
  /** Mannequins: whose clothes they wear, how they stand and what is written under their name. */
  man?: Mannequin;
  /** Item ids by equipment slot (mainhand, head, chest, legs, feet). */
  equip?: Partial<Record<EquipSlot, string>>;
  /** Which of it shimmers with enchantments, by the bits of PlayerLook.glint. */
  glint?: number;
  /** The trims on its armor, as "pattern:material". */
  trims?: Partial<Record<EquipSlot, string>>;
  /** What of it was dyed, in which colour; `body`: a mount's armor. */
  dyes?: Partial<Record<EquipSlot | 'body', number>>;
  /** Holds things in its left hand. */
  lefty?: true;
  /** Outlined, and seen through walls. */
  glowing?: true;
  /** The mob it rides. */
  vehicle?: number;
  /** Swirl particle colour (0xRRGGBB) of its status effects. */
  effectColour?: number;
  /** Tamed animals: the owner's player id and the collar colour (index into SHEEP_WOOL_COLOURS). */
  owner?: string;
  collar?: number;
  /** Coat or kind (a wolf's coat). */
  variant?: string;
  /** How cracked its wolf armor is (1-3). */
  armorCrack?: number;
  /** Goats: the horns it has (1 left, 2 right). */
  horns?: number;
  /** Health and max health of tameable animals (a wolf's tail shows its health). */
  health?: number;
  maxHealth?: number;
  /** Mounts: the players on its back, whether it wears a saddle and carries a chest, and what it wears on its body. */
  riders?: string[];
  saddle?: boolean;
  chest?: boolean;
  body?: string;
  /** Piglins: what they hold up to look at; endermen: the block they carry. */
  offhand?: string;
  /** Pufferfish: how blown up it is (1 or 2). */
  puff?: number;
  /** Turtles: carrying eggs (1) or digging a nest for them (2); axolotls: playing dead (1); bees: covered in pollen (1), without a sting (2). */
  stage?: number;
  /** The other end of its lead (a player's id, `knot:x,y,z` or `mob:<id>`), and the name it was given. */
  leash?: string;
  name?: string;
  /** Shulkers: the side they hold on by, and how far they are open (hundredths). */
  face?: number;
  /** (Withers: the ticks until they are whole.) */
  peek?: number;
  /** Withers: whom the two smaller heads look at (a player's id or `mob:<id>`, or nobody). */
  heads?: [string, string];
  /** Guardians: whom their beam is on (a player's id or `mob:<id>`); dragons: the crystal that heals them; crystals: where theirs goes (`at:x,y,z`). */
  beam?: string;
  /** Camels: ticks until the next dash. */
  dashWait?: number;
  /** Rowing boats: the left oar moves (1), the right one (2). */
  oars?: number;
  /** Minecarts: the furnace burns, or the fuse (this many ticks were left of it). */
  lit?: number;
  /** What hangs, stands or shows something (mobs/props.ts). */
  prop?: Prop;
}

/** One-off things a mob does that clients show (vanilla entity events). */
export type MobEvent = 'shoot' | 'hurt' | 'death' | 'attack' | 'ambient' | 'eatGrass' | 'shear' | 'egg' | 'crit' | 'sweep'
  /** It came out of a spawner in a cloud. */
  | 'poof'
  /** Animals: fell in love or had young (a burst of hearts), a heart while in love, a baby fed (green sparkles). */
  | 'love' | 'heart' | 'grow'
  /** A worn or held item wore out (vanilla entity.item.break and item crumbs). */
  | 'itemBreak'
  /** A phantom comes down at someone. */
  | 'swoop'
  /** A frog's tongue shoots out. */
  | 'tongue'
  /** A squid's arms close, and it lets out ink. */
  | 'pulse' | 'ink'
  /** A llama spat, or a blaze. */
  | 'spit'
  /** One of the wildlife begins its special attack. */
  | 'special'
  /** A whale's breath at the surface, and its fall back into the sea after a leap. */
  | 'spout' | 'breach'
  /** A ghast is about to shoot; an enderman is somewhere else all at once. */
  | 'warn' | 'blink'
  /** A zombie turned into a drowned, or a husk into a zombie (vanilla level events 1040 and 1041). */
  | 'converted'
  /** Taming: it took to the player (hearts) or did not (smoke) (vanilla entity events 7 and 6). */
  | 'tamed' | 'tameFail'
  /** A rabbit leaps (vanilla entity event 1). */
  | 'hop'
  /** A pet or a mount ate from someone's hand. */
  | 'fed'
  /** A fox chews what it carries (vanilla entity event 45). */
  | 'eatItem'
  /** A wet wolf shakes itself dry (vanilla entity event 8). */
  | 'shake'
  /** A panda somersaults, starts a sneeze, or sulks for want of bamboo. */
  | 'roll' | 'sneeze' | 'sulk'
  /** A frog croaks for 3 seconds. */
  | 'croak'
  /** Villagers: pleased (green sparks), put out (storm clouds), at their work, will not trade; a cure begins. */
  | 'happy' | 'angry' | 'work' | 'no' | 'cure'
  /** A totem of undying went off in its hand. */
  | 'totem';

/** PLAYER_* flags of another player's pose, as others see it. */
export const PLAYER_SNEAKING = 1, PLAYER_SPRINTING = 2, PLAYER_ON_FIRE = 4, PLAYER_ON_GROUND = 8, PLAYER_USING = 16, PLAYER_USING_OFF = 32, PLAYER_DEAD = 64, PLAYER_GLIDING = 128, PLAYER_PRONE = 256, PLAYER_SLEEPING = 512, PLAYER_SPINNING = 1024;

/** What another player wears and holds: item ids, empty where there is nothing. */
export interface PlayerLook { main: string; off: string; /** Lying in a bed: the way from its foot to its head, as a yaw. */ bed?: number; /** Their main hand is the left one. */ lefty?: true; /** Parts of the outer layer of their skin that they do not show, a bit each. */ bare?: number; armor: [string, string, string, string]; /** Their trims, as "pattern:material". */ trims?: string[]; /** What their leather is dyed, -1 where it is not. */ dyes?: number[]; /** Outlined, and seen through walls. */ glowing?: true; /** Swirl colour of their status effects. */ effectColour?: number; /** Only what they wear and hold can be seen. */ invisible?: true; /** Which hands hold a crossbow with an arrow in it. */ loaded?: 'main' | 'off' | 'both'; /** What is in it is a firework rocket. */ rocket?: true; /** Which hand's fishing rod is out. */ cast?: 'main' | 'off'; /** Ticks their crossbow takes to load, when Quick Charge makes it fewer. */ load?: number; /** What shimmers with enchantments: main hand 1, offhand 2, helmet 4 to boots 32. */ glint?: number }

/** Another player as clients first learn of them. */
export interface PlayerState {
  /** Entity id: what attacks name. */
  id: number;
  playerId: string;
  name: string;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  flags: number;
  look: PlayerLook;
  /** Online: which of their own ticks this is. */
  k?: number;
  /** Whose clothes they wear. */
  skin?: 'rival';
  outfit?: Outfit;
}

/** One-off things other players are seen doing. */
export type PlayerEvent = 'swing' | 'swingOff' | 'hurt' | 'crit' | 'death' | 'respawn' | /** A totem of undying went off. */ 'totem';

export type ClientMessage =
  | { t: 'move'; x: number; y: number; z: number; yaw: number; pitch: number; onGround: boolean; flying: boolean; sprinting?: boolean; sneaking?: boolean; /** On open wings. */ gliding?: boolean; /** Stretched out in the water. */ swimming?: boolean; /** Spinning along behind a trident with Riptide. */ spinning?: boolean; jumped?: boolean; tp?: number; /** From afar: the server's tick they see everything as it was in. */ seen?: number; /** Their own tick. */ k?: number; /** The tick of the server the walls that glide about them are in. */ w?: number; /** The player they aim nearest to, and the tick of that one's own they see. */ who?: [id: number, k: number] }
  /**
   * Sent each tick instead of 'move' while riding: the rider's keys (forward
   * and strafe -1..1, sneak gets off) and view, and the strength of a jump
   * just let go (0-100, vanilla START_RIDING_JUMP).
   */
  | { t: 'ride'; seen?: number; k?: number; who?: [id: number, k: number]; /** From afar: counts these. */ n?: number; forward: number; strafe: number; sneak: boolean; sprint?: boolean; yaw: number; pitch: number; leap?: number; /** The jump key is down. */ jump?: boolean; /** And the one that takes a submarine down. */ down?: boolean; /** Where they stand, getting off. */ at?: { x: number; y: number; z: number } }
  | { t: 'selectSlot'; slot: number }
  /** Which hand is the main one. */
  | { t: 'mainHand'; left: boolean }
  /** Which parts of the outer layer of one's skin are not shown. */
  | { t: 'skinParts'; hide: number }
  | { t: 'startBreak'; x: number; y: number; z: number }
  | { t: 'abortBreak' }
  | { t: 'breakBlock'; x: number; y: number; z: number }
  /** Use the held item on a block: opens crafting tables and furnaces, otherwise places. */
  | { t: 'placeBlock'; x: number; y: number; z: number; face: number; /** How far up the block it was clicked, 0 to 1: which half a slab or a flight of stairs goes in. */ height?: number; /** How far from the left of that face, seen from the front: which place on a shelf. */ across?: number; hand?: Hand }
  /** What was written on the sign the server asked for. */
  | { t: 'signText'; x: number; y: number; z: number; lines: string[] }
  /** Pages written in the book in that slot, from the `at`th on, and how many it has now. */
  | { t: 'bookPages'; slot: number; at: number; pages: string[]; total: number }
  | { t: 'signBook'; slot: number; title: string }
  /** At a lectern: turn to a page for everybody who reads there, take the book, or read no more. */
  | { t: 'lectern'; do: 'page' | 'take' | 'close'; page?: number }
  /** What the command block at a place (or in the cart with this id) is to do from now on. */
  | { t: 'setCommand'; cart?: number; x: number; y: number; z: number; command: string; track: boolean; mode?: CommandMode; conditional?: boolean; auto?: boolean; wait?: number }
  /** Keep a place, or change one that is kept (`id`). */
  | { t: 'setWaypoint'; id?: number; name: string; x: number; y: number; z: number; dimension: string; colour: number; /** For everybody of the world. */ shared?: boolean }
  | { t: 'waypoint'; do: 'remove' | 'show' | 'hide' | 'go'; id: number }
  /** From afar: they look at this chest, and may open it in a moment. */
  | { t: 'peek'; x: number; y: number; z: number }
  /** `whole`: with what the block holds (Ctrl). */
  | { t: 'pickBlock'; x: number; y: number; z: number; whole?: boolean }
  | { t: 'pickEntity'; id: number }
  | { t: 'inventoryClick'; slot: number; button: 0 | 1; shift: boolean }
  /** A key pressed over a slot: its stack changes places with a hotbar slot (0-8) or the offhand (40), or one or all of it is dropped. */
  | { t: 'inventoryKey'; slot: number; to: number | 'one' | 'all' }
  /** One of the things in the bundle in that slot is pointed at, to come out next; -1: none. */
  | { t: 'bundlePick'; slot: number; index: number }
  /** Choose a line in the open menu: a cut at the stonecutter, a trade (vanilla ContainerButtonClick and SelectTrade). */
  | { t: 'menuButton'; index: number }
  /** The recipe book: lay this recipe out in the grid, once more or as often as it goes. */
  | { t: 'placeRecipe'; id: string; most: boolean }
  /** Close the inventory or the open menu. */
  | { t: 'closeInventory' }
  /** Open the player's own inventory (with its 2x2 crafting grid). */
  | { t: 'openInventory' }
  | { t: 'creativeSetSlot'; slot: number; stack: ItemStack | null }
  | { t: 'creativeSetCursor'; stack: ItemStack | null }
  /** Drop one (or the whole stack) of the selected hotbar item (Q / Ctrl+Q). */
  | { t: 'drop'; all: boolean }
  /** Start using the held item (eating); held until 'stopUse'. */
  | { t: 'startUse'; hand?: Hand }
  /** Swap what the hands hold (vanilla F). */
  | { t: 'swapHands' }
  /** Use the held item where the player looks (buckets); the server traces its own ray along yaw/pitch. */
  | { t: 'useItem'; yaw: number; pitch: number; hand?: Hand }
  /** Write a name on the held name tags (empty: wipe it off). */
  | { t: 'anvilName'; name: string }
  /** `ticks`: how long it was in use by the player's own count (those far from the server). */
  | { t: 'stopUse'; ticks?: number }
  | { t: 'respawn' }
  /** Get out of bed (the "Leave Bed" button). */
  | { t: 'leaveBed' }
  /** Punch out the fire at (x, y, z) (clicking the face of the block it burns on). */
  | { t: 'extinguish'; x: number; y: number; z: number }
  /** Attack the entity `id` (vanilla ServerboundInteractPacket ATTACK); the server checks reach. */
  | { t: 'attack'; id: number }
  /** A spectator: out of somebody's eyes again, who there is to go to, and there. */
  /** The credits have been read, or skipped. */
  | { t: 'creditsRead' }
  | { t: 'spectate'; do: 'stop' | 'list' | 'go'; id?: string }
  /** A jab with a spear along the look. */
  | { t: 'stab' }
  /** Use the held item on the entity `id` (shears on a sheep). */
  /** `h`: how far above its foot it was touched. */
  | { t: 'interact'; id: number; h?: number }
  /** The arm swung at nothing (vanilla ServerboundSwingPacket after a miss). */
  | { t: 'swing' }
  /** Change the world difficulty (operators only; refused when locked). */
  | { t: 'setDifficulty'; difficulty: Difficulty }
  /** A command, with its slash; and one being written: what could come next? */
  | { t: 'command'; text: string }
  | { t: 'suggest'; id: number; text: string };

export type ServerMessage =
  /** `n`, here and in `menu`: online, how many of the player's own actions are in it (see net/wire.ts COUNTED). */
  | { t: 'inventory'; inventory: InventorySnapshot; n?: number }
  /** The open menu (null when closed by the server, e.g. its block was broken). */
  | { t: 'menu'; menu: MenuSnapshot | null; n?: number }
  | { t: 'blockChange'; x: number; y: number; z: number; id: string }
  /** The portal someone stands in does nothing until they have been out of it. */
  | { t: 'portalRest' }
  | { t: 'weather'; raining: boolean; thundering: boolean }
  | { t: 'actionRejected'; action: ClientMessage['t']; reason: string }
  /** `own`: it came of the player's own message of that number (those far from the server). */
  | { t: 'entityAdd'; entity: EntityState; own?: number }
  /** Positions of tracked entities that moved this tick: [id, x, y, z, ...]. */
  | { t: 'entityMoves'; data: number[] }
  | { t: 'entityRemove'; ids: number[] }
  /** An item entity was picked up by a player (clients animate it flying to them). */
  | { t: 'itemPickup'; id: number; playerId: string; count: number; /** A mob took it rather than a player. */ mobId?: number }
  /** A mob is breaking a block (a zombie at a door): crack stage 0-9, or -1 when it stops (vanilla destroyBlockProgress). */
  | { t: 'blockCrack'; id: number; x: number; y: number; z: number; stage: number }
  | { t: 'stats'; stats: StatsSnapshot; n?: number }
  /** You were hurt; `dir` is the world angle (degrees, atan2(dz, dx)) towards the attacker, for the camera tilt (vanilla hurtDir). */
  /** A rocket pushes them on for this many ticks from when they lit it. */
  | { t: 'boost'; ticks: number }
  /** A firework goes off (vanilla FireworkRocketEntity.explode). */
  | { t: 'firework'; x: number; y: number; z: number; vx: number; vy: number; vz: number; stars: FireworkStar[] }
  | { t: 'hurt'; amount: number; cause: DamageCause; dir?: number }
  /** You were knocked back: your motion from now on (vanilla ClientboundSetEntityMotionPacket). */
  | { t: 'knockback'; vx: number; vy: number; vz: number; /** On top of the motion there is (an explosion). */ add?: true; /** Only the falling stops: a mace has struck home. */ halt?: true; /** By a charge of wind they threw themselves: their page has felt it already (see net/shadow.ts). */ own?: true; /** Riptide: off the ground with them, and spinning. */ spin?: true }
  /** Something blew up, and took blocks with it (`broke`) or not. */
  | { t: 'explosion'; x: number; y: number; z: number; power: number; broke?: true }
  /** An item cannot be used for this many ticks (a shield an axe knocked aside); 0 ends it. */
  /** Matches: stand still (or move again); and everything about you starts afresh. */
  | { t: 'hold'; on: boolean }
  | { t: 'renewed' }
  | { t: 'cooldown'; item: string; ticks: number }
  | { t: 'playerAdd'; player: PlayerState }
  | { t: 'playerRemove'; id: number }
  /** Other players that moved or turned: [id, x, y, z, yaw, pitch, ...]. */
  | { t: 'playerMoves'; data: number[] }
  | { t: 'playerData'; id: number; flags: number; look?: PlayerLook }
  | { t: 'playerEvent'; id: number; event: PlayerEvent }
  | { t: 'mobAdd'; mob: MobState; own?: number }
  /** Tracked mobs that moved or turned this tick: [id, x, y, z, yaw, headYaw, pitch, ...]. */
  | { t: 'mobMoves'; data: number[] }
  /** A mob's flags changed (fire, sheared, aggression), or its equipment, riding or effects (`extra`, sent whole). */
  | { t: 'mobData'; id: number; flags: number; extra?: MobExtra | null; colour?: number }
  | { t: 'mobEvent'; id: number; event: MobEvent }
  /** Something to be heard at a place (vanilla ClientboundSoundPacket). */
  | { t: 'sound'; name: SoundName; x: number; y: number; z: number; volume?: number; pitch?: number; /** Of another kind than such sounds are (`/playsound`). */ category?: SoundCategory }
  /** Somebody else looks into the chest or barrel you look into, or no longer does: as long as they do its lid moves for neither. */
  /** Online, instead of 'playerMoves': a step of another player's, as soon as it is known, and which of their own ticks it was. */
  | { t: 'playerStep'; k: number; data: number[] }
  /** What is in the block they asked about (`peek`). */
  | { t: 'peeked'; x: number; y: number; z: number; menu: MenuSnapshot }
  | { t: 'lid'; x: number; y: number; z: number; shared: boolean }
  /** You died; `score` is the experience gathered in this life. */
  | { t: 'death'; message: string; score?: number }
  /** Server moved the player (respawn); the client snaps its physics there. */
  /** `keeps`: one's motion goes on (an ender pearl's). */
  | { t: 'teleport'; x: number; y: number; z: number; yaw?: number; pitch?: number; tp: number; keeps?: true }
  /** On the way to another dimension, somewhere near this spot: nothing of the one before counts any more. A `teleport` says when and where the player is there. */
  | { t: 'dimension'; id: string; x: number; y: number; z: number }
  /** You now ride the mob `id` in seat `seat`, looking its way; or nothing (null; a teleport puts you beside it). */
  | { t: 'mount'; id: number | null; seat?: number; yaw?: number; pitch?: number }
  /** Steering from afar: how the mount stood after the `n`th tick of our keys (see mobs/reins.ts); without `s` it goes where it likes. */
  | { t: 'rode'; id: number; n: number; s?: number[] }
  /** Eating finished (or was cancelled when `done` is false). */
  | { t: 'useFinished'; done: boolean; n?: number }
  | { t: 'toolBroke'; item: string }
  | { t: 'difficulty'; difficulty: Difficulty; locked: boolean }
  /** The player's game mode changed (a hardcore player who died now spectates). */
  | { t: 'gameMode'; mode: GameMode }
  /** A block was destroyed at (x,y,z) (vanilla level event 2001): clients burst its particles. */
  | { t: 'blockBreakFx'; x: number; y: number; z: number; id: string }
  /** What turns inside a spawner, and the ticks until more of it comes out. */
  /** What a sign, shelf, campfire, banner or jukebox near the player keeps (`played`: ticks a disc has been going). */
  | { t: 'blockData'; x: number; y: number; z: number; data: BlockData; played?: number }
  /** Write on this sign: what is on that side of it now, and which block it is. */
  | { t: 'editSign'; x: number; y: number; z: number; front: boolean; lines: string[]; block: string }
  /** Something to read: a signed book in the hand, or whatever lies on a lectern (`at`; `take`: they may take it). */
  | { t: 'openBook'; pages: readonly Page[]; signed?: Signed; at?: { x: number; y: number; z: number }; page?: number; take?: boolean }
  /** The book in this slot, to be written in. */
  | { t: 'editBook'; slot: number; pages: string[] }
  /** Somebody turned a page on the lectern they read at; or there is nothing to read there any more. */
  | { t: 'bookPage'; page: number }
  | { t: 'closeBook' }
  /** What a command block, or a cart with one, is told to do: to be looked at and changed. */
  | { t: 'commandBlock'; cart?: number; x: number; y: number; z: number; command: string; track: boolean; out?: Rich; name?: string; mode?: CommandMode; conditional?: boolean; auto?: boolean; wait?: number }
  | { t: 'spawner'; x: number; y: number; z: number; mob: MobType; delay: number }
  /** World clock (sent on join and every second; clients advance it between). */
  | { t: 'time'; dayTime: number; gameTime: number; /** It stands still (the rule advance_time). */ held?: true; /** On join: where compasses point, x and z. */ spawn?: [number, number] }
  /** A lightning bolt strikes at (x, y, z); `seed` shapes the bolt. */
  | { t: 'lightning'; x: number; y: number; z: number; seed: number }
  /** A world effect at a position (particles now, sounds later). */
  /** Blocks a piston has set going, five numbers each (world/moving.ts, packMoving). */
  | { t: 'moving'; d: number[] }
  | { t: 'fx'; kind: FxKind; x: number; y: number; z: number; id?: string; count?: number }
  /** You lie in the bed whose head is at (x, y, z), facing from foot to head. */
  | { t: 'sleep'; x: number; y: number; z: number; facing: 'north' | 'south' | 'east' | 'west' }
  /** In which structure of the land you are now, for how the air sounds there; null: in none. */
  | { t: 'place'; name: string | null }
  /** The biome of the caves somebody is in now; 0: that of the land above. */
  | { t: 'cave'; biome: number }
  /** The bar over the fight: who it is and how much of them is left (0 to 1); null: no fight here. */
  /** The bar of a boss; `id` tells them apart when there are more (none: the dragon's). */
  | { t: 'boss'; bar: BossBar | null; id?: string }
  /** An elder guardian's face, and its curse. */
  | { t: 'curse' }
  /** You got out of bed; `slept` when the night was skipped. */
  | { t: 'wake'; slept: boolean }
  /** A short status line for the player (vanilla overlay / system messages). */
  | { t: 'message'; text: string }
  /** A line for the chat: what a command answers, or something said. */
  | { t: 'line'; text: Rich; tone?: 'bad' | 'quiet' }
  /** What could come next in command number `id`, from its `from`th letter on: each with a tip, perhaps; what is expected there; where each of its pieces begins and ends, and what it is (commands/Commands.ts, colouring); and what is wrong with it, and where. */
  | { t: 'suggestions'; id: number; from: number; list: string[][]; usage: string[]; parts: number[]; error?: string; at?: number }
  /** The list at the side of the screen, or none. */
  | { t: 'sidebar'; view: { title: Rich; rows: [string, number][] } | null }
  /** Big words in the middle of the screen, smaller ones under them, or a line above the hotbar; how long they come, stay and go; or away with them. */
  | { t: 'title'; part: 'title' | 'subtitle' | 'actionbar'; text: Rich }
  | { t: 'title'; part: 'times'; times: [number, number, number] }
  | { t: 'title'; part: 'clear' | 'reset' }
  /** Silence: everything, or one sound, or all of one kind. */
  | { t: 'stopSound'; name?: string; source?: string }
  | { t: 'particle'; kind: string; x: number; y: number; z: number; dx: number; dy: number; dz: number; speed: number; count: number; block?: string; colour?: string; scale?: number }
  /** How much one may do here (0 to 4; see commands/Commands.ts), and whether there are command blocks. */
  | { t: 'rank'; level: number; blocks: boolean }
  /** All the waypoints this player has, and whether they may go to one at once. */
  | { t: 'waypoints'; list: Waypoint[]; go: boolean }
  /** A map as this player is to see it; `patch`: the part of its picture that is new. */
  | ({ t: 'map' } & MapView)
  /** A spectator sees through the eyes of this one (null: their own). */
  | { t: 'camera'; id: number | null }
  /** Home from the End for the first time. */
  | { t: 'credits' }
  | { t: 'spectators'; players: { id: string; name: string }[] }
  /** A game rule clients go by. */
  | { t: 'gamerule'; name: 'immediate_respawn' | 'reduced_debug_info'; value: boolean };
