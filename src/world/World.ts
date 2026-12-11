import { Chunk } from './Chunk';
import {
  CHUNK_SIZE, SECTION_SIZE, WORLD_HEIGHT, chunkKey, columnIndex, sectionIndex,
} from './constants';
import { AIR, BEDROCK } from './blocks';
import { PAD, PAD_AREA, PAD_VOLUME } from '../engine/mesher';

export interface BlockChange {
  x: number;
  y: number;
  z: number;
  prev: number;
  id: number;
  /** Column opaque height before and after the change (for relighting). */
  heightBefore: number;
  heightAfter: number;
}

type ChunkListener = (chunk: Chunk) => void;
type BlockListener = (change: BlockChange) => void;

/**
 * Authoritative block storage for one dimension. It knows nothing about
 * rendering, loading or saving: those systems subscribe to its events.
 * In multiplayer the server owns one of these and each client keeps a replica
 * fed by chunk / block-change packets.
 */
export class World {
  private chunks = new Map<number, Chunk>();
  private chunkAddedListeners: ChunkListener[] = [];
  private chunkRemovedListeners: ChunkListener[] = [];
  private blockListeners: BlockListener[] = [];

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(chunkKey(cx, cz));
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  allChunks(): IterableIterator<Chunk> {
    return this.chunks.values();
  }

  addChunk(chunk: Chunk): void {
    this.chunks.set(chunkKey(chunk.cx, chunk.cz), chunk);
    for (const l of this.chunkAddedListeners) l(chunk);
  }

  removeChunk(cx: number, cz: number): Chunk | undefined {
    const key = chunkKey(cx, cz);
    const c = this.chunks.get(key);
    if (!c) return undefined;
    this.chunks.delete(key);
    for (const l of this.chunkRemovedListeners) l(c);
    return c;
  }

  onChunkAdded(l: ChunkListener): void { this.chunkAddedListeners.push(l); }
  onChunkRemoved(l: ChunkListener): void { this.chunkRemovedListeners.push(l); }
  onBlockChanged(l: BlockListener): void { this.blockListeners.push(l); }

  /** Block id at world coordinates. Unloaded chunks read as air. */
  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT) return AIR;
    const c = this.chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
    if (!c) return AIR;
    const s = c.sections[y >> 4];
    return s ? s[sectionIndex(x & 15, y & 15, z & 15)] : AIR;
  }

  /** Like getBlock but unloaded chunks read as `fallback` (e.g. solid for physics). */
  getBlockOr(x: number, y: number, z: number, fallback: number): number {
    if (y < 0 || y >= WORLD_HEIGHT) return y < 0 ? BEDROCK : AIR;
    const c = this.chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
    if (!c) return fallback;
    const s = c.sections[y >> 4];
    return s ? s[sectionIndex(x & 15, y & 15, z & 15)] : AIR;
  }

  isLoadedAt(x: number, z: number): boolean {
    return this.chunks.has(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
  }

  /** Sets a block and emits a change event. Returns false if not possible. */
  setBlock(x: number, y: number, z: number, id: number): boolean {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const c = this.chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
    if (!c) return false;
    const heightBefore = c.heightmap[columnIndex(x & 15, z & 15)];
    const prev = c.set(x & 15, y, z & 15, id);
    if (prev === id) return true;
    c.dirty = true;
    c.modified = true;
    const heightAfter = c.heightmap[columnIndex(x & 15, z & 15)];
    const change: BlockChange = { x, y, z, prev, id, heightBefore, heightAfter };
    for (const l of this.blockListeners) l(change);
    return true;
  }

  /** y of the highest opaque block + 1 in the column, or -1 if unloaded. */
  getHeight(x: number, z: number): number {
    const c = this.chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
    return c ? c.heightmap[columnIndex(x & 15, z & 15)] : -1;
  }

  /**
   * Copies a section plus a one-block border from neighbours into the padded
   * layout the mesher expects. Requires the 8 neighbouring chunks to be loaded
   * for seamless borders (missing neighbours read as air).
   */
  extractPadded(cx: number, sy: number, cz: number): { blocks: Uint16Array; heights: Uint16Array; biomes: Uint8Array } {
    const blocks = new Uint16Array(PAD_VOLUME);
    const heights = new Uint16Array(PAD_AREA);
    const biomes = new Uint8Array(PAD_AREA);
    const baseY = sy * SECTION_SIZE;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = this.getChunk(cx + dx, cz + dz);
        if (!c) continue;
        // Range of local x/z in this neighbour that falls into the padded box.
        const x0 = dx === -1 ? 15 : 0, x1 = dx === 1 ? 0 : 15;
        const z0 = dz === -1 ? 15 : 0, z1 = dz === 1 ? 0 : 15;
        const px0 = dx === -1 ? 0 : dx === 0 ? 1 : 17;
        const pz0 = dz === -1 ? 0 : dz === 0 ? 1 : 17;
        for (let lz = z0; lz <= (dz === 0 ? z1 : z0); lz++) {
          const pz = pz0 + (lz - z0);
          for (let lx = x0; lx <= (dx === 0 ? x1 : x0); lx++) {
            const px = px0 + (lx - x0);
            const ci = columnIndex(lx, lz);
            heights[pz * PAD + px] = c.heightmap[ci];
            biomes[pz * PAD + px] = c.biomes[ci];
            for (let py = 0; py < PAD; py++) {
              const y = baseY + py - 1;
              if (y < 0) { blocks[(py * PAD + pz) * PAD + px] = BEDROCK; continue; }
              if (y >= WORLD_HEIGHT) continue;
              const s = c.sections[y >> 4];
              if (s) blocks[(py * PAD + pz) * PAD + px] = s[sectionIndex(lx, y & 15, lz)];
            }
          }
        }
      }
    }
    return { blocks, heights, biomes };
  }

  clear(): void {
    for (const c of [...this.chunks.values()]) this.removeChunk(c.cx, c.cz);
  }
}
