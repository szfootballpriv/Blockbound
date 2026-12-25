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
  | { id: number; type: 'init'; seed: number; generator: number; explored?: string }
  | { id: number; type: 'generate'; dimension: string; cx: number; cz: number }
  /** What goes below y 0 under a chunk stored before Stage 8.6. */
  | { id: number; type: 'under'; dimension: string; cx: number; cz: number }
  | { id: number; type: 'haunts'; dimension: string; fx: number; fz: number }
  | { id: number; type: 'unpack'; packed: Uint8Array; hasSky: boolean }
  | { id: number; type: 'mesh'; input: MeshInput };

/** When the last job was done, and how long this worker then stood idle before the present one. */
let done = 0, idle = 0;
function answer(m: { id: number; ok: boolean; result?: unknown; error?: string }, transfer: ArrayBuffer[] = []): void {
  (self as DedicatedWorkerGlobalScope).postMessage({ ...m, idle }, transfer);
  done = performance.now();
}

let world: { seed: number; generator: number; explored?: string } | null = null;
/** By dimension, each made when it is first asked for. */
const generators = new Map<string, ChunkGenerator>();

function generatorOf(dimension: string): ChunkGenerator {
  if (!world) throw new Error('Worker not initialised');
  let g = generators.get(dimension);
  if (!g) generators.set(dimension, g = createGenerator(dimension, world.seed, world.generator, world.explored));
  return g;
}

function meshBuffers(m: MeshData | null): ArrayBuffer[] {
  return m ? [m.position.buffer, m.tex.buffer, m.tint.buffer, m.light.buffer, m.index.buffer] as ArrayBuffer[] : [];
}

function sendChunk(id: number, r: GeneratedChunk, hasSky: boolean): void {
  r.light = computeChunkLight(r.sections, hasSky);
  const transfer = r.sections.filter((s): s is Uint16Array => !!s).map((s) => s.buffer as ArrayBuffer);
  for (const l of r.light.light) if (l) transfer.push(l.buffer as ArrayBuffer);
  transfer.push(r.biomes.buffer as ArrayBuffer);
  if (r.fluidTicks) transfer.push(r.fluidTicks.buffer as ArrayBuffer);
  answer({ id, ok: true, result: r }, transfer);
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  idle = performance.now() - done;
  try {
    switch (msg.type) {
      case 'init':
        world = { seed: msg.seed, generator: msg.generator, explored: msg.explored };
        generators.clear();
        answer({ id: msg.id, ok: true });
        break;
      case 'generate': {
        sendChunk(msg.id, generatorOf(msg.dimension).generate(msg.cx, msg.cz), dimensionType(msg.dimension).hasSkyLight);
        break;
      }
      case 'under': {
        const r = generatorOf(msg.dimension).under?.(msg.cx, msg.cz) ?? null;
        answer({ id: msg.id, ok: true, result: r }, r ? r.sections.flatMap((s) => (s ? [s.buffer as ArrayBuffer] : [])) : []);
        break;
      }
      case 'haunts': answer({ id: msg.id, ok: true, result: generatorOf(msg.dimension).haunts?.(msg.fx, msg.fz) ?? [] }); break;
      case 'unpack': {
        const c = unpackChunk(inflateSync(msg.packed));
        sendChunk(msg.id, { cx: c.cx, cz: c.cz, sections: c.sections, biomes: c.biomes.slice() } as GeneratedChunk, msg.hasSky);
        break;
      }
      case 'mesh': {
        const r = meshSection(msg.input);
        answer({ id: msg.id, ok: true, result: r }, [...meshBuffers(r.opaque), ...meshBuffers(r.water)]);
        break;
      }
    }
  } catch (err) {
    answer({ id: msg.id, ok: false, error: String(err) });
  }
};
