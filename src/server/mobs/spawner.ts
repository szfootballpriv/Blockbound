import type { World } from '../../world/World';
import { AIR, BEDROCK, BLOCKS, GRASS_BLOCK, IS_GRASS, COLLISION, FLUID_KIND, FLUID_LAVA, FLUID_WATER, IS_OPAQUE, IS_SOLID, CRIMSON, NETHER_BRICKS } from '../../world/blocks';
import { CHUNK_SIZE, MAX_Y } from '../../world/constants';
import { PEACEABLE, STRAYS, MOBS, type MobCategory, type MobType } from '../../mobs/defs';
import type { Difficulty } from '../../game/protocol';
import { BABY_START_AGE, type Mob } from './Mob';
import type { MobPlayer } from './goals';
import { isSlimeChunk } from './slime';
import { settle } from './family';
import { wildPlace } from './homes';
import { WILD_YOUNG, wildVariant } from './wild';

/**
 * Natural spawning (vanilla NaturalSpawner): every tick, monsters may spawn
 * in dark places in each chunk near a player while the loaded monster count
 * is under the cap; every 400 ticks animals may spawn on lit grass. Each
 * attempt picks a random column and height in the chunk, then up to three
 * groups wander from it, each member a few blocks from the last, spawning
 * where the spot passes the distance, block and light rules.
 */

/** Vanilla MobCategory caps (per 289 chunks, the area of a 17 x 17 square). */
export const MONSTER_CAP = 70;
/** More than vanilla's 10: land that was explored long ago, or hunted empty, fills up again. */
export const CREATURE_CAP = 60;
/** The big wild ones have a share of their own on top: farm animals would take up every place, and no tiger ever came back. */
export const WILD_CAP = 40;
/** Nobody starts out beside something that kills in a bite or two: no big wild animal is born closer than this to the world spawn. */
export const START_PEACE = 40;
export const risky = (type: MobType): boolean => !!MOBS[type].wild && type !== 'giraffe';
export const AMBIENT_CAP = 15;
/** Squid, dolphins and sharks (twice vanilla's 5), fish, and glow squid (vanilla WATER_CREATURE, WATER_AMBIENT and UNDERGROUND_WATER_CREATURE). */
export const WATER_CAPS = [['water_creature', 10], ['water_ambient', 20], ['underground_water', 5], ['axolotls', 5]] as const;
/**
 * In caves monsters keep their distance (not vanilla: this game's caves are
 * wide, and whole gangs came at whoever went down): they come in twos at
 * most, never where this many are within so many blocks, and fill only this
 * share of the monsters there may be.
 */
export const CAVE_SHARE = 0.6, CAVE_GROUP = 2, CAVE_CROWD = [[16, 2], [32, 4]] as const;
/** Caves are what lies below the sea, or so deep in a mountain, with no open sky. */
const CAVE_TOP = 62, CAVE_ROOF = 12;
export const inCave = (w: World, x: number, y: number, z: number): boolean => w.dimension.hasSkyLight && w.isLoadedAt(x, z) && w.getSkyLight(Math.floor(x), Math.floor(y), Math.floor(z)) < 8 && (y < CAVE_TOP || y < w.getHeight(Math.floor(x), Math.floor(z)) - CAVE_ROOF);
const MAGIC_NUMBER = 289;
/** Players are this close (blocks, chunk centre) for a chunk to spawn (vanilla 8 chunks). */
const SPAWN_RANGE = 128;
/** No spawning this close to a player, or to the world spawn (vanilla 24). */
const MIN_PLAYER_DIST = 24;

/** A spawn entry: the mob, its weight and its smallest and largest group (vanilla SpawnerData; 4 when left out, max = min when left out). */
export type SpawnEntry = [type: MobType, weight: number, min?: number, max?: number];

/** Is the `n`th animal (from 0) of a spawning group a baby? 5% after the first; every fox after the second (vanilla FoxGroupData). */
export function babyInGroup(type: MobType, n: number, rand: () => number): boolean {
  if (type === 'frog') return false; // its young are tadpoles
  if (type === 'ocelot' || type === 'polar_bear') return n > 0; // vanilla: kittens or cubs around the first
  const young = WILD_YOUNG[type];
  if (young) return n > 0 && rand() < young;
  return type === 'fox' ? n >= 2 : n > 0 && rand() <= 0.05;
}

/** How many of an entry spawn together (vanilla minCount + random(1 + maxCount - minCount)). */
export function groupSize([, , min = 4, max = min]: SpawnEntry, rand: () => number): number {
  return max > min ? min + Math.floor(rand() * (1 + max - min)) : min;
}

/** Monster spawn weights of most overworld biomes (vanilla BiomeDefaultFeatures.commonSpawns, the mobs this game has). Slimes come up only in their own chunks (see slimeSpawn). */
const OTHERS: SpawnEntry[] = [['creeper', 100], ['slime', 100], ['witch', 5, 1, 1]];
const COMMON: SpawnEntry[] = [['spider', 100], ['zombie', 95], ['zombie_villager', 5, 1, 1], ['skeleton', 100], ['enderman', 10, 1, 4], ...OTHERS];
/**
 * Biomes with their own monsters (vanilla OverworldBiomes): husks in the
 * desert, strays on snowy plains, drowned in rivers (rarely frozen ones) and
 * oceans, one at a time.
 */
const RIVER: SpawnEntry[] = [...COMMON, ['drowned', 100, 1]];
const OCEAN: SpawnEntry[] = [...COMMON, ['drowned', 5, 1]];
const MOUNTED: SpawnEntry[] = [['spider', 100], ['zombie', 90], ['zombie_horse', 5, 1, 1], ['zombie_villager', 5, 1, 1], ['skeleton', 100], ['enderman', 10, 1, 4], ...OTHERS];
const ICY_SEA: SpawnEntry[] = [...OCEAN, ['frostbite', 25], ['stray', 95]];
const SWAMP: SpawnEntry[] = [['spider', 100], ['zombie', 95], ['zombie_villager', 5, 1, 1], ['skeleton', 70], ['enderman', 10, 1, 4], ...OTHERS, ['slime', 1, 1, 1], ['bogged', 30]];
const END_MONSTERS: SpawnEntry[] = [['enderman', 10, 4, 4]];
export const BIOME_MONSTERS: Record<string, SpawnEntry[]> = {
  // vanilla plainsSpawns: a zombie horse with its rider now and then.
  plains: MOUNTED, sunflower_plains: MOUNTED, savanna: MOUNTED, savanna_plateau: MOUNTED, windswept_savanna: MOUNTED,
  desert: [['spider', 100], ['zombie', 19], ['zombie_villager', 1, 1, 1], ['skeleton', 50], ['husk', 80], ['parched', 50], ['enderman', 10, 1, 4], ...OTHERS],
  snowy_plains: [['spider', 100], ['zombie', 95], ['zombie_villager', 5, 1, 1], ['skeleton', 20], ['stray', 80], ['frostbite', 10], ['enderman', 10, 1, 4], ...OTHERS],
  swamp: SWAMP, mangrove_swamp: SWAMP,
  bamboo_jungle: [...COMMON, ['ocelot', 2, 1, 1]],
  jungle: [...COMMON, ['ocelot', 2, 1, 3]], // vanilla lists ocelots with the monsters, so they come and go
  river: RIVER,
  // vanilla 26.4: frostbites in the cold, more where there is nothing but ice.
  ice_spikes: [['spider', 100], ['zombie', 95], ['zombie_villager', 5, 1, 1], ['skeleton', 20], ['stray', 80], ['frostbite', 25], ['enderman', 10, 1, 4], ...OTHERS],
  jagged_peaks: [...COMMON, ['stray', 95], ['frostbite', 10]], snowy_slopes: [...COMMON, ['stray', 95], ['frostbite', 10]], frozen_peaks: [...COMMON, ['stray', 95], ['frostbite', 25]],
  old_growth_pine_taiga: [['spider', 100], ['zombie', 100], ['zombie_villager', 25, 1, 1], ['skeleton', 100], ['enderman', 10, 1, 4], ...OTHERS],
  mushroom_fields: [], deep_dark: [],
  dripstone_caves: [...COMMON, ['drowned', 95]],
  ice_caves: [['creeper', 100], ['skeleton', 90], ['stray', 10], ['frostbite', 50], ['slime', 100], ['spider', 100], ['zombie', 50], ['enderman', 10, 1, 4], ['witch', 5, 1, 1], ['zombie_villager', 5, 1, 1]],
  sulfur_caves: [['sulfur_cube', 100, 2, 4], ['creeper', 50, 2], ['skeleton', 50, 2], ['slime', 25, 1], ['cave_spider', 20, 1], ['zombie', 50, 2], ['enderman', 10, 1], ['witch', 1, 1], ['zombie_villager', 5, 1]],
  frozen_river: [...COMMON, ['drowned', 1, 1], ['frostbite', 25], ['stray', 95]],
  ocean: OCEAN, deep_ocean: OCEAN, warm_ocean: OCEAN, lukewarm_ocean: OCEAN, deep_lukewarm_ocean: OCEAN,
  cold_ocean: OCEAN, deep_cold_ocean: OCEAN, frozen_ocean: ICY_SEA, deep_frozen_ocean: ICY_SEA,
  // vanilla NetherBiomes.
  nether_wastes: [['ghast', 50], ['zombified_piglin', 100], ['magma_cube', 2], ['enderman', 1], ['piglin', 15]],
  soul_sand_valley: [['skeleton', 20, 5], ['ghast', 50], ['enderman', 1]],
  basalt_deltas: [['ghast', 40, 1], ['magma_cube', 100, 2, 5]],
  crimson_forest: [['zombified_piglin', 1, 2, 4], ['hoglin', 9, 3, 4], ['piglin', 5, 3, 4]],
  warped_forest: [['enderman', 1]],
  // vanilla EndBiomes: nobody else, anywhere in it.
  the_end: END_MONSTERS, end_highlands: END_MONSTERS, end_midlands: END_MONSTERS, end_barrens: END_MONSTERS, small_end_islands: END_MONSTERS,
};
/**
 * Biomes where some kinds keep their distance from each other (vanilla
 * MobSpawnCost): what is there already weighs on every new one, the more the
 * nearer, and past the budget none comes.
 */
const SPAWN_COSTS: Record<string, Partial<Record<MobType, readonly [charge: number, budget: number]>>> = {
  soul_sand_valley: { skeleton: [0.7, 0.15], ghast: [0.7, 0.15], enderman: [0.7, 0.15], strider: [0.7, 0.15] },
  warped_forest: { enderman: [1, 0.12] },
};
/** The block a strider would come up in, down the topmost cave of a column: lava (vanilla getTopNonCollidingPos under a ceiling), or null. */
export function lavaUnderRoof(w: World, x: number, z: number): number | null {
  let y = 126;
  while (y > 1 && w.getBlockOr(x, y, z, BEDROCK) !== AIR) y--;
  while (y > 1 && w.getBlockOr(x, y, z, BEDROCK) === AIR) y--;
  return FLUID_KIND[w.getBlockOr(x, y, z, AIR)] === FLUID_LAVA ? y : null;
}
/** Within a fortress its own come instead (vanilla NetherFortressStructure.FORTRESS_ENEMIES). */
export const FORTRESS_MONSTERS: SpawnEntry[] = [['blaze', 10, 2, 3], ['zombified_piglin', 5, 4], ['wither_skeleton', 8, 5], ['skeleton', 2, 5], ['magma_cube', 3, 4]];
/** Monsters of a biome (by name without the namespace). */
export function monstersOf(biome: string): SpawnEntry[] {
  return BIOME_MONSTERS[biome] ?? COMMON;
}

/** Every Overworld biome has bats, 8 at a time (vanilla BiomeDefaultFeatures.caveSpawns). */
const BATS: SpawnEntry[] = [['bat', 10, 8]], AXOLOTLS: SpawnEntry[] = [['axolotl', 10, 4, 6]];
/** Nobody at all comes up in the deep dark, but the warden. */
const EMPTY = new Set(['deep_dark']);

/** Squid and dolphins by biome (vanilla OverworldBiomes and BiomeDefaultFeatures ocean spawns). */
const COLD: SpawnEntry[] = [['squid', 3, 1, 4], ['shark', 1, 1, 1], ['orca', 1, 3, 5]], COLD_DEEP: SpawnEntry[] = [...COLD, ['blue_whale', 1, 1, 2]], ICY: SpawnEntry[] = [['squid', 1, 1, 4], ['orca', 1, 3, 5]];
export const BIOME_WATER: Record<string, SpawnEntry[]> = {
  river: [['squid', 2, 1, 4]], frozen_river: [['squid', 2, 1, 4]],
  ocean: [['squid', 1, 1, 4], ['dolphin', 1, 1, 2], ['shark', 1, 1, 1]], deep_ocean: [['squid', 1, 1, 4], ['dolphin', 1, 1, 2], ['shark', 1, 1, 2], ['orca', 1, 3, 5], ['blue_whale', 1, 1, 2]],
  warm_ocean: [['squid', 10, 4, 4], ['dolphin', 2, 1, 2], ['shark', 3, 1, 2]], lukewarm_ocean: [['squid', 10, 1, 2], ['dolphin', 2, 1, 2], ['shark', 3, 1, 2]], deep_lukewarm_ocean: [['squid', 8, 1, 4], ['dolphin', 2, 1, 2], ['shark', 3, 1, 2], ['blue_whale', 2, 1, 2]],
  cold_ocean: COLD, deep_cold_ocean: COLD_DEEP, frozen_ocean: ICY, deep_frozen_ocean: [...ICY, ['blue_whale', 1, 1, 2]],
};
/**
 * Nautiluses, one at a time (vanilla: 2 in colder seas, 5 in the others). The
 * sharks and whales of this game keep the share of the sea they had before.
 */
for (const [biome, list] of Object.entries(BIOME_WATER)) {
  if (!biome.endsWith('ocean')) continue;
  const n = /cold|frozen/.test(biome) ? 2 : 5, java = list.reduce((s, [t, w]) => s + (t === 'squid' || t === 'dolphin' ? w : 0), 0);
  BIOME_WATER[biome] = [...list.map((e): SpawnEntry => (e[0] === 'squid' || e[0] === 'dolphin' ? e : [e[0], e[1] * (java + n) / java, ...e.slice(2)] as unknown as SpawnEntry)), ['nautilus', n, 1, 1]];
}
const SALMON: SpawnEntry[] = [['salmon', 5, 1, 5]];
const COLD_FISH: SpawnEntry[] = [['cod', 15, 3, 6], ['salmon', 15, 1, 5]];
const BIOME_FISH: Record<string, SpawnEntry[]> = {
  river: SALMON, frozen_river: SALMON, frozen_ocean: SALMON, deep_frozen_ocean: SALMON,
  ocean: [['cod', 10, 3, 6]], deep_ocean: [['cod', 10, 3, 6]], cold_ocean: COLD_FISH, deep_cold_ocean: COLD_FISH,
  warm_ocean: [['pufferfish', 15, 1, 3], ['tropical_fish', 25, 8, 8]],
  lush_caves: [['tropical_fish', 25, 8, 8]], mangrove_swamp: [['tropical_fish', 25, 8, 8]],
  lukewarm_ocean: [['cod', 15, 3, 6], ['pufferfish', 5, 1, 3], ['tropical_fish', 25, 8, 8]], deep_lukewarm_ocean: [['cod', 8, 3, 6], ['pufferfish', 5, 1, 3], ['tropical_fish', 25, 8, 8]],
};
/** Glow squid live in dark water deep down, whatever is above (vanilla commonSpawns). */
const GLOW: SpawnEntry[] = [['glow_squid', 10, 4, 6]], FEW_GLOW: SpawnEntry[] = [['glow_squid', 10, 2, 4]];
/** What spawns in a category in a biome's water. */
export function waterLife(category: MobCategory, biome: string): SpawnEntry[] | null {
  if (EMPTY.has(biome)) return null;
  if (category === 'axolotls') return biome === 'lush_caves' ? AXOLOTLS : null;
  return category === 'underground_water' ? (biome === 'ice_caves' ? FEW_GLOW : biome === 'sulfur_caves' ? null : GLOW) : (category === 'water_creature' ? BIOME_WATER : BIOME_FISH)[biome] ?? null;
}
/** The most that spawn at once (vanilla getMaxSpawnClusterSize): 4, and a whole school of fish. */
const clusterSize = (type: MobType): number => (type === 'ghast' ? 1 : type === 'bison' || type === 'hyena' || type === 'gorilla' || type === 'elephant_seal' ? 6 : type === 'cod' || type === 'tropical_fish' ? 8 : type === 'salmon' ? 5 : 4);

export interface SpawnerHost {
  world: World;
  rand(): number;
  players(): Iterable<MobPlayer>;
  difficulty(): Difficulty;
  /** Do monsters spawn at all (the rule spawn_monsters)? */
  monsters?(): boolean;
  /** Vanilla skyDarken (0-11). */
  skyDarken(): number;
  thundering(): boolean;
  worldSpawn(): { x: number; z: number };
  seed: number;
  /** Brightness of the moon, 0 to 1. */
  moon(): number;
  /** Animals that may spawn on grass in the column's biome, or none. */
  animalsAt(x: number, z: number): SpawnEntry[] | null;
  /** The column's biome name, without the namespace. */
  /** The biome of a column, or with `y` of that very block (caves have their own in newer worlds). */
  biomeAt(x: number, z: number, y?: number): string | null;
  /** Living mobs of a category that count towards its cap. */
  count(category: MobCategory): number;
  /** How many times as many animals as usual. */
  plenty(): number;
  /** Living wild animals (lions, tigers and so on) on land. */
  wild(): number;
  /** Whether a place is in a fortress, or at least within the bounds of one. */
  fortress(x: number, y: number, z: number): 'inside' | 'around' | null;
  /** What comes at a place because of the structure that stands there, in place of all else; null: nothing special. */
  haunt?(category: MobCategory, x: number, y: number, z: number): SpawnEntry[] | null;
  /** Bats see further around Halloween (vanilla: 20 October to 3 November). */
  halloween(): boolean;
  /** Everything alive that spawned here (for how close together some kinds come). */
  living(): Iterable<Mob>;
  spawn(type: MobType, x: number, y: number, z: number, yaw: number): Mob;
}

/** A block a mob can stand on (vanilla BlockStateBase.isValidSpawn: solid, opaque, not bedrock). */
export function validFloor(id: number): boolean {
  return IS_SOLID[id] === 1 && IS_OPAQUE[id] === 1 && id !== BEDROCK && COLLISION[id * 6 + 4] >= 1;
}

/** May an animal of this kind spawn on this block (vanilla *_SPAWNABLE_ON tags)? */
export function spawnsOn(type: MobType, floor: number): boolean {
  return MOBS[type].spawnOn.includes(BLOCKS[IS_GRASS[floor] ? GRASS_BLOCK : floor].name);
}

/** Polar bears stand on ice only in frozen oceans (vanilla #polar_bears_spawn_on_alternate_blocks). */
export function biomeAllows(type: MobType, floor: number, biome: string | null): boolean {
  return type !== 'polar_bear' || BLOCKS[floor].name !== 'blockbound:ice' || (biome ?? '').endsWith('frozen_ocean');
}

/** Leaves under an animal of a kind that spawns on them. */
function spawnsOnLeaves(type: MobType, floor: number): boolean {
  return BLOCKS[floor].name.endsWith('_leaves') && spawnsOn(type, floor);
}

/** A block a mob may spawn inside (vanilla NaturalSpawner.isValidEmptySpawnBlock): no collision, no fluid. */
export function emptySpawnBlock(id: number): boolean {
  return Number.isNaN(COLLISION[id * 6]) && FLUID_KIND[id] === 0;
}

export class NaturalSpawner {
  ticks = 0;
  /** How many more monsters the caves have room for. */
  private caveRoom = Infinity;
  constructor(private host: SpawnerHost) {}

  tick(): void {
    this.ticks++;
    const h = this.host;
    const players = [...h.players()];
    if (players.length === 0) return;
    // vanilla: the Nether has some that live on Peaceful too.
    const peaceful = h.difficulty() === 'peaceful', monsters = (!peaceful || !h.world.dimension.hasSkyLight) && (h.monsters?.() ?? true);
    const plenty = h.plenty(), animals = this.ticks % Math.round(400 / plenty) === 0;
    // Chunks close enough to a player to spawn in.
    const chunks: [number, number][] = [], range = Math.min(SPAWN_RANGE, h.world.awake * CHUNK_SIZE);
    for (const c of h.world.allChunks()) {
      const mx = c.cx * CHUNK_SIZE + 8, mz = c.cz * CHUNK_SIZE + 8;
      if (players.some((p) => (p.x - mx) ** 2 + (p.z - mz) ** 2 < range * range)) chunks.push([c.cx, c.cz]);
    }
    if (chunks.length === 0) return;
    // Vanilla visits the chunks in a random order.
    for (let i = chunks.length - 1; i > 0; i--) {
      const j = Math.floor(h.rand() * (i + 1));
      [chunks[i], chunks[j]] = [chunks[j], chunks[i]];
    }
    const cap = (n: number) => n * chunks.length / MAGIC_NUMBER;
    this.caveRoom = cap(MONSTER_CAP * CAVE_SHARE);
    if (monsters) for (const m of h.living()) if (!m.dead && !m.persistent && m.def.category === 'monster' && inCave(h.world, m.x, m.y + 0.1, m.z)) this.caveRoom--;
    let monsterCount = monsters ? h.count('monster') : 0;
    let ambientCount = h.count('ambient');
    const water = WATER_CAPS.map(([c, n]) => ({ c, max: cap(n), n: h.count(c) }));
    let creatureCount = animals ? h.count('creature') : 0, wildCount = animals ? h.wild() : 0;
    for (const [cx, cz] of chunks) {
      if (monsters && monsterCount < cap(MONSTER_CAP)) monsterCount += this.spawnInChunk('monster', cx, cz, players);
      if (ambientCount < cap(AMBIENT_CAP)) ambientCount += this.spawnInChunk('ambient', cx, cz, players);
      for (const k of water) if (k.n < k.max) k.n += this.spawnInChunk(k.c, cx, cz, players);
      if (animals && creatureCount < cap(CREATURE_CAP * plenty)) creatureCount += this.spawnInChunk('creature', cx, cz, players);
      if (animals && wildCount < cap(WILD_CAP * plenty)) wildCount += this.spawnInChunk('creature', cx, cz, players, true);
    }
  }

  /** vanilla spawnCategoryForChunk + spawnCategoryForPosition. Returns how many spawned. */
  spawnInChunk(category: MobCategory, cx: number, cz: number, players: MobPlayer[], wild = false): number {
    const h = this.host, w = h.world, r = () => h.rand();
    const x0 = cx * CHUNK_SIZE + Math.floor(r() * CHUNK_SIZE);
    const z0 = cz * CHUNK_SIZE + Math.floor(r() * CHUNK_SIZE);
    let top = w.getHeight(x0, z0);
    if (top < w.minY) return 0;
    // vanilla WORLD_SURFACE counts water: attempts reach up through a lake or sea.
    while (top < MAX_Y - 2 && FLUID_KIND[w.getBlockOr(x0, top, z0, AIR)] !== 0) top++;
    const y = w.minY + Math.floor(r() * (Math.min(w.maxY - 2, top + 1) - w.minY + 1));
    if (y <= w.minY) return 0;
    const start = w.getBlockOr(x0, y, z0, BEDROCK);
    if (IS_SOLID[start] && IS_OPAQUE[start]) return 0; // vanilla isRedstoneConductor
    const spawn = h.worldSpawn();
    let spawned = 0;
    for (let group = 0; group < 3; group++) {
      let x = x0, z = z0;
      let type: MobType | null = null;
      let size = Math.ceil(r() * 4);
      let inGroup = 0;
      let coat: string | null = null;
      const born: Mob[] = [];
      for (let i = 0; i < size; i++) {
        x += Math.floor(r() * 6) - Math.floor(r() * 6);
        z += Math.floor(r() * 6) - Math.floor(r() * 6);
        const px = x + 0.5, pz = z + 0.5;
        let d2 = Infinity;
        for (const p of players) d2 = Math.min(d2, (p.x - px) ** 2 + (p.y - y) ** 2 + (p.z - pz) ** 2);
        if (d2 <= MIN_PLAYER_DIST * MIN_PLAYER_DIST) continue;
        if ((spawn.x - px) ** 2 + (spawn.z - pz) ** 2 < MIN_PLAYER_DIST * MIN_PLAYER_DIST) continue;
        if (!w.isLoadedAt(px, pz)) continue;
        if (type === null) {
          const entry = this.pick(category, x, y, z, wild);
          if (!entry) break;
          type = entry[0];
          if (category === 'monster' && !PEACEABLE.has(type) && h.difficulty() === 'peaceful') break;
          size = groupSize(entry, r); // vanilla spawn entries: mostly groups of 4, drowned one at a time
        }
        // Monsters vanish beyond 128 blocks at once, so none spawn there (vanilla isValidPositionForMob).
        if (category !== 'creature' && d2 > (category === 'water_ambient' ? 64 * 64 : 128 * 128)) continue;
        if (risky(type) && (spawn.x - px) ** 2 + (spawn.z - pz) ** 2 < START_PEACE * START_PEACE) continue;
        if (!this.canSpawnAt(type, x, y, z) || !this.affords(type, x, y, z)) continue;
        const cave = category === 'monster' && inCave(w, x, y, z) && !h.haunt?.(category, x, y, z); // (a monument has its own)
        if (cave && (this.caveRoom <= 0 || spawned >= CAVE_GROUP || this.crowded(px, y, pz))) return spawned;
        const m = h.spawn(type, px, y, pz, r() * Math.PI * 2);
        if (cave) this.caveRoom--;
        if (m.def.wild) { m.variant = wildVariant(type, inGroup, r); m.health = m.maxHealth; }
        else if (m.variant && type !== 'salmon' && type !== 'slime' && type !== 'magma_cube') m.variant = coat ??= m.variant; // one coat for the whole group
        // vanilla AgeableMob.finalizeSpawn: after the first animal of a group, each has a 5% chance to be a baby.
        if (m.isAnimal && babyInGroup(type, inGroup++, r)) m.setGrowAge(BABY_START_AGE);
        if (m.def.wild) { born.push(m); settle(born); }
        spawned++;
        if (spawned >= clusterSize(type)) return spawned; // vanilla max spawn cluster size
      }
    }
    return spawned;
  }

  private pick(category: MobCategory, x: number, y: number, z: number, wild: boolean): SpawnEntry | null {
    const biome = this.host.biomeAt(x, z, y), hold = category === 'monster' ? this.host.fortress(x, y, z) : null;
    let table: SpawnEntry[] | null = hold === 'inside' || (hold && this.host.world.getBlockOr(x, y - 1, z, AIR) === NETHER_BRICKS) ? FORTRESS_MONSTERS : category === 'ambient' ? (this.host.world.dimension.hasSkyLight && !EMPTY.has(biome ?? '') ? BATS : null) : category !== 'creature' && category !== 'monster' ? waterLife(category, biome ?? '') : category === 'monster' ? monstersOf(biome ?? '') : this.host.animalsAt(x, z);
    const own = this.host.haunt?.(category, x, y, z);
    if (own) table = own;
    if (wild) table = table && table.filter(([t]) => MOBS[t].wild);
    if (!table || table.length === 0) return null;
    let roll = this.host.rand() * table.reduce((a, [, wt]) => a + wt, 0);
    for (const e of table) if ((roll -= e[1]) < 0) return e;
    return table[table.length - 1];
  }

  /** Are there enough monsters about a place in a cave? */
  private crowded(x: number, y: number, z: number): boolean {
    const n = CAVE_CROWD.map(() => 0);
    for (const m of this.host.living()) {
      if (m.dead || m.def.category !== 'monster') continue;
      const d2 = (m.x - x) ** 2 + (m.y - y) ** 2 + (m.z - z) ** 2;
      for (let i = 0; i < n.length; i++) if (d2 < CAVE_CROWD[i][0] ** 2 && ++n[i] >= CAVE_CROWD[i][1]) return true;
    }
    return false;
  }

  /** Room between its like, where they need it (vanilla SpawnState.canSpawn and PotentialCalculator). */
  private affords(type: MobType, x: number, y: number, z: number): boolean {
    const h = this.host, cost = SPAWN_COSTS[h.biomeAt(x, z) ?? '']?.[type];
    if (!cost) return true;
    let weight = 0;
    for (const m of h.living()) {
      const c = SPAWN_COSTS[h.biomeAt(m.x, m.z) ?? '']?.[m.type]?.[0];
      if (!c) continue;
      const d = Math.hypot(Math.floor(m.x) - x, Math.floor(m.y) - y, Math.floor(m.z) - z);
      weight += d === 0 ? Infinity : c / d;
    }
    return weight * cost[0] <= cost[1];
  }

  /** Dark enough for a monster (vanilla Monster.isDarkEnoughToSpawn). */
  private darkEnough(x: number, y: number, z: number): boolean {
    const h = this.host, w = h.world;
    // vanilla: each dimension has its own limits; the Nether's is a light of 7, in the End none at all.
    if (!w.dimension.hasSkyLight) return w.getBlockLight(x, y, z) <= (w.dimension.starless ? 0 : 7);
    if (w.getSkyLight(x, y, z) > Math.floor(h.rand() * 32)) return false;
    const block = w.getBlockLight(x, y, z);
    if (block > 0) return false;
    const sky = w.getSkyLight(x, y, z) - (h.thundering() ? 10 : h.skyDarken());
    return Math.max(sky, block) <= Math.floor(h.rand() * 8);
  }

  /**
   * vanilla SpawnPlacementTypes.IN_WATER and Drowned.checkDrownedSpawnRules:
   * in water over water, under a block that is not solid, in the dark;
   * then 1 in 15 in a river, else 1 in 40 and more than 5 below sea level.
   */
  private drownedSpawn(x: number, y: number, z: number): boolean {
    const w = this.host.world;
    if (FLUID_KIND[w.getBlockOr(x, y, z, AIR)] !== FLUID_WATER || FLUID_KIND[w.getBlockOr(x, y - 1, z, AIR)] !== FLUID_WATER) return false;
    const above = w.getBlockOr(x, y + 1, z, AIR);
    if (IS_SOLID[above] && IS_OPAQUE[above]) return false;
    if (!this.darkEnough(x, y, z)) return false;
    const biome = this.host.biomeAt(x, z, y) ?? '';
    if (biome === 'river' || biome === 'frozen_river') return Math.floor(this.host.rand() * 15) === 0;
    return Math.floor(this.host.rand() * 40) === 0 && y < w.seaLevel - 5;
  }

  /** vanilla Guardian.checkGuardianSpawnRules: in water over water, and now and then only where the sky can be seen. */
  private guardianSpawn(x: number, y: number, z: number): boolean {
    const w = this.host.world, wet = (dy: number) => FLUID_KIND[w.getBlockOr(x, y + dy, z, AIR)] === FLUID_WATER;
    if (!wet(0) || !wet(-1)) return false;
    const above = w.getBlockOr(x, y + 1, z, AIR);
    return !(IS_SOLID[above] && IS_OPAQUE[above]) && (Math.floor(this.host.rand() * 20) === 0 || w.getSkyLight(x, y, z) < 15 && !this.openSea(x, y, z));
  }
  private openSea(x: number, y: number, z: number): boolean {
    const w = this.host.world;
    for (let at = y; at <= w.seaLevel; at++) if (FLUID_KIND[w.getBlockOr(x, at, z, AIR)] !== FLUID_WATER) return false;
    return true;
  }

  /**
   * Fish, squid and dolphins near the surface with water above and below
   * them; glow squid far down in the pitch dark (vanilla
   * checkSurfaceWaterAnimalSpawnRules and checkGlowSquidSpawnRules).
   */
  private swimmerSpawn(type: MobType, x: number, y: number, z: number): boolean {
    const h = this.host, w = h.world, wet = (dy: number) => FLUID_KIND[w.getBlockOr(x, y + dy, z, AIR)] === FLUID_WATER;
    if (!wet(0)) return false;
    // vanilla Axolotl.checkAxolotlSpawnRules: in water over clay.
    if (type === 'axolotl') return spawnsOn(type, w.getBlockOr(x, y - 1, z, AIR));
    if (type === 'glow_squid') {
      const above = w.getBlockOr(x, y + 1, z, AIR);
      return y <= w.seaLevel - 33 && !(IS_SOLID[above] && IS_OPAQUE[above]) && w.getSkyLight(x, y, z) === 0 && w.getBlockLight(x, y, z) === 0;
    }
    // The great ones are met now and then, not everywhere.
    if ((type === 'blue_whale' || type === 'orca') && this.host.rand() >= 0.4) return false;
    if (type === 'shark' || type === 'orca' || type === 'blue_whale') { // room for all of it, and no pond
      const r = type === 'shark' ? 2 : type === 'orca' ? 4 : 12, step = r / 2, deep = type === 'blue_whale' ? 9 : r / 2 | 0, high = type === 'blue_whale' ? 3 : 1;
      if (type === 'blue_whale' && y + 4 > w.seaLevel) return false;
      for (let dz = -r; dz <= r; dz += step) for (let dx = -r; dx <= r; dx += step) for (let dy = -deep; dy <= high; dy += 2) if (FLUID_KIND[w.getBlockOr(x + dx, y + dy, z + dz, AIR)] !== FLUID_WATER) return false;
    }
    // vanilla TropicalFish.checkTropicalFishSpawnRules: in the pools of lush caves at any height.
    if (type === 'tropical_fish' && h.biomeAt(x, z, y) === 'lush_caves') return true;
    return y >= w.seaLevel - 13 && y <= w.seaLevel && wet(-1) && wet(1);
  }

  /**
   * vanilla Slime.checkSlimeSpawnRules: in a swamp on moonlit nights, or in
   * any light far down in a slime chunk.
   */
  private slimeSpawn(x: number, y: number, z: number): boolean {
    const h = this.host, w = h.world, r = () => h.rand();
    if (/^(mangrove_)?swamp$/.test(h.biomeAt(x, z, y) ?? '') && y > 50 && y < 70 && r() < 0.5 && r() < h.moon()
      && Math.max(w.getSkyLight(x, y, z) - h.skyDarken(), w.getBlockLight(x, y, z)) <= Math.floor(r() * 8)) return true;
    return y < 40 && Math.floor(r() * 10) === 0 && isSlimeChunk(h.seed, Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
  }

  /** May a spawner bring one up here, its feet at the bottom of the block (vanilla SpawnPlacements.checkSpawnRules: the rules of its kind, but no floor needed)? */
  fromSpawner(type: MobType, x: number, y: number, z: number): boolean {
    if (type === 'magma_cube' || type === 'blaze' || MOBS[type].family === 'piglin' || type === 'hoglin') return true;
    if (type === 'ghast') return Math.floor(this.host.rand() * 20) === 0;
    return MOBS[type].category === 'monster' && type !== 'slime' ? this.darkEnough(x, y, z) : this.canSpawnAt(type, x, y, z);
  }

  /** Block, room and light checks (vanilla SpawnPlacements ON_GROUND + the type's spawn rules). */
  canSpawnAt(type: MobType, x: number, y: number, z: number): boolean {
    const h = this.host, w = h.world;
    const def = MOBS[type];
    if (type === 'strider') { // vanilla Strider.checkStriderSpawnRules: in lava, with open air right above it
      if (FLUID_KIND[w.getBlockOr(x, y, z, AIR)] !== FLUID_LAVA) return false;
      let top = y + 1;
      while (FLUID_KIND[w.getBlockOr(x, top, z, AIR)] === FLUID_LAVA) top++;
      return w.getBlockOr(x, top, z, BEDROCK) === AIR;
    }
    if (type === 'guardian' || type === 'elder_guardian') return this.guardianSpawn(x, y, z);
    if (def.swims) return this.drownedSpawn(x, y, z);
    if (def.swimmer === 'fish' || type === 'axolotl') return this.swimmerSpawn(type, x, y, z);
    const below = w.getBlockOr(x, y - 1, z, AIR);
    // vanilla Blocks.ocelotOrParrot: those two may stand on leaves, which others may not.
    if (!validFloor(below) && !spawnsOnLeaves(type, below)) return false;
    // Room for the body (vanilla checks the two blocks of the spawn spot and the mob's box).
    const hw = def.width / 2;
    const cx = x + 0.5, cz = z + 0.5;
    for (let by = y; by < y + Math.max(2, Math.ceil(def.height)); by++) {
      for (let bx = Math.floor(cx - hw); bx <= Math.floor(cx + hw - 1e-6); bx++) {
        for (let bz = Math.floor(cz - hw); bz <= Math.floor(cz + hw - 1e-6); bz++) {
          const id = w.getBlockOr(bx, by, bz, BEDROCK);
          if (by < y + Math.ceil(def.height) ? !emptySpawnBlock(id) : FLUID_KIND[id] !== 0) return false;
        }
      }
    }
    if (type === 'slime') return this.slimeSpawn(x, y, z);
    // Those at home in the Nether care nothing for light (vanilla SpawnPlacements): ghasts are rare, and the piglins and hoglins shun wart blocks.
    if (type === 'ghast') return Math.floor(h.rand() * 20) === 0;
    if (type === 'magma_cube' || type === 'blaze') return true;
    if (def.family === 'piglin' || type === 'hoglin') return below !== CRIMSON.wartBlock;
    if (def.category === 'monster') {
      // vanilla PatrollingMonster.checkPatrollingMonsterSpawnRules: by day as well, only not where a lamp burns.
      if (type === 'pillager') return w.getBlockLight(x, y, z) <= 8;
      if (!this.darkEnough(x, y, z)) return false;
      // vanilla Husk/Stray spawn rules: only under the open sky.
      // (Strays are at home in ice caves too, by their list of creatures; how vanilla lets them there is not known, so here they simply may.)
      if (type === 'husk' || type === 'stray' || type === 'parched') return w.getSkyLight(x, y, z) >= 15 || type === 'stray' && h.biomeAt(x, z, y) === 'ice_caves';
      return true;
    }
    if (type === 'bat') {
      // vanilla Bat.checkBatSpawnRules: under the surface, on common stone, in light of at most 3 (half the time).
      if (y >= w.getHeight(x, z) || !spawnsOn(type, below)) return false;
      const spooky = h.halloween();
      if (!spooky && h.rand() < 0.5) return false;
      return Math.max(w.getSkyLight(x, y, z) - h.skyDarken(), w.getBlockLight(x, y, z)) <= Math.floor(h.rand() * (spooky ? 7 : 4));
    }
    if (STRAYS.has(type)) return this.darkEnough(x, y, z);
    // vanilla Ocelot.checkOcelotSpawnRules: two times in three, by day or night, above sea level.
    if (type === 'ocelot') return y >= w.seaLevel && spawnsOn(type, below) && Math.floor(h.rand() * 3) !== 0;
    if (type === 'turtle' && y >= w.seaLevel + 4) return false; // vanilla Turtle.checkTurtleSpawnRules
    // vanilla Animal.checkAnimalSpawnRules and its overrides: on the blocks its kind spawns on, in light above 8.
    if (!spawnsOn(type, below) || !biomeAllows(type, below, h.biomeAt(x, z)) || !wildPlace(type, w, x, y, z, (bx, bz) => h.biomeAt(bx, bz))) return false;
    return Math.max(w.getSkyLight(x, y, z) - h.skyDarken(), w.getBlockLight(x, y, z)) > 8;
  }
}
