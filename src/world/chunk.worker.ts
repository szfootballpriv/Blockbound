/// <reference lib="webworker" />
import { createGenerator, type ChunkGenerator, type GeneratedChunk } from './gen/TerrainGenerator';
import { meshSection, type MeshData, type MeshInput } from '../engine/mesher';
import { computeChunkLight } from './light';

/**
 * Background worker: terrain generation and section meshing. Results are
 * posted back with their ArrayBuffers transferred (zero-copy).
 */
export type WorkerRequest =
  | { id: number; type: 'init'; dimension: string; seed: number; generator: number }
  | { id: number; type: 'generate'; cx: number; cz: number }
  | { id: number; type: 'mesh'; input: MeshInput };

let generator: ChunkGenerator | null = null;

function meshBuffers(m: MeshData | null): ArrayBuffer[] {
  return m ? [m.position.buffer, m.tex.buffer, m.tint.buffer, m.light.buffer, m.index.buffer] as ArrayBuffer[] : [];
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  try {
    switch (msg.type) {
      case 'init':
        generator = createGenerator(msg.dimension, msg.seed, msg.generator);
        (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true });
        break;
      case 'generate': {
        if (!generator) throw new Error('Worker not initialised');
        const r: GeneratedChunk = generator.generate(msg.cx, msg.cz);
        r.light = computeChunkLight(r.sections);
        const transfer = r.sections.filter((s): s is Uint16Array => !!s).map((s) => s.buffer as ArrayBuffer);
        for (const l of r.light.light) if (l) transfer.push(l.buffer as ArrayBuffer);
        transfer.push(r.biomes.buffer as ArrayBuffer);
        if (r.fluidTicks) transfer.push(r.fluidTicks.buffer as ArrayBuffer);
        (self as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, result: r }, transfer);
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
