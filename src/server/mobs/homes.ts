import type { World } from '../../world/World';
import { AIR, FLUID_KIND, FLUID_WATER } from '../../world/blocks';
import type { MobType } from '../../mobs/defs';
import { MOBS } from '../../mobs/defs';
import type { SpawnEntry } from './spawner';

/**
 * Which animals live in which land: those of Java as its newest version lists
 * them, and the wildlife of this game where its kind lives in the real world.
 * The wild ones come up nowhere else, not even a step beyond the border, and
 * do not stroll out of their land either.
 */

/** Farm animals and their spawn weights (vanilla BiomeDefaultFeatures.farmAnimals, groups of 4). */
const FARM_ANIMALS: SpawnEntry[] = [['sheep', 12], ['pig', 10], ['chicken', 10], ['cow', 8]];
const STRIDERS: SpawnEntry[] = [['strider', 60, 1, 2]];
/** The savanna's own: about a third of all groups there. */
const SAVANNA_WILDLIFE: SpawnEntry[] = [['lion', 5, 3, 5], ['cheetah', 4, 1, 4], ['hyena', 4, 3, 6], ['leopard', 2, 1, 3], ['elephant', 6, 3, 5], ['giraffe', 7, 2, 5], ['hippo', 3, 2, 4], ['crocodile', 3, 1, 3], ['rhino', 5, 1, 3], ['eagle', 1, 1, 2]];
const OLD_TAIGA: SpawnEntry[] = [...FARM_ANIMALS, ['wolf', 8], ['rabbit', 4, 2, 3], ['fox', 8, 2, 4], ['bear', 5, 1, 3], ['tiger', 4, 1, 3], ['eagle', 4, 1, 2]];
const WINDSWEPT: SpawnEntry[] = [...FARM_ANIMALS, ['llama', 5, 4, 6], ['bear', 3, 1, 3], ['eagle', 2, 1, 2]];
const BADLANDS: SpawnEntry[] = [...FARM_ANIMALS, ['armadillo', 6, 1, 2], ['eagle', 2, 1, 2]];
/** Biomes and the animals generated with their chunks (vanilla OverworldBiomes creature spawns). */
export const BIOME_ANIMALS: Record<string, SpawnEntry[]> = {
  plains: [...FARM_ANIMALS, ['horse', 5, 2, 6], ['donkey', 1, 1, 3], ['bison', 6, 4, 7]], birch_forest: [...FARM_ANIMALS, ['bear', 2, 1, 3]], dark_forest: [...FARM_ANIMALS, ['bear', 4, 1, 3]], flower_forest: [...FARM_ANIMALS, ['rabbit', 4, 2, 3], ['bear', 2, 1, 3]],
  forest: [...FARM_ANIMALS, ['wolf', 5], ['bear', 4, 1, 3]],
  // Tigers live in the cold woods too, though fewer than in jungles.
  taiga: [...FARM_ANIMALS, ['wolf', 8], ['rabbit', 4, 2, 3], ['fox', 8, 2, 4], ['bear', 5, 1, 3], ['tiger', 4, 1, 3], ['eagle', 4, 1, 2]], snowy_taiga: [...FARM_ANIMALS, ['wolf', 8], ['rabbit', 4, 2, 3], ['fox', 8, 2, 4], ['bear', 5, 1, 3], ['tiger', 4, 1, 3], ['eagle', 4, 1, 2]],
  snowy_plains: [['rabbit', 10, 2, 3], ['polar_bear', 1, 1, 2], ['bison', 2, 3, 6]], snowy_slopes: [['rabbit', 4, 2, 3], ['goat', 5, 1, 3], ['snow_leopard', 3, 1, 2], ['eagle', 2, 1, 2]], jagged_peaks: [['goat', 5, 1, 3], ['snow_leopard', 2, 1, 2], ['eagle', 2, 1, 2]],
  frozen_ocean: [['polar_bear', 2, 1, 2], ['elephant_seal', 1, 1, 3]], deep_frozen_ocean: [['polar_bear', 2, 1, 2], ['elephant_seal', 1, 1, 3]],
  desert: [['rabbit', 12, 2, 3], ['camel', 1, 1, 1]], beach: [['turtle', 5, 2, 5], ['elephant_seal', 2, 3, 5]], snowy_beach: [['elephant_seal', 6, 3, 6], ['polar_bear', 1, 1, 2]], stony_shore: [['elephant_seal', 4, 3, 6], ['eagle', 2, 1, 2]], stony_peaks: [['snow_leopard', 2, 1, 2], ['eagle', 2, 1, 2]],
  savanna: [...FARM_ANIMALS, ['horse', 1, 2, 6], ['donkey', 1, 1, 1], ['armadillo', 10, 2, 3], ...SAVANNA_WILDLIFE], savanna_plateau: [...FARM_ANIMALS, ['horse', 1, 2, 6], ['donkey', 1, 1, 1], ['armadillo', 10, 2, 3], ['llama', 8, 4, 4], ['wolf', 8, 4, 8], ...SAVANNA_WILDLIFE],
  // Jungles list chickens twice (vanilla baseJungleSpawns).
  jungle: [...FARM_ANIMALS, ['chicken', 10], ['parrot', 40, 1, 2], ['panda', 1, 1, 2], ['gorilla', 14, 3, 6], ['tiger', 36, 1, 4], ['leopard', 10, 1, 3], ['crocodile', 5, 1, 3], ['jaguar', 16, 1, 3], ['anaconda', 9, 1, 2]],
  bamboo_jungle: [...FARM_ANIMALS, ['chicken', 10], ['parrot', 40, 1, 2], ['panda', 80, 1, 2], ['gorilla', 20, 3, 6], ['tiger', 50, 1, 4], ['leopard', 12, 1, 3]], sparse_jungle: [...FARM_ANIMALS, ['chicken', 10], ['wolf', 8, 2, 4], ['gorilla', 5, 3, 5], ['elephant', 4, 3, 5], ['tiger', 16, 1, 4], ['leopard', 4, 1, 3], ['crocodile', 3, 1, 3], ['jaguar', 8, 1, 3], ['anaconda', 4, 1, 2]], swamp: [...FARM_ANIMALS, ['anaconda', 8, 1, 2], ['jaguar', 2, 1, 2], ['frog', 10, 2, 5], ['hippo', 9, 2, 4], ['crocodile', 9, 1, 3]], river: [['hippo', 2, 2, 4], ['crocodile', 2, 1, 3], ['anaconda', 1, 1, 2], ['bear', 1, 1, 3]], windswept_hills: WINDSWEPT,
  badlands: BADLANDS, eroded_badlands: BADLANDS, wooded_badlands: [...FARM_ANIMALS, ['armadillo', 6, 1, 2], ['eagle', 2, 1, 2], ['wolf', 2, 4, 8]],
  meadow: [['bison', 1, 3, 5], ['bear', 1, 1, 3], ['eagle', 1, 1, 2], ['donkey', 1, 1, 2], ['sheep', 2, 2, 4], ['rabbit', 2, 2, 6]],
  // The newer lands (vanilla's lists; the big wild ones as in the land most like each).
  old_growth_pine_taiga: OLD_TAIGA, old_growth_spruce_taiga: OLD_TAIGA, old_growth_birch_forest: [...FARM_ANIMALS, ['bear', 2, 1, 3]], sunflower_plains: [...FARM_ANIMALS, ['horse', 5, 2, 6], ['donkey', 1, 1, 3], ['bison', 6, 4, 7]],
  dappled_forest: [...FARM_ANIMALS, ['rabbit', 4, 2, 4], ['fox', 4, 2, 4], ['bear', 4, 1, 3]], cherry_grove: [['pig', 1, 1, 2], ['rabbit', 2, 2, 6], ['sheep', 2, 2, 4], ['eagle', 1, 1, 2]], grove: [['wolf', 1, 1, 1], ['rabbit', 8, 2, 3], ['fox', 4, 2, 4], ['snow_leopard', 2, 1, 2], ['eagle', 2, 1, 2]],
  ice_spikes: [['rabbit', 10, 2, 3], ['polar_bear', 1, 1, 2]], frozen_peaks: [['goat', 5, 1, 3], ['snow_leopard', 2, 1, 2], ['eagle', 2, 1, 2]], mushroom_fields: [['mooshroom', 8, 4, 8]],
  mangrove_swamp: [['frog', 10, 2, 5], ['crocodile', 6, 1, 3], ['anaconda', 5, 1, 2], ['jaguar', 2, 1, 2], ['tiger', 4, 1, 3]], windswept_savanna: [...FARM_ANIMALS, ['horse', 1, 2, 6], ['donkey', 1, 1, 1], ['armadillo', 10, 2, 3], ...SAVANNA_WILDLIFE],
  windswept_forest: WINDSWEPT, windswept_gravelly_hills: WINDSWEPT,
  nether_wastes: STRIDERS, soul_sand_valley: STRIDERS, basalt_deltas: STRIDERS, crimson_forest: STRIDERS, warped_forest: STRIDERS,
};

type BiomeAt = (x: number, z: number) => string | null;

/** The lands of each of the wildlife. */
const HOMES = new Map<string, Set<string>>();
for (const [land, list] of Object.entries(BIOME_ANIMALS)) for (const [type] of list) if (MOBS[type].wild) { let l = HOMES.get(type); if (!l) HOMES.set(type, l = new Set()); l.add(land); }
/** Does it live in this land? (Of those that are not wildlife, and where nobody knows what land it is, nothing is said.) */
export function atHome(type: string, biome: string | null): boolean { const l = HOMES.get(type); return !l || biome === null || l.has(biome); }

const WARM = /savanna|jungle|swamp|desert/, WET = /jungle|swamp/, COOL = /taiga|forest|grove|meadow|windswept_(hills|forest|gravelly)|snowy/;
/** Is there land like this round a place? */
function near(x: number, z: number, biomeAt: BiomeAt, like: RegExp): boolean {
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, r = i % 2 ? 24 : 44, b = biomeAt(Math.floor(x + Math.cos(a) * r), Math.floor(z + Math.sin(a) * r));
    if (b && like.test(b)) return true;
  }
  return false;
}
/** A river and a beach are the same everywhere; who lives there goes by the country round them. */
function suits(type: string, biome: string | null, x: number, z: number, biomeAt: BiomeAt): boolean {
  if (!MOBS[type as MobType].wild) return true;
  if (biome === 'beach') return !near(x, z, biomeAt, WARM);
  if (biome !== 'river') return true;
  return type === 'bear' ? near(x, z, biomeAt, COOL) && !near(x, z, biomeAt, WARM) : near(x, z, biomeAt, type === 'anaconda' ? WET : WARM);
}
/** What may come up at a place in this land. */
export function animalsOf(biome: string, x: number, z: number, biomeAt: BiomeAt): SpawnEntry[] | null {
  const l = BIOME_ANIMALS[biome] ?? null;
  return l && (biome === 'river' || biome === 'beach') ? l.filter(([t]) => suits(t, biome, x, z, biomeAt)) : l;
}

/** Those that want water within a few steps. */
const BATHERS: ReadonlySet<string> = new Set(['hippo', 'crocodile', 'anaconda', 'elephant_seal']);
/**
 * Is this a place for one of the wildlife, over and above the ground? In a
 * land of its own; hippos, crocodiles, anacondas and elephant seals beside
 * water; in rivers what lives in the country they run through (bears at cool
 * ones), and seals on sandy beaches only where no warm country is near.
 */
export function wildPlace(type: string, w: World, x: number, y: number, z: number, biomeAt: BiomeAt): boolean {
  if (!HOMES.has(type)) return true;
  const biome = biomeAt(x, z);
  if (!atHome(type, biome)) return false;
  if (BATHERS.has(type) || (type === 'bear' && biome === 'river')) {
    let wet = false;
    for (let dz = -6; dz <= 6 && !wet; dz += 2) for (let dx = -6; dx <= 6 && !wet; dx += 2) for (let dy = -1; dy <= 1; dy++) if (FLUID_KIND[w.getBlockOr(x + dx, y + dy, z + dz, AIR)] === FLUID_WATER) { wet = true; break; }
    if (!wet) return false;
  }
  return suits(type, biome, x, z, biomeAt);
}
