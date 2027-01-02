import { GameRules } from '../game/gamerules';
import type { World, BlockChange } from '../world/World';
import * as B from '../world/blocks';
import { FLUID_KIND, FLUID_LAVA, FLUID_WATER, IS_OPAQUE, LIGHT_OPACITY } from '../world/blocks';
import { biomeById, isColdAt } from '../world/biomes';
import { RANDOM_TICKING } from '../world/restless';
import { SAME } from '../world/signals';
import { BEET, growCropAt, isRipe, TORCH } from '../world/crops';
import { canSurvive, vineFamily } from '../world/rules';
import { growFlower } from '../world/chorus';
import { CURRENT, columnOver, raiseColumn } from '../world/bubbles';
import { reactLava, tickDelay, tickFluid } from '../world/fluids';
import { Random } from '../world/gen/random';
import { MAX_Y, NO_HEIGHT, SECTIONS_PER_CHUNK, sectionBottom, sectionIndex } from '../world/constants';
import { GRAVITY, isFree, wetted } from './entities';
import { bambooRandomTick, growColumn, growSapling, leavesConnected, leavesNear } from './plants';
import { RESHAPES, reshape } from '../world/growths';
import { TOO_FAR, scaffoldHere } from '../world/scaffolds';
import { CAVE_GROWS, CAVE_TICKS, CaveLife } from './caveLife';
import { GROVE_GROWS, GROVE_TICKS, GroveLife } from './groveLife';
import { catchesWeather, REST_GROWS, restRandomTick } from './restLife';
import { skyDarken, timeOfDay } from '../world/daytime';
import { fireTickDelay, lavaRandomTick, tickFire, type FireContext } from './fire';

export const stemsOf = (plant: 'pumpkin' | 'melon') => (plant === 'melon' ? B.MELON_STEMS : B.PUMPKIN_STEMS);
const FACINGS = ['north', 'east', 'south', 'west'] as const, STEP = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] } as const;
/** What a fruit may lie on (vanilla #supports_stem_fruit, which is #supports_vegetation). */
const FRUIT_GROUND: ReadonlySet<number> = new Set([...B.FARMLAND, ...B.BLOCKS.filter((b) => /^blockbound:(dirt|(?:\w+_)?grass_block|podzol|coarse_dirt|mycelium|rooted_dirt|moss_block|pale_moss_block|mud|muddy_mangrove_roots)$/.test(b.name)).map((b) => b.id)]);
for (const s of [B.PUMPKIN_STEMS, B.MELON_STEMS]) for (const id of s.ages) RANDOM_TICKING[id] = 1;
for (const id of [...B.GRASSES, B.ICE, B.SNOW, B.SUGAR_CANE, B.CACTUS, B.BAMBOO_SAPLING, ...B.LAVA_LEVELS, ...B.TURTLE_EGGS.flat()]) RANDOM_TICKING[id] = 1;
B.BAMBOO_STATE.forEach((s, id) => { if (!s!.done) RANDOM_TICKING[id] = 1; });
for (const [s0, s1] of Object.values(B.SAPLINGS)) RANDOM_TICKING[s0] = RANDOM_TICKING[s1] = 1;
for (const id of [...B.FARMLAND, ...B.WHEAT.slice(0, 7), ...B.CARROTS.slice(0, 7), ...B.POTATOES.slice(0, 7), ...B.SWEET_BERRY_BUSH.slice(0, 3), ...B.NETHER_WART.slice(0, 3), B.WEEPING_VINES.tip, B.TWISTING_VINES.tip, ...B.CHORUS_FLOWERS.slice(0, 5), B.CRIMSON.nylium, B.WARPED.nylium, B.NETHER_PORTAL_X, B.NETHER_PORTAL_Z]) RANDOM_TICKING[id] = 1;
for (const id of [...B.BEETROOTS.slice(0, 3), ...B.TORCHFLOWER_CROP, ...B.PITCHER.slice(0, 4)]) RANDOM_TICKING[id] = 1;
/** vanilla #maintains_farmland: under these it stays, however dry. */
const keepsFarmland = (id: number): boolean => B.CROP_KIND[id] > 0 || B.STEM_STATE[id] !== undefined || id === B.TORCHFLOWER;
for (const id of B.COPPER_NEXT.keys()) RANDOM_TICKING[id] = 1;
/** Buttons and pressure plates that are down. */
const isSwitch = (id: number): boolean => { const s = B.SHAPE_STATE[id]; return (s?.kind === 'button' || s?.kind === 'plate') && s.pressed; };
for (let id = 0; id < B.BLOCK_COUNT; id++) if (isSwitch(id) || B.UNLIT_ORE[id]) RANDOM_TICKING[id] = 1;

/**
 * Ticks until a cut-off leaf decays: vanilla decays it on its next random
 * tick, which comes after 4096/3 ticks on average (an exponential wait).
 */
function decayDelay(r: Random, often: number): number {
  return Math.min(4000, 1 + Math.floor(-Math.log(1 - r.next()) * (4096 / Math.max(0.1, often))));
}

/** Persisted weather state (vanilla level data: rain and thunder timers). */
export interface WeatherState {
  raining: boolean;
  rainTime: number;
  thundering: boolean;
  thunderTime: number;
}

/** Persisted world time: the day clock (wraps through days) and total ticks played. */
export interface TimeState {
  day: number;
  game: number;
}

export function defaultWeather(): WeatherState {
  return { raining: false, rainTime: 0, thundering: false, thunderTime: 0 };
}

/** Ticks from one stage of a dried ghast to the next (vanilla HYDRATION_TICK_DELAY). */
export const HYDRATION_TICKS = 5000;

/** Scaffolding. */
const POLES = Uint8Array.from(B.BLOCKS, (b) => (B.ST_STATE[b.id]?.kind === 'scaffolding' ? 1 : 0));
const NEIGHBOURS: [number, number, number][] = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * Server-side world simulation: scheduled block ticks (fluids), neighbour
 * updates (plants that lose support, lava meeting water), random ticks
 * (grass spread, melting) and weather (rain/snow cycles, snow cover and ice).
 * Only the authoritative server runs this; clients just receive the results.
 */
export class WorldSim {
  readonly weather: WeatherState;
  private rng: Random;
  private updates: number[] = [];
  private draining = false;
  /** Counters for tests and the debug screen. */
  stats = { fluidTicks: 0, neighbourUpdates: 0, randomTicks: 0, snowPlaced: 0, icePlaced: 0, fireTicks: 0, leavesDecayed: 0, treesGrown: 0 };
  onWeatherChanged: ((w: WeatherState) => void) | null = null;
  /** Leaves at (x, y, z) decayed: the server drops their loot (called before the block goes). */
  /** Turtle eggs cracked (`hatched` 0) or hatched (how many) here. */
  onEgg: ((x: number, y: number, z: number, id: number, hatched: number) => void) | null = null;
  /** One drank its fill, or dried out, by a stage. */
  onHydration: ((x: number, y: number, z: number) => void) | null = null;
  /** A dried ghast came to life here. */
  onGhastling: ((x: number, y: number, z: number, facing: B.Horizontal) => void) | null = null;
  /** Frogspawn hatched here (it is gone already). */
  /** A portal in a world of the living had its random tick: something may come through. */
  onPortalTick: ((x: number, y: number, z: number) => void) | null = null;
  onHatch: ((x: number, y: number, z: number) => void) | null = null;
  /** Fire got to TNT here: it is gone already. */
  onExplosive: ((x: number, y: number, z: number) => void) | null = null;
  /** A button or plate that is down, in a world from before there was redstone. */
  onSwitch: ((x: number, y: number, z: number) => void) | null = null;
  /** A sniffer's egg cracked, or its snifflet is out. */
  onSnifferEgg: ((x: number, y: number, z: number, id: number, hatched: boolean) => void) | null = null;
  /** A nest that grew with its tree gets its bees. */
  /** Copper is out in the weather. */
  /** A chorus flower grew, or was too old to. */
  onChorus: ((x: number, y: number, z: number, did: 'grew' | 'died') => void) | null = null;
  onCopper: ((x: number, y: number, z: number, id: number) => void) | null = null;
  /** Something changed beside a sponge, or it was put down. */
  onSponge: ((x: number, y: number, z: number, id: number) => void) | null = null;
  onNest: ((x: number, y: number, z: number) => void) | null = null;
  onDecay: ((x: number, y: number, z: number, id: number) => void) | null = null;
  /** Sand or gravel at (x, y, z) starts falling (the server turns it into an entity). */
  onFall: ((x: number, y: number, z: number) => void) | null = null;
  /** Nothing holds it any more: it breaks, and drops what it drops. */
  onBreak: ((x: number, y: number, z: number) => void) | null = null;
  /** Lightning strikes at (x, y, z) during thunderstorms (the server applies the effects). */
  onLightning: ((x: number, y: number, z: number) => void) | null = null;
  readonly time: TimeState;
  /** Difficulty id (0 peaceful .. 3 hard): fire spreads a little faster on harder difficulties. */
  difficultyId = 2;
  /** Nothing happens by itself: no weather, no passing of the day, no growth, and fire stays where it was lit (arenas). */
  still = false;
  /** The world's game rules. */
  rules = new GameRules();
  /**
   * Remove a block without loot (burnt blocks leave nothing). The server
   * replaces this so its drop-on-removal hook skips the cell.
   */
  removeWithoutLoot: (x: number, y: number, z: number) => void = (x, y, z) => { this.world.setBlock(x, y, z, B.AIR); };
  private fire: FireContext;
  /** What grows, drips, tips and cracks in caves. */
  readonly caves: CaveLife;
  /** What grows, opens and dies in groves, swamps and seas. */
  readonly groves: GroveLife;

  constructor(private world: World, private players: () => { x: number; y?: number; z: number }[], weather?: WeatherState, seed = 1, time?: TimeState, /** The clock of the dimension that keeps it, in another. */ private clock?: TimeState) {
    this.weather = weather ?? defaultWeather();
    this.time = clock ?? { day: Math.max(0, Math.floor(time?.day ?? 0)), game: Math.max(0, Math.floor(time?.game ?? 0)) };
    this.rng = new Random(seed ^ 0x51a7e);
    this.caves = new CaveLife(world, this.rng);
    this.groves = new GroveLife(world, this.rng);
    this.caves.quietly = (f) => this.together(f);
    world.onBlockChanged((ch) => this.onBlockChanged(ch));
    const sim = this;
    this.fire = {
      world, rng: this.rng,
      rainingAt: (x, y, z) => this.isRainingAt(x, y, z),
      get raining() { return sim.weather.raining; },
      get difficulty() { return sim.difficultyId; },
      get still() { return sim.still; },
      spreads: (x, y, z) => {
        const r = this.rules.get('fire_spread_radius_around_player');
        return r < 0 || this.players().some((p) => (p.x - x - 0.5) ** 2 + ((p.y ?? y) - y - 0.5) ** 2 + (p.z - z - 0.5) ** 2 < r * r);
      },
      remove: (x, y, z) => this.removeWithoutLoot(x, y, z),
      set: (x, y, z, id) => { this.world.setBlock(x, y, z, id); },
      explosive: (x, y, z) => this.onExplosive?.(x, y, z),
    };
  }

  private onBlockChanged(ch: BlockChange): void {
    if (this.world.hush) return;
    // A new fire starts its burn cycle (vanilla FireBlock.onPlace).
    if (B.FIRE_AGE[ch.id] >= 0) this.world.ticks.schedule(ch.x, ch.y, ch.z, fireTickDelay(this.rng));
    // vanilla FrogspawnBlock.onPlace: it hatches in 3 to 10 minutes.
    if (ch.id === B.FROGSPAWN && ch.prev !== B.FROGSPAWN) this.world.ticks.schedule(ch.x, ch.y, ch.z, this.range(3600, 11999));
    // vanilla SnifferEggBlock.onPlace: a crack every 400 seconds, on moss twice as fast.
    if (B.stOf(ch.id, 'sniffer_egg')) this.world.ticks.schedule(ch.x, ch.y, ch.z, (this.world.getBlock(ch.x, ch.y - 1, ch.z) === B.MOSS_BLOCK ? 4000 : 8000) + this.rng.nextInt(300));
    // vanilla DriedGhastBlock: in water it gets livelier every 5000 ticks, out of it it dries up as slowly.
    const ghast = B.GHAST_STATE[ch.id];
    if (ghast && (ghast.wet || ghast.hydration > 0) && !this.world.ticks.isScheduled(ch.x, ch.y, ch.z)) this.world.ticks.schedule(ch.x, ch.y, ch.z, HYDRATION_TICKS);
    // vanilla FrostedIceBlock.onPlace: it holds for three to six seconds.
    if (ch.id === B.FROSTED_ICE[0] && ch.prev !== ch.id) this.world.ticks.schedule(ch.x, ch.y, ch.z, this.range(60, 120));
    if (POLES[ch.id] && POLES[ch.id] !== POLES[ch.prev]) this.world.ticks.schedule(ch.x, ch.y, ch.z, 1);
    if (CAVE_TICKS[ch.id]) this.caves.placed(ch.x, ch.y, ch.z, ch.id);
    // vanilla ComposterBlock: a full one is ready a second later.
    if (B.COMPOST_LEVEL[ch.id] === 7) this.world.ticks.schedule(ch.x, ch.y, ch.z, 20);
    // A log or leaves gone: leaves that hung on through it may now be cut off (vanilla LeavesBlock distance updates).
    if ((B.IS_LOG[ch.prev] || B.ANY_LEAF_KIND[ch.prev]) && !B.IS_LOG[ch.id] && !B.ANY_LEAF_KIND[ch.id]) {
      const near = leavesNear(this.world, ch.x, ch.y, ch.z);
      for (let i = 0; i < near.length; i += 3) {
        if (!this.world.ticks.isScheduled(near[i], near[i + 1], near[i + 2])) this.world.ticks.schedule(near[i], near[i + 1], near[i + 2], decayDelay(this.rng, this.rules.get('random_tick_speed')));
      }
    }
    // The same thing with another signal in it: nothing stands or falls with that.
    if (SAME[ch.id] !== 0 && SAME[ch.id] === SAME[ch.prev]) return;
    this.updates.push(ch.x, ch.y, ch.z);
    if (this.draining) return;
    this.draining = true;
    this.drain();
  }
  private drain(): void {
    try {
      // Iterative (not recursive) so long chains (sugar cane, falling water) stay shallow.
      for (let i = 0, most = 3 * 65536 + this.updates.length; i < this.updates.length && i < most; i += 3) this.neighbourUpdate(this.updates[i], this.updates[i + 1], this.updates[i + 2]);
    } finally {
      this.updates.length = 0;
      this.draining = false;
    }
  }
  /** Change many blocks at once: only when all of them are there do those beside them take notice. */
  together(f: () => void): void {
    if (this.draining) { f(); return; }
    this.draining = true;
    try { f(); } finally { this.drain(); }
  }

  /** React to a change at (x, y, z): its own cell and the six around it. */
  private neighbourUpdate(x: number, y: number, z: number): void {
    const w = this.world;
    this.stats.neighbourUpdates++;
    for (const [dx, dy, dz] of NEIGHBOURS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (ny < w.minY || ny >= w.maxY) continue;
      const id = w.getBlock(nx, ny, nz);
      const kind = FLUID_KIND[id];
      // Sand and gravel with nothing under them fall 2 ticks later (vanilla FallingBlock.onPlace / updateShape).
      if (GRAVITY[id]) {
        const hard = wetted(w, nx, ny, nz, id);
        if (hard !== id) { w.setBlock(nx, ny, nz, hard); continue; }
        if (ny > w.minY && isFree(w.getBlock(nx, ny - 1, nz))) w.ticks.schedule(nx, ny, nz, id === B.DRAGON_EGG ? 5 : 2);
        continue;
      }
      if (GROVE_TICKS[id]) this.groves.touched(nx, ny, nz, id);
      if (POLES[id]) { w.ticks.schedule(nx, ny, nz, 1); continue; }
      if (id === B.SPONGE || id === B.WET_SPONGE) this.onSponge?.(nx, ny, nz, id);
      if (kind) {
        if (kind === FLUID_LAVA && reactLava(w, nx, ny, nz)) continue;
        w.ticks.schedule(nx, ny, nz, tickDelay(kind, w.dimension.ultraWarm));
      }
      // vanilla SoulSandBlock and MagmaBlock: a second after they lie under still water, it bubbles.
      if (columnOver(id) && !kind && (dy === -1 || (dx | dy | dz) === 0) && ny + 1 < MAX_Y && FLUID_KIND[w.getBlock(nx, ny + 1, nz)] === FLUID_WATER) w.ticks.schedule(nx, ny, nz, 20);
      // vanilla AttachedStemBlock.updateShape: its fruit gone, it stands up again.
      const stem = B.STEM_STATE[id];
      if (stem?.to && w.getBlockOr(nx + STEP[stem.to][0], ny, nz + STEP[stem.to][1], B.AIR) !== (stem.plant === 'melon' ? B.MELON : B.PUMPKIN)) { w.setBlock(nx, ny, nz, stemsOf(stem.plant).ages[7]); continue; }
      if ((dx | dy | dz) !== 0 && B.BLOCKS[id].survive !== 'none') {
        if (!canSurvive(this.reader, nx, ny, nz, id)) {
          if (B.FARMLAND_MOISTURE[id] >= 0 || id === B.DIRT_PATH) this.turnToDirt(nx, ny, nz);
          else if (B.stOf(id, 'spike')?.way === 'down') w.ticks.schedule(nx, ny, nz, 2); // (it comes down)
          else w.setBlock(nx, ny, nz, B.remnant(id));
          continue;
        } else if (vineFamily(id)) this.shapeVine(nx, ny, nz, id);
      }
      if (RESHAPES[id]) { const to = reshape(this.reader, nx, ny, nz, id); if (to !== id) w.setBlock(nx, ny, nz, to); }
    }
  }

  /** The end of a growing vine is its tip, everything before it the plant (vanilla GrowingPlantBlock.updateShape). */
  private shapeVine(x: number, y: number, z: number, id: number): void {
    const kin = vineFamily(id)!, on = vineFamily(this.world.getBlockOr(x, y + (kin === B.WEEPING_VINES ? -1 : 1), z, B.AIR)) === kin;
    if (on !== (id === kin.plant)) this.world.setBlock(x, y, z, on ? kin.plant : kin.tip);
  }

  /** Ice about this cell that Frost Walker made: fewer of it than `n`? */
  private frostNear(x: number, y: number, z: number, n: number): boolean {
    let c = 0;
    for (const [dx, dy, dz] of NEIGHBOURS) if ((dx | dy | dz) !== 0 && B.FROSTED_ICE.includes(this.world.getBlockOr(x + dx, y + dy, z + dz, 0)) && ++c >= n) return false;
    return true;
  }
  /** vanilla FrostedIceBlock.tick: in the light it cracks, the sooner the less ice is around it, and takes its neighbours along. */
  private tickFrost(x: number, y: number, z: number, id: number): void {
    const age = id - B.FROSTED_ICE[0], w = this.world;
    if ((Math.floor(this.rng.next() * 3) === 0 || this.frostNear(x, y, z, 4)) && this.localLight(x, y, z) > 11 - age - 1) {
      if (age < 3) { w.setBlock(x, y, z, id + 1); w.ticks.schedule(x, y, z, this.range(20, 40)); return; }
      w.setBlock(x, y, z, B.WATER);
      for (const [dx, dy, dz] of NEIGHBOURS) {
        if ((dx | dy | dz) === 0) continue;
        const nx = x + dx, ny = y + dy, nz = z + dz, n = w.getBlockOr(nx, ny, nz, 0);
        if (!B.FROSTED_ICE.includes(n)) continue;
        if (n === B.FROSTED_ICE[3]) { if (this.frostNear(nx, ny, nz, 2)) w.setBlock(nx, ny, nz, w.dimension.ultraWarm ? B.AIR : B.WATER); } else w.setBlock(nx, ny, nz, n + 1);
      }
      return;
    }
    w.ticks.schedule(x, y, z, this.range(20, 40));
  }

  /** vanilla ScaffoldingBlock.tick: how far it is from firm ground has changed; too far out it breaks, and with nothing at all to hold it, it falls. */
  private tickScaffold(x: number, y: number, z: number, id: number): void {
    const to = scaffoldHere(this.reader, x, y, z), far = B.stOf(to, 'scaffolding')!.distance;
    if (far < TOO_FAR) { if (to !== id) this.world.setBlock(x, y, z, to); return; }
    if (B.stOf(id, 'scaffolding')!.distance === TOO_FAR) this.onFall?.(x, y, z); else if (this.onBreak) this.onBreak(x, y, z); else this.world.setBlock(x, y, z, B.AIR);
  }

  /** Block reader with light for survival rules. */
  readonly reader = {
    getBlock: (x: number, y: number, z: number) => this.world.getBlock(x, y, z),
    getLight: (x: number, y: number, z: number) => Math.max(this.world.getSkyLight(x, y, z), this.world.getBlockLight(x, y, z)),
  };

  /** One game tick (20 per second). */
  tick(): void {
    const due = this.world.ticks.advance();
    for (let i = 0; i < due.length; i += 3) {
      const x = due[i], y = due[i + 1], z = due[i + 2];
      if (!this.world.isLoadedAt(x, z)) continue;
      const id = this.world.getBlock(x, y, z);
      if (CAVE_TICKS[id]) { this.caves.tick(x, y, z, id); if (!FLUID_KIND[id] || this.world.getBlock(x, y, z) !== id) continue; }
      if (GROVE_TICKS[id]) { this.groves.tick(x, y, z, id); if (!FLUID_KIND[id] || this.world.getBlock(x, y, z) !== id) continue; }
      if (id === B.SOUL_SAND || id === B.MAGMA_BLOCK) raiseColumn(this.world, x, y + 1, z);
      else if (FLUID_KIND[id]) {
        this.stats.fluidTicks++;
        if (CURRENT[id]) raiseColumn(this.world, x, y + 1, z);
        tickFluid(this.world, x, y, z);
      } else if (GRAVITY[id]) {
        if (y > this.world.minY && isFree(this.world.getBlock(x, y - 1, z))) this.onFall?.(x, y, z);
      } else if (B.LEAF_KIND[id]) {
        if (this.rules.get('random_tick_speed') === 0) this.world.ticks.schedule(x, y, z, 400);
        else if (!leavesConnected(this.world, x, y, z)) {
          this.stats.leavesDecayed++;
          this.onDecay?.(x, y, z, id);
          this.world.setBlock(x, y, z, B.AIR);
        }
      } else if (id >= B.FROSTED_ICE[0] && id <= B.FROSTED_ICE[3]) {
        this.tickFrost(x, y, z, id);
      } else if (POLES[id]) {
        this.tickScaffold(x, y, z, id);
      } else if (isSwitch(id)) {
        this.onSwitch?.(x, y, z);
      } else if (B.HIVE_STATE[id]) {
        this.onNest?.(x, y, z);
      } else if (B.COMPOST_LEVEL[id] === 7) {
        this.world.setBlock(x, y, z, B.COMPOSTERS[8]);
      } else if (B.GHAST_STATE[id]) {
        this.tickDriedGhast(x, y, z, id);
      } else if (B.stOf(id, 'sniffer_egg')) {
        const { hatch } = B.stOf(id, 'sniffer_egg')!;
        this.world.setBlock(x, y, z, hatch < 2 ? B.SNIFFER_EGG[hatch + 1] : B.AIR);
        this.onSnifferEgg?.(x, y, z, id, hatch === 2);
      } else if (id === B.FROGSPAWN) {
        const ok = canSurvive(this.reader, x, y, z, id);
        this.world.setBlock(x, y, z, B.AIR);
        if (ok) this.onHatch?.(x, y, z);
      } else if (B.FIRE_AGE[id] >= 0) {
        this.stats.fireTicks++;
        if (tickFire(this.fire, x, y, z)) this.world.ticks.schedule(x, y, z, fireTickDelay(this.rng));
      }
    }
    if (!this.clock) this.time.game++;
    if (this.still) return;
    if (!this.clock && this.rules.get('advance_time')) this.time.day++;
    if (this.world.dimension.hasSkyLight && this.rules.get('advance_weather')) this.tickWeather();
    this.randomTicks();
  }

  // --- Weather ----------------------------------------------------------------

  private tickWeather(): void {
    const w = this.weather;
    const before = w.raining ? 1 : 0, thunderBefore = w.thundering ? 1 : 0;
    // Vanilla ServerLevel.advanceWeatherCycle.
    if (w.thunderTime <= 0) w.thunderTime = w.thundering ? this.range(3600, 15600) : this.range(12000, 180000);
    else if (--w.thunderTime <= 0) w.thundering = !w.thundering;
    if (w.rainTime <= 0) w.rainTime = w.raining ? this.range(12000, 24000) : this.range(12000, 180000);
    else if (--w.rainTime <= 0) w.raining = !w.raining;
    if ((w.raining ? 1 : 0) !== before || (w.thundering ? 1 : 0) !== thunderBefore) this.onWeatherChanged?.(w);
  }

  /** Set the weather (the /weather command): duration in ticks. */
  setWeather(kind: 'clear' | 'rain' | 'thunder', duration = 6000): void {
    const w = this.weather;
    w.raining = kind !== 'clear';
    w.thundering = kind === 'thunder';
    w.rainTime = duration;
    w.thunderTime = duration;
    this.onWeatherChanged?.(w);
  }

  /** Clear rain and thunder and let the weather cycle pick new durations (vanilla resetWeatherCycle, after sleeping). */
  resetWeatherCycle(): void {
    const w = this.weather;
    const changed = w.raining || w.thundering;
    w.raining = false; w.thundering = false; w.rainTime = 0; w.thunderTime = 0;
    if (changed) this.onWeatherChanged?.(w);
  }

  private range(lo: number, hi: number): number {
    return lo + this.rng.nextInt(hi - lo + 1);
  }

  // --- Random ticks ---------------------------------------------------------------

  private randomTicks(): void {
    const ps = this.players();
    if (ps.length === 0) return;
    const r2 = this.world.awake ** 2, often = Math.min(4096, this.rules.get('random_tick_speed')); // (4096: every block there is, once)
    for (const c of this.world.allChunks()) {
      let near = false;
      for (const p of ps) {
        const dx = c.cx - Math.floor(p.x / 16), dz = c.cz - Math.floor(p.z / 16);
        if (dx * dx + dz * dz <= r2) { near = true; break; }
      }
      if (!near) continue;
      if (this.world.dimension.hasSkyLight && this.rng.nextInt(16) === 0) this.precipitationTick(c.cx, c.cz);
      // Vanilla ServerLevel.tickChunk: a 1 in 100000 chance per chunk per tick in a thunderstorm.
      if (this.weather.thundering && this.weather.raining && this.rng.nextInt(100000) === 0) this.lightningIn(c.cx, c.cz);
      for (let sy = 0; sy < SECTIONS_PER_CHUNK; sy++) {
        const s = c.sections[sy];
        if (!s || !c.restless[sy]) continue;
        for (let k = 0; k < often; k++) {
          const i = this.rng.nextInt(4096);
          const id = s[i];
          if (!RANDOM_TICKING[id]) continue;
          this.stats.randomTicks++;
          this.randomTick(c.cx * 16 + (i & 15), sectionBottom(sy) + (i >> 8), c.cz * 16 + ((i >> 4) & 15), id);
        }
      }
    }
  }

  private tickDriedGhast(x: number, y: number, z: number, id: number): void {
    const s = B.GHAST_STATE[id]!;
    if (s.wet && s.hydration === 3) { this.world.setBlock(x, y, z, B.WATER); this.onGhastling?.(x, y, z, s.facing); return; }
    if (s.wet || s.hydration > 0) this.world.setBlock(x, y, z, B.ghastBlock({ ...s, hydration: s.hydration + (s.wet ? 1 : -1) }));
    if (s.wet || s.hydration > 0) this.onHydration?.(x, y, z);
  }

  private light(x: number, y: number, z: number): number {
    return Math.max(this.world.getSkyLight(x, y, z), this.world.getBlockLight(x, y, z));
  }

  /** Farmland back to dirt (trampled, dried out or covered); a crop on it pops off. */
  turnToDirt(x: number, y: number, z: number): void {
    this.world.setBlock(x, y, z, B.DIRT);
  }

  /** Water within 4 blocks across, level with the farmland or one above (vanilla FarmBlock.isNearWater). */
  private nearWater(x: number, y: number, z: number): boolean {
    for (let dy = 0; dy <= 1; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      if (FLUID_KIND[this.world.getBlock(x + dx, y + dy, z + dz)] === FLUID_WATER) return true;
    }
    return false;
  }

  /**
   * vanilla CropBlock.getGrowthSpeed: farmland under and around the crop
   * (moist counts 3, dry 1, neighbours a quarter), halved when the same
   * crop grows in rows on both axes or diagonally.
   */
  growthSpeed(x: number, y: number, z: number, crop: number): number {
    const w = this.world;
    let f = 1;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const m = B.FARMLAND_MOISTURE[w.getBlock(x + i, y - 1, z + j)];
      let g = m < 0 ? 0 : m > 0 ? 3 : 1;
      if (i !== 0 || j !== 0) g /= 4;
      f += g;
    }
    // vanilla CropBlock.getGrowthSpeed: rows of the same crop grow faster than a crop surrounded by its own kind.
    const stem = B.STEM_STATE[crop];
    const same = (dx: number, dz: number) => stem ? stemsOf(stem.plant).ages.includes(w.getBlock(x + dx, y, z + dz)) : B.CROP_KIND[w.getBlock(x + dx, y, z + dz)] === B.CROP_KIND[crop] && B.CROP_KIND[crop] > 0;
    const ew = same(-1, 0) || same(1, 0), ns = same(0, -1) || same(0, 1);
    const diag = same(-1, -1) || same(1, -1) || same(1, 1) || same(-1, 1);
    if ((ew && ns) || diag) f /= 2;
    return f;
  }

  /**
   * A pumpkin or melon stem (vanilla StemBlock.randomTick): it grows like
   * a crop, and once ripe lays a fruit on open ground beside it and bends
   * down to it.
   */
  growStem(x: number, y: number, z: number): void {
    const w = this.world, id = w.getBlock(x, y, z), s = B.STEM_STATE[id];
    if (!s || s.to || this.localLight(x, y, z) < 9 || this.rng.nextInt(Math.floor(25 / this.growthSpeed(x, y, z, id)) + 1) !== 0) return;
    const all = stemsOf(s.plant);
    if (s.age < 7) { w.setBlock(x, y, z, all.ages[s.age + 1]); return; }
    const to = FACINGS[this.rng.nextInt(4)], [dx, dz] = STEP[to];
    if (w.getBlockOr(x + dx, y, z + dz, B.STONE) !== B.AIR || !FRUIT_GROUND.has(w.getBlock(x + dx, y - 1, z + dz))) return;
    w.setBlock(x + dx, y, z + dz, s.plant === 'melon' ? B.MELON : B.PUMPKIN);
    w.setBlock(x, y, z, all.attached[to]);
  }

  /** Light with the sky dimmed for the time of day and weather (vanilla getMaxLocalRawBrightness): plants grow by this. */
  localLight(x: number, y: number, z: number): number {
    const darken = Math.floor(skyDarken(timeOfDay(this.time.day), this.weather.raining ? 1 : 0, this.weather.thundering ? 1 : 0));
    return Math.max(this.world.getSkyLight(x, y, z) - darken, this.world.getBlockLight(x, y, z));
  }

  /** Grass needs a non-opaque, non-water block above (vanilla SpreadingSnowyDirtBlock). */
  private canBeGrass(x: number, y: number, z: number): boolean {
    const above = this.world.getBlock(x, y + 1, z);
    if (above === B.SNOW) return true;
    if (FLUID_KIND[above] === FLUID_WATER) return false;
    return LIGHT_OPACITY[above] < 15;
  }

  private randomTick(x: number, y: number, z: number, id: number): void {
    const w = this.world;
    if (GROVE_GROWS[id]) { this.groves.randomTick(x, y, z, id, this.localLight(x, y + 1, z)); return; }
    if (CAVE_GROWS[id]) { this.caves.randomTick(x, y, z, id); return; }
    if (REST_GROWS[id]) { restRandomTick(w, x, y, z, id, this.rng, this.groves.host?.night() ?? false, (...a) => this.groves.host?.sound(...a)); return; }
    if (FLUID_KIND[id] === FLUID_LAVA) { lavaRandomTick(this.fire, x, y, z); return; }
    if (B.SAPLING_KIND[id]) {
      // vanilla SaplingBlock.randomTick: light 9+ and a 1 in 7 chance advance the stage, then grow.
      if (this.localLight(x, y + 1, z) < 9 || this.rng.nextInt(7) !== 0) return;
      const [s0, s1] = B.SAPLINGS[B.WOOD_KINDS[B.SAPLING_KIND[id] - 1]];
      if (id === s0) w.setBlock(x, y, z, s1);
      else if (growSapling(w, x, y, z, this.rng)) this.stats.treesGrown++;
      return;
    }
    if (id === B.NETHER_PORTAL_X || id === B.NETHER_PORTAL_Z) { if (w.dimension.natural) this.onPortalTick?.(x, y, z); return; }
    const egg = B.EGG_STATE[id];
    if (egg) {
      // vanilla TurtleEggBlock.randomTick: on sand, before dawn or 1 time in 500, they crack further and then hatch.
      const sand = w.getBlock(x, y - 1, z), sun = timeOfDay(this.time.day);
      if ((sand !== B.SAND && sand !== B.RED_SAND) || !((sun > 0.65 && sun < 0.69) || this.rng.nextInt(500) === 0)) return;
      if (egg.hatch < 2) w.setBlock(x, y, z, B.TURTLE_EGGS[egg.eggs][egg.hatch + 1]);
      else w.setBlock(x, y, z, B.AIR);
      this.onEgg?.(x, y, z, id, egg.hatch < 2 ? 0 : egg.eggs);
      return;
    }
    if (id === B.BAMBOO_SAPLING || B.BAMBOO_STATE[id]) { bambooRandomTick(w, x, y, z, this.localLight(x, y + 1, z), this.rng); return; }
    if (id === B.CACTUS && w.getBlockOr(x, y + 1, z, id) === B.AIR) {
      let high = 1;
      while (high < 4 && w.getBlock(x, y - high, z) === id) high++;
      if (this.rng.nextInt(16) === 0 && this.groves.flowerOn(x, y, z, high)) return;
    }
    if (id === B.SUGAR_CANE || id === B.CACTUS) { growColumn(w, x, y, z, id, this.rng); return; }
    const berry = B.BERRY_AGE[id];
    if (berry >= 0) {
      // vanilla SweetBerryBushBlock.randomTick: 1 in 5 with light 9 or more above it.
      if (berry < 3 && this.rng.nextInt(5) === 0 && this.localLight(x, y + 1, z) >= 9) w.setBlock(x, y, z, B.SWEET_BERRY_BUSH[berry + 1]);
      return;
    }
    const chorus = B.stOf(id, 'chorus_flower');
    if (chorus) {
      const did = growFlower({ get: (a, b, c) => w.getBlockOr(a, b, c, B.STONE), set: (a, b, c, to) => { w.setBlock(a, b, c, to); } }, x, y, z, chorus.age, this.rng, MAX_Y - 1);
      if (did) this.onChorus?.(x, y, z, did);
      return;
    }
    if (B.COPPER_NEXT.has(id)) { this.onCopper?.(x, y, z, id); return; }
    const moisture = B.FARMLAND_MOISTURE[id];
    if (moisture >= 0) {
      // vanilla FarmBlock.randomTick: wet by water nearby or rain, else dry out, then revert when bare.
      if (this.nearWater(x, y, z) || this.isRainingAt(x, y + 1, z)) { if (moisture < 7) w.setBlock(x, y, z, B.FARMLAND[7]); }
      else if (moisture > 0) w.setBlock(x, y, z, B.FARMLAND[moisture - 1]);
      else if (!keepsFarmland(w.getBlock(x, y + 1, z))) this.turnToDirt(x, y, z);
      return;
    }
    // vanilla GrowingPlantHeadBlock.randomTick: one time in ten it grows a block, until it has its length (some 13 blocks in the middle).
    const kin = vineFamily(id);
    if (kin) {
      const ny = y + (kin === B.WEEPING_VINES ? -1 : 1);
      if (id === kin.tip && ny >= w.minY && ny < w.maxY && this.rng.nextInt(10) === 0 && w.getBlock(x, ny, z) === B.AIR) w.setBlock(x, ny, z, this.rng.nextInt(13) === 0 ? kin.still : kin.tip);
      return;
    }
    // vanilla NyliumBlock.randomTick: covered up it turns back to netherrack.
    if (id === B.CRIMSON.nylium || id === B.WARPED.nylium) { if (LIGHT_OPACITY[w.getBlockOr(x, y + 1, z, B.AIR)] >= 15) w.setBlock(x, y, z, B.NETHERRACK); return; }
    // A switch left down by a save that was cut short.
    if (isSwitch(id)) { this.onSwitch?.(x, y, z); return; }
    // vanilla RedStoneOreBlock.randomTick: it glows for a while after it was touched.
    if (B.UNLIT_ORE[id]) { w.setBlock(x, y, z, B.UNLIT_ORE[id]); return; }
    // vanilla NetherWartBlock.randomTick: one time in ten, whatever the light.
    if (B.WART_AGE[id] >= 0) { if (this.rng.nextInt(10) === 0) w.setBlock(x, y, z, B.NETHER_WART[B.WART_AGE[id] + 1]); return; }
    const kind = B.CROP_KIND[id];
    if (kind && !isRipe(id) && this.localLight(x, y, z) >= 9) {
      // vanilla BeetrootBlock and TorchflowerCropBlock: one time in three nothing comes of it.
      if ((kind === BEET || kind === TORCH) && this.rng.nextInt(3) === 0) return;
      // vanilla CropBlock.randomTick: 1 in (25 / speed + 1).
      if (this.rng.nextInt(Math.floor(25 / this.growthSpeed(x, y, z, id)) + 1) === 0) growCropAt(w, x, y, z, 1);
      return;
    }
    if (B.STEM_STATE[id]) { this.growStem(x, y, z); return; }
    if (B.IS_GRASS[id]) {
      if (!this.canBeGrass(x, y, z)) { w.setBlock(x, y, z, B.DIRT); return; }
      if (this.light(x, y + 1, z) < 9) return;
      for (let k = 0; k < 4; k++) {
        const tx = x + this.rng.nextInt(3) - 1, ty = y + this.rng.nextInt(5) - 3, tz = z + this.rng.nextInt(3) - 1;
        if (w.getBlock(tx, ty, tz) === B.DIRT && this.canBeGrass(tx, ty, tz) && this.light(tx, ty + 1, tz) >= 4) w.setBlock(tx, ty, tz, id);
      }
    } else if (id === B.ICE) {
      // Melts near light sources (vanilla: block light > 11 - opacity).
      if (w.getBlockLight(x, y, z) > 11 - LIGHT_OPACITY[B.ICE]) w.setBlock(x, y, z, w.dimension.ultraWarm ? B.AIR : B.WATER);
    } else if (id === B.SNOW) {
      if (w.getBlockLight(x, y, z) > 11) w.setBlock(x, y, z, B.AIR);
    }
  }

  /** Vanilla ServerLevel.tickPrecipitation: ice forms on cold water, snow falls in cold biomes. */
  private precipitationTick(cx: number, cz: number): void {
    const c = this.world.getChunk(cx, cz);
    if (!c) return;
    const lx = this.rng.nextInt(16), lz = this.rng.nextInt(16);
    const x = cx * 16 + lx, z = cz * 16 + lz;
    // Top motion-blocking block: the highest non-air block (fluids and leaves count).
    let y = NO_HEIGHT;
    for (let sy = c.topSection(); sy >= 0 && y === NO_HEIGHT; sy--) {
      const s = c.sections[sy];
      if (!s) continue;
      for (let ly = 15; ly >= 0; ly--) {
        const id = s[sectionIndex(lx, ly, lz)];
        if (id !== B.AIR && id !== B.SNOW) { y = sectionBottom(sy) + ly; break; }
      }
    }
    if (y === NO_HEIGHT || y >= MAX_Y - 1) return;
    const biome = biomeById(c.getBiome(lx, lz)), cold = isColdAt(biome, y);
    if (this.weather.raining && biome.precipitation !== 'none' && catchesWeather(this.world, x, y, z, cold ? 'snow' : 'rain', this.rng)) return;
    if (!cold) return;
    const top = this.world.getBlock(x, y, z);
    if (top === B.WATER && this.world.getBlockLight(x, y, z) < 10) {
      // Only at the edge of open water, so ice grows inward from the shore.
      let edge = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (FLUID_KIND[this.world.getBlock(x + dx, y, z + dz)] !== FLUID_WATER) { edge = true; break; }
      }
      if (edge) { this.world.setBlock(x, y, z, B.ICE); this.stats.icePlaced++; }
      return;
    }
    if (!this.weather.raining || biome.precipitation === 'none') return;
    const above = this.world.getBlock(x, y + 1, z);
    if (above !== B.AIR || this.world.getBlockLight(x, y + 1, z) >= 10) return;
    if (!IS_OPAQUE[top] && !B.getBlock(top).name.endsWith('_leaves')) return;
    if (this.rules.get('max_snow_accumulation_height') > 0 && canSurvive(this.reader, x, y + 1, z, B.SNOW)) { this.world.setBlock(x, y + 1, z, B.SNOW); this.stats.snowPlaced++; }
  }

  /** Pick a strike point in the chunk: the top of a random column, if rain falls there. */
  private lightningIn(cx: number, cz: number): void {
    const x = cx * 16 + this.rng.nextInt(16), z = cz * 16 + this.rng.nextInt(16);
    const y = this.world.getHeight(x, z);
    if (y <= this.world.minY || y >= this.world.maxY) return;
    if (!this.isRainingAt(x, y, z)) return;
    this.onLightning?.(x, y, z);
  }

  /** Is rain falling on this cell (vanilla isRainingAt: open sky and a rainy, not snowy, biome)? */
  isRainingAt(x: number, y: number, z: number): boolean {
    if (this.precipitationAt(x, y, z) !== 'rain') return false;
    // Open to the sky: nothing that blocks motion above (vanilla MOTION_BLOCKING heightmap,
    // which ignores fire, plants and other non-solid blocks but counts fluids and leaves).
    const top = this.world.getHeight(x, z);
    for (let yy = y + 1; yy < top; yy++) {
      const id = this.world.getBlock(x, yy, z);
      if (B.IS_SOLID[id] || FLUID_KIND[id] || B.BLOCKS[id].name.endsWith('_leaves')) return false;
    }
    return true;
  }

  /** Is it raining (or snowing) at this column right now? */
  precipitationAt(x: number, y: number, z: number): 'none' | 'rain' | 'snow' {
    if (!this.weather.raining) return 'none';
    const c = this.world.getChunk(Math.floor(x / 16), Math.floor(z / 16));
    if (!c) return 'none';
    const b = biomeById(c.getBiome(x & 15, z & 15));
    if (b.precipitation === 'none') return 'none';
    return isColdAt(b, y) ? 'snow' : 'rain';
  }
}
