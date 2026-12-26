/**
 * Biome registry: climate and colour data shared by the generator, the mesher
 * (grass, foliage and water tints), the renderer (sky and fog colours) and the
 * weather system. Values follow the Java Edition defaults. Which biome appears
 * where is decided by the climate sampler in world/gen/climate.ts.
 */
export type Precipitation = 'none' | 'rain' | 'snow';
export type BiomeCategory =
  | 'ocean' | 'beach' | 'river' | 'plains' | 'forest' | 'taiga' | 'snowy' | 'desert' | 'savanna'
  | 'jungle' | 'swamp' | 'badlands' | 'mountain' | 'mushroom' | 'cave' | 'nether' | 'end';
/** What drifts through the air of a biome (vanilla ambient particles) and how likely a block of air shows one. */
export interface BiomeAir { readonly particle: 'ash' | 'white_ash' | 'crimson_spore' | 'warped_spore' | 'spore'; readonly chance: number }

export interface BiomeDef {
  id: number;
  name: string;
  displayName: string;
  category: BiomeCategory;
  /** Vanilla temperature (snow forms below 0.15). */
  temperature: number;
  /** Vanilla downfall (humidity). */
  downfall: number;
  precipitation: Precipitation;
  grassColor: number; // 0xRRGGBB
  foliageColor: number;
  waterColor: number;
  waterFogColor: number;
  skyColor: number;
  fogColor: number;
  air?: BiomeAir;
}

export const BIOMES: BiomeDef[] = [];
const byName = new Map<string, BiomeDef>();

/** Vanilla sky colour from temperature (HSB 0.6222 - t*0.05, 0.5 + t*0.1, 1). */
export function skyColorForTemperature(temperature: number): number {
  const t = Math.max(-1, Math.min(1, temperature / 3));
  const h = 0.62222 - t * 0.05, s = 0.5 + t * 0.1, v = 1;
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), u = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, u, p], [q, v, p], [p, v, u], [p, q, v], [u, p, v], [v, p, q]][((i % 6) + 6) % 6];
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

interface BiomeInit {
  category: BiomeCategory;
  temperature: number;
  downfall: number;
  grass: number;
  foliage: number;
  water?: number;
  waterFog?: number;
  sky?: number;
  precipitation?: Precipitation;
  fog?: number;
  air?: BiomeAir;
}

function register(name: string, displayName: string, o: BiomeInit): number {
  const id = BIOMES.length;
  const def: BiomeDef = {
    id, name: `blockbound:${name}`, displayName, category: o.category, temperature: o.temperature, downfall: o.downfall,
    precipitation: o.precipitation ?? (o.downfall <= 0 ? 'none' : o.temperature < 0.15 ? 'snow' : 'rain'),
    grassColor: o.grass, foliageColor: o.foliage, waterColor: o.water ?? 0x3f76e4, waterFogColor: o.waterFog ?? 0x050533,
    skyColor: o.sky ?? skyColorForTemperature(o.temperature), fogColor: o.fog ?? 0xc0d8ff, air: o.air,
  };
  BIOMES.push(def);
  byName.set(def.name, def);
  return id;
}

// NOTE: ids are runtime only; chunks store biome names (see save/chunkCodec.ts).
export const OCEAN = register('ocean', 'Ocean', { category: 'ocean', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d });
export const DEEP_OCEAN = register('deep_ocean', 'Deep Ocean', { category: 'ocean', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d });
export const BEACH = register('beach', 'Beach', { category: 'beach', temperature: 0.8, downfall: 0.4, grass: 0x91bd59, foliage: 0x77ab2f });
export const PLAINS = register('plains', 'Plains', { category: 'plains', temperature: 0.8, downfall: 0.4, grass: 0x91bd59, foliage: 0x77ab2f });
export const FOREST = register('forest', 'Forest', { category: 'forest', temperature: 0.7, downfall: 0.8, grass: 0x79c05a, foliage: 0x59ae30 });
export const BIRCH_FOREST = register('birch_forest', 'Birch Forest', { category: 'forest', temperature: 0.6, downfall: 0.6, grass: 0x88bb67, foliage: 0x6ba941 });
export const TAIGA = register('taiga', 'Taiga', { category: 'taiga', temperature: 0.25, downfall: 0.8, grass: 0x86b783, foliage: 0x68a464, water: 0x287082 });
export const DESERT = register('desert', 'Desert', { category: 'desert', temperature: 2.0, downfall: 0, grass: 0xbfb755, foliage: 0xaea42a, water: 0x32a598 });
export const WINDSWEPT_HILLS = register('windswept_hills', 'Windswept Hills', { category: 'mountain', temperature: 0.2, downfall: 0.3, grass: 0x8ab689, foliage: 0x6da36b, water: 0x007bf7 });
// Stage 2 biomes
export const DARK_FOREST = register('dark_forest', 'Dark Forest', { category: 'forest', temperature: 0.7, downfall: 0.8, grass: 0x507a32, foliage: 0x59ae30, water: 0x3b6cd1 });
export const FLOWER_FOREST = register('flower_forest', 'Flower Forest', { category: 'forest', temperature: 0.7, downfall: 0.8, grass: 0x79c05a, foliage: 0x59ae30, water: 0x20a3cc });
export const SNOWY_PLAINS = register('snowy_plains', 'Snowy Plains', { category: 'snowy', temperature: 0.0, downfall: 0.5, grass: 0x80b497, foliage: 0x60a17b, water: 0x1474b0 });
export const SNOWY_TAIGA = register('snowy_taiga', 'Snowy Taiga', { category: 'taiga', temperature: -0.5, downfall: 0.4, grass: 0x80b497, foliage: 0x60a17b, water: 0x205e83 });
export const SAVANNA = register('savanna', 'Savanna', { category: 'savanna', temperature: 2.0, downfall: 0, grass: 0xbfb755, foliage: 0xaea42a, water: 0x2c8b9c });
export const SAVANNA_PLATEAU = register('savanna_plateau', 'Savanna Plateau', { category: 'savanna', temperature: 2.0, downfall: 0, grass: 0xbfb755, foliage: 0xaea42a, water: 0x2590a8 });
export const JUNGLE = register('jungle', 'Jungle', { category: 'jungle', temperature: 0.95, downfall: 0.9, grass: 0x59c93c, foliage: 0x30bb0b, water: 0x14a2c5 });
export const SPARSE_JUNGLE = register('sparse_jungle', 'Sparse Jungle', { category: 'jungle', temperature: 0.95, downfall: 0.8, grass: 0x64c73f, foliage: 0x3eb80f, water: 0x0d8ae3 });
export const SWAMP = register('swamp', 'Swamp', { category: 'swamp', temperature: 0.8, downfall: 0.9, grass: 0x6a7039, foliage: 0x6a7039, water: 0x617b64, waterFog: 0x232317 });
export const BADLANDS = register('badlands', 'Badlands', { category: 'badlands', temperature: 2.0, downfall: 0, grass: 0x90814d, foliage: 0x9e814d, water: 0x4e7f81 });
export const WOODED_BADLANDS = register('wooded_badlands', 'Wooded Badlands', { category: 'badlands', temperature: 2.0, downfall: 0, grass: 0x90814d, foliage: 0x9e814d, water: 0x497f99 });
export const ERODED_BADLANDS = register('eroded_badlands', 'Eroded Badlands', { category: 'badlands', temperature: 2.0, downfall: 0, grass: 0x90814d, foliage: 0x9e814d, water: 0x497f99 });
export const MEADOW = register('meadow', 'Meadow', { category: 'mountain', temperature: 0.5, downfall: 0.8, grass: 0x83bb6d, foliage: 0x63a948, water: 0x0e4ecf });
export const SNOWY_SLOPES = register('snowy_slopes', 'Snowy Slopes', { category: 'mountain', temperature: -0.3, downfall: 0.9, grass: 0x80b497, foliage: 0x60a17b });
export const JAGGED_PEAKS = register('jagged_peaks', 'Jagged Peaks', { category: 'mountain', temperature: -0.7, downfall: 0.9, grass: 0x80b497, foliage: 0x60a17b });
export const STONY_PEAKS = register('stony_peaks', 'Stony Peaks', { category: 'mountain', temperature: 1.0, downfall: 0.3, grass: 0x9abe4b, foliage: 0x82ac1e });
export const SNOWY_BEACH = register('snowy_beach', 'Snowy Beach', { category: 'beach', temperature: 0.05, downfall: 0.3, grass: 0x83b593, foliage: 0x64a278, water: 0x1463a5 });
export const STONY_SHORE = register('stony_shore', 'Stony Shore', { category: 'beach', temperature: 0.2, downfall: 0.3, grass: 0x8ab689, foliage: 0x6da36b, water: 0x0d67bb });
export const RIVER = register('river', 'River', { category: 'river', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d, water: 0x0084ff });
export const FROZEN_RIVER = register('frozen_river', 'Frozen River', { category: 'river', temperature: 0.0, downfall: 0.5, grass: 0x80b497, foliage: 0x60a17b, water: 0x185390 });
export const WARM_OCEAN = register('warm_ocean', 'Warm Ocean', { category: 'ocean', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d, water: 0x43d5ee, waterFog: 0x041f33 });
export const LUKEWARM_OCEAN = register('lukewarm_ocean', 'Lukewarm Ocean', { category: 'ocean', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d, water: 0x45adf2, waterFog: 0x041633 });
export const COLD_OCEAN = register('cold_ocean', 'Cold Ocean', { category: 'ocean', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d, water: 0x3d57d6, waterFog: 0x050533 });
export const FROZEN_OCEAN = register('frozen_ocean', 'Frozen Ocean', { category: 'ocean', temperature: 0.0, downfall: 0.5, grass: 0x80b497, foliage: 0x60a17b, water: 0x3938c9, waterFog: 0x050533, precipitation: 'snow' });
export const DEEP_LUKEWARM_OCEAN = register('deep_lukewarm_ocean', 'Deep Lukewarm Ocean', { category: 'ocean', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d, water: 0x45adf2, waterFog: 0x041633 });
export const DEEP_COLD_OCEAN = register('deep_cold_ocean', 'Deep Cold Ocean', { category: 'ocean', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d, water: 0x3d57d6, waterFog: 0x050533 });
export const DEEP_FROZEN_OCEAN = register('deep_frozen_ocean', 'Deep Frozen Ocean', { category: 'ocean', temperature: 0.5, downfall: 0.5, grass: 0x80b497, foliage: 0x60a17b, water: 0x3938c9, waterFog: 0x050533, precipitation: 'snow' });
export const BAMBOO_JUNGLE = register('bamboo_jungle', 'Bamboo Jungle', { category: 'jungle', temperature: 0.95, downfall: 0.9, grass: 0x59c93c, foliage: 0x30bb0b, water: 0x14a2c5 });

// The Nether (vanilla NetherBiomes): no weather, no sky, and a colour of its own in the air of each.
const nether = (name: string, displayName: string, fog: number, air?: BiomeAir) =>
  register(name, displayName, { category: 'nether', temperature: 2, downfall: 0, grass: 0xbfb755, foliage: 0xaea42a, fog, air });
export const NETHER_WASTES = nether('nether_wastes', 'Nether Wastes', 0x330808);
export const SOUL_SAND_VALLEY = nether('soul_sand_valley', 'Soul Sand Valley', 0x1b4745, { particle: 'ash', chance: 0.00625 });
export const CRIMSON_FOREST = nether('crimson_forest', 'Crimson Forest', 0x330303, { particle: 'crimson_spore', chance: 0.025 });
export const WARPED_FOREST = nether('warped_forest', 'Warped Forest', 0x1a051a, { particle: 'warped_spore', chance: 0.01428 });
export const BASALT_DELTAS = nether('basalt_deltas', 'Basalt Deltas', 0x685f70, { particle: 'white_ash', chance: 0.118093334 });

// The End (vanilla EndBiomes): all of one colour, told apart by what stands on them.
const end = (name: string, displayName: string) => register(name, displayName, { category: 'end', temperature: 0.5, downfall: 0, grass: 0x8eb971, foliage: 0x71a74d, fog: 0xa080a0 });
export const THE_END = end('the_end', 'The End');
export const END_HIGHLANDS = end('end_highlands', 'End Highlands');
export const END_MIDLANDS = end('end_midlands', 'End Midlands');
export const END_BARRENS = end('end_barrens', 'End Barrens');
export const SMALL_END_ISLANDS = end('small_end_islands', 'Small End Islands');

// Stage 12: the rest of Java's. Those of category 'cave' lie under others (see Chunk.caves).
export const ICE_SPIKES = register('ice_spikes', 'Ice Spikes', { category: 'snowy', temperature: 0.0, downfall: 0.5, grass: 0x80b497, foliage: 0x60a17b, water: 0x1474b0 });
export const GROVE = register('grove', 'Grove', { category: 'mountain', temperature: -0.2, downfall: 0.8, grass: 0x80b497, foliage: 0x60a17b });
export const FROZEN_PEAKS = register('frozen_peaks', 'Frozen Peaks', { category: 'mountain', temperature: -0.7, downfall: 0.9, grass: 0x80b497, foliage: 0x60a17b });
export const CHERRY_GROVE = register('cherry_grove', 'Cherry Grove', { category: 'mountain', temperature: 0.5, downfall: 0.8, grass: 0xb6db61, foliage: 0xb6db61, water: 0x5db7ef, waterFog: 0x5db7ef });
export const SUNFLOWER_PLAINS = register('sunflower_plains', 'Sunflower Plains', { category: 'plains', temperature: 0.8, downfall: 0.4, grass: 0x91bd59, foliage: 0x77ab2f });
export const OLD_GROWTH_BIRCH_FOREST = register('old_growth_birch_forest', 'Old Growth Birch Forest', { category: 'forest', temperature: 0.6, downfall: 0.6, grass: 0x88bb67, foliage: 0x6ba941 });
export const OLD_GROWTH_PINE_TAIGA = register('old_growth_pine_taiga', 'Old Growth Pine Taiga', { category: 'taiga', temperature: 0.3, downfall: 0.8, grass: 0x86b87f, foliage: 0x68a55f, water: 0x2d6d77 });
export const OLD_GROWTH_SPRUCE_TAIGA = register('old_growth_spruce_taiga', 'Old Growth Spruce Taiga', { category: 'taiga', temperature: 0.25, downfall: 0.8, grass: 0x86b783, foliage: 0x68a464, water: 0x2d6d77 });
export const PALE_GARDEN = register('pale_garden', 'Pale Garden', { category: 'forest', temperature: 0.7, downfall: 0.8, grass: 0x778272, foliage: 0x878d76, water: 0x76889d, waterFog: 0x556980, sky: 0xb9b9b9, fog: 0x817770 });
export const WINDSWEPT_FOREST = register('windswept_forest', 'Windswept Forest', { category: 'mountain', temperature: 0.2, downfall: 0.3, grass: 0x8ab689, foliage: 0x6da36b, water: 0x0e63ab });
export const WINDSWEPT_GRAVELLY_HILLS = register('windswept_gravelly_hills', 'Windswept Gravelly Hills', { category: 'mountain', temperature: 0.2, downfall: 0.3, grass: 0x8ab689, foliage: 0x6da36b, water: 0x0e63ab });
export const WINDSWEPT_SAVANNA = register('windswept_savanna', 'Windswept Savanna', { category: 'savanna', temperature: 2.0, downfall: 0, grass: 0xbfb755, foliage: 0xaea42a, water: 0x2590a8 });
export const MANGROVE_SWAMP = register('mangrove_swamp', 'Mangrove Swamp', { category: 'swamp', temperature: 0.8, downfall: 0.9, grass: 0x6a7039, foliage: 0x8db127, water: 0x3a7a6a, waterFog: 0x4d7a60 });
export const MUSHROOM_FIELDS = register('mushroom_fields', 'Mushroom Fields', { category: 'mushroom', temperature: 0.9, downfall: 1.0, grass: 0x55c93f, foliage: 0x2bbb0f, water: 0x8a8997 });
export const DAPPLED_FOREST = register('dappled_forest', 'Dappled Forest', { category: 'forest', temperature: 0.6, downfall: 0.6, grass: 0xdf6827, foliage: 0xe68e30, water: 0x375154, waterFog: 0x375154, sky: 0x7ca3ff, fog: 0xccd8e2 });
export const DEEP_DARK = register('deep_dark', 'Deep Dark', { category: 'cave', temperature: 0.8, downfall: 0.4, grass: 0x91bd59, foliage: 0x77ab2f });
export const DRIPSTONE_CAVES = register('dripstone_caves', 'Dripstone Caves', { category: 'cave', temperature: 0.8, downfall: 0.4, grass: 0x91bd59, foliage: 0x77ab2f });
export const LUSH_CAVES = register('lush_caves', 'Lush Caves', { category: 'cave', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d });
export const SULFUR_CAVES = register('sulfur_caves', 'Sulfur Caves', { category: 'cave', temperature: 0.8, downfall: 0.4, grass: 0xaba64f, foliage: 0x77ab2f, water: 0x34bf89, waterFog: 0x17543c, fog: 0x8cb831 });
export const ICE_CAVES = register('ice_caves', 'Ice Caves', { category: 'cave', temperature: 0.0, downfall: 0, grass: 0x80b497, foliage: 0x60a17b, water: 0x14559b, waterFog: 0x14559b, fog: 0x14559b, precipitation: 'snow' });
export const THE_VOID = register('the_void', 'The Void', { category: 'plains', temperature: 0.5, downfall: 0.5, grass: 0x8eb971, foliage: 0x71a74d, precipitation: 'none' });

export const BIOME_COUNT = BIOMES.length;
export const BIRCH_FOLIAGE = 0x80a755;
export const SPRUCE_FOLIAGE = 0x619961;

/** Old ids from earlier versions mapped to their current biome. */
export const BIOME_ALIASES: Record<string, string> = {
  'blockbound:mountains': 'blockbound:windswept_hills',
};

export function biomeById(id: number): BiomeDef {
  return BIOMES[id] ?? BIOMES[PLAINS];
}

export function biomeByName(name: string): BiomeDef | undefined {
  return byName.get(BIOME_ALIASES[name] ?? name);
}

/** Snow instead of rain at this height (vanilla: temperature drops 0.00125 per block above y=80). */
export function isColdAt(biome: BiomeDef, y: number): boolean {
  const t = biome.temperature - Math.max(0, y - 80) * 0.00125;
  return t < 0.15;
}
