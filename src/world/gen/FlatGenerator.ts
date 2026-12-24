import { BEDROCK, DIRT, GRASS_BLOCK } from '../blocks';
import { PLAINS } from '../biomes';
import { CHUNK_SIZE, COLUMN_AREA, FLAT_TOP, SECTIONS_PER_CHUNK, SECTION_VOLUME, SECTION_ZERO, flatBase, sectionIndex } from '../constants';
import type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';

const LAYERS = [BEDROCK, DIRT, DIRT, GRASS_BLOCK];

/** A superflat Overworld: four layers, plains everywhere, and nothing on it. */
export class FlatGenerator implements ChunkGenerator {
  readonly id = 'blockbound:overworld';
  private readonly base: number;
  constructor(readonly seed: number, readonly version: number) { this.base = flatBase(version); }

  generate(cx: number, cz: number): GeneratedChunk {
    const sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null), s = sections[(this.base >> 4) + SECTION_ZERO] = new Uint16Array(SECTION_VOLUME);
    for (let y = 0; y <= FLAT_TOP; y++) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) s[sectionIndex(x, y, z)] = LAYERS[y];
    return { cx, cz, sections, biomes: new Uint8Array(COLUMN_AREA).fill(PLAINS) };
  }

  findSpawnColumn(): { x: number; z: number } { return { x: 0, z: 0 }; }
}
