/**
 * Generator registry. Worlds store the generator version they were created
 * with (WorldMeta.generator): version 1 is the Stage 1 terrain, kept so that
 * old saves continue seamlessly; version 2 is the climate-driven generator;
 * version 3 adds ruined portals to it and to the Nether, and magma to flooded
 * caves (worlds from before keep their land, as chunks nobody changed are made
 * anew from the seed each time).
 * version 4 has the caves, deepslate and ores of a world that begins at y -64.
 * Overworlds of the versions before keep all they have above y 0 and get such
 * depths below it (ChunkGenerator.under).
 * version 5 has structures: villages, temples, dungeons and all the rest. Worlds
 * of versions 2 to 4 get them as well, but only where nobody has been before
 * (`explored`, WorldMeta.explored): that land is theirs as it was.
 * Worlds of other kinds (superflat, large biomes, amplified, a single biome) are more
 * than the version their other dimensions are of: see variants.ts.
 * What each dimension's terrain is made by; its other rules are in
 * world/dimensions.ts.
 */
import type { ChunkGenerator } from './ChunkGenerator';
import { OverworldGenerator } from './OverworldGenerator';
import { ArenaGenerator } from './ArenaGenerator';
import { LegacyOverworldGenerator } from './legacy/OverworldV1';
import { NetherGenerator } from './NetherGenerator';
import { EndGenerator } from './EndGenerator';
import { FlatGenerator } from './FlatGenerator';
import { DebugGenerator } from './DebugGenerator';
import { flatPlan, landKind, variantOf } from './variants';
import { ARENA, END, MCC, NETHER, OVERWORLD } from '../dimensions';
import { MccGenerator } from '../../mcc/world';

export type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';
export { OverworldGenerator } from './OverworldGenerator';
export { LegacyOverworldGenerator } from './legacy/OverworldV1';

/** Generator version used for newly created worlds. */
export const CURRENT_GENERATOR = 7;

const GENERATORS: Record<string, (seed: number, version: number, explored?: string) => ChunkGenerator> = {
  [OVERWORLD.id]: (seed, number, explored) => {
    const v = variantOf(number), flat = flatPlan(v, explored);
    if (v.kind === 'flat' && !flat) return new FlatGenerator(seed, number);
    if (v.kind === 'debug') return new DebugGenerator(seed);
    return v.version === 1 ? new LegacyOverworldGenerator(seed) : new OverworldGenerator(seed, v.version, explored, { ...landKind(v), bare: v.bare, flat });
  },
  [NETHER.id]: (seed, number) => { const v = variantOf(number); return new NetherGenerator(seed, v.version, v.bare); },
  [END.id]: (seed, number) => new EndGenerator(seed, undefined, variantOf(number).bare),
  [ARENA.id]: (seed) => new ArenaGenerator(seed),
  [MCC.id]: (seed) => new MccGenerator(seed),
};

export function createGenerator(dimension: string, seed: number, version = CURRENT_GENERATOR, explored?: string): ChunkGenerator {
  const make = GENERATORS[dimension];
  if (!make) throw new Error(`Unknown dimension ${dimension}`);
  return make(seed, version, explored);
}
