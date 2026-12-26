import { ARENAS, arenaBiome, arenaBlock, topOf } from '../../pvp/arena';
import { AIR } from '../blocks';
import { CHUNK_SIZE, COLUMN_AREA, SECTIONS_PER_CHUNK, SECTION_VOLUME, SECTION_ZERO, sectionIndex } from '../constants';
import type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';

/** The world of the PvP mode. The seed picks the arena. */
export class ArenaGenerator implements ChunkGenerator {
  readonly id = 'blockbound:arena';
  readonly version = 1;
  constructor(readonly seed: number) {}

  generate(cx: number, cz: number): GeneratedChunk {
    const id = ARENAS[((this.seed % ARENAS.length) + ARENAS.length) % ARENAS.length];
    const sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
    for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) for (let y = 0, top = topOf(cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z); y < top; y++) {
      const b = arenaBlock(id, cx * CHUNK_SIZE + x, y, cz * CHUNK_SIZE + z);
      if (b !== AIR) (sections[(y >> 4) + SECTION_ZERO] ??= new Uint16Array(SECTION_VOLUME))[sectionIndex(x, y & 15, z)] = b;
    }
    return { cx, cz, sections, biomes: new Uint8Array(COLUMN_AREA).fill(arenaBiome(id)) };
  }

  findSpawnColumn(): { x: number; z: number } { return { x: 0, z: 12 }; }
}
