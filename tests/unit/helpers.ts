import { World } from '../../src/world/World';
import { Chunk } from '../../src/world/Chunk';
import * as B from '../../src/world/blocks';
import type { DimensionType } from '../../src/world/dimensions';
import { OverworldGenerator } from '../../src/world/gen/TerrainGenerator';

/** A world of flat chunks: bedrock at 0, stone 1..groundY-2, dirt, grass at groundY-1. */
export function flatWorld(radius = 2, groundY = 64, dimension?: DimensionType): World {
  const w = new World(dimension);
  for (let cz = -radius; cz <= radius; cz++) for (let cx = -radius; cx <= radius; cx++) {
    const c = new Chunk(cx, cz);
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      c.set(x, 0, z, B.BEDROCK);
      for (let y = 1; y < groundY - 2; y++) c.set(x, y, z, B.STONE);
      c.set(x, groundY - 2, z, B.DIRT);
      c.set(x, groundY - 1, z, B.GRASS_BLOCK);
    }
    c.relight();
    w.addChunk(c);
  }
  return w;
}

export function generatedWorld(seed: number, radius = 1): World {
  const g = new OverworldGenerator(seed);
  const w = new World();
  for (let cz = -radius; cz <= radius; cz++) for (let cx = -radius; cx <= radius; cx++) {
    const r = g.generate(cx, cz);
    w.addChunk(new Chunk(cx, cz, r.sections, r.biomes));
  }
  return w;
}

/** FNV-1a hash over all section data of a generated chunk. */
export function hashSections(sections: (Uint16Array | null)[]): number {
  let h = 0x811c9dc5;
  for (let si = 0; si < sections.length; si++) {
    const s = sections[si];
    h = Math.imul(h ^ (s ? 1 : 0), 16777619);
    if (!s) continue;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s[i], 16777619);
  }
  return h >>> 0;
}
