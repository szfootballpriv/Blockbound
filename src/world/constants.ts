/**
 * Global world dimensions. Everything that needs to know the shape of the
 * world imports from here. Until Stage 8.6 it began at y 0; what was saved then
 * is still read (save/chunkCodec.ts) and gets its depths when it is opened
 * (world/deepen.ts).
 */
/** In so many chunks round a player the game goes on, as in vanilla's simulation distance. */
export const SIM_DISTANCE = 8;
export const CHUNK_SIZE = 16; // blocks along X and Z in a chunk column
export const SECTION_SIZE = 16; // blocks along Y in a chunk section (cube)
/** Every column is stored from MIN_Y up to MAX_Y (not included). Which part of it a dimension uses is its own affair (DimensionType.minY, maxY). */
export const MIN_Y = -64;
export const MAX_Y = 320;
/** Up to here worlds make land (Java's own ends there too); since Stage 12 one may build higher. The makers of older worlds count on it. */
export const LAND_TOP = 256;
export const WORLD_HEIGHT = MAX_Y - MIN_Y;
export const SECTIONS_PER_CHUNK = WORLD_HEIGHT / SECTION_SIZE;
/** The section at y 0 is this far up the list of a chunk's sections: `sections[(y >> 4) + SECTION_ZERO]`. */
export const SECTION_ZERO = -MIN_Y / SECTION_SIZE;
/** The lowest y of the `si`th section of a chunk. */
export const sectionBottom = (si: number): number => (si - SECTION_ZERO) * SECTION_SIZE;
/** What World.getHeight says of a column that is not loaded: far below everything. */
export const NO_HEIGHT = -1024;
export const SECTION_VOLUME = CHUNK_SIZE * CHUNK_SIZE * SECTION_SIZE;
export const COLUMN_AREA = CHUNK_SIZE * CHUNK_SIZE;
/** Highest y that ocean water fills to (inclusive). */
export const SEA_LEVEL = 62;
export const MAX_LIGHT = 15;

/**
 * Added to the generator version a world is saved with when its Overworld is
 * superflat (vanilla's "Classic Flat"): everything that makes chunks is told
 * the one number, here and on the servers. All it can say: gen/variants.ts.
 */
export const FLAT = 100;
export const isFlat = (generator: number | undefined): boolean => Math.floor((generator ?? 1) / FLAT) % 10 === 1;
/** The lowest layer of such a world. Those from before Stage 8.6 (generator version 4) stand at y 0. */
export const flatBase = (generator: number): number => (generator % FLAT >= 4 ? MIN_Y : 0);
/** The topmost layer, its grass, counted from the lowest: bedrock, dirt, dirt, grass. */
export const FLAT_TOP = 3;
/** Where the sea would be: in a flat world at its very bottom, so that what looks for land above the sea finds it (vanilla FlatLevelSource.getSeaLevel). */
export const seaLevelOf = (generator: number | undefined): number => (isFlat(generator) ? flatBase(generator!) + 1 : SEA_LEVEL);

/** Index of a block inside a section: x fastest, then z, then y. */
export function sectionIndex(x: number, y: number, z: number): number {
  return (y << 8) | (z << 4) | x;
}

/** Index of a column inside a chunk (heightmaps, biome maps). */
export function columnIndex(x: number, z: number): number {
  return (z << 4) | x;
}

/** Numeric key for a chunk column, safe for |cx|,|cz| < 2^21. */
export function chunkKey(cx: number, cz: number): number {
  return (cx + 0x200000) * 0x400000 + (cz + 0x200000);
}

export function keyToChunk(key: number): [number, number] {
  const cz = (key % 0x400000) - 0x200000;
  const cx = Math.floor(key / 0x400000) - 0x200000;
  return [cx, cz];
}

export function blockToChunk(v: number): number {
  return Math.floor(v / CHUNK_SIZE);
}

export function mod16(v: number): number {
  return ((v % 16) + 16) % 16;
}
