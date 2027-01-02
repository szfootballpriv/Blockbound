import type { Rich } from '../commands/rich';
import { Crew } from '../buddies/Crew';
import { Bobbers } from '../engine/Bobbers';
import { discOf, type Disc } from '../inventory/discs';
import { DISC_RANGE } from '../audio/MusicPlayer';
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
import { Lids } from '../engine/Lids';
import { MovingView } from '../engine/MovingView';
import { GliderView, type WallNews } from '../engine/GliderView';
import { heading, shoveOf, type Moving } from '../world/moving';
import { GliderField, type Glider } from '../world/gliding';
import { CutPushes, shoveBody, slide, type Shoved } from '../player/shove';
import type { Environment, Renderer } from '../engine/Renderer';
import { Precipitation } from '../engine/Precipitation';
import { Airdrops } from '../engine/Airdrops';
import { WaypointBeams } from '../engine/WaypointBeams';
import { CurseFace, FangsRenderer } from '../engine/mobs/eldritch';
import type { Waypoint } from './waypoints';
import { MapSheets } from '../engine/MapSheets';
import { WorldBorder } from '../engine/WorldBorder';
import { Clouds } from '../engine/Clouds';
import { GameServer, createServerPlayer, savedEnder, type ServerPlayer } from '../server/GameServer';
import { Haunts } from '../server/mobs/haunts';
import { PlayerStats } from '../server/PlayerStats';
import { Inventory, type InventorySnapshot } from '../inventory/Inventory';
import { foresee, stands, type Blow } from '../net/blows';
import { snowBoots, among, backOf, isClimbing, JUMP_VELOCITY, EYE_HEIGHT, PLAYER_WIDTH, RIDER_SINK, poseHeight, TICK_SECONDS, createPhysicsState, eyeHeight, isInWater, fluidSurface, moveBox, tickPhysics, type Box, type PhysicsState } from '../player/physics';
import { ItemEntities } from '../engine/ItemEntities';
import { XpOrbs } from '../engine/XpOrbs';
import { BeaconBeams } from '../engine/BeaconBeams';
import { EnchantBooks } from '../engine/EnchantBooks';
import { MobRenderer, type Replica } from '../engine/mobs/MobRenderer';
import { CRAFTS, craftOf, type CraftType } from '../mobs/crafts';
import { ArrowRenderer } from '../engine/mobs/ArrowRenderer';
import { LED_BY, MOBS, type MobType } from '../mobs/defs';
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
import { Fireworks } from '../engine/fireworks';
import { ROCKET, carries } from '../player/glide';
import { SPIN_LIFT, SPIN_TICKS } from '../inventory/trident';
import { ROCKET_WORN } from '../server/thrown';
import { HAND_FOV, HeldItem, drawnLook, loadOf, viewBob } from '../engine/HeldItem';
import { InteractionController } from '../interaction/InteractionController';
import type { InputState } from '../input/InputState';
import { chunkStorageId, type WorldMeta, type WorldStorage } from '../save/WorldStorage';
import { Mannequins } from '../engine/player/Mannequins';
import { PlayerRenderer } from '../engine/player/PlayerRenderer';
import { GateShafts, endFlash } from '../engine/EndLight';
import type { BossBar, ClientMessage, DamageCause, Difficulty, GameMode, MenuSnapshot, MobEvent, PlayerEvent, ServerMessage, StatsSnapshot } from './protocol';
import { PLAYER_DEAD, PLAYER_GLIDING, PLAYER_ON_FIRE, PLAYER_ON_GROUND, PLAYER_PRONE, PLAYER_SNEAKING, PLAYER_SPINNING, PLAYER_SPRINTING, PLAYER_USING, PLAYER_USING_OFF, mortal } from './protocol';
import { OwnBody, roomBehind } from './OwnBody';
import { shouldAutoJump } from '../player/autoJump';
import { DebugShapes, type ShownBox } from '../engine/DebugShapes';
import { variantOf } from '../world/gen/variants';
import { lookFrom } from '../server/playerSync';
import type { Settings } from './settings';
import { CHUNK_SIZE, MAX_Y, seaLevelOf } from '../world/constants';
import * as B from '../world/blocks';
import { DX, DY, DZ } from '../world/signals';
import { IS_SHAPED, boundsOf, shapeAt } from '../world/shapes';
import { BIRCH_FOLIAGE, SPRUCE_FOLIAGE, biomeById, isColdAt } from '../world/biomes';
import { createGenerator } from '../world/gen/TerrainGenerator';
import { getItem } from '../inventory/items';
import { hasSound, type SoundEngine } from '../audio/SoundEngine';
import { SOURCES } from '../audio/categories';
import { showSparks } from '../engine/sparks';
import { Ease } from './ease';
import { GameSounds } from './GameSounds';
import { GAME_VERSION } from '../version';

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
  /** The list of waypoints is another now. */
  onWaypoints(): void;
  onRespawn(): void;
  /** The player lay down in a bed (true) or got up (false). */
  onSleep(sleeping: boolean): void;
  /** The server hands over the pen for a sign. */
  onEditSign(at: { x: number; y: number; z: number; block: string; lines: string[] }): void;
  /** A book to read or to write in; a page turned on a lectern, or nothing there any more. */
  onBook?(m: Extract<ServerMessage, { t: 'openBook' | 'editBook' | 'bookPage' | 'closeBook' }>): void;
  /** A command block to look into. */
  onCommandBlock?(c: Extract<ServerMessage, { t: 'commandBlock' }>): void;
  /** Another slot of the hotbar is in hand. */
  onHotbar?(): void;
  /** Attack strength 0-1 for the crosshair indicator (every frame). */
  onAttackStrength?(f: number, ready: boolean): void;
  /** The player looks through a spyglass, or no longer. */
  onScope?(on: boolean): void;
  /** On the way to a dimension, or there (null). */
  onTravel?(to: DimensionType | null): void;
  /** The bar of a boss: there, changed or gone. */
  onBosses?(bars: Iterable<BossBar>): void;
  /** One's own totem of undying went off. */
  onTotem?(): void;
  /** The local player's game mode changed (spectating after a hardcore death). */
  onGameMode?(mode: GameMode): void;
  /** Home from the End for the first time. */
  onCredits?(): void;
  /** A number key with the key to save or load a hotbar held, in creative. */
  onHotbarKeys?(slot: number, load: boolean): void;
  /** A spectator's number keys, wheel and middle button: true where they did something. */
  spectator?: { key(slot: number): void; scroll(by: number): boolean; take(): void; players(list: { id: string; name: string }[]): void };
  /** Something for the chat, the writing in it, or the big words and the list of scores over the world. */
  onWords?(msg: Words): void;
}
export type Words = Extract<ServerMessage, { t: 'line' | 'suggestions' | 'sidebar' | 'title' }>;

const DEG = Math.PI / 180;
const AUTOSAVE_MS = 30_000;

/**
 * One play session in one world: owns the world replica, the integrated
 * server, chunk streaming, the local player and the frame/tick loop.
 */
export class Game {
  /** The dimension the player is in, as this page knows it. */
  world: World;
  private readonly ease = new Ease();
  /** The world's own server, with all its dimensions, running in this page; null when it is elsewhere (`link`). */
  readonly dimensions: Dimensions | null;
  /** What streams each of them in, in this page; a server elsewhere does that itself. */
  private readonly streams = new Map<World, ChunkManager>();
  /** On the way to another dimension: ticks so far, and whether the server has put us there. */
  private trip: { ticks: number; there: boolean } | null = null;
  readonly chunkRenderer: ChunkRenderer;
  private moving: MovingView;
  readonly lids: Lids;
  /** The walls of Hole in the Wall. */
  readonly gliding: GliderView;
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
  readonly beacons: BeaconBeams;
  readonly mobs: MobRenderer;
  readonly arrows: ArrowRenderer;
  /** The other players in the world. */
  readonly others: PlayerRenderer;
  readonly mannequins: Mannequins;
  /** Items cooling down: until which tick, of how many. */
  private cooldowns = new Map<string, { until: number; total: number }>();
  readonly particles: Particles;
  /** Ambient block effects: fire smoke, lava embers, furnace flames. */
  readonly ambient: AmbientFx;
  /** The food being eaten (for its crumbs). */
  private eatingItem: string | null = null;
  /** What is heard of all this. */
  readonly ear: GameSounds;
  /** World difficulty as last told by the server. */
  difficulty: Difficulty = 'normal';
  difficultyLocked = false;
  /** What one may do here: 0 plays, 2 and up uses commands, 4 owns the place; and whether there are command blocks. */
  rank = 0;
  /** One's waypoints as the server has them, and whether one may go to them at once. */
  waypoints: Waypoint[] = [];
  /** The maps this player has been shown. */
  readonly maps = new MapSheets();
  mayGo = false;
  /** Those to be seen in the dimension one is in. */
  waypointsHere(): Waypoint[] { return this.waypoints.filter((w) => !w.hidden && w.dimension === this.world.dimension.id); }
  commandBlocks = false;
  /** Game rules this page goes by. */
  readonly told = { immediate_respawn: false, reduced_debug_info: false };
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
  nausea = 0;
  /** How far a portal has taken hold of the view, 0 to 1: a tick ago, now, and as drawn. */
  private portalWas = 0;
  private portalNow = 0;
  portalView = 0;
  /** The player's status effects, counted down here. */
  readonly effects = new ActiveEffects();
  private bobbers: Bobbers;
  private hazes = new PotionClouds((x, y, z, c) => this.particles.effect(x, y, z, c), (x, y, z, xa, ya, za) => this.particles.breath(x, y, z, xa, ya, za));
  /** The fight that is on where the player is (the bar at the top), and how the End lights up now. */
  readonly bosses = new Map<string, BossBar>();
  /** How dark the sky is because of one of them, 0 to 1. */
  private dread = 0;
  private endGlow = { flash: 0, x: 0, y: 1, z: 0 };
  /** Ticks until the sound of the End's flash gets here, once it has been seen. */
  private flashHeard = 0;
  private prev = { x: 0, y: 0, z: 0 };
  private acc = 0;
  /** Animation clock in seconds (water waves, clouds, rain). Purely visual. */
  private time = 0;
  /** Stop the animation clock (for screenshots and pixel-comparison tests). */
  freezeAnimation = false;
  private lastJumpPress = -1e9;
  /** A jump press is latched until the next tick so very short taps are never lost. */
  private jumpQueued = false;
  /** What the server was told of the main hand. */
  private lefty = false;
  private unshown = 0;
  /** Mesh everything anew (F3+A). */
  redraw(): void { this.chunkRenderer.remeshAll(); }
  /** A step ahead is jumped up by itself in the next tick. */
  private hop = false;
  /** Boxes and borders for those who want to see them (F3+B, F3+G). */
  readonly shapes = new DebugShapes();
  /** Distance walked (vanilla walkDist) and its previous tick's value. */
  private bobPhase = 0;
  private prevBobPhase = 0;
  private readonly shake = new THREE.Matrix4();
  private bobAmount = 0;
  private prevBobAmount = 0;
  /** Eye height, easing between standing and crouching (vanilla Camera.eyeHeight). */
  /** Rockets that push us along on our wings: ticks left of each, and what it was thought to last until the server says. */
  private boosts: { left: number; guess: number }[] = [];
  /** Creative flight was switched with this very press. */
  private toggled = false;
  private fireworks!: Fireworks;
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
  private shafts = new GateShafts();
  private edge = new WorldBorder();
  private beams = new WaypointBeams();
  /** Survival Games: what comes down from the sky. */
  readonly airdrops: Airdrops;
  private fangs!: FangsRenderer;
  private curse = new CurseFace();
  private cavern = 0;
  /** The biome of the caves about the player (0: that of the land above). */
  private cave = 0;
  private env: Environment = { submerged: 'none', skyColor: 0x78a7ff, waterColor: 0x3f76e4, waterFogColor: 0x050533, rain: 0, thunder: 0, dayTime: 0, flash: 0, nightVision: 0, blindness: 0, darkness: 0 };
  /** Fraction of the current tick elapsed (for smooth sky motion). */
  private partialTick = 0;
  /** World clock as last told by the server, advanced every client tick. */
  dayTime = 0;
  private timeHeld = false;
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
    sound: SoundEngine | null = null,
    /** The way to the server, when that is not in this page. */
    readonly link: RemoteLink | null = null,
  ) {
    this.ear = new GameSounds(sound ?? undefined, () => this.world);
    this.playerId = link?.info.playerId ?? 'local';
    this.mode = meta.gameMode;
    this.dayTime = meta.time?.day ?? 0;
    this.gameTime = meta.time?.game ?? 0;
    this.world = new World(dimensionType(link?.info.dimension ?? meta.dimension), seaLevelOf(meta.generator));
    const main = link ? null : new GameServer(this.world, {
      weather: meta.weather, time: meta.time, seed: meta.seed, difficulty: meta.difficulty, difficultyLocked: meta.difficultyLocked, hardcore: meta.hardcore,
      inhabited: meta.inhabited, trader: meta.trader, portals: meta.dimensions?.[meta.dimension]?.portals,
      commands: meta.commands, land: meta.generator ?? 1, explored: meta.explored,
    });
    if (main) { main.mobs.plenty = 2; main.mobs.haunts = new Haunts((fx, fz) => pool.haunts(this.world.dimension.id, fx, fz)); }
    const realm = (server: GameServer): Realm => {
      const chunks = new ChunkManager(server.world, pool, storage, chunkStorageId(meta.id, server.world.dimension.id, meta.dimension), savedKeys);
      this.streams.set(server.world, chunks);
      return { server, chunks };
    };
    this.dimensions = main && new Dimensions(realm(main), otherServers(main, meta.seed, meta.dimensions).map(realm));
    this.chunkRenderer = new ChunkRenderer(this.world, pool, renderer.materials);
    renderer.scene.add(this.chunkRenderer.group, this.shapes.group);
    this.moving = new MovingView(renderer.materials, this.chunkRenderer);
    if (link) this.world.moving.left = this.cutShort;
    renderer.scene.add(this.moving.group);
    this.lids = new Lids(renderer.materials.opaque, this.chunkRenderer);
    renderer.scene.add(this.lids.group);
    this.gliding = new GliderView(renderer.materials);
    this.gliding.onNews = (n) => this.wallNews(n);
    renderer.scene.add(this.gliding.group);
    renderer.scene.add(this.precipitation.mesh);
    renderer.scene.add(this.clouds.group, this.shafts.group);
    renderer.scene.add(this.edge.group);
    renderer.scene.add(this.beams.group);
    this.airdrops = new Airdrops(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.airdrops.group);
    this.physics = createPhysicsState(0, 100, 0);
    this.inventory = new Inventory().snapshot();
    this.items = new ItemEntities(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.items.group);
    this.orbs = new XpOrbs(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.orbs.mesh);
    this.books = new EnchantBooks(this.world, renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.books.group);
    this.beacons = new BeaconBeams(this.world);
    renderer.scene.add(this.beacons.group);
    this.mobs = new MobRenderer(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z), this.world);
    renderer.scene.add(this.mobs.group);
    this.mobs.props.maps = this.maps;
    this.mobs.playerAt = (id, a) => this.others.whereIs(id, a);
    this.ear.about = { kinds: (within) => { const p = this.physics; return this.mobs.kinds(p.x, p.y, p.z, within); }, items: () => this.atHand() };
    this.fangs = new FangsRenderer(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    this.fangs.onBite = (x, y, z) => {
      this.ear.play('entity.evoker_fangs.attack', { x, y, z, volume: 1, pitch: Math.random() * 0.2 + 0.85, category: 'hostile' });
      this.particles.crumbs(x, y + 0.6, z, B.BONE_BLOCK[0], 6);
    };
    renderer.scene.add(this.fangs.group);
    renderer.scene.add(this.curse.group);
    this.mobs.onMove = (m, what, force) => this.ear.moves(m, what, force);
    this.mobs.onSail = (m, at) => this.sailed(m, at);
    this.mobs.onOar = (m, side) => { const s = side ? 1 : -1, x = m.x + Math.cos(m.yaw) * s * 1.3, z = m.z - Math.sin(m.yaw) * s * 1.3; this.ear.oar(x, m.y, z, m.wet); if (m.wet) for (let i = 0; i < 5; i++) this.particles.spray(x + (Math.random() - 0.5) * 0.3, m.y + 0.38, z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.06, 0.06 + Math.random() * 0.07, (Math.random() - 0.5) * 0.06); };
    this.mobs.onGone = (id) => this.ear.forget(id);
    this.mobs.onTurn = (m, was, puffWas) => this.ear.turns(m, was, puffWas);
    this.others = new PlayerRenderer(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    renderer.scene.add(this.others.group);
    this.others.seats = (id) => this.mobs.seatedOn(id);
    this.mannequins = new Mannequins(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    this.mannequins.people.seats = (id) => this.mobs.seatedIn(Number(id.slice(4)));
    this.mannequins.people.onPoof = null; // (the mob they are sees to that)
    this.mobs.dummies = this.mannequins;
    this.own = new OwnBody(renderer.uniforms, (x, y, z) => this.lightAt(x, y, z));
    this.own.people.seats = (id) => this.mobs.seatedOn(id);
    this.own.people.inWater = (x, y, z) => this.others.inWater(x, y, z);
    renderer.scene.add(this.own.people.group);
    // Someone else's footsteps, on whatever they walk on, their strokes and splashes.
    this.others.onStep = (x, y, z) => { this.ear.footstep(x, y, z); };
    this.others.inWater = (x, y, z) => B.FLUID_KIND[this.world.getBlockOr(Math.floor(x), Math.floor(y + 0.4), Math.floor(z), B.AIR)] === B.FLUID_WATER;
    this.others.onSwim = (x, y, z, vx, vy, vz, into) => { if (into) this.ear.splash(x, y, z, vx, vy, vz); else this.ear.swim(x, y, z, vx, vy, vz); };
    this.others.onEat = (item, x, y, z, yaw, drink) => {
      this.ear.mouthful(item, drink, { x, y, z });
      if (drink) return;
      const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      this.particles.itemBurst(item, 5, new THREE.Vector3(x, y, z), fwd, right, new THREE.Vector3(0, 1, 0));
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
      else if (kind === 'spark') this.particles.rod(x, y, z);
      else if (kind === 'flame' || kind === 'soulFlame') this.particles.flame(x, y, z, 0, 0.01, 0, kind === 'soulFlame');
      else this.particles.portal(x, y - 0.25, z, r() * 2, -Math.random(), r() * 2); // vanilla EnderMan.aiStep
    };
    this.mobs.onDragon = (what, x, y, z) => {
      if (what === 'flap' || what === 'growl') { this.ear.play(what === 'flap' ? 'entity.ender_dragon.flap' : 'entity.ender_dragon.growl', { x, y: y + 3, z, volume: what === 'flap' ? 5 : 2.5, pitch: 0.8 + Math.random() * 0.3, category: 'hostile' }); return; }
      if (what === 'burst') { this.particles.explosion(x, y, z, 2, false); return; }
      this.particles.explosion(x, y + 2, z, 4, true);
      for (let i = 0; i < 60; i++) this.particles.portal(x + (Math.random() - 0.5) * 6, y + Math.random() * 4, z + (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, true);
    };
    this.mobs.onMirror = (x, y, z) => this.ear.play('entity.illusioner.mirror_move', { x, y: y + 1, z, volume: 1, pitch: 1, category: 'hostile' });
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
      this.discs.set(k, { x, y, z, disc, left: disc.seconds * 20 - played });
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
    this.fireworks = new Fireworks(this.particles, (what, x, y, z, volume) => this.ear.play(`entity.firework_rocket.${what}${Math.hypot(x - this.physics.x, y - this.physics.y, z - this.physics.z) > 16 ? '_far' as const : ''}` as const, { x, y, z, volume, pitch: 0.95 + Math.random() * 0.1 }));
    this.ambient.seeks = () => (this.mode === 'creative' ? this.inventory.slots[this.inventory.selected]?.item ?? null : null);
    this.ambient.airAt = (x, z) => { const c = this.world.getChunk(x >> 4, z >> 4); return c ? biomeById(c.getBiome(x & 15, z & 15)).air : undefined; };
    this.ambient.sound = (kind, x, y, z) => this.ear.ambientBlock(kind, x, y, z);
    this.hand = new HeldItem(renderer.uniforms);
    this.hand.sheets = this.maps;
    const game = this;
    this.interaction = new InteractionController({
      get world() { return game.world; },
      send: (m) => {
        // A rocket pushes from the moment it is lit; how long exactly, the server tells.
        const lit = m.t === 'useItem' && this.physics.gliding ? (m.hand === 'off' ? this.inventory.offhand : this.inventory.slots[this.inventory.selected]) : null;
        if (lit?.item === ROCKET) { const n = 10 * (1 + (lit.rocket?.flight ?? 1)) + 1; this.boosts.push({ left: n, guess: n }); }
        this.send(m);
      },
      mode: () => this.mode,
      busy: () => !!this.oars,
      onGround: () => this.physics.onGround,
      eyesInWater: () => this.env.submerged === 'water',
      inventory: () => this.inventory,
      stats: () => this.stats,
      swing: (hand) => { this.hand.swingHand(hand); this.own.event(hand === 'off' ? 'swingOff' : 'swing'); },
      coolingDown: (item) => this.cooldownLeft(item) > 0,
      sneaking: () => this.physics.crouching,
      gliding: () => !!this.physics.gliding,
      wet: () => this.wet(),
      haste: () => this.effects.level('haste'),
      fatigue: () => this.effects.level('mining_fatigue'),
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
        this.ear.mining(block, x, y, z);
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
        this.own.event('hurt');
        // vanilla LocalPlayer.animateHurt: the shake tilts away from where the hit came from.
        this.hurtDir = msg.dir === undefined ? 0 : msg.dir - (180 - this.yaw / DEG);
        this.ear.hurt(msg.cause, msg.amount, this.physics);
        this.hooks.onHurt(msg.amount, msg.cause);
        break;
      }
      case 'death':
        this.input.resetToggles();
        this.deathTicks = 0;
        this.interaction.reset();
        this.ear.play('entity.player.death', { pitch: 0.9 + Math.random() * 0.2 });
        this.hooks.onDeath(msg.message, msg.score ?? 0);
        break;
      case 'teleport': {
        const p = this.physics;
        Object.assign(p, { x: msg.x, y: msg.y, z: msg.z, onGround: false }, msg.keeps ? {} : { vx: 0, vy: 0, vz: 0 });
        if (msg.yaw !== undefined) this.yaw = msg.yaw;
        if (msg.pitch !== undefined) this.pitch = msg.pitch;
        this.prev = { x: msg.x, y: msg.y, z: msg.z };
        this.teleportId = msg.tp;
        if (this.trip) this.trip.there = true;
        if (this.state === 'dead') this.hooks.onRespawn();
        break;
      }
      case 'dimension':
        this.cave = 0;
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
          this.ear.play('entity.player.burp', { volume: 0.5, pitch: 0.9 + Math.random() * 0.1 });
        }
        this.eatingItem = null;
        this.interaction.useFinished();
        this.hand.setUse(null);
        break;
      }
      case 'toolBroke':
        this.hooks.toast(`${getItem(msg.item)?.displayName ?? 'Tool'} broke`);
        this.itemParticles(msg.item, 5);
        this.ear.play('entity.item.break', { volume: 0.8, pitch: 0.8 + Math.random() * 0.4 });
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
        this.timeHeld = !!msg.held;
        this.gameTime = msg.gameTime;
        if (msg.spawn) this.compassAt = { x: msg.spawn[0] + 0.5, z: msg.spawn[1] + 0.5 };
        break;
      case 'lightning':
        this.lightning.strike(msg.x, msg.y, msg.z, msg.seed);
        this.ear.lightning(msg.x, msg.y, msg.z);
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
      case 'cave':
        this.cave = msg.biome;
        this.envRefresh = 0;
        break;
      case 'place':
        this.ear.place = msg.name;
        break;
      case 'boss':
        if (msg.bar) this.bosses.set(msg.id ?? 'dragon', msg.bar); else this.bosses.delete(msg.id ?? 'dragon');
        this.hooks.onBosses?.(this.bosses.values());
        break;
      case 'curse':
        // vanilla ClientboundGameEventPacket GUARDIAN_ELDER_EFFECT: its face, and its voice in one's ear.
        this.curse.show();
        this.ear.play('entity.elder_guardian.curse', { volume: 1, pitch: 1, category: 'hostile' });
        break;
      case 'fx':
        this.ear.fx(msg.kind, msg.x, msg.y, msg.z, msg.id, msg.count);
        this.fishFx(msg.kind, msg.x, msg.y, msg.z);
        if (msg.kind === 'fangs') this.fangs.add(msg.x, msg.y, msg.z, Number(msg.id), msg.count ?? 0);
        else if (msg.kind === 'vibration' || msg.kind === 'shriek' || msg.kind === 'sculkSoul' || msg.kind === 'sculkCharge' || msg.kind === 'boom') this.sculkFx(msg.kind, msg.x, msg.y, msg.z, msg.id ?? '', msg.count ?? 1);
        else if (msg.kind === 'gust' || msg.kind === 'smash' || msg.kind === 'geyser' || msg.kind === 'omen' || msg.kind === 'eject' || msg.kind === 'trialNotice' || msg.kind === 'trialSpawn') this.trialFx(msg.kind, msg.x, msg.y, msg.z, msg.id, msg.count ?? 1);
        else if (msg.kind === 'attackSweep') this.particles.sweep(msg.x, msg.y, msg.z);
        else if (msg.kind === 'soulStep') this.particles.soul(msg.x, msg.y, msg.z, Math.sin(msg.count ?? 0) * 0.04, Math.cos(msg.count ?? 0) * 0.04);
        else if (msg.kind === 'honeySlide') this.particles.crumbs(msg.x, msg.y, msg.z, B.HONEY_BLOCK, 5);
        else if (msg.kind === 'note') this.particles.note(msg.x, msg.y, msg.z, (msg.count ?? 0) / 24);
        else if (msg.kind === 'eyeBreaks') {
          // vanilla levelEvent 2003: shards of it, and two rings of violet sparks that fly apart.
          this.particles.itemCrumbs('blockbound:ender_eye', msg.x, msg.y, msg.z, 8);
          for (let a = 0; a < Math.PI * 2; a += Math.PI / 20) for (const v of [5, 7]) this.particles.portal(msg.x + Math.cos(a) * 5, msg.y - 0.4, msg.z + Math.sin(a) * 5, -Math.cos(a) * v, 0, -Math.sin(a) * v);
        }
        else if (msg.kind === 'fizz') { for (let i = 0; i < 5; i++) this.particles.smoke(msg.x + (Math.random() - 0.5) * 0.6, msg.y + (Math.random() - 0.5) * 0.6, msg.z + (Math.random() - 0.5) * 0.6); }
        else if (msg.kind === 'dispensed') {
          // vanilla level event 2000: smoke out of the mouth of a dispenser.
          const d = msg.count ?? 0, r = Math.random, g = () => (r() + r() + r() - 1.5) * 0.09;
          for (let i = 0; i < 10; i++) {
            const pow = r() * 0.2 + 0.01, at = (s: number) => s * 0.6 + s * 0.01 + (r() - 0.5) * (s ? 0 : 0.5);
            this.particles.smoke(msg.x + at(DX[d]), msg.y + at(DY[d]), msg.z + at(DZ[d]), DX[d] * pow + g(), DY[d] * pow + g(), DZ[d] * pow + g());
          }
        }
        else if (msg.kind === 'gateway' || msg.kind === 'gatewayOpens' || msg.kind === 'portalOpens' || msg.kind === 'breathBursts') this.endFx(msg.kind, msg.x, msg.y, msg.z);
        else if (msg.kind === 'leap' && msg.id) {
          // vanilla DragonEggBlock.teleport and entity event 46: 128 of them, strewn over the way.
          const [dx, dy, dz] = msg.id.split(',').map(Number), r = Math.random, g = () => (r() - 0.5) * 0.2;
          for (let i = 0; i < 128; i++) { const t = r(); this.particles.portal(msg.x + dx * t + r() - 0.5, msg.y + dy * t + r() - 0.5, msg.z + dz * t + r() - 0.5, g(), g(), g()); }
        }
        else if (msg.kind === 'blink') this.blinkMotes(msg.x, msg.y, msg.z, 1.8);
        else if (msg.kind === 'splash' && msg.id) {
          this.particles.itemCrumbs(`blockbound:splash_${msg.id}_potion`, msg.x, msg.y, msg.z, 8);
          this.particles.splash(msg.x, msg.y, msg.z, potionColour(msg.id as PotionId));
        } else if (msg.kind === 'puff') this.mobs.onPoof!(msg.x, msg.y, msg.z, (msg.count ?? 5) / 10, (msg.count ?? 5) / 10);
        else if (msg.kind === 'splinters') this.particles.crumbs(msg.x, msg.y, msg.z, B.blockIdByName('blockbound:oak_planks')!, 10);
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
        } else if (msg.kind === 'glints') {
          for (let i = 0; i < 14; i++) this.particles.effect(msg.x + (Math.random() - 0.5) * 1.15, msg.y + (Math.random() - 0.5) * 1.15, msg.z + (Math.random() - 0.5) * 1.15, parseInt(msg.id ?? 'ffffff', 16), true);
        } else if (msg.kind === 'koRing') {
          const c = parseInt(msg.id ?? 'ffffff', 16);
          for (let k = 0; k < 4; k++) for (let i = 0; i < 14; i++) { const a = (i + (k & 1) / 2) / 14 * Math.PI * 2, r = 0.95 + (k & 1) * 0.12; this.particles.effect(msg.x + Math.cos(a) * r, msg.y + 0.15 + k * 0.5, msg.z + Math.sin(a) * r, k & 1 ? 0xffffff : c, true); }
        } else if (msg.kind === 'brushed') {
          const b = B.blockByName(msg.id ?? '');
          if (b) this.particles.crumbs(msg.x, msg.y, msg.z, b.id, 5);
        } else if (msg.kind === 'signWax') {
          for (let i = 0; i < 12; i++) this.particles.effect(msg.x + (Math.random() - 0.5) * 1.1, msg.y + (Math.random() - 0.5) * 1.1, msg.z + (Math.random() - 0.5) * 1.1, 0xf0a13a, true);
        } else if (msg.kind === 'extinguish') {
          for (let i = 0; i < 4; i++) this.particles.smoke(msg.x + (Math.random() - 0.5) * 0.6, msg.y - 0.4 + Math.random() * 0.3, msg.z + (Math.random() - 0.5) * 0.6, 0, 0.01, 0, true);
        }
        break;
      case 'blockData':
        this.decor.set(msg.x, msg.y, msg.z, msg.data, msg.played);
        // What a trial spawner sends out turns in it like in any other.
        if (msg.data.kind === 'trial' && msg.data.mob) this.mobs.cage(msg.x, msg.y, msg.z, msg.data.mob.replace(/^baby_/, '') as MobType, 0);
        break;
      case 'sound': this.lids.heard(this.world, msg.name, msg.x, msg.y, msg.z); if (hasSound(msg.name)) this.ear.play(msg.name, { x: msg.x, y: msg.y, z: msg.z, volume: msg.volume, pitch: msg.pitch, category: msg.category }); break;
      case 'stopSound': this.ear.silence(msg.name, msg.source ? SOURCES[msg.source] : undefined); break;
      case 'line': case 'suggestions': case 'sidebar': case 'title': this.hooks.onWords?.(msg); break;
      case 'particle': showSparks(this.particles, msg); break;
      case 'map': this.maps.receive(msg); this.mobs.props.mapCame(msg.id); break;
      case 'credits': this.hooks.onCredits?.(); break;
      case 'camera':
        this.watching = this.mobs.unseen = this.others.unseen = msg.id;
        this.leaving = false;
        this.follow();
        this.prev = { x: this.physics.x, y: this.physics.y, z: this.physics.z };
        break;
      case 'spectators': this.hooks.spectator?.players(msg.players); break;
      case 'waypoints': this.waypoints = msg.list; this.mayGo = msg.go; this.beams.set(this.waypointsHere()); this.hooks.onWaypoints(); break;
      case 'rank': this.rank = msg.level; this.commandBlocks = msg.blocks; break;
      case 'gamerule': this.told[msg.name] = msg.value; break;
      case 'editSign': this.hooks.onEditSign(msg); break;
      case 'openBook': case 'editBook': case 'bookPage': case 'closeBook': this.hooks.onBook?.(msg); break;
      case 'commandBlock': this.hooks.onCommandBlock?.(msg); break;
      case 'spawner': this.mobs.cage(msg.x, msg.y, msg.z, msg.mob, msg.delay); break;
      case 'blockBreakFx': {
        const def = B.blockByName(msg.id);
        if (def) {
          this.particles.blockBreak(msg.x, msg.y, msg.z, def.id);
          this.ear.blockBreak(def.id, msg.x, msg.y, msg.z);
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
        { const m = this.mobs.positionOf(msg.mob.id); if (m) this.ear.expect(m); }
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
        if (msg.spin) this.spin(p);
        if (msg.halt) p.vy = msg.vy; else if (msg.add) { p.vx += msg.vx; p.vy += msg.vy; p.vz += msg.vz; } else { p.vx = msg.vx; p.vy = msg.vy; p.vz = msg.vz; }
        break;
      }
      case 'boost': {
        // (Lit here already, for as long as such a rocket burns at least: now it is known for how long.)
        const b = this.boosts.find((o) => o.guess);
        if (b) { b.left += msg.ticks - b.guess; b.guess = 0; } else this.boosts.push({ left: msg.ticks, guess: 0 });
        break;
      }
      case 'firework': this.fireworks.add(msg); break;
      case 'explosion':
        this.particles.explosion(msg.x, msg.y, msg.z, msg.power, !!msg.broke);
        this.ear.explosion(msg.x, msg.y, msg.z);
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
          this.ear.play('entity.experience_orb.pickup', { ...this.orbs.positionOf(msg.id)!, volume: 0.1, pitch: (Math.random() - Math.random()) * 0.35 + 0.9 });
          this.orbs.pickup(msg.id, () => (msg.playerId === this.playerId ? this.physics : null));
          break;
        }
        // Vanilla handleTakeItemEntity: a pop at the item, volume 0.2, pitch 2 + (r - r) * 1.4.
        const at = this.items.positionOf(msg.id) ?? this.arrows.positionOf(msg.id);
        if (at) this.ear.play('entity.item.pickup', { ...at, volume: 0.2, pitch: Game.jitter(0.7) * 2 });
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
    const seen = this.seen = Math.min(s.renderDistance, this.farthest);
    for (const c of this.streams.values()) c.radius = s.renderDistance + 1;
    if (!this.link) { /* nobody to tell */ } else if (prev && prev.renderDistance !== s.renderDistance) this.askView(seen + 1);
    this.chunkRenderer.radius = seen;
    if (this.link) this.shown = Math.min(this.shown, seen);
    this.renderer.setRenderDistance(this.link ? this.shown : seen);
    this.renderer.setGamma(s.brightness, s.fullbright);
    const meshChanged = !prev || prev.fancyLeaves !== s.fancyLeaves || prev.smoothLighting !== s.smoothLighting;
    this.hand.lefty = s.mainHand === 'left';
    this.hand.hides = s.skinParts;
    if (this.unshown !== s.skinParts) { this.unshown = s.skinParts; this.send({ t: 'skinParts', hide: this.unshown }); }
    this.particles.amount = s.particles;
    this.renderer.glint = { speed: s.glintSpeed, strength: s.glintStrength };
    if (this.lefty !== this.hand.lefty) { this.lefty = this.hand.lefty; this.send({ t: 'mainHand', left: this.lefty }); }
    this.chunkRenderer.options = { fancyLeaves: s.fancyLeaves, smoothLighting: s.smoothLighting };
    if (prev && meshChanged) this.chunkRenderer.remeshAll();
    this.chunkRenderer.setCenter(this.chunkX(), this.chunkZ(), true);
  }

  /** The farthest one can see here at all, in chunks: a server decides that for itself. */
  get farthest(): number { return this.link ? this.link.info.farthest - 1 : Infinity; }
  private seen = 8;
  /** (A server too busy to answer is asked again, unless it is about something else by now.) */
  private askView(view: number, tries = 5): void {
    const { link } = this;
    link!.conn.ask('view', { view }).catch(() => { if (tries > 0) setTimeout(() => { if (this.link === link && this.link!.conn.up && this.seen + 1 === view) this.askView(view, tries - 1); }, 3000); });
  }
  /** A server sends its land bit by bit, the farthest only while it has time: the haze stands where the land ends for now, and draws back as more comes. */
  private shown = 3;
  private lookedAt = 0;
  private haze(): void {
    const now = performance.now();
    if (now - this.lookedAt < 250) return;
    this.lookedAt = now;
    const cx = this.chunkX(), cz = this.chunkZ();
    let whole = this.seen;
    for (let z = -this.seen; z <= this.seen; z++) for (let x = -this.seen; x <= this.seen; x++) { const d = Math.hypot(x, z); if (d < whole && !this.world.hasChunk(cx + x, cz + z)) whole = d; }
    const to = Math.max(Math.min(3, this.seen), whole);
    if (to === this.shown) return;
    this.shown = to > this.shown ? Math.min(to, this.shown + 0.25) : Math.max(to, this.shown - 0.25);
    this.renderer.setRenderDistance(this.shown);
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
        const c = createGenerator(this.meta.dimension, this.meta.seed, this.meta.generator ?? 1, this.meta.explored).findSpawnColumn();
        return { x: c.x + 0.5, y: MAX_Y, z: c.z + 0.5 };
      })();
      this.physics.x = spawn.x; this.physics.y = spawn.y; this.physics.z = spawn.z;
      this.needsSpawn = !this.meta.spawn;
      // A new world starts with an empty inventory in every mode, as in vanilla.
    }
    this.prev = { x: this.physics.x, y: this.physics.y, z: this.physics.z };
    const dims = this.dimensions!;
    // (In a new world the column is known, and the height once its land is there.)
    if (this.meta.spawn) dims.main.server.spawn = { ...this.meta.spawn }; else if (this.needsSpawn) dims.main.server.spawn = { x: this.physics.x, y: this.physics.y, z: this.physics.z };
    this.showWorld((dims.get(saved?.dimension ?? this.meta.dimension) ?? dims.main).server.world);
    this.serverPlayer = createServerPlayer({
      id: this.playerId, x: this.physics.x, y: this.physics.y, z: this.physics.z, yaw: this.yaw, pitch: this.pitch,
      flying: this.physics.flying, gameMode: this.mode, op: !!this.storage, inventory: inv, stats, send: (m) => this.receive(m),
      spawnPoint: saved?.spawnPoint ?? null, ender: saved?.ender, sawCredits: saved?.sawCredits, shoulders: saved?.shoulders, dimension: this.world.dimension.id, portalWait: saved?.portalWait,
      rank: this.cheats ? 4 : 0, tags: saved?.tags,
    });
    const { server } = dims.main;
    server.spawnMoved = () => { this.meta.spawn = { ...server.spawn }; };
    dims.join(this.serverPlayer);
    server.waypoints.on = !!this.storage;
    server.maps.made = this.meta.maps ?? 0;
    if (this.storage) { const { storage, meta } = this; server.maps.fetch = (id) => storage.loadMap(meta.id, id); }
    server.waypoints.loadPlayer(this.playerId, saved?.waypoints);
    server.commands.greet(this.serverPlayer);
    if (this.storage) this.crew = new Crew(dims, this.playerId, this.meta.crew, !!this.meta.hardcore, (line) => this.onSay?.(line));
  }
  /** Companions, in a world of one's own. */
  crew: Crew | null = null;
  /** Something is said here that is not from a server. */
  onSay: ((line: Rich) => void) | null = null;

  /** What the player is called here. */
  get playerName(): string { return this.serverPlayer?.name ?? 'Player'; }
  /** May commands be used in this world of one's own? As it was made; without a word on it, in Creative (vanilla). */
  get cheats(): boolean { return !!this.storage && !this.link && (this.meta.commands?.cheats ?? this.meta.gameMode === 'creative'); }
  set cheats(on: boolean) {
    if (!this.storage || this.link) return;
    const { commands } = this.dimensions!.main.server;
    commands.cheats = on;
    this.meta.commands = { ...this.meta.commands, cheats: on };
    if (this.serverPlayer) commands.promote(this.serverPlayer, on ? 4 : 0);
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
      pool: this.pool, receive: (m) => this.receive(m), inventory: () => this.inventory, levels: () => this.stats.level, mode: () => this.mode, others: () => this.others.bodies(),
      player: () => ({ x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch, sneaking: p.crouching, prone: p.prone, gliding: p.gliding }),
      blow: (id) => this.blow(id), nameOf: (id) => this.others.nameOf(id),
      stats: () => this.stats, targets: function* () { yield* game.mobs.targets(); yield* game.others.targets(); }, mob: (id) => this.mobs.positionOf(id), crew: (id) => this.mobs.crewOf(id), rains: (x, y, z) => this.rainsAt(x, y, z), facing: () => this.interaction.target,
    });
  }

  /** What a blow at someone will do, for whoever plays far from the server to see it at once. */
  private blow(id: number): Blow | null {
    const player = this.others.struck(id), mob = player ? null : this.mobs.struck(id), at = player ?? (mob && { ...mob, onGround: stands(this.world, mob.x, mob.y, mob.z, mob.halfWidth) });
    if (!at || this.mode === 'spectator') return null;
    const p = this.physics, held = this.inventory.slots[this.inventory.selected];
    return foresee(this.world, {
      x: p.x, y: p.y, z: p.z, yaw: this.yaw, height: poseHeight(p.crouching, p.prone), eye: eyeHeight(p.crouching, p.prone), onGround: p.onGround, sprinting: p.sprinting,
      falling: p.vy < 0 && !p.flying && !this.mount && !isClimbing(this.world, p) && !isInWater(this.world, p) && !this.stats.effects.includes('blindness'),
      strength: this.interaction.attackStrength(0.5), knockback: enchantLevel(held, 'knockback'), weapon: held?.item,
    }, at);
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
    this.beacons.setWorld(world);
    this.lids.clear();
    this.moving.clear();
    if (this.link) world.moving.left = this.cutShort;
    this.mobs.world = this.particles.world = world;
    this.ambient.watch(world);
    this.decor.watch(world);
    this.discs.clear();
    for (const r of [this.items, this.orbs, this.mobs, this.arrows, this.others, this.particles, this.lightning, this.hazes, this.bobbers, this.growFx, this.shafts]) r.clear();
    this.renderer.clearMobCracks();
    this.interaction.reset();
    this.envRefresh = 0;
    if (!this.streams.has(before)) before.clear();
    this.beams.set(this.waypointsHere());
    this.hooks.onWaypoints();
  }

  /** Came here in a portal, and has not been out of it since: it does nothing yet. */
  private fresh = false;

  /** The server sends us to another dimension: show nothing of this one any more, and wait for the ground over there. */
  private border = Infinity;
  /** How far the world goes (a server's rule), in whatever dimension. */
  /** Wings stay shut until then (by performance.now()): the rule of a server after a fight. */
  wingless = 0;
  /** They tried to open them all the same. */
  onWingless: (seconds: number) => void = () => undefined;
  /** The minigames: the border round a match (see `Ring`), when the server's tick `at` was here; people one walks through; and an hour that stays. */
  /** Where the picture is taken from instead of one's own eyes, since when. */
  stage: { x: number; y: number; z: number; yaw: number; pitch: number; since: number } | null = null;
  ring: { x: number; z: number; from: number; to: number; start: number; end: number; tick: number; at: number; round?: true; lid?: { from: number; to: number } } | null = null;
  ghosts = false;
  hour: number | null = null;
  private ringNow(): { x: number; z: number; half: number; closing: boolean; round: boolean; lid: number } | null {
    const r = this.ring;
    if (!r) return null;
    const t = r.tick + (performance.now() - r.at) / 50, f = Math.max(0, Math.min(1, (t - r.start) / Math.max(1, r.end - r.start)));
    return { x: r.x, z: r.z, half: r.from + (r.to - r.from) * f, closing: f > 0 && f < 1, round: !!r.round, lid: r.lid ? r.lid.from + (r.lid.to - r.lid.from) * f : Infinity };
  }
  setBorder(limit: number | undefined): void { this.border = this.world.border = limit ?? Infinity; }

  private opens(): boolean {
    if (!carries(this.inventory.armor?.[1])) return false;
    const left = this.wingless - performance.now();
    if (left <= 0) return true;
    if (this.jumpQueued && !this.toggled && !this.physics.onGround && !this.physics.flying && !this.physics.inWater && this.state === 'playing') this.onWingless(left / 1000);
    return false;
  }

  private depart(id: string, x: number, y: number, z: number): void {
    const p = this.physics;
    this.fresh = true;
    this.showWorld(this.dimensions?.get(id)?.server.world ?? new World(dimensionType(id)));
    this.world.border = this.border;
    Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false });
    this.prev = { x, y, z };
    this.mount = null;
    this.trip = { ticks: 0, there: false };
    if (this.bosses.size) { this.bosses.clear(); this.hooks.onBosses?.([]); } // (whoever is in the next one is told anew)
    this.ear.leave();
    this.ear.portal('travel');
    this.hooks.onTravel?.(this.world.dimension);
    this.stream(this.chunkX(), this.chunkZ());
    this.chunkRenderer.setCenter(this.chunkX(), this.chunkZ(), true);
  }

  /** What is seen of gateways, of a portal that opens, and of a ball of dragon's breath that bursts. */
  private endFx(kind: 'gateway' | 'gatewayOpens' | 'portalOpens' | 'breathBursts', x: number, y: number, z: number): void {
    const p = this.particles, r = Math.random, g = () => r() - 0.5;
    if (kind === 'gateway') { this.gateLight(x, z); for (let i = 0; i < 40; i++) p.portal(x + g(), y + g() * 2, z + g(), g() * 3, g() * 3, g() * 3, i % 2 === 0); }
    else if (kind === 'gatewayOpens') { this.gateLight(x, z); p.explosion(x, y, z, 3, true); } // vanilla level event 3000
    else if (kind === 'portalOpens') for (let i = 0; i < 90; i++) p.portal(x + g() * 3, y + 0.2, z + g() * 3, g() * 2, r() * 2.5, g() * 2, true);
    else for (let i = 0; i < 200; i++) { // vanilla level event 2006
      const d = r() * 4, a = r() * Math.PI * 2;
      p.breath(x + Math.cos(a) * d * 0.1, y + 0.3, z + Math.sin(a) * d * 0.1, Math.cos(a) * d * 0.09, 0.01 + r() * 0.04, Math.sin(a) * d * 0.09);
    }
  }
  /** Shafts of light over gateways that were just used or made (vanilla TheEndGatewayRenderer). */
  private gateLight(x: number, z: number): void { this.shafts.show(Math.floor(x), Math.floor(z)); }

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
    await this.pool.init(this.meta.seed, this.meta.generator ?? 1, this.meta.explored);
    if (this.link) this.enterRemote(this.link);
    else await this.enterLocal();
    this.applySettings();

    // Stream the spawn area before handing control to the player.
    const r = Math.min(3, this.chunkRenderer.radius);
    const cx = this.chunkX(), cz = this.chunkZ();
    const needed: [number, number][] = [];
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dz * dz <= (r + 0.5) ** 2) needed.push([cx + dx, cz + dz]);
    // (A server with little power takes its time: only where nothing comes any more is it given up.)
    let moved = performance.now(), far = -1;
    for (;;) {
      this.stream(cx, cz);
      this.chunkRenderer.update(12);
      const done = needed.filter(([x, z]) => this.chunkRenderer.isColumnMeshed(x, z)).length;
      const loaded = needed.filter(([x, z]) => this.world.hasChunk(x, z)).length;
      progress(done < needed.length ? (loaded < needed.length ? (this.link ? 'Downloading terrain...' : 'Generating terrain...') : 'Building terrain...') : 'Ready', (loaded + done) / (needed.length * 2));
      if (done === needed.length) break;
      if ((this.state as GameState) === 'closed') return;
      if (this.link && !this.link.conn.up) throw new Error('The connection to the server was lost.');
      if (this.world.chunkCount + done !== far) { far = this.world.chunkCount + done; moved = performance.now(); }
      if (performance.now() - moved > 60_000) throw new Error('Timed out while loading the spawn area');
      await new Promise((res) => setTimeout(res, 16));
    }
    if (this.needsSpawn && this.serverPlayer) {
      const s = this.server.findSpawnPoint(Math.floor(this.physics.x), Math.floor(this.physics.z));
      this.physics.x = s.x; this.physics.y = s.y; this.physics.z = s.z;
      Object.assign(this.serverPlayer, s);
      this.meta.spawn = s;
      this.server.spawn = { ...s };
      if (this.meta.bonusChest) { this.server.placeBonusChest(this.meta.seed); delete this.meta.bonusChest; }
      this.prev = { ...s };
      await this.save();
    }
    // vanilla's debug world: nothing in it ever happens.
    if (variantOf(this.meta.generator).kind === 'debug') { this.server.sim.still = true; this.server.mobs.spawning = false; }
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
    } else if (mortal(mode)) p.flying = false;
    this.hooks.onFlyingChanged(p.flying);
    this.hooks.onGameMode?.(mode);
  }

  /** Whose eyes one looks out of, as a spectator. */
  watching: number | null = null;
  private leaving = false;
  /** Carried along with whoever is watched. */
  private follow(): void {
    const at = this.watching === null ? null : this.mobs.positionOf(this.watching) ?? this.others.positionOf(this.watching), p = this.physics;
    if (!at) return;
    p.x = at.x; p.y = at.y; p.z = at.z;
    p.vx = p.vy = p.vz = 0;
  }
  /** Clicks of a spectator: into somebody's head, or a look into a chest. */
  private spectatorClicks(): void {
    const t = this.interaction.target, e = this.interaction.entityTarget;
    while (this.input.consume('attack')) if (e && this.watching === null) this.send({ t: 'attack', id: e.id });
    while (this.input.consume('use')) if (t && this.watching === null && B.BLOCKS[t.block].menu) this.send({ t: 'placeBlock', x: t.x, y: t.y, z: t.z, face: t.face, height: 0 });
    while (this.input.consume('tap')) {
      if (e && this.watching === null) this.send({ t: 'attack', id: e.id });
      else if (t && this.watching === null && B.BLOCKS[t.block].menu) this.send({ t: 'placeBlock', x: t.x, y: t.y, z: t.z, face: t.face, height: 0 });
    }
    while (this.input.consume('pick')) this.hooks.spectator?.take();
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

  /** What is seen of sculk and of a warden's shout. */
  private sculkFx(kind: 'vibration' | 'shriek' | 'sculkSoul' | 'sculkCharge' | 'boom', x: number, y: number, z: number, id: string, n: number): void {
    const q = this.particles, g = () => Math.random() - Math.random(), [a = 0, b = 0, c = 0] = id.split(',').map(Number);
    if (kind === 'vibration') q.word(x, y, z, a, b, c, Math.max(2, n));
    else if (kind === 'shriek') q.shriek(x, y, z);
    else if (kind === 'boom') for (let i = 1; i < n; i++) q.boom(x + a * i, y + b * i, z + c * i);
    else if (kind === 'sculkSoul') { q.soul(x, y, z, g() * 0.03, g() * 0.03); for (let i = 0; i < 8; i++) q.effect(x + g() * 0.5, y, z + g() * 0.5, 0x2ad4d8); }
    else for (let i = 0; i < 5; i++) q.effect(x + g() * 0.5, y + 0.05, z + g() * 0.5, Math.random() < 0.5 ? 0x0f6f78 : 0x39d6e0);
  }

  /** What is seen of wind, maces, trial spawners and vaults. */
  private trialFx(kind: 'gust' | 'smash' | 'geyser' | 'omen' | 'eject' | 'trialNotice' | 'trialSpawn', x: number, y: number, z: number, id: string | undefined, n: number): void {
    const r = Math.random, g = () => r() - r(), q = this.particles, soul = id === 'ominous';
    if (kind === 'gust') q.gust(x, y, z, n);
    else if (kind === 'geyser') {
      // Water and steam shoot up out of the pool, bubbles rise through it.
      for (let i = 0; i < 8 * n; i++) q.bubble(x + g() * 0.4, y - r() * n, z + g() * 0.4);
      for (let i = 0; i < 26; i++) { const a = r() * Math.PI * 2, d = r() * 0.35; q.poof(x + Math.cos(a) * d, y + r() * 0.4, z + Math.sin(a) * d, Math.cos(a) * 0.03, 0.25 + r() * 0.45, Math.sin(a) * 0.03); }
      for (let i = 0; i < 14; i++) q.effect(x + g() * 0.6, y + r() * 3.5, z + g() * 0.6, r() < 0.5 ? 0xe4e06a : 0xc7f0dc);
    }
    else if (kind === 'smash') {
      // vanilla level event 2013: the ground below flies up all round, further out for a hard one.
      const under = this.world.getBlockOr(Math.floor(x), Math.floor(y - 0.2), Math.floor(z), 0);
      for (let i = 0; i < 40 * n; i++) {
        const a = r() * Math.PI * 2, d = r() ** 0.5 * 1.8 * n;
        if (under && i % 2) q.crumbs(x + Math.cos(a) * d, y + 0.1, z + Math.sin(a) * d, under, 1);
        else q.poof(x + Math.cos(a) * d, y + 0.1, z + Math.sin(a) * d, Math.cos(a) * 0.12, 0.05 + r() * 0.1, Math.sin(a) * 0.12);
      }
    } else if (kind === 'omen') {
      if (n > 1 && id) q.itemCrumbs(id, x, y, z, 6);
      for (let i = 0; i < 3 * n; i++) q.effect(x + g() * 0.4, y + g() * 0.4, z + g() * 0.4, r() < 0.5 ? 0x2a7fb0 : 0x1a4c7a);
    } else if (kind === 'eject') for (let i = 0; i < 20; i++) { q.flame(x + g() * 0.25, y, z + g() * 0.25, g() * 0.03, 0.04 + r() * 0.05, g() * 0.03, soul); if (i % 3 === 0) q.smoke(x + g() * 0.3, y, z + g() * 0.3); }
    else if (kind === 'trialSpawn') for (let i = 0; i < 20; i++) { const a = [x + (r() - 0.5) * 1.6, y + (r() - 0.5) * 1.6, z + (r() - 0.5) * 1.6] as const; q.smoke(...a); q.flame(...a, 0, 0, 0, soul); }
    else for (let i = 0; i < 30 + 5 * Math.min(10, n); i++) {
      // vanilla level event 3013: motes rise off every side of it.
      q.effect(x + g() * 0.65 * 1.4, y + g() * 0.65, z + g() * 0.65 * 1.4, soul ? 0x2bd4f0 : 0xf0a23c);
    }
  }

  /** Spray and bubbles about a fishing line (vanilla FISHING, BUBBLE and SPLASH particles). */
  private fishFx(kind: string, x: number, y: number, z: number): void {
    const r = Math.random, drop = (n: number, wide: number, up: number) => { for (let i = 0; i < n; i++) this.particles.spray(x + (r() - 0.5) * wide, y + 0.05, z + (r() - 0.5) * wide, (r() - 0.5) * up * 0.5, r() * up, (r() - 0.5) * up * 0.5); };
    if (kind === 'fishTrail') drop(3, 0.25, 0.08);
    else if (kind === 'fishRipple') drop(2, 0.2, 0.05);
    else if (kind === 'bobberSplash') drop(8, 0.35, 0.14);
    else if (kind === 'fishBites') drop(22, 0.5, 0.24);
  }

  /** Another player did something, or something happened to them. */
  /** Totems that went off, and how long they still spray: whose, and one's own as null (vanilla: 30 ticks). */
  private totems: { id: number | null; left: number }[] = [];
  private sprayTotems(): void {
    this.totems = this.totems.filter((t) => {
      const at = t.id === null ? { ...this.physics, height: 1.8 } : this.others.positionOf(t.id) ?? this.mobs.bulk(t.id);
      if (!at || --t.left < 0) return false;
      for (let i = 0; i < 16; i++) {
        const x = Math.random() * 2 - 1, y = Math.random() * 2 - 1, z = Math.random() * 2 - 1;
        if (x * x + y * y + z * z <= 1) this.particles.totem(at.x + x * 0.15, at.y + at.height * (0.5 + y / 4), at.z + z * 0.15, x * 0.9, (y + 0.2) * 0.9, z * 0.9);
      }
      return true;
    });
  }

  private playerEvent(id: number, ev: PlayerEvent): void {
    if (ev === 'totem' && !this.others.positionOf(id)) {
      this.totems.push({ id: null, left: 30 });
      this.ear.play('item.totem.use', { x: this.physics.x, y: this.physics.y + 1, z: this.physics.z });
      this.hooks.onTotem?.();
      return;
    }
    this.others.event(id, ev);
    const at = this.others.positionOf(id);
    if (!at) return;
    if (ev === 'hurt' || ev === 'death') this.ear.play(`entity.player.${ev}`, { x: at.x, y: at.y + 1, z: at.z, pitch: Game.jitter(0.2) });
    if (ev === 'crit') this.critBurst(at.x, at.y, at.z, 0.6, at.height);
    if (ev === 'totem') { this.totems.push({ id, left: 30 }); this.ear.play('item.totem.use', { x: at.x, y: at.y + 1, z: at.z }); }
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
  drawnLook(): string | null { return this.interaction.eating === null || !['bow', 'crossbow'].includes(this.interaction.useKind ?? '') ? null : drawnLook(this.interaction.usingItem, this.interaction.eating, false, this.useTicks()); }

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
    this.ear.mob(at, ev);
    switch (ev) {
      case 'totem': this.totems.push({ id, left: 30 }); break;
      case 'eatItem': {
        // vanilla Fox entity event 45: crumbs of what it is eating, at its mouth.
        const at2 = this.mobs.mouthOf(id);
        if (!at2) break;
        const fwd = new THREE.Vector3(-Math.sin(at2.yaw), 0, -Math.cos(at2.yaw));
        const right = new THREE.Vector3(Math.cos(at2.yaw), 0, -Math.sin(at2.yaw));
        // itemBurst places crumbs 0.6 ahead of and about 0.5 below the eyes it is given.
        const eye = new THREE.Vector3(at2.x, at2.y + 0.5, at2.z).addScaledVector(fwd, -0.6);
        this.particles.itemBurst(at2.item, 8, eye, fwd, right, new THREE.Vector3(0, 1, 0));
        break;
      }
      case 'ink':
        // vanilla Squid.spawnInk: a cloud of dark puffs behind it.
        for (let i = 0; i < 30; i++) {
          const s = 0.3 + Math.random() * 0.6, up = Math.random() * 0.6 - 0.3, f = Math.random() * Math.PI * 2;
          this.particles.smoke(at.x, at.y + 0.4, at.z, Math.cos(f) * s * 0.12, up * 0.12, Math.sin(f) * s * 0.12, true);
        }
        break;
      case 'spout':
        // A whale's breath: a column of spray, taller the larger it is, that opens and falls.
        this.spout(at, type === 'blue_whale' ? 8 : 3, type === 'blue_whale' ? 200 : 70);
        break;
      case 'breach': {
        // Down it comes: a crown of water all along it.
        const d = MOBS[type], k = at.baby ? d.babyScale : 1, fx = -Math.sin(at.yaw), fz = -Math.cos(at.yaw), y = this.waterTop(at.x, at.y, at.z);
        for (let i = 0, n = type === 'blue_whale' ? 260 : 90; i < n; i++) {
          const a = (Math.random() * (d.nose + d.tail) - d.tail) * k, f = Math.random() * Math.PI * 2, s = 0.08 + Math.random() * 0.22;
          if (i % 3 === 0) this.particles.mist(at.x + fx * a + Math.cos(f) * d.width * k * 0.5, y + 0.2, at.z + fz * a + Math.sin(f) * d.width * k * 0.5, Math.cos(f) * s, 0.15 + Math.random() * (type === 'blue_whale' ? 0.6 : 0.35), Math.sin(f) * s, (type === 'blue_whale' ? 0.55 : 0.3) * (0.6 + Math.random()));
          else this.particles.spray(at.x + fx * a + Math.cos(f) * d.width * k * 0.5, y + 0.1, at.z + fz * a + Math.sin(f) * d.width * k * 0.5, Math.cos(f) * s, 0.2 + Math.random() * (type === 'blue_whale' ? 0.75 : 0.45), Math.sin(f) * s);
        }
        break;
      }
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

  /** Where the water over a spot ends (or the spot itself, when it is not in water). */
  private waterTop(x: number, y: number, z: number): number {
    const bx = Math.floor(x), bz = Math.floor(z);
    let by = Math.floor(y);
    for (let i = 0; i < 24 && B.FLUID_KIND[this.world.getBlock(bx, by, bz)] === B.FLUID_WATER; i++) by++;
    return Math.max(y, by);
  }
  private spout(at: { x: number; y: number; z: number; yaw: number; type: MobType; baby?: boolean }, high: number, n: number): void {
    const d = MOBS[at.type], k = at.baby ? d.babyScale : 1, off = (d.nose * 0.5) * k, x = at.x - Math.sin(at.yaw) * off, z = at.z - Math.cos(at.yaw) * off, y = Math.max(at.y + d.height * k, this.waterTop(x, at.y, z)), up = Math.sqrt(high * k) * 0.29, big = Math.sqrt(high * k);
    for (let i = 0; i < n; i++) {
      const f = Math.random() * Math.PI * 2, s = Math.random() * 0.05 * Math.sqrt(high);
      // Most of it is mist, that shoots up as a column (the fastest goes highest) and opens out at the top.
      if (i % 4 !== 0) { const v = 0.15 + 0.85 * Math.random(); this.particles.mist(x + Math.cos(f) * s, y + Math.random() * 0.4, z + Math.sin(f) * s, Math.cos(f) * s * v * 0.7, high * k * 0.135 * v, Math.sin(f) * s * v * 0.7, (0.1 + 0.16 * v) * big * (0.7 + Math.random() * 0.6)); }
      else this.particles.spray(x, y, z, Math.cos(f) * s, up * (0.55 + Math.random() * 0.5), Math.sin(f) * s);
    }
  }

  /** Vanilla's usual random pitch spread: 1 + (r - r) * spread. */
  private static jitter(spread: number): number {
    return 1 + (Math.random() - Math.random()) * spread;
  }

  /** What may be used here the next moment: all one has in reach, and what the others hold. */
  private *atHand(): Generator<string> {
    for (let i = 0; i < 9; i++) { const it = this.inventory.slots[i]; if (it) yield it.item; }
    if (this.inventory.offhand) yield this.inventory.offhand.item;
    yield* this.others.carried();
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
      // (With a click right behind it, it waits for that click: no tick may come between the two. See GameServer.blow.)
      if (!this.input.waiting?.('attack')) this.handleHotbarInput();
      // Every queued jump press counts, timed when it happened (not per frame).
      for (let at = this.input.consumeTime('jump'); at !== null; at = this.input.consumeTime('jump')) {
        this.jumpQueued = true;
        if (this.mode !== 'creative' || this.mount) continue;
        if (at - this.lastJumpPress < 350) {
          this.physics.flying = !this.physics.flying;
          // Both presses within one frame: still on the ground, so jump off it (vanilla LocalPlayer.aiStep).
          this.physics.vy = this.physics.flying && this.physics.onGround ? JUMP_VELOCITY : 0;
          this.hooks.onFlyingChanged(this.physics.flying);
          this.lastJumpPress = -1e9;
          this.toggled = true;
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
    this.swingWith(a);
    const px = this.prev.x + (this.physics.x - this.prev.x) * a;
    const py = this.prev.y + (this.physics.y - this.prev.y) * a;
    const pz = this.prev.z + (this.physics.z - this.prev.z) * a;
    const cam = this.renderer.camera;
    const dead = this.state === 'dead';
    // Dying: the view sinks and rolls over (vanilla bobHurt death tilt).
    const deathT = dead ? Math.min(this.deathTicks + a, 20) : 0;
    cam.position.set(px, py + this.eyeAt(a) - (dead ? 1.3 * Math.min(1, deathT / 20) : 0), pz);
    cam.rotation.set(this.pitch, this.yaw, 0);
    const bed = this.sleeping, stage = this.stage;
    if (stage) {
      // At the end of a minigame everybody looks at the podium: down towards it, then slowly past.
      const t = (performance.now() - stage.since) / 1000, k = (1 - Math.min(1, t / 2.8)) ** 3, sway = Math.sin(t * 0.35);
      cam.position.set(stage.x + sway * 1.1, stage.y + k * 5 + t * 0.03, stage.z + k * 5 - t * 0.12);
      cam.rotation.set(stage.pitch - k * 0.22, stage.yaw + sway * 0.055, 0);
    } else if (bed) {
      // Lying in bed (vanilla Camera.setup): eyes 0.2 above the body plus 0.3, looking level along the bed to its foot.
      const [fx, fz] = B.FACING_STEP[bed.facing];
      cam.position.set(bed.x + 0.5, bed.y + 0.6875 + 0.2 + 0.3, bed.z + 0.5);
      cam.rotation.set(0, Math.atan2(fx, fz), 0);
    }
    else if (this.outside) {
      // vanilla Camera.setup: four blocks back from the eyes along the look, or ahead of them and facing them; more behind a happy ghast.
      const s = this.settings().view === 'front' ? 1 : -1, cp = Math.cos(this.pitch), dx = -Math.sin(this.yaw) * cp * s, dy = Math.sin(this.pitch) * s, dz = -Math.cos(this.yaw) * cp * s, e = cam.position;
      const d = roomBehind(this.world, e.x, e.y, e.z, dx, dy, dz, this.mount && this.mobs.lookOf(this.mount.id)?.type === 'happy_ghast' ? 8 : 4);
      cam.position.set(e.x + dx * d, e.y + dy * d, e.z + dz * d);
      if (s > 0) cam.rotation.set(-this.pitch, this.yaw + Math.PI, 0);
    }
    const eyes = this.watching === null ? null : this.mobs.eyesOf(this.watching, a) ?? this.others.eyesOf(this.watching, a);
    if (eyes) { cam.position.set(eyes.x, eyes.y, eyes.z); cam.rotation.set(eyes.pitch, eyes.yaw, 0); }
    const kind = eyes && 'type' in eyes ? eyes.type : null;
    this.renderer.post.kind = kind === 'creeper' ? 'creeper' : kind === 'spider' || kind === 'cave_spider' ? 'spider' : kind === 'enderman' ? 'invert' : 'none';
    // Hurt shake, death roll and view bobbing (vanilla bobHurt + bobView, applied in view space).
    const hurt = this.hurtTime > 0 ? Math.max(0, (this.hurtTime - a) / 10) : 0;
    const walked = this.bobPhase + (this.bobPhase - this.prevBobPhase) * a;
    const bobOn = s.viewBobbing && !this.physics.flying;
    const bobAmt = bobOn ? this.prevBobAmount + (this.bobAmount - this.prevBobAmount) * a : 0;
    if (!bed && !stage && (dead || hurt > 0 || bobAmt > 0)) {
      viewBob(this.shake.identity(), hurt, this.hurtDir, dead ? deathT : 0, walked, dead ? 0 : bobAmt, s.damageTilt);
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
    // vanilla: through a spyglass everything is ten times as near, whatever the other effects, and one turns an eighth as far.
    const scope = this.scoping;
    this.input.scoped = scope;
    this.hooks.onScope?.(scope);
    this.fovBoost += ((scope ? 0.1 : targetFov / s.fov) - this.fovBoost) * Math.min(1, dt * (scope || this.fovBoost < 0.6 ? 14 : 10));
    // Vanilla getFov: water or lava at the eyes narrows the view to 6/7 (scaled by FOV effects).
    const fluidFov = this.env.submerged !== 'none' && s.fovEffects ? 6 / 7 : 1;
    this.renderer.setFov(s.fov * this.fovBoost * fluidFov);
    // vanilla: nausea eases in and out, and the view stretches and spins.
    this.nausea = Math.max(0, Math.min(1, this.nausea + (this.stats.effects.includes('nausea') ? dt / 7.5 : -dt)));
    // vanilla: a portal does the same to the view, spinning faster.
    this.portalView = this.portalWas + (this.portalNow - this.portalWas) * a;
    this.renderer.setNausea(Math.max(this.nausea, this.portalView) * s.distortion, (this.ticks + a) * (this.nausea > 0 ? 7 : 20) * DEG);

    // Targeting and interaction.
    const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const ex = px, ey = py + this.eyeAt(a), ez = pz;
    this.interaction.updateTarget(ex, ey, ez, dir.x, dir.y, dir.z);
    if (this.state === 'playing') this.handleHotbarInput();
    if (this.state === 'playing' && this.spectating) this.spectatorClicks();
    else if (this.state === 'playing' && !this.held && !this.trip) {
      this.interaction.frame(this.input);
      this.interaction.updateTarget(ex, ey, ez, dir.x, dir.y, dir.z);
    }
    this.link?.flush(); // a click does not wait for the next tick
    const aim = this.interaction.target, t = this.mode === 'adventure' || this.bare || this.watching !== null || (this.spectating && aim && !B.BLOCKS[aim.block].menu) ? null : aim; // (nothing to be broken there: vanilla shows no frame)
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
    this.beacons.update(this.time);
    this.books.update(a, cam.position.x, cam.position.y, cam.position.z);
    this.arrows.update(a);
    this.shafts.update(a);
    this.bobbers.update(a, cam, (owner, off) => (owner === this.playerId ? this.ownRodTip(cam, off, a) : this.others.rodTip(owner, off, a)));
    this.mobs.shadows = s.entityShadows;
    this.mobs.mount = this.mount && { id: this.mount.id, steer: this.steering && !this.rises, yaw: this.yaw, pitch: this.pitch };
    this.mobs.pull = this.oars;
    this.mobs.lookedAt = this.interaction.entityTarget?.id ?? null;
    this.mobs.props.gaze = { yaw: this.yaw, pitch: this.pitch };
    this.others.update(a, cam.position.x, cam.position.y, cam.position.z, this.mobs.guests);
    if (this.outside) {
      if (this.mount) this.own.at(px, py, pz);
      this.own.people.update(a, cam.position.x, cam.position.y, cam.position.z, this.ownGuest);
      this.mobs.guests.push(...this.ownGuest);
    }
    {
      // vanilla Player.getRopeHoldPosition in first person: low, a little to the right, just ahead.
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      this.mobs.leadHand = { id: this.playerId, x: cam.position.x + c * 0.5 - s * 0.8, y: cam.position.y - 0.55, z: cam.position.z - s * 0.5 - c * 0.8 };
    }
    this.mobs.update(a, cam.position.x, cam.position.y, cam.position.z);
    this.fangs.update(a);
    this.curse.update(a, cam);
    this.particles.update(a);

    // Streaming.
    this.stream(this.chunkX(), this.chunkZ());
    if (this.link) this.haze();
    this.chunkRenderer.setCenter(this.chunkX(), this.chunkZ());
    this.chunkRenderer.update(4);
    const lens = cam.position;
    this.chunkRenderer.cull(lens.x, lens.y, lens.z, this.mode === 'spectator' && B.IS_OPAQUE[this.world.getBlockOr(Math.floor(lens.x), Math.floor(lens.y), Math.floor(lens.z), B.AIR)] !== 0);
    this.moving.update(this.world, a, cam.position, this.chunkRenderer.options);
    this.lids.update(this.world, a, this.chunkRenderer.options);
    this.gliding.update(this.world.gliders, a, cam.position, this.chunkRenderer.options);

    if (performance.now() - this.lastAutosave > AUTOSAVE_MS) {
      this.lastAutosave = performance.now();
      if (this.storage) void this.save().then(() => this.hooks.toast('World saved')).catch((e) => console.error('Autosave failed', e));
    }
    // First-person hand (hidden in bed, like vanilla).
    this.hand.visible = !dead && !bed && !stage && !this.spectating && !this.oars && !this.outside && !this.bare;
    this.hand.unseen = !!this.effects.get('invisibility');
    this.hand.setView(this.yaw, this.pitch);
    this.hand.spins = !!this.physics.spin;
    // Drinking uses the eating pose (vanilla UseAnim.DRINK shares applyEatTransform).
    this.hand.setUse(this.interaction.eating, this.useTicks(), ({ bow: 'bow', crossbow: 'crossbow', block: 'block', spear: 'spear', trident: 'trident', eat: 'eat', drink: 'eat', scope: 'scope', toot: 'toot', pouch: 'pouch' } as const)[this.interaction.useKind ?? 'eat'], this.interaction.usingHand);
    const eye = this.lightAt(px, py + this.eyeAt(a), pz);
    this.hand.setAttackStrength(this.interaction.attackStrength(1));
    this.hooks.onAttackStrength?.(this.state === 'playing' ? this.interaction.attackStrength(0) : 1, this.state === 'playing' && this.interaction.fullHitReady());
    // Vanilla draws the hand at 70 degrees whatever the FOV setting; inside water or lava it narrows (fovEffectScale).
    const handFov = HAND_FOV * (this.env.submerged !== 'none' && s.fovEffects ? 6 / 7 : 1);
    this.ear.listen(cam.position, this.yaw, this.pitch, this.env.submerged === 'water');
    if (this.state === 'paused' && !this.link) this.ear.hush();
    this.decor.frame(this.partialTick);
    this.shapes.update(cam.position.x, cam.position.y, cam.position.z, this.world.minY, this.world.maxY, () => this.boxes());
    cam.updateMatrixWorld();
    this.chunkRenderer.aim(cam);
    this.renderer.render(this.time, (gl) => this.hand.render(gl, {
      a, bobPhase: walked, bob: bobAmt, hurt, hurtDir: this.hurtDir, tilt: s.damageTilt, light: eye, fov: handFov, aspect: this.renderer.camera.aspect,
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
    env.dayTime = this.hour ?? this.dayTime + this.partialTick;
    env.flash = this.lightning.flash > 0 && !this.settings().hideFlashes ? Math.min(1, this.lightning.flash - this.partialTick) : 0;

    // Is the eye inside a fluid? Fluid fills its cell up to its surface, or fully under more of it.
    const ex = Math.floor(eye.x), ey = Math.floor(eye.y), ez = Math.floor(eye.z);
    const id = this.world.getBlock(ex, ey, ez);
    const kind = B.FLUID_KIND[id];
    let submerged: Environment['submerged'] = 'none';
    if (kind) {
      const full = B.FLUID_KIND[this.world.getBlock(ex, ey + 1, ez)] === kind;
      if (eye.y - ey < (full ? 1 : fluidSurface(id))) submerged = kind === B.FLUID_WATER ? 'water' : 'lava';
    }
    if (submerged === 'none' && this.world.getBlock(ex, ey, ez) === B.POWDER_SNOW) submerged = 'snow';
    env.submerged = submerged;
    // Behind the submarine's glass one sees far and clearly, and its lamps light what lies ahead.
    env.porthole = submerged === 'water' && this.aboard?.type === 'submarine';

    env.nightVision = Math.max(this.effects.nightVision(this.partialTick), env.porthole ? 0.45 : 0);
    env.blindness = this.spectating ? 0 : this.effects.blindness(this.partialTick);
    env.darkness = this.spectating ? 0 : this.effects.darkness(this.partialTick, this.settings().darknessPulse);

    const dark = !this.world.dimension.hasSkyLight || this.spectating || eye.y > this.world.seaLevel - 6 || this.lightAt(eye.x, eye.y, eye.z)[0] > 0 ? 0 : 1;
    this.cavern += Math.sign(dark - this.cavern) * Math.min(Math.abs(dark - this.cavern), dt * 0.8);
    env.cavern = this.cavern;
    const own = this.cave ? biomeById(this.cave) : null;
    env.cavernHaze = own && own.fogColor !== biomeById(0).fogColor ? own.fogColor : undefined;
    // vanilla GameRenderer.darkenWorldAmount: the sky darkens in a second while a wither is about.
    const dread = [...this.bosses.values()].some((b) => b.dark) ? 1 : 0;
    this.dread += Math.sign(dread - this.dread) * Math.min(Math.abs(dread - this.dread), dt * 0.8);
    env.dread = this.dread;

    // Biome colours blended over a 5x5 grid of 4-block cells around the camera (vanilla blends this way).
    if (--this.envRefresh <= 0) {
      this.envRefresh = 10;
      let sr = 0, sg = 0, sb = 0, wr = 0, wg = 0, wb = 0, fr = 0, fg = 0, fb = 0, hr = 0, hg = 0, hb = 0, n = 0;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const x = ex + dx * 4, z = ez + dz * 4;
        const c = this.world.getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
        if (!c) continue;
        const b = biomeById(this.cave || c.getBiome(x & 15, z & 15));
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
        env.enclosed = here.hasSkyLight ? null : { haze: here.starless ? pack(hr * 0.15, hg * 0.15, hb * 0.15) : pack(hr, hg, hb), ambient: here.ambientLight, ...(here.starless ? { end: this.endGlow } : {}) };
      }
    }
    if (this.world.dimension.starless) Object.assign(this.endGlow, endFlash(env.dayTime), this.settings().hideFlashes ? { flash: 0 } : null);
    this.renderer.setEnvironment(env);
    const s = this.settings();
    const ring = this.ringNow();
    if (ring?.round) this.edge.circle(eye.x, eye.y, eye.z, this.time, ring.half, ring.lid, ring.x, ring.z, ring.closing);
    else if (ring) this.edge.update(eye.x, eye.y, eye.z, this.time, ring.half, ring.x, ring.z, ring.closing); else this.edge.update(eye.x, eye.y, eye.z, this.time, this.world.border);
    this.beams.group.visible = s.waypoints === 'beams';
    if (this.beams.group.visible) this.beams.update(eye.x, eye.z, this.time);
    this.airdrops.update(eye.x, eye.z, this.time);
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
    if (this.input.hotbarSelect !== null) {
      slot = this.input.hotbarSelect; this.input.hotbarSelect = null;
      const held = this.input.hotbarWith;
      if (this.spectating) { this.hooks.spectator?.key(slot); slot = inv.selected; }
      else if (held && this.mode === 'creative') { this.hooks.onHotbarKeys?.(slot, held === 'load'); return; }
    }
    if (this.input.hotbarScroll !== 0 && this.spectating && this.hooks.spectator?.scroll(this.input.hotbarScroll)) this.input.hotbarScroll = 0;
    if (this.input.hotbarScroll !== 0 && this.spectating) {
      // vanilla MouseHandler.onScroll: a spectator's wheel changes flying speed by 0.005 a notch, 0 to 0.2.
      const p = this.physics;
      p.flySpeed = Math.min(0.2, Math.max(0, (p.flySpeed ?? 0.05) - this.input.hotbarScroll * 0.005));
      this.input.hotbarScroll = 0;
    }
    if (this.spectating) return; // no hotbar while spectating
    if (this.input.hotbarScroll !== 0) {
      slot = (((slot + this.input.hotbarScroll) % 9) + 9) % 9;
      this.input.hotbarScroll = 0;
    }
    if (slot !== inv.selected) this.selectSlot(slot);
  }

  /** Put what both hands hold into the first-person view. */
  private showHands(): void {
    const inv = this.inventory, main = inv.slots[inv.selected], off = inv.offhand;
    const mapOf = (s: typeof main | undefined) => (s?.map ? s.map.id : null);
    this.hand.setItem(main?.item ?? null, 'main', loadOf(main), glints(main), main?.lodestone, mapOf(main));
    this.hand.setItem(off?.item ?? null, 'off', loadOf(off), glints(off), off?.lodestone, mapOf(off));
  }

  selectSlot(slot: number): void {
    if (slot < 0 || slot > 8) return;
    if (slot !== this.inventory.selected) this.hooks.onHotbar?.();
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
    for (const b of this.items.burning()) this.particles.smoke(b.x, b.y + 0.5, b.z); // vanilla PrimedTnt.tick
    for (const b of this.items.winds()) if (Math.random() < 0.6) this.particles.whirl(b.x + (Math.random() - 0.5) * 0.3, b.y + 0.12 + (Math.random() - 0.5) * 0.3, b.z + (Math.random() - 0.5) * 0.3, 0.18);
    for (const b of this.items.rockets()) {
      // vanilla FireworkRocketEntity.tick: sparks behind it (under one's own feet if it is one's own).
      const at = b.bob === ROCKET_WORN && this.boosts.length && Math.hypot(b.x - this.physics.x, b.y - this.physics.y, b.z - this.physics.z) < 12 ? this.physics : b, g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.1;
      this.particles.spark(at.x, at.y, at.z, g(), -(b.y - b.py) * 0.5, g(), 0xffffff);
    }
    // vanilla EyeOfEnder.tick: a violet spark a tick.
    for (const e of this.items.eyes()) this.particles.portal(e.px + (Math.random() - 0.5) * 0.6, e.py - 0.5, e.pz + (Math.random() - 0.5) * 0.6, e.x - e.px, e.y - e.py, e.z - e.pz);
    this.fireworks.tick();
    if (this.world.dimension.starless) {
      // vanilla ClientLevel: a second and a half after the light, from where it was.
      const now = endFlash(this.dayTime);
      if (now.flash > 0 && endFlash(this.dayTime - 1).flash === 0) this.flashHeard = 30;
      else if (this.flashHeard > 0 && --this.flashHeard === 0) this.ear.play('weather.end_flash', { x: this.physics.x + now.x * 10, y: this.physics.y + 1.6 + now.y * 10, z: this.physics.z + now.z * 10, volume: 1, pitch: 0.95 + Math.random() * 0.1, category: 'weather' });
    } else this.flashHeard = 0;
    for (const b of this.items.fireballs()) this.particles.smoke(b.x, b.y + 0.5, b.z); // vanilla AbstractHurtingProjectile.tick
    this.orbs.tick();
    this.beacons.tick();
    this.lids.tick(this.world, this.physics.x, this.physics.y, this.physics.z);
    this.books.tick((x, y, z) => {
      const near = (o: { x: number; y: number; z: number }) => (o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 < 9;
      return near(this.physics) ? this.physics : this.others.near(near);
    }, this.physics.x, this.physics.z);
    this.arrows.tick();
    this.mobs.tick(this.physics);
    this.fangs.tick();
    this.curse.tick();
    this.others.tick();
    this.own.tick(this.outside ? this.seenSelf() : null);
    if (this.mount) this.rideTick();
    if (this.link) { this.link.tick(); this.world.moving.step(); }
    else {
      const from = performance.now();
      this.dimensions!.tick();
      this.crew?.tick();
      this.ease.took(performance.now() - from);
      for (const r of this.dimensions!.all) r.server.mobs.strain = this.ease.level;
    }
    if (this.world.moving.size) this.pushedAlong();
    this.onTick?.();
    this.particles.tick();
    // The player's own effect swirls (vanilla LivingEntity.tickEffects, one tick in four, in a 0.6 x 1.8 box).
    // Seen from inside the box, only those starting below the shoulders are made: one born at the eyes
    // would fill the view (they rise from below into sight, as in vanilla's first person).
    this.effects.tick();
    this.hazes.tick(this.physics.x, this.physics.z);
    this.shafts.tick();
    if (this.totems.length) this.sprayTotems();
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
    if (!this.trip) {
      const c = this.renderer.camera.position;
      this.ear.air(c.x, c.y, c.z, this.env.submerged === 'water', this.weather.rain);
      this.ear.soaring(this.rises ? Math.hypot(c.x - this.lastEar.x, c.y - this.lastEar.y, c.z - this.lastEar.z) : 0);
      this.lastEar.copy(c);
      this.ear.engines(this.mobs.crewed(), this.mount?.id ?? null, c);
      this.ear.carts(this.mobs.rolling(), this.mount?.id ?? null, c, this.env.submerged === 'water');
      this.ear.buzz((type, most) => this.mobs.nearest(type, most, c.x, c.y, c.z, 16));
    }
    if (!this.timeHeld && (this.link ? !['arena', 'mcc'].includes(this.link.info.server.rules.mode) : !this.server.sim.still)) this.dayTime++;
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
    const inPortal = this.state !== 'dead' && !this.spectating && !this.mount && !!touchedPortal(this.world, p, PLAYER_WIDTH, poseHeight(p.crouching, p.prone));
    if (!inPortal) this.fresh = false;
    if (inPortal && !this.fresh && this.portalNow === 0) this.ear.portal('trigger');
    this.portalNow = Math.max(0, Math.min(1, this.portalNow + (inPortal && !this.fresh ? 0.0125 : -0.05)));
    if (this.state === 'dead') { this.deathTicks++; return; }
    if (this.watching !== null) {
      this.follow();
      if (this.input.sneak && !this.leaving && this.state === 'playing') { this.leaving = true; this.send({ t: 'spectate', do: 'stop' }); }
      return;
    }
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
      p.inWater = !this.aboard && isInWater(this.world, p);
      p.swimming = p.prone = false;
      this.jumpQueued = false;
      this.prevEyeH = this.eyeH;
      this.eyeH += (eyeHeight(false) - this.eyeH) * 0.5;
      this.prevBobAmount = this.bobAmount; this.bobAmount *= 0.6;
      this.prevBobPhase = this.bobPhase;
      this.useTick();
      return;
    }
    this.boosts = this.boosts.filter((b) => b.left > 0);
    const wasFlying = p.flying;
    const creative = !mortal(this.mode);
    const playing = this.state === 'playing' && !this.held;
    // Eating slows you to a fifth, and no sprint starts meanwhile, but one there is goes on; sprinting needs more than 6 food (vanilla).
    // (vanilla use_effects: a lowered spear slows nobody.)
    const using = this.interaction.eating !== null && this.interaction.useKind !== 'spear';
    const slow = using ? 0.2 : 1;
    // (vanilla LocalPlayer.canStartSprinting: nor does anyone blind start to.)
    const fed = creative || this.stats.food > 6, canSprint = fed && !using && !this.effects.get('blindness');
    const spun = !!p.spin, was = { x: p.x, y: p.y, z: p.z };
    // Freeze the player while the chunk they stand in is not loaded yet.
    if (this.world.isLoadedAt(p.x, p.z)) {
      if (this.mode !== 'spectator' && !this.ghosts) this.pushFromMobs(p);
      this.glide(p);
      among(this.backsUnder(p), () => tickPhysics(p, {
        forward: playing ? this.input.forward * slow : 0, strafe: playing ? this.input.strafe * slow : 0,
        jump: playing && (this.input.jump || this.jumpQueued || this.hop),
        // Sneak descends while flying (vanilla); C still works too.
        descend: playing && (this.input.descend || (p.flying && this.input.sneak)),
        sneak: playing && this.input.sneak && !p.flying,
        sprint: playing && this.input.sprint && canSprint, sprintOn: playing && fed, swims: true, yaw: this.yaw,
        // (Any key, button or tap that jumps opens the wings: the press counts, not the holding.)
        pitch: this.pitch, wings: this.opens(), pressed: playing && this.jumpQueued && !this.toggled, rockets: this.boosts.length,
        lift: this.effects.level('levitation'),
        speed: p.flying ? 1 : this.stats.speed ?? 1,
        strider: enchantLevel(this.inventory.armor?.[3], 'depth_strider'),
        snowshoes: snowBoots(this.inventory.armor?.[3]?.item),
        soul: enchantLevel(this.inventory.armor?.[3], 'soul_speed'), creep: enchantLevel(this.inventory.armor?.[2], 'swift_sneak'),
        grace: this.stats.effects.includes('dolphins_grace'), weaves: this.stats.effects.includes('weaving'),
        leap: this.effects.level('jump_boost'), slowFalling: this.stats.effects.includes('slow_falling'),
      }, this.world));
    }
    if (spun) this.ram(p, was);
    this.jumpQueued = this.toggled = false;
    this.hop = playing && this.settings().autoJump && shouldAutoJump(this.world, p, this.prev.x, this.prev.z, this.input, this.yaw, 0.1 * (p.sprinting ? 1.3 : 1) * (this.stats.speed ?? 1), this.effects.level('jump_boost'));
    for (const b of this.boosts) b.left--;
    this.prevEyeH = this.eyeH;
    this.eyeH += (eyeHeight(p.crouching, p.prone) - this.eyeH) * 0.5;
    if (wasFlying !== p.flying) this.hooks.onFlyingChanged(p.flying);
    // View bobbing follows horizontal distance walked on the ground.
    this.prevBobAmount = this.bobAmount;
    const hd = Math.hypot(p.x - this.prev.x, p.z - this.prev.z);
    this.prevBobPhase = this.bobPhase;
    this.bobPhase += hd * 0.6;
    this.ear.flight(p.gliding ? p.vx * p.vx + p.vy * p.vy + p.vz * p.vz : null);
    this.ear.body(p, p.x - this.prev.x, p.y - this.prev.y, p.z - this.prev.z);
    const targetBob = p.onGround && !p.flying ? Math.min(0.1, hd) : 0;
    this.bobAmount += (targetBob - this.bobAmount) * 0.4;
    this.send({
      t: 'move', x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch, onGround: p.onGround, flying: p.flying,
      sprinting: p.sprinting, sneaking: p.crouching, ...(p.glided ? { gliding: true } : {}), ...(p.swimming ? { swimming: true } : {}), ...(p.spin ? { spinning: true } : {}), jumped: p.jumped, tp: this.teleportId, ...(this.link && this.world.gliders.size ? { w: this.world.gliders.near(p.x, p.z)?.tick } : {}),
    });
    this.useTick();
  }

  /** Is it raining on this spot, as far as the page can tell? */
  private rainsAt(x: number, y: number, z: number): boolean { return this.weather.raining && this.precipitationSource.kindAt(x, z) === 1 && this.world.getHeight(x, z) <= y; }
  /** In water, or out in the rain (vanilla isInWaterOrRain). */
  private wet(): boolean {
    const p = this.physics, tall = poseHeight(p.crouching, p.prone), x = Math.floor(p.x), z = Math.floor(p.z);
    return isInWater(this.world, p, undefined, tall) || this.rainsAt(x, Math.floor(p.y), z) || this.rainsAt(x, Math.floor(p.y + tall), z);
  }

  /** Riptide takes them along: off the ground at once, and spinning (vanilla TridentItem.releaseUsing). */
  private spin(p: PhysicsState): void {
    p.spin = SPIN_TICKS;
    if (p.onGround) moveBox(p, PLAYER_WIDTH / 2, poseHeight(p.crouching, p.prone), this.world, 0, SPIN_LIFT, 0, false);
  }
  /** Whoever spins strikes the first body in the way, and is thrown back by it (vanilla checkAutoSpinAttack). */
  private ram(p: PhysicsState, was: { x: number; y: number; z: number }): void {
    const h = PLAYER_WIDTH / 2, tall = poseHeight(p.crouching, p.prone), { min, max, abs } = Math;
    for (const b of [...this.mobs.targets(), ...this.others.targets()]) {
      if (b.x + b.halfWidth <= min(p.x, was.x) - h || b.x - b.halfWidth >= max(p.x, was.x) + h || b.z + b.halfWidth <= min(p.z, was.z) - h || b.z - b.halfWidth >= max(p.z, was.z) + h || b.y + b.height <= min(p.y, was.y) || b.y >= max(p.y, was.y) + tall || abs(b.y - p.y) > 64) continue;
      this.send({ t: 'attack', id: b.id as number });
      p.spin = 0;
      p.vx *= -0.2; p.vy *= -0.2; p.vz *= -0.2;
      return;
    }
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
      if (remaining <= 25 && remaining > 0 && remaining % 4 === 0) this.ear.mouthful(this.interaction.usingItem ?? '', true, null);
    }
    const eating = this.interaction.useKind === 'eat' ? this.interaction.eating : null;
    if (eating !== null) {
      this.eatingItem = this.interaction.usingItem ?? this.eatingItem;
      const remaining = this.useTicks() - eating;
      if (this.eatingItem && remaining <= 25 && remaining > 0 && remaining % 4 === 0) {
        this.itemParticles(this.eatingItem, 5);
        this.ear.mouthful(this.eatingItem, false, null);
      }
    }
  }

  /** Looking through a spyglass (vanilla Player.isScoping, in the first person). */
  private get scoping(): boolean { return this.interaction.useKind === 'scope' && !this.outside && this.state === 'playing'; }

  /** The mount obeys: the front seat of a saddled one. */
  private get steering(): boolean {
    const l = this.mount && this.mobs.lookOf(this.mount.id);
    if (l && craftOf(l.type)) return false; // a boat has a helm: it does not turn with the look
    if (!l || this.mount!.seat !== 0 || !(l.type === 'happy_ghast' ? l.extra?.body : l.extra?.saddle && MOBS[l.type].mount?.saddle)) return false;
    // A strider or a pig goes where it likes unless what it eats is held out before it (vanilla getControllingPassenger).
    const led = LED_BY[l.type];
    return !led || [this.inventory.slots[this.inventory.selected], this.inventory.offhand].some((s) => s?.item === led.stick);
  }

  /** Where the line leaves this player's own rod, in the first person (vanilla: a point on the near plane, moved by the swing). */
  private ownRodTip(cam: THREE.PerspectiveCamera, offhand: boolean, a: number): { x: number; y: number; z: number } {
    const off = offhand !== this.hand.lefty;
    const swing = Math.sin(Math.sqrt(this.hand.swingAt(a)) * Math.PI), h = Math.tan(cam.fov * Math.PI / 360) * 0.685;
    const v = new THREE.Vector3((off ? -1 : 1) * 0.525 * h * cam.aspect, -0.13 * h, -0.685).applyEuler(new THREE.Euler(-swing * 0.7, (off ? -1 : 1) * swing * 0.5, 0));
    return v.applyMatrix4(cam.matrixWorld);
  }

  /** Jukeboxes that play, and for how many ticks yet. */
  private discs = new Map<string, { x: number; y: number; z: number; left: number; disc: Disc }>();
  private tickDiscs(): void {
    for (const [k, d] of this.discs) {
      if (--d.left <= 0) { this.discs.delete(k); continue; }
      if (d.left % 20 === 0) this.particles.note(d.x + 0.5, d.y + 1.2, d.z + 0.5);
    }
  }
  /** The nearest jukebox that plays within earshot, for the music player. */
  record(): { key: string; piece: string; seconds: number; x: number; y: number; z: number } | null {
    let best = null, near = DISC_RANGE;
    for (const [key, d] of this.discs) {
      const r = Math.hypot(d.x + 0.5 - this.physics.x, d.y + 0.5 - this.physics.y, d.z + 0.5 - this.physics.z);
      if (r < near) { near = r; best = { key, piece: d.disc.piece, seconds: d.disc.seconds - d.left / 20, x: d.x + 0.5, y: d.y + 0.5, z: d.z + 0.5 }; }
    }
    return best;
  }

  private readonly lastEar = new THREE.Vector3();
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
    const sub = this.aboard?.type === 'submarine';
    this.send({ t: 'ride', ...((this.rises || sub) && jump ? { jump } : {}), ...(sub && on && this.input.descend ? { down: true } : {}), forward: on ? this.input.forward : 0, strafe: on ? this.input.strafe : 0, sneak: on && this.input.sneak, sprint: on && this.input.sprint && (this.mode === 'creative' || this.stats.food > 6), yaw: this.yaw, pitch: this.pitch, leap });
  }

  /** The boat one sits in. */
  private get aboard(): { type: CraftType; at: NonNullable<ReturnType<MobRenderer['positionOf']>> } | null {
    const at = this.mount && this.mobs.positionOf(this.mount.id);
    return at && craftOf(at.type) ? { type: at.type as CraftType, at } : null;
  }

  /** One's own body, seen from outside. */
  readonly own: OwnBody;
  private ownGuest: MobRenderer['guests'] = [];
  /** F1: no hand, no frame about what is aimed at, no names (vanilla hideGui). */
  bare = false;
  get outside(): boolean { return this.settings().view !== 'first' && !this.spectating && !this.sleeping && !this.stage && !this.trip; }
  private seenSelf(): Parameters<OwnBody['tick']>[0] {
    const p = this.physics, inv = this.inventory, use = this.interaction.eating !== null ? this.interaction.usingHand : null;
    return {
      id: this.playerId, x: p.x, y: p.y, z: p.z, yaw: this.yaw, pitch: this.pitch,
      flags: (p.crouching ? PLAYER_SNEAKING : 0) | (p.sprinting ? PLAYER_SPRINTING : 0) | (this.stats.onFire ? PLAYER_ON_FIRE : 0) | (p.onGround ? PLAYER_ON_GROUND : 0) | (use ? PLAYER_USING : 0) | (use === 'off' ? PLAYER_USING_OFF : 0)
        | (this.state === 'dead' ? PLAYER_DEAD : 0) | (p.gliding ? PLAYER_GLIDING : 0) | (p.prone ? PLAYER_PRONE : 0) | (p.spin ? PLAYER_SPINNING : 0),
      look: lookFrom(inv.slots[inv.selected], inv.offhand ?? null, inv.armor ?? [], new Map(this.effects.all.map((e) => [e.id, e])), this.bobbers.handOf(this.playerId), this.hand.lefty, this.unshown),
    };
  }

  /** In a boat of any kind. */
  get boating(): boolean { return !this.spectating && !!this.aboard; }
  /** Which oars the player pulls (MobExtra.oars); null when they have none (vanilla AbstractBoat.controlBoat). */
  get oars(): number | null {
    const b = this.mount?.seat === 0 ? this.aboard : null;
    if (!b || !CRAFTS[b.type].rows) return null;
    if (this.state !== 'playing') return 0;
    const { forward, strafe } = this.input, up = forward > 0.2, left = strafe > 0.2, right = strafe < -0.2;
    return ((right && !left) || up ? 1 : 0) | ((left && !right) || up ? 2 : 0);
  }

  /** What its instruments show. */
  craftHud(): { type: CraftType; helm: boolean; speed: number; heading: number; depth: number | null; below: number | null } | null {
    const b = !this.spectating && this.mount ? this.aboard : null;
    if (!b || CRAFTS[b.type].rows) return null;
    let depth: number | null = null, below: number | null = null;
    if (b.type === 'submarine') {
      const { x, y, z } = b.at, bx = Math.floor(x), bz = Math.floor(z), wet = (yy: number) => B.FLUID_KIND[this.world.getBlockOr(bx, yy, bz, B.AIR)] === B.FLUID_WATER;
      const top = Math.floor(y + 0.05);
      let n = 0;
      while (n < 320 && wet(top + n)) n++;
      depth = n ? Math.max(0, top + n - 0.11 - y - CRAFTS.submarine.draft) : 0;
      n = 0;
      while (n < 64 && !B.IS_SOLID[this.world.getBlockOr(bx, top - 1 - n, bz, B.AIR)]) n++;
      below = n + y - top;
    }
    return { type: b.type, helm: this.mount!.seat === 0, speed: this.pace * 20, heading: b.at.yaw, depth, below };
  }
  /** Speed of the boat one sits in, smoothed (blocks a tick), and which way it lay the last frame. */
  private pace = 0;
  private lay: { id: number; yaw: number } | null = null;

  /** The view turns along with the boat. */
  private swingWith(a: number): void {
    const b = this.mount && this.aboard ? this.mobs.layOf(this.mount.id, a) : null;
    if (b === null) { this.lay = null; return; }
    if (this.lay?.id === this.mount!.id) { const d = b - this.lay.yaw; this.yaw += Math.atan2(Math.sin(d), Math.cos(d)); }
    this.lay = { id: this.mount!.id, yaw: b };
  }

  /** What a boat stirs up in a tick: bow wave, wake, and the bubbles of what goes under. */
  private sailed(m: Readonly<Replica>, at: { ahead: number; rise: number; spin: number; dived: boolean }): void {
    const d = CRAFTS[m.type as CraftType], crew = !!m.extra?.riders?.length, r = Math.random, mine = m.id === this.mount?.id;
    const pace = Math.abs(at.ahead), part = Math.min(1, pace / d.top), sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    if (mine) this.pace += (Math.hypot(at.ahead, at.rise) - this.pace) * 0.35;
    this.ear.sails(m, { crew, part, mine, dived: at.dived });
    if (!m.wet || Math.hypot(m.x - this.physics.x, m.z - this.physics.z) > 48) return;
    /** A point of it: to the right, up, ahead. */
    const p = (side: number, up: number, on: number): [number, number, number] => [m.x + cos * side - sin * on, m.y + up, m.z - sin * side - cos * on];
    if (m.under) {
      for (let i = 0; i < part * 3 + Math.abs(at.rise) * 8 + (crew ? 0.3 : 0); i++) if (r() < 0.8) this.particles.bubble(...p((r() - 0.5) * 0.7, 0.8 + r() * 0.5, -d.length / 2 - r() * 0.3));
      if (at.dived) for (let i = 0; i < 40; i++) this.particles.bubble(...p((r() - 0.5) * d.beam, d.height * r(), (r() - 0.5) * d.length));
      return;
    }
    if (part < 0.12) return;
    const line = d.draft, way = Math.sign(at.ahead);
    // Off the bow to both sides, and boiling behind the propeller.
    for (const side of [-1, 1]) for (let i = 0; i < part * (d.length > 4 ? 5 : 3); i++) {
      const f = r(), v = 0.05 + part * 0.14 * r();
      this.particles.spray(...p(side * d.beam * (0.25 + 0.27 * f), line + 0.05, way * d.length * (0.48 - 0.3 * f)), cos * side * v - sin * at.ahead * 0.7, 0.06 + part * 0.13 * r(), -sin * side * v - cos * at.ahead * 0.7);
    }
    for (let i = 0; i < part * 6; i++) {
      const s = (r() - 0.5) * d.beam * 0.7;
      this.particles.spray(...p(s, line, -way * d.length / 2), sin * at.ahead * 0.3 * r(), 0.04 + part * 0.14 * r(), cos * at.ahead * 0.3 * r());
      if (r() < 0.6) this.particles.bubble(...p(s, line - 0.25, -way * d.length / 2));
    }
  }

  /** The mount's health, and its jump charge while it can be steered, for the HUD. */
  mountHud(): { health: number; maxHealth: number; jump: number | null; resting: boolean } | null {
    const l = this.mount && !this.spectating ? this.mobs.lookOf(this.mount.id) : null;
    if (!l || craftOf(l.type) || MOBS[l.type].cart || MOBS[l.type].thing) return null;
    return { health: l.extra?.health ?? MOBS[l.type].maxHealth, maxHealth: l.extra?.maxHealth ?? MOBS[l.type].maxHealth, jump: this.steering && !LED_BY[l.type] && l.type !== 'happy_ghast' ? Math.min(1, this.leapScale) : null, resting: !!l.extra?.dashWait };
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
      this.meta.commands = main.commands.save();
      this.meta.gameMode = main.commands.mode ?? this.meta.gameMode; // (/defaultgamemode)
      if (this.serverPlayer) {
        // On the way they are still where they left from.
        const at = dims.travelling(this.playerId) || this.trip ? this.serverPlayer : this.physics;
        await storage.savePlayer(this.meta.id, {
          x: at.x, y: at.y, z: at.z, dimension: this.serverPlayer.dimension, portalWait: this.serverPlayer.portal.wait || undefined, yaw: this.yaw, pitch: this.pitch,
          flying: this.physics.flying, inventory: this.server.savedInventory(this.serverPlayer),
          stats: this.serverPlayer.stats.save(),
          spawnPoint: this.serverPlayer.spawnPoint, ender: savedEnder(this.serverPlayer), ...(this.serverPlayer.sawCredits ? { sawCredits: true } : {}), shoulders: this.serverPlayer.shoulders,
          gameMode: this.serverPlayer.gameMode !== this.meta.gameMode ? this.serverPlayer.gameMode : undefined,
          tags: this.serverPlayer.tags.size ? [...this.serverPlayer.tags] : undefined,
          waypoints: main.waypoints.savePlayer(this.playerId),
        });
      }
      if (this.crew) { const c = this.crew.save(); this.meta.crew = c.buddies.length || c.home ? c : undefined; }
      const drawn = main.maps.collect();
      if (drawn.maps.length) try { await storage.saveMaps(this.meta.id, drawn.maps); } catch (e) { drawn.again(); throw e; }
      if (main.maps.made) this.meta.maps = main.maps.made;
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

  /** From afar: what walls there are now, as the server has told (one's own page moves the world they are in itself). */
  setWalls(at: { x: number; y: number; z: number; half: number } | undefined, walls: readonly Glider[] | undefined, tick: number): void {
    const fields = this.world.gliders.fields;
    if (!this.link) return;
    if (!at) { fields.clear(); return; }
    let f = fields.get('');
    if (!f || f.x !== at.x || f.y !== at.y || f.z !== at.z) { fields.set('', f = new GliderField(at.x, at.y, at.z, at.half)); f.tick = f.was = Math.round(this.link.playback.showing ?? tick); }
    // (Those that are over there may still be on their way here.)
    const known = new Map(f.all.map((g) => [g.id, g])), now = f.tick, next = (walls ?? []).map((g) => known.get(g.id) ?? g), ids = new Set(next.map((g) => g.id));
    f.all = walls?.length ? [...f.all.filter((g) => !ids.has(g.id) && g.way[g.way.length - 2] >= now - 10), ...next] : [];
  }
  /** What a wall does is heard, and some of it seen. */
  private wallNews(n: WallNews): void {
    const say = (name: Parameters<typeof this.ear.play>[0], volume: number, pitch: number) => this.ear.play(name, { x: n.x, y: n.y + 1.5, z: n.z, volume, pitch }), along = (k: number, f: (x: number, y: number, z: number) => void) => { for (let i = 0; i < k; i++) { const u = (Math.random() * 2 - 1) * n.half; f(n.x + n.ax * u, n.y + Math.random() * 5, n.z + n.az * u); } }, r = () => (Math.random() - 0.5) * 0.1;
    switch (n.what) {
      case 'comes': say('block.piston.extend', 2, 0.5); along(14, (x, y, z) => this.particles.smoke(x, y, z)); break;
      case 'enters': say('entity.ender_dragon.flap', 1.6, 0.75); break;
      case 'stops': say('block.iron_door.close', 1.3, 0.6); along(10, (x, _y, z) => this.particles.smoke(x, n.y + 0.1, z)); break;
      case 'goes on': say('block.piston.extend', 1.5, 0.9); break;
      case 'jumps': say('entity.enderman.teleport', 2, 0.9); along(60, (x, y, z) => this.particles.portal(x, y, z, r() * 8, r() * 8, r() * 8)); break;
      case 'changes': say('entity.illusioner.mirror_move', 2, 1.2); along(50, (x, y, z) => this.particles.spark(x, y, z, r(), r() + 0.05, r(), 0xffd86b, { twinkle: true })); break;
      case 'swings': say('entity.breeze.inhale', 2, 0.8); along(16, (x, y, z) => this.particles.whirl(x, y, z, 0.5)); break;
      case 'gone': along(18, (x, _y, z) => this.particles.smoke(x, n.y + Math.random(), z)); break;
      case 'passes': break;
    }
  }

  /** Walls that glide through the world go on by a tick, and take the player along. */
  private glide(p: PhysicsState): void {
    const all = this.world.gliders;
    if (!all.fields.size) return;
    // (From afar: as they were in the moment everybody else is shown in, which the server goes by as well.)
    if (this.link) { const t = this.link.playback.showing; if (t !== null) for (const f of all.fields.values()) f.to(Math.round(t)); }
    if (this.mode === 'spectator' || this.state === 'dead') return;
    const ht = poseHeight(p.crouching, p.prone);
    all.near(p.x, p.z)?.shove(p, ht, (b, dx, dy, dz) => slide(this.world, b, PLAYER_WIDTH / 2, ht, dx, dy, dz));
  }

  /** Blocks that went a step in this tick push the player, slime throws them. */
  private pushedAlong(): void {
    if (this.shoved.tick !== this.ticks) this.shoved = { tick: this.ticks, by: [0, 0, 0] };
    for (const m of this.world.moving) if (m.now > m.was) this.pushedBy(m, m.was, m.now - m.was, this.shoved);
  }
  /** From afar the rest of a push may come together with its end. */
  private cutShort = (m: Moving): void => this.cuts.rest(m, this.ticks, (...push) => this.pushedBy(...push));
  private cuts = new CutPushes();
  private shoved: Shoved = { tick: -1, by: [0, 0, 0] };
  private pushedBy(m: Moving, from: number, step: number, so: Shoved): void {
    const p = this.physics, h = PLAYER_WIDTH / 2, ht = poseHeight(p.crouching, p.prone);
    if (this.mode === 'spectator' || this.mount || this.sleeping || this.trip || this.state === 'dead' || Math.abs(p.x - m.x - 0.5) > 3 || Math.abs(p.z - m.z - 0.5) > 3 || Math.abs(p.y - m.y) > 4) return;
    const all = shoveOf(m, from, step, { minX: p.x - h, minY: p.y, minZ: p.z - h, maxX: p.x + h, maxY: p.y + ht, maxZ: p.z + h }, p.onGround);
    if (!all) return;
    this.world.moving.skip = heading(m);
    try { for (const s of all) shoveBody(this.world, p, h, ht, s, so); } finally { this.world.moving.skip = -1; }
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
    this.ear.leave();
    // Saved or not, nothing of this world may stay behind: whoever asked hears of the failure once it is gone.
    try { if (!wasLoading) await this.save(); } finally { this.release(); }
  }

  private release(): void {
    this.pool.clearQueue();
    this.renderer.scene.remove(this.chunkRenderer.group);
    this.moving.clear();
    this.renderer.scene.remove(this.moving.group);
    this.lids.clear();
    this.renderer.scene.remove(this.lids.group);
    this.gliding.clear();
    this.renderer.scene.remove(this.gliding.group);
    this.chunkRenderer.dispose();
    this.renderer.scene.remove(this.precipitation.mesh);
    this.precipitation.dispose();
    this.renderer.scene.remove(this.clouds.group, this.shafts.group);
    this.shafts.dispose();
    this.clouds.dispose();
    this.renderer.scene.remove(this.edge.group);
    this.edge.dispose();
    this.renderer.scene.remove(this.beams.group);
    this.beams.dispose();
    this.renderer.scene.remove(this.airdrops.group);
    this.airdrops.dispose();
    this.maps.dispose();
    this.renderer.scene.remove(this.fangs.group, this.curse.group);
    this.fangs.dispose();
    this.curse.dispose();
    this.renderer.scene.remove(this.items.group);
    this.items.dispose();
    this.renderer.scene.remove(this.orbs.mesh);
    this.orbs.dispose();
    this.renderer.scene.remove(this.beacons.group);
    this.beacons.dispose();
    this.renderer.scene.remove(this.books.group);
    this.books.dispose();
    this.renderer.scene.remove(this.mobs.group);
    this.mobs.dispose();
    this.renderer.scene.remove(this.others.group, this.own.people.group);
    this.own.people.dispose();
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
    this.renderer.scene.remove(this.shapes.group);
    this.shapes.dispose();
    this.particles.dispose();
    this.hand.dispose();
    this.world.clear();
    for (const w of this.streams.keys()) w.clear();
  }

  /** The boxes of everything that moves. */
  private *boxes(): Generator<ShownBox> {
    for (const t of this.mobs.targets()) { const m = this.mobs.positionOf(Number(t.id)); yield { ...t, eye: m ? MOBS[m.type].eyeHeight * (m.baby ? MOBS[m.type].babyScale : 1) : undefined, yaw: m?.yaw, pitch: 0 }; }
    for (const t of this.others.targets()) yield { ...t, eye: t.height < 1 ? 0.4 : t.height < 1.7 ? 1.27 : 1.62, yaw: this.others.yawOf(Number(t.id)), pitch: 0 };
    for (const t of this.items.places()) yield { x: t.x, y: t.y, z: t.z, halfWidth: 0.125, height: 0.25 };
    if (this.outside) { const p = this.physics; yield { x: p.x, y: p.y, z: p.z, halfWidth: PLAYER_WIDTH / 2, height: poseHeight(p.crouching, p.prone), eye: eyeHeight(p.crouching, p.prone), yaw: this.yaw, pitch: this.pitch }; }
  }

  debugLines(fps: number): string[] {
    const p = this.physics;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    const chunk = this.world.getChunk(Math.floor(bx / 16), Math.floor(bz / 16));
    const biome = chunk ? biomeById(this.cave || chunk.getBiome(bx & 15, bz & 15)).displayName : '-';
    const yawDeg = ((-this.yaw / DEG) % 360 + 540) % 360 - 180;
    const facing = ['north (towards -Z)', 'east (towards +X)', 'south (towards +Z)', 'west (towards -X)'][Math.round(((yawDeg + 360) % 360) / 90) % 4];
    const ri = this.renderer.info();
    const st = this.chunkRenderer.stats();
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
    const t = this.interaction.target;
    const sel = this.inventory.slots[this.inventory.selected], secret = this.told.reduced_debug_info;
    const lines = [
      `${GAME_VERSION}  ${this.world.dimension.id}`,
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
    return secret ? lines.filter((l) => !/^(XYZ|Block|Facing|Biome|Target|Seed):/.test(l)) : lines;
  }
}
