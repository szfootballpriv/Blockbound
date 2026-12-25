import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { HauntPlace } from '../src/world/gen/structures/haunts';
import { runTask, type ChunkTask, type ReadyChunk, type Terrain } from './chunkTasks';

interface Job { id: number; task: ChunkTask; done: (r: never) => void; fail: (e: Error) => void }

/** Worker threads shared by every world. Without the built worker file (unit tests) the work is done in place. */
/** A thread that has not gone by itself after this long is ended. */
const STOP_MS = 5000;

export class ChunkWorkers {
  private workers: Worker[] = [];
  private busy: number[] = [];
  private queue: Job[] = [];
  private running = new Map<number, { job: Job; on: number }>();
  private next = 1;
  private closing = false;
  /** Read by the threads: how long to rest after each bite of work. */
  private pace = new Int32Array(new SharedArrayBuffer(8));

  constructor(size = Math.max(1, Math.min(3, availableParallelism() - 1)), private file = fileURLToPath(new URL('./chunkWorker.js', import.meta.url))) {
    if (existsSync(file)) for (let i = 0; i < size; i++) this.start(i);
  }

  private start(i: number): void {
    // Making terrain leaves much behind to clean up. With a limit a thread cleans up sooner instead of growing to hundreds of megabytes.
    const w = new Worker(this.file, { workerData: this.pace, resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 8 } });
    this.workers[i] = w;
    this.busy[i] = 0;
    w.on('message', ({ id, result, error }: { id: number; result?: never; error?: string }) => {
      const r = this.running.get(id);
      if (!r) return;
      this.running.delete(id);
      this.busy[i]--;
      if (error) r.job.fail(new Error(error)); else r.job.done(result!);
      this.pump();
    });
    w.on('error', (e) => {
      // A thread died: what it was at fails, and another takes its place.
      console.error('Chunk worker died:', e);
      for (const [id, r] of this.running) if (r.on === i) { this.running.delete(id); r.job.fail(e as Error); }
      if (!this.closing) this.start(i);
      this.pump();
    });
  }

  /** Milliseconds of rest after each few of work on new land; 0: none. */
  pause(ms: number): void { Atomics.store(this.pace, 0, Math.round(ms)); }

  get pending(): number { return this.queue.length + this.running.size; }

  private pump(): void {
    for (let i = 0; i < this.workers.length && this.queue.length; i++) {
      while (this.busy[i] < 2 && this.queue.length) {
        const job = this.queue.shift()!;
        this.busy[i]++;
        this.running.set(job.id, { job, on: i });
        this.workers[i].postMessage({ id: job.id, task: job.task });
      }
    }
  }

  private run(task: ChunkTask, first = false): Promise<never> {
    return new Promise((done, fail) => {
      if (!this.workers.length) { try { done(runTask(task) as never); } catch (e) { fail(e as Error); } return; }
      const job = { id: this.next++, task, done, fail };
      if (first) this.queue.unshift(job); else this.queue.push(job);
      this.pump();
    });
  }

  chunk(task: Extract<ChunkTask, { op: 'generate' | 'load' }>): Promise<ReadyChunk> { return this.run(task); }
  /** Saving and packing go before new terrain. */
  pack(task: Extract<ChunkTask, { op: 'pack' }>): Promise<Uint8Array[]> { return this.run(task, true); }

  haunts(terrain: Terrain, fx: number, fz: number): Promise<HauntPlace[]> { return this.run({ op: 'haunts', terrain, fx, fz }); }
  spawn(terrain: Terrain): Promise<{ x: number; z: number }> { return this.run({ op: 'spawn', terrain }); }

  async close(): Promise<void> {
    this.closing = true;
    // Each finishes what it is at and goes by itself: to end a thread in the middle of packing can bring down the whole process (Node asserts "close before init").
    await Promise.all(this.workers.map((w) => new Promise<void>((done) => {
      const late = setTimeout(() => { void w.terminate(); }, STOP_MS);
      w.once('exit', () => { clearTimeout(late); done(); });
      w.postMessage('stop');
    })));
  }
}
