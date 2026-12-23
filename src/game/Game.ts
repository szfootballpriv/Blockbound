import { Bobbers } from '../engine/Bobbers';
import { discOf } from '../inventory/discs';
import { setLiveView, tickLive } from '../engine/liveLooks';
import { liveIcons } from '../ui/icons';
import { enchantLevel, loadTicks } from '../inventory/enchantments';
import * as THREE from 'three';
import { World } from '../world/World';
import { ChunkManager } from '../world/ChunkManager';
import { touchedPortal } from '../world/portalShape';
import { dimensionType, type DimensionType } from '../world/dimensions';
import { Dimensions, otherServers, type Realm } from '../server/Dimensions';
import type { WorkerPool } from '../world/WorkerPool';
import type { RemoteLink } from '../net/RemoteLink';
import { ChunkRenderer } from '../engine/ChunkRenderer';
import type { Environment, Renderer } from '../engine/Renderer';
import { Precipitation } from '../engine/Precipitation';
import { Clouds } from '../engine/Clouds';
import { GameServer, createServerPlayer, type ServerPlayer } from '../server/GameServer';
import { PlayerStats } from '../server/PlayerStats';
import { Inventory, type InventorySnapshot } from '../inventory/Inventory';
import { among, backOf, JUMP_VELOCITY, EYE_HEIGHT, PLAYER_WIDTH, RIDER_SINK, poseHeight, TICK_SECONDS, createPhysicsState, eyeHeight, isInWater, fluidSurface, tickPhysics, type Box, type PhysicsState } from '../player/physics';
import { ItemEntities } from '../engine/ItemEntities';
import { XpOrbs } from '../engine/XpOrbs';
import { EnchantBooks } from '../engine/EnchantBooks';
import { MobRenderer } from '../engine/mobs/MobRenderer';
import { ArrowRenderer } from '../engine/mobs/ArrowRenderer';
import { MOBS, type MobType } from '../mobs/defs';
import { effectColour } from '../mobs/effects';
import { glints } from '../ui/itemText';
import { ActiveEffects } from './activeEffects';
import { PotionClouds } from '../engine/PotionClouds';
import { potionColour } from '../mobs/effects';
import type { PotionId } from '../inventory/potions';
import { Particles } from '../engine/Particles';
import { AmbientFx } from '../engine/AmbientFx';
import { BlockDecor } from '../engine/BlockDecor';
import { Lightning } from '../engine/Lightning';
import { DAY_LENGTH, moonPhase, skyBrightness, timeOfDay } from '../world/daytime';
import { HAND_FOV, HeldItem, drawnLook, viewBob } from '../engine/HeldItem';
import { InteractionController } from '../interaction/InteractionController';
import type { InputState } from '../input/InputState';
import { chunkStorageId, type WorldMeta, type WorldStorage } from '../save/WorldStorage';
import { PlayerRenderer } from '../engine/player/PlayerRenderer';
import type { ClientMessage, DamageCause, Difficulty, GameMode, MenuSnapshot, MobEvent, PlayerEvent, ServerMessage, StatsSnapshot } from './protocol';
import type { Settings } from './settings';
import { CHUNK_SIZE, WORLD_HEIGHT } from '../world/constants';
import * as B from '../world/blocks';
import { IS_SHAPED, boundsOf, shapeAt } from '../world/shapes';
import { BIRCH_FOLIAGE, SPRUCE_FOLIAGE, biomeById, isColdAt } from '../world/biomes';
import { createGenerator } from '../world/gen/TerrainGenerator';
import { getItem } from '../inventory/items';
import type { PlayOptions, SoundEngine } from '../audio/SoundEngine';
import type { Animal, Monster, SoundName } from '../audio/synth';
import { soundTypeOf } from '../audio/materials';

export type GameState = 'loading' | 'playing' | 'paused' | 'inventory' | 'dead' | 'sleeping' | 'closed';

export interface GameHooks {
  onInventory(snap: InventorySnapshot): void;
  onFlyingChanged(flying: boolean): void;
  toast(msg: string): void;
  /** Health, food, air or fire changed. */
  onStats(stats: StatsSnapshot): void;
  /** The player took damage (HUD flash). */
  onHurt(amount: number, cause: DamageCause): void;
  /** The open menu changed; null means the server closed it. */
  onMenu(menu: MenuSnapshot | null): void;
  onDeath(message: string, score: number): void;
  onRespawn(): void;
  /** The player lay down in a bed (true) or got up (false). */
  onSleep(sleeping: boolean): void;
  /** The server hands over the pen for a sign. */
  onEditSign(at: { x: number; y: number; z: number; block: string; lines: string[] }): void;
  /** Attack strength 0-1 for the crosshair indicator (every frame). */
  onAttackStrength?(f: number, ready: boolean): void;
  /** On the way to a dimension, or there (null). */
  onTravel?(to: DimensionType | null): void;
  /** The local player's game mode changed (spectating after a hardcore death). */
  onGameMode?(mode: GameMode): void;
}

const DEG = Math.PI / 180;
const AUTOSAVE_MS = 30_000;

/** Animals with voices, and their sound volume (vanilla getSoundVolume: cows are quieter). */
const ANIMAL_SOUNDS: Record<MobType, number> = { phantom: 1, endermite: 1, happy_ghast: 1, ghast: 5, blaze: 1, wither_skeleton: 1, magma_cube: 1, zombified_piglin: 1, piglin: 1, piglin_brute: 1, hoglin: 1, zoglin: 1, strider: 1, enderman: 1, villager: 1, zombie_villager: 1, wandering_trader: 1, slime: 1, silverfish: 1, bogged: 1, witch: 1, pig: 1, cow: 0.4, sheep: 1, chicken: 1, zombie: 1, skeleton: 1, spider: 1, husk: 1, drowned: 1, stray: 1, cave_spider: 1, horse: 0.8, donkey: 0.8, mule: 0.8, skeleton_horse: 0.8, llama: 0.8, trader_llama: 0.8, camel: 1, cod: 0.4, salmon: 0.4, tropical_fish: 0.4, pufferfish: 0.4, squid: 0.4, glow_squid: 0.4, dolphin: 1, turtle: 1, axolotl: 1, bee: 1, wolf: 1, rabbit: 1, fox: 1, cat: 1, ocelot: 1, parrot: 1, goat: 1, polar_bear: 1, armadillo: 1, panda: 1, frog: 1, tadpole: 1, bat: 0.1 };
/**
 * Which voice a mob uses and at what pitch: variants share their family's
 * voice, set apart by pitch (vanilla's cave spider uses the spider's sounds
 * outright); the drowned has its own gurgling voice.
 */
const VOICES: Record<MobType, { voice: Animal | Monster | null; pitch: number; step: Animal | Monster }> = {
  happy_ghast: { voice: null, pitch: 1, step: 'pig' }, phantom: { voice: null, pitch: 1, step: 'chicken' }, endermite: { voice: null, pitch: 1.8, step: 'spider' },
  pig: { voice: 'pig', pitch: 1, step: 'pig' }, cow: { voice: 'cow', pitch: 1, step: 'cow' },
  sheep: { voice: 'sheep', pitch: 1, step: 'sheep' }, chicken: { voice: 'chicken', pitch: 1, step: 'chicken' },
  zombie: { voice: 'zombie', pitch: 1, step: 'zombie' }, skeleton: { voice: 'skeleton', pitch: 1, step: 'skeleton' },
  spider: { voice: 'spider', pitch: 1, step: 'spider' },
  husk: { voice: 'zombie', pitch: 0.8, step: 'zombie' }, drowned: { voice: 'drowned', pitch: 1, step: 'zombie' },
  stray: { voice: 'skeleton', pitch: 0.85, step: 'skeleton' }, cave_spider: { voice: 'spider', pitch: 1, step: 'spider' },
  // The Nether's own have none either, until the sound rework; wither skeletons rattle like the others.
  wither_skeleton: { voice: 'skeleton', pitch: 0.7, step: 'skeleton' }, ghast: { voice: null, pitch: 1, step: 'sheep' }, blaze: { voice: null, pitch: 1, step: 'sheep' }, magma_cube: { voice: null, pitch: 1, step: 'chicken' },
  piglin: { voice: null, pitch: 1, step: 'pig' }, piglin_brute: { voice: null, pitch: 0.8, step: 'pig' }, zombified_piglin: { voice: null, pitch: 1, step: 'pig' }, hoglin: { voice: null, pitch: 0.8, step: 'cow' }, zoglin: { voice: null, pitch: 0.7, step: 'cow' },
  strider: { voice: null, pitch: 1.1, step: 'sheep' }, enderman: { voice: null, pitch: 0.7, step: 'zombie' },
  // No voice yet: the wolf's bark, growl and whine come with the sound rework.
  wolf: { voice: null, pitch: 1.2, step: 'pig' },
  rabbit: { voice: null, pitch: 1.4, step: 'sheep' }, // nor has the rabbit
  fox: { voice: null, pitch: 1.3, step: 'sheep' }, // nor the fox
  cat: { voice: null, pitch: 1.4, step: 'sheep' }, ocelot: { voice: null, pitch: 1.3, step: 'sheep' }, // nor the cats
  parrot: { voice: null, pitch: 1.5, step: 'chicken' }, // nor the parrot, nor its imitations
  goat: { voice: null, pitch: 1.1, step: 'sheep' }, polar_bear: { voice: null, pitch: 0.7, step: 'cow' }, armadillo: { voice: null, pitch: 1.4, step: 'pig' }, panda: { voice: null, pitch: 0.8, step: 'cow' },
  horse: { voice: null, pitch: 1, step: 'cow' }, donkey: { voice: null, pitch: 1.1, step: 'cow' }, mule: { voice: null, pitch: 1.1, step: 'cow' }, skeleton_horse: { voice: null, pitch: 1.2, step: 'skeleton' }, // nor horses
  llama: { voice: null, pitch: 1.1, step: 'sheep' }, trader_llama: { voice: null, pitch: 1.1, step: 'sheep' }, camel: { voice: null, pitch: 0.8, step: 'cow' }, // nor llamas and camels
  cod: { voice: null, pitch: 1.6, step: 'chicken' }, salmon: { voice: null, pitch: 1.6, step: 'chicken' }, tropical_fish: { voice: null, pitch: 1.6, step: 'chicken' }, pufferfish: { voice: null, pitch: 1.6, step: 'chicken' }, // nor sea life
  squid: { voice: null, pitch: 1, step: 'chicken' }, glow_squid: { voice: null, pitch: 1, step: 'chicken' }, dolphin: { voice: null, pitch: 1, step: 'chicken' }, turtle: { voice: null, pitch: 1, step: 'chicken' }, axolotl: { voice: null, pitch: 1.5, step: 'chicken' }, bee: { voice: null, pitch: 1, step: 'chicken' },
  slime: { voice: null, pitch: 1, step: 'chicken' }, silverfish: { voice: null, pitch: 1.8, step: 'spider' }, bogged: { voice: 'skeleton', pitch: 0.8, step: 'skeleton' }, witch: { voice: null, pitch: 1, step: 'zombie' },
  villager: { voice: null, pitch: 1, step: 'zombie' }, wandering_trader: { voice: null, pitch: 1, step: 'zombie' }, zombie_villager: { voice: 'zombie', pitch: 1.1, step: 'zombie' },
  frog: { voice: null, pitch: 1.6, step: 'chicken' }, tadpole: { voice: null, pitch: 1.6, step: 'chicken' }, bat: { voice: null, pitch: 1.6, step: 'chicken' }, // nor these
};

/**
 * One play session in one world: owns the world replica, the integrated
 * server, chunk streaming, the local player and the frame/tick loop.
 */
export class Game {
  /** The dimension the player is in, as this page knows it. */
  world: World;
  /** The world's own server, with all its dimensions, running in this page; null when it is elsewhere (`link`). */
  readonly dimensions: Dimensions | null;
  /** What streams each of them in, in this page; a server elsewhere does that itself. */
  private readonly streams = new Map<World, ChunkManager>();
  /** On the way to another dimension: ticks so far, and whether the server has put us there. */
  private trip: { ticks: number; there: boolean } | null = null;
  readonly chunkRenderer: ChunkRenderer;
  readonly physics: PhysicsState;
  readonly interaction: InteractionController;
  readonly playerId: string;
  private serverPlayer: ServerPlayer | null = null;
  /** Standing still for the count before a round of a match. */
  held = false;
  /** Runs after the server each tick: a match and its bot. */
  onTick: (() => void) | null = null;
  inventory: InventorySnapshot;
  /** Survival stats as last reported by the server. */
  stats: StatsSnapshot = new PlayerStats().snapshot();
  /** The open container menu (crafting grid, crafting table, furnace). */
  menu: MenuSnapshot | null = null;
  readonly items: ItemEntities;
  readonly orbs: XpOrbs;
  /** The books over enchanting tables. */
  readonly books: EnchantBooks;
  readonly mobs: MobRenderer;
  readonly arrows: ArrowRenderer;
  /** The other players in the world. */
  readonly others: PlayerRenderer;
  /** Items cooling down: until which tick, of how many. */
  private cooldowns = new Map<string, { until: number; total: number }>();
  readonly particles: Particles;
  /** Ambient block effects: fire smoke, lava embers, furnace flames. */
  readonly ambient: AmbientFx;
  /** The food being eaten (for its crumbs). */
  private eatingItem: string | null = null;
  /** Footsteps (vanilla Entity.moveDist / nextStep): a step sound every 1/0.6 blocks moved. */
  private moveDist = 0;
  private nextStep = 1;
  private wasInWater = false;
  /** Ticks spent mining the current block, for the hit sound every 4 ticks. */
  private mineTicks = 0;
  private mineKey = '';
  /** World difficulty as last told by the server. */
  difficulty: Difficulty = 'normal';
  difficultyLocked = false;
  /** This player's game mode: the world's, or spectator after dying in Hardcore. */
  mode: GameMode;
  readonly hand: HeldItem;
  /** Matches the server's teleport counter; moves sent before a teleport are ignored. */
  private teleportId = 0;
  /** The mob being ridden and which seat; a steered one's jump charge: ticks held (vanilla jumpRidingTicks) and strength 0-1. */
  mount: { id: number; seat: number } | null = null;
  private leapTicks = 0;
  private leapScale = 0;
  private wasLeaping = false;
  /** Hurt camera shake (vanilla hurtTime, 10 ticks) and death tilt. */
  private hurtTime = 0;
  /** Direction the last hit came from, relative to the view (vanilla hurtDir, degrees). */
  private hurtDir = 0;
  /** Fed babies still sparkling: mob id to ticks left (vanilla forcedAgeTimer). */
  private growFx = new Map<number, number>();
  private deathTicks = 0;
  yaw = 0;
  pitch = 0;
  state: GameState = 'loading';
  private nausea = 0;
  /** How far a portal has taken hold of the view, 0 to 1: a tick ago, now, and as drawn. */
  private portalWas = 0;
  private portalNow = 0;
  portalView = 0;
  /** The player's status effects, counted down here. */
  readonly effects = new ActiveEffects();
  private bobbers: Bobbers;
  private hazes = new PotionClouds((x, y, z, c) => this.particles.effect(x, y, z, c));
  private prev = { x: 0, y: 0, z: 0 };
  private acc = 0;
  /** Animation clock in seconds (water waves, clouds, rain). Purely visual. */
  private time = 0;
  /** Stop the animation clock (for screenshots and pixel-comparison tests). */
  freezeAnimation = false;
  private lastJumpPress = -1e9;
  /** A jump press is latched until the next tick so very short taps are never lost. */
  private jumpQueued = false;
  /** Distance walked (vanilla walkDist) and its previous tick's value. */
  private bobPhase = 0;
  private prevBobPhase = 0;
  private readonly shake = new THREE.Matrix4();
  private bobAmount = 0;
  private prevBobAmount = 0;
  /** Eye height, easing between standing and crouching (vanilla Camera.eyeHeight). */
  private eyeH = EYE_HEIGHT;
  private prevEyeH = EYE_HEIGHT;
  private fovBoost = 1;
  private lastAutosave = performance.now();
  private saving: Promise<void> | null = null;
  private ticks = 0;
  private sessionStart = performance.now();
  private playTimeBase = 0;
  /** Weather as last announced by the server, and the client's smoothed levels (vanilla ramps 0.01 per tick). */
  private weather = { raining: false, thundering: false, rain: 0, thunder: 0 };
  private precipitation = new Precipitation();
  private clouds = new Clouds();
  private env: Environment = { submerged: 'none', skyColor: 0x78a7ff, waterColor: 0x3f76e4, waterFogColor: 0x050533, rain: 0, thunder: 0, dayTime: 0, flash: 0, nightVision: 0, blindness: 0 };
  /** Fraction of the current tick elapsed (for smooth sky motion). */
  private partialTick = 0;
  /** World clock as last told by the server, advanced every client tick. */
  dayTime = 0;
  /** The world's beginning, where compasses point. */
  private compassAt = { x: 0.5, z: 0.5 };
  gameTime = 0;
  /** Lightning bolts in the sky. */
  readonly lightning = new Lightning();
  /** Writing on signs, things on shelves, cloth of banners. */
  readonly decor: BlockDecor;
  /** The bed we lie in (its head block and foot-to-head facing), or null. */
  sleeping: { x: number; y: number; z: number; facing: 'north' | 'south' | 'east' | 'west' } | null = null;
  /** Vanilla sleepCounter: 0..100 asleep; after a night's sleep it runs on to 110 as the view fades back in. */
  private sleepTimer = 0;
  private envRefresh = 0;

  constructor(
    readonly meta: WorldMeta,
    private renderer: Renderer,
    private pool: WorkerPool,
    /** Where the world is saved; null for one that is not (an arena). */
    private storage: WorldStorage | null,
    private settings: () => Settings,
    private input: InputState,
    private hooks: GameHooks,
    savedKeys: Set<string>,
    private sound: SoundEngine | null = null,
    /** The way to the server, when that is not in this page. */
    readonly link: RemoteLink | null = null,
  ) {
    this.playerId = link?.info.playerId ?? 'local';
    this.mode = meta.gameMode;
    this.dayTime = meta.time?.day ?? 0;
    this.gameTime = meta.time?.game ?? 0;
    this.world = new World(dimensionType(link?.info.dimension ?? meta.dimension));
    const main = link ? null : new GameServer(this.world, {
      weather: meta.weather, time: meta.time, seed: meta.seed, difficulty: meta.difficulty, difficultyLocked: meta.difficultyLocked, hardcore: meta.hardcore,
      inhabited: meta.inhabited, trader: meta.trader, portals: meta.dimensions?.[meta.dimension]?.portals,
    });
    const realm = (server: GameServer): Realm => {
      const chunks = new ChunkManager(server.world, pool, storage, chunkStorageId(meta.id, server.world.dimension.id, meta.dimension), savedKeys);
      this.streams.set(server.world, chunks);
      return { server, chunks };
    };
    this.dimensions = main && new Dimensions(realm(main), otherServers(main, meta.seed, meta.dimensions).map(realm));
    this.chunkRenderer = new ChunkRenderer(this.world, pool, renderer.materials);
    renderer.scene.add(this.chunkRenderer.group);
    renderer.scene.add(this.precipitation.mesh);
    renderer.scene.add(this.clouds.group);
    this.physics = createPhysicsState(0, 100, 0);
    this.inventory = new Inventory().snapshot();
    this.items = new ItemEntities(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.items.group);
    this.orbs = new XpOrbs(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.orbs.mesh);
    this.books = new EnchantBooks(this.world, renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.books.group);
    this.mobs = new MobRenderer(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z), this.world);
    renderer.scene.add(this.mobs.group);
    // Mob footsteps (vanilla playStepSound: volume 0.15) and the puff of smoke when a body vanishes.
    this.mobs.onStep = (type, x, y, z) => { this.sfx(`${VOICES[type].step}.step`, { x, y, z, volume: 0.15 }); };
    this.others = new PlayerRenderer(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.others.group);
    // Someone else's footsteps, on whatever they walk on.
    this.others.onStep = (x, y, z) => {
      const below = this.world.getBlock(Math.floor(x), Math.floor(y - 0.2), Math.floor(z));
      if (below !== B.AIR && !B.FLUID_KIND[this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))]) this.sfx(this.blockSound(below, 'step'), { x, y, z, volume: 0.15 });
    };
    this.others.onEat = (item, x, y, z, yaw, drink) => {
      if (drink) { this.sfx('drink', { x, y, z, volume: 0.5, pitch: 0.9 + Math.random() * 0.1 }); return; }
      const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      this.particles.itemBurst(item, 5, new THREE.Vector3(x, y, z), fwd, right, new THREE.Vector3(0, 1, 0));
      this.sfx('eat', { x, y, z, volume: 0.5 + 0.5 * Math.floor(Math.random() * 2), pitch: Game.jitter(0.2) });
    };
    this.arrows = new ArrowRenderer(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.arrows.group);
    this.others.onPoof = this.mobs.onPoof = (x, y, z, w, h) => {
      // vanilla LivingEntity.makePoofParticles: 20 poofs spread over the body.
      const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
      for (let i = 0; i < 20; i++) {
        this.particles.poof(x + (Math.random() * 2 - 1) * w, y + Math.random() * h, z + (Math.random() * 2 - 1) * w, g() * 0.02, g() * 0.02, g() * 0.02);
      }
    };
    this.particles = new Particles(renderer.uniforms, this.world, (x, y, z) => this.lightAt(x, y, z), (x, z, kind) => this.tintAt(x, z, kind));
    renderer.scene.add(this.particles.mesh);
    this.others.onEffect = this.mobs.onEffect = (x, y, z, colour) => this.particles.effect(x, y, z, colour);
    // vanilla Slime.spawnParticles: eight bits for each size, in a ring under its edge.
    this.mobs.onSplat = (x, y, z, size, fire) => {
      for (let i = 0; i < size * 8; i++) {
        const f = Math.random() * Math.PI * 2, d = (Math.random() * 0.5 + 0.5) * size * 0.25;
        if (fire) this.particles.flame(x + Math.sin(f) * d, y + 0.05, z + Math.cos(f) * d); // vanilla MagmaCube.getParticleType
        else this.particles.itemCrumbs('blockbound:slime_ball', x + Math.sin(f) * d, y + 0.05, z + Math.cos(f) * d, 1);
      }
    };
    this.mobs.onMote = (kind, x, y, z) => {
      const r = () => Math.random() - 0.5;
      if (kind === 'smoke' || kind === 'wisp') this.particles.smoke(x, y, z, 0, 0, 0, kind === 'smoke');
      else if (kind === 'flame') this.particles.flame(x, y, z, 0, 0.01, 0);
      else this.particles.portal(x, y - 0.25, z, r() * 2, -Math.random(), r() * 2); // vanilla EnderMan.aiStep
    };
    this.mobs.onNectar = (x, y, z) => this.particles.honey(x, y, z, false);
    // vanilla Wolf.tick: up to 7 splashes a tick around a wolf shaking itself dry.
    this.mobs.onShake = (x, y, z, w) => {
      for (let i = Math.floor(Math.random() * 4); i > 0; i--) this.particles.effect(x + (Math.random() * 2 - 1) * w, y, z + (Math.random() * 2 - 1) * w, 0x5f8fe0);
    };
    this.arrows.onSpark = (x, y, z) => this.particles.effect(x, y, z, 0xfff3a0, true);
    this.arrows.onEffect = (x, y, z, colour) => this.particles.effect(x, y, z, colour, true);
    renderer.scene.add(this.lightning.group);
    this.decor = new BlockDecor(renderer.uniforms, this.world, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.decor.group);
    this.bobbers = new Bobbers(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.bobbers.group);
    this.decor.onDisc = (x, y, z, item, played) => {
      const k = `${x},${y},${z}`, disc = item ? discOf(item) : undefined;
      if (!disc) { this.discs.delete(k); return; }
      this.discs.set(k, { x, y, z, left: disc.seconds * 20 - played });
      if (played < 40 && Math.hypot(x + 0.5 - this.physics.x, y + 0.5 - this.physics.y, z + 0.5 - this.physics.z) < 65) this.hooks.toast(`Now Playing: ${disc.title}`);
    };
    this.decor.onBurn = (x, y, z, items) => {
      // vanilla CampfireBlockEntity.particleTick: slow smoke that rises for blocks, and wisps off the food.
      const r = Math.random, signal = B.isHay(this.world.getBlock(x, y - 1, z)), side = () => r() / 3 * (r() < 0.5 ? 1 : -1);
      if (r() < 0.11) for (let i = 0; i < 2 + Math.floor(r() * 2); i++) this.particles.plume(x + 0.5 + side(), y + r() + r(), z + 0.5 + side(), signal);
      const first = ['south', 'west', 'north', 'east'].indexOf(B.CAMPFIRE_STATE[this.world.getBlock(x, y, z)]?.facing ?? 'south');
      items.forEach((s, i) => {
        if (!s || r() >= 0.2) return;
        const a = ((i + first) % 4) * Math.PI / 2, dx = -0.3125, dz = 0.3125;
        for (let n = 0; n < 4; n++) this.particles.smoke(x + 0.5 + dx * Math.cos(a) - dz * Math.sin(a), y + 0.5, z + 0.5 + dx * Math.sin(a) + dz * Math.cos(a), 0, 0.0005, 0);
      });
    };
    this.ambient = new AmbientFx(this.world, this.particles);
    this.ambient.airAt = (x, z) => { const c = this.world.getChunk(x >> 4, z >> 4); return c ? biomeById(c.getBiome(x & 15, z & 15)).air : undefined; };
    // Ambient block sounds (vanilla animateTick volumes and pitches).
    this.ambient.sound = (kind, x, y, z) => {
      const r = Math.random;
      if (kind === 'fire') this.sfx('fire', { x, y, z, volume: 1 + r(), pitch: r() * 0.7 + 0.3 });
      else if (kind === 'lavaPop') this.sfx('lava.pop', { x, y, z, volume: 0.2 + r() * 0.2, pitch: 0.9 + r() * 0.15 });
      else if (kind === 'lava') this.sfx('lava', { x, y, z, volume: 0.2 + r() * 0.2, pitch: 0.9 + r() * 0.15 });
      else if (kind === 'furnace') this.sfx('furnace', { x, y, z });
      else if (kind === 'campfire') this.sfx('fire', { x, y, z, volume: 0.5 + r(), pitch: r() * 0.7 + 0.6 });
    };
    this.hand = new HeldItem(renderer.uniforms);
    const game = this;
    this.interaction = new InteractionController({
      get world() { return game.world; },
      send: (m) => this.send(m),
      mode: () => this.mode,
      onGround: () => this.physics.onGround,
      eyesInWater: () => this.env.submerged === 'water',
      inventory: () => this.inventory,
      stats: () => this.stats,
      swing: (hand) => this.hand.swingHand(hand),
      coolingDown: (item) => this.cooldownLeft(item) > 0,
      sneaking: () => this.physics.crouching,
      haste: () => this.effects.level('haste'),
      pickEntity: (ex, ey, ez, dx, dy, dz, reach) => {
        const m = this.mobs.pick(ex, ey, ez, dx, dy, dz, reach, this.playerId), o = this.others.pick(ex, ey, ez, dx, dy, dz, reach);
        const near = o && (!m || o.distance < m.distance) ? o : m, ball = this.items.pickFireball(ex, ey, ez, dx, dy, dz, reach);
        return ball && (!near || ball.distance < near.distance) ? ball : near;
      },
      leading: () => this.mobs.tiedTo(this.playerId),
      riding: () => this.mount !== null,
      knotAt: (x, y, z) => this.mobs.tiedTo(`knot:${x},${y},${z}`),
      attacked: (_id, strength) => {
        // vanilla Player.attack: a sprinting full-strength hit slows the attacker to 60% and ends the sprint (holding the key starts the next).
        const p = this.physics;
        if ((p.sprinting && strength > 0.9) || enchantLevel(this.inventory.slots[this.inventory.selected], 'knockback')) { p.vx *= 0.6; p.vz *= 0.6; p.sprinting = false; }
      },
      hit: (x, y, z, block, face) => {
        this.particles.blockHit(x, y, z, block, face);
        // Vanilla continueDestroyBlock: the hit sound every 4 ticks, volume (v + 1) / 8, pitch 0.5.
        const key = `${x},${y},${z}`;
        if (key !== this.mineKey) { this.mineKey = key; this.mineTicks = 0; }
        if (this.mineTicks++ % 4 === 0) this.sfx(this.blockSound(block, 'step'), { x: x + 0.5, y: y + 0.5, z: z + 0.5, volume: 0.25, pitch: 0.5 });
      },
    });
    this.playTimeBase = meta.playTime;
  }

  /** The server, in this page, of the dimension the player is in. Only for what is never done on a server elsewhere: saving, the PvP bot, tests. */
  get server(): GameServer {
    if (!this.dimensions) throw new Error('The server of this world is elsewhere');
    return (this.dimensions.of(this.playerId) ?? this.dimensions.main).server;
  }
  /** What streams in the dimension the player is in. */
  get chunks(): ChunkManager | null { return this.streams.get(this.world) ?? null; }

  /** Client -> server. In singleplayer this is a direct call. */
  send(msg: ClientMessage): void {
    if (this.link) this.link.send(msg); else this.dimensions!.handle(this.playerId, msg);
  }

  private receive(msg: ServerMessage): void {
    switch (msg.t) {
      case 'inventory':
        this.inventory = msg.inventory;
        this.hooks.onInventory(msg.inventory);
        this.showHands();
        break;
      case 'menu':
        this.menu = msg.menu;
        this.hooks.onMenu(msg.menu);
        break;
      case 'stats':
        this.stats = msg.stats;
        this.effects.sync(msg.stats);
        this.hooks.onStats(msg.stats);
        break;
      case 'hurt': {
        this.hurtTime = 10;
        // vanilla LocalPlayer.animateHurt: the shake tilts away from where the hit came from.
        this.hurtDir = msg.dir === undefined ? 0 : msg.dir - (180 - this.yaw / DEG);
        // vanilla Player.getHurtSound: burning and drowning damage have their own voices.
        const burning = msg.cause === 'onFire' || msg.cause === 'inFire' || msg.cause === 'lava';
        this.sfx(burning ? 'hurt.fire' : msg.cause === 'drown' ? 'hurt.drown' : 'hurt', { pitch: Game.jitter(0.2) });
        if (msg.cause === 'fall') {
          // Vanilla causeFallDamage: fall.big above 4 damage, and the landing block's fall sound (volume 0.5, pitch 0.75).
          this.sfx(msg.amount > 4 ? 'fall.big' : 'fall.small');
          const p = this.physics;
          const below = this.world.getBlock(Math.floor(p.x), Math.floor(p.y - 0.2), Math.floor(p.z));
          if (below !== B.AIR) this.sfx(this.blockSound(below, 'step'), { x: p.x, y: p.y, z: p.z, volume: 0.5, pitch: 0.75 });
        }
        this.hooks.onHurt(msg.amount, msg.cause);
        break;
      }
      case 'death':
        this.deathTicks = 0;
        this.interaction.reset();
        this.hooks.onDeath(msg.message, msg.score ?? 0);
        break;
      case 'teleport': {
        const p = this.physics;
        Object.assign(p, { x: msg.x, y: msg.y, z: msg.z, vx: 0, vy: 0, vz: 0, onGround: false });
        if (msg.yaw !== undefined) this.yaw = msg.yaw;
        this.prev = { x: msg.x, y: msg.y, z: msg.z };
        this.teleportId = msg.tp;
        if (this.trip) this.trip.there = true;
        if (this.state === 'dead') this.hooks.onRespawn();
        break;
      }
      case 'dimension':
        this.depart(msg.id, msg.x, msg.y, msg.z);
        break;
      case 'hold':
        this.held = msg.on;
        this.interaction.reset();
        break;
      case 'renewed':
        // A new round: whatever was going on is over.
        this.interaction.reset();
        this.hand.setUse(null);
        this.pitch = 0;
        this.hurtTime = this.deathTicks = 0;
        this.cooldowns.clear();
        break;
      case 'mount': {
        const p = this.physics;
        this.mount = msg.id === null ? null : { id: msg.id, seat: msg.seat ?? 0 };
        if (msg.yaw !== undefined) { this.yaw = msg.yaw; this.pitch = msg.pitch ?? 0; }
        this.leapTicks = this.leapScale = 0;
        this.wasLeaping = false;
        p.vx = p.vy = p.vz = 0;
        p.flying = p.sprinting = false;
        this.hooks.onFlyingChanged(false);
        break;
      }
      case 'useFinished': {
        // Finishing a meal sprays a last burst of crumbs (vanilla completeUsingItem).
        if (msg.done && this.eatingItem && getItem(this.eatingItem)?.food) {
          this.itemParticles(this.eatingItem, 16);
          this.sfx('burp', { volume: 0.5, pitch: 0.9 + Math.random() * 0.1 });
        }
        this.eatingItem = null;
        this.interaction.useFinished();
        this.hand.setUse(null);
        break;
      }
      case 'toolBroke':
        this.hooks.toast(`${getItem(msg.item)?.displayName ?? 'Tool'} broke`);
        this.itemParticles(msg.item, 5);
        this.sfx('tool.break', { volume: 0.8, pitch: 0.8 + Math.random() * 0.4 });
        break;
      case 'gameMode':
        this.setMode(msg.mode);
        break;
      case 'difficulty':
        this.difficulty = msg.difficulty;
        this.difficultyLocked = msg.locked;
        break;
      case 'time':
        this.dayTime = msg.dayTime;
        this.gameTime = msg.gameTime;
        if (msg.spawn) this.compassAt = { x: msg.spawn[0] + 0.5, z: msg.spawn[1] + 0.5 };
        break;
      case 'lightning':
        this.lightning.strike(msg.x, msg.y, msg.z, msg.seed);
        // Vanilla LightningBolt: thunder at volume 10000 (heard everywhere), the crack at 2.
        this.sfx('thunder', { x: msg.x, y: msg.y, z: msg.z, volume: 10000, pitch: 0.8 + Math.random() * 0.2 });
        this.sfx('lightning.impact', { x: msg.x, y: msg.y, z: msg.z, volume: 2, pitch: 0.5 + Math.random() * 0.2 });
        break;
      case 'sleep':
        this.sleeping = { x: msg.x, y: msg.y, z: msg.z, facing: msg.facing };
        this.sleepTimer = 0;
        this.interaction.reset();
        this.hooks.onSleep(true);
        break;
      case 'wake':
        this.sleeping = null;
        // A night slept through fades back in from black; leaving early is instant.
        this.sleepTimer = msg.slept ? 100 : 0;
        this.hooks.onSleep(false);
        break;
      case 'message':
        this.hooks.toast(msg.text);
        break;
      case 'fx':
        this.fxSound(msg.kind, msg.x, msg.y, msg.z, msg.id, msg.count);
        this.fishFx(msg.kind, msg.x, msg.y, msg.z);
        if (msg.kind === 'attackSweep') this.particles.sweep(msg.x, msg.y, msg.z);
        else if (msg.kind === 'soulStep') this.particles.soul(msg.x, msg.y, msg.z, Math.sin(msg.count ?? 0) * 0.04, Math.cos(msg.count ?? 0) * 0.04);
        else if (msg.kind === 'blink') this.blinkMotes(msg.x, msg.y, msg.z, 1.8);
        else if (msg.kind === 'splash' && msg.id) {
          this.particles.itemCrumbs(`blockbound:splash_${msg.id}_potion`, msg.x, msg.y, msg.z, 8);
          this.particles.splash(msg.x, msg.y, msg.z, potionColour(msg.id as PotionId));
        } else if (msg.kind === 'puff') this.mobs.onPoof!(msg.x, msg.y, msg.z, (msg.count ?? 5) / 10, (msg.count ?? 5) / 10);
        else if (msg.kind === 'thrownBreak' && msg.id) this.particles.itemCrumbs(msg.id, msg.x, msg.y, msg.z, 8);
        else if (msg.kind === 'bonemeal') {
          // vanilla ParticleUtils.spawnParticleInBlock / spawnParticles: around the block, or over the 3x3 above grass.
          const spread = msg.id === 'wide' ? 3 : 1;
          for (let i = 0; i < (msg.count ?? 15); i++) {
            this.particles.happy(msg.x + (Math.random() - 0.5) * spread, msg.y + (Math.random() - 0.5) * (spread > 1 ? 0.6 : 1), msg.z + (Math.random() - 0.5) * spread);
          }
        }
        else if (msg.kind === 'damageIndicator') {
          // vanilla sendParticles(DAMAGE_INDICATOR, count, spread 0.1/0/0.1, speed 0.2).
          for (let i = 0; i < (msg.count ?? 1); i++) {
            const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
            this.particles.crit(msg.x + g() * 0.1, msg.y, msg.z + g() * 0.1, g() * 0.2, Math.random() * 0.2, g() * 0.2, true);
          }
        }
        if (msg.kind === 'itemBurn') {
          // Burning up in fire or lava: a puff of smoke.
          for (let i = 0; i < 6; i++) this.particles.smoke(msg.x + (Math.random() - 0.5) * 0.3, msg.y + Math.random() * 0.2, msg.z + (Math.random() - 0.5) * 0.3, 0, 0.02, 0, i < 2);
        } else if (msg.kind === 'boil') {
          for (let i = 0; i < 8; i++) this.particles.smoke(msg.x - 0.5 + Math.random(), msg.y - 0.5 + Math.random(), msg.z - 0.5 + Math.random(), 0, 0, 0, true);
        } else if (msg.kind === 'campfireOut') {
          for (let i = 0; i < 20; i++) this.particles.plume(msg.x + (Math.random() - 0.5) * 0.7, msg.y + Math.random() * 0.5, msg.z + (Math.random() - 0.5) * 0.7, false);
        } else if (msg.kind === 'signWax') {
          for (let i = 0; i < 12; i++) this.particles.effect(msg.x + (Math.random() - 0.5) * 1.1, msg.y + (Math.random() - 0.5) * 1.1, msg.z + (Math.random() - 0.5) * 1.1, 0xf0a13a, true);
        } else if (msg.kind === 'extinguish') {
          for (let i = 0; i < 4; i++) this.particles.smoke(msg.x + (Math.random() - 0.5) * 0.6, msg.y - 0.4 + Math.random() * 0.3, msg.z + (Math.random() - 0.5) * 0.6, 0, 0.01, 0, true);
        }
        break;
      case 'blockData': this.decor.set(msg.x, msg.y, msg.z, msg.data, msg.played); break;
      case 'editSign': this.hooks.onEditSign(msg); break;
      case 'spawner': this.mobs.cage(msg.x, msg.y, msg.z, msg.mob, msg.delay); break;
      case 'blockBreakFx': {
        const def = B.blockByName(msg.id);
        if (def) {
          this.particles.blockBreak(msg.x, msg.y, msg.z, def.id);
          // Vanilla level event 2001: the break sound at volume (v + 1) / 2, pitch 0.8.
          this.sfx(this.blockSound(def.id, 'break'), { x: msg.x + 0.5, y: msg.y + 0.5, z: msg.z + 0.5, volume: 1, pitch: 0.8 });
        }
        break;
      }
      case 'entityAdd':
        if (msg.entity.kind === 'arrow') this.arrows.add(msg.entity);
        else if (msg.entity.kind === 'xp') this.orbs.add(msg.entity);
        else if (msg.entity.kind === 'cloud') this.hazes.add(msg.entity);
        else if (msg.entity.kind === 'bobber') this.bobbers.add(msg.entity);
        else this.items.add(msg.entity);
        break;
      case 'entityMoves':
        this.items.moves(msg.data);
        this.arrows.moves(msg.data);
        this.bobbers.moves(msg.data);
        this.orbs.moves(msg.data);
        break;
      case 'entityRemove':
        this.items.remove(msg.ids);
        this.mobs.remove(msg.ids);
        this.arrows.remove(msg.ids);
        this.orbs.remove(msg.ids);
        this.hazes.remove(msg.ids);
        this.bobbers.remove(msg.ids);
        break;
      case 'mobAdd':
        this.mobs.add(msg.mob);
        break;
      case 'mobMoves':
        this.mobs.moves(msg.data);
        break;
      case 'mobData':
        this.mobs.setFlags(msg.id, msg.flags);
        if (msg.extra !== undefined) this.mobs.setExtra(msg.id, msg.extra);
        if (msg.colour !== undefined) this.mobs.setColour(msg.id, msg.colour);
        break;
      case 'mobEvent':
        this.mobEvent(msg.id, msg.event);
        break;
      case 'knockback': {
        // The server's word replaces whatever motion there was (vanilla lerpMotion).
        const p = this.physics;
        if (msg.add) { p.vx += msg.vx; p.vy += msg.vy; p.vz += msg.vz; } else { p.vx = msg.vx; p.vy = msg.vy; p.vz = msg.vz; }
        break;
      }
      case 'explosion':
        this.particles.explosion(msg.x, msg.y, msg.z, msg.power, !!msg.broke);
        this.sfx('lightning.impact', { x: msg.x, y: msg.y, z: msg.z, volume: 4, pitch: (1 + (Math.random() - Math.random()) * 0.2) * 0.7 });
        break;
      case 'cooldown':
        if (msg.ticks > 0) this.cooldowns.set(msg.item, { until: this.ticks + msg.ticks, total: msg.ticks });
        else this.cooldowns.delete(msg.item);
        break;
      case 'playerAdd': this.others.add(msg.player); break;
      case 'playerRemove': this.others.remove(msg.id); break;
      case 'playerMoves': this.others.moves(msg.data); break;
      case 'playerData': this.others.setData(msg.id, msg.flags, msg.look); break;
      case 'playerEvent': this.playerEvent(msg.id, msg.event); break;
      case 'itemPickup': {
        if (this.orbs.has(msg.id)) {
          // vanilla: experience_orb.pickup at volume 0.1, pitch 0.55 to 1.25.
          this.sfx('xp.pickup', { ...this.orbs.positionOf(msg.id)!, volume: 0.1, pitch: (Math.random() - Math.random()) * 0.35 + 0.9 });
          this.orbs.pickup(msg.id, () => (msg.playerId === this.playerId ? this.physics : null));
          break;
        }
        // Vanilla handleTakeItemEntity: a pop at the item, volume 0.2, pitch 2 + (r - r) * 1.4.
        const at = this.items.positionOf(msg.id) ?? this.arrows.positionOf(msg.id);
        if (at) this.sfx('pop', { ...at, volume: 0.2, pitch: Game.jitter(0.7) * 2 });
        if (this.arrows.has(msg.id)) { this.arrows.remove([msg.id]); break; }
        if (msg.mobId !== undefined) {
          const mid = msg.mobId;
          this.items.pickup(msg.id, () => { const m = this.mobs.positionOf(mid); return m ? { x: m.x, y: m.y, z: m.z } : null; });
        } else this.items.pickup(msg.id, () => (msg.playerId === this.playerId ? this.physics : null));
        break;
      }
      case 'blockCrack':
        this.renderer.setMobCrack(msg.id, msg.stage, msg.x, msg.y, msg.z, this.outlineBox({ x: msg.x, y: msg.y, z: msg.z, block: this.world.getBlock(msg.x, msg.y, msg.z) }));
        break;
      case 'actionRejected':
        if (msg.reason === 'player in the way' || msg.reason === 'needs support') this.hooks.toast(msg.reason === 'player in the way' ? "Can't place a block where you stand" : 'That needs suitable ground');
        break;
      case 'portalRest': this.fresh = true; break;
      case 'weather':
        this.weather.raining = msg.raining;
        this.weather.thundering = msg.thundering;
        break;
      case 'blockChange':
        break; // single player shares the server's world, and RemoteLink keeps the copy of one elsewhere
    }
  }

  applySettings(prev?: Settings): void {
    const s = this.settings();
    // Elsewhere, the server decides how far there is anything to see.
    const seen = this.link ? Math.min(s.renderDistance, this.link.info.farthest - 1) : s.renderDistance;
    for (const c of this.streams.values()) c.radius = s.renderDistance + 1;
    if (!this.link) { /* nobody to tell */ } else if (prev && prev.renderDistance !== s.renderDistance) void this.link.conn.ask('view', { view: seen + 1 }).catch(() => undefined);
    this.chunkRenderer.radius = seen;
    this.renderer.setRenderDistance(seen);
    this.renderer.setGamma(s.brightness);
    const meshChanged = !prev || prev.fancyLeaves !== s.fancyLeaves || prev.smoothLighting !== s.smoothLighting;
    this.chunkRenderer.options = { fancyLeaves: s.fancyLeaves, smoothLighting: s.smoothLighting };
    if (prev && meshChanged) this.chunkRenderer.remeshAll();
    this.chunkRenderer.setCenter(this.chunkX(), this.chunkZ(), true);
  }

  private chunkX(): number { return Math.floor(this.physics.x / CHUNK_SIZE); }
  private chunkZ(): number { return Math.floor(this.physics.z / CHUNK_SIZE); }

  /** A new world whose ground is not known yet. */
  private needsSpawn = false;

  /** Load or create the player, and hand them to the server in this page. */
  private async enterLocal(): Promise<void> {
    const saved = await this.storage?.loadPlayer(this.meta.id);
    const inv = new Inventory();
    const stats = new PlayerStats();
    if (saved) {
      stats.load(saved.stats);
      this.physics.x = saved.x; this.physics.y = saved.y; this.physics.z = saved.z;
      this.yaw = saved.yaw; this.pitch = saved.pitch;
      this.mode = saved.gameMode ?? this.meta.gameMode;
      this.physics.flying = saved.flying && this.mode === 'creative';
      inv.load(saved.inventory);
    } else {
      const spawn = this.meta.spawn ?? (() => {
        const c = createGenerator(this.meta.dimension, this.meta.seed, this.meta.generator ?? 1).findSpawnColumn();
        return { x: c.x + 0.5, y: WORLD_HEIGHT, z: c.z + 0.5 };
      })();
      this.physics.x = spawn.x; this.physics.y = spawn.y; this.physics.z = spawn.z;
      this.needsSpawn = !this.meta.spawn;
      // A new world starts with an empty inventory in every mode, as in vanilla.
    }
    this.prev = { x: this.physics.x, y: this.physics.y, z: this.physics.z };
    const dims = this.dimensions!;
    if (this.meta.spawn) dims.main.server.spawn = { ...this.meta.spawn };
    this.showWorld((dims.get(saved?.dimension ?? this.meta.dimension) ?? dims.main).server.world);
    this.serverPlayer = createServerPlayer({
      id: this.playerId, x: this.physics.x, y: this.physics.y, z: this.physics.z, yaw: this.yaw, pitch: this.pitch,
      flying: this.physics.flying, gameMode: this.mode, op: !!this.storage, inventory: inv, stats, send: (m) => this.receive(m),
      spawnPoint: saved?.spawnPoint ?? null, shoulders: saved?.shoulders, dimension: this.world.dimension.id, portalWait: saved?.portalWait,
    });
    dims.join(this.serverPlayer);
  }

  /** The server elsewhere has put the player into its world already. */
  private enterRemote(link: RemoteLink): void {
    const i = link.info, p = this.physics;
    p.x = i.x; p.y = i.y; p.z = i.z;
    this.yaw = i.yaw; this.pitch = i.pitch;
    this.mode = i.mode;
    this.prev = { x: i.x, y: i.y, z: i.z };
    const game = this;
    link.start({
      get world() { return game.world; },
      pool: this.pool, receive: (m) => this.receive(m), inventory: () => this.inventory, mode: () => this.mode, others: () => this.others.bodies(),
      player: () => ({ x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch, sneaking: p.crouching }),
    });
  }

  /** Load the dimension the player is in around them, and only what is held of the others. */
  private stream(cx: number, cz: number): void {
    for (const [world, c] of this.streams) {
      if (world === this.world) c.setCenter(cx, cz); else c.clearCenter();
      c.update();
    }
  }

  /** Everything seen and touched is of this world from now on. */
  private showWorld(world: World): void {
    if (world === this.world) return;
    const before = this.world;
    this.world = world;
    this.chunkRenderer.setWorld(world);
    this.books.setWorld(world);
    this.mobs.world = this.particles.world = world;
    this.ambient.watch(world);
    this.decor.watch(world);
    this.discs.clear();
    for (const r of [this.items, this.orbs, this.mobs, this.arrows, this.others, this.particles, this.lightning, this.hazes, this.bobbers, this.growFx]) r.clear();
    this.renderer.clearMobCracks();
    this.interaction.reset();
    this.envRefresh = 0;
    if (!this.streams.has(before)) before.clear();
  }

  /** Came here in a portal, and has not been out of it since: it does nothing yet. */
  private fresh = false;

  /** The server sends us to another dimension: show nothing of this one any more, and wait for the ground over there. */
  private depart(id: string, x: number, y: number, z: number): void {
    const p = this.physics;
    this.fresh = true;
    this.showWorld(this.dimensions?.get(id)?.server.world ?? new World(dimensionType(id)));
    Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false });
    this.prev = { x, y, z };
    this.mount = null;
    this.trip = { ticks: 0, there: false };
    this.hooks.onTravel?.(this.world.dimension);
    this.stream(this.chunkX(), this.chunkZ());
    this.chunkRenderer.setCenter(this.chunkX(), this.chunkZ(), true);
  }

  /** Once a tick on the way: we are there when the ground around is to be seen, or soon after (the player can stand on it by then). */
  private travelled(t: { ticks: number; there: boolean }): void {
    t.ticks++;
    if (!t.there) return;
    const cx = this.chunkX(), cz = this.chunkZ();
    let seen = true;
    for (let dz = -1; dz <= 1 && seen; dz++) for (let dx = -1; dx <= 1; dx++) if (!this.chunkRenderer.isColumnMeshed(cx + dx, cz + dz)) { seen = false; break; }
    if (!seen && !(t.ticks > 200 && this.world.hasChunk(cx, cz))) return;
    this.trip = null;
    this.hooks.onTravel?.(null);
  }
  /** Between two dimensions. */
  get travelling(): boolean { return !!this.trip; }

  /** Load or create the player, stream in the spawn area and start playing. */
  async load(progress: (text: string, p: number) => void): Promise<void> {
    progress('Loading world...', 0);
    await this.pool.init(this.meta.seed, this.meta.generator ?? 1);
    if (this.link) this.enterRemote(this.link);
    else await this.enterLocal();
    this.applySettings();

    // Stream the spawn area before handing control to the player.
    const r = Math.min(3, this.chunkRenderer.radius);
    const cx = this.chunkX(), cz = this.chunkZ();
    const needed: [number, number][] = [];
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dz * dz <= (r + 0.5) ** 2) needed.push([cx + dx, cz + dz]);
    const started = performance.now();
    for (;;) {
      this.stream(cx, cz);
      this.chunkRenderer.update(12);
      const done = needed.filter(([x, z]) => this.chunkRenderer.isColumnMeshed(x, z)).length;
      const loaded = needed.filter(([x, z]) => this.world.hasChunk(x, z)).length;
      progress(done < needed.length ? (loaded < needed.length ? (this.link ? 'Downloading terrain...' : 'Generating terrain...') : 'Building terrain...') : 'Ready', (loaded + done) / (needed.length * 2));
      if (done === needed.length) break;
      if ((this.state as GameState) === 'closed') return;
      if (this.link && !this.link.conn.up) throw new Error('The connection to the server was lost.');
      if (performance.now() - started > 60_000) throw new Error('Timed out while loading the spawn area');
      await new Promise((res) => setTimeout(res, 16));
    }
    if (this.needsSpawn && this.serverPlayer) {
      const s = this.server.findSpawnPoint(Math.floor(this.physics.x), Math.floor(this.physics.z));
      this.physics.x = s.x; this.physics.y = s.y; this.physics.z = s.z;
      Object.assign(this.serverPlayer, s);
      this.meta.spawn = s;
      this.server.spawn = { ...s };
      this.prev = { ...s };
      await this.save();
    }
    this.state = this.stats.dead ? 'dead' : 'playing';
    this.sessionStart = performance.now();
    this.setMode(this.mode, true);
    this.hooks.onFlyingChanged(this.physics.flying);
  }

  /** A spectator flies through blocks and cannot touch anything (vanilla GameType.SPECTATOR). */
  private setMode(mode: GameMode, force = false): void {
    if (mode === this.mode && !force) return;
    this.mode = mode;
    const p = this.physics;
    p.noClip = mode === 'spectator';
    p.flySpeed = undefined; // vanilla resets abilities on a game mode change
    if (mode === 'spectator') {
      p.flying = true;
      p.crouching = false;
      this.interaction.reset();
      this.hand.setUse(null);
    } else if (mode === 'survival') p.flying = false;
    this.hooks.onFlyingChanged(p.flying);
    this.hooks.onGameMode?.(mode);
  }

  get spectating(): boolean {
    return this.mode === 'spectator';
  }

  /** Interpolated eye height (crouching lowers it smoothly). */
  eyeAt(a = 1): number {
    return this.prevEyeH + (this.eyeH - this.prevEyeH) * a;
  }

  /** Biome colour of a tint kind at a block column (0xRRGGBB). */
  tintAt(x: number, z: number, kind: B.BlockDef['tint']): number {
    const c = this.world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    const b = biomeById(c ? c.getBiome(x & 15, z & 15) : 0);
    switch (kind) {
      case 'grass': return b.grassColor;
      case 'foliage': return b.foliageColor;
      case 'birch': return BIRCH_FOLIAGE;
      case 'spruce': return SPRUCE_FOLIAGE;
      case 'water': return b.waterColor;
      default: return 0xffffff;
    }
  }

  /** Fragments of an item in front of the eyes (eating, a tool breaking). */
  private itemParticles(item: string, count: number): void {
    const cam = this.renderer.camera;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    const right = new THREE.Vector3(e[0], e[1], e[2]);
    const up = new THREE.Vector3(e[4], e[5], e[6]);
    const fwd = new THREE.Vector3(-e[8], -e[9], -e[10]);
    const p = this.physics;
    this.particles.itemBurst(item, count, new THREE.Vector3(p.x, p.y + this.eyeH, p.z), fwd, right, up);
  }

  /**
   * The listener follows the camera;
   * rain loops while it rains here (not in snowy or dry biomes) and fades
   * and dulls with less sky above the head; water muffles everything.
   */
  private updateSound(cam: THREE.Vector3): void {
    const snd = this.sound;
    if (!snd) return;
    snd.setListener(cam.x, cam.y, cam.z, this.yaw, this.pitch);
    snd.setUnderwater(this.env.submerged === 'water');
    const bx = Math.floor(cam.x), by = Math.floor(cam.y), bz = Math.floor(cam.z);
    const c = this.world.getChunk(Math.floor(bx / CHUNK_SIZE), Math.floor(bz / CHUNK_SIZE));
    const biome = c ? biomeById(c.getBiome(bx & 15, bz & 15)) : null;
    const rains = !!biome && biome.precipitation === 'rain' && !isColdAt(biome, by);
    const sky = this.world.getSkyLight(bx, Math.min(WORLD_HEIGHT - 1, Math.max(0, by)), bz);
    // Pausing silences the world's loops (UI clicks still play).
    snd.setRain(rains && this.state !== 'paused' ? this.weather.rain * Math.max(0, Math.min(1, (sky - 4) / 8)) : 0, sky / 15);
  }

  /**
   * Footsteps and splashes (vanilla Entity.move and doWaterSplashEffect):
   * moveDist grows 0.6 per block walked horizontally, and each time it
   * passes the next whole number the block under the feet plays its step
   * sound (volume 0.15). Steps wait while there is air underfoot, so a
   * landing usually makes one.
   */
  private stepSounds(p: PhysicsState, horizontal: number): void {
    if (p.inWater && !this.wasInWater) {
      const f = Math.min(1, Math.sqrt(p.vx * p.vx * 0.2 + p.vy * p.vy + p.vz * p.vz * 0.2) * 0.2);
      this.sfx('splash', { x: p.x, y: p.y, z: p.z, volume: Math.max(0.05, f), pitch: Game.jitter(0.4) });
    }
    this.wasInWater = p.inWater;
    this.moveDist += horizontal * 0.6;
    if (this.moveDist <= this.nextStep || p.flying || p.inWater) return;
    const below = this.world.getBlock(Math.floor(p.x), Math.floor(p.y - 0.2), Math.floor(p.z));
    if (below === B.AIR) return;
    this.nextStep = Math.floor(this.moveDist) + 1;
    this.sfx(this.blockSound(below, 'step'), { x: p.x, y: p.y, z: p.z, volume: 0.15 });
  }

  /** Sounds for server effects (vanilla volumes and pitches). */
  /** Spray and bubbles about a fishing line (vanilla FISHING, BUBBLE and SPLASH particles). */
  private fishFx(kind: string, x: number, y: number, z: number): void {
    const r = Math.random, drop = (n: number, wide: number, up: number) => { for (let i = 0; i < n; i++) this.particles.spray(x + (r() - 0.5) * wide, y + 0.05, z + (r() - 0.5) * wide, (r() - 0.5) * up * 0.5, r() * up, (r() - 0.5) * up * 0.5); };
    if (kind === 'fishTrail') drop(3, 0.25, 0.08);
    else if (kind === 'fishRipple') drop(2, 0.2, 0.05);
    else if (kind === 'bobberSplash') drop(8, 0.35, 0.14);
    else if (kind === 'fishBites') drop(22, 0.5, 0.24);
  }

  private fxSound(kind: string, x: number, y: number, z: number, id?: string, power?: number): void {
    const at = { x, y, z };
    switch (kind) {
      case 'place': {
        const def = id ? B.blockByName(id) : undefined;
        if (def) this.sfx(this.blockSound(def.id, 'dig'), { ...at, volume: 1, pitch: 0.8 });
        break;
      }
      // vanilla entity.player.levelup: the louder the higher, up to level 30.
      case 'levelUp': this.sfx('xp.level', { ...at, volume: Math.min(1, (power ?? 30) / 30) * 0.75 }); break;
      case 'ignite': this.sfx('fire.ignite', { ...at, pitch: 0.8 + Math.random() * 0.4 }); break;
      // (Until these have sounds of their own.)
      case 'strip': this.sfx('dig.wood', { ...at, pitch: 1.3 }); break;
      case 'carve': this.sfx('sheep.shear', at); break;
      // (Their own sounds come with the sound overhaul.)
      case 'cast': case 'reel': this.sfx('attack.sweep', { ...at, volume: 0.25, pitch: kind === 'cast' ? 0.6 : 1.5 }); break;
      case 'bobberSplash': this.sfx('splash', { ...at, volume: 0.15, pitch: 1.4 }); break;
      case 'fishBites': this.sfx('splash', { ...at, volume: 0.35, pitch: 1.1 }); break;
      case 'loom': this.sfx('armor.equip_leather', { ...at, pitch: 0.9 }); break;
      case 'spearJab': this.sfx('attack.sweep', { ...at, volume: 0.6, pitch: power ? 1.15 : 1.35 }); break;
      case 'spearHit': this.sfx('attack.strong', { ...at, pitch: 0.9 }); break;
      case 'spearLunge': this.sfx('attack.sweep', { ...at, pitch: 0.75 }); break;
      case 'spearReady': this.sfx('armor.equip_iron', { ...at, volume: 0.35, pitch: 1.4 }); break;
      case 'lodestone': this.sfx('armor.equip_iron', { ...at, pitch: 1.2 }); break;
      case 'shelfPut': case 'shelfSwap': this.sfx('dig.wood', { ...at, volume: 0.6, pitch: 1.5 }); break;
      case 'shelfTake': this.sfx('dig.wood', { ...at, volume: 0.5, pitch: 1.7 }); break;
      case 'campfireAdd': this.sfx('dig.wood', { ...at, volume: 0.5, pitch: 1.1 }); break;
      case 'campfireOut': this.sfx('fizz', { ...at, volume: 0.5, pitch: 2.6 + (Math.random() - Math.random()) * 0.8 }); break;
      case 'signGlow': this.sfx('dye.use', { ...at, pitch: 1.3 }); break;
      case 'signWax': case 'signWaxed': this.sfx('dig.wool', { ...at, volume: 0.6, pitch: 1.3 }); break;
      case 'boil': // vanilla block.fire.extinguish, as water goes up in steam
      case 'extinguish': this.sfx('fizz', { ...at, volume: 0.5, pitch: 2.6 + (Math.random() - Math.random()) * 0.8 }); break;
      case 'itemBurn': this.sfx('fizz', { ...at, volume: 0.4, pitch: 2 + Math.random() * 0.4 }); break;
      // (A soft thud of wool until leads get a sound of their own.)
      case 'leash': this.sfx('dig.wool', { ...at, volume: 0.6 }); break;
      case 'fillWater': this.sfx('bucket.fill', at); break;
      case 'fillLava': this.sfx('bucket.fill_lava', at); break;
      case 'emptyWater': this.sfx('bucket.empty', at); break;
      case 'emptyLava': this.sfx('bucket.empty_lava', at); break;
      case 'till': this.sfx('dig.gravel', at); break; // vanilla item.hoe.till
      case 'bonemeal': this.sfx('bonemeal', at); break;
      case 'shearHive': this.sfx('sheep.shear', at); break;
      case 'fillBottle': this.sfx('milk', at); break;
      case 'milk': this.sfx('milk', at); break;
      case 'splash': this.sfx('glass.break', { ...at, pitch: 0.9 + Math.random() * 0.1 }); break; // vanilla splash_potion.break
      case 'dye': this.sfx('dye.use', at); break;
      // vanilla level events 1019 / 1021: volume 2, pitch (r - r) * 0.2 + 1.
      case 'doorBang': this.sfx('door.bang', { ...at, volume: 2, pitch: Game.jitter(0.2) }); break;
      case 'doorBreak': this.sfx('door.break', { ...at, volume: 2, pitch: Game.jitter(0.2) }); break;
      // vanilla entity.egg.throw: volume 0.5, pitch 0.4 / (r * 0.4 + 0.8).
      case 'eggThrow': this.sfx('bow.shoot', { ...at, volume: 0.5, pitch: 0.4 / (Math.random() * 0.4 + 0.8) }); break;
      // vanilla: door sounds at volume 1, pitch 0.9-1.0; the zombie's bang and break at volume 2, pitch 0.8-1.2.
      // vanilla block.*_button / pressure_plate click_on, click_off: a small click, lower when it lets go.
      case 'clickOn': this.sfx('click', { ...at, volume: 0.3, pitch: 0.8 }); break;
      case 'clickOff': this.sfx('click', { ...at, volume: 0.3, pitch: 0.7 }); break;
      case 'doorOpen': this.sfx('door.open', { ...at, pitch: 0.9 + Math.random() * 0.1 }); break;
      // vanilla SweetBerryBushBlock: volume 1, pitch 0.8-1.2.
      case 'pickBerries': this.sfx('berries.pick', { ...at, pitch: 0.8 + Math.random() * 0.4 }); break;
      case 'doorClose': this.sfx('door.close', { ...at, pitch: 0.9 + Math.random() * 0.1 }); break;
      case 'doorBang': this.sfx('door.bang', { ...at, volume: 2, pitch: Game.jitter(0.2) }); break;
      case 'doorBreak': this.sfx('door.break', { ...at, volume: 2, pitch: Game.jitter(0.2) }); break;
      case 'equip': {
        const sound = ({ leather: 'leather', chainmail: 'chain', iron: 'iron', golden: 'gold', diamond: 'diamond' } as Record<string, string>)[id ?? ''];
        if (sound) this.sfx(`armor.equip_${sound}` as SoundName, at);
        break;
      }
      // vanilla AbstractArrow.onHitBlock: volume 1, pitch 1.2 / (r * 0.2 + 0.9).
      // vanilla BowItem.releaseUsing: entity.arrow.shoot, pitch 1 / (r * 0.4 + 1.2) + power / 2.
      case 'bowShoot': this.sfx('bow.shoot', { ...at, volume: 1, pitch: 1 / (Math.random() * 0.4 + 1.2) + (power ?? 1) * 0.5 }); break;
      // Crossbows borrow sounds until they get their own: creaking wood, the arrow clicking in, and a deeper twang.
      case 'crossbowLoad': this.sfx(power === 2 ? 'arrow.hit' : 'dig.wood', { ...at, volume: power === 2 ? 0.6 : 0.35, pitch: power === 2 ? 1.6 : power === 1 ? 1.75 : 1.45 }); break;
      // vanilla block.anvil.land and break: a clang of iron stands in for them.
      case 'anvilLand': this.sfx('armor.equip_iron', { ...at, volume: 1, pitch: 0.5 + Math.random() * 0.1 }); this.sfx('dig.stone', { ...at, volume: 0.6, pitch: 0.7 }); break;
      // vanilla block.anvil.use, grindstone.use and enchantment_table.use have no sounds of their own here yet.
      case 'anvilUse': this.sfx('armor.equip_iron', { ...at, volume: 1, pitch: 0.7 + Math.random() * 0.1 }); this.sfx('dig.stone', { ...at, volume: 0.4, pitch: 1.3 }); break;
      case 'brew': this.sfx('fizz', { ...at, volume: 0.3, pitch: 1.5 }); this.sfx('bucket.fill', { ...at, volume: 0.5, pitch: 1.7 + Math.random() * 0.2 }); break;
      case 'grind': this.sfx('dig.gravel', { ...at, volume: 0.7, pitch: 1.4 }); this.sfx('dig.stone', { ...at, volume: 0.5, pitch: 1.7 }); break;
      case 'enchant': this.sfx('xp.pickup', { ...at, volume: 0.7, pitch: 0.5 }); this.sfx('xp.level', { ...at, volume: 0.35, pitch: 1.35 + Math.random() * 0.1 }); break;
      // vanilla block.smithing_table.use has no sound of its own here yet.
      case 'smith': this.sfx('armor.equip_iron', { ...at, volume: 1, pitch: 0.9 + Math.random() * 0.1 }); break;
      case 'anvilBreak': this.sfx('tool.break', { ...at, volume: 1, pitch: 0.6 }); break;
      case 'crossbowShoot': this.sfx('bow.shoot', { ...at, volume: 1, pitch: 0.9 + Math.random() * 0.1 }); break;
      case 'arrowHit': this.sfx('arrow.hit', { ...at, volume: 1, pitch: 1.2 / (Math.random() * 0.2 + 0.9) }); break;
      // vanilla Player.attack sounds: volume 1, pitch 1 (the player's own sound source).
      case 'attackStrong': this.sfx('attack.strong', at); break;
      case 'attackWeak': this.sfx('attack.weak', at); break;
      case 'attackCrit': this.sfx('attack.crit', at); break;
      case 'attackSweep': this.sfx('attack.sweep', at); break;
      case 'attackKnockback': this.sfx('attack.knockback', at); break;
      case 'attackNoDamage': this.sfx('attack.nodamage', at); break;
      // vanilla item.shield.block (volume 1, pitch 0.8-1.2) and item.shield.break: wood knocks and tool breaks stand in for them.
      case 'shieldBlock': this.sfx('dig.wood', { ...at, volume: 1, pitch: 0.8 + Math.random() * 0.4 }); break;
      case 'shieldBreak': this.sfx('tool.break', { ...at, volume: 0.8, pitch: 0.8 + Math.random() * 0.4 }); break;
    }
  }

  /** Another player did something, or something happened to them. */
  private playerEvent(id: number, ev: PlayerEvent): void {
    this.others.event(id, ev);
    const at = this.others.positionOf(id);
    if (!at) return;
    if (ev === 'hurt') this.sfx('hurt', { x: at.x, y: at.y + 1, z: at.z, pitch: Game.jitter(0.2) });
    if (ev === 'crit') this.critBurst(at.x, at.y, at.z, 0.6, at.height);
  }

  /** vanilla crit emitter: bursts of crit stars flying out of a body. */
  private critBurst(x: number, y: number, z: number, width: number, height: number): void {
    for (let i = 0; i < 16; i++) {
      const vx = Math.random() * 2 - 1, vy = Math.random() * 2 - 1, vz = Math.random() * 2 - 1;
      if (vx * vx + vy * vy + vz * vz > 1) continue;
      this.particles.crit(x + vx * width / 4, y + height * 0.5 + vy * height / 4, z + vz * width / 4, vx, vy + 0.2, vz);
    }
  }

  /** The picture of the bow or crossbow being drawn right now, or null. */
  drawnLook(): string | null { return this.interaction.eating === null || this.interaction.useKind === 'spear' ? null : drawnLook(this.interaction.usingItem, this.interaction.eating, false, this.useTicks()); }

  /** Everything cooling down, with how much is left. */
  cooling(): Map<string, number> {
    const out = new Map<string, number>();
    for (const id of this.cooldowns.keys()) {
      const left = this.cooldownLeft(id);
      if (left > 0) out.set(id, left); else this.cooldowns.delete(id);
    }
    return out;
  }

  /** How much of an item's cooldown is left, 1 down to 0 (vanilla ItemCooldowns.getCooldownPercent). */
  cooldownLeft(item: string, a = 0): number {
    const c = this.cooldowns.get(item);
    return c ? Math.max(0, Math.min(1, (c.until - this.ticks - a) / c.total)) : 0;
  }

  /** What the selection frame goes round: a fence with its rails, stairs, a wall; or the block's own box. */
  private outlineBox(t: { x: number; y: number; z: number; block: number }): [number, number, number, number, number, number] {
    return IS_SHAPED[t.block] ? boundsOf(shapeAt(this.world, t.block, t.x, t.y, t.z, false)) : B.getBlock(t.block).selectionBox;
  }

  /** Violet sparks where something came or went by ender magic (vanilla EnderMan entity event 46). */
  private blinkMotes(x: number, y: number, z: number, height: number): void {
    for (let i = 0; i < 48; i++) {
      const g = () => (Math.random() - 0.5) * 0.4;
      this.particles.portal(x + (Math.random() - 0.5) * 0.8, y + Math.random() * height, z + (Math.random() - 0.5) * 0.8, g(), g(), g());
    }
  }

  /** Sounds and particles of a mob event (vanilla volumes and pitches). */
  private mobEvent(id: number, ev: MobEvent): void {
    const at = this.mobs.positionOf(id);
    if (ev === 'blink' && at) this.blinkMotes(at.x, at.y, at.z, MOBS[at.type].height);
    this.mobs.event(id, ev);
    if (!at) return;
    const type = at.type;
    const voice = VOICES[type].voice;
    // vanilla getSoundVolume (cows 0.4) and getVoicePitch ((r - r) * 0.2 + 1, babies 1.5).
    const volume = ANIMAL_SOUNDS[type];
    const pitch = (Game.jitter(0.2) + (at.baby ? 0.5 : 0)) * VOICES[type].pitch;
    const pos = { x: at.x, y: at.y + MOBS[type].height * 0.5, z: at.z };
    switch (ev) {
      case 'hurt': if (voice) this.sfx(`${voice}.hurt`, { ...pos, volume, pitch }); break;
      // vanilla LivingEntity.breakItem: entity.item.break at 0.8, pitch 0.8-1.2.
      case 'itemBreak': this.sfx('tool.break', { ...pos, volume: 0.8, pitch: 0.8 + Math.random() * 0.4 }); break;
      case 'death': if (voice) this.sfx(`${voice}.death`, { ...pos, volume, pitch }); break;
      case 'ambient': if (voice) this.sfx(`${voice}.say`, { ...pos, volume, pitch }); break;
      // vanilla level events 1040/1041 (converted_to_drowned, husk converted_to_zombie): its new voice, loud and low.
      case 'converted': if (voice) this.sfx(`${voice}.say`, { ...pos, volume: 2, pitch: 0.8 + Math.random() * 0.2 }); break;
      case 'shear': this.sfx('sheep.shear', { ...pos, volume: 1, pitch: 1 }); break;
      case 'egg': this.sfx('chicken.egg', { ...pos, volume: 1, pitch: Game.jitter(0.2) }); break;
      // vanilla AbstractSkeleton.performRangedAttack: volume 1, pitch 1 / (r * 0.4 + 0.8).
      case 'shoot': this.sfx('bow.shoot', { ...pos, volume: 1, pitch: 1 / (Math.random() * 0.4 + 0.8) }); break;
      case 'eatItem': {
        // vanilla Fox entity event 45: crumbs of what it is eating, at its mouth.
        const at2 = this.mobs.mouthOf(id);
        if (!at2) break;
        this.sfx('eat', { ...pos, volume: 1, pitch: Game.jitter(0.2) });
        const fwd = new THREE.Vector3(-Math.sin(at2.yaw), 0, -Math.cos(at2.yaw));
        const right = new THREE.Vector3(Math.cos(at2.yaw), 0, -Math.sin(at2.yaw));
        // itemBurst places crumbs 0.6 ahead of and about 0.5 below the eyes it is given.
        const eye = new THREE.Vector3(at2.x, at2.y + 0.5, at2.z).addScaledVector(fwd, -0.6);
        this.particles.itemBurst(at2.item, 8, eye, fwd, right, new THREE.Vector3(0, 1, 0));
        break;
      }
      case 'fed': this.sfx('eat', { ...pos, volume: 0.8, pitch: Game.jitter(0.2) }); break;
      case 'ink':
        // vanilla Squid.spawnInk: a cloud of dark puffs behind it.
        for (let i = 0; i < 30; i++) {
          const s = 0.3 + Math.random() * 0.6, up = Math.random() * 0.6 - 0.3, f = Math.random() * Math.PI * 2;
          this.particles.smoke(at.x, at.y + 0.4, at.z, Math.cos(f) * s * 0.12, up * 0.12, Math.sin(f) * s * 0.12, true);
        }
        break;
      case 'spit': {
        // vanilla LlamaSpit.recreateFromPacket: a spray of seven droplets along its way.
        const { yaw } = at;
        for (let i = 0; i < 7; i++) {
          const d = 0.4 + 0.1 * i, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          this.particles.poof(at.x + fx * 0.95, at.y + MOBS[type].eyeHeight * (at.baby ? MOBS[type].babyScale : 1), at.z + fz * 0.95, fx * d * 0.35, 0, fz * d * 0.35);
        }
        break;
      }
      case 'sulk':
      case 'tameFail':
        // vanilla TamableAnimal.spawnTamingParticles(false): 7 puffs of smoke.
        for (let i = 0; i < 7; i++) {
          this.particles.smoke(at.x + (Math.random() * 2 - 1) * MOBS[type].width, at.y + Math.random() * MOBS[type].height + 0.5, at.z + (Math.random() * 2 - 1) * MOBS[type].width);
        }
        break;
      case 'tamed':
      case 'love':
      case 'heart': {
        // vanilla Animal.handleEntityEvent(18): 7 hearts around the body; in love, one every half second.
        const d = MOBS[type], k = at.baby ? d.babyScale : 1;
        for (let i = ev === 'heart' ? 1 : 7; i > 0; i--) {
          const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.02;
          this.particles.heart(at.x + (Math.random() * 2 - 1) * d.width * k, at.y + Math.random() * d.height * k + 0.5, at.z + (Math.random() * 2 - 1) * d.width * k, g(), g(), g());
        }
        break;
      }
      case 'happy':
      case 'angry':
        // vanilla Villager.addParticlesAroundSelf: five over its head and shoulders.
        for (let i = 0; i < 5; i++) {
          const w = MOBS[type].width, x = at.x + (Math.random() * 2 - 1) * w, y = at.y + 1 + Math.random() * MOBS[type].height * (at.baby ? MOBS[type].babyScale : 1), z = at.z + (Math.random() * 2 - 1) * w;
          if (ev === 'happy') this.particles.happy(x, y, z); else this.particles.angry(x, y, z);
        }
        break;
      case 'cure':
        // vanilla zombie_villager.cure, a hiss as the apple takes.
        this.sfx('fizz', { ...pos, volume: 1, pitch: 0.7 + Math.random() * 0.4 });
        for (let i = 0; i < 12; i++) this.particles.effect(at.x + Math.random() - 0.5, at.y + Math.random() * 2, at.z + Math.random() - 0.5, 0xf2c230);
        break;
      case 'grow':
        // vanilla AgeableMob.forcedAgeTimer: green sparkles around a fed baby for 2 seconds.
        this.growFx.set(id, 40);
        break;
      case 'crit': {
        this.critBurst(at.x, at.y, at.z, MOBS[type].width, MOBS[type].height);
        break;
      }
    }
  }

  private sfx(name: SoundName, o?: PlayOptions): void {
    this.sound?.play(name, o);
  }

  /**
   * A block's sound (vanilla SoundType): `dig` for breaking and placing,
   * `step` for footsteps, mining hits and landing. Glass and ice break with
   * their own shatter but otherwise use the stone sounds, as in vanilla.
   */
  private blockSound(id: number, kind: 'dig' | 'step' | 'break'): SoundName {
    const m = soundTypeOf(id);
    if (m === 'glass') return kind === 'break' ? 'glass.break' : `${kind === 'step' ? 'step' : 'dig'}.stone`;
    return `${kind === 'step' ? 'step' : 'dig'}.${m}`;
  }

  /** Vanilla's usual random pitch spread: 1 + (r - r) * spread. */
  private static jitter(spread: number): number {
    return 1 + (Math.random() - Math.random()) * spread;
  }

  /** World light at a position as (sky, block) in 0..1 for entity and hand lighting. */
  lightAt(x: number, y: number, z: number): [number, number] {
    const bx = Math.floor(x), bz = Math.floor(z);
    let by = Math.floor(y);
    // Inside an opaque block (break particles, a sheep's grass turning to dirt) use the light just above it.
    if (B.IS_OPAQUE[this.world.getBlock(bx, by, bz)]) by++;
    return [this.world.getSkyLight(bx, by, bz) / 15, this.world.getBlockLight(bx, by, bz) / 15];
  }

  /** The page is in the background, where nothing is drawn: the player still falls, sinks and is hit. */
  background(seconds: number): void {
    if (!this.link || this.state === 'closed' || this.state === 'loading') return;
    for (let n = Math.min(40, Math.round(seconds / TICK_SECONDS)); n > 0; n--) { this.tick(); this.link.flush(); }
  }

  /** Per-frame update. dt in seconds. */
  frame(dt: number): void {
    if (this.state === 'closed' || this.state === 'loading') return;
    if (!this.freezeAnimation) this.time += dt;
    const s = this.settings();
    // The world keeps running behind the inventory and the death screen (only pausing stops it).
    const simulating = !!this.link || this.state === 'playing' || this.state === 'inventory' || this.state === 'dead' || this.state === 'sleeping';
    if (this.state === 'playing') {
      const [dyaw, dpitch] = this.input.takeLook();
      this.yaw -= dyaw * DEG;
      this.pitch = Math.max(-89.9 * DEG, Math.min(89.9 * DEG, this.pitch - dpitch * DEG));
      this.handleHotbarInput();
      // Every queued jump press counts, timed when it happened (not per frame).
      for (let at = this.input.consumeTime('jump'); at !== null; at = this.input.consumeTime('jump')) {
        this.jumpQueued = true;
        if (this.mode !== 'creative') continue;
        if (at - this.lastJumpPress < 350) {
          this.physics.flying = !this.physics.flying;
          // Both presses within one frame: still on the ground, so jump off it (vanilla LocalPlayer.aiStep).
          this.physics.vy = this.physics.flying && this.physics.onGround ? JUMP_VELOCITY : 0;
          this.hooks.onFlyingChanged(this.physics.flying);
          this.lastJumpPress = -1e9;
        } else this.lastJumpPress = at;
      }
      if (this.spectating) {
        // Nothing to drop while spectating: swallow the presses.
        while (this.input.consume('drop') || this.input.consume('dropAll')) continue;
      }
      while (this.input.consume('drop')) { this.send({ t: 'drop', all: false }); this.hand.swingHand(); }
      while (this.input.consume('dropAll')) { this.send({ t: 'drop', all: true }); this.hand.swingHand(); }
    } else {
      this.input.takeLook();
    }
    if (simulating) {
      this.acc += Math.min(dt, 0.25);
      while (this.acc >= TICK_SECONDS) {
        this.tick();
        this.acc -= TICK_SECONDS;
        // Each tick by itself: the server counts them.
        this.link?.flush();
      }
    }

    // Camera (interpolated between physics ticks).
    const a = simulating ? this.acc / TICK_SECONDS : 1;
    this.partialTick = simulating ? a : 0;
    const px = this.prev.x + (this.physics.x - this.prev.x) * a;
    const py = this.prev.y + (this.physics.y - this.prev.y) * a;
    const pz = this.prev.z + (this.physics.z - this.prev.z) * a;
    const cam = this.renderer.camera;
    const dead = this.state === 'dead';
    // Dying: the view sinks and rolls over (vanilla bobHurt death tilt).
    const deathT = dead ? Math.min(this.deathTicks + a, 20) : 0;
    cam.position.set(px, py + this.eyeAt(a) - (dead ? 1.3 * Math.min(1, deathT / 20) : 0), pz);
    cam.rotation.set(this.pitch, this.yaw, 0);
    const bed = this.sleeping;
    if (bed) {
      // Lying in bed (vanilla Camera.setup): eyes 0.2 above the body plus 0.3, looking level along the bed to its foot.
      const [fx, fz] = B.FACING_STEP[bed.facing];
      cam.position.set(bed.x + 0.5, bed.y + 0.6875 + 0.2 + 0.3, bed.z + 0.5);
      cam.rotation.set(0, Math.atan2(fx, fz), 0);
    }
    // Hurt shake, death roll and view bobbing (vanilla bobHurt + bobView, applied in view space).
    const hurt = this.hurtTime > 0 ? Math.max(0, (this.hurtTime - a) / 10) : 0;
    const walked = this.bobPhase + (this.bobPhase - this.prevBobPhase) * a;
    const bobOn = s.viewBobbing && !this.physics.flying;
    const bobAmt = bobOn ? this.prevBobAmount + (this.bobAmount - this.prevBobAmount) * a : 0;
    if (!bed && (dead || hurt > 0 || bobAmt > 0)) {
      viewBob(this.shake.identity(), hurt, this.hurtDir, dead ? deathT : 0, walked, dead ? 0 : bobAmt);
      cam.updateMatrix();
      cam.matrix.multiply(this.shake.invert());
      cam.matrix.decompose(cam.position, cam.quaternion, cam.scale);
    }
    // vanilla AbstractClientPlayer.getFieldOfViewModifier: drawing a bow narrows the view by up to 15%.
    let bowZoom = 1;
    if (this.interaction.useKind === 'bow' && s.fovEffects) {
      const f = Math.min(1, (this.interaction.eating ?? 0) / 20);
      bowZoom = 1 - f * f * 0.15;
    }
    // vanilla: the view widens and narrows with walking speed, (speed / walk + 1) / 2 (slowness narrows it).
    const speedFov = s.fovEffects && !this.physics.flying ? ((this.stats.speed ?? 1) + 1) / 2 : 1;
    const targetFov = s.fov * (s.fovEffects && this.physics.sprinting ? 1.1 : 1) * (s.fovEffects && this.physics.flying && this.physics.sprinting ? 1.05 : 1) * bowZoom * speedFov;
    this.fovBoost += (targetFov / s.fov - this.fovBoost) * Math.min(1, dt * 10);
    // Vanilla getFov: water or lava at the eyes narrows the view to 6/7 (scaled by FOV effects).
    const fluidFov = this.env.submerged !== 'none' && s.fovEffects ? 6 / 7 : 1;
    this.renderer.setFov(s.fov * this.fovBoost * fluidFov);
    // vanilla: nausea eases in and out, and the view stretches and spins.
    this.nausea = Math.max(0, Math.min(1, this.nausea + (this.stats.effects.includes('nausea') ? dt / 7.5 : -dt)));
    // vanilla: a portal does the same to the view, spinning faster.
    this.portalView = this.portalWas + (this.portalNow - this.portalWas) * a;
    this.renderer.setNausea(Math.max(this.nausea, this.portalView), (this.ticks + a) * (this.nausea > 0 ? 7 : 20) * DEG);

    // Targeting and interaction.
    const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const ex = px, ey = py + this.eyeAt(a), ez = pz;
    this.interaction.updateTarget(ex, ey, ez, dir.x, dir.y, dir.z);
    if (this.state === 'playing' && !this.held && !this.trip) {
      this.interaction.frame(this.input);
      this.interaction.updateTarget(ex, ey, ez, dir.x, dir.y, dir.z);
    }
    this.link?.flush(); // a click does not wait for the next tick
    const t = this.interaction.target;
    const stalk = !!t && !!B.BAMBOO_STATE[t.block];
    this.renderer.setOutline(t ? this.outlineBox(t) : null, t ? t.x + (stalk ? B.bambooShiftX(t.x, t.z) : 0) : 0, t?.y, t ? t.z + (stalk ? B.bambooShiftZ(t.x, t.z) : 0) : 0);
    const b = this.interaction.breaking;
    if (b) {
      const block = this.world.getBlock(b.x, b.y, b.z), cane = !!B.BAMBOO_STATE[block];
      this.renderer.setCrack(this.interaction.crackStage(), b.x + (cane ? B.bambooShiftX(b.x, b.z) : 0), b.y, b.z + (cane ? B.bambooShiftZ(b.x, b.z) : 0), this.outlineBox({ x: b.x, y: b.y, z: b.z, block }));
    } else this.renderer.setCrack(-1);
    this.updateEnvironment(dt, cam.position);
    this.items.update(a, cam);
    this.orbs.update(a);
    this.books.update(a, cam.position.x, cam.position.y, cam.position.z);
    this.arrows.update(a);
    this.bobbers.update(a, cam, (owner, off) => (owner === this.playerId ? this.ownRodTip(cam, off, a) : this.others.rodTip(owner, off, a)));
    this.mobs.shadows = s.entityShadows;
    this.mobs.mount = this.mount && { id: this.mount.id, steer: this.steering && !this.rises, yaw: this.yaw, pitch: this.pitch };
    this.mobs.lookedAt = this.interaction.entityTarget?.id ?? null;
    this.others.update(a, cam.position.x, cam.position.y, cam.position.z, this.mobs.guests);
    {
      // vanilla Player.getRopeHoldPosition in first person: low, a little to the right, just ahead.
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      this.mobs.leadHand = { id: this.playerId, x: cam.position.x + c * 0.5 - s * 0.8, y: cam.position.y - 0.55, z: cam.position.z - s * 0.5 - c * 0.8 };
    }
    this.mobs.update(a, cam.position.x, cam.position.y, cam.position.z);
    this.particles.update(a);

    // Streaming.
    this.stream(this.chunkX(), this.chunkZ());
    this.chunkRenderer.setCenter(this.chunkX(), this.chunkZ());
    this.chunkRenderer.update(4);
    this.chunkRenderer.cull(cam.position.x, cam.position.y, cam.position.z);

    if (performance.now() - this.lastAutosave > AUTOSAVE_MS) {
      this.lastAutosave = performance.now();
      if (this.storage) void this.save().then(() => this.hooks.toast('World saved')).catch((e) => console.error('Autosave failed', e));
    }
    // First-person hand (hidden in bed, like vanilla).
    this.hand.visible = !dead && !bed && !this.spectating;
    this.hand.unseen = !!this.effects.get('invisibility');
    this.hand.setView(this.yaw, this.pitch);
    // Drinking uses the eating pose (vanilla UseAnim.DRINK shares applyEatTransform).
    this.hand.setUse(this.interaction.eating, this.useTicks(), ({ bow: 'bow', crossbow: 'crossbow', block: 'block', spear: 'spear', eat: 'eat', drink: 'eat' } as const)[this.interaction.useKind ?? 'eat'], this.interaction.usingHand);
    const eye = this.lightAt(px, py + this.eyeAt(a), pz);
    this.hand.setAttackStrength(this.interaction.attackStrength(1));
    this.hooks.onAttackStrength?.(this.state === 'playing' ? this.interaction.attackStrength(0) : 1, this.state === 'playing' && this.interaction.fullHitReady());
    // Vanilla draws the hand at 70 degrees whatever the FOV setting; inside water or lava it narrows (fovEffectScale).
    const handFov = HAND_FOV * (this.env.submerged !== 'none' && s.fovEffects ? 6 / 7 : 1);
    this.updateSound(cam.position);
    this.decor.frame(this.partialTick);
    this.renderer.render(this.time, (gl) => this.hand.render(gl, {
      a, bobPhase: walked, bob: bobAmt, hurt, hurtDir: this.hurtDir, light: eye, fov: handFov, aspect: this.renderer.camera.aspect,
    }));
  }

  /**
   * Weather levels, biome-blended sky, fog inside fluids and precipitation
   * around the camera.
   */
  private updateEnvironment(dt: number, eye: THREE.Vector3): void {
    const w = this.weather;
    const step = dt * 0.2; // vanilla: 0.01 per tick
    w.rain = Math.max(0, Math.min(1, w.rain + (w.raining ? step : -step)));
    w.thunder = Math.max(0, Math.min(w.rain, w.thunder + (w.thundering ? step : -step)));
    const env = this.env;
    env.rain = w.rain;
    env.thunder = w.thunder;
    env.dayTime = this.dayTime + this.partialTick;
    env.flash = this.lightning.flash > 0 ? Math.min(1, this.lightning.flash - this.partialTick) : 0;

    // Is the eye inside a fluid? Fluid fills its cell up to its surface, or fully under more of it.
    const ex = Math.floor(eye.x), ey = Math.floor(eye.y), ez = Math.floor(eye.z);
    const id = this.world.getBlock(ex, ey, ez);
    const kind = B.FLUID_KIND[id];
    let submerged: Environment['submerged'] = 'none';
    if (kind) {
      const full = B.FLUID_KIND[this.world.getBlock(ex, ey + 1, ez)] === kind;
      if (eye.y - ey < (full ? 1 : fluidSurface(id))) submerged = kind === B.FLUID_WATER ? 'water' : 'lava';
    }
    env.submerged = submerged;

    env.nightVision = this.effects.nightVision(this.partialTick);
    env.blindness = this.spectating ? 0 : this.effects.blindness(this.partialTick);

    // Biome colours blended over a 5x5 grid of 4-block cells around the camera (vanilla blends this way).
    if (--this.envRefresh <= 0) {
      this.envRefresh = 10;
      let sr = 0, sg = 0, sb = 0, wr = 0, wg = 0, wb = 0, fr = 0, fg = 0, fb = 0, hr = 0, hg = 0, hb = 0, n = 0;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const x = ex + dx * 4, z = ez + dz * 4;
        const c = this.world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
        if (!c) continue;
        const b = biomeById(c.getBiome(x & 15, z & 15));
        sr += b.skyColor >> 16; sg += (b.skyColor >> 8) & 255; sb += b.skyColor & 255;
        wr += b.waterColor >> 16; wg += (b.waterColor >> 8) & 255; wb += b.waterColor & 255;
        fr += b.waterFogColor >> 16; fg += (b.waterFogColor >> 8) & 255; fb += b.waterFogColor & 255;
        hr += b.fogColor >> 16; hg += (b.fogColor >> 8) & 255; hb += b.fogColor & 255;
        n++;
      }
      if (n > 0) {
        const pack = (r: number, g: number, b: number) => (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
        env.skyColor = pack(sr, sg, sb);
        env.waterColor = pack(wr, wg, wb);
        env.waterFogColor = pack(fr, fg, fb);
        const here = this.world.dimension;
        env.enclosed = here.hasSkyLight ? null : { haze: pack(hr, hg, hb), ambient: here.ambientLight };
      }
    }
    this.renderer.setEnvironment(env);
    const s = this.settings();
    this.clouds.group.visible = s.clouds && !env.enclosed && submerged === 'none' && env.blindness === 0;
    if (this.clouds.group.visible) {
      // Vanilla getCloudColor: clouds darken to a tenth of their brightness at night.
      const dayF = skyBrightness(timeOfDay(env.dayTime));
      this.clouds.update(eye.x, eye.y, eye.z, this.time, (dayF * 0.9 + 0.1) * (1 - w.thunder * 0.3), w.rain, this.renderer.uniforms.uFogColor.value);
    }
    this.precipitation.update(this.precipitationSource, eye.x, eye.y, eye.z, submerged === 'none' && !env.enclosed ? w.rain : 0, this.time, 0.35 + 0.65 * this.renderer.uniforms.uDaylight.value);
  }

  /** Client view of where rain or snow falls: the biome at each column's surface. */
  private precipitationSource = {
    kindAt: (x: number, z: number): 0 | 1 | 2 => {
      const c = this.world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
      if (!c) return 0;
      const b = biomeById(c.getBiome(x & 15, z & 15));
      if (b.precipitation === 'none') return 0;
      return isColdAt(b, c.getHeight(x & 15, z & 15)) ? 2 : 1;
    },
    floorAt: (x: number, z: number): number => this.world.getHeight(x, z),
  };

  private handleHotbarInput(): void {
    const inv = this.inventory;
    let slot = inv.selected;
    if (this.input.hotbarSelect !== null) { slot = this.input.hotbarSelect; this.input.hotbarSelect = null; }
    if (this.input.hotbarScroll !== 0 && this.spectating) {
      // vanilla MouseHandler.onScroll: a spectator's wheel changes flying speed by 0.005 a notch, 0 to 0.2.
      const p = this.physics;
      p.flySpeed = Math.min(0.2, Math.max(0, (p.flySpeed ?? 0.05) - this.input.hotbarScroll * 0.005));
      this.input.hotbarScroll = 0;
    }
    if (this.spectating) { this.input.hotbarSelect = null; return; } // no hotbar while spectating
    if (this.input.hotbarScroll !== 0) {
      slot = (((slot + this.input.hotbarScroll) % 9) + 9) % 9;
      this.input.hotbarScroll = 0;
    }
    if (slot !== inv.selected) this.selectSlot(slot);
  }

  /** Put what both hands hold into the first-person view. */
  private showHands(): void {
    const inv = this.inventory, main = inv.slots[inv.selected], off = inv.offhand;
    this.hand.setItem(main?.item ?? null, 'main', !!main?.loaded, glints(main), main?.lodestone);
    this.hand.setItem(off?.item ?? null, 'off', !!off?.loaded, glints(off), off?.lodestone);
  }

  selectSlot(slot: number): void {
    if (slot < 0 || slot > 8) return;
    this.inventory = { ...this.inventory, selected: slot };
    this.showHands();
    this.send({ t: 'selectSlot', slot });
    this.hooks.onInventory(this.inventory);
  }

  /** Fixed 20 Hz simulation step. */
  private tick(): void {
    this.ticks++;
    // What is drawn slides from last tick's places to the ones the server sends now: remember those first.
    this.items.tick();
    for (const b of this.items.fireballs()) this.particles.smoke(b.x, b.y + 0.5, b.z); // vanilla AbstractHurtingProjectile.tick
    this.orbs.tick();
    this.books.tick((x, y, z) => {
      const near = (o: { x: number; y: number; z: number }) => (o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 < 9;
      return near(this.physics) ? this.physics : this.others.near(near);
    }, this.physics.x, this.physics.z);
    this.arrows.tick();
    this.mobs.tick(this.physics);
    this.others.tick();
    if (this.mount) this.rideTick();
    if (this.link) this.link.tick(); else this.dimensions!.tick();
    this.onTick?.();
    this.particles.tick();
    // The player's own effect swirls (vanilla LivingEntity.tickEffects, one tick in four, in a 0.6 x 1.8 box).
    // Seen from inside the box, only those starting below the shoulders are made: one born at the eyes
    // would fill the view (they rise from below into sight, as in vanilla's first person).
    this.effects.tick();
    this.hazes.tick(this.physics.x, this.physics.z);
    this.bobbers.tick();
    this.hand.cast = this.bobbers.handOf(this.playerId);
    if (this.stats.effects.length && this.state === 'playing' && Math.random() < (this.effects.get('invisibility') ? 1 / 15 : 0.25)) {
      const c = effectColour(this.effects.all.map((e) => [e.id, e]));
      const p = this.physics;
      if (c !== null) this.particles.effect(p.x + (Math.random() * 2 - 1) * 0.3, p.y + Math.random() * 1.0, p.z + (Math.random() * 2 - 1) * 0.3, c);
    }
    for (const [id, left] of this.growFx) {
      const at = this.mobs.positionOf(id);
      if (!at || left <= 0) { this.growFx.delete(id); continue; }
      this.growFx.set(id, left - 1);
      if (left % 4 !== 0) continue;
      const d = MOBS[at.type], k = at.baby ? d.babyScale : 1;
      this.particles.happy(at.x + (Math.random() * 2 - 1) * d.width * k, at.y + 0.5 + Math.random() * d.height * k, at.z + (Math.random() * 2 - 1) * d.width * k);
    }
    this.lightning.tick();
    this.decor.tick(this.physics.x, this.physics.y + 1.6, this.physics.z);
    this.tickDiscs();
    if (this.link ? this.link.info.server.rules.mode !== 'arena' : !this.server.sim.still) this.dayTime++;
    setLiveView({ x: this.physics.x, z: this.physics.z, yaw: this.yaw, dimension: this.world.dimension.id, spawn: this.compassAt, time: this.dayTime });
    tickLive();
    liveIcons();
    this.gameTime++;
    this.ambient.tick(this.physics.x, this.physics.y + 1, this.physics.z);
    this.hand.tick();
    if (this.hurtTime > 0) this.hurtTime--;
    const p = this.physics;
    this.prev = { x: p.x, y: p.y, z: p.z };
    this.portalWas = this.portalNow;
    if (this.trip) { this.portalWas = this.portalNow = 0; this.travelled(this.trip); if (this.trip) return; }
    // vanilla LocalPlayer.handlePortalTransitionEffect: full after four seconds, gone in one. What has just brought someone here leaves them alone.
    const inPortal = this.state !== 'dead' && !this.spectating && !this.mount && !!touchedPortal(this.world, p, PLAYER_WIDTH, poseHeight(p.crouching));
    if (!inPortal) this.fresh = false;
    this.portalNow = Math.max(0, Math.min(1, this.portalNow + (inPortal && !this.fresh ? 0.0125 : -0.05)));
    if (this.state === 'dead') { this.deathTicks++; return; }
    if (this.sleeping) {
      if (this.sleepTimer < 100) this.sleepTimer++;
      // Lie still; the server ignores positions while we sleep but still wants the view direction.
      this.send({ t: 'move', x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch, onGround: true, flying: false, tp: this.teleportId });
      return;
    }
    if (this.sleepTimer >= 100 && ++this.sleepTimer >= 110) this.sleepTimer = 0;
    if (this.mount) {
      // Carried along: the server moves the mount and puts us on it.
      const s = this.mobs.seatOf(this.mount.id, this.mount.seat);
      if (s) { p.x = s.x; p.y = s.y - RIDER_SINK; p.z = s.z; }
      p.vx = p.vy = p.vz = 0;
      p.crouching = p.sprinting = false;
      p.onGround = true;
      p.inWater = isInWater(this.world, p);
      this.jumpQueued = false;
      this.prevEyeH = this.eyeH;
      this.eyeH += (eyeHeight(false) - this.eyeH) * 0.5;
      this.prevBobAmount = this.bobAmount; this.bobAmount *= 0.6;
      this.prevBobPhase = this.bobPhase;
      this.useTick();
      return;
    }
    const wasFlying = p.flying;
    const creative = this.mode !== 'survival';
    const playing = this.state === 'playing' && !this.held;
    // Eating slows you to a fifth, and no sprint starts meanwhile, but one there is goes on; sprinting needs more than 6 food (vanilla).
    // (vanilla use_effects: a lowered spear slows nobody.)
    const using = this.interaction.eating !== null && this.interaction.useKind !== 'spear';
    const slow = using ? 0.2 : 1;
    // (vanilla LocalPlayer.canStartSprinting: nor does anyone blind start to.)
    const fed = creative || this.stats.food > 6, canSprint = fed && !using && !this.effects.get('blindness');
    // Freeze the player while the chunk they stand in is not loaded yet.
    if (this.world.isLoadedAt(p.x, p.z)) {
      if (this.mode !== 'spectator') this.pushFromMobs(p);
      among(this.backsUnder(p), () => tickPhysics(p, {
        forward: playing ? this.input.forward * slow : 0, strafe: playing ? this.input.strafe * slow : 0,
        jump: playing && (this.input.jump || this.jumpQueued),
        // Sneak descends while flying (vanilla); C still works too.
        descend: playing && (this.input.descend || (p.flying && this.input.sneak)),
        sneak: playing && this.input.sneak && !p.flying,
        sprint: playing && this.input.sprint && canSprint, sprintOn: playing && fed, yaw: this.yaw,
        speed: p.flying ? 1 : this.stats.speed ?? 1,
        strider: enchantLevel(this.inventory.armor?.[3], 'depth_strider'),
        soul: enchantLevel(this.inventory.armor?.[3], 'soul_speed'),
        grace: this.stats.effects.includes('dolphins_grace'),
        leap: this.effects.level('jump_boost'), slowFalling: this.stats.effects.includes('slow_falling'),
      }, this.world));
    }
    this.jumpQueued = false;
    this.prevEyeH = this.eyeH;
    this.eyeH += (eyeHeight(p.crouching) - this.eyeH) * 0.5;
    if (wasFlying !== p.flying) this.hooks.onFlyingChanged(p.flying);
    // View bobbing follows horizontal distance walked on the ground.
    this.prevBobAmount = this.bobAmount;
    const hd = Math.hypot(p.x - this.prev.x, p.z - this.prev.z);
    this.prevBobPhase = this.bobPhase;
    this.bobPhase += hd * 0.6;
    this.stepSounds(p, hd);
    const targetBob = p.onGround && !p.flying ? Math.min(0.1, hd) : 0;
    this.bobAmount += (targetBob - this.bobAmount) * 0.4;
    this.send({
      t: 'move', x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch, onGround: p.onGround, flying: p.flying,
      sprinting: p.sprinting, sneaking: p.crouching, jumped: p.jumped, tp: this.teleportId,
    });
    this.useTick();
  }

  /** How long what is in the hand takes to eat or drink. */
  private useTicks(): number {
    if (this.interaction.useKind === 'crossbow') return loadTicks(this.interaction.usingHand === 'off' ? this.inventory.offhand : this.inventory.slots[this.inventory.selected]);
    return getItem(this.interaction.usingItem ?? '')?.food?.ticks ?? 32;
  }

  /** Mining, eating and the like, once a tick. */
  private useTick(): void {
    if (this.state === 'playing' && !this.spectating && !this.held) this.interaction.tick(this.input);
    // Crumbs while eating: every 4 ticks once 7 ticks in (vanilla shouldTriggerItemUseEffects).
    if (this.interaction.useKind === 'drink' && this.interaction.eating !== null) {
      // Gulps every 4 ticks (vanilla: entity.generic.drink, volume 0.5, pitch 0.9-1.0).
      const remaining = 32 - this.interaction.eating;
      if (remaining <= 25 && remaining > 0 && remaining % 4 === 0) this.sfx('drink', { volume: 0.5, pitch: 0.9 + Math.random() * 0.1 });
    }
    const eating = this.interaction.useKind === 'eat' ? this.interaction.eating : null;
    if (eating !== null) {
      this.eatingItem = this.interaction.usingItem ?? this.eatingItem;
      const remaining = this.useTicks() - eating;
      if (this.eatingItem && remaining <= 25 && remaining > 0 && remaining % 4 === 0) {
        this.itemParticles(this.eatingItem, 5);
        // Vanilla triggerItemUseEffects: the eating sound, volume 0.5 or 1, pitch 1 +- 0.2.
        this.sfx('eat', { volume: 0.5 + 0.5 * Math.floor(Math.random() * 2), pitch: Game.jitter(0.2) });
      }
    }
  }

  /** The mount obeys: the front seat of a saddled one. */
  private get steering(): boolean {
    const l = this.mount && this.mobs.lookOf(this.mount.id);
    if (!l || this.mount!.seat !== 0 || !(l.type === 'happy_ghast' ? l.extra?.body : l.extra?.saddle && MOBS[l.type].mount?.saddle)) return false;
    // A strider goes where it likes unless warped fungus is held out before it (vanilla Strider.getControllingPassenger).
    return l.type !== 'strider' || [this.inventory.slots[this.inventory.selected], this.inventory.offhand].some((s) => s?.item === 'blockbound:warped_fungus_on_a_stick');
  }

  /** Where the line leaves this player's own rod, in the first person (vanilla: a point on the near plane, moved by the swing). */
  private ownRodTip(cam: THREE.PerspectiveCamera, off: boolean, a: number): { x: number; y: number; z: number } {
    const swing = Math.sin(Math.sqrt(this.hand.swingAt(a)) * Math.PI), h = Math.tan(cam.fov * Math.PI / 360) * 0.685;
    const v = new THREE.Vector3((off ? -1 : 1) * 0.525 * h * cam.aspect, -0.13 * h, -0.685).applyEuler(new THREE.Euler(-swing * 0.7, (off ? -1 : 1) * swing * 0.5, 0));
    return v.applyMatrix4(cam.matrixWorld);
  }

  /** Jukeboxes that play, and for how many ticks yet. */
  private discs = new Map<string, { x: number; y: number; z: number; left: number }>();
  private tickDiscs(): void {
    for (const [k, d] of this.discs) {
      if (--d.left <= 0) { this.discs.delete(k); continue; }
      if (d.left % 20 === 0) this.particles.note(d.x + 0.5, d.y + 1.2, d.z + 0.5);
    }
  }

  /** On a happy ghast the jump key takes them up. */
  private get rises(): boolean { return !!this.mount && this.mobs.lookOf(this.mount.id)?.type === 'happy_ghast'; }

  /** Send the mount its rider's keys, charging a jump while the key is held (vanilla LocalPlayer.aiStep). */
  private rideTick(): void {
    const on = this.state === 'playing', jump = on && this.input.jump;
    let leap: number | undefined;
    if (this.steering && !this.rises) {
      if (this.leapTicks < 0 && ++this.leapTicks === 0) this.leapScale = 0;
      if (this.wasLeaping && !jump) { this.leapTicks = -10; leap = Math.floor(this.leapScale * 100); }
      else if (!this.wasLeaping && jump) { this.leapTicks = 0; this.leapScale = 0; }
      else if (this.wasLeaping) { this.leapTicks++; this.leapScale = this.leapTicks < 10 ? this.leapTicks * 0.1 : 0.8 + 2 / (this.leapTicks - 9) * 0.1; }
    } else this.leapScale = 0;
    this.wasLeaping = jump;
    this.send({ t: 'ride', ...(this.rises && jump ? { jump } : {}), forward: on ? this.input.forward : 0, strafe: on ? this.input.strafe : 0, sneak: on && this.input.sneak, sprint: on && this.input.sprint && (this.mode === 'creative' || this.stats.food > 6), yaw: this.yaw, pitch: this.pitch, leap });
  }

  /** The mount's health, and its jump charge while it can be steered, for the HUD. */
  mountHud(): { health: number; maxHealth: number; jump: number | null; resting: boolean } | null {
    const l = this.mount && !this.spectating ? this.mobs.lookOf(this.mount.id) : null;
    if (!l) return null;
    return { health: l.extra?.health ?? MOBS[l.type].maxHealth, maxHealth: l.extra?.maxHealth ?? MOBS[l.type].maxHealth, jump: this.steering && l.type !== 'strider' && l.type !== 'happy_ghast' ? Math.min(1, this.leapScale) : null, resting: !!l.extra?.dashWait };
  }

  /**
   * Opacity of the dark sleep overlay (vanilla Gui.renderSleepOverlay: deep
   * blue-black at 220/255 times sleepTimer/100, fading back out over 10 ticks).
   */
  sleepOverlay(): number {
    const t = this.sleepTimer + (this.sleepTimer > 0 ? this.partialTick : 0);
    if (t <= 0) return 0;
    const f = t > 100 ? 1 - (t - 100) / 10 : Math.min(1, t / 100);
    return Math.max(0, f) * (220 / 255);
  }

  /** Get out of bed (the "Leave Bed" button). */
  leaveBed(): void {
    if (this.sleeping) this.send({ t: 'leaveBed' });
  }

  /** Ask the server to respawn after death. */
  respawn(): void {
    this.send({ t: 'respawn' });
  }

  setState(s: GameState): void {
    this.state = s;
    if (s !== 'playing') {
      this.input.releaseAll();
      this.interaction.reset();
      this.send({ t: 'abortBreak' });
    }
    this.acc = 0;
  }

  /** Experience gathered in this life, shown as the score on the death screen. */
  get score(): number { return this.serverPlayer?.stats.xp.total ?? 0; }

  get playTime(): number {
    return this.playTimeBase + (performance.now() - this.sessionStart) / 1000;
  }

  /** Persist modified chunks, player and world info. Serialised: one save at a time. */
  async save(): Promise<void> {
    const storage = this.storage;
    if (!storage) return;
    if (this.saving) await this.saving.catch(() => undefined);
    const run = async () => {
      // Dropped items and furnaces are stored in their chunks.
      const dims = this.dimensions!, main = dims.main.server;
      dims.prepareSave();
      for (const c of this.streams.values()) await c.saveAll();
      if (this.serverPlayer) {
        // On the way they are still where they left from.
        const at = dims.travelling(this.playerId) || this.trip ? this.serverPlayer : this.physics;
        await storage.savePlayer(this.meta.id, {
          x: at.x, y: at.y, z: at.z, dimension: this.serverPlayer.dimension, portalWait: this.serverPlayer.portal.wait || undefined, yaw: this.yaw, pitch: this.pitch,
          flying: this.physics.flying, inventory: this.server.savedInventory(this.serverPlayer),
          stats: this.serverPlayer.stats.save(),
          spawnPoint: this.serverPlayer.spawnPoint, shoulders: this.serverPlayer.shoulders,
          gameMode: this.serverPlayer.gameMode !== this.meta.gameMode ? this.serverPlayer.gameMode : undefined,
        });
      }
      this.meta.weather = { ...main.sim.weather };
      this.meta.time = { ...main.sim.time };
      this.meta.trader = { ...main.mobs.traders.clock };
      this.meta.inhabited = Object.fromEntries(main.inhabited);
      this.meta.dimensions = dims.state();
      this.meta.difficulty = main.difficulty;
      this.meta.difficultyLocked = main.difficultyLocked;
      this.meta.lastPlayed = Date.now();
      this.meta.playTime = this.playTime;
      await storage.saveWorld(this.meta);
    };
    this.saving = run();
    try { await this.saving; } finally { this.saving = null; }
  }

  private *bodies() { yield* this.mobs.bodies(); yield* this.others.bodies(); }

  /** The backs of happy ghasts under this player's feet are ground to stand on; one that comes up under them lifts them. */
  private backsUnder(p: PhysicsState): Box[] {
    const out: Box[] = [];
    if (this.mode === 'spectator') return out;
    for (const b of this.mobs.bodies()) {
      const top = b.y + b.height;
      if (!b.back || p.y < top - 0.5 || p.y > top + 4 || Math.abs(p.x - b.x) > b.halfWidth + 1 || Math.abs(p.z - b.z) > b.halfWidth + 1) continue;
      if (p.y < top && p.vy <= 0 && Math.abs(p.x - b.x) < b.halfWidth + 0.3 && Math.abs(p.z - b.z) < b.halfWidth + 0.3) p.y = top;
      out.push(backOf(b.x, top, b.z, b.halfWidth));
    }
    return out;
  }

  /**
   * Mobs and other players push the player out of their bodies (vanilla LivingEntity.push
   * from the local player's pushEntities): 0.05 a tick, weaker the further
   * apart the centres are.
   */
  private pushFromMobs(p: PhysicsState): void {
    const h = 0.3, ht = p.crouching ? 1.5 : 1.8;
    for (const b of this.bodies()) {
      if (Math.abs(p.x - b.x) >= h + b.halfWidth || Math.abs(p.z - b.z) >= h + b.halfWidth || b.y >= p.y + ht || b.y + b.height <= p.y) continue;
      let dx = b.x - p.x, dz = b.z - p.z;
      let d = Math.max(Math.abs(dx), Math.abs(dz));
      if (d < 0.01) continue;
      d = Math.sqrt(d);
      const e = Math.min(1, 1 / d);
      dx = dx / d * e * 0.05; dz = dz / d * e * 0.05;
      p.vx -= dx; p.vz -= dz;
    }
  }

  /** Save and release all resources. */
  async close(): Promise<void> {
    const wasLoading = this.state === 'loading';
    this.state = 'closed';
    this.link?.close();
    this.sound?.stopLoops();
    // Saved or not, nothing of this world may stay behind: whoever asked hears of the failure once it is gone.
    try { if (!wasLoading) await this.save(); } finally { this.release(); }
  }

  private release(): void {
    this.pool.clearQueue();
    this.renderer.scene.remove(this.chunkRenderer.group);
    this.chunkRenderer.dispose();
    this.renderer.scene.remove(this.precipitation.mesh);
    this.precipitation.dispose();
    this.renderer.scene.remove(this.clouds.group);
    this.clouds.dispose();
    this.renderer.scene.remove(this.items.group);
    this.items.dispose();
    this.renderer.scene.remove(this.orbs.mesh);
    this.orbs.dispose();
    this.renderer.scene.remove(this.books.group);
    this.books.dispose();
    this.renderer.scene.remove(this.mobs.group);
    this.mobs.dispose();
    this.renderer.scene.remove(this.others.group);
    this.others.dispose();
    this.renderer.scene.remove(this.arrows.group);
    this.arrows.dispose();
    this.renderer.scene.remove(this.particles.mesh);
    this.renderer.scene.remove(this.lightning.group);
    this.lightning.clear();
    this.renderer.scene.remove(this.decor.group);
    this.renderer.scene.remove(this.bobbers.group);
    this.bobbers.dispose();
    this.decor.dispose();
    this.particles.dispose();
    this.hand.dispose();
    this.world.clear();
    for (const w of this.streams.keys()) w.clear();
  }

  debugLines(fps: number): string[] {
    const p = this.physics;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    const chunk = this.world.getChunk(Math.floor(bx / 16), Math.floor(bz / 16));
    const biome = chunk ? biomeById(chunk.getBiome(bx & 15, bz & 15)).displayName : '-';
    const yawDeg = ((-this.yaw / DEG) % 360 + 540) % 360 - 180;
    const facing = ['north (towards -Z)', 'east (towards +X)', 'south (towards +Z)', 'west (towards -X)'][Math.round(((yawDeg + 360) % 360) / 90) % 4];
    const ri = this.renderer.info();
    const st = this.chunkRenderer.stats();
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
    const t = this.interaction.target;
    const sel = this.inventory.slots[this.inventory.selected];
    return [
      `BLOCKBOUND 0.8.0 (Stage 8)  ${this.world.dimension.id}`,
      `${fps} fps  draw calls: ${ri.calls}  triangles: ${(ri.triangles / 1000).toFixed(1)}k`,
      `XYZ: ${p.x.toFixed(3)} / ${p.y.toFixed(3)} / ${p.z.toFixed(3)}`,
      `Block: ${bx} ${by} ${bz}  Chunk: ${bx & 15} ${by & 15} ${bz & 15} in ${Math.floor(bx / 16)} ${by >> 4} ${Math.floor(bz / 16)}`,
      `Facing: ${facing} (${yawDeg.toFixed(1)} / ${(this.pitch / DEG).toFixed(1)})`,
      `Biome: ${biome}  Light: sky ${this.world.getSkyLight(bx, by, bz)} block ${this.world.getBlockLight(bx, by, bz)}`,
      `Loaded chunks: ${this.world.chunkCount}  meshed columns: ${st.columns}  section meshes: ${st.meshes}  occluded sections: ${st.culled}`,
      `Pending: generate/load ${this.chunks?.pendingCount ?? this.link!.pendingChunks}  mesh ${this.chunkRenderer.pendingWork}  workers ${this.pool.pending}`,
      `Mesh memory: ${(st.bytes / 1048576).toFixed(1)} MB  GPU geometries: ${ri.geometries}` + (mem ? `  JS heap: ${(mem.usedJSHeapSize / 1048576).toFixed(0)}/${(mem.totalJSHeapSize / 1048576).toFixed(0)} MB` : ''),
      `Mode: ${this.mode}${this.meta.hardcore ? ' (hardcore)' : ''}  Flying: ${p.flying ? 'yes' : 'no'}  On ground: ${p.onGround ? 'yes' : 'no'}  In water: ${p.inWater ? 'yes' : 'no'}  In lava: ${p.inLava ? 'yes' : 'no'}`,
      `Day ${Math.floor(this.dayTime / DAY_LENGTH) + 1}, time ${Math.floor(this.dayTime % DAY_LENGTH)}  moon phase ${moonPhase(this.dayTime)}`,
      `Weather: ${this.weather.thundering ? 'thunder' : this.weather.raining ? 'rain' : 'clear'} (rain ${this.weather.rain.toFixed(2)})  precipitation columns: ${this.precipitation.columns}`,
      `Health: ${this.stats.health.toFixed(1)}  Food: ${this.stats.food}  Saturation: ${this.stats.saturation.toFixed(1)}  Air: ${this.stats.air}${this.stats.onFire ? '  ON FIRE' : ''}  Difficulty: ${this.difficulty}${this.difficultyLocked ? ' (locked)' : ''}`,
      this.dimensions ? `Mobs: ${this.server.mobs.mobs.size} (client ${this.mobs.count})  Item entities: ${this.server.entities.count} (client ${this.items.count})  Furnaces: ${this.server.blockEntities.furnaces.size}`
        : `Server: ${this.link!.info.server.name}  ping ${Math.round(this.link!.conn.ping)} ms  others shown ${Math.round(this.link!.playback.delay * 50)} ms ago  mobs ${this.mobs.count}  items ${this.items.count}  received ${(this.link!.conn.received.bytes / 1048576).toFixed(1)} MB`,
      `Target: ${this.interaction.entityTarget ? this.others.positionOf(this.interaction.entityTarget.id)?.name ?? `mob #${this.interaction.entityTarget.id} (${this.mobs.positionOf(this.interaction.entityTarget.id)?.type ?? '?'})` : t ? `${B.getBlock(t.block).name} @ ${t.x} ${t.y} ${t.z}` : 'none'}`,
      `Holding: ${sel ? `${getItem(sel.item)?.displayName} x${sel.count}` : 'nothing'}`,
      this.link ? 'Seed: known to the server' : `Seed: ${this.meta.seed}`,
    ];
  }
}
