import { World } from '../../src/world/World';
import { Chunk } from '../../src/world/Chunk';
import * as B from '../../src/world/blocks';
import type { EncodedChunk } from '../../src/save/chunkCodec';
import { SECTIONS_PER_CHUNK, SECTION_VOLUME, SECTION_ZERO } from '../../src/world/constants';
import type { DimensionType } from '../../src/world/dimensions';
import { OverworldGenerator } from '../../src/world/gen/TerrainGenerator';

/** A world of flat chunks: bedrock at 0, stone 1..groundY-2, dirt, grass at groundY-1. */
export function flatWorld(radius = 2, groundY = 64, dimension?: DimensionType, /** Water over all of it, up to (not into) this height. */ waterY = 0): World {
  const w = new World(dimension);
  // (The same column everywhere, so whole layers at a time: tests make hundreds of these.)
  const layers = () => {
    const sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
    for (let y = 0; y < groundY; y++) {
      const si = (y >> 4) + SECTION_ZERO, s = sections[si] ??= new Uint16Array(SECTION_VOLUME), o = (y & 15) << 8;
      s.fill(y === 0 ? B.BEDROCK : y < groundY - 2 ? B.STONE : y < groundY - 1 ? B.DIRT : B.GRASS_BLOCK, o, o + 256);
    }
    for (let y = groundY; y < waterY; y++) (sections[(y >> 4) + SECTION_ZERO] ??= new Uint16Array(SECTION_VOLUME)).fill(B.WATER, (y & 15) << 8, ((y & 15) << 8) + 256);
    return sections;
  };
  for (let cz = -radius; cz <= radius; cz++) for (let cx = -radius; cx <= radius; cx++) w.addChunk(new Chunk(cx, cz, layers()));
  return w;
}

export function generatedWorld(seed: number, radius = 1, version?: number): World {
  const g = new OverworldGenerator(seed, version);
  const w = new World();
  for (let cz = -radius; cz <= radius; cz++) for (let cx = -radius; cx <= radius; cx++) {
    const r = g.generate(cx, cz);
    w.addChunk(new Chunk(cx, cz, r.sections, r.biomes));
  }
  return w;
}

/** Sections up to y 256, where the world ended before Stage 12. */
const OLD_SECTIONS = 20;

/** FNV-1a hash over all section data of a generated chunk. */
export function hashSections(sections: (Uint16Array | null)[]): number {
  // Worlds could be built up to y 256 until Stage 12; the sections above count only where something is in them, so that fingerprints from before still tell.
  if (sections.length === SECTIONS_PER_CHUNK && sections.slice(OLD_SECTIONS).every((s) => !s)) sections = sections.slice(0, OLD_SECTIONS);
  let h = 0x811c9dc5;
  for (let si = 0; si < sections.length; si++) {
    const s = sections[si];
    h = Math.imul(h ^ (s ? 1 : 0), 16777619);
    if (!s) continue;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s[i], 16777619);
  }
  return h >>> 0;
}

/** The chunk as a save from before Stage 8.6 holds it: format `v`, its first section at y 0. */
export function shallowSave(e: EncodedChunk, v: 1 | 2 | 3 = 3): EncodedChunk {
  let skip = SECTION_ZERO * SECTION_VOLUME;
  const runs: number[] = [];
  for (let i = 0; i < e.runs.length; i += 2) {
    const n = Math.min(skip, e.runs[i + 1]);
    skip -= n;
    if (e.runs[i + 1] > n) runs.push(e.runs[i], e.runs[i + 1] - n);
  }
  return { ...e, v, runs: Uint16Array.from(runs), sectionCount: e.sectionCount - SECTION_ZERO, ...(v === 1 ? { ticks: undefined } : {}) };
}

/** The land of an older world from y 0 up, with its floor as it was: of all that, only the bedrock at 0 to 4 has since become deepslate. */
export function oldLand(sections: (Uint16Array | null)[]): (Uint16Array | null)[] {
  if (sections.slice(OLD_SECTIONS).some((s) => s)) throw new Error('an old world has land above y 256');
  const up = sections.slice(SECTION_ZERO, OLD_SECTIONS), floor = up[0] = up[0]!.slice();
  for (let i = 0; i < 5 << 8; i++) if (floor[i] === B.DEEPSLATE) floor[i] = B.BEDROCK;
  return up;
}
