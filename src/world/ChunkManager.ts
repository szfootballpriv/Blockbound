import { World } from './World';
import { Chunk, settle } from './Chunk';
import type { ChunkKeeper } from '../server/Dimensions';
import { CHUNK_SIZE, chunkKey } from './constants';
import type { WorkerPool } from './WorkerPool';
import { deepen } from './deepen';
import { WorldStorage, chunkStorageKey } from '../save/WorldStorage';

/**
 * Streams chunk columns in and out around a centre point (the player).
 * Columns come from storage if they were ever modified, otherwise from the
 * generator workers. Modified columns are written back when unloaded and
 * on every autosave. Each dimension has one; without a centre (the player
 * is elsewhere) it keeps only what is held and lets go of the rest. (A
 * server elsewhere does all this itself: server/roomChunks.ts.)
 */
export class ChunkManager implements ChunkKeeper {
  private center: { x: number; z: number } | null = null;
  private holds = new Map<string, { x: number; z: number; r: number }>();
  /** Radius (in chunks) of columns kept loaded. */
  radius = 9;
  private pending = new Set<number>();
  private unloadQueue: Chunk[] = [];
  private savedKeys: Set<string>;
  generatedCount = 0;
  loadedFromDisk = 0;

  constructor(
    private world: World,
    private pool: WorkerPool,
    private storage: WorldStorage | null,
    private worldId: string,
    savedKeys: Set<string>,
  ) {
    this.savedKeys = savedKeys;
  }

  setCenter(cx: number, cz: number): void { this.center = { x: cx, z: cz }; }
  /** Nobody is here to load anything around. */
  clearCenter(): void { this.center = null; }

  hold(name: string, x: number, z: number, r: number): void { this.holds.set(name, { x: Math.floor(x / CHUNK_SIZE), z: Math.floor(z / CHUNK_SIZE), r }); }
  letGo(name: string): void { this.holds.delete(name); }
  around(x: number, z: number, r: number): boolean {
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (!this.world.hasChunk(cx + dx, cz + dz)) return false;
    return true;
  }

  /** How far a column is from the nearest place something is wanted at (what is held comes first). */
  private distSq(cx: number, cz: number): number {
    let d = this.center ? (cx - this.center.x) ** 2 + (cz - this.center.z) ** 2 : Infinity;
    for (const h of this.holds.values()) d = Math.min(d, (cx - h.x) ** 2 + (cz - h.z) ** 2);
    return d;
  }

  private wanted(cx: number, cz: number, extra = 0): boolean {
    const c = this.center, r = this.radius + extra + 0.5;
    if (c && (cx - c.x) ** 2 + (cz - c.z) ** 2 <= r * r) return true;
    for (const h of this.holds.values()) if (Math.max(Math.abs(cx - h.x), Math.abs(cz - h.z)) <= h.r) return true;
    return false;
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  /** Schedule missing columns and unload far ones. Call every frame. */
  update(): void {
    for (const h of this.holds.values()) this.fill(h.x, h.z, h.r);
    if (this.center) this.fill(this.center.x, this.center.z, this.radius);
    // Unload with hysteresis (2 extra chunks) to avoid thrashing at the edge.
    for (const c of this.world.allChunks()) {
      if (!this.wanted(c.cx, c.cz, 2)) {
        this.world.removeChunk(c.cx, c.cz);
        if (c.dirty) this.unloadQueue.push(c);
      }
    }
    if (this.unloadQueue.length > 0) {
      const batch = this.unloadQueue.splice(0);
      void this.writeChunks(batch);
    }
  }

  private fill(x: number, z: number, r: number): void {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const cx = x + dx, cz = z + dz;
      if (!this.wanted(cx, cz)) continue;
      const key = chunkKey(cx, cz);
      if (!this.pending.has(key) && !this.world.hasChunk(cx, cz)) this.request(cx, cz, key);
    }
  }

  private request(cx: number, cz: number, key: number): void {
    this.pending.add(key);
    const prio = () => this.distSq(cx, cz);
    const cancelled = () => !this.wanted(cx, cz, 1);
    const finish = (chunk: Chunk | null) => {
      this.pending.delete(key);
      if (!chunk || this.world.hasChunk(cx, cz) || !this.wanted(cx, cz, 1)) return;
      this.world.addChunk(chunk);
    };
    if (this.storage && this.savedKeys.has(chunkStorageKey(this.worldId, cx, cz))) {
      this.storage.loadChunk(this.worldId, cx, cz, this.world.dimension.hasSkyLight).then((c) => {
        if (c?.shallow && this.world.minY < 0) {
          // From before the world went below y 0. Should its depths fail to come, it is asked for again: never made anew.
          return this.pool.under(this.world.dimension.id, cx, cz, prio).then((u) => { if (u) this.loadedFromDisk++; finish(u && deepen(c, u)); }, (e) => { console.error('Failed to make what is under chunk', cx, cz, e); finish(null); });
        }
        if (c) { this.loadedFromDisk++; finish(c); }
        else this.generate(cx, cz, prio, cancelled, finish);
      }).catch((e) => {
        console.error('Failed to load chunk; regenerating', cx, cz, e);
        this.generate(cx, cz, prio, cancelled, finish);
      });
    } else {
      this.generate(cx, cz, prio, cancelled, finish);
    }
  }

  private generate(cx: number, cz: number, prio: () => number, cancelled: () => boolean, finish: (c: Chunk | null) => void): void {
    this.pool.generate(this.world.dimension.id, cx, cz, prio, cancelled).then((g) => {
      if (!g) return finish(null);
      this.generatedCount++;
      const chunk = new Chunk(g.cx, g.cz, g.sections, g.biomes, g.light, this.world.dimension.hasSkyLight);
      settle(chunk, g.fluidTicks, g.left);
      finish(chunk);
    }).catch((e) => {
      console.error('Chunk generation failed', cx, cz, e);
      finish(null);
    });
  }

  private async writeChunks(chunks: Chunk[]): Promise<void> {
    if (!this.storage || chunks.length === 0) return;
    for (const c of chunks) {
      this.savedKeys.add(chunkStorageKey(this.worldId, c.cx, c.cz));
      c.dirty = false;
      // Loaded chunks keep their ticks in the scheduler: snapshot them for the save.
      if (this.world.getChunk(c.cx, c.cz) === c) c.pendingTicks = this.world.ticks.peekChunk(c.cx, c.cz);
    }
    try {
      await this.storage.saveChunks(this.worldId, chunks);
      for (const c of chunks) if (this.world.getChunk(c.cx, c.cz) === c) c.pendingTicks = null;
    } catch (e) {
      console.error('Failed to save chunks', e);
      for (const c of chunks) c.dirty = true;
      throw e;
    }
  }

  /** Save every modified, loaded column. */
  async saveAll(): Promise<number> {
    const dirty = [...this.world.allChunks()].filter((c) => c.dirty);
    const queued = this.unloadQueue.splice(0);
    await this.writeChunks([...dirty, ...queued]);
    return dirty.length + queued.length;
  }
}
