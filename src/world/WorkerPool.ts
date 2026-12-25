import type { HauntPlace } from './gen/structures/haunts';
import type { GeneratedChunk } from './gen/TerrainGenerator';
import type { MeshInput, MeshResult } from '../engine/mesher';

interface Job {
  id: number;
  payload: Record<string, unknown>;
  transfer: Transferable[];
  priority: () => number;
  cancelled: () => boolean;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
  /** It had to wait until a worker was free. */
  waited?: boolean;
}

/** The fewest and the most jobs a worker has waiting. */
const LEAST = 2, MOST = 12;
/** A worker that stood idle this long (ms) while there was work has run dry. */
const DRY = 8;

/**
 * A small pool of chunk workers with a priority queue. Priorities are
 * re-evaluated at dispatch time (closest to the player first) and jobs whose
 * chunk is no longer needed are dropped before they run.
 */
export class WorkerPool {
  private workers: Worker[] = [];
  private busy: number[] = [];
  private queue: Job[] = [];
  private inflight = new Map<number, Job>();
  private nextId = 1;
  /**
   * Jobs a worker is given at once. A worker only gets the next when this
   * thread has a moment; where pictures are slow that takes long, and it would
   * stand idle: the more, then, the more is given ahead (see onResult).
   */
  private perWorker = LEAST;
  private ranDry = 0;
  readonly size: number;
  /** A worker that cannot start: its file is gone, as for a page from before an update of the game. */
  private lost: Error | null = null;
  private heard: boolean[] = [];
  onLost: (() => void) | null = null;

  constructor(size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))) {
    this.size = size;
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('./chunk.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e) => this.onResult(i, e.data);
      w.onerror = (e) => { console.error('Chunk worker error', e.message); if (!this.heard[i]) this.loseAll(); };
      this.workers.push(w);
      this.busy.push(0);
    }
  }

  /** Nothing will ever come of what is asked of these workers: say so instead of waiting for good. */
  private loseAll(): void {
    if (this.lost) return;
    this.lost = new Error('A part of the game could not be loaded. Reload the page and try again.');
    for (const j of [...this.inflight.values(), ...this.queue]) j.reject(this.lost);
    this.inflight.clear(); this.queue.length = 0;
    this.onLost?.();
  }

  /** Configure every worker for a world: its dimensions share the seed and the generator version. */
  async init(seed: number, generator: number, explored?: string): Promise<void> {
    this.clearQueue();
    if (this.lost) throw this.lost;
    await Promise.all(this.workers.map((w, i) => new Promise<void>((resolve, reject) => {
      const id = this.nextId++;
      this.inflight.set(id, { id, payload: {}, transfer: [], priority: () => 0, cancelled: () => false, resolve: () => resolve(), reject });
      this.busy[i]++;
      w.postMessage({ id, type: 'init', seed, generator, explored });
    })));
  }

  generate(dimension: string, cx: number, cz: number, priority: () => number, cancelled: () => boolean): Promise<GeneratedChunk | null> {
    return this.enqueue({ type: 'generate', dimension, cx, cz }, [], priority, cancelled) as Promise<GeneratedChunk | null>;
  }

  /** What goes below y 0 under a chunk stored before Stage 8.6; null in dimensions that have nothing there. */
  under(dimension: string, cx: number, cz: number, priority: () => number): Promise<GeneratedChunk | null> {
    return this.enqueue({ type: 'under', dimension, cx, cz }, [], priority, () => false) as Promise<GeneratedChunk | null>;
  }

  /** The structures of a field that have a say in who comes there by itself. */
  haunts(dimension: string, fx: number, fz: number): Promise<HauntPlace[]> {
    return this.enqueue({ type: 'haunts', dimension, fx, fz }, [], () => 0, () => false) as Promise<HauntPlace[]>;
  }

  /** A chunk as it came from a server elsewhere, with its light worked out. */
  unpack(packed: Uint8Array, hasSky: boolean, priority: () => number): Promise<GeneratedChunk | null> {
    return this.enqueue({ type: 'unpack', packed, hasSky }, [packed.buffer as ArrayBuffer], priority, () => false) as Promise<GeneratedChunk | null>;
  }

  mesh(input: MeshInput, priority: () => number, cancelled: () => boolean): Promise<MeshResult | null> {
    return this.enqueue({ type: 'mesh', input }, [input.blocks.buffer as ArrayBuffer, input.light.buffer as ArrayBuffer, input.biomes.buffer as ArrayBuffer], priority, cancelled) as Promise<MeshResult | null>;
  }

  get pending(): number {
    return this.queue.length + this.inflight.size;
  }

  clearQueue(): void {
    for (const j of this.queue) j.resolve(null);
    this.queue.length = 0;
  }

  private enqueue(payload: Record<string, unknown>, transfer: Transferable[], priority: () => number, cancelled: () => boolean): Promise<unknown> {
    if (this.lost) return Promise.reject(this.lost);
    return new Promise((resolve, reject) => {
      this.queue.push({ id: this.nextId++, payload, transfer, priority, cancelled, resolve, reject });
      this.pump();
    });
  }

  /** The worker with the least to do, or -1 while all have as much as they may be given. */
  private free(): number {
    const least = Math.min(...this.busy);
    return least < this.perWorker ? this.busy.indexOf(least) : -1;
  }

  private pump(): void {
    if (this.queue.length === 0) return;
    let free = this.free();
    if (free < 0) { this.queue[this.queue.length - 1].waited = true; return; }
    // Drop cancelled jobs, sort the rest by current priority.
    this.queue = this.queue.filter((j) => {
      if (j.cancelled()) { j.resolve(null); return false; }
      return true;
    });
    const prio = new Map(this.queue.map((j) => [j, j.priority()]));
    this.queue.sort((a, b) => prio.get(a)! - prio.get(b)!);
    while (free >= 0 && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.inflight.set(job.id, job);
      this.busy[free]++;
      this.workers[free].postMessage({ id: job.id, ...job.payload }, job.transfer);
      free = this.free();
    }
  }

  private onResult(worker: number, data: { id: number; ok: boolean; result?: unknown; error?: string; idle?: number }): void {
    this.heard[worker] = true;
    this.busy[worker]--;
    // (Its results come one by one, however long they lay here: only the worker itself knows that it stood idle.)
    if ((data.idle ?? 0) > DRY && this.inflight.get(data.id)?.waited) { this.ranDry = performance.now(); this.perWorker = Math.min(MOST, this.perWorker + 1); }
    else if (this.perWorker > LEAST && performance.now() - this.ranDry > 2000) { this.ranDry = performance.now(); this.perWorker--; }
    const job = this.inflight.get(data.id);
    this.inflight.delete(data.id);
    if (job) {
      if (data.ok) job.resolve(data.result ?? null);
      else job.reject(new Error(data.error));
    }
    this.pump();
  }

  dispose(): void {
    this.clearQueue();
    for (const w of this.workers) w.terminate();
    this.workers = [];
  }
}
