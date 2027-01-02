import { AIR, BARRIER, BLOCKS } from '../blocks';
import { PLAINS } from '../biomes';
import { CHUNK_SIZE, COLUMN_AREA } from '../constants';
import type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';
import { ProtoChunk } from './proto';

/** Every state of every block there is, side by side over a floor of barriers (vanilla DebugLevelSource). Nothing in such a world ever changes. */
const ALL = BLOCKS.filter((b) => b.id !== AIR).map((b) => b.id), ACROSS = Math.ceil(Math.sqrt(ALL.length));
export const debugBlock = (x: number, z: number): number => (x > 0 && z > 0 && x % 2 && z % 2 && (x >> 1) < ACROSS ? ALL[(x >> 1) + (z >> 1) * ACROSS] ?? AIR : AIR);

export class DebugGenerator implements ChunkGenerator {
  readonly id = 'blockbound:overworld';
  readonly version = 7;
  constructor(readonly seed: number) {}
  generate(cx: number, cz: number): GeneratedChunk {
    const c = new ProtoChunk(cx, cz);
    for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) { c.set(x, 60, z, BARRIER); const id = debugBlock(cx * 16 + x, cz * 16 + z); if (id !== AIR) c.set(x, 70, z, id); }
    return { cx, cz, sections: c.sections, biomes: new Uint8Array(COLUMN_AREA).fill(PLAINS) };
  }
  findSpawnColumn(): { x: number; z: number } { return { x: 1, z: 1 }; }
}
