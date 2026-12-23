import { AIR, BEDROCK, SOUL_SAND } from '../blocks';
import { CHUNK_SIZE, COLUMN_AREA, SECTIONS_PER_CHUNK, SECTION_VOLUME, sectionIndex } from '../constants';
import type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';

/** Stand-in until the terrain package. */
export class NetherGenerator implements ChunkGenerator {
  readonly id = 'blockbound:the_nether';
  readonly version = 1;
  constructor(readonly seed: number) {}
  generate(cx: number, cz: number): GeneratedChunk {
    const sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
    for (let y = 0; y < 128; y++) {
      const b = y === 0 || y === 127 ? BEDROCK : y < 40 || y > 100 ? SOUL_SAND : AIR;
      if (b !== AIR) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) (sections[y >> 4] ??= new Uint16Array(SECTION_VOLUME))[sectionIndex(x, y & 15, z)] = b;
    }
    return { cx, cz, sections, biomes: new Uint8Array(COLUMN_AREA) };
  }
  findSpawnColumn(): { x: number; z: number } { return { x: 0, z: 0 }; }
}
