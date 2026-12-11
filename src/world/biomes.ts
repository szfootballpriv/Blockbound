/**
 * Biome registry. Biomes drive surface materials, vegetation and tint colours.
 * Climate-based selection lives in the terrain generator; this file only holds
 * data so it can be shared with the mesher (tint colours) and future systems
 * (weather, mob spawning, music).
 */
export interface BiomeDef {
  id: number;
  name: string;
  displayName: string;
  grassColor: number; // 0xRRGGBB
  foliageColor: number;
}

export const BIOMES: BiomeDef[] = [];
function register(name: string, displayName: string, grassColor: number, foliageColor: number): number {
  const id = BIOMES.length;
  BIOMES.push({ id, name, displayName, grassColor, foliageColor });
  return id;
}

export const OCEAN = register('blockbound:ocean', 'Ocean', 0x8eb971, 0x71a74d);
export const DEEP_OCEAN = register('blockbound:deep_ocean', 'Deep Ocean', 0x8eb971, 0x71a74d);
export const BEACH = register('blockbound:beach', 'Beach', 0x91bd59, 0x77ab2f);
export const PLAINS = register('blockbound:plains', 'Plains', 0x91bd59, 0x77ab2f);
export const FOREST = register('blockbound:forest', 'Forest', 0x79c05a, 0x59ae30);
export const BIRCH_FOREST = register('blockbound:birch_forest', 'Birch Forest', 0x88bb67, 0x6ba941);
export const TAIGA = register('blockbound:taiga', 'Taiga', 0x86b783, 0x68a464);
export const DESERT = register('blockbound:desert', 'Desert', 0xbfb755, 0xaea42a);
export const MOUNTAINS = register('blockbound:mountains', 'Windswept Peaks', 0x8ab689, 0x6da36b);

export const BIRCH_FOLIAGE = 0x80a755;
export const SPRUCE_FOLIAGE = 0x619961;

export function biomeById(id: number): BiomeDef {
  return BIOMES[id] ?? BIOMES[PLAINS];
}
