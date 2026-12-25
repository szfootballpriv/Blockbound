import { encodeChunk, type EncodedChunk } from '../src/save/chunkCodec';
import { Chunk, settle } from '../src/world/Chunk';
import { CHUNK_SIZE, chunkKey, keyToChunk } from '../src/world/constants';
import type { ChunkKeeper } from '../src/server/Dimensions';
import type { World } from '../src/world/World';
import type { Terrain } from './chunkTasks';
import type { ChunkWorkers } from './workers';

/** Where a player gets their part of the world. */
export interface ChunkSink {
  chunk(frame: Uint8Array): void;
  /** Can more be sent, or is the connection still busy with what it has? */
  ready(): boolean;
}

interface Viewer {
  cx: number; cz: number; view: number;
  sink: ChunkSink;
  sent: Set<number>;
  /** Chunks around it by distance, and how far down the list it has all of them. */
  wants: Int32Array; from: number;
  blocks: number[];
  gone: number[];
}

/** A chunk made ready to send, and what changed in it since. */
interface Packet { frame: Uint8Array | null; later: number[]; asked: boolean }
/** With more changes than this it is packed anew. */
const LATER_MAX = 256 * 4;
const LOADING = 24, SENDS = 3;
/** How much further than seen a chunk is kept, so that walking to and fro at an edge loads nothing. */
const SLACK = 2;
/** Untouched land is stored too when it is left, so that coming back to it need not make it anew (which costs eight times as much as reading it): up to so many chunks of a world (some 5 KB each), and never more than so many waiting for the next save. */
const STORE_MAX = 4000, WAIT_MAX = 48;

const rings = new Map<number, Int32Array>();
/** [dx, dz, ...] of every chunk within `r`, nearest first. */
function ring(r: number): Int32Array {
  let a = rings.get(r);
  if (!a) {
    const all: [number, number][] = [];
    for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (x * x + z * z <= (r + 0.5) ** 2) all.push([x, z]);
    all.sort((p, q) => p[0] ** 2 + p[1] ** 2 - q[0] ** 2 - q[1] ** 2);
    rings.set(r, a = Int32Array.from(all.flat()));
  }
  return a;
}

/**
 * The part of a world that is loaded: around every player, in however many
 * places they are. Each is sent the chunks near them once, nearest first
 * and no faster than their connection takes them, and after that only what
 * changes in those.
 */
export class RoomChunks implements ChunkKeeper {
  private holds = new Map<string, { cx: number; cz: number; r: number }>();
  private viewers = new Map<string, Viewer>();
  private packets = new Map<number, Packet>();
  private loading = new Set<number>();
  /** Changed chunks nobody is near any more, until they are saved. */
  private left = new Map<number, Chunk>();
  /** Being written just now: not to be read from storage yet. */
  private writing = new Set<number>();
  /** Stored chunks that cannot be read. They stay missing: making them anew would write over what was built there. */
  private broken = new Set<number>();
  loads = 0;
  /** Land as it was last stored, until a block of it changes: animals about on it are no reason to go over all of it again. */
  private land = new Map<number, EncodedChunk>();
  private closed = false;
  /** Is this world kept at all? (Fights have a world of their own that is not.) */
  remembers = false;

  constructor(
    private world: World, private workers: ChunkWorkers, private terrain: Terrain,
    /** Chunks in storage, by key. */
    private saved: Set<number>, private read: (cx: number, cz: number) => Promise<Uint8Array | null>,
  ) {
    world.onBlockChanged(({ x, y, z, id }) => {
      const key = chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)), p = this.packets.get(key);
      this.land.delete(key);
      if (p) { p.later.push(x, y, z, id); if (p.frame && p.later.length > LATER_MAX) this.packets.delete(key); }
      for (const v of this.viewers.values()) if (v.sent.has(key)) v.blocks.push(x, y, z, id);
    });
  }

  add(id: string, x: number, z: number, view: number, sink: ChunkSink): void {
    this.viewers.set(id, { cx: Math.floor(x / CHUNK_SIZE), cz: Math.floor(z / CHUNK_SIZE), view, sink, sent: new Set(), wants: ring(view), from: 0, blocks: [], gone: [] });
  }
  remove(id: string): void { this.viewers.delete(id); }

  move(id: string, x: number, z: number, view?: number): void {
    const v = this.viewers.get(id);
    if (!v) return;
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    if (cx === v.cx && cz === v.cz && (view === undefined || view === v.view)) return;
    v.cx = cx; v.cz = cz;
    if (view !== undefined) { v.view = view; v.wants = ring(view); }
    v.from = 0;
    const far = (v.view + SLACK + 0.5) ** 2;
    for (const key of v.sent) {
      const [x0, z0] = keyToChunk(key);
      if ((x0 - cx) ** 2 + (z0 - cz) ** 2 > far) { v.sent.delete(key); v.gone.push(x0, z0); }
    }
  }
  hold(name: string, x: number, z: number, r: number): void { this.holds.set(name, { cx: Math.floor(x / CHUNK_SIZE), cz: Math.floor(z / CHUNK_SIZE), r }); }
  letGo(name: string): void { this.holds.delete(name); }
  /** Is everything within `r` chunks of a spot loaded? */
  around(x: number, z: number, r: number): boolean {
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (!this.world.hasChunk(cx + dx, cz + dz)) return false;
    return true;
  }
  /** Has a player been sent all there is to see from where they are? */
  whole(id: string): boolean { const v = this.viewers.get(id); return !!v && v.from >= v.wants.length; }
  /**
   * Store the land around a spot as it is, touched or not, at most so many
   * chunks of it now: making it anew costs eight times as much as reading it,
   * and somebody will stand there waiting for it. Gives back whether all of it
   * that is loaded is stored, or will be with the next save.
   */
  keep(x: number, z: number, r: number, most = Infinity): boolean {
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE), a = ring(r);
    let whole = true;
    for (let i = 0; i < a.length; i += 2) {
      const c = this.world.getChunk(cx + a[i], cz + a[i + 1]);
      if (!c) { whole = false; continue; }
      if (c.dirty || this.saved.has(chunkKey(c.cx, c.cz))) continue;
      if (most-- <= 0) return false;
      c.dirty = c.modified = true;
    }
    return whole;
  }
  sentTo(id: string): number { return this.viewers.get(id)?.sent.size ?? 0; }
  has(id: string, x: number, z: number): boolean { return !!this.viewers.get(id)?.sent.has(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE))); }

  /** What changed in the chunks a player has, since last asked. */
  take(id: string): { blocks: number[]; gone: number[] } | null {
    const v = this.viewers.get(id);
    if (!v || (!v.blocks.length && !v.gone.length)) return null;
    const { blocks, gone } = v;
    v.blocks = []; v.gone = [];
    return { blocks, gone };
  }

  /** Once a tick. */
  tick(tickCount: number): void {
    for (const h of this.holds.values()) for (let dz = -h.r; dz <= h.r; dz++) for (let dx = -h.r; dx <= h.r; dx++) this.want(h.cx + dx, h.cz + dz);
    for (const v of this.viewers.values()) this.serve(v);
    if (tickCount % 20 === 0) this.unload();
  }

  private serve(v: Viewer): void {
    let sends = SENDS, whole = true;
    for (let i = v.from; i < v.wants.length; i += 2) {
      const cx = v.cx + v.wants[i], cz = v.cz + v.wants[i + 1], key = chunkKey(cx, cz);
      if (v.sent.has(key)) { if (whole) v.from = i + 2; continue; }
      whole = false;
      const chunk = this.world.getChunk(cx, cz);
      if (!chunk) {
        this.want(cx, cz, key);
        continue;
      }
      if (sends <= 0 || !v.sink.ready()) continue;
      const p = this.packetOf(chunk, key);
      if (!p.frame) continue;
      sends--;
      v.sink.chunk(p.frame);
      v.sent.add(key);
      for (const n of p.later) v.blocks.push(n);
    }
  }

  private want(cx: number, cz: number, key = chunkKey(cx, cz)): void {
    if (this.loading.size < LOADING && !this.loading.has(key) && !this.broken.has(key) && !this.world.hasChunk(cx, cz)) this.load(cx, cz, key);
  }

  private packetOf(chunk: Chunk, key: number): Packet {
    let p = this.packets.get(key);
    if (!p) this.packets.set(key, p = { frame: null, later: [], asked: false });
    if (!p.frame && !p.asked) {
      const mine = p;
      mine.asked = true;
      mine.later = []; // from this moment on
      const e = encodeChunk(chunk);
      delete e.entities; delete e.blockEntities; delete e.ticks;
      this.workers.pack({ op: 'pack', chunks: [e], whole: false }).then(([frame]) => { mine.frame = frame; }, (err) => { console.error('Packing a chunk failed:', err); if (this.packets.get(key) === mine) this.packets.delete(key); });
    }
    return p;
  }

  private load(cx: number, cz: number, key: number): void {
    const back = this.left.get(key);
    if (back) {
      // It never got as far as the disk.
      this.left.delete(key);
      back.dirty = true;
      this.world.addChunk(back);
      return;
    }
    this.loading.add(key);
    this.fetch(cx, cz, key).then((r) => {
      this.loading.delete(key);
      if (this.closed || this.world.hasChunk(cx, cz) || !this.near(cx, cz)) return;
      const c = new Chunk(cx, cz, r.sections, r.biomes, r.light, this.world.dimension.hasSkyLight);
      if (r.extra) { Object.assign(c, r.extra); c.modified = true; if (r.deepened) c.dirty = true; }
      else settle(c, r.fluidTicks as ArrayLike<number> | undefined, r.left);
      this.packets.set(key, { frame: r.packet, later: [], asked: true });
      this.loads++;
      this.world.addChunk(c);
    }).catch((e) => {
      this.loading.delete(key);
      if (!this.closed) console.error(`Loading chunk ${cx}, ${cz} failed:`, e);
    });
  }

  private async fetch(cx: number, cz: number, key: number) {
    if (this.saved.has(key)) {
      const blob = await this.read(cx, cz);
      if (blob) return this.workers.chunk({ op: 'load', terrain: this.terrain, blob }).catch((e) => { this.broken.add(key); throw e; });
    }
    return this.workers.chunk({ op: 'generate', terrain: this.terrain, cx, cz });
  }

  private near(cx: number, cz: number): boolean {
    for (const v of this.viewers.values()) if ((v.cx - cx) ** 2 + (v.cz - cz) ** 2 <= (v.view + SLACK + 0.5) ** 2) return true;
    for (const h of this.holds.values()) if (Math.max(Math.abs(h.cx - cx), Math.abs(h.cz - cz)) <= h.r) return true;
    return false;
  }

  private unload(): void {
    for (const c of [...this.world.allChunks()]) {
      if (this.near(c.cx, c.cz)) continue;
      const key = chunkKey(c.cx, c.cz);
      this.world.removeChunk(c.cx, c.cz);
      this.packets.delete(key);
      this.land.delete(key);
      if (this.remembers && !c.dirty && !this.saved.has(key) && !this.writing.has(key) && this.saved.size < STORE_MAX && this.left.size < WAIT_MAX) c.dirty = c.modified = true;
      if (c.dirty || this.writing.has(key)) this.left.set(key, c);
    }
  }

  /** Everything changed since the last save, as of this very moment. `undo` if it could not be stored after all. */
  collect(): { chunks: EncodedChunk[]; stored: () => void; undo: () => void } {
    const all = [...[...this.world.allChunks()].filter((c) => c.dirty), ...[...this.left.values()].filter((c) => c.dirty)];
    const chunks = all.map((c) => {
      const here = this.world.getChunk(c.cx, c.cz) === c;
      if (here) c.pendingTicks = this.world.ticksOf(c.cx, c.cz);
      const key = chunkKey(c.cx, c.cz), e = encodeChunk(c, here ? this.land.get(key) : undefined);
      if (here) { c.pendingTicks = null; this.land.set(key, { ...e, ticks: undefined, entities: undefined, blockEntities: undefined }); }
      c.dirty = false;
      this.writing.add(chunkKey(c.cx, c.cz));
      return e;
    });
    return {
      chunks,
      stored: () => {
        for (const e of chunks) {
          const k = chunkKey(e.cx, e.cz);
          this.saved.add(k);
          this.writing.delete(k);
          if (this.left.get(k)?.dirty === false) this.left.delete(k);
        }
      },
      undo: () => { for (const c of all) { c.dirty = true; this.writing.delete(chunkKey(c.cx, c.cz)); } },
    };
  }

  close(): void { this.closed = true; }
  stats(): { loaded: number; loading: number; packets: number; packetBytes: number; left: number } {
    let packetBytes = 0;
    for (const p of this.packets.values()) packetBytes += p.frame?.length ?? 0;
    return { loaded: this.world.chunkCount, loading: this.loading.size, packets: this.packets.size, packetBytes, left: this.left.size };
  }
}
