import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { CHUNK_HEAD, packEncoded, unpackEncoded } from '../src/net/chunkPacket';
import { FRAME_CHUNK } from '../src/net/wire';
import { decodeChunk, encodeChunk, type EncodedChunk } from '../src/save/chunkCodec';
import { Chunk } from '../src/world/Chunk';
import { createGenerator, type ChunkGenerator, type GeneratedChunk } from '../src/world/gen/TerrainGenerator';
import type { HauntPlace } from '../src/world/gen/structures/haunts';
import { deepen } from '../src/world/deepen';
import { dimensionType } from '../src/world/dimensions';
import { computeChunkLight, type ChunkLight } from '../src/world/light';

/**
 * The heavy work on chunks: making terrain, light, and packing. It runs in
 * worker threads (chunkWorker.ts) so that the game's ticks never wait for it.
 */
export interface Terrain { dimension: string; seed: number; generator: number; explored?: string }
export type ChunkTask =
  | { op: 'generate'; terrain: Terrain; cx: number; cz: number }
  | { op: 'load'; terrain: Terrain; blob: Uint8Array }
  /** The structures of a field that have a say in who comes there by itself. */
  | { op: 'haunts'; terrain: Terrain; fx: number; fz: number }
  /** Where a new world begins. */
  | { op: 'spawn'; terrain: Terrain }
  /** Ready to send, or to store (`whole`). */
  | { op: 'pack'; chunks: EncodedChunk[]; whole: boolean };

export interface ReadyChunk {
  cx: number; cz: number;
  sections: (Uint16Array | null)[]; biomes: Uint8Array; light: ChunkLight;
  fluidTicks?: Uint32Array | Int32Array | Uint16Array;
  left?: GeneratedChunk['left'];
  /** From storage: what else was in it. */
  extra?: Pick<Chunk, 'pendingTicks' | 'entities' | 'blockEntities' | 'hasSavedEntities'>;
  packet: Uint8Array;
  /** It was stored without its depths, and has them now: worth storing, so that they are made only this once. */
  deepened?: boolean;
}

/** A frame for players: they get it as it is, whoever they are. */
function frame(e: EncodedChunk): Uint8Array {
  // Half the work of level 6, and 4% more to send.
  const z = deflateRawSync(packEncoded(e), { level: 4 }), out = new Uint8Array(CHUNK_HEAD + z.length), head = new DataView(out.buffer);
  out[0] = FRAME_CHUNK;
  head.setInt32(1, e.cx, true);
  head.setInt32(5, e.cz, true);
  out.set(z, CHUNK_HEAD);
  return out;
}

const generators = new Map<string, ChunkGenerator>();
function generatorOf(t: Terrain): ChunkGenerator {
  const k = `${t.dimension}|${t.seed}|${t.generator}|${t.explored ?? ''}`;
  let g = generators.get(k);
  if (!g) {
    if (generators.size >= 4) generators.delete(generators.keys().next().value!);
    generators.set(k, g = createGenerator(t.dimension, t.seed, t.generator, t.explored));
  }
  return g;
}

export function runTask(t: ChunkTask): ReadyChunk | Uint8Array[] | HauntPlace[] | { x: number; z: number } {
  switch (t.op) {
    case 'generate': {
      const g: GeneratedChunk = generatorOf(t.terrain).generate(t.cx, t.cz), sky = dimensionType(t.terrain.dimension).hasSkyLight, light = computeChunkLight(g.sections, sky);
      const packet = frame(encodeChunk(new Chunk(t.cx, t.cz, g.sections, g.biomes, light, sky)));
      return { cx: t.cx, cz: t.cz, sections: g.sections, biomes: g.biomes, light, fluidTicks: g.fluidTicks, left: g.left, packet };
    }
    case 'load': {
      let deepened = false;
      let e = unpackEncoded(inflateRawSync(t.blob)), c = decodeChunk(e, dimensionType(t.terrain.dimension).hasSkyLight);
      if (c.shallow) {
        // From before Stage 8.6: its depths go under it, and players get it whole.
        const under = generatorOf(t.terrain).under?.(e.cx, e.cz);
        if (under) { c = deepen(c, under); deepened = true; }
        e = encodeChunk(c);
        delete e.entities; delete e.blockEntities; delete e.ticks;
      }
      return {
        cx: e.cx, cz: e.cz, sections: c.sections, biomes: c.biomes, light: { light: c.light, fill: c.lightFill },
        extra: { pendingTicks: c.pendingTicks, entities: c.entities, blockEntities: c.blockEntities, hasSavedEntities: c.hasSavedEntities }, packet: frame(e), deepened,
      };
    }
    case 'haunts': return generatorOf(t.terrain).haunts?.(t.fx, t.fz) ?? [];
    case 'spawn': return generatorOf(t.terrain).findSpawnColumn();
    case 'pack': return t.chunks.map((e) => (t.whole ? deflateRawSync(packEncoded(e, true), { level: 6 }) : frame(e)));
  }
}
