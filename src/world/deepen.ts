import { Chunk } from './Chunk';
import { BEDROCK, DEEPSLATE } from './blocks';
import { CHUNK_SIZE, SECTION_ZERO } from './constants';
import type { PendingTick } from './ticks';
import type { GeneratedChunk } from './gen/ChunkGenerator';

/** Up to here an old world had its floor of bedrock. */
export const OLD_FLOOR = 4;

/**
 * Worlds from before Stage 8.6 end at y 0. Their depths come from the
 * generator (ChunkGenerator.under) and go under what is there: nothing above
 * the old floor is touched, and of that only the bedrock turns to deepslate,
 * as in vanilla's own upgrade of worlds to -64. The old land above, built on
 * or not, stays as it is.
 */
export function putUnder(sections: (Uint16Array | null)[], under: (Uint16Array | null)[]): void {
  for (let si = 0; si < SECTION_ZERO; si++) sections[si] = under[si];
  const floor = sections[SECTION_ZERO];
  if (floor) for (let i = 0; i < (OLD_FLOOR + 1) * CHUNK_SIZE * CHUNK_SIZE; i++) if (floor[i] === BEDROCK) floor[i] = DEEPSLATE;
}

/** The same for a chunk read from a save. Its light is worked out anew. */
export function deepen(c: Chunk, under: GeneratedChunk): Chunk {
  putUnder(c.sections, under.sections);
  const d = new Chunk(c.cx, c.cz, c.sections, c.biomes, undefined, c.hasSky);
  const ticks: PendingTick[] = [...(c.pendingTicks ?? [])];
  for (const p of under.fluidTicks ?? []) ticks.push({ x: c.cx * CHUNK_SIZE + (p & 15), y: p >> 8, z: c.cz * CHUNK_SIZE + ((p >> 4) & 15), delay: 1 + (Math.abs(p) % 7) });
  d.pendingTicks = ticks.length ? ticks : null;
  d.entities = c.entities;
  d.hasSavedEntities = c.hasSavedEntities;
  d.blockEntities = c.blockEntities;
  d.modified = c.modified;
  d.dirty = c.dirty;
  return d;
}
