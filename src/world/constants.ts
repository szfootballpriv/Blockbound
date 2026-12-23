/**
 * Global world dimensions. Everything that needs to know the shape of the
 * world imports from here so a future change (e.g. extending to -64..320 like
 * modern Java Edition) is a single edit plus a save-format version bump.
 */
export const CHUNK_SIZE = 16; // blocks along X and Z in a chunk column
export const SECTION_SIZE = 16; // blocks along Y in a chunk section (cube)
export const WORLD_HEIGHT = 256; // y in [0, WORLD_HEIGHT)
export const SECTIONS_PER_CHUNK = WORLD_HEIGHT / SECTION_SIZE;
export const SECTION_VOLUME = CHUNK_SIZE * CHUNK_SIZE * SECTION_SIZE;
export const COLUMN_AREA = CHUNK_SIZE * CHUNK_SIZE;
/** Highest y that ocean water fills to (inclusive). */
export const SEA_LEVEL = 62;
export const MAX_LIGHT = 15;

/**
 * Added to the generator version a world is saved with when its Overworld is
 * superflat (vanilla's "Classic Flat"): everything that makes chunks is told
 * the one number, here and on the servers.
 */
export const FLAT = 100;
export const isFlat = (generator: number | undefined): boolean => (generator ?? 1) >= FLAT;
/** The topmost layer of such a world, its grass: bedrock, dirt, dirt, grass. */
export const FLAT_TOP = 3;
/** Where the sea would be: in a flat world at its very bottom, so that what looks for land above the sea finds it (vanilla FlatLevelSource.getSeaLevel). */
export const seaLevelOf = (generator: number | undefined): number => (isFlat(generator) ? 1 : SEA_LEVEL);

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
