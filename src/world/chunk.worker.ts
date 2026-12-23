/// <reference lib="webworker" />
import { createGenerator, type ChunkGenerator, type GeneratedChunk } from './gen/TerrainGenerator';
import { meshSection, type MeshData, type MeshInput } from '../engine/mesher';
import { computeChunkLight } from './light';
import { dimensionType } from './dimensions';
import { inflateSync } from 'fflate';
import { unpackChunk } from '../net/chunkPacket';

/**
 * Background worker: terrain generation and section meshing. Results are
 * posted back with their ArrayBuffers transferred (zero-copy).
 */
export type WorkerRequest =
  | { id: number; type: 'init'; seed: number; generator: number }
  | { id: number; type: 'generate'; dimension: string; cx: number; cz: number }
  | { id: number; type: 'unpack'; packed: Uint8Array; hasSky: boolean }
  | { id: number; type: 'mesh'; input: MeshInput };

let world: { seed: number; generator: number } | null = null;
/** By dimension, each made when it is first asked for. */
const generators = new Map<string, ChunkGenerator>();

function meshBuffers(m: MeshData | null): ArrayBuffer[] {
  return m ? [m.position.buffer, m.tex.buffer, m.tint.buffer, m.light.buffer, m.index.buffer] as ArrayBuffer[] : [];
}

function sendChunk(id: number, r: GeneratedChunk, hasSky: boolean): void {
  r.light = computeChunkLight(r.sections, hasSky);
  const transfer = r.sections.filter((s): s is Uint16Array => !!s).map((s) => s.buffer as ArrayBuffer);
  for (const l of r.light.light) if (l) transfer.push(l.buffer as ArrayBuffer);
  transfer.push(r.biomes.buffer as ArrayBuffer);
  if (r.fluidTicks) transfer.push(r.fluidTicks.buffer as ArrayBuffer);
  (self as DedicatedWorkerGlobalScope).postMessage({ id, ok: true, result: r }, transfer);
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  try {
    switch (msg.type) {
      case 'init':
        world = { seed: msg.seed, generator: msg.generator };
        generators.clear();
        (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true });
        break;
      case 'generate': {
        if (!world) throw new Error('Worker not initialised');
        let g = generators.get(msg.dimension);
        if (!g) generators.set(msg.dimension, g = createGenerator(msg.dimension, world.seed, world.generator));
        sendChunk(msg.id, g.generate(msg.cx, msg.cz), dimensionType(msg.dimension).hasSkyLight);
        break;
      }
      case 'unpack': {
        const c = unpackChunk(inflateSync(msg.packed));
        sendChunk(msg.id, { cx: c.cx, cz: c.cz, sections: c.sections, biomes: c.biomes.slice() } as GeneratedChunk, msg.hasSky);
        break;
      }
      case 'mesh': {
        const r = meshSection(msg.input);
        (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, result: r }, [...meshBuffers(r.opaque), ...meshBuffers(r.water)]);
        break;
      }
    }
  } catch (err) {
    (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: false, error: String(err) });
  }
};
