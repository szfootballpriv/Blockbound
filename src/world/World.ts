import { Chunk } from './Chunk';
import {
  SIM_DISTANCE,
  CHUNK_SIZE, MAX_Y, NO_HEIGHT, SEA_LEVEL, SECTION_SIZE, SECTION_ZERO, chunkKey, columnIndex, sectionIndex,
} from './constants';
import { AIR, BEDROCK, MOVING } from './blocks';
import { Gliders } from './gliding';
import { MovingBlocks } from './moving';
import { PAD, PAD_AREA, PAD_VOLUME } from '../engine/mesher';
import { OVERWORLD, type DimensionType } from './dimensions';
import { FULL_SKY, LightEngine } from './light';
import { LOOK_AGAIN_RANK, SignalTicks, TickScheduler, type PendingTick } from './ticks';
import { LOOK_AGAIN, TICKER } from './signals';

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
/** Section keys (see light.sectionKey) whose light changed. */
type SectionsListener = (keys: Set<number>) => void;

function listen<T>(all: T[], l: T, first = false): () => void {
  if (first) all.unshift(l); else all.push(l);
  return () => { const i = all.indexOf(l); if (i >= 0) all.splice(i, 1); };
}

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
  private lightListeners: SectionsListener[] = [];
  /** Cross-chunk light propagation (each World replica lights itself). */
  readonly light: LightEngine;
  /** Scheduled block ticks (used by the server simulation). */
  readonly ticks = new TickScheduler();
  /** Those of redstone components, which have an order among them. */
  readonly signals = new SignalTicks();
  /** What pistons have on its way just now. */
  readonly moving = new MovingBlocks();
  /** Walls that glide through a minigame. */
  readonly gliders = new Gliders();
  /** Water between two sources does not become one; lava does (two game rules). */
  noWells = false;
  lavaWells = false;

  /** Nothing that moves gets farther from the middle than this (see ServerRules.border). */
  border = Infinity;
  /** Does this block lie within the border? */
  within(x: number, z: number): boolean { return x >= -this.border && x < this.border && z >= -this.border && z < this.border; }
  /** Goes up with every block that changes and every chunk that comes or goes: what stood still before it does so still when this has not moved. */
  changes = 0;

  /** The lowest blocks there are here. */
  readonly minY: number;
  /** No block stands here or above. */
  readonly maxY: number;

  /** `seaLevel`: where the sea is, for what lives in it or above it. */
  /** So many chunks round every player the game goes on in: things grow, animals walk, monsters come. Beyond that all stands still. */
  awake = SIM_DISTANCE;
  constructor(readonly dimension: DimensionType = OVERWORLD, readonly seaLevel = SEA_LEVEL) {
    this.minY = dimension.minY;
    this.maxY = dimension.maxY;
    this.light = new LightEngine(this, dimension.hasSkyLight);
    this.light.onSectionsChanged = (keys) => { for (const l of this.lightListeners) l(keys); };
  }

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(chunkKey(cx, cz));
  }

  /** The chunk asked for last: whoever asks for a block mostly asks for its neighbour next, and looking a chunk up is most of the work. */
  private lastX = NaN;
  private lastZ = NaN;
  private last: Chunk | undefined;
  private chunkAt(cx: number, cz: number): Chunk | undefined {
    if (cx === this.lastX && cz === this.lastZ) return this.last;
    this.lastX = cx; this.lastZ = cz;
    return this.last = this.chunks.get(chunkKey(cx, cz));
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  allChunks(): IterableIterator<Chunk> {
    return this.chunks.values();
  }

  addChunk(chunk: Chunk): void {
    this.chunks.set(chunkKey(chunk.cx, chunk.cz), chunk);
    this.changes++;
    this.lastX = NaN;
    this.light.stitch(chunk);
    if (chunk.pendingTicks) {
      for (const t of chunk.pendingTicks) {
        const tag = TICKER[chunk.get(t.x & 15, t.y, t.z & 15)];
        if (t.rank === LOOK_AGAIN_RANK) this.signals.schedule(t.x, t.y, t.z, LOOK_AGAIN, t.delay);
        else if (tag) this.signals.schedule(t.x, t.y, t.z, tag, t.delay, t.rank);
        else if (t.rank === undefined) this.ticks.schedule(t.x, t.y, t.z, t.delay);
      }
      chunk.pendingTicks = null;
    }
    for (const l of this.chunkAddedListeners) l(chunk);
  }

  removeChunk(cx: number, cz: number): Chunk | undefined {
    const key = chunkKey(cx, cz);
    const c = this.chunks.get(key);
    if (!c) return undefined;
    this.light.settle();
    this.chunks.delete(key);
    this.changes++;
    this.lastX = NaN;
    this.light.forget();
    // Pending ticks leave with the chunk and are saved with it.
    const pending = [...this.ticks.takeChunk(cx, cz), ...this.signals.ofChunk(cx, cz, true, LOOK_AGAIN)];
    if (pending.length > 0) {
      c.pendingTicks = pending;
      c.dirty = true;
      c.modified = true;
    }
    for (const l of this.chunkRemovedListeners) l(c);
    for (const m of this.moving.inChunk(cx, cz)) this.moving.drop(m);
    return c;
  }

  /** Every tick asked for in a chunk that is here, for saving it. */
  ticksOf(cx: number, cz: number): PendingTick[] { return [...this.ticks.peekChunk(cx, cz), ...this.signals.ofChunk(cx, cz, false, LOOK_AGAIN)]; }

  // Each returns how to stop listening.
  onChunkAdded(l: ChunkListener): () => void { return listen(this.chunkAddedListeners, l); }
  onChunkRemoved(l: ChunkListener): () => void { return listen(this.chunkRemovedListeners, l); }
  /**
   * `first`: hear of a change before those already listening. Some of them
   * change more blocks on the spot (lava set beside water hardens at once),
   * and later listeners hear of those before the change that caused them.
   */
  onBlockChanged(l: BlockListener, first = false): () => void { return listen(this.blockListeners, l, first); }
  onLightChanged(l: SectionsListener): () => void { return listen(this.lightListeners, l); }

  /** Block id at world coordinates. Unloaded chunks read as air. */
  getBlock(x: number, y: number, z: number): number {
    if (y < this.minY || y >= this.maxY) return AIR;
    const c = this.chunkAt(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    if (!c) return AIR;
    const s = c.sections[(y >> 4) + SECTION_ZERO];
    return s ? s[sectionIndex(x & 15, y & 15, z & 15)] : AIR;
  }

  /** Like getBlock but unloaded chunks read as `fallback` (e.g. solid for physics). */
  getBlockOr(x: number, y: number, z: number, fallback: number): number {
    if (y < this.minY || y >= this.maxY) return y < this.minY ? BEDROCK : AIR;
    const c = this.chunkAt(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    if (!c) return fallback;
    const s = c.sections[(y >> 4) + SECTION_ZERO];
    return s ? s[sectionIndex(x & 15, y & 15, z & 15)] : AIR;
  }

  isLoadedAt(x: number, z: number): boolean {
    return this.chunkAt(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)) !== undefined;
  }

  /** Is all of the world within `r` blocks (at most 16) of a column here? What is at the edge of it cannot be told how it stands. */
  settled(x: number, z: number, r: number): boolean {
    const x0 = Math.floor((x - r) / CHUNK_SIZE), x1 = Math.floor((x + r) / CHUNK_SIZE), z0 = Math.floor((z - r) / CHUNK_SIZE), z1 = Math.floor((z + r) / CHUNK_SIZE);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) if (!this.chunkAt(cx, cz)) return false;
    return true;
  }

  /** Sets a block and emits a change event. Returns false if not possible. */
  /** While set, nothing beside a block that changes is told of it (vanilla UPDATE_KNOWN_SHAPE without UPDATE_NEIGHBORS). */
  hush = false;
  /** Change a block as it stands, whatever becomes of what leans on it. */
  swapBlock(x: number, y: number, z: number, id: number): boolean { this.hush = true; try { return this.setBlock(x, y, z, id); } finally { this.hush = false; } }
  setBlock(x: number, y: number, z: number, id: number): boolean {
    if (y < this.minY || y >= this.maxY) return false;
    const c = this.chunkAt(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    if (!c) return false;
    const heightBefore = c.heightmap[columnIndex(x & 15, z & 15)];
    const prev = c.set(x & 15, y, z & 15, id);
    if (prev === id) return true;
    this.changes++;
    c.dirty = true;
    c.modified = true;
    const heightAfter = c.heightmap[columnIndex(x & 15, z & 15)];
    this.light.onBlockChanged(x, y, z, prev, id);
    if (prev === MOVING) this.moving.overwritten(x, y, z);
    const change: BlockChange = { x, y, z, prev, id, heightBefore, heightAfter };
    for (const l of this.blockListeners) l(change);
    return true;
  }

  /** Sky light (0-15) at a position; 15 above the world, 0 in unloaded chunks and where there is no sky. */
  getSkyLight(x: number, y: number, z: number): number {
    return this.light.getPacked(x, y, z) >> 4;
  }

  /** Block light (0-15) at a position. */
  getBlockLight(x: number, y: number, z: number): number {
    return this.light.getPacked(x, y, z) & 15;
  }

  /** y of the highest opaque block + 1 in the column, or NO_HEIGHT if unloaded. */
  getHeight(x: number, z: number): number {
    const c = this.chunkAt(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    return c ? c.heightmap[columnIndex(x & 15, z & 15)] : NO_HEIGHT;
  }

  /**
   * Copies a section (`sy`: its y / 16, below zero for what lies there) plus a one-block border from neighbours into the padded
   * layout the mesher expects: block ids, packed light and biomes. Requires the
   * 8 neighbouring chunks to be loaded for seamless borders (missing
   * neighbours read as air in darkness).
   */
  extractPadded(cx: number, sy: number, cz: number): { blocks: Uint16Array; light: Uint8Array; biomes: Uint8Array } {
    const blocks = new Uint16Array(PAD_VOLUME);
    const light = new Uint8Array(PAD_VOLUME);
    const biomes = new Uint8Array(PAD_AREA);
    this.light.settle();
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
        for (let py = 0; py < PAD; py++) {
          const y = baseY + py - 1;
          if (y < this.minY) {
            for (let pz = pz0; pz <= pz0 + (dz === 0 ? z1 - z0 : 0); pz++) {
              for (let px = px0; px <= px0 + (dx === 0 ? x1 - x0 : 0); px++) blocks[(py * PAD + pz) * PAD + px] = BEDROCK;
            }
            continue;
          }
          if (y >= MAX_Y) {
            if (!this.dimension.hasSkyLight) continue;
            for (let pz = pz0; pz <= pz0 + (dz === 0 ? z1 - z0 : 0); pz++) {
              for (let px = px0; px <= px0 + (dx === 0 ? x1 - x0 : 0); px++) light[(py * PAD + pz) * PAD + px] = FULL_SKY;
            }
            continue;
          }
          const at = (y >> 4) + SECTION_ZERO, s = c.sections[at];
          const l = c.light[at];
          const fill = c.lightFill[at];
          const ly = (y & 15) << 8;
          for (let lz = z0; lz <= (dz === 0 ? z1 : z0); lz++) {
            const pz = pz0 + (lz - z0);
            const row = (py * PAD + pz) * PAD;
            for (let lx = x0; lx <= (dx === 0 ? x1 : x0); lx++) {
              const px = px0 + (lx - x0);
              const si = ly | (lz << 4) | lx;
              if (s) blocks[row + px] = s[si];
              light[row + px] = l ? l[si] : fill;
            }
          }
        }
        for (let lz = z0; lz <= (dz === 0 ? z1 : z0); lz++) {
          for (let lx = x0; lx <= (dx === 0 ? x1 : x0); lx++) {
            biomes[(pz0 + lz - z0) * PAD + px0 + lx - x0] = c.biomes[columnIndex(lx, lz)];
          }
        }
      }
    }
    return { blocks, light, biomes };
  }

  clear(): void {
    for (const c of [...this.chunks.values()]) this.removeChunk(c.cx, c.cz);
  }
}
