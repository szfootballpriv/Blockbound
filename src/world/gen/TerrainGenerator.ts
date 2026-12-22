/**
 * Generator registry. Worlds store the generator version they were created
 * with (WorldMeta.generator): version 1 is the Stage 1 terrain, kept so that
 * old saves continue seamlessly; version 2 is the climate-driven generator.
 * Future dimensions (nether, end, flat, void) plug into DIMENSIONS.
 */
import type { ChunkGenerator } from './ChunkGenerator';
import { OverworldGenerator } from './OverworldGenerator';
import { ArenaGenerator } from './ArenaGenerator';
import { LegacyOverworldGenerator } from './legacy/OverworldV1';

export type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';
export { OverworldGenerator } from './OverworldGenerator';
export { LegacyOverworldGenerator } from './legacy/OverworldV1';

/** Generator version used for newly created worlds. */
export const CURRENT_GENERATOR = 2;

export interface DimensionType {
  id: string;
  hasSkyLight: boolean;
  createGenerator(seed: number, version: number): ChunkGenerator;
}

export const DIMENSIONS: Record<string, DimensionType> = {
  'blockbound:overworld': {
    id: 'blockbound:overworld',
    hasSkyLight: true,
    createGenerator: (seed, version) =>
      version === 1 ? new LegacyOverworldGenerator(seed) : new OverworldGenerator(seed),
  },
  'blockbound:arena': {
    id: 'blockbound:arena',
    hasSkyLight: true,
    createGenerator: (seed) => new ArenaGenerator(seed),
  },
};

export function createGenerator(dimension: string, seed: number, version = CURRENT_GENERATOR): ChunkGenerator {
  const d = DIMENSIONS[dimension];
  if (!d) throw new Error(`Unknown dimension ${dimension}`);
  return d.createGenerator(seed, version);
}
