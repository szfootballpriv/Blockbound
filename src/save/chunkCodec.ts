import { Chunk } from '../world/Chunk';
import { BLOCKS, blockByName, AIR } from '../world/blocks';
import { BIOMES, PLAINS, biomeByName } from '../world/biomes';
import { COLUMN_AREA, SECTIONS_PER_CHUNK, SECTION_VOLUME, SECTION_ZERO } from '../world/constants';
import { packTick, unpackTick } from '../world/ticks';

/**
 * Chunk serialisation format.
 *
 * Blocks are stored per column as a palette of string ids plus run-length
 * encoded palette indices over the sections up to the highest non-empty one.
 * String palettes keep saves valid when numeric runtime ids change between
 * versions. Terrain compresses extremely well (typically a few KB per chunk).
 *
 * Version 2 adds pending scheduled ticks (flowing fluids) as pairs of
 * (packed local position (y << 8) | (z << 4) | x, ticks left). Version 1
 * chunks (Stage 1) are still read. Light is not stored: it is recomputed.
 *
 * Version 3 (Stage 3) adds the chunk's entities (dropped items) and block
 * entities (furnaces) as JSON-safe objects. Versions 1 and 2 are still read.
 *
 * Version 4 (Stage 8.6) begins at y -64, where the others begin at y 0. Those
 * are read as `shallow` chunks, which get what lies under them from the
 * generator (world/deepen.ts).
 */
export const CHUNK_FORMAT_VERSION = 4;
const READABLE = [1, 2, 3, CHUNK_FORMAT_VERSION];

export interface EncodedChunk {
  v: number;
  cx: number;
  cz: number;
  palette: string[];
  /** pairs of (paletteIndex, runLength) */
  runs: Uint16Array;
  sectionCount: number;
  biomePalette: string[];
  biomes: Uint8Array;
  /** v2: pending ticks as (packed position, delay) pairs. */
  ticks?: Int32Array;
  /** v3: entities and block entities (see server/entities.ts, server/blockEntities.ts). */
  entities?: Chunk['entities'];
  blockEntities?: Chunk['blockEntities'];
}

/** `land`: the same chunk encoded before, when no block of it has changed since. */
export function encodeChunk(chunk: Chunk, land?: EncodedChunk): EncodedChunk {
  return withLife(chunk, land ? { v: land.v, cx: land.cx, cz: land.cz, palette: land.palette, runs: land.runs, sectionCount: land.sectionCount, biomePalette: land.biomePalette, biomes: land.biomes } : encodeLand(chunk));
}

function encodeLand(chunk: Chunk): EncodedChunk {
  const sectionCount = chunk.topSection() + 1;
  const paletteMap = new Map<number, number>();
  const palette: string[] = [];
  const pal = (id: number) => {
    let p = paletteMap.get(id);
    if (p === undefined) {
      p = palette.length;
      paletteMap.set(id, p);
      palette.push(BLOCKS[id]?.name ?? 'blockbound:air');
    }
    return p;
  };
  const runs: number[] = [];
  // Runs of one block, the longest 65,535. Every 30 seconds all land that changed goes through here at once: kept to the bare minimum.
  let cur = -1, len = 0;
  const run = () => {
    if (cur < 0) return;
    const p = pal(cur);
    for (; len > 0xffff; len -= 0xffff) runs.push(p, 0xffff);
    if (len > 0) runs.push(p, len);
  };
  for (let si = 0; si < sectionCount; si++) {
    const s = chunk.sections[si];
    if (!s) {
      if (cur !== AIR) { run(); cur = AIR; len = 0; }
      len += SECTION_VOLUME;
      continue;
    }
    for (let i = 0; i < SECTION_VOLUME; i++) {
      const id = s[i];
      if (id === cur) len++;
      else { run(); cur = id; len = 1; }
    }
  }
  run();

  const biomePalette: string[] = [];
  const biomeMap = new Map<number, number>();
  const biomes = new Uint8Array(COLUMN_AREA);
  for (let i = 0; i < COLUMN_AREA; i++) {
    const b = chunk.biomes[i];
    let p = biomeMap.get(b);
    if (p === undefined) { p = biomePalette.length; biomeMap.set(b, p); biomePalette.push(BIOMES[b]?.name ?? BIOMES[PLAINS].name); }
    biomes[i] = p;
  }
  return { v: CHUNK_FORMAT_VERSION, cx: chunk.cx, cz: chunk.cz, palette, runs: Uint16Array.from(runs), sectionCount, biomePalette, biomes };
}

/** What else is stored with it: ticks to come, entities, and what blocks hold. */
function withLife(chunk: Chunk, enc: EncodedChunk): EncodedChunk {
  if (chunk.pendingTicks && chunk.pendingTicks.length > 0) {
    const t = new Int32Array(chunk.pendingTicks.length * 2);
    chunk.pendingTicks.forEach((p, i) => { t[i * 2] = (p.y << 8) | ((p.z & 15) << 4) | (p.x & 15); t[i * 2 + 1] = packTick(p); });
    enc.ticks = t;
  }
  if (chunk.entities && chunk.entities.length > 0) enc.entities = structuredCloneSafe(chunk.entities);
  if (chunk.blockEntities && chunk.blockEntities.length > 0) enc.blockEntities = structuredCloneSafe(chunk.blockEntities);
  return enc;
}

/** Deep copy through JSON so stored data never aliases live objects. */
function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function decodeChunk(e: EncodedChunk, hasSky = true): Chunk {
  if (!READABLE.includes(e.v)) throw new Error(`Unsupported chunk format ${e.v}`);
  const ids = e.palette.map((n) => blockByName(n)?.id ?? AIR); // unknown blocks become air
  const sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
  const shallow = e.v < 4;
  let pos = shallow ? SECTION_ZERO * SECTION_VOLUME : 0;
  const total = pos + e.sectionCount * SECTION_VOLUME;
  for (let r = 0; r < e.runs.length && pos < total; r += 2) {
    const id = ids[e.runs[r]];
    const end = Math.min(total, pos + e.runs[r + 1]);
    if (id === AIR) { pos = end; continue; }
    while (pos < end) {
      const si = Math.floor(pos / SECTION_VOLUME);
      const s = sections[si] ?? (sections[si] = new Uint16Array(SECTION_VOLUME));
      const sectionEnd = Math.min(end, (si + 1) * SECTION_VOLUME);
      s.fill(id, pos - si * SECTION_VOLUME, sectionEnd - si * SECTION_VOLUME);
      pos = sectionEnd;
    }
  }
  const biomeIds = e.biomePalette.map((n) => biomeByName(n)?.id ?? -1); // old names map through aliases
  const biomes = new Uint8Array(COLUMN_AREA);
  for (let i = 0; i < COLUMN_AREA; i++) {
    const b = biomeIds[e.biomes[i]];
    biomes[i] = b === undefined || b < 0 ? PLAINS : b;
  }
  const chunk = new Chunk(e.cx, e.cz, sections, biomes, undefined, hasSky);
  chunk.modified = true;
  chunk.shallow = shallow;
  if (Array.isArray(e.entities)) { chunk.entities = e.entities; chunk.hasSavedEntities = e.entities.length > 0; }
  if (Array.isArray(e.blockEntities)) chunk.blockEntities = e.blockEntities;
  if (e.ticks && e.ticks.length > 0) {
    chunk.pendingTicks = [];
    for (let i = 0; i < e.ticks.length; i += 2) {
      const p = e.ticks[i];
      chunk.pendingTicks.push({ x: e.cx * 16 + (p & 15), y: p >> 8, z: e.cz * 16 + ((p >> 4) & 15), ...unpackTick(e.ticks[i + 1]) });
    }
  }
  return chunk;
}
