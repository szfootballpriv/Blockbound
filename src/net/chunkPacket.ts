import type { Chunk } from '../world/Chunk';
import { decodeChunk, encodeChunk, CHUNK_FORMAT_VERSION, type EncodedChunk } from '../save/chunkCodec';

/** A chunk frame begins with FRAME_CHUNK and where the chunk is ([i32 cx][i32 cz]), so that nobody needs to unpack it to know. */
export const CHUNK_HEAD = 9;

/**
 * A chunk as bytes, to be compressed by whoever sends or stores it: the save
 * format's palette and runs behind a short JSON head.
 * [u32 length of the head][head][runs][biomes]
 *
 * `whole` adds what only the server may know (what lies in chests, creatures,
 * ticks still to come), for its own storage. What goes to players never has it.
 */
export function packEncoded(e: EncodedChunk, whole = false): Uint8Array {
  const rest = whole ? [e.ticks ? [...e.ticks] : 0, e.entities ?? 0, e.blockEntities ?? 0, e.v] : [];
  const head = new TextEncoder().encode(JSON.stringify([e.cx, e.cz, e.sectionCount, e.palette, e.biomePalette, e.runs.length, ...rest]));
  const at = 4 + head.length + (head.length & 1), out = new Uint8Array(at + e.runs.byteLength + e.biomes.length);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  out.set(new Uint8Array(e.runs.buffer, e.runs.byteOffset, e.runs.byteLength), at);
  out.set(e.biomes, at + e.runs.byteLength);
  return out;
}

export function unpackEncoded(b: Uint8Array): EncodedChunk {
  const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0, true);
  const [cx, cz, sectionCount, palette, biomePalette, runs, ticks, entities, blockEntities, v] = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as
    [number, number, number, string[], string[], number, (number[] | 0)?, (EncodedChunk['entities'] | 0)?, (EncodedChunk['blockEntities'] | 0)?, number?];
  // Its own buffer, so that the 16-bit view lines up. (Not b.slice(): of Node's Buffer that is no copy.)
  const body = Uint8Array.from(b.subarray(4 + n + (n & 1)));
  const e: EncodedChunk = { v: v ?? CHUNK_FORMAT_VERSION, cx, cz, sectionCount, palette, biomePalette, runs: new Uint16Array(body.buffer, 0, runs), biomes: body.subarray(runs * 2) };
  if (ticks) e.ticks = Int32Array.from(ticks);
  if (entities) e.entities = entities;
  if (blockEntities) e.blockEntities = blockEntities;
  return e;
}

export const packChunk = (c: Chunk): Uint8Array => packEncoded(encodeChunk(c));
export const unpackChunk = (b: Uint8Array): Chunk => decodeChunk(unpackEncoded(b));
