import { Chunk } from '../world/Chunk';
import { BLOCKS, blockByName, AIR } from '../world/blocks';
import { BIOMES, PLAINS } from '../world/biomes';
import { COLUMN_AREA, SECTIONS_PER_CHUNK, SECTION_VOLUME } from '../world/constants';

/**
 * Chunk serialisation format (version 1).
 *
 * Blocks are stored per column as a palette of string ids plus run-length
 * encoded palette indices over the sections up to the highest non-empty one.
 * String palettes keep saves valid when numeric runtime ids change between
 * versions. Terrain compresses extremely well (typically a few KB per chunk).
 */
export const CHUNK_FORMAT_VERSION = 1;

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
}

export function encodeChunk(chunk: Chunk): EncodedChunk {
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
  let cur = -1, len = 0;
  for (let si = 0; si < sectionCount; si++) {
    const s = chunk.sections[si];
    for (let i = 0; i < SECTION_VOLUME; i++) {
      const p = pal(s ? s[i] : AIR);
      if (p === cur && len < 0xffff) len++;
      else {
        if (len > 0) runs.push(cur, len);
        cur = p; len = 1;
      }
    }
  }
  if (len > 0) runs.push(cur, len);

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

export function decodeChunk(e: EncodedChunk): Chunk {
  if (e.v !== CHUNK_FORMAT_VERSION) throw new Error(`Unsupported chunk format ${e.v}`);
  const ids = e.palette.map((n) => blockByName(n)?.id ?? AIR); // unknown blocks become air
  const sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
  let pos = 0;
  const total = e.sectionCount * SECTION_VOLUME;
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
  const biomeIds = e.biomePalette.map((n) => BIOMES.findIndex((b) => b.name === n));
  const biomes = new Uint8Array(COLUMN_AREA);
  for (let i = 0; i < COLUMN_AREA; i++) {
    const b = biomeIds[e.biomes[i]];
    biomes[i] = b === undefined || b < 0 ? PLAINS : b;
  }
  const chunk = new Chunk(e.cx, e.cz, sections, biomes);
  chunk.modified = true;
  return chunk;
}
